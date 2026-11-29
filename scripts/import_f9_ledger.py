#!/usr/bin/env python3
"""
VSR -- F9bomber spreadsheet importer (one-shot) + shared F9 helpers.

Reads F9bomber's hand-kept match spreadsheet (f9stats/*.xlsx), applies the
locked eligibility funnel, resolves identities against the project's
Steam64 registry + the committed alias table, and pairs dual-recorded games
against our own telemetry corpus (ours supersedes).

  data/external/f9_sheet_ledger.json  the September import: duels, overlap
                                      stamps, funnel, provenance. FROZEN:
                                      the default mode refuses to overwrite
                                      it without --force, and the pipeline
                                      never writes it.
  data/external/f9_sheet_audit.json   `--audit`: one row per sheet row with
                                      its fate (rated / matched / excluded
                                      + reason). Written only when the
                                      recomputed funnel agrees with the
                                      frozen sheet ledger. Feeds the /f9/
                                      audit page and seeds f9_row_ids.json.

The live feed (scripts/f9_feed.py) reuses the gates, resolver, map join
and community rollups below. The pipeline merges the frozen sheet ledger
with the feed into data/external/f9_ledger.json and rebuilds
data/external/f9_community.json every run.

THIS SCRIPT IS NOT PART OF THE PIPELINE. It requires openpyxl (import-time
dependency of read_rows() only). Decision memo:
critique/decisions/f9-external-duels.md. Docs: docs/DATA_DICTIONARY.md
"External Community Ledger (F9bomber)".

Locked eligibility funnel (2026-09-13 operator sign-off; order matters
and the counters form a strict partition of the sheet's data rows):

  1. both Team One and Team Two lists present            (x_no_rosters)
  2. commanders parse as exactly "A vs B"                (x_bad_cmdr_parse)
     - names de-duped within each side; a commander accidentally listed
       in their own thug column is dropped from that list (notes only)
  3. even teams, thug count in {2, 3, 4} per side        (x_uneven / x_size)
     -> 3v3 / 4v4 / 5v5 lobbies only
  4. no participant doubles as a straggler               (x_straggler)
  5. winner is one of the two commanders                 (x_winner)
  6. duration present and >= MIN_DURATION_SEC            (x_nodur / x_short)
  7. exact-duplicate row dedup                           (x_exact_dup)
  8. overlap pairing vs our corpus -- ours supersedes    (g7_overlap)
     (paired rows become overlaps[] jogger entries regardless of
     excluded names; date +-1 day for the US-local vs UTC skew,
     same stripped map title, commander pair by Steam64 set when both
     resolve else keyname set, greedy one-to-one by participant-name
     Jaccard with floor OVERLAP_JACCARD_MIN)
  9. excluded-name filter on the remaining rows          (x_excluded_name)

Identity: exact norm() match against data/steamid_to_name.txt +
elo_current.json ratings names, with data/external/f9_name_map.json as
the override table. NEVER substring-matched; ambiguous (multi-Steam64)
names stay unresolved (steam64 null -> name-keyed ladder row).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_XLSX = PROJECT_ROOT / "f9stats" / "f9stats-20260913.xlsx"
EXTERNAL_DIR = PROJECT_ROOT / "data" / "external"
NAME_MAP_PATH = EXTERNAL_DIR / "f9_name_map.json"
MAP_ALIASES_PATH = EXTERNAL_DIR / "f9_map_aliases.json"
SHEET_LEDGER_PATH = EXTERNAL_DIR / "f9_sheet_ledger.json"
SHEET_AUDIT_PATH = EXTERNAL_DIR / "f9_sheet_audit.json"
# Merged sheet + feed ledger and its rollups, written by the pipeline.
LEDGER_PATH = EXTERNAL_DIR / "f9_ledger.json"
COMMUNITY_PATH = EXTERNAL_DIR / "f9_community.json"
ADJUDICATIONS_PATH = PROJECT_ROOT / "data" / "match_outcome_adjudications.json"
AUTO_APPLIED_NOTE_PREFIX = "auto-applied from F9bomber ledger"
STEAMID_PATH = PROJECT_ROOT / "data" / "steamid_to_name.txt"
ELO_CURRENT_PATH = PROJECT_ROOT / "data" / "processed" / "elo_current.json"
MANIFEST_PATH = PROJECT_ROOT / "data" / "processed" / "matches.json"
REGISTRY_PATH = PROJECT_ROOT / "data" / "map-registry.json"

PROVIDER_NAME = "F9bomber"
PROVIDER_URL = "https://f9bomber.com"

# Locked gate constants. MIN_DURATION_SEC mirrors scripts/elo.py's
# ELO_MIN_DURATION_SEC: 0 since 2026-11-08, so the gate only rejects rows
# with no recorded time (x_nodur).
MIN_DURATION_SEC = 0
THUGS_PER_SIDE = (2, 3, 4)          # 3v3 / 4v4 / 5v5 with commanders
OVERLAP_DAY_TOLERANCE = 1           # F9 dates are US-local; ours are UTC
OVERLAP_JACCARD_MIN = 0.4

LEDGER_SCHEMA_VERSION = 1
COMMUNITY_SCHEMA_VERSION = 1
SHEET_AUDIT_SCHEMA_VERSION = 1

# Funnel bucket -> short reason shown on the /f9/ audit page.
FUNNEL_REASONS = {
    "x_no_rosters": "No rosters",
    "x_bad_cmdr_parse": "Commanders unreadable",
    "x_uneven": "Uneven teams",
    "x_size": "Not 3v3 to 5v5",
    "x_straggler": "Straggler in the roster",
    "x_late_joiner": "Late joiner",
    "x_winner": "Winner is not a commander",
    "x_nodur": "No duration",
    "x_short": "Too short",
    "x_bad_date": "Date unreadable",
    "x_exact_dup": "Duplicate row",
    "x_sheet_duplicate": "Same game as a spreadsheet row",
    "x_excluded_name": "Excluded player",
}
# Drop buckets that, with g7_overlap and FINAL, partition rows_total.
FUNNEL_PARTITION_DROPS = (
    "x_no_rosters", "x_bad_cmdr_parse", "x_uneven", "x_size", "x_straggler",
    "x_late_joiner", "x_winner", "x_nodur", "x_short", "x_bad_date",
    "x_exact_dup", "x_excluded_name",
)

# Faction spellings seen on the sheet -> canonical name + project code.
FACTION_CANON = {
    "i.s.d.f": ("ISDF", "i"),
    "isdf": ("ISDF", "i"),
    "hadean": ("Hadean", "e"),
    "scion": ("Scion", "f"),
}


# ---------------------------------------------------------------------------
# Parsing helpers (validated against the sheet in the import investigation)
# ---------------------------------------------------------------------------

def norm(name: str | None) -> str:
    """Lowercase-alphanumeric name normalization. The ONLY comparison
    form used anywhere in this importer -- never substring-match."""
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def parse_list(raw) -> list[str]:
    """Comma list, tolerating the sheet's `[a, b]` bracket style."""
    if raw is None:
        return []
    s = str(raw).strip()
    if not s:
        return []
    if s.startswith("[") and s.endswith("]"):
        s = s[1:-1]
    return [b.strip(" '\"") for b in re.split(r",\s*", s) if b.strip(" '\"")]


