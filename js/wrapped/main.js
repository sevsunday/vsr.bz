/* VSR Wrapped entry point. Loads the year's pre-computed numbers
 * (scripts/build_wrapped.py), works out whose story to tell, and hands the
 * cards to the stage. The browser only draws: every number on the page
 * comes from the JSON.
 *
 * Two kinds of page share this file:
 *   wrapped/<year>/          the year: title, your own story (from the
 *                            site's "who are you?" setting), the community
 *   wrapped/<year>/<name>/   one player's story, open to anyone
 *                            (<body data-player="<file key>">)
 * The card on screen is the URL hash, so any card can be linked. */
import { createStage } from './stage.js';
import { h } from './kit.js';
import { words } from './copy.js';
import { titleCard } from './card-title.js';
import { railCard } from './card-rail.js';
import { shameCard } from './card-shame.js';
import { pickerCard } from './card-picker.js';
import { buildStory, mainFaction, sigOf } from './story-you.js';

const WHO_KEY = 'vt.who.v1';
const STEAM_RE = /^\d{17}$/;
const year = Number(document.body.dataset.year);
const pageKey = document.body.dataset.player || null;
const onYearPage = !pageKey;
const root = document.getElementById('wr');
const base = `processed/wrapped/${year}/`;
const siteRoot = new URL('../../', import.meta.url);

async function getJson(rel) {
  const res = await fetch(window.vsrData(rel));
  if (!res.ok) throw new Error(`${rel}: ${res.status}`);
  return res.json();
}

/* The record js/who.js keeps. Wrapped reads it, and its own picker writes
 * the same shape. Opening someone else's link never changes it. */
function readWho() {
  try {
    const rec = JSON.parse(window.localStorage.getItem(WHO_KEY) || 'null');
    if (rec && rec.status === 'set' && STEAM_RE.test(String(rec.steam64 || ''))) return rec;
  } catch (_) { /* private mode */ }
  return null;
}
function writeWho(p) {
  const prev = readWho();
  const names = prev && String(prev.steam64) === p.id && Array.isArray(prev.names) ? prev.names : [];
  if (!names.includes(p.name)) names.unshift(p.name);
  const rec = { status: 'set', steam64: p.id, name: p.name, slug: p.slug || '', names, setAt: new Date().toISOString() };
  try { window.localStorage.setItem(WHO_KEY, JSON.stringify(rec)); } catch (_) { /* private mode */ }
}

