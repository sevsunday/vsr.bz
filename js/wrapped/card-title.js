/* Title card: the year in stencil numerals over a terrain plate of the
 * year's most-played map, a manifest of the year's totals on odometers,
 * and the year's game nights punched into a paper tape. */
import { animate, stagger, steps, h, s, fmt, odometer, stamp, plot, tracker, REDUCED, T, MONTHS } from './kit.js';

const TRACKS = 7;

function terrainPlate(plate, map) {
  const svg = s('svg', { class: 'wr-plate', viewBox: `0 0 ${plate.view} ${plate.view}`, 'aria-hidden': 'true' },
    plate.levels.map((lv, i) => s('path', { d: lv.d, class: i % 3 === 1 ? 'is-index' : null })));
  const cap = h('p', { class: 'wr-plate-cap' },
    h('b', { text: `Plate 01 · ${plate.title}` }),
    `${map.games} games · ${Math.round(plate.min_m)} to ${Math.round(plate.max_m)} m`);
  return { svg, cap };
}

/* One column per night (or per week on a narrow screen); holes stack up
 * with the number of games. */
export function punchTape(year, nights, narrow, clipId = 'wr-tape-clip') {
  const start = Date.UTC(year, 0, 1);
  const days = Math.round((Date.UTC(year + 1, 0, 1) - start) / 864e5);
  const span = narrow ? 7 : 1;
  const cols = Math.ceil(days / span);
  const counts = new Array(cols).fill(0);
  for (const [night, n] of Object.entries(nights)) {
    const d = Math.round((Date.parse(night + 'T00:00:00Z') - start) / 864e5);
    if (d >= 0 && d < days) counts[Math.floor(d / span)] += n;
  }
  const per = Math.max(1, Math.ceil(Math.max(...counts) / TRACKS));
  const W = narrow ? 420 : 1000;
  const padX = 10;
  const step = (W - padX * 2) / cols;
  const r = Math.min(step * 0.4, narrow ? 2.4 : 1.15);
  const gap = narrow ? 6.2 : 3.5;
  const top = 6 + r;
  const H = top + gap * TRACKS + 13;
  const g = s('g', { class: 'punched' });
  for (let c = 0; c < cols; c++) {
    const x = padX + step * (c + 0.5);
    g.append(s('circle', { class: 'feed', cx: x, cy: 3.2, r: narrow ? 0.9 : 0.55 }));
    const holes = counts[c] ? Math.min(TRACKS, Math.ceil(counts[c] / per)) : 0;
    for (let k = 0; k < holes; k++) {
      g.append(s('circle', { class: 'hole', cx: x, cy: top + gap * (TRACKS - 1 - k) + 1, r }));
    }
  }
  const marks = s('g');
  for (let m = 0; m < 12; m++) {
    const d = Math.round((Date.UTC(year, m, 1) - start) / 864e5);
    const x = padX + (d / span) * step;
    marks.append(s('line', { class: 'tick', x1: x, x2: x, y1: H - 11, y2: H }));
    marks.append(s('text', { class: 'mon', x: x + 2.5, y: H - 2.6, text: MONTHS[m].toUpperCase() }));
  }
  const feed = s('rect', { x: 0, y: -2, width: REDUCED ? W : 0, height: H + 4 });
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img',
    'aria-label': `Game nights of ${year} as a punched tape` },
    s('defs', null, s('clipPath', { id: clipId }, feed)),
    s('g', { 'clip-path': `url(#${clipId})` },
      s('path', { class: 'strip', d: `M0 0H${W - 9}L${W} ${H / 2}L${W - 9} ${H}H0L7 ${H / 2}Z` }), g, marks));
  return { svg, feed, width: W, per, span, cols };
}

