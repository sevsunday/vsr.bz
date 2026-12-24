#!/usr/bin/env python3
"""Terrain contour plates for the Wrapped page.

Reads a map's heightmap from data/render/<map>.3d.json and writes its
contour lines as SVG path data, one path per height level. The Wrapped
page draws these as card backdrops, so the browser never touches the
heightmap itself.

    python scripts/wrapped_terrain.py --year 2026

Output: data/processed/wrapped/terrain/<map>.json for every map in that
year's community.json that has a heightmap and either enough games for a
map card or is some player's most-played map.
"""
from __future__ import annotations

import argparse
import base64
import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RENDER_DIR = ROOT / "data" / "render"
WRAPPED_DIR = ROOT / "data" / "processed" / "wrapped"

TERRAIN_SCHEMA_VERSION = 1
GRID = 160          # the heightmap is box-averaged down to this many cells a side
LEVELS = 9          # contour lines between the 4th and 96th height percentile
VIEW = 1000         # path coordinates run 0..VIEW on both axes
MIN_GAMES = 5       # same floor as the map cards (wrapped_stats.MIN_MAP_GAMES)
MIN_POINTS = 6      # drop specks shorter than this many joined points
SIMPLIFY = 1.6      # Douglas-Peucker tolerance in VIEW units


def load_heights(stem: str) -> list[list[float]] | None:
    path = RENDER_DIR / f"{stem}.3d.json"
    if not path.exists():
        return None
    hm = json.loads(path.read_text(encoding="utf-8")).get("heightmap") or {}
    if hm.get("encoding") != "int16_le_base64" or not hm.get("data"):
        return None
    nx, nz = int(hm["cells_x"]), int(hm["cells_z"])
    raw = base64.b64decode(hm["data"])
    if len(raw) < nx * nz * 2:
        return None
    vals = struct.unpack(f"<{nx * nz}h", raw[: nx * nz * 2])
    scale, base = float(hm.get("scale") or 1.0), float(hm.get("base_offset_m") or 0.0)
    step = max(1, max(nx, nz) // GRID)
    rows = []
    for z0 in range(0, nz - step + 1, step):
        row = []
        for x0 in range(0, nx - step + 1, step):
            acc = 0
            for dz in range(step):
                off = (z0 + dz) * nx + x0
                acc += sum(vals[off: off + step])
            row.append(acc / (step * step) * scale + base)
        rows.append(row)
    return rows


def _levels(grid: list[list[float]]) -> list[float]:
    flat = sorted(v for row in grid for v in row)
    lo, hi = flat[int(len(flat) * 0.04)], flat[int(len(flat) * 0.96) - 1]
    if hi - lo < 1e-6:
        return []
    return [lo + (hi - lo) * (i + 0.5) / LEVELS for i in range(LEVELS)]


# Marching squares. Corner bits: 1 top-left, 2 top-right, 4 bottom-right,
# 8 bottom-left. Edges: 0 top, 1 right, 2 bottom, 3 left.
_CASES = {
    1: ((3, 0),), 2: ((0, 1),), 3: ((3, 1),), 4: ((1, 2),), 5: ((3, 0), (1, 2)),
    6: ((0, 2),), 7: ((3, 2),), 8: ((2, 3),), 9: ((2, 0),), 10: ((0, 1), (2, 3)),
    11: ((2, 1),), 12: ((1, 3),), 13: ((1, 0),), 14: ((0, 3),),
}


def _segments(grid: list[list[float]], level: float):
    nz, nx = len(grid), len(grid[0])

    def cross(a: float, b: float) -> float:
        return 0.5 if a == b else (level - a) / (b - a)

    for z in range(nz - 1):
        r0, r1 = grid[z], grid[z + 1]
        for x in range(nx - 1):
            tl, tr, br, bl = r0[x], r0[x + 1], r1[x + 1], r1[x]
            case = (tl > level) | ((tr > level) << 1) | ((br > level) << 2) | ((bl > level) << 3)
            if case in (0, 15):
                continue
            pts = {}
            for a, b in _CASES[case]:
                for e in (a, b):
                    if e in pts:
                        continue
                    # Edge points are keyed by the grid edge they sit on, so
                    # neighbouring cells produce the same key and join up.
                    if e == 0:
                        pts[e] = ((x, z, 0), (x + cross(tl, tr), z))
                    elif e == 1:
                        pts[e] = ((x + 1, z, 1), (x + 1, z + cross(tr, br)))
                    elif e == 2:
                        pts[e] = ((x, z + 1, 0), (x + cross(bl, br), z + 1))
                    else:
                        pts[e] = ((x, z, 1), (x, z + cross(tl, bl)))
                yield pts[a], pts[b]


def _join(segments) -> list[list[tuple[float, float]]]:
    ends: dict[tuple, list[int]] = {}
    segs = []
    for a, b in segments:
        i = len(segs)
        segs.append((a, b))
        ends.setdefault(a[0], []).append(i)
        ends.setdefault(b[0], []).append(i)
    used = [False] * len(segs)
    lines = []

    def walk(key, line):
        while True:
            nxt = next((i for i in ends.get(key, ()) if not used[i]), None)
            if nxt is None:
                return
            used[nxt] = True
            a, b = segs[nxt]
            other = b if a[0] == key else a
            line.append(other[1])
            key = other[0]

    for i, (a, b) in enumerate(segs):
        if used[i]:
            continue
        used[i] = True
        line = [a[1], b[1]]
        walk(b[0], line)
        line.reverse()
        walk(a[0], line)
        lines.append(line)
    return lines


def _simplify(line: list[tuple[float, float]], tol: float) -> list[tuple[float, float]]:
    if len(line) < 3:
        return line
    keep = [False] * len(line)
    keep[0] = keep[-1] = True
    stack = [(0, len(line) - 1)]
    while stack:
        i0, i1 = stack.pop()
        (x0, y0), (x1, y1) = line[i0], line[i1]
        dx, dy = x1 - x0, y1 - y0
        norm = (dx * dx + dy * dy) ** 0.5
        best, at = 0.0, -1
        for i in range(i0 + 1, i1):
            px, py = line[i]
            d = (abs(dy * (px - x0) - dx * (py - y0)) / norm if norm
                 else ((px - x0) ** 2 + (py - y0) ** 2) ** 0.5)
            if d > best:
                best, at = d, i
        if best > tol and at > 0:
            keep[at] = True
            stack.append((i0, at))
            stack.append((at, i1))
    return [p for p, k in zip(line, keep) if k]


def contours(stem: str) -> dict | None:
    grid = load_heights(stem)
    if not grid or len(grid) < 8:
        return None
    nz, nx = len(grid), len(grid[0])
    sx, sz = VIEW / (nx - 1), VIEW / (nz - 1)
    out = []
    for level in _levels(grid):
        parts = []
        for line in _join(_segments(grid, level)):
            if len(line) < MIN_POINTS:
                continue
            closed = line[0] == line[-1]
            # North is up on the page; the heightmap's z grows northward.
            pts = _simplify([(x * sx, VIEW - z * sz) for x, z in line], SIMPLIFY)
            if len(pts) < 3:
                continue
            d = "M" + "L".join(f"{round(x)} {round(y)}" for x, y in pts)
            parts.append(d + ("Z" if closed else ""))
        if parts:
            out.append({"h": round(level, 1), "d": "".join(parts)})
    if not out:
        return None
    flat = [v for row in grid for v in row]
    return {"schema_version": TERRAIN_SCHEMA_VERSION, "map": stem, "view": VIEW,
            "min_m": round(min(flat), 1), "max_m": round(max(flat), 1), "levels": out}


def run(year: int, log=print) -> dict:
    """Write the plates one year's cards use. A plate whose map has no
    heightmap in this checkout is left as it is."""
    community = json.loads((WRAPPED_DIR / str(year) / "community.json").read_text(encoding="utf-8"))
    out_dir = WRAPPED_DIR / "terrain"
    out_dir.mkdir(parents=True, exist_ok=True)
    # A player's home-turf card draws their own most-played map, however
    # few games the map had overall.
    home = set()
    for path in sorted((WRAPPED_DIR / str(year) / "players").glob("*.json")):
        played = (json.loads(path.read_text(encoding="utf-8")).get("maps") or {}).get("played") or []
        if played:
            home.add(played[0].get("key"))
    done, missing = 0, []
    for m in community.get("maps") or []:
        if not m.get("key") or ((m.get("games") or 0) < MIN_GAMES and m["key"] not in home):
            continue
        plate = contours(m["key"])
        if plate is None:
            missing.append(m["key"])
            continue
        plate["title"] = m.get("title") or m["key"]
        (out_dir / f"{m['key']}.json").write_text(
            json.dumps(plate, separators=(",", ":"), sort_keys=True), encoding="utf-8")
        done += 1
    log(f"terrain plates: {done} written to {out_dir.relative_to(ROOT)}"
        + (f", {len(missing)} maps without a heightmap: {', '.join(missing)}" if missing else ""))
    return {"written": done, "missing": missing}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--year", type=int, required=True)
    run(ap.parse_args().year)


if __name__ == "__main__":
    main()
