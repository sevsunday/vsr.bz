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
 * Frame order for a consumer with an AnimationMixer:
 *   resetJoints(joints)   // back to bind, so an un-animated joint has a clean base
 *   mixer.update(dt)
 *   captureBase(joints)   // this frame's pose = the aim base
 *   applyAim(joints, yawDeg, pitchDeg)   // base x Ry, base x Rx, head base x Ry x Rx
 * applyAim may run any number of times between frames (sliders, pointer).
 *
 * Positive pitch raises the muzzle (local -Z); angles are degrees.
 */
import * as THREE from 'three';

const DEG = Math.PI / 180;
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

export {
  AIM_FALLBACK, aimLimitsFrom, aimLimitsFromParts, aimWindows,
} from './aim-limits.js';

/**
 * Bind the aim joints named in a `parts` block. `find(name)` resolves a node
 * (case-insensitive). Returns { yawNodes, pitchNodes, head, all }.
 */
export function bindAimJoints(parts, find) {
  const yawNodes = [];
  const pitchNodes = [];
  let head = null;
  const seen = new Set();
  const take = (nm, list) => {
    const n = find(nm);
    if (!n || seen.has(n)) return;
    seen.add(n);
    n.userData._bindQuat = n.quaternion.clone();
    n.userData._baseQuat = n.quaternion.clone();
    list.push(n);
  };
  if (parts) {
    for (const nm of parts.turretNodes || []) take(nm, yawNodes);
    for (const nm of parts.pitchNodes || []) take(nm, pitchNodes);
    if (parts.head && parts.head.node) {
      const n = find(parts.head.node);
      if (n && !seen.has(n)) {
        n.userData._bindQuat = n.quaternion.clone();
        n.userData._baseQuat = n.quaternion.clone();
        head = n;
      }
    }
  }
  const all = yawNodes.concat(pitchNodes, head ? [head] : []);
  return { yawNodes, pitchNodes, head, all };
}

/** Put every aim joint back on its bind rotation (before mixer.update). */
export function resetJoints(joints) {
  for (const n of joints.all) {
    if (n.userData._bindQuat) n.quaternion.copy(n.userData._bindQuat);
  }
}

/** Take each joint's current rotation as this frame's aim base. */
export function captureBase(joints) {
  for (const n of joints.all) {
    if (!n.userData._baseQuat) n.userData._baseQuat = new THREE.Quaternion();
    n.userData._baseQuat.copy(n.quaternion);
  }
}

/** base x Ry(yaw) on the yaw joint, base x Rx(pitch) on each pitch joint,
 * base x Ry x Rx on a walker head. */
export function applyAim(joints, yawDeg, pitchDeg) {
  _q.setFromAxisAngle(AXIS_Y, (yawDeg || 0) * DEG);
  for (const n of joints.yawNodes) {
    if (n.userData._baseQuat) n.quaternion.copy(n.userData._baseQuat).multiply(_q);
  }
  _q2.setFromAxisAngle(AXIS_X, (pitchDeg || 0) * DEG);
  for (const n of joints.pitchNodes) {
    if (n.userData._baseQuat) n.quaternion.copy(n.userData._baseQuat).multiply(_q2);
  }
  const h = joints.head;
  if (h && h.userData._baseQuat) h.quaternion.copy(h.userData._baseQuat).multiply(_q).multiply(_q2);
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
 * Yaw (deg, unclamped) that points the yaw joint's rest forward (local -Z,
 * on its base pose) at a world point, about the base-rotated local Y, in the
 * joint's parent space. Null when the point sits on the axis.
 */
export function solveYaw(yawNode, point) {
  const parent = yawNode.parent;
  const base = yawNode.userData._baseQuat || yawNode.quaternion;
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
