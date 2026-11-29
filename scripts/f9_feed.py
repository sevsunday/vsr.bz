#!/usr/bin/env python3
"""
VSR -- F9bomber live feed (https://bz2stats.us/data/data.json).

Every pipeline run:
  1. refresh_snapshot(): fetch the feed, keep only the game records under
     the top-level `vsr` key, and rewrite data/external/f9_feed.json only
     when those games changed. A failed fetch keeps the committed snapshot;
     a feed with no `vsr` games, or one that drops too many known games, is
     refused.
  2. allocate_rows(): sticky row ids in data/external/f9_row_ids.json.
     Spreadsheet rows keep their sheet numbers (2..1310); new feed games
     get 1311 and up. A renamed key whose game matches a vanished key keeps
     that row.
  3. derive(): the spreadsheet's gates on feed-era games, duration-aware
     pairing against the in-memory corpus (a recording supersedes its F9
     game whenever it arrives), the unresolved-commander hold, and the
     merged ledger: the frozen sheet duels plus the feed duels.
  4. write_outputs(): data/processed/f9_games.json, data/processed/
     f9_latest.json, data/processed/f9_audit.json, and a
     data/external/f9_pull_log.json entry when something changed.

Nothing outside the feed's top-level `vsr` key is read, hashed, stored or
used to trigger a run. The module imports only the standard library at
load time: the Actions plan job calls fetch() / normalize() / games_sha()
with no packages installed and only this file checked out.

Decision memo: critique/decisions/f9-external-duels.md ("Continuous feed").
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import sys
import urllib.request
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
EXTERNAL_DIR = PROJECT_ROOT / "data" / "external"
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"

FEED_URL = "https://bz2stats.us/data/data.json"
SOURCE_PAGE_URL = "https://bz2stats.us/pages/vsr.html"
PROVIDER_NAME = "F9bomber"
PROVIDER_URL = "https://f9bomber.com"

FEED_PATH = EXTERNAL_DIR / "f9_feed.json"
ROW_IDS_PATH = EXTERNAL_DIR / "f9_row_ids.json"
PULL_LOG_PATH = EXTERNAL_DIR / "f9_pull_log.json"
SHEET_LEDGER_PATH = EXTERNAL_DIR / "f9_sheet_ledger.json"
SHEET_AUDIT_PATH = EXTERNAL_DIR / "f9_sheet_audit.json"
LEDGER_PATH = EXTERNAL_DIR / "f9_ledger.json"
COMMUNITY_PATH = EXTERNAL_DIR / "f9_community.json"
GAMES_PATH = PROCESSED_DIR / "f9_games.json"
LATEST_PATH = PROCESSED_DIR / "f9_latest.json"
AUDIT_PATH = PROCESSED_DIR / "f9_audit.json"

# The home page's Latest matches card shows at most this many games.
LATEST_COUNT = 4

FETCH_TIMEOUT_SEC = 30
MAX_FEED_BYTES = 32 * 1024 * 1024
USER_AGENT = "vsr.bz pipeline (+https://vsr.bz)"

# Refuse a fetch that drops more than this many known feed-era games, or
# more than this share of every VSR game, compared with the snapshot.
MAX_DROPPED_FEED_GAMES = 10
MAX_DROPPED_SHARE = 0.02

# The spreadsheet's data rows are 2..1310 (row 1 is the header).
SHEET_LAST_ROW = 1310
FIRST_FEED_ROW = SHEET_LAST_ROW + 1

# Feed-era pairing against our recordings. Ours always supersedes.
PAIR_DAY_TOLERANCE = 1          # F9 dates are US-local; ours are UTC
PAIR_JACCARD_MIN = 0.4
PAIR_DURATION_SEC = 30          # F9 logs the engine timer (median gap 0.3 s)
PAIR_DURATION_JACCARD_MIN = 0.6

MAX_TEXT_LEN = 200
MAX_NAME_LEN = 64
MAX_LIST_LEN = 16

FEED_SCHEMA_VERSION = 1
ROW_IDS_SCHEMA_VERSION = 1
LEDGER_SCHEMA_VERSION = 2
GAMES_SCHEMA_VERSION = 1
AUDIT_SCHEMA_VERSION = 1
PULL_LOG_SCHEMA_VERSION = 1

HELD_REASONS = {"unresolved_commander": "Commander name not known yet"}


class FeedError(Exception):
    """The feed could not be used (malformed, too large, no vsr games)."""


# ---------------------------------------------------------------------------
# Stdlib-only part: fetch, normalize, hash (also used by the Actions plan job)
# ---------------------------------------------------------------------------

def fetch(url: str = FEED_URL, timeout: float = FETCH_TIMEOUT_SEC,
          max_bytes: int = MAX_FEED_BYTES) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise FeedError(f"feed is larger than {max_bytes} bytes")
    return data


def parse_feed(data: bytes) -> dict:
    try:
        raw = json.loads(data.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as e:
        raise FeedError(f"feed is not JSON ({e})") from e
    if not isinstance(raw, dict):
        raise FeedError("feed is not a JSON object")
    return raw


_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]")


def _text(value, limit: int = MAX_TEXT_LEN) -> str | None:
    if value is None:
        return None
    s = _CONTROL_RE.sub("", str(value)).strip()
    return s[:limit] if s else None


def _names(value) -> list[str]:
    if not isinstance(value, list):
        return []
    out = []
    for item in value[:MAX_LIST_LEN]:
        name = _text(item, MAX_NAME_LEN)
        if name:
            out.append(name)
    return out


def _game(date_key: str, map_key: str, g: dict) -> dict:
    return {
        "key": f"{date_key}/{map_key}",
        "date": _text(g.get("date")) or date_key,
        "map": _text(g.get("map")) or map_key,
        "commanders": _text(g.get("commanders")),
        "factions": _text(g.get("factions")),
        "winner": _text(g.get("winner")),
        "winning_faction": _text(g.get("winningFaction")),
        "time": _text(g.get("time")),
        "team_one": _names(g.get("teamOne")),
        "team_two": _names(g.get("teamTwo")),
        "team_one_straggler": _names(g.get("teamOneStraggler")),
        "team_two_straggler": _names(g.get("teamTwoStraggler")),
        "late_joiners": _names(g.get("lateJoiners")),
        "cameras": _names(g.get("cameras")),
        "comment": _text(g.get("_comment")),
    }


def normalize(raw: dict) -> list[dict]:
    """Game records under `vsr.<year>.raw_<year>.month.<month>.<date>.<map>`,
    in the feed's own order. Nothing else in the feed is read: not the other
    top-level keys, and not F9's summaries inside `vsr` (`processed_data`,
    `data_<year>`)."""
    vsr = raw.get("vsr") if isinstance(raw, dict) else None
    if not isinstance(vsr, dict):
        raise FeedError("feed has no vsr object")
    games: list[dict] = []
    seen: set[str] = set()
    for year in sorted((k for k in vsr if re.fullmatch(r"\d{4}", str(k))), key=int):
        block = vsr.get(year)
        raw_year = block.get(f"raw_{year}") if isinstance(block, dict) else None
        months = raw_year.get("month") if isinstance(raw_year, dict) else None
        if not isinstance(months, dict):
            continue
        for days in months.values():
            if not isinstance(days, dict):
                continue
            for date_key, maps in days.items():
                if not isinstance(maps, dict):
                    continue
                for map_key, g in maps.items():
                    if not isinstance(g, dict):
                        continue
                    game = _game(str(date_key), str(map_key), g)
                    if game["key"] in seen:
                        continue
                    seen.add(game["key"])
                    games.append(game)
    if not games:
        raise FeedError("feed has no vsr games")
    return games


def games_sha(games: list[dict]) -> str:
    blob = json.dumps(games, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def load_json(path: Path, default=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, indent=2, ensure_ascii=False)
        f.write("\n")


def write_if_changed(path: Path, obj) -> bool:
    if load_json(path) == obj:
        return False
    write_json(path, obj)
    return True


def feed_changed(data: bytes, snapshot: dict | None) -> bool:
    """Plan-job check: do the feed's `vsr` games differ from the snapshot?
    Raises FeedError when the feed itself is unusable."""
    games = normalize(parse_feed(data))
    return not snapshot or snapshot.get("sha256") != games_sha(games)


# ---------------------------------------------------------------------------
# Snapshot
# ---------------------------------------------------------------------------

def _row_of(registry: dict | None, key: str) -> int | None:
    return ((registry or {}).get("rows") or {}).get(key)


def refresh_snapshot(fetch_enabled: bool = True, fetcher=fetch) -> dict:
    """Fetch the feed and update f9_feed.json when its `vsr` games changed.

    Returns `{status, reason, snapshot, previous, refused_sha}` where status
    is `updated`, `unchanged`, `offline` (fetch disabled), `fetch_failed`
    or `refused`. `snapshot` is always the snapshot this run should use
    (the committed one unless the fetch was accepted)."""
    previous = load_json(FEED_PATH)
    result = {"status": "offline", "reason": None, "snapshot": previous,
              "previous": previous, "refused_sha": None}
    if not fetch_enabled:
        return result
    try:
        data = fetcher()
    except FeedError as e:
        result.update(status="refused", reason=str(e))
        return result
    except Exception as e:  # network, TLS, HTTP errors: keep the snapshot
        result.update(status="fetch_failed", reason=f"{type(e).__name__}: {e}")
        return result

    raw_sha = hashlib.sha256(data).hexdigest()
    try:
        games = normalize(parse_feed(data))
    except FeedError as e:
        result.update(status="refused", reason=str(e), refused_sha=raw_sha)
        return result

    if previous and previous.get("games"):
        registry = load_json(ROW_IDS_PATH, {})
        old_keys = {g["key"] for g in previous["games"]}
        new_keys = {g["key"] for g in games}
        dropped = old_keys - new_keys
        dropped_feed = [k for k in dropped
                        if (_row_of(registry, k) or FIRST_FEED_ROW) >= FIRST_FEED_ROW]
        if (len(dropped_feed) > MAX_DROPPED_FEED_GAMES
                or len(dropped) > MAX_DROPPED_SHARE * len(old_keys)):
            result.update(
                status="refused", refused_sha=raw_sha,
                reason=(f"feed drops {len(dropped)} known games "
                        f"({len(dropped_feed)} after the spreadsheet)"))
            return result

    sha = games_sha(games)
    if previous and previous.get("sha256") == sha:
        result["status"] = "unchanged"
        return result
    snapshot = {
        "schema_version": FEED_SCHEMA_VERSION,
        "source": {"url": FEED_URL, "page": SOURCE_PAGE_URL, "section": "vsr"},
        "sha256": sha,
        "game_count": len(games),
        "games": games,
    }
    write_json(FEED_PATH, snapshot)
    result.update(status="updated", snapshot=snapshot)
    return result


# ---------------------------------------------------------------------------
# Row ids
# ---------------------------------------------------------------------------

def _imp():
    """The spreadsheet importer's helpers (stdlib-only module)."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import import_f9_ledger
    return import_f9_ledger


