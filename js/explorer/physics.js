/* Terrain driving for the Game Explorer.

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
  const d = drive || {};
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
    liftSpring: num(hover, 'LIFT_SPRING', 8),
    liftDamp: num(hover, 'LIFT_DAMP', 3),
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

export function createBody(x, z, yaw) {
  return {
    x, y: 0, z,
    vFwd: 0, vStrafe: 0, vy: 0, omega: 0, omegaFrac: 0,
    yaw: yaw || 0,
    pitch: 0, roll: 0,
    speed: 0,
  };
}

/** World-space (raw metres) velocity of a body from its forward and strafe speeds. */
export function bodyVelocity(state, out) {
  const fx = Math.cos(state.yaw);
  const fz = Math.sin(state.yaw);
  const v = out || { x: 0, y: 0, z: 0 };
  v.x = fx * state.vFwd + fz * state.vStrafe;
  v.y = state.vy || 0;
  v.z = fz * state.vFwd - fx * state.vStrafe;
  return v;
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
  const fx = Math.cos(state.yaw);
  const fz = Math.sin(state.yaw);
  const rx = Math.sin(state.yaw);
  const rz = -Math.cos(state.yaw);
  let vx = fx * state.vFwd + rx * state.vStrafe;
  let vz = fz * state.vFwd + rz * state.vStrafe;
  const vn = vx * n.x + vz * n.z;
  if (vn >= 0) return 0;
  if (measure) return -vn;
  vx -= vn * n.x;
  vz -= vn * n.z;
  state.vFwd = vx * fx + vz * fz;
  state.vStrafe = vx * rx + vz * rz;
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
  state.omegaFrac = cap > 1e-6 ? clamp(state.omega / cap, -1, 1) : 0;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hoverStep(state, profile, input, probe, dt) {
  const here = probe(state.x, state.z, state.y);
  const alt = profile.setAltitude > 0 ? profile.setAltitude : 1;
  // Airborne band: below airborneMinHeightRatio x setAltitude the land or
  // water multipliers apply, above airborneMaxHeightRatio the airborne ones,
  // blended between (the blend is calibrated; the guide names the two lines).
  const ratio = (state.y - here.height) / alt;
  const lo = profile.airborneMinRatio || 2;
  const hi = Math.max(lo + 1e-3, profile.airborneMaxRatio || 5);
  const air = clamp((ratio - lo) / (hi - lo), 0, 1);
  const water = air < 1 && here.water;
  const front = lerp(water ? profile.waterFront : 1, profile.airborneFront, air);
  const side = lerp(water ? profile.waterSide : 1, profile.airborneSide, air);
  const thr = lerp(water ? profile.waterThrottle : 1, profile.airborneThrottle, air);

  let target = 0;
  if (input.fwd > 0) target = profile.velocForward * front;
  else if (input.fwd < 0) target = -profile.velocReverse * front;
  const opposing = (input.fwd > 0 && state.vFwd < -0.4) || (input.fwd < 0 && state.vFwd > 0.4);
  let accel;
  if (profile.arcade) accel = profile.velocForward * 2;
  else if (input.fwd && !opposing) accel = profile.accelThrust * thr;
  else if (opposing) accel = profile.accelBrake;
  else accel = profile.accelDragStop + profile.coeffDrag * state.vFwd * state.vFwd;
  state.vFwd = approach(state.vFwd, target, Math.abs(accel) * dt);

  const strafeTarget = (input.strafe || 0) * profile.velocStrafe * side;
  const strafeAccel = input.strafe ? profile.accelThrust * thr : profile.accelDragStop;
  state.vStrafe = approach(state.vStrafe, strafeTarget, Math.abs(strafeAccel) * dt);

  yawStep(state, profile, input, dt);

  const fx = Math.cos(state.yaw);
  const fz = Math.sin(state.yaw);
  const rx = Math.sin(state.yaw);
  const rz = -Math.cos(state.yaw);
  const dest = movePlanar(
    state, profile, probe,
    (fx * state.vFwd + rx * state.vStrafe) * dt,
    (fz * state.vFwd + rz * state.vStrafe) * dt,
  );
  state.impact = dropIntoWall(state);

  if (profile.arcade) {
    state.y = dest.height + alt;
    state.vy = 0;
  } else {
    const vx = fx * state.vFwd + rx * state.vStrafe;
    const vz = fz * state.vFwd + rz * state.vStrafe;
    const h = state.y - dest.height;
    const fullyAirborne = (state.y - dest.height) / alt > hi;
    let lift = fullyAirborne ? 0 : GRAVITY + profile.liftSpring * (alt - h) - profile.liftDamp * state.vy;
    lift = Math.max(0, lift);
    if (input.jump && h < alt * 2.2) state.vy = Math.max(state.vy, profile.accelJump);
    state.vy += (lift - GRAVITY) * dt;
    state.y += state.vy * dt;
    // heightLookaheadTime: the floor reads the ground just ahead, so a rise
    // lifts the hull a step early instead of clipping it. Wall ground ahead
    // is left to the contact rule.
    const lx = vx * profile.heightLookahead;
    const lz = vz * profile.heightLookahead;
    const near = probe(state.x + lx, state.z + lz, state.y);
    const nearOk = near && near.inBounds && !blocked(dest, near, Math.hypot(lx, lz), null);
    const floor = (nearOk ? Math.max(dest.height, near.height) : dest.height) + 0.05;
    if (state.y < floor) {
      state.y = floor;
      if (state.vy < 0) state.vy = 0;
    }
    if (dest.ceiling != null && state.y > dest.ceiling - 1.2) {
      state.y = dest.ceiling - 1.2;
      if (state.vy > 0) state.vy = 0;
    }
  }

  // Orientation. Pitch is about the side axis: positive = nose up, so the
  // terrain term is the slope ahead and thrust dips the nose. Roll is about
  // the forward axis: positive = left side down (the world group's Z mirror
  // puts raw +Z on the craft's left). The hull banks into a turn and leans
  // into a strafe.
  const sl = slopes(dest, state.yaw, profile.flattenTrackNormal);
  const thrustFrac = profile.velocForward > 0 ? clamp(state.vFwd / profile.velocForward, -1, 1) : 0;
  const strafeFrac = profile.velocStrafe > 0 ? clamp(state.vStrafe / profile.velocStrafe, -1, 1) : 0;
  const wantPitch = sl.pitch - thrustFrac * profile.pitchThrust;
  const wantRoll = sl.roll - strafeFrac * profile.rollStrafe + (state.omegaFrac || 0) * profile.rollSteer;
  const k = clamp(profile.alphaTrack * dt, 0, 1);
  state.pitch += (wantPitch - state.pitch) * k;
  state.roll += (wantRoll - state.roll) * k;
  state.speed = Math.hypot(state.vFwd, state.vStrafe);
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
  }
  return state;
}

/**
 * ExplosionClass kick: add (kx, kz) raw m/s across the ground, ky up, and
 * `spin` rad/s of yaw. Drag, the hover spring and the yaw ramp bleed it
 * off; a tracked hull keeps only the forward part (its step zeroes strafe).
 */
export function kickBody(state, kx, ky, kz, spin) {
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