def parse_date(raw) -> datetime | None:
    """Sheet dates are `M.D.YY` (US-local calendar day)."""
    m = re.match(r"^(\d{1,2})\.(\d{1,2})\.(\d{2})$", str(raw).strip())
    if not m:
        return None
    return datetime(2000 + int(m.group(3)), int(m.group(1)), int(m.group(2)))


def parse_duration(raw) -> int | None:
    """`MM:SS` or `H:MM:SS` -> seconds."""
    if raw in (None, ""):
        return None
    m = re.match(r"^(\d+):(\d+)(?::(\d+))?$", str(raw).strip())
    if not m:
        return None
    a, b, c = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    return a * 3600 + b * 60 + c if m.group(3) is not None else a * 60 + b


def parse_commanders(raw) -> tuple[str | None, str | None]:
    parts = re.split(r"\s+vs\.?\s+", str(raw).strip(), flags=re.I)
    if len(parts) != 2:
        return None, None
    return parts[0].strip(), parts[1].strip()


def strip_map_title(name: str | None) -> str:
    """Map-title stem for joining F9 titles against registry titles and
    manifest display names (same rule the import investigation used)."""
    s = (name or "").lower().strip()
    s = re.sub(r"\.bzn$", "", s)
    s = re.sub(r"vsr$", "", s)
    s = re.sub(r"^(vsr:\s*|st:\s*|tvd:\s*)+", "", s)
    return re.sub(r"[^a-z0-9]", "", s)


def parse_faction(raw: str | None) -> tuple[str | None, str | None]:
    """-> (canonical_name, code) or (None, None)."""
    got = FACTION_CANON.get((raw or "").lower().strip())
    return got if got else (None, None)


# ---------------------------------------------------------------------------
# Identity resolution
# ---------------------------------------------------------------------------

class Resolver:
    """norm-name -> Steam64 resolution: alias table first, then a UNIQUE
    exact hit across steamid_to_name.txt + elo_current ratings names."""

    def __init__(self, name_map: dict[str, str], by_name: dict[str, set[str]],
                 canonical_by_s64: dict[str, str]):
        self.name_map = name_map
        self.by_name = by_name
        self.canonical_by_s64 = canonical_by_s64
        # Derived alias view for keyname(): normed F9 spelling -> normed
        # canonical spelling (so 'Blue Banana' and 'blue' collapse in
        # Jaccard sets / record merges even before Steam64s enter).
        self.name_aliases = {}
        for f9_norm, s64 in name_map.items():
            canon = canonical_by_s64.get(s64)
            if canon:
                self.name_aliases[f9_norm] = norm(canon)

    def keyname(self, name: str | None) -> str:
        k = norm(name)
        return self.name_aliases.get(k, k)

    def resolve(self, name: str | None) -> str | None:
        k = norm(name)
        if k in self.name_map:
            return self.name_map[k]
        hits = self.by_name.get(k, set())
        return next(iter(hits)) if len(hits) == 1 else None

    def display(self, name: str, s64: str | None) -> str:
        """Canonical display name when resolved, F9 spelling otherwise."""
        if s64 and self.canonical_by_s64.get(s64):
            return self.canonical_by_s64[s64]
        return name


