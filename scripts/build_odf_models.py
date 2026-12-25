"""Write data/models/odf_models.json: ODF stem -> model stem, a small slice of
data/models/index.json (3.5 MB) for pages that draw one ship as a line plate
(js/ink/ship.js). Run after the models index is rebuilt.

    python scripts/build_odf_models.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "models" / "index.json"
OUT = ROOT / "data" / "models" / "odf_models.json"


def main() -> int:
    index = json.loads(SRC.read_text(encoding="utf-8"))
    pairs = {k[:-4] if k.endswith(".odf") else k: v for k, v in sorted((index.get("odf_index") or {}).items())}
    OUT.write_text(json.dumps({"source": "data/models/index.json", "odf": pairs}, separators=(",", ":")) + "\n",
                   encoding="utf-8", newline="\n")
    print(f"odf_models.json: {len(pairs)} ODFs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
