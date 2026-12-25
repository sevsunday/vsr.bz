#!/usr/bin/env python3
"""VSR Wrapped: corpus loader.

Reads the processed JSON only (never raw sessions) and returns one year
of games in a slim, uniform shape for scripts/wrapped_stats.py:

  * recorded matches from data/processed/<id>.json (telemetry), and
  * F9bomber's community-sheet games that have no recording, from
    data/processed/f9_games.json.

Match sets (the plan in .cursor/plans/wrapped_2026.plan.md):

  * activity  every non-void recorded match plus every sheet game.
              Used only for general activity: games, hours, calendar.
  * even      equal sides of 3, 4 or 5 players (campods never count).
              Every stat, ranking and rating cut uses this set. Sheet
              games are all even; a recorded match is even when
              match_format.side_counts() says so.

Row flags follow the site: a campod row is a spectator and never counts;
a low-activity or zero-damage row counts toward activity but not toward
any performance stat (`perf` is False), the same omission the career
aggregator and the ladders apply.
"""

from __future__ import annotations

import bisect
import json
import math
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import match_format
from identity_aliases import STEAM64_ALIASES_STR

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
PROCESSED = DATA_DIR / "processed"

# A game night runs past midnight. Shifting the UTC start back ten hours
# reproduces the sheet's own date for all 196 sheet rows that also have a
# recording (any shift from 8 to 14 hours does).
NIGHT_SHIFT_HOURS = 10

EVEN_SIZES = (3, 4, 5)
FACTION_NAMES = {"i": "ISDF", "f": "Scion", "e": "Hadean"}

# Steals and enemy-base time: the rules agreed in December 2026.
BASE_RADIUS_SHARE = 0.15      # of base separation
BASE_RADIUS_MIN = 100.0
BASE_RADIUS_MAX = 400.0
STEAL_HOLD_MIN_SEC = 5.0      # a stolen ship must be kept this long
STEAL_FLICKER_SEC = 5.0       # same ship back within this = timeline flicker
STEAL_RECENT_SEC = 30.0       # non-death re-board of a ship flown this recently
STEAL_SAMPLE_GAP_SEC = 3.0    # trail sample must sit this close to the boarding

FACTORY_STEMS = {"ibfact_vsr", "fbkiln_vsr", "ebfact_vsr"}
# Tech-up steps: the buildings (and one ship) a commander's tech is timed
# to. stem -> step key. The Forge and the Overseer Array are the upgraded
# Kiln and Antenna, the Mega Xenomator the upgraded Xenomator; each
# arrives as its own constructor BUILD. The Hedoux counts in any variant.
TECH_STEMS = {
    "ibarmo_vsr": "armory", "ibcbun_vsr": "relay", "ibtcen_vsr": "tech",
    "fbforg_vsr": "forge", "fbdowe_vsr": "dower", "fbover_vsr": "overseer",
    "ebarmo_vsr": "arsenal", "ebfact2_vsr": "mega", "ebfact4_vsr": "mega",
    "evatanku_vsr": "hedoux", "evatankl_vsr": "hedoux", "evatanks_vsr": "hedoux",
}
# Steps that come off the constructor. Their BUILD rows exist only where
# the side's structures_completion_source is "events".
TECH_BUILDINGS = frozenset(TECH_STEMS.values()) - {"hedoux"}
# Holding this many pools at once is the "on three pools" clock.
POOLS_HELD = 3
# The buildings whose loss ends a game: the same sets as RECYCLER_ODFS and
# FACTORY_ODFS in process_stats.py (Recycler, Procreator, Matriarch; the
# factories and their upgrades).
ENDER_ROLES = {"ibrecy_vsr": "recycler", "ebrecym_vsr": "recycler", "fbrecy_vsr": "recycler",
               "ibfact_vsr": "factory", "ebfact_vsr": "factory", "ebfact2_vsr": "factory",
               "fbkiln_vsr": "factory", "fbforg_vsr": "factory"}
ENDER_WINDOW_SEC = 60.0   # a game-ending kill lands this close to the end of the recording
EXTRACTOR_STEMS = {"ibscav_vsr", "fbscav_vsr", "ebscav_vsr",
                   "ibscup_vsr", "fbscup_vsr", "ebscup_vsr"}
SCAV_STEMS = {"ivscav_vsr", "fvscav_vsr", "evscav_vsr"}
OPENER_BUILDS = 16            # builds kept from the start of each side's feed
SERVICE_POD_PREFIXES = ("apserv", "apammo", "aprepa")


