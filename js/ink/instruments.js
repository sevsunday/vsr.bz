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