def _game_content(imp, date_raw, map_title, commanders, duration_sec,
                  winner=None) -> tuple:
    d = imp.parse_date(date_raw) if date_raw else None
    return (d.strftime("%Y-%m-%d") if d else str(date_raw or ""),
            imp.strip_map_title(map_title), imp.norm(commanders),
            duration_sec, imp.norm(winner) if winner is not None else None)


def _feed_content(imp, g: dict, with_winner: bool = True) -> tuple:
    c = _game_content(imp, g.get("date"), g.get("map"), g.get("commanders"),
                      imp.parse_duration(g.get("time")),
                      g.get("winner") if with_winner else None)
    return c


def _sheet_content(imp, r: dict, with_winner: bool = True) -> tuple:
    return _game_content(imp, r.get("date_raw"), r.get("map"), r.get("commanders"),
                         r.get("duration_sec"),
                         r.get("winner") if with_winner else None)


def seed_rows(games: list[dict], sheet_rows: list[dict]) -> dict[str, int]:
    """Map each spreadsheet row to its feed key by content, one to one:
    date + map + commanders + duration + winner, then without the winner,
    then without the duration, then without the map."""
    imp = _imp()
    passes = (
        lambda c: c,
        lambda c: c[:4],
        lambda c: c[:3],
        lambda c: (c[0], c[2], c[3]),
    )
    feed_full = {g["key"]: _feed_content(imp, g) for g in games}
    sheet_full = {r["row"]: _sheet_content(imp, r) for r in sheet_rows}
    assigned: dict[str, int] = {}
    used_rows: set[int] = set()
    for project in passes:
        queues: dict[tuple, list[str]] = {}
        for g in games:
            if g["key"] in assigned:
                continue
            queues.setdefault(project(feed_full[g["key"]]), []).append(g["key"])
        for r in sheet_rows:
            if r["row"] in used_rows:
                continue
            q = queues.get(project(sheet_full[r["row"]]))
            if q:
                assigned[q.pop(0)] = r["row"]
                used_rows.add(r["row"])
    return assigned


