/* Placed and driven units. Hull health, armor and the death explosion come
 * from the ODF. Gun towers slew toward the player at omegaTurret with an
 * alphaTurret ramp inside yawMin/yawMax and fire once the error is small.
 * Unit-vs-unit contact separates the spheres and applies the guide's
 * collision formula on the relative velocity vector.
 */

import { ShipController } from './ship-controller.js';
import {
  profileFrom, createBody, stepBody, collisionDamage, kickBody, contactImpulse, STEP_SEC,
} from './physics.js';
import { deathExplosionStem } from '../fx/weapon-profile.js';
import { normOdf, stemOf, unitNameOf, chainTerminal, numOf, odfEntry } from './catalog.js';
import { slewSpecFrom, slewStep } from './turret.js';
import { aimLimitsFrom } from '../fx/aim-limits.js';

export const TEAM_HEX = { 1: '#3d7ec9', 2: '#c4473a' };
// _map-analysis/render/js/replay-structures.js STRUCTURE_GROUND_LIFT.
export const SEAT_LIFT = 0.35;

/**
 * Flatten a seated building's terrain patch into the ground under it (the
 * rig must already stand at its x, z and yaw). Returns the pad height, or
 * null when the model is not seated on a patch.
 */
export function seatPad(world, ship, model, data, groundY) {
  if (!model || !model.terrainPatch || !ship || !ship.body || !ship.body.userData.seatBase || !world.stampPad) return null;
  world.worldGroup.updateMatrixWorld(true);
  const toRaw = world.worldGroup.matrixWorld.clone().invert().multiply(ship.body.matrixWorld);
  const go = (data && data.GameObjectClass) || {};
  world.stampPad(model.terrainPatch, toRaw, groundY, numOf(go, 'TerrainBlendRadius', 3));
  return groundY;
}
const PILOT = { i: 'isuser_m', e: 'esuser_m', f: 'fsuser_m' };
const TURRET_FIRE_ERR = 0.06;     // rad: fire once the barrel is this close to the target bearing
const COLLISION_MIN_REL = 2.0;    // m/s: softer contacts just separate
// The guide formula (DAMAGE_SCALE x massDifference x relativeVelocity - 10)
// one-shots a Tank that taps a Gun Tower at 24 m/s, which the game does not
// do, so one contact is capped at this share of the victim's hull until the
// engine's own collision path is read. Tunable.
const COLLISION_MAX_FRAC = 0.3;
const IDLE_INPUT = Object.freeze({ fwd: 0, strafe: 0, turn: 0, pitch: 0, jump: false });
const CONTACT_FRAC_VEHICLE = 0.45;   // of the mesh bounding radius; hulls are rounder than their box
const CONTACT_FRAC_BUILDING = 0.3;
const WRECK_SEC = 6;
// CraftClass collideTerrainSound (guide default collide03.wav) on a wall
// contact. The impact threshold and repeat gap are calibrated.
const COLLIDE_SOUND_DEFAULT = 'collide03';
const COLLIDE_MIN_MS = 3;
const COLLIDE_GAP_SEC = 0.4;
const NO_SNIPE_TERMINALS = new Set(['assaulttank', 'assaulthover', 'sav', 'turret', 'walker', 'iv_walker', 'fv_walker']);

