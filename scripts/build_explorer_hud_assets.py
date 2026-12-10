"""HUD art and ship sounds for the Game Explorer, lifted from the local BZ2R
install and the VSR workshop packs.

Standalone. Not invoked by process_stats.py. Writes:

- data/ui/explorer/gauge.png, radar.png
- data/ui/explorer/wire_<name>.png for every VSR unit's status image
  (GameObjectClass unitStatus, else wire_<baseName>, baseName defaulting to
  the ODF name; a MorphTank's deployed image appends 2; guide 1159-1168,
  5034), as found in the game's search order, plus wire_blank; and
  icon_<name>.png for every VSR vehicle and pilot's group-panel icon
  (GameObjectClass unitIcon, else icon_<baseName>; guide 1164-1166) plus
  the base-panel icons (bzgame_base.cfg icon_base, icon_base_nav and the
  recycler / factory / armory slot icons)
- data/ui/explorer/palette.json from bzgame_init_color.cfg
- data/ui/explorer/index.json
- data/audio/<stem>.wav for every ship sound a VSR vehicle names, plus the
  deploy and build sounds (DeployableClass soundDeploy / soundUndeploy,
  Factory / Armory / ConstructionRig soundBuild / soundFinish) of VSR
  vehicles and buildings (HoverCraftClass soundThrust / soundTurbo / soundFly / soundJump,
  MorphTankClass soundThrust, TrackedVehicleClass engineSound / treadSound,
  WalkerClass engineSound / stepSound / jumpSound / landSound, CraftClass
  collideTerrainSound with its guide default collide03), plus the
  races' satellite-view event sounds (config/[if]event.odf EVENT_SOUND_10 /
  EVENT_SOUND_15, played by CommBunkerClass DoBettyOn / DoBettyOff),
  skipping clips already vendored. Search order is the game's
  (build_fx_assets).

    python scripts/build_explorer_hud_assets.py
"""
from __future__ import annotations

import json
import re
import shutil
import sys
import wave
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS / "object-render"))
sys.path.insert(0, str(SCRIPTS))

from dds_decode import decode_dds  # noqa: E402
from build_fx_assets import search_roots, index_files, DEFAULT_WS  # noqa: E402

REPO = SCRIPTS.parent
OUT = REPO / "data" / "ui" / "explorer"
AUDIO_DIR = REPO / "data" / "audio"
ODF_PATH = REPO / "data" / "odf.min.json"
DEFAULT_BZ2R = Path(r"C:\Program Files (x86)\Steam\steamapps\common\BZ2R")
SOUND_KEYS = {
    "HoverCraftClass": ("soundThrust", "soundTurbo", "soundFly", "soundJump"),
    "MorphTankClass": ("soundThrust",),
    "TrackedVehicleClass": ("engineSound", "treadSound"),
    "WalkerClass": ("engineSound", "stepSound", "jumpSound", "landSound"),
    "CraftClass": ("collideTerrainSound", "CollideTerrainSound"),
    # Deploy / morph and build sounds (guide DeployableClass, FactoryClass,
    # ArmoryClass, ConstructionRigClass), on vehicles and buildings alike.
    "DeployableClass": ("soundDeploy", "soundUndeploy"),
    "TrackedDeployableClass": ("soundDeploy", "soundUndeploy"),
    "FactoryClass": ("soundBuild", "soundFinish"),
    "ArmoryClass": ("soundBuild", "soundFinish"),
    "ConstructionRigClass": ("soundBuild", "soundFinish"),
    "ScavengerClass": ("soundPickup",),
}
# Unit voices (js/explorer/voices.js): every *Msg key of these sections,
# the guide's "AI Unit Message" lines (CraftClass) and a producer's
# FactoryClass messages. VSR ODFs only; they carry their parents' lines.
VOICE_SECTIONS = ("CraftClass", "FactoryClass")
# Guide defaults for sounds a craft plays when its ODF leaves the key out.
DEFAULT_SOUNDS = ("collide03",)  # CraftClass CollideTerrainSound
COLOR_RE = re.compile(
    r"(Foreground|Background|Gradient)\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)"
)
ICON_BUCKETS = ("Vehicle", "Pilot")
BASE_ICONS = ("icon_base", "icon_base_nav", "icon_base_recy", "icon_base_fact", "icon_base_armo")
WIRE_BUCKETS = ("Vehicle", "Building", "Pilot", "Powerup")
# Satellite view on / off (guide CommBunkerClass DoBettyOn / DoBettyOff).
EVENT_SOUND_KEYS = ("EVENT_SOUND_10", "EVENT_SOUND_15")
# Console cheat voice clips: on (1) / off (0) per cheat word. The engine's
# table at .rdata bzfree1.wav .. bzedit0.wav (toggle at 0x497038).
CHEAT_SOUNDS = tuple(f"bz{w}{n}" for w in ("free", "tnt", "body", "radar") for n in (1, 0))
EVENT_RE = re.compile(r'^\s*(EVENT_SOUND_\d+)\s*=\s*"([^"]+)"', re.MULTILINE)