def allocate_rows(games: list[dict], previous_games: list[dict] | None,
                  registry: dict | None, sheet_rows: list[dict] | None
                  ) -> tuple[dict, dict]:
    """Sticky `{key: row}`. Returns `(registry, changes)`; ids are never
    reused, and a vanished key's row moves to a new key only when the new
    game matches the old one on date, map, commanders and duration."""
    imp = _imp()
    reg = {"schema_version": ROW_IDS_SCHEMA_VERSION,
           "sheet_last_row": SHEET_LAST_ROW,
           "rows": dict((registry or {}).get("rows") or {})}
    rows = reg["rows"]
    changes = {"seeded": 0, "renamed": [], "allocated": []}
    if not rows and sheet_rows:
        seeded = seed_rows(games, sheet_rows)
        rows.update(seeded)
        changes["seeded"] = len(seeded)

    keys_now = {g["key"] for g in games}
    vanished = [k for k in rows if k not in keys_now]
    old_content: dict[str, tuple] = {}
    for g in previous_games or []:
        if g["key"] in vanished:
            old_content[g["key"]] = _feed_content(imp, g, with_winner=False)[:4]
    if sheet_rows:
        by_row = {r["row"]: r for r in sheet_rows}
        for k in vanished:
            if k not in old_content and rows[k] in by_row:
                old_content[k] = _sheet_content(imp, by_row[rows[k]], False)[:4]

    next_row = max([SHEET_LAST_ROW, *rows.values()]) + 1
    for g in games:
        key = g["key"]
        if key in rows:
            continue
        content = _feed_content(imp, g, with_winner=False)[:4]
        matches = [k for k, c in old_content.items() if c == content and k in rows]
        if len(matches) == 1:
            old = matches[0]
            rows[key] = rows.pop(old)
            old_content.pop(old, None)
            changes["renamed"].append({"from": old, "to": key, "row": rows[key]})
            continue
        rows[key] = next_row
        changes["allocated"].append({"key": key, "row": next_row})
        next_row += 1
    reg["rows"] = dict(sorted(rows.items(), key=lambda kv: kv[1]))
    return reg, changes


# ---------------------------------------------------------------------------
# Derivation
# ---------------------------------------------------------------------------

def _corpus_view(all_match_data: list[dict], resolver, imp, match_name_for):
    out = []
    for md in all_match_data:
        m = md.get("match") or {}
        try:
            dt = datetime.fromisoformat(str(m.get("date") or "").replace("Z", "+00:00"))
        except ValueError:
            continue
        leaders = m.get("team_leaders") or {}
        raw_map = str(m.get("map") or "")
        name = match_name_for(raw_map) if match_name_for else raw_map
        winner = m.get("winner") or {}
        out.append({
            "id": m.get("id"),
            "date": dt.date(),
            "map_stem": imp.strip_map_title(name or ""),
            "map_file_stem": re.sub(r"\.bzn$", "", raw_map.lower()),
            "leader_s64s": {str((leaders.get("1") or {}).get("s64") or ""),
                            str((leaders.get("2") or {}).get("s64") or "")} - {""},
            "leader_names": {resolver.keyname((leaders.get("1") or {}).get("name")),
                             resolver.keyname((leaders.get("2") or {}).get("name"))} - {""},
            "players": {resolver.keyname(p.get("name"))
                        for p in md.get("leaderboard") or [] if p.get("name")},
            "duration": float(m.get("duration_sec") or 0.0),
            "decided_by": winner.get("decided_by"),
            "winner_team": winner.get("team") if winner.get("team") in (1, 2) else None,
            "leaders": leaders,
        })
    return out


