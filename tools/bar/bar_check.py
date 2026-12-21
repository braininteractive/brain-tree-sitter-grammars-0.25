#!/usr/bin/env python3
"""Check the grammars of this collection against the quality bar.

For every generated parser (a `src/parser.c` carrying a LANGUAGE_VERSION line)
under the given grammar directories (default: every `tree-sitter-*` dir):

  static       ABI, node-types.json, scanner language, licence (Cargo.toml +
               licence file, permissive), Rust binding shape (tree-sitter-language,
               LanguageFn, no `tree-sitter` dependency), supertypes, comment kinds,
               standard field names, string-part kinds, injections.scm
  symbols      every global symbol of parser.o/scanner.o; collisions across the
               collection; globals not prefixed `tree_sitter_<name>`; mutable
               static data in the scanner (state kept outside serialization)
  hostile      empty file, NUL bytes, random non-UTF-8 bytes, 100k-deep nesting,
               10 MB lines/tokens, smoke files salted with NUL / bad UTF-8 — run
               under AddressSanitizer + UBSan; and a 50 MB file (optimised build)
  determinism  each smoke file parsed in 8 threads, twice per parser (reuse), and
               in two processes — all trees must be identical
  smoke        each file of test/corpus_smoke parses with zero ERROR/MISSING nodes
  locality     one error planted mid-file in each smoke file; share of the other
               named nodes that are lost (no longer found, or now inside ERROR)

The harness (tools/bar/harness.c) links the tree-sitter C runtime 0.25.10 from
the local cargo registry (override with --runtime; builds are kept per runtime).

Usage:
  tools/bar/bar_check.py                         # whole collection, all checks
  tools/bar/bar_check.py tree-sitter-json --checks static,symbols
  tools/bar/bar_check.py --quick                 # skip the 10 MB and 50 MB inputs
Writes target/bar-check/report.json and report.md.
"""

from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import os
import random
import re
import shutil
import subprocess
import sys
import time
import sys
if sys.version_info < (3, 11):
    sys.exit(f"needs Python 3.11+ (tomllib); this is {sys.version.split()[0]} - run it with python3.11 or newer")
import tomllib
from dataclasses import dataclass, field
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
BUILD = REPO / "target" / "bar-check"
SKIP_DIRS = {"node_modules", "target", "build", ".git", "test", "tests", "examples", "prebuilds"}

PERMISSIVE = {"MIT", "MIT-0", "APACHE-2.0", "BSD-2-CLAUSE", "BSD-3-CLAUSE", "ISC", "0BSD", "CC0-1.0",
              "UNLICENSE", "ZLIB", "WTFPL", "BSL-1.0"}
COPYLEFT = re.compile(r"\b(A?GPL|LGPL|MPL|EPL|EUPL|CDDL|OSL)", re.I)
STANDARD_FIELDS = ["name", "body", "parameters", "return_type", "type", "value", "arguments", "receiver",
                   "object", "condition", "left", "right", "operator", "alias", "path", "source"]
PLANTED_ERROR = b"\n)]}?!@\n"
SANITIZER = re.compile(r"ERROR: AddressSanitizer|runtime error:|SUMMARY: UndefinedBehaviorSanitizer")


# ------------------------------------------------------------------ model

@dataclass
class Parser:
    name: str            # tree_sitter_<name> suffix
    symbol: str          # tree_sitter_<name>
    src: Path            # .../src
    crate: Path | None   # dir holding the Cargo.toml that builds it
    grammar_dir: Path    # top-level tree-sitter-* dir
    result: dict = field(default_factory=dict)

    @property
    def label(self) -> str:
        rel = self.src.parent.relative_to(REPO)
        return str(rel)


def head(path: Path, n: int = 4096) -> str:
    with open(path, "rb") as f:
        return f.read(n).decode("utf-8", "replace")


def tail(path: Path, n: int = 65536) -> str:
    with open(path, "rb") as f:
        f.seek(0, os.SEEK_END)
        f.seek(max(0, f.tell() - n))
        return f.read().decode("utf-8", "replace")


