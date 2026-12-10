/* Turret slew: one law for every articulated weapon mount.
 *
 * The ODF names the rates (guide 3085-3194, 6817-6899, 6993-7016):
 * - AssaultTankClass / AssaultHoverClass: yawRate (turret turn speed, rad/s,
 *   default 2.0), yawAlpha (turn acceleration, rad/s^2, default 5.0),
 *   yawMin / yawMax (default +-1e30: unbounded), pitchMin / pitchMax (rad,
 *   default -0.5 / 0.5), pitchFilter (pitch acceleration, default 5.0).
 * - TurretTankClass: omegaTurret / alphaTurret (default 2.0 / 5.0), yawMin /
 *   yawMax and pitchFilter (default 10.0: engine 0x490dd0, as the guide).
 * - TurretCraftClass (gun towers) and ArtilleryClass: omegaTurret /
 *   alphaTurret (2.0 / 5.0), yawMin / yawMax, pitchFilter (guide 5.0).
 * - WalkerClass: headYawRate (default 200; deg/s, as the ODFs' 100 reads),
 *   headYawFilter / headPitchFilter (default 10), min/maxHeadYaw and
 *   min/maxHeadPitch (degrees).
 *
 * Pitch limits are the unit's own (js/fx/turret-aim.js aimLimitsFrom):
 * AssaultTank pitchMin / pitchMax, walker head limits, every other turret
 * [-MinWeaponPitch, +MaxWeaponPitch].
 *
 * Yaw runs bang-bang under yawRate / yawAlpha and brakes in time to stop on
 * the bearing (calibrated: the engine's controller was not read). Pitch and
 * the walker's yaw close a first-order filter of that rate. Angles here are
 * degrees, as ShipController keeps them.
 */

import { aimLimitsFrom } from '../fx/aim-limits.js';

const DEG = 180 / Math.PI;

function num(sec, key, fallback) {
  if (!sec) return fallback;
  const raw = sec[key] != null ? sec[key] : sec[key.charAt(0).toUpperCase() + key.slice(1)];
  const n = parseFloat(String(raw == null ? '' : raw));
  return Number.isFinite(n) ? n : fallback;
}

function wrapDeg(a) {
  let x = a % 360;
  if (x > 180) x -= 360;
  if (x < -180) x += 360;
  return x;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Slew spec from an ODF's merged sections, or null for a hull-fixed ship.
 * Rates in deg/s and deg/s^2; limits in degrees (null = model limits). */
export function slewSpecFrom(data) {
  if (!data) return null;
  const at = data.AssaultTankClass || data.AssaultHoverClass;
  if (at) {
    const yMin = num(at, 'yawMin', -1e30);
    const yMax = num(at, 'yawMax', 1e30);
    return {
      source: data.AssaultTankClass ? 'AssaultTankClass' : 'AssaultHoverClass',
      yawRate: num(at, 'yawRate', 2.0) * DEG,
      yawAlpha: num(at, 'yawAlpha', 5.0) * DEG,
      yawFilter: 0,
      pitchFilter: num(at, 'pitchFilter', 5.0),
      yawMin: Math.abs(yMin) < 1e29 ? yMin * DEG : null,
      yawMax: Math.abs(yMax) < 1e29 ? yMax * DEG : null,
      pitchMin: num(at, 'pitchMin', -0.5) * DEG,
      pitchMax: num(at, 'pitchMax', 0.5) * DEG,
    };
  }
  for (const [name, pf] of [['TurretTankClass', 10.0], ['TurretCraftClass', 5.0], ['ArtilleryClass', 5.0]]) {
    const tt = data[name];
    if (!tt) continue;
    const lim = aimLimitsFrom(data);
    const yMin = num(tt, 'yawMin', -1e30);
    const yMax = num(tt, 'yawMax', 1e30);
    return {
      source: name,
      yawRate: num(tt, 'omegaTurret', 2.0) * DEG,
      yawAlpha: num(tt, 'alphaTurret', 5.0) * DEG,
      yawFilter: 0,
      pitchFilter: num(tt, 'pitchFilter', pf),
      yawMin: Math.abs(yMin) < 1e29 ? yMin * DEG : null,
      yawMax: Math.abs(yMax) < 1e29 ? yMax * DEG : null,
      pitchMin: lim ? lim.pitchMin : null,
      pitchMax: lim ? lim.pitchMax : null,
    };
  }
  const wk = data.WalkerClass;
  if (wk) {
    return {
      source: 'WalkerClass',
      yawRate: num(wk, 'headYawRate', 200),
      yawAlpha: 0,
      yawFilter: num(wk, 'headYawFilter', 10),
      pitchFilter: num(wk, 'headPitchFilter', 10),
      yawMin: num(wk, 'minHeadYaw', null),
      yawMax: num(wk, 'maxHeadYaw', null),
      pitchMin: num(wk, 'minHeadPitch', null),
      pitchMax: num(wk, 'maxHeadPitch', null),
    };
  }
  return null;
}

/**
 * One slew step. `st` = { yaw, pitch, omega } (deg, deg, deg/s), mutated.
 * `wrap` true lets yaw take the short way round; limits (deg) clamp the
 * wanted angles first.
 */
export function slewStep(st, wantYaw, wantPitch, spec, dt, wrap) {
  if (!(dt > 0)) return st;
  let target = wantYaw;
  if (spec.yawMin != null && spec.yawMax != null) target = clamp(target, spec.yawMin, spec.yawMax);
  let err = wrap ? wrapDeg(target - st.yaw) : target - st.yaw;
  if (spec.yawFilter > 0) {
    // Walker head: first-order filter, capped at headYawRate.
    const step = clamp(err * Math.min(1, spec.yawFilter * dt), -spec.yawRate * dt, spec.yawRate * dt);
    st.omega = step / dt;
    st.yaw += step;
  } else if (spec.yawAlpha > 0) {
    // Fastest turn that can still brake to a stop on the bearing.
    const brake = Math.sqrt(2 * spec.yawAlpha * Math.abs(err));
    const wantOmega = Math.sign(err) * Math.min(spec.yawRate, brake);
    const dOm = clamp(wantOmega - st.omega, -spec.yawAlpha * dt, spec.yawAlpha * dt);
    st.omega += dOm;
    let step = st.omega * dt;
    if (Math.abs(step) >= Math.abs(err) && Math.sign(step) === Math.sign(err)) {
      step = err;
      st.omega = 0;
    }
    st.yaw += step;
  } else {
    const step = clamp(err, -spec.yawRate * dt, spec.yawRate * dt);
    st.omega = step / dt;
    st.yaw += step;
  }
  if (wrap) st.yaw = wrapDeg(st.yaw);
  let pTarget = wantPitch;
  if (spec.pitchMin != null && spec.pitchMax != null) pTarget = clamp(pTarget, spec.pitchMin, spec.pitchMax);
  st.pitch += (pTarget - st.pitch) * Math.min(1, (spec.pitchFilter || 5) * dt);
  return st;
}

/** Seconds a rest-to-rest turn of `deg` takes under yawRate / yawAlpha. */
export function slewTime(deg, spec) {
  const a = Math.abs(deg);
  const r = spec.yawRate;
  const al = spec.yawAlpha;
  if (!(al > 0)) return a / r;
  const ramp = (r * r) / al;          // degrees spent accelerating + braking at full rate
  if (a <= ramp) return 2 * Math.sqrt(a / al);
  return 2 * r / al + (a - ramp) / r;
}
