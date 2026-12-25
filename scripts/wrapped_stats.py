#!/usr/bin/env python3
"""VSR Wrapped: every number on the page.

Pure computation over a wrapped_corpus.Corpus. Nothing here reads a file
except the rating JSON the site already publishes, and nothing recomputes
a rating: VSR-C and VSR-T are read as the ladders wrote them.

The output has two shapes.

  stats   One entry per measurable thing (`acc:t` = accuracy in thug
          games). An entry holds every qualifying player's value, sorted
          high to low, with its minimum, pool size and median. A board on
          the page is one end of a stat; a personal card is one player's
          row in it.
  extras  Things that are not one-number-per-player: the calendar, pair
          boards, single-game records, awards, per-player detail.

Roles: combat numbers compare thug games with thug games (`:t`) and
commander games with commander games (`:c`). Commanders rarely leave
base and thugs never run an economy, so mixing the rows would rank
people by the seat they sat in.
"""

from __future__ import annotations

import json
import re
from calendar import monthrange
from collections import Counter, defaultdict
from datetime import date, timedelta
from statistics import median

import vtsr_bands
from wrapped_corpus import (PAIR_SLOTS, EXTRACTOR_STEMS, FACTION_NAMES, PROCESSED, SCAV_STEMS,
                            Corpus, canon_id)

# Minimums. A rate needs enough games behind it; a total needs none.
MIN_GAMES = 20            # games in the role, for any per-game rate
MIN_CMD_GAMES = 20        # recorded games commanded, for any commander-seat board
MIN_DATA_GAMES = 10       # games carrying an optional data block (economy, lock)
MIN_DECIDED = 20          # decided games, for a win rate
MIN_PAIR_GAMES = 10       # games together / against, for a pair board
MIN_MAP_GAMES = 5         # decided games on a map, for best / worst map
MIN_SHIP_SEC = 3600       # an hour in a ship, for a per-ship board
MIN_SHIP_KD_SEC = 7200    # two hours for kills per death: one long clean game should not top it

# Players whose damage in a ship the recordings cannot see. Sev's ruling,
# 2026-12-23: Domakus runs the Sonic Wave in the Warrior, which has a real
# use, deals no damage and logs nothing. Such a player is left out of that
# ship's damage ranking, and the ship is never named as their worst.
SHIP_DAMAGE_UNSEEN = {"f:Warrior": frozenset({"76561198006115793"})}
MIN_FACTION_GAMES = 10    # games on a faction, for a per-faction board
# The ship a player is handed at the start of a game, per faction (its
# empty, commander-built twin folds into the same family).
STARTING_SHIPS = frozenset({"i:Scout", "f:Scout", "e:Xypos"})
MIN_CHOICE_SEC = 1800     # half an hour in a ship that is not a starting ship, to call it a choice
MIN_TECH_GAMES = 3        # games reaching a tech-up step, for that step's board
MIN_CUT_POOL = 5          # players clearing a cut's floor before it shows
MIN_FOOT_BASE_SEC = 1800  # half an hour on foot in enemy bases, for steal rate
MIN_STEAL_GAMES = 40      # games with position data, for ships stolen a match: 137 ships were
                          # stolen all year, so at twenty games a handful of steals tops the board
MIN_ACC_GAMES = 40        # games as a thug with hit data, for the accuracy boards: a new
                          # player's first twenty games are not a year of shooting
MIN_GAP_DAYS = 14         # days with nothing recorded, for a gap on the calendar
MIN_ACC_SHOTS = 500       # shots in one game, for a single-game accuracy record
WEAPON_FLOOR_MAX = 2000   # shots with a weapon, for a per-weapon board ...
WEAPON_FLOOR_MIN = 150    # ... scaled down for slow-firing weapons
WEAPON_FLOOR_SHARE = 0.005
COMBO_DAMAGE_FLOOR = 2000  # damage with each weapon of a combo while both were on the ship, in one game
WEAPON_MIN_GAMES = 20     # games with the weapon fired, for either of its boards: a few good
                          # nights with a gun are not a year with it
WEAPON_USE_MIN_SEC = 3600  # and an hour with it in use, for its damage-a-minute board
MIN_LOADOUT_GAMES = 5     # games running a combo, for a combo board
MIN_LOADOUT_POOL = 3      # a combo is a narrow thing; three players make a board
TOP_PAIRINGS = 12
SHIP_VARIETY_SEC = 30

ROLES = (("t", "thug"), ("c", "commander"))


def _r(v, nd=3):
    return None if v is None else round(float(v), nd)


def _div(a, b):
    return a / b if b else None


# ----------------------------------------------------------------------
# Accumulation: one pass over the recorded even set.
# ----------------------------------------------------------------------

PERSONAL_SUMS = (
    "enemy_dealt", "enemy_received", "enemy_pvp_dealt", "pvp_received",
    "pvp_kills", "pvp_deaths", "pve_kills", "pvp_assists", "structure_dealt",
    "friendly_pvp_dealt", "friendly_ai_dealt", "self_dealt", "self_kills",
    "ammo_out_episodes", "shots_fired",
)


def _list(a: Counter, field: str) -> list:
    """Per-game values kept beside the sums, for medians."""
    return a.setdefault("_lists", {}).setdefault(field, [])


def _med(field):
    return lambda a: median(a["_lists"][field]) if (a.get("_lists") or {}).get(field) else None


def accumulate(C: Corpus):
    """Per (player, role) sums over perf rows of recorded even games.
    Role 'a' is every perf row, used for totals."""
    A: dict[tuple[str, str], Counter] = defaultdict(Counter)
    best_worst: dict[str, dict] = {}

    for g in C.recorded_even:
        mins = g["dur"] / 60.0
        fl = g["flags"]
        thug_rows = [r for r in g["rows"] if r["perf"] and not r["cmd"]]
        vals = [r["p"].get("enemy_dealt") or 0 for r in thug_rows]
        mu = sum(vals) / len(vals) if vals else 0
        sd = (sum((v - mu) ** 2 for v in vals) / len(vals)) ** 0.5 if len(vals) > 2 else 0

        ext_kills: Counter = Counter()
        scav_kills: Counter = Counter()
        pilot_kills: Counter = Counter()
        finishes: Counter = Counter()
        for k in g["kills"]:
            if not k["killer"]:
                continue
            if k["victim_odf"] in EXTRACTOR_STEMS:
                ext_kills[k["killer"]] += 1
            elif k["victim_odf"] in SCAV_STEMS:
                scav_kills[k["killer"]] += 1
            if k["pilot"] and k["victim"]:
                pilot_kills[k["killer"]] += 1
            if k["shared"]:
                finishes[k["killer"]] += 1
        snipes_made = Counter(s for s, _ in g["snipes"])
        sniped = Counter(v for _, v in g["snipes"] if v)
        awards = Counter(w for _, w, _ in g["cards"])

        for r in g["rows"]:
            if not r["perf"]:
                continue
            pid, p = r["id"], r["p"]
            role = "c" if r["cmd"] else "t"
            for key in (role, "a"):
                a = A[(pid, key)]
                a["games"] += 1
                a["minutes"] += mins
                for f in PERSONAL_SUMS:
                    a[f] += p.get(f) or 0
                a["kills"] += r["kills"]
                a["deaths"] += r["deaths"]
                if fl.get("has_bullet_hit_data", True):
                    a["bh_games"] += 1
                    a["shots_bh"] += p.get("shots_fired") or 0
                    a["hits_est_bh"] += p.get("shots_hit_est") or 0
                    a["pvp_hits_bh"] += p.get("pvp_shots_hit") or 0
                if p.get("time_low_health_pct") is not None:
                    a["lowhp_games"] += 1
                    a["lowhp_w"] += p["time_low_health_pct"] * mins
                    a["lowhp_min"] += mins
                a["extractor_kills"] += ext_kills[pid]
                if r["built"] is not None:
                    a["built_games"] += 1
                    a["ext_dmg"] += r["built"][0]
                    a["base_dmg"] += r["built"][1]
                a["scav_kills"] += scav_kills[pid]
                a["pilot_kills"] += pilot_kills[pid]
                a["ship_variety"] += sum(1 for s in r["ships"].values() if s >= SHIP_VARIETY_SEC)
                d = r["dist"]
                a["d_close"] += d.get("close") or 0
                a["d_mid"] += d.get("mid") or 0
                a["d_far"] += (d.get("long") or 0) + (d.get("extreme") or 0)
                a["asset_dealt"] += (r["assets"] or {}).get("dealt") or 0
                m = r["metrics"]
                if m and fl.get("has_position_data"):
                    a["pos_games"] += 1
                    a["pos_min"] += mins
                    a["pos_sec"] += r["presence"]
                    a["path"] += m.get("path_length") or 0
                    a["activity_sum"] += m.get("activity_score") or 0
                    a["home_w"] += (m.get("time_in_base_pct") or 0) * mins
                    a["pilot_sec"] += m.get("pilot_sec") or 0
                    a["ebase_sec"] += r.get("ebase_sec") or 0
                    a["ebase_foot_sec"] += r.get("ebase_foot_sec") or 0
                    a["steals"] += r.get("steals") or 0
                    if fl.get("has_target_lock_data") and m.get("target_lock_pct") is not None:
                        a["lock_games"] += 1
                        a["lock_sum"] += m["target_lock_pct"]
                if g["snipe_ok"]:
                    a["snipe_games"] += 1
                    a["snipe_min"] += mins
                    a["snipes"] += snipes_made[pid]
                    a["sniped"] += sniped[pid]
                if fl.get("has_pickup_data"):
                    a["pk_games"] += 1
                    a["pods"] += g["pods"].get(pid) or 0
                    a["crates"] += sum((g["crates"].get(pid) or {}).values())
                    a["pods_denied"] += g["pod_kills"].get(pid) or 0
                a["awards"] += awards[pid]
                a["finishes"] += finishes[pid]
                if g["has_kills"]:
                    a["kf_games"] += 1
                    a["enders"] += 1 if (g["ender"] or {}).get("p") == pid else 0
                a["first_bloods"] += 1 if g["first_blood"] == pid else 0
                if g["winner"]:
                    a["decided"] += 1
                    a["wins"] += 1 if g["winner"] == r["side"] else 0

                if key == "c":
                    side = g["side"][r["side"]]
                    e, b = side.get("econ"), side.get("builds")
                    if e:
                        a["res_games"] += 1
                        a["res_min"] += mins
                        a["scrap_income"] += e.get("scrap_income") or 0
                        a["income_loose"] += e.get("income_loose") or 0
                        a["open_loose"] += e.get("income_loose_opening") or 0
                        if e.get("first_pool_sec") is not None:
                            a["pool1_n"] += 1
                            a["pool1_sum"] += e["first_pool_sec"]
                        a["float_sum"] += e.get("mean_float_ratio") or 0
                        a["pools5"] += 1 if e.get("time_to_5_pools_sec") is not None else 0
                        if e.get("time_to_3_pools_sec") is not None:
                            a["pools3_n"] += 1
                            a["pools3_sum"] += e["time_to_3_pools_sec"]
                        if e.get("time_to_first_upgrade_sec") is not None:
                            a["upg_n"] += 1
                            a["upg_sum"] += e["time_to_first_upgrade_sec"]
                        if e.get("pools3_held_sec") is not None:
                            a["held_games"] += 1
                            a["held_sum"] += e["pools3_held_sec"]
                            a["held_span"] += e["pool_series_sec"]
                    if e:
                        _list(a, "income_loose").append(e.get("income_loose") or 0)
                    if b:
                        a["build_games"] += 1
                        a["build_min"] += mins
                        for f in ("ships_built", "combat_ship_value", "scavs_built",
                                  "units_cancelled", "cancel_sunk_cost"):
                            a[f] += b.get(f) or 0
                            _list(a, f).append(b.get(f) or 0)
                        if side.get("first_factory_sec") is not None:
                            a["factory_n"] += 1
                            a["factory_sum"] += side["first_factory_sec"]
                        if side.get("first_factory_unit_sec") is not None:
                            a["unit_n"] += 1
                            a["unit_sum"] += side["first_factory_unit_sec"]

            if role == "t" and sd > 0:
                z = ((p.get("enemy_dealt") or 0) - mu) / sd
                bw = best_worst.setdefault(pid, {})
                if "best" not in bw or z > bw["best"]["z"]:
                    bw["best"] = {"z": _r(z, 2), "game": g["id"], "map": g["map"],
                                  "night": g["night"], "dealt": _r(p.get("enemy_dealt"), 0),
                                  "kills": r["kills"], "deaths": r["deaths"]}
                if "worst" not in bw or z < bw["worst"]["z"]:
                    bw["worst"] = {"z": _r(z, 2), "game": g["id"], "map": g["map"],
                                   "night": g["night"], "dealt": _r(p.get("enemy_dealt"), 0),
                                   "kills": r["kills"], "deaths": r["deaths"]}
    return A, best_worst


