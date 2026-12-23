/* Redacted loserboard: the wrong end of a ranking, names under bars that
 * slide off one at a time, the worst revealed last. Beside it sits one
 * instrument for the worst player's number: a target plate of 100 shots for
 * accuracy, a model from the game, a scrap gauge, tally marks or pips. */
import { animate, stagger, steps, h, s, fmt, stamp, tracker, rng, hash, REDUCED, T } from './kit.js';
import { gapOf } from './boards.js';
import { scrapGauge, tally, pips } from './instruments.js';
import { modelBay } from './prop.js';

const SHOWN = 5;
const ROUNDS = 100;

export function targetPlate(rate, median, seed) {
  const rand = rng(seed);
  const gauss = () => (rand() + rand() + rand() + rand() - 2) / 2;
  const C = 200;
  const R = 150;
  const hits = Math.round(rate * ROUNDS);
  const g = s('g');
  for (let i = 0; i < ROUNDS; i++) {
    const hit = i < hits;
    let x, y;
    if (hit) {
      do { x = gauss() * R * 0.62; y = gauss() * R * 0.62; } while (Math.hypot(x, y) > R - 5);
    } else {
      const a = rand() * Math.PI * 2;
      const d = R + 14 + rand() * 42;
      x = Math.cos(a) * d; y = Math.sin(a) * d;
    }
    g.append(s('circle', { class: hit ? 'hit' : 'miss', cx: C + x, cy: C + y, r: hit ? 3.1 : 3.4 }));
  }
  // Shuffle so hits and misses land in mixed order.
  const shots = Array.from(g.children);
  for (let i = shots.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shots[i], shots[j]] = [shots[j], shots[i]];
  }
  const svg = s('svg', { viewBox: '0 0 400 400', role: 'img', 'aria-label': `${hits} of ${ROUNDS} shots hit something` },
    s('circle', { class: 'plate', cx: C, cy: C, r: R }),
    [0.25, 0.5, 0.75].map((f) => s('circle', { class: 'ring', cx: C, cy: C, r: R * f })),
    s('path', { class: 'cross', d: `M${C - R} ${C}H${C + R}M${C} ${C - R}V${C + R}` }),
    s('text', { x: C + R * 0.25 + 4, y: C - 4, text: '25' }),
    s('text', { x: C + R * 0.5 + 4, y: C - 4, text: '50' }),
    s('text', { x: C + R * 0.75 + 4, y: C - 4, text: '75' }),
    g);
  return { svg, shots, hits };
}

