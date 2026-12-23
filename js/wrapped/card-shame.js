/* Redacted loserboard: the bottom of a ranking, names under bars that
 * slide off one at a time, dead last revealed last. Beside it a target
 * plate shows the worst pilot's shooting as 100 rounds. */
import { animate, stagger, steps, h, s, fmt, stamp, tracker, rng, hash, REDUCED, T } from './kit.js';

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
  const svg = s('svg', { viewBox: '0 0 400 400', role: 'img', 'aria-label': `${hits} of ${ROUNDS} rounds hit something` },
    s('circle', { class: 'plate', cx: C, cy: C, r: R }),
    [0.25, 0.5, 0.75].map((f) => s('circle', { class: 'ring', cx: C, cy: C, r: R * f })),
    s('path', { class: 'cross', d: `M${C - R} ${C}H${C + R}M${C} ${C - R}V${C + R}` }),
    s('text', { x: C + R * 0.25 + 4, y: C - 4, text: '25' }),
    s('text', { x: C + R * 0.5 + 4, y: C - 4, text: '50' }),
    s('text', { x: C + R * 0.75 + 4, y: C - 4, text: '75' }),
    g);
  return { svg, shots, hits };
}

export function shameCard(ctx, spec) {
  const { data, who } = ctx;
  const board = data.boards.find((b) => b.id === spec.board);
  const stat = data.stats[board.stat];
  const youId = who && who.id;
  const live = tracker();
  const nameOf = (p) => (data.players[p] ? data.players[p].name : p);
  const show = (v) => (stat.fmt === 'pct' ? fmt.pct(v) : fmt.int(v));

  // Rows run best to worst in the file. The worst five, dead last at the bottom.
  const order = board.end === 'bottom' ? stat.rows : [...stat.rows].reverse();
  const tail = order.slice(-SHOWN).map((r, i) => ({ ...r, fromBottom: SHOWN - i }));
  const worst = tail[tail.length - 1];

  const bars = [];
  const rows = tail.map((r) => {
    const last = r.fromBottom === 1;
    const bar = h('span', { class: 'bar', 'aria-hidden': 'true', text: 'NAME WITHHELD  NAME WITHHELD  NAME WITHHELD  NAME WITHHELD' });
    const nm = h('span', { class: 'nm' }, nameOf(r.p), bar);
    bars.push({ bar, nm, last });
    const gap = (r.v - stat.median) * (stat.fmt === 'pct' ? 100 : 1);
    return h('li', { class: ['wr-shame-row', last ? 'is-last' : '', r.p === youId ? 'is-you' : ''].join(' ').trim() },
      h('span', { class: 'pl' }, h('b', { text: last ? 'Dead last' : `${fmt.ord(r.fromBottom)} worst` }), `${stat.pool - r.fromBottom + 1} of ${stat.pool}`),
      nm,
      h('span', { class: 'vl' }, show(r.v),
        h('small', { text: `${gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(stat.fmt === 'pct' ? 1 : 0)}${stat.fmt === 'pct' ? ' pts' : ''} vs median` })));
  });

  const target = targetPlate(worst.v, stat.median, hash(board.id + worst.p));
  const stampEl = h('div', { class: 'wr-stamp wr-shame-stamp', text: spec.stamp });

  const el = h('section', { class: 'wr-card wr-shame' },
    h('div', { class: 'wr-shame-head' },
      h('p', { class: 'wr-tag' }, h('b', { text: spec.kind }), h('span', { text: spec.scope })),
      h('p', { class: 'wr-q', text: spec.q }),
      h('h2', { class: 'wr-quip', text: spec.quip }),
      h('p', { class: 'wr-note', text: `${board.label}. ${stat.pool} pilots with ${stat.min.n}+ thug games. ${spec.unit}.` })),
    h('ol', { class: 'wr-shame-rows' }, rows),
    h('div', { class: 'wr-target' }, target.svg,
      h('div', { class: 'wr-target-cap wr-note' },
        h('span', null, h('b', { text: `${target.hits} of ${ROUNDS} rounds` }), ' found something.'),
        h('span', { text: `Dead last’s year, scaled to ${ROUNDS} shots. Pool median: ${Math.round(stat.median * 100)}.` }))),
    stampEl);

  if (!REDUCED) {
    target.shots.forEach((n) => { n.style.opacity = 0; });
    stampEl.style.opacity = 0;
  } else {
    bars.forEach((b) => b.bar.remove());
  }

  return {
    el,
    enter() {
      if (REDUCED) return;
      const head = [...el.querySelectorAll('.wr-shame-head > *')];
      live.add(animate(head, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
      live.add(animate(rows, { opacity: [0, 1], duration: 1, delay: stagger(70, { start: 250 }) }));
      live.add(animate(target.shots, { opacity: [0, 1], duration: 1, delay: stagger(16, { start: 500 }) }));
      // Bars come off one at a time. Dead last waits a beat longer.
      let t = 1300;
      bars.forEach((b) => {
        t += b.last ? 900 : 520;
        live.add(animate(b.bar, { scaleX: [1, 0], duration: b.last ? 520 : 300, delay: t, ease: steps(7) }));
      });
      live.add(stamp(stampEl, t + 620, el));
    },
    exit() { live.stop(); },
  };
}
