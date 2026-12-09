/* Loadout bay: mount any weapon that validly fits the driven ship.
 *
 * Hardpoint groups come from the driven VSR ODF (GameObjectClass
 * weaponHardN / weaponNameN / weaponAssaultN) through js/weapons-calc.js,
 * the Weapons Lab's own parser, so the explorer fires the VSR weapons the
 * ODF names. A weapon fits a group when its wpnCategory equals the
 * hardpoint's category (the HP_<CAT> node prefix) and its isAssault equals
 * weaponAssaultN (guide 7106-7118). One mount fills one group: the
 * WeaponPowerup mount loop narrows its candidates to one weapon group
 * (E7, 0x005B57A0..0x005B5A12) and takes the combat half on combat
 * hardpoints, the altName assault half on assault ones. Ammo is ship-wide
 * and a swap leaves it alone (E7: no ammo write on that path).
 * A deployed MorphTank swaps each switchMask hardpoint's weapon for its
 * altName (guide 7082-7083), over whatever the bay mounted.
 *
 * The `lo` URL params are the Weapons Lab's (CAT.flag.stem, CAT.flag.- for
 * an emptied group; js/weapons-calc.js encodeLo / decodeLo), so one link
 * opens the same loadout in both pages. Placed units keep their stock
 * loadout (renderer choice).
 */

import { dataUrl } from './catalog.js';

const HP_ICONS = { GUN: 'gun', CANN: 'cannon', MORT: 'mortar', ROCK: 'rocket', SPEC: 'special', SHIE: 'shield', HAND: 'hand', PACK: 'pack' };
const SLOT_WORDS = { GUN: 'Gun', CANN: 'Cannon', MORT: 'Mortar', ROCK: 'Rocket', SPEC: 'Special', SHIE: 'Shield', HAND: 'Hand', PACK: 'Pack' };
const FACTION_WORDS = { i: 'ISDF', e: 'Hadean', f: 'Scion', c: 'Cerberi' };
const SOURCE_WORDS = {
  other: 'Other armories (a crate or a snipe)',
  community: 'Community packs',
  library: 'All weapons',
};
const STOCK = '__stock';
const EMPTY = '-';

/** The mount rule over js/weapons-calc.js. `available` is false when the
 * classic script is missing; callers then keep the model index groups. */
