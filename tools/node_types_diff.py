#!/usr/bin/env python3
"""List node-kind and field changes between two versions of the collection.

Compares every `src/node-types.json` between two git refs of this repository
(or two individual files) and reports, per grammar:

  * named node kinds added / removed, and probable renames
  * fields added / removed / probably renamed, per node kind
  * fields whose allowed child types changed
  * supertype membership changes
  * anonymous (token) kinds added / removed

A "probable rename" pairs a removed item with an added one that has the same
shape (same field names for a kind; same allowed types for a field). It is a
heuristic and is labelled as such: treat it as "removed + added" when acting.

Usage:
  tools/node_types_diff.py --git v0.25.0-fork.12 HEAD            # markdown to stdout
  tools/node_types_diff.py --git v0.25.0-fork.12 WORKTREE --json out.json
  tools/node_types_diff.py --files old/node-types.json new/node-types.json
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


# ---------------------------------------------------------------- loading

def git(*args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(REPO), *args], check=True, capture_output=True, text=True
    ).stdout


def node_types_paths(ref: str) -> list[str]:
    if ref == "WORKTREE":
        out = git("ls-files", "--cached", "--others", "--exclude-standard")
    else:
        out = git("ls-tree", "-r", "--name-only", ref)
    return sorted(
        p for p in out.splitlines()
        if p.endswith("src/node-types.json") and "/node_modules/" not in p
    )


def load(ref: str, path: str):
    if ref == "WORKTREE":
        return json.loads((REPO / path).read_text())
    return json.loads(git("show", f"{ref}:{path}"))


# ---------------------------------------------------------------- model

def index(node_types: list) -> dict:
    """Return {"named": {kind: entry}, "anon": set(kind), "super": {kind: set(subtypes)}}."""
    named, anon, supers = {}, set(), {}
    for entry in node_types:
        kind = entry["type"]
        if not entry.get("named", False):
            anon.add(kind)
            continue
        named[kind] = entry
        if "subtypes" in entry:
            supers[kind] = {s["type"] for s in entry["subtypes"] if s.get("named")}
    return {"named": named, "anon": anon, "super": supers}


def field_types(field: dict) -> frozenset:
    return frozenset(t["type"] for t in field.get("types", []))


def expand(types: frozenset, supers: dict) -> frozenset:
    """Replace supertypes by their concrete members, recursively."""
    out, stack, seen = set(), list(types), set()
    while stack:
        t = stack.pop()
        if t in seen:
            continue
        seen.add(t)
        if t in supers:
            stack.extend(supers[t])
        else:
            out.add(t)
    return frozenset(out)


def compare_types(old_raw: frozenset, new_raw: frozenset, old_super: dict, new_super: dict) -> dict | None:
    """Gained/lost concrete kinds between two type lists.

    Kinds gained only because a supertype listed in both versions grew are left
    out: they are reported once, on the supertype's own line.
    """
    ot, nt = expand(old_raw, old_super), expand(new_raw, new_super)
    if ot == nt:
        return None
    explained = set()
    for sup in old_raw & new_raw:
        if sup in new_super:
            explained |= expand(frozenset([sup]), new_super) - expand(frozenset([sup]), old_super)
    gained, lost = sorted(nt - ot - explained), sorted(ot - nt)
    return {"gained": gained, "lost": lost} if gained or lost else None


def shape(entry: dict) -> tuple:
    """Signature used to pair a removed kind with an added one."""
    fields = tuple(sorted(entry.get("fields", {})))
    children = field_types(entry["children"]) if "children" in entry else frozenset()
    subtypes = frozenset(s["type"] for s in entry.get("subtypes", []))
    return fields, children, subtypes


def pair_renames(removed: set, added: set, key) -> list[tuple[str, str]]:
    """Pair removed/added items that share a non-trivial, unique key."""
    by_key_r, by_key_a = {}, {}
    for r in removed:
        by_key_r.setdefault(key(r, "old"), []).append(r)
    for a in added:
        by_key_a.setdefault(key(a, "new"), []).append(a)
    pairs = []
    for k, rs in by_key_r.items():
        as_ = by_key_a.get(k, [])
        if k is not None and len(rs) == 1 and len(as_) == 1:
            pairs.append((rs[0], as_[0]))
    return sorted(pairs)


def diff(old_nt: list | None, new_nt: list | None) -> dict:
    old = index(old_nt or [])
    new = index(new_nt or [])
    on, nn = old["named"], new["named"]

    kinds_removed = set(on) - set(nn)
    kinds_added = set(nn) - set(on)

    def kind_key(kind, side):
        entry = (on if side == "old" else nn)[kind]
        s = shape(entry)
        return s if any(s) else None  # leaf kinds have no shape: never paired

    kind_renames = pair_renames(kinds_removed, kinds_added, kind_key)
    for r, a in kind_renames:
        kinds_removed.discard(r)
        kinds_added.discard(a)

    field_changes, children_changes = {}, {}
    for kind in sorted(set(on) & set(nn)):
        of = on[kind].get("fields", {})
        nf = nn[kind].get("fields", {})
        f_removed = set(of) - set(nf)
        f_added = set(nf) - set(of)

        def fkey(name, side, of=of, nf=nf):
            types = field_types((of if side == "old" else nf)[name])
            return types or None

        f_renames = pair_renames(f_removed, f_added, fkey)
        for r, a in f_renames:
            f_removed.discard(r)
            f_added.discard(a)
        retyped = {}
        for name in sorted(set(of) & set(nf)):
            # Compare concrete kinds: a field moving from {a, b} to a supertype
            # whose members are {a, b} has not changed for a consumer.
            change = compare_types(field_types(of[name]), field_types(nf[name]), old["super"], new["super"]) or {}
            if of[name].get("required") and not nf[name].get("required"):
                change["now_optional"] = True
            if not of[name].get("multiple") and nf[name].get("multiple"):
                change["now_multiple"] = True
            if change:
                change.setdefault("gained", [])
                change.setdefault("lost", [])
                retyped[name] = change
        if f_removed or f_added or f_renames or retyped:
            field_changes[kind] = {
                "added": sorted(f_added),
                "removed": sorted(f_removed),
                "probable_renames": f_renames,
                "types_changed": retyped,
            }
        oc = field_types(on[kind]["children"]) if "children" in on[kind] else frozenset()
        nc = field_types(nn[kind]["children"]) if "children" in nn[kind] else frozenset()
        change = compare_types(oc, nc, old["super"], new["super"]) or {}
        if on[kind].get("children", {}).get("required") and not nn[kind].get("children", {}).get("required"):
            change["now_optional"] = True
        if change:
            change.setdefault("gained", [])
            change.setdefault("lost", [])
            children_changes[kind] = change

    super_changes = {}
    for sup in sorted(set(old["super"]) | set(new["super"])):
        o, n = old["super"].get(sup, set()), new["super"].get(sup, set())
        if o != n:
            super_changes[sup] = {"added": sorted(n - o), "removed": sorted(o - n)}

    return {
        "kinds_added": sorted(kinds_added),
        "kinds_removed": sorted(kinds_removed),
        "kinds_probable_renames": kind_renames,
        "fields": field_changes,
        "children": children_changes,
        "supertypes": super_changes,
        "tokens_added": sorted(new["anon"] - old["anon"]),
        "tokens_removed": sorted(old["anon"] - new["anon"]),
        "named_kinds_old": len(on),
        "named_kinds_new": len(nn),
    }


def is_empty(d: dict) -> bool:
    return not any(
        d[k] for k in (
            "kinds_added", "kinds_removed", "kinds_probable_renames", "fields", "children",
            "supertypes", "tokens_added", "tokens_removed",
        )
    )


def breaking(d: dict) -> bool:
    """Anything that can silently break a consumer's kind/field tables."""
    if d["kinds_removed"] or d["kinds_probable_renames"]:
        return True
    for f in d["fields"].values():
        if f["removed"] or f["probable_renames"] or any(
                t["lost"] or t.get("now_optional") or t.get("now_multiple") for t in f["types_changed"].values()):
            return True
    if any(c["lost"] or c.get("now_optional") for c in d["children"].values()):
        return True
    return any(s["removed"] for s in d["supertypes"].values())


