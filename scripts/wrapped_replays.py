#!/usr/bin/env python3
"""Gun camera clips for the Wrapped page, cut from the raw recordings.

A clip is a short stretch of one game replayed as a moving map plate:
where every player was, ten times a second, with the kills and the hits
that the recording logged in that stretch. The moments are picked by hand
(scripts/wrapped_replay_picks.json); this script only reads what the
recording holds for each pick and refuses a pick whose story the data does
not back. Nothing here is assumed.

What a recording can and cannot give a clip:

  * Player positions come from the update ticks (20 a second). A dead
    player's position reads as the map origin until the respawn, so those
    samples are dropped.
  * The orientation field is empty in every recording. A clip carries no
    facing; the page points a ship along its direction of travel. The one
    exception is a ship landing straight shots: those leave along the
    nose, so while its hits arrive the nose was on what it hit (`aim`).
    Guided missiles and mines find their own way and say nothing about
    the nose, and neither does the splash of an explosion.
  * An AI unit (a constructor) has no position. Every hit on it carries
    the range from the shooter, and that range is within about a metre of
    the truth, so the target is fixed where the ranges close: at the
    shooter's position on the closest hit when that hit is nearer than
    CLOSE_FIX_M, else by least squares over all the hits. The clip says
    which and how far off it can be.
  * Hits keep arriving for a few seconds after a unit is destroyed, with
    ranges measured to the map origin. Hits after the kill are dropped.
  * A player's hull is in every update tick. An AI unit's is not: the
    constructor's hull is its full hull from the game files less every
    point of damage the recording logged against it, and the clip carries
    it only when that damage adds up to the full hull by the kill
    (nothing repaired it, nothing went unlogged).
  * Nothing logs what a ship has mounted. A clip's loadout is what the
    recording shows the picked player's ship doing: every shot is logged
    with its ordnance, so for each hardpoint type the loadout names the
    weapon fired last during the player's unbroken stay in that ship (a
    stay ends when the ship changes, the player dies or drops out of the
    update ticks). A jump device fires no shot, so it is listed only when
    the clip caught the jump (see fast_kill). A weapon that never fired
    is not listed. A crate the player picked up during the
    stay, named for the weapon and picked up before its first shot, is
    where that weapon came from, and the crate's owner gives its faction.
  * Nothing says which ship a player boards either. A ship counts as
    taken from an enemy when the picked player sniped that enemy out of
    the same kind of ship no more than TAKEN_WINDOW_SEC before the stay
    began, no more than TAKEN_RADIUS_M from where the stay began. The
    clip carries both numbers.

Three kinds of clip:

  denied_build  the picked player kills an enemy constructor while that
                side has a building queued and not yet started. The build
                feed supplies what was queued and whether it was ever
                built afterwards.
  streak        the picked player's kills on enemy players' ships inside
                the window, each with the range it was made at.
  fast_kill     one enemy player's ship taken from a full-hull reading to
                destroyed by the picked player, timed between the two
                (update ticks are a twentieth of a second apart). The pick
                carries what scripts/wrapped_replay_scan.py found for the
                year, so the card can say where the kill ranks.

Output: data/processed/wrapped/<year>/replays/<id>.json and an index.json
beside them. Like wrapped_loadouts.py this is a one-shot that needs the
raw recordings under data/sessions/. The gate (scripts/check_wrapped.py,
through wrapped_replay_checks.py) re-reads every clip's facts from the
match files.

Usage:
    python scripts/wrapped_replays.py --year 2026
"""
from __future__ import annotations

import argparse
import base64
import bisect
import json
import math
import struct
import sys
from collections import defaultdict
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))

import process_stats as ps  # noqa: E402
import match_format  # noqa: E402
from wrapped_corpus import (  # noqa: E402
    BASE_RADIUS_MAX, BASE_RADIUS_MIN, BASE_RADIUS_SHARE, FACTION_NAMES, ShipNames, canon_id,
    crate_name, is_pilot_odf, stem, weapon_family, weapon_slot_map,
)

PROCESSED = ps.PROJECT_ROOT / "data" / "processed"
RENDER_DIR = ps.PROJECT_ROOT / "data" / "render"
PICKS = SCRIPTS / "wrapped_replay_picks.json"

SCHEMA_VERSION = 1
HZ = 10                   # track samples a second kept in a clip
TERRAIN_PAD_M = 380.0     # terrain kept around everything the clip shows
TERRAIN_MAX_CELLS = 160   # a side of the terrain grid is never longer than this
FIRE_GAP_SEC = 0.6        # damage events closer than this are one burst of fire
AIM_GAP_SEC = 1.5         # straight-shot hits on one victim closer than this are one stretch of aiming
AIM_LEAD_SEC = 0.3        # the nose was on the victim this long before the first hit landed (the shot's flight)
# Ordnance classes that steer themselves or are left lying: a hit by one
# does not say where the ship's nose pointed.
JUMP_MIN_M = 100.0        # a live ship that moves this far in one tick used a jump device
HULL_SUM_LOW, HULL_SUM_HIGH = 0.97, 1.15   # logged damage over full hull at the kill: the last hit overshoots
SELF_GUIDED = {"thermalmissile", "imagemissile", "radarmissile", "lasermissile",
               "popper", "radarpopper", "laserpopper", "seismic"}
CLOSE_FIX_M = 15.0        # a hit this close fixes the target at the shooter
RANGE_MAX_M = 450.0       # a hit range past this is not a hit on a live unit
CANCEL_AT_DEATH_SEC = 1.5 # a cancel this close to the kill is the kill, not an order
LETHAL_WINDOW_SEC = 5.0   # damage this close before a kill names the weapon
LETHAL_SHARE = 0.8        # ... when one weapon did this share of it
CONSTRUCTOR_STEMS = {"ivcons_vsr", "fvcons_vsr", "evcons_vsr"}
RIDE_GAP_SEC = 5.0        # a player missing from the update ticks this long starts a new stay in a ship
RIDE_SLOTS = ("CANN", "GUN", "ROCK", "MORT", "SPEC", "SHIE")   # hardpoint types a loadout lists, in this order
TAKEN_WINDOW_SEC = 10.0   # a ship boarded this soon after the player sniped its driver ...
TAKEN_RADIUS_M = 25.0     # ... and this near where the driver was sniped is that driver's ship


