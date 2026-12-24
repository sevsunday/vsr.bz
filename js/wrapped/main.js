/* VSR Wrapped entry point. Loads the year's pre-computed numbers
 * (scripts/build_wrapped.py), works out whose story to tell, and hands the
 * cards to the stage. The browser only draws: every number on the page
 * comes from the JSON.
 *
 * Two kinds of page share this file:
 *   wrapped/<year>/          the year. Two decks behind one title card:
 *                            your own story (from the site's "who are you?"
 *                            setting) and the whole community's.
 *   wrapped/<year>/<name>/   one player's story, open to anyone
 *                            (<body data-player="<file key>">)
 * The card on screen is the URL hash, so any card can be linked. Community
 * cards start with "c-"; "boards/<board id>" opens one board in board mode. */
import { createStage } from './stage.js';
import { h } from './kit.js';
import { sound, music, audio } from './sound.js';
import { wireSave } from './snap.js';
import { words } from './copy.js';
import { titleCard } from './card-title.js';
import { pickerCard } from './card-picker.js';
import { buildStory, mainFaction, sigOf } from './story-you.js';
import { buildCommunity } from './story-all.js';
import { boardsCard } from './card-boards.js';

const WHO_KEY = 'vt.who.v1';
const STEAM_RE = /^\d{17}$/;
const year = Number(document.body.dataset.year);
const pageKey = document.body.dataset.player || null;
const onYearPage = !pageKey;
const root = document.getElementById('wr');

/* The two switches in the footer, each hidden where the browser cannot play it:
 * Sound (interface noises) and Music (the game's soundtrack, quiet under the cards). */
function wireSwitch(btn, player, word) {
  if (!btn || !player.available) return;
  const paint = () => {
    btn.setAttribute('aria-pressed', String(player.on));
    btn.textContent = `${word} ${player.on ? 'on' : 'off'}`;
  };
  btn.hidden = false;
  btn.addEventListener('click', () => { player.set(!player.on); paint(); });
  paint();
}
wireSwitch(root.querySelector('.wr-sound:not(.wr-music):not(.wr-save)'), sound, 'Sound');
wireSwitch(root.querySelector('.wr-music'), music, 'Music');

/* A first visit opens on a note: the page has sound, and where to turn it
 * off. Its OK is also the press a browser needs before it plays anything.
 * Shown once per browser, and not at all when both switches are off. */
const NOTE_KEY = 'vt.wrapped.soundnote';
function soundNote() {
  let seen = false;
  try { seen = localStorage.getItem(NOTE_KEY) === '1'; } catch (e) { /* private mode */ }
  if (seen || !audio.wanted) return;
  audio.hold();
  const both = sound.on && music.on;
  const ok = h('button', { class: 'wr-hush-ok', type: 'button', text: 'OK' });
  const note = h('div', { class: 'wr-hush', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wr-hush-title', 'aria-describedby': 'wr-hush-text' },
    h('div', { class: 'wr-hush-sheet' },
      h('p', { class: 'wr-hush-kicker', text: 'Before you start' }),
      h('h2', { id: 'wr-hush-title', text: 'This page has sound' }),
      h('p', { id: 'wr-hush-text', text: both
        ? 'Sound and music play as you go. The two small buttons at the bottom of the page turn them off.'
        : `${sound.on ? 'Sound plays' : 'Music plays'} as you go. The small buttons at the bottom of the page turn it off.` }),
      ok));
  // Nothing behind the note moves while it is up.
  const keys = (ev) => {
    if (ev.key === 'Tab') { ev.preventDefault(); ok.focus(); }
    if (ev.key === 'Escape') { ev.preventDefault(); close(false); }
    ev.stopPropagation();
  };
  const still = (ev) => ev.stopPropagation();
  function close(pressed) {
    window.removeEventListener('keydown', keys, true);
    try { localStorage.setItem(NOTE_KEY, '1'); } catch (e) { /* private mode */ }
    note.remove();
    if (!pressed) { audio.release(); return; }
    audio.start();
    sound.select();
  }
  window.addEventListener('keydown', keys, true);
  ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'click'].forEach((type) => note.addEventListener(type, still));
  ok.addEventListener('click', () => close(true));
  root.append(note);
  ok.focus();
}
soundNote();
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

const setHash = (text) => { try { history.replaceState(null, '', `#${text}`); } catch (_) { /* file preview */ } };
/* A jump between the two stories, or into board mode, gets its own history entry so the
 * browser's Back button returns to the card the jump was made from. */
