/* Wrapped stage: one card fills the screen. The Next and Previous buttons
 * on the screen's edges, a tap, a swipe, the scroll wheel, the arrow keys,
 * the chapter bar or the Contents panel move between cards. Cards never
 * advance on a timer. A shutter in the next card's colour wipes across
 * between cards, so a lowlight arrives in its warm colour and a highlight
 * in its cool one.
 *
 * The stage also owns the frame around the card: whose file this is (pinned
 * in the top bar), the Contents button and panel, and the way back out of
 * board mode.
 *
 * A story is a list of card definitions:
 *   { id, name, chapter, sig, serial, build() -> { el, enter(), exit(), resize?() } }
 * Consecutive cards with the same chapter share one segment of the bar. */
import { animate, stagger, h, s, REDUCED, T } from './kit.js';
import { sound, music } from './sound.js';
import { factionMark } from './marks.js';

const SLATS = 7;

export function createStage(root, opts = {}) {
  const stageEl = root.querySelector('.wr-stage');
  const segsEl = root.querySelector('.wr-segs');
  const countEl = root.querySelector('.wr-count');
  const serialEl = root.querySelector('.wr-serial');
  const shutter = root.querySelector('.wr-shutter');
  const regEl = root.querySelector('.wr-reg');

  shutter.style.gridTemplateRows = `repeat(${SLATS}, 1fr)`;
  const slats = Array.from({ length: SLATS }, () => shutter.appendChild(h('i')));

  // Registration marks in the corners of the frame.
  regEl.replaceWith(h('div', { class: 'wr-reg', 'aria-hidden': 'true' },
    ['tl', 'tr', 'bl', 'br'].map((pos) => s('svg', { class: `wr-regm is-${pos}`, viewBox: '0 0 24 24' },
      s('circle', { cx: 12, cy: 12, r: 6 }), s('path', { d: 'M12 0V24M0 12H24' })))));

  const topEl = root.querySelector('.wr-top');
  const pad = (n) => String(n).padStart(2, '0');

  // Next and Previous, pinned to the edges in the card's colour.
  const navBtn = (cls, label, word, act) => h('button', { class: `wr-nav ${cls}`, type: 'button', 'aria-label': label,
    onclick: (ev) => { ev.stopPropagation(); act(); } }, h('i', { 'aria-hidden': 'true' }), h('span', { text: word }));
  const prevBtn = navBtn('is-prev', 'Previous card', 'Prev', () => prev());
  const nextBtn = navBtn('is-next', 'Next card', 'Next', () => next());
  root.append(prevBtn, nextBtn);

  // Whose file this is, or in board mode the way back to the card the reader came from.
  const whoEl = h('span', { class: 'wr-who', hidden: true });
  const backBtn = h('button', { class: 'wr-back', type: 'button', hidden: true });
  let who = null;
  let back = null;
  root.querySelector('.wr-home').after(whoEl, backBtn);
  backBtn.addEventListener('click', (ev) => { ev.stopPropagation(); if (back) back.go(); });
  function paintWho() {
    backBtn.hidden = !back;
    if (back) backBtn.textContent = back.text;
    whoEl.hidden = !!back || !who;
    if (who) whoEl.replaceChildren(...(who.fac ? [factionMark(who.fac, 'wr-who-mark')] : []), h('span', { text: who.name }));
    topEl.classList.toggle('has-pin', !!back || !!who);
  }

  const menuBtn = h('button', { class: 'wr-menu-btn', type: 'button', 'aria-expanded': 'false', 'aria-haspopup': 'dialog', text: 'Contents',
    onclick: (ev) => { ev.stopPropagation(); if (menuEl.hidden) openMenu(); else closeMenu(); } });
  topEl.append(menuBtn);
  const menuEl = h('div', { class: 'wr-menu', hidden: true, role: 'dialog', 'aria-label': 'Contents', data: { noNav: '' } });
  root.append(menuEl);
  menuEl.addEventListener('click', (ev) => { if (ev.target === menuEl) closeMenu(); });

  let cards = [];
  let chapters = [];   // { name, first, count, el }
  let at = -1;
  let live = null;
  let busy = false;
  let queued = null;

  function buildSegs() {
    chapters = [];
    cards.forEach((card, i) => {
      const last = chapters[chapters.length - 1];
      if (last && last.name === card.chapter) { last.count++; return; }
      chapters.push({ name: card.chapter, first: i, count: 1, el: null });
    });
    segsEl.replaceChildren(...chapters.map((ch) => {
      ch.el = h('button', { class: 'wr-seg', type: 'button', style: `flex-grow:${ch.count}`,
        'aria-label': `Chapter: ${ch.name}`,
        onclick: (ev) => { ev.stopPropagation(); go(ch.first); } }, h('span', { text: ch.name }));
      return ch.el;
    }));
  }

  function paintFrame(i) {
    const card = cards[i];
    root.dataset.sig = card.sig;
    for (const ch of chapters) {
      const done = Math.max(0, Math.min(ch.count, i - ch.first + 1));
      const on = i >= ch.first && i < ch.first + ch.count;
      ch.el.style.setProperty('--p', String(done / ch.count));
      ch.el.classList.toggle('is-on', on);
      ch.el.classList.toggle('is-done', !on && done > 0);
      if (on) ch.el.setAttribute('aria-current', 'step'); else ch.el.removeAttribute('aria-current');
    }
    prevBtn.disabled = i <= 0;
    nextBtn.disabled = i >= cards.length - 1;
    countEl.replaceChildren(h('i', { text: card.chapter }), h('b', { text: pad(i + 1) }), ` / ${pad(cards.length)}`);
    serialEl.textContent = `${opts.serial || 'VSR-WR'} · card ${pad(i + 1)} · ${card.serial || card.name}`;
  }

  function mount(i) {
    if (live) { live.exit(); live.el.remove(); }
    const card = cards[i];
    live = card.build(i);
    live.el.dataset.sig = card.sig;
    live.el.dataset.card = card.id;
    stageEl.append(live.el);
    paintFrame(i);
    at = i;
    music.scene(card.chapter);
    if (opts.onChange) opts.onChange(card, i);
  }

  function go(i) {
    if (i < 0 || i >= cards.length) return;
    if (busy) { queued = i; return; }
    if (i === at) return;
    // A story's last card is marked `finale`: walking forward onto it plays the sign-off.
    const ending = i > at && !!cards[i].finale;
    if (!live || REDUCED) {
      if (live) sound.tick();
      if (live && ending) sound.finale(T.snap);
      mount(i);
      requestAnimationFrame(() => live.enter());
      return;
    }
    busy = true;
    const forward = i > at;
    sound.shutter(forward);
    if (ending) sound.finale(T.move * 2);
    shutter.dataset.sig = cards[i].sig;
    slats.forEach((el) => { el.style.transformOrigin = forward ? '0 50%' : '100% 50%'; });
    animate(slats, {
      scaleX: [0, 1],
      duration: T.move,
      delay: stagger(34, { from: forward ? 'first' : 'last' }),
      ease: 'inOutQuart',
      onComplete() {
        mount(i);
        slats.forEach((el) => { el.style.transformOrigin = forward ? '100% 50%' : '0 50%'; });
        animate(slats, {
          scaleX: [1, 0],
          duration: T.move,
          delay: stagger(34, { from: forward ? 'first' : 'last' }),
          ease: 'inOutQuart',
          onComplete() {
            busy = false;
            if (queued != null) { const q = queued; queued = null; go(q); }
          },
        });
        setTimeout(() => live && live.enter(), T.move * 0.55);
      },
    });
  }

  /* Swap in another story. The card on screen stays up until the shutter
   * has closed over it. */
  function load(next, startId) {
    const cur = at >= 0 ? cards[at] : null;
    cards = next;
    buildSegs();
    at = cur ? cards.indexOf(cur) : -1;
    const want = Math.max(0, cards.findIndex((c) => c.id === startId));
    if (at === want) { paintFrame(want); return; }
    go(want);
  }

  /* Contents: the other places to go, then every card of this story by chapter. */
  function closeMenu(refocus = true) {
    if (menuEl.hidden) return;
    menuEl.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
    if (refocus) menuBtn.focus();
  }
  function openMenu() {
    const places = (opts.places ? opts.places() : []).filter(Boolean);
    const pick = (go2) => (ev) => { ev.stopPropagation(); closeMenu(false); sound.select(); go2(); };
    const place = (p) => h('li', null, p.href
      ? h('a', { href: p.href, text: p.text })
      : h('button', { type: 'button', class: p.on ? 'is-on' : null, 'aria-current': p.on ? 'true' : null, text: p.text, onclick: pick(p.go) }));
    const entry = (card, i) => h('li', { data: { sig: card.sig } }, h('button', { type: 'button', class: i === at ? 'is-on' : null,
      'aria-current': i === at ? 'true' : null, onclick: pick(() => go(i)) },
      h('span', { class: 'ix', text: pad(i + 1) }), h('span', { class: 'nm', text: card.name })));
    menuEl.replaceChildren(h('div', { class: 'wr-menu-sheet' },
      h('div', { class: 'wr-menu-head' },
        h('p', { class: 'wr-tag' }, h('b', { text: 'Contents' }), h('span', { text: `${cards.length} cards` })),
        h('button', { class: 'wr-menu-close', type: 'button', text: 'Close', onclick: (ev) => { ev.stopPropagation(); closeMenu(); } })),
      places.length ? h('ul', { class: 'wr-menu-places' }, places.map(place)) : null,
      h('div', { class: 'wr-menu-list' }, chapters.map((ch) => h('section', null,
        h('h3', { text: ch.name }),
        h('ol', null, cards.slice(ch.first, ch.first + ch.count).map((card, k) => entry(card, ch.first + k))))))));
    menuEl.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'true');
    sound.select();
    const on = menuEl.querySelector('.wr-menu-list .is-on') || menuEl.querySelector('button');
    if (on) { on.focus({ preventScroll: true }); on.scrollIntoView({ block: 'center' }); }
  }

  const next = () => go(Math.min(at + 1, cards.length - 1));
  const prev = () => go(Math.max(at - 1, 0));
  const typing = (ev) => ev.target && ev.target.closest && ev.target.closest('input, textarea, select');

  window.addEventListener('keydown', (ev) => {
    if (!menuEl.hidden) { if (ev.key === 'Escape') { ev.preventDefault(); closeMenu(); } return; }
    if (ev.metaKey || ev.ctrlKey || ev.altKey || typing(ev)) return;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'PageDown' || ev.key === ' ') {
      if (ev.key === ' ' && ev.target.closest && ev.target.closest('button, a')) return;
      ev.preventDefault(); next();
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' || ev.key === 'PageUp') { ev.preventDefault(); prev(); }
    else if (ev.key === 'Home') go(0);
    else if (ev.key === 'End') go(cards.length - 1);
  });

  // Tap the right three quarters to go on, the left quarter to go back.
  stageEl.addEventListener('click', (ev) => {
    // data-no-tap: a pane people click around in. Swipes and keys still turn the card there.
    if (ev.target.closest('a, button, input, [data-no-nav], [data-no-tap]')) return;
    const x = ev.clientX / window.innerWidth;
    if (x < 0.25) prev(); else next();
  });

  let touch = null;
  stageEl.addEventListener('touchstart', (ev) => {
    if (ev.target.closest('[data-no-nav]')) { touch = null; return; }
    const t = ev.changedTouches[0];
    touch = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  stageEl.addEventListener('touchend', (ev) => {
    if (!touch) return;
    const t = ev.changedTouches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    touch = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 44) return;
    ev.preventDefault();
    if (Math.abs(dx) > Math.abs(dy)) { if (dx < 0) next(); else prev(); }
    else if (dy < 0) next(); else prev();
  });

  let wheelAt = 0;
  window.addEventListener('wheel', (ev) => {
    if (ev.target.closest && ev.target.closest('[data-no-nav]')) return;
    const now = performance.now();
    if (now - wheelAt < 700 || Math.abs(ev.deltaY) < 24) return;
    wheelAt = now;
    if (ev.deltaY > 0) next(); else prev();
  }, { passive: true });

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (live && live.resize) live.resize(); }, 120);
  });

  return {
    load, go, next, prev,
    /* who: { name, fac? } or null. back: { text, go } or null; while set it takes the pin's place. */
    setWho(value) { who = value || null; paintWho(); },
    setBack(value) { back = value || null; paintWho(); },
    goId(id) { const i = cards.findIndex((c) => c.id === id); if (i >= 0) go(i); return i >= 0; },
    has: (id) => cards.some((c) => c.id === id),
    get index() { return at; },
    get card() { return at >= 0 ? cards[at] : null; },
  };
}
