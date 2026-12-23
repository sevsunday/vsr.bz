/* Wrapped stage: one card fills the screen. Tap, swipe, arrow keys or the
 * segment bar move between cards. Cards never advance on a timer. A shutter
 * in the next card's signal colour wipes across between cards. */
import { animate, stagger, h, s, REDUCED, T } from './kit.js';

const SLATS = 7;

export function createStage(root, cards, opts = {}) {
  const stageEl = root.querySelector('.wr-stage');
  const segsEl = root.querySelector('.wr-segs');
  const countEl = root.querySelector('.wr-count');
  const serialEl = root.querySelector('.wr-serial');
  const shutter = root.querySelector('.wr-shutter');
  const regEl = root.querySelector('.wr-reg');

  shutter.style.gridTemplateRows = `repeat(${SLATS}, 1fr)`;
  const slats = Array.from({ length: SLATS }, () => shutter.appendChild(h('i')));

  // Registration marks in the four corners of the frame.
  regEl.replaceWith(h('div', { class: 'wr-reg', 'aria-hidden': 'true' },
    ['tl', 'tr', 'bl', 'br'].map((pos) => s('svg', { class: `wr-regm is-${pos}`, viewBox: '0 0 24 24' },
      s('circle', { cx: 12, cy: 12, r: 6 }), s('path', { d: 'M12 0V24M0 12H24' })))));

  const segs = cards.map((card, i) => {
    const b = h('button', { class: 'wr-seg', type: 'button', 'aria-label': `Card ${i + 1}: ${card.name}`,
      onclick: (ev) => { ev.stopPropagation(); go(i); } }, h('span', { text: card.name }));
    segsEl.append(b);
    return b;
  });

  let at = -1;
  let live = null;
  let busy = false;

  function paintFrame(i) {
    const card = cards[i];
    root.dataset.sig = card.sig;
    segs.forEach((b, n) => {
      b.classList.toggle('is-done', n < i);
      b.classList.toggle('is-on', n === i);
      if (n === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    countEl.replaceChildren(h('b', { text: String(i + 1).padStart(2, '0') }), ` / ${String(cards.length).padStart(2, '0')}`);
    serialEl.textContent = `${opts.serial || 'VSR-WR'} · card ${String(i + 1).padStart(2, '0')} · ${card.serial || card.name}`;
  }

  function mount(i) {
    if (live) { live.exit(); live.el.remove(); }
    const card = cards[i];
    live = card.build();
    live.el.dataset.sig = card.sig;
    stageEl.append(live.el);
    paintFrame(i);
    at = i;
    if (opts.onChange) opts.onChange(i);
  }

  function go(i) {
    if (busy || i === at || i < 0 || i >= cards.length) return;
    if (at < 0 || REDUCED) {
      mount(i);
      requestAnimationFrame(() => live.enter());
      return;
    }
    busy = true;
    const forward = i > at;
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
          onComplete() { busy = false; },
        });
        setTimeout(() => live && live.enter(), T.move * 0.55);
      },
    });
  }

  const next = () => go(Math.min(at + 1, cards.length - 1));
  const prev = () => go(Math.max(at - 1, 0));

  window.addEventListener('keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'PageDown' || ev.key === ' ') { ev.preventDefault(); next(); }
    else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' || ev.key === 'PageUp') { ev.preventDefault(); prev(); }
    else if (ev.key === 'Home') go(0);
    else if (ev.key === 'End') go(cards.length - 1);
  });

  // Tap the right three quarters to go on, the left quarter to go back.
  stageEl.addEventListener('click', (ev) => {
    if (ev.target.closest('a, button, [data-no-nav]')) return;
    const x = ev.clientX / window.innerWidth;
    if (x < 0.25) prev(); else next();
  });

  let touch = null;
  stageEl.addEventListener('touchstart', (ev) => {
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

  return { go, next, prev, get index() { return at; } };
}
