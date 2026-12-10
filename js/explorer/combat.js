/* One weapon sim per armed unit. Shot positions are scene-space. Terrain
 * height goes through groundY so lobbed rounds land on the map. The hit
 * list is every live unit; the aim target is the unit under the gunner's
 * reticle (inside AIM_ASSIST_RAD), else a ghost point where the aim ray
 * meets the terrain, so a shot goes where the player points. Lock-on
 * weapons only ever aim at real units. onHit carries the unit id. A sniper
 * round inside killRadius of hp_eyepoint ejects the pilot.
 */

import * as THREE from 'three';
import { buildProfile, profileAssets, explosionEntry, damageValues, num, stemOf as soundStem } from '../fx/weapon-profile.js';
import { createRangeSim } from '../fx/weapon-sim.js';
import { createFxRuntime } from '../fx/odf-fx.js';
import { createAudio } from '../fx/odf-audio.js';
import { dataUrl, normOdf, stemOf } from './catalog.js';

const AIM_ASSIST_RAD = 0.07;      // rad: a unit this close to the aim ray becomes the aim target
const AIM_ASSIST_MAX_M = 600;
const AIM_RAY_FAR = 400;          // m down the reticle ray: the ghost a lobbed round is aimed along
const UNIT_ONLY = new Set(['launcher', 'multilock', 'targeting', 'torpedo', 'missile']);
// Weapons whose sim builds a LauncherClass lock from getTarget().
const LOCKING = new Set(['launcher', 'multilock']);
const TEAM_FILTER_WORDS = ['', 'same team only', 'allies only', 'enemies only', 'other teams only'];

/** LauncherClass TeamFilter (guide 7594-7595). The explorer has no
 * alliances, so allies are the same team; team 0 is neutral, never an
 * enemy. */
export function teamPasses(filter, mine, theirs) {
  switch (filter | 0) {
    case 1: return theirs === mine;
    case 2: return theirs === mine;
    case 3: return theirs !== mine && theirs !== 0;
    case 4: return theirs !== mine;
    default: return true;
  }
}

/** The hint when the team filter rejects the unit under the reticle. */
export function teamFilterHint(profile) {
  const word = profile ? TEAM_FILTER_WORDS[profile.teamFilter | 0] : '';
  return word ? (profile.name || 'This weapon') + ' locks ' + word : '';
}
const LOBBED = new Set(['mortar', 'popper', 'spray']);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const FIRE_LINE_DEFAULT = 300;    // m: reticle reach for rounds with no usable speed x life
const FIRE_LINE_MIN = 40;
const FIRE_LINE_MAX = 600;

function weaponEntry(db, stem) {
  const key = normOdf(stem);
  return (db.Weapon && db.Weapon[key]) || null;
}

function isSniperOrd(ord) {
  if (!ord) return false;
  if (String(ord.label || '') === 'snipershell') return true;
  return (ord.chain || []).some((c) => String(c).toLowerCase() === 'snipershell');
}

