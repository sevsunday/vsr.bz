"""VSR seasons: a season rating per calendar half-year, for VSR-T and VSR-C.

A second walk over the two lifetime histories. Each half (H1 = January to
June, H2 = July to December, UTC) starts every player from a seed halfway
between 1500 and their lifetime rating, then replays the half's games
with the lifetime rules: the stored performance and K for VSR-T, the
stored K, blended score and thug handicap for VSR-C. Nothing here changes
a lifetime rating, and neither rating module imports this one
(critique/decisions/elo-seasons.md).

Pure module, no I/O. `build(elo_history, cmdr_history)` returns
`(elo_seasons, elo_seasons_history)` dicts ready for `json.dump`. It
raises when the lifetime histories no longer rebuild from their own
stored fields (`self_check`), so a lifetime rule change can never publish
wrong seasons.

Output files (written by scripts/process_stats.py, both in the
load_cache_index skip set):
  * data/processed/elo_seasons.json          standings, read by pages
  * data/processed/elo_seasons_history.json  per-game walk, read by gates

Corpus-wide, picker-unaware, NOT in the pipeline cache key. Algorithm
spec: DEVELOPER_GUIDE.md section 13.18. Output schemas:
docs/DATA_DICTIONARY.md section 21.
"""

from __future__ import annotations

from datetime import datetime, timezone

import elo
import elo_commander
import vtsr_bands

# Bump when the calendar, compression, seed rule, place lines or either
# update rule changes. Season values compare only within one version.
SEASON_SCHEMA_VERSION = 1

# seed = anchor + SEASON_COMPRESSION * (lifetime before - anchor)
SEASON_COMPRESSION = 0.5

# Place lines: the lifetime provisional thresholds, counted this half.
SEASON_PLACE_GAMES = elo.ELO_PROVISIONAL_THRESHOLD              # 10 games
SEASON_PLACE_DUELS = elo_commander.CMDR_PROVISIONAL_THRESHOLD   # 5 duels

FORM_LENGTH = 10

# Largest allowed miss when the self-check rebuilds a stored lifetime
# update. The stored inputs are rounded (before 2 dp, performance 4 dp,
# thug means 2 dp), so a correct rebuild misses by about 0.013 at most.
SELF_CHECK_AFTER_TOL = 0.02
SELF_CHECK_EXPECTED_TOL = 0.0001

_HALF_LABELS = {1: "Jan–Jun", 2: "Jul–Dec"}

# Season numbering, display only: SEASON_ONE is Season 1 and every later
# half counts up by one. Earlier halves are the Preseason. Frozen:
# changing SEASON_ONE renames every season. It changes no season value,
# so it is not a SEASON_SCHEMA_VERSION change.
SEASON_ONE = "2026-H2"
PRESEASON_NAME = "Preseason"


# ---------------------------------------------------------------------------
# Calendar
# ---------------------------------------------------------------------------

def _utc(value) -> datetime | None:
    """A history timestamp or day (`2026-11-18T05:20:02+00:00`,
    `2025-01-02`) as an aware UTC datetime. None when unparseable."""
    if not value or not isinstance(value, str):
        return None
    s = value.strip()
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def season_id(value) -> str | None:
    """`2026-H2` for a timestamp or day in that half, None if unparseable."""
    dt = _utc(value)
    if dt is None:
        return None
    return f"{dt.year}-H{1 if dt.month <= 6 else 2}"


def _season_index(sid: str) -> int:
    return int(sid[:4]) * 2 + int(sid[-1]) - 1


def _season_at(index: int) -> str:
    return f"{index // 2}-H{index % 2 + 1}"


def season_start(sid: str) -> str:
    year, half = int(sid[:4]), int(sid[-1])
    return f"{year}-01-01T00:00:00Z" if half == 1 else f"{year}-07-01T00:00:00Z"


def season_end(sid: str) -> str:
    """Exclusive end: the next half's start."""
    return season_start(_season_at(_season_index(sid) + 1))


def season_label(sid: str) -> str:
    """`Jul–Dec 2026`: the half's dates."""
    return f"{_HALF_LABELS[int(sid[-1])]} {sid[:4]}"


def season_number(sid: str) -> int | None:
    """1 for SEASON_ONE, counting up one per half. None before it."""
    n = _season_index(sid) - _season_index(SEASON_ONE) + 1
    return n if n >= 1 else None


def season_name(sid: str) -> str:
    """`Season 1`, or `Preseason` for a half before SEASON_ONE."""
    n = season_number(sid)
    return f"Season {n}" if n is not None else PRESEASON_NAME


