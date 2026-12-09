/* Unit health bars (renderer choice, as asked; the game draws none).
 *
 * A projected label over every other living unit inside the driven ship's
 * radar range (CraftClass rangeScan, else the radar default): the unit's
 * name and a hull bar banded like the 3D replay's applyVitalBars (green
 * above 50%, yellow above 25%, red below; HP_BAND_HIGH / HP_BAND_LOW in
 * _map-analysis/render/js/replay-actors.js), coloured from the cockpit
 * palette. Hits on those units float their damage like the Weapons Lab
 * range (merged inside FLOAT_MERGE_SEC per unit). Toggle: the settings
 * gear, localStorage vt.xp.hpbars (default on).
 */

export const HPBARS_KEY = 'vt.xp.hpbars';
const BAND_HIGH = 0.5;
const BAND_LOW = 0.25;
const FLOAT_MERGE_SEC = 0.25;
const FLOAT_LIFE_MS = 950;

function readPref() {
  try { return window.localStorage.getItem(HPBARS_KEY) !== '0'; }
  catch { return true; }
}

export function createHpBars(parent, teamHex) {
  const box = document.createElement('div');
  box.className = 'vt-xp-hpbars';
  parent.append(box);
  const labels = new Map();   // unit id -> { el, fill, band }
  const floats = new Map();   // unit id -> { el, t, total }
  let on = readPref();

  function make(u) {
    const el = document.createElement('div');
    el.className = 'vt-xp-hplabel';
    el.style.setProperty('--vt-xp-team', (teamHex && teamHex[u.team]) || 'currentColor');
    const name = document.createElement('span');
    name.className = 'vt-xp-hplabel-name';
    name.textContent = u.name || u.odf;
    const bar = document.createElement('span');
    bar.className = 'vt-xp-hpbar';
    const fill = document.createElement('i');
    bar.append(fill);
    el.append(name, bar);
    box.append(el);
    const rec = { el, fill, band: '' };
    labels.set(u.id, rec);
    return rec;
  }

  /**
   * Per frame. `list` = living units, `player` = the driven unit,
   * `anchor(u)` = scene point above the hull, `project(p)` = stage px or
   * null, `range` = radar metres.
   */
  function update(list, player, anchor, project, range) {
    const seen = new Set();
    if (on && player) {
      for (const u of list) {
        if (u === player || !u.alive || !(u.maxHp > 0)) continue;
        const d = Math.hypot(u.body.x - player.body.x, u.body.z - player.body.z);
        if (range > 0 && d > range) continue;
        const p = project(anchor(u));
        if (!p) continue;
        const rec = labels.get(u.id) || make(u);
        rec.el.hidden = false;
        rec.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
        const f = Math.max(0, Math.min(1, u.hp / u.maxHp));
        rec.fill.style.width = (f * 100).toFixed(1) + '%';
        const band = f > BAND_HIGH ? 'is-hp-high' : (f > BAND_LOW ? 'is-hp-mid' : 'is-hp-low');
        if (band !== rec.band) {
          rec.fill.className = band;
          rec.band = band;
        }
        seen.add(u.id);
      }
    }
    for (const [id, rec] of labels) {
      if (seen.has(id)) continue;
      if (list.some((u) => u.id === id)) rec.el.hidden = true;
      else { rec.el.remove(); labels.delete(id); }
    }
  }

  /** A hit on a unit: float `-amount` at stage point `p`. */
  function floatDamage(id, amount, p) {
    if (!on || !p || !(amount > 0)) return;
    const now = performance.now() / 1000;
    const last = floats.get(id);
    if (last && last.el.isConnected && now - last.t < FLOAT_MERGE_SEC) {
      last.total += amount;
      last.t = now;
      last.el.textContent = '-' + (last.total >= 10 ? Math.round(last.total) : last.total.toFixed(1));
      return;
    }
    const el = document.createElement('span');
    el.className = 'vt-mono vt-xp-hpfloat';
    el.textContent = '-' + (amount >= 10 ? Math.round(amount) : amount.toFixed(1));
    el.style.left = p.x.toFixed(1) + 'px';
    el.style.top = (p.y - 10).toFixed(1) + 'px';
    box.append(el);
    floats.set(id, { el, t: now, total: amount });
    window.setTimeout(() => el.remove(), FLOAT_LIFE_MS);
  }

  function setEnabled(v) {
    on = !!v;
    try { window.localStorage.setItem(HPBARS_KEY, on ? '1' : '0'); }
    catch { /* private mode: the toggle still applies this session */ }
    if (!on) labels.forEach((rec) => { rec.el.hidden = true; });
  }

  return {
    update,
    floatDamage,
    setEnabled,
    get enabled() { return on; },
    labelCount() { let n = 0; labels.forEach((r) => { if (!r.el.hidden) n++; }); return n; },
  };
}
