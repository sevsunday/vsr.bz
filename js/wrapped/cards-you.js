/* Personal card layouts. story-you.js decides which cards a player gets
 * and fills in the words and numbers; the functions here only draw. Each
 * returns what the stage expects: { el, enter(), exit(), resize() }. */
import { animate, stagger, steps, h, labelEl, fmt, odometer, stamp, tracker, REDUCED, T } from './kit.js';
import { glossOf } from './copy.js';
import { benchRail, tug, clockDial, hourName, tally, scrapGauge, scope, axisName, contours, pips } from './instruments.js';
import { targetPlate } from './card-shame.js';
import { punchTape } from './card-title.js';
import { modelBay } from './prop.js';

const KIND = { hi: 'Highlight', lo: 'Lowlight', mid: 'On file', file: 'On file' };

/* The frame every personal card shares: tag, question, label, line, note
 * on one side, the instrument on the other. */
/* The small print: what the card measures, then who it is ranked against
 * or any other caveat. */
export const smallPrint = (o) => {
  const text = [o.what, o.note].filter(Boolean).join(' ');
  return text ? h('p', { class: 'wr-note', text }) : null;
};

export function shell(o, body, extra) {
  const live = tracker();
  const len = o.label.length;
  const head = h('header', { class: 'wr-pc-head' },
    h('p', { class: 'wr-tag' }, h('b', { class: o.tone === 'lo' ? 'is-low' : null, text: o.kind || KIND[o.tone] || KIND.file }), h('span', { text: o.scope })),
    o.q ? h('p', { class: 'wr-q', text: o.q }) : null,
    labelEl('h2', o.label, len > 18 ? 'xl' : len > 13 ? 'l' : len > 9 ? 'm' : 's', glossOf(o.label)),
    o.quip ? h('p', { class: 'wr-quip', text: o.quip }) : null,
    smallPrint(o));
  const el = h('section', { class: `wr-card wr-pc wr-pc--${o.layout}`, data: { tone: o.tone || 'file' } },
    o.number ? h('p', { class: 'wr-num wr-pc-big', 'aria-hidden': 'true', text: String(o.number).padStart(2, '0') }) : null,
    extra || null, head, body);
  const kids = [...head.children];
  if (!REDUCED) kids.forEach((n) => { n.style.opacity = 0; });
  return {
    el, live, head,
    enterHead() {
      if (REDUCED) return;
      live.add(animate(kids, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
    },
  };
}

export const hideAll = (nodes) => { if (!REDUCED) nodes.forEach((n) => { if (n) n.style.opacity = 0; }); };
export const showAll = (live, nodes, start, gap = 80) => {
  const list = nodes.filter(Boolean);
  if (!REDUCED && list.length) live.add(animate(list, { opacity: [0, 1], y: [10, 0], duration: T.snap, delay: stagger(gap, { start }), ease: 'outExpo' }));
};

/* Numbers go in stencil; names and other words in the poster face. */
export const numClass = (v) => (/^[−+-]?\d/.test(String(v)) && String(v).length <= 12 ? 'wr-num' : 'wr-num is-word');

export function specList(rows, cls = '') {
  if (!rows || !rows.length) return null;
  return h('ul', { class: `wr-specs ${cls}`.trim() }, rows.map((r) => h('li', null,
    h('span', { class: 'lb', text: r[0] }),
    r[3] ? h('a', { class: numClass(r[1]), href: r[3], text: r[1] }) : h('span', { class: numClass(r[1]), text: r[1] }),
    r[2] ? h('span', { class: 'pl', text: r[2] }) : null)));
}

/* ------------------------------------------------------------------ */
/* One ranked number: the value on an odometer, the place, the pool on a
 * bench rail, and up to three supporting numbers. */
export function statCard(ctx, o) {
  const odo = odometer(o.valueText);
  const rail = o.stat ? benchRail(o.stat, { you: ctx.subject.id, youName: ctx.subject.name.toUpperCase(), place: o.rec.place,
    nameOf: (p) => ctx.nameOf(p).toUpperCase(), show: o.show }) : null;
  let side = null;
  if (o.viz === 'target') {
    const t = targetPlate(o.rec.v, o.stat.median, o.seed);
    side = { el: h('div', { class: 'wr-stat-target wr-target' }, t.svg), enter(live, d) {
      if (REDUCED) return;
      t.shots.forEach((n) => { n.style.opacity = 0; });
      live.add(animate(t.shots, { opacity: [0, 1], duration: 1, delay: stagger(14, { start: d }) }));
    } };
  } else if (o.viz === 'tally') side = tally(Math.round(o.tallyN != null ? o.tallyN : o.rec.v), { cap: 60, perRow: 4 });
  else if (o.viz === 'gauge') side = null;
  else if (o.prop) side = modelBay(o.prop, ctx.sig, { name: o.propName });
  const gauge = o.viz === 'gauge' ? scrapGauge(o.rec.v, o.stat.median, { who: ctx.mine ? 'YOU' : ctx.subject.name.toUpperCase() }) : null;
  const specs = specList(o.extras);
  const placeEl = h('p', { class: 'wr-stat-place' },
    h('b', { text: fmt.ord(o.rec.place) }), h('span', { text: ` of ${o.rec.pool}${o.poolNoun ? ' ' + o.poolNoun : ''}` }),
    o.rec.tied ? h('i', { text: ` · tied with ${o.rec.tied}` }) : null);
  const main = h('div', { class: 'wr-stat-main' },
    h('p', { class: 'wr-stat-val wr-num', style: `--ch:${Math.max(3, o.valueText.length + (o.suffix ? 1 : 0))}` }, odo.el, o.suffix ? h('small', { text: o.suffix }) : null),
    h('p', { class: 'wr-stat-unit', text: o.unit }),
    placeEl);
  const body = h('div', { class: 'wr-pc-body wr-stat' },
    h('div', { class: `wr-stat-top${side ? ' has-side' : ''}` }, main, side ? h('div', { class: 'wr-stat-side' }, side.el) : null),
    gauge ? gauge.el : null,
    rail ? h('div', { class: 'wr-bench-wrap' }, rail.el) : null,
    specs);
  const c = shell(o, body);
  hideAll([placeEl, main.children[1], ...(specs ? specs.children : [])]);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      c.live.add(odo.roll(260));
      showAll(c.live, [main.children[1], placeEl], 700, 120);
      if (side && side.enter) side.enter(c.live, 500);
      if (gauge) gauge.enter(c.live, 800);
      if (rail) rail.enter(c.live, 900);
      showAll(c.live, specs ? [...specs.children] : [], 1500);
    },
    exit() { c.live.stop(); if (side && side.exit) side.exit(); },
    resize() { if (rail) rail.layout(); if (side && side.resize) side.resize(); },
  };
}