export function createLoadout(db) {
  const Calc = typeof window !== 'undefined' ? window.VTWeaponsCalc : globalThis.VTWeaponsCalc;
  const calc = Calc && db ? Calc.init(db, null) : null;
  const shooters = new Map();

  function shooterOf(odf, deployed) {
    if (!calc) return null;
    const stem = Calc.stemOf(odf);
    const key = stem + (deployed ? '|d' : '|u');
    if (!shooters.has(key)) shooters.set(key, calc.shooter(stem, { deployed }) || null);
    return shooters.get(key);
  }

  function altOf(stem) {
    const v = stem && calc ? calc.variant(stem) : null;
    return v && v.altName && v.altName !== stem && calc.variant(v.altName) ? v.altName : null;
  }

  function nameOf(stem) {
    const v = stem && calc ? calc.variant(stem) : null;
    return v ? v.name : (stem || '');
  }

  /**
   * Hardpoint groups for a unit: [{ key, category, assault, nodes,
   * weaponOdf, stockOdf, switched }], keyed and ordered as the ODF lists
   * its hardpoints. `unit.mounts` (Map key -> stem | null) overrides the
   * stock weapon; a deployed MorphTank then takes the altName on its
   * switchMask hardpoints. Cached on the unit; null when the calc has no
   * record of the ODF (buildings), so the caller falls back.
   */
  function groupsFor(unit) {
    const deployed = !!(unit.ship && unit.ship.deployed);
    const key = (deployed ? 'd' : 'u') + '|' + (unit.mountsRev || 0);
    if (unit._groupsKey === key) return unit._groups;
    unit._groupsKey = key;
    unit._groups = null;
    const base = shooterOf(unit.odf, false);
    if (!base || !base.hardpoints.length) return null;
    const dep = deployed ? shooterOf(unit.odf, true) : null;
    const byKey = new Map();
    for (const hp of base.hardpoints) {
      const k = Calc.groupKeyOf(hp);
      let g = byKey.get(k);
      if (!g) {
        const mounts = unit.mounts;
        const mounted = mounts && mounts.has(k) ? mounts.get(k) : hp.mounted;
        g = {
          key: k, category: hp.category || 'GUN', assault: !!hp.assault, nodes: [],
          weaponOdf: mounted || '', stockOdf: hp.mounted || '', switched: false,
        };
        byKey.set(k, g);
      }
      g.nodes.push(hp.node);
      const d = dep && dep.hardpoints.find((x) => x.index === hp.index);
      if (d && d.switched) g.switched = true;
    }
    const groups = [...byKey.values()];
    for (const g of groups) {
      if (g.switched && g.weaponOdf) g.weaponOdf = altOf(g.weaponOdf) || g.weaponOdf;
    }
    unit._groups = groups;
    return groups;
  }

  function groupHardpoint(odf, key) {
    const sh = shooterOf(odf, false);
    return sh ? sh.hardpoints.find((hp) => Calc.groupKeyOf(hp) === key) || null : null;
  }

  /** Weapons that fit one group, with their source (home / other /
   * community / library). */
  function options(odf, key) {
    const sh = shooterOf(odf, false);
    const hp = groupHardpoint(odf, key);
    return sh && hp ? calc.mountOptions(sh, hp) : [];
  }

  function fits(odf, key, stem) {
    if (stem == null) return !!groupHardpoint(odf, key);
    return options(odf, key).some((o) => o.stem === stem);
  }

  /**
   * WeaponPowerupClass pickup (E7, the mount loop at 0x005B57A0): the
   * candidates are the groups whose category is the weapon's wpnCategory
   * and whose combat / assault flag has a half (the weapon or its altName
   * twin). One pickup fills one group, with the half that matches it. The
   * engine ranks the candidates (0x005B5860..0x005B5956, not read); we take
   * the first in ODF hardpoint order (calibrated). Returns { key, stem,
   * same } or null when nothing fits (soundReject).
   */
  function pickupFor(unit, stem) {
    const v = stem && calc ? calc.variant(stem) : null;
    if (!v) return null;
    const twin = altOf(stem);
    const halves = v.isAssault ? { assault: stem, combat: twin } : { combat: stem, assault: twin };
    const groups = groupsFor(unit) || [];
    for (const g of groups) {
      const half = g.assault ? halves.assault : halves.combat;
      if (!half || !fits(unit.odf, g.key, half)) continue;
      const held = unit.mounts && unit.mounts.has(g.key) ? unit.mounts.get(g.key) : g.stockOdf;
      return { key: g.key, stem: half, same: held === half };
    }
    return null;
  }

  /** The `lo` params that fit this ship, as a Map key -> stem | null. */
  function readLo(params, odf) {
    const out = new Map();
    if (!calc) return out;
    params.getAll('lo').forEach((piece) => {
      const hit = Calc.decodeLo(piece);
      if (hit && fits(odf, hit.key, hit.stem)) out.set(hit.key, hit.stem);
    });
    return out;
  }

  /** Write the unit's mounts into `url` as `lo` params (stock groups are
   * left out, as in the Lab). */
  function writeLo(url, unit) {
    url.searchParams.delete('lo');
    if (!calc || !unit || !unit.mounts) return;
    [...unit.mounts.keys()].sort().forEach((k) => {
      url.searchParams.append('lo', Calc.encodeLo(k, unit.mounts.get(k)));
    });
  }

  function factionOf(odf) {
    const sh = shooterOf(odf, false);
    return sh ? sh.faction : null;
  }

  return {
    available: !!calc,
    groupsFor,
    pickupFor,
    options,
    fits,
    readLo,
    writeLo,
    nameOf,
    altOf,
    factionOf,
  };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** Lock family of a weapon profile, for the bay's badge. */
export function lockBadgeOf(profile) {
  if (!profile) return '';
  if (profile.id === 'multilock') return 'Multi-lock';
  if (profile.id === 'targeting') return 'TAG';
  if (profile.lockSignature === 'heat') return 'Thermal lock';
  if (profile.lockSignature === 'radar') return 'Radar lock';
  if (profile.lockSignature === 'image') return 'Image lock';
  return '';
}

/**
 * The bay drawer. `opts`:
 *   loadout      createLoadout() result
 *   getUnit()    the driven unit
 *   badgeOf(stem) lock badge text ('' for none)
 *   onMount(unit, key, stem | undefined)  stem undefined = back to stock
 *   onClose()
 *   labUrl(unit) the Weapons Lab link for this loadout
 */
export function createLoadoutBay(stage, opts) {
  const root = el('section', 'vt-xp-loadout');
  root.hidden = true;
  root.setAttribute('aria-label', 'Loadout');
  const titleRow = el('div', 'vt-xp-panel-titlerow');
  const title = el('h2', 'vt-xp-palette-title', 'Loadout');
  const close = el('button', 'vt-xp-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close loadout');
  titleRow.append(title, close);
  const shipLine = el('p', 'vt-xp-loadout-ship');
  const allLabel = el('label', 'vt-xp-setting');
  const all = document.createElement('input');
  all.type = 'checkbox';
  allLabel.append(all, document.createTextNode(' All weapons'));
  const rows = el('div', 'vt-xp-loadout-rows');
  const foot = el('div', 'vt-xp-loadout-foot');
  const stockBtn = el('button', 'vt-xp-chip-btn', 'Stock loadout');
  stockBtn.type = 'button';
  const lab = el('a', 'vt-xp-chip-btn', 'Open in Weapons Lab');
  lab.target = '_blank';
  lab.rel = 'noopener';
  foot.append(stockBtn, lab);
  const note = el('p', 'vt-xp-setting-note', 'P or Esc closes. Ammo is ship-wide and a swap keeps it.');
  root.append(titleRow, shipLine, allLabel, rows, foot, note);
  stage.append(root);

  let focusKey = null;

  function optionText(o) {
    const badge = opts.badgeOf ? opts.badgeOf(o.stem) : '';
    return o.name + (badge ? ' · ' + badge : '');
  }

  function render() {
    const unit = opts.getUnit();
    const lo = opts.loadout;
    rows.replaceChildren();
    if (!unit) return;
    shipLine.textContent = unit.name || unit.odf;
    lab.href = opts.labUrl ? opts.labUrl(unit) : '#';
    const groups = lo.groupsFor(unit) || [];
    if (!groups.length) {
      rows.append(el('p', 'vt-xp-setting-note', 'This ship has no hardpoints the bay can mount.'));
      return;
    }
    const faction = lo.factionOf(unit.odf);
    groups.forEach((g) => {
      const row = el('div', 'vt-xp-loadout-row' + (g.key === focusKey ? ' is-on' : ''));
      row.dataset.key = g.key;
      const icon = document.createElement('img');
      icon.className = 'vt-xp-loadout-icon';
      icon.alt = '';
      icon.src = dataUrl('ui/hud/hp_' + (HP_ICONS[g.category] || 'gun') + '.png');
      const word = (SLOT_WORDS[g.category] || g.category) + (g.nodes.length > 1 ? ' ×' + g.nodes.length : '');
      const label = el('span', 'vt-xp-loadout-label', word);
      const tag = el('span', 'vt-xp-loadout-tag', (g.assault ? 'assault' : 'combat') + (g.switched ? ' · deployed' : ''));
      const select = document.createElement('select');
      select.className = 'vt-xp-loadout-select';
      select.setAttribute('aria-label', word + ' weapon');
      const mounted = unit.mounts && unit.mounts.has(g.key) ? unit.mounts.get(g.key) : undefined;
      const stockName = g.stockOdf ? lo.nameOf(g.stockOdf) : 'empty';
      select.append(new Option('Stock (' + stockName + ')', STOCK));
      select.append(new Option('Empty', EMPTY));
      const list = lo.options(unit.odf, g.key);
      const groupsBySource = new Map();
      list.forEach((o) => {
        if (o.source === 'library' && !all.checked && o.stem !== mounted) return;
        if (!groupsBySource.has(o.source)) {
          const lbl = o.source === 'home'
            ? (FACTION_WORDS[faction] ? FACTION_WORDS[faction] + ' armory and stock' : 'Armories and stock')
            : SOURCE_WORDS[o.source] || o.source;
          const og = document.createElement('optgroup');
          og.label = lbl;
          groupsBySource.set(o.source, og);
        }
        const opt = new Option(optionText(o), o.stem);
        opt.title = o.stem;
        groupsBySource.get(o.source).append(opt);
      });
      ['home', 'other', 'community', 'library'].forEach((src) => {
        if (groupsBySource.has(src)) select.append(groupsBySource.get(src));
      });
      select.value = mounted === undefined ? STOCK : (mounted === null ? EMPTY : mounted);
      select.addEventListener('change', () => {
        const v = select.value;
        if (!v) return;
        opts.onMount(unit, g.key, v === STOCK ? undefined : (v === EMPTY ? null : v));
        render();
      });
      row.append(icon, label, tag, select);
      rows.append(row);
    });
    const focusRow = focusKey && rows.querySelector(`[data-key="${CSS.escape(focusKey)}"] select`);
    if (focusRow) focusRow.focus();
  }

  close.addEventListener('click', () => hide());
  all.addEventListener('change', render);
  stockBtn.addEventListener('click', () => {
    const unit = opts.getUnit();
    if (!unit) return;
    (opts.loadout.groupsFor(unit) || []).forEach((g) => opts.onMount(unit, g.key, undefined));
    render();
  });
  root.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      e.stopPropagation();
      hide();
    }
  });

  function show(key) {
    focusKey = key || null;
    root.hidden = false;
    render();
    if (!focusKey) close.focus();
  }

  function hide() {
    if (root.hidden) return;
    root.hidden = true;
    if (opts.onClose) opts.onClose();
  }

  return {
    el: root,
    show,
    hide,
    render,
    get open() { return !root.hidden; },
  };
}