# ----------------------------------------------------------------------
# Stat specs. (id, fmt, better, value(a), basis counter, minimum basis)
# ----------------------------------------------------------------------

def _per(num, den="games"):
    return lambda a: _div(a[num], a[den])


ROLE_SPECS = (
    ("dmg_pg", "int", "high", _per("enemy_dealt"), "games", MIN_GAMES),
    ("pvp_dmg_pg", "int", "high", _per("enemy_pvp_dealt"), "games", MIN_GAMES),
    ("net_pg", "int", "high", lambda a: _div(a["enemy_dealt"] - a["enemy_received"], a["games"]), "games", MIN_GAMES),
    ("kills_pg", "d1", "high", _per("kills"), "games", MIN_GAMES),
    # The same kills, split by what died: another player, or anything the
    # AI drives or a commander built.
    ("pkills_pg", "d1", "high", _per("pvp_kills"), "games", MIN_GAMES),
    ("aikills_pg", "d1", "high", _per("pve_kills"), "games", MIN_GAMES),
    ("kd_pvp", "d2", "high", lambda a: a["pvp_kills"] / max(1, a["pvp_deaths"]), "games", MIN_GAMES),
    ("acc", "pct", "high", _per("hits_est_bh", "shots_bh"), "bh_games", {"t": MIN_ACC_GAMES, "c": MIN_GAMES}),
    # What the hits landed on. A high hit rate on extractors and a high hit
    # rate on players are different years; this says which one it was.
    ("hit_players", "pct", None, lambda a: _div(min(a["pvp_hits_bh"], a["hits_est_bh"]), a["hits_est_bh"]), "bh_games", MIN_GAMES),
    # The hit rate in its two parts, each a share of every shot fired:
    # shots that hit a player, and shots that hit anything else (an AI
    # unit, a building). They add up to `acc`. A miss has no target, so
    # there is no hit rate "against players" to divide by.
    ("acc_pvp", "pct", None, lambda a: _div(min(a["pvp_hits_bh"], a["hits_est_bh"]), a["shots_bh"]),
     "bh_games", {"t": MIN_ACC_GAMES, "c": MIN_GAMES}),
    ("acc_pve", "pct", None, lambda a: _div(a["hits_est_bh"] - min(a["pvp_hits_bh"], a["hits_est_bh"]), a["shots_bh"]),
     "bh_games", {"t": MIN_ACC_GAMES, "c": MIN_GAMES}),
    ("shots_pm", "d1", None, _per("shots_fired", "minutes"), "games", MIN_GAMES),
    ("shots_pg", "int", None, _per("shots_fired"), "games", MIN_GAMES),
    ("taken_pg", "int", "low", _per("pvp_received"), "games", MIN_GAMES),
    ("deaths_pg", "d1", "low", _per("deaths"), "games", MIN_GAMES),
    ("min_per_death", "d1", "high", lambda a: a["minutes"] / max(1, a["deaths"]), "games", MIN_GAMES),
    ("lowhp_pct", "pct", "low", _per("lowhp_w", "lowhp_min"), "lowhp_games", MIN_GAMES),
    ("ammo_out_pg", "d1", "low", _per("ammo_out_episodes"), "games", MIN_GAMES),
    ("ff_pg", "int", "low", _per("friendly_pvp_dealt"), "games", MIN_GAMES),
    ("self_dmg_pg", "int", "low", _per("self_dealt"), "games", MIN_GAMES),
    # Enemy buildings in two parts (scripts/wrapped_loadouts.py splits the
    # match file's one number): extractors, which stand out in the field,
    # and everything else, which stands in a base.
    ("extractors_pg", "d2", "high", _per("extractor_kills"), "games", MIN_GAMES),
    ("ext_dmg_pg", "int", "high", _per("ext_dmg", "built_games"), "built_games", MIN_GAMES),
    ("base_dmg_pg", "int", "high", _per("base_dmg", "built_games"), "built_games", MIN_GAMES),
    ("variety", "d1", "high", _per("ship_variety"), "games", MIN_GAMES),
    ("reach", "pct", None, lambda a: _div(a["d_far"], a["d_close"] + a["d_mid"] + a["d_far"]), "bh_games", MIN_GAMES),
    ("brawl", "pct", None, lambda a: _div(a["d_close"], a["d_close"] + a["d_mid"] + a["d_far"]), "bh_games", MIN_GAMES),
    ("activity", "d1", "high", _per("activity_sum", "pos_games"), "pos_games", MIN_GAMES),
    ("path_pm", "int", "high", _per("path", "pos_min"), "pos_games", MIN_GAMES),
    ("lock_pct", "pct", None, _per("lock_sum", "lock_games"), "lock_games", MIN_GAMES),
    ("home_pct", "pct", "low", _per("home_w", "pos_min"), "pos_games", MIN_GAMES),
    ("foot_share", "pct", None, _per("pilot_sec", "pos_sec"), "pos_games", MIN_GAMES),
)

# Commander seat only: the economy and the build queue. Counts per game
# are medians: a two-hour game builds ten games' worth of ships, and a
# commander with one of those in twenty would lead every board by mean.
# Loose scrap and scavs are rates over minutes played instead: both keep
# growing for as long as a game lasts, so a per-game count ranked the
# commanders by how long their games ran.
CMD_SPECS = (
    ("income_pm", "d1", "high", _per("scrap_income", "res_min"), "res_games", MIN_DATA_GAMES),
    ("loose_pm", "d1", "high", _per("income_loose", "res_min"), "res_games", MIN_DATA_GAMES),
    ("open_loose", "d1", "high", _per("open_loose", "res_games"), "res_games", MIN_DATA_GAMES),
    ("pool1_avg", "sec", "low", _per("pool1_sum", "pool1_n"), "pool1_n", MIN_DATA_GAMES),
    ("float_avg", "pct", "low", _per("float_sum", "res_games"), "res_games", MIN_DATA_GAMES),
    ("pools5_share", "pct", "high", _per("pools5", "res_games"), "res_games", MIN_DATA_GAMES),
    ("pools3_avg", "sec", "low", _per("pools3_sum", "pools3_n"), "pools3_n", MIN_DATA_GAMES),
    ("upg_avg", "sec", "low", _per("upg_sum", "upg_n"), "upg_n", MIN_DATA_GAMES),
    # Time holding three pools or more: the average per commanded game
    # (a game that never got there counts as zero), and the same time as
    # a share of the game, which a long game cannot inflate.
    ("pools3_held", "sec", "high", _per("held_sum", "held_games"), "held_games", MIN_DATA_GAMES),
    ("pools3_share", "pct", "high", _per("held_sum", "held_span"), "held_games", MIN_DATA_GAMES),
    ("ships_pg", "d1", "high", _med("ships_built"), "build_games", MIN_DATA_GAMES),
    ("ship_value_pg", "int", "high", _med("combat_ship_value"), "build_games", MIN_DATA_GAMES),
    ("scavs_p10", "d1", None, lambda a: _div(a["scavs_built"] * 10.0, a["build_min"]), "build_games", MIN_DATA_GAMES),
    ("cancels_pg", "d1", "low", _med("units_cancelled"), "build_games", MIN_DATA_GAMES),
    ("sunk_pg", "int", "low", _med("cancel_sunk_cost"), "build_games", MIN_DATA_GAMES),
    ("factory_avg", "sec", "low", _per("factory_sum", "factory_n"), "factory_n", MIN_DATA_GAMES),
    ("first_unit_avg", "sec", "low", _per("unit_sum", "unit_n"), "unit_n", MIN_DATA_GAMES),
    ("puppet_pm", "int", "high", _per("asset_dealt", "minutes"), "games", MIN_GAMES),
)