def palette(cfg: Path) -> dict:
    groups: dict[str, dict] = {}
    current = "DEFAULT"
    if not cfg.is_file():
        return groups
    for line in cfg.read_text(encoding="utf-8", errors="replace").splitlines():
        m = re.search(r'DefineColorGroup\("([^"]+)"\)', line)
        if m:
            current = m.group(1)
            groups.setdefault(current, {})
            continue
        c = COLOR_RE.search(line)
        if not c:
            continue
        kind, idx, r, g, b, a = c.groups()
        groups.setdefault(current, {})[f"{kind.lower()}_{idx}"] = [int(r), int(g), int(b), int(a)]
    return groups


def save_dds(src: Path, dest: Path) -> bool:
    if not src.is_file():
        return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    decode_dds(src, max_dim=256).save(dest)
    return True


def save_image(src: Path, dest: Path) -> bool:
    """A .dds through the decoder, a .tga / .png through PIL, at most 256 px."""
    if src.suffix.lower() == ".dds":
        return save_dds(src, dest)
    from PIL import Image
    dest.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(src).convert("RGBA")
    im.thumbnail((256, 256))
    im.save(dest)
    return True


def wire_names() -> list[str]:
    """The status image name every VSR unit asks for (unitStatus, else
    wire_<baseName>), plus the deployed `2` variant of a MorphTank's."""
    db = json.loads(ODF_PATH.read_text(encoding="utf-8"))
    names: set[str] = set()
    for bucket in WIRE_BUCKETS:
        for odf, entry in (db.get(bucket) or {}).items():
            if "vsr" not in odf.lower():
                continue
            go = entry.get("GameObjectClass") or {}
            status = str(go.get("unitStatus") or "").strip().strip('"').lower()
            base = str(go.get("baseName") or odf[:-4]).strip().strip('"').lower()
            name = Path(status).stem if status else f"wire_{base}"
            names.add(name)
            if "MorphTankClass" in entry:
                names.add(name + "2")
    return sorted(names)


def ship_sound_stems() -> list[str]:
    """Every wav stem a VSR Vehicle or Building ODF names in its sound keys."""
    db = json.loads(ODF_PATH.read_text(encoding="utf-8"))
    stems: set[str] = set()
    entries = list((db.get("Vehicle") or {}).values())
    entries += [e for k, e in (db.get("Building") or {}).items() if k.endswith("_vsr.odf")]
    for entry in entries:
        for section, keys in SOUND_KEYS.items():
            sec = entry.get(section) or {}
            for key in keys:
                raw = sec.get(key)
                if not raw:
                    continue
                stem = str(raw).strip().strip('"').lower()
                if stem.upper() == "NULL":
                    continue
                stem = re.sub(r"\.wav$", "", stem)
                if stem:
                    stems.add(stem)
    return sorted(stems)


