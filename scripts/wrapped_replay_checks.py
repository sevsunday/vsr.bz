#!/usr/bin/env python3
"""Gate for the Wrapped gun camera clips. Called by scripts/check_wrapped.py.

    python scripts/wrapped_replay_checks.py --year 2026

A clip puts sentences on a card ("The Extractor+ was never built", "4 ships
in 8.2 seconds. Lost anyway."). Every one of them is read again here from
the processed match file, without scripts/wrapped_replays.py, and the gate
fails if the match file does not say the same:

1. On file. The clip list in community.json is the one in
   replays/index.json, every clip has its file and its pick, and every
   game model a clip asks for exists.
2. Who and where. The player is in that game on that side; the map, the
   format and the night are the game's.
3. Kills. Every kill the clip credits to the player is in the match
   file's kill feed at that moment, by that player, on that victim. A
   streak's count, span and "did not die" are counted again from the feed.
   A weapon named in a caption is one the player dealt damage with.
4. Denied build. The building was queued on the constructor's list by the
   other side when the clip says, the constructor's killer was an enemy,
   and "never built" means the feed holds no later build of it.
5. Result. A winner is only named when the host attested it (or it was
   adjudicated), and the seconds to the end are the game's.
6. Ranges. A streak kill's range is the distance between the two ships in
   the clip's own tracks.
7. Loadout. The ship is the one the player's track shows at the clip's
   last key moment. Every weapon listed is one the match file has the
   player firing or dealing damage with. A crate is in the pickup feed at
   that second, picked up by the player in that ship, named for the
   weapon and owned by the side the clip says. "Sniped from" is in the
   snipe feed: that player, that victim, that kind of ship, no more than
   ten seconds before the player's stay in the ship began.
8. Camera. scripts/wrapped_replay_camera_check.mjs runs the card's camera
   code and fails if the picture is upside down, mirrored, underground or
   loses the player (the proof clip shipped upside down once). Needs node.
"""
from __future__ import annotations

import argparse
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))

import match_format  # noqa: E402

ROOT = SCRIPTS.parent
PROCESSED = ROOT / "data" / "processed"
PICKS = SCRIPTS / "wrapped_replay_picks.json"
CAMERA_CHECK = SCRIPTS / "wrapped_replay_camera_check.mjs"
MODELS = ROOT / "data" / "models" / "geometry"

TICK_SLACK_SEC = 0.06        # a clip rounds times to hundredths; the feed is in ticks
RANGE_SLACK_M = 3.0
LETHAL_DAMAGE_SHARE = 0.8    # the player's damage must cover this share of the hull a fast kill took
CONSTRUCTOR_STEMS = {"ivcons_vsr", "fvcons_vsr", "evcons_vsr"}
RIDE_SLOTS = ("CANN", "GUN", "ROCK", "MORT", "SPEC", "SHIE")
TAKEN_WINDOW_SEC = 10.0      # a ship boarded this soon after its driver was sniped ...
TAKEN_RADIUS_M = 25.0        # ... and this near where the driver was sniped is that driver's ship


def _load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _stem(odf) -> str:
    s = (odf or "").lower()
    return s[:-4] if s.endswith(".odf") else s


def _night(iso: str) -> str:
    from datetime import datetime, timedelta
    from wrapped_corpus import NIGHT_SHIFT_HOURS
    return (datetime.fromisoformat(iso) - timedelta(hours=NIGHT_SHIFT_HOURS)).date().isoformat()