def _pair(items: list[dict], corpus: list[dict], blocked: set, resolver, imp,
          map_aliases, title_index, need_roster: bool) -> dict[int, tuple]:
    """Greedy one-to-one pairing of F9 games with our recordings.

    Each item: {row, date (date), map_title, c1, c2, names (set of keynames
    or empty), duration_sec}. A candidate is a recording within +-1 day with
    the same commander pair and roster Jaccard >= 0.4 (skipped when the F9
    game lists no roster and `need_roster` is false), and either the same
    map or a duration within 30 s at Jaccard >= 0.6. Closest duration wins,
    then highest Jaccard. Returns {item index: (corpus index, jaccard, gap)}."""
    cands = []
    for i, p in enumerate(items):
        if p["date"] is None:
            continue
        f9_s64s = {resolver.resolve(p["c1"]), resolver.resolve(p["c2"])} - {None}
        f9_names = {resolver.keyname(p["c1"]), resolver.keyname(p["c2"])}
        p_key = imp.resolve_map_key(p["map_title"], map_aliases, title_index)
        p_stem = imp.strip_map_title(p["map_title"])
        for j, o in enumerate(corpus):
            if o["id"] in blocked:
                continue
            if abs((o["date"] - p["date"]).days) > PAIR_DAY_TOLERANCE:
                continue
            if not ((len(f9_s64s) == 2 and f9_s64s == o["leader_s64s"])
                    or f9_names == o["leader_names"]):
                continue
            if p["names"]:
                union = len(p["names"] | o["players"]) or 1
                jac = len(p["names"] & o["players"]) / union
            elif need_roster:
                continue
            else:
                jac = None
            if jac is not None and jac < PAIR_JACCARD_MIN:
                continue
            gap = (abs(float(p["duration_sec"]) - o["duration"])
                   if p["duration_sec"] is not None and o["duration"] > 0 else math.inf)
            map_ok = o["map_stem"] == p_stem or (bool(p_key) and p_key == o["map_file_stem"])
            dur_ok = gap <= PAIR_DURATION_SEC and (jac is None or jac >= PAIR_DURATION_JACCARD_MIN)
            if not (map_ok or dur_ok):
                continue
            cands.append((gap, -(jac or 0.0), i, j))
    cands.sort()
    paired: dict[int, tuple] = {}
    used: set[int] = set()
    for gap, neg_jac, i, j in cands:
        if i in paired or j in used:
            continue
        paired[i] = (j, -neg_jac, gap)
        used.add(j)
    return paired


def _feed_record(g: dict, row: int) -> dict:
    cams = {c.lower() for c in g.get("cameras") or []}

    def side(names):
        kept = [n for n in names if n.lower() not in cams]
        return ", ".join(kept) or None

    return {
        "Date": g.get("date"), "Map": g.get("map"), "Commanders": g.get("commanders"),
        "Factions": g.get("factions"), "Winner": g.get("winner"),
        "Winning Faction": g.get("winning_faction"), "Time": g.get("time"),
        "Team One": side(g.get("team_one") or []),
        "Team Two": side(g.get("team_two") or []),
        "Straggler 1": ", ".join(g.get("team_one_straggler") or []) or None,
        "Straggler 2": ", ".join(g.get("team_two_straggler") or []) or None,
        "Late Joiners": ", ".join(g.get("late_joiners") or []) or None,
        "_row": row,
    }


def _display_item(imp, resolver, row, date_raw, map_title, commanders,
                  duration_sec, team_one, team_two) -> dict | None:
    c1, c2 = imp.parse_commanders(commanders or "")
    d = imp.parse_date(date_raw) if date_raw else None
    if not (c1 and c2 and d):
        return None
    names = {resolver.keyname(x) for x in [c1, c2, *(team_one or []), *(team_two or [])]}
    return {"row": row, "date": d.date(), "map_title": map_title or "", "c1": c1,
            "c2": c2, "names": names if (team_one and team_two) else set(),
            "duration_sec": duration_sec}


