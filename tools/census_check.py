#!/usr/bin/env python3
"""Check a census (tools/census.py output) for internal consistency.

For every census/<language>/<tag>/ given (default: every `latest`), verify:

  format     every file is UTF-8, has its header line, the right number of columns
             on every line, rows sorted by their first columns, and text escaped by
             the rule: a backslash only ever starts `\\\\` or `\\u{<lower-case hex>}`,
             and no tab, line feed or other non-printable character appears raw
  counts     nodes >= files >= 1 on every row; no row claims more files than were parsed
  tree       every node except a file's root appears exactly once as a child in
             forms.tsv, so for each kind  kinds.nodes - forms.nodes(as child) >= 0,
             and the differences add up to the number of files parsed
  errors     errors.tsv's ERROR count equals the ERROR kind's count in kinds.tsv,
             and files_with_ERROR equals the files of that kind
  files      files.tsv's census column adds up to the files parsed plus cancelled

Exit status 1 if any census fails a check.
"""

from __future__ import annotations

import argparse
import collections
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
TOKEN = re.compile(r"\\(\\|u\{[0-9a-f]+\})")


def bad_escape(field: str) -> str | None:
    rest = TOKEN.sub("", field)
    if "\\" in rest:
        return "stray backslash"
    for ch in rest:
        if not 0x20 <= ord(ch) <= 0x7E:
            return f"raw character U+{ord(ch):04X}"
    return None


def read(path: Path, header: list[str], problems: list[str]) -> list[list[str]]:
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as e:
        problems.append(f"{path.name}: not UTF-8 ({e})")
        return []
    lines = text.split("\n")
    if lines and lines[-1] == "":
        lines.pop()
    if not lines or lines[0].split("\t") != header:
        problems.append(f"{path.name}: header is {lines[0] if lines else '(empty)'!r}, expected {header}")
        return []
    rows = []
    for n, line in enumerate(lines[1:], 2):
        cols = line.split("\t")
        if len(cols) != len(header):
            problems.append(f"{path.name}:{n}: {len(cols)} columns, expected {len(header)}")
            continue
        for c in cols:
            why = bad_escape(c)
            if why:
                problems.append(f"{path.name}:{n}: {why} in {c!r}")
        rows.append(cols)
    return rows


def header_info(path: Path) -> dict[str, str]:
    info = {}
    for line in path.read_text().splitlines():
        k, _, v = line.partition("\t")
        info[k] = v
    return info


def check(cdir: Path) -> list[str]:
    problems: list[str] = []
    info = header_info(cdir / "header.txt")
    m = re.match(r"(\d+) files parsed(?:, (\d+) more cancelled)?", info.get("census", ""))
    if not m:
        return [f"header.txt: cannot read the file count from {info.get('census')!r}"]
    parsed, cancelled = int(m.group(1)), int(m.group(2) or 0)

    kinds = read(cdir / "kinds.tsv", ["kind", "named", "nodes", "files"], problems)
    forms = read(cdir / "forms.tsv", ["parent_kind", "field", "child_kind", "named", "nodes", "files"], problems)
    errors = read(cdir / "errors.tsv", ["parent_kind", "field", "errors", "files"], problems)
    files = read(cdir / "files.tsv", ["file_type", "files_in_corpus", "files_in_census"], problems)

    for name, rows, key_len in (("kinds.tsv", kinds, 2), ("forms.tsv", forms, 4)):
        keys = [r[:key_len] for r in rows]
        if keys != sorted(keys):
            problems.append(f"{name}: rows are not sorted by their first columns")
        if len(set(map(tuple, keys))) != len(keys):
            problems.append(f"{name}: duplicate rows")
        for r in rows:
            nodes, nfiles = int(r[-2]), int(r[-1])
            if not 1 <= nfiles <= nodes:
                problems.append(f"{name}: row {r[:key_len]} has nodes={nodes}, files={nfiles}")
            if nfiles > parsed:
                problems.append(f"{name}: row {r[:key_len]} claims {nfiles} files but only {parsed} were parsed")

    kind_nodes = {(r[0], r[1]): int(r[2]) for r in kinds}
    kind_files = {(r[0], r[1]): int(r[3]) for r in kinds}
    as_child = collections.Counter()
    for r in forms:
        as_child[(r[2], r[3])] += int(r[4])
    for k in as_child:
        if k not in kind_nodes:
            problems.append(f"forms.tsv: child {k} never appears in kinds.tsv")
    diffs = {k: n - as_child.get(k, 0) for k, n in kind_nodes.items()}
    negative = {k: d for k, d in diffs.items() if d < 0}
    if negative:
        problems.append(f"tree: kinds counted fewer times than they appear as children: {negative}")
    roots = {k: d for k, d in diffs.items() if d > 0}
    if sum(roots.values()) != parsed:
        problems.append(f"tree: kinds minus children = {sum(roots.values())}, expected one root per parsed "
                        f"file = {parsed} (root kinds {roots})")

    err_rows = [r for r in errors if not r[0].startswith("files_with_")]
    summary = {r[0]: int(r[3]) for r in errors if r[0].startswith("files_with_")}
    err_total = sum(int(r[2]) for r in err_rows)
    if err_total != kind_nodes.get(("ERROR", "1"), 0):
        problems.append(f"errors: errors.tsv counts {err_total} ERROR nodes, kinds.tsv {kind_nodes.get(('ERROR', '1'), 0)}")
    if summary.get("files_with_ERROR") != kind_files.get(("ERROR", "1"), 0):
        problems.append(f"errors: files_with_ERROR={summary.get('files_with_ERROR')}, "
                        f"but the ERROR kind is in {kind_files.get(('ERROR', '1'), 0)} files")
    for k in ("files_with_ERROR", "files_with_MISSING"):
        if k not in summary:
            problems.append(f"errors.tsv: summary line {k} is missing")
        elif summary[k] > parsed:
            problems.append(f"errors.tsv: {k}={summary[k]} exceeds the {parsed} files parsed")

    in_census = sum(int(r[2]) for r in files)
    if in_census != parsed + cancelled:
        problems.append(f"files.tsv: census column adds up to {in_census}, header says {parsed} parsed + "
                        f"{cancelled} cancelled")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dirs", nargs="*", type=Path, help="census/<language>/<tag> dirs (default: every latest)")
    args = ap.parse_args()
    dirs = args.dirs or sorted(p.resolve() for p in (REPO / "census").glob("*/latest"))
    failed = 0
    for d in dirs:
        problems = check(d)
        name = f"{d.parent.name}/{d.name}"
        if problems:
            failed += 1
            print(f"FAIL {name}")
            for p in problems[:20]:
                print(f"     {p}")
        else:
            print(f"ok   {name}")
    print(f"\n{len(dirs) - failed} of {len(dirs)} censuses pass every check")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