def _load(path: Path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def stem(odf: str | None) -> str:
    s = (odf or "").lower()
    return s[:-4] if s.endswith(".odf") else s


def pickup_kind(odf: str | None) -> str | None:
    """'pod' for a service pod, 'crate' for a powerup crate, None for
    anything else the recorder logs as a pickup (an empty ship)."""
    st = stem(odf)
    if len(st) < 2 or st[1] != "p":
        return None
    return "pod" if st.startswith(SERVICE_POD_PREFIXES) else "crate"


def crate_name(name: str | None) -> str:
    """'Prox Mine (approxvsr) Powerup' -> 'Prox Mine'."""
    n = (name or "?").replace(" Powerup", "")
    return n.split(" (")[0].strip() or "?"


def is_pilot_odf(odf: str | None) -> bool:
    s = stem(odf)
    return "user" in s or s.endswith("spilo")


def canon_id(steam64, name) -> str:
    """Identity key. Steam64 when the source has one (aliases folded),
    else the sheet's display name."""
    if steam64:
        s = str(steam64)
        return STEAM64_ALIASES_STR.get(s, s)
    return "name:" + str(name or "?")


def raw_block(table: dict | None, match_id: str, steam64) -> object:
    """A player's block in a table keyed by the raw recording's ids
    (hit_topup.json, loadouts.json). The match file folds an alias onto its
    main account, the raw recording does not, so try the ids folded in."""
    block = (table or {}).get(match_id)
    if not block or not steam64:
        return None
    s = str(steam64)
    if s in block:
        return block[s]
    for src, tgt in STEAM64_ALIASES_STR.items():
        if tgt == s and src in block:
            return block[src]
    return None


class ShipNames:
    """Hull families. `Empty Scout` is the Scout a commander builds without
    a pilot, and the Hadean loadout variants (`Xares SGS`, `Hedoux LS`)
    are the same hull, so both fold into the base ship. Every label
    names its faction: ISDF Tank, Scion Warrior, Hadean Xares."""

    def __init__(self, names: dict[str, str]):
        self.names = names
        self.stems: dict[str, set[str]] = {}   # family key -> ODF stems seen
        self._cache: dict[str, tuple[str, str] | None] = {}

    def family(self, odf: str | None) -> tuple[str, str] | None:
        """(key, label) for a flyable ship, None for pilots, camera pods
        and anything without a name."""
        s = stem(odf)
        if s in self._cache:
            return self._cache[s]
        out = None
        name = self.names.get(s)
        if name and not is_pilot_odf(s) and "camr" not in s and name != "Pilot":
            fac = s[:1]
            base = name[6:] if name.startswith("Empty ") else name
            parts = base.split(" ")
            if fac == "e" and len(parts) > 1 and parts[-1].isupper() and len(parts[-1]) <= 3:
                base = " ".join(parts[:-1])
            label = f"{FACTION_NAMES[fac]} {base}" if fac in FACTION_NAMES else base
            out = (f"{fac}:{base}", label)
            self.stems.setdefault(out[0], set()).add(s)
        self._cache[s] = out
        return out


PAIR_SLOTS = ("CANN", "GUN", "ROCK", "MORT")   # the hardpoint types a weapon combo is read from


def weapon_slot_map(odf_db: dict) -> dict[str, frozenset]:
    """Weapon display name -> the hardpoint types it mounts on, from
    data/odf.min.json with the mount rule in scripts/odf_fit.py."""
    import odf_fit
    fit = odf_fit.HardpointFit(odf_db)
    slots: dict[str, set] = defaultdict(set)
    for w, entry in fit.buckets.get("Weapon", {}).items():
        wc = odf_fit.sections(entry).get("weaponclass", {})
        name, cat = str(wc.get("wpnname") or "").strip(), fit.weapons[w]["cat"]
        if name and cat:
            slots[name].add(cat)
    return {k: frozenset(v) for k, v in slots.items()}


# The game's powerup crates, one model per kind of thing inside (stems
# under data/models/geometry). A crate drawn on the page is one of these.
CRATE_MODELS = {"CANN": "apcann00", "GUN": "apgun00", "ROCK": "aprckt00", "MORT": "apmort00",
                "SPEC": "apspec00", "HAND": "aphand00", "PACK": "appack00", "SHIE": "apshld00"}


def crate_models(odf_db: dict, weapon_slots: dict[str, frozenset]) -> tuple[dict[str, str], dict[str, str]]:
    """(weapon name -> model of the crate that holds it, powerup ODF stem ->
    its crate model), read from the powerup ODFs in data/odf.min.json. A
    weapon found in more than one crate takes the model most of them use,
    and on a tie the one for the hardpoint it mounts on. A weapon with no
    crate of its own (the second mode of another weapon) takes the crate
    for its hardpoint."""
    import odf_fit
    fit = odf_fit.HardpointFit(odf_db)
    weapons, powerups = fit.buckets.get("Weapon", {}), fit.buckets.get("Powerup", {})
    known = set(CRATE_MODELS.values())

    def model(entry, depth=0):
        geo = str(odf_fit.sections(entry).get("gameobjectclass", {}).get("geometryname") or "").strip().lower().rsplit(".", 1)[0]
        if geo in known:
            return geo
        for parent in (entry.get("inheritanceChain") or []) if depth < 4 else []:
            if odf_fit.stem(parent) in powerups:
                return model(powerups[odf_fit.stem(parent)], depth + 1)
        return None

    by_odf, votes = {}, defaultdict(Counter)
    for name, entry in powerups.items():
        m = model(entry)
        if not m:
            continue
        by_odf[name] = m
        held = odf_fit.stem(odf_fit.sections(entry).get("weaponpowerupclass", {}).get("weaponname"))
        wname = str(odf_fit.sections(weapons.get(held, {})).get("weaponclass", {}).get("wpnname") or "").strip()
        if wname:
            votes[wname][m] += 1
    by_weapon = {}
    for wname, c in votes.items():
        own = {CRATE_MODELS[s] for s in weapon_slots.get(wname, ()) if s in CRATE_MODELS}
        by_weapon[wname] = sorted(c.items(), key=lambda kv: (-kv[1], kv[0] not in own, kv[0]))[0][0]
    for wname, slots in weapon_slots.items():
        fits = sorted(CRATE_MODELS[s] for s in slots if s in CRATE_MODELS)
        if wname not in by_weapon and fits:
            by_weapon[wname] = fits[0]
    return by_weapon, by_odf


def hardpoint_slots(odf_path: Path, ships: "ShipNames") -> dict:
    """What the ODFs say about weapons, hulls and crates, read from
    data/odf.min.json with the mount rule in scripts/odf_fit.py:
    weapon name -> hardpoint types it mounts on; ship family key ->
    hardpoint types the hull has; ship family key -> the weapons each of
    its hulls is built with, one set per hull; and the crate models. Call it after the games are
    loaded, when `ships.stems` knows every hull that was driven."""
    import odf_fit
    odf_db = _load(odf_path)
    fit = odf_fit.HardpointFit(odf_db)
    ship_slots = {key: frozenset(hp["cat"] for s in stems for hp in fit.ship(s)["hps"] if hp["cat"])
                  for key, stems in ships.stems.items()}
    weapons = fit.buckets.get("Weapon", {})
    named = lambda w: str(odf_fit.sections(weapons.get(w or "", {})).get("weaponclass", {}).get("wpnname") or "").strip()
    ship_stock = {key: [frozenset(n for hp in fit.ship(s)["hps"] for n in [named(hp["stock"])] if n) for s in sorted(stems)]
                  for key, stems in ships.stems.items()}
    weapon_slots = weapon_slot_map(odf_db)
    weapon_crates, crate_by_odf = crate_models(odf_db, weapon_slots)
    return {"weapon_slots": weapon_slots, "ship_slots": ship_slots, "ship_stock": ship_stock,
            "weapon_crates": weapon_crates, "crate_by_odf": crate_by_odf}


def weapon_family(name: str) -> str:
    """`Minigun (minigun_c)` and `Minigun` are one gun mounted on
    different ships. Fold on the display name."""
    i = name.find(" (")
    return name[:i] if i > 0 else name


def _night(dt: datetime) -> str:
    return (dt - timedelta(hours=NIGHT_SHIFT_HOURS)).date().isoformat()


def _scal(d: dict | None) -> dict:
    return {k: v for k, v in (d or {}).items()
            if isinstance(v, (int, float, bool, str)) or v is None}


def _base_geometry(pos: dict) -> tuple[dict[int, tuple[float, float]], float] | None:
    tb = pos.get("team_base") or {}
    if not (tb.get("1") and tb.get("2")):
        return None
    cen = {s: (tb[str(s)]["centroid"]["x"], tb[str(s)]["centroid"]["z"]) for s in (1, 2)}
    radius = min(BASE_RADIUS_MAX, max(BASE_RADIUS_MIN,
                                      BASE_RADIUS_SHARE * (pos.get("base_separation") or 0)))
    return cen, radius


def _enemy_base_and_steals(p: dict, enemy_xy, radius: float, enemy_faction: str | None,
                           mirror: bool, deaths: list[float]) -> dict:
    """On-foot and total seconds inside the enemy base perimeter, plus
    ship steals, for one player in one match.

    A steal is a change on `ship_timeline` from a pilot to a vehicle while
    inside the enemy perimeter (trail sample before and after). In a
    mixed-faction game the ship must be an enemy hull; mirror games go by
    location alone. Dropped: a ship held under STEAL_HOLD_MIN_SEC, the
    same ship back within STEAL_FLICKER_SEC, and a re-board of a ship
    flown in the last STEAL_RECENT_SEC that did not follow a death.
    """
    tl = p.get("ship_timeline") or {"t": [], "odf": []}
    tt = tl.get("t") or []
    od = [stem(o) for o in (tl.get("odf") or [])]
    foot = [is_pilot_odf(o) for o in od]
    tr = p.get("trail") or {}
    T, X, Z = tr.get("t") or [], tr.get("x") or [], tr.get("z") or []
    ex, ez = enemy_xy
    inb = [math.hypot(x - ex, z - ez) <= radius for x, z in zip(X, Z)]

    all_sec = foot_sec = 0
    for i, t in enumerate(T):
        if not inb[i]:
            continue
        all_sec += 1
        fi = bisect.bisect_right(tt, t) - 1
        if fi >= 0 and foot[fi]:
            foot_sec += 1

    steals = 0
    n = len(od)
    last_seen = p.get("last_seen_sec") or (T[-1] if T else 0)
    i = 0
    while i < n:
        if not foot[i]:
            i += 1
            continue
        j = i
        while j + 1 < n and foot[j + 1]:
            j += 1
        if j + 1 < n:
            a, b = tt[i], tt[j + 1]
            new = od[j + 1]
            prev = od[i - 1] if i > 0 else None
            q = bisect.bisect_left(deaths, a - 6)
            died = q < len(deaths) and deaths[q] <= a + 3
            ia = bisect.bisect_left(T, b)
            ib = bisect.bisect_right(T, b) - 1
            inside = (ia < len(T) and T[ia] - b <= STEAL_SAMPLE_GAP_SEC and inb[ia]
                      and ib >= 0 and b - T[ib] <= STEAL_SAMPLE_GAP_SEC and inb[ib])
            if inside:
                hold = (tt[j + 2] if j + 2 < n else last_seen + 1) - b
                flicker = (prev == new and b - a < STEAL_FLICKER_SEC) or hold < STEAL_HOLD_MIN_SEC
                recent = any(od[k] == new and tt[k + 1] >= a - STEAL_RECENT_SEC
                             for k in range(max(0, i - 8), i))
                reboard = flicker or ((not died) and recent)
                enemy_hull = bool(enemy_faction) and new[:1] == enemy_faction
                if (not reboard) and (mirror or enemy_hull):
                    steals += 1
        i = j + 1
    return {"ebase_sec": all_sec, "ebase_foot_sec": foot_sec, "steals": steals}


def _order_within_night(games: list[dict]) -> None:
    """Chronological `seq` across sheet rows (row order, no clock time)
    and recordings (clock time). A recording that also has a sheet row
    anchors the two orders against each other."""
    by_night: dict[str, list[dict]] = defaultdict(list)
    for g in games:
        by_night[g["night"]].append(g)
    for items in by_night.values():
        anchors = sorted((g["start"], g["row"]) for g in items
                         if g.get("start") and g.get("row") is not None)
        times = [a[0] for a in anchors]
        max_row = max((g["row"] for g in items if g.get("row") is not None), default=0)
        for g in items:
            if g.get("row") is not None:
                key = float(g["row"])
            elif anchors:
                k = bisect.bisect_right(times, g["start"]) - 1
                key = anchors[k][1] + 0.5 if k >= 0 else anchors[0][1] - 0.5
            else:
                key = max_row + 1.0
            g["_k"] = (key, g.get("start") or datetime.min.replace(tzinfo=timezone.utc))
    ordered = sorted(games, key=lambda g: (g["night"], g["_k"]))
    for i, g in enumerate(ordered):
        g["seq"] = i
        del g["_k"]
    games.sort(key=lambda g: g["seq"])


def _recorded_game(entry: dict, d: dict, contrib: dict | None, ships: ShipNames,
                   topup: dict | None = None, loadouts: dict | None = None,
                   raw: dict | None = None) -> dict:
    m = d["match"]
    start = datetime.fromisoformat(m["date"])
    n1, n2 = match_format.side_counts(d)
    even = n1 == n2 and n1 in EVEN_SIZES
    win = (m.get("winner") or {})
    tf = m.get("team_factions") or {}
    faction = {s: ((tf.get(str(s)) or {}).get("code")) for s in (1, 2)}
    t0 = (m.get("tick_range") or [0])[0]
    rate = m.get("tick_rate") or 20
    g = {
        "src": "rec", "id": entry["id"], "start": start, "night": _night(start),
        "row": entry.get("f9_row"), "dur": float(m["duration_sec"]),
        "map": stem(m.get("map", "").rsplit(".", 1)[0]),
        "even": even, "size": n1 if even else None, "sides_n": (n1, n2),
        "fmt": entry.get("match_format") or match_format.classify_format(d),
        "void": bool(entry.get("void")),
        "winner": win.get("team") if win.get("team") in (1, 2) else None,
        "decided_by": win.get("decided_by"),
        "faction": faction,
        "flags": {k: bool(v) for k, v in m.items() if k.startswith("has_")},
        "rows": [], "side": {1: {}, 2: {}},
    }

    name2id: dict[str, str] = {}
    for row in d["leaderboard"]:
        pid = canon_id(row.get("steam64"), row.get("name"))
        name2id[row["name"]] = pid
        name2id[row["player_id"]] = pid

    crow = {}
    for r in (contrib or {}).get("leaderboard") or []:
        crow[canon_id(r.get("steam64"), r.get("name"))] = r

    pos = d.get("positioning") or {}
    players_pos = pos.get("players") or {}
    geom = _base_geometry(pos) if even and pos.get("has_position_data") else None
    mirror = not (faction[1] and faction[2] and faction[1] != faction[2])

    deaths_by_name: dict[str, list[float]] = defaultdict(list)
    kills = []
    for k in (d.get("kills") or {}).get("feed") or []:
        sec = (k["tick"] - t0) / rate
        if not k.get("is_pilot_victim"):
            deaths_by_name[k["victim"]].append(sec)
        kills.append({
            "sec": sec, "killer": name2id.get(k.get("killer")),
            "victim": name2id.get(k.get("victim")),
            "killer_odf": stem(k.get("killer_odf")), "victim_odf": stem(k.get("victim_odf")),
            "pilot": bool(k.get("is_pilot_victim")),
            # A shared kill: somebody else did part of the damage, and the
            # killer landed the last hit.
            "shared": bool(k.get("assists")),
        })
    g["kills"] = kills

    # First blood and the game-ending kill come straight off the kill feed,
    # so every recording with a feed counts (the storyline block that also
    # names them exists only from proto v4).
    feed = (d.get("kills") or {}).get("feed") or []
    g["has_kills"] = bool(feed)
    g["first_blood"] = None
    for k in feed:
        if k.get("is_pilot_victim"):
            continue
        kt, vt = match_format.slot_side(k.get("killer_team")), match_format.slot_side(k.get("victim_team"))
        if kt and vt and kt != vt and k.get("killer") in name2id and k.get("victim") in name2id:
            g["first_blood"] = name2id[k["killer"]]
            break
    # The Last Word: the last enemy kill on a Recycler or Factory, when the
    # recording ends within ENDER_WINDOW_SEC of it. A game that ends on a
    # forfeit has none. `p` is None when an AI unit landed it.
    g["ender"] = None
    last = None
    for k in feed:
        role = ENDER_ROLES.get(stem(k.get("victim_odf")))
        kt, vt = match_format.slot_side(k.get("killer_team")), match_format.slot_side(k.get("victim_team"))
        if role and vt and kt != vt:
            last = (k, role, vt)
    if last and g["dur"] - (last[0]["tick"] - t0) / rate <= ENDER_WINDOW_SEC and g["winner"] != last[2]:
        g["ender"] = {"p": name2id.get(last[0].get("killer")), "role": last[1], "team": last[2]}

    for row in d["leaderboard"]:
        side = match_format.slot_side(row.get("slot"))
        if side is None:
            continue
        pid = name2id[row["name"]]
        campod = bool(row.get("is_campod"))
        low = bool(row.get("is_low_activity"))
        zero = bool(row.get("is_zero_damage"))
        personal = _scal(row.get("personal"))
        pp = players_pos.get(row["player_id"]) or {}
        lo = row.get("loadout") or {}
        fam_sec: Counter = Counter()
        foot_sec_loadout = 0.0
        for odf, v in (lo.get("ships") or {}).items():
            sec = v.get("seconds") or 0
            if is_pilot_odf(odf):
                foot_sec_loadout += sec
            fam = ships.family(odf)
            if fam:
                fam_sec[fam] += sec
        psc: dict[tuple[str, str], Counter] = defaultdict(Counter)
        for p in row.get("per_ship_combat") or []:
            fam = ships.family(p.get("ship"))
            if not fam:
                continue
            c = psc[fam]
            c["sec"] += p.get("time_seconds") or 0
            for key in ("kills", "deaths", "pvp_kills", "pvp_deaths", "dealt", "shots"):
                c[key] += p.get(key) or 0
            # `hits` means hits on players before 2026-10-17 and hits on
            # anything after it. `pvp_hits` means the same thing all year.
            c["hits"] += p.get("pvp_hits", p.get("hits")) or 0
        weapons: dict[str, Counter] = defaultdict(Counter)
        for wname, v in (row.get("weapon_breakdown") or {}).items():
            c = weapons[weapon_family(wname)]
            for key in ("dealt", "shots", "hits", "hits_est", "pvp_hits"):
                c[key] += v.get(key) or 0
        # Hits the older recordings could not see (scripts/wrapped_hits.py),
        # so accuracy means "hit anything" in every month of the year.
        extra = raw_block(topup, entry["id"], row.get("steam64"))
        if extra:
            personal["shots_hit_est"] = (personal.get("shots_hit_est") or 0) + extra["hits"]
            for fam, n in extra["by_weapon"].items():
                if fam in weapons:
                    weapons[fam]["hits_est"] = min(weapons[fam]["shots"], weapons[fam]["hits_est"] + n)
        # Weapons the recording shows mounted together on one ship
        # (scripts/wrapped_loadouts.py): (ship family, a, b, seconds, a's
        # damage, b's damage), the damage being what each did in that span.
        combos = []
        for c in raw_block(loadouts, entry["id"], row.get("steam64")) or []:
            fam = ships.family(c["ship"])
            if fam:
                combos.append((fam, c["a"], c["b"], c["sec"], c["dmg"][0], c["dmg"][1]))
        # Also off the raw recording: seconds each weapon was in use, and
        # damage to enemy buildings as (extractors, everything else).
        # `built` is None when the recording cannot be split.
        raw = raw or {}
        wuse = raw_block(raw.get("use"), entry["id"], row.get("steam64")) or {}
        built = None
        if entry["id"] in (raw.get("buildings") or {}):
            built = tuple(raw_block(raw["buildings"], entry["id"], row.get("steam64")) or (0, 0))
        dist = ((row.get("personal") or {}).get("distance_buckets") or {}).get("pvp") or {}
        r = {
            "combos": combos, "wuse": wuse, "built": built,
            "id": pid, "name": row["name"], "side": side,
            "cmd": bool(row.get("is_commander")),
            "campod": campod, "low": low, "zero": zero,
            "perf": not (campod or low or zero),
            "presence": float(row.get("presence_window_sec") or 0),
            "kills": row.get("kills") or 0, "deaths": row.get("deaths") or 0,
            "p": personal,
            "assets": row.get("assets") or {},
            "metrics": pp.get("metrics"),
            "ships": dict(fam_sec), "foot_loadout_sec": foot_sec_loadout,
            "psc": {k: dict(v) for k, v in psc.items()},
            "weapons": {k: dict(v) for k, v in weapons.items()},
            "dist": dist,
            "axes": (crow.get(pid) or {}).get("perf_axes"),
        }
        if geom and not campod and pp.get("trail"):
            cen, radius = geom
            enemy = 3 - side
            r.update(_enemy_base_and_steals(
                pp, cen[enemy], radius, faction[enemy], mirror,
                sorted(deaths_by_name.get(row["name"], []))))
        g["rows"].append(r)

    snipes = (d.get("snipes") or {}).get("feed") or []
    named = [s for s in snipes if name2id.get(s.get("sniper"))]
    # The first v3 batch logged snipe events with no shooter and no
    # victim. A match whose snipes are all blank has no snipe data.
    g["snipe_ok"] = not snipes or bool(named)
    g["snipes"] = [(name2id[s["sniper"]], name2id.get(s.get("victim"))) for s in named]

    # Pickups split in two: service pods (repair and ammo), and powerup
    # crates, which hold a weapon or a special. An empty ship boarded off
    # the ground is logged as a pickup too and is neither.
    pods: Counter = Counter()
    crates: dict[str, Counter] = defaultdict(Counter)
    crate_odfs: dict[str, Counter] = defaultdict(Counter)
    for f in (d.get("pickups") or {}).get("feed") or []:
        pid = name2id.get(f.get("picker"))
        kind = pickup_kind(f.get("powerup_odf"))
        if not pid or not kind:
            continue
        if kind == "pod":
            pods[pid] += 1
        else:
            crates[pid][crate_name(f.get("powerup_name"))] += 1
            crate_odfs[crate_name(f.get("powerup_name"))][stem(f.get("powerup_odf"))] += 1
    g["pods"] = dict(pods)
    g["crate_odfs"] = {k: dict(v) for k, v in crate_odfs.items()}
    g["crates"] = {k: dict(v) for k, v in crates.items()}
    g["pod_kills"] = {name2id[x["name"]]: x["count"]
                      for x in (d.get("powerup_destructions") or {}).get("by_player") or []
                      if x.get("name") in name2id}

    g["cards"] = []
    for c in (d.get("highlights") or {}).get("cards") or []:
        w = c.get("winner") or {}
        if w.get("steam64") or w.get("name") in name2id:
            wid = canon_id(w.get("steam64"), w.get("name")) if w.get("steam64") else name2id[w["name"]]
            g["cards"].append((c["category"], wid, c.get("value")))

    dmg, killm = {}, {}
    for a, rowd in (d.get("rivalry_matrix") or {}).items():
        for b, v in rowd.items():
            if a in name2id and b in name2id:
                dmg[(name2id[a], name2id[b])] = v
    for a, rowd in ((d.get("kills") or {}).get("kill_rivalry_matrix") or {}).items():
        for b, v in rowd.items():
            if a in name2id and b in name2id:
                killm[(name2id[a], name2id[b])] = v
    g["dmg"], g["killm"] = dmg, killm

    st = d.get("storyline") or {}
    g["tide_turns"] = sum(1 for b in st.get("beats") or [] if b.get("kind") == "tide_turn")

    econ_teams = (d.get("economy") or {}).get("teams") or {}
    build_teams = (d.get("builds") or {}).get("teams") or {}
    feed = (d.get("builds") or {}).get("feed") or []
    thug = d.get("thug_supply") or {}
    for s in (1, 2):
        side = g["side"][s]
        side["econ"] = _scal(econ_teams.get(str(s))) if g["flags"].get("has_resource_data") else None
        if side["econ"] is not None:
            # First plant: when the side first held a pool, off the sampled
            # pool series (one sample a second), on the same clock as
            # time_to_3_pools_sec. None when it never planted.
            series = (econ_teams.get(str(s)) or {}).get("pool_count") or []
            eticks = (d.get("economy") or {}).get("ticks") or []
            at = next((i for i, v in enumerate(series) if v and v >= 1), None)
            side["econ"]["first_pool_sec"] = eticks[at] / rate if at is not None and at < len(eticks) else None
            # Time holding three pools or more, and the time the series
            # covers: each sample stands for the gap to the next one.
            held = seen = 0.0
            for i in range(min(len(series), len(eticks)) - 1):
                dt = (eticks[i + 1] - eticks[i]) / rate
                seen += dt
                if (series[i] or 0) >= POOLS_HELD:
                    held += dt
            side["econ"]["pools3_held_sec"] = held if seen > 0 else None
            side["econ"]["pool_series_sec"] = seen if seen > 0 else None
        b = build_teams.get(str(s)) if g["flags"].get("has_build_data") else None
        side["builds"] = _scal(b) if b else None
        if b:
            # The opener: the side's first builds, in order.
            opener: list[str] = []
            first_factory = first_combat = None
            # Tech-up: the second each step first stood. Buildings only
            # where the constructor's BUILD rows were recorded.
            tech: dict[str, float] = {}
            real_builds = b.get("structures_completion_source") == "events"
            for x in feed:
                if x.get("type") != "build" or x.get("team") != s:
                    continue
                sec = (x["tick"] - t0) / rate
                st_odf = stem(x.get("odf"))
                step = TECH_STEMS.get(st_odf)
                if step and step not in tech and (real_builds or step not in TECH_BUILDINGS):
                    tech[step] = sec
                if len(opener) < OPENER_BUILDS:
                    opener.append("Scav" if st_odf in SCAV_STEMS
                                  else (x.get("name") or st_odf).split(" (")[0])
                if first_factory is None and st_odf in FACTORY_STEMS:
                    first_factory = sec
                if first_combat is None and x.get("producer_resolved") == "factory":
                    first_combat = sec
            side["opener"] = opener
            side["tech"] = tech
            side["first_factory_sec"] = first_factory
            side["first_factory_unit_sec"] = first_combat
        ts = thug.get(str(s)) or {}
        side["thug"] = _scal(ts) if ts else None
    return g


def _sheet_game(x: dict) -> dict:
    rows = []
    for s in ("1", "2"):
        c = x["commanders"][s]
        rows.append({"id": canon_id(c.get("steam64"), c.get("name")), "name": c.get("name"),
                     "side": int(s), "cmd": True, "campod": False, "low": False,
                     "zero": False, "perf": True})
        for t in x["thugs"].get(s) or []:
            rows.append({"id": canon_id(t.get("steam64"), t.get("name")), "name": t.get("name"),
                         "side": int(s), "cmd": False, "campod": False, "low": False,
                         "zero": False, "perf": True})
    n1 = sum(1 for r in rows if r["side"] == 1)
    n2 = sum(1 for r in rows if r["side"] == 2)
    even = n1 == n2 and n1 in EVEN_SIZES
    return {
        "src": "sheet", "id": x["id"], "start": None, "night": x["date"][:10],
        "row": x.get("row"), "dur": float(x.get("duration_sec") or 0),
        "map": x.get("map_key"), "map_title": x.get("map_title"),
        "even": even, "size": n1 if even else None, "sides_n": (n1, n2),
        "fmt": "team", "void": False,
        "winner": x.get("winner_side") if x.get("winner_side") in (1, 2) else None,
        "decided_by": "sheet",
        "faction": {s: (x["commanders"][str(s)].get("faction")) for s in (1, 2)},
        "flags": {}, "rows": rows, "side": {1: {}, 2: {}},
    }


class Corpus:
    def __init__(self, year: int, games: list[dict], names: dict[str, str],
                 slugs: dict[str, str], first_seen: dict[str, str],
                 map_titles: dict[str, str], ships: ShipNames):
        self.year = year
        self.games = games                # activity set, chronological
        self.names = names
        self.slugs = slugs
        self.first_seen = first_seen      # id -> first night ever, any year
        self.map_titles = map_titles
        self.ships = ships

    @property
    def even(self) -> list[dict]:
        return [g for g in self.games if g["even"]]

    @property
    def recorded_even(self) -> list[dict]:
        return [g for g in self.games if g["even"] and g["src"] == "rec"]

    @property
    def recorded(self) -> list[dict]:
        return [g for g in self.games if g["src"] == "rec"]

    def name(self, pid: str) -> str:
        return self.names.get(pid) or (pid[5:] if pid.startswith("name:") else pid)

    def map_title(self, key: str | None) -> str:
        return self.map_titles.get(key or "", key or "?")


def load(year: int, processed: Path = PROCESSED, log=print) -> Corpus:
    manifest = _load(processed / "matches.json")
    contributions = _load(processed / "match_contributions.json")
    f9 = _load(processed / "f9_games.json")
    slug_file = _load(processed / "player_slugs.json").get("slugs") or {}
    ships = ShipNames((_load(processed / "ship_names.json") or {}).get("names") or {})
    registry = _load(DATA_DIR / "map-registry.json")
    topup_file = processed / "wrapped" / str(year) / "hit_topup.json"
    topup_doc = _load(topup_file) if topup_file.exists() else {}
    topup = topup_doc.get("matches")
    # Weapons whose older hits are partly filled in at the pool's rate: fine
    # inside a player's overall accuracy, too soft for a per-weapon ranking.
    soft_accuracy = sorted({v["weapon"] for v in (topup_doc.get("rates") or {}).values()})
    if topup is None:
        log("  no hit_topup.json: accuracy before 2026-10-17 will read about a point low "
            "(run scripts/wrapped_hits.py)")

    loadout_file = processed / "wrapped" / str(year) / "loadouts.json"
    loadout_doc = _load(loadout_file) if loadout_file.exists() else {}
    loadouts = loadout_doc.get("matches")
    if loadouts is None:
        log("  no loadouts.json: no weapon combo is counted (run scripts/wrapped_loadouts.py)")
    raw_extra = {"use": loadout_doc.get("use"), "buildings": loadout_doc.get("buildings")}
    if raw_extra["use"] is None:
        log("  loadouts.json has no weapon minutes or building split: no damage per minute with a weapon, "
            "no Pool Hitter or Base Hitter damage (rerun scripts/wrapped_loadouts.py)")

    games: list[dict] = []
    seen_names: dict[str, Counter] = defaultdict(Counter)
    first_seen: dict[str, str] = {}

    def note_first(pid: str, night: str) -> None:
        if pid not in first_seen or night < first_seen[pid]:
            first_seen[pid] = night

    for entry in manifest:
        d = _load(processed / entry["file"])
        g = _recorded_game(entry, d, contributions.get(entry["file"]), ships, topup, loadouts, raw_extra)
        for r in g["rows"]:
            if not r["campod"]:
                note_first(r["id"], g["night"])
        if g["void"] or g["night"][:4] != str(year):
            continue
        for r in g["rows"]:
            seen_names[r["id"]][r["name"]] += 1
        games.append(g)
    log(f"  recorded: {len(games)} matches in {year}")

    sheet_n = 0
    for x in f9.get("games") or []:
        g = _sheet_game(x)
        for r in g["rows"]:
            note_first(r["id"], g["night"])
        if g["night"][:4] != str(year):
            continue
        for r in g["rows"]:
            seen_names[r["id"]][r["name"]] += 1
        games.append(g)
        sheet_n += 1
    log(f"  sheet-only: {sheet_n} games in {year}")

    _order_within_night(games)

    names, slugs = {}, {}
    for pid, counts in seen_names.items():
        rec = slug_file.get(pid)
        names[pid] = (rec or {}).get("name") or counts.most_common(1)[0][0]
        if rec and rec.get("slug"):
            slugs[pid] = rec["slug"]

    titles = {}
    for key, rec in registry.items():
        t = (rec or {}).get("title") or key
        titles[key] = t[5:] if t.startswith("VSR: ") else t
    for g in games:
        if g.get("map_title") and g["map"] not in titles:
            titles[g["map"]] = g["map_title"]

    corpus = Corpus(year, games, names, slugs, first_seen, titles, ships)
    corpus.soft_accuracy = soft_accuracy
    for key, value in hardpoint_slots(DATA_DIR / "odf.min.json", ships).items():
        setattr(corpus, key, value)
    return corpus
