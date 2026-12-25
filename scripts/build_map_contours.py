#!/usr/bin/env python3
"""Contour plates for every map that has a heightmap.

The match page draws the played map's contour lines behind its header. The
lines are the same ones the Wrapped cards use (scripts/wrapped_terrain.py),
written here for every map in data/render/ rather than one year's top maps,
so the browser never touches a heightmap.

    python scripts/build_map_contours.py

Output: data/maps/contours/<map>.json, one per data/render/<map>.3d.json.
Run after the 3D map extracts are rebuilt.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import wrapped_terrain  # noqa: E402

OUT = ROOT / "data" / "maps" / "contours"


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    written = unchanged = skipped = 0
    for src in sorted((ROOT / "data" / "render").glob("*.3d.json")):
        stem = src.name[: -len(".3d.json")]
        plate = wrapped_terrain.contours(stem)
        if plate is None:
            skipped += 1
            continue
        text = json.dumps(plate, separators=(",", ":"), sort_keys=True)
        dst = OUT / f"{stem}.json"
        if dst.exists() and dst.read_text(encoding="utf-8") == text:
            unchanged += 1
            continue
        dst.write_text(text, encoding="utf-8", newline="\n")
        written += 1
    print(f"map contours: {written} written, {unchanged} unchanged, {skipped} without a heightmap")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
