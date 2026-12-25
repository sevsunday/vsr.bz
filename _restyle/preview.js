/* Preview wiring: fills the three mock pages from slim copies of real data.
 * The parts under test live in ../js/ink/ and ../css/ink.css. */
import { plotter, timeLink, clock, short } from '../js/ink/plotter.js';
import { h, rankedBoard, scope, pips, tug, clockDial, contours, calendarStrip, cellHistogram, heatGrid, levelScale, hourName } from '../js/ink/instruments.js';
import { start as startUi, toast } from '../js/ink/ui.js';

const INK = { i: 'var(--isdf)', f: 'var(--scion)', e: 'var(--hadean)' };
const SIG = { i: 'isdf', f: 'scion', e: 'hadean' };
const int = (v) => Math.round(v).toLocaleString('en-US');
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const $ = (id) => document.getElementById(id);
const getJson = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });

/* ---- Views ---- */
const views = ['match', 'player', 'sheet'];
const shown = new Set();
const onShow = {};
function show(name) {
  if (!views.includes(name)) name = 'match';
  for (const v of views) $(`view-${v}`).hidden = v !== name;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === name));
  if (onShow[name]) onShow[name](!shown.has(name));
  shown.add(name);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b) { location.hash = b.dataset.view; }
});
addEventListener('hashchange', () => { show(location.hash.slice(1)); scrollTo(0, 0); });

