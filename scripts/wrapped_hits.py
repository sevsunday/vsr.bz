#!/usr/bin/env python3
"""Make Wrapped's accuracy mean the same thing all year.

Accuracy is shots that hit anything over shots fired. Recordings made from
2026-10-17 on (statsgate 572d010) log every hit, on players and on
everything else. Earlier recordings log a hit only when the target is a
player, so the main pipeline rebuilds hits on AI units and buildings from
damage events (`shots_hit_est`). That rebuild is exact for most weapons and
reads low for a few whose hits often deal no damage (EMP, the sniper rifle,
pulse, mortars): a hit with no damage event leaves nothing to rebuild from.
Left alone, a player with most of their games after 2026-10-17 would read
about a point higher than the same player before it.

This script measures that gap where both answers exist and fills it in
where only the rebuild exists:

1. On every recording that logs all hits, rebuild the non-player hits the
   old way and compare with the hits on the wire. Per ordnance, the share of
   "rebuilt misses" that were really hits is its silent-hit rate.
2. On every earlier recording, add `rate x rebuilt misses` hits per player
   and weapon.

Output: data/processed/wrapped/<year>/hit_topup.json, read by
scripts/wrapped_corpus.py. The file also carries a held-out check: rates
learned on half of the full-hit recordings, tested against the other half.

Usage:
    python scripts/wrapped_hits.py --year 2026
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))

import process_stats as ps  # noqa: E402
from wrapped_corpus import weapon_family  # noqa: E402

PROCESSED = ps.PROJECT_ROOT / "data" / "processed"
SCHEMA_VERSION = 1
MIN_RATE = 0.02          # below this the rebuild is treated as exact
MIN_REBUILT_MISSES = 300  # shots behind a rate before it is trusted
MIN_CHECK_GAMES = 8       # games in the test half for a player to be scored


def _key(odf: str) -> str:
    return (odf or "").strip().lower()


def scan(path: Path, match_id: str) -> tuple[dict, dict]:
    """Per (shooter, ordnance): shots, player hits, self hits, non-player
    hits on the wire, and the pipeline's damage-event rebuild of the last."""
    session, schema = ps.load_session(path)[:2]
    events = session.event_stream
    calib = ps._calibrate_damage_events(events, schema, match_id)
    shots: dict = defaultdict(int)
    pvp: dict = defaultdict(int)
    own: dict = defaultdict(int)
    wire: dict = defaultdict(int)
    for evt in events:
        kind = evt.WhichOneof("event_type")
        if kind == "bullet_init":
            b = evt.bullet_init
            k = _key(b.ordnance_odf)
            if b.shooter > 0 and k:
                shots[(b.shooter, k)] += 1
        elif kind == "bullet_hit":
            b = evt.bullet_hit
            k = _key(b.ordnance_odf)
            if b.shooter <= 0 or not k:
                continue
            if b.victim == b.shooter:
                own[(b.shooter, k)] += 1
            elif b.victim > 0:
                pvp[(b.shooter, k)] += 1
            else:
                wire[(b.shooter, k)] += 1
    # Rebuild as if the recording held player hits only.
    blind = dict(calib, has_bullet_hit=True)
    out = {}
    for (s, k), n in shots.items():
        est, _ = ps._estimate_weapon_hits(blind, s, k, n, pvp[(s, k)], own[(s, k)])
        out[(s, k)] = {"shots": n, "pvp": pvp[(s, k)], "own": own[(s, k)],
                       "wire": wire[(s, k)], "est": est}
    return out, calib


def learn(rows: list[dict]) -> dict[str, dict]:
    num: dict = defaultdict(int)
    den: dict = defaultdict(int)
    tot: dict = defaultdict(lambda: defaultdict(int))
    for r in rows:
        k = r["k"]
        num[k] += r["wire"] - r["est"]
        den[k] += max(0, r["shots"] - r["pvp"] - r["own"] - r["est"])
        for f in ("shots", "wire", "est"):
            tot[k][f] += r[f]
    rates = {}
    for k in den:
        if den[k] < MIN_REBUILT_MISSES:
            continue
        u = num[k] / den[k]
        if u >= MIN_RATE:
            rates[k] = {"rate": round(min(u, 1.0), 4), "shots": tot[k]["shots"],
                        "hits_logged": tot[k]["wire"], "hits_rebuilt": tot[k]["est"]}
    return rates


def topped(r: dict, rates: dict) -> float:
    u = (rates.get(r["k"]) or {}).get("rate", 0.0)
    return u * max(0, r["shots"] - r["pvp"] - r["own"] - r["est"])