def discover(dirs: list[Path]) -> list[Parser]:
    found = []
    for gdir in dirs:
        for root, subdirs, files in os.walk(gdir):
            subdirs[:] = [d for d in subdirs if d not in SKIP_DIRS]
            if not (root.endswith("/src") and "parser.c" in files):
                continue
            pc = Path(root) / "parser.c"
            if "LANGUAGE_VERSION" not in head(pc):
                continue  # hand-written helper named parser.c (e.g. rst's scanner)
            m = re.findall(r"TSLanguage \*(tree_sitter_\w+)\(void\)", tail(pc))
            if not m:
                continue
            symbol = m[-1]
            crate = None
            d = pc.parent.parent
            while True:
                if (d / "Cargo.toml").exists():
                    crate = d
                    break
                if d == REPO or d == d.parent:
                    break  # walk up to the crate even when a sub-grammar dir was given
                d = d.parent
            lib = crate / "bindings" / "rust" / "lib.rs" if crate else None
            if lib and lib.exists() and symbol not in lib.read_text():
                continue  # a build-time helper grammar (e.g. YAML's schema sub-grammars), not shipped
            found.append(Parser(symbol[len("tree_sitter_"):], symbol, pc.parent, crate, gdir))
    return sorted(found, key=lambda p: p.label)


# ------------------------------------------------------------------ static

def licence_ok(expr: str) -> bool:
    if not expr or COPYLEFT.search(expr):
        return False
    tokens = [t for t in re.split(r"\s+(?:OR|AND|WITH)\s+|[()/]", expr.upper()) if t.strip()]
    return bool(tokens) and all(t.strip() in PERMISSIVE for t in tokens)


def static_checks(p: Parser) -> dict:
    r: dict = {}
    m = re.search(r"#define LANGUAGE_VERSION (\d+)", head(p.src / "parser.c"))
    r["abi"] = int(m.group(1)) if m else None
    nt_path = p.src / "node-types.json"
    r["node_types"] = nt_path.exists()
    scanners = [s for s in ("scanner.c", "scanner.cc", "scanner.cpp") if (p.src / s).exists()]
    r["scanner"] = "none" if not scanners else ("c" if scanners == ["scanner.c"] else "c++")

    if r["node_types"]:
        nt = json.loads(nt_path.read_text())
        named = [e for e in nt if e.get("named")]
        r["named_kinds"] = len(named)
        r["supertypes"] = sorted(e["type"] for e in named if "subtypes" in e)
        fields = {f for e in named for f in e.get("fields", {})}
        r["field_count"] = len(fields)
        r["standard_fields"] = [f for f in STANDARD_FIELDS if f in fields]
        kinds = [e["type"] for e in named]
        r["comment_kinds"] = sorted(k for k in kinds if "comment" in k)
        r["escape_kinds"] = sorted(k for k in kinds if "escape" in k)
        r["interpolation_kinds"] = sorted(
            k for k in kinds if any(s in k for s in ("interpolation", "substitution", "template_")))
        r["string_content_kinds"] = sorted(
            k for k in kinds if any(s in k for s in ("string_content", "string_fragment", "string_value")))

    crate = p.crate
    r["crate_dir"] = str(crate.relative_to(REPO)) if crate else None
    if crate:
        cargo = tomllib.loads((crate / "Cargo.toml").read_text())
        pkg = cargo.get("package", {})
        r["crate"] = pkg.get("name")
        r["version"] = pkg.get("version")
        r["licence"] = pkg.get("license") or (f"file:{pkg['license-file']}" if "license-file" in pkg else None)
        r["links"] = pkg.get("links")
        deps = cargo.get("dependencies", {})
        r["dep_tree_sitter_language"] = "tree-sitter-language" in deps
        ts_dep = deps.get("tree-sitter")
        r["dep_tree_sitter"] = (False if ts_dep is None else
                                "optional" if isinstance(ts_dep, dict) and ts_dep.get("optional") else True)
        lib = crate / "bindings" / "rust" / "lib.rs"
        r["language_fn"] = lib.exists() and "LanguageFn" in lib.read_text()
        r["authors"] = pkg.get("authors", [])
    lic_files = []
    for d in {p.src.parent, crate or p.grammar_dir, p.grammar_dir}:
        lic_files += [x.name for x in d.iterdir() if re.match(r"(LICEN[CS]E|COPYING)", x.name, re.I)]
    r["licence_files"] = sorted(set(lic_files))
    r["licence_permissive"] = licence_ok(r.get("licence") or "")

    inj = []
    for d in {p.src.parent, crate or p.grammar_dir, p.grammar_dir}:
        q = d / "queries"
        if q.is_dir():
            inj += [str(x.relative_to(REPO)) for x in q.rglob("injections.scm")]
    r["injections"] = sorted(set(inj))

    problems = []
    if r["abi"] != 15:
        problems.append(f"ABI {r['abi']}")
    if not r["node_types"]:
        problems.append("no node-types.json")
    if r["scanner"] == "c++":
        problems.append("C++ scanner")
    if not crate:
        problems.append("no Cargo.toml")
    else:
        if not r["licence"]:
            problems.append("no licence in Cargo.toml")
        elif not r["licence_permissive"]:
            problems.append(f"licence {r['licence']}")
        if not r["dep_tree_sitter_language"]:
            problems.append("no tree-sitter-language dependency")
        if r["dep_tree_sitter"] is True:
            problems.append("depends on tree-sitter")
        if not r["language_fn"]:
            problems.append("no LanguageFn binding")
    if not r["licence_files"]:
        problems.append("no licence file")
    r["problems"] = problems
    return r


