/* Turret / head aim, shared by the models viewer (/models/), the Weapons Lab
 * shooting range and the Game Explorer.
 *
 * Joints (models index `parts`, scripts/object-render/convert_msh.py):
 * turretNodes = the yaw joint (the ODF's turretName1), pitchNodes = every
 * later turretName (the engine builds a pitch controller from index 1 on:
 * 0x48dd99 / 0x3ce38f), head = a walker's headpiece (one node, both axes).
 *
 * Composition: the engine's joint controller rotates in the joint's OWN frame
 * on top of a stored joint matrix (0x5365da builds the rotation, 0x5365eb
 * multiplies it onto the matrix kept at +0x20, the result is the joint's
 * local matrix at +0x50). The stored matrix here is the joint's pose for this
 * frame: the bind pose, or whatever the deploy / bank clips put there. So the
 * deployed ISDF Turret aims about a level head instead of its folded bind
 * pose (turret_y is +90 deg about X folded, 0 deg deployed). Taking the
 * animated pose as the base is inferred from the game, where the deployed
 * Turret aims level; the composition order is the engine's.
 *
 * The aim never writes the joint itself. three's AnimationMixer writes a
 * property only when its own output changes (PropertyMixer.apply), so a clip
 * holding its last frame stops writing and anything else that touched the
 * joint wins: resetting it to bind each frame tipped the deployed Turret's
 * head straight up and snapped the Guardian's guns back to 45 deg. Instead
 * bindAimJoints puts a wrapper node W (`<joint>__aim`) between each joint J
 * and its parent, and applyAim sets W = J * R * J^-1 from J's current
 * (mixer-owned) matrix, so the parent sees J * R: the turn in the joint's own
 * frame on its animated pose. Call applyAim every frame after mixer.update.
 *
 * Positive pitch raises the muzzle (local -Z); angles are degrees.
 */
import * as THREE from 'three';

const DEG = Math.PI / 180;
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();

export {
  AIM_FALLBACK, aimLimitsFrom, aimLimitsFromParts, aimWindows,
} from './aim-limits.js';

const _m = new THREE.Matrix4();
const _mi = new THREE.Matrix4();
const _mr = new THREE.Matrix4();

/* Insert the aim wrapper above `n` (idempotent). */
function wrap(n) {
  const old = n.userData._aimWrap;
  if (old && n.parent === old) return old;
  const w = new THREE.Object3D();
  w.name = `${n.name}__aim`;
  w.matrixAutoUpdate = false;
  w.userData._aimJoint = n;
  const parent = n.parent;
  if (parent) {
    const i = parent.children.indexOf(n);
    parent.add(w);
    // Keep the joint's slot in the child list (traversal order).
    parent.children.splice(parent.children.indexOf(w), 1);
    parent.children.splice(i, 0, w);
  }
  w.add(n);
  n.userData._aimWrap = w;
  return w;
}

/**
 * Bind the aim joints named in a `parts` block. `find(name)` resolves a node
 * (case-insensitive). Each joint gets its aim wrapper. Returns
 * { yawNodes, pitchNodes, head, all }.
 */
export function bindAimJoints(parts, find) {
  const yawNodes = [];
  const pitchNodes = [];
  let head = null;
  const seen = new Set();
  const take = (nm) => {
    const n = find(nm);
    if (!n || seen.has(n) || /__aim$/.test(n.name)) return null;
    seen.add(n);
    wrap(n);
    return n;
  };
  if (parts) {
    for (const nm of parts.turretNodes || []) { const n = take(nm); if (n) yawNodes.push(n); }
    for (const nm of parts.pitchNodes || []) { const n = take(nm); if (n) pitchNodes.push(n); }
    if (parts.head && parts.head.node) head = take(parts.head.node);
  }
  const all = yawNodes.concat(pitchNodes, head ? [head] : []);
  return { yawNodes, pitchNodes, head, all };
}

function setWrap(n, rot) {
  const w = n.userData._aimWrap;
  if (!w) return;
  n.updateMatrix();
  _m.copy(n.matrix);
  _mi.copy(_m).invert();
  _mr.makeRotationFromQuaternion(rot);
  w.matrix.copy(_m).multiply(_mr).multiply(_mi);
  w.matrixWorldNeedsUpdate = true;
}

/** Joint x Ry(yaw) on the yaw joint, joint x Rx(pitch) on each pitch joint,
 * joint x Ry x Rx on a walker head, each on the joint's current pose. */
export function applyAim(joints, yawDeg, pitchDeg) {
  _q.setFromAxisAngle(AXIS_Y, (yawDeg || 0) * DEG);
  for (const n of joints.yawNodes) setWrap(n, _q);
  _q2.setFromAxisAngle(AXIS_X, (pitchDeg || 0) * DEG);
  for (const n of joints.pitchNodes) setWrap(n, _q2);
  if (joints.head) setWrap(joints.head, _q3.copy(_q).multiply(_q2));
}

/** Aim back to zero (wrappers to identity); the joints keep their pose. */
export function releaseAimJoints(joints) {
  if (!joints) return;
  for (const n of joints.all) {
    const w = n.userData._aimWrap;
    if (w) { w.matrix.identity(); w.matrixWorldNeedsUpdate = true; }
  }
}

function wrapDeg(a) {
  let x = a % 360;
  if (x > 180) x -= 360;
  if (x < -180) x += 360;
  return x;
}

export function clampYaw(deg, win) {
  const v = Number(deg) || 0;
  if (win.yaw.wrap) return wrapDeg(v);
  return Math.min(win.yaw.max, Math.max(win.yaw.min, v));
}

export function clampPitch(deg, win) {
  const v = Number(deg) || 0;
  return Math.min(win.pitch.max, Math.max(win.pitch.min, v));
}

/**
 * Yaw (deg, unclamped) that points the yaw joint's forward (local -Z, on its
 * current animated pose) at a world point, about the base-rotated local Y, in the
 * joint's parent space. Null when the point sits on the axis.
 */
export function solveYaw(yawNode, point) {
  const w = yawNode.userData._aimWrap;
  const parent = w ? w.parent : yawNode.parent;
  const base = yawNode.quaternion;   // the joint's current (animated) pose
  const pivotW = yawNode.getWorldPosition(new THREE.Vector3());
  const yawAxis = AXIS_Y.clone().applyQuaternion(base).normalize();
  const fwd0 = new THREE.Vector3(0, 0, -1).applyQuaternion(base).normalize();
  const tgt = parent ? parent.worldToLocal(point.clone()) : point.clone();
  const piv = parent ? parent.worldToLocal(pivotW.clone()) : pivotW.clone();
  const dir = tgt.sub(piv);
  dir.addScaledVector(yawAxis, -dir.dot(yawAxis));
  fwd0.addScaledVector(yawAxis, -fwd0.dot(yawAxis));
  if (dir.lengthSq() < 1e-8 || fwd0.lengthSq() < 1e-8) return null;
  dir.normalize();
  fwd0.normalize();
  const s = new THREE.Vector3().crossVectors(fwd0, dir).dot(yawAxis);
  const c = fwd0.dot(dir);
  return Math.atan2(s, c) / DEG;
}

/** Elevation (deg, unclamped) from a joint's world position to a point. */
export function solvePitch(node, point) {
  const pivotW = node.getWorldPosition(new THREE.Vector3());
  const d = point.clone().sub(pivotW);
  return Math.atan2(d.y, Math.max(1e-3, Math.hypot(d.x, d.z))) / DEG;
}
