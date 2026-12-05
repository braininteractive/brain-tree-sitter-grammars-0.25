#!/usr/bin/env python3
"""Per-grammar figures behind "no file parses worse" for a release, plus its tree changes.

  tools/release_figures.py --root CORPUS [--files-list LIST] [--prev TAG] [--tag NEXT] [--jobs N]

For every parser of a grammar changed since the previous release tag (or --prev),
the previous tag's sources are extracted with `git archive` and both builds parse
every matching file of the corpus (tools/bar/realworld.py, no copy of the corpus).
Writes census/_releases/<tag>/FIGURES.md (local, git-ignored):
  - per parser: files compared, clean before → after, regressions, fixed, clean
    trees that changed, ERROR/MISSING nodes before → after, timeouts;
  - the tree changes, from each changed grammar's README lines that name the tag.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO / "tools"))
sys.path.insert(0, str(REPO / "tools" / "bar"))
import bar_check as bc  # noqa: E402
import release  # noqa: E402
import realworld  # noqa: E402

PY = sys.executable


ITEM_START = re.compile(r"^>?\s*(?:[-*]\s|\d+\.\s|\*\*)")


def readme_blocks(text: str, short: str) -> list[str]:
    """Each paragraph or list item of a README that names the release (e.g. `fork.14`), whole.

    A block starts at the item or paragraph holding the first line that names the release and
    runs until the next item, a blank line, or a heading; README notes are `>` quote blocks."""
    lines = text.splitlines()
    out, i = [], 0
    named = re.compile(rf"\b{re.escape(short)}\b")
    while i < len(lines):
        if not named.search(lines[i]):
            i += 1
            continue
        start = i
        while start > 0 and not ITEM_START.match(lines[start]) and lines[start - 1].strip() not in ("", ">") \
                and not lines[start - 1].lstrip().startswith("#"):
            start -= 1
        end = i + 1
        while end < len(lines) and lines[end].strip() not in ("", ">") and not ITEM_START.match(lines[end]) \
                and not lines[end].lstrip().startswith("#"):
            end += 1
        block = " ".join(l.lstrip("> ").strip() for l in lines[start:end])
        if block not in out:
            out.append(block)
        i = end
    return ["- " + re.sub(r"^(?:[-*]\s+|\d+\.\s+)", "", b).strip() for b in out]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", required=True, type=Path)
    ap.add_argument("--files-list", type=Path)
    ap.add_argument("--prev", help="previous release tag (default: the newest v0.25.0-fork.N)")
    ap.add_argument("--tag", help="name of the release being cut (default: fork.N+1)")
    ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--reuse", action="store_true",
                    help="do not parse again: rebuild FIGURES.md from the last run's target/realworld/*.release.json")
    args = ap.parse_args()

    prev, n = release.previous_tag()
    prev = args.prev or prev
    tag = args.tag or f"{release.PREFIX}{n + 1}"
    grammars = release.changed_grammars(prev)
    parsers = [p for p in bc.discover([REPO / g for g in grammars]) if p.label in realworld.FILE_TYPES]

    base = REPO / "target" / "release-base" / prev
    baselines, new = [], []
    for p in parsers:
        gdir = p.label.split("/")[0]
        if not (base / gdir).exists():
            base.mkdir(parents=True, exist_ok=True)
            arch = subprocess.run(["git", "archive", prev, gdir], cwd=REPO, capture_output=True)
            if arch.returncode:
                new.append(p.label)
                continue
            subprocess.run(["tar", "-x", "-C", str(base)], input=arch.stdout, check=True)
        src = base / p.src.relative_to(REPO)
        if (src / "parser.c").exists():
            baselines += ["--baseline", f"{p.label}={src}"]
        else:
            new.append(p.label)

    labels = [p.label for p in parsers]
    files_list = ["--files-list", str(args.files_list)] if args.files_list else []
    cmd = [PY, str(REPO / "tools/bar/realworld.py"), "--root", str(args.root), *files_list,
           "--max-files", "100000000", "--jobs", str(args.jobs), "--no-asan", *baselines, *labels]
    print(f"{prev} → {tag}: {len(labels)} parsers ({len(new)} new)", flush=True)
    if not args.reuse:
        subprocess.run(cmd, cwd=REPO, check=True, env={**os.environ, "REALWORLD_TAG": ".release"})

    rows = ["| parser | files | clean before → after | regressions | fixed | clean trees changed "
            "| ERROR/MISSING nodes before → after | timeouts |", "|---|---|---|---|---|---|---|---|"]
    for label in labels:
        f = REPO / "target" / "realworld" / f"{label.replace('/', '__')}.release.json"
        if not f.exists():
            continue
        e = json.loads(f.read_text())
        a, b, d = e["fork"], e.get("baseline"), e.get("diff")
        if b and d:
            rows.append(f"| {label} | {a['files']:,} | {b['clean']:,} → {a['clean']:,} | {d['regressions']} "
                        f"| {d['fixed']} | {d['trees_changed']} | {b.get('error_nodes', '?')} → "
                        f"{a.get('error_nodes', '?')} | {a['timeouts']} |")
        else:
            rows.append(f"| {label} (new) | {a['files']:,} | — → {a['clean']:,} | — | — | — "
                        f"| — → {a.get('error_nodes', '?')} | {a['timeouts']} |")

    short = tag.split("-")[-1]
    changes = []
    for g in grammars:
        readme = REPO / g / "README.md"
        if readme.exists():
            blocks = readme_blocks(readme.read_text(errors="replace"), short)
            if blocks:
                changes += [f"### {g}", *blocks, ""]

    out = REPO / "census" / "_releases" / tag
    out.mkdir(parents=True, exist_ok=True)
    text = [f"# {tag}: figures against {prev}", "",
            "Every file of the corpus whose name matches the parser's file types, parsed by both builds.",
            "A regression is a file the previous build parsed with no ERROR/MISSING that this build does not;",
            "a clean tree that changed is a file clean in both whose tree (kinds, fields, ranges) differs.", "",
            *rows, "", "## Tree changes (from each grammar's README)", "", *changes]
    (out / "FIGURES.md").write_text("\n".join(text) + "\n")
    print(f"wrote {out / 'FIGURES.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