# ------------------------------------------------------------------ build

def runtime_dir(arg: str | None) -> Path:
    if arg:
        return Path(arg)
    hits = sorted(Path.home().glob(".cargo/registry/src/*/tree-sitter-0.25.10"))
    if not hits:
        sys.exit("tree-sitter 0.25.10 sources not found in ~/.cargo/registry; pass --runtime")
    return hits[0]


VARIANTS = {
    "asan": {"cflags": ["-O1", "-g", "-fsanitize=address,undefined", "-fno-omit-frame-pointer"],
             "parser_opt": "-O0", "ldflags": ["-fsanitize=address,undefined"]},
    "rel": {"cflags": ["-O2"], "parser_opt": "-O2", "ldflags": []},
}


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def build_runtime(rt: Path) -> dict:
    # One object per runtime source dir, so that --runtime never reuses another runtime's build.
    out = {}
    for v, cfg in VARIANTS.items():
        obj = BUILD / f"runtime-{rt.resolve().name}-{v}.o"
        if not obj.exists():
            res = run(["cc", "-c", "-std=c11", "-w", *cfg["cflags"], "-I", rt / "include", "-I", rt / "src",
                       rt / "src" / "lib.c", "-o", obj])
            if res.returncode:
                sys.exit(f"runtime build failed:\n{res.stderr}")
        out[v] = obj
    return out


def source_key(src: Path) -> str:
    """Identity of a source tree: its absolute path plus every file's name, size and mtime."""
    import hashlib
    h = hashlib.sha256(str(src.resolve()).encode())
    for f in sorted(x for x in src.rglob("*") if x.is_file()):
        st = f.stat()
        h.update(f"{f.relative_to(src)}\0{st.st_size}\0{st.st_mtime_ns}\n".encode())
    return h.hexdigest()


def newest_mtime(d: Path) -> float:
    return max((f.stat().st_mtime for f in d.rglob("*") if f.is_file()), default=0)


