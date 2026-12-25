/* Ink instruments: the hand-built gauges for charts with a handful of values.
 * Each returns a DOM node. Colours and type come from css/ink.css, and an
 * instrument takes its colour from the nearest data-sig, so a dark or light
 * switch needs no redraw. They draw numbers the pipeline already computed.
 */

const NS = 'http://www.w3.org/2000/svg';
export function h(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  fill(node, attrs, kids);
  return node;
}
export function s(tag, attrs, ...kids) {
  const node = document.createElementNS(NS, tag);
  fill(node, attrs, kids);
  return node;
}
function fill(node, attrs, kids) {
  for (const k in attrs || {}) {
    if (attrs[k] == null || attrs[k] === false) continue;
    if (k === 'text') node.textContent = attrs[k];
    else node.setAttribute(k, attrs[k]);
  }
  for (const kid of kids.flat(3)) if (kid != null && kid !== false) node.append(kid);
}

/* Ranked board: rows share one rail scale, so lengths compare honestly.
 * rows: [{ name, note, value, shown }] already in order. */
export function rankedBoard(rows, o = {}) {
  const max = Math.max(...rows.map((r) => r.value), 1e-9);
  return h('ol', { class: 'ink-board', 'aria-label': o.label },
    rows.map((r, i) => h('li', null,
      h('span', { class: 'place', text: String(i + 1).padStart(2, '0') }),
      h('span', { class: 'name' }, r.name, r.note ? h('small', { text: r.note }) : null),
      h('span', { class: 'value', text: r.shown }),
      h('span', { class: 'rail' }, h('i', { style: `--w:${(r.value / max).toFixed(4)};--i:${i}` })))));
}

/* Scope: a profile on a radar. The dashed shape is the pool's typical
 * player, the inked one is this player. */
const AXIS_NAMES = {
  enemy_damage_share: 'Damage', net_damage_share: 'Net damage', thug_kill_rate: 'Kills', thug_efficiency: 'Efficiency',
  thug_accuracy: 'Accuracy', survivability: 'Survival', mobility: 'Mobility', target_lock_pct: 'Target lock',
  pve_share: 'Base work', snipe_bonus: 'Sniping',
};
export function scope(axes, median) {
  const keys = Object.keys(AXIS_NAMES).filter((k) => axes[k] != null);
  const n = keys.length;
  const C = 200; const R = 138; const LIM = 0.6;
  const rad = (v) => R * (0.14 + 0.86 * (Math.max(-LIM, Math.min(LIM, v)) + LIM) / (LIM * 2));
  const pt = (i, r) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return [C + Math.cos(a) * r, C + Math.sin(a) * r]; };
  const poly = (get) => keys.map((k, i) => pt(i, rad(get(k))).map((x) => x.toFixed(1)).join(' ')).join('L');
  const diffs = keys.map((k) => ({ k, name: AXIS_NAMES[k], d: axes[k] - (median[k] || 0) })).sort((a, b) => b.d - a.d);
  const el = s('svg', { class: 'ink-scope', viewBox: '-70 -8 540 416', role: 'img', 'aria-label': `Profile against the pool's typical player. Strongest: ${diffs[0].name}. Weakest: ${diffs[n - 1].name}.` },
    [-LIM, -LIM / 2, 0, LIM / 2, LIM].map((v) => s('circle', { class: v === 0 ? 'ring is-zero' : 'ring', cx: C, cy: C, r: rad(v) })),
    keys.map((_, i) => { const [x, y] = pt(i, R); return s('line', { class: 'spoke', x1: C, y1: C, x2: x, y2: y }); }),
    s('path', { class: 'medshape', d: `M${poly((k) => median[k] || 0)}Z` }),
    s('path', { class: 'shape', d: `M${poly((k) => axes[k])}Z` }),
    keys.map((k, i) => { const [x, y] = pt(i, rad(axes[k])); return s('circle', { class: 'dot', cx: x, cy: y, r: 4 }); }),
    keys.map((k, i) => {
      const [x, y] = pt(i, R + 16);
      const anchor = Math.abs(x - C) < 12 ? 'middle' : x > C ? 'start' : 'end';
      return s('text', { class: 'ax', x, y: y + (y > C + 20 ? 9 : y < C - 20 ? 0 : 4), 'text-anchor': anchor, text: AXIS_NAMES[k].toUpperCase() });
    }));
  return { el, best: diffs[0], worst: diffs[n - 1] };
}

/* Pips: one square per game, wins inked, losses hollow. */
export function pips(w, l) {
  const cells = [];
  for (let i = 0; i < w; i++) cells.push(h('i', { class: 'is-w' }));
  for (let i = 0; i < l; i++) cells.push(h('i', { class: 'is-l' }));
  return h('div', { class: 'ink-pips', role: 'img', 'aria-label': `${w} wins, ${l} losses` }, cells);
}

