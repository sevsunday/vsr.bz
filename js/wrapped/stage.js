/* Wrapped stage: one card fills the screen. Tap, swipe, scroll, arrow keys
 * or the chapter bar move between cards. Cards never advance on a timer. A
 * shutter in the next card's signal colour wipes across between cards.
 *
 * A story is a list of card definitions:
 *   { id, name, chapter, sig, serial, build() -> { el, enter(), exit(), resize?() } }
 * Consecutive cards with the same chapter share one segment of the bar. */
import { animate, stagger, h, s, REDUCED, T } from './kit.js';
import { sound } from './sound.js';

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
    const pad = (n) => String(n).padStart(2, '0');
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
    if (opts.onChange) opts.onChange(card, i);
  }

  function go(i) {
    if (i < 0 || i >= cards.length) return;
    if (busy) { queued = i; return; }
    if (i === at) return;
    if (!live || REDUCED) {
      if (live) sound.tick();
      mount(i);
      requestAnimationFrame(() => live.enter());
      return;
    }
    busy = true;
    const forward = i > at;
    sound.shutter(forward);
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

  const next = () => go(Math.min(at + 1, cards.length - 1));
  const prev = () => go(Math.max(at - 1, 0));
  const typing = (ev) => ev.target && ev.target.closest && ev.target.closest('input, textarea, select');

  window.addEventListener('keydown', (ev) => {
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
    goId(id) { const i = cards.findIndex((c) => c.id === id); if (i >= 0) go(i); return i >= 0; },
    has: (id) => cards.some((c) => c.id === id),
    get index() { return at; },
    get card() { return at >= 0 ? cards[at] : null; },
  };
}
