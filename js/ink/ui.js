/* Ink behaviours: the small set of interactions the site needs once Bootstrap
 * is gone. Built on what browsers provide (<dialog>, focus, pointer events);
 * no library. Everything is wired from data attributes, so pages stay plain
 * HTML:
 *
 *   data-ink-mode-toggle           button that flips dark and light
 *   role="tablist" + data-ink-tabs tabs; each tab has aria-controls
 *   data-ink-menu="<id>"           button that opens the <ul class="ink-menu">
 *   data-ink-open="<id>"           button that opens a <dialog>
 *   data-ink-close                 button inside a dialog that closes it
 *   data-ink-tip="text"            tooltip on hover or focus
 *   table[data-ink-sort]           click a header to sort (th[data-key])
 */

const MODE_KEY = 'kb-mode';   // the key the old theme system used, so a visitor's choice carries over

export function mode() { return document.documentElement.getAttribute('data-mode') === 'light' ? 'light' : 'dark'; }
export function setMode(next) {
  document.documentElement.setAttribute('data-mode', next);
  try { localStorage.setItem(MODE_KEY, next); } catch (_) { /* storage can be closed */ }
  document.dispatchEvent(new CustomEvent('ink:modechange', { detail: { mode: next } }));
  for (const b of document.querySelectorAll('[data-ink-mode-toggle]')) label(b);
}
function label(b) {
  const now = mode();
  b.textContent = now === 'dark' ? 'Light mode' : 'Dark mode';
  b.setAttribute('aria-label', `Switch to ${now === 'dark' ? 'light' : 'dark'} mode`);
}

function tabs(list) {
  const all = [...list.querySelectorAll('[role="tab"]')];
  const pick = (tab, focus) => {
    for (const t of all) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const pane = document.getElementById(t.getAttribute('aria-controls'));
      if (pane) pane.hidden = !on;
    }
    if (focus) tab.focus();
    list.dispatchEvent(new CustomEvent('ink:tab', { bubbles: true, detail: { id: tab.getAttribute('aria-controls') } }));
  };
  list.addEventListener('click', (e) => { const t = e.target.closest('[role="tab"]'); if (t) pick(t); });
  list.addEventListener('keydown', (e) => {
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    if (e.key === 'ArrowRight') pick(all[(i + 1) % all.length], true);
    else if (e.key === 'ArrowLeft') pick(all[(i - 1 + all.length) % all.length], true);
    else return;
    e.preventDefault();
  });
  pick(all.find((t) => t.getAttribute('aria-selected') === 'true') || all[0]);
}

let openMenu = null;
function closeMenu() {
  if (!openMenu) return;
  openMenu.menu.hidden = true;
  openMenu.btn.setAttribute('aria-expanded', 'false');
  openMenu = null;
}
function menus() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ink-menu]');
    if (!btn) { if (openMenu && !e.target.closest('.ink-menu')) closeMenu(); return; }
    const menu = document.getElementById(btn.getAttribute('data-ink-menu'));
    const was = openMenu && openMenu.btn === btn;
    closeMenu();
    if (was || !menu) return;
    menu.hidden = false;
    const r = btn.getBoundingClientRect();
    menu.style.position = 'fixed';
    menu.style.top = `${r.bottom}px`;
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8))}px`;
    btn.setAttribute('aria-expanded', 'true');
    openMenu = { btn, menu };
    const first = menu.querySelector('a, button');
    if (first) first.focus();
  });
  document.addEventListener('keydown', (e) => {
    if (!openMenu) return;
    if (e.key === 'Escape') { const b = openMenu.btn; closeMenu(); b.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...openMenu.menu.querySelectorAll('a, button')];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
    e.preventDefault();
  });
  window.addEventListener('scroll', closeMenu, { passive: true });
  window.addEventListener('resize', closeMenu);
}

function dialogs() {
  document.addEventListener('click', (e) => {
    const open = e.target.closest('[data-ink-open]');
    if (open) {
      const d = document.getElementById(open.getAttribute('data-ink-open'));
      if (d && typeof d.showModal === 'function') d.showModal();
      return;
    }
    const close = e.target.closest('[data-ink-close]');
    if (close) { const d = close.closest('dialog'); if (d) d.close(); return; }
    // A click on the backdrop lands on the dialog element itself.
    if (e.target instanceof HTMLDialogElement && e.target.open) e.target.close();
  });
}

function tips() {
  let tip = null;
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
  const hide = () => { if (tip) tip.remove(); tip = null; };
  document.addEventListener('pointerover', (e) => { const t = e.target.closest && e.target.closest('[data-ink-tip]'); if (t) show(t); });
  document.addEventListener('pointerout', (e) => { if (e.target.closest && e.target.closest('[data-ink-tip]')) hide(); });
  document.addEventListener('focusin', (e) => { const t = e.target.closest && e.target.closest('[data-ink-tip]'); if (t) show(t); });
  document.addEventListener('focusout', hide);
  window.addEventListener('scroll', hide, { passive: true });
}

function sortable(table) {
  const body = table.tBodies[0];
  table.tHead.addEventListener('click', (e) => {
    const th = e.target.closest('th[data-key]');
    if (!th) return;
    const i = th.cellIndex;
    const dir = th.getAttribute('aria-sort') === 'descending' ? 'ascending' : 'descending';
    for (const other of table.tHead.querySelectorAll('th')) other.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', dir);
    const val = (tr) => { const c = tr.cells[i]; const v = c.getAttribute('data-v'); return v == null ? c.textContent.trim().toLowerCase() : Number(v); };
    const rows = [...body.rows].sort((a, b) => { const x = val(a); const y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (dir === 'ascending' ? 1 : -1); });
    body.append(...rows);
  });
}

export function start(root = document) {
  for (const b of root.querySelectorAll('[data-ink-mode-toggle]')) { label(b); b.addEventListener('click', () => setMode(mode() === 'dark' ? 'light' : 'dark')); }
  for (const t of root.querySelectorAll('[data-ink-tabs]')) tabs(t);
  for (const t of root.querySelectorAll('table[data-ink-sort]')) sortable(t);
  menus(); dialogs(); tips();
}