/* Tug of war: two sides share one rope; the centre mark is an even split. */
export function tug(a, b) {
  const total = a.value + b.value || 1;
  return h('div', { class: 'ink-tug', style: `--a:${a.ink};--b:${b.ink}`, role: 'img', 'aria-label': `${a.name} ${a.shown}, ${b.name} ${b.shown}` },
    h('div', { class: 'ink-tug-ends' }, h('span', { text: `${a.name} ${a.shown}` }), h('span', { text: `${b.shown} ${b.name}` })),
    h('div', { class: 'ink-tug-rope' }, h('i', { style: `--w:${(a.value / total).toFixed(4)}` })));
}

/* Clock dial: games by the hour they started, in the visitor's own time zone. */
export const hourName = (hr) => `${((hr + 11) % 12) + 1} ${hr < 12 ? 'AM' : 'PM'}`;
export function clockDial(starts) {
  const hours = new Array(24).fill(0);
  for (const t of starts) hours[new Date(t * 1000).getHours()]++;
  const max = Math.max(...hours, 1);
  const peak = hours.indexOf(max);
  const C = 200; const r0 = 70; const r1 = 160;
  const pt = (hr, r) => { const a = (hr / 24) * Math.PI * 2 - Math.PI / 2; return [C + Math.cos(a) * r, C + Math.sin(a) * r]; };
  const el = s('svg', { class: 'ink-dial', viewBox: '0 0 400 400', role: 'img', 'aria-label': `Games by start hour. Busiest hour: ${hourName(peak)}.` },
    s('circle', { class: 'face', cx: C, cy: C, r: r1 + 6 }),
    s('circle', { class: 'face', cx: C, cy: C, r: r0 - 6 }),
    hours.map((n, hr) => {
      if (!n) return null;
      const [x1, y1] = pt(hr + 0.5, r0);
      const [x2, y2] = pt(hr + 0.5, r0 + (r1 - r0) * (n / max));
      return s('line', { class: hr === peak ? 'bar is-peak' : 'bar', x1, y1, x2, y2 });
    }),
    [0, 6, 12, 18].map((hr) => { const [x, y] = pt(hr, r1 + 24); return s('text', { class: 'hr', x, y: y + 4, text: hourName(hr) }); }),
    s('text', { class: 'mid', x: C, y: C + 12, text: hourName(peak) }),
    s('text', { class: 'mid-u', x: C, y: C + 30, text: 'busiest hour' }));
  return { el, peak, hours };
}

/* Terrain plate: a map's contour lines (scripts/wrapped_terrain.py). */
export function contours(plate) {
  return s('svg', { class: 'ink-contours', viewBox: `0 0 ${plate.view} ${plate.view}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' },
    plate.levels.map((lv, i) => s('path', { d: lv.d, class: i % 3 === 1 ? 'is-index' : null })));
}

/* Levels: put a value on the five flat steps the calendar, histogram and heat
 * grid share. 0 stays empty; anything above 0 gets at least step 1. */
export function level(value, max) {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.max(1, Math.min(4, Math.ceil((value / max) * 4)));
}
export function levelScale(low = 'Less', high = 'More') {
  return h('span', { class: 'ink-scale', 'aria-hidden': 'true' },
    h('span', { text: low }), [0, 1, 2, 3, 4].map((l) => h('i', { class: `ink-lv${l}` })), h('span', { text: high }));
}

/* Calendar strip: one column per week (Monday first), one cell per day.
 * days: [{ date: 'YYYY-MM-DD', value, shown }] in any order; gaps are empty
 * days. o.from / o.to bound the strip (default: first and last date given).
 * o.unit names the count ("matches"). o.onPick(day) makes cells clickable. */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const iso = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
const day0 = (str) => new Date(`${str}T00:00:00Z`);
export function calendarStrip(days, o = {}) {
  const by = new Map(days.map((d) => [d.date, d]));
  const dates = [...by.keys()].sort();
  if (!dates.length && !(o.from && o.to)) return h('div', { class: 'ink-cal' });
  const from = day0(o.from || dates[0]);
  const to = day0(o.to || dates[dates.length - 1]);
  const start = new Date(from); start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(to); end.setUTCDate(end.getUTCDate() + (6 - ((end.getUTCDay() + 6) % 7)));
  const max = o.max || Math.max(...days.map((d) => d.value || 0), 1);
  const unit = o.unit || '';
  const today = o.today || null;
  const cells = []; const months = [];
  let total = 0; let active = 0; let col = 0; let lastMonth = -1; let lastLabel = -1;
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = iso(d);
    const inside = d >= from && d <= to;
    const rec = by.get(key);
    const v = inside && rec ? rec.value || 0 : 0;
    if (inside) { total += v; if (v > 0) active++; }
    if ((d.getUTCDay() + 6) % 7 === 0) {
      const m = d.getUTCMonth();
      // A month name needs about three columns; a short first month gives way to the next.
      if (m !== lastMonth && inside) {
        if (col - lastLabel < 3 && lastLabel >= 0) months[lastLabel].textContent = '';
        months.push(h('span', { text: MONTHS[m] }));
        lastLabel = col; lastMonth = m;
      } else months.push(h('span'));
      col++;
    }
    const label = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}: ${rec && rec.shown != null ? rec.shown : `${v}${unit ? ` ${unit}` : ''}`}`;
    const cell = h('i', {
      class: inside ? `ink-lv${level(v, max)}${key === today ? ' is-today' : ''}` : 'is-out',
      'data-date': inside ? key : null,
      'data-ink-tip': inside ? label : null,
      tabindex: inside && (v > 0 || o.onPick) ? 0 : null,
      role: inside && o.onPick ? 'button' : null,
      'aria-label': inside && (v > 0 || o.onPick) ? label : null,
    });
    cells.push(cell);
  }
  const grid = h('div', { class: 'ink-cal-grid' }, cells);
  if (o.onPick) {
    const pick = (e) => { const c = e.target.closest('i[data-date]'); if (c) o.onPick(by.get(c.getAttribute('data-date')) || { date: c.getAttribute('data-date'), value: 0 }); };
    grid.addEventListener('click', pick);
    grid.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(e); } });
  }
  const el = h('div', { class: 'ink-cal', role: 'group', 'aria-label': o.label || `Calendar: ${total}${unit ? ` ${unit}` : ''} on ${active} days` },
    h('div', { class: 'ink-cal-months', 'aria-hidden': 'true' }, months), grid);
  return { el, total, active, max, weeks: col };
}

