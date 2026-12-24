/* Gun camera maths: where things are at a moment of a clip, how playback
 * time maps to game time, and where the camera sits. No drawing and no
 * three.js here, so scripts/wrapped_replay_camera_check.mjs can run the
 * same code the card runs and test which way up the picture is.
 *
 * Axes. The game is left-handed: x east, y up, z north. three.js is
 * right-handed, so every point crosses over through toView(), which flips
 * z. Nothing else in the card converts coordinates. With that flip a camera
 * south of a target and looking north has east on its right, the way the
 * game shows it.
 *
 * Facing. A recording holds no facing, so a ship points along its travel.
 * While its straight shots are landing (clip.aim) its nose is on what it
 * is hitting instead: facing() blends between the two.
 */

/* Game coordinates to three.js coordinates. */
export const toView = (p) => [p[0], p[1], -p[2]];

/* The radar is a map: north up, east right. Returns 0..1 across the box
 * (u from the west edge, v from the north edge). */
export function radarUV(x, z, box) {
  return [(x - box.x0) / (box.x1 - box.x0), 1 - (z - box.z0) / (box.z1 - box.z0)];
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, k) => a + (b - a) * k;

export const CAMERA = {
  fov: 40,            // vertical, degrees, on a wide screen
  fovTall: 58,        // on a phone held upright
  near: 2,
  far: 6000,
  back: [125, 430],   // metres behind the player: least and most
  up: [72, 230],      // metres above the player: least and most
  turnNear: 1.6,      // playback seconds to swing round when the subject is close
  turnFar: 0.5,       // ... and when it is far
  backPer: 0.82,      // metres back for each metre between player and subject
  upPer: 0.44,        // metres up for each metre between player and subject
  playerBelow: 0.145, // radians the player sits below the centre of the picture
  minDown: 0.1,       // the camera always looks at least this far below level
  clear: 14,          // the camera never sits closer than this to the ground
  sight: 8,           // the sight lines to the player and the subject clear the ground by this much at the camera
  sightTo: 0.9,       // ... checked along this share of the way from the camera
  sightHold: 1.0,     // playback seconds the camera starts to rise ahead of ground that would block it
  aimIn: 0.35,        // game seconds a ship takes to bring its nose onto what it fires at
  aimOut: 0.6,        // ... and to fall back to its direction of travel
  smooth: 0.55,       // seconds of playback the camera takes to settle
  step: 1 / 30,       // playback seconds between camera samples
};
const JUMP_M = 30;    // a move this long in one sample is a respawn, not travel
export const SIGHT_OVER_M = 3;   // a sight line ends this far above a unit's recorded position

/* Height of the clip's terrain at a point, in metres. */
export function heightAt(terrain, x, z) {
  const fx = clamp((x - terrain.x0) / terrain.step, 0, terrain.nx - 1);
  const fz = clamp((z - terrain.z0) / terrain.step, 0, terrain.nz - 1);
  const ix = Math.min(terrain.nx - 2, Math.floor(fx));
  const iz = Math.min(terrain.nz - 2, Math.floor(fz));
  const kx = fx - ix;
  const kz = fz - iz;
  const at = (i, j) => terrain.h[j * terrain.nx + i] / 10;
  return lerp(lerp(at(ix, iz), at(ix + 1, iz), kx), lerp(at(ix, iz + 1), at(ix + 1, iz + 1), kx), kz);
}

/* A site model's nose is at -Z, which after toView() is north. This is the
 * turn about the up axis that points it along a game direction on the ground. */
export const yawOf = (dx, dz) => Math.atan2(-dx, dz);

/* From angle a toward angle b by share k, the short way round. */
function turn(a, b, k) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * k;
}
const ease = (k) => k * k * (3 - 2 * k);

/* The lowest a camera over (eye x, z) can sit and still see the point p:
 * the height at which the straight line down to p just clears the ground. */