/* ---- Match page ---- */
async function matchPage() {
  const [m, terrain] = await Promise.all([getJson('data/match.json'), getJson('data/terrain.json')]);
  const tA = m.teams['1']; const tB = m.teams['2'];
  const win = m.teams[String(m.winner)]; const lose = m.teams[m.winner === 1 ? '2' : '1'];
  const page = $('view-match');
  page.dataset.sig = SIG[win.faction];
  page.style.setProperty('--team-a', INK[tA.faction]);
  page.style.setProperty('--team-b', INK[tB.faction]);
  const day = new Date(m.date).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  $('match-kicker').textContent = `Match · ${day} · ${tA.players.length}v${tB.players.length}`;
  $('match-title').textContent = m.map;
  $('match-sub').textContent = `${win.faction_name} beat ${lose.faction_name} in ${clock(m.duration_sec)}`;
  $('match-facts').replaceChildren(
    h('li', null, h('span', { class: 'ink-label', text: `${tA.faction_name} commander` }), h('b', { text: tA.commander, style: `color:${INK[tA.faction]}` })),
    h('li', null, h('span', { class: 'ink-label', text: `${tB.faction_name} commander` }), h('b', { text: tB.commander, style: `color:${INK[tB.faction]}` })),
    h('li', null, h('span', { class: 'ink-label', text: 'Result' }), h('b', { text: 'Confirmed by the host' })),
    h('li', null, h('span', { class: 'ink-label', text: 'Length' }), h('b', { text: clock(m.duration_sec) })));
  $('match-art').append(contours(terrain));

  // The proof chart.
  const link = timeLink();
  const byPlayer = m.timeline.by_player;
  const groupsFor = (mode) => [tA, tB].map((t) => {
    const name = `${t.faction_name} · ${t.commander}`;
    if (mode === 'team') {
      const n = byPlayer[t.players[0]].length;
      const sum = new Array(n).fill(0);
      for (const p of t.players) byPlayer[p].forEach((v, i) => { sum[i] += v; });
      return { name, ink: INK[t.faction], series: [{ name: t.faction_name, values: sum }] };
    }
    return { name, ink: INK[t.faction], series: t.players.map((p) => ({ name: p, values: byPlayer[p] })) };
  });
  const common = {
    mode: 'split', step: m.timeline.bucket_seconds, unit: `Damage per ${m.timeline.bucket_seconds} s`, fmt: int, link,
    label: 'Damage dealt over the match, one team stacked upward and the other downward',
    hint: 'Wheel or pinch to zoom · drag a box to zoom in · Shift and drag, or the strip below, to move along',
    onPick: (t) => { $('pick-out').textContent = `Picked ${clock(t)}. On the real page this opens the replay at that moment.`; },
  };
  const tl = plotter($('tl-host'), Object.assign({ groups: groupsFor('player') }, common));
  $('tl-mode').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    for (const x of $('tl-mode').children) x.setAttribute('aria-pressed', String(x === b));
    tl.setData(Object.assign({ groups: groupsFor(b.dataset.mode) }, common));
  });
  const scrap = plotter($('scrap-host'), {
    mode: 'lines', step: 1, unit: 'Scrap', fmt: int, link, whole: 'Whole match', restLabel: 'Highest bank',
    label: 'Scrap in each commander\'s bank over the match',
    groups: [tA, tB].map((t, i) => ({ name: t.faction_name, ink: INK[t.faction], series: [{ name: `${t.commander} (${t.faction_name})`, values: m.economy[String(i + 1)].scrap }] })),
  });
  tl.enter(); scrap.enter();

  // Players ledger.
  const maxDealt = Math.max(...m.board.map((p) => p.dealt));
  const cols = [
    ['name', 'Player'], ['role', 'Role'], ['dealt', 'Damage dealt'], ['taken', 'Damage taken'], ['net', 'Net damage'],
    ['kills', 'Kills'], ['deaths', 'Deaths'], ['acc', 'Accuracy'], ['shots', 'Shots'], ['fav', 'Top weapon'],
  ];
  const head = h('thead', null, h('tr', null, cols.map(([k, t], i) => h('th', { 'data-key': k, scope: 'col', 'aria-sort': k === 'dealt' ? 'descending' : null, class: i === 1 || i === 9 ? 'is-text' : null }, h('button', { type: 'button', text: t })))));
  const body = h('tbody', null, m.board.slice().sort((a, b) => b.dealt - a.dealt).map((p) => {
    const fac = m.teams[String(p.team)].faction;
    return h('tr', { 'data-sig': SIG[fac] },
      h('td', { class: 'is-name' }, h('i'), p.name),
      h('td', { class: 'is-text' }, p.cmd ? h('span', { class: 'ink-tag is-solid', text: 'Commander' }) : h('span', { class: 'ink-tag is-plain', text: 'Thug' })),
      h('td', { class: 'has-bar', 'data-v': p.dealt, style: `--w:${(p.dealt / maxDealt).toFixed(3)}` }, h('span', { text: int(p.dealt) })),
      h('td', { 'data-v': p.taken, text: int(p.taken) }),
      h('td', { 'data-v': p.net, class: p.net === Math.max(...m.board.map((x) => x.net)) ? 'is-lead' : null, text: int(p.net) }),
      h('td', { 'data-v': p.kills, text: String(p.kills) }),
      h('td', { 'data-v': p.deaths, text: String(p.deaths) }),
      h('td', { 'data-v': p.acc, text: pct(p.acc) }),
      h('td', { 'data-v': p.shots, text: int(p.shots) }),
      h('td', { class: 'is-text', text: p.fav }));
  }));
  $('board-host').append(h('table', { class: 'ink-ledger', 'data-ink-sort': '' }, head, body));

  // Weapons and team totals.
  $('weapons-host').append(rankedBoard(m.weapons.slice(0, 10).map((w) => ({
    name: w.weapon, note: `${w.users} ${w.users === 1 ? 'player' : 'players'}`, value: w.dmg, shown: int(w.dmg),
  })), { label: 'Weapons ranked by damage' }));
  const sumOf = (team, key) => m.board.filter((p) => p.team === team).reduce((a, p) => a + p[key], 0);
  for (const [key, title, fmt] of [['dealt', 'Damage dealt', short], ['kills', 'Kills', String], ['deaths', 'Deaths', String]]) {
    const a = sumOf(1, key); const b = sumOf(2, key);
    $('tug-host').append(h('div', null, h('div', { class: 'ink-label', text: title }),
      tug({ name: tA.faction_name, value: a, shown: fmt(a), ink: INK[tA.faction] }, { name: tB.faction_name, value: b, shown: fmt(b), ink: INK[tB.faction] })));
  }
}