const pushHash = (text) => { try { history.pushState(null, '', `#${text}`); } catch (_) { /* file preview */ } };
const unhash = (text) => { try { return decodeURIComponent(text); } catch (_) { return text; } };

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
    site: () => siteRoot.href,
    match: (id) => new URL(`matches/?match=${encodeURIComponent(id)}`, siteRoot).href,
    year: (card) => new URL(`wrapped/${year}/${card ? '#' + card : ''}`, siteRoot).href,
    page: (page, card) => new URL(`wrapped/${year}/${page}/${card ? '#' + card : ''}`, siteRoot).href,
  };

  const who = readWho();
  let viewerId = who && data.players[String(who.steam64)] ? String(who.steam64) : null;
  const pageId = pageKey ? Object.keys(data.players).find((pid) => data.players[pid].key === pageKey) : null;
  if (pageKey && !pageId) throw new Error(`no player file for ${pageKey}`);

  let deck = null;          // 'you' or 'all'
  let boardsApi = null;     // the board mode card, while it is on screen
  let wantBoard = null;     // the board to open when board mode comes up
  let pin = null;           // whose story the deck on screen tells, for the top bar
  let lastCard = null;      // the last card seen outside board mode, to go back to
  let share = null;         // the player whose story is on screen ({ page }), for Save card
  const subjectName = () => (onYearPage ? (viewerId ? nameOf(viewerId) : null) : nameOf(pageId));
  const stage = createStage(root, {
    serial: `VSR-WR${String(year).slice(2)}`,
    onChange: (card) => {
      setHash(card.id);
      stage.setWho(card.id === 'title' || card.id === 'pick' ? null : pin);
      if (card.id === 'boards') {
        // Board mode is a side room: say how to get back to the card the reader left.
        const to = lastCard && lastCard.id !== 'title' ? lastCard : { id: 'c-roll', name: 'the community story' };
        stage.setBack({ text: `Back to ${to.name}`, go: () => jump(to.id) });
        return;
      }
      boardsApi = null;
      lastCard = { id: card.id, name: card.name };
      stage.setBack(null);
    },
    // The other places to go, for the Contents panel.
    places: () => {
      const here = stage.card ? stage.card.id : '';
      const name = subjectName();
      if (!onYearPage) {
        return [
          { text: `${name}’s ${year}`, on: true, go: () => stage.goId('cover') },
          { text: `The whole ${year}`, href: href.year() },
          { text: 'Back to vsr.bz', href: href.site() },
        ];
      }
      return [
        { text: name ? `Your ${year} · ${name}` : `Your ${year}`, on: deck === 'you' && here !== 'title', go: () => jump('cover') },
        { text: 'The whole community', on: deck === 'all' && here !== 'boards' && here !== 'title', go: () => jump('c-roll') },
        { text: 'Every board', on: here === 'boards', go: () => jump('boards') },
        { text: 'Back to vsr.bz', href: href.site() },
      ];
    },
  });
  /* Save card: a picture of the card on screen, named after it. The address printed on it is
   * the page a friend would open: the player's own page for their story, else the year's. */
  wireSave(root.querySelector('.wr-save'), root, {
    name: () => {
      const id = stage.card ? stage.card.id : 'card';
      const whose = deck === 'you' && share && id !== 'title' ? `${share.page}-` : '';
      return `vsr-wrapped-${year}-${whose}${id}`.replace(/[^a-z0-9-]+/gi, '-');
    },
    address: () => (deck === 'you' && share && stage.card && stage.card.id !== 'title' ? href.page(share.page) : href.year()),
  });
  const TITLE_SIG = 'teal';   // no faction's colour, so the cover after it never matches
  const shared = () => ({ data, year, terrain, href, nameOf, onYearPage, titleSig: TITLE_SIG, who: viewerId ? { id: viewerId } : null });

  /* The title card is the first card of both decks on the year's page. */
  const titleDef = () => ({ id: 'title', name: 'Title', chapter: 'Debrief', sig: TITLE_SIG, serial: `${data.counters.games} games on record`,
    build: () => titleCard({ ...shared(), topTerrain, buttons: [
      { text: viewerId ? `Your ${year}, ${nameOf(viewerId)}` : `Your ${year}`, go: () => jump('cover') },
      { text: 'The whole community', line: true, go: () => jump('c-roll') },
    ] }) });

  /* Your deck: one subject's story, or the picker when nobody is followed. */
  async function showYou(subjectId, startId, opts = {}) {
    const entry = subjectId ? data.players[subjectId] : null;
    const player = entry ? await getJson(`${base}players/${entry.key}.json`).catch(() => null) : null;
    const cards = [];
    if (onYearPage) cards.push(titleDef());

    if (player && !opts.pick) {
      const fac = mainFaction(player);
      const mine = viewerId === subjectId;
      const ctx = {
        // sig is the colour of the card being built (story-you.js sets it); facSig is the player's faction ink.
        ...shared(), player, fac, sig: sigOf(fac), facSig: sigOf(fac), mine, hasCommunity: onYearPage,
        subject: { id: subjectId, key: entry.key, name: entry.name, page: entry.page, slug: entry.slug },
        w: words(entry.name, mine),
        next: () => stage.next(),
        openPicker: () => showYou(null, 'pick', { pick: true }),
        goCommunity: () => jump('c-roll'),
      };
      ctx.href = { ...href, share: (card) => href.page(entry.page, card) };
      cards.push(...buildStory(ctx).cards);
      cards[cards.length - 1].finale = true;   // the sign-off sound plays on the story's last card
      pin = { name: entry.name, fac };
      share = { page: entry.page };
      document.title = onYearPage ? `${year} Wrapped · VSR` : `${entry.name}: ${year} Wrapped · VSR`;
    } else if (onYearPage) {
      cards.push({ id: 'pick', name: 'Who are you?', chapter: 'Your year', sig: 'violet', serial: 'pick a player',
        build: () => pickerCard({ year }, {
          players: index.players, current: viewerId,
          onSkip: () => jump('c-roll'),
          onPick: (p, follow) => {
            if (!follow) { location.href = href.page(p.page); return; }
            writeWho(p);
            viewerId = p.id;
            showYou(p.id, 'cover');
          },
        }) });
    }

    if (!player || opts.pick) { pin = null; share = null; }
    const has = (id) => cards.some((c) => c.id === id);
    // A link to "your" cover with nobody followed lands on the picker.
    const want = has(startId) ? startId : (startId && has('pick') && startId !== 'title' ? 'pick' : cards[0].id);
    deck = 'you';
    stage.load(cards, want);
  }

  /* The community deck: the year, the boards worth a card, then all of them. */
  function openBoard(id) {
    wantBoard = id;
    if (boardsApi) { boardsApi.select(id, true); return; }
    pushHash('boards');
    stage.goId('boards');
  }
  function showAll(startId) {
    const ctx = {
      ...shared(), openBoard,
      goYou: () => jump('cover'),
      goId: (id) => stage.goId(id),
      boards: () => {
        boardsApi = boardsCard(ctx, { start: wantBoard, onSelect: (id) => setHash(`boards/${encodeURIComponent(id)}`) });
        wantBoard = null;
        return boardsApi;
      },
    };
    const cards = [titleDef(), ...buildCommunity(ctx)];
    cards[cards.length - 1].finale = true;
    deck = 'all';
    pin = { name: 'The whole community' };
    document.title = `${year} Wrapped · VSR`;
    stage.load(cards, cards.some((c) => c.id === startId) ? startId : 'c-roll');
  }

  /* Go to a card by its link, switching decks when it lives in the other. */
  async function open(target) {
    const [id, ...rest] = String(target || '').split('/');
    if (onYearPage && (id.startsWith('c-') || id === 'boards')) {
      const board = id === 'boards' && rest.length ? unhash(rest.join('/')) : null;
      if (board && boardsApi) { boardsApi.select(board, true); return; }
      if (board) wantBoard = board;
      if (deck === 'all' && stage.goId(id)) return;
      showAll(id);
      return;
    }
    if (deck === 'you' && id && stage.goId(id)) return;
    await showYou(onYearPage ? viewerId : pageId, id || null);
  }

  function jump(target) {
    pushHash(target);
    return open(target);
  }

  await open(location.hash.slice(1));
  window.addEventListener('hashchange', () => { open(location.hash.slice(1)); });
}

boot().catch((err) => {
  console.error('[wrapped]', err);
  root.querySelector('.wr-stage').replaceChildren(
    h('section', { class: 'wr-card' }, h('p', { class: 'wr-quip', text: 'The debrief did not load.' }),
      h('p', { class: 'wr-note', text: 'Reload the page. If it keeps failing, the data for this year is not published yet.' })));
});
