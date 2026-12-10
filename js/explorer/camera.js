/* Input and cameras for the Game Explorer.
 *
 * Bindings are the game's own (bzinput_common.cfg / bzinput_mouse.cfg,
 * bzgame_keys.cfg); explorer-only actions sit on keys the game leaves free.
 * With the pointer locked, horizontal mouse motion moves a desired heading
 * and the physics turns toward it at the ship's own omegaTurn / omegaSpin
 * through alphaSteer; vertical motion is aim pitch. W/S throttle, A/D strafe
 * on hover and morph craft (steer on everything else), E jumps.
 *
 * Mouse buttons are read as a chorded mask (Pointer Events: a second button
 * pressed while another is held fires `pointermove` with a new `buttons`
 * mask, never `pointerdown`), so every press and release counts whichever
 * button went first:
 *   left   weapon_fire (held), or places an armed card / respawns
 *   right  weapon_next, on the press
 *   middle weapon_special (held)
 * Mouse movement steers whatever buttons are held. The wheel cycles weapons.
 *
 * Views (bzgame_keys.cfg): Shift+F1 cockpit, Shift+F2 forward, Shift+F3
 * chase, Shift+F12 free, Shift+F10 satellite; Shift+F4 toggles the cockpit
 * model (view.cockpit, a saved setting in the game too: engine reads E10).
 * `-` / `=` zoom and Insert resets (zoom_factor, engine read E2a). The arrow
 * keys orbit the chase camera (track_yaw / track_pitch) and Home recentres;
 * PageUp / PageDown set the chase distance (explorer-only). The camera lives
 * on the scene, outside the Z-mirrored world group, so it reads world
 * positions. Engine addresses: _investigation/output/explorer_engine_reads.md.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadCockpitIndex, cockpitInfo, loadCockpitModel } from '../fx/cockpit.js';

const FINE_QUERY = '(hover: hover) and (pointer: fine)';
const DEG = Math.PI / 180;
const PITCH_PER_PX = 0.09;          // deg of aim pitch per mouse pixel
// The game binds the mouse as open-loop analog axes:
// BindAnalog("steer", "MouseX") and BindAnalog("pitch", "MouseY")
// (bz2r_res/config/input/bzinput_mouse.cfg). The axis is the mouse's
// motion this frame: zero when the mouse is still, and nothing about the
// hull's own motion is fed back. The engine's per-count scale (axis table
// 0x6BBDE8, options.play.mouseaccel at 0x3F37B6) was not decoded, so the
// speed for a full-scale axis is calibrated. The physics' INPUT_FILTER
// smooths the per-frame steps.
const STEER_FULL_PX_S = 900;        // mouse speed for full steer (calibrated)
const PITCH_FULL_PX_S = 900;        // mouse speed for full pitch (calibrated)
const MIN_READ_DT = 1 / 240;        // floor on the read interval
// Fallback aim window (deg); the driven ship's own limits replace it
// (setAimPitchLimits: turret / head limits, or the hull's reticle window
// [-MinWeaponPitch, +MaxWeaponPitch], engine 0x43a567).
const AIM_PITCH_MIN = -25;
const AIM_PITCH_MAX = 45;
const ORBIT_KEY_YAW_RATE = 1.6;     // rad/s while an arrow is held (renderer choice)
const ORBIT_KEY_PITCH_RATE = 0.9;
const ORBIT_PITCH_MIN = 0.05;
const ORBIT_PITCH_MAX = 1.2;
const ORBIT_PITCH_HOME = 0.3;
const WHEEL_STEP_MS = 120;          // one weapon step per notch
const CHASE_DIST_MIN = 6;
const CHASE_DIST_MAX = 90;
const CHASE_DIST_HOME = 18;
const CHASE_ZOOM_RATE = 1.7;        // multiplicative per second while PageUp/Down held
// The chase camera is built rigidly from a view frame: the hull's heading,
// filtered at this rate, plus the mouse aim pitch. Hull terrain pitch and
// roll stay out of it. Calibrated: the engine's chase lag was not read.
const CHASE_YAW_RATE = 8;           // 1/s
const CHASE_AIM_TILT = 0.35;        // share of aim pitch the camera elevation follows
const CHASE_LOOK_AHEAD = 9;
const CHASE_LIFT = 1.2;             // pivot above the rig origin
const CAM_GROUND_CLEAR = 1.4;
const CLAMP_SAMPLES = 12;
const FIRST_LOOK = 12;
// View zoom, engine 0x0052987E: in, fov -= fov*dt; out, fov *= 1 + dt;
// floor 6 deg (0x8656C0), never wider than the user's FOV; Insert resets.
const ZOOM_MIN_FOV = 6;
// Satellite camera, engine 0x0052E937 (CommBunkerClass values from the ODF).
const SAT_PITCH_RATE = 0.5;         // rad/s, track_pitch
const SAT_YAW_RATE = 1;             // rad/s, track_yaw
const SAT_ZOOM_RATE = 0.5;          // target *= 1 +/- rate*dt
const SAT_EASE = 5;                 // cur += (target - cur) * 5dt
const SAT_EDGE_PX = 6;              // cursor this close to an edge pans at full speed
const SAT_WHEEL_DT = 0.25;          // one wheel notch = this long a zoom key hold (renderer choice)
const COCKPIT_KEY = 'vt.xp.cockpit';
const BTN_LEFT = 1;
const BTN_RIGHT = 2;
const BTN_MIDDLE = 4;
const UP = new THREE.Vector3(0, 1, 0);
const PREVENT = new Set(['Tab', 'Space', 'PageUp', 'PageDown', 'Home', 'Insert',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const SHIFT_VIEWS = { F1: 'cockpit', F2: 'forward', F3: 'chase', F12: 'free' };

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function typing() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = String(el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

function readFlag(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : raw === '1';
  } catch { return fallback; }
}

function writeFlag(key, on) {
  try { localStorage.setItem(key, on ? '1' : '0'); } catch { /* private mode */ }
}