def build_resolver(name_map: dict[str, str]) -> Resolver:
    by_name: dict[str, set[str]] = defaultdict(set)
    canonical_by_s64: dict[str, str] = {}
    for line in STEAMID_PATH.read_text(encoding="utf-8").splitlines():
        if "=" not in line:
            continue
        s64, name = line.split("=", 1)
        s64, name = s64.strip(), name.strip()
        if not (s64.isdigit() and name):
            continue
        by_name[norm(name)].add(s64)
        canonical_by_s64[s64] = name  # last wins (load_known_players parity)
    try:
        elo = json.loads(ELO_CURRENT_PATH.read_text(encoding="utf-8"))
        for r in elo.get("ratings", []):
            if r.get("steam64"):
                by_name[norm(r.get("name"))].add(str(r["steam64"]))
                canonical_by_s64.setdefault(str(r["steam64"]), r.get("name") or "")
    except (OSError, json.JSONDecodeError):
        print("WARN: elo_current.json unavailable; resolving from "
              "steamid_to_name.txt only")
    return Resolver(name_map, dict(by_name), canonical_by_s64)


# ---------------------------------------------------------------------------
# Import
# ---------------------------------------------------------------------------

def fail(msg: str) -> None:
    print(f"FATAL: {msg}")
    sys.exit(1)


def load_inputs():
    name_cfg = json.loads(NAME_MAP_PATH.read_text(encoding="utf-8"))
    map_cfg = json.loads(MAP_ALIASES_PATH.read_text(encoding="utf-8"))
    name_map = {norm(k): str(v) for k, v in (name_cfg.get("map") or {}).items()}
    exclude = {norm(x) for x in (name_cfg.get("exclude_names") or [])}
    map_aliases = {norm(k): str(v) for k, v in (map_cfg.get("map") or {}).items()}

    # Fail-loud: every alias Steam64 must exist in the registry file.
    steam_text = STEAMID_PATH.read_text(encoding="utf-8")
    known_s64 = {line.split("=", 1)[0].strip()
                 for line in steam_text.splitlines() if "=" in line}
    for f9_norm, s64 in name_map.items():
        if s64 not in known_s64:
            fail(f"f9_name_map entry {f9_norm!r} -> {s64} is not in "
                 f"{STEAMID_PATH.name}; add the canonical line first")

    registry = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
    reg_maps = registry.get("maps") or registry
    if not isinstance(reg_maps, dict):
        fail("map-registry.json has an unexpected shape")
    for f9_stem, key in map_aliases.items():
        if key not in reg_maps:
            fail(f"f9_map_aliases entry {f9_stem!r} -> {key!r} is not a "
                 f"map-registry.json key")

    # Title-stem -> registry key index (alias table wins; first hit on a
    # stem collision, deterministic via sorted keys).
    title_index: dict[str, str] = {}
    for key in sorted(reg_maps):
        entry = reg_maps[key]
        if not isinstance(entry, dict):
            continue
        stem = strip_map_title(entry.get("title") or "")
        if stem and stem not in title_index:
            title_index[stem] = key
        kstem = strip_map_title(key)
        if kstem and kstem not in title_index:
            title_index[kstem] = key

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    return name_map, exclude, map_aliases, title_index, manifest


def read_rows(xlsx_path: Path) -> list[dict]:
    try:
        import openpyxl
    except ImportError:
        fail("openpyxl is required for the one-shot import "
             "(pip install openpyxl); the pipeline itself never needs it")
    wb = openpyxl.load_workbook(xlsx_path, data_only=True)
    ws = wb.active
    headers = [ws.cell(1, c).value for c in range(1, 12)]
    expected = ["Date", "Map", "Commanders", "Factions", "Winner",
                "Winning Faction", "Time", "Team One", "Team Two",
                "Straggler 1", "Straggler 2"]
    if headers != expected:
        fail(f"unexpected sheet headers {headers!r}; expected {expected!r}")
    rows = []
    for r in range(2, ws.max_row + 1):
        rec = {headers[c - 1]: ws.cell(r, c).value for c in range(1, 12)}
        rec["_row"] = r
        rows.append(rec)
    return rows