# ---------------------------------------------------------------- output

def code(items) -> str:
    return ", ".join(f"`{i}`" for i in items)


def render(name: str, d: dict, status: str) -> list[str]:
    lines = [f"### {name}", ""]
    if status == "new":
        lines += [f"New grammar: {d['named_kinds_new']} named kinds.", ""]
        return lines
    if status == "removed":
        lines += [f"Grammar removed ({d['named_kinds_old']} named kinds).", ""]
        return lines
    flag = "**breaking**" if breaking(d) else "additive only"
    lines += [f"Named kinds {d['named_kinds_old']} → {d['named_kinds_new']} · {flag}", ""]
    if d["kinds_added"]:
        lines.append(f"- Kinds added: {code(d['kinds_added'])}")
    if d["kinds_removed"]:
        lines.append(f"- Kinds removed: {code(d['kinds_removed'])}")
    for r, a in d["kinds_probable_renames"]:
        lines.append(f"- Kind probably renamed: `{r}` → `{a}`")
    for kind, f in d["fields"].items():
        parts = []
        if f["added"]:
            parts.append(f"added {code(f['added'])}")
        if f["removed"]:
            parts.append(f"removed {code(f['removed'])}")
        for r, a in f["probable_renames"]:
            parts.append(f"probably renamed `{r}` → `{a}`")
        for name, t in f["types_changed"].items():
            bits = []
            if t["gained"]:
                bits.append("+" + "/".join(t["gained"]))
            if t["lost"]:
                bits.append("−" + "/".join(t["lost"]))
            if t.get("now_optional"):
                bits.append("**now optional**")
            if t.get("now_multiple"):
                bits.append("**now multiple**")
            parts.append(f"`{name}` {' '.join(bits)}")
        lines.append(f"- Fields of `{kind}`: " + "; ".join(parts))
    for kind, c in d["children"].items():
        bits = []
        if c["gained"]:
            bits.append("+" + "/".join(c["gained"]))
        if c["lost"]:
            bits.append("−" + "/".join(c["lost"]))
        if c.get("now_optional"):
            bits.append("**no longer required**")
        lines.append(f"- Unnamed children of `{kind}`: " + " ".join(bits))
    for sup, s in d["supertypes"].items():
        bits = []
        if s["added"]:
            bits.append(f"+{code(s['added'])}")
        if s["removed"]:
            bits.append(f"−{code(s['removed'])}")
        lines.append(f"- Supertype `{sup}`: " + " ".join(bits))
    if d["tokens_added"] or d["tokens_removed"]:
        lines.append(
            f"- Tokens: +{len(d['tokens_added'])} −{len(d['tokens_removed'])}"
            + (f" (removed: {code(d['tokens_removed'])})" if d["tokens_removed"] else "")
        )
    lines.append("")
    return lines


