/* Board helpers shared by the stories and board mode.
 *
 * A board is one end of one ranked stat from scripts/build_wrapped.py.
 * Every stat's rows run from the highest value to the lowest; a board's
 * `end` says which end it is about ("top" for the highest, "bottom" for the
 * lowest), and the stat's `better` says which end is the good one. Nothing
 * is ranked or added up here: these functions only pick rows and words. */
import { fmt } from './kit.js';
import { statWords, whatOf } from './copy.js';
import { PAIR_WORDS } from './copy-all.js';

/* "3v3s and up" is every even game of three a side or more. Boards built on recorded
 * matches say so in their note (the entry bar), not in the scope line. */
const LAYER = { activity: 'Every game of the year', year: '3v3s and up', recorded: '3v3s and up' };

export function scopeOf(stat) {
  const layer = LAYER[stat.layer] || LAYER.recorded;
  return stat.role === 'thug' ? `${layer} · as a thug` : stat.role === 'commander' ? `${layer} · as commander` : layer;
}

/* The entry bar for a board, in words. */
const BASIS = {
  games: (n) => `${n} or more games`,
  bh_games: (n) => `${n} or more games with hit data`,
  pos_games: (n) => `${n} or more games with position data`,
  lock_games: (n) => `${n} or more games with target data`,
  lowhp_games: (n) => `${n} or more games`,
  snipe_games: (n) => `${n} or more games with snipe data`,
  pk_games: (n) => `${n} or more games`,
  res_games: (n) => `${n} or more games with economy data`,
  build_games: (n) => `${n} or more games with build data`,
  upg_n: (n) => `${n} or more games with an upgrade`,
  factory_n: (n) => `${n} or more games with a factory`,
  unit_n: (n) => `${n} or more games with a factory-built ship`,
  pools3_n: (n) => `${n} or more games reaching three pools`,
  held_games: (n) => `${n} or more games with economy data`,
  tech_games: (n) => `${n} or more games where it got built`,
  pool1_n: (n) => `${n} or more games with an extractor down`,
  kf_games: (n) => `${n} or more games`,
  decided: (n) => `${n} or more decided games`,
  decided_duels: (n) => `${n} or more decided matches`,
  decided_together: (n) => `${n} or more decided games together`,
  games_against: (n) => `${n} or more games against each other`,
  games_on_faction: (n) => `${n} or more games on the faction`,
  res_games_on_faction: (n) => `${n} or more games with economy data on the faction`,
  games_with_both: (n) => `${n} or more games on the combo`,
  games_with_weapon: (n, m) => `${n} or more games with it${m.shots ? `, and ${fmt.int(m.shots)} or more counted shots` : ''}${
    m.sec ? `, and ${m.sec === 3600 ? 'an hour' : `${fmt.int(m.sec / 60)} minutes`} or more with it in use` : ''}`,
  built_games: (n) => `${n} or more games that name the building hit`,
  sec_in_ship: (n) => (n === 3600 ? 'an hour or more in the ship' : n % 3600 === 0 ? `${n / 3600} hours or more in the ship` : `${fmt.int(n / 60)} minutes or more in the ship`),
  ebase_foot_sec: (n) => `${fmt.int(n / 60)} minutes or more on foot in the enemy base`,
};

export function noteOf(stat, noun) {
  const who = noun || (stat.role === 'thug' ? 'thugs' : stat.role === 'commander' ? 'commanders' : 'players');
  const bar = stat.min && stat.min.n > 1 ? (BASIS[stat.min.basis] || BASIS.games)(stat.min.n, stat.min) : null;
  const from = stat.layer === 'recorded' ? ' From recorded matches.' : '';
  return (bar ? `Ranked among the ${stat.pool} ${who} with ${bar}.` : `Ranked among all ${stat.pool} ${who} on record.`) + from;
}

/* The two counts behind a kills-per-death row. With no deaths there is
 * nothing to divide by, so the counts are the honest reading. */
export function tradeOf(row) {
  const kills = `${fmt.int(row.k)} kill${row.k === 1 ? '' : 's'}`;
  return row.d ? `${kills}, ${fmt.int(row.d)} death${row.d === 1 ? '' : 's'}` : `${kills}, no deaths`;
}

