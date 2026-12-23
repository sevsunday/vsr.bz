#!/usr/bin/env python3
"""Gate: the Wrapped files agree with the processed data and with each other.

    python scripts/check_wrapped.py --year 2026

Run it after touching scripts/build_wrapped.py, scripts/wrapped_*.py,
scripts/generate_wrapped_pages.py, wrapped/<year>/index.html or the
Wrapped entries in scripts/ci_uploads.py. It needs data/, so the Pages
build (which checks out no data) cannot run it.

What it checks:

1. Recount. A few numbers are counted again straight from
   data/processed, without the Wrapped modules: recorded games, sheet
   games, and every Steam player's games commanded (the Chair board:
   even 3v3 to 5v5, rows the pipeline marks low-activity left out).
2. Fresh. The committed community.json, index.json and player files are
   what scripts/build_wrapped.py writes today (skip with --no-rebuild).
3. Whole. Every board points at a stat that exists and whose rows are in
   order, every player in the index has a file and a link page, and every
   link page is the year page with that player's name and key.
4. VSR-T stays a band. No VSR-T rating number is written anywhere.
5. Publishable. Every file the pipeline writes is on the publishing
   workflow's output list, and that workflow's copy of the link-page
   template is the generator's.
6. Models. Every game model a card can ask for exists (skipped when
   the models folder is not checked out).
7. Link preview. The year page names its own address and its preview
   picture, and wrapped/<year>/og.png is a 1200 x 630 PNG.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_wrapped  # noqa: E402
import ci_uploads  # noqa: E402
import generate_wrapped_pages  # noqa: E402
import match_format  # noqa: E402
from identity_aliases import STEAM64_ALIASES_STR  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PROCESSED = ROOT / "data" / "processed"
EVEN = (3, 4, 5)
# The marked places of a link page, in page order (generate_wrapped_pages.stub_template).
STUB_MARKS = ["NAME", "NAME", "PAGE", "NAME", "NAME", "PAGE", "KEY"]
VSR_T_ALLOWED = {"band", "band_index", "eligible", "games", "ladder", "low_band", "peak_band",
                 "place", "pool", "start_band", "p"}


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def recount(year: int, community: dict, problems: list[str]) -> None:
    """Counts made from the processed files alone."""
    y = str(year)
    canon = lambda s: STEAM64_ALIASES_STR.get(str(s), str(s))  # noqa: E731
    recorded = sheet = 0
    commanded: Counter = Counter()
    for entry in load(PROCESSED / "matches.json"):
        if not str(entry.get("date", "")).startswith(y) or entry.get("void"):
            continue
        recorded += 1
        sides = match_format.side_rows(load(PROCESSED / entry["file"]))
        if len(sides[1]) == len(sides[2]) and len(sides[1]) in EVEN:
            for row in sides[1] + sides[2]:
                # A row the pipeline marks as barely there does not count as a game commanded.
                if row.get("is_commander") and row.get("steam64") and not (
                        row.get("is_low_activity") or row.get("is_zero_damage")):
                    commanded[canon(row["steam64"])] += 1
    for game in load(PROCESSED / "f9_games.json")["games"]:
        if not str(game.get("date", "")).startswith(y):
            continue
        sheet += 1
        if game.get("size") in {f"{n}v{n}" for n in EVEN}:
            for c in (game.get("commanders") or {}).values():
                if c.get("steam64"):
                    commanded[canon(c["steam64"])] += 1

    counters = community["counters"]
    for name, mine in (("recorded_games", recorded), ("sheet_games", sheet), ("games", recorded + sheet)):
        if counters.get(name) != mine:
            problems.append(f"recount: counters.{name} is {counters.get(name)}, the processed files say {mine}")
    rows = {r["p"]: r["v"] for r in community["stats"]["commanded"]["rows"]}
    for pid, mine in sorted(commanded.items()):
        if pid in rows and rows[pid] != mine:
            problems.append(f"recount: {pid} commanded {rows[pid]} games on the Chair board, the processed files say {mine}")
    missing = [pid for pid in commanded if pid not in rows]
    if missing:
        problems.append(f"recount: {len(missing)} commander(s) missing from the Chair board: {missing[:5]}")


def fresh(year: int, problems: list[str]) -> None:
    """The committed files are what the builder writes now."""
    out = PROCESSED / "wrapped" / str(year)
    built = build_wrapped.compute(year, log=lambda *_: None)
    norm = lambda o: json.loads(json.dumps(o, ensure_ascii=False, sort_keys=True))  # noqa: E731
    pairs = [("community.json", built["community"]), ("index.json", built["index"])]
    pairs += [(f"players/{p['key']}.json", p) for p in built["players"].values()]
    stale = []
    for rel, obj in pairs:
        path = out / rel
        if not path.is_file() or load(path) != norm(obj):
            stale.append(rel)
    if stale:
        problems.append(f"fresh: {len(stale)} file(s) differ from a rebuild (run scripts/build_wrapped.py --year {year} --all): "
                        + ", ".join(stale[:6]))


def whole(year: int, community: dict, index: dict, problems: list[str]) -> None:
    stats, pairs = community["stats"], community["pairs"]
    for board in community["boards"] + community["cut_boards"]:
        stat = stats.get(board["stat"])
        if not stat or not stat.get("rows"):
            problems.append(f"whole: board {board['id']} points at the missing or empty stat {board['stat']}")
            continue
        values = [r["v"] for r in stat["rows"]]
        if values != sorted(values, reverse=True):
            problems.append(f"whole: the rows of {board['stat']} are out of order")
    for board in community["pair_boards"]:
        if not pairs.get(board["pairs"]):
            problems.append(f"whole: pair board {board['id']} points at the missing {board['pairs']}")
    ids = [b["id"] for b in community["boards"] + community["cut_boards"] + community["pair_boards"]]
    twice = [i for i, n in Counter(ids).items() if n > 1]
    if twice:
        problems.append(f"whole: board ids used twice: {twice[:5]}")

    year_dir = ROOT / "wrapped" / str(year)
    page = (year_dir / "index.html").read_text(encoding="utf-8")
    for player in index["players"]:
        if not (PROCESSED / "wrapped" / str(year) / "players" / f"{player['key']}.json").is_file():
            problems.append(f"whole: {player['name']} has no player file")
        stub = year_dir / player["page"] / "index.html"
        if not stub.is_file():
            problems.append(f"whole: {player['name']} has no link page")
        elif stub.read_text(encoding="utf-8") != generate_wrapped_pages.render(page, year, player):
            problems.append(f"whole: the link page of {player['name']} is out of date "
                            f"(run scripts/generate_wrapped_pages.py --year {year})")
    known = {p["id"] for p in index["players"]}
    if set(community["players"]) != known:
        problems.append("whole: community.json and index.json list different players")


def bands_only(year: int, community: dict, problems: list[str]) -> None:
    for row in community["ratings"]["vsr_t"]:
        extra = set(row) - VSR_T_ALLOWED
        if extra:
            problems.append(f"vsr-t: the ladder row of {row.get('p')} carries {sorted(extra)}")
    for path in sorted((PROCESSED / "wrapped" / str(year) / "players").glob("*.json")):
        ratings = load(path).get("ratings") or {}
        for key in ("vsr_t", "season_vsr_t"):
            extra = set(ratings.get(key) or {}) - VSR_T_ALLOWED
            if extra:
                problems.append(f"vsr-t: {path.name} {key} carries {sorted(extra)}")


def publishable(year: int, problems: list[str]) -> None:
    out = PROCESSED / "wrapped"
    written = [p for p in (out / str(year)).rglob("*.json") if p.name != "hit_topup.json"]
    written += list((out / "terrain").glob("*.json"))
    written += [p for p in (ROOT / "wrapped" / str(year)).glob("*/index.html")]
    off = [p.relative_to(ROOT).as_posix() for p in written if not ci_uploads.on_output_list(p.relative_to(ROOT).as_posix())]
    if off:
        problems.append(f"publish: {len(off)} file(s) are not on the ci_uploads.py output list: {off[:5]}")
    page = (ROOT / "wrapped" / str(year) / "index.html").read_text(encoding="utf-8")
    theirs = ci_uploads.wrapped_stub_template(page, year)
    if theirs != generate_wrapped_pages.stub_template(page, year):
        problems.append("publish: ci_uploads.wrapped_stub_template no longer matches generate_wrapped_pages.stub_template")
    elif re.findall(r"\{\{([A-Z_0-9]+)\}\}", theirs) != STUB_MARKS:
        problems.append("publish: the link-page template no longer has exactly " + ", ".join(STUB_MARKS))
    else:
        for stub in sorted((ROOT / "wrapped" / str(year)).glob("*/index.html")):
            why = ci_uploads.stub_ok(stub.read_text(encoding="utf-8"), theirs, "wrapped")
            if why:
                problems.append(f"publish: {stub.relative_to(ROOT).as_posix()} {why}")
    hits = [h for h in ci_uploads.excluded_references() if "wrapped" in h]
    if hits:
        problems.append(f"publish: a Wrapped module names a folder the workflow does not check out: {hits[:3]}")


def models(community: dict, problems: list[str]) -> str | None:
    geometry = ROOT / "data" / "models" / "geometry"
    if not geometry.is_dir():
        return "models folder not checked out"
    stems = set(community.get("ship_models", {}).values())
    props = (ROOT / "js" / "wrapped" / "prop.js").read_text(encoding="utf-8")
    block = props[props.index("const PROPS = {"):props.index("};", props.index("const PROPS = {"))]
    stems |= set(re.findall(r"[ife]: '([A-Za-z0-9_]+)'", block))
    gone = sorted(s for s in stems if not (geometry / f"{s}.glb").is_file())
    if gone:
        problems.append(f"models: no file for {gone}")
    return None


def preview(year: int, problems: list[str]) -> None:
    page = (ROOT / "wrapped" / str(year) / "index.html").read_text(encoding="utf-8")
    home = f"{generate_wrapped_pages.SITE}/wrapped/{year}/"
    for needle, what in ((f'<link rel="canonical" href="{home}">', "canonical address"),
                         (f'<meta property="og:url" content="{home}">', "og:url"),
                         (f'<meta property="og:image" content="{home}og.png">', "og:image"),
                         ('<meta name="twitter:card" content="summary_large_image">', "twitter:card")):
        if needle not in page:
            problems.append(f"preview: the year page has no {what} for {home}")
    picture = ROOT / "wrapped" / str(year) / "og.png"
    if not picture.is_file():
        problems.append(f"preview: {picture.relative_to(ROOT).as_posix()} is missing (node scripts/build_wrapped_og.mjs --year {year})")
        return
    head = picture.read_bytes()[:24]
    # PNG signature, then the IHDR chunk: width and height as big-endian 32-bit.
    size = (int.from_bytes(head[16:20], "big"), int.from_bytes(head[20:24], "big")) if head[:8] == b"\x89PNG\r\n\x1a\n" else None
    if size != (1200, 630):
        problems.append(f"preview: og.png is {size}, not a 1200 x 630 PNG")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--year", type=int, required=True)
    ap.add_argument("--no-rebuild", action="store_true", help="skip the rebuild comparison")
    args = ap.parse_args()

    out = PROCESSED / "wrapped" / str(args.year)
    community, index = load(out / "community.json"), load(out / "index.json")
    problems: list[str] = []
    recount(args.year, community, problems)
    if not args.no_rebuild:
        fresh(args.year, problems)
    whole(args.year, community, index, problems)
    bands_only(args.year, community, problems)
    publishable(args.year, problems)
    preview(args.year, problems)
    skipped = models(community, problems)

    if problems:
        print(f"FAIL: {len(problems)} problem(s) in Wrapped {args.year}")
        for p in problems:
            print("  " + p)
        return 1
    boards = len(community["boards"]) + len(community["cut_boards"]) + len(community["pair_boards"])
    print(f"ok: Wrapped {args.year}, {len(index['players'])} players, {boards} boards, "
          f"{community['counters']['games']} games" + (f" ({skipped})" if skipped else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
