/* The game's top bar: BasePanel and GroupPanel (bzgame_base.cfg,
 * bzgame_group.cfg).
 *
 * Layout, in the cfg's 640 x 480 reference pixels (scaled by --vt-xp-scale
 * in css/explorer.css, renderer choice: the strip is centred):
 * - BasePanel at Pos(5, 5), 232 x 54: Power (38 x 50, icon_base and the
 *   "%+d" power balance under it), then Nav (~) and Base1-3 (1, 2, 3), each
 *   a 38 x 54 button 9 px to the right of the last, with a 13 px label,
 *   a 32 x 32 icon and a 32 x 5 HULLGAUGE light under it.
 * - GroupPanel 5 px right of it, 398 x 54: ten 38 x 54 buttons F1-F10, 2 px
 *   apart. Each: 13 px label, 32 x 32 icon, ten 2 x 5 health lights under
 *   the icon (Light1 at the icon's left + 1, 1 px below; Light6 and Light8
 *   one extra px right), and a SQUAREGAUGE build fill over the icon.
 *
 * Content:
 * - Power is supply - demand (economy census).
 * - Base1-3 are the team's recycler, factory and armory with their health.
 *   The cfg gives all three icon_base_recy; the Explorer shows the factory
 *   and armory icons on slots 2 and 3 (renderer choice).
 * - A group shows its first unit's icon (GameObjectClass unitIcon, else
 *   icon_<baseName>; guide 1164-1166) and one light per unit, HULLGAUGE
 *   green / yellow / red by health (the hud.js thresholds).
 * - The build fill shows a recycler or factory order's progress on the
 *   group the unit will join (groups.bestFor at paint time; renderer
 *   choice, the engine's build-to-group link was not read).
 * - The selected group is drawn pressed (the cfg's TOGGLE style).
 */

import { HULL_BAD, HULL_WARN } from './hud.js';
import { GROUP_COUNT, GROUP_SIZE } from './groups.js';

const BASE_ICONS = ['icon_base_recy', 'icon_base_fact', 'icon_base_armo'];
const BASE_TERMINALS = ['recycler', 'factory', 'armory'];
const BUILD_LANES = new Set(['recycler', 'factory']);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function terminal(u) {
  const chain = u && u.data && u.data.inheritanceChain;
  return Array.isArray(chain) && chain.length ? String(chain[chain.length - 1]).toLowerCase() : '';
}

function hullClass(frac) {
  if (frac < HULL_BAD) return 'is-bad';
  if (frac < HULL_WARN) return 'is-warn';
  return 'is-ok';
}

/** The group-panel icon name a unit asks for: unitIcon, else
 * icon_<baseName>, baseName defaulting to the ODF name. */