def _clip(clip: dict, bad) -> None:
    doc = _load(PROCESSED / f"{clip['game']}.json")
    m = doc["match"]
    rate, tick0 = float(m["tick_rate"]), int(m["tick_range"][0])
    sec = lambda tick: (tick - tick0) / rate  # noqa: E731
    near = lambda a, b: abs(a - b) <= TICK_SLACK_SEC  # noqa: E731

    # ---- who and where
    focus = clip["players"][clip["focus"]]
    rows = {str(r["steam64"]): r for r in doc["leaderboard"] if r.get("steam64") and not r.get("is_campod")}
    row = rows.get(str(focus["p"]))
    if row is None:
        bad(f"{focus['name']} ({focus['p']}) is not in the game")
        return
    side = match_format.slot_side(row.get("slot"))
    if side != clip["focus_side"] or row["name"] != focus["name"]:
        bad(f"the player is {row['name']} on side {side} in the match file, not {focus['name']} on side {clip['focus_side']}")
    side_of_name = {r["name"]: match_format.slot_side(r.get("slot")) for r in rows.values()}
    n1, n2 = match_format.side_counts(doc)
    if clip["format"] != f"{n1}v{n2}":
        bad(f"format {clip['format']} is {n1}v{n2} in the match file")
    if clip["night"] != _night(m["date"]):
        bad(f"night {clip['night']} is {_night(m['date'])} in the match file")
    if not (0 <= clip["t0"] < clip["t1"] <= m["duration_sec"] + 1):
        bad("the clip's window is outside the game")

    # ---- the clip is in order
    beats = clip["beats"]
    if [b["t"] for b in beats] != sorted(b["t"] for b in beats) or any(not (clip["t0"] <= b["t"] <= clip["t1"]) for b in beats):
        bad("beats are out of order or outside the window")
    cut = clip["cut"]
    if not cut or cut[0][0] != clip["t0"] or [c[0] for c in cut] != sorted(c[0] for c in cut) or any(c[1] <= 0 for c in cut):
        bad("the cut list does not start at the window, is out of order or holds a speed of zero")

    # ---- aim: a ship is turned onto a victim only while the clip also
    # holds its fire on that victim, and never past the target's death
    count = len(clip["players"])
    for sh, vi, a0, a1 in clip.get("aim") or []:
        who = f"aim {sh}>{vi} at {a0}"
        if not (0 <= sh < count) or not (-1 <= vi < count) or sh == vi:
            bad(f"{who}: no such shooter or victim")
            continue
        if not (clip["t0"] <= a0 < a1 <= clip["t1"]):
            bad(f"{who}: outside the window or of no length")
        if not any(f[0] == sh and f[1] == vi and f[2] - 0.01 <= a1 <= f[3] + 0.01 for f in clip["fire"]):
            bad(f"{who}: no fire on that victim when the stretch ends")
        if vi == -1 and (not clip.get("target") or sh != clip["focus"] or a1 > clip["target"]["kill_sec"] + 0.1):
            bad(f"{who}: aims at a target that is not there")

    # ---- kills
    feed = [dict(k, sec=sec(k["tick"])) for k in doc["kills"]["feed"]]
    mine = [k for k in clip["kills"] if k["k"] == clip["focus"]]
    for k in mine:
        hits = [f for f in feed if near(f["sec"], k["t"]) and f.get("killer") == focus["name"]]
        if k["v"] >= 0:
            victim = clip["players"][k["v"]]["name"]
            if not any(f.get("victim") == victim for f in hits):
                bad(f"no kill of {victim} by {focus['name']} at {k['t']} s in the kill feed")
        elif not any(_stem(f.get("victim_odf")) in CONSTRUCTOR_STEMS
                     and match_format.slot_side(f.get("victim_team")) not in (None, clip["focus_side"]) for f in hits):
            bad(f"no kill of an enemy constructor by {focus['name']} at {k['t']} s in the kill feed")

    # ---- weapons named in a caption: the player dealt damage with it in this game
    dealt = {name.split(" (")[0] for name, w in (row.get("weapon_breakdown") or {}).items() if (w or {}).get("dealt", 0) > 0}
    for b in beats:
        if b.get("weapon") and b["weapon"] not in dealt:
            bad(f"the caption at {b['t']} s names {b['weapon']}, which {focus['name']} dealt no damage with in the match file")

    # ---- result
    winner = m.get("winner") or {}
    result = clip["result"]
    confirmed = bool(winner.get("attested") or winner.get("adjudicated"))
    if result["confirmed"] != confirmed:
        bad(f"result.confirmed is {result['confirmed']}, the match file says {confirmed}")
    if winner.get("team") in (1, 2):
        fac = ((m.get("team_factions") or {}).get(str(winner["team"])) or {}).get("code")
        if result.get("won") != (winner["team"] == clip["focus_side"]) or result.get("winner_fac") != fac:
            bad("the winner in the clip is not the winner in the match file")
    elif result.get("won") is not None:
        bad("the clip names a winner and the match file has none")
    key_t = (clip["target"] or {}).get("kill_sec") if clip["kind"] == "denied_build" else (mine[-1]["t"] if mine else None)
    if key_t is not None and result.get("over_after_sec") != round(m["duration_sec"] - key_t):
        bad(f"over_after_sec is {result.get('over_after_sec')}, the game ran {round(m['duration_sec'] - key_t)} s past the kill")

    _loadout(clip, doc, sec, near, focus, row, side_of_name, bad)

    if clip["kind"] == "streak":
        _streak(clip, doc, feed, focus, row, side_of_name, mine, bad)
    elif clip["kind"] == "denied_build":
        _denied(clip, doc, sec, near, m, bad)
    elif clip["kind"] == "fast_kill":
        _fast(clip, feed, focus, row, mine, bad)
    else:
        bad(f"unknown kind {clip['kind']}")


