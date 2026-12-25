/* Bridge for the classic page scripts: puts the kit's instruments on
 * window.Ink, starts the kit's tooltips ([data-ink-tip]) and draws a ship
 * line plate in any element with data-ink-ship (js/ink/ship.js). Loaded as a
 * module, so it runs after the page is parsed; a script that may run first
 * waits for the "ink:ready" event on document. */
import * as instruments from './instruments.js';
import { plotter, timeLink } from './plotter.js';
import * as ship from './ship.js';

function tips() {
  let tip = null;
  const hide = () => { if (tip) tip.remove(); tip = null; };
  const show = (target) => {
    hide();
    tip = document.createElement('div');
    tip.className = 'ink-tip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = target.getAttribute('data-ink-tip');
    document.body.append(tip);
    const r = target.getBoundingClientRect();
    const w = tip.offsetWidth; const hgt = tip.offsetHeight;
    const top = r.top - hgt - 6 < 4 ? r.bottom + 6 : r.top - hgt - 6;
    tip.style.top = `${top}px`;
    tip.style.left = `${Math.max(6, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 6))}px`;
  };
  const near = (e) => e.target && e.target.closest && e.target.closest('[data-ink-tip]');
  document.addEventListener('pointerover', (e) => { const t = near(e); if (t) show(t); });
  document.addEventListener('pointerout', (e) => { if (near(e)) hide(); });
  document.addEventListener('focusin', (e) => { const t = near(e); if (t) show(t); });
  document.addEventListener('focusout', hide);
  window.addEventListener('scroll', hide, { passive: true, capture: true });
}

window.Ink = { ...instruments, plotter, timeLink, ship };
tips();
ship.watch();

/* Wide ledgers: mark a ledger frame that scrolls sideways, and whether it is
 * at its end, so the stylesheet can pin the name column and show an edge cue. */
(function watchLedgers() {
  const mark = (el) => {
    const over = el.scrollWidth - el.clientWidth > 2;
    el.toggleAttribute('data-ink-wide', over);
    el.toggleAttribute('data-ink-end', over && el.scrollLeft + el.clientWidth >= el.scrollWidth - 2);
    if (!over) return;
    // The name column is the first one with a real heading; a blank or "#"
    // column before it (rank, marker) is pinned along with it.
    const table = el.querySelector(':scope > table');
    const heads = table ? [...table.querySelectorAll(':scope > thead > tr:first-child > *')] : [];
    let n = heads.findIndex((th) => !/^#?$/.test(th.textContent.trim()));
    if (n < 0 || n > 2 || heads.slice(0, n + 1).some((th) => th.colSpan > 1)) n = 0;
    const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    let x = -pad;
    for (let i = 0; i <= 2; i++) {
      el.style.setProperty(`--pin${i + 1}`, `${x}px`);
      if (heads[i]) x += heads[i].getBoundingClientRect().width;
    }
    el.setAttribute('data-ink-pin', String(n + 1));
  };
  let queued = false;
  const sweep = () => {
    queued = false;
    document.querySelectorAll('.table-responsive').forEach((el) => {
      if (!el.offsetParent) return;
      if (!el.__inkWide) { el.__inkWide = true; el.addEventListener('scroll', () => mark(el), { passive: true }); }
      mark(el);
    });
  };
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(sweep); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  window.addEventListener('resize', later);
  later();
})();

document.dispatchEvent(new CustomEvent('ink:ready'));