class PickError(Exception):
    """The recording does not back the pick."""


def _load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def base_radius(separation: float) -> float:
    return max(BASE_RADIUS_MIN, min(BASE_RADIUS_MAX, BASE_RADIUS_SHARE * separation))


class Terrain:
    """A map's height sheet (data/render/<map>.3d.json). Row 0 is the south
    edge; vertex (cx, cz) sits at the origin plus (cx, cz) cells."""

    def __init__(self, map_file: str):
        key = Path(map_file).stem.lower()
        doc = _load(RENDER_DIR / f"{key}.3d.json")
        hm = doc["heightmap"]
        if hm.get("encoding") != "int16_le_base64":
            raise PickError(f"{key}: heightmap encoding {hm.get('encoding')}")
        self.key, self.title = key, doc.get("map_name") or key
        self.nx, self.nz = int(hm["cells_x"]), int(hm["cells_z"])
        raw = base64.b64decode(hm["data"])
        self.vals = struct.unpack(f"<{self.nx * self.nz}h", raw[: self.nx * self.nz * 2])
        self.scale, self.base = float(hm.get("scale") or 1.0), float(hm.get("base_offset_m") or 0.0)
        self.ox, self.oz = float(hm["world_origin"]["x"]), float(hm["world_origin"]["z"])
        self.cell = float(hm["cell_meters_x"])

    def height(self, x: float, z: float) -> float:
        u, v = (x - self.ox) / self.cell, (z - self.oz) / self.cell
        u = min(max(u, 0.0), self.nx - 1.001)
        v = min(max(v, 0.0), self.nz - 1.001)
        i, j = int(u), int(v)
        fx, fz = u - i, v - j
        h = lambda cx, cz: self.vals[cz * self.nx + cx] * self.scale + self.base  # noqa: E731
        return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fz) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fz

    def crop(self, x0: float, x1: float, z0: float, z1: float) -> dict:
        """Heights on a square grid over the box, in decimetres."""
        step = self.cell * 2
        while max(x1 - x0, z1 - z0) / step > TERRAIN_MAX_CELLS:
            step += self.cell
        gx0, gz0 = math.floor(x0 / step) * step, math.floor(z0 / step) * step
        nx, nz = int(math.ceil((x1 - gx0) / step)) + 1, int(math.ceil((z1 - gz0) / step)) + 1
        h = [round(self.height(gx0 + i * step, gz0 + j * step) * 10) for j in range(nz) for i in range(nx)]
        return {"x0": gx0, "z0": gz0, "step": step, "nx": nx, "nz": nz, "h": h}


def fix_target(shots: list[tuple[float, float, float]]) -> tuple[float, float, str, float]:
    """Where a unit with no recorded position stood, from (shooter x,
    shooter z, range) of the hits on it. Returns (x, z, method, within_m)."""
    sx, sz, near = min(shots, key=lambda s: s[2])
    if near <= CLOSE_FIX_M:
        return sx, sz, "closest_hit", round(near, 1)
    # Least squares for a unit that stood still, by Gauss-Newton from the closest hit.
    x, z = sx, sz
    for _ in range(40):
        a = b = c = gx = gz = 0.0
        for px, pz, r in shots:
            d = math.hypot(x - px, z - pz) or 1e-6
            jx, jz, e = (x - px) / d, (z - pz) / d, d - r
            a += jx * jx; b += jx * jz; c += jz * jz; gx += jx * e; gz += jz * e
        det = a * c - b * b
        if abs(det) < 1e-9:
            break
        dx, dz = (c * gx - b * gz) / det, (a * gz - b * gx) / det
        x, z = x - dx, z - dz
        if math.hypot(dx, dz) < 0.01:
            break
    rms = math.sqrt(sum((math.hypot(x - px, z - pz) - r) ** 2 for px, pz, r in shots) / len(shots))
    return x, z, "least_squares", round(max(rms, 1.0), 1)


