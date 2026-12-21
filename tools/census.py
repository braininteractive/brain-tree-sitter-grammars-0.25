#!/usr/bin/env python3
"""Census of what each grammar meets in a corpus: counts only.

For every parser it parses a fixed sample of the corpus and writes, under
`census/<language>/<tag>/` (git-ignored, never published):

  kinds.tsv   kind, named, nodes, files            every node kind and token met
  forms.tsv   parent_kind, field, child_kind, named, nodes, files
              (field = what the tree cursor reports for the child, or -)
  errors.tsv  parent_kind, field, errors, files    where ERROR nodes stand,
              then summary lines: files with an ERROR node (all of them, those where
              the grammar is the suspect, those that are not valid input for it), with
              a MISSING node
  files.tsv   file_type, files_in_corpus, files_in_census
              (the file endings / file names assigned to the grammar)
  header.txt  grammar, crate, tag, commit, corpus and sample, the files with ERROR by
              cause (tools/bar/realworld.py's categories), clean % of all and of
              valid files, date
  node-types.json and changes.md (node kinds / fields / supertypes changed since the
              previous census of this language)

and points `census/<language>/latest` at it. No file text, no path, no project
name is written to the census. MISSING nodes (zero-width placeholders the parser
inserts) are not counted as kinds or forms; they only appear in the summary.

The sample is chosen once (every file matching the grammar's file types, sorted,
evenly spaced down to --max-files) and kept privately in
target/census-samples/<language>.txt, so the next census reads the same files and
two censuses compare line by line. --resample picks a new one.

Text escaping, so that a token never breaks a line: a backslash is written \\\\,
and a tab, a line feed or any character that is not printable ASCII is written
\\u{<lower-case hex>}. Nothing else follows a backslash.

.h files: C, C++ and Objective-C share the extension. Each header goes to one
grammar: Objective-C if it holds @interface / @implementation / @protocol / @end /
#import; else C++ if it holds class / namespace / template< / access specifiers /
`using namespace` / `std::`; else the language most of the project's sources are
written in (by their extensions); else C. .m files go to Objective-C if they hold
Objective-C markers or #include/#import, else to MATLAB.

Usage:
  tools/census.py --root CORPUS --files-list LIST [LABEL ...]   (default: every parser)
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures as cf
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "bar"))
sys.path.insert(0, str(HERE))
import bar_check as bc  # noqa: E402
import realworld as rw  # noqa: E402
import node_types_diff as ntd  # noqa: E402

REPO = bc.REPO
OUT = REPO / "census"
SAMPLES = REPO / "target" / "census-samples"
CHUNK = 200
DEADLINE_MS = 10_000

OBJC = re.compile(rb"^\s*(@interface|@implementation|@protocol|@end\b|#import\b)", re.M)
CPP = re.compile(rb"^\s*(class\s+\w|struct\s+\w+\s*:\s*(public|private)|namespace\b|template\s*<|"
                 rb"public:|private:|protected:|using\s+namespace\b)|\bstd::", re.M)
SHARED = {"h": ("tree-sitter-c", "tree-sitter-cpp", "tree-sitter-objc"),
          "m": ("tree-sitter-objc", "tree-sitter-matlab")}
C_EXT, CPP_EXT, OBJC_EXT = {".c"}, {".cc", ".cpp", ".cxx", ".c++", ".hpp", ".hh", ".hxx"}, {".m", ".mm"}


def esc(s: str) -> str:
    out = []
    for ch in s:
        o = ord(ch)
        if ch == "\\":
            out.append("\\\\")
        elif 0x20 <= o <= 0x7E:
            out.append(ch)
        else:
            out.append(f"\\u{{{o:x}}}")
    return "".join(out)


def unhex(h: str) -> str:
    if h == "-":
        return "-"
    if h == "=":
        return ""
    return bytes.fromhex(h).decode("utf-8", "surrogateescape")


def language_name(label: str) -> str:
    return label.split("/")[-1].removeprefix("tree-sitter-")


def file_type(name: str, types: list[str]) -> str:
    """The file type (ending or exact name) that assigned this file to the grammar."""
    for t in sorted(types, key=len, reverse=True):
        if name == t and rw.exact_name(t):
            return t
        if name.endswith("." + t):
            return "." + t
    return "?"


class Assigner:
    """Decides which grammar a shared-extension file (.h, .m) belongs to."""

    def __init__(self, root: Path, all_files: list[str]):
        self.root = root
        self.project_langs: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
        for f in all_files:
            ext = os.path.splitext(f)[1]
            proj = f.split("/", 1)[0]
            if ext in C_EXT:
                self.project_langs[proj]["tree-sitter-c"] += 1
            elif ext in CPP_EXT:
                self.project_langs[proj]["tree-sitter-cpp"] += 1
            elif ext == ".mm":
                self.project_langs[proj]["tree-sitter-objc"] += 1

    def owner(self, rel: str) -> str | None:
        ext = os.path.splitext(rel)[1].lstrip(".")
        if ext not in SHARED or os.path.basename(rel) != os.path.basename(rel).rstrip():
            return None
        try:
            data = open(self.root / rel, "rb").read(256 * 1024)
        except OSError:
            return None
        if ext == "m":
            return "tree-sitter-objc" if OBJC.search(data) or b"#include" in data else "tree-sitter-matlab"
        if OBJC.search(data):
            return "tree-sitter-objc"
        if CPP.search(data):
            return "tree-sitter-cpp"
        langs = self.project_langs.get(rel.split("/", 1)[0])
        if langs:
            top = langs.most_common(1)[0][0]
            return top
        return "tree-sitter-c"


def pick_sample(label: str, types: list[str], all_files: list[str], assigner: Assigner,
                max_files: int, resample: bool) -> tuple[list[str], list[str]]:
    lang = language_name(label)
    saved = SAMPLES / f"{lang}.txt"
    matching = []
    for f in all_files:
        name = os.path.basename(f)
        if not rw.matches_path(label, f, types):
            continue
        ext = os.path.splitext(name)[1].lstrip(".")
        if ext in SHARED and label in SHARED[ext] and assigner.owner(f) != label:
            continue
        matching.append(f)
    matching.sort()
    if saved.exists() and not resample:
        keep = set(matching)
        sample = [l.rstrip("\n") for l in open(saved) if l.rstrip("\n") in keep]
        if sample:
            return sample, matching
    if len(matching) > max_files:
        step = len(matching) / max_files
        sample = [matching[int(i * step)] for i in range(max_files)]
    else:
        sample = matching
    SAMPLES.mkdir(parents=True, exist_ok=True)
    saved.write_text("\n".join(sample) + "\n")
    return sample, matching


def run_census(exe: Path, files: list[str], jobs: int) -> dict:
    chunks = [files[i:i + CHUNK] for i in range(0, len(files), CHUNK)]

    def one(chunk):
        res = subprocess.run([exe, "census", str(DEADLINE_MS)], input="\n".join(chunk) + "\n",
                             capture_output=True, text=True, errors="replace")
        if res.returncode:
            raise RuntimeError(f"census failed (exit {res.returncode}): {res.stderr[-300:]}")
        return chunk, res.stdout

    kinds, forms, errs = collections.Counter(), collections.Counter(), collections.Counter()
    kfiles, ffiles, efiles = collections.Counter(), collections.Counter(), collections.Counter()
    summary = collections.Counter()
    error_files = []
    with cf.ThreadPoolExecutor(max_workers=jobs) as pool:
        for chunk, out in pool.map(one, chunks):
            for line in out.splitlines():
                f = line.split("\t")
                if f[0] == "X":
                    error_files.append(chunk[int(f[1])])
                elif f[0] == "K":
                    key = (unhex(f[1]), f[2])
                    kinds[key] += int(f[3]); kfiles[key] += int(f[4])
                elif f[0] == "F":
                    key = (unhex(f[1]), unhex(f[2]), unhex(f[3]), f[4])
                    forms[key] += int(f[5]); ffiles[key] += int(f[6])
                elif f[0] == "E":
                    key = (unhex(f[1]), unhex(f[2]))
                    errs[key] += int(f[3]); efiles[key] += int(f[4])
                elif f[0] == "S":
                    for name, v in zip(("files", "with_error", "with_missing", "cancelled"), f[1:]):
                        summary[name] += int(v)
    return {"kinds": (kinds, kfiles), "forms": (forms, ffiles), "errors": (errs, efiles), "summary": summary,
            "error_files": error_files}


def error_causes(label: str, root: Path, error_files: list[str]) -> collections.Counter:
    """Why each file with an ERROR has one, by realworld.py's rules: `grammar?` when the grammar is
    the suspect, otherwise a cause outside it (not valid input: invalid, fixture, template, ...)."""
    causes = collections.Counter()
    for f in error_files:
        try:
            data = open(f, "rb").read()
        except OSError:
            causes["unreadable"] += 1
            continue
        causes[rw.categorize(label, os.path.relpath(f, root), data)] += 1
    return causes


def write_tsv(path: Path, header: list[str], rows: list[list]) -> None:
    lines = ["\t".join(header)] + ["\t".join(str(c) for c in r) for r in rows]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True).stdout.strip()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("labels", nargs="*")
    ap.add_argument("--root", required=True, type=Path)
    ap.add_argument("--files-list", type=Path)
    ap.add_argument("--max-files", type=int, default=50_000)
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 4) // 2))
    ap.add_argument("--resample", action="store_true", help="choose a new sample instead of reusing the saved one")
    ap.add_argument("--tag", help="label for this census (default: git describe of the repo)")
    ap.add_argument("--corpus-name", default="local real-world corpus",
                    help="how the corpus is described in header.txt (never a path)")
    args = ap.parse_args()

    root = args.root.resolve()
    if args.files_list:
        all_files = [l.rstrip("\n").removeprefix("./") for l in open(args.files_list, errors="replace")]
    else:
        all_files = [str(p.relative_to(root)) for p in root.rglob("*") if p.is_file() and ".git" not in p.parts]
    parsers = {p.label: p for p in bc.discover(sorted(REPO.glob("tree-sitter-*")))}
    labels = args.labels or [l for l in rw.FILE_TYPES if l in parsers]
    assigner = Assigner(root, all_files)
    rt = bc.runtime_dir(None)
    bc.BUILD.mkdir(parents=True, exist_ok=True)
    rt_objs = bc.build_runtime(rt)
    tag = args.tag or git("describe", "--tags", "--always", "--dirty") or "untagged"
    commit = git("rev-parse", "HEAD")
    date = datetime.date.today().isoformat()

    for label in labels:
        if label not in parsers or label not in rw.FILE_TYPES:
            print(f"skip {label}: no parser or no file-type map", file=sys.stderr)
            continue
        p = parsers[label]
        types = list(rw.FILE_TYPES[label])
        for ext, owners in SHARED.items():  # every grammar that can own a shared extension is offered it
            if label in owners and ext not in types:
                types.append(ext)
        lang = language_name(label)
        sample, matching = pick_sample(label, types, all_files, assigner, args.max_files, args.resample)
        if not sample:
            print(f"{lang}: no files in the corpus", file=sys.stderr)
            continue
        bins = bc.build_parser(p, rt, rt_objs)
        if "error" in bins:
            print(f"{lang}: build failed: {bins['error'][:200]}", file=sys.stderr)
            continue
        res = run_census(bins["rel"]["exe"], [str(root / f) for f in sample], args.jobs)

        out = OUT / lang / tag
        if out.exists():
            shutil.rmtree(out)
        out.mkdir(parents=True)
        kinds, kfiles = res["kinds"]
        write_tsv(out / "kinds.tsv", ["kind", "named", "nodes", "files"],
                  sorted([[esc(k), n, kinds[(k, n)], kfiles[(k, n)]] for (k, n) in kinds]))
        forms, ffiles = res["forms"]
        write_tsv(out / "forms.tsv", ["parent_kind", "field", "child_kind", "named", "nodes", "files"],
                  sorted([[esc(a), esc(b), esc(c), n, forms[(a, b, c, n)], ffiles[(a, b, c, n)]]
                          for (a, b, c, n) in forms]))
        errs, efiles = res["errors"]
        s = res["summary"]
        rows = sorted([[esc(a), esc(b), errs[(a, b)], efiles[(a, b)]] for (a, b) in errs])
        causes = error_causes(label, root, res["error_files"])
        suspect = causes.get("grammar?", 0)
        outside = sum(causes.values()) - suspect
        valid = s["files"] - outside
        clean = s["files"] - s["with_error"]
        rows += [["files_with_ERROR", "", "", s["with_error"]],
                 ["files_with_ERROR_grammar_suspect", "", "", suspect],
                 ["files_with_ERROR_not_valid_input", "", "", outside],
                 ["files_with_MISSING", "", "", s["with_missing"]]]
        write_tsv(out / "errors.tsv", ["parent_kind", "field", "errors", "files"], rows)
        corpus_types = collections.Counter(file_type(os.path.basename(f), types) for f in matching)
        sample_types = collections.Counter(file_type(os.path.basename(f), types) for f in sample)
        write_tsv(out / "files.tsv", ["file_type", "files_in_corpus", "files_in_census"],
                  sorted([[esc(t), corpus_types[t], sample_types[t]] for t in set(corpus_types) | set(sample_types)]))

        nt_path = p.src / "node-types.json"
        shutil.copy(nt_path, out / "node-types.json")
        latest = OUT / lang / "latest"
        prev_nt = latest / "node-types.json" if latest.exists() else None
        if prev_nt and prev_nt.exists() and latest.resolve() != out.resolve():
            d = ntd.diff(json.loads(prev_nt.read_text()), json.loads(nt_path.read_text()))
            prev_tag = latest.resolve().name
            body = (ntd.render(lang, d, "changed") if not ntd.is_empty(d) else [f"### {lang}", "", "Unchanged.", ""])
            (out / "changes.md").write_text(f"# Node-type changes for {lang}: {prev_tag} → {tag}\n\n" + "\n".join(body))
        else:
            (out / "changes.md").write_text(f"# Node-type changes for {lang}\n\nFirst census of this language.\n")
        cargo = (p.crate / "Cargo.toml") if p.crate else None
        crate = ""
        if cargo and cargo.exists():
            meta = bc.tomllib.loads(cargo.read_text()).get("package", {})
            crate = f"{meta.get('name')} {meta.get('version')}"
        shared = [e for e, owners in SHARED.items() if label in owners]
        header = [
            f"grammar\t{lang} ({label})",
            f"crate\t{crate}",
            f"tag\t{tag}",
            f"commit\t{commit}",
            f"corpus\t{args.corpus_name}: {len(matching)} files match this grammar's file types",
            f"census\t{s['files']} files parsed" + (f", {s['cancelled']} more cancelled after {DEADLINE_MS // 1000} s"
                                                   if s["cancelled"] else ""),
            f"sample\tevery matching file sorted by path, evenly spaced down to at most {args.max_files}; "
            f"the same files are reused from one tag to the next",
            f"missing\tMISSING nodes (zero-width placeholders) are not counted as kinds or forms; "
            f"ERROR nodes are counted as the kind ERROR",
            f"errors\t{s['with_error']} files with ERROR: {suspect} where the grammar is the suspect, {outside} that "
            f"are not valid input for it ("
            + (", ".join(f"{k} {v}" for k, v in sorted(causes.items()) if k != "grammar?") or "none")
            + "; classified by tools/bar/realworld.py)",
            f"clean\t{100 * clean / max(1, s['files']):.2f}% of all files, "
            + (f"{100 * clean / valid:.2f}% of valid files ({valid} valid)" if valid else "no valid files"),
            f"date\t{date}",
        ]
        if shared:
            header.append("shared\t" + "; ".join(
                f".{e} files are assigned by content and project (see tools/census.py)" for e in shared))
        (out / "header.txt").write_text("\n".join(header) + "\n")
        if latest.is_symlink() or latest.exists():
            latest.unlink()
        latest.symlink_to(tag)
        print(f"{lang}: {s['files']} files, {len(kinds)} kinds, {len(forms)} forms, "
              f"{s['with_error']} files with ERROR ({suspect} grammar suspect), {s['with_missing']} with MISSING; "
              + (f"clean {100 * clean / valid:.2f}% of valid" if valid else "no valid files"), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