def resolve_map_key(map_title: str, map_aliases: dict, title_index: dict):
    """Registry key for an F9 title: alias table first, then the registry
    title-stem index. None when the map is unknown to us. Module-level so
    scripts/apply_f9_adjudications.py shares the exact join rule."""
    return (map_aliases.get(norm(map_title))
            or title_index.get(strip_map_title(map_title)))


def stage_dedup_key(p: dict, resolver: Resolver) -> tuple:
    """Exact-duplicate identity of a stage row (gate 7)."""
    return (p["date"], strip_map_title(p["map_title"]),
            resolver.keyname(p["c1"]), resolver.keyname(p["c2"]),
            tuple(sorted(resolver.keyname(x) for x in p["t1"])),
            tuple(sorted(resolver.keyname(x) for x in p["t2"])),
            p["duration_sec"], resolver.keyname(p["winner"]))


def build_eligible_rows(rows: list[dict], resolver: Resolver,
                        reasons: dict | None = None,
                        ) -> tuple[list[dict], Counter, Counter]:
    """Gates 1-7 (everything BEFORE overlap pairing): returns
    `(stage, funnel, notes)` where `stage` is the pre-overlap eligible row
    list (`{row, date, map_title, c1, c2, winner, duration_sec, t1, t2,
    factions_raw}`). Shared by run_import(), the live feed
    (scripts/f9_feed.py) and the one-shot scripts/apply_f9_adjudications.py
    (which re-derives the eligible set for its pairing-uniqueness gates).
    `reasons`, when given, receives `{row: funnel_bucket}` for every
    dropped row. A record may carry `Late Joiners` (feed only); any name
    there drops the row as `x_late_joiner`."""
    funnel: Counter = Counter()
    funnel["rows_total"] = len(rows)
    notes: Counter = Counter()

    def drop(rec: dict, bucket: str) -> None:
        funnel[bucket] += 1
        if reasons is not None:
            reasons[rec["_row"]] = bucket

    stage: list[dict] = []
    seen_keys: set = set()
    for rec in rows:
        t1 = parse_list(rec["Team One"])
        t2 = parse_list(rec["Team Two"])
        if not (t1 and t2):
            drop(rec, "x_no_rosters")
            continue
        c1, c2 = parse_commanders(rec["Commanders"])
        if not (c1 and c2):
            drop(rec, "x_bad_cmdr_parse")
            continue
        u1 = list(dict.fromkeys(t1))
        u2 = list(dict.fromkeys(t2))
        if len(u1) != len(t1) or len(u2) != len(t2):
            notes["note_dup_name_in_team"] += 1
        if norm(c1) in {norm(x) for x in u1} or norm(c2) in {norm(x) for x in u2}:
            notes["note_cmdr_in_thugs"] += 1
            u1 = [x for x in u1 if norm(x) != norm(c1)]
            u2 = [x for x in u2 if norm(x) != norm(c2)]
        if len(u1) != len(u2):
            drop(rec, "x_uneven")
            continue
        if len(u1) not in THUGS_PER_SIDE:
            drop(rec, "x_size")
            continue
        stragglers = {norm(x) for x in
                      parse_list(rec["Straggler 1"]) + parse_list(rec["Straggler 2"])}
        participants_norm = {norm(x) for x in u1 + u2} | {norm(c1), norm(c2)}
        if participants_norm & stragglers:
            drop(rec, "x_straggler")
            continue
        if parse_list(rec.get("Late Joiners")):
            drop(rec, "x_late_joiner")
            continue
        winner = str(rec["Winner"]).strip() if rec["Winner"] else ""
        if norm(winner) not in (norm(c1), norm(c2)):
            drop(rec, "x_winner")
            continue
        dur = parse_duration(rec["Time"])
        if dur is None:
            drop(rec, "x_nodur")
            continue
        if dur < MIN_DURATION_SEC:
            drop(rec, "x_short")
            continue
        date = parse_date(rec["Date"])
        if date is None:
            # Never observed on the real sheet; counted defensively so the
            # partition can't silently leak.
            drop(rec, "x_bad_date")
            continue
        facs = parse_list(rec["Factions"])
        p = {
            "row": rec["_row"],
            "date": date,
            "map_title": (rec["Map"] or "").strip(),
            "c1": c1, "c2": c2,
            "winner": winner,
            "duration_sec": dur,
            "t1": u1, "t2": u2,
            "factions_raw": facs if len(facs) == 2 else [None, None],
        }
        dedup_key = stage_dedup_key(p, resolver)
        if dedup_key in seen_keys:
            drop(rec, "x_exact_dup")
            continue
        seen_keys.add(dedup_key)
        stage.append(p)
    funnel["g6_pre_overlap"] = len(stage)
    return stage, funnel, notes


def our_team_for_winner(winner: str, leaders: dict, resolver: Resolver
                        ) -> int | None:
    """Which of our teams (1 / 2) the F9 winner commanded, or None."""
    winner_s64 = resolver.resolve(winner)
    winner_key = resolver.keyname(winner)
    for team_key in ("1", "2"):
        leader = leaders.get(team_key) or {}
        if winner_s64 and str(leader.get("s64") or "") == winner_s64:
            return int(team_key)
        if resolver.keyname(leader.get("name")) == winner_key:
            return int(team_key)
    return None