def derive(snapshot: dict | None, registry: dict, sheet_ledger: dict,
           sheet_audit: dict | None, all_match_data: list[dict],
           match_name_for=None) -> dict:
    """The merged ledger, community rollups and per-row audit for one run."""
    imp = _imp()
    name_map, exclude, map_aliases, title_index, _manifest = imp.load_inputs()
    resolver = imp.build_resolver(name_map)
    rows_by_key = (registry or {}).get("rows") or {}
    games = (snapshot or {}).get("games") or []
    sheet_rows = (sheet_audit or {}).get("rows") or []
    sheet_by_row = {r["row"]: r for r in sheet_rows}

    feed_games = []
    sheet_era = []
    for g in games:
        row = rows_by_key.get(g["key"])
        if row is None:
            continue
        (sheet_era if row <= SHEET_LAST_ROW else feed_games).append((row, g))
    feed_games.sort(key=lambda t: t[0])
    game_by_row = {row: g for row, g in feed_games}

    # ---- gates 1-7 ----------------------------------------------------
    reasons: dict[int, str] = {}
    recs = [_feed_record(g, row) for row, g in feed_games]
    stage, funnel, notes = imp.build_eligible_rows(recs, resolver, reasons)

    # Same game as a spreadsheet row under a new key (never a new game).
    sheet_keys = set()
    for r in sheet_rows:
        c = _sheet_content(imp, r)
        sheet_keys.add(c)
    kept_stage = []
    for p in stage:
        g = game_by_row[p["row"]]
        if _feed_content(imp, g) in sheet_keys:
            funnel["x_sheet_duplicate"] += 1
            reasons[p["row"]] = "x_sheet_duplicate"
            continue
        kept_stage.append(p)
    stage = kept_stage

    # ---- pairing against our recordings (ours supersedes) ---------------
    corpus = _corpus_view(all_match_data, resolver, imp, match_name_for)
    corpus_ids = {o["id"] for o in corpus}
    sheet_overlaps = sheet_ledger.get("overlaps") or []
    sheet_consumed = {ov["match_id"] for ov in sheet_overlaps if ov.get("match_id")}
    items = [{"row": p["row"], "date": p["date"].date(), "map_title": p["map_title"],
              "c1": p["c1"], "c2": p["c2"],
              "names": {resolver.keyname(x) for x in [p["c1"], p["c2"], *p["t1"], *p["t2"]]},
              "duration_sec": p["duration_sec"]} for p in stage]
    paired = _pair(items, corpus, sheet_consumed, resolver, imp, map_aliases,
                   title_index, need_roster=True)
    funnel["g7_overlap"] = len(paired)

    feed_overlaps, feed_duels, held = [], [], []
    excluded_by_name: Counter = Counter()
    row_fates: dict[int, dict] = {}
    for i, p in enumerate(stage):
        g = game_by_row[p["row"]]
        if i in paired:
            j, jac, gap = paired[i]
            o = corpus[j]
            feed_overlaps.append({
                "f9_row": p["row"],
                "match_id": o["id"],
                "jaccard": round(jac, 3),
                "duration_gap_sec": None if math.isinf(gap) else round(gap, 1),
                "f9_winner_name": p["winner"],
                "our_team": imp.our_team_for_winner(p["winner"], o["leaders"], resolver),
                "our_decided_by_at_import": o["decided_by"],
                "source": "feed",
                "key": g["key"],
            })
            row_fates[p["row"]] = {"fate": "matched", "match_id": o["id"],
                                   "jaccard": round(jac, 3),
                                   "duration_gap_sec": None if math.isinf(gap) else round(gap, 1)}
            continue
        hit = imp.excluded_name_hit(p, exclude)
        if hit:
            funnel["x_excluded_name"] += 1
            excluded_by_name[hit] += 1
            reasons[p["row"]] = "x_excluded_name"
            continue
        duel = imp.ledger_duel(p, resolver, map_aliases, title_index)
        unresolved = [duel["commanders"][s]["name"] for s in ("1", "2")
                      if not duel["commanders"][s]["steam64"]]
        if unresolved:
            funnel["held"] += 1
            held.append({**duel, "source": "feed", "key": g["key"],
                         "reason": "unresolved_commander", "unresolved": unresolved})
            row_fates[p["row"]] = {"fate": "held", "reason": "unresolved_commander",
                                   "unresolved": unresolved}
            continue
        feed_duels.append({**duel, "source": "feed", "key": g["key"]})
        row_fates[p["row"]] = {"fate": "rated"}
    funnel["FINAL"] = len(feed_duels)
    for row, reason in reasons.items():
        row_fates.setdefault(row, {"fate": "excluded", "reason": reason})

    drops = (*imp.FUNNEL_PARTITION_DROPS, "x_sheet_duplicate")
    partition = (sum(funnel[k] for k in drops) + funnel["g7_overlap"]
                 + funnel["held"] + funnel["FINAL"])
    if partition != funnel["rows_total"]:
        print(f"  WARN: F9 feed funnel partition {partition} != "
              f"rows_total {funnel['rows_total']}")

    feed_duels.sort(key=lambda d: (d["date"], d["row"]))
    feed_overlaps.sort(key=lambda o: o["f9_row"])

    # ---- display-only pairing: label recordings F9 also logged ----------
    rated_or_paired = {d["row"] for d in feed_duels} | {o["f9_row"] for o in feed_overlaps}
    rated_or_paired |= {h["row"] for h in held}
    display_items = []
    for row, g in feed_games:
        if row in rated_or_paired:
            continue
        it = _display_item(imp, resolver, row, g.get("date"), g.get("map"),
                           g.get("commanders"), imp.parse_duration(g.get("time")),
                           g.get("team_one"), g.get("team_two"))
        if it:
            display_items.append(it)
    stale_sheet_rows = {ov["f9_row"] for ov in sheet_overlaps
                        if ov.get("match_id") not in corpus_ids}
    for r in sheet_rows:
        if r.get("fate") == "excluded" or r["row"] in stale_sheet_rows:
            it = _display_item(imp, resolver, r["row"], r.get("date_raw"), r.get("map"),
                               r.get("commanders"), r.get("duration_sec"),
                               r.get("team_one"), r.get("team_two"))
            if it:
                display_items.append(it)
    taken = ({ov["match_id"] for ov in sheet_overlaps if ov.get("match_id") in corpus_ids}
             | {o["match_id"] for o in feed_overlaps})
    display = _pair(display_items, corpus, taken, resolver, imp, map_aliases,
                    title_index, need_roster=False)
    f9_row_by_match: dict[str, int] = {}
    for ov in sheet_overlaps:
        if ov.get("match_id") in corpus_ids:
            f9_row_by_match[ov["match_id"]] = ov["f9_row"]
    for ov in feed_overlaps:
        f9_row_by_match[ov["match_id"]] = ov["f9_row"]
    display_by_row: dict[int, str] = {}
    for i, (j, _jac, _gap) in display.items():
        mid = corpus[j]["id"]
        f9_row_by_match[mid] = display_items[i]["row"]
        display_by_row[display_items[i]["row"]] = mid

    # ---- spreadsheet edits we ignore --------------------------------------
    edits_ignored = []
    sheet_rows_in_feed = set()
    kn = resolver.keyname

    def roster(names):
        return sorted(kn(x) for x in names or [])

    def cmdr_pair(text):
        return [kn(x) for x in imp.parse_commanders(text or "")]

    for row, g in sheet_era:
        sheet_rows_in_feed.add(row)
        r = sheet_by_row.get(row)
        if not r:
            continue
        changed = []
        if _feed_content(imp, g)[0] != _sheet_content(imp, r)[0]:
            changed.append("date")
        if imp.strip_map_title(g.get("map")) != imp.strip_map_title(r.get("map")):
            changed.append("map")
        if cmdr_pair(g.get("commanders")) != cmdr_pair(r.get("commanders")):
            changed.append("commanders")
        if kn(g.get("winner")) != kn(r.get("winner")):
            changed.append("winner")
        if imp.parse_duration(g.get("time")) != r.get("duration_sec"):
            changed.append("duration")
        if (roster(g.get("team_one")) != roster(r.get("team_one"))
                or roster(g.get("team_two")) != roster(r.get("team_two"))):
            changed.append("rosters")
        if changed:
            edits_ignored.append({
                "row": row, "key": g["key"], "fields": changed,
                "sheet": {"date": r.get("date_raw"), "map": r.get("map"),
                          "commanders": r.get("commanders"), "winner": r.get("winner"),
                          "duration_sec": r.get("duration_sec")},
                "feed": {"date": g.get("date"), "map": g.get("map"),
                         "commanders": g.get("commanders"), "winner": g.get("winner"),
                         "duration_sec": imp.parse_duration(g.get("time"))},
            })
    sheet_rows_absent = sorted(set(sheet_by_row) - sheet_rows_in_feed)

    # ---- merged ledger ------------------------------------------------------
    feed_funnel = {k: funnel[k] for k in sorted(funnel)}
    feed_funnel.update(dict(notes))
    sha = (snapshot or {}).get("sha256")
    provenance = dict(sheet_ledger.get("provenance") or {})
    provenance["feed"] = {"url": FEED_URL, "page": SOURCE_PAGE_URL, "section": "vsr",
                          "sha256": sha, "game_count": len(games)}
    ledger = {
        "schema_version": LEDGER_SCHEMA_VERSION,
        "provenance": provenance,
        "funnel": sheet_ledger.get("funnel") or {},
        "duels": list(sheet_ledger.get("duels") or []) + feed_duels,
        "overlaps": list(sheet_overlaps) + feed_overlaps,
        "excluded": sheet_ledger.get("excluded") or {},
        "feed_funnel": feed_funnel,
        "feed_excluded": {"by_name": {k: excluded_by_name[k] for k in sorted(excluded_by_name)}},
        "held": held,
    }
    community = imp.build_community(ledger["duels"], resolver, None)
    community["sources"] = {
        "sheet_sha256": provenance.get("sheet_sha256"),
        "feed_sha256": sha,
    }

    audit_rows = []
    for row, g in feed_games:
        fate = row_fates.get(row) or {"fate": "excluded", "reason": None}
        entry = {
            "row": row, "key": g["key"], "date": g.get("date"),
            "map": g.get("map"), "commanders": g.get("commanders"),
            "winner": g.get("winner"),
            "duration_sec": imp.parse_duration(g.get("time")),
            **fate,
        }
        if row in display_by_row:
            entry["logged_match_id"] = display_by_row[row]
        audit_rows.append(entry)

    return {
        "ledger": ledger,
        "community": community,
        "resolver": resolver,
        "f9_row_by_match": f9_row_by_match,
        "feed_overlaps": feed_overlaps,
        "audit_rows": audit_rows,
        "edits_ignored": edits_ignored,
        "sheet_rows_absent": sheet_rows_absent,
        "sheet_era_count": len(sheet_era),
        "feed_funnel": feed_funnel,
        "snapshot_sha": sha,
        "game_count": len(games),
    }