# Rates over every perf row, both seats: things a commander and a thug
# do the same way (sniping, stealing a ship, getting sniped).
ALL_SPECS = (
    ("steals_ph", "d1", "high", lambda a: _div(a["steals"], a["ebase_foot_sec"] / 3600.0), "ebase_foot_sec", MIN_FOOT_BASE_SEC),
    ("snipes_ph", "d2", "high", lambda a: _div(a["snipes"], a["snipe_min"] / 60.0), "snipe_games", MIN_GAMES),
    ("sniped_ph", "d2", "low", lambda a: _div(a["sniped"], a["snipe_min"] / 60.0), "snipe_games", MIN_GAMES),
    ("foot_share", "pct", None, _per("pilot_sec", "pos_sec"), "pos_games", MIN_GAMES),
    ("ebase_share", "pct", "high", _per("ebase_sec", "pos_sec"), "pos_games", MIN_GAMES),
    ("pods_pg", "d1", "high", _per("pods", "pk_games"), "pk_games", MIN_GAMES),
    ("crates_pg", "d2", "high", _per("crates", "pk_games"), "pk_games", MIN_GAMES),
    ("awards_pg", "d2", "high", _per("awards"), "games", MIN_GAMES),
    # Per-match versions of the counts, so a player with twice the games
    # does not lead a board on volume alone.
    ("snipes_pg", "d2", "high", _per("snipes", "snipe_games"), "snipe_games", MIN_GAMES),
    ("sniped_pg", "d2", "low", _per("sniped", "snipe_games"), "snipe_games", MIN_GAMES),
    ("steals_pg", "d2", "high", _per("steals", "pos_games"), "pos_games", MIN_STEAL_GAMES),
    ("pilot_kills_pg", "d2", "high", _per("pilot_kills"), "games", MIN_GAMES),
    ("pods_denied_pg", "d2", "high", _per("pods_denied", "pk_games"), "pk_games", MIN_GAMES),
    ("self_kills_pg", "d2", "low", _per("self_kills"), "games", MIN_GAMES),
    # The Closer: last hits on kills somebody else helped with. The Last
    # Word ("enders") is the kill on a Recycler or Factory that ends a game;
    # about half the recordings have one, the rest end on a forfeit.
    ("closer_pg", "d2", "high", _per("finishes"), "games", MIN_GAMES),
    ("enders_pg", "pct", "high", _per("enders", "kf_games"), "kf_games", MIN_GAMES),
    ("first_bloods_pg", "pct", "high", _per("first_bloods"), "games", MIN_GAMES),
)

# Totals over every perf row, both seats. No minimum.
TOTAL_SPECS = (
    ("kills_total", "int", "high", "kills"),
    ("pvp_kills_total", "int", "high", "pvp_kills"),
    ("shots_total", "int", None, "shots_fired"),
    ("deaths_total", "int", None, "deaths"),
    ("km_total", "km", None, "path"),
    ("foot_sec_total", "hms", None, "pilot_sec"),
    ("ebase_sec_total", "hms", None, "ebase_sec"),
    ("ebase_foot_sec_total", "hms", None, "ebase_foot_sec"),
    ("steals_total", "int", "high", "steals"),
    ("snipes_total", "int", "high", "snipes"),
    ("sniped_total", "int", None, "sniped"),
    ("pods_total", "int", "high", "pods"),
    ("crates_total", "int", "high", "crates"),
    ("pods_denied_total", "int", "high", "pods_denied"),
    ("awards_total", "int", "high", "awards"),
    ("closer_total", "int", "high", "finishes"),
    ("enders_total", "int", "high", "enders"),
    ("first_bloods_total", "int", "high", "first_bloods"),
    ("self_kills_total", "int", None, "self_kills"),
    ("extractors_total", "int", "high", "extractor_kills"),
    ("pilot_kills_total", "int", "high", "pilot_kills"),
)


def make_stat(rows, *, fmt, better, layer, role, minimum=None, note=None):
    """rows: iterable of dicts with p (player id, or a list for a pair),
    v (value) and n (basis). Sorted high to low; ties keep basis order."""
    rows = [r for r in rows if r.get("v") is not None]
    rows.sort(key=lambda r: (-r["v"], -(r.get("n") or 0), str(r["p"])))
    vals = [r["v"] for r in rows]
    out = {"fmt": fmt, "better": better, "layer": layer, "role": role,
           "pool": len(rows), "median": _r(median(vals)) if vals else None, "rows": rows}
    if minimum:
        out["min"] = minimum
    if note:
        out["note"] = note
    return out


def role_stats(A) -> tuple[dict, dict]:
    """Returns (stats, below). `below[stat][player]` is the value of a
    player who has data but is under the stat's minimum: shown on that
    player's own card, never ranked."""
    stats, below = {}, {}
    players = sorted({pid for pid, _ in A})

    def run(sid, key, role, fmt, better, fn, basis, need):
        rows, under = [], {}
        for pid in players:
            a = A.get((pid, key))
            if not a or a["games"] < 1 or a[basis] <= 0:
                continue
            v = fn(a)
            if v is None:
                continue
            row = {"p": pid, "v": _r(v, 4), "n": int(a[basis])}
            if a[basis] >= need and (key != "c" or a["games"] >= MIN_CMD_GAMES):
                rows.append(row)
            else:
                under[pid] = {"v": row["v"], "n": row["n"]}
        stats[sid] = make_stat(rows, fmt=fmt, better=better, layer="recorded", role=role,
                               minimum={"basis": basis, "n": need})
        below[sid] = under

    for key, role in ROLES:
        for sid, fmt, better, fn, basis, need in ROLE_SPECS + (CMD_SPECS if key == "c" else ()):
            # A floor can differ by seat: {"t": n, "c": n}.
            run(f"{sid}:{key}", key, role, fmt, better, fn, basis, need[key] if isinstance(need, dict) else need)
    for sid, fmt, better, fn, basis, need in ALL_SPECS:
        run(sid, "a", "any", fmt, better, fn, basis, need)
    for sid, fmt, better, field in TOTAL_SPECS:
        rows = []
        for pid in players:
            a = A.get((pid, "a"))
            if not a:
                continue
            v = a[field] / 1000.0 if fmt == "km" else a[field]
            rows.append({"p": pid, "v": _r(v, 1), "n": int(a["games"])})
        stats[sid] = make_stat(rows, fmt=fmt, better=better, layer="recorded", role="any")
    return stats, below


# ----------------------------------------------------------------------
# Whole-year layer: activity, roles, records, streaks, pairs.
# ----------------------------------------------------------------------

def _hours(g, r) -> float:
    """Hours a row spent in a game. A late joiner or early leaver gets
    the time they were present, when the recording knows it."""
    if g["src"] == "rec" and r.get("low") and r.get("presence"):
        return min(g["dur"], r["presence"]) / 3600.0
    return g["dur"] / 3600.0


def _fmt_label(g) -> str:
    if g["even"]:
        return f"{g['size']}v{g['size']}"
    return "uneven" if g["fmt"] == "team" else g["fmt"]


