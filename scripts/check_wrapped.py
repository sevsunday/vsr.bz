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
   games, and every Steam player's games commanded (the Most Commanded
   board: even games of three to five a side, rows the pipeline marks
   low-activity left out).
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
8. Loadouts. Every weapon pairing on file is one a ship can carry: two
   weapons on different hardpoint types (cannon, gun, rocket), read from
   data/odf.min.json.
9. Wording. The page's copy keeps to the words the community uses:
   players, commanding and thugging, "3v3s and up", no Preliminary stamp
   (WORDING below; comments are not read).
10. Colour. No card is given the plain bone ink as its colour, and every
   colour js/wrapped/signal.js can deal is an ink in css/wrapped.css.
11. Small print. Every card says what it measures: each stat in the data
   has a plain name and a one-sentence definition in js/wrapped/copy.js
   (STAT_WORDS, STAT_WHAT, and CUT_WORDS and CUT_WHAT for the cuts), and
   every card that is not one ranked stat carries a `what` sentence
   (SPECIAL in copy.js, ALL in copy-all.js, the pair boards' PAIR_WORDS),
   and every single-game record names the unit of its number.
12. Gun camera clips. Every sentence a clip puts on a card is read again
   from the match file, and the card's camera is tested for which way
   up it is (scripts/wrapped_replay_checks.py; the camera test needs node).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import build_wrapped  # noqa: E402
import ci_uploads  # noqa: E402
import generate_wrapped_pages  # noqa: E402
import match_format  # noqa: E402
import wrapped_replay_checks  # noqa: E402
from identity_aliases import STEAM64_ALIASES_STR  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PROCESSED = ROOT / "data" / "processed"
EVEN = (3, 4, 5)
# The marked places of a link page, in page order (generate_wrapped_pages.stub_template).
STUB_MARKS = ["NAME", "NAME", "PAGE", "NAME", "NAME", "PAGE", "KEY"]
PAIR_SLOTS = {"CANN", "GUN", "ROCK", "MORT"}
# Phrases the page's copy must not use, and what to say instead.
class _Prose:
    """A word banned from copy but not from code: `skip` matches the forms
    that are a data key or a property, which are dropped before the search."""

    def __init__(self, word: str, skip: str):
        self.word, self.skip = re.compile(word, re.I), re.compile(skip)

    def search(self, text: str):
        return self.word.search(self.skip.sub("", text))


WORDING = [
    (re.compile(r"\bchair\b", re.I), 'say "commanding" or "as commander", not "chair"'),
    (re.compile(r"\bcockpit\b", re.I), 'say "thugging" or "as a thug", not "cockpit"'),
    (re.compile(r"\b(giv|tak)(e|es|ing) orders\b", re.I), 'say "commanding" or "thugging"'),
    (re.compile(r"3v3 to 5v5", re.I), 'say "3v3s and up"'),
    (re.compile(r"\bpreliminary\b", re.I), "the year carries no Preliminary stamp"),
    (re.compile(r"in the fight", re.I), 'say "hours played"'),
    (re.compile(r"\b(this|that|every|each|no|the) pilot\b|pilots (on file|with|managed)|\} pilots\b|pilot’s file", re.I),
     'people are "players"; "pilot" is only the unit on foot'),
    (re.compile(r"scrap metal", re.I), 'it is "scrap" (or "biometal", or "loose" on the ground), never "scrap metal"'),
    (re.compile(r"shoot shit|hit a barn", re.I), "missing is normal in this game: no harsh line on a low hit rate"),
    (_Prose(r"\bduels?\b", r"""['"]duels?['"]|\.duels?\b|\bduels?\s*[:=]|/duel/|\w+_duels?\b|\bduels?_\w+"""),
     'say "matches" (or "games"), never "duels"'),
    (re.compile(r"held a \{top\}|house favourite", re.I), "a crate is counted, not held; a stock combo is never the favourite"),
]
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
            problems.append(f"recount: {pid} commanded {rows[pid]} games on the Most Commanded board, the processed files say {mine}")
    missing = [pid for pid in commanded if pid not in rows]
    if missing:
        problems.append(f"recount: {len(missing)} commander(s) missing from the Most Commanded board: {missing[:5]}")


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
    # Manual one-shots are committed by hand and are not pipeline output: the two side files and the gun camera clips.
    written = [p for p in (out / str(year)).rglob("*.json")
               if p.name not in ("hit_topup.json", "loadouts.json") and p.parent.name != "replays"]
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
    # The decorative models (cover pool, rota) that the year's ship_models may not name.
    signal = (ROOT / "js" / "wrapped" / "signal.js").read_text(encoding="utf-8")
    stock = signal[signal.index("const STOCK = {"):signal.index("};", signal.index("const STOCK = {"))]
    stems |= set(re.findall(r"'[ife]:[^']+': '([A-Za-z0-9_]+)'", stock))
    named = set(re.findall(r"'([ife]:[^']+)'", signal[signal.index("const DECOR = {"):signal.index("const STOCK = {")]))
    unknown = sorted(named - set(re.findall(r"'([ife]:[^']+)': '", stock)))
    if unknown:
        problems.append(f"models: signal.js names a model with no stem in STOCK: {unknown}")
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


def loadouts(community: dict, problems: list[str]) -> None:
    odf = ROOT / "data" / "odf.min.json"
    pairs = community.get("weapon_pairs") or {}
    if not pairs or not odf.is_file():
        return
    import odf_fit
    fit = odf_fit.HardpointFit(load(odf))
    slots: dict[str, set] = defaultdict(set)
    for stem, entry in fit.buckets.get("Weapon", {}).items():
        name = str(odf_fit.sections(entry).get("weaponclass", {}).get("wpnname") or "").strip()
        if name and fit.weapons[stem]["cat"]:
            slots[name].add(fit.weapons[stem]["cat"])
    for pair in sorted(pairs):
        a, _, b = pair.partition(" + ")
        if not any(x != y and x in PAIR_SLOTS and y in PAIR_SLOTS for x in slots.get(a, ()) for y in slots.get(b, ())):
            problems.append(f"loadouts: no ship can carry {pair} ({a}: {sorted(slots.get(a, ()))}, {b}: {sorted(slots.get(b, ()))})")


def wording(year: int, community: dict, problems: list[str]) -> None:
    texts: list[tuple[str, str]] = []
    files = sorted((ROOT / "js" / "wrapped").glob("*.js")) + [ROOT / "wrapped" / "index.html", ROOT / "wrapped" / str(year) / "index.html", ROOT / "scripts" / "wrapped_og.html"]
    for path in files:
        if not path.is_file():
            continue
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            bare = line.strip()
            # Comments explain the rule; only code and markup carry copy. A model node may be named for a cockpit.
            if bare.startswith(("/*", "*", "//", "<!--")) or "pick([" in bare:
                continue
            texts.append((f"{path.relative_to(ROOT).as_posix()}:{n}", line))
    for board in community["boards"] + community["cut_boards"] + community["pair_boards"]:
        texts.append((f"board {board['id']}", f"{board.get('label', '')} {board.get('q', '')}"))
    for where, text in texts:
        for pattern, fix in WORDING:
            if pattern.search(text):
                problems.append(f"wording: {where}: {fix}")


def colours(problems: list[str]) -> None:
    css = (ROOT / "css" / "wrapped.css").read_text(encoding="utf-8")
    signal = (ROOT / "js" / "wrapped" / "signal.js").read_text(encoding="utf-8")
    dealt: list[str] = []
    for name in ("COOL", "WARM"):
        found = re.search(rf"export const {name} = \[([^\]]*)\]", signal)
        if not found:
            problems.append(f"colour: js/wrapped/signal.js has no {name} list")
            continue
        dealt += re.findall(r"'([a-z]+)'", found.group(1))
    for sig in dealt:
        ink = "--" + sig
        if not re.search(rf"^\s*{ink}:\s*#", css, re.M):
            problems.append(f"colour: css/wrapped.css has no {ink} ink")
        if f'[data-sig="{sig}"]' not in css:
            problems.append(f'colour: css/wrapped.css has no [data-sig="{sig}"] rule')
    if "bone" in dealt or '[data-sig="bone"]' in css:
        problems.append("colour: bone is not a card colour")
    for path in sorted((ROOT / "js" / "wrapped").glob("*.js")):
        for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            bare = line.strip()
            if bare.startswith(("/*", "*", "//")):
                continue
            if re.search(r"\bsig\w*\s*[:=]\s*'bone'|dataset\.sig\s*=\s*'bone'|'c?-?[\w-]+', '\w+', 'bone'", line):
                problems.append(f"colour: {path.relative_to(ROOT).as_posix()}:{n}: a card with no colour; give it a tone and let signal.js deal one")


# Cards with nothing to define: a cover, a saved picture, a sign-off.
NO_SMALL_PRINT = {"cover", "poster", "end"}
# Community cards whose small print is the note of the board they draw.
BOARD_NOTE = {"duos"}
CUT_KINDS = ("ship", "fac", "fcmd", "wpn", "pair")


def _object(text: str, name: str) -> str:
    """The body of `const NAME = {...};` or `export const NAME = {...};`."""
    m = re.search(rf"(?:export )?const {name} = \{{\n(.*?)\n\}};", text, re.S)
    return m.group(1) if m else ""


def _keys(body: str) -> set[str]:
    """Top-level keys of a flat object literal of strings."""
    return set(re.findall(r"(?:[,{]\s*|\n\s*)'?([A-Za-z_][\w:]*)'?: '", "\n" + body))


def _entries(body: str) -> dict[str, str]:
    """`  id: { ... }` entries of an object of objects, by id."""
    out, parts = {}, re.split(r"\n  (?=[a-z_0-9]+: \{)", "\n" + body)
    for part in parts:
        m = re.match(r"\s*([a-z_0-9]+): \{", part)
        if m:
            out[m.group(1)] = part
    return out


def small_print(community: dict, problems: list[str]) -> None:
    copy = (ROOT / "js" / "wrapped" / "copy.js").read_text(encoding="utf-8")
    copy_all = (ROOT / "js" / "wrapped" / "copy-all.js").read_text(encoding="utf-8")
    words, what = _keys(_object(copy, "STAT_WORDS")), _keys(_object(copy, "STAT_WHAT"))
    cut_words, cut_what = _keys(_object(copy, "CUT_WORDS")), _keys(_object(copy, "CUT_WHAT"))
    for sid in sorted(community["stats"]):
        parts = sid.split(":")
        if parts[0] in ("crate", "award"):
            if parts[0] not in cut_what:
                problems.append(f"small print: no CUT_WHAT sentence for {parts[0]} stats (js/wrapped/copy.js)")
        elif parts[0] in CUT_KINDS:
            if parts[-1] not in cut_words:
                problems.append(f"small print: {sid} has no plain name in CUT_WORDS (js/wrapped/copy.js)")
            if f"{parts[0]}:{parts[-1]}" not in cut_what:
                problems.append(f"small print: {sid} has no definition in CUT_WHAT (js/wrapped/copy.js)")
        else:
            if parts[0] not in words:
                problems.append(f"small print: {sid} has no plain name in STAT_WORDS (js/wrapped/copy.js)")
            if parts[0] not in what:
                problems.append(f"small print: {sid} has no definition in STAT_WHAT (js/wrapped/copy.js)")
    special = _entries(_object(copy, "SPECIAL"))
    if not special:
        problems.append("small print: could not read SPECIAL in js/wrapped/copy.js")
    for cid, body in sorted(special.items()):
        if cid not in NO_SMALL_PRINT and not re.search(r"\bwhat: '", body):
            problems.append(f"small print: the personal card '{cid}' does not say what it measures (SPECIAL.{cid}.what)")
    cards = _entries(_object(copy_all, "ALL"))
    if not cards:
        problems.append("small print: could not read ALL in js/wrapped/copy-all.js")
    for cid, body in sorted(cards.items()):
        # An entry with a label of its own is its own card; one without is a board card and takes the stat's sentence.
        if "label: '" in body and cid not in NO_SMALL_PRINT | BOARD_NOTE and not re.search(r"\bwhat: '", body):
            problems.append(f"small print: the community card '{cid}' does not say what it measures (ALL.{cid}.what)")
    for rec in community.get("records") or []:
        if not rec.get("unit"):
            problems.append(f"small print: the record '{rec['id']}' does not say what its number counts (RECORD_UNITS in scripts/build_wrapped.py)")
    pair_words = _entries(_object(copy_all, "PAIR_WORDS"))
    for board in community["pair_boards"]:
        if not re.search(r"\bwhat: '", pair_words.get(board["pairs"], "")):
            problems.append(f"small print: the pair board {board['id']} does not say what it measures (PAIR_WORDS.{board['pairs']}.what)")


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
    loadouts(community, problems)
    wording(args.year, community, problems)
    colours(problems)
    small_print(community, problems)
    skipped = models(community, problems)
    wrapped_replay_checks.check(args.year, community, problems)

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