def open_season(elo_history: dict, cmdr_history: dict) -> str | None:
    """The half holding the newest entry in either lifetime history,
    excluded recordings and F9bomber duels included."""
    ids = [season_id(e.get("match_date")) for e in (elo_history.get("history") or [])]
    ids += [season_id(d.get("date")) for d in (cmdr_history.get("duels") or [])]
    ids = [s for s in ids if s]
    return max(ids, key=_season_index) if ids else None


def seed(lifetime_before: float, anchor: float) -> float:
    """A player's season start: halfway from the anchor to their lifetime
    rating on their first rated game of the half."""
    return anchor + SEASON_COMPRESSION * (float(lifetime_before) - anchor)


# ---------------------------------------------------------------------------
# Shared readers
# ---------------------------------------------------------------------------

def _rated_entries(elo_history: dict) -> list[dict]:
    return [e for e in (elo_history.get("history") or [])
            if not e.get("match_excluded")]


def _t_key(row: dict) -> str:
    """VSR-T player key: steam64, else name (the lifetime rule)."""
    s64 = row.get("steam64")
    return str(s64) if s64 else (row.get("name") or "")


def _c_key(side: dict) -> str:
    """VSR-C commander key: steam64, else `name:` plus the name (the rule
    in elo_commander.compute_commander_elo)."""
    s64 = side.get("steam64")
    return str(s64) if s64 else f"name:{side.get('name', '')}"


def _teams(rows: list[dict]) -> list:
    """Each row's side, read from its `wins.s`: rows with the same score
    are teammates. None when the row has no wins block."""
    return [(r.get("wins") or {}).get("s") for r in rows]


def _t_expected(i: int, ratings: list[float], teams: list) -> float:
    """VSR-T expected performance of row `i` against the median of its
    reference rows (the other team, else everyone else)."""
    ref = elo._reference_indices(i, teams)
    r_ref = elo.opponent_reference_rating([ratings[j] for j in ref])
    return elo.expected_performance(ratings[i], r_ref)


def _t_update(r_before: float, k: float, perf: float, e: float) -> tuple[float, float]:
    """One VSR-T step: (delta, after) with loss aversion, taper and floor."""
    dr = k * elo.ELO_RATING_SCALE * (perf - e)
    if dr < 0:
        dr = dr * elo.ELO_K_LOSS_AVERSION * elo.floor_taper(r_before)
    after = r_before + dr
    if after < elo.ELO_RATING_FLOOR:
        after = elo.ELO_RATING_FLOOR
    return dr, after


def _c_expected(r1: float, r2: float, handicap: dict) -> float:
    """VSR-C expected score of side 1 with the stored thug means."""
    return elo_commander.expected_score(
        r1, r2, handicap.get("t1_thug_mean"), handicap.get("t2_thug_mean"),
        handicap.get("lambda", elo_commander.CMDR_LAMBDA_TEAM_HANDICAP))


def _blended(side: dict) -> float:
    blend = side.get("score_blend") or {}
    s = blend.get("s_blended")
    return float(side.get("score") if s is None else s)


class _KClock:
    """Lifetime VSR-T K inputs: rated games so far and the time since the
    player's previous rated match (scripts/elo.py, Phase 2B)."""

    def __init__(self) -> None:
        self.games: dict[str, int] = {}
        self.last: dict[str, datetime | None] = {}

    def k(self, key: str, when: datetime | None) -> float:
        prev = self.last.get(key)
        days = 0.0
        if prev is not None and when is not None:
            days = max(0.0, (when - prev).total_seconds() / 86400.0)
        return elo.k_factor(self.games.get(key, 0), days)

    def played(self, key: str, when: datetime | None) -> None:
        self.games[key] = self.games.get(key, 0) + 1
        self.last[key] = when


# ---------------------------------------------------------------------------
# Self-check
# ---------------------------------------------------------------------------