def year_layer(C: Corpus):
    P: dict[str, dict] = defaultdict(lambda: {
        "games": 0, "hours": 0.0, "nights": Counter(), "starts": [],
        "fmt": Counter(), "even_games": 0, "cmd": 0, "thug": 0, "size": Counter(),
        "w": 0, "l": 0, "cw": 0, "cl": 0, "tw": 0, "tl": 0, "seq": [],
        # games, wins, losses, then wins and losses as commander and as thug
        "maps": defaultdict(lambda: [0, 0, 0, 0, 0, 0, 0]),
        "fac": defaultdict(lambda: [0, 0, 0]),      # commanded: games, wins, losses
        "boss": defaultdict(lambda: [0, 0, 0]),     # thug under commander
        "longest": None, "shortest": None, "rec_games": 0, "sheet_games": 0,
    })
    mates: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0, 0])   # games, wins, losses
    versus: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0, 0])  # a vs b: games, a wins, b wins
    duel: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0, 0])    # commander a vs b
    nights: Counter = Counter()
    night_hours: Counter = Counter()
    maps: dict[str, dict] = defaultdict(lambda: {"games": 0, "dur": 0.0, "decided": 0})
    fac_pick: Counter = Counter()
    fac_win: dict[str, list[int]] = defaultdict(lambda: [0, 0])                # decided, wins
    matchup: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])    # (a,b) a<b: a wins, b wins
    sizes: Counter = Counter()
    fmts: Counter = Counter()
    starts = []
    longest = shortest = None

    for g in C.games:
        nights[g["night"]] += 1
        night_hours[g["night"]] += g["dur"] / 3600.0
        fmts[_fmt_label(g)] += 1
        if g["start"]:
            starts.append(int(g["start"].timestamp()))
        for r in g["rows"]:
            if r["campod"]:
                continue
            p = P[r["id"]]
            p["games"] += 1
            p["hours"] += _hours(g, r)
            p["nights"][g["night"]] += 1
            p["rec_games" if g["src"] == "rec" else "sheet_games"] += 1
            p["fmt"][_fmt_label(g)] += 1
            if g["start"]:
                p["starts"].append(int(g["start"].timestamp()))

        if not g["even"]:
            continue
        sizes[g["size"]] += 1
        info = {"game": g["id"], "dur": g["dur"], "map": g["map"], "night": g["night"],
                "src": g["src"], "size": g["size"]}
        if g["dur"] > 0:
            if longest is None or g["dur"] > longest["dur"]:
                longest = info
            if g["winner"] and (shortest is None or g["dur"] < shortest["dur"]):
                shortest = info
        mp = maps[g["map"]]
        mp["games"] += 1
        mp["dur"] += g["dur"]
        rows = [r for r in g["rows"] if r["perf"]]
        win = g["winner"]
        cmds = {r["side"]: r for r in rows if r["cmd"]}
        for s in (1, 2):
            f = g["faction"].get(s)
            if f in FACTION_NAMES:
                fac_pick[f] += 1
                if win:
                    fac_win[f][0] += 1
                    fac_win[f][1] += 1 if win == s else 0
        f1, f2 = g["faction"].get(1), g["faction"].get(2)
        if win and f1 in FACTION_NAMES and f2 in FACTION_NAMES and f1 != f2:
            a, b = sorted((f1, f2))
            winner_f = g["faction"][win]
            matchup[(a, b)][0 if winner_f == a else 1] += 1
        if win:
            mp["decided"] += 1

        for r in rows:
            p = P[r["id"]]
            p["even_games"] += 1
            p["cmd" if r["cmd"] else "thug"] += 1
            p["size"][g["size"]] += 1
            won = None if not win else (win == r["side"])
            if g["dur"] > 0:
                if p["longest"] is None or g["dur"] > p["longest"]["dur"]:
                    p["longest"] = dict(info, won=won)
                if won is not None and (p["shortest"] is None or g["dur"] < p["shortest"]["dur"]):
                    p["shortest"] = dict(info, won=won)
            m = p["maps"][g["map"]]
            m[0] += 1
            if won is not None:
                p["w" if won else "l"] += 1
                p[("c" if r["cmd"] else "t") + ("w" if won else "l")] += 1
                p["seq"].append((g["seq"], won, g["night"]))
                m[1 if won else 2] += 1
                m[(3 if r["cmd"] else 5) + (0 if won else 1)] += 1
            if r["cmd"]:
                f = g["faction"].get(r["side"])
                if f in FACTION_NAMES:
                    fc = p["fac"][f]
                    fc[0] += 1
                    if won is not None:
                        fc[1 if won else 2] += 1
            else:
                boss = cmds.get(r["side"])
                if boss and boss["id"] != r["id"]:
                    b = p["boss"][boss["id"]]
                    b[0] += 1
                    if won is not None:
                        b[1 if won else 2] += 1

        for i, a in enumerate(rows):
            for b in rows[i + 1:]:
                if a["id"] == b["id"]:
                    continue
                if a["side"] == b["side"]:
                    k = tuple(sorted((a["id"], b["id"])))
                    mates[k][0] += 1
                    if win:
                        mates[k][1 if win == a["side"] else 2] += 1
                else:
                    x, y = (a, b) if a["id"] < b["id"] else (b, a)
                    v = versus[(x["id"], y["id"])]
                    v[0] += 1
                    if win:
                        v[1 if win == x["side"] else 2] += 1
        if 1 in cmds and 2 in cmds and cmds[1]["id"] != cmds[2]["id"]:
            x, y = sorted((cmds[1], cmds[2]), key=lambda r: r["id"])
            d = duel[(x["id"], y["id"])]
            d[0] += 1
            if win:
                d[1 if win == x["side"] else 2] += 1

    return {"P": P, "mates": mates, "versus": versus, "duel": duel, "nights": nights,
            "night_hours": night_hours, "maps": maps, "fac_pick": fac_pick, "fac_win": fac_win,
            "matchup": matchup, "sizes": sizes, "fmts": fmts, "starts": starts,
            "longest": longest, "shortest": shortest}


def _streaks(seq):
    """Longest winning and losing runs over decided games, in play order."""
    best = {True: (0, None, None), False: (0, None, None)}
    cur, cur_n, cur_start = None, 0, None
    for _, won, night in sorted(seq):
        if won == cur:
            cur_n += 1
        else:
            cur, cur_n, cur_start = won, 1, night
        if cur_n > best[won][0]:
            best[won] = (cur_n, cur_start, night)
    return best


def _day_runs(nights: list[str]):
    """(longest run of consecutive nights, longest gap in days) with dates."""
    ds = sorted(date.fromisoformat(n) for n in set(nights))
    if not ds:
        return None, None
    run = best = 1
    best_span = (ds[0], ds[0])
    gap = (0, None, None)
    start = ds[0]
    for a, b in zip(ds, ds[1:]):
        d = (b - a).days
        if d == 1:
            run += 1
        else:
            run, start = 1, b
            if d - 1 > gap[0]:
                gap = (d - 1, a.isoformat(), b.isoformat())
        if run > best:
            best, best_span = run, (start, b)
    return ({"n": best, "from": best_span[0].isoformat(), "to": best_span[1].isoformat()},
            {"days": gap[0], "from": gap[1], "to": gap[2]} if gap[0] else None)


def year_stats(Y) -> dict:
    stats = {}
    P = Y["P"]

    def rows(fn, basis=None, need=0):
        out = []
        for pid, p in P.items():
            n = basis(p) if basis else p["games"]
            if n < max(need, 1):
                continue
            v = fn(p)
            if v is not None:
                out.append({"p": pid, "v": _r(v, 4), "n": int(n)})
        return out

    stats["games_all"] = make_stat(rows(lambda p: p["games"]), fmt="int", better="high",
                                   layer="activity", role="any")
    stats["hours_all"] = make_stat(rows(lambda p: p["hours"]), fmt="hours", better="high",
                                   layer="activity", role="any")
    stats["nights_all"] = make_stat(rows(lambda p: len(p["nights"])), fmt="int", better="high",
                                    layer="activity", role="any")
    stats["commanded"] = make_stat(rows(lambda p: p["cmd"], lambda p: p["even_games"]),
                                   fmt="int", better="high", layer="year", role="commander")
    stats["thugged"] = make_stat(rows(lambda p: p["thug"], lambda p: p["even_games"]),
                                 fmt="int", better="high", layer="year", role="thug")
    stats["wins"] = make_stat(rows(lambda p: p["w"], lambda p: p["w"] + p["l"]),
                              fmt="int", better="high", layer="year", role="any")
    for sid, w, l, role in (("win_pct", "w", "l", "any"), ("win_pct_cmd", "cw", "cl", "commander"),
                            ("win_pct_thug", "tw", "tl", "thug")):
        stats[sid] = make_stat(
            rows(lambda p, w=w, l=l: _div(p[w], p[w] + p[l]),
                 lambda p, w=w, l=l: p[w] + p[l], MIN_DECIDED),
            fmt="pct", better="high", layer="year", role=role,
            minimum={"basis": "decided", "n": MIN_DECIDED})
    ws, ls, runs, gaps = [], [], [], []
    for pid, p in P.items():
        st = _streaks(p["seq"])
        if st[True][0]:
            ws.append({"p": pid, "v": st[True][0], "n": p["w"] + p["l"],
                       "from": st[True][1], "to": st[True][2]})
        if st[False][0]:
            ls.append({"p": pid, "v": st[False][0], "n": p["w"] + p["l"],
                       "from": st[False][1], "to": st[False][2]})
        run, gap = _day_runs(list(p["nights"]))
        if run:
            runs.append({"p": pid, "v": run["n"], "n": len(p["nights"]),
                         "from": run["from"], "to": run["to"]})
        if gap and p["games"] >= MIN_GAMES:
            gaps.append({"p": pid, "v": gap["days"], "n": len(p["nights"]),
                         "from": gap["from"], "to": gap["to"]})
    stats["win_streak"] = make_stat(ws, fmt="int", better="high", layer="year", role="any")
    stats["loss_streak"] = make_stat(ls, fmt="int", better="low", layer="year", role="any")
    stats["night_streak"] = make_stat(runs, fmt="int", better="high", layer="activity", role="any")
    stats["longest_gap"] = make_stat(gaps, fmt="int", better=None, layer="activity", role="any",
                                     minimum={"basis": "games", "n": MIN_GAMES})
    return stats


def pair_boards(C: Corpus, Y) -> dict:
    out = {}

    def rec(pair, g, w, l):
        return {"p": list(pair), "g": g, "w": w, "l": l}

    duo = []
    for pair, (g, w, l) in Y["mates"].items():
        if g >= MIN_PAIR_GAMES and w + l >= MIN_PAIR_GAMES:
            duo.append(dict(rec(pair, g, w, l), v=_r(w / (w + l), 4), n=w + l))
    out["duo_win"] = make_stat(duo, fmt="pct", better="high", layer="year", role="any",
                               minimum={"basis": "decided_together", "n": MIN_PAIR_GAMES})
    out["duo_games"] = make_stat(
        [dict(rec(pair, g, w, l), v=g, n=g) for pair, (g, w, l) in Y["mates"].items()],
        fmt="int", better="high", layer="year", role="any")
    out["duo_games"]["rows"] = out["duo_games"]["rows"][:25]

    h2h = []
    for (a, b), (g, aw, bw) in Y["duel"].items():
        if aw + bw < 5:
            continue
        x, y, xw, yw = (a, b, aw, bw) if aw >= bw else (b, a, bw, aw)
        h2h.append({"p": [x, y], "g": g, "w": xw, "l": yw, "v": xw - yw, "n": xw + yw})
    out["cmd_h2h"] = make_stat(h2h, fmt="int", better="high", layer="year", role="commander",
                               minimum={"basis": "decided_duels", "n": 5})
    return out