function odfNum(sec, key, fallback) {
  if (!sec || sec[key] == null || sec[key] === '') return fallback;
  const n = parseFloat(String(sec[key]).replace(/f$/i, ''));
  return Number.isFinite(n) ? n : fallback;
}

function odfBool(sec, key, fallback) {
  if (!sec || sec[key] == null || sec[key] === '') return fallback;
  const s = String(sec[key]).trim().toLowerCase();
  return !(s === '0' || s === 'false');
}

/** CommBunkerClass satellite values with the guide's defaults (3395-3453). */
export function satelliteSpec(section) {
  const s = section || {};
  const viewDist = odfNum(s, 'viewDist', 100);
  let minDist = odfNum(s, 'MinViewDist', viewDist);
  let maxDist = odfNum(s, 'MaxViewDist', viewDist);
  if (maxDist < minDist) [minDist, maxDist] = [maxDist, minDist];
  let minZoom = odfNum(s, 'minZoom', 1);
  let maxZoom = odfNum(s, 'maxZoom', 1);
  if (maxZoom < minZoom) [minZoom, maxZoom] = [maxZoom, minZoom];
  return {
    viewDist, minDist, maxDist,
    viewZoom: odfNum(s, 'viewZoom', 1), minZoom, maxZoom,
    viewPitch: odfNum(s, 'viewPitch', 0.7853975),
    minPitch: odfNum(s, 'minPitch', 0),
    maxPitch: odfNum(s, 'maxPitch', 1.570795),
    viewYaw: odfNum(s, 'viewYaw', 0),
    minYaw: odfNum(s, 'minYaw', -1e30),
    maxYaw: odfNum(s, 'maxYaw', 1e30),
    nearPlane: odfNum(s, 'nearPlane', 1),
    farPlane: odfNum(s, 'farPlane', 500),
    disableFog: odfBool(s, 'disableFog', false),
    bettyOn: odfBool(s, 'DoBettyOn', true),
    bettyOff: odfBool(s, 'DoBettyOff', true),
  };
}