def held_out(rows: list[dict]) -> dict:
    """Learn on every other full-hit recording, test on the rest."""
    mids = sorted({r["m"] for r in rows})
    train, test = set(mids[::2]), set(mids[1::2])
    rates = learn([r for r in rows if r["m"] in train])
    acc: dict = defaultdict(lambda: [0, 0, 0, 0.0])
    games: dict = defaultdict(set)
    for r in rows:
        if r["m"] not in test:
            continue
        a = acc[r["s"]]
        base = r["pvp"] + r["own"]
        a[0] += r["shots"]
        a[1] += base + r["wire"]
        a[2] += base + r["est"]
        a[3] += base + r["est"] + topped(r, rates)
        games[r["s"]].add(r["m"])
    scored = [a for s, a in acc.items() if len(games[s]) >= MIN_CHECK_GAMES and a[0]]
    if not scored:
        return {}
    err = lambda i: [abs(a[i] - a[1]) / a[0] * 100 for a in scored]  # noqa: E731
    return {
        "train_recordings": len(train), "test_recordings": len(test), "players": len(scored),
        "rebuilt_mean_abs_points": round(sum(err(2)) / len(scored), 2),
        "rebuilt_max_abs_points": round(max(err(2)), 2),
        "topped_up_mean_abs_points": round(sum(err(3)) / len(scored), 2),
        "topped_up_max_abs_points": round(max(err(3)), 2),
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--year", type=int, required=True)
    args = ap.parse_args(argv)

    odf_db = json.loads(ps.ODF_PATH.read_text(encoding="utf-8")) if ps.ODF_PATH.exists() else {}
    resolve_weapon = ps.build_weapon_name_resolver(odf_db)
    raw = {}
    for p in sorted(ps.SESSIONS_DIR.rglob("*.binpb.gz")):
        raw.setdefault((p.parent.name, p.name), p)
        raw.setdefault((None, p.name), p)

    full_rows: list[dict] = []     # recordings that log every hit
    blind: dict[str, dict] = {}    # match id -> per (shooter, ordnance) counts
    manifest = json.loads((PROCESSED / "matches.json").read_text(encoding="utf-8"))
    for entry in manifest:
        m = json.loads((PROCESSED / entry["file"]).read_text(encoding="utf-8"))["match"]
        if not m["id"].startswith(str(args.year)) or not m.get("has_bullet_hit_data", True):
            continue
        source = (m.get("event_calibration") or {}).get("hits_est_source")
        path = raw.get((m.get("submitter"), m.get("source_file"))) or raw.get((None, m.get("source_file")))
        if source is None or path is None:
            continue
        if source == "wire":
            if m["id"] in ps.SLOT_CREDITED_MATCHES:
                continue
            counts, _ = scan(path, m["id"])
            for (s, k), c in counts.items():
                full_rows.append(dict(c, m=m["id"], s=s, k=k))
        else:
            blind[m["id"]] = scan(path, m["id"])[0]

    rates = learn(full_rows)
    matches = {}
    added = 0
    for mid, counts in sorted(blind.items()):
        per: dict = defaultdict(lambda: defaultdict(float))
        for (s, k), c in counts.items():
            extra = topped(dict(c, k=k), rates)
            if extra > 0:
                per[str(s)][weapon_family(resolve_weapon(k))] += extra
        block = {}
        for s, fams in per.items():
            by = {f: int(round(v)) for f, v in sorted(fams.items()) if round(v) > 0}
            if by:
                block[s] = {"hits": sum(by.values()), "by_weapon": by}
                added += block[s]["hits"]
        if block:
            matches[mid] = block

    tot = {f: sum(r[f] for r in full_rows) for f in ("shots", "pvp", "own", "wire", "est")}
    out = {
        "schema_version": SCHEMA_VERSION, "year": args.year,
        "full_hit_recordings": len({r["m"] for r in full_rows}),
        "topped_up_recordings": len(matches), "player_hit_only_recordings": len(blind),
        "hits_added": added,
        "pool_on_full_hit_recordings": {
            "shots": tot["shots"],
            "accuracy_logged": round((tot["pvp"] + tot["own"] + tot["wire"]) / max(1, tot["shots"]), 4),
            "accuracy_rebuilt": round((tot["pvp"] + tot["own"] + tot["est"]) / max(1, tot["shots"]), 4),
        },
        "held_out_check": held_out(full_rows),
        "rates": {k: dict(v, weapon=weapon_family(resolve_weapon(k))) for k, v in sorted(rates.items())},
        "matches": matches,
    }
    dest = PROCESSED / "wrapped" / str(args.year) / "hit_topup.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
        f.write("\n")
    print(f"wrote {dest.relative_to(ps.PROJECT_ROOT)}: {len(rates)} weapons with a silent-hit rate, "
          f"{added} hits added over {len(matches)} recordings")
    print("held-out check:", json.dumps(out["held_out_check"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
