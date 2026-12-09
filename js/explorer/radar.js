/* Game Explorer: the game's two radars, toggled with R (radar_mode,
 * bz2r_res/config/input/bzinput_common.cfg:55).
 *
 * Cockpit radar (fun3d/cockpitradar.cpp), bz2r_res/config/GamePrefs.ini:
 *   Play_CockpitRadarWidth / Height 260 x 140 at XDiff 35, bottom
 *   (YMult 1, YDiff 0). The engine draws a 3D scene into a 640 x 480
 *   target (Play_CockpitRadarCameraWidth / Height) and shows it in that
 *   box: camera Dist 8, Near 6, Far 10, FOV 9 deg, Angle 30 deg above the
 *   dish. The dish is the ihrad00 mesh (baked at XSIScale 0.75; texture
 *   ihrad00.dds, whose atlas carries the N E S W letters and the player
 *   diamond). Its letters sit at engine N = +z, E = +x, so the dish turns
 *   with the heading. Inside it: a wireframe of the terrain every
 *   Play_CockpitRadarGridStep 8 grids (16 m) in colour (0, 120, 255),
 *   blips at their true relative height, each with a stem down to the
 *   ground under it, out to the craft's CraftClass rangeScan; no edge
 *   carets (Play_CockpitRadarCaretMode 0).
 *   Calibrated: the dish radius that rangeScan maps to (DISH_RANGE_R),
 *   the dish opacity and the blip size.
 *
 * Map radar (fun3d/mapradar.cpp): Play_MapRadarWidth / Height 128 x 128
 * at XDiff 30 from the left, 10 up from the bottom. North-up: the map's
 * minimap image, placed with the same worldRect and flip flags the 3D
 * replay drapes it with.
 *
 * Who shows (both radars): own team (green) and allies (blue) always; an
 * enemy (red) once a friendly scanner's ping has seen it. A scanner is a
 * friendly with CraftClass / CommBunkerClass rangeScan; it pings every
 * periodScan seconds ("seconds between Radar Pings", guide 2058-2062,
 * 3369-3373; 0 = continuous) and a contact stays at its pinged position
 * until that scanner pings again. canDetect false (guide 1203; Person),
 * isStealth (1261) and ScanTeamLimit (1285) hide objects. Console cheat
 * bzradar shows every enemy live.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { dataUrl, numOf } from './catalog.js';

export const RADAR_MODE_KEY = 'vt.xp.radar';
const CAM_DIST = 8;
const CAM_NEAR = 6;
const CAM_FAR = 10;
const CAM_FOV = 9;
const CAM_ANGLE = 30 * Math.PI / 180;
const TARGET_W = 640;
const TARGET_H = 480;
const GRID_M = 16;                     // GridStep 8 grids x 2 m
const GRID_COLOUR = new THREE.Color(0 / 255, 120 / 255, 255 / 255);
const DISH_RANGE_R = 0.74;             // dish radius (m) that rangeScan maps to (calibrated)
const DISH_OPACITY = 0.8;              // renderer choice
const BLIP_PX = 14;                    // in the 640 x 480 target, ~6 px on screen (renderer choice)
const CARET_R = 0.075;                 // player caret length in dish metres (renderer choice)
const REBUILD_M = 4;                   // re-sample the wireframe after this much travel
const REBUILD_SEC = 0.5;
const MAP_PX = 128;
const COLOURS = { own: '#3cff3c', ally: '#4aa3ff', enemy: '#ff3b30', player: '#ffffff' };
const DEFAULT_RANGE = 200;             // CraftClass rangeScan default (guide 2058)

function flag(v, dflt) {
  if (v == null || v === '') return dflt;
  return /^(1|true)$/i.test(String(v).replace(/"/g, '').trim());
}

/** Radar visibility keys of a unit (guide 1203, 1261, 1285). */
function radarKeys(u) {
  if (u._radarKeys) return u._radarKeys;
  const go = (u.data && u.data.GameObjectClass) || {};
  const person = u.role === 'pilot';
  u._radarKeys = {
    detect: flag(go.canDetect, !person),
    stealth: flag(go.isStealth, false),
    limit: numOf(go, 'ScanTeamLimit', 0),
  };
  return u._radarKeys;
}

