#!/usr/bin/env python3
"""node-types.json completeness check, for every grammar of the collection.

For every `src/node-types.json` under ROOT (default: the repository holding `tools/`), reports:

  ref      a named type referenced by a field, a `children` list or a supertype's
           `subtypes` that has no entry of its own;
  symbol   a symbol of `src/parser.c`'s symbol table that is visible and named
           (`ts_symbol_metadata`: `.visible = true, .named = true`, aliases
           included) with no node-types entry.

Output: one line per finding, `<src dir>\t<ref|symbol>\t<type>\t<where>`, then a
summary on stderr. Exit status 1 if anything is found (usable as a gate).

  nt_complete.py [--root DIR] [GRAMMAR_DIR_OR_SRC_DIR ...]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

SKIP_DIRS = {".git", "target", "node_modules", "build", ".build", "venv", ".venv"}

NAMES_RE = re.compile(r"static\s+const\s+char\s*\*\s*const\s+ts_symbol_names\[\]\s*=\s*\{(.*?)\n\};", re.S)
META_RE = re.compile(r"static\s+const\s+TSSymbolMetadata\s+ts_symbol_metadata\[\]\s*=\s*\{(.*?)\n\};", re.S)
NAME_ENTRY_RE = re.compile(r'\[(\w+)\]\s*=\s*"((?:[^"\\]|\\.)*)"\s*,')
META_ENTRY_RE = re.compile(r"\[(\w+)\]\s*=\s*\{([^}]*)\}")
VISIBLE_RE = re.compile(r"\.visible\s*=\s*true")
NAMED_RE = re.compile(r"\.named\s*=\s*true")


def c_unescape(s: str) -> str:
    out, i = [], 0
    simple = {"n": "\n", "t": "\t", "r": "\r", "0": "\0", "\\": "\\", '"': '"', "'": "'",
              "a": "\a", "b": "\b", "f": "\f", "v": "\v", "?": "?"}
    while i < len(s):
        c = s[i]
        if c == "\\" and i + 1 < len(s):
            n = s[i + 1]
            if n in simple:
                out.append(simple[n]); i += 2; continue
            if n == "x":
                m = re.match(r"[0-9a-fA-F]+", s[i + 2:])
                if m:
                    out.append(chr(int(m.group(0), 16))); i += 2 + len(m.group(0)); continue
            if n == "u" or n == "U":
                k = 4 if n == "u" else 8
                out.append(chr(int(s[i + 2:i + 2 + k], 16))); i += 2 + k; continue
        out.append(c); i += 1
    return "".join(out)


def find_node_types(root: Path) -> list[Path]:
    found = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        if Path(dirpath).name == "src" and "node-types.json" in filenames:
            found.append(Path(dirpath) / "node-types.json")
    return sorted(found)


def check_node_types(entries: list) -> tuple[set[str], list[tuple[str, str]]]:
    """Return (named entry types, [(missing type, where)])."""
    named = {e["type"] for e in entries if e.get("named")}
    missing = []

    def refs(types, where):
        for t in types or []:
            if t.get("named") and t["type"] not in named:
                missing.append((t["type"], where))

    for e in entries:
        owner = e["type"]
        refs(e.get("subtypes"), f"{owner} subtypes")
        for fname, f in (e.get("fields") or {}).items():
            refs(f.get("types"), f"{owner}.{fname}")
        if e.get("children"):
            refs(e["children"].get("types"), f"{owner} children")
    return named, missing


def visible_named_symbols(parser_c: Path) -> list[str] | None:
    text = parser_c.read_text(encoding="utf-8", errors="replace")
    names_m, meta_m = NAMES_RE.search(text), META_RE.search(text)
    if not names_m or not meta_m:
        return None
    names = {k: c_unescape(v) for k, v in NAME_ENTRY_RE.findall(names_m.group(1))}
    out = []
    for sym, body in META_ENTRY_RE.findall(meta_m.group(1)):
        if VISIBLE_RE.search(body) and NAMED_RE.search(body) and sym in names:
            out.append(names[sym])
    return sorted(set(out))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    ap.add_argument("paths", nargs="*", type=Path, help="grammar dirs or src dirs (default: all under --root)")
    args = ap.parse_args()

    if args.paths:
        files = []
        for p in args.paths:
            p = p.resolve()
            files += [p / "node-types.json"] if (p / "node-types.json").is_file() else find_node_types(p)
    else:
        files = find_node_types(args.root.resolve())

    root = args.root.resolve()
    n_find = n_bad = 0
    for nt in files:
        src = nt.parent
        label = str(src.relative_to(root)) if src.is_relative_to(root) else str(src)
        findings = []
        try:
            entries = json.loads(nt.read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            print(f"{label}\terror\t-\tnode-types.json unreadable: {e}")
            n_find += 1; n_bad += 1
            continue
        named, missing = check_node_types(entries)
        seen = set()
        for t, where in missing:
            if (t, where) not in seen:
                seen.add((t, where)); findings.append(("ref", t, where))
        parser_c = src / "parser.c"
        if parser_c.is_file():
            syms = visible_named_symbols(parser_c)
            if syms is None:
                findings.append(("error", "-", "parser.c: symbol tables not found"))
            else:
                for s in syms:
                    if s not in named:
                        findings.append(("symbol", s, "parser.c visible named symbol"))
        else:
            findings.append(("error", "-", "no parser.c next to node-types.json"))
        for kind, t, where in findings:
            print(f"{label}\t{kind}\t{t}\t{where}")
        n_find += len(findings)
        n_bad += bool(findings)
    print(f"{len(files)} node-types.json checked, {n_bad} with findings, {n_find} findings", file=sys.stderr)
    return 1 if n_find else 0


if __name__ == "__main__":
    sys.exit(main())