def self_check(elo_history: dict, cmdr_history: dict) -> dict:
    """Rebuild every stored lifetime update from the stored fields.

    Three checks per row: the stored `after` and `expected` follow from
    the stored inputs, and the stored `before` equals the same key's
    previous `after` (1500 on a first game), which proves the season walk
    keys players the way the lifetime walk did. Returns the largest
    misses; raises ValueError past SELF_CHECK_AFTER_TOL or
    SELF_CHECK_EXPECTED_TOL.
    """
    worst = {"vsr_t_after": 0.0, "vsr_t_expected": 0.0, "vsr_t_chain": 0.0,
             "vsr_c_after": 0.0, "vsr_c_expected": 0.0, "vsr_c_chain": 0.0}

    def note(name: str, miss: float, tol: float, where: str) -> None:
        if miss > worst[name]:
            worst[name] = miss
        if miss > tol:
            ladder, field = name.split("_", 2)[1:]
            what = "before vs previous after" if field == "chain" else field
            raise ValueError(f"lifetime VSR-{ladder.upper()} rebuild misses "
                             f"{what} by {miss:.5f} at {where} (limit {tol})")

    clock = _KClock()
    last_after: dict[str, float] = {}
    for e in _rated_entries(elo_history):
        rows = e.get("deltas") or []
        when = _utc(e.get("match_date"))
        keys = [_t_key(r) for r in rows]
        before = [float(r["before"]) for r in rows]
        teams = _teams(rows)
        where = f"VSR-T match {e.get('match_id')}"
        for i, r in enumerate(rows):
            note("vsr_t_chain", abs(before[i] - last_after.get(keys[i], elo.ELO_ANCHOR)),
                 SELF_CHECK_AFTER_TOL, where)
            ei = _t_expected(i, before, teams)
            _, after = _t_update(before[i], clock.k(keys[i], when),
                                 float(r["performance"]), ei)
            note("vsr_t_after", abs(after - float(r["after"])), SELF_CHECK_AFTER_TOL, where)
            note("vsr_t_expected", abs(ei - float(r["expected"])),
                 SELF_CHECK_EXPECTED_TOL, where)
        for i, r in enumerate(rows):
            clock.played(keys[i], when)
            last_after[keys[i]] = float(r["after"])

    last_after = {}
    for d in cmdr_history.get("duels") or []:
        sides = d["commanders"]
        where = (f"VSR-C duel {d.get('match_id')}" if d.get("source") != "f9"
                 else f"VSR-C duel f9:{d.get('external_row')}")
        b = {s: float(sides[s]["before"]) for s in ("1", "2")}
        e1 = _c_expected(b["1"], b["2"], d.get("team_handicap") or {})
        for s, e in (("1", e1), ("2", 1.0 - e1)):
            side = sides[s]
            key = _c_key(side)
            note("vsr_c_chain",
                 abs(b[s] - last_after.get(key, elo_commander.CMDR_ELO_ANCHOR)),
                 SELF_CHECK_AFTER_TOL, where)
            after = b[s] + float(side["k"]) * (_blended(side) - e)
            note("vsr_c_after", abs(after - float(side["after"])), SELF_CHECK_AFTER_TOL, where)
            note("vsr_c_expected", abs(e - float(side["expected"])),
                 SELF_CHECK_EXPECTED_TOL, where)
        for s in ("1", "2"):
            last_after[_c_key(sides[s])] = float(sides[s]["after"])
    return worst


# ---------------------------------------------------------------------------
# Season walks
# ---------------------------------------------------------------------------

def _new_state(seed_value: float) -> dict:
    return {"seed": seed_value, "rating": seed_value, "games": 0,
            "w": 0, "l": 0, "d": 0, "external": 0,
            "peak": None, "peak_at": None, "peak_date": None,
            "form": [], "afters": []}


def _record_game(st: dict, dr: float, after: float, at: str, date: str | None) -> None:
    st["rating"] = after
    st["games"] += 1
    st["afters"].append(after)
    st["form"].append(round(dr, 2))
    if len(st["form"]) > FORM_LENGTH:
        del st["form"][: len(st["form"]) - FORM_LENGTH]
    if st["peak"] is None or after > st["peak"]:
        st["peak"] = after
        st["peak_at"] = at
        st["peak_date"] = date


def _require_season(value, where: str) -> str:
    sid = season_id(value)
    if sid is None:
        raise ValueError(f"{where} has no parseable date ({value!r})")
    return sid


