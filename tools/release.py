#!/usr/bin/env python3
"""Cut a release of the collection: gates, commit, next fork tag, `latest`, push.

  tools/release.py                 # dry run: gates only, prints what it would do
  tools/release.py --commit        # gates, then commit + tag v0.25.0-fork.<N+1> + move `latest`
  tools/release.py --commit --push # ... and push main, the new tag and `latest`

Gates, on every grammar changed since the previous release tag:
  - each shipped parser is ABI 15 and has node-types.json (bar_check static)
  - its own corpus passes (`tree-sitter test`, fresh parser cache); a failure is
    tolerated only if listed in tools/release-known-failures.txt with a reason
  - `cargo test` passes for its crate
  - node-types changes since the previous tag are additive, or listed (with the
    release and the reason) in tools/release-accepted-changes.txt
  - no C symbol is defined by two parsers of the collection (bar_check symbols)
  - every named type in node-types.json, and every visible named symbol of
    parser.c, has its own node-types entry (tools/node_types_complete.py)
  - no file of the commit reaches GitHub's 100 MiB limit (files over 50 MiB, which
    GitHub warns about, are listed)

The tag `latest` always points at the newest release, so a consumer can follow
it; a consumer that wants a fixed version pins the fork tag.

Local, never committed (census/ is git-ignored): census/_releases/<tag>/ gets the
node-types change list against the previous tag.
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "tools"))
sys.path.insert(0, str(REPO / "tools" / "bar"))
import bar_check as bc  # noqa: E402
import node_types_diff as ntd  # noqa: E402

PREFIX = "v0.25.0-fork."
TRAILER = "Co-Authored-By: brainlet <contact@brainlet.sh>"


def sh(*cmd, cwd=REPO, check=True, env=None) -> str:
    res = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, env=env)
    if check and res.returncode:
        sys.exit(f"command failed: {' '.join(map(str, cmd))}\n{res.stdout[-2000:]}\n{res.stderr[-2000:]}")
    return res.stdout


def previous_tag() -> tuple[str, int]:
    tags = [t for t in sh("git", "tag", "--list", PREFIX + "*").split() if re.fullmatch(re.escape(PREFIX) + r"\d+", t)]
    if not tags:
        sys.exit("no previous release tag")
    n = max(int(t[len(PREFIX):]) for t in tags)
    return f"{PREFIX}{n}", n


def changed_grammars(prev: str) -> list[str]:
    paths = sh("git", "diff", "--name-only", prev).splitlines()
    paths += sh("git", "ls-files", "--others", "--exclude-standard").splitlines()
    return sorted({p.split("/")[0] for p in paths if p.startswith("tree-sitter-")})


def read_list(name: str) -> list[tuple[str, str]]:
    path = REPO / "tools" / name
    out = []
    if path.exists():
        for line in path.read_text().splitlines():
            if line.strip() and not line.startswith("#"):
                parts = line.split("\t")
                out.append((parts[0], parts[1] if len(parts) > 1 else ""))
    return out


def corpus_failures(grammars: list[str]) -> list[str]:
    known = read_list("release-known-failures.txt")
    libdir = REPO / "target" / "release-tslib"
    libdir.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "TREE_SITTER_LIBDIR": str(libdir)}
    problems = []
    for g in grammars:
        dirs = sorted({p.parent for p in (REPO / g).rglob("test/corpus") if "node_modules" not in p.parts})
        for d in dirs:
            out = sh("tree-sitter", "test", cwd=d, check=False, env=env)
            for line in out.splitlines():
                if "✗" in line or "✕" in line:
                    name = re.sub(r"\x1b\[[0-9;]*m", "", line).split("✗")[-1].split("✕")[-1].strip()
                    rel = str(d.relative_to(REPO))
                    if not any(rel.startswith(kg) and kn in name for kg, kn in known):
                        problems.append(f"{rel}: corpus failure: {name}")
    return problems


def cargo_failures(grammars: list[str]) -> list[str]:
    env = {**os.environ, "CARGO_TARGET_DIR": str(REPO / "target" / "release-cargo")}
    problems = []
    for g in grammars:
        crates = sorted({p.parent for p in (REPO / g).rglob("Cargo.toml")
                         if "target" not in p.parts and "node_modules" not in p.parts
                         and "[package]" in p.read_text()})
        for c in crates:
            res = subprocess.run(["cargo", "test", "--quiet"], cwd=c, capture_output=True, text=True, env=env)
            if res.returncode:
                problems.append(f"{c.relative_to(REPO)}: cargo test failed: {res.stderr.strip().splitlines()[-1:]}")
    return problems


GITHUB_LIMIT = 100 * 1024 * 1024  # GitHub rejects a push holding a larger file
GITHUB_WARN = 50 * 1024 * 1024


def large_files() -> tuple[list[str], list[str]]:
    """Files the release commit would hold: those over GitHub's limit fail, those over its warning size are listed."""
    files = sh("git", "ls-files", "--cached", "--others", "--exclude-standard", "-z").split("\0")
    sizes = sorted(((REPO / f).stat().st_size, f) for f in files if f and (REPO / f).is_file())
    problems = [f"{f}: {size / 2**20:.1f} MiB, over GitHub's 100 MiB file limit" for size, f in sizes if size >= GITHUB_LIMIT]
    warnings = [f"{f}: {size / 2**20:.1f} MiB" for size, f in reversed(sizes) if GITHUB_WARN <= size < GITHUB_LIMIT]
    return problems, warnings


