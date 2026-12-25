#!/usr/bin/env python3
"""VSR Wrapped: build the year-in-review JSON.

    python scripts/build_wrapped.py --year 2026
    python scripts/build_wrapped.py --year 2026 --all
    python scripts/build_wrapped.py --year 2026 --review review.txt --player <steam64>

Reads data/processed (match JSON, the community sheet games, the rating
files) and writes data/processed/wrapped/<year>/:

    community.json        every stat with its ranked rows, the board
                          list, pair boards, records, maps, factions,
                          gear, awards and final ratings
    players/<key>.json    one player's year: places on every stat, the
                          people around them, ships, weapons, ratings
    index.json            who has a Wrapped, for the picker and links

The browser renders these files and computes nothing. `--review` also
writes the same numbers as plain-text tables for a read-through. `--all`
also refreshes the terrain plates (wrapped_terrain.py) and the link
pages (generate_wrapped_pages.py).

scripts/process_stats.py calls run() after its own page stubs, so the
year in progress follows every publish. A year stays open through 7
January of the next (late uploads of December games still count), then
only a run by hand with --year changes it. The pipeline never deletes a
Wrapped file: the publishing workflow may add and change files only.

Match sets (see wrapped_corpus): general activity counts every recorded
match and every sheet game; every ranking uses exactly even 3v3, 4v4
and 5v5 games; combat, movement and economy need a recording.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from statistics import median

sys.path.insert(0, str(Path(__file__).resolve().parent))

import wrapped_corpus
import wrapped_stats as ws
from wrapped_corpus import FACTION_NAMES, PROCESSED

# Bump when the shape or meaning of the wrapped JSON changes.
WRAPPED_SCHEMA_VERSION = 10

# The match awards, in the order the match page shows them.
AWARD_LABELS = {
    "the_bully": "The Bully", "the_grim_reaper": "The Grim Reaper",
    "bullet_sponge": "Bullet Sponge", "the_hustler": "The Hustler",
    "sharpshooter": "Sharpshooter", "gunner": "Gunner", "puppeteer": "Puppeteer",
    "frenemies": "Frenemies", "roadrunner": "Roadrunner", "crate_pod_goblin": "Pod Goblin",
    "chris_kyle": "Chris Kyle", "the_locksmith": "The Locksmith", "the_tycoon": "Elon Musk",
    "loose_collector": "Loose Collector", "war_machine": "Conveyor Belt",
    "first_upgrade": "First Upgrade",
}

# Boards: (chapter, id, stat, end, label, question).
# `end` says which end of the stat's high-to-low rows is the headline:
# "top" reads from the highest value, "bottom" from the lowest.
BOARDS = (
    # -- leaderboards
    ("leaders", "veteran", "games_all", "top", "The Veteran", "Who played the most?"),
    ("leaders", "clocked_in", "hours_all", "top", "Clocked In", "Who played the most hours?"),
    ("leaders", "bully", "pvp_dmg_pg:t", "top", "The Bully", "Who does the most damage to players per match?"),
    ("leaders", "net_worth", "net_pg:t", "top", "Net Worth", "Who gives far more than they take?"),
    ("leaders", "grim_reaper", "kills_pg:t", "top", "The Grim Reaper", "Who kills the most per match, players and AI together?"),
    ("leaders", "grim_reaper_total", "kills_total", "top", "The Grim Reaper, all year", "Who topped the kill feed?"),
    ("leaders", "reaper_players", "pkills_pg:t", "top", "The Grim Reaper, players only", "Who kills the most players per match?"),
    ("leaders", "reaper_players_total", "pvp_kills_total", "top", "The Grim Reaper, players only, all year", "Who killed the most players?"),
    ("leaders", "reaper_ai", "aikills_pg:t", "top", "The Grim Reaper, AI only", "Who kills the most AI units and buildings per match?"),
    ("leaders", "hustler", "kd_pvp:t", "top", "The Hustler", "Who wins their trades?"),
    ("leaders", "sharpshooter", "acc:t", "top", "Sharpshooter", "Who is the best shot?"),
    ("leaders", "gunner", "shots_pm:t", "top", "Gunner", "Who fires the most shots per minute?"),
    ("leaders", "gunner_match", "shots_pg:t", "top", "Gunner, per match", "Who fires the most shots per match?"),
    ("leaders", "gunner_total", "shots_total", "top", "Gunner, all year", "Who fired the most shots?"),
    ("leaders", "pool_hitter", "extractors_pg:t", "top", "Pool Hitter", "Who destroys the most enemy extractors per match?"),
    ("leaders", "pool_hitter_dmg", "ext_dmg_pg:t", "top", "Pool Hitter, by damage", "Who does the most damage to enemy extractors per match?"),
    ("leaders", "base_hitter", "base_dmg_pg:t", "top", "Base Hitter", "Who does the most damage per match to enemy buildings in the base?"),
    ("leaders", "closer", "closer_pg", "top", "The Closer", "Who lands the last hit on the most shared kills per match?"),
    ("leaders", "closer_total", "closer_total", "top", "The Closer, all year", "Who finished the most kills somebody else started?"),
    ("leaders", "last_word", "enders_pg", "top", "The Last Word", "Who most often lands the kill that ends the game?"),
    ("leaders", "last_word_total", "enders_total", "top", "The Last Word, all year", "Who landed the most game-ending kills?"),
    ("leaders", "first_blood", "first_bloods_pg", "top", "First Blood", "Who most often draws first blood?"),
    ("leaders", "first_blood_total", "first_bloods_total", "top", "First Blood, all year", "Who drew first blood the most?"),
    ("leaders", "tardigrade", "min_per_death:t", "top", "The Tardigrade", "Who refuses to die?"),
    ("leaders", "movemint", "activity:t", "top", "Movemint", "Who is the most mobile in an average game?"),
    ("leaders", "movemint_dist", "path_pm:t", "top", "Movemint, by distance", "Who covers the most ground per minute?"),
    ("leaders", "movemint_total", "km_total", "top", "Movemint, all year", "Who drove the furthest?"),
    ("leaders", "locksmith", "lock_pct:t", "top", "The Locksmith", "Who lives on the target key?"),
    ("leaders", "pod_goblin", "pods_pg", "top", "Pod Goblin", "Who grabs the most service pods per match?"),
    ("leaders", "pod_goblin_total", "pods_total", "top", "Pod Goblin, all year", "Who grabbed the most service pods?"),
    ("leaders", "crate_expectations", "crates_pg", "top", "Crate Expectations", "Who picks up the most powerup crates per match?"),
    ("leaders", "crate_expectations_total", "crates_total", "top", "Crate Expectations, all year", "Who picked up the most powerup crates?"),
    ("leaders", "pod_denier", "pods_denied_pg", "top", "If I Can't Have It", "Who shoots the most pods per match so nobody gets them?"),
    ("leaders", "pod_denier_total", "pods_denied_total", "top", "If I Can't Have It, all year", "Who shot the most pods?"),
    ("leaders", "winners_circle", "win_pct", "top", "Winner's Circle", "Who won the most often?"),
    ("leaders", "most_wins", "wins", "top", "Most Wins", "Who won the most games?"),
    ("leaders", "anchor", "win_pct_thug", "top", "The Anchor", "Which thug wins the most?"),
    ("leaders", "streak_king", "win_streak", "top", "Streak King", "Who had the longest winning run?"),
    ("leaders", "iron_man", "night_streak", "top", "Iron Man", "Who played the most nights in a row?"),
    # -- loserboards
    ("losers", "stormtrooper", "acc:t", "bottom", "Stormtrooper", "Who shot the most sky?"),
    ("losers", "in_the_red", "net_pg:t", "bottom", "In the Red", "Who takes nearly as much as they give?"),
    ("losers", "free_kill", "kd_pvp:t", "bottom", "Free Kill", "Who loses their trades?"),
    ("losers", "bullet_sponge", "taken_pg:t", "top", "Bullet Sponge", "Who soaked up the most damage?"),
    ("losers", "loose_donators", "deaths_pg:t", "top", "Top Loose Donators", "Who blew up the most?"),
    ("losers", "friendly_fire", "ff_pg:t", "top", "Friendly Fire", "Who shot their own team the most?"),
    ("losers", "own_goal", "self_dmg_pg:t", "top", "Own Goal", "Who hurts themselves the most per match?"),
    ("losers", "own_goal_kills", "self_kills_pg", "top", "Own Goal, by self kills", "Who kills themselves most often?"),
    ("losers", "own_goal_total", "self_kills_total", "top", "Own Goal, all year", "Who killed themselves the most?"),
    ("losers", "sitting_duck", "sniped_pg", "top", "Sitting Duck", "Who gets sniped the most per match?"),
    ("losers", "sitting_duck_hour", "sniped_ph", "top", "Sitting Duck, per hour", "Who gets sniped most often?"),
    ("losers", "sitting_duck_total", "sniped_total", "top", "Sitting Duck, all year", "Who got sniped the most?"),
    ("losers", "fumes", "lowhp_pct:t", "top", "Running on Fumes", "Who is always one hit from death?"),
    ("losers", "click_click", "ammo_out_pg:t", "top", "Click Click", "Who keeps running dry?"),
    ("losers", "parked", "activity:t", "bottom", "Parked", "Who moved the least?"),
    ("losers", "homebody", "home_pct:t", "top", "Homebody", "Which thug never leaves base?"),
    ("losers", "cold_spell", "loss_streak", "top", "Cold Spell", "Who had the longest losing run?"),
    ("losers", "wooden_spoon", "win_pct", "bottom", "Wooden Spoon", "Who lost the most often?"),
    ("losers", "hoarder", "float_avg:c", "top", "The Hoarder", "Which commander leaves the most scrap unspent?"),
    ("losers", "second_thoughts", "cancels_pg:c", "top", "Second Thoughts", "Which commander cancels the most?"),
    ("losers", "late_bloomer", "upg_avg:c", "top", "Late Bloomer", "Who takes the longest to upgrade?"),
    # -- specialists
    ("specialists", "chris_kyle", "snipes_pg", "top", "Chris Kyle", "Who snipes the most per match?"),
    ("specialists", "chris_kyle_hour", "snipes_ph", "top", "Chris Kyle, per hour", "Who snipes most often?"),
    ("specialists", "chris_kyle_total", "snipes_total", "top", "Chris Kyle, all year", "Who sniped the most?"),
    ("specialists", "no_witnesses", "pilot_kills_pg", "top", "No Witnesses", "Who finishes off the most pilots per match?"),
    ("specialists", "no_witnesses_total", "pilot_kills_total", "top", "No Witnesses, all year", "Who finished off the most pilots?"),
    ("specialists", "boots", "foot_share", "top", "Boots on the Ground", "Who is out of a ship the largest share of the game?"),
    ("specialists", "boots_thug", "foot_share:t", "top", "Boots on the Ground, thugging", "Which thug is out of a ship the largest share of the game?"),
    ("specialists", "boots_cmd", "foot_share:c", "top", "Boots on the Ground, commanding", "Which commander is out of a ship the largest share of the game?"),
    ("specialists", "boots_total", "foot_sec_total", "top", "Boots on the Ground, all year", "Who spent the most time on foot?"),
    ("specialists", "tourist", "ebase_share", "top", "Tourist", "Who spends the largest share of a game in the enemy base?"),
    ("specialists", "tourist_total", "ebase_sec_total", "top", "Tourist, all year", "Who spent the most time in the enemy base?"),
    ("specialists", "gth", "steals_pg", "top", "Grand Theft HoverCraft", "Who steals the most ships per match?"),
    ("specialists", "gth_hour", "steals_ph", "top", "Grand Theft HoverCraft, per hour", "Who steals fastest once on foot in their base?"),
    ("specialists", "gth_total", "steals_total", "top", "Grand Theft HoverCraft, all year", "Who stole the most ships?"),
    ("specialists", "polymath", "variety:t", "top", "The Polymath", "Who drives everything?"),
    ("specialists", "one_trick", "variety:t", "bottom", "One-Trick", "Who never changes ship?"),
    ("specialists", "long_arm", "reach:t", "top", "Long Arm", "Who fights from the furthest away?"),
    ("specialists", "knife_fighter", "brawl:t", "top", "Knife Fighter", "Who fights at point-blank range?"),
    # -- commanders
    ("commanders", "most_commanded", "commanded", "top", "Most Commanded", "Who commanded the most?"),
    ("commanders", "carry", "win_pct_cmd", "top", "The Carry", "Which commander wins the most?"),
    ("commanders", "elon", "income_pm:c", "top", "Elon Musk", "Who makes scrap fastest?"),
    ("commanders", "loose_collector", "loose_pm:c", "top", "Loose Collector", "Whose team collects the most loose scrap per minute?"),
    ("commanders", "conveyor", "ships_pg:c", "top", "Conveyor Belt", "Whose factory never stops?"),
    ("commanders", "conveyor_value", "ship_value_pg:c", "top", "Conveyor Belt, by value", "Who puts the most scrap into ships?"),
    ("commanders", "pool_shark5", "pools5_share:c", "top", "Pool Shark, five pools", "Who reaches five pools most often?"),
    ("commanders", "pool_hog", "pools3_held:c", "top", "Pool Hog", "Who spends the most time on three or more pools per match?"),
    ("commanders", "pool_hog_share", "pools3_share:c", "top", "Pool Hog, by share of the game", "Who holds three or more pools for the largest share of a game?"),
    ("commanders", "puppeteer", "puppet_pm:c", "top", "Puppeteer", "Whose AI units do the most work?"),
    ("commanders", "frontline_boss", "pvp_dmg_pg:c", "top", "Front-Line Boss", "Which commander still does the fighting?"),
    ("commanders", "desk_job", "pvp_dmg_pg:c", "bottom", "Desk Job", "Which commander leaves the fighting to others?"),
    # -- opening book
    ("opening", "greedy_start", "lead_scavs:c", "top", "Greedy Start", "Who builds the most scavs before anything else?"),
    ("opening", "lean_start", "lead_scavs:c", "bottom", "Lean Start", "Who breaks off the scav run first?"),
    ("opening", "first_plant", "pool1_avg:c", "bottom", "First Plant", "Who gets the first extractor down fastest?"),
    ("opening", "late_plant", "pool1_avg:c", "top", "Late Plant", "Who takes longest to get the first extractor down?"),
    ("opening", "early_bird", "open_loose:c", "top", "Early Bird", "Who collects the most loose scrap in the first four minutes?"),
    ("opening", "sleeping_in", "open_loose:c", "bottom", "Sleeping In", "Who collects the least loose scrap in the first four minutes?"),
    ("opening", "fast_upgrade", "upg_avg:c", "bottom", "Fast Upgrade", "Who upgrades fastest on average?"),
    ("opening", "pool_shark", "pools3_avg:c", "bottom", "Pool Shark", "Who gets to three pools fastest?"),
    ("opening", "slow_roll", "pools3_avg:c", "top", "Slow Roll", "Who takes longest to reach three pools?"),
    ("opening", "open_for_business", "factory_avg:c", "bottom", "Open for Business", "Who gets a factory up first?"),
    ("opening", "first_off_the_line", "first_unit_avg:c", "bottom", "First Off the Line", "Who fields a factory-built ship first?"),
    ("opening", "scav_farmer", "scavs_p10:c", "top", "Scav Farmer", "Who builds the most scavs per ten minutes?"),
    ("opening", "scavs_optional", "scavs_p10:c", "bottom", "Scavs Are Optional", "Who builds the fewest?"),
    # -- awards
    ("awards", "trophy_hoarder", "awards_pg", "top", "Trophy Hoarder", "Who wins the most awards per match?"),
    ("awards", "trophy_hoarder_total", "awards_total", "top", "Trophy Hoarder, all year", "Who took home the most awards?"),
)

# Small print a board adds to its stat's own definition (js/wrapped/copy.js
# STAT_WHAT says what the number is and whether it counts players only or
# everything): a caveat, or the year's counts behind it.
# {ended}, {games} and {ai} are filled in from the year's counters.
LAST_WORD_COUNTS = ("{ended} of {games} recorded games ended that way ({ai} on a kill by an AI unit). "
                    "The rest ended with no such kill, usually on a forfeit.")
# What the recordings cannot see about a ship. Printed on that ship's
# damage and kill boards and on its cards.
SHIP_CAVEATS = {
    "f:Warrior": ("Weapons like the Sonic Wave deal no damage and are not in the recordings, "
                  "so players who use them rank lower here than they should."),
}
BASE_HITTER_COUNTS = ("Extractors have their own board (Pool Hitter). "
                      "The April recordings do not name the building hit and are left out.")
COUNTS = {
    "pool_hitter": "Plain and upgraded extractors both count.",
    "pool_hitter_dmg": "The April recordings do not name the building hit and are left out.",
    "base_hitter": BASE_HITTER_COUNTS,
    "stormtrooper": "Most shots in this game miss.",
    "last_word": LAST_WORD_COUNTS, "last_word_total": LAST_WORD_COUNTS,
}

# Pair boards: (id, key in pairs, end, label, question).
PAIR_BOARDS = (
    ("frenemies", "frenemies", "top", "Frenemies of the Year", "Which two players fought each other the most?"),
    ("lunch_money", "lunch_money", "top", "Lunch Money", "Which rivalry was the most one-sided?"),
    ("dynamic_duo", "duo_win", "top", "Dynamic Duo", "Which pair wins the most together?"),
    ("cursed_duo", "duo_win", "bottom", "Cursed Duo", "Which pair should stop teaming up?"),
    ("joined_at_hip", "duo_games", "top", "Joined at the Hip", "Who is always on the same team?"),
    ("who_owns_whom", "cmd_h2h", "top", "Who Owns Whom", "Which commander has whose number?"),
)

# Tech-up boards: stat tail -> (what was built, as the label and the
# question say it). Stats and steps are wrapped_stats.TECH_STEPS.
TECH_BOARDS = {
    "armory_avg": ("Armory", "an Armory"),
    "relay_tech_avg": ("Relay Bunker and Tech Center", "a Relay Bunker and a Tech Center"),
    "forge_dower_avg": ("Forge and Dower", "a Forge and a Dower"),
    "overseer_avg": ("Overseer Array", "an Overseer Array"),
    "arsenal_avg": ("Arsenal", "an Arsenal"),
    "mega_avg": ("Mega Xenomator", "a Mega Xenomator"),
    "hedoux_avg": ("first Hedoux", "the first Hedoux"),
}
TECH_COUNTS = ("The average over the games where it got built; games that never got there are left out. "
               "Build times are in the recordings from September on.")

RECORD_LABELS = {
    "longest_game": "Marathon", "shortest_game": "Blink",
    "most_kills": "Massacre", "most_pvp_kills": "Massacre, players only",
    "most_damage": "One-Man Army", "most_pvp_damage": "One-Man Army, players only",
    "best_accuracy": "Dead Eye", "worst_accuracy": "Blindfolded",
    "most_deaths": "Bad Day at the Office", "worst_net": "Bad Day, by damage",
    "best_net": "Untouchable", "most_shots": "Trigger Cramp",
    "most_snipes": "Scope Creep", "most_steals": "Chop Shop", "most_pickups": "Pod Binge",
    "fastest_upgrade": "Speed Run", "slowest_upgrade": "Slow Burn",
    "most_income": "Payday", "most_ships_built": "Factory Record",
    "most_scavs_built": "Scav Parade", "most_cancels": "Cold Feet",
}


# What each record's number counts, printed under it: a bare "85" says nothing.
RECORD_UNITS = {
    "longest_game": "the longest game", "shortest_game": "the shortest game",
    "most_kills": "kills, any target", "most_pvp_kills": "kills on players",
    "most_damage": "damage to enemies", "most_pvp_damage": "damage to players",
    "best_accuracy": "of shots hit", "worst_accuracy": "of shots hit",
    "most_deaths": "deaths", "worst_net": "damage dealt minus taken",
    "best_net": "damage dealt minus taken", "most_shots": "shots fired",
    "most_snipes": "snipes", "most_steals": "ships stolen", "most_pickups": "service pods picked up",
    "fastest_upgrade": "to the first upgrade", "slowest_upgrade": "to the first upgrade",
    "most_income": "scrap earned", "most_ships_built": "ships built",
    "most_scavs_built": "scavs built", "most_cancels": "builds cancelled",
}


def _r(v, nd=3):
    return None if v is None else round(float(v), nd)


def player_key(pid: str) -> str:
    """File-safe key: the steam64, or n-<slug> for a sheet-only name."""
    if pid.startswith("name:"):
        return "n-" + (re.sub(r"[^a-z0-9]+", "-", pid[5:].lower()).strip("-") or "unknown")
    return pid


def page_slugs(ids: list[str], C) -> dict[str, str]:
    """Folder name of each player's Wrapped link page: the site slug when
    the player has one, else a slug made from the name. Always unique."""
    out, taken = {}, set()
    for pid in ids:
        if C.slugs.get(pid):
            out[pid] = C.slugs[pid]
            taken.add(out[pid])
    for pid in ids:
        if pid in out:
            continue
        base = re.sub(r"[^a-z0-9]+", "-", C.name(pid).lower()).strip("-") or "pilot"
        slug, n = base, 2
        while slug in taken:
            slug, n = f"{base}-{n}", n + 1
        out[pid] = slug
        taken.add(slug)
    return out


# ----------------------------------------------------------------------
# Standings
# ----------------------------------------------------------------------

def index_stat(stat: dict) -> dict:
    """player -> standing in one stat. `hi` counts from the highest
    value, `lo` from the lowest, `place` from the good end (the high end
    when neither is better). Ties share a place."""
    rows = [r for r in stat["rows"] if isinstance(r["p"], str)]
    vals = [r["v"] for r in rows]
    out = {}
    for r in rows:
        hi = 1 + sum(1 for v in vals if v > r["v"])
        lo = 1 + sum(1 for v in vals if v < r["v"])
        out[r["p"]] = {"v": r["v"], "n": r.get("n"), "hi": hi, "lo": lo,
                       "place": lo if stat["better"] == "low" else hi,
                       "tied": sum(1 for v in vals if v == r["v"]) - 1, "pool": len(rows)}
    return out


# Coming last on these is not a lowlight: a commander runs the base and is
# not expected to be out hitting extractors or buildings. They can still
# be a first.
NOT_A_LOWLIGHT = frozenset({"extractors_pg:c", "ext_dmg_pg:c", "base_dmg_pg:c"})
# Never on a best or worst list. The share of shots that hit AI or a
# building is one half of the hit rate, shown beside the other half on
# the accuracy card. On its own it repeats "share of hits on players"
# from the other side, and neither end of it is a feat.
NOT_AN_EXTREME = frozenset({"acc_pve"})


def extremes(pid: str, stats: dict, index: dict, below: dict) -> tuple[list, list]:
    """Stats where the player stands alone at one end of the pool.
    `holds` says whether that survives letting in players under the
    minimum (a quarter of it), the check used on the December studies."""
    firsts, lasts = [], []
    for sid, stat in stats.items():
        st = index[sid].get(pid)
        if not st or st["pool"] < ws.MIN_CUT_POOL or st["tied"] or sid.split(":")[0] in NOT_AN_EXTREME:
            continue
        at_top, at_bottom = st["hi"] == 1, st["lo"] == 1
        if not (at_top or at_bottom):
            continue
        need = (stat.get("min") or {}).get("n")
        if not need and at_bottom:
            continue            # last on a raw total only means fewest games
        loose = [b["v"] for b in (below.get(sid) or {}).values() if need and b["n"] >= need / 4]
        holds = not any((v >= st["v"]) if at_top else (v <= st["v"]) for v in loose)
        better = stat["better"]
        kind = "most" if at_top else "least"
        good = None if better is None else ((better == "high") == at_top)
        rec = {"stat": sid, "v": st["v"], "n": st["n"], "pool": st["pool"], "end": kind, "holds": holds}
        if good is False and sid in NOT_A_LOWLIGHT:
            continue
        (lasts if good is False else firsts).append(rec)
    return firsts, lasts


# ----------------------------------------------------------------------
# Community sections
# ----------------------------------------------------------------------

def maps_section(C, Y) -> list[dict]:
    durs = defaultdict(list)
    for g in C.even:
        if g["dur"] > 0:
            durs[g["map"]].append(g["dur"])
    out = []
    for key, m in Y["maps"].items():
        cands = []
        for pid, p in Y["P"].items():
            g_, w, l = p["maps"].get(key, [0, 0, 0])[:3]
            if w + l >= ws.MIN_MAP_GAMES:
                cands.append((w / (w + l), w + l, pid, w, l))
        cands.sort(key=lambda c: (-c[0], -c[1], c[2]))
        rec = {"key": key, "title": C.map_title(key), "games": m["games"],
               "median_sec": _r(median(durs[key]), 0) if durs[key] else None}
        if cands:
            rec["master"] = {"p": cands[0][2], "w": cands[0][3], "l": cands[0][4]}
            rec["doormat"] = {"p": cands[-1][2], "w": cands[-1][3], "l": cands[-1][4]} if len(cands) > 1 else None
        out.append(rec)
    out.sort(key=lambda r: (-r["games"], r["title"]))
    return out


def factions_section(Y) -> dict:
    picks = sum(Y["fac_pick"].values()) or 1
    return {
        "picks": {f: {"name": FACTION_NAMES[f], "n": Y["fac_pick"][f], "share": _r(Y["fac_pick"][f] / picks, 4),
                      "decided": Y["fac_win"][f][0], "wins": Y["fac_win"][f][1],
                      "win": _r(ws._div(Y["fac_win"][f][1], Y["fac_win"][f][0]), 4)}
                  for f in FACTION_NAMES},
        "matchups": [{"a": a, "b": b, "a_wins": w[0], "b_wins": w[1]}
                     for (a, b), w in sorted(Y["matchup"].items())],
    }


def gear_section(C, ship_x, weapon_x) -> dict:
    wt = defaultdict(Counter)
    users = defaultdict(set)
    for (pid, w), a in weapon_x["W"].items():
        for k in ("dealt", "shots", "hits"):
            wt[w][k] += a[k]
        if a["shots"] > 0:
            users[w].add(pid)
    weapons = [{"name": w, "shots": int(t["shots"]), "dealt": _r(t["dealt"], 0), "users": len(users[w]),
                "acc": _r(ws._div(t["hits"], t["shots"]), 4)}
               for w, t in wt.items() if t["shots"] >= 1000 or t["dealt"] >= 100000]
    weapons.sort(key=lambda x: -x["dealt"])
    st = defaultdict(Counter)
    pilots = defaultdict(set)
    for (pid, fam), a in ship_x["sums"].items():
        for k in ("sec", "kills", "deaths", "dealt"):
            st[fam][k] += a[k]
        if a["sec"] >= 60:
            pilots[fam].add(pid)
    ships = [{"key": fam[0], "label": fam[1], "hours": _r(t["sec"] / 3600.0, 1), "pilots": len(pilots[fam]),
              **({"starter": True} if fam[0] in ws.STARTING_SHIPS else {}),
              "kills": int(t["kills"]), "deaths": int(t["deaths"]),
              "deaths_ph": _r(ws._div(t["deaths"], t["sec"] / 3600.0), 2),
              **({"caveat": SHIP_CAVEATS[fam[0]]} if fam[0] in SHIP_CAVEATS else {})}
             for fam, t in st.items() if t["sec"] >= 3600]
    ships.sort(key=lambda x: -x["hours"])
    return {"weapons": weapons, "ships": ships}


def cut_boards(stats: dict, ship_labels: dict, weapon_meta: dict, crates: list[dict], player_name=str) -> list[dict]:
    """Board entries for the ship, faction, weapon and pairing cuts,
    built by pattern so the list follows whatever clears the floors."""
    out = []

    def add(bid, stat, end, label, q, group, pool=ws.MIN_CUT_POOL, counts=None):
        if stat in stats and stats[stat]["pool"] >= pool:
            out.append({"chapter": "cuts", "group": group, "id": bid, "stat": stat, "end": end,
                        "label": label, "q": q, **({"counts": counts} if counts else {})})

    for key, meta in sorted(ship_labels.items(), key=lambda kv: -kv[1]["hours"]):
        name = meta["label"]
        caveat = SHIP_CAVEATS.get(key)
        # The damage boards also say who the ranking leaves out, and why.
        out_of_it = sorted(player_name(pid) for pid in ws.SHIP_DAMAGE_UNSEEN.get(key, ()))
        damage = " ".join(x for x in (caveat, out_of_it and (
            f"{' and '.join(out_of_it)} {'is' if len(out_of_it) == 1 else 'are'} left out of this ranking for that reason.")) if x) or None
        add(f"ship_{key}_ace", f"ship:{key}:dpm", "top", f"Ace of the {name}", f"Who does the most damage per minute in the {name}?", name, counts=damage)
        add(f"ship_{key}_peacekeeper", f"ship:{key}:dpm", "bottom", f"Peacekeeper of the {name}",
            f"Who does the least damage per minute in the {name}?", name, counts=damage)
        add(f"ship_{key}_kd", f"ship:{key}:kd", "top", f"{name}: kills per death", f"Who trades best in the {name}?", name,
            counts=caveat)
        add(f"ship_{key}_coffin", f"ship:{key}:dph", "top", f"{name}: deaths per hour", f"Who loses the {name} most often?", name)
        add(f"ship_{key}_hours", f"ship:{key}:hours", "top", f"{name}: most hours", f"Who lives in the {name}?", name)
    for f, name in FACTION_NAMES.items():
        add(f"fac_{f}_best", f"fac:{f}:net_pg", "top", f"Best of {name}", f"Which thug fights best for {name}?", name)
        add(f"fac_{f}_burden", f"fac:{f}:net_pg", "bottom", f"{name}'s Burden", f"Which thug does {name} carry?", name)
        add(f"fac_{f}_acc", f"fac:{f}:acc", "top", f"{name}: accuracy", f"Who shoots straightest for {name}?", name)
        add(f"fac_{f}_win", f"fac:{f}:win", "top", f"{name}: thug win rate", f"Which thug wins most on {name}?", name)
        add(f"fac_{f}_loyal", f"fac:{f}:games", "top", f"{name} Regular", f"Who thugs for {name} the most?", name)
        add(f"fcmd_{f}_loyalist", f"fcmd:{f}:games", "top", f"{name} Loyalist", f"Who commands {name} the most?", name)
        add(f"fcmd_{f}_win", f"fcmd:{f}:win", "top", f"{name}: commander win rate", f"Who wins most commanding {name}?", name)
        add(f"fcmd_{f}_lose", f"fcmd:{f}:win", "bottom", f"{name}: wrong faction", f"Who should stop commanding {name}?", name)
        add(f"fcmd_{f}_income", f"fcmd:{f}:income_pm", "top", f"{name}: scrap income", f"Who runs the richest {name} economy?", name)
        add(f"fcmd_{f}_upg", f"fcmd:{f}:upg_avg", "bottom", f"{name}: first upgrade", f"Who upgrades fastest as {name}?", name)
        for sid, _steps in ws.TECH_STEPS[f]:
            what, a_what = TECH_BOARDS[sid]
            add(f"fcmd_{f}_{sid[:-4]}", f"fcmd:{f}:{sid}", "bottom", f"{name}: time to {what}",
                f"Who gets {a_what} up fastest commanding {name}?" if sid != "hedoux_avg"
                else f"Who builds {a_what} fastest commanding {name}?", name, counts=TECH_COUNTS)
    for w, meta in sorted(weapon_meta["weapons"].items(), key=lambda kv: -kv[1]["shots"]):
        add(f"wpn_{w}_master", f"wpn:{w}:acc", "top", f"Master of the {w}", f"Who is the best shot with the {w}?", w)
        add(f"wpn_{w}_danger", f"wpn:{w}:acc", "bottom", f"Danger to Nobody: {w}", f"Who cannot hit with the {w}?", w)
        add(f"wpn_{w}_dmg", f"wpn:{w}:dpm", "top", f"{w}: damage a minute", f"Who does the most damage a minute with the {w}?", w)
    for c in crates:
        add(f"crate_{c['key']}", f"crate:{c['key']}:n", "top", f"{c['name']} crates", f"Who picked up the most {c['name']} crates?", "Crates")
    combo = (f"A game counts when the recording shows both weapons doing damage from the same ship in the same "
             f"stretch, {ws.COMBO_DAMAGE_FLOOR:,} or more each.")
    for key, meta in sorted(weapon_meta["pairs"].items(), key=lambda kv: -kv[1]["games"]):
        add(f"pair_{key}_dmg", f"pair:{key}:dmg_pg", "top", f"{key}: damage per game", f"Who does the most damage with {key}?",
            key, ws.MIN_LOADOUT_POOL, combo + " Damage is what the two did in those stretches, on anything.")
        add(f"pair_{key}_games", f"pair:{key}:games", "top", f"{key}: most games", f"Who runs {key} the most?",
            key, ws.MIN_LOADOUT_POOL, combo)
    return out


# ----------------------------------------------------------------------
# One player
# ----------------------------------------------------------------------

def _top(counter, n=1):
    return [{"p": k, "v": _r(v, 0)} for k, v in Counter(counter).most_common(n)]


TITLE_PODIUM = 3      # a board names a player only from its top three
TITLE_CAMEO_GAMES = 10


def draft_title(pid, p, out, X) -> dict:
    """One label per player. A board's label when the player is alone on
    its podium (best place first, then board order), otherwise a plain
    role label. The copy pass may replace the wording."""
    best = None
    for i, b in enumerate(X["boards"]):
        stx = X["index"].get(b["stat"], {}).get(pid)
        if not stx or stx["pool"] < ws.MIN_CUT_POOL or stx["tied"] or not stx["v"]:
            continue
        pos = stx["hi"] if b["end"] == "top" else stx["lo"]
        if pos <= TITLE_PODIUM and (best is None or (pos, i) < best[:2]):
            best = (pos, i, b, stx["pool"])
    if best:
        return {"board": best[2]["id"], "label": best[2]["label"].split(",")[0],
                "place": best[0], "pool": best[3]}
    if p["games"] < TITLE_CAMEO_GAMES:
        label = "The Cameo"
    elif "recorded" not in out:
        label = "Off the Record"
    elif p["cmd"] > p["thug"]:
        label = "Career Commander"
    elif p["cmd"] * 10 < p["even_games"]:
        label = "Career Thug"
    else:
        label = "The Regular"
    return {"board": None, "label": label}


def _titled(game, C):
    return dict(game, map_title=C.map_title(game["map"])) if game else None


def main_faction(p: dict) -> str:
    """The faction whose colour and mark a player's cards wear: the one they
    command most when they mostly command, else the one they thug most as,
    else the faction of the ship they flew most."""
    cmd = sorted(((f, v.get("g", 0)) for f, v in sorted((p.get("factions") or {}).items())
                  if v.get("g", 0) > 0), key=lambda fv: -fv[1])
    cuts = p.get("cuts") or {}
    thug = sorted(((f, (cuts.get(f"fac:{f}:games") or {}).get("v", 0)) for f in "ife"),
                  key=lambda fv: -fv[1])
    ride = ((p.get("ships") or {}).get("ride") or {}).get("key")
    roles = p.get("roles") or {}
    if cmd and roles.get("commanded", 0) > roles.get("thugged", 0):
        return cmd[0][0]
    if thug[0][1] > 0:
        return thug[0][0]
    if ride:
        return ride.split(":")[0]
    return cmd[0][0] if cmd else "i"


def build_player(pid, C, Y, X) -> dict:
    p = Y["P"][pid]
    stats, index, below = X["stats"], X["index"], X["below"]
    nights = sorted(p["nights"])
    busiest = max(p["nights"].items(), key=lambda kv: (kv[1], kv[0]))
    run, gap = ws._day_runs(nights)
    st = ws._streaks(p["seq"])
    out = {
        "schema_version": WRAPPED_SCHEMA_VERSION, "year": C.year,
        "id": pid, "key": player_key(pid), "name": C.name(pid), "slug": C.slugs.get(pid),
        "new_this_year": C.first_seen.get(pid, "")[:4] == str(C.year),
        "activity": {
            "games": p["games"], "hours": _r(p["hours"], 2), "nights": len(nights),
            "first": nights[0], "last": nights[-1],
            "recorded_games": p["rec_games"], "sheet_games": p["sheet_games"],
            "busiest_night": {"night": busiest[0], "games": busiest[1]},
            "night_streak": run, "longest_gap": gap,
            "by_night": dict(sorted(p["nights"].items())),
            "formats": dict(p["fmt"]), "starts": sorted(p["starts"]),
        },
        "roles": {"even_games": p["even_games"], "commanded": p["cmd"], "thugged": p["thug"],
                  "sizes": {str(k): v for k, v in sorted(p["size"].items())}},
        "record": {
            "w": p["w"], "l": p["l"], "cmd": {"w": p["cw"], "l": p["cl"]},
            "thug": {"w": p["tw"], "l": p["tl"]},
            "win_streak": {"n": st[True][0], "from": st[True][1], "to": st[True][2]},
            "loss_streak": {"n": st[False][0], "from": st[False][1], "to": st[False][2]},
            "longest": _titled(p["longest"], C), "shortest": _titled(p["shortest"], C),
        },
    }

    maps = [{"key": k, "title": C.map_title(k), "g": v[0], "w": v[1], "l": v[2],
             "cmd": {"w": v[3], "l": v[4]}, "thug": {"w": v[5], "l": v[6]}} for k, v in p["maps"].items()]
    maps.sort(key=lambda m: (-m["g"], m["title"]))
    rated = sorted((m for m in maps if m["w"] + m["l"] >= ws.MIN_MAP_GAMES),
                   key=lambda m: (-m["w"] / (m["w"] + m["l"]), -(m["w"] + m["l"])))
    out["maps"] = {"played": maps[:12], "distinct": len(maps),
                   "best": rated[0] if rated else None,
                   "worst": rated[-1] if len(rated) > 1 else None}
    out["factions"] = {f: {"g": v[0], "w": v[1], "l": v[2]} for f, v in sorted(p["fac"].items())}

    # People. Records come from the whole year, damage from recordings.
    mates, lobby = [], Counter()
    for (a, b), (g, w, l) in Y["mates"].items():
        if pid in (a, b):
            o = b if a == pid else a
            lobby[o] += g
            mates.append({"p": o, "g": g, "w": w, "l": l})
    foes = []
    for (a, b), (g, aw, bw) in Y["versus"].items():
        if pid in (a, b):
            o = b if a == pid else a
            lobby[o] += g
            w, l = (aw, bw) if a == pid else (bw, aw)
            foes.append({"p": o, "g": g, "w": w, "l": l})
    paired = sorted((m for m in mates if m["w"] + m["l"] >= ws.MIN_PAIR_GAMES),
                    key=lambda m: (-m["w"] / (m["w"] + m["l"]), -(m["w"] + m["l"])))
    bosses = sorted(({"p": b, "g": v[0], "w": v[1], "l": v[2]} for b, v in p["boss"].items()
                     if v[1] + v[2] >= 5), key=lambda m: (-m["w"] / (m["w"] + m["l"]), -(m["w"] + m["l"])))
    duels = []
    for (a, b), (g, aw, bw) in Y["duel"].items():
        if pid in (a, b) and aw + bw >= 3:
            w, l = (aw, bw) if a == pid else (bw, aw)
            duels.append({"p": b if a == pid else a, "g": g, "w": w, "l": l})
    duels.sort(key=lambda m: (-(m["w"] - m["l"]), -m["w"]))
    people = {
        "regulars": [{"p": k, "g": v} for k, v in lobby.most_common(5)],
        "distinct_teammates": len(mates), "distinct_opponents": len(foes),
        "most_teamed": sorted(mates, key=lambda m: -m["g"])[:3],
        "wingman": paired[0] if paired else None,
        "cursed": paired[-1] if len(paired) > 1 else None,
        "good_boss": bosses[0] if bosses else None,
        "bad_boss": bosses[-1] if len(bosses) > 1 else None,
        "bosses": bosses,
        "duel_best": duels[0] if duels else None,
        "duel_worst": duels[-1] if len(duels) > 1 else None,
        "duels": duels,
    }
    R = X["rivalry"]
    dealt, taken, killed, killed_by, traded = Counter(), Counter(), Counter(), Counter(), Counter()
    for (a, b), n in R["games"].items():
        if pid not in (a, b):
            continue
        o = b if a == pid else a
        dealt[o] = R["dmg"][(pid, o)]
        taken[o] = R["dmg"][(o, pid)]
        killed[o] = R["kills"][(pid, o)]
        killed_by[o] = R["kills"][(o, pid)]
        traded[o] = dealt[o] + taken[o]

    def versus_rec(o):
        k = (pid, o) if pid < o else (o, pid)
        g, aw, bw = Y["versus"].get(k, [0, 0, 0])
        w, l = (aw, bw) if k[0] == pid else (bw, aw)
        return {"p": o, "g": g, "w": w, "l": l, "dealt": _r(dealt[o], 0), "taken": _r(taken[o], 0),
                "kills": killed[o], "deaths": killed_by[o]}

    if traded:
        people["nemesis"] = versus_rec(max(killed_by, key=lambda o: (killed_by[o], taken[o])))
        people["tormentor"] = versus_rec(max(taken, key=lambda o: taken[o]))
        people["favourite_target"] = versus_rec(max(killed, key=lambda o: (killed[o], dealt[o])))
        people["frenemy"] = versus_rec(max(traded, key=lambda o: traded[o]))
    out["people"] = people

    D = X["details"].get(pid)
    A = X["A"]
    if D is not None and (A.get((pid, "a")) or {}).get("games"):
        a = A[(pid, "a")]
        out["recorded"] = {
            "games": int(a["games"]), "hours": _r(a["minutes"] / 60.0, 2),
            "thug_games": int((A.get((pid, "t")) or {}).get("games", 0)),
            "cmd_games": int((A.get((pid, "c")) or {}).get("games", 0)),
            "snipe_victim": _top(D["snipe_victims"]), "sniped_by": _top(D["sniped_by"]),
            "ff_victim": _top(D["ff_victims"]),
            "crates": dict(Counter(D["crates"]).most_common(8)),
            "awards": {c: D["awards"].get(c, 0) for c in AWARD_LABELS},
            "most_kills_game": D["kills_best"],
            "best_game": (X["best_worst"].get(pid) or {}).get("best"),
            "worst_game": (X["best_worst"].get(pid) or {}).get("worst"),
        }
        if D["upg"]:
            ups = sorted(D["upg"])
            out["recorded"]["upgrade"] = {
                "fastest": {"sec": ups[0][0], "game": ups[0][1], "map": ups[0][2], "night": ups[0][3]},
                "slowest": {"sec": ups[-1][0], "game": ups[-1][1], "map": ups[-1][2], "night": ups[-1][3]},
                "median": _r(median(u[0] for u in ups), 1), "games": len(ups),
            }
        if pid in X["playbook"]:
            out["recorded"]["opener"] = X["playbook"][pid]

        # Ships: time and results in each, then where the player stands
        # among everyone with an hour in the same ship.
        ships = []
        for (q, fam), s in X["ship_x"]["sums"].items():
            if q != pid or s["sec"] < 60:
                continue
            rec = {"key": fam[0], "label": fam[1], "sec": _r(s["sec"], 0), "kills": int(s["kills"]),
                   "deaths": int(s["deaths"]), "dealt": _r(s["dealt"], 0)}
            places = []
            for sid in ("dpm", "kd", "dph"):
                stx = index.get(f"ship:{fam[0]}:{sid}", {}).get(pid)
                if stx and stx["pool"] > 1:
                    places.append(1 - (stx["place"] - 1) / (stx["pool"] - 1))
                    rec[sid] = {"v": stx["v"], "place": stx["place"], "pool": stx["pool"]}
            if places:
                rec["standing"] = _r(sum(places) / len(places), 3)
            ships.append(rec)
        ships.sort(key=lambda s: -s["sec"])
        ranked = sorted((s for s in ships if "standing" in s), key=lambda s: -s["standing"])
        # A ship whose damage the recordings cannot see for this player is
        # never the one that went worst.
        fair = [s for s in ranked[1:] if pid not in ws.SHIP_DAMAGE_UNSEEN.get(s["key"], ())]
        # Everybody starts a game in their faction's scout, so the most
        # driven ship is nearly always one of those. `starter` is the most
        # driven starting ship, `choice` the most driven of the rest (the
        # ship the player went and got), when there is enough of it.
        starters = [s for s in ships if s["key"] in ws.STARTING_SHIPS]
        chosen = [s for s in ships if s["key"] not in ws.STARTING_SHIPS and s["sec"] >= ws.MIN_CHOICE_SEC]
        out["ships"] = {"flown": ships[:8], "count": len(ships), "ride": ships[0] if ships else None,
                        "starter": starters[0] if starters else None, "choice": chosen[0] if chosen else None,
                        "ace": ranked[0] if ranked else None,
                        "avoid": fair[-1] if fair else None}

        weapons = []
        for (q, w), s in X["weapon_x"]["W"].items():
            if q != pid or s["shots"] <= 0:
                continue
            rec = {"name": w, "dealt": _r(s["dealt"], 0), "shots": int(s["shots"]),
                   "acc": _r(ws._div(s["hits"], s["shots"]), 4)}
            stx = index.get(f"wpn:{w}:acc", {}).get(pid)
            if stx:
                rec["acc_place"] = stx["place"]
                rec["acc_pool"] = stx["pool"]
            if s["use_sec"] >= 60:
                rec["use_min"] = _r(s["use_sec"] / 60.0, 1)
                rec["dpm"] = _r(s["use_dealt"] / (s["use_sec"] / 60.0), 0)
            stx = index.get(f"wpn:{w}:dpm", {}).get(pid)
            if stx:
                rec["dpm_place"] = stx["place"]
                rec["dpm_pool"] = stx["pool"]
            weapons.append(rec)
        weapons.sort(key=lambda s: -s["dealt"])
        ranked = sorted((w for w in weapons if "acc_place" in w and w["acc_pool"] > 1),
                        key=lambda w: (w["acc_place"] - 1) / (w["acc_pool"] - 1))
        pairs = sorted(({"pair": " + ".join(pair), "games": int(s["games"]),
                         "dmg_pg": _r(s["dealt"] / s["games"], 0), "ship": s["ship"]}
                        for (q, pair), s in X["weapon_x"]["PR"].items() if q == pid),
                       key=lambda x: (-x["games"], -x["dmg_pg"]))
        # The weapon the player does the most damage a minute with, against the others who use it.
        rated = sorted((w for w in weapons if "dpm_place" in w and w["dpm_pool"] > 1),
                       key=lambda w: (w["dpm_place"] - 1) / (w["dpm_pool"] - 1))
        out["weapons"] = {"used": weapons[:10], "best": ranked[0] if ranked else None,
                          "hardest": rated[0] if rated else None,
                          "barn_door": ranked[-1] if len(ranked) > 1 else None,
                          "signature": pairs[0] if pairs else None, "pairs": pairs[:5]}

    cards, cuts = {}, {}
    for sid in stats:
        stx = index[sid].get(pid)
        is_cut = sid.split(":")[0] in ("ship", "fac", "fcmd", "wpn", "pair")
        if stx:
            (cuts if is_cut else cards)[sid] = {k: stx[k] for k in ("v", "n", "hi", "lo", "place", "pool", "tied")}
        elif not is_cut and pid in (below.get(sid) or {}):
            cards[sid] = dict(below[sid][pid], unranked=True)
    out["cards"], out["cuts"] = cards, cuts
    firsts, lasts = extremes(pid, stats, index, below)
    out["best_in_playerbase"], out["worst_in_playerbase"] = firsts, lasts

    out["ratings"] = {"vsr_c": X["ratings"]["vsr_c"].get(pid), "vsr_t": X["ratings"]["vsr_t"].get(pid)}
    season = X["ratings"]["season"]
    if season:
        for lad in ("vsr_c", "vsr_t"):
            for i, row in enumerate(season[lad]):
                if row["p"] == pid:
                    out["ratings"][f"season_{lad}"] = dict(row, place=i + 1, pool=len(season[lad]))
    out["axes"] = {role: X["axes"].get((pid, role)) for role in ("t", "c") if X["axes"].get((pid, role))}
    out["records_held"] = [r["id"] for r in X["records"] if r.get("p") == pid]

    out["title"] = draft_title(pid, p, out, X)
    return out


# ----------------------------------------------------------------------
# Build
# ----------------------------------------------------------------------

def replays_on_file(year: int) -> list[dict]:
    """The gun camera clips built for the year, or none."""
    try:
        doc = json.loads((PROCESSED / "wrapped" / str(year) / "replays" / "index.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return list(doc.get("clips") or [])


def ship_models(C, previous: dict | None = None) -> dict[str, str]:
    """Model stem (the geometry file's name) for each ship family, for the
    schematic card. The models index maps every ODF to its model; a family
    takes the model most of its ODFs point at. The publishing workflow
    checks out no models folder, so there the answer already on file is
    carried forward."""
    try:
        index = json.loads((wrapped_corpus.DATA_DIR / "models" / "index.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return dict(previous or {})
    by_odf = index.get("odf_index") or {}
    out = {}
    for key in sorted(C.ships.stems):
        votes = Counter(by_odf.get(f"{s}.odf") for s in sorted(C.ships.stems.get(key, ())))
        votes.pop(None, None)
        if votes:
            out[key] = sorted(votes.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
    return out


class NothingToBuild(SystemExit):
    """The year has no recorded matches yet. A command line run ends with
    the message; the pipeline's run() skips the year."""


def compute(year: int, log=print, today: date | None = None) -> dict:
    C = wrapped_corpus.load(year, log=log)
    if not C.recorded:
        # The story is built on the recordings: a year with only sheet games,
        # or none yet, has nothing to show.
        raise NothingToBuild(f"Wrapped {year}: no recorded matches on file, nothing to build")
    Y = ws.year_layer(C)
    A, best_worst = ws.accumulate(C)
    stats, below = ws.role_stats(A)
    stats.update(ws.year_stats(Y))
    pairs = ws.pair_boards(C, Y)
    rivals, rivalry = ws.rivalry_boards(C)
    pairs.update(rivals)
    ship_stats, ship_x = ws.ship_cuts(C)
    weapon_stats, weapon_x = ws.weapon_cuts(C)
    opening_stats, playbook = ws.opening_book(C, A)
    award_stats, award_meta = ws.awards(C)
    crate_stats, crate_meta, crate_models = ws.crate_cuts(C)
    for extra in (ship_stats, ws.faction_cuts(C, Y), weapon_stats, opening_stats, award_stats, crate_stats):
        stats.update(extra)
    axes, axes_median = ws.perf_axes(C)
    records = ws.records(C, Y)
    for rec in records:
        rec["label"] = RECORD_LABELS.get(rec["id"], rec["id"])
        rec["unit"] = RECORD_UNITS.get(rec["id"], "")
        rec["map_title"] = C.map_title(rec["map"])

    try:
        on_file = json.loads((PROCESSED / "wrapped" / str(year) / "community.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        on_file = {}
    models = ship_models(C, on_file.get("ship_models"))

    boards = [{"chapter": ch, "id": bid, "stat": stat, "end": end, "label": label, "q": q,
               **({"counts": COUNTS[bid]} if bid in COUNTS else {})}
              for ch, bid, stat, end, label, q in BOARDS]
    unknown = sorted(set(COUNTS) - {b["id"] for b in boards})
    if unknown:
        raise SystemExit(f"COUNTS names boards that do not exist: {unknown}")
    boards += [{"chapter": "awards", "id": f"award_{cat}", "stat": f"award:{cat}", "end": "top",
                "label": label, "q": f"Who won {label} most often?"}
               for cat, label in AWARD_LABELS.items() if f"award:{cat}" in stats]
    missing = [b["id"] for b in boards if b["stat"] not in stats]
    if missing:
        raise SystemExit(f"boards name stats that do not exist: {missing}")
    cuts = cut_boards(stats, ship_x["labels"], weapon_x["meta"], crate_meta, player_name=C.name)

    X = {"stats": stats, "below": below, "index": {sid: index_stat(s) for sid, s in stats.items()},
         "A": A, "best_worst": best_worst, "rivalry": rivalry, "ship_x": ship_x,
         "weapon_x": weapon_x, "playbook": playbook, "details": ws.player_details(C),
         "ratings": ws.ratings(C), "axes": axes, "records": records, "boards": boards}

    ids = sorted(Y["P"], key=lambda pid: C.name(pid).lower())
    players = {pid: build_player(pid, C, Y, X) for pid in ids}
    pages = page_slugs(ids, C)
    for pid, p in players.items():
        p["page"] = pages[pid]
        p["fac"] = main_faction(p)

    rt = X["ratings"]
    # The community cards read these whole, so the page never has to add up.
    book = {pid: v for pid, v in playbook.items() if v["games"] >= ws.MIN_DATA_GAMES}
    openers = Counter(v["opener"] for v in book.values())
    top_opener = min(openers.items(), key=lambda kv: (-kv[1], kv[0])) if openers else None
    book_top = {"opener": top_opener[0], "commanders": top_opener[1], "of": len(book)} if top_opener else None
    ladder_c = [rt["vsr_c"][pid]["rating"] for pid in rt["vsr_c_order"] if pid in rt["vsr_c"]]
    tally = ws.counters(C, Y)
    lw = tally["last_word"]
    for b in boards:
        if b.get("counts") == LAST_WORD_COUNTS:
            b["counts"] = LAST_WORD_COUNTS.format(ended=lw["ended"], games=lw["games"], ai=lw["ended"] - lw["by_players"])
    tally["shots_per_kill"] = round(tally["shots"] / tally["kills"]) if tally["kills"] else None
    community = {
        "schema_version": WRAPPED_SCHEMA_VERSION, "year": year,
        # The year is over: the page stops saying it is still filling up.
        "final": (today or utc_today()) > date(year, 12, 31),
        "corpus_latest": max(g["night"] for g in C.games),
        "recorded_latest": max(g["start"] for g in C.recorded).date().isoformat(),
        "minimums": {"games": ws.MIN_GAMES, "commanded": ws.MIN_CMD_GAMES, "data_games": ws.MIN_DATA_GAMES,
                     "decided": ws.MIN_DECIDED, "pair_games": ws.MIN_PAIR_GAMES,
                     "ship_sec": ws.MIN_SHIP_SEC, "ship_kd_sec": ws.MIN_SHIP_KD_SEC, "faction_games": ws.MIN_FACTION_GAMES,
                     "cut_pool": ws.MIN_CUT_POOL, "loadout_games": ws.MIN_LOADOUT_GAMES,
                     "loadout_pool": ws.MIN_LOADOUT_POOL, "loadout_damage": ws.COMBO_DAMAGE_FLOOR, "acc_games": ws.MIN_ACC_GAMES,
                     "weapon_use_sec": ws.WEAPON_USE_MIN_SEC, "weapon_games": ws.WEAPON_MIN_GAMES,
                     "steal_games": ws.MIN_STEAL_GAMES, "tech_games": ws.MIN_TECH_GAMES, "choice_sec": ws.MIN_CHOICE_SEC},
        "starting_ships": sorted(ws.STARTING_SHIPS),
        "counters": tally,
        "calendar": {"nights": dict(sorted(Y["nights"].items())), "starts": sorted(Y["starts"])},
        "sizes": {str(k): v for k, v in sorted(Y["sizes"].items())},
        # fac and ride let a community card draw a player's mark and ship.
        "players": {pid: {"key": player_key(pid), "name": C.name(pid), "slug": C.slugs.get(pid),
                          "page": pages[pid], "fac": players[pid]["fac"],
                          "ride": ((players[pid].get("ships") or {}).get("ride") or {}).get("key"),
                          "new": players[pid]["new_this_year"],
                          "games": players[pid]["activity"]["games"]} for pid in ids},
        "boards": boards, "cut_boards": cuts,
        "pair_boards": [{"id": bid, "pairs": key, "end": end, "label": label, "q": q}
                        for bid, key, end, label, q in PAIR_BOARDS],
        "stats": stats, "pairs": pairs,
        "records": records,
        # Gun camera clips (scripts/wrapped_replays.py, a manual one-shot): the list the story deals cards from.
        "replays": replays_on_file(year),
        "maps": maps_section(C, Y), "factions": factions_section(Y),
        "gear": gear_section(C, ship_x, weapon_x),
        "ships": ship_x["labels"], "ship_models": models, "weapons": weapon_x["meta"]["weapons"],
        "weapon_pairs": weapon_x["meta"]["pairs"],
        # The crate each weapon comes in (a model stem), for the cards that draw one.
        "weapon_crates": {w: C.weapon_crates[w] for w in sorted({w for _, w in weapon_x["W"]}) if w in C.weapon_crates},
        "awards": {"labels": AWARD_LABELS, "given": award_meta["offered"],
                   "total": sum(award_meta["offered"].values())},
        "playbook": book, "playbook_top": book_top,
        # Powerup crates by type, most picked up first, each with its top picker.
        "crates": crate_meta, "crate_models": crate_models,
        "axes_median": axes_median,
        "ratings": {
            "vsr_c": [dict(rt["vsr_c"][pid], p=pid) for pid in rt["vsr_c_order"] if pid in rt["vsr_c"]],
            # VSR-T is a band and a ladder place, never a number.
            "vsr_t": [{"p": pid, "band": rt["vsr_t"][pid]["band"], "band_index": rt["vsr_t"][pid]["band_index"]}
                      for pid in rt["vsr_t_order"] if pid in rt["vsr_t"]],
            "season": rt["season"],
            "vsr_c_median": median(ladder_c) if ladder_c else None,
        },
    }
    index = {"schema_version": WRAPPED_SCHEMA_VERSION, "year": year,
             "players": [{"key": p["key"], "id": pid, "name": p["name"], "slug": p["slug"],
                          "page": p["page"], "games": p["activity"]["games"], "hours": p["activity"]["hours"],
                          "recorded_games": (p.get("recorded") or {}).get("games", 0),
                          "title": p["title"]["label"]}
                         for pid, p in players.items()]}
    return {"corpus": C, "community": community, "players": players, "index": index}


def write(result: dict, out_dir: Path, log=print, prune: bool = True) -> None:
    def dump(path: Path, obj) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
            f.write("\n")

    dump(out_dir / "community.json", result["community"])
    dump(out_dir / "index.json", result["index"])
    keep = set()
    for p in result["players"].values():
        dump(out_dir / "players" / f"{p['key']}.json", p)
        keep.add(f"{p['key']}.json")
    for old in (out_dir / "players").glob("*.json") if prune else ():
        if old.name not in keep:
            old.unlink()
    size = sum(f.stat().st_size for f in out_dir.rglob("*.json"))
    log(f"  wrote {len(keep) + 2} files, {size / 1024:.0f} KB, to {out_dir}")


GRACE_DAYS = 7      # a year stays open this far into January


def utc_today() -> date:
    return datetime.now(timezone.utc).date()


def open_years(today: date | None = None) -> list[int]:
    """Years that have a page (wrapped/<year>/index.html) and are still
    being added to."""
    today = today or utc_today()
    root = wrapped_corpus.PROJECT_ROOT / "wrapped"
    years = []
    for d in sorted(root.iterdir()) if root.is_dir() else ():
        if d.is_dir() and re.fullmatch(r"\d{4}", d.name) and (d / "index.html").is_file():
            y = int(d.name)
            if date(y, 1, 1) <= today <= date(y + 1, 1, GRACE_DAYS):
                years.append(y)
    return years


def refresh(year: int, prune: bool, log=print, today: date | None = None) -> dict:
    """The numbers, the terrain plates and the link pages for one year."""
    import generate_wrapped_pages
    import wrapped_terrain
    result = compute(year, log=log, today=today)
    write(result, PROCESSED / "wrapped" / str(year), log=log, prune=prune)
    plates = wrapped_terrain.run(year, log=log)
    pages = generate_wrapped_pages.run(year, prune=prune)
    log(f"  link pages: {pages['pages']} ({pages['written']} written, {pages['removed']} removed)")
    return {"year": year, "players": len(result["players"]), "games": result["community"]["counters"]["games"],
            "plates": plates["written"], "pages_written": pages["written"]}


def run(today: date | None = None, log=print) -> list[dict]:
    """The pipeline's entry: refresh every open year, deleting nothing.
    A year with no recorded matches yet is skipped, so a new year's empty
    page never holds up the year before it."""
    done = []
    for year in open_years(today):
        try:
            done.append(refresh(year, prune=False, log=log, today=today))
        except NothingToBuild as e:
            log(f"  {e}")
    return done


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--year", type=int, required=True)
    ap.add_argument("--all", action="store_true", help="also refresh the terrain plates and the link pages")
    ap.add_argument("--out", type=Path, default=None, help="output folder (default data/processed/wrapped/<year>)")
    ap.add_argument("--review", type=Path, default=None, help="also write the numbers as plain-text tables")
    ap.add_argument("--player", default=None, help="steam64 whose cards the review lists in full")
    args = ap.parse_args()

    print(f"Wrapped {args.year}")
    if args.all:
        if args.out or args.review:
            ap.error("--all writes in place: use it without --out and --review")
        refresh(args.year, prune=True)
        return
    result = compute(args.year)
    write(result, args.out or PROCESSED / "wrapped" / str(args.year))
    if args.review:
        import wrapped_review
        args.review.parent.mkdir(parents=True, exist_ok=True)
        args.review.write_text(wrapped_review.render(result, args.player), encoding="utf-8")
        print(f"  review tables: {args.review}")


if __name__ == "__main__":
    main()