def walk_vsr_t(elo_history: dict) -> tuple[list[dict], dict]:
    """The VSR-T season walk. Returns the history payload rows (one per
    rated match) and the per-(season, player) state."""
    states: dict[tuple[str, str], dict] = {}
    clock = _KClock()
    out: list[dict] = []
    for e in _rated_entries(elo_history):
        rows = e.get("deltas") or []
        match_id = e.get("match_id", "")
        sid = _require_season(e.get("match_date"), f"VSR-T match {match_id}")
        when = _utc(e.get("match_date"))
        keys = [_t_key(r) for r in rows]
        teams = _teams(rows)

        # Every seed in the match is set before any season rating moves.
        seeded = []
        for i, key in enumerate(keys):
            if (sid, key) not in states:
                states[(sid, key)] = _new_state(seed(rows[i]["before"], elo.ELO_ANCHOR))
                seeded.append(True)
            else:
                seeded.append(False)
        before = [states[(sid, k)]["rating"] for k in keys]

        steps = []
        for i, key in enumerate(keys):
            ei = _t_expected(i, before, teams)
            dr, after = _t_update(before[i], clock.k(key, when),
                                  float(rows[i]["performance"]), ei)
            steps.append((ei, dr, after))

        out_rows = []
        for i, key in enumerate(keys):
            ei, dr, after = steps[i]
            st = states[(sid, key)]
            _record_game(st, dr, after, match_id, None)
            s = teams[i]
            if s == 1.0:
                st["w"] += 1
            elif s == 0.0:
                st["l"] += 1
            elif s is not None:
                st["d"] += 1
            clock.played(key, when)
            row = {"steam64": rows[i].get("steam64"),
                   "before": round(before[i], 2), "after": round(after, 2),
                   "delta": round(dr, 2), "expected": round(ei, 4)}
            if seeded[i]:
                row["seed"] = round(st["seed"], 2)
            out_rows.append(row)
        out.append({"match_id": match_id, "season_id": sid, "rows": out_rows})
    return out, states


def walk_vsr_c(cmdr_history: dict) -> tuple[list[dict], dict]:
    """The VSR-C season walk over every duel, F9bomber duels included.
    Returns the history payload rows (one per duel) and the
    per-(season, commander) state."""
    states: dict[tuple[str, str], dict] = {}
    out: list[dict] = []
    for d in cmdr_history.get("duels") or []:
        source = d.get("source") or "telemetry"
        external = source == "f9"
        at = f"f9:{d.get('external_row')}" if external else d.get("match_id", "")
        sid = _require_season(d.get("date"), f"VSR-C duel {at}")
        sides = d["commanders"]
        keys = {s: _c_key(sides[s]) for s in ("1", "2")}

        seeded = {}
        for s in ("1", "2"):
            if (sid, keys[s]) not in states:
                states[(sid, keys[s])] = _new_state(
                    seed(sides[s]["before"], elo_commander.CMDR_ELO_ANCHOR))
                seeded[s] = True
            else:
                seeded[s] = False
        before = {s: states[(sid, keys[s])]["rating"] for s in ("1", "2")}
        e1 = _c_expected(before["1"], before["2"], d.get("team_handicap") or {})
        expected = {"1": e1, "2": 1.0 - e1}
        winner = {"team1": "1", "team2": "2"}.get(d.get("outcome"))

        out_sides = {}
        for s in ("1", "2"):
            side = sides[s]
            dr = float(side["k"]) * (_blended(side) - expected[s])
            after = before[s] + dr
            st = states[(sid, keys[s])]
            _record_game(st, dr, after, at, d.get("date", ""))
            if winner == s:
                st["w"] += 1
            elif winner is not None:
                st["l"] += 1
            if external:
                st["external"] += 1
            row = {"key": keys[s], "before": round(before[s], 2),
                   "after": round(after, 2), "delta": round(dr, 2),
                   "expected": round(expected[s], 4)}
            if seeded[s]:
                row["seed"] = round(st["seed"], 2)
            out_sides[s] = row
        out.append({"source": source, "match_id": d.get("match_id", ""),
                    "external_row": d.get("external_row"), "season_id": sid,
                    "sides": out_sides})
    return out, states


# ---------------------------------------------------------------------------
# Standings
# ---------------------------------------------------------------------------

def _latest_names_t(elo_history: dict) -> dict[str, dict]:
    """Newest display name and steam64 per VSR-T key."""
    who: dict[str, dict] = {}
    for e in _rated_entries(elo_history):
        for r in e.get("deltas") or []:
            who[_t_key(r)] = {"name": r.get("name") or "", "steam64": r.get("steam64")}
    return who


def _latest_names_c(cmdr_history: dict) -> dict[str, dict]:
    """Newest display name and steam64 per VSR-C key."""
    who: dict[str, dict] = {}
    for d in cmdr_history.get("duels") or []:
        for s in ("1", "2"):
            side = d["commanders"][s]
            s64 = side.get("steam64")
            who[_c_key(side)] = {"name": side.get("name") or "",
                                 "steam64": str(s64) if s64 else None}
    return who


def _sort_rows(rows: list[tuple[float, dict]]) -> list[dict]:
    """Highest season rating first, then name, then key."""
    rows.sort(key=lambda t: (-t[0], (t[1].get("name") or "").casefold(),
                             t[1].get("key") or t[1].get("steam64") or ""))
    return [r for _, r in rows]


