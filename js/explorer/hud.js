/* Cockpit overlay laid out like the game's bzgame_*.cfg panels.
 *
 * Bottom-left: the radars (js/explorer/radar.js).
 * Bottom-right: StatusPanel (138 px in from the edge; the game's box is
 * 90 x 90, ours is GAUGE_W x GAUGE_H): the left half of a wide oval,
 * segmented, open to the right. Hull on the top half (HULLGAUGE green /
 * yellow / red by state) and ammo on the bottom half (AMMOGAUGE blue),
 * both anchored at the open ends (12 and 6 o'clock) and draining from
 * 9 o'clock where they meet, with the numbers just right of the open ends. Right of it: WeaponPanel (128 wide),
 * pill rows of icon badge, name and shots left that span the gauge arc's
 * height (css/game-hud.css; the game's are 16 px). Colours come
 * from the harvested bzgame_init_color palette as scoped custom properties;
 * CSS falls back to theme tokens.
 */

import { dataUrl } from './catalog.js';
import { paintLockRings } from '../fx/lock-rings.js';

export const HULL_WARN = 0.5;        // HULLGAUGE state 1 (yellow) below this ratio
export const HULL_BAD = 0.25;        // state 2 (red) below this ratio
export const RADAR_DEFAULT_RANGE = 300;   // CraftClass.rangeScan when the ODF has none
const HP_ICONS = { GUN: 'gun', CANN: 'cannon', MORT: 'mortar', ROCK: 'rocket', SPEC: 'special', SHIE: 'shield', HAND: 'hand', PACK: 'pack' };
const SLOT_WORDS = { GUN: 'Gun', CANN: 'Cannon', MORT: 'Mortar', ROCK: 'Rocket', SPEC: 'Special', SHIE: 'Shield', HAND: 'Hand', PACK: 'Pack' };
// Gauge geometry in the StatusPanel box. The viewBox is GAUGE_W x GAUGE_H
// and .vt-xp-gaugepanel in css/game-hud.css is the same box in px, so one
// unit here is one (scaled) px there. The oval is drawn wide: with the
// 13 px stroke its outer box is about 1.3x as wide as tall, so the "C"
// reads as an elongated arc, and the number column sits in the box to
// the right of the open ends.
const GAUGE_W = 164;
const GAUGE_H = 90;
const GAUGE_CX = 116;
const GAUGE_CY = 45;
const GAUGE_RX = 108;         // wide oval: the drawn arc is its left half
const GAUGE_RY = 40;
const GAUGE_OPEN = 90;        // ends at 12 and 6 o'clock: a half oval, open to the right
const TOAST_MS = 1200;
const SVG_NS = 'http://www.w3.org/2000/svg';

/** The driven hull's status image (bzgame_weapon.cfg StatusIcon): the ODF's
 * unitStatus, else wire_<baseName>, baseName defaulting to the ODF name
 * (guide 1159-1168). A deployed MorphTank asks for the same name with 2
 * appended (guide 5034). Names match the index's `wires[].stem`. */
export function statusWireOf(odf, data, deployed) {
  const go = (data && data.GameObjectClass) || {};
  const clean = (v) => String(v || '').trim().replace(/"/g, '').toLowerCase();
  const status = clean(go.unitStatus).replace(/\.(tga|dds|png)$/, '');
  const base = clean(go.baseName) || clean(odf).replace(/\.odf$/, '');
  const name = status || 'wire_' + base;
  return { name, deployed: deployed && data && data.MorphTankClass ? name + '2' : null };
}

// The game's own bindings (bzinput_common.cfg, bzgame_keys.cfg); Q, B, V
// and [ ] are explorer-only keys the game leaves free. Third field: the
// context the key applies in.
const HINT_GROUPS = [
  ['Drive', [['Mouse', 'steer / pitch'], ['W S', 'throttle'], ['A D', 'strafe'], ['E', 'jump'], ['C', 'deploy', 'deploy']]],
  ['Fire', [['LMB', 'fire'], ['RMB Wheel', 'next weapon'], ['MMB', 'special']]],
  ['Command', [['`', 'menu'], ['1-0', 'pick'], ['Space', 'select / order'], ['Tab', 'back', 'menu'], ['Esc', 'close', 'menu'],
    ['F1-F10', 'group'], ['Ctrl+F1-F10', 'move to group']]],
  ['View', [['Shift+F1', 'cockpit'], ['Shift+F2', 'forward'], ['Shift+F3', 'chase'], ['Shift+F12', 'free'],
    ['Shift+F4', 'cockpit model'], ['Shift+F10', 'satellite'], ['- =', 'zoom'], ['Arrows', 'orbit'], ['T', 'target'], ['R', 'radar']]],
  ['Tools', [['Ctrl+B', 'eject'], ['V', 'enter'], ['P', 'loadout'], ['Q', 'add'], ['G', 'again'], ['B', 'build'],
    ['L', 'lights'], ['[ ]', 'volume'], ['M', 'mute'], ['Ctrl+`', 'console']]],
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs || {}).forEach((k) => node.setAttribute(k, attrs[k]));
  return node;
}

