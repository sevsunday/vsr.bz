#!/usr/bin/env python3
"""Find the weapon combos players really ran, from the raw recordings.

A match file holds damage per weapon per player for the whole game. It does
not say which ship a weapon was on, so it cannot tell a Scout's Minigun from
a Tank's. The raw recordings can: every damage event has a tick, and every
update tick says which ship each player is in. Nothing here is assumed.

1. A stint is one unbroken stay in one ship: it ends when the player's ship
   ODF changes, when the player dies, or when the player drops out of the
   update ticks for more than a few seconds.
2. Every shot a player fires and every damage event a player causes goes
   to the stint it happened in, under its weapon (the pipeline's
   ordnance-to-weapon names).
3. Inside a stint a weapon is known to be mounted from its first shot to
   its last (first to last damage event for a weapon whose shots are not
   logged). Two weapons on different hardpoint types whose spans overlap
   were mounted together for the overlap, and the damage each did inside
   the overlap is the combo's damage. Damage before the second weapon is
   first fired, or after either one is last fired, is not counted: the
   recording does not show both weapons on the ship then.

The same pass answers two more questions the match files cannot:

4. How long was each weapon in use? Per stint, the time from a weapon's
   first shot to its last (first to last damage event for a weapon whose
   shots are not logged). The sum over a game is the weapon's minutes in
   use, the divisor of "damage per minute with this weapon". A weapon
   fired once in a stint adds no time.
5. Which enemy buildings did a player's shots land on? The match file has
   one number, damage to enemy buildings. Each damage event names the
   building hit, so the number splits into extractors and everything
   else, with the pipeline's own rule for whose building it is.

Output: data/processed/wrapped/<year>/loadouts.json, read by
scripts/wrapped_corpus.py. Like wrapped_hits.py this is a one-shot that
needs the raw recordings under data/sessions/.

Usage:
    python scripts/wrapped_loadouts.py --year 2026
"""
from __future__ import annotations

import argparse
import bisect
import json
import sys
from collections import defaultdict
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))

import process_stats as ps  # noqa: E402
import match_format  # noqa: E402
from wrapped_corpus import EXTRACTOR_STEMS, PAIR_SLOTS, stem, weapon_family, weapon_slot_map  # noqa: E402

PROCESSED = ps.PROJECT_ROOT / "data" / "processed"
SCHEMA_VERSION = 2
GAP_SEC = 5.0        # a player missing from the update ticks this long starts a new stint
MIN_SIDE_DAMAGE = 1  # each weapon's damage inside the overlap, for a row to be written


def stints_of(events, rate: float, reroute: dict[int, int]) -> dict[int, tuple[list[int], list[str]]]:
    """Per player: the ticks where a new stint starts and the ship ODF of
    each stint, in order."""
    starts: dict[int, list[int]] = defaultdict(list)
    odfs: dict[int, list[str]] = defaultdict(list)
    last: dict[int, tuple[int, str]] = {}
    gap = int(GAP_SEC * rate)
    cuts: list[tuple[int, int]] = []
    for evt in events:
        kind = evt.WhichOneof("event_type")
        if kind == "update_tick":
            ut = evt.update_tick
            for p in ut.players:
                if not p.player:
                    continue
                pid = reroute.get(p.player, p.player)
                odf = stem(p.odf)
                prev = last.get(pid)
                if prev is None or prev[1] != odf or ut.tick - prev[0] > gap:
                    starts[pid].append(ut.tick)
                    odfs[pid].append(odf)
                last[pid] = (ut.tick, odf)
        elif kind == "unit_destroyed":
            d = evt.unit_destroyed
            if d.victim:
                cuts.append((reroute.get(d.victim, d.victim), d.tick))
    # A death ends the stint even when the next ship has the same ODF.
    for pid, tick in cuts:
        if pid not in starts:
            continue
        i = bisect.bisect_right(starts[pid], tick)
        if i == 0 or (i < len(starts[pid]) and starts[pid][i] == tick + 1):
            continue
        starts[pid].insert(i, tick + 1)
        odfs[pid].insert(i, odfs[pid][i - 1])
    return {pid: (starts[pid], odfs[pid]) for pid in starts}