def build_clip(pick: dict, year: int, ships: ShipNames, resolve, raw_paths: dict, straight, full_hull, slot_of) -> dict:
    doc = _load(PROCESSED / f"{pick['match']}.json")
    m = doc["match"]
    rate, tick0 = float(m["tick_rate"]), int(m["tick_range"][0])
    sec = lambda tick: (tick - tick0) / rate  # noqa: E731
    odf_name = {stem(k): v for k, v in (doc.get("odf_map") or {}).items()}
    n1, n2 = match_format.side_counts(doc)
    t0, t1 = float(pick["start"]), float(pick["end"])
    if not (0 <= t0 < t1 <= m["duration_sec"] + 1):
        raise PickError("window is outside the game")

    # Who is who. The raw recording keys players by steam64; an account the
    # match file rerouted onto another is folded the same way.
    rows = [r for r in doc["leaderboard"] if r.get("steam64") and not r.get("is_campod")]
    reroute = {int(r["rerouted_from"]["steam64"]): int(r["steam64"])
               for r in rows if r.get("rerouted_from") and r["rerouted_from"].get("steam64")}
    by_s64 = {int(r["steam64"]): r for r in rows}
    side_of = {s: match_format.slot_side(r.get("slot")) for s, r in by_s64.items()}
    fac = {s: ((m.get("team_factions") or {}).get(str(s)) or {}).get("code") for s in (1, 2)}
    focus_s64 = int(pick["player"])
    if focus_s64 not in by_s64:
        raise PickError(f"player {focus_s64} is not in the game")
    focus_side = side_of[focus_s64]
    order = sorted(by_s64, key=lambda s: (side_of[s] != focus_side, s != focus_s64, by_s64[s]["name"].lower()))
    idx = {s: i for i, s in enumerate(order)}
    who = lambda s: reroute.get(int(s), int(s)) if s else 0  # noqa: E731

    path = raw_paths.get((m.get("submitter"), m.get("source_file"))) or raw_paths.get((None, m.get("source_file")))
    if path is None:
        raise PickError("no raw recording on disk")
    session, _schema = ps.load_session(path)

    # One pass over the window.
    a_tick, b_tick = tick0 + int(t0 * rate), tick0 + int(math.ceil(t1 * rate))
    n = int(round((t1 - t0) * HZ)) + 1
    track = {s: {"x": [None] * n, "y": [None] * n, "z": [None] * n, "hp": [None] * n, "odf": [None] * n} for s in order}
    damage, hits, deaths, shots_fired = [], [], [], []
    fine: dict[int, list] = defaultdict(list)       # every update tick: (second, hull, ship, x, y, z), alive only
    before: dict[int, float] = defaultdict(float)   # damage logged on each unit before the window opens
    # The picked player's story from the start of the game to the end of the window: ships
    # boarded, shots, snipes, crates and deaths. The loadout is read from it further down.
    story: list[tuple] = []
    stood: dict[int, tuple[float, float, float]] = {}   # where each player last was
    riding, ride_seen = None, -1e9
    for ev in session.event_stream:
        kind = ev.WhichOneof("event_type")
        if kind is None:
            continue
        x = getattr(ev, kind)
        if x.tick <= b_tick:
            ts = sec(x.tick)
            if kind == "update_tick":
                for p in x.players:
                    s = who(p.player)
                    if s not in by_s64 or abs(p.position.x) + abs(p.position.z) < 1e-3:
                        continue
                    stood[s] = (p.position.x, p.position.y, p.position.z)
                    if s == focus_s64:
                        if stem(p.odf) != riding or ts - ride_seen > RIDE_GAP_SEC:
                            riding = stem(p.odf)
                            story.append(("ship", ts, riding, stood[s]))
                        ride_seen = ts
            elif kind == "bullet_init":
                if who(getattr(x, "shooter", 0)) == focus_s64:
                    story.append(("fired", ts, x.ordnance_odf))
            elif kind == "unit_sniped":
                if who(x.shooter) == focus_s64:
                    story.append(("sniped", ts, who(x.victim), stem(x.victim_odf), stood.get(who(x.victim))))
            elif kind == "pickup_powerup":
                if who(x.picker) == focus_s64:
                    story.append(("crate", ts, stem(x.powerup_odf), x.powerup_team))
            elif kind == "unit_destroyed":
                if who(x.victim) == focus_s64:
                    story.append(("died", ts))
                    riding = None
        if x.tick < a_tick:
            if kind == "damage_dealt":
                before[x.victim_handle] += x.amount
            elif kind == "unit_destroyed":
                before.pop(x.victim_handle, None)
        if not (a_tick <= x.tick <= b_tick):
            continue
        t = sec(x.tick)
        if kind == "update_tick":
            for p in x.players:
                if who(p.player) in track and abs(p.position.x) + abs(p.position.z) >= 1e-3:
                    fine[who(p.player)].append((t, p.health, stem(p.odf), p.position.x, p.position.y, p.position.z))
            k = (t - t0) * HZ
            if abs(k - round(k)) > 1e-6:
                continue
            k = int(round(k))
            for p in x.players:
                s = who(p.player)
                if s not in track or not (0 <= k < n):
                    continue
                if abs(p.position.x) + abs(p.position.z) < 1e-3:
                    continue    # dead: the recorder parks the player at the origin
                tr = track[s]
                tr["x"][k], tr["y"][k], tr["z"][k] = p.position.x, p.position.y, p.position.z
                tr["hp"][k], tr["odf"][k] = p.health, stem(p.odf)
        elif kind == "damage_dealt":
            damage.append((t, who(x.shooter), who(x.victim), stem(x.victim_odf), x.victim_handle,
                           x.ordnance_odf, x.amount))
        elif kind == "bullet_init":
            shots_fired.append((t, who(x.shooter), x.ordnance_odf))
        elif kind == "bullet_hit":
            hits.append((t, who(x.shooter), who(x.victim), stem(x.victim_odf), x.distance_to_target))
        elif kind == "unit_destroyed":
            deaths.append((t, x.tick, who(x.killer), who(x.victim), stem(x.victim_odf), x.victim_handle))

    def at(s: int, t: float, back: float = 0.0):
        """The player's last recorded position at or before t - back."""
        tr = track[s]
        k = min(n - 1, int(math.floor((t - back - t0) * HZ + 1e-6)))
        while k >= 0 and tr["x"][k] is None:
            k -= 1
        return None if k < 0 else (tr["x"][k], tr["y"][k], tr["z"][k], t0 + k / HZ)

    if all(v is None for v in track[focus_s64]["x"]):
        raise PickError("the player has no recorded position in the window")

    # ---- the story ----
    feed = {(k["tick"], k.get("victim_handle")): k for k in doc["kills"]["feed"]}
    # Recordings before 2026-11-11 carry no unit handles: there a kill is found by tick and victim.
    feed_named = {(k["tick"], k.get("victim")): k for k in doc["kills"]["feed"]}

    def fed(ktick: int, vhandle: int, victim_s64: int):
        return feed.get((ktick, vhandle)) or feed_named.get((ktick, (by_s64.get(victim_s64) or {}).get("name")))
    winner = (m.get("winner") or {})
    result = {"won": None, "confirmed": bool(winner.get("attested") or winner.get("adjudicated"))}
    if winner.get("team") in (1, 2):
        result["won"] = winner["team"] == focus_side
        result["winner_fac"] = fac[winner["team"]]
    beats, target, show_pts, lone_aim = [], None, [], None
    focus_row = by_s64[focus_s64]
    kills_out = []

    def weapon_of(t: float, victim_s64: int = 0, handle: int = 0) -> str | None:
        by: dict[str, float] = defaultdict(float)
        for dt, sh, vic, _vo, vh, ordn, amt in damage:
            if sh != focus_s64 or not (t - LETHAL_WINDOW_SEC <= dt <= t + 0.05):
                continue
            if (victim_s64 and vic == victim_s64) or (handle and vh == handle):
                by[weapon_family(resolve(ordn))] += amt
        total = sum(by.values())
        if not total:
            return None
        name, top = max(by.items(), key=lambda kv: kv[1])
        return name if top / total >= LETHAL_SHARE else None

    if pick["kind"] == "denied_build":
        mine = [d for d in deaths if d[2] == focus_s64 and d[4] in CONSTRUCTOR_STEMS]
        if len(mine) != 1:
            raise PickError(f"{len(mine)} constructor kills by the player in the window, wanted exactly 1")
        kt, ktick, _k, _v, kodf, khandle = mine[0]
        row = feed.get((ktick, khandle))
        if not row or row.get("killer") != focus_row["name"]:
            raise PickError("the constructor kill is not in the match file's kill feed")
        victim_side = match_format.slot_side(row.get("victim_team"))
        if victim_side == focus_side or victim_side not in (1, 2):
            raise PickError("the constructor was not the enemy's")
        # What that side had queued and not started when it died.
        queue = []
        later_builds = defaultdict(list)
        for b in doc["builds"]["feed"]:
            if b.get("producer") != "constructor" or b.get("team") != victim_side:
                continue
            bt, odf = sec(b["tick"]), stem(b.get("odf"))
            if bt <= kt + CANCEL_AT_DEATH_SEC:
                if b["type"] == "queue":
                    if not any(q[1] == odf and abs(q[0] - bt) < 0.05 for q in queue):   # the feed can repeat a tick
                        queue.append((bt, odf, b.get("name")))
                elif b["type"] == "build" or (b["type"] == "cancel" and kt - bt > CANCEL_AT_DEATH_SEC):
                    hit = next((q for q in queue if q[1] == odf), None)
                    if hit:
                        queue.remove(hit)
            elif b["type"] == "build":
                later_builds[odf].append(bt)
        if len(queue) != 1:
            raise PickError(f"{len(queue)} buildings queued and unstarted at the kill, wanted exactly 1")
        qt, qodf, qname = queue[0]
        built_later = later_builds.get(qodf)
        any_later = sorted(t for ts in later_builds.values() for t in ts)
        # Where it stood.
        on_it = [(ht, d) for ht, sh, _vic, vodf, d in hits
                 if sh == focus_s64 and vodf == kodf and ht <= kt + 0.05 and 0 < d <= RANGE_MAX_M]
        if len(on_it) < 3:
            raise PickError("too few recorded hits to place the constructor")
        shots = []
        for ht, d in on_it:
            p = at(focus_s64, ht)
            if p:
                shots.append((p[0], p[2], d))
        tx, tz, method, within = fix_target(shots)
        terrain = Terrain(m["map"])
        target = {
            "name": odf_name.get(kodf) or "Constructor", "fac": fac[victim_side], "model": model_of(kodf),
            "x": round(tx, 1), "y": round(terrain.height(tx, tz) + 2.0, 1), "z": round(tz, 1),
            "fix": {"method": method, "within_m": within, "hits": len(shots)},
            "kill_sec": round(kt, 2),
            "queued": {"name": weapon_family(qname or odf_name.get(qodf) or qodf), "odf": qodf, "sec": round(qt, 2),
                       "by": canon_id((m["team_leaders"].get(str(victim_side)) or {}).get("s64"), None)},
            "range": _thin([(round(ht, 2), round(d, 1)) for ht, d in on_it], 0.2),
        }
        # Its hull: full hull less everything logged against it, if that adds up.
        full = full_hull(kodf)
        taken = before.get(khandle, 0.0)
        steps = [(t0, taken)]
        for dt, _sh, _vic, _vo, vh, _ordn, amt in damage:
            if vh == khandle and dt <= kt + 0.05:
                taken += amt
                steps.append((dt, taken))
        if full and HULL_SUM_LOW * full <= taken <= HULL_SUM_HIGH * full:
            left = _thin([(round(t, 2), max(0, round(full - got))) for t, got in steps if t < kt - 0.05], 0.1)
            target["hull"] = {"max": round(full), "left": left + [[round(kt, 2), 0]]}
        else:
            target["hull"] = None
        show_pts.append((tx, tz))
        first_t, first_d = on_it[0]
        weapon = weapon_of(kt, handle=khandle)
        # When the player last left their own base before the first hit.
        base = (doc["positioning"]["team_base"].get(str(focus_side)) or {}).get("centroid")
        left = None
        if base:
            rad = base_radius(float(doc["positioning"].get("base_separation") or 0.0))
            tr = track[focus_s64]
            for k in range(n):
                tk = t0 + k / HZ
                if tk > first_t:
                    break
                if tr["x"][k] is not None and math.hypot(tr["x"][k] - base["x"], tr["z"][k] - base["z"]) <= rad:
                    left = tk
        beats.append({"t": round(qt, 2), "key": "queued"})
        if left is not None and left + 0.1 < first_t:
            beats.append({"t": round(left + 1.0 / HZ, 2), "key": "left_base", "travel_sec": round(first_t - left, 1)})
        beats.append({"t": round(first_t, 2), "key": "first_hit", "range_m": round(first_d), "weapon": weapon})
        beats.append({"t": round(kt, 2), "key": "kill"})
        result.update({
            "never_built": not built_later,
            "queue_to_kill_sec": round(kt - qt, 1),
            "rebuilt_after_sec": round(built_later[0] - kt) if built_later else None,
            "next_constructor_build_after_sec": round(any_later[0] - kt) if any_later else None,
            "over_after_sec": round(m["duration_sec"] - kt),
        })
        kills_out.append({"t": round(kt, 2), "k": idx[focus_s64], "v": -1, "x": target["x"], "y": target["y"], "z": target["z"]})
        keys = [first_t, kt]
    elif pick["kind"] == "streak":
        terrain = Terrain(m["map"])
        own_deaths = sum(1 for d in deaths if d[3] == focus_s64)
        streak, fell = [], []
        for kt, ktick, killer, victim, vodf, vhandle in deaths:
            if killer != focus_s64 or victim not in by_s64 or side_of[victim] == focus_side or is_pilot_odf(vodf):
                continue
            row = fed(ktick, vhandle, victim)
            if not row or row.get("killer") != focus_row["name"] or row.get("victim") != by_s64[victim]["name"]:
                raise PickError(f"kill at {kt:.1f}s is not in the match file's kill feed")
            kp, vp = at(focus_s64, kt), at(victim, kt, 0.1)
            if not kp or not vp:
                raise PickError(f"no position for the kill at {kt:.1f}s")
            fell.append((kt, vp))
            fam = ships.family(vodf)
            streak.append({"t": round(kt, 2), "v": idx[victim], "ship": fam[1] if fam else odf_name.get(vodf),
                           "range_m": round(math.dist(kp[:3], vp[:3])), "weapon": weapon_of(kt, victim_s64=victim)})
        if len(streak) < int(pick.get("kills") or 3):
            raise PickError(f"{len(streak)} kills on enemy players' ships in the window")
        for i, k in enumerate(streak):
            beats.append({"key": "kill", "n": i + 1, **k})
        # Where the ships fell: inside a base is inside the radius the site's
        # base-time stats use, round the middle of that side's buildings.
        rad = base_radius(float(doc["positioning"].get("base_separation") or 0.0))
        inside = {}
        for side in (1, 2):
            c = (doc["positioning"]["team_base"].get(str(side)) or {}).get("centroid")
            inside[side] = sum(1 for kt, victim in fell if c and math.hypot(victim[0] - c["x"], victim[2] - c["z"]) <= rad)
        hp = [v for v in track[focus_s64]["hp"] if v is not None]
        result.update({
            "in_own_base": inside[focus_side], "in_enemy_base": inside[3 - focus_side], "base_radius_m": round(rad),
            "kills": len(streak), "span_sec": round(streak[-1]["t"] - streak[0]["t"], 1), "own_deaths": own_deaths,
            "as_commander": bool(focus_row.get("is_commander")),
            "over_after_sec": round(m["duration_sec"] - streak[-1]["t"]),
            "hull": [round(hp[0]), round(hp[-1])] if hp else None,
        })
        keys = [k["t"] for k in streak]
    elif pick["kind"] == "fast_kill":
        terrain = Terrain(m["map"])
        mine = [d for d in deaths if d[2] == focus_s64 and d[3] in by_s64 and side_of[d[3]] != focus_side
                and not is_pilot_odf(d[4])]
        if len(mine) != 1:
            raise PickError(f"{len(mine)} kills on enemy players' ships by the player in the window, wanted exactly 1")
        kt, ktick, _k, victim, vodf, vhandle = mine[0]
        row = fed(ktick, vhandle, victim)
        if not row or row.get("killer") != focus_row["name"] or row.get("victim") != by_s64[victim]["name"]:
            raise PickError("the kill is not in the match file's kill feed")
        full = full_hull(vodf)
        # The last reading at full hull, in the ship that was lost.
        full_at = None
        for ft, hp, odf, *_pos in fine[victim]:
            if ft >= kt:
                break
            full_at = ft if (odf == vodf and full and hp >= full - 0.5) else (full_at if odf == vodf else None)
        if full_at is None:
            raise PickError("the ship has no full-hull reading in the window before it was lost")
        blows = [d for d in damage if d[2] == victim and d[3] == vodf and full_at <= d[0] <= kt + 0.05]
        own = [d for d in blows if d[1] == focus_s64]
        if not own or sum(d[6] for d in own) < LETHAL_SHARE * sum(d[6] for d in blows):
            raise PickError("the player did not do the damage that took the ship from full hull")
        weapon = weapon_of(kt, victim_s64=victim)
        here = lambda s64, t: next((r for r in reversed(fine[s64]) if r[0] <= t + 1e-6), None)  # noqa: E731
        apart = lambda t: (math.dist(here(focus_s64, t)[3:], here(victim, t)[3:])  # noqa: E731
                           if here(focus_s64, t) and here(victim, t) else None)
        # A jump: the player's own ship moves further in one tick than it can drive, and the
        # recording names the device in a hit the ship does to itself on that tick.
        for a, b in zip(fine[focus_s64], fine[focus_s64][1:]):
            far = math.dist(a[3:], b[3:])
            if not (b[0] < kt and b[0] - a[0] < 0.11 and a[2] == b[2] and far >= JUMP_MIN_M):
                continue
            device = next((weapon_family(resolve(d[5])) for d in damage
                           if d[1] == focus_s64 and d[2] == focus_s64 and a[0] - 0.01 <= d[0] <= b[0] + 0.01), None)
            if device:
                beats.append({"t": round(b[0], 2), "key": "jump", "dist_m": round(far), "device": device,
                              "to_kill_sec": round(kt - b[0], 2)})
        # The shot: the player's last straight shot with the lethal weapon before the first blow.
        shot = next((sf for sf in reversed(shots_fired) if sf[1] == focus_s64 and sf[0] <= own[0][0] and straight(sf[2])
                     and weapon_family(resolve(sf[2])) == weapon), None)
        if shot and apart(shot[0]) is not None:
            beats.append({"t": round(shot[0], 2), "key": "fired", "weapon": weapon, "range_m": round(apart(shot[0]))})
        fam = ships.family(vodf)
        beats.append({"t": round(kt, 2), "key": "kill", "v": idx[victim], "ship": fam[1] if fam else odf_name.get(vodf),
                      "range_m": round(apart(kt - 0.05)) if apart(kt - 0.05) is not None else None, "weapon": weapon})
        result.update({
            "victim": idx[victim], "ship": fam[1] if fam else odf_name.get(vodf), "full_hull": round(full),
            "full_to_dead_sec": round(kt - full_at, 2), "tick_sec": round(1.0 / rate, 3),
            "damage": round(sum(d[6] for d in own)), "hits": len(own), "weapon": weapon,
            "own_deaths": sum(1 for d in deaths if d[3] == focus_s64),
            "as_commander": bool(focus_row.get("is_commander")),
            "over_after_sec": round(m["duration_sec"] - kt),
            "scan": pick.get("scan"),
        })
        keys = [kt]
        # One hit is no stretch of fire, but the shot that landed left along the nose.
        if shot:
            lone_aim = [idx[focus_s64], idx[victim], round(max(t0, shot[0] - AIM_LEAD_SEC), 2), round(kt, 2)]
    else:
        raise PickError(f"unknown kind {pick['kind']}")

    # ---- the loadout: the stay in a ship that holds the clip's last key moment
    loadout = None
    boarded = [e for e in story if e[0] == "ship" and e[1] <= keys[-1]]
    ride = ships.family(boarded[-1][2]) if boarded else None
    if ride:
        since, began = boarded[-1][1], boarded[-1][3]
        left = next((e[1] for e in story if e[1] > since and e[0] in ("ship", "died")), t1 + 1)
        stay = [e for e in story if since <= e[1] < left]
        guns: dict[str, dict] = {}
        used = [(e[1], weapon_family(resolve(e[2]))) for e in stay if e[0] == "fired"]
        # A jump device fires no shot; the jump beat already holds the proof that the ship used it.
        used += [(b["t"], b["device"]) for b in beats if b["key"] == "jump" and since <= b["t"] < left]
        for ut, name in sorted(used):
            slot = slot_of(name)
            if slot:
                guns.setdefault(name, {"name": name, "slot": slot, "first_sec": round(ut, 2)})["last_sec"] = round(ut, 2)
        weapons = []
        for slot in RIDE_SLOTS:
            on = [g for g in guns.values() if g["slot"] == slot]
            if not on:
                continue
            gun = max(on, key=lambda g: g["last_sec"])
            got = [e for e in stay if e[0] == "crate" and e[1] <= gun["first_sec"]
                   and crate_name(odf_name.get(e[2])) == gun["name"]]
            gun["crate"] = ({"sec": round(got[-1][1], 2), "fac": fac.get(match_format.slot_side(got[-1][3]))}
                            if got else None)
            weapons.append(gun)
        taken = None
        for e in story:
            if e[0] != "sniped" or not (since - TAKEN_WINDOW_SEC <= e[1] < since):
                continue
            _k, st, victim, vodf, vpos = e
            if victim in by_s64 and side_of[victim] != focus_side and ships.family(vodf) == ride and vpos \
                    and math.dist(vpos, began) <= TAKEN_RADIUS_M:
                taken = {"how": "snipe", "from": by_s64[victim]["name"], "sec": round(st, 2),
                         "after_sec": round(since - st, 1), "within_m": round(math.dist(vpos, began))}
        loadout = {"ship": ride[1], "fac": ride[0][:1], "since_sec": round(since, 2), "weapons": weapons, "taken": taken}

    # Every kill between two players in the window, where the victim last stood.
    for kt, ktick, killer, victim, vodf, vhandle in deaths:
        if victim not in by_s64 or not fed(ktick, vhandle, victim):
            continue
        vp = at(victim, kt, 0.1)
        if not vp:
            continue
        kills_out.append({"t": round(kt, 2), "k": idx.get(killer, -1), "v": idx[victim], "foot": is_pilot_odf(vodf),
                          "x": round(vp[0], 1), "y": round(vp[1], 1), "z": round(vp[2], 1)})
    kills_out.sort(key=lambda k: k["t"])

    # Fire: bursts of damage between two players, and the player's on the target.
    last: dict[tuple[int, int], list[float]] = {}
    fire = []
    for dt, sh, vic, vodf, vh, _ordn, _amt in damage:
        if sh not in idx:
            continue
        if vic in idx and vic != sh:
            key = (idx[sh], idx[vic])
        elif target and sh == focus_s64 and vodf in CONSTRUCTOR_STEMS and dt <= target["kill_sec"] + 0.05:
            key = (idx[sh], -1)
        else:
            continue
        cur = last.get(key)
        if cur and dt - cur[1] <= FIRE_GAP_SEC:
            cur[1] = dt
        else:
            cur = [dt, dt]
            last[key] = cur
            fire.append((key, cur))
    fire_out = [[k[0], k[1], round(c[0], 2), round(c[1] + 0.15, 2)] for k, c in fire]

    # Aim: while a ship's straight shots are landing on one victim its nose
    # is on that victim. One stretch at a time per shooter.
    aiming: dict[int, list] = {}
    aim = []
    for dt, sh, vic, vodf, vh, ordn, _amt in damage:
        if sh not in idx or not straight(ordn):
            continue
        if vic in idx and vic != sh:
            at_whom = idx[vic]
        elif target and sh == focus_s64 and vodf in CONSTRUCTOR_STEMS and dt <= target["kill_sec"] + 0.05:
            at_whom = -1
        else:
            continue
        cur = aiming.get(sh)
        if cur and cur[1] == at_whom and dt - cur[3] <= AIM_GAP_SEC:
            cur[3] = dt
        else:
            cur = [idx[sh], at_whom, dt, dt]
            aiming[sh] = cur
            aim.append(cur)
    aim_out, free_from = [], {}
    for sh_i, at_whom, first, last_hit in aim:
        if last_hit <= first:
            continue    # a single hit is no stretch
        # The lead never reaches back into the shooter's stretch before it.
        start = max(t0, first - AIM_LEAD_SEC, free_from.get(sh_i, t0))
        aim_out.append([sh_i, at_whom, round(start, 2), round(last_hit, 2)])
        free_from[sh_i] = last_hit
    if lone_aim and not any(a[0] == lone_aim[0] and a[2] <= lone_aim[3] and lone_aim[2] <= a[3] for a in aim_out):
        aim_out.append(lone_aim)
        aim_out.sort(key=lambda a: a[2])

    # ---- what the plate shows ----
    players = []
    for s in order:
        tr, r = track[s], by_s64[s]
        if all(v is None for v in tr["x"]):
            continue
        stints, prev = [], object()
        for k in range(n):
            o = tr["odf"][k]
            if o is None or o == prev:
                continue
            prev = o
            fam = ships.family(o)
            stints.append([k, fam[0] if fam else None, fam[1] if fam else ("On foot" if is_pilot_odf(o) else odf_name.get(o)),
                           None if is_pilot_odf(o) else model_of(o), None if is_pilot_odf(o) else full_hull(o)])
        q = lambda arr: [None if v is None else round(v * 10) for v in arr]  # noqa: E731
        row = {"p": canon_id(r["steam64"], r["name"]), "name": r["name"], "side": side_of[s], "fac": fac[side_of[s]],
               "cmd": bool(r.get("is_commander")), "x": q(tr["x"]), "y": q(tr["y"]), "z": q(tr["z"]), "ship": stints}
        row["hp"] = [None if v is None else round(v) for v in tr["hp"]]
        row["i"] = idx[s]
        players.append(row)
        if s == focus_s64 or any(f[0][0] == idx[s] or f[0][1] == idx[s] for f in fire if idx[focus_s64] in f[0]):
            show_pts += [(tr["x"][k], tr["z"][k]) for k in range(0, n, 5) if tr["x"][k] is not None]
    xs, zs = [p[0] for p in show_pts], [p[1] for p in show_pts]
    crop = terrain.crop(min(xs) - TERRAIN_PAD_M, max(xs) + TERRAIN_PAD_M, min(zs) - TERRAIN_PAD_M, max(zs) + TERRAIN_PAD_M)
    cx1, cz1 = crop["x0"] + (crop["nx"] - 1) * crop["step"], crop["z0"] + (crop["nz"] - 1) * crop["step"]
    structs = []
    for inst in (doc.get("structures") or {}).get("instances") or []:
        born = sec(inst["spawn_tick"]) if inst.get("spawn_tick") else 0.0
        died = sec(inst["death_tick"]) if inst.get("death_tick") else None
        if born > t1 or (died is not None and died < t0):
            continue
        if not (crop["x0"] <= inst["x"] <= cx1 and crop["z0"] <= inst["z"] <= cz1):
            continue
        structs.append({"side": inst["team"], "name": weapon_family(inst.get("name") or ""), "odf": inst.get("odf"),
                        "main": (stem(inst.get("odf")) + ".odf") in ps.RECYCLER_ODFS, "model": model_of(inst.get("odf")),
                        "x": round(inst["x"], 1), "y": round(terrain.height(inst["x"], inst["z"]), 1), "z": round(inst["z"], 1),
                        "t0": round(born, 1), "t1": None if died is None else round(died, 1)})
    bases = {str(s): {"x": round(b["centroid"]["x"], 1), "z": round(b["centroid"]["z"], 1)}
             for s, b in (doc["positioning"].get("team_base") or {}).items() if b and b.get("centroid")}

    return {
        "schema_version": SCHEMA_VERSION, "id": pick["id"], "kind": pick["kind"], "year": year,
        "game": m["id"], "night": _night(m["date"]), "map": {"key": terrain.key, "title": _map_title(terrain.title)},
        "format": f"{n1}v{n2}", "t0": t0, "t1": t1, "hz": HZ, "duration_sec": m["duration_sec"],
        "focus": idx[focus_s64], "focus_side": focus_side,
        "terrain": crop, "bases": bases, "players": players, "structs": structs, "kills": kills_out, "fire": fire_out,
        "aim": aim_out, "watch": [result["victim"]] if pick["kind"] == "fast_kill" else [],
        "loadout": loadout, "target": target, "beats": beats, "result": result, "cut": cut_of(t0, t1, keys),
    }


