/* Ship lights: the ODF's authored hardpoint lights (GameObjectClass
 * lightHardN / lightNameN; lightHard1 is engine-read), as the models index
 * resolves them per model (`lights`: hard, kind spot | point, colour, range,
 * attenuation, cone, onlyWhenPiloted from LightClass / the ODF's
 * LightsOnlyWhenPiloted).
 *
 * The driven ship carries real three.js lights, so a headlight lights the
 * terrain where its cone lands. Every other hull shows only the bulb and
 * burst sprites: one light per hull would add a light to every lit shader
 * (renderer choice). Intensity, attenuation fit, the down-tilt and the
 * sprites are the models viewer's (js/models-viewer.js SHIPLIGHT_*), so the
 * two pages agree. A light marked onlyWhenPiloted goes dark once the hull
 * has no pilot (ejected or sniped). L toggles them (localStorage
 * vt.xp.lights, default on).
 */

import * as THREE from 'three';

export const LIGHTS_KEY = 'vt.xp.lights';
const SPOT_INTENSITY = 80;          // models-viewer SHIPLIGHT_SPOT_INTENSITY
const POINT_INTENSITY = 15;         // SHIPLIGHT_POINT_INTENSITY
const QUAD_REF = 15;                // SHIPLIGHT_QUAD_REF
const FORWARD_SIGN = -1;            // hp_light nodes face node-local -Z (measured in the viewer)
const AIM_DOWN = 0.14;              // SHIPLIGHT_AIM_DOWN (rad)
const BULB_FRAC = 0.045;
const BULB_MIN = 0.1;
const BULB_MAX = 0.6;
const BURST_SCALE = 2.4;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

/** LightClass attenuation a0 + a1 d + a2 d^2 fitted to three's decay. */
function fit(def) {
  const att = Array.isArray(def.attenuation) ? def.attenuation : [1, 0, 15];
  const a2 = Number(att[2]) || 0;
  const a1 = Number(att[1]) || 0;
  const a0 = Number(att[0]);
  if (a2 > 1e-4) return { decay: 2, scale: QUAD_REF / a2 };
  if (a1 > 1e-4) return { decay: 1, scale: QUAD_REF / a1 };
  return { decay: 0, scale: QUAD_REF / (Number.isFinite(a0) && a0 > 1e-4 ? a0 : 1) };
}

function readPref() {
  try { return window.localStorage.getItem(LIGHTS_KEY) !== '0'; }
  catch { return true; }
}

let glowTex = null;
let burstTex = null;

function radialTexture(size, stops, flare) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  stops.forEach(([at, a]) => g.addColorStop(at, `rgba(255,255,255,${a})`));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  if (flare) {
    ctx.globalCompositeOperation = 'lighter';
    const lin = (x0, y0, x1, y1) => {
      const l = ctx.createLinearGradient(x0, y0, x1, y1);
      l.addColorStop(0, 'rgba(255,255,255,0)');
      l.addColorStop(0.5, 'rgba(255,255,255,0.55)');
      l.addColorStop(1, 'rgba(255,255,255,0)');
      return l;
    };
    ctx.fillStyle = lin(0, 0, size, 0);
    ctx.fillRect(0, h - 2.5, size, 5);
    ctx.fillStyle = lin(0, 0, 0, size);
    ctx.fillRect(h - 2.5, 0, 5, size);
  }
  return new THREE.CanvasTexture(c);
}

function textures() {
  if (!glowTex) glowTex = radialTexture(64, [[0, 1], [0.35, 0.55], [1, 0]], false);
  if (!burstTex) burstTex = radialTexture(128, [[0, 1], [0.14, 0.95], [0.3, 0.32], [0.55, 0.07], [1, 0]], true);
  return { glowTex, burstTex };
}