def scan(path: Path, match: dict, reroute: dict[int, int], resolve, slots: dict[str, frozenset],
         buildings: frozenset = frozenset(), own_faction: dict[int, str | None] | None = None,
         mirror: bool = True) -> tuple[dict, dict, dict, dict]:
    """(combo rows per player, total damage per player and weapon, seconds
    each weapon was in use per player, [extractor, other building] damage
    per player)."""
    session, schema = ps.load_session(path)[:2]
    events = session.event_stream
    rate = float(match.get("tick_rate") or 20)
    scale = float((match.get("event_calibration") or {}).get("damage_scale") or 1.0)
    stints = stints_of(events, rate, reroute)
    name_of: dict[str, str | None] = {}

    def weapon_of(ordnance: str) -> str | None:
        key = ordnance.strip().lower()
        if key not in name_of:
            fam = weapon_family(resolve(key) or "")
            name_of[key] = fam if (slots.get(fam) or frozenset()) & set(PAIR_SLOTS) else None
        return name_of[key]

    fam_of: dict[str, str | None] = {}

    def family_of(ordnance: str) -> str | None:
        """Every weapon, not only the four hardpoint types a combo needs."""
        key = ordnance.strip().lower()
        if key not in fam_of:
            fam_of[key] = weapon_family(resolve(key) or "") or None
        return fam_of[key]

    def stint_at(pid: int, tick: int) -> int:
        st = stints.get(pid)
        return bisect.bisect_right(st[0], tick) - 1 if st else -1

    # (player, stint index) -> weapon -> [(tick, amount)], and -> [first shot tick, last shot tick]
    hits: dict[tuple[int, int], dict[str, list]] = defaultdict(lambda: defaultdict(list))
    fired: dict[tuple[int, int], dict[str, list]] = defaultdict(dict)
    totals: dict[int, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    # (player, stint index) -> weapon family -> [first tick, last tick], from shots and from damage
    shot_span: dict[tuple[int, int], dict[str, list]] = defaultdict(dict)
    hit_span: dict[tuple[int, int], dict[str, list]] = defaultdict(dict)
    built: dict[int, list[float]] = defaultdict(lambda: [0.0, 0.0])
    own_faction = own_faction or {}

    def widen(table, pid: int, tick: int, fam: str) -> None:
        i = stint_at(pid, tick)
        if i >= 0:
            span = table[(pid, i)].setdefault(fam, [tick, tick])
            span[0], span[1] = min(span[0], tick), max(span[1], tick)

    for evt in events:
        kind = evt.WhichOneof("event_type")
        if kind == "bullet_init":
            b = evt.bullet_init
            if b.shooter and b.ordnance_odf and family_of(b.ordnance_odf):
                widen(shot_span, reroute.get(b.shooter, b.shooter), b.tick, family_of(b.ordnance_odf))
            weapon = weapon_of(b.ordnance_odf) if b.shooter and b.ordnance_odf else None
            if not weapon:
                continue
            pid = reroute.get(b.shooter, b.shooter)
            i = stint_at(pid, b.tick)
            if i >= 0:
                span = fired[(pid, i)].setdefault(weapon, [b.tick, b.tick])
                span[0], span[1] = min(span[0], b.tick), max(span[1], b.tick)
            continue
        if kind != "damage_dealt":
            continue
        d = evt.damage_dealt
        if not d.shooter or not d.ordnance_odf or ps._is_sentinel_damage(d.amount) or d.amount <= 0:
            continue
        if schema != ps.PROTO_SCHEMA_V1 and d.victim == d.shooter:
            continue
        pid = reroute.get(d.shooter, d.shooter)
        amount = d.amount * scale
        if family_of(d.ordnance_odf):
            widen(hit_span, pid, d.tick, family_of(d.ordnance_odf))
        # Enemy buildings, by the pipeline's rule (process_stats.py,
        # player_structure_dealt): the building's faction letter differs
        # from the shooter's team faction, or the game is a mirror or the
        # shooter's faction is unknown and every building counts.
        v_odf = (d.victim_odf or "").lower() if schema != ps.PROTO_SCHEMA_V1 else ""
        if v_odf and v_odf in buildings:
            v_fc, mine = ps.faction_from_odf(v_odf), own_faction.get(pid)
            if v_fc and (mirror or mine is None or v_fc != mine):
                built[pid][0 if stem(v_odf) in EXTRACTOR_STEMS else 1] += amount
        weapon = weapon_of(d.ordnance_odf)
        if not weapon:
            continue
        totals[pid][weapon] += amount
        i = stint_at(pid, d.tick)
        if i >= 0:
            hits[(pid, i)][weapon].append((d.tick, amount))
    out: dict[int, dict[tuple, list]] = defaultdict(dict)
    for (pid, i), by_weapon in hits.items():
        ship = stints[pid][1][i]
        names = sorted(by_weapon)
        # Shots prove the weapon is on this ship. Damage alone can be a shot
        # from the last ship still in the air, so it only sets the span of
        # a weapon whose shots the recorder does not log.
        span = {w: fired[(pid, i)].get(w) or [by_weapon[w][0][0], by_weapon[w][-1][0]] for w in names}
        for n, a in enumerate(names):
            for b in names[n + 1:]:
                ca, cb = slots[a] & set(PAIR_SLOTS), slots[b] & set(PAIR_SLOTS)
                if not any(x != y for x in ca for y in cb):
                    continue
                ea, eb = by_weapon[a], by_weapon[b]
                lo, hi = max(span[a][0], span[b][0]), min(span[a][1], span[b][1])
                if hi < lo:
                    continue
                da = sum(v for t, v in ea if lo <= t <= hi)
                db = sum(v for t, v in eb if lo <= t <= hi)
                if da < MIN_SIDE_DAMAGE or db < MIN_SIDE_DAMAGE:
                    continue
                row = out[pid].setdefault((ship, a, b), [0.0, 0.0, 0.0, 0])
                row[0] += (hi - lo) / rate
                row[1] += da
                row[2] += db
                row[3] += 1
    # Seconds in use: shots where the recorder logs them, else damage.
    use: dict[int, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for key in set(shot_span) | set(hit_span):
        shots, landed = shot_span.get(key) or {}, hit_span.get(key) or {}
        for fam in set(shots) | set(landed):
            lo, hi = shots.get(fam) or landed[fam]
            use[key[0]][fam] += (hi - lo) / rate
    # A v1 recording does not name the building on the damage event: no split.
    return out, totals, use, (None if schema == ps.PROTO_SCHEMA_V1 else built)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--year", type=int, required=True)
    args = ap.parse_args(argv)

    odf_db = json.loads(ps.ODF_PATH.read_text(encoding="utf-8"))
    resolve = ps.build_weapon_name_resolver(odf_db)
    slots = weapon_slot_map(odf_db)
    buildings = ps._load_building_odfs(odf_db)
    raw = {}
    for p in sorted(ps.SESSIONS_DIR.rglob("*.binpb.gz")):
        raw.setdefault((p.parent.name, p.name), p)
        raw.setdefault((None, p.name), p)

    matches, missing, check = {}, [], [0.0, 0.0]
    use_by_match, built_by_match, built_check = {}, {}, [0.0, 0.0]
    manifest = json.loads((PROCESSED / "matches.json").read_text(encoding="utf-8"))
    for entry in manifest:
        doc = json.loads((PROCESSED / entry["file"]).read_text(encoding="utf-8"))
        m = doc["match"]
        if not m["id"].startswith(str(args.year)):
            continue
        path = raw.get((m.get("submitter"), m.get("source_file"))) or raw.get((None, m.get("source_file")))
        if path is None:
            missing.append(m["id"])
            continue
        reroute = {int(r["rerouted_from"]["steam64"]): int(r["steam64"])
                   for r in doc["leaderboard"] if r.get("rerouted_from") and r.get("steam64")}
        tf = m.get("team_factions") or {}
        code = {s: (tf.get(str(s)) or {}).get("code") for s in (1, 2)}
        own = {int(r["steam64"]): code.get(match_format.slot_side(r.get("slot")))
               for r in doc["leaderboard"] if r.get("steam64")}
        rows, totals, use, built = scan(path, m, reroute, resolve, slots, buildings, own,
                                        mirror=bool(code[1] and code[2] and code[1] == code[2]))
        if use:
            use_by_match[m["id"]] = {str(pid): {w: round(sec, 1) for w, sec in sorted(by.items())}
                                     for pid, by in sorted(use.items())}
        # Present (even when empty) for every recording that can be split.
        if built is not None:
            built_by_match[m["id"]] = {str(pid): [round(v[0]), round(v[1])] for pid, v in sorted(built.items())}
        # The split's sum against the match file's damage to enemy buildings.
        for r in doc["leaderboard"]:
            if r.get("steam64") and built is not None:
                got = sum(built.get(int(r["steam64"]), (0.0, 0.0)))
                want_b = (r.get("personal") or {}).get("structure_dealt") or 0.0
                built_check[0] += abs(got - want_b)
                built_check[1] += want_b
        # The scan's weapon totals against the match file's, as a check on the reading.
        for r in doc["leaderboard"]:
            mine = totals.get(int(r["steam64"])) if r.get("steam64") else None
            if not mine:
                continue
            want: dict[str, float] = defaultdict(float)
            for name, c in (r.get("weapon_breakdown") or {}).items():
                want[weapon_family(name)] += c.get("dealt") or 0
            for w, v in mine.items():
                check[0] += abs(v - want.get(w, 0.0))
                check[1] += want.get(w, 0.0)
        block = {}
        for pid, combos in rows.items():
            block[str(pid)] = [{"ship": ship, "a": a, "b": b, "sec": round(v[0], 1),
                                "dmg": [round(v[1]), round(v[2])], "stints": v[3]}
                               for (ship, a, b), v in sorted(combos.items())]
        if block:
            matches[m["id"]] = block

    out = {
        "schema_version": SCHEMA_VERSION, "year": args.year,
        "rule": ("Two weapons count as mounted together inside one stay in one ship, from the later of "
                 "their first shots to the earlier of their last. dmg is each weapon's damage in that span."),
        "slots": list(PAIR_SLOTS), "recordings": len(matches), "recordings_without_raw": missing,
        "total_damage_off_by": round(check[0] / check[1], 4) if check[1] else None,
        "matches": matches,
        "use_rule": ("Seconds a weapon was in use: per stay in one ship, from its first shot to its last "
                     "(first to last damage event when its shots are not logged), summed over the game."),
        "use": use_by_match,
        "buildings_rule": ("Damage a player's shots did to enemy buildings, as [extractors, every other "
                           "building], by the pipeline's rule for whose building it is. A recording missing here "
                           "(the first format, April 2026) does not name the building hit."),
        "buildings": built_by_match,
        "building_damage_off_by": round(built_check[0] / built_check[1], 4) if built_check[1] else None,
    }
    dest = PROCESSED / "wrapped" / str(args.year) / "loadouts.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {dest} ({dest.stat().st_size // 1024} KB): {len(matches)} recordings, "
          f"{len(missing)} without a raw file, weapon totals off by {out['total_damage_off_by']}, "
          f"building damage off by {out['building_damage_off_by']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
