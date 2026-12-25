/* The whole community's year: builds the community deck from
 * community.json. Every card is one board, or one section of the file, put
 * on the layout that suits it. Nothing is ranked or added up here: values,
 * places and pools all come from scripts/build_wrapped.py.
 *
 * A card's colour follows what it says (signal.js): 'hi' for a board of
 * leaders (cool), 'lo' for a loserboard (warm), bone for a plain fact. The
 * three faction inks are kept for the cards that are about a faction or a
 * faction's ship. */
import { fmt } from './kit.js';
import { say } from './copy.js';
import { ALL, ALL_CHAPTERS as CH, PAIR_WORDS } from './copy-all.js';
import { findBoard, viewOf, placed, tradeOf } from './boards.js';
import { railCard } from './card-rail.js';
import { shameCard } from './card-shame.js';
import { rideCard } from './card-ride.js';
import { duoCard, tugCard } from './cards-you.js';
import { podiumCard, rollCard, yearCard, tallyCard, factionsCard, ledgerCard, platesCard, bandsCard, endCard } from './cards-all.js';
import { replayCard } from './card-replay.js';
import { propStem, propName, withCorner } from './prop.js';
import { dealer, decorRota } from './signal.js';

const SIG = { i: 'isdf', f: 'scion', e: 'hadean' };
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FORMATS = [['5v5', '5v5'], ['4v4', '4v4'], ['3v3', '3v3'], ['2v2', '2v2'], ['1v1', '1v1'], ['uneven', 'Uneven'], ['other', 'Other']];
/* The gun camera cards name their colour: teal, amber and Hadean red mark the two teams and the target on the scene. */
const GUN_INKS = ['mint', 'violet', 'green'];
/* Tech-up steps by faction, in tree order: [stat tail, column label]. The stats are wrapped_stats.TECH_STEPS. */
const TECH = {
  i: [['armory', 'Armory'], ['relay_tech', 'Relay Bunker + Tech Center']],
  f: [['forge_dower', 'Forge + Dower'], ['overseer', 'Overseer Array']],
  e: [['arsenal', 'Arsenal'], ['mega', 'Mega Xenomator'], ['hedoux', 'First Hedoux']],
};
const FACTION = { i: 'ISDF', f: 'Scion', e: 'Hadean' };
/* What each tech-up card draws above its table, in tree order: [model stem, name]. */
const TECH_MODELS = {
  i: [['ibarmo00', 'Armory'], ['ibcbun00', 'Relay Bunker'], ['ibtcen00', 'Tech Center']],
  f: [['fbforg00', 'Forge'], ['fbdowe00', 'Dower'], ['fbover00', 'Overseer Array']],
  e: [['ebarmo00', 'Arsenal'], ['ebfact02', 'Mega Xenomator'], ['evatank00', 'Hedoux']],
};
const SOUR_RECORDS = new Set(['most_deaths', 'worst_net', 'worst_accuracy', 'slowest_upgrade', 'most_cancels']);

/* ctx: { data, year, terrain, href, nameOf, who, openBoard(id), goYou(),
 *        goId(id), boards() -> the board mode card } */