/** rangeScan / periodScan of a scanner, or null. */
export function scanOf(u) {
  const d = u.data || {};
  const sec = d.CraftClass && d.CraftClass.rangeScan != null ? d.CraftClass
    : d.CommBunkerClass && d.CommBunkerClass.rangeScan != null ? d.CommBunkerClass : null;
  if (!sec) return null;
  return { range: numOf(sec, 'rangeScan', DEFAULT_RANGE), period: numOf(sec, 'periodScan', 0) };
}

/**
 * The shared contact model. `step(units, team, now, full)` returns
 * [{ unit, x, y, z, side, alpha }] for everything either radar may draw.
 * An enemy flashes at full strength where a ping saw it and fades out over
 * that scanner's periodScan (alpha = 1 - age / period); the freshest ping
 * of any scanner wins, and a continuous scanner (period 0) keeps it solid
 * and live. The fade shape is a renderer choice.
 */
export function createContacts() {
  const pings = new Map();   // scanner id -> { next, at, period, seen: Map(enemy id -> {unit, x, y, z}) }

  function step(units, team, now, full) {
    const out = [];
    const enemies = [];
    for (const u of units) {
      if (!u.alive || u.role === 'powerup') continue;
      const k = radarKeys(u);
      if (!k.detect || k.limit === 3) continue;
      if (u.team === team) out.push({ unit: u, x: u.body.x, y: u.body.y, z: u.body.z, side: 'own', alpha: 1 });
      else if (!k.stealth && k.limit === 0) enemies.push(u);
    }
    if (full) {
      for (const e of enemies) out.push({ unit: e, x: e.body.x, y: e.body.y, z: e.body.z, side: 'enemy', alpha: 1 });
      return out;
    }
    const live = new Set();
    const shown = new Map();
    for (const s of units) {
      if (!s.alive || s.team !== team) continue;
      const scan = scanOf(s);
      if (!scan) continue;
      live.add(s.id);
      let p = pings.get(s.id);
      if (!p) { p = { next: 0, at: now, period: 0, seen: new Map() }; pings.set(s.id, p); }
      const continuous = !(scan.period > 0);
      if (continuous || now >= p.next) {
        p.next = now + (continuous ? 0 : scan.period);
        p.at = now;
        p.period = continuous ? 0 : scan.period;
        p.seen.clear();
        for (const e of enemies) {
          if (Math.hypot(e.body.x - s.body.x, e.body.z - s.body.z) <= scan.range) {
            p.seen.set(e.id, { unit: e, x: e.body.x, y: e.body.y, z: e.body.z });
          }
        }
      }
      const alpha = p.period > 0 ? Math.max(0, 1 - (now - p.at) / p.period) : 1;
      for (const [id, c] of p.seen) {
        if (!c.unit.alive || alpha <= 0) continue;
        const had = shown.get(id);
        if (!had || alpha > had.alpha) shown.set(id, { ...c, alpha });
      }
    }
    for (const id of [...pings.keys()]) if (!live.has(id)) pings.delete(id);
    for (const c of shown.values()) out.push({ ...c, side: 'enemy' });
    return out;
  }

  return { step };
}

/**
 * root: the HUD element. world: the Explorer world (probe, mapData).
 */
