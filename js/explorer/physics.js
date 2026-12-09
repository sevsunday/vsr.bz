/* Terrain driving for the Game Explorer.

 * Hover craft run a port of the engine's own hover step (R1, round 2 in
 * _investigation/output/explorer_engine_reads.md): the default routine
 * 0x45A2C0 and, for HoverCraftClass MoreLike12Physics, 0x45B60B. Both
 * integrate forces on a full 3D body: world velocity, a quaternion and a
 * body-frame angular velocity (pitch / yaw / roll). Thrust chases a target
 * speed along the body's own front and right axes, lift is a spring on the
 * height error along the terrain normal, the hull rights itself toward the
 * terrain only as strongly as the ground factor gf allows, and yaw turns
 * about the body's up axis. The default step cuts thrust as the hull tilts
 * off level (minThrustReduce, lerp(up_y^2, n_y^2, gf)); Like12 does not,
 * which is what lets a Like12 craft on its side hover on strafe thrust.
 * The older notes below still describe walls and the kinematic movers.

 * Hover uses the HoverCraftClass values the engine actually reads
 * (fun3d/hovercraft.cpp, from the decrypted battlezone2.exe .rdata and
 * _investigation/output/odf_engine_props.md):
 *   setAltitude, accelThrust, accelBrake, accelDragStop, accelDragFull,
 *   coeffDrag, alphaTrack, alphaDamp, pitchPitch, pitchThrust, rollStrafe,
 *   rollSteer, velocForward, velocReverse, velocStrafe, omegaSpin, omegaTurn,
 *   alphaSteer, accelJump, LIFT_SPRING, LIFT_DAMP, airborne*Mult,
 *   OverWater*Mult, MoreLike12Physics.
 * TrackedVehicleClass adds alphaDampX/Z (kinematic stick-to-ground).
 * WalkerClass and PersonClass (*Run) are kinematic. Turrets do not drive.
 *
 * World gravity is SetGravity's default 12.5 (ScriptUtils.h), the same
 * constant as SIM_GRAVITY in js/fx/odf-fx.js. The hover spring is biased
 * so gravity is cancelled at setAltitude: lift = g + LIFT_SPRING *
 * (setAltitude - h) - LIFT_DAMP * vy. A repulsor pushes and never pulls, so
 * lift is floored at 0 (the craft falls at g at most) and is 0 above
 * airborneMaxHeightRatio x setAltitude: cresting a hill flies an arc.
 * The guide's HoverCraftClass terrain keys apply: heightLookaheadTime (the
 * floor clamp reads the ground just ahead along the velocity, unless that
 * ground is a wall), flattenTrackNormal (added to the normal's y before
 * pitch / roll tracking), airborneMin/MaxHeightRatio (land or water
 * multipliers below the min, airborne above the max, blended between:
 * calibrated). terrainLookaheadTime is parsed but not applied: the guide
 * does not say how the ahead sample combines with the ground below, and
 * springing to the higher of the two flies the hull up walls.
 *
 * Terrain contact. The cell_types_map "cliff" bit is pathing data, not a
 * wall: 9.1% of human craft samples sit in cliff cells, 98% of them moving
 * at a median 33 m/s, and hover speed holds on grades to +-0.8 (corpus
 * probe E4, _investigation/output/explorer_engine_reads.md). Only ground
 * steeper than WALL_GRADE that rises above the hull, or the map edge, is a
 * wall; a blocked move slides along the wall's tangent and loses only the
 * velocity into it, never a dead stop.
 * Heading 0 faces +X (east); positive yaw turns toward +Z.
 */

export const GRAVITY = 12.5;
// Engine 0x45B60B: steer / throttle / strafe are low-passed at 5 * dt.
const INPUT_FILTER = 5;
// Guide 2471-2481 (CraftClass collision defaults).
export const MIN_BOUNCE_VEL = 0.5;
export const OBJECT_ELASTICITY = 0.125;
export const GROUND_ELASTICITY = 0.03125;
const FLOOR_CLEAR = 0.05;          // rig origin kept this far above the ground (renderer choice)
export const STEP_SEC = 1 / 60;
export const ALPHA_STEER_MIN = 0.8; // walker's authored 0.1 stays keyboard-playable
// Face steepness (tan of the slope) past which rising ground is a wall
// (63 deg). Calibrated on the corpus: under ground-hugging (< 4 m) craft
// moving uphill, the face steepness p99 is 0.93 (Tank, n 54k) / 1.04
// (Scout, n 241k) and only 0.24% / 0.27% of samples exceed 2.0.
export const WALL_GRADE = 2.0;
const GRADIENT_M = 1.0;            // half-span of the wall-normal sample
// Guide default (1306); a hull's own CraftClass / GameObjectClass
// DAMAGE_SCALE replaces it (the Scout's 0.01, camera pods' 0).
const DAMAGE_SCALE = 0.05;