export function buildCommunity(ctx) {
  const { data: D, year, nameOf } = ctx;
  const C = D.counters;
  const youId = ctx.who && ctx.who.id;
  const cards = [];
  /* Colours are dealt as the cards are added, which is story order (signal.js): 'lo' is a lowlight and takes a
   * warm colour, 'hi' and 'mid' take the next cool one. A card that has already drawn its colour passes it in. */
  const deal = dealer('all', ctx.titleSig || '');
  const TONES = new Set(['hi', 'lo', 'mid']);
  const inkOf = (sig) => (TONES.has(sig) ? deal(sig) : sig);
  const add = (id, chapter, sig, name, serial, build) => {
    const ink = inkOf(sig);
    // Cards with no model of their own get a small one in a corner, picked here so it is the same on every visit.
    const corner = CORNER.has(id) ? spare(id) : null;
    cards.push({ id: `c-${id}`, name, chapter: CH[chapter], sig: ink, serial, build: (i) => { ctx.sig = ink; return withCorner(build(i, ink), corner, ink); } });
  };
  const V = (id) => { const b = findBoard(D, id); return b ? viewOf(D, b) : null; };
  const line = (key, tokens, variant = 'line') => say(ALL[key][variant], { year, ...tokens });
  const more = (id, text) => ({ text, go: () => ctx.openBoard(id) });
  const fullBoard = (view) => (view.rows.length > 5 ? more(view.board.id, `All ${view.rows.length} on this board`) : null);

  const shipLabel = Object.fromEntries(D.gear.ships.map((sh) => [sh.key, sh.label]));
  const facOf = (pid) => (D.players[pid] || {}).fac || 'i';
  /* The ship beside a name: the one that player drives most, the first time it comes up.
   * Most players drive the same ship most, so after that the card is dressed with another
   * model from the player's faction. The ships with a card of their own are kept for it. */
  const shown = new Set([D.gear.ships[0] && D.gear.ships[0].key, 'i:Tank', 'e:Xares'].map((key) => D.ship_models[key]).filter(Boolean));
  const rideOf = (pid) => {
    const key = (D.players[pid] || {}).ride;
    const stem = key && D.ship_models[key];
    if (stem && !shown.has(stem)) { shown.add(stem); return { kind: 'prop', stem, name: `${nameOf(pid)}’s ${shipLabel[key] || key.split(':')[1]}` }; }
    const other = decorRota(D, facOf(pid)).find((m) => !shown.has(m.stem));
    if (!other) return null;
    shown.add(other.stem);
    return { kind: 'prop', stem: other.stem, name: other.name };
  };
  const stock = (kind, pid, name) => ({ kind: 'prop', stem: propStem(kind, facOf(pid)), name });
  /* A model for a card that is not about a ship: one that suits the card where there is one (THEME),
   * else the next unseen from the far end of the rota, which rideOf() reaches last. */
  const CORNER = new Set(['veteran', 'grim_reaper', 'movemint', 'ladder', 'factions', 'owns', 'frenemies', 'duos', 'end']);
  const THEME = { ladder: ['constructor', 'i', 'Constructor'], owns: ['constructor', 'f', 'Builder'], opening: ['scav', 'i', 'Scavenger'] };
  const spare = (id) => {
    const t = THEME[id];
    const themed = t && { stem: propStem(t[0], t[1]), name: t[2] };
    const m = themed && !shown.has(themed.stem) ? themed : decorRota(D, 'i').reverse().find((x) => !shown.has(x.stem));
    if (!m) return null;
    shown.add(m.stem);
    return { stem: m.stem, name: m.name };
  };
  const tokensOf = (view) => { const f = view.rows[0]; return { name: nameOf(f.p), v: view.show(f.v), n: f.n, tied: f.tied }; };
  // A player's number on another board, as printed there: the year's total behind a per-match rate.
  const onBoard = (id, pid) => { const view = V(id); const r = view && view.rows.find((x) => x.p === pid); return r ? { v: r.v, text: view.show(r.v) } : null; };
  const worded = (key, tokens) => line(key, tokens, ALL[key].plain && Object.values(tokens).some((v) => v == null) ? 'plain' : 'line');

  /* Three ways to show a board. */
  function rail(id, chapter, sig, key = id, tokens) {
    const view = V(id);
    if (!view) return;
    const extra = typeof tokens === 'function' ? tokens(view.rows[0]) : tokens;
    add(id, chapter, sig, view.label, view.scope, (i) => railCard(ctx, { view, number: i,
      quip: worded(key, { ...tokensOf(view), ...extra }), more: view.rows.length > 24 ? fullBoard(view) : null }));
  }
  function podium(id, chapter, sig, side, key = id, tokens, opts) {
    const view = V(id);
    if (!view) return;
    const first = view.rows[0];
    const extra = typeof tokens === 'function' ? tokens(first) : tokens;
    const ink = inkOf(sig);
    const beside = typeof side === 'function' ? side(first.p) : side;
    add(id, chapter, ink, view.label, view.scope, (i) => podiumCard(ctx, { view, sig: ink, number: i,
      quip: worded(key, { ...tokensOf(view), ...extra }), side: beside, ...opts }));
  }
  /* A rate that reads differently by seat, as a table: everyone ranked on the combined number, with the same
   * number as commander and as thug beside it. A seat's cell is blank when the player is under that board's floor. */
  function split(id, chapter, sig, stats, o) {
    const view = V(id);
    if (!view || !ALL[id]) return;
    const cut = { cmd: D.stats[stats.cmd], thug: D.stats[stats.thug] };
    const cell = (stat, pid) => {
      const rows = stat ? stat.rows : [];
      const at = rows.findIndex((x) => x.p === pid);
      if (at < 0) return { text: '–', sub: o.short, low: true };
      return { text: fmt.by(stat.fmt, rows[at].v), sub: `${fmt.ord(at + 1)} of ${rows.length}`, wide: o.basis(rows[at]), you: pid === youId };
    };
    const first = view.rows[0];
    const shown = view.rows.slice(0, 8);
    const you = youId && view.rows.find((r) => r.p === youId);
    if (you && you.place > 8) shown.push(you);
    const lead = (label, board, seat) => { const b = V(board); if (!b) return null; const f = b.rows[0]; return [label, nameOf(f.p), `${b.show(f.v)}${seat ? ` ${seat}` : ''}`]; };
    const beside = typeof o.prop === 'function' ? o.prop(first.p) : o.prop;
    const extra = typeof o.tokens === 'function' ? o.tokens(first) : o.tokens;
    add(id, chapter, sig, ALL[id].label, view.scope, (i, ink) => ledgerCard(ctx, {
      layout: 'ledger', tone: view.tone, kind: view.kind, scope: view.scope, q: ALL[id].q, label: ALL[id].label, number: i,
      quip: worded(id, { ...tokensOf(view), ...extra }), what: ALL[id].what, note: o.note,
      sig: ink, prop: beside && beside.stem ? { stem: beside.stem, name: beside.name } : null,
      cols: [{ label: 'Player', head: true }, { label: 'Combined' }, { label: 'Commanding' }, { label: 'Thugging' }],
      rows: shown.map((r, n) => ({ hot: n === 0, you: r.p === youId, cells: [
        { text: nameOf(r.p), sub: `${r.tied > 1 ? '=' : ''}${fmt.ord(r.rank)}` },
        { text: view.show(r.v), sub: o.basis(r) }, cell(cut.cmd, r.p), cell(cut.thug, r.p)] })),
      extras: (o.extras || []).map((x) => lead(...x)).filter(Boolean),
      more: more(o.more, `All ${view.rows.length} on the combined board`),
    }));
  }
  function shame(id, side, stamp, variant, chapter = 'losers', opts = {}) {
    const view = V(id);
    if (!view) return;
    const first = view.rows[0];
    const ink = deal('lo');
    const beside = typeof side === 'function' ? side(first, view) : side;
    const extra = typeof opts.tokens === 'function' ? opts.tokens(view) : opts.tokens;
    add(id, chapter, ink, view.label, view.scope, () => shameCard(ctx, { view, sig: ink, stamp, shown: opts.shown,
      quip: line(id, { ...tokensOf(view), ...extra }, variant && first.tied > 1 ? variant : 'line'),
      side: beside }));
  }

  /* ---------- The year ---------- */
  {
    const entries = Object.entries(D.players).map(([id, p]) => ({ id, ...p }))
      .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
    const names = entries.map((p, i) => ({ name: p.name, tier: i < entries.length / 8 ? 1 : i < entries.length / 2 ? 2 : 3,
      you: p.id === youId, isNew: p.new, fac: p.fac, page: ctx.href.page(p.page) }));
    add('roll', 'year', 'mid', ALL.roll.label, `${fmt.int(C.players)} players`, (i) => rollCard(ctx, {
      layout: 'roll', tone: 'file', kind: 'Roll call', scope: 'Every game of the year', q: ALL.roll.q, label: ALL.roll.label, what: ALL.roll.what, number: i,
      quip: line('roll', { players: fmt.int(C.players), fresh: C.new_players.length }),
      counts: [['Players', fmt.int(C.players)], ['New this year', fmt.int(C.new_players.length)],
        ['Back for more', fmt.int(C.returning_players)], ['Game nights', fmt.int(C.nights)]],
      names, wallNote: 'Bigger name, more games. Underlined: first seen this year. A name opens that player’s file.',
      formats: FORMATS.filter(([k]) => C.formats[k]).map(([k, lb]) => [lb, fmt.int(C.formats[k])]),
    }));
  }
  {
    const months = MONTH_NAMES.map((_, m) => C.months[`${year}-${String(m + 1).padStart(2, '0')}`] || { games: 0, hours: 0 });
    // The month the file ends in is not over yet, so it cannot be the quietest.
    const ended = Number(D.corpus_latest.slice(0, 4)) === year ? Number(D.corpus_latest.slice(5, 7)) - 1 : 12;
    const at = (pick, list) => list.reduce((best, m, i) => (pick(m.games, list[best].games) ? i : best), 0);
    const peak = at((a, b) => a > b, months);
    const quiet = at((a, b) => a < b, months.slice(0, Math.max(1, ended)));
    /* Most dips on the calendar are the recorder, not the players: the builder marks the months it missed. */
    const rec = C.recording || { gaps: [], dark_months: [] };
    const dark = new Set(rec.dark_months.map((k) => Number(k.slice(5, 7)) - 1));
    const said = [rec.began_late ? `started on ${fmt.day(rec.first)}` : '',
      ...rec.gaps.map((g) => `recorded nothing from ${fmt.day(g.from)} to ${fmt.day(g.to)}`),
      rec.ended_early ? `recorded nothing after ${fmt.day(rec.last)}` : ''].filter(Boolean);
    const gapNote = said.length ? `Most monthly dips are gaps in stats collection, not in play. The recorder ${said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said[0]}. Games in a gap come from the game sheet alone.` : '';
    add('calendar', 'year', 'mid', ALL.calendar.label, `${fmt.int(C.nights)} game nights`, (i) => yearCard(ctx, {
      layout: 'cal', tone: 'file', kind: 'The year', scope: 'Every game of the year', q: ALL.calendar.q, label: ALL.calendar.label, what: ALL.calendar.what, number: i,
      quip: line('calendar', { nights: fmt.int(C.nights), quiet: MONTH_NAMES[quiet], quietGames: fmt.int(months[quiet].games) }, dark.size ? 'line' : 'plain'),
      note: gapNote, months: months.map((m, n) => ({ ...m, dark: dark.has(n) })), monthsNote: dark.size ? 'Hatched: the recorder was off for most of the month.' : '',
      starts: D.calendar.starts,
      facts: [
        ['Busiest night', fmt.int(C.busiest_night.games), `games on ${fmt.day(C.busiest_night.night)}`],
        ['Busiest month', MONTH_NAMES[peak], `${fmt.int(months[peak].games)} games, ${fmt.int(months[peak].hours)} hours`],
        ['Quietest month', MONTH_NAMES[quiet], `${fmt.int(months[quiet].games)} games${dark.has(quiet) ? ' on file, recorder off' : ''}`],
      ],
    }));
  }
  add('tally', 'year', 'mid', ALL.tally.label, `${fmt.int(C.recorded_games)} recorded games`, (i, sig) => tallyCard(ctx, {
    layout: 'grid', tone: 'file', kind: 'The year', scope: `The ${fmt.int(C.recorded_games)} recorded games`, q: ALL.tally.q, label: ALL.tally.label, what: ALL.tally.what, number: i,
    quip: line('tally', { perKill: fmt.int(C.shots_per_kill) }),
    note: `Counted in recorded games. The other ${fmt.int(C.sheet_games)} games of the year have no telemetry.`,
    hero: fmt.int(C.shots), heroTag: 'Shots fired',
    sig, prop: { stem: propStem('pod', 'i'), name: 'Ammo pod' },
    cells: [
      ['Kills', fmt.int(C.kills), `${fmt.int(C.player_kills)} of them on other players`],
      ['Deaths', fmt.int(C.deaths), ''],
      ['Service pods picked up', fmt.int(C.pickups), C.crates ? `and ${fmt.int(C.crates)} powerup crates` : ''],
      ['Snipes', fmt.int(C.snipes), ''],
      ['Ships stolen', fmt.int(C.steals), ''],
      ['Ships built', fmt.int(C.ships_built), ''],
      ['Scrap collected', fmt.int(C.scrap), ''],
      ['Kilometres driven', fmt.int(C.km), ''],
      ['Hours on foot', fmt.int(C.foot_hours), ''],
    ],
  }));

  /* ---------- Leaders ---------- */
  rail('veteran', 'leaders', 'hi');
  podium('bully', 'leaders', 'hi', rideOf);
  const also = (id, token) => (first) => { const t = onBoard(id, first.p); return { [token]: t ? t.text : null }; };
  rail('grim_reaper', 'leaders', 'hi', 'grim_reaper', also('reaper_players', 'players'));
  podium('hustler', 'leaders', 'hi', rideOf);
  {
    // The hit rate in its two parts, beside the whole: a year of shooting players and a year of shooting
    // extractors can score the same. Each part is a share of every shot fired, so the two add up.
    const part = (id) => { const st = D.stats[id]; return (r) => { const x = st && st.rows.find((y) => y.p === r.p); return x ? fmt.pct(x.v) : '–'; }; };
    const pvp = part('acc_pvp:t');
    podium('sharpshooter', 'leaders', 'hi', { kind: 'target' }, 'sharpshooter', (first) => ({ pvp: pvp(first) }),
      { cols: [{ label: 'On players', short: 'PvP', of: pvp }, { label: 'On AI and buildings', short: 'PvE', of: part('acc_pve:t') }] });
  }
  rail('movemint', 'leaders', deal.fixed('mint'), 'movemint', (first) => ({ ...also('movemint_dist', 'dist')(first), ...also('movemint_total', 'total')(first) }));
  podium('last_word', 'leaders', 'hi', (pid) => stock('recycler', pid, 'Recycler'), 'last_word', also('last_word_total', 'total'));
  split('winners_circle', 'leaders', 'hi', { all: 'win_pct', cmd: 'win_pct_cmd', thug: 'win_pct_thug' }, {
    basis: (r) => `${r.n} decided`, short: `under ${D.minimums.decided} decided`,
    note: `Each column ranks the players with ${D.minimums.decided} or more decided games in that seat.`,
    extras: [['The Carry', 'carry', 'commanding'], ['The Anchor', 'anchor', 'thugging']], more: 'winners_circle', prop: rideOf });

  /* ---------- Losers ---------- */
  shame('stormtrooper', { kind: 'target' }, 'Warning shots');
  shame('bullet_sponge', (first) => rideOf(first.p) || stock('pilot', first.p, 'Pilot'), 'Perforated');
  shame('loose_donators', { kind: 'prop', stem: propStem('scrap', 'i'), name: 'Loose scrap' }, 'Donated');
  shame('friendly_fire', (first) => stock('pilot', first.p, 'A teammate'), 'Own team');
  shame('cold_spell', (first, view) => ({ kind: 'pips', w: 0,
    cap: `${nameOf(first.p)}: ${view.show(first.v)} losses, ${fmt.day(first.from)} to ${fmt.day(first.to)}. Not one win in between.` }), 'Adopted', 'tied');

  /* ---------- Specialists ---------- */
  const total = (id) => (first) => { const t = onBoard(id, first.p); return { total: t ? t.text : null }; };
  podium('chris_kyle', 'specialists', 'hi', (pid) => stock('pilot', pid, 'Pilot with a rifle'), 'chris_kyle', total('chris_kyle_total'));
  split('boots', 'specialists', 'hi', { all: 'foot_share', cmd: 'foot_share:c', thug: 'foot_share:t' }, {
    basis: (r) => `${r.n} games`, short: `under ${D.minimums.games} games`, tokens: total('boots_total'),
    note: `Each column ranks the players with ${D.minimums.games} or more games in that seat.`,
    extras: [['Most on foot, thugging', 'boots_thug', ''], ['Most on foot, commanding', 'boots_cmd', '']], more: 'boots',
    prop: (pid) => stock('pilot', pid, 'Pilot') });
  podium('gth', 'specialists', 'hi', (pid) => { const t = onBoard('gth_total', pid); return t ? { kind: 'tally', n: t.v } : null; }, 'gth', total('gth_total'));
  if ((D.crates || []).length) {
    const crates = D.crates.slice(0, 12);
    add('crates', 'specialists', 'mid', ALL.crates.label, '3v3s and up', (i, sig) => ledgerCard(ctx, {
      layout: 'ledger', tone: 'file', kind: 'Powerup crates', scope: '3v3s and up · recorded games', q: ALL.crates.q, label: ALL.crates.label, what: ALL.crates.what, number: i,
      quip: line('crates', { total: fmt.int(C.crates), n: fmt.int(crates[0].total), top: crates[0].name }),
      note: 'A powerup crate holds a weapon or a special. Service pods are counted apart, on the Pod Goblin board.',
      sig, prop: { stem: crates[0].model || propStem('crate', 'i'), name: `${crates[0].name} crate` },
      cols: [{ label: 'Crate', head: true }, { label: 'Picked up', num: true }, { label: 'Took the most', w: 'minmax(0,1fr)' }, { label: 'Theirs', num: true },
        { label: 'Players', num: true, wide: true }],
      rows: crates.map((c) => ({ you: c.leader === youId, cells: [c.name, fmt.int(c.total), c.leader_tied > 1 ? { text: nameOf(c.leader), sub: `level with ${c.leader_tied - 1} other${c.leader_tied > 2 ? 's' : ''}` } : nameOf(c.leader),
        fmt.int(c.leader_n), fmt.int(c.pickers)] })),
      more: more('crate_expectations', 'Every crate board'),
    }));
  }

  /* ---------- The hangar ---------- */
  {
    const ships = D.gear.ships.slice(0, 8);
    const top = ships[0];
    // Every game starts in a scout, so a starting ship always leads on
    // hours. The card's ship is the most driven of the others.
    const pick = ships.find((sh) => !sh.starter) || top;
    const sig = deal('mid');   // the rows keep their faction colours
    const clear = ships[1] && top.hours >= ships[1].hours * 1.5;
    // The ships that are a choice, most driven first, for the line under the headline.
    const chosen = ships.filter((sh) => !sh.starter).slice(0, 3);
    const others = chosen.map((sh) => `${sh.label} (${fmt.int(sh.hours)} hours)`);
    const listed = others.length > 1 ? `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}` : others[0];
    add('rides', 'hangar', sig, ALL.rides.label, 'recorded games', (i) => ledgerCard(ctx, {
      layout: 'ledger', tone: 'file', kind: 'The hangar', scope: 'Every recorded game', q: ALL.rides.q, label: ALL.rides.label, what: ALL.rides.what, number: i,
      quip: line('rides', { hours: fmt.int(top.hours), ship: top.label, choice: pick.label, chours: fmt.int(pick.hours) }, pick !== top ? 'starter' : clear ? 'line' : 'close'),
      foot: pick !== top && listed ? say(ALL.rides.chosen, { ships: listed }) : null,
      sig, prop: D.ship_models[pick.key] ? { stem: D.ship_models[pick.key], name: pick.label } : null,
      cols: [{ label: 'Ship', head: true }, { label: 'Hours', num: true }, { label: 'Players', num: true },
        { label: 'Kills', num: true, wide: true }, { label: 'Deaths an hour', num: true, wide: true }],
      rows: ships.map((sh) => ({ hot: sh === pick, sig: SIG[sh.key[0]], cells: [sh.starter ? `${sh.label} (starting ship)` : sh.label, fmt.dec(sh.hours, 1), fmt.int(sh.pilots), fmt.int(sh.kills), fmt.dec(sh.deaths_ph, 1)] })),
      more: more(`ship_${pick.key}_ace`, 'Every ship has its own boards'),
    }));
  }
  function shipFile(key) {
    const gear = D.gear.ships.find((sh) => sh.key === key);
    const model = D.ship_models[key];
    const b = { ace: V(`ship_${key}_ace`), peace: V(`ship_${key}_peacekeeper`), kd: V(`ship_${key}_kd`), coffin: V(`ship_${key}_coffin`), hours: V(`ship_${key}_hours`) };
    if (!gear || !model || !b.ace || !b.peace) return;
    const sig = deal('mid');
    const who = (view) => nameOf(view.rows[0].p);
    const val = (view) => view.show(view.rows[0].v);
    // A ship file names its faction: ISDF Tank, Scion Warrior, Hadean Xares.
    const faction = { i: 'ISDF', f: 'Scion', e: 'Hadean' }[key[0]];
    const name = gear.label.startsWith(faction) ? gear.label : `${faction} ${gear.label}`;
    add(`ship-${key.replace(':', '-').toLowerCase()}`, 'hangar', sig, name, b.ace.scope, () => rideCard(ctx, {
      sig, model, label: name, ship: name, kind: 'Ship file', scope: b.ace.scope, tone: 'file',
      q: say(ALL.ship.q, { ship: name }),
      quip: line('ship', { ace: who(b.ace), v: val(b.ace), peace: who(b.peace), low: val(b.peace) }),
      // What each line is, who is ranked, then what the recordings cannot see about this ship.
      note: ['Hours, kills and deaths are everyone’s, from every recorded game. Ace and Peacekeeper are the most and the least damage a minute in the ship, and Best trader is kills per death.',
        b.ace.ranked, b.kd ? `Best trader needs ${D.minimums.ship_kd_sec / 3600} hours in it.` : '', b.ace.board.counts].filter(Boolean).join(' '),
      calls: [['seat', 'Hours driven', fmt.int(gear.hours)], ['gun', 'Kills', fmt.int(gear.kills)], ['hull', 'Deaths an hour', fmt.dec(gear.deaths_ph, 1)]],
      specs: [
        ['Ace', who(b.ace), `${val(b.ace)} damage a minute`],
        ['Peacekeeper', who(b.peace), `${val(b.peace)} damage a minute`],
        b.kd ? ['Best trader', who(b.kd), b.kd.rows[0].d === 0 ? tradeOf(b.kd.rows[0]) : `${val(b.kd)} kills per death`] : null,
        b.hours ? ['Lives in it', who(b.hours), `${val(b.hours)} hours`] : null,
        b.coffin ? ['Dies in it most', who(b.coffin), `${val(b.coffin)} deaths an hour`] : null,
      ].filter(Boolean),
    }));
  }
  // Each faction's tank.
  shipFile('i:Tank');
  shipFile('f:Warrior');
  shipFile('e:Xares');
  {
    const picks = D.factions.picks;
    const keys = ['i', 'f', 'e'].filter((k) => picks[k]);
    const byWin = [...keys].sort((a, b) => picks[b].win - picks[a].win);
    const best = byWin[0];
    const worst = byWin[byWin.length - 1];
    add('factions', 'hangar', 'mid', ALL.factions.label, '3v3s and up', (i) => factionsCard(ctx, {
      layout: 'facs', tone: 'file', kind: 'The hangar', scope: '3v3s and up', q: say(ALL.factions.q, { year }), label: ALL.factions.label, what: ALL.factions.what, number: i,
      quip: line('factions', { top: picks[best].name, win: fmt.pct(picks[best].win, 0), bottom: picks[worst].name, low: fmt.pct(picks[worst].win, 0) }),
      factions: keys.map((k) => ({ key: k, ...picks[k], top: k === best })),
      matchups: D.factions.matchups.map((m) => ({ ...m, aName: picks[m.a].name, bName: picks[m.b].name })),
      foot: 'A side is one team in one game. The ropes count games between two different factions.',
    }));

    const cell = (id, unit, low) => {
      const view = V(id);
      if (!view) return '';
      const f = view.rows[0];
      return { text: nameOf(f.p), sub: `${view.show(f.v)}${unit}`, you: f.p === youId, low };
    };
    const beside = spare('colours');
    add('colours', 'hangar', 'mid', ALL.colours.label, '3v3s and up', (i, sig) => ledgerCard(ctx, {
      sig, prop: beside, layout: 'ledger', tone: 'file', kind: 'The hangar', scope: '3v3s and up', q: ALL.colours.q, label: ALL.colours.label, what: ALL.colours.what, number: i,
      quip: line('colours', {}),
      note: `Net damage is an average per match, not a total. Thugs with ${D.minimums.faction_games} or more games on the faction.`,
      cols: [{ label: 'Faction', head: true }, { label: 'Hero' }, { label: 'Passenger' }, { label: 'Best shot', wide: true }, { label: 'Wins most as commander', wide: true }],
      rows: keys.map((k) => ({ sig: SIG[k], cells: [picks[k].name, cell(`fac_${k}_best`, ' net a match'), cell(`fac_${k}_burden`, ' net a match', true),
        cell(`fac_${k}_acc`, ' of shots'), cell(`fcmd_${k}_win`, ' of games')] })),
      more: more(`fac_${best}_best`, 'Every faction has its own boards'),
    }));
  }
  {
    // Damage a minute leads: it says who does the most with a gun. The hit rate rides beside it.
    const guns = Object.keys(D.weapons).map((name) => ({ name, meta: D.weapons[name], dmg: V(`wpn_${name}_dmg`), master: V(`wpn_${name}_master`) }))
      .filter((g) => g.dmg).sort((a, b) => b.meta.shots - a.meta.shots);
    const shown = guns.slice(0, 9);
    const cell = (view, at = 0) => { const f = view && view.rows[at]; return f ? { text: nameOf(f.p), sub: view.show(f.v), you: f.p === youId } : ''; };
    if (shown.length) {
      // The card draws the crate of the gun that did the most damage all year.
      const big = [...shown].sort((a, b) => b.meta.dealt - a.meta.dealt)[0];
      const m = D.minimums;
      add('armoury', 'hangar', 'mid', ALL.armoury.label, '3v3s and up', (i, sig) => ledgerCard(ctx, {
        layout: 'ledger', tone: 'file', kind: 'The hangar', scope: '3v3s and up', q: ALL.armoury.q, label: ALL.armoury.label, what: ALL.armoury.what, number: i,
        quip: line('armoury', { n: guns.length, shown: shown.length, gun: big.name, dealt: fmt.short(big.meta.dealt) }),
        note: `Each gun ranks the players who fired it in ${m.weapon_games} or more games. Damage a minute also needs ${m.weapon_use_sec === 3600 ? 'an hour' : `${m.weapon_use_sec / 60} minutes`} with it in use, the hit rate enough counted shots.`,
        sig, prop: big.meta.crate ? { stem: big.meta.crate, name: `${big.name} crate` } : null,
        cols: [{ label: 'Gun', head: true }, { label: 'Shots', num: true, wide: true }, { label: 'Most damage a minute' }, { label: 'Runner-up' }, { label: 'Best shot', wide: true }],
        rows: shown.map((g) => ({ hot: g === big, cells: [g.name, fmt.short(g.meta.shots), cell(g.dmg), cell(g.dmg, 1), cell(g.master)] })),
        more: more(`wpn_${shown[0].name}_dmg`, 'Every gun has its own boards'),
      }));
    }
  }
  {
    const all = Object.keys(D.weapon_pairs).map((name) => ({ name, meta: D.weapon_pairs[name], dmg: V(`pair_${name}_dmg`), most: V(`pair_${name}_games`) }))
      .filter((p) => p.dmg).sort((a, b) => b.meta.games - a.meta.games);
    // The eight most used, and the rarest one on file.
    const shown = all.length > 9 ? [...all.slice(0, 8), all[all.length - 1]] : all;
    const cell = (view) => { if (!view) return ''; const f = view.rows[0]; return { text: nameOf(f.p), sub: view.show(f.v), you: f.p === youId }; };
    // A hull's own two weapons lead on games played without being a choice (every ISDF player starts a game
    // on FAF and Minigun). The headline goes to the most run combo somebody had to fit.
    const pick = all.find((p) => !p.meta.stock) || all[0];
    const stock = all.find((p) => p.meta.stock);
    if (shown.length) {
      const beside = spare('loadouts');
      add('loadouts', 'hangar', 'mid', ALL.loadouts.label, '3v3s and up', (i, sig) => ledgerCard(ctx, {
        sig, prop: beside, layout: 'ledger', tone: 'file', kind: 'The hangar', scope: '3v3s and up · read off the recordings', q: ALL.loadouts.q, label: ALL.loadouts.label, what: ALL.loadouts.what, number: i,
        quip: line('loadouts', { pair: pick.name, games: fmt.int(pick.meta.games), stock: stock ? stock.name : '', ship: stock ? stock.meta.ship : '', sgames: stock ? fmt.int(stock.meta.games) : '' },
          stock && stock !== pick ? 'line' : 'plain'),
        note: `A game counts when the recording shows both doing damage from that ship in the same stretch, ${fmt.int(D.minimums.loadout_damage)} or more each. Damage is what the two did in those stretches.`,
        cols: [{ label: 'Combo', head: true, w: 'minmax(0,1.6fr)' }, { label: 'Games', num: true }, { label: 'Players', num: true, wide: true },
          { label: 'Most damage a game' }, { label: 'Runs it most', wide: true }],
        rows: shown.map((p, n) => ({ hot: p === pick, cells: [
          { text: p.name, sub: p.meta.stock ? `${p.meta.ship} · stock loadout` : all.length > 9 && n === shown.length - 1 ? `${p.meta.ship} · the rarest on file` : p.meta.ship },
          fmt.int(p.meta.games), fmt.int(p.meta.players), cell(p.dmg), cell(p.most)] })),
        more: more(`pair_${pick.name}_dmg`, 'Every combo has its own boards'),
      }));
    }
  }

  /* ---------- Commanding ---------- */
  podium('most_commanded', 'cmd', 'mid', (pid) => stock('recycler', pid, 'Recycler'), 'most_commanded', { games: fmt.int(C.even_games) });
  {
    const lad = D.ratings.vsr_c || [];
    if (lad.length >= 3) {
      const stat = { rows: lad.map((r) => ({ p: r.p, v: r.rating, n: r.duels })), median: D.ratings.vsr_c_median, fmt: 'int',
        better: 'high', pool: lad.length, min: { basis: 'decided_duels', n: 1 }, layer: 'year', role: 'commander' };
      const view = { board: { id: 'vsr_c', end: 'top', chapter: 'commanders' }, stat, rows: placed(stat.rows), tone: 'hi', kind: 'VSR-C',
        pairs: false, label: ALL.vsr_c.label, q: ALL.vsr_c.q, show: (v) => fmt.int(v), unit: 'VSR-C rating', scope: 'Commander matches', note: '' };
      const first = lad[0];
      add('ladder', 'cmd', 'hi', ALL.vsr_c.label, 'commander matches', (i) => railCard(ctx, { view, number: i,
        quip: line('vsr_c', { name: nameOf(first.p), w: first.w, l: first.l }),
        note: `${ALL.vsr_c.what} The ${lad.length} commanders with enough matches to hold a place, by rating after the last match on file.` }));
    }
  }
  {
    const view = V('who_owns_whom');
    if (view && view.rows.length) {
      const [r, ...rest] = view.rows;
      const [a, b] = r.p.map(nameOf);
      add('owns', 'cmd', 'mid', view.label, view.scope, (i) => tugCard(ctx, {
        layout: 'tug', tone: 'file', kind: 'Commanding', scope: view.scope, q: view.q, label: view.label, number: i,
        quip: line('who_owns_whom', { a, b, w: r.w, g: r.g }), note: view.note,
        versus: [a, b],
        main: { a: { label: a, v: r.w, sub: 'wins' }, b: { label: b, v: r.l, sub: 'wins' },
          caption: `${r.g} games as opposing commanders${r.g > r.w + r.l ? `, ${r.g - r.w - r.l} undecided` : ''}` },
        subs: rest.slice(0, 2).map((x) => ({ title: `${nameOf(x.p[0])} over ${nameOf(x.p[1])}`,
          a: { label: nameOf(x.p[0]), v: x.w }, b: { label: nameOf(x.p[1]), v: x.l } })),
        extras: null,
      }));
    }
  }
  podium('elon', 'cmd', 'hi', (pid) => stock('extractor', pid, 'Extractor'));
  {
    // Nearly every commander opens scavs, constructor, upgrade, so the table is about amounts and times.
    const book = Object.entries(D.playbook || {}).map(([p, v]) => ({ p, ...v })).sort((a, b) => b.lead_scavs - a.lead_scavs || nameOf(a.p).localeCompare(nameOf(b.p)));
    const lead = (id, unit) => { const view = V(id); if (!view) return null; const f = view.rows[0]; return [view.label, nameOf(f.p), `${view.show(f.v)} ${unit}`]; };
    const cellOf = (statId, pid) => { const st = D.stats[statId]; const r = st && st.rows.find((x) => x.p === pid); return r ? fmt.by(st.fmt, r.v) : '–'; };
    if (book.length > 1) {
      const most = book[0];
      const least = book[book.length - 1];
      const beside = spare('opening');
      add('opening', 'cmd', 'mid', ALL.opening.label, '3v3s and up', (i, sig) => ledgerCard(ctx, {
        sig, prop: beside, layout: 'ledger', tone: 'file', kind: 'Opening book', scope: '3v3s and up · as commander', q: ALL.opening.q, label: ALL.opening.label, what: ALL.opening.what, number: i,
        quip: line('opening', { most: nameOf(most.p), hi: fmt.dec(most.lead_scavs, 1), least: nameOf(least.p), lo: fmt.dec(least.lead_scavs, 1) }),
        note: `Commanders with ${D.minimums.data_games} or more games with build data.`,
        cols: [{ label: 'Commander', head: true, w: 'minmax(0,1.1fr)' }, { label: 'Scavs first', num: true }, { label: 'Fewest to most', num: true, wide: true },
          { label: 'First extractor', num: true }, { label: 'Three pools', num: true }, { label: 'First upgrade', num: true, wide: true }, { label: 'Loose by 4:00', num: true, wide: true }],
        rows: book.map((r) => ({ you: r.p === youId, hot: r.p === most.p, cells: [nameOf(r.p), fmt.dec(r.lead_scavs, 1),
          r.lead_min === r.lead_max ? String(r.lead_min) : `${r.lead_min} to ${r.lead_max}`,
          cellOf('pool1_avg:c', r.p), cellOf('pools3_avg:c', r.p), cellOf('upg_avg:c', r.p), cellOf('open_loose:c', r.p)] })),
        extras: [lead('first_plant', 'to the first extractor'), lead('pool_shark', 'to three pools'), lead('fast_upgrade', 'to upgrade, on average')].filter(Boolean),
        more: more('greedy_start', 'The whole opening book'),
      }));
    }
  }
  podium('pool_hog', 'cmd', 'hi', (pid) => ({ kind: 'prop', stem: propStem('pool', facOf(pid)), name: propName('pool', facOf(pid)) }), 'pool_hog',
    (first) => { const sh = onBoard('pool_hog_share', first.p); return { share: sh ? sh.text : null }; });
  /* Tech-up: one table per faction, a column per step, fastest first on the first step. */
  Object.entries(TECH).forEach(([f, steps]) => {
    const views = steps.map(([tail, label]) => ({ view: V(`fcmd_${f}_${tail}`), label })).filter((x) => x.view && x.view.rows.length);
    if (!views.length) return;
    const rowOf = (view, pid) => view.rows.find((r) => r.p === pid);
    // Everyone on any of the faction's boards, in the order of the first board they are on.
    const order = [];
    views.forEach(({ view }) => view.rows.forEach((r) => { if (!order.includes(r.p)) order.push(r.p); }));
    const lead = views[0].view.rows[0];
    // Ten rows fit a phone; the player keeps a row of their own, and the boards hold everyone.
    const listed = order.slice(0, 10);
    if (youId && order.includes(youId) && !listed.includes(youId)) listed.push(youId);
    const cell = (view, pid) => { const r = rowOf(view, pid); return r ? { text: view.show(r.v), sub: `${r.n} of ${r.g} games`, you: pid === youId } : { text: '–', low: true }; };
    const fac = FACTION[f];
    add(`techup_${f}`, 'cmd', SIG[f], `${fac} Tech-Up`, '3v3s and up', (i, sig) => ledgerCard(ctx, {
      sig, props: TECH_MODELS[f].map(([stem, name]) => ({ stem, name })), layout: 'ledger', tone: 'file', kind: 'Tech-up', scope: `3v3s and up · commanding ${fac}`,
      q: say(ALL.techup.q, { fac }), label: `${fac} Tech-Up`, what: ALL.techup.what, number: i,
      quip: line('techup', { name: nameOf(lead.p), step: views[0].label.replace(' + ', ' and '), v: views[0].view.show(lead.v), fac }),
      note: `Averaged over the games where it got built, with ${D.minimums.tech_games} or more such games. Build times are in the recordings from September on.`,
      cols: [{ label: 'Commander', head: true, w: 'minmax(0,1.1fr)' }, ...views.map(({ label }) => ({ label }))],
      rows: listed.map((pid) => ({ you: pid === youId, hot: pid === lead.p, cells: [nameOf(pid), ...views.map(({ view }) => cell(view, pid))] })),
      extras: views.map(({ view, label }) => [`Fastest: ${label.replace(' + ', ' and ')}`, nameOf(view.rows[0].p), `${view.show(view.rows[0].v)} on average`]),
      more: more(views[0].view.board.id, order.length > listed.length ? `All ${order.length} commanders, on the boards` : `Every ${fac} board`),
    }));
  });
  shame('hoarder', (first) => ({ kind: 'gauge', cap: `How full ${nameOf(first.p)}’s scrap bank was on average, against the middle commander’s. Lower is better.` }), 'Hoarded', null, 'cmd',
    { shown: 3, tokens: (view) => ({ median: view.show(view.stat.median), pool: view.stat.pool }) });

  /* ---------- Rivals ---------- */
  {
    const view = V('frenemies');
    const lunch = V('lunch_money');
    if (view && view.rows.length) {
      const [r, ...rest] = view.rows;
      const [a, b] = r.p.map(nameOf);
      const lm = lunch && lunch.rows[0];
      add('frenemies', 'rivals', 'mid', view.label, view.scope, (i) => tugCard(ctx, {
        layout: 'tug', tone: 'file', kind: 'Rivals', scope: view.scope, q: view.q, label: view.label, number: i,
        quip: line('frenemies', { total: fmt.int(r.v) }), note: view.note,
        versus: [a, b],
        main: { a: { label: a, v: r.ab, show: fmt.short(r.ab), sub: 'damage dealt' }, b: { label: b, v: r.ba, show: fmt.short(r.ba), sub: 'damage dealt' },
          caption: `${r.n} recorded games against each other` },
        subs: [{ title: 'Kills on each other', a: { label: a, v: r.kab }, b: { label: b, v: r.kba } }],
        extras: [
          ...rest.slice(0, 2).map((x, n) => [n ? 'Third' : 'Runner-up', `${nameOf(x.p[0])} vs ${nameOf(x.p[1])}`, `${fmt.short(x.v)} traded`]),
          lm ? [lunch.label, `${nameOf(lm.p[0])} over ${nameOf(lm.p[1])}`, PAIR_WORDS.lunch_money.sub(lm)] : null,
        ].filter(Boolean),
      }));
    }
  }
  {
    const hi = V('dynamic_duo');
    const lo = V('cursed_duo');
    const hip = V('joined_at_hip');
    if (hi && lo && hi.rows.length) {
      const pane = (view, sour) => { const r = view.rows[0]; return { tag: view.label, sour, value: fmt.pct(r.v, 0),
        title: `${nameOf(r.p[0])} + ${nameOf(r.p[1])}`, lines: [`${r.w} wins, ${r.l} losses on the same team`], pips: [r.w, r.l] }; };
      const h0 = hip && hip.rows[0];
      add('duos', 'rivals', 'mid', ALL.duos.label, hi.scope, (i) => duoCard(ctx, {
        layout: 'duo', tone: 'file', kind: 'Rivals', scope: hi.scope, q: ALL.duos.q, label: ALL.duos.label, number: i,
        quip: line('duos', { hi: fmt.pct(hi.rows[0].v, 0), lo: fmt.pct(lo.rows[0].v, 0) }), note: hi.note,
        panes: [pane(hi, false), pane(lo, true)],
        extras: h0 ? [[hip.label, `${nameOf(h0.p[0])} + ${nameOf(h0.p[1])}`, `${fmt.int(h0.v)} games on the same team`]] : null,
      }));
    }
  }

  /* ---------- Records ---------- */
  {
    const maps = D.maps.slice(0, 8);
    const rec = (x, low) => (x ? { text: nameOf(x.p), sub: `${x.w} wins, ${x.l} losses`, you: x.p === youId, low } : '');
    if (maps.length) {
      add('maps', 'records', 'mid', ALL.maps.label, '3v3s and up', (i) => ledgerCard(ctx, {
        layout: 'ledger', tone: 'file', kind: 'Records', scope: '3v3s and up', q: ALL.maps.q, label: ALL.maps.label, what: ALL.maps.what, number: i,
        quip: line('maps', { games: fmt.int(maps[0].games), map: maps[0].title }),
        note: `${D.maps.length} maps saw a game. Master and Doormat: the best and worst win record on the map.`,
        plate: maps[0].key,
        cols: [{ label: 'Map', head: true }, { label: 'Games', num: true }, { label: 'Typical game', num: true, wide: true }, { label: 'Master' }, { label: 'Doormat' }],
        rows: maps.map((m, n) => ({ hot: n === 0, cells: [m.title, fmt.int(m.games), fmt.clock(m.median_sec), rec(m.master), rec(m.doormat, true)] })),
      }));
    }
  }
  if (D.records && D.records.length) {
    add('records', 'records', 'hi', ALL.records.label, 'single games', (i) => platesCard(ctx, {
      layout: 'plates', tone: 'file', kind: 'Records', scope: 'One game each', q: ALL.records.q, label: ALL.records.label, what: ALL.records.what, number: i,
      quip: line('records', {}), size: 's', cols: 7,
      plates: D.records.map((r, n) => ({
        tag: r.label, value: fmt.by(r.fmt, r.v), unit: r.unit, title: r.p ? nameOf(r.p) : r.map_title,
        sub: r.p ? `${r.map_title}, ${fmt.day(r.night)}` : fmt.day(r.night),
        href: r.src === 'rec' ? ctx.href.match(r.game) : null, linkText: 'Match',
        you: r.p === youId, sour: SOUR_RECORDS.has(r.id), extra: n >= 12,
      })),
    }));
  }

  /* Gun camera: single moments of the year, replayed (scripts/wrapped_replays.py picks and checks them). */
  (D.replays || []).forEach((r, n) => {
    const denied = r.kind === 'denied_build';
    const words = denied ? ALL.gun_denied : r.kind === 'fast_kill' ? ALL.gun_fast : ALL.gun_streak;
    const home = r.where === 'own_base';   // every ship fell inside the player's own base: a defence
    const label = typeof words.label === 'string' ? words.label : (home ? words.label.home : r.as_commander ? words.label.cmd : words.label[r.kills]) || words.label.any;
    const scope = `${r.map}, ${r.format}, ${fmt.day(r.night)}`;
    add(r.id, 'records', GUN_INKS[n % GUN_INKS.length], `${ALL.gun.kind}: ${nameOf(r.p)}`, scope, (i, ink) => replayCard(ctx, {
      sig: ink, tone: 'hi', number: i, serial: n + 1, clip: r.id, copy: ALL.gun, label, scope,
      q: say(home ? words.qHome : words.q, { kills: r.kills, span: r.span_sec != null ? fmt.dec(r.span_sec, 1) : '' }),
    }));
  });

  /* ---------- Honours ---------- */
  {
    const given = D.awards.given || {};
    const plates = Object.keys(given).map((cat) => {
      const view = V(`award_${cat}`);
      if (!view || !view.rows.length) return null;
      const f = view.rows[0];
      return { tag: D.awards.labels[cat] || cat, value: fmt.int(f.v), title: nameOf(f.p), sub: `of ${fmt.int(given[cat])} given`, you: f.p === youId, n: given[cat] };
    }).filter(Boolean).sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag));
    const hoard = V('trophy_hoarder');
    if (plates.length && hoard) {
      const f = hoard.rows[0];
      add('awards', 'honours', 'hi', ALL.awards.label, '3v3s and up', (i) => platesCard(ctx, {
        layout: 'plates', tone: 'file', kind: 'Awards night', scope: hoard.scope, q: ALL.awards.q, label: ALL.awards.label, what: ALL.awards.what, number: i,
        quip: line('awards', { given: fmt.int(D.awards.total), name: nameOf(f.p), v: hoard.show(f.v) }),
        size: 'm', cols: 5, plates: plates.map((p, n) => ({ ...p, extra: n >= 12 })),
        more: more('trophy_hoarder', 'Who takes the most per match'),
      }));
    }
  }
  {
    const lad = D.ratings.vsr_t || [];
    const bands = [];
    lad.forEach((r, n) => {
      let band = bands[bands.length - 1];
      if (!band || band.label !== r.band) { band = { label: r.band, players: [] }; bands.push(band); }
      band.players.push({ id: r.p, name: nameOf(r.p), fac: facOf(r.p), place: n + 1 });
    });
    if (bands.length) {
      add('bands', 'honours', 'hi', ALL.vsr_t.label, 'thug games', (i) => bandsCard(ctx, {
        layout: 'shelves', tone: 'file', kind: 'VSR-T', scope: 'Thug games · 3v3s and up', q: ALL.vsr_t.q, label: ALL.vsr_t.label, what: ALL.vsr_t.what, number: i,
        quip: line('vsr_t', {}),
        note: `The ${lad.length} thugs on the ladder at the end of the file, in ladder order.`,
        bands,
      }));
    }
  }

  /* ---------- Every board, and out ---------- */
  cards.push({ id: 'boards', name: 'Every board', chapter: CH.boards, sig: deal('mid'), serial: 'board mode', build: () => ctx.boards() });
  add('end', 'boards', 'mid', 'Debrief ends', `${fmt.int(C.games)} games on record`, () => endCard(ctx, {
    title: ['That was', ''], stamp: 'Filed', stampSub: `${fmt.int(C.games)} games`, scope: `vsr.bz · ${year}`,
    quip: line('end', {}),
    extras: [['Games', fmt.int(C.games), ''], ['Hours', fmt.int(C.hours), ''], ['Players', fmt.int(C.players), ''], ['Game nights', fmt.int(C.nights), '']],
    buttons: [
      { text: `Your ${year}`, go: () => ctx.goYou() },
      { text: 'Every board', line: true, go: () => ctx.goId('boards') },
      { text: 'Back to vsr.bz', line: true, href: ctx.href.site() },
    ],
    note: `On file through ${fmt.day(D.corpus_latest)} ${year}. ${D.final ? 'The file is closed.' : 'The file closes on 1 January.'}`,
  }));

  return cards;
}
