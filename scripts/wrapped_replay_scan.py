#!/usr/bin/env python3
"""Find the fastest ship losses of a year, for a gun camera pick.

Reads every raw recording of the year's even 3v3 to 5v5 games and, for each
player ship destroyed by an enemy player (the match file's kill feed), times
the loss three ways:

  full   seconds from the last update tick the ship read full hull to its
         destruction. Update ticks come 20 a second, so 0.05 is one tick:
         full hull on one reading, gone on the next.
  game   seconds from the start of the game (the first ship lost).
  stay   seconds the victim had been in that ship.

It prints the fastest of each and the counts a fast_kill pick carries in
scripts/wrapped_replay_picks.json ("scan": recordings read, ship losses
with a full-hull reading, and the runner-up's time). Nothing is written.
A person picks; scripts/wrapped_replays.py then cuts the clip and refuses
a pick the recording does not back.

Manual, about three minutes, needs data/sessions/.

Usage:
    python scripts/wrapped_replay_scan.py --year 2026 [--top 15]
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
from wrapped_corpus import EVEN_SIZES, is_pilot_odf, stem, weapon_family  # noqa: E402

PROCESSED = ps.PROJECT_ROOT / "data" / "processed"


def scan(year: int, log=print) -> tuple[int, list[dict]]:
    odf_db = json.loads(ps.ODF_PATH.read_text(encoding="utf-8"))
    resolve = ps.build_weapon_name_resolver(odf_db)
    vehicles = {k.lower(): v for k, v in (odf_db.get("Vehicle") or {}).items()}

    def full_hull(odf: str) -> float | None:
        key = stem(odf).lower() + ".odf"
        for _ in range(8):
            row = (vehicles.get(key) or {}).get("GameObjectClass")
            if not row:
                return None
            if row.get("maxHealth") is not None:
                try:
                    return float(str(row["maxHealth"]).strip('"'))
                except ValueError:
                    return None
            key = str(row.get("classLabel") or "").strip('"').lower() + ".odf"
        return None

    raw: dict = {}
    for p in sorted(ps.SESSIONS_DIR.rglob("*.binpb.gz")):
        raw.setdefault((p.parent.name, p.name), p)
        raw.setdefault((None, p.name), p)

    rows, games = [], 0
    for entry in json.loads((PROCESSED / "matches.json").read_text(encoding="utf-8")):
        if not entry["id"].startswith(str(year)):
            continue
        doc = json.loads((PROCESSED / entry["file"]).read_text(encoding="utf-8"))
        m = doc["match"]
        n1, n2 = match_format.side_counts(doc)
        if not (n1 == n2 and n1 in EVEN_SIZES):
            continue
        path = raw.get((m.get("submitter"), m.get("source_file"))) or raw.get((None, m.get("source_file")))
        if path is None:
            continue
        games += 1
        rate, tick0 = float(m["tick_rate"]), int(m["tick_range"][0])
        board = [r for r in doc["leaderboard"] if r.get("steam64") and not r.get("is_campod")]
        reroute = {int(r["rerouted_from"]["steam64"]): int(r["steam64"])
                   for r in board if r.get("rerouted_from") and r["rerouted_from"].get("steam64")}
        who = lambda s: reroute.get(int(s), int(s)) if s else 0  # noqa: E731
        name = {int(r["steam64"]): r["name"] for r in board}
        side = {int(r["steam64"]): match_format.slot_side(r.get("slot")) for r in board}
        feed = {(k["tick"], k.get("victim")) for k in doc["kills"]["feed"]}
        session, _schema = ps.load_session(path)
        ticks, hulls, odfs = defaultdict(list), defaultdict(list), defaultdict(list)
        damage, deaths = defaultdict(list), []
        for ev in session.event_stream:
            kind = ev.WhichOneof("event_type")
            if kind == "update_tick":
                x = ev.update_tick
                for p in x.players:
                    s = who(p.player)
                    dead = abs(p.position.x) + abs(p.position.z) < 1e-3   # the recorder parks a dead player at the origin
                    ticks[s].append(x.tick)
                    hulls[s].append(None if dead else p.health)
                    odfs[s].append(None if dead else stem(p.odf))
            elif kind == "damage_dealt":
                x = ev.damage_dealt
                victim = getattr(x, "victim", 0)   # a v1 recording does not name the victim on a damage event
                if victim:
                    damage[who(victim)].append((x.tick, who(x.shooter), x.amount, x.ordnance_odf))
            elif kind == "unit_destroyed":
                x = ev.unit_destroyed
                if x.victim:
                    deaths.append((x.tick, who(x.killer), who(x.victim), stem(x.victim_odf)))
        for tick, killer, victim, vodf in deaths:
            if victim not in side or killer not in side or side[killer] == side[victim] or is_pilot_odf(vodf):
                continue
            if (tick, name.get(victim)) not in feed:
                continue
            full = full_hull(vodf)
            tk, hp, od = ticks[victim], hulls[victim], odfs[victim]
            i = bisect.bisect_right(tk, tick) - 1
            while i >= 0 and od[i] is None:
                i -= 1
            if i < 0 or not full:
                continue
            # Back through this stay in this ship, to the last full-hull reading.
            j, full_at = i, None
            while j >= 0 and od[j] == od[i]:
                if full_at is None and hp[j] is not None and hp[j] >= full - 0.5:
                    full_at = tk[j]
                j -= 1
            stay_from = tk[j + 1]
            by, by_weapon = defaultdict(float), defaultdict(float)
            for dtick, shooter, amount, ordnance in damage[victim]:
                if (full_at or stay_from) <= dtick <= tick:
                    by[shooter] += amount
                    by_weapon[weapon_family(resolve(ordnance))] += amount
            total = sum(by.values()) or 1.0
            rows.append({
                "game": m["id"], "format": f"{n1}v{n2}", "killer": name.get(killer), "victim": name.get(victim),
                "ship": vodf, "hull": round(full),
                "game_sec": round((tick - tick0) / rate, 2),
                "full": None if full_at is None else round((tick - full_at) / rate, 2),
                "stay": round((tick - stay_from) / rate, 2),
                "killer_share": round(by.get(killer, 0.0) / total, 2),
                "weapons": sorted(((w, round(v)) for w, v in by_weapon.items()), key=lambda kv: -kv[1])[:3],
            })
        if games % 50 == 0:
            log(f"  {games} recordings read")
    return games, rows


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--year", type=int, required=True)
    ap.add_argument("--top", type=int, default=15)
    args = ap.parse_args(argv)
    games, rows = scan(args.year)
    timed = sorted((r for r in rows if r["full"] is not None), key=lambda r: r["full"])

    def show(title: str, key: str, ranked: list[dict]) -> None:
        print(f"\n{title}")
        for r in ranked[: args.top]:
            print(f"  {r[key]:>8} s  {r['game']} {r['format']} at {r['game_sec']:>7} s  {r['killer']} > {r['victim']}"
                  f"  {r['ship']} ({r['hull']})  killer's share {r['killer_share']}  {r['weapons']}")

    show("Full hull to destroyed", "full", timed)
    show("First ship lost in a game", "game_sec", sorted(rows, key=lambda r: r["game_sec"]))
    show("Shortest stay in a ship", "stay", sorted(rows, key=lambda r: r["stay"]))
    if timed:
        print(f"\n{games} recordings, {len(rows)} ships lost to enemy players, {len(timed)} with a full-hull reading.")
        print(f'scan for the fastest: {{"games": {games}, "deaths": {len(timed)}, "next_sec": {timed[1]["full"] if len(timed) > 1 else timed[0]["full"]}}}')
    return 0


if __name__ == "__main__":
    sys.exit(main())
