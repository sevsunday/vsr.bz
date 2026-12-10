/* Makeshift base: scrap bank, one order per producer, charge when the build
 * starts, constructor / factory / armory / recycler menus from the ODF build
 * items. Regen follows the measured bands (red 2/s, yellow 1/s, green 1/3 s).
 * max scrap = 40 while a recycler stands, plus 20 per extractor.
 * Regen starts with the team's first planted pool (regenStep): until then
 * the recycler's 40 seed and loose scrap are all there is.
 */

import { stemOf, unitNameOf, chainTerminal, numOf, odfEntry, normOdf } from './catalog.js';

const LANES = {
  recycler: 'recycler',
  factory: 'factory',
  armory: 'armory',
  constructionrig: 'constructor',
};

// Class defaults for GameObjectClass powerCost when the ODF sets none
// (guide 1646 base 0): PoweredBuilding and every class under it draw 1
// (guide 5401-5411), the Recycler 0 (5589), PowerPlant gives 3 and a
// power lung 1 (5480-5489), TurretCraft (gun towers) draws 1 (6751).
const POWER_DEFAULTS = {
  powerplant: -3,
  powerlung: -1,
  recycler: 0,
  turret: 1,
  powered: 1,
  armory: 1,
  barracks: 1,
  bomberbay: 1,
  commbunker: 1,
  commtower: 1,
  factory: 1,
  jammer: 1,
  sensor: 1,
  motionsensor: 1,
  shieldtower: 1,
  supplydepot: 1,
  techcenter: 1,
  teleportal: 1,
};

/** Power an object draws (negative: supplies): its powerCost, else its
 * class default. */