def node_type_breaks(prev: str, tag: str) -> tuple[list[str], str]:
    release = tag.removeprefix("v0.25.0-")
    accepted = [a for a, rel in read_list("release-accepted-changes.txt") if rel == release]
    old_paths = set(ntd.node_types_paths(prev))
    new_paths = set(ntd.node_types_paths("WORKTREE"))
    problems, report = [], [f"# Node-type changes since {prev}", ""]
    for path in sorted(old_paths | new_paths):
        o = ntd.load(prev, path) if path in old_paths else None
        n = ntd.load("WORKTREE", path) if path in new_paths else None
        status = "new" if o is None else "removed" if n is None else "changed"
        d = ntd.diff(o, n)
        name = ntd.grammar_name(path)
        if status == "changed" and ntd.is_empty(d):
            continue
        report += ntd.render(name, d, status)
        if status == "removed" or (status == "changed" and ntd.breaking(d)):
            if not any(name == a or name.startswith(a + "/") for a in accepted):  # a grammar dir or one parser
                problems.append(f"{name}: breaking node-type change not listed in release-accepted-changes.txt")
    return problems, "\n".join(report)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--commit", action="store_true")
    ap.add_argument("--push", action="store_true")
    ap.add_argument("--skip-cargo", action="store_true", help="skip cargo test (only for a quick dry run)")
    ap.add_argument("--message", default="", help="first line of the commit message")
    ap.add_argument("--exclude", action="append", default=[], metavar="DIR",
                    help="a grammar dir with unfinished work: neither checked nor committed (repeatable)")
    args = ap.parse_args()

    prev, n = previous_tag()
    tag = f"{PREFIX}{n + 1}"
    grammars = [g for g in changed_grammars(prev) if g not in args.exclude]
    print(f"previous {prev} → next {tag}; {len(grammars)} grammar dirs changed", flush=True)

    problems = []
    parsers = bc.discover([REPO / g for g in grammars])
    for p in parsers:
        r = bc.static_checks(p)
        problems += [f"{p.label}: {x}" for x in r["problems"] if x.startswith(("ABI", "no node-types"))]
    print(f"static: {len(parsers)} parsers checked", flush=True)
    problems += corpus_failures(grammars)
    print("corpus: done", flush=True)
    if not args.skip_cargo:
        problems += cargo_failures(grammars)
        print("cargo: done", flush=True)
    breaks, report = node_type_breaks(prev, tag)
    problems += breaks
    sym = subprocess.run([sys.executable, str(REPO / "tools/bar/bar_check.py"), "--checks", "static,symbols",
                          "--out", str(REPO / "target/release-bar")], capture_output=True, text=True)
    if "every global symbol is defined by exactly one parser" not in sym.stdout:
        problems.append("symbols: collisions found (see target/release-bar/report.md)")
    print("symbols: done", flush=True)
    nt = subprocess.run([sys.executable, str(REPO / "tools/node_types_complete.py")], capture_output=True, text=True)
    problems += [f"node-types incomplete: {l}" for l in nt.stdout.splitlines()]
    print("node-types completeness: done", flush=True)
    big, warn = large_files()
    problems += big
    print("file sizes: done" + (f"; over 50 MiB (GitHub warns): {', '.join(warn)}" if warn else ""), flush=True)

    notes = REPO / "census" / "_releases" / tag
    notes.mkdir(parents=True, exist_ok=True)
    (notes / "NODE-TYPES-CHANGES.md").write_text(report + "\n")
    if args.commit:
        link = notes.parent / "latest"
        if link.is_symlink() or link.exists():
            link.unlink()
        link.symlink_to(tag)

    if problems:
        print("\nGATES FAILED:")
        for p in problems:
            print("  " + p)
        return 1
    print("\nall gates pass")
    if not args.commit:
        print(f"(dry run) would commit and tag {tag}")
        return 0

    sh("git", "add", "-A", "--", ".", *[f":(exclude){d}" for d in args.exclude])
    title = args.message or f"Release {tag}"
    body = f"{title}\n\nGrammar dirs changed since {prev}: {len(grammars)}.\n\n{TRAILER}\n"
    subprocess.run(["git", "commit", "-q", "-F", "-"], cwd=REPO, input=body, text=True, check=True)
    sh("git", "tag", "-a", tag, "-m", title)
    sh("git", "tag", "-f", "-a", "latest", "-m", f"latest release: {tag}")
    print(f"committed and tagged {tag}; latest → {tag}")
    if args.push:
        sh("git", "push", "origin", "HEAD")
        sh("git", "push", "origin", tag)
        sh("git", "push", "--force", "origin", "latest")
        print("pushed main, the tag and latest")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