/* ---- Player page ---- */
async function playerPage() {
  const p = await getJson('data/player.json');
  $('pl-name').textContent = p.name;
  $('pl-title').textContent = p.title;
  $('pl-facts').replaceChildren(
    h('li', null, h('span', { class: 'ink-label', text: 'Matches' }), h('b', { text: int(p.games) })),
    h('li', null, h('span', { class: 'ink-label', text: 'Hours played' }), h('b', { text: int(p.hours) })),
    h('li', null, h('span', { class: 'ink-label', text: 'Nights' }), h('b', { text: int(p.nights) })),
    h('li', null, h('span', { class: 'ink-label', text: 'VSR-T' }), h('b', { text: p.band })));
  const tile = (v, u, sig) => h('div', { class: 'ink-tile', 'data-sig': sig }, h('span', { class: 'ink-tile-v', text: v }), h('span', { class: 'ink-tile-u', text: u }));
  const rate = (r) => `${Math.round((r.w / (r.w + r.l)) * 100)}%`;
  $('pl-tiles').replaceChildren(
    tile(rate(p.record), `wins overall · W/L ${p.record.w}-${p.record.l}`, 'isdf'),
    tile(rate(p.record.cmd), `wins as commander · W/L ${p.record.cmd.w}-${p.record.cmd.l}`, 'green'),
    tile(rate(p.record.thug), `wins as a thug · W/L ${p.record.thug.w}-${p.record.thug.l}`, 'teal'),
    tile(String(p.record.win_streak), 'wins in a row, your best run', 'mint'),
    tile(String(p.record.loss_streak), 'losses in a row, your worst run', 'hadean'));
  const sc = scope(p.axes, p.median);
  $('scope-what').textContent = `The inked shape is you and the dashed shape is the typical thug. Furthest ahead of them: ${sc.best.name.toLowerCase()}. Furthest behind: ${sc.worst.name.toLowerCase()}.`;
  $('scope-host').append(sc.el);
  $('dial-host').append(clockDial(p.starts).el);
  for (const [id, r, role] of [['pips-cmd', p.record.cmd, 'as commander'], ['pips-thug', p.record.thug, 'as a thug']]) {
    $(id).append(
      h('div', { class: 'pv-rec' }, h('span', { class: 'ink-stencil', text: `${r.w}-${r.l}` }), h('span', { class: 'ink-label', text: `W/L ${role} · one square per match` })),
      pips(r.w, r.l));
  }
  $('ships-host').append(rankedBoard(p.ships.map((s) => ({ name: s.label, note: `${int(s.kills)} kills`, value: s.hours, shown: `${s.hours.toFixed(1)} h` })), { label: 'Ships by hours driven' }));
  $('maps-host').append(rankedBoard(p.maps.slice(0, 8).map((x) => ({ name: x.title, note: `W/L ${x.w}-${x.l}`, value: x.g, shown: `${x.g} matches` })), { label: 'Maps by matches played' }));
  kitCharts(p);
}

/* Style sheet charts, drawn from the same player file. The page only counts
 * start times into days, hours and weekdays to have something to show. */
