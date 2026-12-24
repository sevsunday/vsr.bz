/* Which way up is the gun camera? Run by scripts/check_wrapped.py.
 *
 * The proof clip for this card once shipped upside down: its hand-written
 * camera built its up vector as right x forward, which points at the
 * ground. This test runs the card's own camera code (js/wrapped/
 * replay-camera.js) through the vendored three.js camera for every clip
 * of a year and fails unless, at the start, at each beat and at the end:
 *
 *   - a point above the ground is drawn higher on the screen,
 *   - of two points on the ground ahead, the farther one is drawn nearer
 *     the top (nearer the horizon),
 *   - a point to the player's right, looking where the camera looks, is
 *     drawn to the right,
 *   - the camera is above the ground and the player is in the picture,
 *   - on the radar, north is up and east is right, checked against where
 *     the recording puts the two team bases.
 *
 * usage: node scripts/wrapped_replay_camera_check.mjs <year>
 * Prints one line per failure and exits 1 if there is any.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from '../vendor/three/three.module.js';
import { toView, radarUV, boxOf, cameraPath, poseAt, heightAt, fovFor, CAMERA } from '../js/wrapped/replay-camera.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const year = process.argv[2];
const dir = `${root}data/processed/wrapped/${year}/replays/`;
const read = (name) => JSON.parse(readFileSync(dir + name, 'utf8'));
const fails = [];
let frames = 0;

for (const row of read('index.json').clips) {
  const clip = read(`${row.id}.json`);
  const bad = (when, what) => fails.push(`${clip.id} ${when}: ${what}`);
  const path = cameraPath(clip);
  const { line, tracks, subject } = path;
  const taus = [0, line.dur, ...clip.beats.map((b) => line.tauAt(b.t)), ...Array.from({ length: 9 }, (_, i) => (line.dur * (i + 1)) / 10)];

  for (const aspect of [16 / 10, 390 / 844]) {
    const camera = new THREE.PerspectiveCamera(fovFor(aspect), aspect, CAMERA.near, CAMERA.far);
    // Screen position of a game point: x right, y DOWN, both 0..1, as a page measures. Null behind the camera.
    const screen = (p) => {
      const v = new THREE.Vector3(...toView(p)).applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -CAMERA.near) return null;
      v.applyMatrix4(camera.projectionMatrix);
      return { x: v.x * 0.5 + 0.5, y: -v.y * 0.5 + 0.5 };
    };
    for (const tau of taus) {
      frames += 1;
      const t = line.tAt(tau);
      const when = `at ${t.toFixed(1)} s, ${aspect > 1 ? 'wide' : 'tall'} frame`;
      const pose = poseAt(path, tau);
      camera.position.set(...toView(pose.eye));
      camera.up.set(0, 1, 0);
      camera.lookAt(...toView(pose.look));
      camera.updateMatrixWorld(true);

      const floor = heightAt(clip.terrain, pose.eye[0], pose.eye[2]);
      // The floor is set at each camera sample; between two samples the ground can rise a little.
      if (pose.eye[1] < floor + CAMERA.clear * 0.6) bad(when, `camera is ${(pose.eye[1] - floor).toFixed(1)} m above the ground`);

      // Where the camera looks, on the ground (game axes: x east, z north).
      let fx = pose.look[0] - pose.eye[0];
      let fz = pose.look[2] - pose.eye[2];
      const fl = Math.hypot(fx, fz);
      if (fl < 1) { bad(when, 'camera looks straight down'); continue; }
      fx /= fl; fz /= fl;

      const at = pose.look;
      const base = screen(at);
      const above = screen([at[0], at[1] + 40, at[2]]);
      if (!base || !above) { bad(when, 'the point the camera looks at is behind it'); continue; }
      if (!(above.y < base.y)) bad(when, 'a point 40 m above the ground is not drawn higher on the screen: the picture is upside down');

      const near = screen([at[0] - fx * 30, at[1], at[2] - fz * 30]);
      const far = screen([at[0] + fx * 60, at[1], at[2] + fz * 60]);
      if (!near || !far || !(far.y < near.y)) bad(when, 'the ground farther ahead is not drawn nearer the top of the screen');

      // Facing north (0, 1), the right-hand side is east (1, 0): right = (fz, -fx) in the game's left-handed axes.
      const right = screen([at[0] + fz * 40, at[1], at[2] - fx * 40]);
      if (!right || !(right.x > base.x)) bad(when, 'a point to the right is not drawn to the right: the picture is mirrored');

      const player = tracks.pos(clip.focus, t) || tracks.last(clip.focus, t);
      const ps = player && screen(player);
      if (!ps || ps.x < 0.02 || ps.x > 0.98 || ps.y < 0.05 || ps.y > 0.95) bad(when, `${clip.players[clip.focus].name} is out of the picture`);
    }
    // At each beat the thing the player is after is in the picture too.
    for (const beat of clip.beats) {
      if (beat.key !== 'kill' && beat.key !== 'first_hit') continue;
      const tau = line.tauAt(beat.t - 0.05);
      const pose = poseAt(path, tau);
      camera.position.set(...toView(pose.eye));
      camera.lookAt(...toView(pose.look));
      camera.updateMatrixWorld(true);
      const sub = subject(beat.t - 0.05);
      const ss = sub && screen(sub);
      if (!ss || ss.x < 0 || ss.x > 1 || ss.y < 0 || ss.y > 1) bad(`at ${beat.t} s, ${aspect > 1 ? 'wide' : 'tall'} frame`, 'the target of the beat is out of the picture');
    }
  }

  // Radar: a map, north up and east right, against the recorded bases.
  const box = boxOf(clip.terrain);
  const bases = Object.values(clip.bases || {});
  if (bases.length === 2) {
    const [a, b] = bases;
    const [ua, va] = radarUV(a.x, a.z, box);
    const [ub, vb] = radarUV(b.x, b.z, box);
    if (Math.abs(a.z - b.z) > 50 && (a.z > b.z) !== (va < vb)) bad('radar', 'the base farther north is not drawn nearer the top');
    if (Math.abs(a.x - b.x) > 50 && (a.x > b.x) !== (ua > ub)) bad('radar', 'the base farther east is not drawn farther right');
  }
  const [un, vn] = radarUV(box.x1, box.z1, box);
  if (un !== 1 || vn !== 0) bad('radar', 'the north-east corner of the map is not the top right corner');
}

fails.forEach((f) => console.log(f));
console.log(`${frames} camera frames checked, ${fails.length} failure(s)`);
process.exit(fails.length ? 1 : 0);