_MODELS: dict | None = None


def model_of(odf: str | None) -> str | None:
    """The site's 3D model for an ODF (data/models/index.json), or None."""
    global _MODELS
    if _MODELS is None:
        try:
            _MODELS = json.loads((ps.PROJECT_ROOT / "data" / "models" / "index.json").read_text(encoding="utf-8")).get("odf_index") or {}
        except (OSError, ValueError):
            _MODELS = {}
    key = stem(odf)
    return _MODELS.get(key + ".odf") if key else None


def _thin(rows: list[tuple[float, float]], gap: float) -> list[list[float]]:
    out: list[list[float]] = []
    for t, v in rows:
        if not out or t - out[-1][0] >= gap or t == rows[-1][0]:
            out.append([t, v])
    return out


def _night(iso: str) -> str:
    from datetime import datetime, timedelta
    from wrapped_corpus import NIGHT_SHIFT_HOURS
    return (datetime.fromisoformat(iso) - timedelta(hours=NIGHT_SHIFT_HOURS)).date().isoformat()


def _map_title(name: str) -> str:
    return name.split(": ", 1)[1] if name.startswith("VSR: ") else name


# Playback speed. A clip runs fast between the moments that matter and
# slows into each one; the last of them plays at real speed.
CUT_FAST, CUT_NEAR, CUT_KEY, CUT_LAST, CUT_TAIL = 4.0, 1.5, 0.75, 0.5, 0.75
CUT_LEAD_SEC, CUT_NEAR_SEC, CUT_AFTER_SEC = 2.5, 7.0, 0.8