def grammar_name(path: str) -> str:
    # tree-sitter-typescript/tsx/src/node-types.json -> tree-sitter-typescript/tsx
    return path[: -len("/src/node-types.json")]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--git", nargs=2, metavar=("OLD_REF", "NEW_REF"),
                   help="compare two refs of this repo (NEW_REF may be WORKTREE)")
    g.add_argument("--files", nargs=2, metavar=("OLD", "NEW"), help="compare two node-types.json files")
    ap.add_argument("--json", metavar="PATH", help="also write the full result as JSON")
    ap.add_argument("--all", action="store_true", help="list unchanged grammars too")
    args = ap.parse_args()

    results = {}
    if args.files:
        old = json.loads(Path(args.files[0]).read_text())
        new = json.loads(Path(args.files[1]).read_text())
        results[args.files[1]] = ("changed", diff(old, new))
        title = f"# Node-type changes: `{args.files[0]}` → `{args.files[1]}`"
    else:
        old_ref, new_ref = args.git
        old_paths, new_paths = set(node_types_paths(old_ref)), set(node_types_paths(new_ref))
        for path in sorted(old_paths | new_paths):
            o = load(old_ref, path) if path in old_paths else None
            n = load(new_ref, path) if path in new_paths else None
            status = "new" if o is None else "removed" if n is None else "changed"
            results[grammar_name(path)] = (status, diff(o, n))
        new_label = "working tree" if new_ref == "WORKTREE" else f"`{new_ref}`"
        title = f"# Node-type changes: `{old_ref}` → {new_label}"

    out = [title, ""]
    counts = {"new": 0, "removed": 0, "breaking": 0, "additive": 0, "unchanged": 0}
    for name, (status, d) in results.items():
        if status in ("new", "removed"):
            counts[status] += 1
        elif is_empty(d):
            counts["unchanged"] += 1
        else:
            counts["breaking" if breaking(d) else "additive"] += 1
    out += [
        f"{counts['new']} new · {counts['removed']} removed · {counts['breaking']} with breaking changes · "
        f"{counts['additive']} with additive changes · {counts['unchanged']} unchanged",
        "",
        "\"Breaking\" = a kind or field removed or renamed, a field or a kind's unnamed children losing an "
        "allowed type or no longer required, a field becoming multiple, or a supertype losing a member. Supertypes are expanded to their concrete kinds before "
        "comparing. \"Probably renamed\" pairs a removed item with an added one of the same shape; "
        "it is a heuristic.",
        "",
    ]
    for name, (status, d) in results.items():
        if status == "changed" and is_empty(d) and not args.all:
            continue
        if status == "changed" and is_empty(d):
            out += [f"### {name}", "", "Unchanged.", ""]
            continue
        out += render(name, d, status)

    sys.stdout.write("\n".join(out))
    if args.json:
        Path(args.json).write_text(json.dumps(
            {k: {"status": s, **d} for k, (s, d) in results.items()}, indent=2, default=list))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