const ARMOR = { N: 1, L: 0.75, H: 0.5 };
const SHIELD = { N: 1, A: 1, S: 0.75, D: 0.5 };

function num(obj, key, fallback) {
  if (!obj || obj[key] == null || obj[key] === '') return fallback;
  const n = parseFloat(String(obj[key]).replace(/f$/i, ''));
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function approach(cur, target, maxDelta) {
  const d = target - cur;
  if (Math.abs(d) <= maxDelta) return target;
  return cur + Math.sign(d) * maxDelta;
}

function section(odf, name) {
  return (odf && odf[name]) || null;
}

/** First present key, case-sensitive spellings in order (ODFs use both). */
function numAny(obj, keys, fallback) {
  for (const k of keys) {
    if (obj && obj[k] != null && obj[k] !== '') return num(obj, k, fallback);
  }
  return fallback;
}

/**
 * Drive profile. `drive` is the models-index block (omega already rad/s).
 * `odf` is one Vehicle/Pilot/Building entry from odf.min.json.
 */
export function profileFrom(drive, odf, opts) {
  const deployed = !!(opts && opts.deployed);
  // The model index's drive block for a MorphTank holds its MorphTankClass
  // (deployed) numbers; undeployed it drives on HoverCraftClass (guide
  // 5032: MorphTankClass values "are only used while Deployed").
  const d0 = drive || {};
  const d = !deployed && section(odf, 'MorphTankClass')
    ? { archetype: d0.archetype, animSteer: d0.animSteer, flightAltitude: d0.flightAltitude }
    : d0;
  let archetype = d.archetype || 'static';
  if (deployed && section(odf, 'MorphTankClass')) archetype = 'hover';
  const morph = deployed ? section(odf, 'MorphTankClass') : null;
  const hover = morph || section(odf, 'HoverCraftClass') || {};
  const tracked = section(odf, 'TrackedVehicleClass') || {};
  const walker = section(odf, 'WalkerClass') || {};
  const person = section(odf, 'PersonClass') || {};
  const go = section(odf, 'GameObjectClass') || {};
  const src = archetype === 'tracked' ? tracked
    : archetype === 'walker' ? walker
      : archetype === 'pilot' ? person
        : hover;

  const fwdKey = archetype === 'pilot' ? 'velocForwardRun' : 'velocForward';
  const revKey = archetype === 'pilot' ? 'velocReverseRun' : 'velocReverse';
  const strafeKey = archetype === 'pilot' ? 'velocStrafeRun' : 'velocStrafe';
  const turnKey = archetype === 'pilot' ? 'omegaTurnRun' : 'omegaTurn';
  const thrustKey = archetype === 'pilot' ? 'accelThrustRun' : 'accelThrust';

  const omegaTurn = d.omegaTurn != null ? d.omegaTurn : num(src, turnKey, archetype === 'walker' ? 0.7 : 1.5);
  const omegaSpin = d.omegaSpin != null ? d.omegaSpin : num(src, 'omegaSpin', omegaTurn);

  return {
    archetype,
    mass: num(go, 'mass', 8000),
    damageScale: numAny(section(odf, 'CraftClass'), ['DAMAGE_SCALE', 'damage_scale', 'damageScale'],
      numAny(go, ['DAMAGE_SCALE', 'damage_scale', 'damageScale'], DAMAGE_SCALE)),
    armor: String(go.armorClass || 'N').toUpperCase(),
    setAltitude: morph
      ? num(morph, 'setAltitude', d.setAltitude != null ? d.setAltitude : 1)
      : (archetype === 'hover' || archetype === 'morph')
        ? (d.setAltitude != null ? d.setAltitude : num(hover, 'setAltitude', 1))
        : 0,
    velocForward: morph ? num(morph, 'velocForward', d.velocForward || 20) : (d.velocForward != null ? d.velocForward : num(src, fwdKey, 20)),
    velocReverse: morph ? num(morph, 'velocReverse', d.velocReverse || 10) : (d.velocReverse != null ? d.velocReverse : num(src, revKey, 10)),
    velocStrafe: morph ? num(morph, 'velocStrafe', d.velocStrafe || 0) : (d.velocStrafe != null ? d.velocStrafe : num(src, strafeKey, archetype === 'hover' ? 15 : 0)),
    accelThrust: num(src, thrustKey, archetype === 'tracked' ? 5 : 25),
    accelBrake: num(hover, 'accelBrake', 75),
    accelDragStop: num(hover, 'accelDragStop', 4),
    coeffDrag: num(hover, 'coeffDrag', 0),
    alphaSteer: Math.max(d.alphaSteer != null ? d.alphaSteer : num(src, 'alphaSteer', 5), ALPHA_STEER_MIN),
    alphaTrack: num(src, 'alphaTrack', archetype === 'tracked' ? 8 : 10),
    alphaDamp: num(hover, 'alphaDamp', 3),
    // Engine class defaults (HoverCraftClass ctor): 25 / 6.25.
    liftSpring: num(hover, 'LIFT_SPRING', 25),
    liftDamp: num(hover, 'LIFT_DAMP', 6.25),
    // Guide 4258 (0.3; AssaultHover 0), 4436-4445, 4290.
    pitchPitch: num(hover, 'pitchPitch', 0.3),
    minThrustRatio: numAny(hover, ['minThrustRatio', 'MinThrustRatio'], 0.5),
    minThrustReduce: numAny(hover, ['minThrustReduce', 'MinThrustReduce'], 0),
    offsetDownwardThrust: numAny(hover, ['offsetDownwardThrust', 'OffsetDownwardThrust'], 1),
    accelDragEmpty: num(hover, 'accelDragEmpty', 30),
    like12: /^(1|true)$/i.test(String(hover.MoreLike12Physics
      || (section(odf, 'HoverCraftClass') || {}).MoreLike12Physics || '').trim()),
    accelJump: archetype === 'pilot' ? num(person, 'velocJumpRun', 5) : num(hover, 'accelJump', 0),
    omegaTurn: morph && morph.omegaTurn != null ? num(morph, 'omegaTurn', omegaTurn) : omegaTurn,
    omegaSpin: morph && morph.omegaSpin != null ? num(morph, 'omegaSpin', omegaSpin) : omegaSpin,
    pitchThrust: num(hover, 'pitchThrust', 0.1),
    rollStrafe: num(hover, 'rollStrafe', 0.1),
    rollSteer: num(hover, 'rollSteer', 0.1),
    airborneFront: num(hover, 'airborneVelocFrontMult', 1),
    airborneSide: num(hover, 'airborneVelocSideMult', 1),
    airborneThrottle: num(hover, 'airborneThrottleMult', 1),
    waterFront: num(hover, 'OverWaterVelocFrontMult', 1),
    waterSide: num(hover, 'OverWaterVelocSideMult', 1),
    waterThrottle: num(hover, 'OverWaterThrottleMult', 1),
    airborneMinRatio: numAny(hover, ['airborneMinHeightRatio', 'AirborneMinHeightRatio'], 2),
    airborneMaxRatio: numAny(hover, ['airborneMaxHeightRatio', 'AirborneMaxHeightRatio'], 5),
    terrainLookahead: numAny(hover, ['terrainLookaheadTime', 'TerrainLookaheadTime'], 0.5),
    heightLookahead: numAny(hover, ['heightLookaheadTime', 'HeightLookaheadTime'], 0.05),
    // HoverCraftClass only; tracked hulls and walkers track the raw normal.
    flattenTrackNormal: (archetype === 'hover' || archetype === 'morph')
      ? numAny(hover, ['flattenTrackNormal', 'FlattenTrackNormal'], 1) : 0,
    arcade: !!(opts && opts.arcade),
  };
}

// ---- quaternions (x, y, z, w). Body frame: nose +X, up +Y, right -Z, in
// raw metres. Heading `yaw` turns the nose from +X toward +Z, which is a
// rotation of -yaw about +Y.
export function quatFromYaw(yaw) {
  const h = -(yaw || 0) / 2;
  return { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
}

function qMul(a, b, out) {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  out.x = x; out.y = y; out.z = z; out.w = w;
  return out;
}

function qNormalize(q) {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  q.x /= l; q.y /= l; q.z /= l; q.w /= l;
  return q;
}

/** Rotate (vx, vy, vz) by q into `out`. */
export function quatRotate(q, vx, vy, vz, out) {
  const tx = 2 * (q.y * vz - q.z * vy);
  const ty = 2 * (q.z * vx - q.x * vz);
  const tz = 2 * (q.x * vy - q.y * vx);
  const o = out || { x: 0, y: 0, z: 0 };
  o.x = vx + q.w * tx + (q.y * tz - q.z * ty);
  o.y = vy + q.w * ty + (q.z * tx - q.x * tz);
  o.z = vz + q.w * tz + (q.x * ty - q.y * tx);
  return o;
}

/** three.js Euler order YZX (heading, then pitch, then roll) as a quaternion. */
function quatFromEulerYZX(rx, ry, rz) {
  const qx = { x: Math.sin(rx / 2), y: 0, z: 0, w: Math.cos(rx / 2) };
  const qy = { x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) };
  const qz = { x: 0, y: 0, z: Math.sin(rz / 2), w: Math.cos(rz / 2) };
  const t = qMul(qy, qz, { x: 0, y: 0, z: 0, w: 1 });
  return qMul(t, qx, t);
}

/** Rotate q by a body-frame rotation vector (radians) in place. */
function qTurnLocal(q, rx, ry, rz) {
  const ang = Math.hypot(rx, ry, rz);
  if (ang < 1e-9) return q;
  const k = Math.sin(ang / 2) / ang;
  qMul(q, { x: rx * k, y: ry * k, z: rz * k, w: Math.cos(ang / 2) }, q);
  return qNormalize(q);
}

export function createBody(x, z, yaw) {
  return {
    x, y: 0, z,
    vx: 0, vy: 0, vz: 0,
    vFwd: 0, vStrafe: 0, omega: 0, omegaFrac: 0,
    yaw: yaw || 0,
    pitch: 0, roll: 0,
    q: quatFromYaw(yaw || 0),
    // Body-frame angular velocity: wP pitch (+ nose up), wY yaw (+ toward
    // +Z, a left turn on screen), wR roll (+ left side down).
    wP: 0, wY: 0, wR: 0,
    // Filtered controls (engine +0x910..0x918).
    inSteer: 0, inThrottle: 0, inStrafe: 0,
    // Running totals of body yaw / pitch turned, for the mouse controller.
    turnAcc: 0, pitchAcc: 0,
    speed: 0,
    mode: '',
  };
}

/** World-space (raw metres) velocity of a body. */
export function bodyVelocity(state, out) {
  const v = out || { x: 0, y: 0, z: 0 };
  v.x = state.vx || 0;
  v.y = state.vy || 0;
  v.z = state.vz || 0;
  return v;
}

/** Overwrite a body's horizontal world velocity. Kinematic movers keep
 * their forward / strafe split in step with it. */
function setPlanarVelocity(state, vx, vz) {
  state.vx = vx;
  state.vz = vz;
  if (state.mode !== 'hover') {
    const fx = Math.cos(state.yaw);
    const fz = Math.sin(state.yaw);
    state.vFwd = vx * fx + vz * fz;
    state.vStrafe = vx * fz - vz * fx;
  }
}

function slopes(ground, yaw, flatten) {
  const n = ground.normal || { x: 0, y: 1, z: 0 };
  const fx = Math.cos(yaw);
  const fz = Math.sin(yaw);
  // flattenTrackNormal is added to the normal's y: higher is flatter.
  const ny = Math.max(0.25, n.y + (flatten || 0));
  const along = -((n.x || 0) * fx + (n.z || 0) * fz) / ny;
  const across = -((n.x || 0) * fz - (n.z || 0) * fx) / ny;
  return { pitch: Math.atan(along), roll: Math.atan(across) };
}

/** Ground steepness (tan of the slope angle) from a probe's normal. */
function steepness(g) {
  const n = g && g.normal;
  if (!n) return 0;
  return Math.hypot(n.x || 0, n.z || 0) / Math.max(1e-6, n.y);
}

/** A wall: off the map, or rising ground whose own slope is steeper than
 * WALL_GRADE (the face, not the path: sliding along a wall at a shallow
 * angle must not climb it). A hull still `clear` m (its setAltitude) above
 * that ground passes over it: a jump or a fall clears a wall, a hull
 * pressed against one does not creep up it. */
function blocked(here, dest, run, hullY, clear) {
  if (!dest || !dest.inBounds) return true;
  const rise = dest.height - here.height;
  if (rise <= 0 || run < 1e-6) return false;
  if (hullY != null && dest.height <= hullY - (clear || 0)) return false;
  return steepness(dest) > WALL_GRADE || rise / run > WALL_GRADE;
}

/** Outward horizontal normal of the wall at (x, z): downhill, or back into
 * the map at an edge. */
function wallNormal(state, probe, x, z, dx, dz) {
  const at = probe(x, z, state.y);
  if (!at || !at.inBounds) {
    const xIn = probe(x, state.z, state.y).inBounds;
    const zIn = probe(state.x, z, state.y).inBounds;
    const nx = xIn ? 0 : -Math.sign(dx);
    const nz = zIn ? 0 : -Math.sign(dz);
    const len = Math.hypot(nx, nz);
    return len > 0 ? { x: nx / len, z: nz / len } : { x: -dx, z: -dz };
  }
  const h = (px, pz) => {
    const g = probe(px, pz, state.y);
    return g && g.inBounds ? g.height : at.height;
  };
  const gx = (h(x + GRADIENT_M, z) - h(x - GRADIENT_M, z)) / (2 * GRADIENT_M);
  const gz = (h(x, z + GRADIENT_M) - h(x, z - GRADIENT_M)) / (2 * GRADIENT_M);
  const len = Math.hypot(gx, gz);
  if (len < 1e-6) {
    const m = Math.hypot(dx, dz) || 1;
    return { x: -dx / m, z: -dz / m };
  }
  return { x: -gx / len, z: -gz / len };
}

/**
 * Move by (dx, dz). A blocked move slides along the wall: the component
 * into the wall is removed and the tangent part is tried. `state.contact`
 * is the wall normal ({x, z}) when the hull touched a wall this step, else
 * null, so the caller can drop the velocity into it.
 */
function movePlanar(state, profile, probe, dx, dz) {
  const here = probe(state.x, state.z, state.y);
  state.contact = null;
  const run = Math.hypot(dx, dz);
  const clear = profile.setAltitude || 0;
  const dest = probe(state.x + dx, state.z + dz, state.y);
  if (!blocked(here, dest, run, state.y, clear)) {
    state.x += dx;
    state.z += dz;
    return dest;
  }
  const n = wallNormal(state, probe, state.x + dx, state.z + dz, dx, dz);
  state.contact = n;
  const into = dx * n.x + dz * n.z;
  let tx = dx;
  let tz = dz;
  if (into < 0) {
    tx -= into * n.x;
    tz -= into * n.z;
  }
  const slideRun = Math.hypot(tx, tz);
  if (slideRun < 1e-6) return here;
  const slid = probe(state.x + tx, state.z + tz, state.y);
  if (blocked(here, slid, slideRun, state.y, clear)) return here;
  state.x += tx;
  state.z += tz;
  return slid;
}

/** Drop the world velocity into the wall a move touched (unless `measure`
 * only); returns the impact speed (m/s into the wall), 0 when there was no
 * contact. */
function dropIntoWall(state, measure) {
  const n = state.contact;
  if (!n) return 0;
  let vx;
  let vz;
  if (state.mode === 'hover') {
    vx = state.vx;
    vz = state.vz;
  } else {
    const fx = Math.cos(state.yaw);
    const fz = Math.sin(state.yaw);
    vx = fx * state.vFwd + fz * state.vStrafe;
    vz = fz * state.vFwd - fx * state.vStrafe;
  }
  const vn = vx * n.x + vz * n.z;
  if (vn >= 0) return 0;
  if (measure) return -vn;
  setPlanarVelocity(state, vx - vn * n.x, vz - vn * n.z);
  return -vn;
}

/* Yaw rate ramps toward the commanded fraction of omegaTurn (moving) or
 * omegaSpin (stopped) at alphaSteer, and back to zero on release. The
 * command is analog: the mouse gives a fraction, a key gives +-1. Positive
 * turn swings the heading from +X toward +Z, which reads as a left turn
 * on screen. Steering is not mirrored in reverse. */
function yawStep(state, profile, input, dt) {
  const moving = Math.abs(state.vFwd) > 1;
  const cap = moving ? profile.omegaTurn : profile.omegaSpin;
  const turn = clamp(Number(input.turn) || 0, -1, 1);
  state.omega = approach(state.omega, turn * cap, profile.alphaSteer * dt);
  state.yaw += state.omega * dt;
  state.turnAcc = (state.turnAcc || 0) + state.omega * dt;
  state.omegaFrac = cap > 1e-6 ? clamp(state.omega / cap, -1, 1) : 0;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const _F = { x: 0, y: 0, z: 0 };
const _U = { x: 0, y: 0, z: 0 };
const _R = { x: 0, y: 0, z: 0 };

function unitNormal(g) {
  const n = g && g.normal;
  if (!n) return { x: 0, y: 1, z: 0 };
  const l = Math.hypot(n.x || 0, n.y || 0, n.z || 0) || 1;
  return { x: (n.x || 0) / l, y: (n.y || 0) / l, z: (n.z || 0) / l };
}

/**
 * Engine hover step (R1): default 0x45A2C0, or 0x45B60B for
 * MoreLike12Physics. Order as executed: filter inputs, gravity, ground
 * probe, ground factor gf, lift, self-righting, thrust, jump, control
 * torques, drag; then integrate (semi-implicit Euler at STEP_SEC).
 */
function hoverStep(state, profile, input, probe, dt) {
  const s = state;
  if (!s.q) s.q = quatFromYaw(s.yaw);
  if (s.mode !== 'hover') {
    // Coming from a kinematic step (a morph tank deploying): keep its motion.
    s.wP = 0; s.wR = 0; s.wY = s.omega || 0;
    s.mode = 'hover';
  }
  const p = profile;

  // 1. Low-passed controls (steer / throttle / strafe); pitch is direct.
  const fk = Math.min(1, INPUT_FILTER * dt);
  s.inThrottle += (clamp(Number(input.fwd) || 0, -1, 1) - s.inThrottle) * fk;
  s.inStrafe += (clamp(Number(input.strafe) || 0, -1, 1) - s.inStrafe) * fk;
  s.inSteer += (clamp(Number(input.turn) || 0, -1, 1) - s.inSteer) * fk;
  const throttle = s.inThrottle;
  const strafe = s.inStrafe;
  const steer = s.inSteer;
  const pitchIn = clamp(Number(input.pitch) || 0, -1, 1);

  const F = quatRotate(s.q, 1, 0, 0, _F);
  const U = quatRotate(s.q, 0, 1, 0, _U);
  const R = quatRotate(s.q, 0, 0, -1, _R);

  // 2-3. Gravity; the ground under the hull. The default path also reads
  // the ground heightLookaheadTime ahead along the velocity (Like12 skips
  // it); ground ahead that is a wall is left to the contact rule.
  const here = probe(s.x, s.z, s.y);
  let ground = here.height;
  if (!p.like12 && p.heightLookahead > 0) {
    const lx = s.vx * p.heightLookahead;
    const lz = s.vz * p.heightLookahead;
    const near = probe(s.x + lx, s.z + lz, s.y);
    if (near && near.inBounds && !blocked(here, near, Math.hypot(lx, lz), null)) ground = Math.max(ground, near.height);
  }
  const n = unitNormal(here);
  const alt = Math.max(0.5, p.setAltitude || 0);
  const h = Math.max(0, s.y - ground);

  // 4. Ground factor: 1 at or below setAltitude, falling off above it.
  const xr = h / alt - 1;
  const gf = xr > 0 ? 1 / (1 + 0.25 * xr * xr) : 1;

  let ax = 0;
  let ay = -GRAVITY;
  let az = 0;

  // 5. Lift along the terrain normal; a repulsor only pushes.
  const vn = n.x * s.vx + n.y * s.vy + n.z * s.vz;
  const lift = GRAVITY * n.y - p.liftSpring * xr * n.y - p.liftDamp * vn * gf;
  if (lift > 0) {
    ax += lift * n.x;
    ay += lift * n.y;
    az += lift * n.z;
  }

  // Land / water / airborne multipliers over the airborne height band
  // (the band's blend shape is calibrated; the guide names its two lines).
  const ratio = h / alt;
  const lo = p.airborneMinRatio || 2;
  const hi = Math.max(lo + 1e-3, p.airborneMaxRatio || 5);
  const air = clamp((ratio - lo) / (hi - lo), 0, 1);
  const water = air < 1 && here.water;
  const frontMult = lerp(water ? p.waterFront : 1, p.airborneFront, air);
  const sideMult = lerp(water ? p.waterSide : 1, p.airborneSide, air);
  const thrMult = p.arcade ? 2 : lerp(water ? p.waterThrottle : 1, p.airborneThrottle, air);

  // 7. Thrust: chase target speeds along the body's own front and right.
  const vF = F.x * s.vx + F.y * s.vy + F.z * s.vz;
  const vR = R.x * s.vx + R.y * s.vy + R.z * s.vz;
  const vtF = frontMult * (throttle >= 0 ? p.velocForward : p.velocReverse) * throttle;
  const vtS = sideMult * p.velocStrafe * strafe;
  const eF = vtF - vF;
  const eS = vtS - vR;
  const eMag = Math.hypot(eF, eS);
  const inMag = Math.min(1, Math.hypot(throttle, strafe));
  const ny2 = n.y * n.y;
  const tilt = p.like12 ? ny2
    : p.minThrustReduce + (1 - p.minThrustReduce) * lerp(U.y * U.y, ny2, gf);
  const dragStop = s.empty ? p.accelDragEmpty : p.accelDragStop;
  const kDrag = eMag > 1e-4 ? dragStop * gf / eMag : 0;
  const vtMag = Math.hypot(vtF, vtS);
  const kThrust = vtMag > 1e-4
    ? (p.minThrustRatio + (1 - p.minThrustRatio) * gf) * tilt * p.accelThrust * thrMult / vtMag
    : kDrag;
  const k = Math.min(lerp(kDrag, kThrust, inMag), 1 / dt);
  let tx = k * (eF * F.x + eS * R.x);
  let ty = k * (eF * F.y + eS * R.y);
  let tz = k * (eF * F.z + eS * R.z);
  // offsetDownwardThrust: drop the part pushing into the ground. Scaling
  // it by gf (none high in the air) is calibrated.
  const tn = tx * n.x + ty * n.y + tz * n.z;
  if (tn < 0) {
    const o = p.offsetDownwardThrust * gf * tn;
    tx -= o * n.x;
    ty -= o * n.y;
    tz -= o * n.z;
  }
  ax += tx;
  ay += ty;
  az += tz;

  // 8. Jump: along the body's up axis, fading with height.
  if (input.jump && p.accelJump > 0) {
    ax += p.accelJump * gf * U.x;
    ay += p.accelJump * gf * U.y;
    az += p.accelJump * gf * U.z;
  }

  // 10. Drag.
  const speed0 = Math.hypot(s.vx, s.vy, s.vz);
  if (p.coeffDrag > 0) {
    ax -= p.coeffDrag * speed0 * s.vx;
    ay -= p.coeffDrag * speed0 * s.vy;
    az -= p.coeffDrag * speed0 * s.vz;
  }

  // 6 + 9. Angular: damping and self-righting toward the flattened terrain
  // normal (weak in the air), plus control torques. Mouse pitch is not
  // scaled by gf, so it still turns the hull in the air.
  let nhx = n.x;
  let nhy = n.y + (p.flattenTrackNormal || 0);
  let nhz = n.z;
  const nl = Math.hypot(nhx, nhy, nhz) || 1;
  nhx /= nl; nhy /= nl; nhz /= nl;
  const at = p.alphaTrack;
  const ad = p.alphaDamp;
  const aP = -ad * s.wP - at * gf * (F.x * nhx + F.y * nhy + F.z * nhz)
    + at * p.pitchPitch * pitchIn - at * gf * p.pitchThrust * throttle;
  const aR = -ad * s.wR - at * gf * (R.x * nhx + R.y * nhy + R.z * nhz)
    + at * gf * (p.rollSteer * steer - p.rollStrafe * strafe);
  const wMax = lerp(p.omegaSpin, p.omegaTurn, clamp(speed0 / Math.max(1, p.velocForward), 0, 1));
  const aY = p.alphaSteer * clamp(steer - (wMax > 1e-6 ? s.wY / wMax : 0), -1, 1);

  // Integrate.
  s.vx += ax * dt;
  s.vy += ay * dt;
  s.vz += az * dt;
  s.wP += aP * dt;
  s.wY += aY * dt;
  s.wR += aR * dt;
  // Body-frame rotation vector: roll about +X, yaw about -Y, pitch about +Z.
  qTurnLocal(s.q, s.wR * dt, -s.wY * dt, s.wP * dt);
  s.turnAcc += s.wY * dt;
  s.pitchAcc += s.wP * dt;

  const dest = movePlanar(s, p, probe, s.vx * dt, s.vz * dt);
  s.impact = dropIntoWall(s);
  s.y += s.vy * dt;

  // Ground contact: GROUND_ELASTICITY bounce above MIN_BOUNCE_VEL.
  const floor = dest.height + FLOOR_CLEAR;
  if (s.y < floor) {
    s.y = floor;
    const dn = unitNormal(dest);
    const vIn = dn.x * s.vx + dn.y * s.vy + dn.z * s.vz;
    if (vIn < 0) {
      const e = -vIn > MIN_BOUNCE_VEL ? GROUND_ELASTICITY : 0;
      s.vx -= (1 + e) * vIn * dn.x;
      s.vy -= (1 + e) * vIn * dn.y;
      s.vz -= (1 + e) * vIn * dn.z;
      s.impact = Math.max(s.impact || 0, -vIn);
    }
  }
  if (dest.ceiling != null && s.y > dest.ceiling - 1.2) {
    s.y = dest.ceiling - 1.2;
    if (s.vy > 0) s.vy = 0;
  }
  if (p.arcade && s.y < dest.height + alt) {
    s.y = dest.height + alt;
    if (s.vy < 0) s.vy = 0;
  }

  // Derived values for animation, sound, camera and AI.
  quatRotate(s.q, 1, 0, 0, F);
  quatRotate(s.q, 0, 1, 0, U);
  quatRotate(s.q, 0, 0, -1, R);
  s.vFwd = F.x * s.vx + F.y * s.vy + F.z * s.vz;
  s.vStrafe = R.x * s.vx + R.y * s.vy + R.z * s.vz;
  // Heading: the nose's ground track, or the up axis's when the nose points
  // straight down (- when it points up), blended so it never flips.
  const hx = F.x - F.y * U.x;
  const hz = F.z - F.y * U.z;
  if (Math.hypot(hx, hz) > 1e-6) s.yaw = Math.atan2(hz, hx);
  s.pitch = Math.asin(clamp(F.y, -1, 1));
  s.roll = Math.atan2(R.y, U.y);
  s.omega = s.wY;
  s.omegaFrac = wMax > 1e-6 ? clamp(s.wY / wMax, -1, 1) : 0;
  s.speed = Math.hypot(s.vx, s.vy, s.vz);
  s.gf = gf;
  s.altitude = s.y - dest.height;
}

function kinematicStep(state, profile, input, probe, dt, pin) {
  const capF = input.fwd > 0 ? profile.velocForward : input.fwd < 0 ? -profile.velocReverse : 0;
  state.vFwd = approach(state.vFwd, capF, profile.accelThrust * dt);
  state.vStrafe = 0;
  yawStep(state, profile, input, dt);
  const fx = Math.cos(state.yaw);
  const fz = Math.sin(state.yaw);
  // Tracks and legs keep their commanded speed against a wall: the move
  // slides along it, and the speed into it is only measured, on the step
  // contact begins, for the collide sound.
  const touching = !!state.contact;
  const dest = movePlanar(state, profile, probe, fx * state.vFwd * dt, fz * state.vFwd * dt);
  state.impact = touching ? 0 : dropIntoWall(state, true);
  if (pin === 'ground') {
    state.y = dest.height;
    state.vy = 0;
  } else {
    if (input.jump && state.y <= dest.height + 0.2) state.vy = profile.accelJump;
    state.vy -= GRAVITY * dt;
    state.y += state.vy * dt;
    if (state.y < dest.height) {
      state.y = dest.height;
      state.vy = 0;
    }
  }
  const sl = slopes(dest, state.yaw, profile.flattenTrackNormal);
  const k = clamp((profile.alphaTrack || 8) * dt, 0, 1);
  state.pitch += (sl.pitch - state.pitch) * k;
  state.roll += (sl.roll - state.roll) * k;
  state.speed = Math.abs(state.vFwd);
  state.mode = 'kinematic';
  state.vx = fx * state.vFwd;
  state.vz = fz * state.vFwd;
  state.q = quatFromEulerYZX(state.roll, -state.yaw, state.pitch);
}

/** One fixed step. `probe(x, z, refY)` returns the ground sample. */
export function stepBody(state, profile, input, probe, dt) {
  const kind = profile.archetype;
  const inp = input || {};
  if (kind === 'hover' || kind === 'morph') hoverStep(state, profile, inp, probe, dt);
  else if (kind === 'pilot') kinematicStep(state, profile, inp, probe, dt, 'gravity');
  else if (kind === 'tracked' || kind === 'walker') kinematicStep(state, profile, inp, probe, dt, 'ground');
  else {
    const g = probe(state.x, state.z, state.y);
    state.y = g.height;
    state.speed = 0;
    state.q = quatFromYaw(state.yaw);
  }
  return state;
}

/**
 * ExplosionClass kick: add (kx, kz) raw m/s across the ground, ky up, and
 * `spin` rad/s of yaw. Drag, the hover spring and the yaw ramp bleed it
 * off; a tracked hull keeps only the forward part (its step zeroes strafe).
 */
export function kickBody(state, kx, ky, kz, spin) {
  // World velocity for the hover step; the forward / strafe split as well
  // for a kinematic mover (each step reads its own).
  state.vx = (state.vx || 0) + kx;
  state.vz = (state.vz || 0) + kz;
  state.wY = (state.wY || 0) + (spin || 0);
  if (state.mode === 'hover') {
    state.vy += ky || 0;
    return state;
  }
  const fx = Math.cos(state.yaw);
  const fz = Math.sin(state.yaw);
  const rx = Math.sin(state.yaw);
  const rz = -Math.cos(state.yaw);
  state.vFwd += kx * fx + kz * fz;
  state.vStrafe += kx * rx + kz * rz;
  state.vy = (state.vy || 0) + (ky || 0);
  state.omega += spin || 0;
  return state;
}

/**
 * Guide collision damage, applied to the victim:
 * ((DAMAGE_SCALE * |massA - massB| * relativeVelocity) - 10) * armor * shield.
 * Below the 10-point threshold the hit deals nothing.
 */
export function collisionDamage(massA, massB, relVel, armor, shield, scale) {
  const k = Number.isFinite(scale) ? scale : DAMAGE_SCALE;
  const raw = (k * Math.abs((massA || 0) - (massB || 0)) * Math.max(0, relVel)) - 10;
  if (raw <= 0) return 0;
  const a = ARMOR[String(armor || 'N').toUpperCase()] ?? 1;
  const s = SHIELD[String(shield || 'N').toUpperCase()] ?? 1;
  return raw * a * s;
}

/**
 * Hull-to-hull contact along the unit normal (nx, nz) from a to b: the
 * closing speed is traded by mass with OBJECT_ELASTICITY restitution, or
 * none below MIN_BOUNCE_VEL (guide 2471-2481). A side with mass 0 (static)
 * does not move. Returns the closing speed before the exchange.
 */
export function contactImpulse(a, b, nx, nz, massA, massB) {
  const vrel = ((b.vx || 0) - (a.vx || 0)) * nx + ((b.vz || 0) - (a.vz || 0)) * nz;
  if (vrel >= 0) return 0;
  const e = -vrel > MIN_BOUNCE_VEL ? OBJECT_ELASTICITY : 0;
  const ia = massA > 0 ? 1 / massA : 0;
  const ib = massB > 0 ? 1 / massB : 0;
  if (ia + ib <= 0) return -vrel;
  const j = -(1 + e) * vrel / (ia + ib);
  if (ia) setPlanarVelocity(a, a.vx - j * ia * nx, a.vz - j * ia * nz);
  if (ib) setPlanarVelocity(b, b.vx + j * ib * nx, b.vz + j * ib * nz);
  return -vrel;
}