/* spec: { view, quip, stamp, sig, side: { kind: 'target'|'prop'|'gauge'|'tally'|'pips', stem?, name?, cap? } } */
export function shameCard(ctx, spec) {
  const { view } = spec;
  const { stat } = view;
  const youId = ctx.who && ctx.who.id;
  const live = tracker();

  // The five the board is about, the worst of them at the bottom.
  const tail = view.rows.slice(0, SHOWN).reverse();
  const worst = tail[tail.length - 1];
  const ranked = !!stat.better;

  const bars = [];
  const rows = tail.map((r) => {
    const last = r.place === 1;
    const joint = r.tied > 1 ? 'Joint ' : '';
    const bar = h('span', { class: 'bar', 'aria-hidden': 'true', text: 'NAME WITHHELD  NAME WITHHELD  NAME WITHHELD  NAME WITHHELD' });
    const nm = h('span', { class: 'nm' }, ctx.nameOf(r.p), bar);
    bars.push({ bar, nm, last });
    const word = r.rank === 1
      ? (ranked ? (joint ? 'Joint last' : 'Dead last') : `${joint ? 'Joint most' : 'The most'}`)
      : `${joint ? '=' : ''}${fmt.ord(r.rank)} ${ranked ? 'worst' : 'most'}`;
    return h('li', { class: ['wr-shame-row', last ? 'is-last' : '', r.p === youId ? 'is-you' : ''].join(' ').trim() },
      h('span', { class: 'pl' }, h('b', { text: word }), `of ${stat.pool}`),
      nm,
      h('span', { class: 'vl' }, view.show(r.v), h('small', { text: `${gapOf(stat, r.v, stat.median)} vs median` })));
  });

  const side = spec.side || { kind: 'target' };
  let sideEl = null;
  let sideEnter = null;
  let bay = null;
  if (side.kind === 'target') {
    const target = targetPlate(worst.v, stat.median, hash(view.board.id + worst.p));
    sideEl = h('div', { class: 'wr-target' }, target.svg,
      h('div', { class: 'wr-target-cap wr-note' },
        h('span', null, h('b', { text: `${target.hits} of ${ROUNDS} shots` }), ' hit something.'),
        h('span', { text: `Dead last’s year, scaled to ${ROUNDS} shots. Pool median: ${Math.round(stat.median * 100)}.` })));
    if (!REDUCED) target.shots.forEach((n) => { n.style.opacity = 0; });
    sideEnter = () => live.add(animate(target.shots, { opacity: [0, 1], duration: 1, delay: stagger(16, { start: 500 }) }));
  } else {
    let inner = null;
    if (side.kind === 'prop') {
      bay = modelBay(side.stem, spec.sig, { name: side.name });
      inner = bay.el;
      sideEnter = () => bay.enter(live, 400);
    } else if (side.kind === 'gauge') {
      const g = scrapGauge(worst.v, stat.median, { who: ctx.nameOf(worst.p).toUpperCase(), caption: false });
      inner = g.el;
      sideEnter = () => g.enter(live, 700);
    } else if (side.kind === 'tally') {
      const tl = tally(Math.round(side.n != null ? side.n : worst.v), { cap: 60, perRow: 4 });
      inner = tl.el;
      sideEnter = () => tl.enter(live, 600);
    } else if (side.kind === 'pips') {
      inner = pips(side.w || 0, Math.round(worst.v), 60);
    }
    sideEl = h('div', { class: `wr-shame-side is-${side.kind}` }, inner,
      side.cap ? h('p', { class: 'wr-note', text: side.cap }) : null);
  }
  const stampEl = h('div', { class: 'wr-stamp wr-shame-stamp', text: spec.stamp || 'Confirmed' });

  const el = h('section', { class: 'wr-card wr-shame' },
    h('div', { class: 'wr-shame-head' },
      h('p', { class: 'wr-tag' }, h('b', { class: 'is-low', text: spec.kind || 'Loserboard' }), h('span', { text: view.scope })),
      h('p', { class: 'wr-q', text: view.q }),
      h('h2', { class: 'wr-quip', data: { len: spec.quip.length > 44 ? 'l' : 's' }, text: spec.quip }),
      h('p', { class: 'wr-note', text: `${view.label}. ${view.note} ${view.unit.charAt(0).toUpperCase() + view.unit.slice(1)}.` })),
    h('ol', { class: 'wr-shame-rows' }, rows),
    sideEl,
    stampEl);

  if (!REDUCED) stampEl.style.opacity = 0;
  else bars.forEach((b) => b.bar.remove());

  return {
    el,
    enter() {
      if (bay && REDUCED) bay.enter(live, 0);
      if (REDUCED) return;
      const head = [...el.querySelectorAll('.wr-shame-head > *')];
      live.add(animate(head, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
      live.add(animate(rows, { opacity: [0, 1], duration: 1, delay: stagger(70, { start: 250 }) }));
      if (sideEnter) sideEnter();
      // Bars come off one at a time. The worst waits a beat longer.
      let t = 1300;
      bars.forEach((b) => {
        t += b.last ? 900 : 520;
        live.add(animate(b.bar, { scaleX: [1, 0], duration: b.last ? 520 : 300, delay: t, ease: steps(7) }));
      });
      live.add(stamp(stampEl, t + 620, el));
    },
    exit() { live.stop(); if (bay) bay.exit(); },
    resize() { if (bay) bay.resize(); },
  };
}
