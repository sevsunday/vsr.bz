/* Ladder rail: every ranking on the page uses this instrument. Players are
 * listed in order on the left; on the right each one is a tick on a rail
 * drawn to true scale, so the gaps between players show. The top three get
 * plates, the followed player lights up, and the pool median is marked. */
import { animate, stagger, h, s, fmt, plot, tracker, REDUCED, T } from './kit.js';

const MAX_ROWS = 24;

function pickRows(rows, youId) {
  if (rows.length <= MAX_ROWS) return rows.map((r, i) => ({ ...r, place: i + 1 }));
  const all = rows.map((r, i) => ({ ...r, place: i + 1 }));
  const keep = new Set([...all.slice(0, MAX_ROWS - 6), ...all.slice(-4)].map((r) => r.place));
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

export function railCard(ctx, spec) {
  const { data, who } = ctx;
  const board = data.boards.find((b) => b.id === spec.board);
  const stat = data.stats[board.stat];
  const youId = who && who.id;
  const live = tracker();
  const show = (v) => (stat.fmt === 'pct' ? fmt.pct(v) : fmt.int(v));
  const rows = pickRows(stat.rows, youId);
  const nameOf = (p) => (data.players[p] ? data.players[p].name : p);

  const rungs = rows.map((r) => {
    if (r.gap) return h('li', { class: 'wr-rung is-gap' }, h('span'), h('span', { text: `${r.gap} more` }), h('span'));
    const cls = ['wr-rung', r.place <= 3 ? 'is-plate' : '', r.place === 1 ? 'is-first' : '', r.p === youId ? 'is-you' : ''].join(' ').trim();
    const li = h('li', { class: cls },
      h('span', { class: 'rk', text: String(r.place).padStart(2, '0') }),
      h('span', { class: 'nm' }, nameOf(r.p), h('small', { text: `${r.n} games` })),
      h('span', { class: 'vl', text: show(r.v) }));
    li._row = r;
    return li;
  });
  const list = h('ol', { class: 'wr-rail-rows' }, rungs);
  const scale = s('svg', { class: 'wr-rail-scale', 'aria-hidden': 'true' });
  const rail = h('div', { class: 'wr-rail' }, list, h('div'), scale);

  const el = h('section', { class: 'wr-card wr-board' },
    h('p', { class: 'wr-num wr-board-big', 'aria-hidden': 'true', text: String(spec.number).padStart(2, '0') }),
    h('div', { class: 'wr-board-head' },
      h('p', { class: 'wr-tag' }, h('b', { text: spec.kind }), h('span', { text: spec.scope })),
      h('p', { class: 'wr-q', text: board.q }),
      h('h2', { class: 'wr-label', text: board.label }),
      h('p', { class: 'wr-quip', text: spec.quip }),
      h('p', { class: 'wr-note', text: `${stat.pool} pilots with ${stat.min.n}+ thug games. ${spec.unit}.` })),
    rail);

  let parts = null;

  function layout() {
    const box = rail.getBoundingClientRect();
    const lbox = list.getBoundingClientRect();
    if (!box.width) return;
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
    const pad = (hi - lo) * 0.03 || 1;
    const y = (v) => yTop + (1 - (v - (lo - pad)) / (hi - lo + pad * 2)) * (yBot - yTop);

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
    const span = hi - lo;
    const raw = span / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw) || raw;
    const ym = y(stat.median);
    const room = box.width - xs;
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
      const yy = y(v);
      marks.append(s('line', { class: 'grad', x1: xs, x2: xs + 14, y1: yy, y2: yy }));
      if (Math.abs(yy - ym) > rem && room > 3.2 * rem) {
        marks.append(s('text', { x: xs + 18, y: yy + 0.18 * rem, text: stat.fmt === 'pct' ? Math.round(v * 100) + '%' : fmt.short(v) }));
      }
    }
    const med = s('g', null,
      s('line', { class: 'med', x1: x0 + (xs - x0) * 0.72, x2: xs + 14, y1: ym, y2: ym }),
      room > 3.2 * rem ? s('text', { class: 'medt', x: xs + 18, y: ym - 0.2 * rem, text: 'MEDIAN' }) : null,
      room > 3.2 * rem ? s('text', { class: 'medt', x: xs + 18, y: ym + 0.62 * rem, text: show(stat.median) }) : null);

    scale.append(s('g', null, links), marks, med, spine, s('g', null, ticks));
    parts = { links, ticks, spine, marks, med };
  }

  const hidden = () => [...rungs, ...el.querySelectorAll('.wr-board-head > *')];

  return {
    el,
    enter() {
      layout();
      if (REDUCED) return;
      const head = [...el.querySelectorAll('.wr-board-head > *')];
      const plates = rungs.filter((li) => li.classList.contains('is-plate'));
      const rest = rungs.filter((li) => !li.classList.contains('is-plate'));
      hidden().forEach((n) => { n.style.opacity = 0; });
      [parts.marks, parts.med, ...parts.ticks].forEach((n) => { n.style.opacity = 0; });
      live.add(animate(head, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
      live.add(plot([parts.spine], { duration: 500, delay: 200 }));
      live.add(animate([parts.marks, parts.med], { opacity: [0, 1], duration: 1, delay: stagger(120, { start: 650 }) }));
      // The field climbs in from the bottom; the podium lands last.
      live.add(animate(rest, { opacity: [0, 1], duration: 1, delay: stagger(38, { start: 500, from: 'last' }) }));
      live.add(animate(parts.ticks, { opacity: [0, 1], duration: 1, delay: stagger(38, { start: 560, from: 'last' }) }));
      live.add(plot(parts.links, { duration: 380, gap: 38, delay: 520 }));
      const t0 = 620 + rest.length * 38;
      live.add(animate([...plates].reverse(), { opacity: [{ to: 1, duration: 1 }], scale: [1.12, 1], duration: T.snap, delay: stagger(230, { start: t0 }), ease: 'inQuart' }));
    },
    exit() { live.stop(); },
    resize() { layout(); },
  };
}