export function sightFloor(terrain, eye, p) {
  const n = Math.max(12, Math.ceil(Math.hypot(p[0] - eye[0], p[2] - eye[2]) / (terrain.step * 0.5)));
  let need = -Infinity;
  for (let i = 1; i <= n; i++) {
    const k = (i / n) * CAMERA.sightTo;
    const ground = heightAt(terrain, lerp(eye[0], p[0], k), lerp(eye[2], p[2], k));
    need = Math.max(need, (ground - p[1] * k) / (1 - k));
  }
  return need;
}

export function boxOf(terrain) {
  return { x0: terrain.x0, z0: terrain.z0, x1: terrain.x0 + (terrain.nx - 1) * terrain.step, z1: terrain.z0 + (terrain.nz - 1) * terrain.step };
}

/* Recorded positions, read at any game second. */
export function tracksOf(clip) {
  const n = clip.players[0].x.length;
  const idx = (t) => clamp((t - clip.t0) * clip.hz, 0, n - 1);
  const raw = (p, i) => (p.x[i] == null ? null : [p.x[i] / 10, p.y[i] / 10, p.z[i] / 10]);
  function pos(pi, t) {
    const p = clip.players[pi];
    const f = idx(t);
    const a = Math.floor(f);
    const pa = raw(p, a);
    if (!pa) return null;
    const pb = a + 1 < n ? raw(p, a + 1) : null;
    const k = f - a;
    if (!pb || k === 0 || Math.hypot(pb[0] - pa[0], pb[2] - pa[2]) > JUMP_M) return pa;
    return [lerp(pa[0], pb[0], k), lerp(pa[1], pb[1], k), lerp(pa[2], pb[2], k)];
  }
  /* The last place a player was seen at or before t. */
  function last(pi, t) {
    const p = clip.players[pi];
    for (let i = Math.floor(idx(t)); i >= 0; i--) if (p.x[i] != null) return raw(p, i);
    for (let i = Math.floor(idx(t)) + 1; i < n; i++) if (p.x[i] != null) return raw(p, i);
    return null;
  }
  /* Direction of travel over the last second and a half, as a unit vector
   * on the ground, or null when the player is standing still. */
  function heading(pi, t) {
    const a = pos(pi, t - 1.5);
    const b = pos(pi, t);
    if (!a || !b) return null;
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const d = Math.hypot(dx, dz);
    return d > 3 && d < JUMP_M * 15 ? [dx / d, dz / d] : null;
  }
  const ship = (pi, t) => {
    const rows = clip.players[pi].ship;
    const i = Math.floor(idx(t));
    let cur = rows[0];
    for (const row of rows) if (row[0] <= i) cur = row;
    return cur;
  };
  /* What a player's straight shots are landing on at t: where it is and
   * how far the nose has come round to it (0 to 1). Null when not aiming. */
  const aims = clip.players.map(() => []);
  (clip.aim || []).forEach((row) => { if (aims[row[0]]) aims[row[0]].push(row); });
  function aim(pi, t) {
    let best = null;
    for (const [, vi, from, to] of aims[pi] || []) {
      if (t < from - CAMERA.aimIn || t > to + CAMERA.aimOut) continue;
      const w = t < from ? ease((t - (from - CAMERA.aimIn)) / CAMERA.aimIn) : t > to ? ease(1 - (t - to) / CAMERA.aimOut) : 1;
      const at = vi < 0 ? (clip.target ? [clip.target.x, clip.target.y, clip.target.z] : null) : last(vi, clamp(t, from, to));
      if (at && (!best || w > best.w)) best = { at, w };
    }
    return best;
  }
  /* Which way a ship points at t: { yaw, travel }. travel is the yaw of
   * its direction of travel (the caller's last one when it stands still),
   * yaw the same turned toward whatever it is firing at. */
  function facing(pi, t, lastTravel = null) {
    const hd = heading(pi, t);
    const travel = hd ? yawOf(hd[0], hd[1]) : lastTravel;
    const a = aim(pi, t);
    const me = a && pos(pi, t);
    if (!me) return { yaw: travel, travel };
    const dx = a.at[0] - me[0];
    const dz = a.at[2] - me[2];
    if (Math.hypot(dx, dz) < 1) return { yaw: travel, travel };
    const onTarget = yawOf(dx, dz);
    return { yaw: travel == null ? onTarget : turn(travel, onTarget, a.w), travel };
  }
  return { n, idx, pos, last, heading, ship, aim, facing };
}