def _loadout(clip, doc, sec, near, focus, row, side_of_name, bad) -> None:
    """The ship the clip follows and what is on it. A clip of a player on
    foot at its last key moment carries no loadout."""
    from wrapped_corpus import ShipNames, crate_name
    lo = clip.get("loadout")
    if lo is None:
        return
    ships = ShipNames((_load(PROCESSED / "ship_names.json") or {}).get("names") or {})
    label = lambda odf: (ships.family(odf) or (None, None))[1]  # noqa: E731
    m = doc["match"]
    key_t = clip["beats"][-1]["t"]
    k = min(len(focus["x"]) - 1, int(math.floor((key_t - clip["t0"]) * clip["hz"] + 1e-6)))
    stint = [r for r in focus["ship"] if r[0] <= k][-1]
    if stint[2] != lo["ship"] or (stint[1] or "")[:1] != lo["fac"]:
        bad(f"the loadout is for a {lo['ship']} ({lo['fac']}), the player's track has a {stint[2]} at {key_t} s")
    if not (0 <= lo["since_sec"] <= key_t):
        bad("the loadout's stay in the ship begins after the clip's last key moment")
    used = {name.split(" (")[0] for name, w in (row.get("weapon_breakdown") or {}).items()
            if (w or {}).get("shots", 0) > 0 or (w or {}).get("dealt", 0) > 0}
    slots = [w["slot"] for w in lo["weapons"]]
    if len(set(slots)) != len(slots) or any(s not in RIDE_SLOTS for s in slots):
        bad(f"the loadout lists hardpoint types {slots}: one weapon for each type a ship carries, no more")
    factions = m.get("team_factions") or {}
    pickups = [dict(p, sec=sec(p["tick"])) for p in (doc.get("pickups") or {}).get("feed") or []]
    for w in lo["weapons"]:
        if w["name"] not in used:
            bad(f"the loadout lists {w['name']}, which {focus['name']} neither fired nor dealt damage with in the match file")
        if not (lo["since_sec"] <= w["first_sec"] <= w["last_sec"] <= clip["t1"]):
            bad(f"{w['name']} is on the loadout outside the player's stay in the ship")
        crate = w.get("crate")
        if not crate:
            continue
        hit = next((p for p in pickups if near(p["sec"], crate["sec"]) and p.get("picker") == focus["name"]
                    and crate_name(p.get("powerup_name")) == w["name"]), None)
        if hit is None:
            bad(f"no {w['name']} crate picked up by {focus['name']} at {crate['sec']} s in the pickup feed")
            continue
        if label(hit.get("picker_odf")) != lo["ship"]:
            bad(f"the {w['name']} crate was picked up in a {label(hit.get('picker_odf'))}, not the {lo['ship']}")
        owner = (factions.get(str(match_format.slot_side(hit.get("powerup_team")))) or {}).get("code")
        if crate.get("fac") != owner:
            bad(f"the {w['name']} crate is marked {crate.get('fac')}, its owner in the pickup feed played {owner}")
        if not (lo["since_sec"] <= crate["sec"] <= w["first_sec"]):
            bad(f"the {w['name']} crate was not picked up during the stay, before the weapon first fired")
    taken = lo.get("taken")
    if taken:
        snipes = [dict(s, sec=sec(s["tick"])) for s in (doc.get("snipes") or {}).get("feed") or []]
        hit = next((s for s in snipes if near(s["sec"], taken["sec"]) and s.get("sniper") == focus["name"]
                    and s.get("victim") == taken["from"]), None)
        if hit is None:
            bad(f"no snipe of {taken['from']} by {focus['name']} at {taken['sec']} s in the snipe feed")
        elif label(hit.get("victim_odf")) != lo["ship"]:
            bad(f"{taken['from']} was sniped out of a {label(hit.get('victim_odf'))}, not a {lo['ship']}")
        if side_of_name.get(taken["from"]) in (None, clip["focus_side"]):
            bad(f"the ship is said to be taken from {taken['from']}, who is not on the other side")
        if taken.get("after_sec") != round(lo["since_sec"] - taken["sec"], 1) or not (0 < taken["after_sec"] <= TAKEN_WINDOW_SEC):
            bad(f"the ship was boarded {round(lo['since_sec'] - taken['sec'], 1)} s after the snipe, the clip says {taken.get('after_sec')}")
        if not (0 <= taken.get("within_m", -1) <= TAKEN_RADIUS_M):
            bad(f"the ship was boarded {taken.get('within_m')} m from the snipe: too far to call it the same ship")