def excluded_name_hit(p: dict, exclude: set) -> str | None:
    """Gate 9: the first participant on the excluded-name list, or None."""
    for x in [p["c1"], p["c2"], *p["t1"], *p["t2"]]:
        if norm(x) in exclude:
            return norm(x)
    return None


def ledger_duel(p: dict, resolver: Resolver, map_aliases: dict,
                title_index: dict) -> dict:
    """Stage row -> the ledger's duel payload (shared with the live feed)."""
    def side_payload(names: list[str]) -> list[dict]:
        return [{"name": nm, "steam64": resolver.resolve(nm)} for nm in names]

    winner_side = 1 if norm(p["winner"]) == norm(p["c1"]) else 2
    f1_name, _f1_code = parse_faction(p["factions_raw"][0])
    f2_name, _f2_code = parse_faction(p["factions_raw"][1])
    n = len(p["t1"]) + 1
    return {
        "row": p["row"],
        "date": p["date"].strftime("%Y-%m-%d"),
        "map_title": p["map_title"],
        "map_key": resolve_map_key(p["map_title"], map_aliases, title_index),
        "size": f"{n}v{n}",
        "duration_sec": p["duration_sec"],
        "commanders": {
            "1": {"name": p["c1"], "steam64": resolver.resolve(p["c1"])},
            "2": {"name": p["c2"], "steam64": resolver.resolve(p["c2"])},
        },
        "thugs": {"1": side_payload(p["t1"]), "2": side_payload(p["t2"])},
        "winner_side": winner_side,
        "factions": {"1": f1_name, "2": f2_name},
    }


def build_community(ledger_duels: list[dict], resolver: Resolver,
                    generated_at: str | None) -> dict:
    """Display-only rollups over the rated duels: thug team records,
    commander records, faction picks, map counts and play dates."""
    thug_rec: dict[str, dict] = {}
    cmdr_rec: dict[str, dict] = {}

    def bump(store: dict, key: str, name: str, s64: str | None, won: bool):
        row = store.setdefault(key, {"steam64": s64, "name": name,
                                     "team_wins": 0, "team_losses": 0})
        row["team_wins" if won else "team_losses"] += 1

    for d in ledger_duels:
        win = d["winner_side"]
        for side in (1, 2):
            won = side == win
            c = d["commanders"][str(side)]
            ckey = c["steam64"] or f"name:{resolver.keyname(c['name'])}"
            bump(cmdr_rec, ckey, resolver.display(c["name"], c["steam64"]),
                 c["steam64"], won)
            for t in d["thugs"][str(side)]:
                tkey = t["steam64"] or f"name:{resolver.keyname(t['name'])}"
                bump(thug_rec, tkey, resolver.display(t["name"], t["steam64"]),
                     t["steam64"], won)

    def record_rows(store: dict, win_field: str, loss_field: str) -> list[dict]:
        out = []
        for row in store.values():
            games = row["team_wins"] + row["team_losses"]
            out.append({
                "steam64": row["steam64"],
                "name": row["name"],
                win_field: row["team_wins"],
                loss_field: row["team_losses"],
                "games": games,
            })
        out.sort(key=lambda r: (-r["games"], r["name"].lower()))
        return out

    faction_stats = {code: {"picks": 0, "wins": 0} for code in ("i", "e", "f")}
    for d in ledger_duels:
        for side in (1, 2):
            fac_name = d["factions"][str(side)]
            _canon, code = parse_faction(fac_name)
            if not code:
                continue
            faction_stats[code]["picks"] += 1
            if side == d["winner_side"]:
                faction_stats[code]["wins"] += 1

    map_counts: dict[tuple, dict] = {}
    for d in ledger_duels:
        key = (d["map_key"], d["map_title"] if d["map_key"] is None else "")
        row = map_counts.setdefault(key, {"map_key": d["map_key"],
                                          "title": d["map_title"], "games": 0})
        row["games"] += 1
    maps_out = sorted(map_counts.values(),
                      key=lambda r: (-r["games"], r["title"].lower()))

    dates = sorted(d["date"] for d in ledger_duels)
    return {
        "schema_version": COMMUNITY_SCHEMA_VERSION,
        "provider": {"name": PROVIDER_NAME, "url": PROVIDER_URL},
        "generated_at": generated_at,
        "duel_count": len(ledger_duels),
        "date_range": [dates[0], dates[-1]] if dates else [None, None],
        # Calendar days only (YYYY-MM-DD). F9 logs no clock time.
        # Overlap rows are already absent from ledger_duels.
        "play_dates": dates,
        "thug_records": record_rows(thug_rec, "team_wins", "team_losses"),
        "commander_records": record_rows(cmdr_rec, "wins", "losses"),
        "faction_stats": faction_stats,
        "maps": maps_out,
    }