def sheet_overlap_ids(ledger: dict | None) -> frozenset:
    """Match ids the spreadsheet import consumed (the VSR-C map-blind guard
    exempts exactly these, as before the feed existed)."""
    return frozenset(
        ov.get("match_id") for ov in (ledger or {}).get("overlaps") or []
        if ov.get("match_id") and ov.get("source") != "feed")


# ---------------------------------------------------------------------------
# Pipeline entry points
# ---------------------------------------------------------------------------

def run(snapshot_result: dict | None, all_match_data: list[dict],
        match_name_for=None) -> dict | None:
    """Allocate rows, derive, and write f9_ledger.json + f9_community.json.
    Returns the derivation (plus `snapshot_result`) or None when the frozen
    sheet ledger is missing."""
    sheet_ledger = load_json(SHEET_LEDGER_PATH)
    if not sheet_ledger:
        print("  WARN: f9_sheet_ledger.json missing; F9 duels skipped")
        return None
    sheet_audit = load_json(SHEET_AUDIT_PATH)
    snapshot_result = snapshot_result or {"status": "offline",
                                          "snapshot": load_json(FEED_PATH),
                                          "previous": load_json(FEED_PATH)}
    snapshot = snapshot_result.get("snapshot")
    previous = snapshot_result.get("previous")
    registry_before = load_json(ROW_IDS_PATH, {})
    if not (registry_before.get("rows") or (sheet_audit or {}).get("rows")):
        # Without either, spreadsheet games would come back as new feed games.
        print("  WARN: f9_row_ids.json and f9_sheet_audit.json both missing; "
              "feed games skipped (run scripts/import_f9_ledger.py --audit)")
        snapshot = None
    registry, changes = allocate_rows(
        (snapshot or {}).get("games") or [],
        (previous or {}).get("games") if previous else None,
        registry_before, (sheet_audit or {}).get("rows"))
    if registry != registry_before:
        write_json(ROW_IDS_PATH, registry)
    result = derive(snapshot, registry, sheet_ledger, sheet_audit, all_match_data,
                    match_name_for)
    write_if_changed(LEDGER_PATH, result["ledger"])
    write_if_changed(COMMUNITY_PATH, result["community"])
    result["row_changes"] = changes
    result["snapshot_result"] = snapshot_result
    fn = result["feed_funnel"]
    print(f"F9 feed: {snapshot_result.get('status')}"
          + (f" ({snapshot_result.get('reason')})" if snapshot_result.get("reason") else "")
          + f" · {result['game_count']} vsr games · {result['sheet_era_count']} spreadsheet-era"
          + f" · {fn.get('rows_total', 0)} after it: {fn.get('FINAL', 0)} rated, "
          + f"{fn.get('g7_overlap', 0)} matched to recordings, {fn.get('held', 0)} held")
    if changes["seeded"]:
        print(f"  F9 row ids: seeded {changes['seeded']} spreadsheet rows")
    for ch in changes["renamed"]:
        print(f"  F9 row {ch['row']}: key renamed {ch['from']} -> {ch['to']}")
    if changes["allocated"]:
        print(f"  F9 row ids: {len(changes['allocated'])} new games")
    if result["edits_ignored"]:
        print(f"  F9 edits to spreadsheet rows ignored: {len(result['edits_ignored'])} "
              f"(rows {', '.join(str(e['row']) for e in result['edits_ignored'])})")
    for h in result["ledger"]["held"]:
        print(f"  F9 row {h['row']} held: unknown commander {', '.join(h['unresolved'])} "
              f"(add it to data/external/f9_name_map.json)")
    return result