export function titleCard(ctx) {
  const { data, year } = ctx;
  const terrain = ctx.topTerrain;
  const c = data.counters;
  const live = tracker();
  const narrow = window.matchMedia('(max-aspect-ratio: 4/5), (max-width: 720px)').matches;
  const topMap = data.maps[0];

  const plate = terrain ? terrainPlate(terrain, topMap) : null;

  const yy = String(year);
  const yearEl = h('h1', { class: 'wr-year', 'aria-label': `${year} Wrapped` },
    h('span', { text: yy.slice(0, 2) }), h('span', { text: yy.slice(2) }));
  const wrapped = h('p', { class: 'wr-wrapped', 'aria-hidden': 'true' }, [...'WRAPPED'].map((ch) => h('span', { text: ch })));

  // The builder closes the year (community.json `final`). Until then the card only says how far the file runs.
  const final = !!data.final;
  const through = `On file through ${fmt.day(data.corpus_latest)} ${year}`;
  const stampEl = final ? h('div', { class: 'wr-stamp wr-title-stamp' }, 'Final', h('small', { text: `Records closed ${year}` })) : null;

  const rows = [
    ['Games played', c.games, 'is-big'],
    ['Hours played', Math.round(c.hours), 'is-big'],
    ['Players', c.players, ''],
    ['Game nights', c.nights, ''],
    ['Shots fired', c.shots, ''],
    ['Kills', c.kills, ''],
    ['Ships built', c.ships_built, 'is-extra'],
    ['Kilometres driven', c.km, 'is-extra'],
  ];
  const odos = [];
  const manifest = h('ul', { class: 'wr-manifest' }, rows.map(([label, value, cls], i) => {
    const o = odometer(fmt.int(value));
    odos.push(o);
    return h('li', { class: cls || null },
      h('span', { class: 'ix', text: `A${i + 1}` }),
      h('span', { class: 'lb', text: label }),
      h('span', { class: 'wr-num' }, o.el));
  }));

  const tape = punchTape(year, data.calendar.nights, narrow);
  const busiest = c.busiest_night;
  const tapeCap = h('div', { class: 'wr-tape-cap' },
    h('p', { class: 'wr-note', text: `One column per ${tape.span === 7 ? 'week' : 'night'}. One hole per ${tape.per === 1 ? 'game' : tape.per + ' games'}.` }),
    h('p', { class: 'wr-note', text: `Busiest night: ${busiest.games} games on ${busiest.night}. Shots, kills and distance come from the ${fmt.int(c.recorded_games)} recorded matches.` }));

  const cta = h('div', { class: 'wr-cta' }, ctx.buttons.map((b) => h('button', {
    class: `wr-btn${b.line ? ' wr-btn--line' : ''}`, type: 'button', text: b.text,
    onclick: (ev) => { ev.stopPropagation(); b.go(); } })));

  // Two lines: the count in the card's colour, the welcome under it in another (Sev's wording).
  const quip = h('p', { class: 'wr-quip wr-title-quip' },
    h('span', { text: `${fmt.int(c.games)} games. ${fmt.int(Math.round(c.hours))} hours.` }),
    h('b', { text: 'Welcome to the playedathon.' }));

  const head = h('div', { class: 'wr-title-head' },
    h('p', { class: 'wr-title-eyebrow', text: final ? 'vsr.bz season debrief' : `vsr.bz season debrief · ${through}` }),
    h('div', { class: 'wr-year-wrap' }, yearEl, wrapped, stampEl),
    quip);

  const el = h('section', { class: 'wr-card wr-title' },
    plate && plate.svg, plate && plate.cap,
    head, manifest,
    h('div', { class: 'wr-title-foot' }, cta, h('div', { class: 'wr-tape' }, tape.svg, tapeCap)));

  const hidden = [quip, cta, tapeCap, ...manifest.children, ...wrapped.children, plate && plate.cap].filter(Boolean);
  if (!REDUCED) {
    hidden.forEach((n) => { n.style.opacity = 0; });
    yearEl.style.setProperty('--mis', '0.55em');
    yearEl.style.clipPath = 'inset(0 100% 0 0)';
    if (stampEl) stampEl.style.opacity = 0;
  }

  return {
    el,
    enter() {
      if (REDUCED) return;
      if (plate) live.add(plot(plate.svg.querySelectorAll('path'), { duration: 2200, gap: 110 }));
      // The numerals wipe in, then the three inks slide into register.
      live.add(animate(yearEl, { clipPath: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'], duration: 520, delay: 150, ease: steps(9) }));
      live.add(animate(yearEl, { '--mis': ['0.55em', '0.022em'], duration: 620, delay: 720, ease: 'outExpo' }));
      live.add(animate(wrapped.children, { opacity: [0, 1], duration: 1, delay: stagger(T.tick, { start: 900 }) }));
      live.add(animate(plate ? [plate.cap, quip] : [quip], { opacity: [0, 1], duration: 1, delay: stagger(120, { start: 1400 }) }));
      live.add(animate(manifest.children, { opacity: [0, 1], x: [18, 0], duration: T.snap, delay: stagger(80, { start: 1000 }), ease: 'outExpo' }));
      odos.forEach((o, i) => live.add(o.roll(1050 + i * 80)));
      live.add(animate(tape.feed, { width: [0, tape.width], duration: 1500, delay: 1500, ease: steps(tape.cols > 60 ? 73 : tape.cols) }));
      live.add(animate([tapeCap, cta], { opacity: [0, 1], duration: 1, delay: stagger(160, { start: 2500 }) }));
      if (stampEl) live.add(stamp(stampEl, 2300, el));
    },
    exit() { live.stop(); },
  };
}
