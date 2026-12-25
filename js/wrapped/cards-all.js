/* Community card layouts. story-all.js decides which cards the year gets
 * and fills in the words and numbers; the functions here only draw. Each
 * returns what the stage expects: { el, enter(), exit(), resize() }. */
import { animate, stagger, h, fmt, odometer, stamp, tracker, hash, REDUCED, T, MONTHS } from './kit.js';
import { shell, specList, hideAll, showAll, numClass } from './cards-you.js';
import { benchRail, tug, clockDial, hourName, contours, tally } from './instruments.js';
import { targetPlate } from './card-shame.js';
import { modelBay } from './prop.js';
import { factionMark } from './marks.js';
import { gapOf } from './boards.js';

const stop = (go) => (ev) => { ev.stopPropagation(); go(); };
const SIG = { i: 'isdf', f: 'scion', e: 'hadean' };

export function buttonRow(buttons) {
  const list = (buttons || []).filter(Boolean);
  if (!list.length) return null;
  return h('div', { class: 'wr-cta' }, list.map((b) => (b.href
    ? h('a', { class: `wr-btn${b.line ? ' wr-btn--line' : ''}`, href: b.href, text: b.text })
    : h('button', { class: `wr-btn${b.line ? ' wr-btn--line' : ''}`, type: 'button', text: b.text, onclick: stop(b.go) }))));
}

/* ------------------------------------------------------------------ */
/* Podium: the name at the top of a board, large, with an instrument beside
 * it (a model from the game, a target plate, tally marks), the next four
 * under it and the whole pool on a rail.
 * o.side: { kind: 'prop', stem, name } | { kind: 'target' } | { kind: 'tally' } */