def build_parser(p: Parser, rt: Path, rt_objs: dict) -> dict:
    """Compile parser/scanner objects and harness binaries; return paths or an error."""
    bdir = BUILD / "parsers" / p.label.replace("/", "__")
    bdir.mkdir(parents=True, exist_ok=True)
    stamp = max(newest_mtime(p.src), (HERE / "harness.c").stat().st_mtime)
    # The cache is keyed by the exact sources and the runtime, not by the label: two
    # different source dirs (e.g. a crates.io release and a pre-change snapshot) built
    # under the same label, or one source dir linked with two runtimes, never share binaries.
    key = f"{source_key(p.src)}\n{rt.resolve()}"
    key_file = bdir / "source.key"
    if not key_file.exists() or key_file.read_text() != key:
        # other sources: nothing built from the old ones may be reused
        for old in [*bdir.glob("harness-*"), *bdir.glob("parser-*.o"), *bdir.glob("scanner-*.o")]:
            old.unlink()
        key_file.write_text(key)
    out = {}
    for v, cfg in VARIANTS.items():
        exe = bdir / f"harness-{v}"
        objs = {"parser": bdir / f"parser-{v}.o", "scanner": bdir / f"scanner-{v}.o"}
        out[v] = {"exe": exe, **objs}
        if exe.exists() and exe.stat().st_mtime > stamp:
            continue
        # The key covers every source file, so objects that exist were built from these very
        # sources: a change to harness.c alone relinks the harness without recompiling parser.c.
        # Each object is written under a temporary name and renamed once complete.
        common = ["cc", "-c", "-std=c11", "-w", "-I", p.src, "-I", rt / "include"]
        steps = []
        if not objs["parser"].exists():
            steps.append(([*common, *cfg["cflags"], cfg["parser_opt"], p.src / "parser.c"], objs["parser"]))
        link = [objs["parser"]]
        if (p.src / "scanner.c").exists():
            if not objs["scanner"].exists():
                steps.append(([*common, *cfg["cflags"], p.src / "scanner.c"], objs["scanner"]))
            link.append(objs["scanner"])
        elif objs["scanner"].exists():
            objs["scanner"].unlink()
        hobj = bdir / f"harness-{v}.o"
        steps.append(([*common, *cfg["cflags"], f"-DLANG_FN={p.symbol}", HERE / "harness.c"], hobj))
        steps.append((["cc", *cfg["ldflags"], hobj, *link, rt_objs[v]], exe))
        for cmd, target in steps:
            tmp = target.with_name(target.name + ".tmp")
            res = run([*cmd, "-o", tmp])
            if res.returncode:
                tmp.unlink(missing_ok=True)
                return {"error": f"{' '.join(map(str, cmd[:3]))} ...: {res.stderr[-800:]}"}
            tmp.replace(target)
    return out


# ------------------------------------------------------------------ symbols

def symbols(objs: dict) -> dict:
    glob, mutable = [], []
    for kind in ("parser", "scanner"):
        o = objs[kind]
        if not o.exists():
            continue
        for line in run(["nm", "-gU", o]).stdout.splitlines():
            parts = line.split()
            if len(parts) >= 3:
                glob.append(parts[-1].lstrip("_") if parts[-1].startswith("_") else parts[-1])
        if kind == "scanner":
            for line in run(["nm", "-m", o]).stdout.splitlines():
                if re.search(r"\(__DATA,__(data|bss|common)\)", line):
                    mutable.append(line.split()[-1].lstrip("_"))
    return {"globals": sorted(set(glob)), "scanner_mutable_data": sorted(set(mutable))}


# ------------------------------------------------------------------ inputs

def generic_inputs(quick: bool) -> dict[str, Path]:
    d = BUILD / "inputs"
    d.mkdir(parents=True, exist_ok=True)
    rnd = random.Random(13)
    specs = {
        "empty": lambda: b"",
        "nul_1mb": lambda: b"\0" * (1 << 20),
        "random_bytes_1mb": lambda: rnd.randbytes(1 << 20),
        "deep_paren_100k": lambda: b"(" * 100_000 + b")" * 100_000,
        "deep_bracket_100k": lambda: b"[" * 100_000 + b"]" * 100_000,
        "deep_brace_100k": lambda: b"{" * 100_000 + b"}" * 100_000,
        "deep_tag_50k": lambda: b"<a>" * 50_000 + b"</a>" * 50_000,
        "unclosed_paren_200k": lambda: b"(" * 200_000,
        "deep_indent_2k": lambda: b"".join(b" " * i + b"a:\n" for i in range(2_000)),
        "error_storm_20k_lines": lambda: b"<a> ) ] }\n" * 20_000,
    }
    if not quick:
        specs["long_token_10mb"] = lambda: b"a" * (10 << 20)
        specs["long_string_10mb"] = lambda: b'x = "' + b"a" * (10 << 20) + b'"\n'
    out = {}
    for name, make in specs.items():
        path = d / name
        if not path.exists():
            path.write_bytes(make())
        out[name] = path
    return out