def voice_stems() -> list[str]:
    """Every wav stem a VSR Vehicle or Building ODF names in a voice key."""
    db = json.loads(ODF_PATH.read_text(encoding="utf-8"))
    stems: set[str] = set()
    for bucket in ("Vehicle", "Building"):
        for odf, entry in (db.get(bucket) or {}).items():
            if "vsr" not in odf.lower():
                continue
            for section in VOICE_SECTIONS:
                for key, raw in (entry.get(section) or {}).items():
                    if not key.lower().endswith("msg") or not isinstance(raw, str):
                        continue
                    stem = re.sub(r"\.wav$", "", raw.strip().strip('"').lower())
                    if stem and stem != "null":
                        stems.add(stem)
    return sorted(stems)


def event_sound_stems(bz2r: Path) -> list[str]:
    """Satellite-view event sounds of the races that ship an *event.odf."""
    stems: set[str] = set()
    config = bz2r / "bz2r_res" / "config"
    for path in sorted(config.glob("?event.odf")):
        text = path.read_text(encoding="utf-8", errors="replace")
        for key, raw in EVENT_RE.findall(text):
            if key not in EVENT_SOUND_KEYS:
                continue
            stem = re.sub(r"\.wav$", "", raw.strip().lower())
            if stem:
                stems.add(stem)
    return sorted(stems)


def icon_names() -> list[str]:
    """The group-panel icon every VSR vehicle and pilot asks for: unitIcon,
    else icon_<baseName>, baseName defaulting to the ODF name (guide
    1164-1166), plus the base-panel icons."""
    db = json.loads(ODF_PATH.read_text(encoding="utf-8"))
    names: set[str] = set(BASE_ICONS)
    for bucket in ICON_BUCKETS:
        for odf, entry in (db.get(bucket) or {}).items():
            if "vsr" not in odf.lower():
                continue
            go = entry.get("GameObjectClass") or {}
            icon = str(go.get("unitIcon") or "").strip().strip('"').lower()
            base = str(go.get("baseName") or odf[:-4]).strip().strip('"').lower()
            names.add(Path(icon).stem if icon else f"icon_{base}")
    return sorted(names)


def vendor_sounds(bz2r: Path, workshop: Path) -> tuple[int, int, list[str], dict[str, int]]:
    """Copy missing ship wavs into data/audio.

    Returns (copied, present, missing, rates) where `rates` maps every
    vendored stem to its native sample rate. The engine plays soundThrust at
    THRUST_PITCH_BASE 11025 Hz, so an 8000 Hz clip (evtanken) is pitched up;
    the page needs the native rate to reproduce that.
    """
    stems = sorted(set(ship_sound_stems()) | set(voice_stems()) | set(event_sound_stems(bz2r))
                   | set(DEFAULT_SOUNDS) | set(CHEAT_SOUNDS))
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    wanted = [s for s in stems if not (AUDIO_DIR / f"{s}.wav").exists()]
    present = len(stems) - len(wanted)
    copied = 0
    missing: list[str] = []
    if wanted:
        files = index_files(search_roots(bz2r, workshop), {".wav"})
        for stem in wanted:
            src = files.get(stem)
            if not src:
                missing.append(stem)
                continue
            shutil.copyfile(src, AUDIO_DIR / f"{stem}.wav")
            copied += 1
    rates: dict[str, int] = {}
    for stem in stems:
        path = AUDIO_DIR / f"{stem}.wav"
        if not path.exists():
            continue
        try:
            with wave.open(str(path)) as w:
                rates[stem] = int(w.getframerate())
        except (wave.Error, EOFError):
            pass   # non-PCM header; the page falls back to 11025
    return copied, present, missing, rates