def cut_of(t0: float, t1: float, keys: list[float]) -> list[list[float]]:
    """[[match second, playback speed from there on]], from the times of
    the clip's key moments (first hit, kills)."""
    keys = sorted(keys)
    marks = sorted({round(t, 1) for k in keys for t in (k - CUT_NEAR_SEC, k - CUT_LEAD_SEC, k + CUT_AFTER_SEC)} | {t0})

    def speed(t: float) -> float:
        if t >= keys[-1]:
            return CUT_TAIL
        best = CUT_FAST
        for i, k in enumerate(keys):
            if k - CUT_LEAD_SEC <= t < k + CUT_AFTER_SEC:
                best = min(best, CUT_LAST if i == len(keys) - 1 else CUT_KEY)
            elif k - CUT_NEAR_SEC <= t < k:
                best = min(best, CUT_NEAR)
        return best

    out: list[list[float]] = []
    for t in marks + [round(keys[-1], 1)]:
        if not (t0 <= t < t1):
            continue
        s = speed(t + 0.05)
        if not out or out[-1][1] != s:
            out.append([t, s])
    return sorted(out)


def where_of(result: dict) -> str | None:
    """own_base or enemy_base when every kill of a streak fell inside it."""
    kills = result.get("kills")
    if kills and result.get("in_own_base") == kills:
        return "own_base"
    if kills and result.get("in_enemy_base") == kills:
        return "enemy_base"
    return None