export function powerCostOf(data) {
  const go = (data && data.GameObjectClass) || {};
  const own = numOf(go, 'powerCost', NaN);
  if (Number.isFinite(own)) return own;
  return POWER_DEFAULTS[chainTerminal({ data })] || 0;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function itemsOf(data) {
  const out = [];
  const take = (section) => {
    if (!section) return;
    Object.keys(section).forEach((key) => {
      const m = /^buildItem(\d+)$/i.exec(key);
      if (!m || !section[key]) return;
      out.push({ n: Number(m[1]), stem: stemOf(section[key]) });
    });
  };
  take(data.FactoryClass);
  take(data.ConstructionRigClass);
  Object.keys(data).filter((k) => /^ArmoryGroup\d+$/.test(k)).forEach((k) => take(data[k]));
  take(data.ArmoryClass);
  out.sort((a, b) => a.n - b.n);
  const seen = new Set();
  return out.filter((row) => {
    if (seen.has(row.stem)) return false;
    seen.add(row.stem);
    return true;
  });
}

function bandRate(scrap, pools, upgrades) {
  const red = 20 * upgrades;
  const yellow = 20 * Math.max(0, pools - upgrades);
  if (scrap < red) return 2;
  if (scrap < red + yellow) return 1;
  return 1 / 3;
}

/**
 * One regen step for a team bank. Regen waits for the team's first
 * extractor (bank.generating latches then and stays on, even if every pool
 * is later lost): per the user's description of the game, where the opening
 * 40 scrap does not regrow until a scavenger plants a pool. Not an engine
 * read.
 */
export function regenStep(bank, info, dt) {
  if (info.pools > 0) bank.generating = true;
  if (!bank.generating || !(info.max > 0)) return bank.scrap;
  const rate = bandRate(bank.scrap, info.pools, info.upgrades);
  bank.scrap = Math.min(info.max, bank.scrap + rate * dt);
  return bank.scrap;
}

export function createEconomy(root, catalog, units) {
  // Teams whose builds cost nothing (console cheat bzfree, cheats.js).
  const freeTeams = new Set();
  const priceOf = (team, cost) => (freeTeams.has(team) ? 0 : cost);
  const teams = {
    1: { scrap: 0, orders: [] },
    2: { scrap: 0, orders: [] },
  };
  const panel = el('aside', 'vt-xp-build');
  panel.hidden = true;
  const titleRow = el('div', 'vt-xp-panel-titlerow');
  titleRow.append(el('h2', 'vt-xp-palette-title', 'Build'));
  const closeBtn = el('button', 'vt-xp-close', '\u00d7');
  closeBtn.type = 'button';
  closeBtn.title = 'Close (Esc)';
  closeBtn.setAttribute('aria-label', 'Close');
  titleRow.append(closeBtn);
  const scrapLine = el('p', 'vt-xp-scrap', '');
  const list = el('div', 'vt-xp-palette-list');
  const status = el('p', 'vt-xp-palette-note', 'Place a recycler, then build from it.');
  panel.append(titleRow, scrapLine, list, status);
  root.append(panel);
  closeBtn.addEventListener('click', () => { panel.hidden = true; });

  let onSpawn = async () => {};
  // Called with the ODF of each queued order, so its model can download
  // during the build time instead of after it.
  let onQueue = () => {};
  let onStartBase = null;
  const startBtn = el('button', 'vt-xp-chip', 'Start base');
  startBtn.type = 'button';
  startBtn.title = 'Drive your faction’s Recycler onto the field at your spawn point';
  startBtn.addEventListener('click', () => { if (onStartBase) onStartBase(); });

  function census(team) {
    const live = units.living().filter((u) => u.team === team);
    const recycler = live.find((u) => chainTerminal({ data: u.data }) === 'recycler');
    const pools = live.filter((u) => chainTerminal({ data: u.data }) === 'extractor');
    const upgrades = pools.filter((u) => numOf(u.data.ExtractorClass, 'scrapDelay', 1) <= 0.5).length;
    let supply = 0;
    let demand = 0;
    live.forEach((u) => {
      const cost = powerCostOf(u.data);
      if (cost < 0) supply += -cost;
      else demand += cost;
    });
    return {
      recycler,
      pools: pools.length,
      upgrades,
      max: (recycler ? 40 : 0) + 20 * pools.length,
      powered: supply >= demand,
      supply,
      demand,
    };
  }

  function producer(team) {
    const player = units.player();
    const live = units.living().filter((u) => u.team === team);
    const near = live
      .map((u) => ({ u, lane: LANES[chainTerminal({ data: u.data })] || '' }))
      .filter((row) => row.lane);
    if (player) {
      const closest = near.slice().sort((a, b) => {
        const da = Math.hypot(a.u.body.x - player.body.x, a.u.body.z - player.body.z);
        const db = Math.hypot(b.u.body.x - player.body.x, b.u.body.z - player.body.z);
        return da - db;
      })[0];
      if (closest && Math.hypot(closest.u.body.x - player.body.x, closest.u.body.z - player.body.z) < 80) return closest;
    }
    return near[0] || null;
  }

  function requirementMet(team, data) {
    const go = data.GameObjectClass || {};
    for (let i = 1; i <= 6; i++) {
      const text = go['requireText' + i];
      if (!text) continue;
      const need = String(text).replace(/^build\s+/i, '').toLowerCase();
      const have = units.living().some((u) => u.team === team && u.name.toLowerCase().includes(need));
      if (!have) return String(text);
    }
    return '';
  }

  // The drawer repaints only when what it shows changes: rebuilding the
  // list every frame detached buttons between press and release, so no
  // click ever landed (Start base and every build card were dead).
  let painted = '';
  function paint(force) {
    const team = (units.player() && units.player().team) || 1;
    const info = census(team);
    const bank = teams[team];
    const prodNow = producer(team);
    const mine = units.living().filter((u) => u.team === team);
    const key = [team, Math.floor(bank.scrap), info.max, info.pools, info.powered ? 1 : 0, mine.length,
      mine.map((u) => u.id).join(','), prodNow ? prodNow.u.id : '', bank.orders.map((o) => o.producer.id + o.odf).join(','),
      freeTeams.has(team) ? 1 : 0].join('|');
    if (!force && key === painted) return;
    painted = key;
    scrapLine.textContent = info.recycler || info.pools
      ? `Scrap ${Math.floor(bank.scrap)} / ${info.max} · pools ${info.pools} · power ${info.supply - info.demand}`
      : 'No recycler yet. Start a base, or place one from Add object.';
    list.replaceChildren();
    const hasRecycler = units.living().some((u) => u.team === team
      && ['recycler', 'recyclervehicle'].includes(chainTerminal({ data: u.data })));
    if (!hasRecycler) list.append(startBtn);
    const prod = prodNow;
    if (!prod) {
      status.textContent = 'Place a recycler, factory, armory or constructor.';
      return;
    }
    status.textContent = `${prod.u.name} · ${prod.lane}`;
    const busy = bank.orders.find((o) => o.producer === prod.u);
    itemsOf(prod.u.data).forEach((item) => {
      const found = odfEntry(catalog.db, item.stem);
      if (!found) return;
      const go = found.data.GameObjectClass || {};
      const cost = priceOf(team, numOf(go, 'scrapCost', 0));
      const time = numOf(go, 'buildTime', 5);
      const missing = requirementMet(team, found.data);
      const btn = el('button', 'vt-xp-card', '');
      btn.type = 'button';
      btn.append(el('span', 'vt-xp-card-name', unitNameOf(found)));
      btn.append(el('span', 'vt-xp-card-meta', missing || `${cost} scrap · ${time}s`));
      btn.disabled = !!busy || !!missing || bank.scrap < cost || !info.powered && powerCostOf(found.data) > 0;
      btn.addEventListener('click', () => queue(team, prod, found, cost, time));
      list.append(btn);
    });
    if (busy) {
      const cancel = el('button', 'vt-xp-chip is-on', `Cancel ${busy.name}`);
      cancel.type = 'button';
      cancel.addEventListener('click', () => cancelOrder(busy));
      list.prepend(cancel);
    }
  }

  function queue(team, prod, found, cost, time) {
    const bank = teams[team];
    if (bank.orders.some((o) => o.producer === prod.u)) return;
    if (bank.scrap < cost) return;
    bank.scrap -= cost;
    onQueue(found.filename);
    bank.orders.push({
      team,
      lane: prod.lane,
      producer: prod.u,
      odf: found.filename,
      name: unitNameOf(found),
      cost,
      time: Math.max(0.5, time),
      elapsed: 0,
      refund: prod.lane === 'armory' ? 0 : 0.5,
    });
    paint(true);
  }

  function cancelOrder(order) {
    const bank = teams[order.team];
    bank.scrap += order.cost * order.refund;
    bank.orders = bank.orders.filter((o) => o !== order);
    paint(true);
  }

  function update(dt) {
    for (const team of [1, 2]) {
      const info = census(team);
      const bank = teams[team];
      if (info.recycler && !bank.seeded) {
        bank.scrap = Math.max(bank.scrap, Math.min(40, info.max));
        bank.seeded = true;
      }
      regenStep(bank, info, dt);
      // A producer that draws power (GameObjectClass powerCost, guide 1646)
      // stops building while its team is short ("Unable to build something,
      // such as No Power", FactoryClass selectUser2Msg).
      bank.orders.forEach((order) => {
        const draws = powerCostOf(order.producer.data) > 0;
        order.paused = draws && !info.powered;
        if (!order.paused) order.elapsed += dt;
      });
      // A producer that died or deployed away drops its order.
      bank.orders = bank.orders.filter((o) => o.producer.alive);
      const done = bank.orders.filter((o) => o.elapsed >= o.time);
      bank.orders = bank.orders.filter((o) => o.elapsed < o.time);
      // The producer places the unit at its hp_vehicle (commands.deliver).
      done.forEach((order) => {
        onSpawn({ odf: order.odf, team: order.team, producer: order.producer, order });
      });
    }
    if (!panel.hidden) paint();
  }

  return {
    el: panel,
    toggle() { panel.hidden = !panel.hidden; if (!panel.hidden) paint(true); },
    close() { panel.hidden = true; },
    get isOpen() { return !panel.hidden; },
    update,
    scrap(team) { return teams[team] ? teams[team].scrap : 0; },
    powered(team) { return census(team).powered; },
    onSpawn(fn) { onSpawn = fn; },
    onQueue(fn) { onQueue = fn; },
    onStartBase(fn) { onStartBase = fn; },
    census,
    itemsOf(unit) {
      return itemsOf(unit.data).map((item) => {
        const found = odfEntry(catalog.db, item.stem);
        if (!found) return null;
        const go = found.data.GameObjectClass || {};
        return {
          stem: item.stem,
          found,
          name: unitNameOf(found),
          cost: priceOf(unit.team, numOf(go, 'scrapCost', 0)),
          time: numOf(go, 'buildTime', 5),
          missing: requirementMet(unit.team, found.data),
        };
      }).filter(Boolean);
    },
    /** Queue `stem` at a factory-type producer (recycler, factory, armory);
     * returns '' or the reason it was refused. */
    queueAt(unit, stem) {
      const lane = LANES[chainTerminal({ data: unit.data })];
      const item = this.itemsOf(unit).find((i) => i.stem === stem);
      if (!lane || !item) return 'Cannot build that here';
      if (item.missing) return item.missing;
      const bank = teams[unit.team];
      if (bank.orders.some((o) => o.producer === unit)) return 'Already building';
      if (bank.scrap < item.cost) return 'Not enough scrap';
      queue(unit.team, { u: unit, lane }, item.found, item.cost, item.time);
      return '';
    },
    /** The team's queued build orders (read-only; the group bar's fill). */
    orders(team) { return teams[team] ? teams[team].orders : []; },
    orderOf(unit) {
      const bank = teams[unit.team];
      return bank ? bank.orders.find((o) => o.producer === unit) || null : null;
    },
    /** Take `cost` scrap now (a constructor's site); false if short. */
    spend(team, cost) {
      const price = priceOf(team, cost);
      if (!teams[team] || teams[team].scrap < price) return false;
      teams[team].scrap -= price;
      return true;
    },
    /** Scrap a build of `cost` takes from `team` now (0 under bzfree). */
    priceOf,
    /** Console cheat bzfree for `team`. */
    setFree(team, on) {
      if (on) freeTeams.add(team);
      else freeTeams.delete(team);
      paint(true);
    },
    refund(team, amount) {
      if (teams[team]) teams[team].scrap += amount;
    },
    grant(team, amount) {
      const info = census(team);
      teams[team].scrap = Math.min(info.max || 40, teams[team].scrap + amount);
    },
  };
}
