/* Your 2026: builds one player's story from their pre-computed file.
 *
 * Every possible card is resolved against the player's numbers. A fixed
 * spine is always shown; the rest compete on how far from the middle of
 * the pool the player lands, so each story carries its own real highs and
 * real lows. Nothing is added up here: values, places and pools all come
 * from scripts/build_wrapped.py. */
import { fmt, hash } from './kit.js';
import { RANKED, SPECIAL, CHAPTERS, MID_LINES, say, fill, statWords, whatOf, factionName } from './copy.js';
import { statCard, duoCard, tugCard, barsCard, calendarCard, turfCard, scopeCard, ratingCard, listCard, gridCard, coverCard, verdictCard } from './cards-you.js';
import { rideCard } from './card-ride.js';
import { axisName } from './instruments.js';
import { propStem, propName, withCorner } from './prop.js';
import { posterCard } from './card-poster.js';
import { scopeOf, noteOf } from './boards.js';
import { factionMark } from './marks.js';
import { dealer, decorRota, coverModel } from './signal.js';

const TARGET = 24;
const SPINE = ['cover', 'clocked', 'calendar', 'turf', 'role', 'record', 'ride', 'weapon', 'nemesis', 'climb', 'shape', 'verdict', 'poster'];
const CH_ORDER = ['up', 'role', 'fight', 'rides', 'people', 'cmd', 'verdict'];
const CH_CAP = { up: 2, role: 2, fight: 6, rides: 6, people: 3, cmd: 4, verdict: 2 };
const SIG = { i: 'isdf', f: 'scion', e: 'hadean' };

/* A player's faction, for the logo beside their name and the models that
 * dress their cards. The builder picks it: the one they command most when
 * they mostly command, else the one they thug most as, else the faction of
 * the ship they drove most. A card's colour does not come from it: that
 * follows what the card says (signal.js). */
export function mainFaction(player) {
  return player.fac || 'i';
}
export const sigOf = (fac) => SIG[fac] || 'isdf';

