/* Unit orders for the Game Explorer: the game's command menu, a simple AI
 * driver, and the base-building loop (recycler deploy, constructor sites,
 * scavengers on pools).
 *
 * Keys follow bzinput_common.cfg: mode_select_0..10 = ` and 1-9, 0
 * (open the menu / pick a unit, then pick its command), menu_action Space,
 * menu_cancel Tab, cmd_lclick (left click) answers a command that needs a
 * point, deploy C. A selected unit's commands come from its class: Go for
 * every vehicle, Deploy for a recycler vehicle (DeployBuildingClass), Build
 * for a constructor (ConstructionRigClass buildItemN) or a factory-type
 * building (FactoryClass / ArmoryClass, through the economy), Scavenge for a
 * scavenger (ScavengerClass deployClass onto a scrap_pool), Follow and
 * Attack (the AI command ids FOLLOW / ATTACK, guide 949-1003) for the rest:
 * an attacker closes to ATTACK_RANGE, faces its target and fires through
 * its own weapon sims.
 *
 * Timings are the ODF's: TrackedDeployableClass / DeployableClass
 * timeDeploy (Recycler 10 s, Scavenger 5 s), GameObjectClass buildTime and
 * scrapCost. Calibrated (renderer choice, not read from the engine): the
 * arrival radius, the AI steering gains, the constructor's work distance,
 * the build-site footprint (every cell overlapped by a circle of 0.6 of
 * the building's radius), the base radius for B and the adjacency distance for A.
 *
 * Build legality (guide 1665-1690, 1966-2002, buildRequire N / F / A / B):
 * every cell of the footprint must be clear in the map's own
 * cell_types_map (no cliff 1, water 2, building 4, lava 8 or sloped 16 bit),
 * not under a standing building and not on a scrap pool. B also needs the
 * site within BASE_RADIUS of the team's deployed recycler, A within
 * ADJACENT_M of one of its buildings. Class defaults when the ODF sets no
 * buildRequire: power plants, powered buildings, silos and comm towers
 * need the base, turrets need adjacency, the rest only flat ground.
 */

import * as THREE from 'three';
import { chainTerminal, numOf, odfEntry, stemOf, unitNameOf } from './catalog.js';
import { buildLook, soundStem } from './build-look.js';
import { profileFrom } from './physics.js';

const ARRIVE_M = 7;                 // calibrated
// FactoryClass / ArmoryClass DropoffDZ default 32 m, "based off the
// location of the hp_vehicle in the model" (guide 4170-4178).
const DROPOFF_DZ = 32;
// Drop-out glide speed off the pad. The guide gives the MultVelX/Z/XZ
// multipliers on the kick-out velocity but not its base: calibrated.
const DROP_SPEED = 10;
// Fastest a delivered unit sinks when it rolls off a deck edge (calibrated).
const DROP_DESCENT = 6;
// Loose scrap: a scavenger takes a piece within this reach of its hull
// (calibrated), and an idle one looks this far for scrap (calibrated; the
// game's CollectTask range was not read).
const PICKUP_M = 6;
const COLLECT_RANGE = 150;
const WORK_M = 14;                  // constructor distance to a site edge, calibrated
const BASE_RADIUS = 250;            // calibrated
const ADJACENT_M = 60;              // calibrated
const FOOT_FRAC = 0.6;              // calibrated
const POOL_CLEAR_M = 10;            // a pool keeps this ring for its extractor
const FOLLOW_M = 18;                // calibrated
const ATTACK_RANGE = 120;           // m, calibrated engage distance
const ATTACK_FIRE_ERR = 0.2;        // rad of heading error to open fire, calibrated
const PICK_M = 30;                  // a Follow / Attack click picks a unit this close
const POOL_SNAP_M = 30;             // a scavenger's Go this close to a free pool scavenges it
// Lock-on (lockOn): the reticle's centre ray locks the target nearest it.
// The cone and reach are combat.js's aim assist (AIM_ASSIST_RAD,
// AIM_ASSIST_MAX_M), so a lock and the gun's aim agree. Calibrated: a held
// lock stays while its miss is under LOCK_KEEP_RAD unless another target
// beats it by LOCK_SWITCH_RAD (no flicker at an edge), and a pool is picked
// over its extractor ring (POOL_CLEAR_M).
const LOCK_CONE_RAD = 0.07;
const LOCK_MAX_M = 600;
const LOCK_KEEP_RAD = 0.11;
const LOCK_SWITCH_RAD = 0.02;
const BAD_CELL = 1 | 2 | 4 | 8 | 16;
const SLOT_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'];
const BASE_CLASSES = new Set(['powerplant', 'poweredbuilding', 'silo', 'commtower']);
const ADJ_CLASSES = new Set(['turret']);
const PRODUCERS = new Set(['recycler', 'factory', 'armory']);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function idle() {
  return { fwd: 0, strafe: 0, turn: 0, pitch: 0, jump: false };
}

function deployData(u) {
  return u.data.TrackedDeployableClass || u.data.DeployableClass || {};
}

function terminalOf(u) {
  return chainTerminal({ data: u.data });
}

function deployTime(u, fallback) {
  const d = u.data.TrackedDeployableClass || u.data.DeployableClass || {};
  return numOf(d, 'timeDeploy', fallback);
}

function flag(v, fallback) {
  if (v == null || String(v).trim() === '') return fallback;
  return !/^(0|false)$/i.test(String(v).trim());
}

/**
 * Deploy rule of a craft that deploys in place (TurretTank, Artillery and
 * other DeployableClass craft; MorphTankClass craft morph). Null for craft
 * that deploy into a building (recycler, scavenger) or cannot deploy.
 * DeployableClass (guide 3809-3840): timeDeploy / timeUndeploy default 5 s,
 * heightDeploy 0, canAttackWhenDeployed true, canAttackWhenUndeployed true
 * except TurretTank (false).
 */
export function deployRule(data) {
  if (!data || data.DeployBuildingClass || data.ScavengerClass || data.ConstructionRigClass) return null;
  const sec = data.DeployableClass || data.TrackedDeployableClass;
  const morph = !!data.MorphTankClass;
  if (!sec && !morph) return null;
  const d = sec || {};
  const turretTank = chainTerminal({ data }) === 'turrettank' || !!data.TurretTankClass;
  return {
    morph,
    time: numOf(d, 'timeDeploy', 5),
    untime: numOf(d, 'timeUndeploy', 5),
    height: numOf(d, 'heightDeploy', 0),
    fireDown: flag(d.canAttackWhenDeployed, true),
    fireUp: flag(d.canAttackWhenUndeployed, !turretTank),
    soundDeploy: String(d.soundDeploy || ''),
    soundUndeploy: String(d.soundUndeploy || ''),
  };
}

/** Which buildRequire rules a building's site must pass. */
export function buildRules(data) {
  const go = data.GameObjectClass || {};
  const raw = String(go.buildRequire || '').toUpperCase();
  const term = chainTerminal({ data });
  const rules = new Set(raw.replace(/[^NFAB]/g, '').split(''));
  if (!raw) {
    rules.add('F');
    if (BASE_CLASSES.has(term)) rules.add('B');
    if (ADJ_CLASSES.has(term)) rules.add('A');
  }
  if (rules.has('N')) rules.clear();
  return rules;
}