export function createCameraRig(camera, canvas, world) {
  const fine = window.matchMedia(FINE_QUERY).matches;
  const held = new Set();
  const pressed = new Set();
  const ray = new THREE.Raycaster();
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enabled = false;
  controls.maxPolarAngle = Math.PI / 2.02;

  let mode = 'chase';
  let prevMode = 'chase';
  let locked = false;
  let lockWanted = false;
  let mouseDX = 0;                // px moved since the last input read
  let mouseDY = 0;
  let lastRead = 0;
  let aimPitch = 0;               // degrees
  let aimMin = AIM_PITCH_MIN;
  let aimMax = AIM_PITCH_MAX;
  let mask = 0;                   // pointer buttons last seen (chorded)
  let fireHeld = false;
  let specialHeld = false;
  let weaponSteps = 0;            // queued weapon cycling: +1 next, -1 previous
  let lastWheel = 0;
  let orbitYaw = 0;
  let orbitPitch = ORBIT_PITCH_HOME;
  let dist = CHASE_DIST_HOME;
  let frameYaw = null;            // filtered hull heading (scene space)
  const baseFov = camera.fov;     // the explorer's FOV stands in for the user's FOV setting
  let fov = baseFov;
  let onLock = null;
  let onPrimary = null;           // LMB press while locked; return true to swallow (no fire)
  let onViewChange = null;

  // Cockpit model (first person). Shift+F4 toggles it and the choice persists.
  let cockpitOn = readFlag(COCKPIT_KEY, true);
  let cockpitIdx = null;
  let cockpitRoot = null;
  let cockpitStem = null;         // geometry stem the loaded / loading model belongs to
  let cockpitAvailable = false;
  loadCockpitIndex().then((idx) => { cockpitIdx = idx; cockpitStem = null; });

  // Satellite view state (null when not in it).
  let sat = null;
  let cursor = null;              // { x, y } over the canvas, for edge pan
  const saved = { near: camera.near, far: camera.far, fog: null };

  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    canvas.classList.toggle('is-locked', locked);
    if (!locked) clearButtons();
    // byUser: the lock ended without releaseLock() (which clears
    // lockWanted first), that is, the player pressed Esc or left the page.
    if (onLock) onLock(locked, !locked && lockWanted);
  });

  window.addEventListener('keydown', (e) => {
    if (typing()) return;
    const fKey = /^F\d+$/.test(e.code);
    // F1-F10 (groups, Ctrl moves, Shift views) never reach the browser's
    // help / reload / caret-browsing keys.
    const groupKey = /^F([1-9]|10)$/.test(e.code);
    if (PREVENT.has(e.code) || (fKey && e.shiftKey) || groupKey || (e.ctrlKey && e.code === 'KeyB')) e.preventDefault();
    if (!e.repeat) {
      const combo = (e.ctrlKey ? 'Ctrl+' : '') + (e.shiftKey && (fKey || e.ctrlKey) ? 'Shift+' : '') + e.code;
      pressed.add(combo);
    }
    held.add(e.code);
  });
  window.addEventListener('keyup', (e) => {
    held.delete(e.code);
  });
  window.addEventListener('blur', () => {
    held.clear();
    clearButtons();
  });

  function requestLockNow() {
    try {
      const p = canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* unsupported */ }
  }

  function clearButtons() {
    mask = 0;
    fireHeld = false;
    specialHeld = false;
  }

  /** Diff the event's button mask against the last one and act on the
   * edges. Covers pointerdown, chorded pointermove and pointerup alike. */
  function syncButtons(e, fromCanvas) {
    const next = typeof e.buttons === 'number' ? e.buttons : 0;
    const down = next & ~mask;
    const up = mask & ~next;
    mask = next;
    if (up & BTN_LEFT) fireHeld = false;
    if (up & BTN_MIDDLE) specialHeld = false;
    if (!locked) {
      fireHeld = false;
      specialHeld = false;
      if ((down & BTN_LEFT) && fromCanvas && fine && mode !== 'free' && mode !== 'satellite') {
        lockWanted = true;
        requestLockNow();
      }
      return;
    }
    if (down & BTN_LEFT) {
      if (!(onPrimary && onPrimary())) fireHeld = true;
    }
    if (down & BTN_RIGHT) weaponSteps += 1;
    if (down & BTN_MIDDLE) specialHeld = true;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 1) e.preventDefault();
    syncButtons(e, true);
  });
  window.addEventListener('pointerup', (e) => syncButtons(e, false));
  window.addEventListener('pointercancel', clearButtons);
  window.addEventListener('pointermove', (e) => {
    syncButtons(e, false);
    if (mode === 'satellite') {
      satPointer(e);
      return;
    }
    if (!locked) return;
    const dx = e.movementX || 0;
    const dy = e.movementY || 0;
    mouseDX += dx;
    mouseDY += dy;
    aimPitch = clamp(aimPitch - dy * PITCH_PER_PX, aimMin, aimMax);
  });
  // Middle-click autoscroll starts on mousedown; keep it off the canvas.
  canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
  canvas.addEventListener('pointerleave', () => { cursor = null; });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!e.deltaY) return;
    if (mode === 'satellite') {
      satZoom(e.deltaY < 0 ? 1 : -1, SAT_WHEEL_DT);
      return;
    }
    const now = performance.now();
    if (now - lastWheel < WHEEL_STEP_MS) return;
    lastWheel = now;
    weaponSteps += e.deltaY > 0 ? 1 : -1;
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function consumePress(code) {
    if (!pressed.has(code)) return false;
    pressed.delete(code);
    return true;
  }

  function consumeSlot() {
    for (const code of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5']) {
      if (consumePress(code)) return Number(code.slice(5)) - 1;
    }
    return -1;
  }

  /** Queued wheel / right-click weapon steps since the last call (+ = next). */
  function consumeWeaponSteps() {
    const n = weaponSteps;
    weaponSteps = 0;
    return n;
  }

  function flushPresses() {
    pressed.clear();
  }

  /** Drive input for this frame: keys plus the mouse's motion since the
   * last read (the game's analog steer / pitch axes). Nothing here reads
   * the hull, so no input arises without the player. */
  function readInput(archetype, body) {
    const idle = { fwd: 0, strafe: 0, turn: 0, pitch: 0, jump: false, fire: false, special: false };
    const now = performance.now();
    const dt = lastRead ? Math.max(MIN_READ_DT, Math.min(0.1, (now - lastRead) / 1000)) : 0;
    lastRead = now;
    const dx = mouseDX;
    const dy = mouseDY;
    mouseDX = 0;
    mouseDY = 0;
    if (!fine || mode === 'satellite') return idle;
    const hover = archetype === 'hover' || archetype === 'morph';
    const fwd = (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0);
    const ad = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
    let turn = hover ? 0 : -ad;
    let pitch = 0;
    if (locked && dt > 0) {
      // Mouse right turns right; positive yaw is a left turn.
      if (turn === 0) turn = clamp(-dx / dt / STEER_FULL_PX_S, -1, 1);
      if (hover) pitch = clamp(-dy / dt / PITCH_FULL_PX_S, -1, 1);
    }
    return {
      fwd,
      strafe: hover ? ad : 0,
      turn,
      pitch,
      jump: held.has('KeyE'),
      fire: fireHeld && locked,
      special: specialHeld && locked,
    };
  }

  /** `-` / `=` zoom the view FOV (engine E2a); Insert resets. */
  function readZoom(dt) {
    const dir = (held.has('Equal') || held.has('NumpadAdd') ? 1 : 0)
      - (held.has('Minus') || held.has('NumpadSubtract') ? 1 : 0);
    if (dir > 0) fov = Math.max(ZOOM_MIN_FOV, fov - fov * dt);
    else if (dir < 0) fov = Math.min(baseFov, fov * (1 + dt));
    if (Math.abs(camera.fov - fov) > 1e-4) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  /** Held view keys: arrows orbit the chase camera, PageUp/Down distance, Home recentres. */
  function readViewKeys(dt) {
    if (mode !== 'chase') return;
    const yawDir = (held.has('ArrowLeft') ? 1 : 0) - (held.has('ArrowRight') ? 1 : 0);
    const pitchDir = (held.has('ArrowUp') ? 1 : 0) - (held.has('ArrowDown') ? 1 : 0);
    if (yawDir) orbitYaw += yawDir * ORBIT_KEY_YAW_RATE * dt;
    if (pitchDir) orbitPitch = clamp(orbitPitch + pitchDir * ORBIT_KEY_PITCH_RATE * dt, ORBIT_PITCH_MIN, ORBIT_PITCH_MAX);
    const zoom = (held.has('PageDown') ? 1 : 0) - (held.has('PageUp') ? 1 : 0);
    if (zoom) dist = clamp(dist * Math.pow(CHASE_ZOOM_RATE, zoom * dt), CHASE_DIST_MIN, CHASE_DIST_MAX);
  }

  /** Insert (zoom_factor_reset): the view FOV back to the user's FOV, or
   * the satellite zoom and distance back to the ODF's initial values. */
  function resetZoom() {
    if (sat) {
      sat.zoomT = clamp(sat.spec.viewZoom, sat.spec.minZoom, sat.spec.maxZoom);
      sat.distT = clamp(sat.spec.viewDist, sat.spec.minDist, sat.spec.maxDist);
      return;
    }
    fov = baseFov;
  }

  /** Home: put the chase camera back behind the hull. */
  function recentreView() {
    orbitYaw = 0;
    orbitPitch = ORBIT_PITCH_HOME;
    if (sat) {
      sat.pitchT = clamp(sat.spec.viewPitch, sat.spec.minPitch, sat.spec.maxPitch);
      sat.yawT = clamp(sat.spec.viewYaw, sat.spec.minYaw, sat.spec.maxYaw);
    }
  }

  function groundAt(x, sceneZ, refY) {
    const g = world.probe(x, -sceneZ, refY);
    return g.inBounds ? g.height : -Infinity;
  }

  /** First hit along a scene-space ray: a unit (bounding sphere) or the
   * terrain, inside `maxDist`. `list` is the live units; `skip` is left out. */
  function castLine(origin, dir, maxDist, list, skip) {
    let best = maxDist;
    let unit = null;
    const c = new THREE.Vector3();
    (list || []).forEach((u) => {
      if (!u || !u.alive || u === skip || !u.ship || !u.ship.rig) return;
      u.ship.rig.getWorldPosition(c);
      c.y += Math.min(2.5, (u.ship.radius || 2) * 0.35);
      const r = Math.max(1.2, (u.ship.radius || 3) * 0.55);
      const toC = c.sub(origin);
      const along = toC.dot(dir);
      if (along <= 0 || along - r > best) return;
      const d2 = toC.lengthSq() - along * along;
      if (d2 > r * r) return;
      const t = along - Math.sqrt(r * r - d2);
      if (t > 0 && t < best) {
        best = t;
        unit = u;
      }
    });
    ray.set(origin, dir);
    ray.far = best;
    const hits = ray.intersectObject(world.mesh, false);
    ray.far = Infinity;
    if (hits.length && hits[0].distance < best) {
      return { point: hits[0].point.clone(), unit: null, distance: hits[0].distance, terrain: true };
    }
    return {
      point: origin.clone().addScaledVector(dir, best),
      unit,
      distance: best,
      terrain: false,
    };
  }

  /** Where the reticle centre points: the first unit or terrain hit along
   * the camera's centre ray, else a point far down it. */
  function aimPoint(ship, list, maxDist) {
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    const origin = ray.ray.origin.clone();
    const dir = ray.ray.direction.clone();
    const skip = (list || []).find((u) => u && u.ship === ship) || null;
    return castLine(origin, dir, maxDist || 600, list, skip).point;
  }

  /** The centre ray itself (scene space). */
  function aimRay(outOrigin, outDir) {
    ray.setFromCamera(new THREE.Vector2(0, 0), camera);
    outOrigin.copy(ray.ray.origin);
    outDir.copy(ray.ray.direction);
  }

  /** First person hides the hull from the view camera. With shadows on, the
   * hull stays in the shadow maps so the ship still shades the ground. */
  let hullState = '';
  function showHull(ship, firstPerson) {
    if (!ship || !ship.body) return;
    const key = ship.body.uuid + (firstPerson ? ':1' : ':0');
    if (key === hullState) return;
    hullState = key;
    if (firstPerson && world.shadows) {
      world.shadows.setCasterOnly(ship.body, true);
      return;
    }
    if (world.shadows) world.shadows.setCasterOnly(ship.body, false);
    ship.body.visible = !firstPerson;
  }

  /** Load the driven hull's baked cockpit (ODF cockpitName) when it changes. */
  function syncCockpit(ship) {
    const stem = ship && ship.entry && ship.entry.stem ? String(ship.entry.stem).toLowerCase() : '';
    if (!cockpitIdx || stem === cockpitStem) return;
    cockpitStem = stem;
    if (cockpitRoot) {
      camera.remove(cockpitRoot);
      cockpitRoot = null;
    }
    const info = cockpitInfo(cockpitIdx, stem);
    cockpitAvailable = !!info;
    if (!info) return;
    loadCockpitModel(info).then((root) => {
      if (!root || cockpitStem !== stem) return;
      cockpitRoot = root;
      camera.add(root);
      if (!camera.parent) world.scene.add(camera);
      root.visible = mode === 'cockpit' && cockpitOn;
    });
  }

  function updateFirstPerson(ship, pos, nose) {
    const pitchRad = aimPitch * DEG;
    const eye = ship.eyepointWorld(new THREE.Vector3()) || pos.clone().add(new THREE.Vector3(0, 1.6, 0));
    const look = eye.clone().addScaledVector(nose, FIRST_LOOK);
    look.y += Math.tan(pitchRad) * FIRST_LOOK;
    camera.position.copy(eye);
    camera.up.copy(UP);
    camera.lookAt(look);
    // The hull leaves the view but keeps casting, the way the game draws
    // your own shadow in first person. Without shadows it is just hidden.
    showHull(ship, true);
  }

  /** Rigid chase camera in the view frame: camera, pivot and look point
   * share one vertical plane, so the hull stays on the screen's vertical
   * centre line through any turn. */
  function updateChase(dt, pos, nose) {
    const hullYaw = Math.atan2(nose.x, nose.z);
    if (frameYaw == null) frameYaw = hullYaw;
    frameYaw = wrapAngle(frameYaw + wrapAngle(hullYaw - frameYaw) * (1 - Math.exp(-CHASE_YAW_RATE * dt)));
    const yaw = frameYaw + orbitYaw;
    const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const pitchRad = aimPitch * DEG;
    const elev = clamp(orbitPitch - pitchRad * CHASE_AIM_TILT, -0.25, 1.35);
    const pivot = pos.clone().addScaledVector(UP, CHASE_LIFT);
    const offset = f.clone().multiplyScalar(-Math.cos(elev) * dist).addScaledVector(UP, Math.sin(elev) * dist);
    // Pull in toward the pivot where the terrain cuts the pivot-to-camera
    // line, so a hill brings the camera closer instead of under the ground.
    let keep = 1;
    const p = new THREE.Vector3();
    for (let i = 1; i <= CLAMP_SAMPLES; i++) {
      const t = i / CLAMP_SAMPLES;
      p.copy(pivot).addScaledVector(offset, t);
      if (p.y < groundAt(p.x, p.z, p.y) + CAM_GROUND_CLEAR) {
        keep = Math.max(0.12, (i - 1) / CLAMP_SAMPLES);
        break;
      }
    }
    camera.position.copy(pivot).addScaledVector(offset, keep);
    const floor = groundAt(camera.position.x, camera.position.z, camera.position.y) + CAM_GROUND_CLEAR;
    if (camera.position.y < floor) camera.position.y = floor;
    const look = pivot.clone().addScaledVector(f, CHASE_LOOK_AHEAD);
    look.y += Math.tan(pitchRad) * CHASE_LOOK_AHEAD;
    camera.up.copy(UP);
    camera.lookAt(look);
  }

  // ---- satellite ---------------------------------------------------------
  /** Enter the satellite view of a CommBunkerClass building. `section` is
   * its CommBunkerClass block; `focus` is the scene-space start point. */
  function enterSatellite(section, focus) {
    if (mode === 'satellite') return;
    const spec = satelliteSpec(section);
    prevMode = mode;
    saved.near = camera.near;
    saved.far = camera.far;
    saved.fog = world.scene.fog;
    const pitch = clamp(spec.viewPitch, spec.minPitch, spec.maxPitch);
    const yaw = clamp(spec.viewYaw, spec.minYaw, spec.maxYaw);
    const d = clamp(spec.viewDist, spec.minDist, spec.maxDist);
    const z = clamp(spec.viewZoom, spec.minZoom, spec.maxZoom);
    sat = {
      spec,
      focus: focus.clone(),
      pitch, pitchT: pitch,
      yaw, yawT: yaw,
      dist: d, distT: d,
      zoom: z, zoomT: z,
    };
    camera.near = spec.nearPlane;
    camera.far = spec.farPlane;
    if (spec.disableFog) world.scene.fog = null;
    camera.updateProjectionMatrix();
    mode = 'satellite';
    clearButtons();
    if (locked) document.exitPointerLock();
    if (cockpitRoot) cockpitRoot.visible = false;
    if (onViewChange) onViewChange(mode);
  }

  function exitSatellite() {
    if (mode !== 'satellite') return;
    sat = null;
    camera.near = saved.near;
    camera.far = saved.far;
    world.scene.fog = saved.fog;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    mode = prevMode === 'satellite' ? 'chase' : prevMode;
    hullState = '';
    if (onViewChange) onViewChange(mode);
  }

  function satZoom(dir, dt) {
    if (!sat || !dir) return;
    const s = sat.spec;
    const k = 1 + dir * SAT_ZOOM_RATE * dt;
    if (s.minZoom !== s.maxZoom) sat.zoomT = clamp(sat.zoomT * k, s.minZoom, s.maxZoom);
    else sat.distT = clamp(sat.distT / k, s.minDist, s.maxDist);
  }

  /** Pan speed is dist / zoom m/s (engine 0x0052ED07). */
  function satPan(rightAmt, fwdAmt) {
    const yaw = sat.yaw;
    const fx = Math.sin(yaw);
    const fz = -Math.cos(yaw);
    // Screen right is the forward direction turned a quarter clockwise.
    sat.focus.x += fx * fwdAmt + (-fz) * rightAmt;
    sat.focus.z += fz * fwdAmt + fx * rightAmt;
  }

  function satPointer(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    cursor = (x >= 0 && y >= 0 && x <= rect.width && y <= rect.height) ? { x, y, w: rect.width, h: rect.height } : null;
    if (!sat || !(mask & BTN_LEFT) || e.target !== canvas) return;
    // Drag pans the ground under the cursor (renderer choice: the game's
    // analog pan is delta/32768 of the edge speed, a joystick scale).
    const span = 2 * sat.dist * Math.tan((camera.fov * DEG) / 2);
    const perPx = span / Math.max(1, rect.height);
    satPan(-(e.movementX || 0) * perPx, (e.movementY || 0) * perPx);
  }

  function updateSatellite(dt) {
    const s = sat.spec;
    const pitchDir = (held.has('ArrowDown') ? 1 : 0) - (held.has('ArrowUp') ? 1 : 0);
    const yawDir = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0);
    if (pitchDir) sat.pitchT = clamp(sat.pitchT + pitchDir * SAT_PITCH_RATE * dt, s.minPitch, s.maxPitch);
    if (yawDir) sat.yawT = clamp(sat.yawT + yawDir * SAT_YAW_RATE * dt, s.minYaw, s.maxYaw);
    const zoomDir = (held.has('Equal') || held.has('NumpadAdd') ? 1 : 0)
      - (held.has('Minus') || held.has('NumpadSubtract') ? 1 : 0);
    satZoom(zoomDir, dt);
    // Every current value eases to its target at 5/s; outside 0..1 it snaps.
    const k = SAT_EASE * dt;
    const ease = (cur, tgt) => (k < 0 || k > 1 ? tgt : cur + (tgt - cur) * k);
    sat.pitch = ease(sat.pitch, sat.pitchT);
    sat.yaw = ease(sat.yaw, sat.yawT);
    sat.dist = ease(sat.dist, sat.distT);
    sat.zoom = ease(sat.zoom, sat.zoomT);
    // Edge scroll at full speed (engine); WASD stand in for it (renderer choice).
    const speed = (sat.dist / Math.max(1e-3, sat.zoom)) * dt;
    let px = (held.has('KeyD') ? 1 : 0) - (held.has('KeyA') ? 1 : 0);
    let pz = (held.has('KeyW') ? 1 : 0) - (held.has('KeyS') ? 1 : 0);
    if (cursor) {
      if (cursor.x <= SAT_EDGE_PX) px = -1;
      else if (cursor.x >= cursor.w - SAT_EDGE_PX) px = 1;
      if (cursor.y <= SAT_EDGE_PX) pz = 1;
      else if (cursor.y >= cursor.h - SAT_EDGE_PX) pz = -1;
    }
    if (px || pz) satPan(px * speed, pz * speed);
    const gy = groundAt(sat.focus.x, sat.focus.z, 0);
    sat.focus.y = Number.isFinite(gy) ? gy : sat.focus.y;
    // Zoom divides the FOV (engine 0x0052EC73); pitch is below the horizon,
    // yaw 0 faces north (raw +Z, scene -Z).
    const wantFov = baseFov / Math.max(1e-3, sat.zoom);
    if (Math.abs(camera.fov - wantFov) > 1e-4) {
      camera.fov = wantFov;
      camera.updateProjectionMatrix();
    }
    const fx = Math.sin(sat.yaw);
    const fz = -Math.cos(sat.yaw);
    const h = Math.cos(sat.pitch) * sat.dist;
    camera.position.set(sat.focus.x - fx * h, sat.focus.y + Math.sin(sat.pitch) * sat.dist, sat.focus.z - fz * h);
    // Straight down needs an up vector that is not vertical.
    camera.up.set(fx, 0, fz).multiplyScalar(Math.max(0, 1 - Math.cos(sat.pitch) * 4)).add(UP).normalize();
    camera.lookAt(sat.focus);
  }

  // ---- per frame ---------------------------------------------------------
  function update(dt, ship) {
    if (mode === 'satellite') {
      if (sat) updateSatellite(dt);
      if (ship) showHull(ship, false);
      return;
    }
    if (!ship) return;
    readViewKeys(dt);
    readZoom(dt);
    syncCockpit(ship);
    if (cockpitRoot) cockpitRoot.visible = mode === 'cockpit' && cockpitOn;
    const pos = ship.rig.getWorldPosition(new THREE.Vector3());
    // The view follows the hull's heading, not its nose: a hull pitched
    // or rolled in the air (Like12 hover) leaves the camera level.
    const nose = ship.headingWorld ? ship.headingWorld(new THREE.Vector3()) : ship.noseWorld(new THREE.Vector3());
    if (mode === 'free') {
      controls.enabled = true;
      controls.target.lerp(pos, 1 - Math.exp(-3 * dt));
      controls.update();
      showHull(ship, false);
      frameYaw = null;
      return;
    }
    controls.enabled = false;
    if (mode === 'cockpit' || mode === 'forward') {
      updateFirstPerson(ship, pos, nose);
      frameYaw = null;
      return;
    }
    showHull(ship, false);
    updateChase(dt, pos, nose);
  }

  function setMode(next) {
    if (next === mode || next === 'satellite') return mode;
    if (mode === 'satellite') exitSatellite();
    mode = next;
    hullState = '';
    if (mode === 'free' && locked) document.exitPointerLock();
    if (onViewChange) onViewChange(mode);
    return mode;
  }

  /** Shift+F-key view selection (bzgame_keys.cfg). Returns the action taken. */
  function consumeViewKeys() {
    for (const key of Object.keys(SHIFT_VIEWS)) {
      if (consumePress('Shift+' + key)) return { view: SHIFT_VIEWS[key] };
    }
    if (consumePress('Shift+F4')) {
      cockpitOn = !cockpitOn;
      writeFlag(COCKPIT_KEY, cockpitOn);
      return { cockpit: cockpitOn };
    }
    if (consumePress('Shift+F5')) return { hud: true };
    if (consumePress('Shift+F10')) return { satellite: true };
    return null;
  }

  return {
    camera,
    controls,
    get fine() { return fine; },
    get mode() { return mode; },
    get firstPerson() { return mode === 'cockpit' || mode === 'forward'; },
    get locked() { return locked; },
    get aimPitch() { return aimPitch; },
    /** The driven ship's aim window ({ pitchMin, pitchMax } deg); null
     * restores the fallback. */
    setAimPitchLimits(lim) {
      const lo = lim && Number.isFinite(lim.pitchMin) ? lim.pitchMin : AIM_PITCH_MIN;
      const hi = lim && Number.isFinite(lim.pitchMax) ? lim.pitchMax : AIM_PITCH_MAX;
      if (lo === aimMin && hi === aimMax) return;
      aimMin = lo;
      aimMax = hi;
      aimPitch = clamp(aimPitch, aimMin, aimMax);
    },
    get cockpitOn() { return cockpitOn; },
    get cockpitAvailable() { return cockpitAvailable; },
    get satellite() { return sat ? { focus: sat.focus.clone(), spec: sat.spec, pitch: sat.pitch, yaw: sat.yaw, dist: sat.dist, zoom: sat.zoom } : null; },
    setCockpit(on) {
      cockpitOn = !!on;
      writeFlag(COCKPIT_KEY, cockpitOn);
    },
    setMode,
    enterSatellite,
    exitSatellite,
    satelliteFocus(point) { if (sat && point) sat.focus.copy(point); },
    readInput,
    recentreView,
    resetZoom,
    aimPoint,
    aimRay,
    castLine,
    consumeSlot,
    consumePress,
    consumeViewKeys,
    consumeWeaponSteps,
    flushPresses,
    update,
    releaseLock() {
      lockWanted = false;
      if (locked) document.exitPointerLock();
    },
    requestLock() {
      if (!fine || locked || mode === 'free' || mode === 'satellite') return;
      lockWanted = true;
      requestLockNow();
    },
    get lockWanted() { return lockWanted; },
    get heldKeys() { return [...held]; },
    get buttons() { return mask; },
    onLockChange(fn) { onLock = fn; },
    onPrimary(fn) { onPrimary = fn; },
    onViewChange(fn) { onViewChange = fn; },
    resize(w, h) {
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    },
  };
}