def run_import(xlsx_path: Path) -> tuple[dict, dict, dict]:
    """-> (sheet ledger, community, fates). `fates` maps every sheet row
    to `{"fate": "rated" | "matched" | "excluded", ...}`."""
    name_map, exclude, map_aliases, title_index, manifest = load_inputs()
    resolver = build_resolver(name_map)
    rows = read_rows(xlsx_path)

    # ---- gates 1-7 (pre-overlap) ---------------------------------------
    reasons: dict[int, str] = {}
    stage, funnel, notes = build_eligible_rows(rows, resolver, reasons)

    # ---- gate 8: overlap pairing vs our corpus (ours supersedes) --------
    ours = []
    for m in manifest:
        dt = datetime.fromisoformat(m["date"].replace("Z", "+00:00"))
        leaders = m.get("team_leaders") or {}
        map_file_stem = re.sub(r"\.bzn$", "", str(m.get("map") or "").lower())
        ours.append({
            "id": m["id"],
            "date": dt.date(),
            "map_stem": strip_map_title(m.get("name") or ""),
            "map_file_stem": map_file_stem,
            "leader_s64s": {str((leaders.get("1") or {}).get("s64") or ""),
                            str((leaders.get("2") or {}).get("s64") or "")} - {""},
            "leader_names": {resolver.keyname((leaders.get("1") or {}).get("name")),
                             resolver.keyname((leaders.get("2") or {}).get("name"))} - {""},
            "players": {resolver.keyname(x) for x in (m.get("players") or [])},
            "decided_by": m.get("winner_decided_by"),
            "leaders": leaders,
        })

    candidates = []
    for i, p in enumerate(stage):
        f9_s64s = {resolver.resolve(p["c1"]), resolver.resolve(p["c2"])} - {None}
        f9_names = {resolver.keyname(p["c1"]), resolver.keyname(p["c2"])}
        all_names = {resolver.keyname(x)
                     for x in [p["c1"], p["c2"], *p["t1"], *p["t2"]]}
        p_map_key = resolve_map_key(p["map_title"], map_aliases, title_index)
        for j, o in enumerate(ours):
            if abs((o["date"] - p["date"].date()).days) > OVERLAP_DAY_TOLERANCE:
                continue
            # Map condition: display-title stems match, OR the F9 title's
            # resolved registry key equals our raw map-file stem (catches
            # community names -- "Quarry" vs "Quarry 2", "Mort's
            # Wasteland" vs "Wasteland", "Alien Dunes" vs "Patton's
            # Proving Ground" -- proven dual-records in the first import).
            stem_match = o["map_stem"] == strip_map_title(p["map_title"])
            key_match = bool(p_map_key) and p_map_key == o["map_file_stem"]
            if not (stem_match or key_match):
                continue
            pair_ok = ((len(f9_s64s) == 2 and f9_s64s == o["leader_s64s"])
                       or f9_names == o["leader_names"])
            if not pair_ok:
                continue
            inter = len(all_names & o["players"])
            union = len(all_names | o["players"]) or 1
            candidates.append((inter / union, i, j))
    candidates.sort(key=lambda t: (-t[0], t[1], t[2]))

    paired_f9: dict[int, tuple[float, int]] = {}
    used_ours: set[int] = set()
    for jac, i, j in candidates:
        if i in paired_f9 or j in used_ours or jac < OVERLAP_JACCARD_MIN:
            continue
        paired_f9[i] = (jac, j)
        used_ours.add(j)
    funnel["g7_overlap"] = len(paired_f9)

    overlaps = []
    for i in sorted(paired_f9):
        jac, j = paired_f9[i]
        p, o = stage[i], ours[j]
        overlaps.append({
            "f9_row": p["row"],
            "match_id": o["id"],
            "jaccard": round(jac, 3),
            "f9_winner_name": p["winner"],
            "our_team": our_team_for_winner(p["winner"], o["leaders"], resolver),
            "our_decided_by_at_import": o["decided_by"],
        })

    # ---- gate 9: excluded-name filter (unpaired rows only) --------------
    duels = []
    excluded_by_name: Counter = Counter()
    for i, p in enumerate(stage):
        if i in paired_f9:
            continue
        hit = excluded_name_hit(p, exclude)
        if hit:
            funnel["x_excluded_name"] += 1
            excluded_by_name[hit] += 1
            reasons[p["row"]] = "x_excluded_name"
            continue
        duels.append(p)
    funnel["FINAL"] = len(duels)

    fates: dict[int, dict] = {}
    for rec in rows:
        r = rec["_row"]
        if r in reasons:
            fates[r] = {"fate": "excluded", "reason": reasons[r]}
    for ov in overlaps:
        fates[ov["f9_row"]] = {"fate": "matched", "match_id": ov["match_id"],
                               "jaccard": ov["jaccard"]}
    for p in duels:
        fates[p["row"]] = {"fate": "rated"}

    # Partition check: every sheet row lands in exactly one bucket.
    partition = (sum(funnel[k] for k in FUNNEL_PARTITION_DROPS)
                 + funnel["g7_overlap"] + funnel["FINAL"])
    if partition != funnel["rows_total"]:
        fail(f"funnel partition {partition} != rows_total {funnel['rows_total']}")

    # ---- ledger duels --------------------------------------------------
    ledger_duels = [ledger_duel(p, resolver, map_aliases, title_index)
                    for p in sorted(duels, key=lambda d: (d["date"], d["row"]))]

    # Per-duel invariants (fail loud; the _investigation gate re-checks).
    for d in ledger_duels:
        if d["size"] not in ("3v3", "4v4", "5v5"):
            fail(f"duel r{d['row']} has size {d['size']}")
        if len(d["thugs"]["1"]) != len(d["thugs"]["2"]):
            fail(f"duel r{d['row']} is uneven")
        if d["duration_sec"] < MIN_DURATION_SEC:
            fail(f"duel r{d['row']} under {MIN_DURATION_SEC}s")
        if d["winner_side"] not in (1, 2):
            fail(f"duel r{d['row']} has no winner_side")

    sheet_bytes = xlsx_path.read_bytes()
    ledger = {
        "schema_version": LEDGER_SCHEMA_VERSION,
        "provenance": {
            "provider": PROVIDER_NAME,
            "url": PROVIDER_URL,
            "source_file": xlsx_path.relative_to(PROJECT_ROOT).as_posix(),
            "sheet_sha256": hashlib.sha256(sheet_bytes).hexdigest(),
            "imported_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "importer": "scripts/import_f9_ledger.py",
        },
        "funnel": {**{k: funnel[k] for k in sorted(funnel)}, **dict(notes)},
        "duels": ledger_duels,
        "overlaps": overlaps,
        "excluded": {"by_name": {k: excluded_by_name[k]
                                 for k in sorted(excluded_by_name)}},
    }

    community = build_community(ledger_duels, resolver,
                                ledger["provenance"]["imported_at"])
    return ledger, community, fates