/* Cell histogram: one column of stacked cells per bin. bins: [{ label, value,
 * shown, mark }] in order. o.rows is the cell count of the tallest column
 * (default 10); o.every prints every nth axis label; o.onPick(bin, i). */
export function cellHistogram(bins, o = {}) {
  const rows = o.rows || 10;
  const max = o.max || Math.max(...bins.map((b) => b.value || 0), 1e-9);
  const peak = bins.reduce((best, b, i) => ((b.value || 0) > (bins[best].value || 0) ? i : best), 0);
  const every = o.every || Math.max(1, Math.ceil(bins.length / 12));
  const unit = o.unit ? ` ${o.unit}` : '';
  const cols = bins.map((b, i) => {
    const lit = b.value > 0 ? Math.max(1, Math.round((b.value / max) * rows)) : 0;
    const tip = `${b.label}: ${b.shown != null ? b.shown : `${b.value}${unit}`}`;
    const col = h('button', {
      type: 'button', class: `ink-hist-col${i === peak && b.value > 0 ? ' is-peak' : ''}${b.mark ? ' is-mark' : ''}`,
      style: `--n:${rows}`, 'data-ink-tip': tip, 'aria-label': tip, 'data-i': i,
    }, Array.from({ length: lit }, () => h('i')));
    if (o.onPick) { col.style.cursor = 'pointer'; col.addEventListener('click', () => o.onPick(b, i)); }
    return col;
  });
  const el = h('div', { class: 'ink-hist', style: o.height ? `--h:${o.height}px` : null, role: 'group', 'aria-label': o.label || 'Histogram' },
    h('div', { class: 'ink-hist-cols' }, cols),
    h('div', { class: 'ink-hist-axis', 'aria-hidden': 'true' }, bins.map((b, i) => h('span', { text: i % every === 0 ? (b.axis != null ? b.axis : b.label) : '' }))));
  return { el, peak, max };
}

/* Heat grid: rows against columns. g: { rows: [name], cols: [name],
 * values: [[number|null]], shown: [[text]] (optional) }. o.turned stands the
 * column names upright for a wide grid; o.max fixes the scale; o.perRow scales
 * each row to its own largest value; o.onPick(r, c, value). */
export function heatGrid(g, o = {}) {
  const flat = g.values.flat().filter((v) => v != null);
  const max = o.max || Math.max(...flat, 1e-9);
  const body = g.rows.map((name, r) => {
    const rowMax = o.perRow ? Math.max(...g.values[r].filter((v) => v != null), 1e-9) : max;
    return h('tr', null, h('th', { scope: 'row', text: name }), g.cols.map((cn, c) => {
      const v = g.values[r][c];
      const text = g.shown ? g.shown[r][c] : v == null ? '' : String(v);
      const tip = `${name} / ${cn}: ${v == null ? 'none' : text}`;
      return h('td', {
        class: v == null ? 'is-none' : `ink-lv${level(v, rowMax)}`, text: o.blank ? '' : text,
        'data-ink-tip': tip, 'aria-label': tip, tabindex: v == null ? null : 0, 'data-r': r, 'data-c': c,
      });
    }));
  });
  const table = h('table', { class: 'ink-heat' },
    o.label ? h('caption', { class: 'ink-label', text: o.label }) : null,
    h('thead', null, h('tr', null, h('th', null), g.cols.map((cn) => h('th', { scope: 'col', class: o.turned ? 'is-turned' : null }, h('span', { text: cn }))))),
    h('tbody', null, body));
  if (o.onPick) {
    const pick = (e) => { const td = e.target.closest('td[data-r]'); if (td) o.onPick(Number(td.getAttribute('data-r')), Number(td.getAttribute('data-c')), g.values[td.getAttribute('data-r')][td.getAttribute('data-c')]); };
    table.addEventListener('click', pick);
    table.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(e); });
  }
  return { el: h('div', { class: 'ink-heat-wrap' }, table), max };
}