/* What a row's `n` counts, when it is worth printing beside a name. */
export function countOf(stat, row) {
  const basis = stat.min ? stat.min.basis : 'games';
  if (row.n == null) return null;
  if (basis === 'sec_in_ship') return `${row.k != null ? `${tradeOf(row)} · ` : ''}${fmt.dec(row.n / 3600, 1)} h in it`;
  if (basis === 'games_with_weapon') return `${fmt.int(row.n)} game${row.n === 1 ? '' : 's'} with it`;
  if (basis === 'tech_games') return `${fmt.int(row.n)} of ${fmt.int(row.g)} game${row.g === 1 ? '' : 's'}`;
  if (basis === 'ebase_foot_sec') return `${fmt.int(row.n / 60)} min on foot`;
  if (/duel/.test(basis)) return `${row.n} match${row.n === 1 ? '' : 'es'}`;
  return `${fmt.int(row.n)} game${row.n === 1 ? '' : 's'}`;
}

const TITLE = { leaders: 'Leaderboard', losers: 'Loserboard', specialists: 'Specialist', commanders: 'Commanding',
  opening: 'Opening book', awards: 'Awards night', cuts: 'Cut', pairs: 'Pairs' };

/* Which family a board belongs to, for board mode's filters. */
export function familyOf(board) {
  if (board.pairs) return 'pairs';
  if (board.chapter !== 'cuts') return board.chapter;
  const id = board.id;
  return id.startsWith('ship_') ? 'ships' : id.startsWith('wpn_') ? 'weapons' : id.startsWith('pair_') ? 'loadouts' : id.startsWith('crate_') ? 'crates' : 'factions';
}
export const FAMILIES = [
  ['leaders', 'Leaders'], ['losers', 'Losers'], ['specialists', 'Specialists'], ['commanders', 'Commanding'],
  ['opening', 'Opening book'], ['ships', 'Ships'], ['factions', 'Factions'], ['weapons', 'Weapons'],
  ['loadouts', 'Loadouts'], ['crates', 'Crates'], ['pairs', 'Pairs'], ['awards', 'Awards'],
];

/* Every ranked board in the file, in reading order. */
export function allBoards(data) {
  return [...data.boards, ...data.cut_boards, ...data.pair_boards.map((b) => ({ ...b, chapter: 'pairs' }))];
}
export function findBoard(data, id) {
  return allBoards(data).find((b) => b.id === id) || null;
}

function toneOf(board, stat) {
  if (board.chapter === 'losers') return 'lo';
  if (!stat.better) return 'file';
  const good = stat.better === 'high' ? 'top' : 'bottom';
  return board.end === good ? 'hi' : 'lo';
}

/* Rows in order, each with its position, the place to print and how many
 * rows share that place. */
export function placed(ordered) {
  const rows = ordered.map((r, i) => ({ ...r, place: i + 1 }));
  for (let i = 0; i < rows.length;) {
    let j = i;
    while (j < rows.length && rows[j].v === rows[i].v) j++;
    for (let k = i; k < j; k++) { rows[k].rank = i + 1; rows[k].tied = j - i; }
    i = j;
  }
  return rows;
}

/* A board resolved for drawing. `rows` start at the end the board is about,
 * so rows[0] is the name on the plate. `place` is the row's position from
 * that end; `rank` is the place to print, shared by rows on the same value,
 * and `tied` is how many rows share it. */
export function viewOf(data, board) {
  const stat = board.pairs ? data.pairs[board.pairs] : data.stats[board.stat];
  if (!stat) return null;
  const ordered = board.end === 'bottom' ? [...stat.rows].reverse() : stat.rows;
  const rows = placed(ordered);
  const tone = toneOf(board, stat);
  const kind = tone === 'lo' ? 'Loserboard' : board.chapter === 'leaders' || board.chapter === 'losers' ? 'Leaderboard' : TITLE[board.chapter] || 'Leaderboard';
  return {
    board, stat, rows, tone, kind,
    pairs: !!board.pairs,
    label: board.label, q: board.q,
    show: (v) => fmt.by(stat.fmt, v),
    unit: board.pairs ? null : statWords(board.stat, data),
    scope: scopeOf(stat),
    // What the number is, who it is ranked among, then what it counts (players only, or everything).
    what: board.pairs ? (PAIR_WORDS[board.pairs] || {}).what || '' : whatOf(board.stat, data),
    ranked: noteOf(stat, board.pairs ? 'pairs' : null),
    note: [board.pairs ? (PAIR_WORDS[board.pairs] || {}).what : whatOf(board.stat, data), noteOf(stat, board.pairs ? 'pairs' : null), board.counts].filter(Boolean).join(' '),
  };
}

/* The difference between two values of a stat, in its own unit. */
export function gapOf(stat, a, b) {
  const d = a - b;
  const sign = d > 0 ? '+' : d < 0 ? '−' : '';
  if (stat.fmt === 'pct') return `${sign}${Math.abs(d * 100).toFixed(1)} pts`;
  return `${sign}${fmt.by(stat.fmt, Math.abs(d))}`;
}