def rivalry_boards(C: Corpus) -> tuple[dict, dict]:
    """Damage and kills between opponents in recorded even games."""
    dmg: Counter = Counter()
    kills: Counter = Counter()
    games: Counter = Counter()
    for g in C.recorded_even:
        side = {r["id"]: r["side"] for r in g["rows"] if r["perf"]}
        ids = sorted(side)
        for i, a in enumerate(ids):
            for b in ids[i + 1:]:
                if side[a] != side[b]:
                    games[(a, b)] += 1
        for (a, b), v in g["dmg"].items():
            if a in side and b in side and side[a] != side[b]:
                dmg[(a, b)] += v
        for (a, b), v in g["killm"].items():
            if a in side and b in side and side[a] != side[b]:
                kills[(a, b)] += v

    traded, lopsided = [], []
    for (a, b), n in games.items():
        ab, ba = dmg[(a, b)], dmg[(b, a)]
        kab, kba = kills[(a, b)], kills[(b, a)]
        traded.append({"p": [a, b], "v": _r(ab + ba, 0), "n": n, "ab": _r(ab, 0), "ba": _r(ba, 0),
                       "kab": kab, "kba": kba})
        if n >= MIN_PAIR_GAMES and kab + kba >= 20:
            x, y = (a, b) if kab >= kba else (b, a)
            hi, lo = max(kab, kba), min(kab, kba)
            lopsided.append({"p": [x, y], "v": hi - lo, "n": n, "kab": hi, "kba": lo,
                             "ab": _r(dmg[(x, y)], 0), "ba": _r(dmg[(y, x)], 0)})
    boards = {
        "frenemies": make_stat(traded, fmt="int", better="high", layer="recorded", role="any"),
        "lunch_money": make_stat(lopsided, fmt="int", better="high", layer="recorded", role="any",
                                 minimum={"basis": "games_against", "n": MIN_PAIR_GAMES}),
    }
    boards["frenemies"]["rows"] = boards["frenemies"]["rows"][:25]
    boards["lunch_money"]["rows"] = boards["lunch_money"]["rows"][:25]
    return boards, {"dmg": dmg, "kills": kills, "games": games}


# ----------------------------------------------------------------------
# Cuts: per ship, per faction, per weapon, per weapon pairing.
# ----------------------------------------------------------------------

def ship_cuts(C: Corpus) -> tuple[dict, dict]:
    S: dict[tuple[str, tuple], Counter] = defaultdict(Counter)   # (pid, fam) -> sums
    flown: dict[str, Counter] = defaultdict(Counter)             # pid -> fam -> sec (loadout)
    for g in C.recorded_even:
        for r in g["rows"]:
            if not r["perf"]:
                continue
            for fam, sec in r["ships"].items():
                flown[r["id"]][fam] += sec
            for fam, c in r["psc"].items():
                a = S[(r["id"], fam)]
                for k, v in c.items():
                    a[k] += v
                a["games"] += 1
    fams = defaultdict(list)
    for (pid, fam), a in S.items():
        if a["sec"] >= MIN_SHIP_SEC:
            fams[fam].append((pid, a))
    stats, labels = {}, {}
    for fam, plist in fams.items():
        if len(plist) < MIN_CUT_POOL:
            continue
        key, label = fam
        labels[key] = {"label": label, "pilots": len(plist),
                       "hours": _r(sum(a["sec"] for _, a in plist) / 3600.0, 1)}
        specs = (
            ("hours", "hours", "high", lambda a: a["sec"] / 3600.0, MIN_SHIP_SEC),
            ("dpm", "int", "high", lambda a: a["dealt"] / (a["sec"] / 60.0), MIN_SHIP_SEC),
            ("kd", "d2", "high", lambda a: a["kills"] / max(1, a["deaths"]), MIN_SHIP_KD_SEC),
            ("dph", "d1", "low", lambda a: a["deaths"] / (a["sec"] / 3600.0), MIN_SHIP_SEC),
        )
        for sid, fmt, better, fn, need in specs:
            # A kills-per-death row carries its two counts: with no deaths
            # the value is the kill count, and the page says so.
            both = (lambda a: {"k": int(a["kills"]), "d": int(a["deaths"])}) if sid == "kd" else (lambda a: {})
            skip = SHIP_DAMAGE_UNSEEN.get(key, frozenset()) if sid == "dpm" else frozenset()
            rows = [{"p": pid, "v": _r(fn(a), 4), "n": int(a["sec"]), **both(a)} for pid, a in plist
                    if a["sec"] >= need and pid not in skip and fn(a) is not None]
            if len(rows) < MIN_CUT_POOL:
                continue
            stats[f"ship:{key}:{sid}"] = make_stat(rows, fmt=fmt, better=better, layer="recorded", role="any",
                                                   minimum={"basis": "sec_in_ship", "n": need})
    return stats, {"labels": labels, "flown": flown, "sums": S}


# Tech-up boards, by faction: (stat id, steps that must all stand).
# A step with two buildings is timed to the later of the two.
TECH_STEPS = {
    "i": (("armory_avg", ("armory",)), ("relay_tech_avg", ("relay", "tech"))),
    "f": (("forge_dower_avg", ("forge", "dower")), ("overseer_avg", ("overseer",))),
    "e": (("arsenal_avg", ("arsenal",)), ("mega_avg", ("mega",)), ("hedoux_avg", ("hedoux",))),
}


def faction_cuts(C: Corpus, Y) -> dict:
    T: dict[tuple[str, str], Counter] = defaultdict(Counter)
    K: dict[tuple[str, str], Counter] = defaultdict(Counter)
    for g in C.recorded_even:
        mins = g["dur"] / 60.0
        for r in g["rows"]:
            f = g["faction"].get(r["side"])
            if not r["perf"] or f not in FACTION_NAMES:
                continue
            p = r["p"]
            if r["cmd"]:
                side = g["side"][r["side"]]
                a = K[(r["id"], f)]
                a["games"] += 1
                e = side.get("econ")
                if e:
                    a["res_games"] += 1
                    a["res_min"] += mins
                    a["scrap_income"] += e.get("scrap_income") or 0
                    if e.get("time_to_first_upgrade_sec") is not None:
                        a["upg_n"] += 1
                        a["upg_sum"] += e["time_to_first_upgrade_sec"]
                if side.get("builds"):
                    a["build_games"] += 1
                    tech = side.get("tech") or {}
                    for sid, steps in TECH_STEPS[f]:
                        if all(st in tech for st in steps):
                            a[f"{sid}_n"] += 1
                            a[f"{sid}_sum"] += max(tech[st] for st in steps)
                continue
            a = T[(r["id"], f)]
            a["games"] += 1
            a["net"] += (p.get("enemy_dealt") or 0) - (p.get("enemy_received") or 0)
            if g["flags"].get("has_bullet_hit_data", True):
                a["shots"] += p.get("shots_fired") or 0
                a["hits"] += p.get("shots_hit_est") or 0
            if g["winner"]:
                a["decided"] += 1
                a["wins"] += 1 if g["winner"] == r["side"] else 0
    stats = {}
    mn = {"basis": "games_on_faction", "n": MIN_FACTION_GAMES}
    for f in FACTION_NAMES:
        tl = [(pid, a) for (pid, ff), a in T.items() if ff == f and a["games"] >= MIN_FACTION_GAMES]
        if len(tl) >= MIN_CUT_POOL:
            for sid, fmt, fn in (
                ("net_pg", "int", lambda a: a["net"] / a["games"]),
                ("acc", "pct", lambda a: _div(a["hits"], a["shots"])),
                ("win", "pct", lambda a: _div(a["wins"], a["decided"]) if a["decided"] >= MIN_FACTION_GAMES else None),
                ("games", "int", lambda a: a["games"]),
            ):
                rows = [{"p": pid, "v": _r(fn(a), 4), "n": int(a["games"])} for pid, a in tl
                        if fn(a) is not None]
                stats[f"fac:{f}:{sid}"] = make_stat(rows, fmt=fmt, better="high", layer="recorded",
                                                    role="thug", minimum=mn)
        # Commander seat: wins and games come from the whole year (the
        # sheet records the commander's faction), the economy from recordings.
        yrows_g, yrows_w = [], []
        for pid, p in Y["P"].items():
            g_, w, l = p["fac"].get(f, [0, 0, 0])
            if g_ >= MIN_FACTION_GAMES:
                yrows_g.append({"p": pid, "v": g_, "n": g_})
                if w + l >= MIN_FACTION_GAMES:
                    yrows_w.append({"p": pid, "v": _r(w / (w + l), 4), "n": w + l, "w": w, "l": l})
        if len(yrows_g) >= MIN_CUT_POOL:
            stats[f"fcmd:{f}:games"] = make_stat(yrows_g, fmt="int", better="high", layer="year",
                                                 role="commander", minimum=mn)
        if len(yrows_w) >= MIN_CUT_POOL:
            stats[f"fcmd:{f}:win"] = make_stat(yrows_w, fmt="pct", better="high", layer="year",
                                               role="commander", minimum=mn)
        kl = [(pid, a) for (pid, ff), a in K.items() if ff == f and a["res_games"] >= 5]
        if len(kl) >= MIN_CUT_POOL:
            stats[f"fcmd:{f}:income_pm"] = make_stat(
                [{"p": pid, "v": _r(a["scrap_income"] / a["res_min"], 4), "n": int(a["res_games"])}
                 for pid, a in kl if a["res_min"]],
                fmt="d1", better="high", layer="recorded", role="commander",
                minimum={"basis": "res_games_on_faction", "n": 5})
            stats[f"fcmd:{f}:upg_avg"] = make_stat(
                [{"p": pid, "v": _r(a["upg_sum"] / a["upg_n"], 1), "n": int(a["upg_n"])}
                 for pid, a in kl if a["upg_n"] >= 5],
                fmt="sec", better="low", layer="recorded", role="commander",
                minimum={"basis": "res_games_on_faction", "n": 5})
        # Tech-up: the average time to each step over the games that got
        # there. `g` is the commander's games with build data on the
        # faction, so a row can say "9 of 20".
        for sid, _steps in TECH_STEPS[f]:
            rows = [{"p": pid, "v": _r(a[f"{sid}_sum"] / a[f"{sid}_n"], 1), "n": int(a[f"{sid}_n"]),
                     "g": int(a["build_games"])}
                    for (pid, ff), a in K.items() if ff == f and a[f"{sid}_n"] >= MIN_TECH_GAMES]
            if len(rows) >= MIN_CUT_POOL:
                stats[f"fcmd:{f}:{sid}"] = make_stat(rows, fmt="sec", better="low", layer="recorded", role="commander",
                                                     minimum={"basis": "tech_games", "n": MIN_TECH_GAMES})
    return stats