/* Playback: the clip's cut list says how fast each stretch runs.
 * tau is seconds of playback, t is seconds of game time. */
export function timelineOf(clip) {
  const segs = clip.cut.map(([t, speed], i) => ({ t, speed, end: i + 1 < clip.cut.length ? clip.cut[i + 1][0] : clip.t1 }));
  let tau = 0;
  segs.forEach((sg) => { sg.tau = tau; tau += (sg.end - sg.t) / sg.speed; });
  const dur = tau;
  const segAtTau = (x) => segs.find((sg, i) => x < sg.tau + (sg.end - sg.t) / sg.speed || i === segs.length - 1);
  const segAtT = (t) => segs.find((sg, i) => t < sg.end || i === segs.length - 1);
  return {
    dur,
    segs,
    tAt(x) { const sg = segAtTau(clamp(x, 0, dur)); return clamp(sg.t + (clamp(x, 0, dur) - sg.tau) * sg.speed, clip.t0, clip.t1); },
    tauAt(t) { const sg = segAtT(clamp(t, clip.t0, clip.t1)); return clamp(sg.tau + (clamp(t, clip.t0, clip.t1) - sg.t) / sg.speed, 0, dur); },
    speedAt(x) { return segAtTau(clamp(x, 0, dur)).speed; },
  };
}

/* What the player is going after at a game second: the constructor in a
 * denied build, the next ship to fall in a streak. */
export function subjectOf(clip, tracks) {
  const focus = clip.focus;
  const mine = clip.kills.filter((k) => k.k === focus);
  if (clip.target) {
    const p = [clip.target.x, clip.target.y, clip.target.z];
    return () => p;
  }
  return (t) => {
    const next = mine.find((k) => k.t + 0.6 >= t) || mine[mine.length - 1];
    if (!next) return null;
    const fell = [next.x, next.y, next.z];
    if (next.v < 0 || t >= next.t) return fell;
    return tracks.pos(next.v, t) || fell;
  };
}

function rawPose(clip, tracks, subject, t, state) {
  const f = tracks.pos(clip.focus, t) || tracks.last(clip.focus, t);
  const s = subject(t) || f;
  let dx = s[0] - f[0];
  let dz = s[2] - f[2];
  const dist = Math.hypot(dx, dz);
  if (dist < 6) {
    const hd = tracks.heading(clip.focus, t) || state.dir || [0, 1];
    dx = hd[0]; dz = hd[1];
  } else { dx /= dist; dz /= dist; }
  // Up close the line from player to subject swings fast (a ship circling
  // its target), so the camera turns toward it slowly; at range it follows.
  if (state.dir) {
    const settle = lerp(CAMERA.turnNear, CAMERA.turnFar, clamp(dist / 220, 0, 1));
    const k = 1 - Math.exp(-CAMERA.step / settle);
    const mx = lerp(state.dir[0], dx, k);
    const mz = lerp(state.dir[1], dz, k);
    const m = Math.hypot(mx, mz);
    if (m > 1e-6) { dx = mx / m; dz = mz / m; }
  }
  state.dir = [dx, dz];
  // Sit behind and above the player, far enough back that the subject is in
  // the same frame: the player low on the screen, the subject above it.
  const back = clamp(dist * CAMERA.backPer, CAMERA.back[0], CAMERA.back[1]);
  const up = clamp(dist * CAMERA.upPer, CAMERA.up[0], CAMERA.up[1]);
  const eye = [f[0] - dx * back, f[1] + up, f[2] - dz * back];
  // Aim a little above the line to the player, so the player sits in the
  // lower third and the ground ahead fills the rest.
  const down = Math.max(CAMERA.minDown, Math.atan2(up, back) - CAMERA.playerBelow);
  const reach = up / Math.tan(down) - back;
  const look = [f[0] + dx * reach, f[1], f[2] + dz * reach];
  return { eye, look };
}

