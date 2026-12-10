/* Turret / head aim limits from the ODF and the models index (pure, no
 * three.js, so headless gates and js/explorer/turret.js can import it).
 * js/fx/turret-aim.js re-exports these with the joint helpers. */

/** Generic window used only when neither the index nor the ODF gives limits. */
export const AIM_FALLBACK = Object.freeze({
  source: 'fallback', pitchMin: -25, pitchMax: 45, yawMin: null, yawMax: null,
});

const ASSAULT = new Set(['assaulttank', 'assaulthover']);
const WALKER = new Set(['iv_walker', 'fv_walker', 'walker']);

function sec(data, name) {
  if (!data) return null;
  const s = data[name];
  return s && typeof s === 'object' ? s : null;
}

function num(s, key, fallback) {
  if (!s) return fallback;
  const lk = key.toLowerCase();
  for (const k of Object.keys(s)) {
    if (k.toLowerCase() !== lk) continue;
    const n = parseFloat(String(s[k]).trim().replace(/[fF]$/, ''));
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

const r3 = (v) => Math.round(v * 1000) / 1000;

function yawOf(s, scale) {
  const lo = num(s, 'yawMin', -1e30);
  const hi = num(s, 'yawMax', 1e30);
  if (Math.abs(lo) >= 1e29 || Math.abs(hi) >= 1e29) return [null, null];
  return [r3(lo * scale), r3(hi * scale)];
}

/**
 * Aim limits (degrees; null yaw = free) from a merged ODF entry
 * (data/odf.min.json shape: class sections + inheritanceChain). Mirrors
 * convert_msh.py _aim_limits_from_blocks; _investigation/check_turret_aim.mjs
 * compares the two for every model.
 *  - AssaultTank / AssaultHover: [pitchMin, pitchMax] rad as signed values,
 *    default -0.5 / 0.5 (engine 0x426513), yawMin / yawMax.
 *  - Walker: min/maxHeadPitch, min/maxHeadYaw (degrees).
 *  - Every other turret: [-MinWeaponPitch, +MaxWeaponPitch] (CraftClass).
 *    Both default to +weaponPitch (0.5; PersonClass 1.0) (loader 0x43d474 /
 *    0x43d4c0) and the engine negates Min (0x48de0a, 0x3ce400). Yaw:
 *    TurretTankClass / TurretCraftClass yawMin / yawMax.
 */
export function aimLimitsFrom(data) {
  if (!data) return null;
  const chain = (data.inheritanceChain || []).map((c) => String(c).trim().toLowerCase());
  const base = chain.length ? chain[chain.length - 1] : '';
  const R2D = 180 / Math.PI;
  const at = sec(data, 'AssaultTankClass') || sec(data, 'AssaultHoverClass');
  if (ASSAULT.has(base) || (!base && at)) {
    const s = at || {};
    const [yawMin, yawMax] = yawOf(s, R2D);
    return {
      source: (sec(data, 'AssaultTankClass') || base === 'assaulttank') ? 'AssaultTankClass' : 'AssaultHoverClass',
      pitchMin: r3(num(s, 'pitchMin', -0.5) * R2D),
      pitchMax: r3(num(s, 'pitchMax', 0.5) * R2D),
      yawMin, yawMax,
    };
  }
  const wk = sec(data, 'WalkerClass');
  if (WALKER.has(base) || (wk && wk.headpiece)) {
    return {
      source: 'WalkerClass',
      pitchMin: num(wk, 'minHeadPitch', -30),
      pitchMax: num(wk, 'maxHeadPitch', 30),
      yawMin: num(wk, 'minHeadYaw', -90),
      yawMax: num(wk, 'maxHeadYaw', 90),
    };
  }
  const cc = sec(data, 'CraftClass');
  const wp = num(cc, 'weaponPitch', base === 'person' ? 1.0 : 0.5);
  let yawMin = null;
  let yawMax = null;
  for (const name of ['TurretTankClass', 'TurretCraftClass']) {
    const s = sec(data, name);
    if (s) { [yawMin, yawMax] = yawOf(s, R2D); break; }
  }
  return {
    source: 'CraftClass',
    pitchMin: r3(-num(cc, 'MinWeaponPitch', wp) * R2D),
    pitchMax: r3(num(cc, 'MaxWeaponPitch', wp) * R2D),
    yawMin, yawMax,
  };
}

/** Limits for one ODF of a models-index entry: its `aimByOdf` row, else the
 * primary's `aim`, else the walker head hint, else null. */
export function aimLimitsFromParts(parts, odf) {
  if (!parts) return null;
  const key = odf ? String(odf).toLowerCase() : '';
  if (key && parts.aimByOdf) {
    for (const k of Object.keys(parts.aimByOdf)) {
      if (k.toLowerCase() === key) return parts.aimByOdf[k];
    }
  }
  if (parts.aim) return parts.aim;
  if (parts.head) {
    return { source: 'WalkerClass', pitchMin: parts.head.pitchMin, pitchMax: parts.head.pitchMax,
      yawMin: parts.head.yawMin, yawMax: parts.head.yawMax };
  }
  return null;
}

/** {min, max, wrap} yaw and {min, max} pitch windows from limits. */
export function aimWindows(limits) {
  const l = limits || AIM_FALLBACK;
  const free = l.yawMin == null || l.yawMax == null;
  return {
    yaw: free ? { min: -180, max: 180, wrap: true } : { min: l.yawMin, max: l.yawMax, wrap: false },
    pitch: {
      min: Number.isFinite(l.pitchMin) ? l.pitchMin : AIM_FALLBACK.pitchMin,
      max: Number.isFinite(l.pitchMax) ? l.pitchMax : AIM_FALLBACK.pitchMax,
    },
  };
}
