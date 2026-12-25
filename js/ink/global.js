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
document.dispatchEvent(new CustomEvent('ink:ready'));
