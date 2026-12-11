#!/usr/bin/env python3
"""Gate: the browser reads data/ only through the data root.

Every URL into data/ goes through js/data-root.js (`vsrData`,
`VSR_DATA_ROOT`) or js/data-root.mjs (`dataUrl`, `DATA_ROOT`), so data/
can be served from another origin (data.vsr.bz). This fails on a string
that starts a data path by itself: 'data/…', "../data/…", `../../data/…`,
`${prefix}data/…`, or a bare 'data/' joined to something.

Comments are skipped. A line that must keep a literal path (session files,
which stay on raw GitHub) ends with the marker `data-url-ok`.

usage: python scripts/check_data_urls.py [paths...]
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# A quote, backtick or "}" (end of a ${…} prefix), then any ../, then data/.
PATTERN = re.compile(r"""(?:['"`]|\})(?:\.\./)*data/(?:[A-Za-z0-9_.$-]|['"`])""")
COMMENT = re.compile(r"^\s*(//|\*|/\*|<!--)")
MARKER = "data-url-ok"

SCAN_PREFIXES = ("js/", "_map-analysis/render/")
SCAN_SUFFIXES = (".js", ".mjs", ".html")
SKIP = (
    "js/data-root.js",
    "js/data-root.mjs",
    "js/vendor/",
)


def tracked_files() -> list[str]:
    out = subprocess.run(
        ["git", "ls-files", "--", "js", "_map-analysis/render", "*.html"],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout.split()
    keep = []
    for rel in out:
        if not rel.endswith(SCAN_SUFFIXES) or rel.startswith(SKIP):
            continue
        # Page HTML anywhere in the site, scripts under js/ and the render
        # page; not the research folders, data/ itself, or elo/analysis (a
        # static paper that names data files in its text).
        if rel.endswith(".html"):
            if rel.startswith(("data/", "tmp/", "_object-render/", "_axis-analysis/",
                               "_ui-cursor/", "critique/", "portal/", "elo/analysis/",
                               "_map-analysis/vsrmaplist/",
                               "_map-analysis/reference-repos/", "_map-analysis/calibration/")):
                continue
        elif not rel.startswith(SCAN_PREFIXES):
            continue
        # A sparse checkout (pages.yml) lists files it did not write.
        if (ROOT / rel).is_file():
            keep.append(rel)
    return keep


def scan(rel: str) -> list[str]:
    hits = []
    text = (ROOT / rel).read_text(encoding="utf-8", errors="replace")
    for n, line in enumerate(text.splitlines(), 1):
        if MARKER in line or COMMENT.match(line):
            continue
        # Social preview tags carry absolute https://vsr.bz/data/ URLs on
        # purpose: crawlers need a fixed address.
        if "og:image" in line or "twitter:image" in line:
            continue
        if PATTERN.search(line):
            hits.append(f"{rel}:{n}: {line.strip()[:140]}")
    return hits


def main(argv: list[str]) -> int:
    files = argv or tracked_files()
    hits = [h for rel in files for h in scan(rel)]
    if hits:
        print("Data paths built without the data root (use vsrData / dataUrl):", file=sys.stderr)
        for h in hits:
            print("  " + h, file=sys.stderr)
        return 1
    print(f"ok: {len(files)} files read data/ through the data root")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