function rgba(c, alphaOverride) {
  if (!Array.isArray(c) || c.length < 3) return '';
  const a = alphaOverride != null ? alphaOverride : (c.length > 3 ? c[3] / 255 : 1);
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a.toFixed(3)})`;
}

/** Arc path on an axis-aligned ellipse: angles in degrees, 0 = 3 o'clock,
 * counter-clockwise positive. */
export function ellipseArcPath(cx, cy, rx, ry, a0, a1) {
  const rad = (d) => (d * Math.PI) / 180;
  const x0 = cx + rx * Math.cos(rad(a0));
  const y0 = cy - ry * Math.sin(rad(a0));
  const x1 = cx + rx * Math.cos(rad(a1));
  const y1 = cy - ry * Math.sin(rad(a1));
  const sweep = a1 - a0;
  const large = Math.abs(sweep) > 180 ? 1 : 0;
  const dir = sweep > 0 ? 0 : 1;   // SVG sweep flag: 1 = clockwise in screen space
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${rx} ${ry} 0 ${large} ${dir} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/** Overwrite the --vt-xp-* palette on `target` (a .vt-xp-hud) from the
 * game's bzgame_init_color.cfg, when harvested. Missing data keeps the
 * --kb-* fallbacks in css/game-hud.css. */
export function applyGamePalette(target) {
  return fetch(dataUrl('ui/explorer/palette.json')).then((r) => (r.ok ? r.json() : null)).then((pal) => {
    if (!pal || !target) return;
    const hullG = pal.HULLGAUGE || {};
    const ammoG = pal.AMMOGAUGE || {};
    const textG = pal.COMMANDTEXT || {};
    const set = (name, value) => { if (value) target.style.setProperty(name, value); };
    set('--vt-xp-hull-ok', rgba(hullG.foreground_0, 0.9));
    set('--vt-xp-hull-warn', rgba(hullG.foreground_1, 0.9));
    set('--vt-xp-hull-bad', rgba(hullG.foreground_2, 0.9));
    set('--vt-xp-ammo', rgba(ammoG.foreground_0, 0.9));
    set('--vt-xp-hud-text', rgba(textG.foreground_0, 1));
    set('--vt-xp-panel', rgba(textG.background_0, 0.5));
    set('--vt-xp-radar', rgba(ammoG.foreground_0, 0.55));
    // Group / base panel buttons (bzgame_group.cfg ColorGroup GROUPBACK on
    // the back, DEFAULT on the label; state 1 is the toggled button).
    const backG = pal.GROUPBACK || {};
    const defG = pal.DEFAULT || {};
    set('--vt-xp-gb-back', rgba(backG.background_12));
    set('--vt-xp-gb-back-on', rgba(backG.background_1));
    set('--vt-xp-gb-label', rgba(defG.background_0));
    set('--vt-xp-gb-label-on', rgba(defG.background_1));
  }).catch(() => {});
}

/** The StatusPanel: hull on the top half of the "C", ammo on the bottom,
 * each anchored at its open end and draining from 9 o'clock, with the
 * numbers past the open ends.
 * paint(hullFrac, hullText, ammoFrac, ammoText); a null text leaves it blank. */
export function createStatusGauge() {
  const panel = el('div', 'vt-xp-gaugepanel');
  const svg = svgEl('svg', { viewBox: `0 0 ${GAUGE_W} ${GAUGE_H}`, class: 'vt-xp-gauge' });
  const arc = (a0, a1) => ellipseArcPath(GAUGE_CX, GAUGE_CY, GAUGE_RX, GAUGE_RY, a0, a1);
  const trackTop = svgEl('path', { class: 'vt-xp-gauge-track', d: arc(180, GAUGE_OPEN) });
  const trackBot = svgEl('path', { class: 'vt-xp-gauge-track', d: arc(180, 360 - GAUGE_OPEN) });
  const hullArc = svgEl('path', { class: 'vt-xp-gauge-hull', d: '' });
  const ammoArc = svgEl('path', { class: 'vt-xp-gauge-ammo', d: '' });
  svg.append(trackTop, trackBot, hullArc, ammoArc);
  const hullText = el('span', 'vt-xp-hull-text', '');
  const ammoText = el('span', 'vt-xp-ammo-text', '');
  panel.append(svg, hullText, ammoText);
  const span = 180 - GAUGE_OPEN;
  const clamp = (f) => Math.max(0, Math.min(1, Number(f) || 0));

  function paint(hullFrac, hull, ammoFrac, ammo) {
    const h = clamp(hullFrac);
    const a = clamp(ammoFrac);
    // Each path starts at its open end so the dash ticks stay put as it drains.
    hullArc.setAttribute('d', h > 0.002 ? arc(GAUGE_OPEN, GAUGE_OPEN + span * h) : '');
    ammoArc.setAttribute('d', a > 0.002 ? arc(360 - GAUGE_OPEN, 360 - GAUGE_OPEN - span * a) : '');
    hullArc.classList.toggle('is-warn', h < HULL_WARN && h >= HULL_BAD);
    hullArc.classList.toggle('is-bad', h < HULL_BAD);
    hullText.textContent = hull == null ? '' : String(hull);
    ammoText.textContent = ammo == null ? '' : String(ammo);
  }

  return { el: panel, paint };
}

export function createHud(root, reticles, hudArt) {
  const hud = el('div', 'vt-xp-hud');
  root.append(hud);
  applyGamePalette(hud);

  // ---- radar: js/explorer/radar.js draws both radars into this element.

  // ---- status "C" gauge + weapon panel ---------------------------------------
  const gauge = createStatusGauge();
  const weapons = el('div', 'vt-xp-weapons');
  // StatusIcon (bzgame_weapon.cfg: 128 x 128, RIGHT / BOTTOM at -5, -80,
  // ColorGroup WHITE): the driven hull's status image over the weapon panel.
  const statusIcon = document.createElement('img');
  statusIcon.className = 'vt-xp-statusicon';
  statusIcon.alt = '';
  statusIcon.hidden = true;
  const wireFiles = new Map(((hudArt && hudArt.wires) || []).map((w) => [String(w.stem).toLowerCase(), w.file]));
  let wireKey = null;
  let wireSrc = '';
  hud.append(gauge.el, weapons, statusIcon);

  // ---- centre reticle, target line, chips -----------------------------------
  const reticle = document.createElement('img');
  reticle.className = 'vt-xp-reticle';
  reticle.alt = '';
  reticle.hidden = true;
  const target = el('div', 'vt-xp-target');
  const chip = el('p', 'vt-xp-chip', 'Click to take control \u00b7 Esc releases the mouse');
  chip.hidden = true;
  const dead = el('p', 'vt-xp-chip vt-xp-chip-dead', 'Hull destroyed \u2014 fire to respawn');
  dead.hidden = true;
  const toastEl = el('p', 'vt-xp-chip vt-xp-chip-toast', '');
  toastEl.hidden = true;
  // Lock rings at the locked unit's hp_com (the shared sim's lockMarkers)
  // and the lock hint under the reticle.
  const locks = el('div', 'vt-xp-locks');
  // TAG marker on the tagged unit until its salvo lands (renderer choice).
  const tagMark = el('div', 'vt-xp-tagmark');
  tagMark.hidden = true;
  // Link marker on the friendly under the reticle: Space selects it
  // (menu_action) and opens its commands. Look is a renderer choice.
  const linkMark = el('div', 'vt-xp-linkmark');
  linkMark.hidden = true;
  const linkLabel = el('span', 'vt-xp-linkmark-label', '');
  linkMark.append(el('span', 'vt-xp-linkmark-ring'), linkLabel);
  const lockHint = el('p', 'vt-xp-lockhint', '');
  lockHint.hidden = true;
  // Target View frame (GamePrefs TargetView*); main.js renders the target
  // into the same rect of the canvas.
  const targetView = el('div', 'vt-xp-targetview');
  targetView.hidden = true;
  // The key list (HINT_GROUPS): one small badge per binding, grouped. It
  // lives in the settings panel behind "Show controls" (vt.xp.controls,
  // default off) so the top centre stays free for the group bar.
  const hint = el('div', 'vt-xp-hint');
  hint.setAttribute('aria-label', 'Controls');
  let deployLabel = null;
  for (const [group, binds] of HINT_GROUPS) {
    const row = el('div', 'vt-xp-hint-group');
    row.append(el('span', 'vt-xp-hint-title', group));
    for (const [keys, label, when] of binds) {
      const badge = el('span', 'vt-xp-key');
      keys.split(' ').forEach((k) => badge.append(el('kbd', '', k)));
      const text = el('span', 'vt-xp-key-label', label);
      badge.append(text);
      if (when === 'deploy') deployLabel = text;
      row.append(badge);
    }
    hint.append(row);
  }
  hud.append(locks, tagMark, linkMark, reticle, lockHint, targetView, target, chip, dead, toastEl);

  // ---- settings (gear, top right) -------------------------------------------
  const settingsBtn = el('button', 'vt-xp-settings-btn');
  settingsBtn.type = 'button';
  settingsBtn.title = 'Explorer settings';
  settingsBtn.setAttribute('aria-label', 'Explorer settings');
  settingsBtn.setAttribute('aria-expanded', 'false');
  settingsBtn.append(el('i', 'bi bi-gear'));
  const settings = el('div', 'vt-xp-settings');
  settings.hidden = true;
  const cockpitRow = el('label', 'vt-xp-setting');
  const cockpitBox = document.createElement('input');
  cockpitBox.type = 'checkbox';
  cockpitBox.className = 'form-check-input';
  const cockpitText = el('span', '', 'Cockpit in first person (Shift+F4)');
  const cockpitNote = el('small', 'vt-xp-setting-note', 'No cockpit model for this ship');
  cockpitNote.hidden = true;
  cockpitRow.append(cockpitBox, cockpitText);
  // Health bars over units (js/explorer/hpbars.js; vt.xp.hpbars).
  const hpRow = el('label', 'vt-xp-setting');
  const hpBox = document.createElement('input');
  hpBox.type = 'checkbox';
  hpBox.className = 'form-check-input';
  hpRow.append(hpBox, el('span', '', 'Health bars over units'));
  // Target View (GamePrefs TargetView*; vt.xp.targetview).
  const tvRow = el('label', 'vt-xp-setting');
  const tvBox = document.createElement('input');
  tvBox.type = 'checkbox';
  tvBox.className = 'form-check-input';
  tvRow.append(tvBox, el('span', '', 'Target view'));
  // Show controls (vt.xp.controls): the key list inside this panel.
  const keysRow = el('label', 'vt-xp-setting');
  const keysBox = document.createElement('input');
  keysBox.type = 'checkbox';
  keysBox.className = 'form-check-input';
  keysRow.append(keysBox, el('span', '', 'Show controls'));
  const readPref = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  keysBox.checked = readPref('vt.xp.controls') === '1';
  hint.hidden = !keysBox.checked;
  keysBox.addEventListener('change', () => {
    hint.hidden = !keysBox.checked;
    try { localStorage.setItem('vt.xp.controls', keysBox.checked ? '1' : '0'); } catch (e) { /* private mode */ }
  });
  // Loading mode (preload.js; vt.xp.preload): filled by setLoadingModes.
  const loadRow = el('label', 'vt-xp-setting vt-xp-setting-select');
  loadRow.hidden = true;
  settings.append(cockpitRow, cockpitNote, hpRow, tvRow, loadRow, keysRow, hint);
  // Sound paused by Esc (main.js): a tag at the top centre until the
  // pointer locks again.
  const pausedTag = el('div', 'vt-xp-paused', 'Sound paused (Esc) \u00b7 click the view to resume');
  pausedTag.hidden = true;
  hud.append(pausedTag);
  let onHpBars = null;
  hpBox.addEventListener('change', () => { if (onHpBars) onHpBars(hpBox.checked); });
  let onTargetView = null;
  tvBox.addEventListener('change', () => { if (onTargetView) onTargetView(tvBox.checked); });
  settingsBtn.addEventListener('click', () => {
    settings.hidden = !settings.hidden;
    settingsBtn.setAttribute('aria-expanded', settings.hidden ? 'false' : 'true');
  });
  let onCockpit = null;
  cockpitBox.addEventListener('change', () => { if (onCockpit) onCockpit(cockpitBox.checked); });
  hud.append(settingsBtn, settings);

  // ---- satellite panel (bzgame_satellite.cfg: bottom right, -20/-60/-100) ---
  const satPanel = el('div', 'vt-xp-satpanel');
  satPanel.hidden = true;
  const satLabel = el('p', 'vt-xp-satlabel', '');
  const satBtn = (label, cls) => {
    const b = el('button', 'vt-xp-satbtn ' + cls, label);
    b.type = 'button';
    return b;
  };
  const satBase = satBtn('Base', 'is-base');
  const satPlayer = satBtn('Player', 'is-player');
  const satLogout = satBtn('Logout', 'is-logout');
  satPanel.append(satLabel, satBase, satPlayer, satLogout);
  hud.append(satPanel);
  let satHandlers = {};
  satLogout.addEventListener('click', () => { if (satHandlers.logout) satHandlers.logout(); });
  satPlayer.addEventListener('click', () => { if (satHandlers.player) satHandlers.player(); });
  satBase.addEventListener('click', () => { if (satHandlers.base) satHandlers.base(); });
  let hidden = false;

  let lastFrame = '';
  let toastTimer = 0;
  const nameCache = new Map();
  const costCache = new Map();

  function reticleSrc(frame) {
    if (!frame || !reticles || !reticles.frames) return '';
    const hit = reticles.frames[frame] || reticles.frames[frame + '.0'];
    return hit && hit.file ? dataUrl('ui/reticles/' + hit.file) : '';
  }

  function weaponName(db, stem) {
    if (!stem) return '';
    if (nameCache.has(stem)) return nameCache.get(stem);
    const key = String(stem).toLowerCase().replace(/\.odf$/, '') + '.odf';
    const entry = db && db.Weapon && db.Weapon[key];
    const wc = entry && entry.WeaponClass;
    const name = (wc && wc.wpnName) ? String(wc.wpnName).replace(/"/g, '') : stem;
    nameCache.set(stem, name);
    return name;
  }

  function weaponCost(db, stem) {
    if (!stem) return 0;
    if (costCache.has(stem)) return costCache.get(stem);
    const key = String(stem).toLowerCase().replace(/\.odf$/, '') + '.odf';
    const entry = db && db.Weapon && db.Weapon[key];
    const wc = entry && entry.WeaponClass;
    const ordName = wc && wc.ordName ? String(wc.ordName).toLowerCase().replace(/\.odf$/, '') + '.odf' : '';
    const ord = ordName && db.Ordnance && db.Ordnance[ordName];
    const oc = ord && ord.OrdnanceClass;
    let cost = oc && oc.ammoCost != null ? parseFloat(String(oc.ammoCost)) : NaN;
    if (!Number.isFinite(cost)) cost = 0;
    costCache.set(stem, cost);
    return cost;
  }

  function paintGauge(player, sim) {
    gauge.paint(
      player && player.maxHp ? player.hp / player.maxHp : 0,
      player ? Math.ceil(player.hp) : null,
      sim && sim.maxAmmo ? sim.ammo / sim.maxAmmo : 0,
      sim ? Math.floor(sim.ammo) : null,
    );
  }

  // Rows are rebuilt whenever they change, so a click is taken on pointerdown,

  // delegated from the container.

  let onWeaponRow = null;

  weapons.addEventListener('pointerdown', (e) => {

    const row = e.target.closest('.vt-xp-wpn');

    if (!row || !onWeaponRow) return;

    e.preventDefault();

    onWeaponRow(row.dataset.key || null);

  });


  // The rows rebuild only when what they show changes (group, weapon,
  // active slot, shots left); the key is cheap next to a DOM rebuild.
  let weaponsKey = '';
  function paintWeapons(state) {
    const player = state.player;
    const groups = (state.groups || []).slice(0, 5);
    const ammo = state.sim ? state.sim.ammo : 0;
    let key = String(groups.length);
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      const cost = g.weaponOdf ? weaponCost(state.db, g.weaponOdf) : 0;
      key += '|' + (g.key || '') + ':' + (g.weaponOdf || '') + ':' + (player && i === player.slot ? 1 : 0)
        + ':' + (cost > 0 ? Math.floor(ammo / cost) : '-');
    }
    if (key === weaponsKey) return;
    weaponsKey = key;
    weapons.replaceChildren();
    weapons.style.setProperty('--vt-xp-wpn-rows', String(Math.max(1, groups.length)));
    groups.forEach((g, i) => {
      const empty = !g.weaponOdf;
      const row = el('div', 'vt-xp-wpn' + (player && i === player.slot ? ' is-on' : '') + (empty ? ' is-empty' : ''));
      row.dataset.key = g.key || '';
      row.title = 'Open the loadout bay (P)';
      const badge = el('span', 'vt-xp-wpn-badge');
      const icon = document.createElement('img');
      icon.alt = SLOT_WORDS[g.category] || g.category || '';
      icon.src = dataUrl('ui/hud/hp_' + (HP_ICONS[g.category] || 'gun') + '.png');
      badge.append(icon);
      row.append(badge);
      if (empty) {
        row.append(el('span', 'vt-xp-wpn-name', ''), el('span', 'vt-xp-wpn-shots', '\u2297'));
      } else {
        const name = weaponName(state.db, g.weaponOdf);
        const cost = weaponCost(state.db, g.weaponOdf);
        const shots = cost > 0 ? String(Math.floor(ammo / cost)) : '\u221e';
        row.append(el('span', 'vt-xp-wpn-name', name), el('span', 'vt-xp-wpn-shots', shots));
      }
      weapons.append(row);
    });
  }

  /** Short-lived centre notice (volume, quick add). */
  function toast(text, ms) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms || TOAST_MS);
  }

  function update(state) {
    const player = state.player;
    paintGauge(player, state.sim);
    paintWeapons(state);

    const src = reticleSrc(state.sim && state.sim.reticleFrame);
    if (src && src !== lastFrame) {
      lastFrame = src;
      reticle.src = src;
    }
    const sat = state.mode === 'satellite';
    hud.classList.toggle('is-satellite', sat);
    reticle.hidden = !src || !state.locked || state.dead || sat;
    // The reticle sits where the active group's fire line lands.
    const at = state.reticleAt;
    if (at) {
      reticle.style.left = at.x.toFixed(1) + 'px';
      reticle.style.top = at.y.toFixed(1) + 'px';
    } else {
      reticle.style.left = '';
      reticle.style.top = '';
    }
    const lockAt = !sat && state.locked && !state.dead ? state.lockAt : null;
    paintLockRings(locks, state.sim && state.sim.markers, lockAt ? lockAt.x : null, lockAt ? lockAt.y : null, 'vt-xp-lock-ring');
    const tagAt = !sat && !state.dead ? state.tagAt : null;
    tagMark.hidden = !tagAt;
    if (tagAt) {
      tagMark.style.left = tagAt.x.toFixed(1) + 'px';
      tagMark.style.top = tagAt.y.toFixed(1) + 'px';
    }
    const link = !sat && !state.dead && state.locked ? state.link : null;
    linkMark.hidden = !link;
    if (link) {
      linkMark.style.left = link.at.x.toFixed(1) + 'px';
      linkMark.style.top = link.at.y.toFixed(1) + 'px';
      linkMark.classList.toggle('is-selected', !!link.selected);
      const text = link.selected ? link.name : 'Space · ' + link.name;
      if (linkLabel.textContent !== text) linkLabel.textContent = text;
    }
    const lockText = sat || state.dead || !state.locked ? '' : (state.lockHint || '');
    lockHint.hidden = !lockText;
    if (lockText) {
      lockHint.textContent = lockText;
      lockHint.style.left = at ? at.x.toFixed(1) + 'px' : '';
      lockHint.style.top = at ? (at.y + 40).toFixed(1) + 'px' : '';
    }
    satPanel.hidden = !sat;
    if (sat && state.satellite) {
      satLabel.textContent = state.satellite.odf
        ? state.satellite.odf + (state.satellite.placed ? '' : ' (none placed: faction default)')
        : '';
    }
    const cp = state.cockpit || {};
    if (cockpitBox.checked !== !!cp.on) cockpitBox.checked = !!cp.on;
    cockpitBox.disabled = !cp.available;
    cockpitNote.hidden = !!cp.available;

    const tgt = state.target;
    target.textContent = tgt ? `${tgt.name}  ${Math.ceil(tgt.hp)} / ${Math.ceil(tgt.maxHp)}` : '';
    targetView.hidden = !state.targetView;
    if (tvBox.checked !== !!state.targetViewOn) tvBox.checked = !!state.targetViewOn;

    const me = player && player.alive && !sat ? player : null;
    const key = me ? me.odf + (me.ship && me.ship.deployed ? '#2' : '') : '';
    if (key !== wireKey) {
      wireKey = key;
      let file = null;
      if (me) {
        const w = statusWireOf(me.odf, me.data, me.ship && me.ship.deployed);
        file = (w.deployed && wireFiles.get(w.deployed)) || wireFiles.get(w.name) || null;
      }
      wireSrc = file ? dataUrl('ui/explorer/' + file) : '';
      if (wireSrc) statusIcon.src = wireSrc;
    }
    statusIcon.hidden = !wireSrc;

    if (state.placing) {
      chip.hidden = state.dead;
      chip.textContent = state.locked
        ? 'Click to place at the crosshair \u00b7 Esc cancels'
        : 'Click to take control, then click to place \u00b7 Esc cancels';
    } else {
      chip.hidden = !state.lockChip;
      chip.textContent = 'Click to take control \u00b7 Esc releases the mouse';
    }
    dead.hidden = !state.dead;
    if (!state.fine) {
      chip.hidden = false;
      chip.textContent = 'This view needs a mouse and keyboard to drive.';
    }
  }

  /** Context: `deploy` ('deploy' | 'morph' | '') for the flown craft names
   * the C key's label in the key list. */
  function context(ctx) {
    if (deployLabel && ctx && ctx.deploy) deployLabel.textContent = ctx.deploy;
  }

  return {
    update,
    context,
    toast,
    el: hud,
    get hidden() { return hidden; },
    /** Shift+F5 (view.interface): hide the cockpit overlay. */
    setHidden(on) {
      hidden = !!on;
      hud.classList.toggle('is-hidden', hidden);
    },
    onSatellite(handlers) { satHandlers = handlers || {}; },
    onCockpitToggle(fn) { onCockpit = fn; },
    onHpBarsToggle(fn) { onHpBars = fn; },
    onTargetViewToggle(fn) { onTargetView = fn; },
    setHpBars(on) { hpBox.checked = !!on; },
    /** The Loading select: { value, options: [{ value, label }], onChange }. */
    setLoadingModes({ value, options, onChange }) {
      loadRow.textContent = '';
      loadRow.hidden = false;
      loadRow.append(el('span', '', 'Loading'));
      const sel = document.createElement('select');
      sel.className = 'form-select form-select-sm';
      for (const o of options) {
        const opt = el('option', '', o.label);
        opt.value = o.value;
        opt.selected = o.value === value;
        sel.append(opt);
      }
      sel.addEventListener('change', () => onChange(sel.value));
      loadRow.append(sel);
    },
    setSoundPaused(on) { pausedTag.hidden = !on; },
    onWeaponRow(fn) { onWeaponRow = fn; },
  };
}