async function boot() {
  const [data, index] = await Promise.all([
    getJson(base + 'community.json'),
    getJson(base + 'index.json'),
    document.fonts ? document.fonts.ready : null,
  ]);
  const terrains = new Map();
  const terrain = (key) => {
    if (!terrains.has(key)) terrains.set(key, getJson(`processed/wrapped/terrain/${key}.json`).catch(() => null));
    return terrains.get(key);
  };
  const topTerrain = onYearPage && data.maps[0] ? await terrain(data.maps[0].key) : null;
  const nameOf = (pid) => (data.players[pid] ? data.players[pid].name : String(pid).replace(/^name:/, ''));
  const href = {
    match: (id) => new URL(`matches/?match=${encodeURIComponent(id)}`, siteRoot).href,
    year: (card) => new URL(`wrapped/${year}/${card ? '#' + card : ''}`, siteRoot).href,
    page: (page, card) => new URL(`wrapped/${year}/${page}/${card ? '#' + card : ''}`, siteRoot).href,
  };

  const who = readWho();
  let viewerId = who && data.players[String(who.steam64)] ? String(who.steam64) : null;
  const pageId = pageKey ? Object.keys(data.players).find((pid) => data.players[pid].key === pageKey) : null;
  if (pageKey && !pageId) throw new Error(`no player file for ${pageKey}`);

  let cards = [];
  const stage = createStage(root, {
    serial: `VSR-WR${String(year).slice(2)}`,
    onChange: (card) => { try { history.replaceState(null, '', `#${card.id}`); } catch (_) { /* file preview */ } },
  });

  const communityCards = (ctx) => [
    { id: 'rail', name: 'Leaderboard', chapter: 'The playerbase', sig: 'scion', serial: 'even 3v3 to 5v5 · recorded',
      build: (i) => railCard(ctx, { board: 'bully', number: i + 1, kind: 'Leaderboard', scope: 'Thug games · even 3v3 to 5v5',
        unit: 'Damage dealt to other players, per match', quip: 'Hit everyone. Apologised to no one.' }) },
    { id: 'shame', name: 'Loserboard', chapter: 'The playerbase', sig: 'hadean', serial: 'even 3v3 to 5v5 · recorded',
      build: () => shameCard(ctx, { board: 'stormtrooper', kind: 'Loserboard', scope: 'Thug games · even 3v3 to 5v5',
        q: 'Who had the worst aim of the year?', quip: `These players couldn’t shoot shit in ${year}.`,
        unit: 'Share of shots that hit anything at all', stamp: 'Confirmed' }) },
  ];

  /* Build the deck for one subject (or for nobody) and put it on stage. */
  async function load(subjectId, startId, opts = {}) {
    const entry = subjectId ? data.players[subjectId] : null;
    const player = entry ? await getJson(`${base}players/${entry.key}.json`).catch(() => null) : null;
    const next = [];
    const shared = { data, year, terrain, href, nameOf, onYearPage, who: viewerId ? { id: viewerId } : null };

    if (onYearPage) {
      const viewerName = viewerId ? nameOf(viewerId) : null;
      next.push({ id: 'title', name: 'Title', chapter: 'Debrief', sig: 'bone', serial: `${data.counters.games} games on record`,
        build: () => titleCard({ ...shared, topTerrain, buttons: [
          { text: player ? `Your ${year}, ${viewerName}` : `Your ${year}`, go: () => stage.goId(player ? 'cover' : 'pick') },
          { text: 'The whole community', line: true, go: () => stage.goId('rail') },
        ] }) });
    }

    if (player && !opts.pick) {
      const fac = mainFaction(player);
      const mine = viewerId === subjectId;
      const ctx = {
        ...shared, player, fac, sig: sigOf(fac), mine, hasCommunity: onYearPage,
        subject: { id: subjectId, key: entry.key, name: entry.name, page: entry.page, slug: entry.slug },
        w: words(entry.name, mine),
        next: () => stage.next(),
        openPicker: () => load(null, 'pick', { pick: true }),
        goCommunity: () => stage.goId('rail'),
      };
      ctx.href = { ...href, share: (card) => href.page(entry.page, card) };
      next.push(...buildStory(ctx).cards);
      document.title = onYearPage ? `${year} Wrapped · VSR` : `${entry.name}: ${year} Wrapped · VSR`;
    } else if (onYearPage) {
      next.push({ id: 'pick', name: 'Who are you?', chapter: 'Your year', sig: 'bone', serial: 'pick a pilot',
        build: () => pickerCard({ year }, {
          players: index.players, current: viewerId,
          onSkip: () => stage.goId('rail'),
          onPick: (p, follow) => {
            if (!follow) { location.href = href.page(p.page); return; }
            writeWho(p);
            viewerId = p.id;
            load(p.id, 'cover');
          },
        }) });
    }

    if (onYearPage) next.push(...communityCards(shared));
    cards = next;
    const has = (id) => cards.some((c) => c.id === id);
    // A link to "your" cover with nobody followed lands on the picker.
    const want = has(startId) ? startId : (startId && has('pick') && startId !== 'title' ? 'pick' : cards[0].id);
    stage.load(cards, want);
  }

  await load(onYearPage ? viewerId : pageId, location.hash.slice(1) || null);
  window.addEventListener('hashchange', () => { stage.goId(location.hash.slice(1)); });
}

boot().catch((err) => {
  console.error('[wrapped]', err);
  root.querySelector('.wr-stage').replaceChildren(
    h('section', { class: 'wr-card' }, h('p', { class: 'wr-quip', text: 'The debrief did not load.' }),
      h('p', { class: 'wr-note', text: 'Reload the page. If it keeps failing, the data for this year is not published yet.' })));
});