/* ------------------------------------------------------------------ */
/* Two things side by side: best and worst, longest and shortest. */
export function duoCard(ctx, o) {
  const panes = o.panes.map((p, i) => h('div', { class: `wr-duo-pane is-${i ? 'b' : 'a'}${p.sour ? ' is-sour' : ''}` },
    h('p', { class: 'wr-duo-tag', text: p.tag }),
    h('p', { class: 'wr-duo-val wr-num', text: p.value }),
    h('p', { class: 'wr-duo-title', text: p.title }),
    (p.lines || []).map((line) => h('p', { class: 'wr-duo-line', text: line })),
    p.pips ? pips(p.pips[0], p.pips[1]) : null,
    p.href ? h('a', { class: 'wr-link', href: p.href, text: p.linkText || 'Open the match' }) : null));
  const body = h('div', { class: 'wr-pc-body wr-duo' }, panes, specList(o.extras, 'is-wide'));
  const c = shell(o, body);
  hideAll(panes);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (REDUCED) return;
      c.live.add(animate(panes, { opacity: [{ to: 1, duration: 1 }], x: (el, i) => [i ? 40 : -40, 0], duration: T.move, delay: stagger(260, { start: 450 }), ease: 'outExpo' }));
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* A tug of war, with smaller ropes and facts under it. */
export function tugCard(ctx, o) {
  const main = tug(o.main.a, o.main.b, { caption: o.main.caption });
  const subs = (o.subs || []).map((sb) => ({ t: tug(sb.a, sb.b, { small: true }), title: sb.title }));
  const specs = specList(o.extras);
  const body = h('div', { class: 'wr-pc-body wr-tugs' },
    o.versus ? h('p', { class: 'wr-versus' }, h('span', { text: o.versus[0] }), h('i', { text: 'vs' }), h('span', { text: o.versus[1] })) : null,
    main.el,
    subs.length ? h('div', { class: 'wr-tug-subs' }, subs.map((sb) => h('div', null, h('p', { class: 'wr-note', text: sb.title }), sb.t.el))) : null,
    specs);
  const c = shell(o, body);
  const reveal = [...body.children];
  hideAll(reveal);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      showAll(c.live, reveal, 380, 140);
      main.enter(c.live, 700);
      subs.forEach((sb, i) => sb.t.enter(c.live, 1100 + i * 200));
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* Rows of bars drawn to one scale. */
export function barsCard(ctx, o) {
  const max = Math.max(...o.rows.map((r) => r.v), 1e-9);
  const fills = [];
  const rows = o.rows.map((r) => {
    const fill = h('i', { style: `--f:${Math.max(0.004, r.v / max)}` });
    fills.push(fill);
    return h('li', { class: r.hot ? 'is-hot' : null, data: r.sig ? { sig: r.sig } : null },
      h('span', { class: 'nm' }, r.label, r.sub ? h('small', { text: r.sub }) : null),
      h('span', { class: 'bar' }, fill, r.pips ? pips(r.pips[0], r.pips[1], 30) : null),
      h('span', { class: 'vl wr-num', text: r.show }),
      r.note ? h('span', { class: 'nt', text: r.note }) : null);
  });
  const list = h('ol', { class: `wr-bars${o.rows.length > 7 ? ' is-dense' : ''}` }, rows);
  const specs = specList(o.extras);
  const bay = o.prop ? modelBay(o.prop, ctx.sig, { name: o.propName, cls: 'wr-ledger-bay' }) : null;
  const body = h('div', { class: `wr-pc-body wr-barsbody${bay ? ' has-bay' : ''}` }, bay ? bay.el : null, list, specs);
  const c = shell(o, body);
  hideAll(rows);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (bay) bay.enter(c.live, 300);
      if (REDUCED) return;
      c.live.add(animate(rows, { opacity: [0, 1], duration: 1, delay: stagger(70, { start: 400 }) }));
      c.live.add(animate(fills, { scaleX: [0, 1], duration: T.move, delay: stagger(70, { start: 450 }), ease: 'outExpo' }));
      showAll(c.live, specs ? [...specs.children] : [], 600 + rows.length * 70);
    },
    exit() { c.live.stop(); if (bay) bay.exit(); },
    resize() { if (bay) bay.resize(); },
  };
}