def _vsr_t_row(key: str, st: dict, who: dict) -> dict:
    placed = st["games"] >= SEASON_PLACE_GAMES
    band = vtsr_bands.walk_bands([st["seed"]] + st["afters"]) if placed else None
    ident = who.get(key) or {}
    return {
        "name": ident.get("name") or key,
        "steam64": ident.get("steam64"),
        "placed": placed,
        "games": st["games"],
        "record": {"w": st["w"], "l": st["l"], "d": st["d"]},
        "rating": round(st["rating"], 1),
        "peak": round(st["peak"], 1),
        "peak_at": st["peak_at"],
        "seed": round(st["seed"], 2),
        "band_index": band,
        "band_tier": vtsr_bands.band_tier(band) if band is not None else None,
        "band_half": vtsr_bands.band_half(band) if band is not None else None,
        "band_label": vtsr_bands.band_label(band) if band is not None else None,
        "win_history": list(st["form"]),
    }


def _vsr_c_row(key: str, st: dict, who: dict) -> dict:
    ident = who.get(key) or {}
    return {
        "key": key,
        "name": ident.get("name") or key,
        "steam64": ident.get("steam64"),
        "placed": st["games"] >= SEASON_PLACE_DUELS,
        "duels": st["games"],
        "duels_external": st["external"],
        "record": {"w": st["w"], "l": st["l"]},
        "rating": round(st["rating"], 2),
        "peak": round(st["peak"], 2),
        "peak_at": st["peak_at"],
        "peak_date": st["peak_date"],
        "seed": round(st["seed"], 2),
        "win_history": list(st["form"]),
    }


def standings(elo_history: dict, cmdr_history: dict,
              t_walk: list[dict], t_states: dict,
              c_walk: list[dict], c_states: dict) -> list[dict]:
    """One block per half, oldest first, from the first half with a game
    in either history up to the open season."""
    open_sid = open_season(elo_history, cmdr_history)
    if open_sid is None:
        return []
    firsts = [_season_index(x["season_id"]) for x in t_walk + c_walk]
    first = min(firsts) if firsts else _season_index(open_sid)
    first = min(first, _season_index(open_sid))
    who_t = _latest_names_t(elo_history)
    who_c = _latest_names_c(cmdr_history)

    seasons = []
    for idx in range(first, _season_index(open_sid) + 1):
        sid = _season_at(idx)
        t_rows = _sort_rows([(st["rating"], _vsr_t_row(key, st, who_t))
                             for (s, key), st in t_states.items() if s == sid])
        c_rows = _sort_rows([(st["rating"], _vsr_c_row(key, st, who_c))
                             for (s, key), st in c_states.items() if s == sid])
        c_here = [x for x in c_walk if x["season_id"] == sid]
        seasons.append({
            "id": sid,
            "label": season_label(sid),
            "number": season_number(sid),
            "name": season_name(sid),
            "start": season_start(sid),
            "end": season_end(sid),
            "open": sid == open_sid,
            "vsr_t": {
                "matches": sum(1 for x in t_walk if x["season_id"] == sid),
                "players": len(t_rows),
                "rows": t_rows,
            },
            "vsr_c": {
                "duels": len(c_here),
                "duels_external": sum(1 for x in c_here if x["source"] == "f9"),
                "rows": c_rows,
            },
        })
    return seasons


def build(elo_history: dict, cmdr_history: dict) -> tuple[dict, dict]:
    """Both season payloads, or ValueError when the self-check fails.
    Reads its inputs only; never mutates them."""
    self_check(elo_history, cmdr_history)
    t_walk, t_states = walk_vsr_t(elo_history)
    c_walk, c_states = walk_vsr_c(cmdr_history)
    seasons_payload = {
        "season_schema_version": SEASON_SCHEMA_VERSION,
        "season_compression": SEASON_COMPRESSION,
        "season_place_games": SEASON_PLACE_GAMES,
        "season_place_duels": SEASON_PLACE_DUELS,
        "open_season": open_season(elo_history, cmdr_history),
        "season_one": SEASON_ONE,
        "external_provider": cmdr_history.get("external_provider"),
        "seasons": standings(elo_history, cmdr_history,
                             t_walk, t_states, c_walk, c_states),
    }
    history_payload = {
        "season_schema_version": SEASON_SCHEMA_VERSION,
        "season_compression": SEASON_COMPRESSION,
        "vsr_t": t_walk,
        "vsr_c": c_walk,
    }
    return seasons_payload, history_payload