def _fast(clip, feed, focus, row, mine, bad) -> None:
    """One ship from full hull to destroyed. The kill is in the feed (checked
    above); here the clip's own tracks must show the ship at its full hull
    when the clip says it was, and every number on the plate must hang
    together. That it is the year's fastest rests on the scan the pick
    carries (scripts/wrapped_replay_scan.py), which only a pass over every
    raw recording can repeat."""
    result = clip["result"]
    kill_beats = [b for b in clip["beats"] if b["key"] == "kill"]
    if len(mine) != 1 or len(kill_beats) != 1 or (kill_beats[0]["t"], kill_beats[0]["v"]) != (mine[0]["t"], mine[0]["v"]):
        bad("a fast kill needs exactly one kill by the player, captioned once")
        return
    kt, vi = mine[0]["t"], mine[0]["v"]
    victim = clip["players"][vi]
    if result.get("victim") != vi or victim["side"] == clip["focus_side"] or clip.get("watch") != [vi]:
        bad("the result, the watch list and the kill do not name the same enemy player")
    hit = next((f for f in feed if abs(f["sec"] - kt) <= TICK_SLACK_SEC and f.get("victim") == victim["name"]), None)
    if hit and hit.get("is_pilot_victim"):
        bad("the kill feed says the victim was on foot")
    # The ship and its full hull, from the victim's own track in the clip.
    hz, t0 = clip["hz"], clip["t0"]
    k = min(len(victim["hp"]) - 1, int(math.floor((kt - result["full_to_dead_sec"] - t0) * hz + 1e-6)))
    stint = [r for r in victim["ship"] if r[0] <= k][-1]
    if stint[4] != result.get("full_hull") or stint[2] != result.get("ship") or kill_beats[0].get("ship") != stint[2]:
        bad(f"the clip says a {result.get('ship')} with {result.get('full_hull')} hull, the victim's track has a {stint[2]} with {stint[4]}")
    if victim["hp"][k] is None or victim["hp"][k] < result["full_hull"] - 1:
        bad(f"the victim's hull reads {victim['hp'][k]} at {t0 + k / hz:.1f} s, not the full {result['full_hull']}")
    tick = result.get("tick_sec") or 0
    if not (tick > 0 and result["full_to_dead_sec"] >= tick - 1e-9):
        bad("full_to_dead_sec is shorter than the gap between two readings")
    if result.get("hits", 0) < 1 or result.get("damage", 0) < LETHAL_DAMAGE_SHARE * result["full_hull"]:
        bad(f"{result.get('hits')} hits for {result.get('damage')} damage do not account for a hull of {result['full_hull']}")
    if result.get("weapon") != kill_beats[0].get("weapon"):
        bad("the plate and the kill caption name different weapons")
    died = [f for f in feed if f.get("victim") == focus["name"] and clip["t0"] <= f["sec"] <= clip["t1"]]
    if result.get("own_deaths") != len(died):
        bad(f"own_deaths is {result.get('own_deaths')}, the kill feed has {len(died)} in the window")
    if bool(result.get("as_commander")) != bool(row.get("is_commander")):
        bad(f"as_commander is {result.get('as_commander')}, the match file says {row.get('is_commander')}")
    scan = result.get("scan")
    if scan is not None and not (scan.get("games", 0) > 0 and scan.get("deaths", 0) > 0 and scan.get("next_sec", 0) >= result["full_to_dead_sec"]):
        bad("the scan says another ship was lost faster, or counts nothing")
    # A jump caption: the player's own track moves that far between two samples.
    me = clip["players"][clip["focus"]]
    for b in clip["beats"]:
        if b["key"] != "jump":
            continue
        j = int(round((b["t"] - t0) * hz))
        far = max((math.dist((me["x"][a] / 10, me["y"][a] / 10, me["z"][a] / 10), (me["x"][a + 1] / 10, me["y"][a + 1] / 10, me["z"][a + 1] / 10))
                   for a in range(max(0, j - 2), min(len(me["x"]) - 1, j + 1)) if me["x"][a] is not None and me["x"][a + 1] is not None), default=0)
        if abs(far - b["dist_m"]) > 15:
            bad(f"the jump at {b['t']} s is captioned {b['dist_m']} m, the track moves {far:.0f} m")


