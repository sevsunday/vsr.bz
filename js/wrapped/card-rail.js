/* Ladder rail: the instrument for a whole ranking. Players are listed in
 * order on the left; on the right each one is a tick on a rail drawn to
 * true scale, so the gaps between players show. The three names the board
 * is about get plates, the followed player lights up, and the pool median
 * is marked. ladderRail() is the instrument on its own (board mode uses
 * it); railCard() is the story card built round it. */
import { animate, stagger, h, s, labelEl, fmt, plot, tracker, REDUCED, T } from './kit.js';
import { glossOf } from './copy.js';
import { countOf } from './boards.js';

const MAX_ROWS = 24;

function pickRows(all, youId, max) {
  if (all.length <= max) return all;
  const keep = new Set([...all.slice(0, max - 6), ...all.slice(-4)].map((r) => r.place));
  const you = all.find((r) => r.p === youId);
  if (you) keep.add(you.place);
  const out = [];
  let last = 0;
  for (const r of all) {
    if (!keep.has(r.place)) continue;
    if (r.place !== last + 1) out.push({ gap: r.place - last - 1 });
    out.push(r);
    last = r.place;
  }
  return out;
}

/* Axis labels are shorter than the values in the rows. */
function gradText(kind, v) {
  switch (kind) {
    case 'pct': return Math.round(v * 100) + '%';
    case 'hms': return (v / 3600).toFixed(v >= 36000 ? 0 : 1) + 'h';
    case 'sec': return fmt.clock(v);
    case 'd1': case 'd2': return Number(v.toFixed(2)).toString();
    default: return fmt.short(v);
  }
}

