/* Wrapped's own "Who are you?" card. The site's picker (js/who.js) is a
 * Bootstrap modal, so this page has its own list; it writes the same
 * vt.who.v1 record, so the choice follows the visitor across the site.
 * Players known only from the community sheet have no Steam id to follow,
 * so picking one opens their link page instead. */
import { animate, stagger, h, fmt, tracker, REDUCED, T } from './kit.js';

export function pickerCard(ctx, o) {
  const live = tracker();
  const players = [...o.players].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
  const input = h('input', { class: 'wr-pick-input', type: 'search', placeholder: 'Type a name', autocomplete: 'off', spellcheck: 'false',
    'aria-label': 'Filter players by name' });
  const empty = h('p', { class: 'wr-note wr-pick-empty', text: 'No player by that name played this year.', hidden: true });
  const rows = players.map((p) => {
    const follow = /^\d{17}$/.test(p.id);
    const row = h('li', null, h('button', { type: 'button', class: p.id === o.current ? 'is-on' : null,
      onclick: (ev) => { ev.stopPropagation(); o.onPick(p, follow); } },
      h('span', { class: 'nm', text: p.name }),
      h('span', { class: 'tt', text: p.title || '' }),
      h('span', { class: 'gm wr-num', text: fmt.int(p.games) }),
      h('span', { class: 'gl', text: follow ? 'games' : 'games · link only' })));
    row.dataset.key = p.name.toLowerCase();
    return row;
  });
  const list = h('ol', { class: 'wr-pick-list', data: { noNav: '' } }, rows);
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    let shown = 0;
    for (const row of rows) { const on = !q || row.dataset.key.includes(q); row.hidden = !on; if (on) shown++; }
    empty.hidden = shown > 0;
  });
  input.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    const firstRow = rows.find((r) => !r.hidden);
    if (firstRow) firstRow.querySelector('button').click();
  });

  const head = h('header', { class: 'wr-pc-head' },
    h('p', { class: 'wr-tag' }, h('b', { text: 'Identify' }), h('span', { text: `${players.length} players on file for ${ctx.year}` })),
    h('h2', { class: 'wr-label', data: { len: 'm' }, text: 'Who are you?' }),
    h('p', { class: 'wr-quip', text: 'Pick a name. Get the file.' }),
    input,
    h('p', { class: 'wr-note', text: 'Your pick is kept in this browser only, and highlights you across vsr.bz as well.' }),
    o.onSkip ? h('div', { class: 'wr-cta' }, h('button', { class: 'wr-btn wr-btn--line', type: 'button', text: o.skipText || 'Skip to the community',
      onclick: (ev) => { ev.stopPropagation(); o.onSkip(); } })) : null);
  const el = h('section', { class: 'wr-card wr-pc wr-pick' }, head, h('div', { class: 'wr-pc-body wr-pick-body' }, list, empty));
  const kids = [...head.children];
  if (!REDUCED) [...kids, ...rows.slice(0, 16)].forEach((n) => { n.style.opacity = 0; });

  return {
    el,
    enter() {
      if (REDUCED) return;
      live.add(animate(kids, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
      live.add(animate(rows.slice(0, 16), { opacity: [0, 1], duration: 1, delay: stagger(40, { start: 300 }) }));
    },
    exit() { live.stop(); },
  };
}