export function createCommands(opts) {
  const { root, units, world, economy, catalog, spawn, retire, note } = opts;
  const buildFx = opts.buildFx || null;
  const onMorph = opts.onMorph || (() => {});
  const looseScrap = opts.looseScrap || null;
  const onOrder = opts.onOrder || (() => {});
  // Start downloading a model the order will need (main.js prefetch).
  const prefetch = opts.prefetch || (() => {});
  // Unit voices (voices.js): the ODF's AI Unit Messages; optional.
  const voices = opts.voices || null;
  const speak = (u, key) => { if (voices) voices.say(u, key); };
  const speakFactory = (u, key) => { if (voices) voices.sayFactory(u, key); };
  // F1-F10 unit groups (groups.js); optional so the menu works without them.
  const groups = opts.groups || null;
  const db = catalog.db;

  const panel = el('aside', 'vt-xp-cmd');
  panel.hidden = true;
  const head = el('div', 'vt-xp-cmd-head', 'Command');
  const rows = el('ol', 'vt-xp-cmd-list');
  const foot = el('div', 'vt-xp-cmd-foot', '');
  panel.append(head, rows, foot);
  root.append(panel);

  // Selection ring and build grid live in the raw-space world group.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x7fe08a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
  );
  ring.visible = false;
  ring.renderOrder = 5;
  world.worldGroup.add(ring);
  const grid = new THREE.Group();
  world.worldGroup.add(grid);
  const cellGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const okMat = new THREE.MeshBasicMaterial({ color: 0x3d9a4a, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  const badMat = new THREE.MeshBasicMaterial({ color: 0xc23b3b, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  const cellPool = [];

  let level = 'closed';             // closed | units | commands | build | point
  let selected = null;              // unit
  let squad = null;                 // { n } while a group (F1-F10) is selected
  let pending = null;               // { kind: 'go' | 'site', stem? }
  let siteYaw = 0;
  let held = null;                  // last lockOn result, kept while it holds
  const orders = new Map();         // unit id -> order
  const usedPools = new Set();      // pool uid with an extractor or a scavenger bound to it
  const settling = new Set();       // pool uid while its extractor loads

  const pools = (world.mapData.objects || [])
    .filter((o) => o && o.kind === 'scrap_pool')
    .map((o) => ({ uid: o.uid, x: o.x, z: o.z }));

  // ---- lists -----------------------------------------------------------------------
  function team() {
    const me = units.player();
    return me ? me.team : 1;
  }

  /** Commandable units in slot order: recycler, factory, armory, constructor, then the rest. */
  function roster() {
    const me = units.player();
    const rank = (u) => {
      const t = terminalOf(u);
      if (t === 'recycler' || t === 'recyclervehicle') return 0;
      if (t === 'factory') return 1;
      if (t === 'armory') return 2;
      if (t === 'constructionrig') return 3;
      if (t === 'scavenger') return 4;
      return 5;
    };
    return units.living()
      .filter((u) => u.team === team() && u !== me && !u.occupied
        && ((u.role === 'vehicle' && !u.empty) || PRODUCERS.has(terminalOf(u))))
      .sort((a, b) => rank(a) - rank(b) || a.id - b.id)
      .slice(0, SLOT_KEYS.length);
  }

  function commandsFor(u) {
    const t = terminalOf(u);
    const out = [];
    if (PRODUCERS.has(t)) {
      out.push({ label: 'Build', kind: 'build' });
      return out;
    }
    out.push({ label: 'Go', kind: 'go' });
    if (u.data.DeployBuildingClass) out.push({ label: 'Deploy', kind: 'deploy' });
    const rule = deployRule(u.data);
    if (rule) {
      const down = isDown(u);
      if (rule.morph) out.push({ label: down ? 'Unmorph' : 'Morph', kind: 'toggleDeploy' });
      else out.push({ label: down ? 'Undeploy' : 'Deploy', kind: 'toggleDeploy' });
    }
    if (u.data.ConstructionRigClass) out.push({ label: 'Build', kind: 'build' });
    // CMD_UPGRADE (guide 830, 983): a ConstructionRig upgrades the target.
    if (u.data.ConstructionRigClass) out.push({ label: 'Upgrade', kind: 'upgrade' });
    if (u.data.ScavengerClass) out.push({ label: 'Scavenge', kind: 'scavenge' });
    if (!u.data.DeployBuildingClass) out.push({ label: 'Follow', kind: 'follow' });
    if (!u.data.DeployBuildingClass && !u.data.ConstructionRigClass && !u.data.ScavengerClass) {
      out.push({ label: 'Attack', kind: 'attack' });
    }
    out.push({ label: 'Stop', kind: 'stop' });
    return out;
  }

  /** The ODF entry a unit upgrades to, if it has one. */
  function upgradeOf(v) {
    const name = (v.data.GameObjectClass || {}).upgradeName;
    return name ? odfEntry(db, stemOf(name)) : null;
  }

  function haveRequired(data) {
    const go = data.GameObjectClass || {};
    const mine = units.living().filter((u) => u.team === team());
    for (let i = 1; i <= 6; i++) {
      const need = go['requireName' + i];
      if (!need) continue;
      const key = String(need).toLowerCase();
      const ok = mine.some((u) => {
        const g = u.data.GameObjectClass || {};
        return [g.classLabel, g.baseName, stemOf(u.odf)].some((v) => v && String(v).toLowerCase().startsWith(key));
      });
      if (!ok) {
        const found = odfEntry(db, key + '_vsr') || odfEntry(db, key);
        return 'Needs ' + (found ? unitNameOf(found) : key);
      }
    }
    return '';
  }

  /** Constructor build items: ConstructionRigClass buildItemN. */
  function siteItems(u) {
    const rig = u.data.ConstructionRigClass || {};
    return Object.keys(rig)
      .map((k) => ({ k, m: /^buildItem(\d+)$/i.exec(k) }))
      .filter((r) => r.m && rig[r.k])
      .sort((a, b) => Number(a.m[1]) - Number(b.m[1]))
      .map((r) => {
        const stem = stemOf(rig[r.k]);
        const found = odfEntry(db, stem);
        if (!found) return null;
        const go = found.data.GameObjectClass || {};
        return {
          stem, found, name: unitNameOf(found),
          cost: economy.priceOf(u.team, numOf(go, 'scrapCost', 0)), time: numOf(go, 'buildTime', 10),
          missing: haveRequired(found.data),
        };
      })
      .filter(Boolean);
  }

  // ---- menu ------------------------------------------------------------------------
  function row(key, text, meta, disabled) {
    const li = el('li', 'vt-xp-cmd-row' + (disabled ? ' is-off' : ''));
    li.append(el('kbd', '', key), el('span', 'vt-xp-cmd-name', text));
    if (meta) li.append(el('span', 'vt-xp-cmd-meta', meta));
    return li;
  }

  function keyLabel(i) {
    return i === 9 ? '0' : String(i + 1);
  }

  function paint() {
    panel.hidden = level === 'closed';
    if (panel.hidden) return;
    rows.replaceChildren();
    if (level === 'units') {
      head.textContent = 'Units';
      const list = roster();
      list.forEach((u, i) => {
        const o = orders.get(u.id);
        rows.append(row(keyLabel(i), u.name, o ? o.label : ''));
      });
      if (!list.length) rows.append(row('', 'No units', 'Start a base from the Build panel (B)', true));
      foot.textContent = '1-0 select · Tab cancel';
    } else if (level === 'commands' && selected) {
      const count = squad ? 1 + squadOf(selected).length : 0;
      head.textContent = squad
        ? `F${squad.n + 1} · ${selected.name}${count > 1 ? ' ×' + count : ''}`
        : selected.name;
      commandsFor(selected).forEach((c, i) => rows.append(row(keyLabel(i), c.label)));
      const o = orders.get(selected.id) || economy.orderOf(selected);
      foot.textContent = (o ? (o.label || ('Building ' + o.name)) + ' · ' : '')
        + (canMove(selected) && !deploying(selected) ? 'Space orders at the reticle · ' : '') + 'Tab back';
    } else if (level === 'build' && selected) {
      head.textContent = selected.name + ' · Build';
      const bank = economy.scrap(selected.team);
      const items = selected.data.ConstructionRigClass ? siteItems(selected) : economy.itemsOf(selected);
      items.slice(0, SLOT_KEYS.length).forEach((it, i) => {
        const off = !!it.missing || bank < it.cost;
        rows.append(row(keyLabel(i), it.name, it.missing || `${it.cost} scrap · ${it.time}s`, off));
      });
      foot.textContent = `Scrap ${Math.floor(bank)} · Tab back`;
    } else if (level === 'point') {
      head.textContent = pending && pending.kind === 'site' ? 'Place ' + pending.name
        : pending && pending.kind === 'follow' ? 'Follow whom?'
          : pending && pending.kind === 'attack' ? 'Attack what?'
            : pending && pending.kind === 'upgrade' ? 'Upgrade what?' : 'Go where?';
      foot.textContent = pending && pending.kind === 'site'
        ? 'Click or Space on a green site · wheel turns · Tab cancel'
        : 'Click or Space at the reticle · Tab cancel';
    }
  }

  function open() {
    level = 'units';
    paint();
  }

  function close() {
    level = 'closed';
    pending = null;
    squad = null;
    if (groups) groups.clearSelection();
    clearGrid();
    paint();
  }

  function select(u) {
    selected = u;
    squad = null;
    if (groups) groups.clearSelection();
    level = 'commands';
    paint();
    speak(u, selectKey(u));
  }

  /** The select line for what `u` is doing (guide, AI Unit Message):
   * Wait idle, Go on Go or heading to a pool (GoObject), Follow, Attack,
   * Pickup collecting scrap, Deploy while deploying, User1 for a
   * constructor at work; a producer says User1 while building, User2 when
   * it cannot build (no power), else Wait. */
  function selectKey(u) {
    if (PRODUCERS.has(terminalOf(u))) {
      const job = economy.orderOf(u);
      return !job ? 'selectWaitMsg' : job.paused ? 'selectUser2Msg' : 'selectUser1Msg';
    }
    const o = orders.get(u.id);
    const st = u.deploy && u.deploy.state;
    if (st === 'deploying' || st === 'undeploying' || deploying(u)) return 'selectDeployMsg';
    if (!o) return 'selectWaitMsg';
    if (o.kind === 'go' || o.kind === 'scavenge') return 'selectGoMsg';
    if (o.kind === 'follow') return 'selectFollowMsg';
    if (o.kind === 'attack') return 'selectAttackMsg';
    if (o.kind === 'collect') return 'selectPickupMsg';
    if (o.kind === 'build' || o.kind === 'upgrade') return 'selectUser1Msg';
    return 'selectOtherMsg';
  }

  /** A unit the player can link to by looking at it and pressing Space
   * (menu_action): a crewed vehicle of the player's team, not the flown
   * ship, or one of its producers (recycler, factory, armory). Other
   * buildings and gun towers are picked from the menu (` 1-0). */
  function canLink(u) {
    if (!u || !u.alive || u.team !== team() || u === units.player() || u.occupied) return false;
    return PRODUCERS.has(terminalOf(u)) || (u.role === 'vehicle' && !u.empty);
  }

  /** Space on a linked unit: select it. A producer opens on its build
   * list, its only command. */
  function selectUnit(u) {
    if (!canLink(u)) return false;
    select(u);
    if (PRODUCERS.has(terminalOf(u))) {
      level = 'build';
      paint();
    }
    return true;
  }

  /** A unit that takes Go (not a building). */
  function canMove(u) {
    return !!u && commandsFor(u).some((c) => c.kind === 'go');
  }

  /** A unit is selected and no menu command waits for a point: where the
   * player looks is an order Space can give (resolveLook). */
  function directing() {
    return !!selected && selected.alive && (level === 'commands' || level === 'build');
  }

  /** control.group.toggleN: select group n's units (its first unit's
   * commands; Go, Follow, Attack, Stop and Deploy go to all of them), or
   * deselect it. */
  function toggleGroup(n) {
    if (!groups) return;
    const on = groups.toggle(n);
    const members = on >= 0 ? groups.members(n).filter((u) => u.alive) : [];
    if (!members.length) {
      if (on >= 0) groups.clearSelection();
      squad = null;
      if (level !== 'closed') close();
      return;
    }
    selected = members[0];
    squad = { n };
    pending = null;
    clearGrid();
    level = 'commands';
    paint();
    speak(selected, selectKey(selected));
  }

  /** The other living units an order to `u` also goes to (its group). */
  function squadOf(u) {
    if (!squad || u !== selected) return [];
    return groups.members(squad.n).filter((m) => m !== u && m.alive);
  }

  function back() {
    // A producer's command list holds only Build: step past it.
    if (level === 'build' && selected && PRODUCERS.has(terminalOf(selected))) level = 'units';
    else if (level === 'point' || level === 'build') level = 'commands';
    else if (level === 'commands') level = 'units';
    else level = 'closed';
    pending = null;
    clearGrid();
    paint();
  }

  // ---- orders ----------------------------------------------------------------------
  function give(u, order) {
    if (!u) return;
    orders.set(u.id, order);
    u.input = idle();
  }

  function stop(u) {
    const o = orders.get(u.id);
    if (o && (o.kind === 'build' || o.kind === 'upgrade') && o.stage === 'travel') economy.refund(u.team, o.cost);
    if (o && o.pool) usedPools.delete(o.pool.uid);
    if (o && o.job) o.job.cancel();
    if (o && (o.kind === 'deploy' || (o.kind === 'scavenge' && o.stage === 'deploy'))) u.ship.setDeployed(false);
    orders.delete(u.id);
    u.input = idle();
  }

  // ---- in-place deploy / morph ------------------------------------------------------
  /** Deployed or deploying (the target state). */
  function isDown(u) {
    const st = u.deploy && u.deploy.state;
    return st === 'down' || st === 'deploying';
  }

  /** Deploy (on) or undeploy a DeployableClass craft, or morph a
   * MorphTankClass craft. Deployables stand still from the order until
   * undeployed (guide: "becoming stationary while deployed"). Morph craft
   * switch at once and play their clip at its own length (calibrated: the
   * DeployableClass 5 s default was not confirmed for MorphTank). */
  function setDeploy(u, on) {
    const rule = deployRule(u.data);
    if (!rule) return false;
    if (!u.deploy) u.deploy = { state: 'up', t: 0, k: 0 };
    if (on === isDown(u)) return true;
    const at = u.body;
    if (buildFx) buildFx.sound(soundStem(on ? rule.soundDeploy : rule.soundUndeploy), at.x, at.y, at.z);
    if (rule.morph) {
      u.ship.setDeployed(on);
      u.deploy.state = on ? 'down' : 'up';
      onMorph(u);
      return true;
    }
    u.ship.setDeployed(on, on ? rule.time : rule.untime);
    u.deploy.state = on ? 'deploying' : 'undeploying';
    u.deploy.t = on ? rule.time : rule.untime;
    u.deployLock = true;
    return true;
  }

  function stepDeploys(dt) {
    for (const u of units.living()) {
      const d = u.deploy;
      if (!d || (d.state !== 'deploying' && d.state !== 'undeploying')) continue;
      const rule = deployRule(u.data);
      d.t -= dt;
      const total = d.state === 'deploying' ? rule.time : rule.untime;
      const k = total > 0 ? Math.max(0, d.t) / total : 0;
      d.k = d.state === 'deploying' ? 1 - k : k;
      // heightDeploy: the hull settles to its deployed height.
      if (u.ship.body && rule.height) u.ship.body.position.y = rule.height * d.k;
      if (d.t <= 0) {
        d.state = d.state === 'deploying' ? 'down' : 'up';
        if (d.state === 'up') u.deployLock = false;
        // deployedMsg / packedMsg: "fully Deployed" / "fully Undeployed".
        speak(u, d.state === 'down' ? 'deployedMsg' : 'packedMsg');
      }
    }
  }

  /** ScavengerClass (guide 5727-5745): a scavenger holds up to scrapHold
   * and moves what fits into the scrap bar at once (doDrop false), keeps
   * collecting until the hold is full, and plays soundPickup. An idle AI
   * scavenger goes for the nearest loose scrap. */
  function stepScavengers() {
    if (!looseScrap) return;
    const me = units.player ? units.player() : null;
    for (const u of units.living()) {
      const sc = u.data.ScavengerClass;
      if (!sc || u.role !== 'vehicle' || u.scripted) continue;
      const cap = numOf(sc, 'scrapHold', 20);
      u.hold = u.hold || 0;
      if (u.hold > 0) {
        const info = economy.census(u.team);
        const free = Math.max(0, (info.max || 0) - economy.scrap(u.team));
        const t = Math.min(free, u.hold);
        if (t > 0) { economy.grant(u.team, t); u.hold -= t; }
      }
      if (u.hold >= cap) continue;
      const p = looseScrap.near(u.body.x, u.body.z, PICKUP_M + (u.ship.radius || 3) * 0.5);
      if (p) {
        u.hold += looseScrap.take(p);
        if (buildFx) buildFx.sound(soundStem(sc.soundPickup || 'suck.wav'), u.body.x, u.body.y, u.body.z);
      }
      if (u !== me && !orders.has(u.id) && u.hold < cap) {
        const q = looseScrap.near(u.body.x, u.body.z, COLLECT_RANGE);
        if (q) give(u, { kind: 'collect', label: 'Collecting scrap', piece: q });
      }
    }
  }

  /** May `u` fire now (canAttackWhenDeployed / canAttackWhenUndeployed)? */
  function canAttack(u) {
    const rule = deployRule(u.data);
    if (!rule) return true;
    const st = (u.deploy && u.deploy.state) || 'up';
    if (st === 'down') return rule.fireDown;
    if (st === 'up') return rule.fireUp;
    return false;
  }

  /** Start the Build effect for `odf` at raw (x, z) built by `u`. */
  function fxAt(u, odf, x, z, yaw, time, extra) {
    if (!buildFx) return null;
    const y = world.probe(x, z, u.body.y).height;
    return buildFx.start(Object.assign({
      odf, x, y, z, yaw, team: u.team, time, look: buildLook(u.data, u.odf), builder: u,
    }, extra || {}));
  }

  function command(u, kind) {
    if (kind === 'go' || kind === 'follow' || kind === 'attack' || kind === 'upgrade') {
      pending = { kind };
      level = 'point';
    } else if (kind === 'stop') {
      stop(u);
      squadOf(u).forEach(stop);
      speak(u, 'stopMsg');
      close();
      return;
    } else if (kind === 'deploy') {
      if (deploy(u)) { close(); return; }
    } else if (kind === 'toggleDeploy') {
      if (toggleDeploy(u)) { close(); return; }
    } else if (kind === 'scavenge') {
      if (scavenge(u)) { close(); return; }
    } else if (kind === 'build') {
      level = 'build';
    }
    paint();
  }

  /** Deploy or undeploy (morph or unmorph) `u` and its group. */
  function toggleDeploy(u) {
    const down = !isDown(u);
    if (!setDeploy(u, down)) return false;
    squadOf(u).forEach((m) => { if (deployRule(m.data) && isDown(m) !== down) setDeploy(m, down); });
    // No line of its own in the guide: the order fallback, otherMsg.
    speak(u, 'otherMsg');
    return true;
  }

  function deploy(u) {
    if (!u || !u.alive || !u.data.DeployBuildingClass) return false;
    // Once only: a second Deploy while it unfolds would build a second building.
    const busy = orders.get(u.id);
    if (busy && busy.kind === 'deploy') return false;
    const name = stemOf(u.data.DeployBuildingClass.deployName || '');
    if (!odfEntry(db, name)) {
      note('No deploy building for ' + u.name);
      return false;
    }
    stop(u);
    const t = deployTime(u, 10);
    // The vehicle unfolds (its deploy clip over timeDeploy); the building
    // replaces it once the clip ends, with no Build effect: "The Building is
    // constructed after the Deploy animation finishes, and replaces this
    // object's Handle" (guide, DeployBuildingClass). The unfolded pose is the
    // building's own.
    u.ship.setDeployed(true, t);
    deploySound(u);
    // The building's model downloads during the unfold.
    prefetch(name);
    give(u, { kind: 'deploy', label: 'Deploying', t, into: name });
    note(u.name + ' deploying');
    // user1Msg: "ordered to do USTATE", used by DeployBuilding (ivrecy:
    // "Deploying underway").
    speak(u, 'user1Msg');
    return true;
  }

  /** The vehicle's soundDeploy, once, where it stands. */
  function deploySound(u) {
    if (buildFx) buildFx.sound(soundStem(deployData(u).soundDeploy), u.body.x, u.body.y, u.body.z);
  }

  function freePool(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const p of pools) {
      if (usedPools.has(p.uid)) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) { best = p; bestD = d; }
    }
    return best;
  }

  /** The free pool a scavenger's Go at raw `point` would scavenge, if any. */
  function poolNear(point) {
    const p = freePool(point.x, point.z);
    return p && Math.hypot(p.x - point.x, p.z - point.z) < POOL_SNAP_M ? p : null;
  }

  function scavenge(u, at) {
    const p = at ? freePool(at.x, at.z) : freePool(u.body.x, u.body.z);
    if (!p) {
      note('No free scrap pool');
      return false;
    }
    stop(u);
    usedPools.add(p.uid);
    prefetch(stemOf(u.data.ScavengerClass.deployClass || ''));
    give(u, { kind: 'scavenge', label: 'To pool', pool: p, stage: 'travel', t: deployTime(u, 5) });
    // goObjectMsg: "ordered to Goto an Object" (the pool).
    speak(u, 'goObjectMsg');
    return true;
  }

  // ---- build sites -----------------------------------------------------------------
  /** Legality of a site for `stem` at raw (x, z): { ok, reason, cells }. */
  function siteCheck(stem, x, z, radius) {
    const found = odfEntry(db, stem);
    const cells = [];
    if (!found) return { ok: false, reason: 'Unknown building', cells };
    const rules = buildRules(found.data);
    const g = world.cellGrid();
    const r = Math.max(g.size * 0.5, (radius || 10) * FOOT_FRAC);
    const c0x = Math.floor((x - g.x0) / g.size);
    const c0z = Math.floor((z - g.z0) / g.size);
    const span = Math.ceil(r / g.size) + 1;
    const standing = units.living().filter((u) => u.role !== 'vehicle' && u.role !== 'pilot' && u.role !== 'powerup');
    let ok = true;
    let reason = '';
    for (let i = -span; i <= span; i++) {
      for (let j = -span; j <= span; j++) {
        const cx = g.x0 + (c0x + i + 0.5) * g.size;
        const cz = g.z0 + (c0z + j + 0.5) * g.size;
        // Every cell the footprint circle overlaps.
        const ex = Math.max(0, Math.abs(cx - x) - g.size * 0.5);
        const ez = Math.max(0, Math.abs(cz - z) - g.size * 0.5);
        if (Math.hypot(ex, ez) >= r) continue;
        let good = true;
        if (rules.has('F') || rules.size) {
          const bits = world.cellBits(cx, cz);
          if (bits & BAD_CELL) { good = false; reason = reason || 'Not flat'; }
          if (!world.probe(cx, cz, 0).inBounds) { good = false; reason = reason || 'Off the map'; }
        }
        if (good && standing.some((u) => Math.hypot(u.body.x - cx, u.body.z - cz) < (u.ship.radius || 6) * FOOT_FRAC + g.size * 0.5)) {
          good = false;
          reason = reason || 'Occupied';
        }
        if (good && pools.some((p) => Math.hypot(p.x - cx, p.z - cz) < POOL_CLEAR_M)) {
          good = false;
          reason = reason || 'On a scrap pool';
        }
        if (!good) ok = false;
        cells.push({ x: cx, z: cz, ok: good, size: g.size });
      }
    }
    const mine = units.living().filter((u) => u.team === team());
    if (rules.has('B')) {
      const rec = mine.find((u) => terminalOf(u) === 'recycler');
      if (!rec || Math.hypot(rec.body.x - x, rec.body.z - z) > BASE_RADIUS) { ok = false; reason = reason || 'Outside the base'; }
    }
    if (rules.has('A')) {
      const near = mine.some((u) => u.role !== 'vehicle' && u.role !== 'pilot' && Math.hypot(u.body.x - x, u.body.z - z) < ADJACENT_M);
      if (!near) { ok = false; reason = reason || 'Must be next to a building'; }
    }
    return { ok, reason, cells };
  }

  function clearGrid() {
    for (const m of cellPool) m.visible = false;
  }

  function drawGrid(cells) {
    while (cellPool.length < cells.length) {
      const m = new THREE.Mesh(cellGeo, okMat);
      m.renderOrder = 4;
      grid.add(m);
      cellPool.push(m);
    }
    cellPool.forEach((m, i) => {
      const c = cells[i];
      if (!c) { m.visible = false; return; }
      const half = c.size * 0.5;
      let h = -Infinity;
      for (const [dx, dz] of [[-half, -half], [half, -half], [-half, half], [half, half], [0, 0]]) {
        h = Math.max(h, world.probe(c.x + dx, c.z + dz, 0).height);
      }
      m.material = c.ok ? okMat : badMat;
      m.position.set(c.x, h + 0.25, c.z);
      m.scale.set(c.size * 0.92, 1, c.size * 0.92);
      m.visible = true;
    });
  }

  // ---- build delivery ------------------------------------------------------------
  const drops = new Map();          // unit id -> drop-out glide

  /** Place a finished unit at the producer's hp_vehicle and glide it out to
   * the dropoff point: DropoffDX/DZ along the hardpoint's own frame
   * (guide 4170-4178). Hardpoints face their local -Z in the converted
   * models, the convention the weapons already fire along. */
  /** Where a producer builds: its hp_vehicle (raw), the hardpoint's
   * heading, and the dropoff point DropoffDX/DZ along it. */
  function padOf(prod) {
    const d = prod.data;
    const fac = d.ArmoryClass || d.FactoryClass || {};
    const dx = numOf(fac, 'DropoffDX', 0);
    const dz = numOf(fac, 'DropoffDZ', DROPOFF_DZ);
    const hp = prod.ship.worldPointOf('hp_vehicle');
    let sx = prod.body.x;
    let sz = prod.body.z;
    let sy = null;
    let hx = Math.cos(prod.body.yaw);
    let hz = Math.sin(prod.body.yaw);
    if (hp) {
      sx = hp.x; sz = -hp.z;              // raw +Z is scene -Z
      // The unit is built on the ground at the build point: the producer's
      // own deck under hp_vehicle (the node itself floats up to 7.6 m above
      // it on the ISDF Recycler), else the terrain.
      sy = deckUnder(prod, sx, sz, hp.y + 0.5);
      const f = prod.ship.worldForwardOf('hp_vehicle');
      const n = Math.hypot(f.x, f.z);
      if (n > 1e-3) { hx = f.x / n; hz = -f.z / n; }
    }
    // Engine X is right of Z-forward; right of raw heading (hx, hz) is (hz, -hx).
    const ex = sx + hx * dz + hz * dx;
    const ez = sz + hz * dz - hx * dx;
    return { fac, sx, sy, sz, ex, ez, yaw: Math.atan2(ez - sz, ex - sx) };
  }

  const deckRay = new THREE.Raycaster();
  const _down = new THREE.Vector3(0, -1, 0);
  const _from = new THREE.Vector3();
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  /** Ground under raw (x, z) below fromY: the first visible surface of the
   * producer's mesh, else the terrain, whichever is higher. */
  function deckUnder(prod, x, z, fromY) {
    const terrain = world.probe(x, z, fromY).height;
    const body = prod && prod.ship && prod.ship.body;
    if (!body) return terrain;
    deckRay.set(_from.set(x, fromY, -z), _down);
    deckRay.far = Math.max(0, fromY - terrain + 0.5);
    // Sprites (ship lights, flares) need the camera to raycast and are no
    // deck: only meshes count.
    deckRay.camera = world.camera;
    const hit = deckRay.intersectObject(body, true).find((h) => h.object.isMesh && !h.object.isSprite && shown(h.object));
    return hit ? Math.max(terrain, hit.point.y) : terrain;
  }

  /** Hover height of a unit to be built (0 for ground units). */
  function altitudeOf(odf) {
    const found = odfEntry(db, stemOf(odf));
    const model = catalog.modelFor ? catalog.modelFor(odf) : null;
    if (!found || found.bucket !== 'Vehicle' || !model) return 0;
    return profileFrom(model.drive, found.data).setAltitude || 0;
  }

  // Factory / recycler orders in progress: order -> Build effect job on the pad.
  const factoryJobs = new Map();

  function stepFactories() {
    if (!buildFx) return;
    for (const u of units.living()) {
      if (!u.data.FactoryClass || u.data.ArmoryClass) continue;
      const o = economy.orderOf(u);
      if (!o || factoryJobs.has(o)) continue;
      const pad = padOf(u);
      const y = (pad.sy != null ? pad.sy : world.probe(pad.sx, pad.sz, u.body.y).height) + altitudeOf(o.odf);
      const job = buildFx.start({
        odf: o.odf, x: pad.sx, y, z: pad.sz, yaw: pad.yaw, team: u.team,
        time: Math.max(0.2, o.time), clock: () => o.elapsed, look: buildLook(u.data, u.odf), builder: u,
        sound: soundStem(pad.fac.soundBuild),
      });
      factoryJobs.set(o, job);
    }
    for (const [o, job] of factoryJobs) {
      if (!o.producer.alive || economy.orderOf(o.producer) !== o) {
        job.cancel();
        factoryJobs.delete(o);
      }
    }
  }

  async function deliver(prod, spec) {
    if (!prod || !prod.alive) return null;
    const job = spec.order ? factoryJobs.get(spec.order) : null;
    if (job) factoryJobs.delete(spec.order);
    const { fac, sx, sy, sz, ex, ez, yaw } = padOf(prod);
    const kick = !/^(0|false)$/i.test(String(fac.KickAllCraft == null ? '1' : fac.KickAllCraft));
    const vehicle = (odfEntry(db, stemOf(spec.odf)) || {}).bucket === 'Vehicle';
    if (buildFx) buildFx.sound(soundStem(fac.soundFinish), sx, sy == null ? prod.body.y : sy, sz);
    // FactoryClass rescueMsg: "finished Building something". The new unit
    // stays quiet.
    speakFactory(prod, 'rescueMsg');
    if (!vehicle || !kick) {
      // Armory pods and non-kicked builds appear at the dropoff point.
      const u = await spawn({ odf: spec.odf, team: spec.team, x: ex, z: ez, yaw, job: 'Building' });
      if (job) job.finish();
      return u;
    }
    const alt = altitudeOf(spec.odf);
    const base = sy == null ? world.probe(sx, sz, prod.body.y).height : sy;
    const u = await spawn({ odf: spec.odf, team: spec.team, x: sx, z: sz, y: base + alt, yaw, job: 'Building' });
    if (job) job.finish();
    if (!u) return null;
    u.body.y = base + (u.profile.setAltitude || 0);
    u.scripted = true;
    // The unit drives out over the producer's deck (it follows the deck's
    // surface under it, then the terrain), sinking at most DROP_DESCENT off
    // an edge. The Explorer has no building collision, so the deck is read
    // from the producer's mesh (renderer choice).
    const len = Math.hypot(ex - sx, ez - sz);
    drops.set(u.id, { sx, sz, ex, ez, len, prod, t: 0 });
    return u;
  }

  function stepDrops(dt) {
    for (const [id, d] of drops) {
      const u = units.get(id);
      if (!u || !u.alive) { drops.delete(id); continue; }
      d.t += dt;
      const k = d.len > 0.1 ? Math.min(1, (d.t * DROP_SPEED) / d.len) : 1;
      const x = d.sx + (d.ex - d.sx) * k;
      const z = d.sz + (d.ez - d.sz) * k;
      const alt = u.profile.setAltitude || 0;
      const rest = deckUnder(d.prod && d.prod.alive ? d.prod : null, x, z, u.body.y - alt + 1.5) + alt;
      u.body.x = x;
      u.body.z = z;
      u.body.y = rest >= u.body.y ? rest : Math.max(rest, u.body.y - DROP_DESCENT * dt);
      if (k >= 1) {
        const ux = (d.ex - d.sx) / (d.len || 1);
        const uz = (d.ez - d.sz) / (d.len || 1);
        u.body.vx = ux * DROP_SPEED;
        u.body.vz = uz * DROP_SPEED;
        u.body.vy = 0;
        u.body.vFwd = DROP_SPEED;
        u.scripted = false;
        drops.delete(id);
      }
    }
  }

  // ---- AI driving ------------------------------------------------------------------
  /** Steer toward raw (tx, tz); true once inside `arrive`. */
  function drive(u, tx, tz, arrive) {
    const dx = tx - u.body.x;
    const dz = tz - u.body.z;
    const d = Math.hypot(dx, dz);
    if (d <= arrive) {
      u.input = idle();
      return true;
    }
    const err = wrap(Math.atan2(dz, dx) - u.body.yaw);
    const turn = clamp(err * 2.5, -1, 1);
    const aligned = Math.max(0, 1 - Math.abs(err) / 1.1);
    const fwd = clamp(d / 25, 0.3, 1) * aligned;
    u.input = { fwd, strafe: 0, turn, pitch: 0, jump: false };
    return false;
  }

  /** Replace `u` with `odf`: load the new unit first, then retire the
   * old one in the same tick, so there is never a frame with neither (the
   * download used to fall between them). `job` names the chip's line. */
  async function swapInto(u, odf, x, z, yaw, job) {
    const b = await spawn({ odf, x, z, yaw, team: u.team, job });
    retire(u);
    return b;
  }

  function update(dt) {
    stepDrops(dt);
    stepFactories();
    stepDeploys(dt);
    stepScavengers();
    // Used pools, rebuilt each frame: a scavenger's order holds one, so does
    // an extractor standing on it (or loading onto it). A pool whose order
    // was stopped or whose extractor died is free again.
    usedPools.clear();
    for (const o of orders.values()) if (o.pool) usedPools.add(o.pool.uid);
    for (const uid of settling) usedPools.add(uid);
    for (const u of units.living()) {
      if (terminalOf(u) !== 'extractor') continue;
      for (const p of pools) if (Math.hypot(p.x - u.body.x, p.z - u.body.z) < POOL_CLEAR_M) usedPools.add(p.uid);
    }
    for (const [id, o] of orders) {
      const u = units.get(id);
      if (!u || !u.alive) {
        if (o.pool) usedPools.delete(o.pool.uid);
        if ((o.kind === 'build' || o.kind === 'upgrade') && o.stage === 'travel' && u) economy.refund(u.team, o.cost);
        if (o.job) o.job.cancel();
        orders.delete(id);
        continue;
      }
      u.attackReady = false;
      if (o.kind === 'go') {
        if (drive(u, o.x, o.z, ARRIVE_M)) orders.delete(id);
      } else if (o.kind === 'follow' || o.kind === 'attack') {
        const t = o.target;
        if (!t || !t.alive) {
          orders.delete(id);
          u.input = idle();
          // killedMsg: "the unit's current ATTACK target is dead" (killed,
          // not removed from play).
          if (o.kind === 'attack' && t && !t.removed && !(t.hp > 0)) speak(u, 'killedMsg');
          continue;
        }
        if (o.kind === 'follow') {
          drive(u, t.body.x, t.body.z, FOLLOW_M);
        } else {
          const dist = Math.hypot(t.body.x - u.body.x, t.body.z - u.body.z);
          const rule = deployRule(u.data);
          const anchor = rule && !rule.morph && !rule.fireUp;
          if (anchor) {
            // A turret tank closes to range undeployed, stops and deploys,
            // fires once deployed, and undeploys to follow a target that
            // leaves range.
            const st = (u.deploy && u.deploy.state) || 'up';
            if (dist > ATTACK_RANGE) {
              if (st !== 'up') { if (isDown(u)) setDeploy(u, false); u.input = idle(); }
              else drive(u, t.body.x, t.body.z, ATTACK_RANGE * 0.8);
              continue;
            }
            if (st === 'up' && dist > ATTACK_RANGE * 0.8 && !o.anchored) {
              drive(u, t.body.x, t.body.z, ATTACK_RANGE * 0.8);
              continue;
            }
            u.input = idle();
            o.anchored = true;
            if (!isDown(u)) setDeploy(u, true);
            const point = t.ship.rig.getWorldPosition(new THREE.Vector3());
            point.y += 1;
            u.attackPoint = point;
            if (u.ship.hardpointGroups().length) u.ship.aimAtWorldPoint(point);
            u.attackReady = st === 'down' && canAttack(u);
            continue;
          }
          if (dist > ATTACK_RANGE * 0.8) drive(u, t.body.x, t.body.z, ATTACK_RANGE * 0.8);
          else {
            // In range: hold and face the target.
            const err = wrap(Math.atan2(t.body.z - u.body.z, t.body.x - u.body.x) - u.body.yaw);
            u.input = { fwd: 0, strafe: 0, turn: clamp(err * 2.5, -1, 1), pitch: 0, jump: false };
            const point = t.ship.rig.getWorldPosition(new THREE.Vector3());
            point.y += 1;
            u.attackPoint = point;
            if (u.ship.hardpointGroups().length) u.ship.aimAtWorldPoint(point);
            u.attackReady = dist <= ATTACK_RANGE && Math.abs(err) < ATTACK_FIRE_ERR;
          }
        }
      } else if (o.kind === 'deploy') {
        u.input = idle();
        o.t -= dt;
        if (o.t <= 0 && !o.swapping) {
          // The order stays while the building loads (the vehicle holds its
          // unfolded pose and takes no other order), and goes with the swap.
          o.swapping = true;
          o.label = 'Deploying (loading model)';
          const name = u.name;
          // deployedMsg: "fully Deployed", from the vehicle as it hands over.
          speak(u, 'deployedMsg');
          swapInto(u, o.into, u.body.x, u.body.z, u.body.yaw, 'Deploying').then((b) => {
            if (orders.get(id) === o) orders.delete(id);
            if (b) note(name + ' deployed');
            if (selected === u) {
              // The selection follows the vehicle into its building, out of
              // the group. A menu still open on it moves to the building's
              // list; a closed menu stays closed.
              selected = b;
              squad = null;
              if (groups) groups.clearSelection();
              if (level !== 'closed') {
                level = !b ? 'units' : PRODUCERS.has(terminalOf(b)) ? 'build' : 'commands';
                paint();
              }
            }
          });
        }
      } else if (o.kind === 'scavenge') {
        const off = numOf(u.data.ScavengerClass, 'deployOffset', 4.5);
        if (o.stage === 'travel') {
          if (drive(u, o.pool.x, o.pool.z, off + 2)) {
            // Unfold onto the pool; the extractor replaces the scavenger when
            // the clip ends (no Build effect, as for a DeployBuilding).
            o.stage = 'deploy';
            o.label = 'Deploying';
            u.ship.setDeployed(true, o.t);
            deploySound(u);
          }
        } else {
          u.input = idle();
          o.t -= dt;
          if (o.t <= 0 && !o.swapping) {
            const into = stemOf(u.data.ScavengerClass.deployClass || '');
            if (!odfEntry(db, into)) { orders.delete(id); note('No extractor for ' + u.name); continue; }
            // Kept while the extractor loads, as for a DeployBuilding.
            o.swapping = true;
            o.label = 'Deploying (loading model)';
            const yaw = Math.atan2(o.pool.z - u.body.z, o.pool.x - u.body.x);
            const name = u.name;
            const wasSel = selected === u;
            settling.add(o.pool.uid);
            swapInto(u, into, o.pool.x, o.pool.z, yaw, 'Deploying').then((b) => {
              if (orders.get(id) === o) orders.delete(id);
              settling.delete(o.pool.uid);
              if (b) note(name + ' deployed on a pool');
              if (wasSel) { selected = null; level = level === 'closed' ? 'closed' : 'units'; paint(); }
            });
          }
        }
      } else if (o.kind === 'collect') {
        if (o.piece.taken || (u.hold || 0) >= numOf(u.data.ScavengerClass || {}, 'scrapHold', 20)) {
          orders.delete(id);
          u.input = idle();
        } else drive(u, o.piece.x, o.piece.z, 1);
      } else if (o.kind === 'upgrade') {
        const t = o.target;
        if (!t || !t.alive) {
          if (o.stage === 'travel') economy.refund(u.team, o.cost);
          if (o.job) o.job.cancel();
          orders.delete(id);
          u.input = idle();
          continue;
        }
        if (o.stage === 'travel') {
          if (drive(u, t.body.x, t.body.z, (t.ship.radius || 8) * FOOT_FRAC + WORK_M)) {
            o.stage = 'build';
            o.label = 'Upgrading ' + t.name;
            o.left = o.time;
            const rig = u.data.ConstructionRigClass || {};
            o.job = fxAt(u, o.stem, t.body.x, t.body.z, t.body.yaw, o.time, { sound: soundStem(rig.soundBuild) });
          }
        } else {
          u.input = idle();
          o.left -= dt;
          if (o.left <= 0) {
            orders.delete(id);
            const at = { x: t.body.x, z: t.body.z, yaw: t.body.yaw };
            const team = t.team;
            // Load the upgraded building first, then retire the old one,
            // so the site is never empty while it downloads.
            spawn({ odf: o.stem, x: at.x, z: at.z, yaw: at.yaw, team, job: 'Upgrading' }).then((b) => {
              if (!t.removed) retire(t);
              if (o.job) o.job.finish();
              if (buildFx) buildFx.sound(soundStem((u.data.ConstructionRigClass || {}).soundFinish), at.x, u.body.y, at.z);
              if (b) note(o.name + ' ready');
            });
          }
        }
      } else if (o.kind === 'build') {
        if (o.stage === 'travel') {
          if (drive(u, o.x, o.z, o.radius + WORK_M)) {
            o.stage = 'build';
            o.label = 'Building ' + o.name;
            o.left = o.time;
            const rig = u.data.ConstructionRigClass || {};
            o.job = fxAt(u, o.stem, o.x, o.z, o.yaw, o.time, { sound: soundStem(rig.soundBuild) });
          }
        } else {
          u.input = idle();
          o.left -= dt;
          if (o.left <= 0) {
            orders.delete(id);
            spawn({ odf: o.stem, x: o.x, z: o.z, yaw: o.yaw, team: u.team, job: 'Building' }).then((b) => {
              if (o.job) o.job.finish();
              if (buildFx) buildFx.sound(soundStem((u.data.ConstructionRigClass || {}).soundFinish), o.x, u.body.y, o.z);
              if (b) note(o.name + ' built');
            });
          }
        }
      }
    }
    if (level === 'point' && pending && pending.kind === 'site' && pending.preview) {
      const c = pending.preview;
      drawGrid(siteCheck(pending.stem, c.x, c.z, pending.radius).cells);
    }
    if (selected && selected.alive && level !== 'closed') {
      const r = (selected.ship.radius || 4) * 0.9;
      ring.scale.set(r, 1, r);
      ring.position.set(selected.body.x, world.probe(selected.body.x, selected.body.z, selected.body.y).height + 0.3, selected.body.z);
      ring.visible = true;
    } else ring.visible = false;
    if (level !== 'closed') paint();
  }

  // ---- input -----------------------------------------------------------------------
  /** Keys for this frame; `consume(code)` returns true once per press. */
  function keys(consume) {
    if (consume('Backquote')) {
      if (level === 'closed') open();
      else close();
    }
    if (consume('Tab')) back();
    // bzgame_keys.cfg: F1-F10 control.group.toggleN, Ctrl+F1-F10 control.group.moveN.
    if (groups) {
      for (let n = 0; n < 10; n++) {
        if (consume('Ctrl+F' + (n + 1)) && selected && selected.alive) {
          if (groups.move(selected, n)) {
            note(`${selected.name} to F${n + 1}`);
            // The moved unit leaves the selected group: the menu keeps it alone.
            if (squad && squad.n !== n) { squad = null; groups.clearSelection(); }
          } else if (groups.groupOf(selected) !== n) note(`F${n + 1} is full`);
          paint();
        }
        if (consume('F' + (n + 1))) toggleGroup(n);
      }
    }
    const slot = SLOT_KEYS.findIndex((k) => consume(k));
    if (slot >= 0) {
      if (level === 'closed' || level === 'units') {
        const u = roster()[slot];
        if (u) select(u);
        else open();
      } else if (level === 'commands' && selected) {
        const c = commandsFor(selected)[slot];
        if (c) command(selected, c.kind);
      } else if (level === 'build' && selected) {
        pickBuild(slot);
      }
    }
    if (selected && level !== 'closed' && consume('KeyC')) {
      let done = false;
      if (selected.data.DeployBuildingClass) done = deploy(selected);
      else if (selected.data.ScavengerClass) done = scavenge(selected);
      else if (deployRule(selected.data)) done = toggleDeploy(selected);
      // An order that went through closes the menu; a refused one keeps it.
      if (done) close();
      else paint();
      return true;
    }
    return false;
  }

  function pickBuild(slot) {
    const u = selected;
    if (u.data.ConstructionRigClass) {
      const it = siteItems(u)[slot];
      if (!it) return;
      if (it.missing) { note(it.missing); return; }
      if (economy.scrap(u.team) < it.cost) { note('Not enough scrap'); return; }
      pending = { kind: 'site', stem: it.stem, name: it.name, cost: it.cost, time: it.time, radius: 10, preview: null };
      level = 'point';
    } else {
      const it = economy.itemsOf(u)[slot];
      if (!it) return;
      const why = economy.queueAt(u, it.stem);
      note(why || ('Building ' + it.name));
      if (!why) {
        // FactoryClass reloadMsg: "ordered to Build something".
        speakFactory(u, 'reloadMsg');
        close();
        return;
      }
    }
    paint();
  }

  /** The reticle point while a command waits (raw coords), for the ghost
   * and grid. `radius` is the ghost's bounding radius once loaded. */
  function preview(rawPoint, radius) {
    if (!pending || pending.kind !== 'site') return null;
    pending.preview = rawPoint;
    if (radius) pending.radius = radius;
    return rawPoint ? siteCheck(pending.stem, rawPoint.x, rawPoint.z, pending.radius) : null;
  }

  /**
   * What a click at raw `point` would order, for the order markers and for
   * act() itself, so the two never disagree: { kind, unit, x, z, target,
   * pool }, kind go | pool | attack | follow | upgrade | none; null when no
   * point command waits (or a build site, which has its own preview).
   */
  function resolve(point, lock) {
    if (level !== 'point' || !pending || !selected || !point) return null;
    const u = selected;
    const kind = pending.kind;
    if (kind === 'go') return pointOrder(u, point, lock);
    if (kind === 'follow' || kind === 'attack' || kind === 'upgrade') {
      // A unit the reticle locks onto wins (lockOn filters it by kind).
      if (lock && lock.kind === kind && lock.unit && lock.unit.alive) {
        const t = lock.unit;
        return { kind, unit: u, x: t.body.x, z: t.body.z, target: t };
      }
      // Else, from the ground point: Attack, the nearest unit of another
      // team; Follow, any unit; Upgrade, the nearest own object with a
      // GameObjectClass upgradeName (guide 1736).
      let best = null;
      let bestD = PICK_M;
      for (const v of units.living()) {
        if (v === u || v.role === 'powerup') continue;
        if (kind === 'attack' && v.team === u.team) continue;
        if (kind === 'upgrade' && (v.team !== u.team || !upgradeOf(v))) continue;
        const d = Math.hypot(v.body.x - point.x, v.body.z - point.z);
        if (d < bestD) { best = v; bestD = d; }
      }
      return best
        ? { kind, unit: u, x: best.body.x, z: best.body.z, target: best }
        : { kind: 'none', want: kind, unit: u, x: point.x, z: point.z };
    }
    return null;
  }

  /** Go to raw `point`: a scavenger sent to a free pool (the pool the
   * reticle locks, else one near the point) scavenges it instead, and a
   * point off the map orders nothing. */
  function pointOrder(u, point, lock) {
    if (u.data.ScavengerClass) {
      const locked = lock && lock.kind === 'pool' && !usedPools.has(lock.pool.uid) ? lock.pool : null;
      const p = locked || poolNear(point);
      if (p) return { kind: 'pool', unit: u, x: p.x, z: p.z, pool: p };
    }
    if (!world.probe(point.x, point.z, 0).inBounds) return { kind: 'none', want: 'go', unit: u, x: point.x, z: point.z };
    return { kind: 'go', unit: u, x: point.x, z: point.z };
  }

  /** On a deploy that a new order would break (recycler unfolding,
   * scavenger settling onto its pool). */
  function deploying(u) {
    const o = orders.get(u.id);
    return !!o && (o.kind === 'deploy' || (o.kind === 'scavenge' && o.stage === 'deploy'));
  }

  /**
   * With a unit selected and no menu command waiting, the order Space would
   * give where the player looks: raw `point` is the reticle point, `lock`
   * this frame's lockOn(). Same shape as resolve(): attack on a locked enemy,
   * pool on a locked (or nearby) free pool for a scavenger, else go. Null
   * for a building or a unit mid-deploy.
   */
  function resolveLook(point, lock) {
    if (!directing() || !point) return null;
    const u = selected;
    if (!canMove(u) || deploying(u)) return null;
    if (lock && lock.kind === 'attack' && lock.unit && lock.unit.alive) {
      const t = lock.unit;
      return { kind: 'attack', unit: u, x: t.body.x, z: t.body.z, target: t };
    }
    return pointOrder(u, point, lock);
  }

  // ---- lock-on ---------------------------------------------------------------------
  const _lc = new THREE.Vector3();
  const _lp = new THREE.Vector3();

  /** Angle (rad) from the ray to a sphere's edge, combat.js's aim-assist
   * measure: the angle to the centre less atan(0.6 r / d). Infinity out of
   * reach or behind. */
  function missOf(origin, dir, centre, radius) {
    _lc.copy(centre).sub(origin);
    const d = _lc.length();
    if (d < 1 || d > LOCK_MAX_M) return Infinity;
    const cos = clamp(_lc.dot(dir) / d, -1, 1);
    if (cos <= 0) return Infinity;
    return Math.acos(cos) - Math.atan2(radius * 0.6, d);
  }

  function unitMiss(origin, dir, u) {
    u.ship.rig.getWorldPosition(_lp);
    _lp.y += Math.min(2.5, (u.ship.radius || 2) * 0.35);
    return missOf(origin, dir, _lp, u.ship.radius || 3);
  }

  function poolMiss(origin, dir, p) {
    _lp.set(p.x, world.groundAt(p.x, p.z), -p.z);
    return missOf(origin, dir, _lp, POOL_CLEAR_M);
  }

  /** What the reticle could lock now, by the menu's state:
   * - a menu command waiting for a unit (Attack / Follow / Upgrade): units
   *   of that kind; for Go with a scavenger, free pools;
   * - a unit selected (directing): own units to link to, enemies when it
   *   has Attack, free pools when it is a scavenger;
   * - nothing selected: own units to link to.
   * The player's ship and the selected unit are never candidates. */
  function lockCandidates() {
    const me = units.player();
    const sel = (level === 'commands' || level === 'build' || level === 'point') && selected && selected.alive ? selected : null;
    const out = [];
    const pools_ = (u) => {
      if (!u || !u.data.ScavengerClass) return;
      for (const p of pools) if (!usedPools.has(p.uid)) out.push({ kind: 'pool', pool: p });
    };
    if (level === 'point') {
      const kind = pending && pending.kind;
      if (kind === 'go') pools_(sel);
      if (kind !== 'follow' && kind !== 'attack' && kind !== 'upgrade') return out;
      for (const v of units.living()) {
        if (v === me || v === sel || !v.ship || !v.ship.rig || v.role === 'powerup') continue;
        if (kind === 'attack' && sel && v.team === sel.team) continue;
        if (kind === 'upgrade' && (!sel || v.team !== sel.team || !upgradeOf(v))) continue;
        out.push({ kind, unit: v });
      }
      return out;
    }
    const order = directing() && canMove(selected) && !deploying(selected) ? selected : null;
    const hits = order && commandsFor(order).some((c) => c.kind === 'attack');
    for (const v of units.living()) {
      if (v === me || v === sel || !v.ship || !v.ship.rig) continue;
      if (canLink(v)) out.push({ kind: 'link', unit: v });
      else if (hits && v.team !== order.team && v.role !== 'powerup') out.push({ kind: 'attack', unit: v });
    }
    pools_(order);
    return out;
  }

  /**
   * The target the reticle's centre ray (scene `origin`, unit `dir`) locks
   * onto: { kind: 'link' | 'attack' | 'follow' | 'upgrade' | 'pool', unit?,
   * pool?, miss }, or null. The candidate nearest the ray inside the cone
   * wins; the last lock holds while it stays inside LOCK_KEEP_RAD and no
   * other beats it by LOCK_SWITCH_RAD. Call once a frame: the line and
   * Space both read the result, so they never disagree.
   */
  function lockOn(origin, dir) {
    let best = null;
    let keep = null;
    for (const c of lockCandidates()) {
      c.miss = c.pool ? poolMiss(origin, dir, c.pool) : unitMiss(origin, dir, c.unit);
      if (!Number.isFinite(c.miss)) continue;
      if (held && c.kind === held.kind && c.unit === held.unit && c.pool === held.pool) keep = c;
      if (!best || c.miss < best.miss) best = c;
    }
    let lock = null;
    if (keep && keep.miss < LOCK_KEEP_RAD && (best === keep || best.miss > keep.miss - LOCK_SWITCH_RAD)) lock = keep;
    else if (best && best.miss < LOCK_CONE_RAD) lock = best;
    held = lock;
    return lock;
  }

  /** Send a resolved go / pool / follow / attack order to the selected
   * unit and its group. A new order stops the old one first, so a pool a
   * scavenger was heading to is freed and a travelling constructor's
   * scrap comes back. */
  function issue(r) {
    const u = r.unit;
    if (r.kind === 'pool') {
      scavenge(u, { x: r.x, z: r.z });
    } else if (r.kind === 'go') {
      const to = (m) => {
        stop(m);
        give(m, { kind: 'go', label: 'Moving', x: r.x, z: r.z });
      };
      to(u);
      squadOf(u).forEach(to);
    } else if (r.kind === 'follow' || r.kind === 'attack') {
      const t = r.target;
      const label = (r.kind === 'attack' ? 'Attacking ' : 'Following ') + t.name;
      stop(u);
      give(u, { kind: r.kind, label, target: t });
      squadOf(u).forEach((m) => {
        if (m === t) return;
        stop(m);
        give(m, { kind: r.kind, label, target: t });
      });
    } else {
      return false;
    }
    // The lead unit answers once for its group. A pool order spoke in
    // scavenge() (goObjectMsg).
    if (r.kind === 'go') speak(u, 'goMsg');
    else if (r.kind === 'attack') speak(u, 'attackMsg');
    else if (r.kind === 'follow') speak(u, r.target === units.player() ? 'followMeMsg' : 'followMsg');
    onOrder(r);
    return true;
  }

  /** Space with a unit selected and no menu command waiting: give the
   * order resolveLook shows, then close the menu. */
  function actLook(point, lock) {
    const r = resolveLook(point, lock);
    if (!r || !issue(r)) return false;
    close();
    return true;
  }

  /** Left click / Space with a command waiting: act at raw `point`, on
   * this frame's `lock` when it holds a unit of the waiting kind. */
  function act(point, lock) {
    if (level !== 'point' || !pending || !selected || !point) return false;
    const u = selected;
    const r = resolve(point, lock);
    if (pending.kind === 'go' || pending.kind === 'follow' || pending.kind === 'attack') {
      if (r.kind === 'none') {
        note(r.want === 'go' ? 'Off the map' : r.want === 'attack' ? 'No enemy there' : 'No unit there');
        return true;
      }
      issue(r);
      close();
    } else if (pending.kind === 'upgrade') {
      const best = r.target || null;
      if (!best) {
        note('Nothing to upgrade there');
        return true;
      }
      const up = upgradeOf(best);
      const go = up.data.GameObjectClass || {};
      const missing = haveRequired(up.data);
      if (missing) { note(missing); return true; }
      const cost = economy.priceOf(u.team, numOf(go, 'scrapCost', 0));
      if (!economy.spend(u.team, cost)) {
        note('Not enough scrap');
        return true;
      }
      stop(u);
      prefetch(stemOf(up.filename));
      give(u, {
        kind: 'upgrade', label: 'To ' + best.name, stage: 'travel', target: best, stem: stemOf(up.filename),
        name: unitNameOf(up), cost, time: Math.max(0.5, numOf(go, 'buildTime', 5)),
      });
      onOrder(r);
      // ConstructionRig USTATE2 line (guide: user2Msg used by ConstructionRig).
      speak(u, 'user2Msg');
      close();
    } else if (pending.kind === 'site') {
      const chk = siteCheck(pending.stem, point.x, point.z, pending.radius);
      if (!chk.ok) {
        note(chk.reason || 'Cannot build there');
        return true;
      }
      const paid = economy.priceOf(u.team, pending.cost);
      if (!economy.spend(u.team, paid)) {
        note('Not enough scrap');
        return true;
      }
      stop(u);
      prefetch(pending.stem);
      give(u, {
        kind: 'build', label: 'To site', stage: 'travel', stem: pending.stem, name: pending.name,
        cost: paid, time: Math.max(0.5, pending.time), x: point.x, z: point.z, yaw: siteYaw, radius: pending.radius,
      });
      // ConstructionRig USTATE line (guide: user1Msg used by ConstructionRig).
      speak(u, 'user1Msg');
      close();
    }
    paint();
    return true;
  }

  // ---- start base ------------------------------------------------------------------
  /** Spawn the player's faction Recycler vehicle at the team's spawn point. */
  async function startBase() {
    const me = units.player();
    if (!me) return 'No player';
    const t = me.team;
    if (units.living().some((u) => u.team === t && ['recycler', 'recyclervehicle'].includes(terminalOf(u)))) {
      return 'This team already has a recycler';
    }
    const race = (stemOf(me.odf)[0] || 'i').toLowerCase();
    const stem = race + 'vrecy_vsr';
    if (!odfEntry(db, stem)) return 'No recycler for this faction';
    const sp = world.spawns.length
      ? world.spawns.slice().sort((a, b) => Math.hypot(a.x - me.body.x, a.z - me.body.z) - Math.hypot(b.x - me.body.x, b.z - me.body.z))[0]
      : { x: me.body.x, z: me.body.z };
    // A little ahead of the spawn, toward the map centre, clear of the pilot.
    const ang = Math.atan2(-sp.z, -sp.x);
    const u = await spawn({ odf: stem, x: sp.x + Math.cos(ang) * 30, z: sp.z + Math.sin(ang) * 30, yaw: ang, team: t, job: 'Start base:' });
    if (!u) return 'Recycler failed to load';
    // Spawned with no producer: it reports in with its idle line.
    speak(u, 'selectWaitMsg');
    return '';
  }

  return {
    el: panel,
    get open() { return level !== 'closed'; },
    get waiting() { return level === 'point'; },
    get placing() { return level === 'point' && pending && pending.kind === 'site' ? pending.stem : null; },
    get selected() { return selected; },
    set siteYaw(v) { siteYaw = v; },
    /** A group button was clicked (group-bar.js). */
    toggleGroup,
    canLink,
    /** Space on a linked unit: select it (a producer opens its build list). */
    selectUnit,
    /** A unit is selected and where the player looks is an order (Space). */
    get directing() { return directing(); },
    /** The unit being ordered (selected, menu open on it), else null. */
    get directed() { return directing() ? selected : null; },
    resolveLook,
    actLook,
    /** This frame's lock-on (see lockOn); call once a frame. */
    lockOn,
    keys,
    act,
    preview,
    update,
    close,
    startBase,
    deliver,
    resolve,
    setDeploy,
    isDown,
    canAttack,
    siteCheck,
    orders,
    deploy,
    /** Units holding an Attack order with a clear shot this frame. */
    attackers() {
      const out = [];
      for (const id of orders.keys()) {
        const u = units.get(id);
        if (u && u.alive && u.attackReady) out.push(u);
      }
      return out;
    },
  };
}