function podiumSide(o, view, first) {
  const side = o.side;
  if (!side) return null;
  if (side.kind === 'prop') {
    const bay = modelBay(side.stem, o.sig, { name: side.name });
    return { el: bay.el, enter: (live, d) => bay.enter(live, d), exit: () => bay.exit(), resize: () => bay.resize() };
  }
  if (side.kind === 'target') {
    const t = targetPlate(first.v, view.stat.median, hash(view.board.id + first.p));
    return { el: h('div', { class: 'wr-stat-target wr-target' }, t.svg), enter(live, d) {
      if (REDUCED) return;
      t.shots.forEach((n) => { n.style.opacity = 0; });
      live.add(animate(t.shots, { opacity: [0, 1], duration: 1, delay: stagger(14, { start: d }) }));
    } };
  }
  if (side.kind === 'tally') return tally(Math.round(side.n != null ? side.n : first.v), { cap: 60, perRow: 4 });
  return null;
}
export function podiumCard(ctx, o) {
  const { view } = o;
  const { stat } = view;
  const youId = ctx.who && ctx.who.id;
  const [first, ...others] = view.rows;
  const name = ctx.nameOf(first.p);
  const entry = ctx.data.players[first.p] || {};
  const odo = odometer(view.show(first.v));
  const bay = podiumSide(o, view, first);
  const you = youId ? view.rows.find((r) => r.p === youId) : null;
  // o.cols: the value in parts, one column each, with the value itself last. The
  // list then starts at first place, so every row shows the same columns.
  const cols = o.cols || null;
  const rest = cols ? view.rows.slice(0, 5) : others.slice(0, 4);
  if (you && you.place > 5) rest.push(you);
  const restEls = rest.map((r) => h('li', { class: r.p === youId ? 'is-you' : null },
    h('span', { class: 'rk', text: `${r.tied > 1 ? '=' : ''}${String(r.rank).padStart(2, '0')}` }),
    h('span', { class: 'nm', text: ctx.nameOf(r.p) }),
    cols ? cols.map((col) => h('span', { class: 'pt wr-num', text: col.of(r) })) : null,
    h('span', { class: 'vl wr-num', text: view.show(r.v) }),
    cols ? null : h('span', { class: 'gp', text: o.tag ? o.tag(r) : gapOf(stat, r.v, first.v) })));
  const colHead = cols ? h('li', { class: 'is-head' }, h('span'), h('span'),
    cols.map((col) => h('span', { class: 'pt' }, col.label, col.short ? h('i', { text: col.short }) : null)),
    h('span', { class: 'vl' }, o.colsTotal || 'Combined', h('i', { text: o.colsTotalShort || 'All' }))) : null;
  const lead = first.tied > 1 ? 'Joint first' : 'First';
  const rail = benchRail(stat, { you: you ? you.p : null, youName: you ? ctx.nameOf(you.p).toUpperCase() : '', place: you ? you.rank : 0,
    nameOf: (p) => ctx.nameOf(p).toUpperCase(), show: view.show });
  const main = h('div', { class: 'wr-podium-main' },
    h('p', { class: 'wr-podium-rank' }, factionMark(entry.fac), h('span', { text: first.p === youId ? `${lead}. That is you.` : lead })),
    h('h3', { class: 'wr-podium-name', style: `--ch:${Math.max(4, name.length)}`, text: name }),
    h('p', { class: 'wr-podium-val wr-num' }, odo.el),
    h('p', { class: 'wr-stat-unit', text: o.tag && o.tag(first) ? `${view.unit} · ${o.tag(first)}` : view.unit }));
  const list = h('ol', { class: `wr-podium-rest${cols ? ' has-cols' : o.tag ? ' has-tags' : ''}`, style: cols ? `--parts:${cols.length}` : null }, colHead, restEls);
  const body = h('div', { class: 'wr-pc-body wr-podium' },
    h('div', { class: `wr-stat-top${bay ? ' has-side' : ''}` }, main, bay ? h('div', { class: 'wr-stat-side' }, bay.el) : null),
    list,
    h('div', { class: 'wr-bench-wrap' }, rail.el));
  const c = shell({ layout: 'podium', tone: view.tone, kind: o.kind || view.kind, scope: view.scope, q: view.q, label: view.label,
    quip: o.quip, note: o.note || view.note, number: o.number }, body);
  const reveal = [main.children[0], main.children[3]];
  hideAll([...reveal, ...restEls]);
  if (!REDUCED) main.children[1].style.clipPath = 'inset(0 100% 0 0)';
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (bay && bay.enter) bay.enter(c.live, 350);
      rail.enter(c.live, 1100);
      if (REDUCED) return;
      c.live.add(animate(main.children[1], { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'], duration: 420, delay: 300, ease: 'inOutQuart' }));
      c.live.add(odo.roll(520));
      showAll(c.live, reveal, 650, 120);
      c.live.add(animate(restEls, { opacity: [0, 1], x: [18, 0], duration: T.snap, delay: stagger(80, { start: 900 }), ease: 'outExpo' }));
    },
    exit() { c.live.stop(); if (bay && bay.exit) bay.exit(); },
    resize() { rail.layout(); if (bay && bay.resize) bay.resize(); },
  };
}

/* ------------------------------------------------------------------ */
/* Roll call: every player of the year on one wall, sized by games played. */
export function rollCard(ctx, o) {
  const odos = o.counts.map(([, v]) => odometer(v));
  const counts = h('ul', { class: 'wr-cover-counts' }, o.counts.map(([lb], i) => h('li', null,
    h('span', { class: 'wr-num' }, odos[i].el), h('span', { class: 'lb', text: lb }))));
  const tags = o.names.map((p) => h('li', { class: [`is-t${p.tier}`, p.you ? 'is-you' : '', p.isNew ? 'is-new' : ''].join(' ').trim(), data: { sig: SIG[p.fac] || 'isdf' } },
    p.page ? h('a', { href: p.page, text: p.name }) : p.name));
  const wall = h('ol', { class: 'wr-roll-wall', 'aria-label': 'Every player of the year' }, tags);
  const formats = o.formats && o.formats.length ? h('ul', { class: 'wr-roll-formats' }, o.formats.map(([lb, v]) => h('li', null,
    h('b', { class: 'wr-num', text: v }), h('span', { text: lb })))) : null;
  const body = h('div', { class: 'wr-pc-body wr-roll' }, counts, wall,
    h('p', { class: 'wr-note', text: o.wallNote }), formats);
  const c = shell(o, body);
  hideAll([...counts.children, ...tags, formats]);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      showAll(c.live, [...counts.children], 300, 110);
      odos.forEach((od, i) => c.live.add(od.roll(320 + i * 110)));
      if (!REDUCED) c.live.add(animate(tags, { opacity: [0, 1], duration: 1, delay: stagger(22, { start: 700 }) }));
      showAll(c.live, [formats], 900 + tags.length * 22);
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* The calendar: twelve month columns, and a clock dial of start hours in
 * the visitor's own time. */
export function yearCard(ctx, o) {
  const max = Math.max(...o.months.map((m) => m.games), 1);
  const peak = o.months.reduce((a, m) => (m.games > a.games ? m : a), o.months[0]);
  const cols = o.months.map((m, i) => h('li', { class: [m === peak ? 'is-peak' : '', m.dark ? 'is-dark' : ''].join(' ').trim() || null },
    h('small', { text: String(m.games) }), h('i', { style: `--f:${m.games / max}` }), h('b', { text: MONTHS[i] })));
  const months = h('ol', { class: 'wr-months', role: 'img', 'aria-label': 'Games per month' }, cols);
  const dial = clockDial(o.starts);
  const specs = specList([...o.facts,
    ['Game night', dial.dayName, `${dial.days[dial.peakDay]} recorded games`],
    ['Peak hour', hourName(dial.peakHour), 'your local time']], 'is-stack');
  const body = h('div', { class: 'wr-pc-body wr-yearcal' }, months,
    o.monthsNote ? h('p', { class: 'wr-months-cap' }, h('i', { 'aria-hidden': 'true' }), o.monthsNote) : null, specs, dial.el);
  const c = shell(o, body);
  hideAll([...specs.children]);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (!REDUCED) c.live.add(animate(cols.map((li) => li.children[1]), { scaleY: [0, 1], duration: T.move, delay: stagger(55, { start: 350 }), ease: 'outExpo' }));
      showAll(c.live, [...specs.children], 900);
      dial.enter(c.live, 1000);
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* The tally: the year's counters on odometers. */
export function tallyCard(ctx, o) {
  const odos = o.cells.map((cell) => odometer(cell[1]));
  const cells = o.cells.map((cell, i) => h('li', null,
    h('span', { class: 'lb', text: cell[0] }), h('span', { class: 'wr-num' }, odos[i].el), h('span', { class: 'pl', text: cell[2] || '' })));
  const grid = h('ul', { class: 'wr-specs is-grid wr-tally-grid' }, cells);
  const bay = o.prop ? modelBay(o.prop.stem, o.sig || ctx.sig, { name: o.prop.name }) : null;
  const heroOdo = odometer(o.hero);
  const hero = h('p', { class: 'wr-grid-hero wr-num' }, heroOdo.el);
  const body = h('div', { class: 'wr-pc-body wr-gridbody' },
    h('div', { class: `wr-stat-top${bay ? ' has-side' : ''}` },
      h('div', { class: 'wr-stat-main' }, h('p', { class: 'wr-note', text: o.heroTag }), hero),
      bay ? h('div', { class: 'wr-stat-side' }, bay.el) : null),
    grid);
  const c = shell(o, body);
  hideAll(cells);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      c.live.add(heroOdo.roll(300));
      if (bay) bay.enter(c.live, 400);
      showAll(c.live, cells, 600, 80);
      odos.forEach((od, i) => c.live.add(od.roll(620 + i * 80)));
    },
    exit() { c.live.stop(); if (bay) bay.exit(); },
    resize() { if (bay) bay.resize(); },
  };
}

/* ------------------------------------------------------------------ */
/* Faction wars: three panes in the three faction inks, and a rope for
 * each matchup. */
export function factionsCard(ctx, o) {
  const max = Math.max(...o.factions.map((f) => f.share));
  const fills = [];
  const panes = o.factions.map((f) => {
    const fill = h('i', { style: `--f:${f.share / max}` });
    fills.push(fill);
    return h('div', { class: `wr-fac-pane${f.top ? ' is-top' : ''}`, data: { sig: SIG[f.key] } },
      h('p', { class: 'wr-fac-name' }, factionMark(f.key), h('span', { text: f.name })),
      h('p', { class: 'wr-fac-win wr-num', text: fmt.pct(f.win, 0) }),
      h('p', { class: 'wr-duo-line', text: `won ${fmt.int(f.wins)} of ${fmt.int(f.decided)} decided` }),
      h('div', { class: 'wr-fac-share' }, fill),
      h('p', { class: 'wr-duo-line', text: `picked ${fmt.int(f.n)} times, ${fmt.pct(f.share, 0)} of sides` }));
  });
  const ropes = o.matchups.map((m) => {
    const t = tug({ label: m.aName, v: m.a_wins }, { label: m.bName, v: m.b_wins }, { small: true });
    t.el.dataset.sig = SIG[m.a];
    return t;
  });
  const body = h('div', { class: 'wr-pc-body wr-facs' },
    h('div', { class: 'wr-fac-panes' }, panes),
    h('div', { class: 'wr-tug-subs' }, ropes.map((t) => h('div', null, t.el))),
    h('p', { class: 'wr-note', text: o.foot }));
  const c = shell(o, body);
  hideAll(panes);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (REDUCED) return;
      c.live.add(animate(panes, { opacity: [{ to: 1, duration: 1 }], y: [24, 0], duration: T.move, delay: stagger(160, { start: 400 }), ease: 'outExpo' }));
      c.live.add(animate(fills, { scaleX: [0, 1], duration: T.move, delay: stagger(160, { start: 700 }), ease: 'outExpo' }));
      ropes.forEach((t, i) => t.enter(c.live, 1100 + i * 180));
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* Ledger: a ruled table. The first cell of a row is the thing (a weapon,
 * a map, a commander); the rest are names and numbers about it. A terrain
 * plate or a model can sit behind or beside it. */
function cellOf(cell, col) {
  const c = cell == null ? { text: '' } : typeof cell === 'object' ? cell : { text: String(cell) };
  const cls = [col.head ? 'hd' : col.num ? 'wr-num' : 'tx', col.wide ? 'is-wide' : '', c.you ? 'is-you' : '', c.low ? 'is-low' : ''].join(' ').trim();
  return h('span', { class: cls, data: c.sig ? { sig: c.sig } : null },
    c.href ? h('a', { href: c.href, text: c.text }) : c.text,
    // `wide` is the part of the small print a narrow screen can do without.
    c.sub ? h('small', null, c.sub, c.wide ? h('span', { class: 'is-wide', text: ` · ${c.wide}` }) : null) : null);
}
export function ledgerCard(ctx, o) {
  const cols = o.cols;
  const tpl = cols.map((col) => col.w || (col.head ? 'minmax(0,1.25fr)' : col.num ? 'auto' : 'minmax(0,1fr)')).join(' ');
  const narrowTpl = cols.filter((col) => !col.wide).map((col) => col.w || (col.head ? 'minmax(0,1.2fr)' : col.num ? 'auto' : 'minmax(0,1fr)')).join(' ');
  const headRow = h('li', { class: 'is-head' }, cols.map((col) => h('span', { class: [col.wide ? 'is-wide' : '', col.num ? 'is-num' : ''].join(' ').trim() || null, text: col.label })));
  const rows = o.rows.map((r) => h('li', { class: [r.hot ? 'is-hot' : '', r.you ? 'is-you' : '', r.extra ? 'is-extra' : ''].join(' ').trim() || null,
    data: r.sig ? { sig: r.sig } : null }, r.cells.map((cell, i) => cellOf(cell, cols[i]))));
  const table = h('ol', { class: `wr-ledger${o.rows.length > 9 ? ' is-dense' : ''}`, style: `--tpl:${tpl};--tpl-n:${narrowTpl}` }, headRow, rows);
  // o.prop: one model beside the table. o.props: a row of them, each captioned with its name alone.
  const many = o.props && o.props.length > 1 ? o.props : null;
  const bays = many ? many.map((m) => modelBay(m.stem, o.sig || ctx.sig, { name: m.name, caption: 'name', label: `Line drawing of a ${m.name}` }))
    : o.prop ? [modelBay(o.prop.stem, o.sig || ctx.sig, { name: o.prop.name, cls: 'wr-ledger-bay' })] : [];
  const bay = many ? { el: h('div', { class: 'wr-ledger-bays', style: `--n:${bays.length}` }, bays.map((x) => x.el)) } : bays[0] || null;
  const plateHost = o.plate ? h('div', { class: 'wr-turf-plate', 'aria-hidden': 'true' }) : null;
  const specs = specList(o.extras);
  const body = h('div', { class: `wr-pc-body wr-ledgerbody${bay ? ' has-bay' : ''}` }, bay ? bay.el : null, table, specs,
    o.foot ? h('p', { class: 'wr-note', text: o.foot }) : null,
    o.more ? h('button', { class: 'wr-link', type: 'button', text: o.more.text, onclick: stop(o.more.go) }) : null);
  const c = shell(o, body, plateHost);
  hideAll(rows);
  let gone = false;
  return {
    el: c.el,
    enter() {
      c.enterHead();
      bays.forEach((x, n) => x.enter(c.live, 300 + n * 350));
      if (plateHost) {
        ctx.terrain(o.plate).then((t) => {
          if (!t || gone) return;
          const plate = contours(t, 'wr-plate');
          plateHost.append(plate.el, h('p', { class: 'wr-plate-cap' }, h('b', { text: t.title }), `${Math.round(t.min_m)} to ${Math.round(t.max_m)} m`));
          plate.enter(c.live, 0);
        });
      }
      if (REDUCED) return;
      c.live.add(animate(rows, { opacity: [0, 1], x: [18, 0], duration: T.snap, delay: stagger(Math.min(80, 720 / rows.length), { start: 420 }), ease: 'outExpo' }));
      showAll(c.live, specs ? [...specs.children] : [], 1200);
    },
    exit() { gone = true; c.live.stop(); bays.forEach((x) => x.exit()); },
    resize() { bays.forEach((x) => x.resize()); },
  };
}

/* ------------------------------------------------------------------ */
/* Plates: a wall of small plaques, one per record or award. */
export function platesCard(ctx, o) {
  const plates = o.plates.map((p) => h('li', { class: [p.you ? 'is-you' : '', p.sour ? 'is-sour' : '', p.extra ? 'is-extra' : ''].join(' ').trim() || null },
    h('span', { class: 'tg', text: p.tag }),
    h('span', { class: `vl ${numClass(p.value)}`, text: p.value }),
    p.unit ? h('span', { class: 'un', text: p.unit }) : null,
    h('span', { class: 'nm', text: p.title }),
    p.sub ? h('span', { class: 'sb', text: p.sub }) : null,
    p.href ? h('a', { class: 'wr-link', href: p.href, text: p.linkText || 'Open the match' }) : null));
  const wall = h('ol', { class: `wr-plates is-${o.size || 'm'}`, style: `--cols:${o.cols || 4}` }, plates);
  const body = h('div', { class: 'wr-pc-body wr-platesbody' }, wall,
    o.foot ? h('p', { class: 'wr-note', text: o.foot }) : null,
    o.more ? h('button', { class: 'wr-link', type: 'button', text: o.more.text, onclick: stop(o.more.go) }) : null);
  const c = shell(o, body);
  hideAll(plates);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (REDUCED) return;
      c.live.add(animate(plates, { opacity: [{ to: 1, duration: 1 }], scale: [1.08, 1], duration: T.snap, delay: stagger(Math.min(90, 900 / plates.length), { start: 420 }), ease: 'inQuart' }));
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* Bands: the VSR-T ladder as shelves, one per band, players in ladder
 * order. A band and a place only; the rating itself is never printed. */
export function bandsCard(ctx, o) {
  const youId = ctx.who && ctx.who.id;
  const names = [];
  const shelves = o.bands.map((band) => {
    const chips = band.players.map((p) => {
      const chip = h('li', { class: p.id === youId ? 'is-you' : null, data: { sig: SIG[p.fac] || 'isdf' } },
        h('small', { text: String(p.place).padStart(2, '0') }), p.name);
      names.push(chip);
      return chip;
    });
    return h('li', null, h('span', { class: 'bd', text: band.label }), h('ol', null, chips));
  });
  const wall = h('ol', { class: 'wr-shelves' }, shelves);
  const specs = specList(o.extras);
  const body = h('div', { class: 'wr-pc-body wr-shelfbody' }, wall, specs);
  const c = shell(o, body);
  hideAll([...shelves.map((li) => li.children[0]), ...names]);
  return {
    el: c.el,
    enter() {
      c.enterHead();
      if (REDUCED) return;
      c.live.add(animate(shelves.map((li) => li.children[0]), { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(70, { start: 350 }), ease: 'outExpo' }));
      c.live.add(animate(names, { opacity: [{ to: 1, duration: 1 }], scale: [1.12, 1], duration: T.snap, delay: stagger(45, { start: 600 }), ease: 'inQuart' }));
    },
    exit() { c.live.stop(); },
  };
}

/* ------------------------------------------------------------------ */
/* The last card: where to go next. */
export function endCard(ctx, o) {
  const live = tracker();
  const yy = String(ctx.year);
  const stampEl = h('div', { class: 'wr-stamp wr-end-stamp' }, o.stamp, h('small', { text: o.stampSub }));
  const specs = specList(o.extras, 'is-wide');
  const title = h('h2', { class: 'wr-end-title' }, h('span', { text: o.title[0] }), h('span', { class: 'wr-num', text: yy }), h('span', { text: o.title[1] }));
  const el = h('section', { class: 'wr-card wr-end' },
    h('p', { class: 'wr-tag' }, h('b', { text: 'Debrief ends' }), h('span', { text: o.scope })),
    h('div', { class: 'wr-end-wrap' }, title, stampEl),
    h('p', { class: 'wr-quip', text: o.quip }),
    specs,
    buttonRow(o.buttons),
    h('p', { class: 'wr-note', text: o.note }));
  const kids = [el.children[0], el.children[2], ...(specs ? specs.children : []), ...[...el.children].slice(4)];
  hideAll([...kids, ...title.children]);
  if (!REDUCED) stampEl.style.opacity = 0;
  return {
    el,
    enter() {
      if (REDUCED) return;
      live.add(animate([...title.children], { opacity: [{ to: 1, duration: 1 }], scale: [1.4, 1], duration: T.snap, delay: stagger(240, { start: 200 }), ease: 'inQuart' }));
      live.add(stamp(stampEl, 1000, el));
      live.add(animate(kids, { opacity: [0, 1], y: [10, 0], duration: T.snap, delay: stagger(100, { start: 1200 }), ease: 'outExpo' }));
    },
    exit() { live.stop(); },
  };
}