def can_pair(a: frozenset | None, b: frozenset | None, hull: frozenset | None) -> bool:
    """Whether a hull can carry two weapons at once: they mount on
    different hardpoint types (no ship holds two different weapons of one
    type) and the hull has both. Cannons, guns, rockets and mortars count;
    specials and hand weapons stay out."""
    for x in (a or ()):
        for y in (b or ()):
            if x != y and x in PAIR_SLOTS and y in PAIR_SLOTS and x in (hull or ()) and y in (hull or ()):
                return True
    return False


def weapon_cuts(C: Corpus) -> tuple[dict, dict]:
    W: dict[tuple[str, str], Counter] = defaultdict(Counter)
    total: Counter = Counter()
    total_dmg: Counter = Counter()
    # A combo is read off the raw recording, never off the game's totals:
    # both weapons doing damage from one ship in the same stretch
    # (scripts/wrapped_loadouts.py). A game counts when each did
    # COMBO_DAMAGE_FLOOR or more in those stretches.
    PR: dict[tuple[str, tuple], Counter] = defaultdict(Counter)
    PR_ships: dict[tuple[str, tuple], Counter] = defaultdict(Counter)
    family_key: dict[str, str] = {}
    for g in C.recorded_even:
        bh = g["flags"].get("has_bullet_hit_data", True)
        for r in g["rows"]:
            if not r["perf"]:
                continue
            for w, c in r["weapons"].items():
                a = W[(r["id"], w)]
                a["dealt"] += c.get("dealt") or 0
                a["games"] += 1 if (c.get("shots") or 0) > 0 else 0
                # Minutes in use come off the raw recording; damage in a
                # game with no such reading stays out of the rate.
                if w in r["wuse"]:
                    a["use_sec"] += r["wuse"][w]
                    a["use_dealt"] += c.get("dealt") or 0
                total_dmg[w] += c.get("dealt") or 0
                if bh:
                    a["shots"] += c.get("shots") or 0
                    a["hits"] += c.get("hits_est") or 0
                    total[w] += c.get("shots") or 0
            game: dict[tuple, list] = {}
            for fam, x, y, sec, dx, dy in r["combos"]:
                if not can_pair(C.weapon_slots.get(x), C.weapon_slots.get(y), C.ship_slots.get(fam[0])):
                    continue        # a shot still in the air after a ship change
                c = game.setdefault((x, y), [0.0, 0.0, 0.0, Counter()])
                c[0] += dx
                c[1] += dy
                c[2] += sec
                c[3][fam[1]] += sec
                family_key[fam[1]] = fam[0]
            for pair, (dx, dy, sec, fams) in game.items():
                if min(dx, dy) < COMBO_DAMAGE_FLOOR:
                    continue
                a = PR[(r["id"], pair)]
                a["games"] += 1
                a["dealt"] += dx + dy
                a["sec"] += sec
                PR_ships[(r["id"], pair)].update(fams)
    stats, meta = {}, {"weapons": {}, "pairs": {}}
    # A weapon's boards rank the players who fired it in WEAPON_MIN_GAMES
    # games or more. The hit rate also needs enough counted shots (hits are
    # only complete from 17 October), the damage rate an hour in use.
    by_w = defaultdict(list)
    for (pid, w), a in W.items():
        if a["games"] >= WEAPON_MIN_GAMES:
            by_w[w].append((pid, a))
    for w, regulars in by_w.items():
        floor = int(max(WEAPON_FLOOR_MIN, min(WEAPON_FLOOR_MAX, WEAPON_FLOOR_SHARE * total[w])))
        shooters = [(pid, a) for pid, a in regulars if a["shots"] >= floor]
        users = [(pid, a) for pid, a in regulars if a["use_sec"] >= WEAPON_USE_MIN_SEC]
        made = False
        if len(shooters) >= MIN_CUT_POOL and w not in getattr(C, "soft_accuracy", ()):     # older hits partly filled in: no fair ranking
            stats[f"wpn:{w}:acc"] = make_stat(
                [{"p": pid, "v": _r(_div(a["hits"], a["shots"]), 4), "n": int(a["games"])} for pid, a in shooters],
                fmt="pct", better="high", layer="recorded", role="any",
                minimum={"basis": "games_with_weapon", "n": WEAPON_MIN_GAMES, "shots": floor})
            made = True
        # Damage per minute the weapon was in use (first shot to last, per
        # stay in a ship). A total rewards games played; this does not.
        if total_dmg[w] > 0 and len(users) >= MIN_CUT_POOL:     # EMP and the like: no damage to rank
            stats[f"wpn:{w}:dpm"] = make_stat(
                [{"p": pid, "v": _r(a["use_dealt"] / (a["use_sec"] / 60.0), 1), "n": int(a["games"])}
                 for pid, a in users],
                fmt="int", better="high", layer="recorded", role="any",
                minimum={"basis": "games_with_weapon", "n": WEAPON_MIN_GAMES, "sec": WEAPON_USE_MIN_SEC})
            made = True
        if made:
            meta["weapons"][w] = {"users": len(regulars), "shots": int(total[w]),
                                  "dealt": _r(total_dmg[w], 0), "floor": floor,
                                  **({"crate": C.weapon_crates[w]} if w in C.weapon_crates else {}),
                                  "acc": _r(_div(sum(a["hits"] for _, a in regulars),
                                                 sum(a["shots"] for _, a in regulars)), 4)}
    by_p, every = defaultdict(list), defaultdict(list)
    for (pid, pair), a in PR.items():
        a["ship"] = PR_ships[(pid, pair)].most_common(1)[0][0]
        every[pair].append((pid, a))
        if a["games"] >= MIN_LOADOUT_GAMES:
            by_p[pair].append((pid, a))
    ranked = sorted(((len(v), sum(a["games"] for _, a in every[pair]), pair) for pair, v in by_p.items()
                     if len(v) >= MIN_LOADOUT_POOL), reverse=True)
    keep = {pair for _, _, pair in ranked[:TOP_PAIRINGS]}
    for pair in sorted(keep):
        plist = by_p[pair]
        key = " + ".join(pair)
        hulls: Counter = Counter()
        for pid, _ in every[pair]:
            hulls.update(PR_ships[(pid, pair)])
        # games and players count everyone who ran it; users is the board's pool.
        hull = hulls.most_common(1)[0][0]
        # A hull's own two weapons: the combo every player on that faction
        # starts a game with, so it leads on games played without being a choice.
        stock = any(set(pair) <= own for own in C.ship_stock.get(family_key.get(hull), ()))
        meta["pairs"][key] = {"users": len(plist), "players": len(every[pair]),
                              "games": sum(a["games"] for _, a in every[pair]),
                              "ship": hull, **({"stock": True} if stock else {}),
                              "minutes": _r(sum(a["sec"] for _, a in every[pair]) / 60, 0)}
        mn = {"basis": "games_with_both", "n": MIN_LOADOUT_GAMES}
        stats[f"pair:{key}:dmg_pg"] = make_stat(
            [{"p": pid, "v": _r(a["dealt"] / a["games"], 1), "n": int(a["games"])} for pid, a in plist],
            fmt="int", better="high", layer="recorded", role="any", minimum=mn)
        stats[f"pair:{key}:games"] = make_stat(
            [{"p": pid, "v": int(a["games"]), "n": int(a["games"])} for pid, a in plist],
            fmt="int", better="high", layer="recorded", role="any", minimum=mn)
    return stats, {"meta": meta, "W": W, "PR": PR}


# ----------------------------------------------------------------------
# Openers, awards, single-game records, counters.
# ----------------------------------------------------------------------

# What a build is, for reading an opener. Factions name the same job
# differently; a commander who plays all three should not look like
# three different players.
OPENER_ROLES = {
    "Constructor": "Constructor", "Builder": "Constructor", "Creator": "Constructor",
    "Turret": "Turret", "Guardian": "Turret", "Xyr Guard": "Turret",
    "Empty Scout": "Scout", "Empty Xypos": "Scout", "Scout": "Scout", "Xypos": "Scout",
}
OPENER_SKIP = {"Service Pod"}     # built on request all game; says nothing about the plan
OPENER_FOLLOW_UPS = 2


def opener_signature(seq: list[str]) -> tuple[int, tuple[str, ...]] | None:
    """(scavs built before anything else, the next two builds). Service
    pods are skipped. None when the game ended before the opener did."""
    lead, rest = 0, []
    for name in seq:
        if name in OPENER_SKIP:
            continue
        if name == "Scav" and not rest:
            lead += 1
        elif name != "Scav":
            rest.append(OPENER_ROLES.get(name, name))
            if len(rest) == OPENER_FOLLOW_UPS:
                return lead, tuple(rest)
    return None


def opener_text(sig) -> str:
    lead, rest = sig
    return f"{lead} scavs, then {', '.join(rest)}"