def smoke_files(p: Parser) -> list[Path]:
    """Smoke files that belong to this parser (tree-sitter.json file-types decide when several parsers share a dir)."""
    base = p.crate or p.grammar_dir
    dirs = [d for d in {p.src.parent / "test" / "corpus_smoke", base / "test" / "corpus_smoke",
                        p.grammar_dir / "test" / "corpus_smoke"} if d.is_dir()]
    files = sorted({f for d in dirs for f in d.rglob("*") if f.is_file()})
    tsj = base / "tree-sitter.json"
    if tsj.exists() and files:
        try:
            grammars = json.loads(tsj.read_text()).get("grammars", [])
        except json.JSONDecodeError:
            grammars = []
        if len(grammars) > 1:
            mine = [g for g in grammars if (base / (g.get("path") or ".")).resolve() == p.src.parent.resolve()]
            types = set(mine[0].get("file-types") or []) if mine else set()
            # A file belongs to this parser if its extension (or full name) is one of the
            # parser's file-types. Several parsers may claim the same extension
            # (e.g. php / php_only): a `<parser-name>.` prefix on the file name settles it.
            claimed = [f for f in files if f.suffix.lstrip(".") in types or f.name in types]
            names = {g.get("name") for g in grammars}
            prefixed = [f for f in claimed if any(f.name.startswith(n + ".") or f.name.startswith(n + "_") for n in names)]
            if prefixed:
                claimed = [f for f in claimed if f.name.startswith(p.name + ".") or f.name.startswith(p.name + "_")
                           or not any(f.name.startswith(n + ".") or f.name.startswith(n + "_") for n in names)]
            files = claimed
    return files