def run(year: int, log=print) -> list[dict]:
    picks = (_load(PICKS).get(str(year)) or [])
    odf_db = _load(ps.ODF_PATH)
    resolve = ps.build_weapon_name_resolver(odf_db)
    ordnance = {k.lower(): v for k, v in (odf_db.get("Ordnance") or {}).items()}

    def straight(odf: str) -> bool:
        """True for ordnance that leaves along the nose and flies straight.
        An ODF's classLabel is either the engine class or a parent ODF;
        walk up to the class. Anything not on file as ordnance (the splash
        of an explosion, a mine) is not a straight shot."""
        key, label = stem(odf).lower() + ".odf", ""
        for _ in range(8):
            row = ordnance.get(key)
            if row is None:
                break
            label = str((row.get("OrdnanceClass") or {}).get("classLabel") or "").strip('"').lower()
            key = label + ".odf"
        return bool(label) and label not in SELF_GUIDED

    vehicles = {k.lower(): v for k, v in (odf_db.get("Vehicle") or {}).items()}

    def full_hull(odf: str) -> int | None:
        """A unit's full hull from its ODF (maxHealth), walking up to the
        parent ODF when its own file does not set one."""
        key = stem(odf).lower() + ".odf"
        for _ in range(8):
            row = (vehicles.get(key) or {}).get("GameObjectClass")
            if not row:
                return None
            if row.get("maxHealth") is not None:
                try:
                    return round(float(str(row["maxHealth"]).strip('"')))
                except ValueError:
                    return None
            key = str(row.get("classLabel") or "").strip('"').lower() + ".odf"
        return None

    slots = weapon_slot_map(odf_db)

    def slot_of(name: str) -> str | None:
        """The hardpoint type a weapon (by display name) mounts on, or None
        for anything a ship does not carry (a pilot's rifle, a splash)."""
        return next((s for s in RIDE_SLOTS if s in slots.get(name, ())), None)

    ships = ShipNames((_load(PROCESSED / "ship_names.json") or {}).get("names") or {})
    raw_paths: dict = {}
    for p in sorted(ps.SESSIONS_DIR.rglob("*.binpb.gz")):
        raw_paths.setdefault((p.parent.name, p.name), p)
        raw_paths.setdefault((None, p.name), p)
    dest = PROCESSED / "wrapped" / str(year) / "replays"
    dest.mkdir(parents=True, exist_ok=True)
    index = []
    for pick in picks:
        try:
            clip = build_clip(pick, year, ships, resolve, raw_paths, straight, full_hull, slot_of)
        except PickError as err:
            raise SystemExit(f"{pick['id']}: {err}")
        out = dest / f"{pick['id']}.json"
        out.write_text(json.dumps(clip, separators=(",", ":")) + "\n", encoding="utf-8")
        index.append({"id": clip["id"], "kind": clip["kind"], "game": clip["game"], "night": clip["night"],
                      "map": clip["map"]["title"], "format": clip["format"],
                      "kills": clip["result"].get("kills"), "span_sec": clip["result"].get("span_sec"),
                      "as_commander": bool(clip["result"].get("as_commander")),
                      "where": where_of(clip["result"]),
                      "p": clip["players"][0]["p"] if clip["players"][0]["i"] == clip["focus"] else
                           next(p["p"] for p in clip["players"] if p["i"] == clip["focus"])})
        log(f"  {clip['id']}: {clip['kind']}, {clip['map']['title']} {clip['format']}, "
            f"{len(clip['players'])} players, {clip['terrain']['nx']}x{clip['terrain']['nz']} terrain, "
            f"{out.stat().st_size // 1024} KB")
    keep = {f"{c['id']}.json" for c in index} | {"index.json"}
    for stale in dest.glob("*.json"):
        if stale.name not in keep:
            stale.unlink()
    (dest / "index.json").write_text(json.dumps(
        {"schema_version": SCHEMA_VERSION, "year": year, "clips": index}, separators=(",", ":")) + "\n", encoding="utf-8")
    return index


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--year", type=int, required=True)
    args = ap.parse_args(argv)
    index = run(args.year)
    print(f"wrote {len(index)} clip(s) to data/processed/wrapped/{args.year}/replays/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