function kitCharts(p) {
  const perDay = new Map(); const hours = new Array(24).fill(0);
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const BLOCKS = ['12 AM', '4 AM', '8 AM', '12 PM', '4 PM', '8 PM'];
  const grid = DAYS.map(() => BLOCKS.map(() => 0));
  for (const t of p.starts) {
    const d = new Date(t * 1000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    perDay.set(key, (perDay.get(key) || 0) + 1);
    hours[d.getHours()]++;
    grid[(d.getDay() + 6) % 7][Math.floor(d.getHours() / 4)]++;
  }
  const plural = (n) => `${n} ${n === 1 ? 'match' : 'matches'}`;
  const cal = calendarStrip([...perDay].map(([date, value]) => ({ date, value, shown: plural(value) })), {
    unit: 'matches', onPick: (day) => { $('cal-pick').textContent = `${day.date}: ${plural(day.value || 0)}.`; },
  });
  $('cal-host').append(cal.el);
  $('cal-note').textContent = `${cal.total} matches on ${cal.active} days`;
  $('cal-scale').append(levelScale('Quiet', 'Busy'));
  $('hist-host').append(cellHistogram(hours.map((n, hr) => ({ label: hourName(hr), axis: hr % 6 === 0 ? hourName(hr) : '', value: n, shown: plural(n) })), { every: 1, rows: 12, label: 'Matches by start hour' }).el);
  $('heat-host').append(heatGrid({ rows: DAYS, cols: BLOCKS, values: grid }, { label: 'Matches by weekday and four-hour block' }).el);
  $('heat-scale').append(levelScale('Few', 'Many'));
  $('demo-toast').addEventListener('click', () => toast('Lithium joined the lobby.', { title: 'Lobby', sig: 'mint' }));
}

/* The ship drawing is three.js used as a pen plotter (js/wrapped/ship-plate.js).
 * Its inks are read once, so it is redrawn when the mode changes. */
let ship = null;
async function drawShip() {
  const canvas = $('pl-ship');
  if (!canvas || $('view-player').hidden) return;
  const css = getComputedStyle($('view-player'));
  const ink = (n) => css.getPropertyValue(n).trim();
  try {
    const { shipPlate } = await import('../js/wrapped/ship-plate.js');
    if (ship) { ship.dispose(); ship = null; }
    ship = await shipPlate(canvas, '../data/models/geometry/ivscout00.glb', { inks: { base: ink('--panel'), line: ink('--ink'), hatch: ink('--isdf'), dim: ink('--faint') }, fit: 0.86 });
    ship.setPlot(1); ship.setFill(true); ship.resize();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) ship.start();
  } catch (err) {
    console.warn('[preview] ship drawing unavailable', err);
  }
}
onShow.player = () => { drawShip(); };
onShow.match = () => { dispatchEvent(new Event('resize')); };
document.addEventListener('ink:modechange', (e) => {
  $('mode-name').textContent = e.detail.mode === 'dark' ? 'Dark mode' : 'Light mode';
  swatches();
  if (ship) { ship.dispose(); ship = null; drawShip(); }
});
addEventListener('resize', () => { if (ship) ship.resize(); });

/* ---- Style sheet ---- */
function swatches() {
  const css = getComputedStyle(document.documentElement);
  const row = (names) => names.map((n) => h('div', { class: 'ink-swatch', style: `--c:var(--${n})` }, h('i'), h('span', { text: n }), h('span', { class: 'is-dim', text: css.getPropertyValue(`--${n}`).trim() })));
  $('sw-page').replaceChildren(...row(['page', 'panel', 'panel-2', 'rule', 'faint', 'dim', 'ink']));
  $('sw-sig').replaceChildren(...row(['isdf', 'scion', 'hadean', 'mint', 'teal', 'green', 'purple', 'violet', 'amber']));
}
$('demo-form').addEventListener('submit', (e) => e.preventDefault());

/* ---- Go ---- */
await Promise.all([matchPage(), playerPage()]).catch((err) => {
  console.error(err);
  document.querySelector('.pv-strip').append(h('div', { class: 'ink-notice', 'data-sig': 'hadean' }, h('b', { text: 'Problem' }), h('span', { text: 'The preview data did not load. Reload the page to try again.' })));
});
swatches();
$('mode-name').textContent = document.documentElement.dataset.mode === 'light' ? 'Light mode' : 'Dark mode';
startUi();
show(location.hash.slice(1) || 'match');