function factionOf(odf) {
  const c = stemOf(odf).charAt(0);
  return PILOT[c] ? c : 'i';
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function createUnits(world, catalog, loadout) {
  const list = [];
  // living() is read several times a frame: one array, rebuilt only when
  // the list changes or a member has died since.
  let livingCache = [];
  let livingDirty = true;
  let seq = 1;
  let playerId = null;
  let onEject = null;
  let playFx = null;
  let onDeath = null;
  let onTerrainHit = null;

  function get(id) {
    return list.find((u) => u.id === id) || null;
  }

  async function spawn(opts) {
    const odf = normOdf(opts.odf);
    const found = odfEntry(catalog.db, odf);
    const model = opts.model || catalog.modelFor(odf);
    if (!found || !model) return null;
    const data = found.data;
    const go = data.GameObjectClass || {};
    const terminal = chainTerminal(found);
    const ship = new ShipController();
    // Buildings sit on model y = 0 like the game's (their terrain patch is
    // the ground they stand on), not lifted by their lowest vertex.
    const isBuilding = found.bucket === 'Building';
    await ship.load(model, TEAM_HEX[opts.team] || TEAM_HEX[1], { seat: isBuilding });
    // The unit's own ODF aim limits (a VSR variant differs from the mesh's
    // primary ODF: ivturr_vsr aims -57..+86 deg, ivturr +-57).
    ship.setAimLimits(aimLimitsFrom(data));
    if (world.shadows) world.shadows.prepare(ship.rig);
    world.worldGroup.add(ship.rig);
    const g = world.probe(opts.x, opts.z, 0);
    const role = terminal === 'turret' ? 'turret'
      : terminal === 'person' ? 'pilot'
        : found.bucket === 'Building' ? 'building'
          : found.bucket === 'Powerup' ? 'powerup'
            : 'vehicle';
    const profile = profileFrom(model.drive, data, { deployed: !!opts.deployed });
    if (role === 'turret' || role === 'building' || role === 'powerup') profile.archetype = 'static';
    // PowerUpClass FLOAT_HEIGHT (guide 5532, default 1.0): a pod rides that
    // high over the ground.
    const floatHeight = role === 'powerup' ? numOf(data.PowerUpClass || {}, 'FLOAT_HEIGHT', 1.0) : 0;
    const body = createBody(opts.x, opts.z, opts.yaw || 0);
    body.y = g.height + (profile.setAltitude || 0) + floatHeight;
    // A unit built on a pad (hp_vehicle above the terrain) starts there.
    if (opts.y != null) body.y = Math.max(body.y, opts.y);
    ship.applyBody(body);
    // A seated building flattens its patch into the terrain at the ground
    // height under its centre, and stands STRUCTURE_GROUND_LIFT above it
    // (the replay's rule: the floor is coplanar with the pad and would
    // z-fight; renderer choice).
    const padY = isBuilding ? seatPad(world, ship, model, data, g.height) : null;
    if (padY != null) {
      body.y = padY + SEAT_LIFT;
      ship.applyBody(body);
    }
    const turret = data.TurretCraftClass || {};
    const canSnipe = go.canSnipe == null
      ? role === 'vehicle' && !NO_SNIPE_TERMINALS.has(terminal)
      : String(go.canSnipe) !== '0' && String(go.canSnipe).toLowerCase() !== 'false';
    const hp = numOf(go, 'maxHealth', role === 'pilot' ? 100 : 2000);
    const unit = {
      id: 'u' + (seq++),
      odf,
      name: unitNameOf(found),
      team: opts.team || 1,
      data,
      model,
      ship,
      body,
      profile,
      role,
      hp,
      maxHp: hp,
      armor: String(go.armorClass || 'N').toUpperCase(),
      shield: 'N',
      alive: true,
      slot: 0,
      // Loadout bay mounts (group key -> stem | null); stock when absent.
      mounts: opts.mounts && opts.mounts.size ? new Map(opts.mounts) : null,
      mountsRev: 0,
      input: null,
      weaponStem: stemOf(go.weaponName1 || ''),
      maxAmmo: numOf(go, 'maxAmmo', 400),
      ammoRegen: numOf(go, 'addAmmo', 0),
      canSnipe,
      // explosionName, else the race's explosion.odf class (P4 resolver).
      explosion: deathExplosionStem(catalog.db, odf, data),
      detectRange: numOf(turret, 'detectRange', 200),
      omegaTurret: numOf(turret, 'omegaTurret', 2),
      alphaTurret: numOf(turret, 'alphaTurret', 5),
      yawMin: numOf(turret, 'yawMin', -Math.PI * 2),
      yawMax: numOf(turret, 'yawMax', Math.PI * 2),
      aimYaw: body.yaw,
      aimOmega: 0,
      // Turret / head slew rates from the ODF (js/explorer/turret.js).
      slew: slewSpecFrom(data),
      aimReady: false,
      floatHeight,
      padY,
      occupied: false,
      empty: false,
      wreckFor: 0,
    };
    // Hardpoint groups come from the driven ODF through the shared mount rule.
    if (loadout && loadout.available) ship.setGroupSource(() => loadout.groupsFor(unit));
    list.push(unit);
    livingDirty = true;
    return unit;
  }

  function kill(unit, info) {
    if (!unit.alive) return;
    unit.alive = false;
    unit.hp = 0;
    unit.occupied = false;
    const pos = unit.ship.rig.getWorldPosition(unit.ship.rig.position.clone());
    if (playFx) playFx(unit, unit.explosion, pos);
    // The game replaces the hull with its Crash model when it explodes
    // (guide 1625-1631, 1897-1935); no VSR ODF names a crashName, so the
    // hull simply goes. damageEffect4 keeps burning at the wreck's world
    // position (effects.wreck) until remove() after WRECK_SEC.
    unit.ship.rig.visible = false;
    unit.wreckFor = WRECK_SEC;
    if (onDeath) onDeath(unit, info || {});
  }

  function eject(unit) {
    if (!unit.alive || unit.role === 'pilot') return null;
    unit.empty = true;
    unit.occupied = false;
    unit.input = null;
    const pilotOdf = PILOT[factionOf(unit.odf)] || 'isuser_m';
    return { odf: pilotOdf, x: unit.body.x, z: unit.body.z, yaw: unit.body.yaw, team: unit.team };
  }

  function damage(unit, amount, info) {
    if (!unit || !unit.alive || amount <= 0) return;
    // Console cheat bzbody: the driven hull takes no hull damage.
    if (unit.noDamage) return;
    if (info && info.snipe && unit.canSnipe && !unit.empty && onEject) {
      onEject(unit);
      return;
    }
    unit.hp = Math.max(0, unit.hp - amount);
    if (unit.hp <= 0) kill(unit, info);
  }

  /**
   * ExplosionClass kick (guide; ExplosionClass engine-read list): kickVeloc
   * m/s away from the blast at `from` (scene space) and kickOmega rad/s of
   * yaw. The added speed is capped at GameObjectClass
   * MaxPostExplosionVelocity (guide 1433: default 250% of velocForward for
   * tracked hulls, 50 m/s otherwise; no VSR ODF sets it). The full value
   * inside kickRadius and the spin's sense are calibrated.
   */
  function kick(unit, from, veloc, spin) {
    if (!unit || !unit.alive || unit.profile.archetype === 'static' || !(veloc > 0 || spin > 0)) return;
    const go = (unit.data && unit.data.GameObjectClass) || {};
    const authored = numOf(go, 'MaxPostExplosionVelocity', -1);
    const cap = authored >= 0 ? authored
      : unit.profile.archetype === 'tracked' ? 2.5 * (unit.profile.velocForward || 20) : 50;
    const v = Math.min(veloc || 0, cap);
    // Raw space: scene z = -raw z.
    let dx = unit.body.x - from.x;
    let dz = unit.body.z + from.z;
    let dy = Math.max(0.5, unit.body.y - from.y);
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    const side = Math.sign(Math.sin(Math.atan2(dz, dx) - unit.body.yaw)) || 1;
    kickBody(unit.body, dx * v, dy * v, dz * v, -side * (spin || 0));
  }

  /** Take a unit off the field without a death (a deploy swap, a retired
   * hull). It reads as gone (`alive` false, `removed` true) to everything
   * still holding it: groups, the command menu, orders and locks. */
  function remove(unit) {
    const i = list.indexOf(unit);
    if (i >= 0) list.splice(i, 1);
    unit.alive = false;
    unit.removed = true;
    livingDirty = true;
    if (unit.ship) {
      world.worldGroup.remove(unit.ship.rig);
      unit.ship.disposeBody();
    }
  }

  const contacts = new Set();   // "idA|idB" pairs touching last frame

  function contactRadius(u) {
    const frac = u.role === 'vehicle' || u.role === 'pilot' ? CONTACT_FRAC_VEHICLE : CONTACT_FRAC_BUILDING;
    return (u.ship.radius || 3) * frac;
  }

  // Powerups touched by the player's craft this frame (new contacts only).
  let pickups = [];

  /** A powerup is picked up on touch, never pushed (guide 5498-5540): only
   * the player's craft, a renderer choice (AI pickup is out of scope). */
  function touchPowerup(pod, craft, touching) {
    if (craft.id !== playerId || craft.role === 'powerup' || craft.role === 'pilot') return;
    const key = pod.id + '|' + craft.id;
    const dist = Math.hypot(craft.body.x - pod.body.x, craft.body.z - pod.body.z);
    if (dist >= contactRadius(craft) + (pod.ship.radius || 1.5)) return;
    touching.add(key);
    if (!contacts.has(key)) pickups.push({ pod, craft });
  }

  function separate(a, b, touching) {
    if (a.role === 'powerup' || b.role === 'powerup') {
      if (a.role === 'powerup') touchPowerup(a, b, touching);
      else touchPowerup(b, a, touching);
      return;
    }
    const key = a.id + '|' + b.id;
    const dx = b.body.x - a.body.x;
    const dz = b.body.z - a.body.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const need = contactRadius(a) + contactRadius(b);
    if (dist >= need) return;
    touching.add(key);
    const nx = dx / dist;
    const nz = dz / dist;
    const push = (need - dist) * 0.5;
    const aMoves = a.profile.archetype !== 'static';
    const bMoves = b.profile.archetype !== 'static';
    if (aMoves) { a.body.x -= nx * push * (bMoves ? 1 : 2); a.body.z -= nz * push * (bMoves ? 1 : 2); }
    if (bMoves) { b.body.x += nx * push * (aMoves ? 1 : 2); b.body.z += nz * push * (aMoves ? 1 : 2); }
    // The hulls trade their closing speed by mass (OBJECT_ELASTICITY,
    // MIN_BOUNCE_VEL); a static side does not move.
    const rel = contactImpulse(a.body, b.body, nx, nz,
      aMoves ? a.profile.mass : 0, bMoves ? b.profile.mass : 0);
    if (rel < COLLISION_MIN_REL || contacts.has(key)) return;   // one hit per contact
    // Each victim's own DAMAGE_SCALE (CraftClass / GameObjectClass).
    const dmgA = Math.min(a.maxHp * COLLISION_MAX_FRAC, collisionDamage(b.profile.mass, a.profile.mass, rel, a.armor, a.shield, a.profile.damageScale));
    const dmgB = Math.min(b.maxHp * COLLISION_MAX_FRAC, collisionDamage(a.profile.mass, b.profile.mass, rel, b.armor, b.shield, b.profile.damageScale));
    damage(a, dmgA, { collision: true });
    damage(b, dmgB, { collision: true });
  }

  /* Gun tower: slew the turret toward the player at omegaTurret (ramped at
   * alphaTurret), honour yawMin/yawMax about the rest heading, and report
   * ready when the bearing error is small. */
  function stepTurret(unit, player, dt) {
    unit.aimReady = false;
    if (!player || !player.alive || player.team === unit.team) return;
    const dx = player.body.x - unit.body.x;
    const dz = player.body.z - unit.body.z;
    const dist = Math.hypot(dx, dz);
    if (dist > unit.detectRange) return;
    const want = Math.atan2(dz, dx);
    // The shared slew law (js/explorer/turret.js) at the tower's
    // omegaTurret / alphaTurret, about its rest heading.
    const R2D = 180 / Math.PI;
    if (!unit.towerSlew && unit.slew && unit.slew.source === 'TurretCraftClass') {
      unit.towerSlew = unit.slew;   // omegaTurret / alphaTurret / yaw / pitch limits
    }
    if (!unit.towerSlew) {
      const bounded = unit.yawMax - unit.yawMin < Math.PI * 2 - 1e-6;
      unit.towerSlew = {
        yawRate: unit.omegaTurret * R2D, yawAlpha: unit.alphaTurret * R2D, yawFilter: 0, pitchFilter: 5,
        yawMin: bounded ? unit.yawMin * R2D : null, yawMax: bounded ? unit.yawMax * R2D : null,
        pitchMin: null, pitchMax: null,
      };
    }
    const st = { yaw: wrap(unit.aimYaw - unit.body.yaw) * R2D, pitch: 0, omega: unit.aimOmega * R2D };
    slewStep(st, wrap(want - unit.body.yaw) * R2D, 0, unit.towerSlew, dt, unit.towerSlew.yawMin == null);
    unit.aimYaw = unit.body.yaw + st.yaw / R2D;
    unit.aimOmega = st.omega / R2D;
    const point = player.ship.rig.getWorldPosition(player.ship.rig.position.clone());
    point.y += 1.5;
    // Aim the mesh at a point on the slewed bearing at the target's range.
    const aimed = unit.ship.rig.getWorldPosition(unit.ship.rig.position.clone());
    aimed.x += Math.cos(unit.aimYaw) * dist;
    aimed.z += -Math.sin(unit.aimYaw) * dist;   // raw +Z is scene -Z
    aimed.y = point.y;
    unit.ship.aimAtWorldPoint(aimed);
    unit.aimReady = Math.abs(wrap(want - unit.aimYaw)) < TURRET_FIRE_ERR;
    unit.aimPoint = point;
  }

  function update(dt, player) {
    const steps = Math.max(1, Math.round(dt / STEP_SEC));
    const h = Math.min(dt, steps * STEP_SEC) / steps;
    for (const unit of list.slice()) {
      if (!unit.alive) {
        unit.wreckFor -= dt;
        if (unit.wreckFor <= 0) remove(unit);
        continue;
      }
      if (unit.role === 'turret') stepTurret(unit, player, dt);
      // Commands drive a scripted body (build drop-out) directly.
      if (unit.scripted) {
        unit.ship.applyBody(unit.body);
        unit.ship.update(dt, { throttle: 0.4, lat: 0 });
        continue;
      }
      if (unit.profile.archetype === 'static') {
        if (unit.padY != null) unit.body.y = unit.padY + SEAT_LIFT;
        else {
          const g = world.probe(unit.body.x, unit.body.z, unit.body.y);
          unit.body.y = g.height + (unit.floatHeight || 0);
        }
        unit.ship.applyBody(unit.body);
        continue;
      }
      // A deployable stands still while deployed or deploying (guide 3803).
      const input = unit.deployLock ? IDLE_INPUT : (unit.input || IDLE_INPUT);
      let impact = 0;
      unit.body.empty = !!unit.empty;
      for (let i = 0; i < steps; i++) {
        stepBody(unit.body, unit.profile, input, world.probe, h);
        impact = Math.max(impact, unit.body.impact || 0);
      }
      unit.collideCooldown = Math.max(0, (unit.collideCooldown || 0) - dt);
      if (impact >= COLLIDE_MIN_MS && unit.collideCooldown <= 0 && onTerrainHit) {
        unit.collideCooldown = COLLIDE_GAP_SEC;
        const craft = unit.data.CraftClass || {};
        const raw = craft.collideTerrainSound || craft.CollideTerrainSound || COLLIDE_SOUND_DEFAULT;
        onTerrainHit(unit, String(raw).replace(/"/g, '').replace(/\.wav$/i, '').toLowerCase(), impact);
      }
      unit.ship.applyBody(unit.body);
      const cap = unit.profile.velocForward || 1;
      const lat = (unit.profile.velocStrafe ? unit.body.vStrafe / unit.profile.velocStrafe : 0)
        + (unit.body.omegaFrac || 0) * 0.6 * (unit.body.vFwd > 0.05 ? 1 : -1);
      unit.ship.update(dt, { throttle: unit.body.vFwd / cap, lat });
    }
    const live = list.filter((u) => u.alive && !u.scripted);
    const touching = new Set();
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) separate(live[i], live[j], touching);
    }
    contacts.clear();
    touching.forEach((k) => contacts.add(k));
  }

  return {
    list,
    spawn,
    get,
    damage,
    eject,
    kill,
    remove,
    update,
    get playerId() { return playerId; },
    set playerId(id) { playerId = id; },
    player() { return get(playerId); },
    setOnEject(fn) { onEject = fn; },
    setOnTerrainHit(fn) { onTerrainHit = fn; },
    setOnDeath(fn) { onDeath = fn; },
    setFx(fn) { playFx = fn; },
    kick,
    /** Powerup contacts since the last call: [{ pod, craft }]. */
    takePickups() { const out = pickups; pickups = []; return out; },
    /** The live units. Shared between callers: never mutate it. */
    living() {
      if (!livingDirty) {
        for (let i = 0; i < livingCache.length; i++) {
          if (!livingCache[i].alive) { livingDirty = true; break; }
        }
      }
      if (livingDirty) {
        livingCache = list.filter((u) => u.alive);
        livingDirty = false;
      }
      return livingCache;
    },
  };
}