export async function createCombat(scene, camera, renderer, db, groundScene) {
  let fxIndex = { textures: {}, geometry: {} };
  try {
    const res = await fetch(dataUrl('fx/index.json'));
    if (res.ok) fxIndex = await res.json();
  } catch { /* shots still deal damage without art */ }
  const textures = {};
  const geometry = {};
  Object.keys(fxIndex.textures || {}).forEach((stem) => {
    const file = fxIndex.textures[stem] && fxIndex.textures[stem].file;
    if (file) textures[stem] = dataUrl(file);
  });
  Object.keys(fxIndex.geometry || {}).forEach((stem) => {
    const file = fxIndex.geometry[stem] && fxIndex.geometry[stem].file;
    if (file) geometry[stem] = dataUrl(file);
  });
  let groundY = groundScene || (() => 0);
  const fx = createFxRuntime(scene, {
    textures, geometry,
    getCamera: () => camera,
    groundY: (x, z) => groundY(x, z),
  });
  const audio = createAudio();
  const sims = new Map();
  const profiles = new Map();
  const aims = new Map();        // unit id -> { point: Vector3 | null, unit: unit | null }
  let roster = () => [];
  let onHitUnit = () => {};
  let onKick = null;
  const warmedBlasts = new Set();

  /** Load a death explosion's renders and sounds once, ahead of the death. */
  function warmBlast(stem) {
    if (!stem || warmedBlasts.has(stem)) return;
    warmedBlasts.add(stem);
    try { fx.preload(profileAssets(null, db, [stem])); }
    catch { /* the blast still deals damage without art */ }
  }

  function profileFor(stem) {
    const key = stemOf(stem);
    if (!key) return null;
    if (profiles.has(key)) return profiles.get(key);
    const entry = weaponEntry(db, key);
    if (!entry) {
      profiles.set(key, null);
      return null;
    }
    const built = buildProfile(entry, db.Ordnance || {}, db);
    profiles.set(key, built);
    try {
      const assets = profileAssets(built, db);
      const texList = [];
      Object.keys((assets && assets.textures) || {}).forEach((name) => {
        if (textures[name]) texList.push(textures[name]);
      });
      if (texList.length) fx.preload({ textures: texList });
    } catch (err) {
      console.warn('profile assets', key, err);
    }
    return built;
  }

  function unitCenter(u, out) {
    const pos = u.ship.rig.getWorldPosition(out || new THREE.Vector3());
    pos.y += Math.min(2.5, (u.ship.radius || 2) * 0.35);
    return pos;
  }

  /** GameObjectClass image / heat / radar signatures (guide 1590-1597,
   * default 1.0), read once per unit. */
  function signaturesOf(u) {
    if (u._signatures) return u._signatures;
    const go = (u.data && u.data.GameObjectClass) || {};
    const read = (key) => {
      const raw = go[key] != null ? go[key] : go[key.charAt(0).toUpperCase() + key.slice(1)];
      const n = Number(raw);
      return raw == null || raw === '' || !Number.isFinite(n) ? 1 : n;
    };
    u._signatures = { image: read('imageSignature'), heat: read('heatSignature'), radar: read('radarSignature') };
    return u._signatures;
  }

  function targetDescr(u) {
    return {
      id: u.id,
      signatures: signaturesOf(u),
      position: unitCenter(u, new THREE.Vector3()),
      radius: Math.max(1.2, (u.ship.radius || 3) * 0.55),
      kind: u.role === 'building' || u.role === 'turret' ? 'building' : 'vehicle',
      letter: u.shield && u.shield !== 'N' ? u.shield : (u.armor || 'N'),
      alive: u.hp > 0,
      mdmRule: u.role === 'building' ? 0 : -1,
    };
  }

  function muzzlesOf(unit) {
    const groups = unit.ship.hardpointGroups();
    const group = groups[unit.slot] || groups.find((g) => g.weaponOdf) || groups[0];
    const nodes = group && group.nodes.length ? group.nodes : [null];
    const hull = unit.ship.noseWorld(new THREE.Vector3());
    // The player's mouse aim pitch tilts hull-fixed hardpoints about the
    // hull's side axis (articulated ones already point where they aim).
    // Calibrated: E1 (whether the game pitches the launch matrix or only
    // the hull through pitchPitch) was not read.
    const pitch = unit.directLob && unit.aimPitchDeg && !unit.ship.aimsHardpoints()
      ? unit.aimPitchDeg * Math.PI / 180 : 0;
    return nodes.map((node) => {
      const pos = (unit.ship.worldPointOf(node) || unit.ship.rig.getWorldPosition(new THREE.Vector3())).clone();
      let fwd = node ? unit.ship.worldForwardOf(node, new THREE.Vector3()) : null;
      if (!fwd || fwd.lengthSq() < 1e-6 || Math.abs(fwd.y) > 0.92) fwd = hull.clone();
      fwd = fwd.clone().normalize();
      if (pitch) {
        const side = new THREE.Vector3().crossVectors(fwd, _up);
        if (side.lengthSq() > 1e-8) fwd.applyAxisAngle(side.normalize(), pitch);
      }
      // Where this muzzle is now, so its flash stays on the hardpoint while
      // the hull moves (null once the hull is gone).
      const here = new THREE.Vector3();
      const follow = () => (unit.alive && unit.ship && unit.ship.rig.parent
        ? unit.ship.worldPointOf(node, here) || unit.ship.rig.getWorldPosition(here) : null);
      return { position: pos, forward: fwd, node, follow };
    });
  }

  function targetsFor(shooter) {
    return roster().filter((u) => u.alive && u !== shooter && u.ship && u.ship.rig).map(targetDescr);
  }

  /** The unit nearest the aim ray inside the assist cone, or null. */
  function unitUnderAim(shooter, origin, dir, anyTeam) {
    let best = null;
    let bestAng = AIM_ASSIST_RAD;
    roster().forEach((u) => {
      if (!u.alive || u === shooter || (!anyTeam && u.team === shooter.team)) return;
      unitCenter(u, _v).sub(origin);
      const d = _v.length();
      if (d < 1 || d > AIM_ASSIST_MAX_M) return;
      const ang = Math.acos(Math.max(-1, Math.min(1, _v.normalize().dot(dir))));
      const grow = Math.atan2((u.ship.radius || 3) * 0.6, d);
      if (ang - grow < bestAng) {
        bestAng = ang - grow;
        best = u;
      }
    });
    return best;
  }

  function ghostAt(point) {
    return {
      id: null, position: point.clone(), radius: 0, kind: 'ground',
      letter: 'N', alive: true, mdmRule: -1, ghost: true,
    };
  }

  /** The engine's per-frame lock pick (vtable +0x168, cited in the sim):
   * a live unit the weapon's TeamFilter admits, inside lockRange and inside
   * coneAngle of the muzzle; the smallest angle wins. A pinned target (T,
   * frontal_target) the filter admits is kept instead. */
  function lockPick(unit, prof) {
    const muzzle = muzzlesOf(unit)[0];
    if (!muzzle) return null;
    const pinned = unit.pinned;
    if (pinned && pinned.alive && pinned !== unit && teamPasses(prof.teamFilter, unit.team, pinned.team)) return pinned;
    let best = null;
    let bestAng = Infinity;
    for (const u of roster()) {
      if (!u.alive || u === unit || !u.ship || !u.ship.rig) continue;
      if (!teamPasses(prof.teamFilter, unit.team, u.team)) continue;
      unitCenter(u, _v).sub(muzzle.position);
      const d = _v.length();
      if (d < 1 || d > prof.lockRange) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, _v.normalize().dot(muzzle.forward))));
      if (ang <= prof.coneAngle && ang < bestAng) {
        bestAng = ang;
        best = u;
      }
    }
    return best;
  }

  function aimTargetFor(unit) {
    const aim = aims.get(unit.id);
    if (!aim) return null;
    const prof = profiles.get(stemOf(currentStem(unit)));
    if (prof && LOCKING.has(prof.id)) {
      // The pick, else the unit under the reticle when the filter admits it
      // (the sim then reports range / cone). Never a ground point: a
      // launcher locks objects only.
      const pick = lockPick(unit, prof);
      aim.lock = pick;
      const seen = aim.any || aim.unit;
      aim.filtered = !pick && seen && seen.alive && !teamPasses(prof.teamFilter, unit.team, seen.team)
        ? seen : null;
      if (pick) return targetDescr(pick);
      if (aim.unit && aim.unit.alive && !aim.filtered) return targetDescr(aim.unit);
      return null;
    }
    aim.lock = null;
    aim.filtered = null;
    // A player's lobbed round follows the reticle RAY, not the terrain hit,
    // so pointing at the sky lobs far and pointing at the ground drops short.
    if (unit.directLob && prof && LOBBED.has(prof.id) && aim.far) return ghostAt(aim.far);
    if (aim.unit && aim.unit.alive) return targetDescr(aim.unit);
    if (!aim.point || (prof && UNIT_ONLY.has(prof.id))) return null;
    return ghostAt(aim.point);
  }

  /** Per frame, from the owner: where this unit is pointing (scene space).
   * `rayOrigin` / `rayDir` are the reticle ray when the owner has one. */
  function setAim(unit, point, rayOrigin, rayDir) {
    let under = null;
    let far = null;
    let anyUnder = null;
    if (rayOrigin && rayDir) {
      under = unitUnderAim(unit, rayOrigin, rayDir);
      // Any team: the unit a lock weapon's TeamFilter may reject.
      anyUnder = unitUnderAim(unit, rayOrigin, rayDir, true);
      far = rayOrigin.clone().addScaledVector(rayDir, AIM_RAY_FAR);
    } else if (point) {
      const origin = unit.ship.rig.getWorldPosition(_w);
      const dir = point.clone().sub(origin);
      if (dir.lengthSq() > 1e-6) under = unitUnderAim(unit, origin, dir.normalize());
    }
    // The lock pick is made in the sim step (aimTargetFor); keep the last
    // one so the HUD reads it between steps.
    const prev = aims.get(unit.id);
    aims.set(unit.id, {
      point: point ? point.clone() : null, unit: under, any: anyUnder, far,
      lock: prev ? prev.lock : null, filtered: prev ? prev.filtered : null,
    });
  }

  /** The unit of any team under this frame's reticle ray, or null. */
  function reticleUnit(unit) {
    const aim = aims.get(unit.id);
    return aim && aim.any && aim.any.alive ? aim.any : null;
  }

  function aimedUnit(unit) {
    const aim = aims.get(unit.id);
    if (unit.pinned && unit.pinned.alive) return unit.pinned;
    if (aim && aim.lock && aim.lock.alive) return aim.lock;
    return aim && aim.unit && aim.unit.alive ? aim.unit : null;
  }

  /** Lock state for the HUD: the unit the active lock weapon is on (or
   * building toward), and the team-filter hint when the reticle unit is
   * rejected. */
  function lockOf(unit) {
    const aim = aims.get(unit.id);
    const prof = profiles.get(stemOf(currentStem(unit)));
    if (!aim || !prof || !LOCKING.has(prof.id)) return null;
    const admits = (u) => u && u.alive && teamPasses(prof.teamFilter, unit.team, u.team);
    const on = admits(aim.lock) ? aim.lock : (admits(aim.unit) ? aim.unit : null);
    // Judged on this frame's reticle unit, not the last sim step's.
    const seen = aim.any || aim.unit;
    return {
      unit: on,
      hint: !on && seen && seen.alive && !admits(seen) ? teamFilterHint(prof) : '',
    };
  }

  // Live tag fields (the sim's TargetingGun salvos) -> the unit the leader
  // stuck to, read off the aim target when the field first appears.
  const tagMarks = new Map();

  /** The unit a live tag of this shooter is on (its salvo still to land),
   * or null. */
  function tagOf(unit) {
    const sim = sims.get(unit.id);
    if (!sim) return null;
    const aim = aims.get(unit.id);
    let on = null;
    const live = new Set();
    for (const f of sim.fields) {
      if (!f.tag || f.dead || !f.tagOnTarget) continue;
      live.add(f);
      if (!tagMarks.has(f)) tagMarks.set(f, aim && aim.unit && aim.unit.alive ? aim.unit : null);
      const u = tagMarks.get(f);
      if (u && u.alive) on = u;
    }
    for (const f of [...tagMarks.keys()]) if (!live.has(f)) tagMarks.delete(f);
    return on;
  }

  /** The point a lock ring centres on: hp_com, else the hull centre. */
  function lockAnchor(u, out) {
    const com = u.ship && u.ship.worldPointOf('hp_com', out);
    return com || unitCenter(u, out);
  }

  /** frontal_target (T): pin the unit nearest the view ray, any team; T
   * again (or nothing in front) clears it. */
  function pinFront(unit, origin, dir) {
    if (unit.pinned) {
      unit.pinned = null;
      return null;
    }
    let best = null;
    let bestAng = 0.35;
    roster().forEach((u) => {
      if (!u.alive || u === unit || !u.ship || !u.ship.rig) return;
      unitCenter(u, _v).sub(origin);
      const d = _v.length();
      if (d < 1 || d > AIM_ASSIST_MAX_M) return;
      const ang = Math.acos(Math.max(-1, Math.min(1, _v.normalize().dot(dir)))) - Math.atan2((u.ship.radius || 3) * 0.6, d);
      if (ang < bestAng) {
        bestAng = ang;
        best = u;
      }
    });
    unit.pinned = best;
    return best;
  }

  function arm(unit) {
    warmBlast(unit.explosion);
    if (sims.has(unit.id)) return sims.get(unit.id);
    const sim = createRangeSim({
      fx,
      audio,
      getMuzzles: () => muzzlesOf(unit),
      getTargets: () => targetsFor(unit),
      // Splash reaches the shooter too (E5); contact never tests it.
      getSelf: () => (unit.alive && unit.ship && unit.ship.rig ? targetDescr(unit) : null),
      getAimTarget: () => aimTargetFor(unit),
      getShipPosition: () => unit.ship.rig.getWorldPosition(new THREE.Vector3()),
      groundY: (x, z) => groundY(x, z),
      lobDirect: () => !!unit.directLob,
      // The player's rounds leave along each hardpoint (no lead, no snap);
      // AI gunners still lead their target.
      fireAlong: () => (unit.directLob ? 'hardpoint' : null),
      onRecoil: () => unit.ship.fireRecoil(),
      onHit: (hit) => deliver(unit, hit),
    });
    sims.set(unit.id, sim);
    const stem = currentStem(unit);
    const prof = stem && profileFor(stem);
    if (prof) sim.setWeapon(prof, db, { max: unit.maxAmmo || 400, regen: unit.ammoRegen || 0 });
    return sim;
  }

  function currentStem(unit) {
    const groups = unit.ship.hardpointGroups();
    const group = groups[unit.slot] || groups.find((g) => g.weaponOdf);
    if (group && group.weaponOdf) return group.weaponOdf;
    return unit.weaponStem || '';
  }

  function deliver(shooter, hit) {
    if (!hit || !hit.id || hit.damage <= 0) return;
    const victim = roster().find((u) => u.id === hit.id);
    if (!victim || !victim.alive) return;
    const prof = profiles.get(stemOf(currentStem(shooter)));
    if (victim.ship && victim.canSnipe && prof && isSniperOrd(prof.ord) && victim.ship.hasEyepoint()) {
      const eye = victim.ship.eyepointWorld(new THREE.Vector3());
      const killR = (prof.ord && prof.ord.killRadius) || 1;
      if (eye && hit.position && eye.distanceTo(hit.position) <= killR + 0.4) {
        onHitUnit(victim, hit.damage, { snipe: true, shooter });
        return;
      }
    }
    onHitUnit(victim, hit.damage, { snipe: false, shooter });
  }

  function setSlot(unit, index) {
    const groups = unit.ship.hardpointGroups();
    if (!groups.length) return;
    unit.slot = ((index % groups.length) + groups.length) % groups.length;
    const sim = sims.get(unit.id);
    const stem = currentStem(unit);
    const prof = stem && profileFor(stem);
    if (sim && prof) sim.setWeapon(prof, db, { max: unit.maxAmmo || 400, regen: unit.ammoRegen || 0 }, true);
  }

  /** Wheel / right-click cycling: step over the groups that hold a weapon,
   * wrapping, so an empty hardpoint (the Tank's Special) is skipped. */
  function stepSlot(unit, delta) {
    const groups = unit.ship.hardpointGroups();
    const armed = groups.map((g, i) => (g.weaponOdf ? i : -1)).filter((i) => i >= 0);
    if (armed.length < 2 || !delta) return;
    let at = armed.indexOf(unit.slot);
    if (at < 0) at = 0;
    const next = ((at + delta) % armed.length + armed.length) % armed.length;
    setSlot(unit, armed[next]);
  }

  /** The active group's fire line in scene space: the muzzles' mean origin
   * and forward, out to the round's reach (shotSpeed x lifeSpan, clamped).
   * Hull-fixed hardpoints add the mouse aim pitch about the hull's side
   * axis; articulated ones (turret, head) already point where they aim. */
  function fireLine(unit, pitchDeg) {
    unit.aimPitchDeg = pitchDeg || 0;
    const muzzles = muzzlesOf(unit);
    if (!muzzles.length) return null;
    const origin = new THREE.Vector3();
    const dir = new THREE.Vector3();
    muzzles.forEach((m) => {
      origin.add(m.position);
      dir.add(m.forward);
    });
    origin.multiplyScalar(1 / muzzles.length);
    if (dir.lengthSq() < 1e-8) return null;
    dir.normalize();
    const prof = profiles.get(stemOf(currentStem(unit)));
    const ord = prof && prof.ord;
    let range = ord && ord.shotSpeed > 0 && ord.lifeSpan > 0 ? ord.shotSpeed * ord.lifeSpan : FIRE_LINE_DEFAULT;
    range = Math.max(FIRE_LINE_MIN, Math.min(FIRE_LINE_MAX, range));
    return { origin, dir, range };
  }

  function update(dt, firing) {
    const want = new Set(firing || []);
    for (const [id, sim] of sims) {
      const unit = roster().find((u) => u.id === id);
      if (!unit || !unit.alive || unit.empty) {
        if (sim.holding) sim.pointerUp();
        if (unit && unit.alive) sim.update(dt);
        continue;
      }
      if (!currentStem(unit)) continue;
      if (want.has(id)) sim.pointerDown();
      else if (sim.holding) sim.pointerUp();
      sim.update(dt);
    }
    fx.update(dt);
    audio.setListener(camera);
  }

  function hudOf(id) {
    const sim = sims.get(id);
    return sim ? sim.hud : null;
  }

  /** Live rounds of a unit's sim (debug / headless checks). */
  function shotsOf(id) {
    const sim = sims.get(id);
    return sim ? sim.shots : [];
  }

  return {
    fx,
    audio,
    textures,
    profileFor,
    arm,
    setSlot,
    stepSlot,
    lockOf,
    tagOf,
    lockAnchor,
    pinFront,
    shotsOf,
    setAim,
    fireLine,
    aimedUnit,
    reticleUnit,
    update,
    hudOf,
    currentStem,
    setRoster(fn) { roster = fn; },
    setGround(fn) { groundY = fn; },
    setOnHit(fn) { onHitUnit = fn; },
    async warm() {
      try { await fx.warm(renderer, camera); }
      catch (err) { console.warn('fx warm', err); }
    },
    drop(id) {
      const sim = sims.get(id);
      if (sim) sim.dispose();
      sims.delete(id);
      aims.delete(id);
    },
    setOnKick(fn) { onKick = fn; },
    /** Ship-wide ammo of a unit's sim: { ammo, max } (null without one). */
    ammoOf(unit) {
      const sim = sims.get(unit.id);
      return sim && sim.hud ? { ammo: sim.hud.ammo || 0, max: sim.hud.maxAmmo || 0 } : null;
    },
    giveAmmo(unit, n) {
      const sim = sims.get(unit.id);
      if (sim) sim.giveAmmo(n);
    },
    warmBlast,
    deathBlast,
  };

  /**
   * A unit's death explosion (P4; resolved by deathExplosionStem). The
   * effect and explSound play, then the ExplosionClass damageRadius /
   * damageValue(N..A) reaches every other live unit inside it, by its armor
   * or shield letter (the calculator's max-within-radius rule), and
   * kickRadius / kickVeloc / kickOmega push the units inside that.
   */
  function deathBlast(dead, stem, pos) {
    const ex = stem ? explosionEntry(db, stem) : null;
    if (!ex) return null;
    const head = ex.map.get(ex.headKey) || {};
    fx.explosionAt(ex.map, ex.headKey, pos, null);
    const sound = soundStem(head.explsound);
    if (sound) audio.play(sound, { loop: false, at: pos });
    const radius = num(head.damageradius, 0);
    const values = damageValues(head);
    const kickR = num(head.kickradius, 0);
    const kickV = num(head.kickveloc, 0);
    const kickW = num(head.kickomega, 0);
    const hits = [];
    for (const u of roster()) {
      if (u === dead || !u.alive || !u.ship || !u.ship.rig) continue;
      const d = targetDescr(u);
      const dist = d.position.distanceTo(pos);
      if (kickR > 0 && dist <= kickR + d.radius && onKick) onKick(u, pos, kickV, kickW);
      if (radius > 0 && dist <= radius + d.radius) {
        const dmg = values[d.letter] || 0;
        if (dmg > 0) {
          hits.push({ id: u.id, damage: dmg });
          onHitUnit(u, dmg, { snipe: false, shooter: null, blast: stem });
        }
      }
    }
    return { stem, radius, hits };
  }
}