def _streak(clip, doc, feed, focus, row, side_of_name, mine, bad) -> None:
    result = clip["result"]
    kill_beats = [b for b in clip["beats"] if b["key"] == "kill"]
    if not mine or len(kill_beats) != len(mine) or result.get("kills") != len(mine):
        bad(f"{len(kill_beats)} kill captions, {len(mine)} kills, result.kills {result.get('kills')}")
        return
    if [(b["t"], b["v"]) for b in kill_beats] != [(k["t"], k["v"]) for k in mine]:
        bad("the kill captions do not name the kills in the clip, in order")
    first, last = mine[0]["t"], mine[-1]["t"]
    counted = [f for f in feed if f.get("killer") == focus["name"] and first - TICK_SLACK_SEC <= f["sec"] <= last + TICK_SLACK_SEC
               and side_of_name.get(f.get("victim")) not in (None, clip["focus_side"]) and not f.get("is_pilot_victim")]
    if len(counted) != result["kills"]:
        bad(f"the kill feed has {len(counted)} enemy player ships killed by {focus['name']} in the streak, the clip says {result['kills']}")
    if result.get("span_sec") != round(last - first, 1):
        bad(f"span_sec is {result.get('span_sec')}, first to last kill is {round(last - first, 1)} s")
    died = [f for f in feed if f.get("victim") == focus["name"] and clip["t0"] <= f["sec"] <= clip["t1"]]
    if result.get("own_deaths") != len(died):
        bad(f"own_deaths is {result.get('own_deaths')}, the kill feed has {len(died)} in the window")
    if bool(result.get("as_commander")) != bool(row.get("is_commander")):
        bad(f"as_commander is {result.get('as_commander')}, the match file says {row.get('is_commander')}")
    # Where the ships fell: counted again from the kill marks, the match
    # file's base centres and the site's base radius.
    from wrapped_corpus import BASE_RADIUS_MAX, BASE_RADIUS_MIN, BASE_RADIUS_SHARE
    pos = doc["positioning"]
    rad = max(BASE_RADIUS_MIN, min(BASE_RADIUS_MAX, BASE_RADIUS_SHARE * float(pos.get("base_separation") or 0.0)))
    marks = {round(k["t"], 2): k for k in clip["kills"] if k["k"] == clip["focus"]}
    for name, side in (("in_own_base", clip["focus_side"]), ("in_enemy_base", 3 - clip["focus_side"])):
        c = (pos["team_base"].get(str(side)) or {}).get("centroid")
        n = sum(1 for b in kill_beats if c and round(b["t"], 2) in marks
                and math.hypot(marks[round(b["t"], 2)]["x"] - c["x"], marks[round(b["t"], 2)]["z"] - c["z"]) <= rad)
        if result.get(name) != n:
            bad(f"{name} is {result.get(name)}, {n} of the kills fell within {rad:.0f} m of side {side}'s base")
    if result.get("base_radius_m") != round(rad):
        bad(f"base_radius_m is {result.get('base_radius_m')}, the site's base radius for this map is {rad:.0f} m")
    # Range: the two ships in the clip's own tracks, the victim where it was last seen.
    hz, t0 = clip["hz"], clip["t0"]
    def at(pi: int, t: float):
        p = clip["players"][pi]
        k = min(len(p["x"]) - 1, int(math.floor((t - t0) * hz + 1e-6)))
        while k >= 0 and p["x"][k] is None:
            k -= 1
        return None if k < 0 else (p["x"][k] / 10, p["y"][k] / 10, p["z"][k] / 10)
    for b in kill_beats:
        a, v = at(clip["focus"], b["t"]), at(b["v"], b["t"])
        if a and v and abs(math.dist(a, v) - b["range_m"]) > RANGE_SLACK_M:
            bad(f"kill {b['n']} is captioned at {b['range_m']} m, the tracks put the ships {math.dist(a, v):.0f} m apart")
        if clip["players"][b["v"]]["side"] == clip["focus_side"]:
            bad(f"kill {b['n']} is on the player's own side")