/* view: a board from boards.js viewOf(). o: { you, nameOf, max } */
export function ladderRail(view, o = {}) {
  const { stat } = view;
  const youId = o.you || null;
  const rows = pickRows(view.rows, youId, o.max || MAX_ROWS);
  const rungs = rows.map((r) => {
    if (r.gap) return h('li', { class: 'wr-rung is-gap' }, h('span'), h('span', { text: `${r.gap} more` }), h('span'));
    const cls = ['wr-rung', r.place <= 3 ? 'is-plate' : '', r.rank === 1 ? 'is-first' : '', r.p === youId ? 'is-you' : ''].join(' ').trim();
    const count = countOf(stat, r);
    const li = h('li', { class: cls },
      h('span', { class: 'rk', text: `${r.tied > 1 ? '=' : ''}${String(r.rank).padStart(2, '0')}` }),
      h('span', { class: 'nm' }, o.nameOf(r.p), count ? h('small', { text: count }) : null),
      h('span', { class: 'vl', text: view.show(r.v) }));
    li._row = r;
    return li;
  });
  const list = h('ol', { class: 'wr-rail-rows' }, rungs);
  const scale = s('svg', { class: 'wr-rail-scale', 'aria-hidden': 'true' });
  const rail = h('div', { class: `wr-rail${view.tone === 'lo' ? ' is-low' : ''}` }, list, h('div'), scale);
  let parts = null;

  function layout() {
    const box = rail.getBoundingClientRect();
    const lbox = list.getBoundingClientRect();
    if (!box.width) return null;
    scale.replaceChildren();
    scale.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const x0 = lbox.right - box.left;                 // right edge of the list
    const xs = x0 + (box.width - x0) * 0.56;          // the spine
    const yTop = 0.6 * rem;
    const yBot = box.height - 0.6 * rem;
    const vals = stat.rows.map((r) => r.v);
    const hi = Math.max(...vals);
    const lo = Math.min(...vals);
    const span = hi - lo;
    const pad = span * 0.03 || 1;
    // The end the board is about sits at the top of the rail.
    const up = view.board.end !== 'bottom';
    const y = (v) => {
      const f = (v - (lo - pad)) / (span + pad * 2);
      return yTop + (up ? 1 - f : f) * (yBot - yTop);
    };

    const links = [];
    const ticks = [];
    for (const li of rungs) {
      const r = li._row;
      if (!r) continue;
      const b = li.getBoundingClientRect();
      const yr = b.top - box.top + b.height / 2;
      const yt = y(r.v);
      const kind = r.p === youId ? 'is-you' : r.place <= 3 ? 'is-top' : '';
      const xa = x0 + (xs - x0) * 0.3;
      const xb = x0 + (xs - x0) * 0.72;
      links.push(s('path', { class: `link ${kind}`.trim(), d: `M${x0} ${yr}H${xa}L${xb} ${yt}H${xs}` }));
      ticks.push(s('line', { class: `tick ${kind}`.trim(), x1: xs - (kind ? 9 : 5), x2: xs + (kind ? 9 : 5), y1: yt, y2: yt }));
    }
    const spine = s('line', { class: 'spine', x1: xs, x2: xs, y1: yTop - 4, y2: yBot + 4 });

    // Graduations on a round step, and the pool median.
    const marks = s('g');
    const ym = y(stat.median);
    const room = box.width - xs;
    if (span > 0) {
      const raw = span / 4;
      const mag = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw) || raw;
      for (let v = Math.ceil(lo / step) * step, i = 0; v <= hi + 1e-9 && i < 12; v += step, i++) {
        const yy = y(v);
        marks.append(s('line', { class: 'grad', x1: xs, x2: xs + 14, y1: yy, y2: yy }));
        if (Math.abs(yy - ym) > rem && room > 3.2 * rem) {
          marks.append(s('text', { x: xs + 18, y: yy + 0.18 * rem, text: gradText(stat.fmt, v) }));
        }
      }
    }
    const med = s('g', null,
      s('line', { class: 'med', x1: x0 + (xs - x0) * 0.72, x2: xs + 14, y1: ym, y2: ym }),
      room > 3.2 * rem ? s('text', { class: 'medt', x: xs + 18, y: ym - 0.2 * rem, text: 'MEDIAN' }) : null,
      room > 3.2 * rem ? s('text', { class: 'medt', x: xs + 18, y: ym + 0.62 * rem, text: view.show(stat.median) }) : null);

    scale.append(s('g', null, links), marks, med, spine, s('g', null, ticks));
    parts = { links, ticks, spine, marks, med };
    return parts;
  }

  return {
    el: rail, rungs, layout,
    /* quick: board mode flicks between boards, so the field lands at once. */
    enter(live, o2 = {}) {
      if (!layout() || REDUCED) return;
      const k = o2.quick ? 0.35 : 1;
      const plates = rungs.filter((li) => li.classList.contains('is-plate'));
      const rest = rungs.filter((li) => !li.classList.contains('is-plate'));
      rungs.forEach((n) => { n.style.opacity = 0; });
      [parts.marks, parts.med, ...parts.ticks].forEach((n) => { n.style.opacity = 0; });
      live.add(plot([parts.spine], { duration: 500 * k, delay: 200 * k }));
      live.add(animate([parts.marks, parts.med], { opacity: [0, 1], duration: 1, delay: stagger(120 * k, { start: 650 * k }) }));
      // The field climbs in from the bottom; the podium lands last.
      live.add(animate(rest, { opacity: [0, 1], duration: 1, delay: stagger(38 * k, { start: 500 * k, from: 'last' }) }));
      live.add(animate(parts.ticks, { opacity: [0, 1], duration: 1, delay: stagger(38 * k, { start: 560 * k, from: 'last' }) }));
      live.add(plot(parts.links, { duration: 380 * k, gap: 38 * k, delay: 520 * k }));
      const t0 = (620 + rest.length * 38) * k;
      live.add(animate([...plates].reverse(), { opacity: [{ to: 1, duration: 1 }], scale: [1.12, 1], duration: T.snap, delay: stagger(230 * k, { start: t0 }), ease: 'inQuart' }));
    },
  };
}

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/* spec: { view, number, quip, kind?, scope?, note? } */
export function railCard(ctx, spec) {
  const { view } = spec;
  const live = tracker();
  const ladder = ladderRail(view, { you: ctx.who && ctx.who.id, nameOf: ctx.nameOf });
  const len = view.label.length;
  const head = h('div', { class: 'wr-board-head' },
    h('p', { class: 'wr-tag' }, h('b', { class: view.tone === 'lo' ? 'is-low' : null, text: spec.kind || view.kind }), h('span', { text: spec.scope || view.scope })),
    h('p', { class: 'wr-q', text: view.q }),
    labelEl('h2', view.label, len > 18 ? 'xl' : len > 13 ? 'l' : len > 9 ? 'm' : 's', glossOf(view.label)),
    spec.quip ? h('p', { class: 'wr-quip', text: spec.quip }) : null,
    h('p', { class: 'wr-note', text: spec.note || `${view.note} ${cap(view.unit)}.` }),
    spec.more ? h('button', { class: 'wr-link', type: 'button', text: spec.more.text, onclick: (ev) => { ev.stopPropagation(); spec.more.go(); } }) : null);
  const el = h('section', { class: 'wr-card wr-board' },
    spec.number ? h('p', { class: 'wr-num wr-board-big', 'aria-hidden': 'true', text: String(spec.number).padStart(2, '0') }) : null,
    head, ladder.el);
  const kids = [...head.children];

  return {
    el,
    enter() {
      if (!REDUCED) {
        kids.forEach((n) => { n.style.opacity = 0; });
        live.add(animate(kids, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
      }
      ladder.enter(live);
    },
    exit() { live.stop(); },
    resize() { ladder.layout(); },
  };
}