def salted(data: bytes, salt: bytes, n: int = 5) -> bytes:
    if not data:
        return salt
    step = max(1, len(data) // (n + 1))
    parts, last = [], 0
    for i in range(1, n + 1):
        parts += [data[last:i * step], salt]
        last = i * step
    return b"".join(parts) + data[last:]


def smoke_inputs(p: Parser, files: list[Path], quick: bool) -> dict[str, Path]:
    if not files:
        return {}
    d = BUILD / "parsers" / p.label.replace("/", "__") / "inputs"
    d.mkdir(parents=True, exist_ok=True)
    corpus = b"\n".join(f.read_bytes() for f in files)
    specs = {
        "smoke_with_nul": salted(corpus, b"\0"),
        "smoke_with_bad_utf8": salted(corpus, b"\xff\xfe\xc3\x28\xe2\x82"),
        "smoke_one_line": corpus.replace(b"\n", b" ") * max(1, (1 << 20) // max(1, len(corpus))),
    }
    out = {}
    for name, data in specs.items():
        path = d / name
        path.write_bytes(data)
        out[name] = path
    if not quick:
        big = d / "big_50mb"
        reps = (50 << 20) // max(1, len(corpus) + 1) + 1
        with open(big, "wb") as f:
            for _ in range(reps):
                f.write(corpus + b"\n")
        out["big_50mb"] = big
    return out


# ------------------------------------------------------------------ runs

def harness(exe: Path, args: list, timeout: float) -> dict:
    t0 = time.monotonic()
    try:
        res = subprocess.run([exe, *map(str, args)], capture_output=True, timeout=timeout,
                             env={**os.environ, "ASAN_OPTIONS": "detect_leaks=0:abort_on_error=0",
                                  "UBSAN_OPTIONS": "print_stacktrace=1"})
    except subprocess.TimeoutExpired:
        return {"status": "timeout", "secs": round(time.monotonic() - t0, 1)}
    secs = round(time.monotonic() - t0, 2)
    err = res.stderr.decode("utf-8", "replace")
    out = {"secs": secs}
    if SANITIZER.search(err):
        line = next((l for l in err.splitlines() if SANITIZER.search(l)), "")
        out.update(status="sanitizer", detail=line.strip()[:300])
    elif res.returncode < 0:
        out.update(status="crash", detail=f"signal {-res.returncode}")
    elif res.returncode:
        out.update(status="fail", detail=f"exit {res.returncode}: {err.strip()[-300:]}")
    else:
        out["status"] = "ok"
    stdout = res.stdout.decode("utf-8", "replace")
    if args[0] == "nodes":
        out["nodes"] = stdout
    else:
        try:
            out["stats"] = json.loads(stdout.strip().splitlines()[-1])
        except (json.JSONDecodeError, IndexError):
            pass
    return out


def locality(exe: Path, f: Path, scratch: Path) -> dict:
    data = f.read_bytes()
    lines = data.split(b"\n")
    if len(lines) < 3:
        return {"file": f.name, "skipped": "too short"}
    mid = len(lines) // 2
    k = len(b"\n".join(lines[:mid])) + 1 if mid else 0
    mutated = data[:k] + PLANTED_ERROR + data[k:]
    mpath = scratch / f"planted_{f.name}"
    mpath.write_bytes(mutated)
    a = harness(exe, ["nodes", f], 60)
    b = harness(exe, ["nodes", mpath], 60)
    st = harness(exe, ["stats", mpath], 60).get("stats", {})
    if a["status"] != "ok" or b["status"] != "ok":
        return {"file": f.name, "error": a.get("detail") or b.get("detail") or "run failed"}
    if not st.get("has_error"):
        return {"file": f.name, "detected": False}
    shift = len(PLANTED_ERROR)
    found, clean = set(), set()
    for line in b["nodes"].splitlines():
        kind, s, e, in_err = line.split("\t")
        if kind != "ERROR":
            found.add((kind, int(s), int(e)))
            if in_err == "0":
                clean.add((kind, int(s), int(e)))
    considered = lost = orphaned = 0
    for line in a["nodes"].splitlines():
        kind, s, e, _ = line.split("\t")
        s, e = int(s), int(e)
        if s < k < e or (s == e == k):
            continue  # ancestors of the insertion point necessarily change
        key = (kind, s, e) if e <= k else (kind, s + shift, e + shift)
        considered += 1
        if key not in found:
            lost += 1
        elif key not in clean:
            orphaned += 1
    pct = (lambda n: round(100 * n / considered, 2) if considered else 0.0)
    return {"file": f.name, "detected": True, "considered": considered, "lost": lost, "lost_pct": pct(lost),
            "inside_error": orphaned, "inside_error_pct": pct(orphaned)}


def dynamic_checks(p: Parser, bins: dict, checks: set, quick: bool, gen: dict) -> dict:
    r: dict = {}
    files = smoke_files(p)
    r["smoke_files"] = len(files)
    asan, rel = bins["asan"]["exe"], bins["rel"]["exe"]

    if "smoke" in checks:
        bad = []
        for f in files:
            res = harness(asan, ["stats", f], 60)
            st = res.get("stats", {})
            if res["status"] != "ok" or st.get("has_error"):
                bad.append({"file": f.name, "status": res["status"], "errors": st.get("errors"),
                            "missing": st.get("missing"), "detail": res.get("detail")})
        r["smoke_failures"] = bad

    if "hostile" in checks:
        hostile = {}
        inputs = dict(gen)
        inputs.update(smoke_inputs(p, files, quick))
        for name, path in inputs.items():
            size_mb = path.stat().st_size / 1e6
            res = harness(rel, ["stats", path], 300 if name == "big_50mb" else 60)
            st = res.get("stats", {})
            if st.get("ms"):
                res["mb_per_s"] = round(size_mb / max(st["ms"] / 1e3, 1e-6), 2)
            budget = max(5.0, 2.0 * size_mb)  # floor: 0.5 MB/s, never worse than 5 s
            if res["status"] == "ok" and st.get("ms", 0) / 1e3 > budget:
                res.update(status="slow", detail=f"{st['ms'] / 1e3:.1f}s for {size_mb:.2f} MB")
            if res["status"] == "ok" and name != "big_50mb":
                a = harness(asan, ["stats", path], 300)
                if a["status"] != "ok":
                    res.update(status=f"asan-{a['status']}", detail=a.get("detail"))
            res.pop("nodes", None)
            hostile[name] = res
            if name == "big_50mb":
                path.unlink(missing_ok=True)  # 50 MB per parser: never keep it around
        r["hostile"] = hostile
        r["hostile_failures"] = sorted(n for n, v in hostile.items() if v["status"] != "ok")

    if "determinism" in checks:
        bad = []
        for f in files:
            t = harness(asan, ["threads", f, 8], 120)
            h1 = harness(rel, ["stats", f], 60).get("stats", {}).get("hash")
            h2 = harness(rel, ["stats", f], 60).get("stats", {}).get("hash")
            ta = harness(asan, ["stats", f], 60).get("stats", {}).get("hash")
            ok = t["status"] == "ok" and h1 == h2 == ta and t.get("stats", {}).get("hash") == ta
            if not ok:
                bad.append({"file": f.name, "threads": t["status"], "detail": t.get("detail"),
                            "process_hashes": [h1, h2, ta]})
        r["determinism_failures"] = bad

    if "locality" in checks and files:
        scratch = BUILD / "parsers" / p.label.replace("/", "__") / "planted"
        scratch.mkdir(parents=True, exist_ok=True)
        rows = [locality(rel, f, scratch) for f in files]
        measured = [x for x in rows if x.get("detected")]
        r["locality"] = rows
        if measured:
            tot_c = sum(x["considered"] for x in measured)
            tot_l = sum(x["lost"] for x in measured)
            r["locality_lost_pct"] = round(100 * tot_l / tot_c, 2) if tot_c else 0.0
            tot_o = sum(x["inside_error"] for x in measured)
            r["locality_inside_error_pct"] = round(100 * tot_o / tot_c, 2) if tot_c else 0.0
            r["locality_worst"] = max(measured, key=lambda x: x["lost_pct"])
        r["locality_undetected"] = sum(1 for x in rows if x.get("detected") is False)
    return r


# ------------------------------------------------------------------ report

def render(parsers: list[Parser], collisions: dict, args) -> str:
    out = ["# Grammar bar check", "",
           f"{len(parsers)} parsers · checks: {', '.join(sorted(args.checks))}"
           + (" · quick" if args.quick else ""), ""]
    if "symbols" in args.checks:
        out += ["## C symbol collisions", ""]
        if collisions:
            for sym, owners in sorted(collisions.items()):
                out.append(f"- `{sym}`: {', '.join(owners)}")
        else:
            out.append("None: every global symbol is defined by exactly one parser.")
        out.append("")
    out += ["## Per parser", "",
            "| Parser | Crate | ABI | Scanner | Licence | Problems | Hostile | Determinism | Smoke | After 1 planted error |",
            "|---|---|---|---|---|---|---|---|---|---|"]
    for p in parsers:
        r = p.result
        probs = list(r.get("problems", []))
        if r.get("build_error"):
            probs.append("build failed")
        hostile = ", ".join(r.get("hostile_failures", [])) or ("ok" if "hostile" in r else "–")
        det = (f"{len(r['determinism_failures'])} files differ" if r.get("determinism_failures")
               else ("ok" if "determinism_failures" in r else "–"))
        smoke = ("–" if "smoke_failures" not in r else
                 f"{r['smoke_files']} files" + (f", {len(r['smoke_failures'])} with errors" if r["smoke_failures"] else ", 0 errors"))
        loc = (f"{r['locality_lost_pct']}% lost, {r['locality_inside_error_pct']}% inside ERROR"
               if "locality_lost_pct" in r else "–")
        out.append(f"| {p.label} | {r.get('crate') or '–'} | {r.get('abi')} | {r.get('scanner')} | "
                   f"{r.get('licence') or '–'} | {'; '.join(probs) or 'none'} | {hostile} | {det} | {smoke} | {loc} |")
    out.append("")
    return "\n".join(out)


def main() -> int:
    global BUILD
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dirs", nargs="*", help="grammar dirs (default: every tree-sitter-* dir)")
    ap.add_argument("--checks", default="static,symbols,smoke,hostile,determinism,locality")
    ap.add_argument("--quick", action="store_true", help="skip the 10 MB and 50 MB inputs")
    ap.add_argument("--jobs", type=int, default=max(1, (os.cpu_count() or 4) // 2))
    ap.add_argument("--runtime", help="tree-sitter 0.25.x crate source dir (has lib/ include/ src/)")
    ap.add_argument("--out", default=str(BUILD), help="report directory")
    ap.add_argument("--build", default=str(BUILD),
                    help="build directory (objects, harnesses, generated inputs); give each concurrent run its own")
    args = ap.parse_args()
    BUILD = Path(args.build).resolve()
    args.checks = set(args.checks.split(","))

    dirs = [Path(d).resolve() for d in args.dirs] or sorted(REPO.glob("tree-sitter-*"))
    parsers = discover([d for d in dirs if d.is_dir()])
    if not parsers:
        sys.exit("no parsers found")
    BUILD.mkdir(parents=True, exist_ok=True)
    needs_build = args.checks & {"symbols", "smoke", "hostile", "determinism", "locality"}
    rt = runtime_dir(args.runtime) if needs_build else None
    rt_objs = build_runtime(rt) if needs_build else {}
    gen = generic_inputs(args.quick) if "hostile" in args.checks else {}

    def work(p: Parser) -> Parser:
        p.result.update(static_checks(p))
        if needs_build:
            bins = build_parser(p, rt, rt_objs)
            if "error" in bins:
                p.result["build_error"] = bins["error"]
                return p
            if "symbols" in args.checks:
                p.result.update(symbols(bins["rel"]))
            p.result.update(dynamic_checks(p, bins, args.checks, args.quick, gen))
        print(f"  done {p.label}", file=sys.stderr, flush=True)
        return p

    with cf.ThreadPoolExecutor(max_workers=args.jobs) as pool:
        parsers = list(pool.map(work, parsers))

    collisions = {}
    if "symbols" in args.checks:
        owners: dict[str, list[str]] = {}
        for p in parsers:
            for s in p.result.get("globals", []):
                owners.setdefault(s, []).append(p.label)
            prefix = p.symbol
            stray = [s for s in p.result.get("globals", []) if not (s == prefix or s.startswith(prefix + "_"))]
            if stray:
                p.result.setdefault("problems", []).append(f"unprefixed globals: {', '.join(stray[:6])}")
            if p.result.get("scanner_mutable_data"):
                p.result.setdefault("problems", []).append(
                    "scanner mutable statics: " + ", ".join(p.result["scanner_mutable_data"][:6]))
        collisions = {s: o for s, o in owners.items() if len(o) > 1}
        for s, o in collisions.items():
            for p in parsers:
                if p.label in o:
                    p.result.setdefault("problems", []).append(f"symbol `{s}` also in {', '.join(x for x in o if x != p.label)}")

    for p in parsers:
        r = p.result
        if r.get("smoke_failures"):
            r.setdefault("problems", []).append("smoke files with errors")
        if r.get("hostile_failures"):
            r.setdefault("problems", []).append("hostile: " + ", ".join(r["hostile_failures"]))
        if r.get("determinism_failures"):
            r.setdefault("problems", []).append("non-deterministic")

    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    report = {p.label: {"symbol": p.symbol, **{k: v for k, v in p.result.items()}} for p in parsers}
    (outdir / "report.json").write_text(json.dumps({"collisions": collisions, "parsers": report}, indent=2, default=str))
    md = render(parsers, collisions, args)
    (outdir / "report.md").write_text(md)
    print(md)
    return 1 if any(p.result.get("problems") or p.result.get("build_error") for p in parsers) else 0


if __name__ == "__main__":
    raise SystemExit(main())
