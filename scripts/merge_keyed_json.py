#!/usr/bin/env python3
"""Git merge driver for vsr.bz's keyed state files.

Set up once per clone (the .gitattributes rule names the files):

    git config merge.keyedjson.name "union of keyed JSON entries"
    git config merge.keyedjson.driver "python scripts/merge_keyed_json.py %O %A %B %P"

Entries are unioned by key: match id for outcomes, duplicate receipts and
the joint-test ledger, Steam64 for player slugs, F9 feed key for the F9
row ids, entry id for the F9 pull log. The merge stops (exit 1, your copy
left as it was) only when both sides changed the same entry differently,
two Steam accounts end up with the same slug, or two F9 games end up with
the same row number.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

KEYED_MAPS = ("adjudications", "recordings", "slugs", "sessions", "rows")
KEYED_LISTS = {"entries": "match_id", "pulls": "id"}
LATEST_WINS = ("generated_at", "computed_at")
HIGHEST_WINS = ("template_version",)
MISSING = object()


def load(path: str):
    try:
        # bytes, not read_text: universal newlines would hide a CRLF file
        text = Path(path).read_bytes().decode("utf-8")
    except OSError:
        return {}, ""
    if not text.strip():
        return {}, text
    return json.loads(text), text


def three_way(o, a, b):
    """(value, conflict)"""
    if a == b:
        return a, False
    if a == o:
        return b, False
    if b == o:
        return a, False
    return a, True


def merge_map(o: dict, a: dict, b: dict, where: str, conflicts: list) -> dict:
    keys = list(a) + [k for k in b if k not in a]
    out = {}
    for k in keys:
        value, clash = three_way(o.get(k, MISSING), a.get(k, MISSING), b.get(k, MISSING))
        if clash:
            conflicts.append(f"{where}[{k!r}] was changed on both sides")
        if value is not MISSING:
            out[k] = value
    if list(a) == sorted(a):
        out = {k: out[k] for k in sorted(out)}
    return out


def merge_list(o: list, a: list, b: list, key: str, where: str, conflicts: list) -> list:
    def index(items):
        return {e.get(key): e for e in items if isinstance(e, dict)}

    io, ia, ib = index(o), index(a), index(b)
    out = []
    seen = set()
    for e in a:
        k = e.get(key) if isinstance(e, dict) else None
        value, clash = three_way(io.get(k, MISSING), ia.get(k, MISSING), ib.get(k, MISSING))
        if clash:
            conflicts.append(f"{where} entry {k!r} was changed on both sides")
        if value is not MISSING:
            out.append(value)
        seen.add(k)
    extra = [e for k, e in ib.items() if k not in seen and k not in io]
    extra.sort(key=lambda e: (str(e.get("date", e.get("at", ""))), str(e.get(key, ""))))
    return out + extra


def merge_docs(o: dict, a: dict, b: dict) -> tuple[dict, list[str]]:
    conflicts: list[str] = []
    out = {}
    for k in list(a) + [k for k in b if k not in a]:
        ov, av, bv = o.get(k, MISSING), a.get(k, MISSING), b.get(k, MISSING)
        if k in KEYED_MAPS and all(isinstance(v, dict) or v is MISSING for v in (ov, av, bv)):
            out[k] = merge_map(ov if ov is not MISSING else {}, av if av is not MISSING else {},
                               bv if bv is not MISSING else {}, k, conflicts)
        elif k in KEYED_LISTS and all(isinstance(v, list) or v is MISSING for v in (ov, av, bv)):
            out[k] = merge_list(ov if ov is not MISSING else [], av if av is not MISSING else [],
                                bv if bv is not MISSING else [], KEYED_LISTS[k], k, conflicts)
        elif k in LATEST_WINS and isinstance(av, str) and isinstance(bv, str):
            out[k] = max(av, bv)
        elif k in HIGHEST_WINS and isinstance(av, int) and isinstance(bv, int):
            out[k] = max(av, bv)
        else:
            value, clash = three_way(ov, av, bv)
            if clash:
                conflicts.append(f"{k!r} was changed on both sides")
            if value is not MISSING:
                out[k] = value
    slugs = out.get("slugs")
    if isinstance(slugs, dict):
        owner = {}
        for sid, entry in slugs.items():
            slug = entry.get("slug") if isinstance(entry, dict) else None
            if slug in owner and owner[slug] != sid:
                conflicts.append(f"slug {slug!r} is allocated to both {owner[slug]} and {sid}")
            owner[slug] = sid
    rows = out.get("rows")
    if isinstance(rows, dict):
        holder = {}
        for key, row in rows.items():
            if row in holder and holder[row] != key:
                conflicts.append(f"row {row!r} is allocated to both {holder[row]!r} and {key!r}")
            holder[row] = key
    return out, conflicts


def main(argv: list[str]) -> int:
    if len(argv) < 4:
        print(__doc__, file=sys.stderr)
        return 2
    o_path, a_path, b_path = argv[1:4]
    name = argv[4] if len(argv) > 4 else a_path
    try:
        (o, _), (a, a_text), (b, _) = load(o_path), load(a_path), load(b_path)
    except ValueError as e:
        print(f"merge_keyed_json: {name} is not valid JSON ({e}); merge by hand.", file=sys.stderr)
        return 1
    merged, conflicts = merge_docs(o or {}, a or {}, b or {})
    if conflicts:
        print(f"merge_keyed_json: {name} needs a hand merge:", file=sys.stderr)
        for c in conflicts[:20]:
            print(f"  {c}", file=sys.stderr)
        return 1
    newline = "\r\n" if "\r\n" in a_text else "\n"
    text = json.dumps(merged, indent=2, ensure_ascii=False)
    if a_text.endswith(("\n", "\r\n")):
        text += "\n"
    Path(a_path).write_bytes(text.replace("\n", newline).encode("utf-8"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