def _denied(clip, doc, sec, near, m, bad) -> None:
    tg, result = clip["target"], clip["result"]
    if not tg:
        bad("a denied build without a target")
        return
    # The target's hull only ever falls, from no more than full to nothing at the kill.
    hull = tg.get("hull")
    if hull:
        left = hull["left"]
        if not left or hull["max"] <= 0 or left[0][1] > hull["max"] or left[-1] != [tg["kill_sec"], 0]:
            bad("the target's hull does not start within its full hull or does not end at nothing on the kill")
        if any(b[1] > a[1] or b[0] < a[0] for a, b in zip(left, left[1:])):
            bad("the target's hull rises or runs backwards")
    victim_side = 3 - clip["focus_side"]
    q = tg["queued"]
    builds = [dict(b, sec=sec(b["tick"])) for b in doc["builds"]["feed"]
              if b.get("producer") == "constructor" and b.get("team") == victim_side and _stem(b.get("odf")) == _stem(q["odf"])]
    if not any(b["type"] == "queue" and near(b["sec"], q["sec"]) for b in builds):
        bad(f"no queue of {q['odf']} by side {victim_side}'s constructor at {q['sec']} s in the build feed")
    if not (q["sec"] < tg["kill_sec"]):
        bad("the building was queued after the constructor died")
    started = [b for b in builds if b["type"] == "build" and q["sec"] <= b["sec"] <= tg["kill_sec"]]
    if started:
        bad(f"the build feed has {q['odf']} built at {started[0]['sec']:.1f} s, before the kill: it was not waiting")
    later = [b for b in builds if b["type"] == "build" and b["sec"] > tg["kill_sec"]]
    if bool(result.get("never_built")) != (not later):
        bad(f"never_built is {result.get('never_built')}, the build feed has {len(later)} later build(s) of {q['odf']}")
    if result.get("queue_to_kill_sec") != round(tg["kill_sec"] - q["sec"], 1):
        bad(f"queue_to_kill_sec is {result.get('queue_to_kill_sec')}, order to kill is {round(tg['kill_sec'] - q['sec'], 1)} s")
    leader = ((m.get("team_leaders") or {}).get(str(victim_side)) or {}).get("s64")
    if str(q.get("by")) != str(leader):
        bad(f"the order is credited to {q.get('by')}, side {victim_side}'s commander is {leader}")
    fac = ((m.get("team_factions") or {}).get(str(victim_side)) or {}).get("code")
    if tg.get("fac") != fac:
        bad(f"the constructor is marked {tg.get('fac')}, side {victim_side} played {fac}")
    if not (tg["fix"]["hits"] >= 3 and 0 < tg["fix"]["within_m"] <= 25):
        bad(f"the constructor is placed from {tg['fix']['hits']} hits to within {tg['fix']['within_m']} m: too loose to draw")


