/* Wrapped instruments: the hand-built gauges the personal cards share.
 * Every one is plain SVG or DOM in the page's inks, and every one returns
 * { el, enter(live, delay) } so a card can start it with its own timing.
 * (The punch tape and the target plate live with the cards that first used
 * them: card-title.js and card-shame.js.) */
import { animate, stagger, h, s, fmt, plot, REDUCED, T } from './kit.js';

const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
const hide = (nodes) => { if (!REDUCED) for (const n of nodes) if (n) n.style.opacity = 0; };

/* ------------------------------------------------------------------ */
/* Bench rail: the whole pool on one line, drawn to true scale. The good
 * end is on the right. The player is flagged, the leader and the pool
 * median are named. */
export function benchRail(stat, o) {
  const el = s('svg', { class: 'wr-bench', role: 'img', 'aria-label': o.label || 'Where this lands in the pool' });
  const better = stat.better;
  const rows = stat.rows;
  const vals = rows.map((r) => r.v);
  const hi = Math.max(...vals);
  const lo = Math.min(...vals);
  const span = hi - lo || 1;
  // 0 at the bad end, 1 at the good end.
  const pos = (v) => (better === 'low' ? (hi - v) / span : (v - lo) / span);
  const you = rows.find((r) => r.p === o.you);
  const order = [...rows].sort((a, b) => pos(b.v) - pos(a.v));
  const top = order[0];
  const second = order[1];
  let parts = null;

  function layout() {
    const W = el.clientWidth || el.getBoundingClientRect().width;
    if (!W) return;
    const u = rem();
    const H = 6.4 * u;
    const y0 = 2.5 * u;
    const pad = 0.4 * u;
    const x = (v) => pad + pos(v) * (W - pad * 2);
    el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    el.style.height = `${H}px`;
    el.replaceChildren();

    const spine = s('line', { class: 'spine', x1: 0, x2: W, y1: y0, y2: y0 });
    const ticks = order.slice().reverse().map((r) => s('line', { class: 'tick', x1: x(r.v), x2: x(r.v), y1: y0 - 0.42 * u, y2: y0 + 0.42 * u }));
    const xm = x(stat.median);
    const med = s('g', { class: 'med' },
      s('line', { x1: xm, x2: xm, y1: y0 - 1.0 * u, y2: y0 + 1.25 * u }),
      s('text', { x: Math.min(Math.max(xm, 3.2 * u), W - 3.2 * u), y: y0 + 2.15 * u, 'text-anchor': 'middle', text: `MEDIAN ${o.show(stat.median)}` }));

    const lead = you && top.p === you.p ? second : top;
    const leadWord = you && top.p === you.p ? (better ? '2ND' : 'NEXT') : (better ? '1ST' : 'MOST');
    const ends = s('g', { class: 'ends' },
      s('text', { x: 0, y: y0 + 3.35 * u, text: better ? 'LAST' : 'LEAST' }),
      lead ? s('text', { class: 'lead', x: W, y: y0 + 3.35 * u, 'text-anchor': 'end', text: `${leadWord} ${o.nameOf(lead.p)} ${o.show(lead.v)}` }) : null);
    const leadTick = lead ? s('line', { class: 'tick is-top', x1: x(lead.v), x2: x(lead.v), y1: y0 - 0.75 * u, y2: y0 + 0.75 * u }) : null;

    let flag = null;
    if (you) {
      const xy = x(you.v);
      const right = xy > W * 0.5;
      const text = `${o.youName} · ${fmt.ord(o.place)} OF ${stat.pool}`;
      const tw = text.length * 0.47 * u + 0.9 * u;
      const fx = right ? xy - tw : xy;
      flag = s('g', { class: 'flag' },
        s('line', { x1: xy, x2: xy, y1: y0 - 2.3 * u, y2: y0 + 0.75 * u }),
        s('rect', { x: fx, y: y0 - 2.3 * u, width: tw, height: 1.15 * u }),
        s('text', { x: fx + 0.45 * u, y: y0 - 1.48 * u, text }));
    }
    el.append(spine, s('g', null, ticks), med, ends, leadTick, flag);
    parts = { spine, ticks, med, ends, leadTick, flag };
    return parts;
  }

  return {
    el, layout,
    enter(live, delay = 0) {
      if (!layout() || REDUCED) return;
      hide([...parts.ticks, parts.med, parts.ends, parts.leadTick, parts.flag]);
      live.add(plot([parts.spine], { duration: 420, delay }));
      live.add(animate(parts.ticks, { opacity: [0, 1], duration: 1, delay: stagger(Math.max(8, Math.min(34, 620 / parts.ticks.length)), { start: delay + 260 }) }));
      const t = delay + 320 + Math.min(34 * parts.ticks.length, 620);
      live.add(animate([parts.med, parts.ends, parts.leadTick].filter(Boolean), { opacity: [0, 1], duration: 1, delay: stagger(110, { start: t }) }));
      if (parts.flag) live.add(animate(parts.flag, { opacity: [{ to: 1, duration: 1 }], y: [-0.9 * rem(), 0], duration: T.snap, delay: t + 380, ease: 'inQuart' }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* Tug of war: a rope pulled between two sides. The knot starts in the
 * middle and is dragged to the real split. */
export function tug(a, b, o = {}) {
  const total = a.v + b.v;
  const share = total > 0 ? a.v / total : 0.5;
  const knot = h('i', { class: 'knot' });
  const rope = h('div', { class: 'wr-tug-rope', style: `--split:${REDUCED ? share * 100 : 50}%` },
    h('i', { class: 'fa' }), h('i', { class: 'fb' }), knot);
  const side = (x, cls) => h('div', { class: `wr-tug-side ${cls}` },
    h('span', { class: 'lb', text: x.label }),
    h('b', { class: 'wr-num', text: x.show != null ? x.show : fmt.int(x.v) }),
    x.sub ? h('small', { text: x.sub }) : null);
  const el = h('div', { class: `wr-tug${o.small ? ' is-small' : ''}`, role: 'img',
    'aria-label': `${a.label} ${a.show != null ? a.show : a.v}, ${b.label} ${b.show != null ? b.show : b.v}` },
    h('div', { class: 'wr-tug-ends' }, side(a, 'a'), side(b, 'b')),
    rope,
    o.caption ? h('p', { class: 'wr-note', text: o.caption }) : null);
  return {
    el, share,
    enter(live, delay = 0) {
      if (REDUCED) return;
      const pct = share * 100;
      // Two tugs the wrong way, then it gives.
      const over = pct >= 50 ? -1 : 1;
      live.add(animate(rope, {
        '--split': [
          { to: `${50 + over * 3}%`, duration: 180, ease: 'outQuad' },
          { to: `${50 - over * 2}%`, duration: 180, ease: 'inOutQuad' },
          { to: `${pct}%`, duration: 620, ease: 'outExpo' },
        ],
        delay,
      }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* Clock dial: 24 hours round a dial, one bar per hour, in the visitor's
 * own time zone. Weekdays sit beside it as seven columns. */
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const hourName = (hr) => `${((hr + 11) % 12) + 1} ${hr < 12 ? 'AM' : 'PM'}`;

export function clockDial(starts) {
  const hours = new Array(24).fill(0);
  const days = new Array(7).fill(0);
  for (const t of starts) {
    const d = new Date(t * 1000);
    hours[d.getHours()]++;
    days[d.getDay()]++;
  }
  const peakHour = hours.indexOf(Math.max(...hours));
  const peakDay = days.indexOf(Math.max(...days));
  const C = 200;
  const r0 = 62;
  const r1 = 168;
  const max = Math.max(...hours, 1);
  const pt = (hr, r) => {
    const a = (hr / 24) * Math.PI * 2 - Math.PI / 2;
    return [C + Math.cos(a) * r, C + Math.sin(a) * r];
  };
  const bars = hours.map((n, hr) => {
    const [x1, y1] = pt(hr + 0.5, r0);
    const [x2, y2] = pt(hr + 0.5, r0 + (r1 - r0) * (n / max));
    return n ? s('line', { class: hr === peakHour ? 'bar is-peak' : 'bar', x1, y1, x2, y2 }) : null;
  });
  const grads = hours.map((_, hr) => {
    const [x1, y1] = pt(hr, r1 + 6);
    const [x2, y2] = pt(hr, r1 + (hr % 6 === 0 ? 20 : 12));
    return s('line', { class: 'grad', x1, y1, x2, y2 });
  });
  const marks = [0, 6, 12, 18].map((hr) => {
    const [x, y] = pt(hr, r1 + 34);
    return s('text', { x, y: y + 4, 'text-anchor': 'middle', text: String(hr).padStart(2, '0') });
  });
  const svg = s('svg', { class: 'wr-dial', viewBox: '0 0 400 400', role: 'img', 'aria-label': `Games by start hour. Busiest: ${hourName(peakHour)}` },
    s('circle', { class: 'ring', cx: C, cy: C, r: r1 + 6 }),
    s('circle', { class: 'ring is-in', cx: C, cy: C, r: r0 - 6 }),
    grads, marks, s('g', null, bars),
    s('text', { class: 'mid', x: C, y: C + 4, 'text-anchor': 'middle', text: hourName(peakHour) }),
    s('text', { class: 'mid-cap', x: C, y: C + 24, 'text-anchor': 'middle', text: 'PEAK HOUR' }));
  const dmax = Math.max(...days, 1);
  const cols = days.map((n, d) => h('li', { class: d === peakDay ? 'is-peak' : null },
    h('i', { style: `--f:${n / dmax}` }), h('b', { text: DAYS[d] }), h('small', { text: String(n) })));
  const week = h('ol', { class: 'wr-week' }, cols);
  const live = bars.filter(Boolean);
  return {
    el: h('div', { class: 'wr-clock' }, svg, week),
    peakHour, peakDay, dayName: DAYS[peakDay], hours, days,
    enter(liveSet, delay = 0) {
      if (REDUCED) return;
      liveSet.add(plot(svg.querySelectorAll('.ring'), { duration: 600, delay }));
      hide(live);
      liveSet.add(animate(live, { opacity: [0, 1], duration: 1, delay: stagger(45, { start: delay + 350 }) }));
      liveSet.add(animate(week.querySelectorAll('i'), { scaleY: [0, 1], duration: T.move, delay: stagger(60, { start: delay + 500 }), ease: 'outExpo' }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* Tally marks: fives with a slash through them, stamped on in rows. */
export function tally(n, o = {}) {
  const cap = o.cap || 60;
  const shown = Math.min(n, cap);
  const groups = Math.ceil(shown / 5) || 1;
  const perRow = o.perRow || 6;
  const gw = 46;
  const gh = 44;
  const rowsN = Math.ceil(groups / perRow);
  const marks = [];
  const g = s('g');
  for (let i = 0; i < shown; i++) {
    const grp = Math.floor(i / 5);
    const k = i % 5;
    const gx = (grp % perRow) * gw + 4;
    const gy = Math.floor(grp / perRow) * gh + 4;
    const lean = ((i * 37) % 5) - 2;
    const m = k < 4
      ? s('line', { x1: gx + k * 8 + lean * 0.4, y1: gy, x2: gx + k * 8 - lean * 0.4, y2: gy + 30 })
      : s('line', { class: 'slash', x1: gx - 5, y1: gy + 24, x2: gx + 31, y2: gy + 6 });
    marks.push(m);
    g.append(m);
  }
  const W = Math.min(groups, perRow) * gw;
  const svg = s('svg', { class: 'wr-tally', viewBox: `0 0 ${W} ${rowsN * gh}`, role: 'img', 'aria-label': `${n} tally marks`,
    style: `max-width:${W / 16}rem` }, g);
  return {
    el: h('div', { class: 'wr-tally-wrap' }, svg, n > cap ? h('p', { class: 'wr-note', text: `and ${fmt.int(n - cap)} more` }) : null),
    enter(live, delay = 0) {
      if (REDUCED) return;
      hide(marks);
      live.add(animate(marks, { opacity: [0, 1], duration: 1, delay: stagger(Math.max(12, Math.min(60, 1200 / marks.length)), { start: delay }) }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* Scrap gauge: the scrap bar as a row of cells. Lit cells are the share
 * left idle; a notch marks the pool median. */
export function scrapGauge(frac, median, o = {}) {
  const CELLS = 24;
  const lit = Math.round(frac * CELLS);
  const pc = (v) => `${Math.round(v * 100)}%`;
  const cells = Array.from({ length: CELLS }, (_, i) => h('i', { class: i < lit ? 'is-lit' : null }));
  // Two named markers on one bank: where this commander sits, and where the typical one does.
  const mark = (cls, v, text) => h('b', { class: `mk ${cls}${v > 0.6 ? ' is-far' : ''}`, style: `left:${Math.min(1, Math.max(0, v)) * 100}%` }, h('span', { text }));
  const marks = [mark('is-you', frac, `${o.who || 'YOU'} ${pc(frac)}`), median != null ? mark('is-med', median, `${o.medianWord || 'MEDIAN COMMANDER'} ${pc(median)}`) : null].filter(Boolean);
  const el = h('div', { class: 'wr-gauge', role: 'img',
    'aria-label': o.label || `${pc(frac)} of the scrap bank left unspent${median != null ? `, against a median of ${pc(median)}` : ''}` },
    h('div', { class: 'wr-gauge-cells' }, cells, marks),
    h('div', { class: 'wr-gauge-ends wr-note' }, h('span', { text: o.lo || 'EMPTY BANK · ALL SPENT' }), h('span', { text: o.hi || 'FULL BANK · NOTHING SPENT' })),
    o.caption === false ? null : h('p', { class: 'wr-note wr-gauge-cap', text: o.caption || 'Scrap held, as a share of the most the bank could hold. Lower is better: scrap in the bank has built nothing.' }));
  const on = cells.slice(0, lit);
  return {
    el,
    enter(live, delay = 0) {
      if (REDUCED) return;
      hide(marks);
      live.add(animate(marks, { opacity: [0, 1], duration: 1, delay: stagger(260, { start: delay + on.length * 45 + 120 }) }));
      on.forEach((c) => c.classList.remove('is-lit'));
      on.forEach((c, i) => setTimeout(() => c.classList.add('is-lit'), delay + i * 45));
    },
  };
}

/* Scope: the profile axes on a radar. The pool median is the dashed
 * shape, the player's is inked over it, and a sweep line paints it in. */
const AXIS_NAMES = {
  enemy_damage_share: 'Damage', net_damage_share: 'Net damage', thug_kill_rate: 'Kills', thug_efficiency: 'Efficiency',
  thug_accuracy: 'Accuracy', survivability: 'Survival', mobility: 'Mobility', target_lock_pct: 'Target lock',
  pve_share: 'Base work', snipe_bonus: 'Sniping',
};
export const axisName = (k) => AXIS_NAMES[k] || k;

export function scope(axes, median) {
  const keys = Object.keys(AXIS_NAMES).filter((k) => axes[k] != null);
  const n = keys.length;
  const C = 200;
  const R = 138;
  const LIM = 0.6;
  const rad = (v) => R * (0.14 + 0.86 * (Math.max(-LIM, Math.min(LIM, v)) + LIM) / (LIM * 2));
  const pt = (i, r) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return [C + Math.cos(a) * r, C + Math.sin(a) * r];
  };
  const poly = (get) => keys.map((k, i) => pt(i, rad(get(k))).map((x) => x.toFixed(1)).join(' ')).join('L');
  const rings = [-LIM, -LIM / 2, 0, LIM / 2, LIM].map((v) => s('circle', { class: v === 0 ? 'ring is-zero' : 'ring', cx: C, cy: C, r: rad(v) }));
  const spokes = keys.map((_, i) => { const [x, y] = pt(i, R); return s('line', { class: 'spoke', x1: C, y1: C, x2: x, y2: y }); });
  const labels = keys.map((k, i) => {
    const [x, y] = pt(i, R + 16);
    const anchor = Math.abs(x - C) < 12 ? 'middle' : x > C ? 'start' : 'end';
    return s('text', { class: 'ax', x, y: y + (y > C + 20 ? 9 : y < C - 20 ? 0 : 4), 'text-anchor': anchor, text: axisName(k).toUpperCase() });
  });
  const medShape = s('path', { class: 'medshape', d: `M${poly((k) => median[k] == null ? 0 : median[k])}Z` });
  const shape = s('path', { class: 'shape', d: `M${poly((k) => axes[k])}Z` });
  const dots = keys.map((k, i) => { const [x, y] = pt(i, rad(axes[k])); return s('circle', { class: 'dot', cx: x, cy: y, r: 4 }); });
  const sweep = s('line', { class: 'sweep', x1: C, y1: C, x2: C, y2: C - R - 6 });
  const svg = s('svg', { class: 'wr-scope', viewBox: '-70 -8 540 416', role: 'img', 'aria-label': 'Profile against the pool median' },
    rings, spokes, medShape, shape, dots, labels, sweep);
  if (REDUCED) sweep.remove();
  const diffs = keys.map((k) => ({ k, d: axes[k] - (median[k] == null ? 0 : median[k]) })).sort((a, b) => b.d - a.d);
  return {
    el: svg, best: diffs[0], worst: diffs[diffs.length - 1], count: n,
    enter(live, delay = 0) {
      if (REDUCED) return;
      hide([shape, ...dots, medShape]);
      sweep.style.transformOrigin = `${C}px ${C}px`;
      live.add(plot(svg.querySelectorAll('.ring'), { duration: 500, gap: 60, delay }));
      live.add(animate(medShape, { opacity: [0, 1], duration: 1, delay: delay + 500 }));
      live.add(animate(sweep, { rotate: [0, 360], duration: 1500, delay: delay + 600, ease: 'linear', onComplete() { sweep.style.opacity = 0; } }));
      live.add(animate(dots, { opacity: [0, 1], duration: 1, delay: stagger(1500 / n, { start: delay + 600 }) }));
      live.add(animate(shape, { opacity: [0, 1], duration: 1, delay: delay + 2150 }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* Terrain plate: contour lines of a map (scripts/wrapped_terrain.py). */
export function contours(plate, cls = 'wr-contours') {
  const svg = s('svg', { class: cls, viewBox: `0 0 ${plate.view} ${plate.view}`, 'aria-hidden': 'true' },
    plate.levels.map((lv, i) => s('path', { d: lv.d, class: i % 3 === 1 ? 'is-index' : null })));
  return {
    el: svg,
    enter(live, delay = 0) {
      if (!REDUCED) live.add(plot(svg.querySelectorAll('path'), { duration: 1800, gap: 90, delay }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* Pips: one square per game, wins inked, losses hollow. */
export function pips(w, l, cap = 40) {
  const total = w + l;
  const k = total > cap ? cap / total : 1;
  const wn = Math.round(w * k);
  const ln = Math.round(l * k);
  return h('span', { class: 'wr-pips', role: 'img', 'aria-label': `${w} wins, ${l} losses` },
    Array.from({ length: wn }, () => h('i', { class: 'w' })), Array.from({ length: ln }, () => h('i')));
}
