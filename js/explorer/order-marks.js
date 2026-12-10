/* Game Explorer: command order markers (renderer choice; the colours are the
 * user's spec). With a unit selected (or a command waiting for a point), a
 * line runs from the selected unit to what the reticle would order:
 *   go      green line, green square on the ground at the point
 *   pool    a scavenger's Go near a free pool: the line locks to the pool
 *           and turns white, white ring on the pool (deploy)
 *   attack  red line to the enemy the order would pick, red ring round it
 *   follow  green line and ring to the unit
 *   upgrade white line and ring to the building
 *   none    nothing valid there: a dim grey line to the point
 *   link    the friendly under the reticle that Space would select: a
 *           dashed green line from the player's ship (r.from) and a ring
 * Issuing the order flashes the same marker and fades it out.
 *
 * Everything lives in scene space (raw z negated), drawn over the world
 * (depthTest off), so it shows in the cockpit, forward, chase and free
 * views alike. The line is a ribbon draped on the terrain.
 */
import * as THREE from 'three';

const COLOURS = {
  go: 0x3cff3c, pool: 0xffffff, attack: 0xff3b30, follow: 0x3cff3c, upgrade: 0xffffff, none: 0x8a8a8a,
  link: 0x3cff3c,
};
const DASHED = new Set(['link']);
const STEP_M = 4;          // ribbon samples along the path
const DASH_M = 2.5;        // dash and gap length of a dashed line
const LIFT_M = 0.6;        // above the ground
const WIDTH_M = 0.7;
const FLASH_SEC = 1.5;
const PREVIEW_OPACITY = 0.9;
const RENDER_ORDER = 20;

function material(colour) {
  return new THREE.MeshBasicMaterial({
    color: colour, transparent: true, opacity: PREVIEW_OPACITY, depthTest: false, depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** One marker: ribbon + end shape, in its own group. */
function buildMark(world, r) {
  const colour = COLOURS[r.kind] != null ? COLOURS[r.kind] : COLOURS.none;
  const group = new THREE.Group();
  const mat = material(colour);
  const src = r.from || r.unit;
  const sx = src.body.x;
  const sz = src.body.z;
  const ex = r.x;
  const ez = r.z;
  const len = Math.hypot(ex - sx, ez - sz);
  const dashed = DASHED.has(r.kind);
  if (len > 0.5) {
    const n = Math.max(1, Math.ceil(len / (dashed ? DASH_M : STEP_M)));
    const px = -(ez - sz) / len * (WIDTH_M / 2);    // raw perpendicular (xz)
    const pz = (ex - sx) / len * (WIDTH_M / 2);
    const pos = [];
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = sx + (ex - sx) * t;
      const z = sz + (ez - sz) * t;
      const y = world.groundAt(x, z) + LIFT_M;
      pos.push(x - px, y, -(z - pz), x + px, y, -(z + pz));
      // A dashed line leaves every other quad out.
      if (i < n && (!dashed || i % 2 === 0)) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const ribbon = new THREE.Mesh(geo, mat);
    ribbon.renderOrder = RENDER_ORDER;
    group.add(ribbon);
  }
  const gy = world.groundAt(ex, ez) + LIFT_M;
  let end = null;
  if (r.kind === 'go') {
    end = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.4, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), mat);
  } else if (r.kind === 'none') {
    end = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16).rotateX(-Math.PI / 2), mat);
  } else {
    const rad = r.kind === 'pool' ? 6
      : Math.max(2.5, ((r.target && r.target.ship && r.target.ship.radius) || 4) * 0.8);
    end = new THREE.Mesh(new THREE.RingGeometry(rad, rad + 0.6, 40).rotateX(-Math.PI / 2), mat);
  }
  end.position.set(ex, gy, -ez);
  end.renderOrder = RENDER_ORDER;
  group.add(end);
  return { group, mat };
}

function dispose(mark) {
  mark.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  mark.mat.dispose();
  mark.group.removeFromParent();
}

export function createOrderMarks(world) {
  const root = new THREE.Group();
  root.name = 'order-marks';
  world.scene.add(root);
  let preview = null;
  let previewKey = '';
  const flashes = [];

  /** Rebuild only when what the marker shows moved or changed. */
  function keyOf(r) {
    const src = r.from || r.unit;
    return [r.kind, src.id, Math.round(src.body.x), Math.round(src.body.z),
      Math.round(r.x * 2), Math.round(r.z * 2), r.target ? r.target.id : ''].join('|');
  }

  return {
    /** r = commands.resolve(point), or null to hide. */
    preview(r) {
      if (!r || !r.unit) {
        if (preview) { dispose(preview); preview = null; previewKey = ''; }
        return;
      }
      const key = keyOf(r);
      if (key === previewKey) return;
      if (preview) dispose(preview);
      preview = buildMark(world, r);
      previewKey = key;
      root.add(preview.group);
    },
    /** The order went out: flash its marker and fade it. */
    flash(r) {
      if (!r || !r.unit || r.kind === 'none') return;
      const mark = buildMark(world, r);
      mark.t = 0;
      root.add(mark.group);
      flashes.push(mark);
    },
    update(dt) {
      for (let i = flashes.length - 1; i >= 0; i--) {
        const m = flashes[i];
        m.t += dt;
        const k = 1 - m.t / FLASH_SEC;
        if (k <= 0) {
          dispose(m);
          flashes.splice(i, 1);
          continue;
        }
        // Two quick blinks, then a fade.
        const blink = m.t < 0.5 ? (Math.floor(m.t / 0.125) % 2 ? 0.35 : 1) : 1;
        m.mat.opacity = PREVIEW_OPACITY * k * blink;
      }
    },
    get count() { return (preview ? 1 : 0) + flashes.length; },
  };
}