def bake_radar_dish(bz2r: Path, dest: Path) -> bool:
    """The 3D cockpit radar's dish mesh (rdata "ihrad00.xsi", baked at
    Play_CockpitRadarXSIScale 0.75 as bakedm/ihrad00_0.75.msh) to GLB, with
    the object-render converter (Z negated for glTF). Its texture is
    ihrad00.dds, vendored as radar.png."""
    src = bz2r / "bz2r_res" / "bakedm" / "ihrad00_0.75.msh"
    if not src.is_file():
        return False
    sys.path.insert(0, str(SCRIPTS.parent / "_map-analysis" / "scripts"))
    import convert_msh as cm  # noqa: E402
    from msh_parser import parse_msh  # noqa: E402
    # The converter caches the diffuse into the model corpus' texture
    # folders; the dish uses radar.png, so drop copies this call created.
    strays = [cm.PROJECT_ROOT / "data" / "models" / "textures" / sub / f"ihrad00{ext}"
              for sub, ext in (("hq", ".dds"), ("perf", ".png"))]
    new = [f for f in strays if not f.exists()]
    roots = cm.resolve_roots(None)
    cm._worker_init(cm.build_file_index(roots, "dds"), cm.build_file_index(roots, "material"), {}, {},
                    {"handedness": True, "force": False, "verbose": False})
    gb, _prims, *_rest = cm._build_groups(parse_msh(src)[0], src.parent, True)
    dest.write_bytes(gb.to_bytes(node_name="ihrad00"))
    for f in new:
        f.unlink(missing_ok=True)
    return True


def main() -> None:
    bz2r = DEFAULT_BZ2R
    hud = bz2r / "bz2r_res" / "baked" / "HUD"
    OUT.mkdir(parents=True, exist_ok=True)
    copied, present, missing, rates = vendor_sounds(bz2r, DEFAULT_WS)
    print(f"ship sounds: {copied} copied, {present} already vendored, {len(missing)} missing"
          + (f" ({', '.join(missing[:12])})" if missing else ""))
    files = {}
    if save_dds(hud / "gauge.dds", OUT / "gauge.png"):
        files["gauge"] = "gauge.png"
    if save_dds(hud / "ihrad00.dds", OUT / "radar.png"):
        files["radar"] = "radar.png"
    if bake_radar_dish(bz2r, OUT / "ihrad00.glb"):
        files["radarDish"] = "ihrad00.glb"
    # Engine flame art (guide defaults flameSpriteName = splash.0, flame
    # streak texture trail.tga which the FX build already vendors).
    fx_tex = bz2r / "bz2r_res" / "baked" / "Effects" / "Textures"
    if save_dds(fx_tex / "splash.dds", OUT / "splash.png"):
        files["splash"] = "splash.png"
    if save_dds(fx_tex / "flame.dds", OUT / "flame.png"):
        files["flame"] = "flame.png"
    wires = []
    icons = []
    art = index_files(search_roots(bz2r, DEFAULT_WS), {".dds", ".tga", ".png"})
    for name in wire_names():
        src = art.get(name)
        if src and save_image(src, OUT / f"{name}.png"):
            wires.append({"stem": name, "file": f"{name}.png"})
    icon_missing = []
    for name in icon_names():
        src = art.get(name)
        if src and src.suffix.lower() in (".dds", ".tga", ".png") and save_image(src, OUT / f"{name}.png"):
            icons.append({"stem": name, "file": f"{name}.png"})
        else:
            icon_missing.append(name)
    if icon_missing:
        print(f"icons not found: {len(icon_missing)} ({', '.join(icon_missing[:20])})")
    colors = palette(bz2r / "bz2r_res" / "config" / "game" / "bzgame_init_color.cfg")
    (OUT / "palette.json").write_text(json.dumps(colors, indent=2) + "\n", encoding="utf-8")
    index = {
        "schema_version": 1,
        "source": "BZ2R bz2r_res/baked/HUD + config/game/bzgame_init_color.cfg",
        "files": files,
        "wires": wires,
        "icons": icons,
        "palette": "palette.json",
        "sound_rates": dict(sorted(rates.items())),
    }
    (OUT / "index.json").write_text(json.dumps(index, indent=2) + "\n", encoding="utf-8")
    print(f"explorer hud: {len(files)} sheets, {len(wires)} wires, {len(icons)} icons, {len(colors)} color groups")


if __name__ == "__main__":
    main()