def _display_name(resolver, name, s64):
    return resolver.display(name, s64) if resolver else name


def _games_payload(derivation: dict, rated_rows: set[int] | None) -> dict:
    imp = _imp()
    resolver = derivation["resolver"]
    ledger = derivation["ledger"]
    games = []
    for d in ledger["duels"]:
        if rated_rows is not None and d["row"] not in rated_rows:
            continue
        cmdrs = {}
        for s in ("1", "2"):
            c = d["commanders"][s]
            _canon, code = imp.parse_faction((d.get("factions") or {}).get(s))
            cmdrs[s] = {"name": _display_name(resolver, c["name"], c.get("steam64")),
                        "steam64": c.get("steam64"), "faction": code}
        thugs = {s: [{"name": _display_name(resolver, t["name"], t.get("steam64")),
                      "steam64": t.get("steam64")} for t in d["thugs"][s]]
                 for s in ("1", "2")}
        games.append({
            "id": f"f9-{d['row']}",
            "row": d["row"],
            "date": d["date"],
            "map_title": d["map_title"],
            "map_key": d.get("map_key"),
            "size": d["size"],
            "duration_sec": d["duration_sec"],
            "commanders": cmdrs,
            "thugs": thugs,
            "winner_side": d["winner_side"],
            "source": d.get("source") or "sheet",
        })
    games.sort(key=lambda g: (g["date"], g["row"]))
    matched = {str(row): mid for mid, row in derivation["f9_row_by_match"].items()}
    return {
        "schema_version": GAMES_SCHEMA_VERSION,
        "source": {"name": PROVIDER_NAME, "url": PROVIDER_URL, "page": SOURCE_PAGE_URL},
        "games": games,
        "matched": dict(sorted(matched.items(), key=lambda kv: int(kv[0]))),
    }


def _latest_payload(games_payload: dict) -> dict:
    """The newest F9-only games, newest first, for the home page."""
    newest = sorted(games_payload["games"], key=lambda g: (g["date"], g["row"]),
                    reverse=True)[:LATEST_COUNT]
    return {
        "schema_version": GAMES_SCHEMA_VERSION,
        "source": games_payload["source"],
        "games": newest,
    }


def _disagreements(derivation: dict, all_match_data: list[dict]) -> list[dict]:
    winners = {}
    for md in all_match_data:
        m = md.get("match") or {}
        w = m.get("winner") or {}
        if w.get("team") in (1, 2):
            winners[m.get("id")] = (w.get("team"), w.get("decided_by"))
    out = []
    for ov in derivation["ledger"]["overlaps"]:
        ours = winners.get(ov.get("match_id"))
        if not ours or ov.get("our_team") not in (1, 2):
            continue
        if ov["our_team"] != ours[0]:
            out.append({"row": ov["f9_row"], "match_id": ov["match_id"],
                        "f9_winner": ov.get("f9_winner_name"),
                        "f9_team": ov["our_team"], "our_team": ours[0],
                        "decided_by": ours[1],
                        "source": ov.get("source") or "sheet"})
    out.sort(key=lambda d: d["row"])
    return out