def opening_book(C: Corpus, A) -> tuple[dict, dict]:
    books: dict[str, Counter] = defaultdict(Counter)
    leads: dict[str, list[int]] = defaultdict(list)
    for g in C.recorded_even:
        for r in g["rows"]:
            if r["perf"] and r["cmd"]:
                sig = opener_signature(g["side"][r["side"]].get("opener") or [])
                if sig:
                    books[r["id"]][sig] += 1
                    leads[r["id"]].append(sig[0])
    lead_rows, playbook = [], {}
    for pid, c in books.items():
        n = sum(c.values())
        top, k = c.most_common(1)[0]
        playbook[pid] = {"games": n, "opener": opener_text(top), "used": k, "distinct": len(c),
                         "lead_scavs": _r(sum(leads[pid]) / n, 2),
                         "lead_min": min(leads[pid]), "lead_max": max(leads[pid])}
        if n >= MIN_DATA_GAMES and A.get((pid, "c"), {}).get("games", 0) >= MIN_CMD_GAMES:
            lead_rows.append({"p": pid, "v": playbook[pid]["lead_scavs"], "n": n})
    mn = {"basis": "build_games", "n": MIN_DATA_GAMES}
    # Nearly every commander opens the same way (scavs, a constructor, an
    # upgrade), so the boards rank the amounts, not the order.
    return {
        "lead_scavs:c": make_stat(lead_rows, fmt="d1", better=None, layer="recorded",
                                  role="commander", minimum=mn),
    }, playbook


MIN_CRATE_PICKUPS = 40    # pickups of one crate type all year, for its board


def crate_slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")