/* ------------------------------------------------------------------ */
/* The calendar: the player's nights on a punch tape, and a clock dial of
 * start hours in the visitor's own time. */
export function calendarCard(ctx, o) {
  const { player, year } = ctx;
  const a = player.activity;
  // One column a week: the card's tape is half the width of the title's.
  const tape = punchTape(year, a.by_night, true, 'wr-tape-you');
  const dial = a.starts && a.starts.length >= 10 ? clockDial(a.starts) : null;
  const facts = [
    ['First game', fmt.day(a.first), ''],
    ['Last game', fmt.day(a.last), ''],
    ['Busiest night', `${a.busiest_night.games}`, `games on ${fmt.day(a.busiest_night.night)}`],
  ];
  if (dial) facts.push(['Game night', dial.dayName, `${dial.days[dial.peakDay]} recorded games`], ['Peak hour', hourName(dial.peakHour), 'your local time']);
  const specs = specList(facts, 'is-stack');
  const tapeWrap = h('div', { class: 'wr-tape' }, tape.svg,
    h('p', { class: 'wr-note', text: `One column per ${tape.span === 7 ? 'week' : 'night'}. One hole per ${tape.per === 1 ? 'game' : tape.per + ' games'}.` }));
  const body = h('div', { class: `wr-pc-body wr-cal${dial ? '' : ' no-dial'}` }, tapeWrap, specs, dial ? dial.el : null);
  const c = shell(o, body);
  hideAll([...specs.children]);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (!REDUCED) c.live.add(animate(tape.feed, { width: [0, tape.width], duration: 1300, delay: 350, ease: steps(tape.cols > 60 ? 73 : tape.cols) }));
      showAll(c.live, [...specs.children], 900);
      if (dial) dial.enter(c.live, 1000);
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* Home turf: the most-played map as a contour plate, and the record on
 * each of the player's regular maps: overall, as commander and as a thug,
 * under a header that says so. Map names are never cut short. */
export function turfCard(ctx, o) {
  const plateHost = h('div', { class: 'wr-turf-plate', 'aria-hidden': 'true' });
  const wl = (r) => (r && r.w + r.l > 0 ? `${r.w}–${r.l}` : '—');
  const said = (r) => (r && r.w + r.l > 0 ? `${r.w} wins, ${r.l} losses` : 'no decided games');
  const head = h('li', { class: 'is-head', 'aria-hidden': 'true' },
    h('span', { class: 'nm', text: 'Map' }), h('span', { class: 'pp' }),
    h('span', { class: 'vl', text: 'W/L' }),
    h('span', { class: 'rl' }, h('span', { class: 'lg', text: 'W/L as commander' }), h('span', { class: 'sm', text: 'Cmd' })),
    h('span', { class: 'rl' }, h('span', { class: 'lg', text: 'W/L as a thug' }), h('span', { class: 'sm', text: 'Thug' })),
    h('span', { class: 'nt', text: 'Games' }));
  const rows = o.maps.map((m, i) => h('li', { class: i === 0 ? 'is-hot' : null,
    'aria-label': `${m.title}: ${m.g} games, ${said(m)} overall, ${said(m.cmd)} as commander, ${said(m.thug)} as a thug` },
    h('span', { class: 'nm', text: m.title }),
    h('span', { class: 'pp' }, pips(m.w, m.l, 24)),
    h('span', { class: 'vl wr-num', text: wl(m) }),
    h('span', { class: 'rl wr-num', text: wl(m.cmd) }),
    h('span', { class: 'rl wr-num', text: wl(m.thug) }),
    h('span', { class: 'nt wr-num', text: String(m.g) })));
  const list = h('ol', { class: 'wr-turf-rows' }, head, rows);
  const specs = specList(o.extras);
  const body = h('div', { class: 'wr-pc-body wr-turf' }, list, specs);
  const c = shell(o, body, plateHost);
  hideAll([head, ...rows]);
  let plate = null;
  let gone = false;
  return {
    el: c.el,
    enter() {
      c.enterHead();
      ctx.terrain(o.maps[0].key).then((t) => {
        if (!t || gone) return;
        plate = contours(t, 'wr-plate');
        plateHost.append(plate.el, h('p', { class: 'wr-plate-cap' }, h('b', { text: t.title }), `${Math.round(t.min_m)} to ${Math.round(t.max_m)} m`));
        plate.enter(c.live, 0);
      });
      if (REDUCED) return;
      c.live.add(animate([head, ...rows], { opacity: [0, 1], x: [18, 0], duration: T.snap, delay: stagger(90, { start: 450 }), ease: 'outExpo' }));
      showAll(c.live, specs ? [...specs.children] : [], 500 + rows.length * 90);
    },
    exit() { gone = true; c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* The shape of you: the profile axes on a scope. */
export function scopeCard(ctx, o) {
  const sc = scope(o.axes, o.median);
  const specs = specList([
    ['Strongest', axisName(sc.best.k), `${sc.best.d >= 0 ? '+' : '−'}${Math.abs(sc.best.d).toFixed(2)} against the median`],
    ['Weakest', axisName(sc.worst.k), `${sc.worst.d >= 0 ? '+' : '−'}${Math.abs(sc.worst.d).toFixed(2)} against the median`],
  ], 'is-stack');
  const body = h('div', { class: 'wr-pc-body wr-scopebody' }, sc.el,
    h('div', { class: 'wr-scope-side' }, specs,
      h('p', { class: 'wr-note', text: `Solid: ${ctx.mine ? 'you' : ctx.subject.name}. Dashed: the pool median. Further out is more.` })));
  const c = shell(o, body);
  hideAll([...specs.children]);
  return {
    el: c.el, best: sc.best, worst: sc.worst,
    enter() { c.enterHead(); sc.enter(c.live, 350); showAll(c.live, [...specs.children], 2300); },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* Ratings. VSR-C is a number: a range gauge from the year's low to its
 * peak. VSR-T is never shown as a number: a ladder of bands. */
export function ratingCard(ctx, o) {
  let gaugeEl;
  let marks = [];
  const odo = o.mode === 'c' ? odometer(fmt.int(o.r.end)) : null;
  if (o.mode === 'c') {
    const { start, end, low, peak } = o.r;
    const span = Math.max(1, peak - low);
    const at = (v) => `${((v - low) / span) * 100}%`;
    const mk = (cls, v, text) => h('i', { class: `mk ${cls}${(v - low) / span > 0.5 ? ' is-far' : ''}`, style: `left:${at(v)}` }, h('span', { text }));
    marks = [mk('is-start', start, `START ${fmt.int(start)}`), mk('is-end', end, `FINISH ${fmt.int(end)}`)];
    gaugeEl = h('div', { class: 'wr-range' },
      h('div', { class: 'wr-range-ends' }, h('span', null, 'LOW ', h('b', { text: fmt.int(low) })), h('span', null, 'PEAK ', h('b', { text: fmt.int(peak) }))),
      h('div', { class: 'wr-range-bar' },
        h('i', { class: 'run', style: `left:${at(Math.min(start, end))};width:${(Math.abs(end - start) / span) * 100}%` }), marks));
  } else {
    const rung = (name) => { const m = /Tier (\d+) · (Upper|Lower)/.exec(name || ''); return m ? Number(m[1]) * 2 + (m[2] === 'Lower' ? 1 : 0) : null; };
    const pts = { start: rung(o.r.start_band), peak: rung(o.r.peak_band), low: rung(o.r.low_band), now: rung(o.r.band) };
    const used = Object.values(pts).filter((v) => v != null);
    const top = Math.max(0, Math.min(...used) - 1);
    const bot = Math.min(11, Math.max(...used) + 1);
    const rows = [];
    for (let i = top; i <= bot; i++) {
      const tags = [];
      if (pts.peak === i) tags.push('PEAK');
      if (pts.start === i) tags.push('START');
      if (pts.low === i) tags.push('LOW');
      const li = h('li', { class: [pts.now === i ? 'is-now' : '', tags.length ? 'is-mark' : ''].join(' ').trim() || null },
        h('span', { class: 'bd', text: `Tier ${Math.floor(i / 2)} · ${i % 2 ? 'Lower' : 'Upper'}` }),
        h('span', { class: 'tg', text: tags.join(' · ') }),
        pts.now === i ? h('b', { text: 'FINISH' }) : null);
      rows.push(li);
    }
    marks = rows;
    gaugeEl = h('ol', { class: 'wr-bands' }, rows);
  }
  const specs = specList(o.extras);
  const big = o.mode === 'c'
    ? h('p', { class: 'wr-stat-val wr-num' }, odo.el, h('small', { class: o.delta >= 0 ? 'is-up' : 'is-down', text: `${o.delta >= 0 ? '+' : '−'}${Math.abs(Math.round(o.delta))}` }))
    : h('p', { class: 'wr-stat-val wr-num is-band', text: o.r.band });
  const body = h('div', { class: `wr-pc-body wr-rating is-${o.mode}` }, big,
    h('p', { class: 'wr-stat-unit', text: o.unit }), gaugeEl, specs);
  const c = shell(o, body);
  hideAll([...marks, ...(specs ? specs.children : [])]);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (odo) c.live.add(odo.roll(300));
      if (!REDUCED) c.live.add(animate(marks, { opacity: [0, 1], duration: 1, delay: stagger(o.mode === 'c' ? 380 : 90, { start: 700 }) }));
      showAll(c.live, specs ? [...specs.children] : [], 1500);
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* A list of boards the player tops, or props up. */
export function listCard(ctx, o) {
  const rows = o.rows.map((r) => h('li', null,
    h('span', { class: `nm${r.label.length > 34 ? ' is-long' : ''}`, text: r.label }),
    h('span', { class: 'vl wr-num', text: r.show }),
    h('span', { class: 'nt', text: r.note })));
  const list = h('ol', { class: 'wr-list' }, rows, o.more ? h('li', { class: 'is-more' }, h('span', { class: 'nm', text: `and ${o.more} more` })) : null);
  const stampEl = h('div', { class: 'wr-stamp wr-list-stamp' }, o.stamp, h('small', { text: o.stampSub }));
  const body = h('div', { class: 'wr-pc-body wr-listbody' }, list, stampEl);
  const c = shell(o, body);
  hideAll([...list.children]);
  if (!REDUCED) stampEl.style.opacity = 0;
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (REDUCED) return;
      c.live.add(animate([...list.children], { opacity: [0, 1], x: [18, 0], duration: T.snap, delay: stagger(110, { start: 420 }), ease: 'outExpo' }));
      c.live.add(stamp(stampEl, 620 + list.children.length * 110, c.el));
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* Opening book and other "one line plus a grid of ranked numbers" cards. */
export function gridCard(ctx, o) {
  const cells = o.cells.map((cell) => h('li', null,
    h('span', { class: 'lb', text: cell[0] }), h('span', { class: numClass(cell[1]), text: cell[1] }), h('span', { class: 'pl', text: cell[2] || '' })));
  const grid = h('ul', { class: 'wr-specs is-grid' }, cells);
  const prop = o.prop ? modelBay(o.prop, ctx.sig, { name: o.propName }) : null;
  const hero = h('p', { class: 'wr-grid-hero', text: o.hero });
  const body = h('div', { class: 'wr-pc-body wr-gridbody' },
    h('div', { class: `wr-stat-top${prop ? ' has-side' : ''}` },
      h('div', { class: 'wr-stat-main' }, h('p', { class: 'wr-note', text: o.heroTag }), hero),
      prop ? h('div', { class: 'wr-stat-side' }, prop.el) : null),
    grid);
  const c = shell(o, body);
  hideAll([hero, ...cells]);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      showAll(c.live, [hero], 350);
      if (prop) prop.enter(c.live, 400);
      showAll(c.live, cells, 700, 90);
    },
    exit() { c.live.stop(); if (prop) prop.exit(); },
    resize() { if (prop) prop.resize(); },
  };
}

/* ------------------------------------------------------------------ */
/* Cover: whose file this is. */
export function coverCard(ctx, o) {
  const live = tracker();
  const odos = o.counts.map(([, v]) => odometer(v));
  const counts = h('ul', { class: 'wr-cover-counts' }, o.counts.map(([lb], i) => h('li', null,
    h('span', { class: 'wr-num' }, odos[i].el), h('span', { class: 'lb', text: lb }))));
  const prop = o.prop ? modelBay(o.prop, ctx.sig, { name: o.propName, cls: 'wr-cover-bay' }) : null;
  const nameEl = h('h1', { class: 'wr-cover-name', style: `--ch:${Math.max(3, o.name.length)}`, text: o.name });
  const stampEl = h('div', { class: 'wr-stamp wr-cover-stamp' }, o.stamp, h('small', { text: o.stampSub }));
  const buttons = h('div', { class: 'wr-cta' }, o.buttons.map((b) => (b.href
    ? h('a', { class: `wr-btn${b.line ? ' wr-btn--line' : ''}`, href: b.href, text: b.text })
    : h('button', { class: `wr-btn${b.line ? ' wr-btn--line' : ''}`, type: 'button', text: b.text, onclick: (ev) => { ev.stopPropagation(); b.go(); } }))));
  const head = h('div', { class: 'wr-cover-head' },
    h('p', { class: 'wr-title-eyebrow', text: o.eyebrow }),
    h('div', { class: 'wr-cover-namewrap' }, nameEl, stampEl),
    h('p', { class: 'wr-cover-role' }, o.mark, h('span', { text: o.role })),
    h('p', { class: 'wr-quip', text: o.quip }),
    counts, buttons);
  const el = h('section', { class: 'wr-card wr-cover' }, prop ? prop.el : null, head);
  const reveal = [head.children[0], head.children[2], head.children[3], ...counts.children, buttons];
  hideAll(reveal);
  if (!REDUCED) { nameEl.style.clipPath = 'inset(0 100% 0 0)'; stampEl.style.opacity = 0; }
  return {
    el,
    enter() {
      if (prop) prop.enter(live, 300);
      if (REDUCED) return;
      live.add(animate(nameEl, { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'], duration: 480, delay: 120, ease: steps(9) }));
      live.add(animate(reveal, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90, { start: 520 }), ease: 'outExpo' }));
      odos.forEach((od, i) => live.add(od.roll(900 + i * 110)));
      live.add(stamp(stampEl, 1700, el));
    },
    exit() { live.stop(); if (prop) prop.exit(); },
    resize() { if (prop) prop.resize(); },
  };
}

/* ------------------------------------------------------------------ */
/* The verdict: the one label the year earned. */
export function verdictCard(ctx, o) {
  const live = tracker();
  const words = o.title.split(' ');
  const titleEl = h('h2', { class: 'wr-verdict-title', style: `--ch:${Math.max(6, o.title.length)};--wd:${Math.max(4, ...words.map((wd) => wd.length))};--ln:${words.length}` },
    words.map((wd) => h('span', { text: wd })));
  const stampEl = h('div', { class: 'wr-stamp wr-verdict-stamp' }, 'Verdict', h('small', { text: `${ctx.year} season` }));
  const specs = specList(o.extras, 'is-wide');
  const el = h('section', { class: 'wr-card wr-verdict' },
    h('p', { class: 'wr-tag' }, h('b', { text: 'The verdict' }), h('span', { text: o.scope })),
    h('p', { class: 'wr-q', text: o.q }),
    h('div', { class: 'wr-verdict-wrap' }, titleEl, stampEl),
    h('p', { class: 'wr-quip', text: o.why }),
    specs,
    o.what ? h('p', { class: 'wr-note', text: o.what }) : null);
  const kids = [el.children[0], el.children[1], el.children[3], ...(specs ? specs.children : []), ...(o.what ? [el.lastElementChild] : [])];
  hideAll([...kids, ...titleEl.children]);
  if (!REDUCED) stampEl.style.opacity = 0;
  return {
    el,
    enter() {
      if (REDUCED) return;
      live.add(animate(kids.slice(0, 2), { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
      live.add(animate([...titleEl.children], { opacity: [{ to: 1, duration: 1 }], scale: [1.5, 1], duration: T.snap, delay: stagger(320, { start: 600 }), ease: 'inQuart' }));
      const t = 700 + titleEl.children.length * 320;
      live.add(stamp(stampEl, t, el));
      live.add(animate(kids.slice(2), { opacity: [0, 1], y: [10, 0], duration: T.snap, delay: stagger(110, { start: t + 300 }), ease: 'outExpo' }));
    },
    exit() { live.stop(); },
  };
}