def _pull_entry(prev_audit: dict | None, audit: dict, previous: dict | None,
                snapshot: dict | None) -> dict | None:
    prev_rows = {r["row"]: r for r in (prev_audit or {}).get("rows") or []}
    rows = {r["row"]: r for r in audit["rows"]}
    first = prev_audit is None
    old_games = {g["key"]: g for g in (previous or {}).get("games") or []}
    new_games = {g["key"]: g for g in (snapshot or {}).get("games") or []}
    added = sorted(set(new_games) - set(old_games))
    removed = sorted(set(old_games) - set(new_games))
    edited = sorted(k for k in set(new_games) & set(old_games) if new_games[k] != old_games[k])

    def fate(r):
        return (r or {}).get("fate")

    rated = sorted(r for r in rows if fate(rows[r]) == "rated" and fate(prev_rows.get(r)) != "rated")
    unrated = sorted(r for r in prev_rows if fate(prev_rows[r]) == "rated"
                     and fate(rows.get(r)) not in ("rated", "matched"))
    matched = [{"row": r, "match_id": rows[r]["match_id"]} for r in sorted(rows)
               if fate(rows[r]) == "matched"
               and (fate(prev_rows.get(r)) != "matched"
                    or prev_rows[r].get("match_id") != rows[r].get("match_id"))]
    held = sorted(r for r in rows if fate(rows[r]) == "held" and fate(prev_rows.get(r)) != "held")
    released = sorted(r for r in prev_rows if fate(prev_rows[r]) == "held"
                      and fate(rows.get(r)) != "held")
    if not first and not (added or removed or edited or rated or unrated
                          or matched or held or released):
        return None
    at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    sha = (snapshot or {}).get("sha256") or ""
    entry = {
        "id": f"{at}-{sha[:8]}",
        "at": at,
        "kind": "pull",
        "sha256": sha,
        "first": first,
        "added": len(added) if first else added,
        "removed": removed,
        "edited": edited,
        "rated": rated,
        "unrated": unrated,
        "matched": matched,
        "held": held,
        "released": released,
    }
    return entry


def write_outputs(derivation: dict | None, cmdr_history: dict | None,
                  all_match_data: list[dict]) -> None:
    """f9_games.json, f9_latest.json and f9_audit.json every run; a pull-log
    entry on change."""
    if not derivation:
        return
    rated_rows = None
    sheet_rated_now = None
    if cmdr_history is not None:
        rated_rows = {d.get("external_row") for d in cmdr_history.get("duels") or []
                      if d.get("source") == "f9"}
        sheet_rated_now = sum(1 for r in rated_rows if r is not None and r <= SHEET_LAST_ROW)
    games_payload = _games_payload(derivation, rated_rows)
    write_if_changed(GAMES_PATH, games_payload)
    write_if_changed(LATEST_PATH, _latest_payload(games_payload))

    ledger = derivation["ledger"]
    sheet_duel_rows = {d["row"] for d in ledger["duels"] if d.get("source") != "feed"}
    funnel = derivation["feed_funnel"]
    audit = {
        "schema_version": AUDIT_SCHEMA_VERSION,
        "source": {"name": PROVIDER_NAME, "url": PROVIDER_URL, "feed_url": FEED_URL,
                   "page": SOURCE_PAGE_URL, "section": "vsr"},
        "feed": {
            "sha256": derivation["snapshot_sha"],
            "game_count": derivation["game_count"],
            "sheet_era": derivation["sheet_era_count"],
            "feed_era": funnel.get("rows_total", 0),
            "sheet_rows_absent": derivation["sheet_rows_absent"],
        },
        "funnel": funnel,
        "reasons": {**_imp().FUNNEL_REASONS, **HELD_REASONS},
        "rows": derivation["audit_rows"],
        "edits_ignored": derivation["edits_ignored"],
        "disagreements": _disagreements(derivation, all_match_data),
        "sheet_duels": {
            "total": len(sheet_duel_rows),
            "rated_now": sheet_rated_now,
            "not_rated_rows": (sorted(sheet_duel_rows - rated_rows)
                               if rated_rows is not None else None),
        },
        "recordings_labelled": len(derivation["f9_row_by_match"]),
        "games_listed": len(games_payload["games"]),
    }

    prev_audit = load_json(AUDIT_PATH)
    snapshot_result = derivation.get("snapshot_result") or {}
    log = load_json(PULL_LOG_PATH) or {"schema_version": PULL_LOG_SCHEMA_VERSION, "pulls": []}
    log.setdefault("pulls", [])
    appended = False
    if snapshot_result.get("status") == "refused" and snapshot_result.get("refused_sha"):
        last_refused = next((p for p in reversed(log["pulls"]) if p.get("kind") == "refused"), None)
        if not last_refused or last_refused.get("sha256") != snapshot_result["refused_sha"]:
            at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            log["pulls"].append({
                "id": f"{at}-{snapshot_result['refused_sha'][:8]}",
                "at": at, "kind": "refused",
                "sha256": snapshot_result["refused_sha"],
                "reason": snapshot_result.get("reason"),
            })
            appended = True
    entry = _pull_entry(prev_audit, audit, snapshot_result.get("previous"),
                        snapshot_result.get("snapshot"))
    if entry:
        log["pulls"].append(entry)
        appended = True
    if appended:
        log["pulls"].sort(key=lambda p: p.get("at") or "")
        write_json(PULL_LOG_PATH, log)
    write_if_changed(AUDIT_PATH, audit)
    print(f"F9 outputs: {len(games_payload['games'])} community games listed · "
          f"{len(derivation['f9_row_by_match'])} recordings labelled · "
          f"{len(audit['disagreements'])} winner disagreements"
          + (" · pull log updated" if appended else ""))


def main() -> int:
    """`python scripts/f9_feed.py --check`: fetch and report, write nothing."""
    import argparse
    ap = argparse.ArgumentParser(description="F9bomber feed check (writes nothing)")
    ap.add_argument("--check", action="store_true", help="fetch and compare to the snapshot")
    args = ap.parse_args()
    if not args.check:
        ap.print_help()
        return 0
    data = fetch()
    games = normalize(parse_feed(data))
    snap = load_json(FEED_PATH)
    print(f"{len(games)} vsr games, sha {games_sha(games)[:16]}; snapshot "
          f"{'matches' if snap and snap.get('sha256') == games_sha(games) else 'differs'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