def _row_content(rec: dict) -> dict:
    """Display copy of one spreadsheet row for the audit file."""
    date = parse_date(rec["Date"])
    return {
        "date": date.strftime("%Y-%m-%d") if date else None,
        "date_raw": str(rec["Date"] or "").strip(),
        "map": str(rec["Map"] or "").strip(),
        "commanders": str(rec["Commanders"] or "").strip(),
        "winner": str(rec["Winner"] or "").strip(),
        "duration_sec": parse_duration(rec["Time"]),
        "team_one": parse_list(rec["Team One"]),
        "team_two": parse_list(rec["Team Two"]),
    }


def _auto_applied_outcomes() -> list[dict]:
    """The Sept 17 batch: adjudications whose note names an F9 sheet row."""
    try:
        store = json.loads(ADJUDICATIONS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    out = []
    for mid, entry in sorted((store.get("adjudications") or {}).items()):
        note = str((entry or {}).get("note") or "")
        if not note.startswith(AUTO_APPLIED_NOTE_PREFIX):
            continue
        m = re.search(r"row (\d+)", note)
        out.append({
            "match_id": mid,
            "row": int(m.group(1)) if m else None,
            "outcome": entry.get("outcome"),
            "adjudicated_at": entry.get("adjudicated_at"),
            "note": note,
        })
    return out


def write_sheet_audit(xlsx_path: Path) -> dict:
    """`--audit`: the frozen per-row record of the September import.

    Gate fates come from re-running gates 1-7 on the sheet. Rated and
    matched fates come from the frozen sheet ledger itself (its pairing
    was against the corpus of that day, which has grown since). Stops
    unless the recomputed funnel and the eligible-row partition agree
    with the frozen ledger exactly."""
    sheet = json.loads(SHEET_LEDGER_PATH.read_text(encoding="utf-8"))
    name_map, exclude, _map_aliases, _title_index, _manifest = load_inputs()
    resolver = build_resolver(name_map)
    rows = read_rows(xlsx_path)
    reasons: dict[int, str] = {}
    stage, funnel, _notes = build_eligible_rows(rows, resolver, reasons)

    sheet_funnel = sheet.get("funnel") or {}
    rated = {d["row"] for d in sheet.get("duels") or []}
    matched = {ov["f9_row"]: ov for ov in sheet.get("overlaps") or []}
    problems = []
    for k in ("rows_total", "g6_pre_overlap", *FUNNEL_PARTITION_DROPS):
        if k in ("x_excluded_name",):
            continue
        if int(funnel.get(k, 0)) != int(sheet_funnel.get(k, 0)):
            problems.append(f"funnel {k}: recomputed {funnel.get(k, 0)} "
                            f"vs frozen {sheet_funnel.get(k, 0)}")
    stage_rows = {p["row"] for p in stage}
    if rated & set(matched):
        problems.append("a row is both rated and matched in the sheet ledger")
    if not (rated | set(matched)) <= stage_rows:
        problems.append("a rated or matched row fails gates 1-7 when recomputed")
    leftover = [p for p in stage if p["row"] not in rated and p["row"] not in matched]
    for p in leftover:
        hit = excluded_name_hit(p, exclude)
        if not hit:
            problems.append(f"row {p['row']} passes every gate but is neither "
                            "rated nor matched in the sheet ledger")
        else:
            reasons[p["row"]] = "x_excluded_name"
    if len(leftover) != int(sheet_funnel.get("x_excluded_name", 0)):
        problems.append(f"excluded-name rows: recomputed {len(leftover)} vs "
                        f"frozen {sheet_funnel.get('x_excluded_name', 0)}")
    if problems:
        for msg in problems:
            print(f"  MISMATCH: {msg}")
        fail("sheet audit disagrees with f9_sheet_ledger.json; nothing written")

    audit_rows = []
    for rec in rows:
        r = rec["_row"]
        row = {"row": r, **_row_content(rec)}
        if r in rated:
            row["fate"] = "rated"
        elif r in matched:
            row["fate"] = "matched"
            row["match_id"] = matched[r]["match_id"]
            row["jaccard"] = matched[r]["jaccard"]
        else:
            row["fate"] = "excluded"
            row["reason"] = reasons.get(r)
        audit_rows.append(row)

    prov = sheet.get("provenance") or {}
    audit = {
        "schema_version": SHEET_AUDIT_SCHEMA_VERSION,
        "frozen": True,
        "provider": {"name": PROVIDER_NAME, "url": PROVIDER_URL},
        "source_file": prov.get("source_file"),
        "sheet_sha256": prov.get("sheet_sha256"),
        "imported_at": prov.get("imported_at"),
        "amended_at": prov.get("amended_at"),
        "amendment": prov.get("amendment"),
        "funnel": sheet_funnel,
        "reasons": FUNNEL_REASONS,
        "rows": audit_rows,
        "auto_applied_outcomes": _auto_applied_outcomes(),
    }
    with open(SHEET_AUDIT_PATH, "w", encoding="utf-8") as f:
        json.dump(audit, f, indent=2, ensure_ascii=False)
        f.write("\n")
    counts = Counter(r["fate"] for r in audit_rows)
    print(f"Wrote {SHEET_AUDIT_PATH.relative_to(PROJECT_ROOT)}: "
          f"{len(audit_rows)} rows ({dict(counts)}), "
          f"{len(audit['auto_applied_outcomes'])} auto-applied outcomes")
    return audit


def main() -> None:
    ap = argparse.ArgumentParser(description="One-shot F9bomber spreadsheet import")
    ap.add_argument("--xlsx", type=Path, default=DEFAULT_XLSX,
                    help="Path to the F9 spreadsheet (default: %(default)s)")
    ap.add_argument("--audit", action="store_true",
                    help="Write the frozen per-row audit (f9_sheet_audit.json) "
                         "and nothing else")
    ap.add_argument("--force", action="store_true",
                    help="Overwrite the frozen f9_sheet_ledger.json")
    args = ap.parse_args()
    if not args.xlsx.exists():
        fail(f"{args.xlsx} not found")

    if args.audit:
        write_sheet_audit(args.xlsx)
        return

    if SHEET_LEDGER_PATH.exists() and not args.force:
        fail(f"{SHEET_LEDGER_PATH.relative_to(PROJECT_ROOT)} is frozen; pass "
             "--force to overwrite it (the live feed lives in scripts/f9_feed.py)")

    ledger, _community, _fates = run_import(args.xlsx)

    EXTERNAL_DIR.mkdir(parents=True, exist_ok=True)
    with open(SHEET_LEDGER_PATH, "w", encoding="utf-8") as f:
        json.dump(ledger, f, indent=2, ensure_ascii=False)
        f.write("\n")

    fn = ledger["funnel"]
    print("=== F9 spreadsheet import ===")
    print(f"  sheet: {ledger['provenance']['source_file']} "
          f"(sha256 {ledger['provenance']['sheet_sha256'][:16]}...)")
    print("  funnel:")
    for k in ("rows_total", *FUNNEL_PARTITION_DROPS[:-1], "g6_pre_overlap",
              "g7_overlap", "x_excluded_name", "FINAL"):
        print(f"    {k:18s} {fn.get(k, 0)}")
    unresolved_c = sum(1 for d in ledger["duels"]
                       for s in ("1", "2")
                       if not d["commanders"][s]["steam64"])
    print(f"  duels: {len(ledger['duels'])}  "
          f"(commander slots unresolved: {unresolved_c})")
    print(f"  overlaps recorded for adjudication jogger: {len(ledger['overlaps'])}")
    print(f"  wrote {SHEET_LEDGER_PATH.relative_to(PROJECT_ROOT)} "
          "(the pipeline rebuilds f9_ledger.json and f9_community.json)")


if __name__ == "__main__":
    main()
