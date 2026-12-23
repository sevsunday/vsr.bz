/* VSR Wrapped entry point. Loads the year's pre-computed numbers
 * (scripts/build_wrapped.py), works out who this browser follows from the
 * site's "who are you?" setting, and hands the cards to the stage. The
 * browser only draws: every number on the page comes from the JSON. */
import { createStage } from './stage.js';
import { h } from './kit.js';
import { titleCard } from './card-title.js';
import { railCard } from './card-rail.js';
import { shameCard } from './card-shame.js';
import { rideCard } from './card-ride.js';

const WHO_KEY = 'vt.who.v1';
const year = Number(document.body.dataset.year);
const root = document.getElementById('wr');
const base = `processed/wrapped/${year}/`;

async function getJson(rel) {
  const res = await fetch(window.vsrData(rel));
  if (!res.ok) throw new Error(`${rel}: ${res.status}`);
  return res.json();
}

/* The same record js/who.js writes. Wrapped only reads it here. */
function readWho() {
  try {
    const rec = JSON.parse(window.localStorage.getItem(WHO_KEY) || 'null');
    if (rec && rec.status === 'set' && /^\d{17}$/.test(String(rec.steam64 || ''))) return String(rec.steam64);
  } catch (_) { /* private mode */ }
  return null;
}

async function boot() {
  const data = await getJson(base + 'community.json');
  const steam64 = readWho();
  const entry = steam64 && data.players[steam64];
  const who = entry ? { id: steam64, name: entry.name, key: entry.key } : null;
  const topMap = data.maps[0];
  const [player, terrain] = await Promise.all([
    who ? getJson(`${base}players/${who.key}.json`).catch(() => null) : null,
    topMap ? getJson(`processed/wrapped/terrain/${topMap.key}.json`).catch(() => null) : null,
    document.fonts ? document.fonts.ready : null,
  ]);

  // The player's most-commanded faction skins the personal cards.
  const SIG = { i: 'isdf', f: 'scion', e: 'hadean' };
  const facs = player && player.factions ? Object.entries(player.factions).sort((a, b) => b[1].g - a[1].g) : [];
  const mySig = facs.length ? SIG[facs[0][0]] : 'isdf';

  const ctx = { data, year, who, player, terrain, goTo: (id) => stage.go(cards.findIndex((c) => c.id === id)) };
  const cards = [
    { id: 'title', name: 'Title', sig: 'bone', serial: `${data.counters.games} games on record`, build: () => titleCard(ctx) },
    { id: 'rail', name: 'Leaderboard', sig: 'scion', serial: 'even 3v3 to 5v5 · recorded',
      build: () => railCard(ctx, { board: 'bully', number: 3, kind: 'Leaderboard', scope: 'Thug games · even 3v3 to 5v5',
        unit: 'Damage dealt to other players, per match', quip: 'Hit everyone. Apologised to no one.' }) },
    { id: 'shame', name: 'Loserboard', sig: 'hadean', serial: 'even 3v3 to 5v5 · recorded',
      build: () => shameCard(ctx, { board: 'stormtrooper', kind: 'Loserboard', scope: 'Thug games · even 3v3 to 5v5',
        q: 'Who had the worst aim of the year?', quip: `These players couldn’t shoot shit in ${year}.`,
        unit: 'Share of shots that hit anything at all', stamp: 'Confirmed' }) },
    { id: 'ride', name: who ? 'Your ride' : 'The ride', sig: mySig, serial: 'recorded matches', build: () => rideCard(ctx, { sig: mySig }) },
  ];
  const stage = createStage(root, cards, {
    serial: `VSR-WR${String(year).slice(2)}`,
    onChange: (i) => { try { history.replaceState(null, '', `#${cards[i].id}`); } catch (_) { /* file preview */ } },
  });
  const start = cards.findIndex((c) => c.id === location.hash.slice(1));
  stage.go(start >= 0 ? start : 0);
  window.addEventListener('hashchange', () => {
    const i = cards.findIndex((c) => c.id === location.hash.slice(1));
    if (i >= 0) stage.go(i);
  });
}

boot().catch((err) => {
  console.error('[wrapped]', err);
  root.querySelector('.wr-stage').replaceChildren(
    h('section', { class: 'wr-card' }, h('p', { class: 'wr-quip', text: 'The debrief did not load.' }),
      h('p', { class: 'wr-note', text: 'Reload the page. If it keeps failing, the data for this year is not published yet.' })));
});