export function createShipLights() {
  const bound = new Map();   // unit id -> { entries: [{ node, bulb, burst, light, def }], real }
  let on = readPref();

  function build(unit, real) {
    const defs = (unit.model && unit.model.lights) || [];
    const entries = [];
    if (!defs.length || !unit.ship) return { entries, real };
    const { glowTex: glow, burstTex: burstMap } = textures();
    const bulbScale = clamp((unit.ship.radius || 1) * BULB_FRAC, BULB_MIN, BULB_MAX);
    for (const def of defs) {
      const node = unit.ship.effectAnchor(def.hard);
      if (!node) continue;
      const c = Array.isArray(def.color) ? def.color : [1, 1, 1];
      const mag = Math.max(c[0] || 0, c[1] || 0, c[2] || 0, 1);
      const color = new THREE.Color((c[0] || 0) / mag, (c[1] || 0) / mag, (c[2] || 0) / mag);
      let light = null;
      if (real) {
        const range = Math.max(1, Number(def.range) || 20);
        const f = fit(def);
        if (def.kind === 'spot') {
          const outer = Number(def.coneOuter) || 2.0;
          light = new THREE.SpotLight(color, SPOT_INTENSITY * mag * f.scale, range,
            clamp(outer, 0.1, 1.1), clamp(1 - (Number(def.coneInner) || 0.5) / outer, 0, 1), f.decay);
          const aim = Math.max(2, range * 0.5);
          light.target.position.set(0, -Math.sin(AIM_DOWN) * aim, FORWARD_SIGN * Math.cos(AIM_DOWN) * aim);
          node.add(light.target);
        } else {
          light = new THREE.PointLight(color, POINT_INTENSITY * mag * f.scale, range, f.decay);
        }
        light.castShadow = false;
        node.add(light);
      }
      const bulb = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glow, color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      bulb.scale.set(bulbScale, bulbScale, 1);
      node.add(bulb);
      const burst = new THREE.Sprite(new THREE.SpriteMaterial({
        map: burstMap, color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      burst.scale.set(bulbScale * BURST_SCALE, bulbScale * BURST_SCALE, 1);
      burst.renderOrder = 6;
      node.add(burst);
      entries.push({ node, bulb, burst, light, def });
    }
    return { entries, real };
  }

  function dispose(rec) {
    for (const e of rec.entries) {
      [e.bulb, e.burst].forEach((s) => { if (s.parent) s.parent.remove(s); s.material.dispose(); });
      if (e.light) {
        if (e.light.target && e.light.target.parent) e.light.target.parent.remove(e.light.target);
        if (e.light.parent) e.light.parent.remove(e.light);
        if (e.light.dispose) e.light.dispose();
      }
    }
  }

  function drop(unit) {
    const rec = bound.get(unit.id);
    if (!rec) return;
    dispose(rec);
    bound.delete(unit.id);
  }

  /** Per frame over the living units; `player` gets the real lights.
   * `firstPerson`: the view is in the player's cockpit, where the hull is
   * hidden, so its bulb and burst sprites hide with it (they would float in
   * front of the eye and slide as the hull pitches and rolls). Its real
   * lights stay on and still light the ground. */
  function update(list, player, firstPerson) {
    const live = new Set();
    for (const u of list) {
      if (!u.ship || !u.model) continue;
      live.add(u.id);
      const real = u === player;
      let rec = bound.get(u.id);
      if (rec && rec.real !== real) { dispose(rec); rec = null; }
      if (!rec) { rec = build(u, real); bound.set(u.id, rec); }
      const piloted = u === player || !u.empty;   // AI hulls carry a pilot
      for (const e of rec.entries) {
        const show = on && u.alive && (!e.def.onlyWhenPiloted || piloted);
        const sprite = show && !(firstPerson && u === player);
        e.bulb.visible = sprite;
        e.burst.visible = sprite;
        if (e.light) e.light.visible = show;
      }
    }
    for (const [id, rec] of bound) {
      if (!live.has(id)) { dispose(rec); bound.delete(id); }
    }
  }

  function setOn(v) {
    on = !!v;
    try { window.localStorage.setItem(LIGHTS_KEY, on ? '1' : '0'); }
    catch { /* the toggle still applies this session */ }
  }

  return {
    update,
    drop,
    setOn,
    toggle() { setOn(!on); return on; },
    get on() { return on; },
    count() { let n = 0; bound.forEach((r) => { n += r.entries.length; }); return n; },
  };
}
