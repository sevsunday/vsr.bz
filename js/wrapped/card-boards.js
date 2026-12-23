/* Board mode: every ranked board of the year in one card. A list on the
 * left (filter by family, by name, or to the boards the followed player is
 * on), the chosen board on the right as a ladder rail. On a narrow screen
 * the list and the board take turns. Each board has its own link:
 * #boards/<board id>. */
import { animate, h, labelEl, fmt, tracker, REDUCED } from './kit.js';
import { glossOf } from './copy.js';
import { allBoards, viewOf, familyOf, FAMILIES } from './boards.js';
import { ladderRail } from './card-rail.js';
import { PAIR_WORDS } from './copy-all.js';
import { toneSig } from './signal.js';

const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/* One pair board as a ranked list; a ladder needs one name per row. */
function pairList(ctx, view, youId) {
  const words = PAIR_WORDS[view.board.pairs] || { join: ' + ', sub: () => '' };
  const rows = view.rows.slice(0, 12).map((r) => h('li', { class: [r.rank === 1 ? 'is-first' : '', r.p.includes(youId) ? 'is-you' : ''].join(' ').trim() || null },
    h('span', { class: 'rk', text: `${r.tied > 1 ? '=' : ''}${String(r.rank).padStart(2, '0')}` }),
    h('span', { class: 'nm', text: `${ctx.nameOf(r.p[0])}${words.join}${ctx.nameOf(r.p[1])}` }),
    h('span', { class: 'vl wr-num', text: view.show(r.v) }),
    h('span', { class: 'sb', text: words.sub(r) })));
  return h('ol', { class: 'wr-bm-pairs' }, rows);
}

export function boardsCard(ctx, o = {}) {
  const { data } = ctx;
  const youId = ctx.who && ctx.who.id;
  const live = tracker();
  const boards = allBoards(data).map((board) => {
    const view = viewOf(data, board);
    if (!view || !view.rows.length) return null;
    const top = view.rows[0];
    const mine = youId ? view.rows.find((r) => (view.pairs ? r.p.includes(youId) : r.p === youId)) : null;
    const lead = view.pairs ? `${ctx.nameOf(top.p[0])}, ${ctx.nameOf(top.p[1])}` : ctx.nameOf(top.p);
    // An award board shares its name with the board the award is named after.
    const name = board.chapter === 'awards' && board.id.startsWith('award_') ? `Award: ${board.label}` : board.label;
    return { board, view, family: familyOf(board), mine, lead, name,
      key: `${name} ${board.q} ${board.group || ''}`.toLowerCase() };
  }).filter(Boolean);
  const byId = new Map(boards.map((b) => [b.board.id, b]));

  let family = 'all';
  let query = '';
  let current = null;
  let ladder = null;

  const input = h('input', { class: 'wr-pick-input wr-bm-input', type: 'search', placeholder: 'Find a board', autocomplete: 'off', spellcheck: 'false',
    'aria-label': 'Filter boards by name' });
  const chipDefs = [['all', 'All'], ...(youId ? [['mine', 'Mine']] : []), ...FAMILIES.filter(([id]) => boards.some((b) => b.family === id))];
  const chips = chipDefs.map(([id, text]) => h('button', { type: 'button', class: id === family ? 'is-on' : null, text,
    onclick: (ev) => { ev.stopPropagation(); family = id; chips.forEach((c, i) => c.classList.toggle('is-on', chipDefs[i][0] === id)); filter(); } }));
  const rows = boards.map((b) => {
    const btn = h('button', { type: 'button', data: { tone: b.view.tone },
      onclick: (ev) => { ev.stopPropagation(); select(b.board.id, true); } },
      h('span', { class: 'nm', text: b.name }),
      h('span', { class: 'ld', text: `${b.lead} · ${b.view.show(b.view.rows[0].v)}` }),
      b.mine ? h('span', { class: 'me', text: `You ${fmt.ord(b.mine.rank)}` }) : null);
    const li = h('li', null, btn);
    b.li = li;
    b.btn = btn;
    return li;
  });
  const list = h('ol', { class: 'wr-bm-list', data: { noNav: '' } }, rows);
  const empty = h('p', { class: 'wr-note', text: 'No board by that name.', hidden: true });
  const count = h('span');

  function filter() {
    let shown = 0;
    for (const b of boards) {
      const on = (family === 'all' || (family === 'mine' ? !!b.mine : b.family === family)) && (!query || b.key.includes(query));
      b.li.hidden = !on;
      if (on) shown++;
    }
    empty.hidden = shown > 0;
    count.textContent = `${shown} of ${boards.length} boards`;
  }
  input.addEventListener('input', () => { query = input.value.trim().toLowerCase(); filter(); });

  const main = h('div', { class: 'wr-bm-main', data: { noTap: '' } });
  const back = h('button', { class: 'wr-link wr-bm-back', type: 'button', text: 'All boards',
    onclick: (ev) => { ev.stopPropagation(); el.classList.remove('is-open'); } });
  const side = h('div', { class: 'wr-bm-side' },
    h('p', { class: 'wr-tag' }, h('b', { text: 'Board mode' }), count),
    h('h2', { class: 'wr-label', data: { len: 'l' }, text: 'Every Board' }),
    input,
    h('div', { class: 'wr-bm-chips', data: { noNav: '' } }, chips),
    list, empty);
  const el = h('section', { class: 'wr-card wr-bm' }, side, main);

  function select(id, open) {
    const b = byId.get(id) || boards[0];
    if (current) current.btn.classList.remove('is-on');
    current = b;
    b.btn.classList.add('is-on');
    live.stop();
    const { view } = b;
    const len = b.name.length;
    const unit = view.pairs ? (PAIR_WORDS[view.board.pairs] || {}).unit : view.unit;
    ladder = view.pairs ? null : ladderRail(view, { you: youId, nameOf: ctx.nameOf, max: 22 });
    main.dataset.sig = toneSig(view.tone, b.board.id);   // loserboards warm, the rest cool
    main.replaceChildren(
      h('header', { class: 'wr-bm-head' },
        back,
        h('p', { class: 'wr-tag' }, h('b', { class: view.tone === 'lo' ? 'is-low' : null, text: view.kind }), h('span', { text: view.scope })),
        h('p', { class: 'wr-q', text: view.q }),
        labelEl('h3', b.name, len > 18 ? 'xl' : len > 13 ? 'l' : 'm', glossOf(b.name)),
        h('p', { class: 'wr-note', text: `${view.note}${unit ? ' ' + cap(unit) + '.' : ''}` })),
      ladder ? ladder.el : pairList(ctx, view, youId));
    if (open) el.classList.add('is-open');
    if (ladder) ladder.enter(live, { quick: true });
    else if (!REDUCED) live.add(animate(main.querySelectorAll('.wr-bm-pairs li'), { opacity: [0, 1], duration: 1, delay: (_, i) => 80 + i * 30 }));
    if (o.onSelect) o.onSelect(b.board.id);
    b.li.scrollIntoView({ block: 'nearest' });
  }

  filter();
  return {
    el,
    enter() {
      const want = o.start && byId.has(o.start) ? o.start : null;
      select(want || boards[0].board.id, !!want);
    },
    exit() { live.stop(); },
    resize() { if (ladder) ladder.layout(); },
    select,
  };
}