/* The camera's whole run, sampled along playback time and smoothed both
 * ways so it neither lags nor snaps when the speed changes. */
export function cameraPath(clip) {
  const tracks = tracksOf(clip);
  const line = timelineOf(clip);
  const subject = subjectOf(clip, tracks);
  const count = Math.ceil(line.dur / CAMERA.step) + 1;
  const eye = new Float64Array(count * 3);
  const look = new Float64Array(count * 3);
  const state = { dir: null };
  for (let i = 0; i < count; i++) {
    const pose = rawPose(clip, tracks, subject, line.tAt(i * CAMERA.step), state);
    eye.set(pose.eye, i * 3);
    look.set(pose.look, i * 3);
  }
  const a = 1 - Math.exp(-CAMERA.step / CAMERA.smooth);
  for (const arr of [eye, look]) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 1; i < count; i++) for (let c = 0; c < 3; c++) arr[i * 3 + c] = lerp(arr[(i - 1) * 3 + c], arr[i * 3 + c], a);
      for (let i = count - 2; i >= 0; i--) for (let c = 0; c < 3; c++) arr[i * 3 + c] = lerp(arr[(i + 1) * 3 + c], arr[i * 3 + c], a);
    }
  }
  // Never under the ground, whatever the smoothing did.
  for (let i = 0; i < count; i++) {
    const floor = heightAt(clip.terrain, eye[i * 3], eye[i * 3 + 2]) + CAMERA.clear;
    if (eye[i * 3 + 1] < floor) eye[i * 3 + 1] = floor;
  }
  // Nothing between the camera and the player, or what the player is
  // after. Where the ground would block either sight line the camera
  // rises over it, starting early and settling late so it never jumps.
  const need = new Float64Array(count);
  const over = (p) => [p[0], p[1] + SIGHT_OVER_M, p[2]];
  for (let i = 0; i < count; i++) {
    const t = line.tAt(i * CAMERA.step);
    const at = [eye[i * 3], eye[i * 3 + 1], eye[i * 3 + 2]];
    const f = tracks.pos(clip.focus, t) || tracks.last(clip.focus, t);
    const s = subject(t);
    let floor = sightFloor(clip.terrain, at, over(f));
    if (s) floor = Math.max(floor, sightFloor(clip.terrain, at, over(s)));
    need[i] = Math.max(0, floor + CAMERA.sight - at[1]);
  }
  // The rise is the need held over a window and then averaged twice over
  // half that window, which is smooth and never falls below the need.
  const half = Math.max(1, Math.round(CAMERA.sightHold / 2 / CAMERA.step));
  let lift = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    for (let j = Math.max(0, i - half * 2); j <= Math.min(count - 1, i + half * 2); j++) lift[i] = Math.max(lift[i], need[j]);
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (let j = i - half; j <= i + half; j++) sum += lift[clamp(j, 0, count - 1)];
      next[i] = sum / (half * 2 + 1);
    }
    lift = next;
  }
  for (let i = 0; i < count; i++) eye[i * 3 + 1] += lift[i];
  return { count, eye, look, line, tracks, subject, lift };
}

/* Camera position and aim at a playback second, in game coordinates. */
export function poseAt(path, tau) {
  const f = clamp(tau / CAMERA.step, 0, path.count - 1);
  const i = Math.min(path.count - 2, Math.floor(f));
  const k = f - i;
  const at = (arr) => [0, 1, 2].map((c) => lerp(arr[i * 3 + c], arr[(i + 1) * 3 + c], k));
  return { eye: at(path.eye), look: at(path.look) };
}

/* Field of view for a frame of this shape. */
export const fovFor = (aspect) => (aspect >= 1 ? CAMERA.fov : lerp(CAMERA.fovTall, CAMERA.fov, clamp((aspect - 0.5) * 2, 0, 1)));