export function unitIconName(odf, data) {
  const go = (data && data.GameObjectClass) || {};
  const clean = (v) => String(v || '').trim().replace(/"/g, '').toLowerCase();
  const icon = clean(go.unitIcon).replace(/\.(tga|dds|png)$/, '');
  if (icon) return icon;
  const base = clean(go.baseName) || clean(odf).replace(/\.odf$/, '');
  return 'icon_' + base;
}

/**
 * @param {HTMLElement} root   the HUD element
 * @param {object} opts
 * @param {(name: string) => string} opts.iconUrl   icon name -> URL, '' if not baked
 * @param {(n: number) => void} opts.onToggle       a group button was clicked
 */
export function createGroupBar(root, opts) {
  const bar = el('div', 'vt-xp-groupbar');
  bar.setAttribute('aria-label', 'Base and unit groups');

  // ---- BasePanel ------------------------------------------------------------
  const base = el('div', 'vt-xp-basepanel');
  const power = el('div', 'vt-xp-power');
  const powerIcon = el('img', 'vt-xp-gb-icon');
  powerIcon.alt = '';
  const powerText = el('span', 'vt-xp-power-text', '+0');
  power.append(powerIcon, powerText);
  power.title = 'Power';

  function button(label, cls) {
    const b = el('button', 'vt-xp-gb-btn ' + (cls || ''));
    b.type = 'button';
    b.tabIndex = -1;
    const lab = el('span', 'vt-xp-gb-label', label);
    const back = el('span', 'vt-xp-gb-back');
    const icon = el('img', 'vt-xp-gb-icon');
    icon.alt = '';
    icon.hidden = true;
    const text = el('span', 'vt-xp-gb-text', '');
    back.append(icon, text);
    b.append(lab, back);
    return { b, back, icon, text };
  }

  const nav = button('~', 'is-inert');
  nav.b.title = 'Nav';
  const slots = BASE_TERMINALS.map((t, i) => {
    const btn = button(String(i + 1), 'is-inert');
    const light = el('span', 'vt-xp-gb-hull');
    const fill = el('span', 'vt-xp-gb-hull-fill');
    light.append(fill);
    btn.back.append(light);
    return { ...btn, light, fill, terminal: t, iconName: BASE_ICONS[i] };
  });
  base.append(power, nav.b, ...slots.map((s) => s.b));

  // ---- GroupPanel -----------------------------------------------------------
  const groupPanel = el('div', 'vt-xp-grouppanel');
  const groups = [];
  for (let n = 0; n < GROUP_COUNT; n++) {
    const btn = button('F' + (n + 1));
    const lights = [];
    const row = el('span', 'vt-xp-gb-lights');
    for (let i = 0; i < GROUP_SIZE; i++) {
      const l = el('span', 'vt-xp-gb-light');
      lights.push(l);
      row.append(l);
    }
    const fill = el('span', 'vt-xp-gb-fill');
    fill.hidden = true;
    btn.back.append(row, fill);
    btn.b.addEventListener('click', () => { if (opts.onToggle) opts.onToggle(n); });
    groups.push({ ...btn, lights, fill });
    groupPanel.append(btn.b);
  }
  bar.append(base, groupPanel);
  root.append(bar);

  function setIcon(img, text, name, fallback) {
    const url = name ? opts.iconUrl(name) : '';
    if (url) {
      if (img.dataset.src !== url) { img.src = url; img.dataset.src = url; }
      img.hidden = false;
      text.textContent = '';
    } else {
      img.hidden = true;
      text.textContent = fallback || '';
    }
  }

  const powerUrl = opts.iconUrl('icon_base');
  if (powerUrl) powerIcon.src = powerUrl;
  setIcon(nav.icon, nav.text, 'icon_base_nav', 'Nav');

  let last = '';

  /**
   * @param {object|null} s  { groups, living, team, census, orders, iconFor(odf) }
   */
  function update(s) {
    if (!s) { bar.hidden = true; last = ''; return; }
    bar.hidden = false;
    const g = s.groups;
    const team = s.team;
    // Repaint key: group membership and health, base health, power, orders.
    const hp = (u) => (u && u.maxHp ? Math.round(10 * u.hp / u.maxHp) : -1);
    const keyParts = [g.rev, g.selected, s.census ? s.census.supply - s.census.demand : 0];
    const baseUnits = BASE_TERMINALS.map((t) => s.living.find((u) => u.team === team && terminal(u) === t) || null);
    baseUnits.forEach((u) => keyParts.push(u ? u.id + ':' + hp(u) : '-'));
    for (let n = 0; n < GROUP_COUNT; n++) keyParts.push(g.members(n).map(hp).join(','));
    const fills = new Map();
    (s.orders || []).forEach((o) => {
      if (!BUILD_LANES.has(o.lane)) return;
      const n = g.bestFor(o.odf);
      if (n < 0 || fills.has(n)) return;
      fills.set(n, { frac: Math.max(0, Math.min(1, o.elapsed / o.time)), odf: o.odf });
    });
    for (const [n, f] of fills) keyParts.push(n + '@' + Math.round(f.frac * 32));
    const key = keyParts.join('|');
    if (key === last) return;
    last = key;

    const bal = s.census ? Math.round(s.census.supply - s.census.demand) : 0;
    powerText.textContent = (bal >= 0 ? '+' : '') + bal;
    power.classList.toggle('is-short', bal < 0);

    slots.forEach((slot, i) => {
      const u = baseUnits[i];
      slot.b.classList.toggle('is-empty', !u);
      setIcon(slot.icon, slot.text, u ? slot.iconName : '', '');
      slot.light.hidden = !u;
      if (u) {
        const f = u.maxHp ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 0;
        slot.fill.style.width = (100 * f).toFixed(1) + '%';
        slot.fill.className = 'vt-xp-gb-hull-fill ' + hullClass(f);
        slot.b.title = u.name;
      } else slot.b.title = '';
    });

    for (let n = 0; n < GROUP_COUNT; n++) {
      const btn = groups[n];
      const members = g.members(n);
      const lead = members[0];
      const order = fills.get(n);
      btn.b.classList.toggle('is-selected', g.selected === n);
      btn.b.classList.toggle('is-empty', !lead && !order);
      if (lead) setIcon(btn.icon, btn.text, unitIconName(lead.odf, lead.data), String(lead.name || '').slice(0, 4));
      else if (order) {
        const d = s.iconFor ? s.iconFor(order.odf) : null;
        setIcon(btn.icon, btn.text, d ? unitIconName(order.odf, d) : '', '');
      } else setIcon(btn.icon, btn.text, '', '');
      btn.lights.forEach((l, i) => {
        const u = members[i];
        if (!u) { l.className = 'vt-xp-gb-light'; return; }
        const f = u.maxHp ? u.hp / u.maxHp : 0;
        l.className = 'vt-xp-gb-light is-on ' + hullClass(f);
      });
      btn.fill.hidden = !order;
      if (order) btn.fill.style.height = (100 * (1 - order.frac)).toFixed(1) + '%';
      btn.b.title = lead
        ? `${lead.name}${members.length > 1 ? ' ×' + members.length : ''} (F${n + 1})`
        : order ? `Building (F${n + 1})` : `F${n + 1}`;
    }
  }

  return { el: bar, update };
}