export function createRadar(root, world) {
  let mode = 'cockpit';
  try { if (localStorage.getItem(RADAR_MODE_KEY) === 'map') mode = 'map'; } catch { /* default */ }
  const contacts = createContacts();

  // ---- cockpit radar -------------------------------------------------------------
  const dishCanvas = document.createElement('canvas');
  dishCanvas.className = 'vt-xp-radar';
  dishCanvas.setAttribute('aria-label', 'Radar');
  root.append(dishCanvas);
  let renderer = null;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: dishCanvas, alpha: true, antialias: true });
    renderer.setPixelRatio(1);
    renderer.setSize(TARGET_W, TARGET_H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } catch { renderer = null; }
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAM_FOV, TARGET_W / TARGET_H, CAM_NEAR, CAM_FAR);
  camera.position.set(0, Math.sin(CAM_ANGLE) * CAM_DIST, Math.cos(CAM_ANGLE) * CAM_DIST);
  camera.lookAt(0, 0, 0);
  // Everything is in the transparent pass so renderOrder layers it: dish,
  // grid, stems, blips.
  // Dish frame = the Explorer's scene frame (x east, z = -north), turned
  // so the heading points away from the camera.
  const dish = new THREE.Group();
  scene.add(dish);
  new GLTFLoader().load(dataUrl('ui/explorer/ihrad00.glb'), (gltf) => {
    new THREE.TextureLoader().load(dataUrl('ui/explorer/radar.png'), (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.material = new THREE.MeshBasicMaterial({
          map: tex, transparent: true, opacity: DISH_OPACITY, depthWrite: false, side: THREE.DoubleSide,
        });
        o.renderOrder = 0;
      });
      dish.add(gltf.scene);
    });
  }, undefined, () => {});
  const gridMat = new THREE.LineBasicMaterial({ color: GRID_COLOUR, transparent: true, opacity: 0.85 });
  const grid = new THREE.LineSegments(new THREE.BufferGeometry(), gridMat);
  grid.renderOrder = 1;
  dish.add(grid);
  const stemMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthTest: false });
  const stems = new THREE.LineSegments(new THREE.BufferGeometry(), stemMat);
  stems.renderOrder = 2;
  dish.add(stems);
  // Craft are round blips, buildings and turrets square ones.
  const dot = document.createElement('canvas');
  dot.width = 32;
  dot.height = 32;
  const dctx = dot.getContext('2d');
  dctx.fillStyle = '#fff';
  dctx.beginPath();
  dctx.arc(16, 16, 14, 0, Math.PI * 2);
  dctx.fill();
  const dotTex = new THREE.CanvasTexture(dot);
  const blipMat = new THREE.PointsMaterial({
    size: BLIP_PX, sizeAttenuation: false, vertexColors: true, transparent: true, depthTest: false, map: dotTex,
  });
  const blips = new THREE.Points(new THREE.BufferGeometry(), blipMat);
  blips.renderOrder = 3;
  dish.add(blips);
  const boxMat = new THREE.PointsMaterial({ size: BLIP_PX * 0.85, sizeAttenuation: false, vertexColors: true, transparent: true, depthTest: false });
  const boxes = new THREE.Points(new THREE.BufferGeometry(), boxMat);
  boxes.renderOrder = 3;
  dish.add(boxes);
  // The player: a caret at the centre pointing at the heading, and the view
  // cone (two lines at +-half the view camera's horizontal FOV). Heading-up,
  // so they never turn.
  const fixed = new THREE.Group();
  scene.add(fixed);
  const caretGeo = new THREE.BufferGeometry();
  caretGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.004, -CARET_R, -CARET_R * 0.6, 0.004, CARET_R * 0.55, 0, 0.004, CARET_R * 0.2,
    0, 0.004, -CARET_R, 0, 0.004, CARET_R * 0.2, CARET_R * 0.6, 0.004, CARET_R * 0.55,
  ], 3));
  const playerCaret = new THREE.Mesh(caretGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthTest: false, side: THREE.DoubleSide,
  }));
  playerCaret.renderOrder = 5;
  fixed.add(playerCaret);
  const cone = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.75, depthTest: false,
  }));
  cone.renderOrder = 4;
  fixed.add(cone);
  let coneFov = -1;
  function setCone(hfov) {
    if (Math.abs(hfov - coneFov) < 1e-4) return;
    coneFov = hfov;
    const a = Math.min(hfov, Math.PI * 0.98) / 2;
    const r = DISH_RANGE_R;
    cone.geometry.dispose();
    cone.geometry = new THREE.BufferGeometry();
    cone.geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0.003, 0, -Math.sin(a) * r, 0.003, -Math.cos(a) * r,
      0, 0.003, 0, Math.sin(a) * r, 0.003, -Math.cos(a) * r,
    ], 3));
  }
  let gridAt = null;
  let gridTime = -Infinity;
  const _c = new THREE.Color();

  function rebuildGrid(px, pz, refY, range, now) {
    const s = DISH_RANGE_R / range;
    const pts = [];
    const x0 = Math.floor((px - range) / GRID_M) * GRID_M;
    const z0 = Math.floor((pz - range) / GRID_M) * GRID_M;
    const n = Math.ceil((2 * range) / GRID_M) + 2;
    const h = new Float32Array((n + 1) * (n + 1));
    const inside = new Uint8Array((n + 1) * (n + 1));
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = x0 + i * GRID_M;
        const z = z0 + j * GRID_M;
        const k = j * (n + 1) + i;
        inside[k] = Math.hypot(x - px, z - pz) <= range ? 1 : 0;
        if (inside[k]) h[k] = world.groundAt(x, z);
      }
    }
    const put = (i, j) => {
      const k = j * (n + 1) + i;
      pts.push((x0 + i * GRID_M - px) * s, (h[k] - refY) * s, -(z0 + j * GRID_M - pz) * s);
    };
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const k = j * (n + 1) + i;
        if (!inside[k]) continue;
        if (i < n && inside[k + 1]) { put(i, j); put(i + 1, j); }
        if (j < n && inside[k + n + 1]) { put(i, j); put(i, j + 1); }
      }
    }
    grid.geometry.dispose();
    grid.geometry = new THREE.BufferGeometry();
    grid.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    gridAt = { x: px, z: pz, range };
    gridTime = now;
  }

  function setPoints(obj, pos, col) {
    obj.geometry.dispose();
    obj.geometry = new THREE.BufferGeometry();
    obj.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    obj.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  }

  function paintCockpit(player, list, range, now, hfov) {
    if (!renderer) return;
    setCone(hfov > 0 ? hfov : Math.PI / 3);
    const px = player.body.x;
    const pz = player.body.z;
    const refY = world.groundAt(px, pz);
    if (!gridAt || gridAt.range !== range || Math.hypot(px - gridAt.x, pz - gridAt.z) > REBUILD_M
      || now - gridTime > REBUILD_SEC) rebuildGrid(px, pz, refY, range, now);
    // The grid was sampled around gridAt; shift it under the player.
    const s = DISH_RANGE_R / range;
    grid.position.set((gridAt.x - px) * s, 0, -(gridAt.z - pz) * s);
    dish.rotation.y = Math.PI / 2 - (player.body.yaw || 0);
    const pos = [];
    const col = [];
    const boxPos = [];
    const boxCol = [];
    const stemPos = [];
    const stemCol = [];
    for (const c of list) {
      if (c.unit === player) continue;
      const dx = c.x - px;
      const dz = c.z - pz;
      if (Math.hypot(dx, dz) > range) continue;
      const x = dx * s;
      const z = -dz * s;
      const y = (c.y - refY) * s;
      _c.set(COLOURS[c.side]);
      const a = c.alpha == null ? 1 : c.alpha;
      const fixedUnit = c.unit.role === 'building' || c.unit.role === 'turret';
      (fixedUnit ? boxPos : pos).push(x, y, z);
      (fixedUnit ? boxCol : col).push(_c.r, _c.g, _c.b, a);
      const ground = (world.groundAt(c.x, c.z) - refY) * s;
      if (Math.abs(y - ground) > 2 * s) {
        stemPos.push(x, ground, z, x, y, z);
        stemCol.push(_c.r, _c.g, _c.b, a, _c.r, _c.g, _c.b, a);
      }
    }
    setPoints(blips, pos, col);
    setPoints(boxes, boxPos, boxCol);
    setPoints(stems, stemPos, stemCol);
    renderer.render(scene, camera);
  }

  // ---- map radar -------------------------------------------------------------------
  const mapCanvas = document.createElement('canvas');
  mapCanvas.className = 'vt-xp-mapradar';
  mapCanvas.setAttribute('aria-label', 'Map radar');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  mapCanvas.width = MAP_PX * 2 * dpr;
  mapCanvas.height = MAP_PX * 2 * dpr;
  root.append(mapCanvas);
  const mctx = mapCanvas.getContext('2d');
  const md = world.mapData || {};
  const wr = md.worldRect || null;
  let mapImg = null;
  if (md.minimapRel) {
    const img = new Image();
    img.onload = () => { mapImg = img; };
    img.src = new URL(md.minimapRel, new URL('../../_map-analysis/render/', import.meta.url)).href;
  }

  /** Raw (x, z) -> map canvas px (0..1 scaled by size), north up. */
  function mapPoint(x, z, size) {
    let u = (x - wr.minX) / wr.width;
    let v = (wr.maxZ - z) / wr.depth;
    if (wr.xFlipped) u = 1 - u;
    if (wr.yFlipped) v = 1 - v;
    return { x: u * size, y: v * size };
  }

  function caret(ctx, p, yaw, r, fill) {
    // Screen heading: raw +x is right, raw +z is up (canvas -y).
    let ang = -(yaw || 0);
    if (wr.xFlipped) ang = Math.PI - ang;
    if (wr.yFlipped) ang = -ang;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(-r * 0.7, r * 0.65);
    ctx.lineTo(-r * 0.35, 0);
    ctx.lineTo(-r * 0.7, -r * 0.65);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }

  function paintMap(player, list) {
    const size = mapCanvas.width;
    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.clearRect(0, 0, size, size);
    mctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    mctx.fillRect(0, 0, size, size);
    if (!wr) return;
    if (mapImg) mctx.drawImage(mapImg, 0, 0, size, size);
    const k = size / MAP_PX;
    for (const c of list) {
      if (c.unit === player) continue;
      const p = mapPoint(c.x, c.z, size);
      const fill = COLOURS[c.side];
      mctx.globalAlpha = c.alpha == null ? 1 : c.alpha;
      const fixed = c.unit.role === 'building' || c.unit.role === 'turret';
      if (fixed) {
        const s = 3.5 * k;
        mctx.fillStyle = fill;
        mctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      } else {
        caret(mctx, p, c.unit.body.yaw, 3 * k, fill);
      }
    }
    mctx.globalAlpha = 1;
    if (player) {
      const p = mapPoint(player.body.x, player.body.z, size);
      caret(mctx, p, player.body.yaw, 4.5 * k, COLOURS.player);
    }
    mctx.strokeStyle = 'rgba(0, 120, 255, 0.8)';
    mctx.lineWidth = k;
    mctx.strokeRect(k / 2, k / 2, size - k, size - k);
  }

  function show() {
    dishCanvas.hidden = mode !== 'cockpit';
    mapCanvas.hidden = mode !== 'map';
  }
  show();

  let lastList = [];
  return {
    get mode() { return mode; },
    /** The last frame's contacts (debug / checks). */
    get contacts() { return lastList.map((c) => ({ id: c.unit.id, side: c.side, y: c.y })); },
    toggle() {
      mode = mode === 'cockpit' ? 'map' : 'cockpit';
      try { localStorage.setItem(RADAR_MODE_KEY, mode); } catch { /* session only */ }
      show();
      return mode;
    },
    /** state: { player, units, range, full (bzradar), hidden, hfov (view camera, rad) } */
    update(state) {
      if (state.hidden || !state.player) {
        dishCanvas.hidden = true;
        mapCanvas.hidden = true;
        return;
      }
      show();
      const now = performance.now() / 1000;
      const list = contacts.step(state.units || [], state.player.team, now, !!state.full);
      lastList = list;
      if (mode === 'cockpit') paintCockpit(state.player, list, state.range || DEFAULT_RANGE, now, state.hfov || 0);
      else paintMap(state.player, list);
    },
  };
}