export function buildStory(ctx) {
  const { data: D, player: P, w, year } = ctx;
  const A = P.activity;
  const R = P.recorded || null;
  const hasRec = !!R && R.games >= 5;
  const cards = P.cards || {};
  const seat = cards['pvp_dmg_pg:t'] ? 't' : cards['pvp_dmg_pg:c'] ? 'c' : (R && R.thug_games >= R.cmd_games ? 't' : 'c');
  const tok = (extra) => ({ ...w, Do: w.do.charAt(0).toUpperCase() + w.do.slice(1), yours: w.you === 'you' ? 'yours' : w.your, year, ...extra });
  const pickLine = (lines, id, tokens) => say(lines[hash(ctx.subject.id + id) % lines.length], tok(tokens));
  const ask = (q, tokens) => (q ? say(q, tok(tokens)) : null);
  const ord = fmt.ord;
  const place = (rec) => (rec && rec.place != null ? `${ord(rec.place)} of ${rec.pool}` : '');
  const name = ctx.nameOf;
  const matchHref = (id) => ctx.href.match(id);
  const mapTitle = (key) => { const m = D.maps.find((x) => x.key === key); return m ? m.title : key; };
  const pct = (v) => fmt.pct(v, 0);

  function moodOf(rec) {
    const pos = rec.pool > 1 ? (rec.place - 1) / (rec.pool - 1) : 0.5;
    return { pos, mood: pos <= 0.25 ? 'hi' : pos >= 0.75 ? 'lo' : 'mid', score: Math.abs(pos - 0.5) * 2 * Math.min(1, rec.pool / 8) };
  }
  const val = (id) => (cards[id] ? cards[id].v : null);
  const shown = (id) => (cards[id] && D.stats[id] ? fmt.by(D.stats[id].fmt, cards[id].v) : null);
  const row = (label, id, sub) => (cards[id] && D.stats[id] ? [label, shown(id), sub == null ? place(cards[id]) : sub] : null);
  const first = (list) => (list && list.length ? list[0] : null);
  const ships0 = P.ships || {};

  const EXTRAS = {
    clocked: () => [row('Games played', 'games_all'), ['Game nights', fmt.int(A.nights), ''], ['Recorded', `${A.recorded_games} of ${A.games}`, 'games with a recording']],
    bully: () => [row('All damage, per match', `dmg_pg:${seat}`), row('Kills per match', `kills_pg:${seat}`)],
    networth: () => [row('Dealt per match', `dmg_pg:${seat}`), row('Taken per match', `taken_pg:${seat}`)],
    reaper: () => [row('On players, per match', `pkills_pg:${seat}`), row('On AI units and buildings, per match', `aikills_pg:${seat}`), row('Kills, all year', 'kills_total'), R && R.most_kills_game ? ['Most in one game', fmt.int(R.most_kills_game.v), `${mapTitle(R.most_kills_game.map)}, ${fmt.day(R.most_kills_game.night)}`, matchHref(R.most_kills_game.game)] : null],
    hustler: () => [row('Player kills', 'pvp_kills_total'), row('Deaths', 'deaths_total', '')],
    aim: () => [row('Shots that hit a player', `acc_pvp:${seat}`), row('Shots that hit AI or a building', `acc_pve:${seat}`), row('Shots fired', 'shots_total')],
    gunner: () => [row('Shots per match', `shots_pg:${seat}`), row('Shots, all year', 'shots_total')],
    sponge: () => [P.people && P.people.tormentor ? ['Most of it from', name(P.people.tormentor.p), `${fmt.short(P.people.tormentor.taken)} damage`] : null, row('Deaths per match', `deaths_pg:${seat}`)],
    donator: () => [row('Minutes per death', `min_per_death:${seat}`), row('Deaths', 'deaths_total', 'in recorded games')],
    fumes: () => [row('Out of ammo, per match', `ammo_out_pg:${seat}`)],
    ff: () => { const v = R && first(R.ff_victim); return [v ? ['Took the most of it', name(v.p), `${fmt.int(v.v)} damage`] : null]; },
    owngoal: () => [row('Self kills', 'self_kills_total', 'all year')],
    poolhitter: () => [row('Extractors destroyed, all year', 'extractors_total'), row('Damage to extractors, per match', `ext_dmg_pg:${seat}`)],
    basehitter: () => [row('Damage to extractors, per match', `ext_dmg_pg:${seat}`), row('Extractors destroyed, per match', `extractors_pg:${seat}`)],
    lastword: () => [row('Game-ending kills, all year', 'enders_total'), row('First bloods', 'first_bloods_total')],
    firstplant: () => [row('Three pools', 'pools3_avg:c'), row('First upgrade', 'upg_avg:c')],
    closer: () => [row('Shared kills finished, all year', 'closer_total'), row(`Games ended on ${w.your} kill`, 'enders_total'), row('First bloods', 'first_bloods_total')],
    polymath: () => [P.ships && P.ships.flown ? ['Ships driven for a minute or more', String(P.ships.count || P.ships.flown.length), 'all year'] : null],
    reach: () => [row('From close range', `brawl:${seat}`)],
    movemint: () => [row('Metres per minute', `path_pm:${seat}`), row('Kilometres, all year', 'km_total')],
    homebody: () => [row('In the enemy base', 'ebase_share')],
    tourist: () => [row('Time in their base', 'ebase_sec_total'), row('On foot in there', 'ebase_foot_sec_total')],
    boots: () => [row('When thugging', 'foot_share:t'), row('When commanding', 'foot_share:c'), row('Time on foot, all year', 'foot_sec_total'), row('Pilots killed on foot', 'pilot_kills_total')],
    gth: () => [row('Ships stolen, all year', 'steals_total'), row('Per hour on foot in their base', 'steals_ph')],
    kyle: () => { const v = R && first(R.snipe_victim); return [row('Snipes, all year', 'snipes_total'), v ? ['Favourite victim', name(v.p), `${fmt.int(v.v)} times`] : null, row('Per hour', 'snipes_ph')]; },
    duck: () => { const v = R && first(R.sniped_by); return [row('Times sniped, all year', 'sniped_total'), v ? ['Mostly by', name(v.p), `${fmt.int(v.v)} times`] : null, row('Per hour', 'sniped_ph')]; },
    goblin: () => {
      return [row('Service pods, all year', 'pods_total'), row('Pods destroyed', 'pods_denied_total'), row('Powerup crates, per match', 'crates_pg')];
    },
    crates: () => {
      const got = R && R.crates ? Object.entries(R.crates).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) : [];
      const also = got.slice(1, 3).map(([k, n]) => `${k} ${fmt.int(n)}`).join(' · ');
      return [row('Crates, all year', 'crates_total'), got.length ? ['Favourite crate', got[0][0], `${fmt.int(got[0][1])} picked up`] : null, also ? ['Then', also, ''] : null];
    },
    musk: () => [row('Loose in the opening', 'open_loose:c')],
    conveyor: () => [row('Scrap value, per match', 'ship_value_pg:c')],
    upgrade: () => {
      const u = R && R.upgrade;
      return u ? [['Fastest', fmt.clock(u.fastest.sec), `${mapTitle(u.fastest.map)}, ${fmt.day(u.fastest.night)}`, matchHref(u.fastest.game)], ['Typical', fmt.clock(u.median), `${u.games} games`], ['Slowest', fmt.clock(u.slowest.sec), `${mapTitle(u.slowest.map)}, ${fmt.day(u.slowest.night)}`, matchHref(u.slowest.game)]] : [];
    },
    poolshark: () => [row('Games reaching five pools', 'pools5_share:c')],
    poolhog: () => [row('Share of the game', 'pools3_share:c'), row('Time to three pools', 'pools3_avg:c')],
    second: () => [row('Scrap lost to those cancels, per match', 'sunk_pg:c')],
  };

  const out = [];   // { id, ch, order, score, mood, sig, make(number) }
  const add = (id, ch, score, mood, label, make, serial, decor) => out.push({ id, ch, score, mood, label, make, serial, decor: !!decor,
    sig: null, order: out.length });
  // Models that only dress a card are handed out once the story is picked, so no two cards in it share one.
  const dressed = new Map();
  const dress = (id) => (dressed.has(id) ? { prop: dressed.get(id).stem, propName: dressed.get(id).name } : {});

  // The crate a weapon comes in, and the crate a player picked up most: both are models to draw.
  const gunCrate = (weapon) => (D.weapon_crates || {})[weapon] || null;
  const crateOf = (got) => { const top = got && Object.entries(got).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]; return top ? (D.crate_models || {})[top[0]] || null : null; };

  /* ---------- Ranked cards ---------- */
  for (const spec of RANKED) {
    if (spec.ch !== 'up' && !hasRec) continue;
    if (spec.cmd && P.roles.commanded < 5) continue;
    const statId = spec.cmd ? `${spec.stat}:c` : spec.seat ? `${spec.stat}:${seat}` : spec.stat;
    const rec = cards[statId];
    const stat = D.stats[statId];
    if (!rec || !stat) continue;
    const m = moodOf(rec);
    if (spec.only && (m.mood !== spec.only || !(rec.v > 0))) continue;
    // A commander ranked against a pool of mostly thugs looks extreme for
    // the wrong reason, so those boards only count when they are a high.
    if (seat === 'c' && !spec.seat && !spec.cmd && spec.ch !== 'up' && m.mood !== 'hi') continue;
    const judged = !!stat.better;
    const tone = judged ? m.mood : (spec.sour && m.mood === 'hi' ? 'lo' : 'file');
    const label = (m.mood === 'lo' && spec.label[1]) || spec.label[0];
    let text = fmt.by(stat.fmt, rec.v);
    if (spec.signed && rec.v > 0) text = '+' + text;
    const sum = spec.total && cards[spec.total] && D.stats[spec.total] ? cards[spec.total].v : null;
    const tokens = { v: text, place: ord(rec.place), pool: rec.pool, days: (rec.v / 24).toFixed(1),
      total: sum == null ? text : fmt.by(D.stats[spec.total].fmt, sum), marathons: sum == null ? '' : fmt.int(sum / 42.195) };
    const lines = spec[m.mood] || (m.mood === 'mid' ? MID_LINES : spec.hi);
    const o = {
      layout: 'stat', tone, label, q: ask(spec.q), quip: pickLine(lines, spec.id, tokens),
      scope: scopeOf(stat), what: whatOf(statId, D, w), note: noteOf(stat), stat, rec, valueText: text, suffix: spec.suffix, unit: fill(spec.unit, tok()),
      show: (v) => fmt.by(stat.fmt, v), viz: spec.viz, seed: hash(ctx.subject.id + spec.id), tallyN: sum,
      prop: spec.prop && spec.prop !== 'decor' ? (spec.prop === 'crate' && crateOf(R && R.crates)) || propStem(spec.prop, ctx.fac) : null,
      extras: (EXTRAS[spec.id] ? EXTRAS[spec.id]() : []).filter(Boolean).slice(0, 3),
    };
    // A card with nothing beside its number gets a model from the game to keep it company.
    const bare = !o.prop && !spec.viz;
    add(spec.id, spec.ch, m.score, judged ? m.mood : 'mid', label, (n) => statCard(ctx, { ...o, ...(bare ? dress(spec.id) : {}), number: n }), o.scope, bare);
  }

  /* ---------- Special cards ---------- */
  const S = SPECIAL;
  /* Cards with no instrument to put a model beside get a small one in a corner (CORNER); bars and
   * grids have a place for one already and take it through dress() (BAY). Either way the model is
   * decoration, dealt with the rest once the story is picked. */
  const CORNER = new Set(['streak', 'marathon', 'role', 'record', 'streaks', 'nights', 'bosses', 'bogey', 'verdict']);
  const BAY = new Set(['colours', 'lobby', 'trophies', 'loadout', 'truecolours', 'regulars']);
  const special = (id, score, mood, label, make, serial, decor) => add(id, S[id].ch, score, mood, label,
    CORNER.has(id) ? (n) => withCorner(make(n), dressed.get(id), ctx.sig) : make, serial || 'service file', decor || CORNER.has(id) || BAY.has(id));
  const base = (id, tone, tokens, lines, extra) => ({
    tone, label: say(S[id].label, tok(tokens)), q: ask(S[id].q, tokens),
    quip: lines ? pickLine(lines, id, tokens) : null,
    // What the card measures, said plainly (copy.js `what`).
    what: S[id].what ? say(S[id].what, tok(tokens)) : null, ...extra,
  });

  // Cover
  {
    const cmdMore = P.roles.commanded > P.roles.thugged;
    const o = {
      name: ctx.subject.name, eyebrow: `vsr.bz · ${year} debrief · service file`,
      role: `${cmdMore ? 'Commander' : 'Thug'} · ${factionName(ctx.fac)}`, mark: factionMark(ctx.fac),
      quip: say('{games} games. Here’s how they went.', tok({ games: fmt.int(A.games) })),
      counts: [['Games', fmt.int(A.games)], ['Hours', fmt.int(A.hours)], ['Nights', fmt.int(A.nights)]],
      stamp: 'File open', stampSub: `${fmt.day(A.first)} to ${fmt.day(A.last)}`,
      buttons: [
        { text: 'Open the file', go: () => ctx.next() },
        !ctx.mine ? (ctx.onYearPage ? { text: 'Find yours', line: true, go: () => ctx.openPicker() } : { text: 'See yours', line: true, href: ctx.href.year('cover') }) : null,
        ctx.mine && ctx.onYearPage ? { text: `Not ${ctx.subject.name}?`, line: true, go: () => ctx.openPicker() } : null,
      ].filter(Boolean),
    };
    special('cover', 1, 'mid', 'The Cover', () => coverCard(ctx, { ...o, ...dress('cover') }), null, true);
  }

  // Calendar
  special('calendar', 1, 'mid', 'The Calendar', (n) => calendarCard(ctx, {
    layout: 'cal', ...base('calendar', 'file', { nights: A.nights, first: fmt.day(A.first), last: fmt.day(A.last) }, S.calendar.lines),
    scope: 'Every game of the year', number: n,
    note: A.starts && A.starts.length >= 10 ? 'The dial uses recorded games only, in this device’s time zone.' : null,
  }));

  // Streak and gap
  if (A.night_streak && A.night_streak.n >= 2 && A.longest_gap && A.longest_gap.days >= 2) {
    const run = A.night_streak;
    const gap = A.longest_gap;
    special('streak', 0.45, 'mid', 'The Streak', (n) => duoCard(ctx, {
      layout: 'duo', ...base('streak', 'file', { run: run.n, gap: gap.days }, S.streak.lines), scope: 'Every game of the year', number: n,
      panes: [
        { tag: 'Longest run', value: String(run.n), title: 'days in a row', lines: [`${fmt.day(run.from)} to ${fmt.day(run.to)}`, cards.night_streak ? `${place(cards.night_streak)} players` : ''] },
        { tag: 'Gone fishing', value: String(gap.days), title: 'days away', lines: [`${fmt.day(gap.from)} to ${fmt.day(gap.to)}`], sour: true },
      ],
    }));
  }

  // Marathon and blink
  if (P.record && P.record.longest && P.record.shortest && P.record.longest.game !== P.record.shortest.game) {
    const pane = (g, tag) => ({ tag, value: fmt.hms(g.dur), title: g.map_title || mapTitle(g.map),
      lines: [`${g.size ? `${g.size}v${g.size} · ` : ''}${fmt.day(g.night)} · ${g.won ? 'won' : 'lost'}`], href: matchHref(g.game) });
    special('marathon', 0.4, 'mid', 'Marathon and Blink', (n) => duoCard(ctx, {
      layout: 'duo', ...base('marathon', 'file', { long: fmt.hms(P.record.longest.dur), short: fmt.hms(P.record.shortest.dur) }, S.marathon.lines),
      scope: '3v3s and up', number: n, panes: [pane(P.record.longest, 'Longest game'), pane(P.record.shortest, 'Shortest game')],
    }));
  }

  // Home turf
  if (P.maps && P.maps.played && P.maps.played.length) {
    const maps = P.maps.played.slice(0, 5);
    const best = P.maps.best;
    const worst = P.maps.worst;
    special('turf', 1, 'mid', 'Home Turf', (n) => turfCard(ctx, {
      layout: 'turf', ...base('turf', 'file', { map: maps[0].title, games: maps[0].g }, S.turf.lines), scope: '3v3s and up', number: n, maps,
      extras: [best ? ['Best map', best.title, `${best.w}W–${best.l}L`] : null, worst && (!best || worst.key !== best.key) ? ['Worst map', worst.title, `${worst.w}W–${worst.l}L`] : null,
        ['Different maps', String(P.maps.distinct), 'this year']].filter(Boolean),
      note: `W/L is wins and losses in decided games.${best ? ' Best and worst need five or more of them on the map.' : ''}`,
    }));
  }

  // Command or thug
  const wl = (r) => `${r.w}W–${r.l}L`;
  const won = (r) => (r.w + r.l ? `won ${pct(r.w / (r.w + r.l))}` : 'no decided games');
  {
    const c = P.roles.commanded;
    const t = P.roles.thugged;
    const share = c + t ? c / (c + t) : 0;
    const lines = share >= 0.6 ? S.role.cmd : share <= 0.4 ? S.role.thug : S.role.even;
    if (c + t > 0) {
      special('role', 1, 'mid', S.role.label, (n) => tugCard(ctx, {
        layout: 'tug', ...base('role', 'file', { cmd: c, thug: t, share: pct(Math.max(share, 1 - share)) }, lines), scope: '3v3s and up', number: n,
        main: { a: { label: 'Commanded', v: c, sub: cards.commanded ? place(cards.commanded) : '' }, b: { label: 'Thugged', v: t, sub: cards.thugged ? place(cards.thugged) : '' } },
        extras: P.record ? [['Record as commander', wl(P.record.cmd), won(P.record.cmd)], ['Record as a thug', wl(P.record.thug), won(P.record.thug)],
          ['Record, both roles', wl(P.record), won(P.record)]] : [],
      }));
    }
  }

  // The record
  if (P.record && P.record.w + P.record.l > 0) {
    const r = P.record;
    const rate = r.w / (r.w + r.l);
    const mood = rate >= 0.55 ? 'hi' : rate <= 0.45 ? 'lo' : 'mid';
    const subs = [];
    if (r.cmd.w + r.cmd.l > 0) subs.push({ title: `As commander · ${won(r.cmd)}`, a: { label: 'Won', v: r.cmd.w }, b: { label: 'Lost', v: r.cmd.l } });
    if (r.thug.w + r.thug.l > 0) subs.push({ title: `As a thug · ${won(r.thug)}`, a: { label: 'Won', v: r.thug.w }, b: { label: 'Lost', v: r.thug.l } });
    special('record', 1, mood, 'The Record', (n) => tugCard(ctx, {
      layout: 'tug', ...base('record', mood, { w: r.w, l: r.l, pct: pct(rate) }, S.record[mood]), scope: '3v3s and up · decided games', number: n,
      main: { a: { label: 'Wins', v: r.w }, b: { label: 'Losses', v: r.l }, caption: `Commanding and thugging together · ${won(r)}` }, subs,
      extras: [cards.win_pct ? ['Win rate', pct(rate), place(cards.win_pct)] : ['Win rate', pct(rate), ''], cards.wins ? ['Wins', fmt.int(r.w), place(cards.wins)] : null].filter(Boolean),
    }));
  }

  // Streaks
  if (P.record && P.record.win_streak && P.record.loss_streak && P.record.win_streak.n >= 2 && P.record.loss_streak.n >= 2) {
    const ws = P.record.win_streak;
    const ls = P.record.loss_streak;
    const span = (x) => (x.from === x.to ? fmt.day(x.from) : `${fmt.day(x.from)} to ${fmt.day(x.to)}`);
    special('streaks', 0.5, 'mid', 'Hot and Cold', (n) => duoCard(ctx, {
      layout: 'duo', ...base('streaks', 'file', { win: ws.n, loss: ls.n }, S.streaks.lines), scope: '3v3s and up · decided games', number: n,
      panes: [{ tag: 'Streak King', value: String(ws.n), title: 'wins in a row', lines: [span(ws), cards.win_streak ? place(cards.win_streak) : ''] },
        { tag: 'Cold Spell', value: String(ls.n), title: 'losses in a row', lines: [span(ls), cards.loss_streak ? place(cards.loss_streak) : ''], sour: true }],
    }));
  }

  // Colours
  {
    const fs = Object.entries(P.factions || {}).filter(([, v]) => v.g > 0).sort((a, b) => b[1].g - a[1].g);
    const total = fs.reduce((n, [, v]) => n + v.g, 0);
    if (total >= 5) {
      special('colours', 0.5, 'mid', 'Colours', (n) => barsCard(ctx, {
        layout: 'bars', ...base('colours', 'file', { top: factionName(fs[0][0]), share: pct(fs[0][1].g / total), games: fs[0][1].g }, S.colours.lines),
        scope: '3v3s and up · as commander', number: n, ...dress('colours'),
        rows: fs.map(([f, v], i) => ({ label: factionName(f), v: v.g, show: String(v.g), sig: SIG[f], hot: i === 0,
          note: v.w + v.l ? `${v.w}–${v.l} · won ${pct(v.w / (v.w + v.l))}` : 'no decided games', pips: [v.w, v.l] })),
      }));
    }
  }

  // Lobby size
  {
    const order = ['5v5', '4v4', '3v3', '2v2', '1v1', 'uneven', 'other'];
    const rows = order.filter((k) => (A.formats || {})[k] > 0).map((k) => ({ label: k === 'uneven' ? 'Uneven' : k === 'other' ? 'Other' : k, v: A.formats[k], show: String(A.formats[k]) }));
    if (rows.length >= 2) {
      const top = rows.reduce((a, b) => (b.v > a.v ? b : a));
      top.hot = true;
      special('lobby', 0.3, 'mid', 'Lobby Size', (n) => barsCard(ctx, {
        layout: 'bars', ...base('lobby', 'file', { top: top.label, n: top.v }, S.lobby.lines), scope: 'Every game of the year', number: n, rows, ...dress('lobby'),
      }));
    }
  }

  if (hasRec) {
    // Best night, worst night
    if (R.best_game && R.worst_game && R.best_game.game !== R.worst_game.game) {
      const pane = (g, tag, sour) => ({ tag, value: fmt.int(g.dealt), title: mapTitle(g.map), sour,
        lines: ['damage dealt', `${g.kills} kills, ${g.deaths} deaths`, `${g.z > 0 ? '+' : '−'}${Math.abs(g.z).toFixed(1)} against the lobby · ${fmt.day(g.night)}`], href: matchHref(g.game) });
      special('nights', 0.6, 'mid', 'Best Night, Worst Night', (n) => duoCard(ctx, {
        layout: 'duo', ...base('nights', 'file', {}, S.nights.lines), scope: '3v3s and up', number: n,
        panes: [pane(R.best_game, 'Best game'), pane(R.worst_game, 'Worst game', true)],
      }));
    }

    // Trophy shelf
    {
      const won = Object.entries(R.awards || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
      const never = Object.entries(R.awards || {}).filter(([k, n]) => n === 0 && D.awards.given[k]).map(([k]) => D.awards.labels[k]);
      const total = won.reduce((n, [, v]) => n + v, 0);
      if (won.length >= 3) {
        special('trophies', 0.55, 'hi', 'Trophy Shelf', (n) => barsCard(ctx, {
          layout: 'bars', ...base('trophies', 'hi', { total, top: D.awards.labels[won[0][0]], n: won[0][1] }, S.trophies.lines), scope: '3v3s and up', number: n, ...dress('trophies'),
          rows: won.slice(0, 8).map(([k, v], i) => ({ label: D.awards.labels[k] || k, v, show: String(v), hot: i === 0, note: cards[`award:${k}`] ? place(cards[`award:${k}`]) : '' })),
          extras: [cards.awards_total ? ['All awards', fmt.int(total), place(cards.awards_total)] : null, never.length ? ['Never won', never.slice(0, 2).join(', '), never.length > 2 ? `and ${never.length - 2} more` : ''] : null].filter(Boolean),
        }));
      }
    }

    // Rides
    const ships = P.ships || {};
    const rideSpec = (ship, id, tone, tokens, extra) => {
      const hours = Math.floor(ship.sec / 3600);
      const rk = (x) => (x ? `${ord(x.place)} of ${x.pool}` : '');
      const caveat = ((D.gear.ships.find((sh) => sh.key === ship.key) || {}).caveat) || null;
      // Kills per death needs more time in the ship than the other two, so
      // a card can stand on damage a minute alone.
      const lead = ship.kd || ship.dpm;
      const t = { ship: ship.label, hours, kills: fmt.int(ship.kills), place: lead ? ord(lead.place) : '', pool: lead ? lead.pool : '',
        what: ship.kd ? 'kills per death' : 'damage a minute', ...tokens };
      const ranked = ship.dpm ? `Ranked against the ${ship.dpm.pool} players with an hour or more in this ship.`
        + (ship.kd ? ` Kills per death is ranked among the ${ship.kd.pool} with ${D.minimums.ship_kd_sec / 3600} hours or more.` : '') : null;
      const small = [extra && extra.what, ranked, extra && extra.also, caveat].filter(Boolean).join(' ');
      return {
        tone, model: (D.ship_models || {})[ship.key], ship: ship.label,
        label: id === 'ride' ? ship.label : say(S[id].label, tok(t)), kind: tone === 'lo' ? 'Lowlight' : tone === 'hi' ? 'Highlight' : say('{Your} ride', tok()),
        scope: id === 'ride' ? '3v3s and up' : `${ship.label} · 3v3s and up`, q: ask((extra && extra.q) || S[id].q, t), quip: pickLine((extra && extra.lines) || S[id].lines, id, t),
        calls: [['seat', 'Time in it', fmt.hms(ship.sec)], ['gun', 'Kills in it', fmt.int(ship.kills)], ['hull', 'Deaths in it', fmt.int(ship.deaths)]],
        specs: [ship.kd ? (ship.deaths ? ['Kills per death', fmt.dec(ship.kd.v, 2), rk(ship.kd)] : ['Kills, no deaths', fmt.int(ship.kills), rk(ship.kd)]) : null, ship.dpm ? ['Damage a minute', fmt.int(ship.dpm.v), rk(ship.dpm)] : null,
          ship.dph ? ['Deaths an hour', fmt.dec(ship.dph.v, 1), rk(ship.dph)] : null].filter(Boolean),
        note: small || null,
      };
    };
    // Every game starts in the faction's scout, so the most driven ship is
    // a starting ship for nearly everyone. The card is about the ship of
    // choice (the most driven of the rest) when there is one, and keeps
    // the starting ship as a line with its time.
    const feat = ships.choice || ships.ride;
    if (feat) {
      const same = ships.ace && ships.ace.key === feat.key;
      const starter = ships.starter;
      const chosen = !!ships.choice;
      const o = rideSpec(feat, 'ride', 'file', {}, {
        what: starter ? say(S.ride.what, tok({ starter: starter.label })) : say(S.ride.whatPlain, tok()),
        also: same ? say('This is also the ship {you} rank{s} best in.', tok()) : '',
        q: chosen ? S.ride.qChoice : S.ride.q, lines: chosen ? S.ride.choice : S.ride.lines,
      });
      if (chosen) o.kind = say('{Your} ship of choice', tok());
      // The starting ship, then the ships driven next most. Time on foot is not a ship and never appears here.
      const rest = (ships.flown || []).filter((x) => x.key !== feat.key && (!starter || x.key !== starter.key));
      o.others = [
        starter && starter.key !== feat.key ? ['Starting ship', starter.label, fmt.hms(starter.sec)] : null,
        ...rest.slice(0, starter && starter.key !== feat.key ? 1 : 2).map((x, i) => [chosen || i ? 'Next most driven' : 'Second most driven', x.label, fmt.hms(x.sec)]),
      ].filter(Boolean);
      special('ride', 1, 'mid', feat.label, () => rideCard(ctx, { ...o, sig: ctx.sig }), 'recorded matches');
    }
    if (ships.ace && feat && ships.ace.key !== feat.key && (ships.ace.kd || ships.ace.dpm)) {
      const o = rideSpec(ships.ace, 'ace', 'hi', {}, { what: say(S.ace.what, tok()) });
      special('ace', 0.3 + 0.6 * (ships.ace.standing || 0), 'hi', 'Ace of the Hangar', () => rideCard(ctx, { ...o, sig: ctx.sig }), 'recorded matches');
    }
    if (ships.avoid && feat && ships.avoid.key !== feat.key && (!ships.ace || ships.avoid.key !== ships.ace.key) && (ships.avoid.kd || ships.avoid.dpm) && ships.avoid.standing < 0.4) {
      const o = rideSpec(ships.avoid, 'avoid', 'lo', {}, { what: say(S.avoid.what, tok()) });
      special('avoid', 0.3 + 0.6 * (1 - ships.avoid.standing), 'lo', 'Stay Out of That One', () => rideCard(ctx, { ...o, sig: ctx.sig }), 'recorded matches');
    }

    // Weapons
    const W = P.weapons || {};
    if (W.used && W.used.length) {
      const used = W.used.filter((x) => x.dealt > 0).slice(0, 6);
      if (used.length) {
        // Total damage follows games played, so each weapon also carries
        // its damage per minute in use and the place that earns.
        const hard = W.hardest;
        const rate = (x) => (x.dpm != null ? `${fmt.int(x.dpm)} a minute${x.dpm_place ? ` · ${ord(x.dpm_place)} of ${x.dpm_pool}` : ''}` : `${fmt.pct(x.acc, 0)} hit`);
        special('weapon', 1, 'mid', 'Weapon of Choice', (n) => barsCard(ctx, {
          layout: 'bars', ...base('weapon', 'file', { top: used[0].name, dmg: fmt.short(used[0].dealt), best: hard ? hard.name : '', dpm: hard ? fmt.int(hard.dpm) : '',
            place: hard ? ord(hard.dpm_place) : '', pool: hard ? hard.dpm_pool : '' }, hard ? S.weapon.rate : S.weapon.lines), scope: '3v3s and up · damage dealt', number: n,
          rows: used.map((x, i) => ({ label: x.name, v: x.dealt, show: fmt.short(x.dealt), hot: i === 0, note: rate(x) })),
          extras: [hard ? ['Most damage a minute', hard.name, `${fmt.int(hard.dpm)} · ${ord(hard.dpm_place)} of ${hard.dpm_pool}`] : null,
            W.best ? ['Sharpest with', W.best.name, `${fmt.pct(W.best.acc)} hit · ${ord(W.best.acc_place)} of ${W.best.acc_pool}`] : null,
            W.signature ? ['Usual pairing', W.signature.pair, `${W.signature.games} games`] : null].filter(Boolean),
          note: `Places are among the players who fired the same weapon in ${D.minimums.weapon_games} or more games and had it in use for ${D.minimums.weapon_use_sec === 3600 ? 'an hour' : `${D.minimums.weapon_use_sec / 60} minutes`} or more.`,
          prop: gunCrate(used[0].name), propName: `${used[0].name} crate`,
        }));
      }
    }
    if (W.barn_door && W.barn_door.acc_place && D.stats[`wpn:${W.barn_door.name}:acc`]) {
      const b = W.barn_door;
      const stat = D.stats[`wpn:${b.name}:acc`];
      const rec = { v: b.acc, place: b.acc_place, pool: b.acc_pool, tied: 0 };
      const m = moodOf(rec);
      if (m.mood === 'lo') {
        const text = fmt.pct(b.acc);
        const o = { layout: 'stat', ...base('barndoor', 'lo', { wpn: b.name, v: text, place: ord(b.acc_place), pool: b.acc_pool }, S.barndoor.lines),
          scope: `${b.name} · 3v3s and up`, note: noteOf(stat), stat, rec, valueText: text, unit: `hit rate with the ${b.name}`, show: (v) => fmt.pct(v),
          extras: [['Shots with it', fmt.int(b.shots), ''], ['Damage with it', fmt.short(b.dealt), '']],
          prop: gunCrate(b.name), propName: `${b.name} crate` };
        special('barndoor', m.score * 0.9, 'lo', 'Barn Door', (n) => statCard(ctx, { ...o, number: n }));
      }
    }
    if (W.signature) {
      const sg = W.signature;
      const cut = (k) => (P.cuts || {})[`pair:${sg.pair}:${k}`];
      special('loadout', 0.45, 'mid', 'Signature Loadout', (n) => gridCard(ctx, {
        layout: 'grid', ...base('loadout', 'file', { pair: sg.pair, games: sg.games }, S.loadout.lines), scope: '3v3s and up', number: n,
        heroTag: 'Most used combo', hero: sg.pair, ...dress('loadout'),
        cells: [['Games together', String(sg.games), place(cut('games'))], ['Damage per match', fmt.int(sg.dmg_pg), place(cut('dmg_pg'))], ['Run in', sg.ship, '']],
        note: `A game counts when the recording shows both weapons doing damage from the same ship in the same stretch, ${fmt.int(D.minimums.loadout_damage)} or more each. Damage is what the two did in those stretches.`,
      }));
    }

    // True colours
    {
      const facs = ['i', 'f', 'e'].filter((f) => (P.cuts || {})[`fac:${f}:net_pg`]);
      if (facs.length >= 2) {
        const stand = (f) => ['net_pg', 'acc', 'win'].map((k) => P.cuts[`fac:${f}:${k}`]).filter(Boolean).map((c) => 1 - (c.place - 1) / Math.max(1, c.pool - 1));
        const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
        const top = facs.slice().sort((a, b) => mean(stand(b)) - mean(stand(a)))[0];
        const cells = [];
        for (const f of facs) {
          const c = (k) => P.cuts[`fac:${f}:${k}`];
          if (c('net_pg')) cells.push([`${factionName(f)} · net damage`, fmt.int(c('net_pg').v), place(c('net_pg'))]);
          if (c('acc')) cells.push([`${factionName(f)} · accuracy`, fmt.pct(c('acc').v), place(c('acc'))]);
          if (c('win')) cells.push([`${factionName(f)} · win rate`, pct(c('win').v), place(c('win'))]);
        }
        special('truecolours', 0.4, 'mid', 'True Colours', (n) => gridCard(ctx, {
          layout: 'grid', ...base('truecolours', 'file', { top: factionName(top) }, S.truecolours.lines), scope: '3v3s and up · as a thug', number: n,
          heroTag: 'Fights best as', hero: factionName(top), cells, ...dress('truecolours'), note: 'Each faction needs ten or more thug games.',
        }));
      }
    }

    // People
    const Q = P.people || {};
    const versus = (them) => [ctx.subject.name, name(them)];
    const rival = (id, x, tone, score, mood) => special(id, score, mood, S[id].label, (n) => tugCard(ctx, {
      layout: 'tug', ...base(id, tone, { them: name(x.p), taken: fmt.short(x.taken), dealt: fmt.short(x.dealt), deaths: x.deaths, kills: x.kills, total: fmt.short(x.dealt + x.taken) }, S[id].lines),
      scope: '3v3s and up · on opposite sides', number: n, versus: versus(x.p),
      main: { a: { label: 'Damage dealt', v: x.dealt, show: fmt.short(x.dealt) }, b: { label: 'Damage taken', v: x.taken, show: fmt.short(x.taken) } },
      subs: [{ title: 'Kills on each other', a: { label: 'Kills', v: x.kills }, b: { label: 'Deaths', v: x.deaths } }],
      extras: [['Games against', String(x.g), ''], x.w + x.l ? ['Record against', `${x.w}–${x.l}`, ''] : null].filter(Boolean),
    }));
    const seen = new Set();
    if (Q.nemesis) { rival('nemesis', Q.nemesis, 'lo', 1, 'lo'); seen.add(Q.nemesis.p); }
    if (Q.favourite_target && !seen.has(Q.favourite_target.p)) { rival('target', Q.favourite_target, 'hi', 0.62, 'hi'); seen.add(Q.favourite_target.p); }
    if (Q.frenemy && !seen.has(Q.frenemy.p)) rival('frenemy', Q.frenemy, 'file', 0.4, 'mid');
    const mate = (id, x, tone, score) => special(id, score, tone, S[id].label, (n) => tugCard(ctx, {
      layout: 'tug', ...base(id, tone, { them: name(x.p), w: x.w, l: x.l, g: x.g }, S[id].lines), scope: '3v3s and up · on the same side', number: n,
      versus: [ctx.subject.name, name(x.p)], main: { a: { label: 'Won together', v: x.w }, b: { label: 'Lost together', v: x.l } },
      extras: [['Games together', String(x.g), ''], ['Win rate together', pct(x.w / Math.max(1, x.w + x.l)), '']],
    }));
    if (Q.wingman) mate('wingman', Q.wingman, 'hi', 0.65);
    if (Q.cursed && (!Q.wingman || Q.cursed.p !== Q.wingman.p)) mate('cursed', Q.cursed, 'lo', 0.65);
    if (Q.good_boss && Q.bad_boss && Q.good_boss.p !== Q.bad_boss.p) {
      const g = Q.good_boss;
      const b = Q.bad_boss;
      special('bosses', 0.6, 'mid', 'Good Boss, Bad Boss', (n) => duoCard(ctx, {
        layout: 'duo', ...base('bosses', 'file', { good: name(g.p), bad: name(b.p), gw: g.w, gg: g.w + g.l, bw: b.w, bg: b.w + b.l }, S.bosses.lines),
        scope: '3v3s and up · as a thug', number: n,
        panes: [{ tag: 'Good boss', value: `${g.w}–${g.l}`, title: name(g.p), lines: [`${g.g} games under them`], pips: [g.w, g.l] },
          { tag: 'Bad boss', value: `${b.w}–${b.l}`, title: name(b.p), lines: [`${b.g} games under them`], pips: [b.w, b.l], sour: true }],
      }));
    }
  }

  // Regulars (whole year, so it stands in for the people chapter when there is no recording)
  {
    const Q = P.people || {};
    if (Q.regulars && Q.regulars.length >= 3) {
      const rows = Q.regulars.slice(0, 5).map((x, i) => ({ label: name(x.p), v: x.g, show: String(x.g), hot: i === 0, note: 'lobbies' }));
      const mt = first(Q.most_teamed);
      special('regulars', hasRec ? 0.45 : 1, 'mid', 'Regulars', (n) => barsCard(ctx, {
        layout: 'bars', ...base('regulars', 'file', { them: name(Q.regulars[0].p), g: Q.regulars[0].g }, S.regulars.lines), scope: 'Every game of the year', number: n, rows, ...dress('regulars'),
        extras: [['Different teammates', String(Q.distinct_teammates || 0), ''], ['Different opponents', String(Q.distinct_opponents || 0), ''],
          mt ? ['Most teamed with', name(mt.p), `${mt.g} games · ${mt.w}–${mt.l}`] : null].filter(Boolean),
      }));
    }
  }

  // Commanding
  const RT = P.ratings || {};
  if (P.roles.commanded >= 5) {
    const c = RT.vsr_c;
    if (c && c.start != null && c.end != null) {
      const delta = c.end - c.start;
      const up = delta >= 0;
      const sc = RT.season_vsr_c;
      special('duelsheet', 0.8, up ? 'hi' : 'lo', S.duelsheet.label, (n) => ratingCard(ctx, {
        layout: 'rating', mode: 'c', r: c, delta, number: n, unit: `VSR-C at the end of ${year}`,
        ...base('duelsheet', up ? 'hi' : 'lo', { delta: Math.abs(Math.round(delta)), w: c.w, l: c.l, place: ord(c.place), ladder: c.ladder, start: fmt.int(c.start), end: fmt.int(c.end) }, up ? S.duelsheet.up : S.duelsheet.down),
        scope: 'Commander matches · 3v3s and up',
        extras: [c.eligible ? ['Ladder place', ord(c.place), `of ${c.ladder} listed`] : ['Ladder', 'Unlisted', 'not enough matches'], ['Match record', `${c.w}–${c.l}`, `${c.duels} matches`],
          sc ? ['Season 1', ord(sc.place), `of ${sc.pool} · ${sc.w}–${sc.l}`] : null].filter(Boolean),
      }));
    }
    const Q = P.people || {};
    if (Q.duel_best && Q.duel_worst && Q.duel_best.p !== Q.duel_worst.p) {
      const b = Q.duel_best;
      const x = Q.duel_worst;
      special('bogey', 0.6, 'mid', 'Bogey Commander', (n) => duoCard(ctx, {
        layout: 'duo', ...base('bogey', 'file', { best: name(b.p), worst: name(x.p), bw: b.w, bl: b.l, ww: x.w, wl: x.l }, S.bogey.lines), scope: 'Commander matches · 3v3s and up', number: n,
        panes: [{ tag: 'Easiest matchup', value: `${b.w}–${b.l}`, title: name(b.p), lines: [`${b.g} matches`], pips: [b.w, b.l] },
          { tag: 'Hardest matchup', value: `${x.w}–${x.l}`, title: name(x.p), lines: [`${x.g} matches`], pips: [x.w, x.l], sour: true }],
      }));
    }
    if (hasRec && R.opener && R.opener.opener) {
      const op = R.opener;
      const cell = (label, id) => (cards[id] && D.stats[id] ? [label, shown(id), place(cards[id])] : null);
      special('opening', 0.7, 'mid', 'Opening Book', (n) => gridCard(ctx, {
        // Nearly everyone opens scavs, constructor, upgrade. The card is about how many and how fast.
        layout: 'grid', ...base('opening', 'file', { games: op.games, lead: fmt.dec(op.lead_scavs, 1), lo: op.lead_min, hi: op.lead_max },
          S.opening.lines.slice(0, op.lead_min === op.lead_max ? 2 : 3)),
        scope: '3v3s and up · as commander', number: n,
        heroTag: ['Scavs before anything else', `average of ${op.games} games`, place(cards['lead_scavs:c'])].filter(Boolean).join(' · '),
        hero: `${fmt.dec(op.lead_scavs, 1)} scavs first`,
        prop: propStem('scav', ctx.fac), propName: 'Scavenger',
        cells: [cell('First extractor', 'pool1_avg:c'), cell('Three pools', 'pools3_avg:c'), cell('Loose scrap by 4:00', 'open_loose:c'),
          cell('First factory', 'factory_avg:c'), cell('First combat ship', 'first_unit_avg:c'), cell('Scavs per 10 min', 'scavs_p10:c')].filter(Boolean),
      }));
    }
  }

  // The climb (VSR-T: bands and places only, never a number)
  if (RT.vsr_t && RT.vsr_t.band) {
    const t = RT.vsr_t;
    const rung = (b) => { const m = /Tier (\d+) · (Upper|Lower)/.exec(b || ''); return m ? Number(m[1]) * 2 + (m[2] === 'Lower' ? 1 : 0) : null; };
    const d = rung(t.start_band) != null && rung(t.band) != null ? rung(t.start_band) - rung(t.band) : 0;
    const mood = d > 0 ? 'hi' : d < 0 ? 'lo' : 'mid';
    const st = RT.season_vsr_t;
    special('climb', 1, mood, 'The Climb', (n) => ratingCard(ctx, {
      layout: 'rating', mode: 't', r: t, number: n, unit: `VSR-T band at the end of ${year}`,
      ...base('climb', mood === 'mid' ? 'file' : mood, { start: t.start_band, end: t.band, place: ord(t.place), ladder: t.ladder }, d > 0 ? S.climb.up : d < 0 ? S.climb.down : S.climb.flat),
      scope: 'Thug rating · 3v3s and up',
      extras: [t.eligible === false ? ['Ladder', 'Unlisted', 'not enough games'] : ['Ladder place', ord(t.place), `of ${t.ladder} listed`], ['Rated games', fmt.int(t.games), ''],
        st ? ['Season 1', ord(st.place), `of ${st.pool} · ${st.band}`] : null].filter(Boolean),
      note: 'VSR-T is shown as a band and a ladder place, never as a number.',
    }));
  }

  // The shape of you
  if (hasRec && P.axes) {
    const useT = P.axes.t && Object.keys(P.axes.t).length && (!P.axes.c || !Object.keys(P.axes.c).length || R.thug_games >= R.cmd_games);
    const axes = useT ? P.axes.t : P.axes.c;
    if (axes && Object.keys(axes).length >= 4) {
      const pre = useT ? 't:' : 'c:';
      const median = {};
      for (const k of Object.keys(axes)) median[k] = D.axes_median[pre + k] == null ? 0 : D.axes_median[pre + k];
      const diffs = Object.keys(axes).map((k) => ({ k, d: axes[k] - median[k] })).sort((a, b) => b.d - a.d);
      special('shape', 1, 'mid', say(S.shape.label, tok()), (n) => scopeCard(ctx, {
        layout: 'scope', ...base('shape', 'file', { best: axisName(diffs[0].k).toLowerCase(), worst: axisName(diffs[diffs.length - 1].k).toLowerCase() }, S.shape.lines),
        scope: `3v3s and up · ${useT ? 'as a thug' : 'as commander'}`, number: n, axes, median,
      }));
    }
  }

  // Best and worst in the playerbase
  const listOf = (id, items, stampWord) => {
    const rows = (items || []).filter((x) => D.stats[x.stat]);
    if (!rows.length) return;
    const tone = id === 'best' ? 'hi' : 'lo';
    special(id, 0.95, tone, S[id].label, (n) => listCard(ctx, {
      layout: 'list', ...base(id, tone, { n: rows.length }, S[id].lines), scope: 'Against every qualifying player', number: n,
      rows: rows.slice(0, 7).map((x) => ({ label: statWords(x.stat, D, true), show: fmt.by(D.stats[x.stat].fmt, x.v), note: `${x.end === 'most' ? 'highest' : 'lowest'} of ${x.pool}` })),
      more: Math.max(0, rows.length - 7), stamp: stampWord, stampSub: `${rows.length} board${rows.length === 1 ? '' : 's'}`,
      note: 'Only boards with five or more players and no tie at the end count.',
    }));
  };
  listOf('best', P.best_in_playerbase, 'First');
  listOf('worst', P.worst_in_playerbase, 'Last');

  // Verdict
  {
    const ranked = out.filter((c) => c.mood === 'hi' || c.mood === 'lo');
    const t = P.title || {};
    const plain = (c) => !['best', 'worst', 'record', 'climb', 'duelsheet', 'trophies'].includes(c.id) && c.label !== t.label;
    const hi = ranked.filter((c) => c.mood === 'hi' && plain(c)).sort((a, b) => b.score - a.score)[0];
    const lo = ranked.filter((c) => c.mood === 'lo' && plain(c)).sort((a, b) => b.score - a.score)[0];
    const why = t.board && t.place ? `${ord(t.place)} of ${t.pool} on the ${t.label} board.` : say('{games} games in {year}. That is the whole story.', tok({ games: fmt.int(A.games) }));
    ctx.headline = { best: hi ? hi.label : null, worst: lo ? lo.label : null };
    special('verdict', 1, 'mid', t.label || 'The Verdict', () => verdictCard(ctx, {
      title: t.label || 'The Player', q: ask(S.verdict.q), why, scope: `${ctx.subject.name} · ${year}`,
      what: say(t.board ? S.verdict.what : S.verdict.whatPlain, tok()),
      extras: [hi ? ['Best label', hi.label, ''] : null, lo ? ['Worst label', lo.label, ''] : null, ['On the books', `${fmt.int(A.games)} games`, `${fmt.int(A.hours)} hours`]].filter(Boolean),
    }));
  }

  // Poster
  special('poster', 1, 'mid', 'Service Record', () => posterCard(ctx));

  /* ---------- Pick ---------- */
  const byId = new Map(out.map((c) => [c.id, c]));
  const keep = new Set(SPINE.filter((id) => byId.has(id)));
  if (!byId.has('nemesis') && byId.has('regulars')) keep.add('regulars');
  if (byId.has('duelsheet') && (!byId.has('climb') || P.roles.commanded >= 20)) keep.add('duelsheet');
  if (byId.has('opening') && seat === 'c') keep.add('opening');
  const used = {};
  for (const id of keep) used[byId.get(id).ch] = (used[byId.get(id).ch] || 0);
  const pool = out.filter((c) => !keep.has(c.id)).sort((a, b) => b.score - a.score);
  const take = (c) => {
    if (keep.size >= TARGET || keep.has(c.id) || (used[c.ch] || 0) >= CH_CAP[c.ch]) return false;
    keep.add(c.id);
    used[c.ch] = (used[c.ch] || 0) + 1;
    return true;
  };
  for (const mood of ['hi', 'lo']) {
    let n = 0;
    for (const c of pool) { if (n >= 4) break; if (c.mood === mood && c.score >= 0.4 && take(c)) n++; }
  }
  for (const c of pool) { if (c.score >= 0.3) take(c); }

  const chosen = out.filter((c) => keep.has(c.id)).sort((a, b) => CH_ORDER.indexOf(a.ch) - CH_ORDER.indexOf(b.ch) || a.order - b.order);
  const pin = (id, to) => { const i = chosen.findIndex((c) => c.id === id); if (i >= 0) chosen.splice(to < 0 ? chosen.length : to, 0, ...chosen.splice(i, 1)); };
  pin('cover', 0);
  pin('verdict', -1);
  pin('poster', -1);

  // Dress the bare cards. The ship on the player's own ride cards is left out, so it is only seen where it is the subject.
  const taken = new Set([ships0.ride, ships0.choice, ships0.ace, ships0.avoid].filter(Boolean).map((x) => x.key));
  // The cover draws from all three factions by the player's id (signal.js), so covers differ from player to player.
  const cover = coverModel(D, ctx.subject.id, taken);
  if (cover) { dressed.set('cover', cover); taken.add(cover.key); }
  const drawn = new Set(cover ? [cover.stem] : []);
  // A few cards have a model that suits what they say: the commander's own constructor, a turret for the bogey.
  const THEME = { role: P.roles.commanded > P.roles.thugged ? 'constructor' : null, bosses: 'constructor', bogey: 'turret' };
  const bare = chosen.filter((c) => c.decor && !dressed.has(c.id));
  for (const c of bare) {
    const stem = THEME[c.id] ? propStem(THEME[c.id], ctx.fac) : null;
    if (!stem || drawn.has(stem)) continue;
    drawn.add(stem);
    dressed.set(c.id, { stem, name: propName(THEME[c.id], ctx.fac) });
  }
  const rota = decorRota(D, ctx.fac, taken, ctx.subject.id).filter((m) => !drawn.has(m.stem));
  bare.filter((c) => !dressed.has(c.id)).forEach((c, i) => { if (rota.length) dressed.set(c.id, rota[i % rota.length]); });

  // Colours, dealt in story order (signal.js). The cover and the poster wear the faction colour; no card repeats its neighbour's.
  const FIXED = new Set(['cover', 'poster']);
  const deal = dealer(ctx.subject.id);
  chosen.forEach((c, i) => {
    const next = chosen[i + 1];
    c.sig = FIXED.has(c.id) ? deal.fixed(ctx.facSig) : deal(c.mood, next && FIXED.has(next.id) ? ctx.facSig : '');
  });

  return {
    // ctx.sig is the colour of the card being built: warm for a lowlight, cool for everything else.
    cards: chosen.map((c) => ({ id: c.id, name: c.label, chapter: CHAPTERS[c.ch], sig: c.sig, serial: c.serial, mood: c.mood,
      build: (i) => { ctx.sig = c.sig; return c.make(i + 1); } })),
    all: out.map((c) => ({ id: c.id, label: c.label, ch: c.ch, mood: c.mood, score: c.score })),
  };
}