def crate_cuts(C: Corpus) -> tuple[dict, list[dict], dict]:
    """Who picked up the most of each powerup crate. Totals, not rates:
    a crate type turns up a handful of times a night. Also returns each
    crate's model, by crate name."""
    by: dict[str, Counter] = defaultdict(Counter)
    odfs: dict[str, Counter] = defaultdict(Counter)
    games: Counter = Counter()
    for g in C.recorded_even:
        if not g["flags"].get("has_pickup_data"):
            continue
        for name, c in (g.get("crate_odfs") or {}).items():
            odfs[name].update(c)
        for r in g["rows"]:
            if not r["perf"]:
                continue
            games[r["id"]] += 1
            for name, n in (g["crates"].get(r["id"]) or {}).items():
                by[name][r["id"]] += n
    # Each crate's model, for a card's drawing: the one most of its pickups used.
    models_by_name = {}
    for name in sorted(odfs):
        votes = Counter()
        for odf, n in odfs[name].items():
            if C.crate_by_odf.get(odf):
                votes[C.crate_by_odf[odf]] += n
        if votes:
            models_by_name[name] = sorted(votes.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
    stats, meta = {}, []
    for name, c in by.items():
        total = sum(c.values())
        if total < MIN_CRATE_PICKUPS or len(c) < MIN_CUT_POOL:
            continue
        slug = crate_slug(name)
        st = make_stat([{"p": pid, "v": n, "n": games[pid]} for pid, n in c.items()],
                       fmt="int", better="high", layer="recorded", role="any")
        stats[f"crate:{slug}:n"] = st
        top = st["rows"][0]
        meta.append({"key": slug, "name": name, "total": total, "pickers": len(c),
                     **({"model": models_by_name[name]} if name in models_by_name else {}),
                     "leader": top["p"], "leader_n": top["v"],
                     # How many players share that count: the card says so instead of naming one.
                     "leader_tied": sum(1 for r in st["rows"] if r["v"] == top["v"])})
    meta.sort(key=lambda m: (-m["total"], m["name"]))
    return stats, meta, models_by_name


def awards(C: Corpus) -> tuple[dict, dict]:
    won: dict[str, Counter] = defaultdict(Counter)
    offered: Counter = Counter()
    present: dict[str, int] = Counter()
    for g in C.recorded_even:
        for r in g["rows"]:
            if r["perf"]:
                present[r["id"]] += 1
        for cat, pid, _ in g["cards"]:
            won[cat][pid] += 1
            offered[cat] += 1
    stats = {}
    for cat, c in won.items():
        stats[f"award:{cat}"] = make_stat(
            [{"p": pid, "v": n, "n": present.get(pid, 0),
              "share": _r(_div(n, present.get(pid, 0)), 4)} for pid, n in c.items()],
            fmt="int", better="high", layer="recorded", role="any")
    return stats, {"offered": dict(offered)}


def records(C: Corpus, Y) -> list[dict]:
    out = []

    def add(rid, value, fmt, g, pid=None, **extra):
        rec = {"id": rid, "v": _r(value, 4), "fmt": fmt, "game": g.get("id") or g.get("game"),
               "night": g["night"], "map": g["map"], "src": g.get("src", "rec")}
        if pid:
            rec["p"] = pid
        rec.update(extra)
        out.append(rec)

    if Y["longest"]:
        add("longest_game", Y["longest"]["dur"], "hms", Y["longest"])
    if Y["shortest"]:
        add("shortest_game", Y["shortest"]["dur"], "hms", Y["shortest"])

    best: dict[str, tuple] = {}

    def keep(rid, value, fmt, g, pid, lower=False, **extra):
        if value is None:
            return
        cur = best.get(rid)
        if cur is None or (value < cur[0] if lower else value > cur[0]):
            best[rid] = (value, fmt, g, pid, extra)

    for g in C.recorded_even:
        fl = g["flags"]
        snipes = Counter(s for s, _ in g["snipes"])
        for pid, n in snipes.items():
            keep("most_snipes", n, "int", g, pid)
        for r in g["rows"]:
            if not r["perf"]:
                continue
            p, pid = r["p"], r["id"]
            keep("most_kills", r["kills"], "int", g, pid, deaths=r["deaths"])
            keep("most_pvp_kills", p.get("pvp_kills"), "int", g, pid)
            keep("most_damage", p.get("enemy_dealt"), "int", g, pid)
            keep("most_pvp_damage", p.get("enemy_pvp_dealt"), "int", g, pid)
            keep("most_deaths", r["deaths"], "int", g, pid, kills=r["kills"])
            net = (p.get("enemy_dealt") or 0) - (p.get("enemy_received") or 0)
            keep("worst_net", net, "int", g, pid, lower=True)
            keep("best_net", net, "int", g, pid)
            if fl.get("has_bullet_hit_data", True) and (p.get("shots_fired") or 0) >= MIN_ACC_SHOTS:
                acc = p["shots_hit_est"] / p["shots_fired"] if p.get("shots_hit_est") is not None else None
                keep("best_accuracy", acc, "pct", g, pid, shots=p.get("shots_fired"))
                keep("worst_accuracy", acc, "pct", g, pid, lower=True, shots=p.get("shots_fired"))
            keep("most_shots", p.get("shots_fired"), "int", g, pid)
            if fl.get("has_pickup_data"):
                keep("most_pickups", g["pods"].get(pid) or None, "int", g, pid)
            if r.get("steals"):
                keep("most_steals", r["steals"], "int", g, pid)
            if r["cmd"]:
                side = g["side"][r["side"]]
                e, b = side.get("econ") or {}, side.get("builds") or {}
                keep("fastest_upgrade", e.get("time_to_first_upgrade_sec"), "sec", g, pid, lower=True)
                keep("slowest_upgrade", e.get("time_to_first_upgrade_sec"), "sec", g, pid)
                keep("most_income", e.get("scrap_income"), "int", g, pid)
                keep("most_ships_built", b.get("ships_built"), "int", g, pid)
                keep("most_scavs_built", b.get("scavs_built"), "int", g, pid)
                keep("most_cancels", b.get("units_cancelled"), "int", g, pid)
    for rid, (value, fmt, g, pid, extra) in best.items():
        add(rid, value, fmt, g, pid, dur=g["dur"], **extra)
    return out


def counters(C: Corpus, Y) -> dict:
    c = Counter()
    for g in C.recorded:
        c["snipes"] += len(g["snipes"])
        for s in (1, 2):
            side = g["side"][s]
            c["ships_built"] += (side.get("builds") or {}).get("ships_built") or 0
            c["units_built"] += (side.get("builds") or {}).get("units_built") or 0
            c["scrap"] += (side.get("econ") or {}).get("scrap_income") or 0
        for r in g["rows"]:
            if r["campod"]:
                continue
            c["kills"] += r["kills"]
            c["player_kills"] += r["p"].get("pvp_kills") or 0
            c["deaths"] += r["deaths"]
            c["shots"] += r["p"].get("shots_fired") or 0
            c["km"] += ((r["metrics"] or {}).get("path_length") or 0) / 1000.0
            c["foot_sec"] += (r["metrics"] or {}).get("pilot_sec") or 0
            c["steals"] += r.get("steals") or 0
            c["pickups"] += g["pods"].get(r["id"]) or 0
            c["crates"] += sum((g["crates"].get(r["id"]) or {}).values())
    ids = {r["id"] for g in C.games for r in g["rows"] if not r["campod"]}
    year = str(C.year)
    new = sorted(pid for pid in ids if C.first_seen.get(pid, "")[:4] == year)
    busiest = max(Y["nights"].items(), key=lambda kv: (kv[1], kv[0])) if Y["nights"] else None
    months = Counter()
    month_hours = Counter()
    for night, n in Y["nights"].items():
        months[night[:7]] += n
        month_hours[night[:7]] += Y["night_hours"][night]
    # Stretches with nothing recorded. A quiet month on the calendar is
    # usually one of these (the recorder was not running), not a quiet month.
    days = sorted({g["start"].date() for g in C.recorded})
    gaps = [{"from": a.isoformat(), "to": b.isoformat(), "days": (b - a).days}
            for a, b in zip(days, days[1:]) if (b - a).days >= MIN_GAP_DAYS]
    recording = None
    if days:
        last_game = date.fromisoformat(max(g["night"] for g in C.games))

        def covered(d):
            return days[0] <= d <= days[-1] and not any(
                date.fromisoformat(x["from"]) < d < date.fromisoformat(x["to"]) for x in gaps)

        # A month is dark when the recorder covered less than half of it.
        dark = []
        for m in range(1, 13):
            n = monthrange(C.year, m)[1]
            on = sum(1 for i in range(n) if covered(date(C.year, m, 1) + timedelta(days=i)))
            if on * 2 < n and date(C.year, m, 1) <= last_game:
                dark.append(f"{C.year}-{m:02d}")
        recording = {"first": days[0].isoformat(), "last": days[-1].isoformat(), "gaps": gaps,
                     "dark_months": dark,
                     "began_late": (days[0] - date(C.year, 1, 1)).days >= MIN_GAP_DAYS,
                     "ended_early": (last_game - days[-1]).days >= MIN_GAP_DAYS}
    # The Last Word: how many 3v3s and up ended on a Recycler or Factory
    # kill. The rest ended on a forfeit, or the host left first.
    fed = [g for g in C.recorded_even if g["has_kills"]]
    ended = [g["ender"] for g in fed if g["ender"]]
    last_word = {"games": len(fed), "ended": len(ended),
                 "by_players": sum(1 for e in ended if e["p"]),
                 "recycler": sum(1 for e in ended if e["role"] == "recycler"),
                 "factory": sum(1 for e in ended if e["role"] == "factory")}
    return {
        "recording": recording, "last_word": last_word,
        "games": len(C.games), "hours": _r(sum(g["dur"] for g in C.games) / 3600.0, 1),
        "recorded_games": len(C.recorded), "sheet_games": len(C.games) - len(C.recorded),
        "even_games": len(C.even), "recorded_even_games": len(C.recorded_even),
        "players": len(ids), "new_players": new, "returning_players": len(ids) - len(new),
        "nights": len(Y["nights"]),
        "busiest_night": {"night": busiest[0], "games": busiest[1]} if busiest else None,
        "months": {k: {"games": months[k], "hours": _r(month_hours[k], 1)} for k in sorted(months)},
        "formats": dict(Y["fmts"]),
        "kills": int(c["kills"]), "player_kills": int(c["player_kills"]), "deaths": int(c["deaths"]),
        "shots": int(c["shots"]), "snipes": int(c["snipes"]), "pickups": int(c["pickups"]), "crates": int(c["crates"]),
        "steals": int(c["steals"]), "ships_built": int(c["ships_built"]),
        "units_built": int(c["units_built"]), "scrap": int(c["scrap"]),
        "km": _r(c["km"], 0), "foot_hours": _r(c["foot_sec"] / 3600.0, 1),
    }


# ----------------------------------------------------------------------
# Ratings. Read, never recomputed.
# ----------------------------------------------------------------------

def _band_label(rating: float) -> str:
    return vtsr_bands.band_label(vtsr_bands.band_for(rating))


def ratings(C: Corpus) -> dict:
    year = str(C.year)
    out = {"vsr_c": {}, "vsr_t": {}, "season": None}

    cur = json.load(open(PROCESSED / "elo_commander_current.json", encoding="utf-8"))
    hist = json.load(open(PROCESSED / "elo_commander_history.json", encoding="utf-8"))
    ladder = sorted((r for r in cur["ratings"] if r.get("leaderboard_eligible")),
                    key=lambda r: -r["vtsr_c"])
    place = {canon_id(r["steam64"], r["name"]): i + 1 for i, r in enumerate(ladder)}
    journey: dict[str, dict] = {}
    for d in hist["duels"]:
        if (d.get("date") or "")[:4] != year:
            continue
        for side in ("1", "2"):
            c = d["commanders"][side]
            pid = canon_id(c.get("steam64"), c.get("name"))
            j = journey.setdefault(pid, {"start": c["before"], "peak": c["after"], "low": c["after"],
                                         "end": c["after"], "duels": 0, "w": 0, "l": 0})
            j["peak"] = max(j["peak"], c["after"])
            j["low"] = min(j["low"], c["after"])
            j["end"] = c["after"]
            j["duels"] += 1
            if c.get("score") == 1.0:
                j["w"] += 1
            elif c.get("score") == 0.0:
                j["l"] += 1
    for r in cur["ratings"]:
        pid = canon_id(r["steam64"], r["name"])
        j = journey.get(pid)
        if not j:
            continue
        out["vsr_c"][pid] = {
            "rating": _r(r["vtsr_c"], 0), "place": place.get(pid), "ladder": len(ladder),
            "eligible": bool(r.get("leaderboard_eligible")),
            "start": _r(j["start"], 0), "peak": _r(j["peak"], 0), "low": _r(j["low"], 0),
            "end": _r(j["end"], 0), "duels": j["duels"], "w": j["w"], "l": j["l"],
        }

    cur_t = json.load(open(PROCESSED / "elo_current.json", encoding="utf-8"))
    hist_t = json.load(open(PROCESSED / "elo_history.json", encoding="utf-8"))
    ladder_t = sorted((r for r in cur_t["ratings"] if r.get("leaderboard_eligible")),
                      key=lambda r: (-r.get("band_index", 0), -r["vtsr"]))
    place_t = {canon_id(r["steam64"], r["name"]): i + 1 for i, r in enumerate(ladder_t)}
    jt: dict[str, dict] = {}
    for h in hist_t["history"]:
        if h.get("match_excluded") or (h.get("match_date") or "")[:4] != year:
            continue
        for dl in h.get("deltas") or []:
            pid = canon_id(dl.get("steam64"), dl.get("name"))
            j = jt.setdefault(pid, {"start": dl["before"], "peak": dl["after"], "low": dl["after"], "games": 0})
            j["peak"] = max(j["peak"], dl["after"])
            j["low"] = min(j["low"], dl["after"])
            j["games"] += 1
    # VSR-T is never shown as a number: bands and ladder places only.
    for r in cur_t["ratings"]:
        pid = canon_id(r["steam64"], r["name"])
        j = jt.get(pid)
        if not j:
            continue
        out["vsr_t"][pid] = {
            "band": r.get("band_label"), "band_index": r.get("band_index"),
            "place": place_t.get(pid), "ladder": len(ladder_t),
            "eligible": bool(r.get("leaderboard_eligible")),
            "start_band": _band_label(j["start"]), "peak_band": _band_label(j["peak"]),
            "low_band": _band_label(j["low"]), "games": j["games"],
        }
    out["vsr_t_order"] = [canon_id(r["steam64"], r["name"]) for r in ladder_t]
    out["vsr_c_order"] = [canon_id(r["steam64"], r["name"]) for r in ladder]

    seasons = json.load(open(PROCESSED / "elo_seasons.json", encoding="utf-8"))
    for s in seasons.get("seasons") or []:
        if not s.get("id", "").startswith(year) or s.get("number") is None:
            continue
        c_rows = [r for r in (s.get("vsr_c") or {}).get("rows") or [] if r.get("placed")]
        t_rows = [r for r in (s.get("vsr_t") or {}).get("rows") or [] if r.get("placed")]
        out["season"] = {
            "id": s["id"], "name": s.get("name"), "label": s.get("label"), "open": bool(s.get("open")),
            "vsr_c": [{"p": canon_id(r.get("steam64"), r.get("name")), "rating": _r(r["rating"], 0),
                       "w": (r.get("record") or {}).get("w"), "l": (r.get("record") or {}).get("l")}
                      for r in sorted(c_rows, key=lambda r: -r["rating"])],
            "vsr_t": [{"p": canon_id(r.get("steam64"), r.get("name")), "band": r.get("band_label")}
                      for r in sorted(t_rows, key=lambda r: (-(r.get("band_index") or 0), -r["rating"]))],
        }
    return out


def perf_axes(C: Corpus) -> tuple[dict, dict]:
    """Mean lobby z per descriptive axis, per player and role. Display
    only, as on the profile pages."""
    S: dict[tuple[str, str], dict] = defaultdict(lambda: defaultdict(lambda: [0.0, 0]))
    for g in C.recorded_even:
        for r in g["rows"]:
            if not r["perf"] or not r.get("axes"):
                continue
            key = (r["id"], "c" if r["cmd"] else "t")
            for ax, v in r["axes"].items():
                if v and v.get("z") is not None:
                    s = S[key][ax]
                    s[0] += v["z"]
                    s[1] += 1
    per = {}
    pool: dict[tuple[str, str], list[float]] = defaultdict(list)
    for (pid, role), axes in S.items():
        vals = {ax: _r(s[0] / s[1], 3) for ax, s in axes.items() if s[1] >= MIN_GAMES}
        if vals:
            per[(pid, role)] = vals
            for ax, v in vals.items():
                pool[(role, ax)].append(v)
    med = {f"{role}:{ax}": _r(median(v), 3) for (role, ax), v in pool.items()}
    return per, med


# ----------------------------------------------------------------------
# Per-player detail that is not a ranking.
# ----------------------------------------------------------------------

def player_details(C: Corpus) -> dict:
    """Who did what to whom, per player, over recorded even games."""
    D = defaultdict(lambda: {
        "snipe_victims": Counter(), "sniped_by": Counter(), "ff_victims": Counter(),
        "crates": Counter(), "awards": Counter(), "starts": [],
        "upg": [], "kills_best": None,
    })
    for g in C.recorded_even:
        side = {r["id"]: r["side"] for r in g["rows"] if r["perf"]}
        for s_, v in g["snipes"]:
            if s_ in side and v:
                D[s_]["snipe_victims"][v] += 1
                D[v]["sniped_by"][s_] += 1
        for (a, b), v in g["dmg"].items():
            if a in side and b in side and a != b and side[a] == side[b] and v:
                D[a]["ff_victims"][b] += v
        for pid, crates in g["crates"].items():
            if pid in side:
                D[pid]["crates"].update(crates)
        for cat, pid, _ in g["cards"]:
            if pid in side:
                D[pid]["awards"][cat] += 1
        for r in g["rows"]:
            if not r["perf"]:
                continue
            d = D[r["id"]]
            if d["kills_best"] is None or r["kills"] > d["kills_best"]["v"]:
                d["kills_best"] = {"v": r["kills"], "game": g["id"], "map": g["map"], "night": g["night"]}
            if r["cmd"]:
                t = (g["side"][r["side"]].get("econ") or {}).get("time_to_first_upgrade_sec")
                if t is not None:
                    d["upg"].append((t, g["id"], g["map"], g["night"]))
    return D