def camera(year: int, problems: list[str]) -> None:
    node = shutil.which("node")
    if not node:
        problems.append("replays: node is not installed, so the camera orientation test did not run")
        return
    run = subprocess.run([node, str(CAMERA_CHECK), str(year)], capture_output=True, text=True, cwd=ROOT)
    lines = [ln for ln in run.stdout.splitlines() if ln.strip()]
    if run.returncode != 0:
        for ln in (lines[:-1] or [run.stderr.strip()[-300:] or "the camera test crashed"])[:8]:
            problems.append(f"replays: camera: {ln}")


def check(year: int, community: dict, problems: list[str]) -> None:
    """Append one line per problem. A year with no clips passes."""
    folder = PROCESSED / "wrapped" / str(year) / "replays"
    listed = community.get("replays") or []
    if not (folder / "index.json").exists():
        if listed:
            problems.append("replays: community.json lists clips and replays/index.json is missing")
        return
    index = _load(folder / "index.json")["clips"]
    if listed != index:
        problems.append("replays: the clip list in community.json is not replays/index.json (run scripts/build_wrapped.py)")
    picks = {p["id"] for p in (_load(PICKS).get(str(year)) or [])} if PICKS.exists() else set()
    if picks != {r["id"] for r in index}:
        problems.append(f"replays: picks {sorted(picks)} and built clips {sorted(r['id'] for r in index)} differ "
                        "(run scripts/wrapped_replays.py)")
    on_disk = {p.stem for p in folder.glob("*.json")} - {"index"}
    if on_disk != {r["id"] for r in index}:
        problems.append(f"replays: clip files {sorted(on_disk)} are not the index's {sorted(r['id'] for r in index)}")
    for row in index:
        path = folder / f"{row['id']}.json"
        if not path.exists():
            continue
        clip = _load(path)
        bad = lambda text, cid=row["id"]: problems.append(f"replays: {cid}: {text}")  # noqa: E731
        for key in ("kind", "game", "night", "format"):
            if row.get(key) != clip.get(key):
                bad(f"the index says {key} {row.get(key)}, the clip says {clip.get(key)}")
        if row.get("map") != clip["map"]["title"] or row.get("p") != clip["players"][clip["focus"]]["p"]:
            bad("the index names another map or player than the clip")
        res = clip["result"]
        where = ("own_base" if res.get("kills") and res.get("in_own_base") == res["kills"]
                 else "enemy_base" if res.get("kills") and res.get("in_enemy_base") == res["kills"] else None)
        if row.get("where") != where:
            bad(f"the index says where {row.get('where')}, the clip's kills say {where}")
        try:
            _clip(clip, bad)
        except (KeyError, TypeError, ValueError, OSError) as err:
            bad(f"could not be checked against its match file: {err!r}")
        if MODELS.is_dir():
            stems = {s.get("model") for s in clip["structs"]} | {(clip.get("target") or {}).get("model")}
            stems |= {r[3] for p in clip["players"] for r in p["ship"] if len(r) > 3}
            for stem in sorted(s for s in stems if s):
                if not (MODELS / f"{stem}.glb").exists():
                    bad(f"model {stem}.glb is not in data/models/geometry")
    camera(year, problems)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--year", type=int, required=True)
    args = ap.parse_args()
    problems: list[str] = []
    check(args.year, _load(PROCESSED / "wrapped" / str(args.year) / "community.json"), problems)
    if problems:
        print(f"FAIL: {len(problems)} problem(s) in the Wrapped {args.year} gun camera clips")
        for p in problems:
            print("  " + p)
        return 1
    print(f"ok: Wrapped {args.year} gun camera clips")
    return 0


if __name__ == "__main__":
    sys.exit(main())
