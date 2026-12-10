/* The progress chip after boot: a small top-left panel that lists what is
 * loading while the game keeps running (no pointer events, never blocks).
 * One line per open job, then the files in flight. A job shows only after
 * SHOW_MS so a cached load never flashes it; untagged downloads (an
 * effect's textures on first fire, a voice clip) show only past STRAY_MS.
 * Renderer choice. */
import { formatBytes } from './loads.js';

const SHOW_MS = 300;
const STRAY_MS = 1000;
const MAX_FILES = 3;

export function createBusyChip(stage, loads) {
  const el = document.createElement('div');
  el.className = 'vt-xp-busy';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  stage.appendChild(el);

  function line(cls, text) {
    const d = document.createElement('div');
    d.className = cls;
    d.textContent = text;
    el.appendChild(d);
    return d;
  }

  function paint(snap) {
    const now = performance.now();
    const jobs = snap.jobs.filter((j) => j.state !== 'open' || now - j.started >= SHOW_MS);
    const files = snap.open.filter((it) => it.kind === 'fetch');
    const stray = !jobs.some((j) => j.state === 'open') && files.some((it) => now - it.started >= STRAY_MS);
    el.textContent = '';
    if (!jobs.length && !stray) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    for (const j of jobs) {
      const text = j.state === 'done' ? j.label + ' · done'
        : j.state === 'error' ? j.label + ' · ' + (j.error || 'failed')
          : j.label + (j.detail ? ' · ' + j.detail : '');
      const row = line('vt-xp-busy__job is-' + j.state + (j.background ? ' is-background' : ''), text);
      if (j.state === 'open') row.prepend(Object.assign(document.createElement('span'), { className: 'vt-xp-busy__spin' }));
    }
    if (stray) line('vt-xp-busy__job is-open', 'Loading');
    const open = jobs.some((j) => j.state === 'open') || stray;
    if (!open) return;
    for (const it of files.slice(0, MAX_FILES)) {
      const size = it.total > 0 ? formatBytes(it.loaded) + ' / ' + formatBytes(it.total) : formatBytes(it.loaded);
      const row = line('vt-xp-busy__file', it.label + ' · ' + size);
      const bar = document.createElement('span');
      bar.className = 'vt-xp-busy__bar';
      const fill = document.createElement('span');
      fill.style.width = it.total > 0 ? Math.min(100, (it.loaded / it.total) * 100).toFixed(1) + '%' : '0%';
      bar.appendChild(fill);
      row.appendChild(bar);
    }
    if (files.length > MAX_FILES) line('vt-xp-busy__file', '+' + (files.length - MAX_FILES) + ' more');
  }

  let unsub = null;
  let timer = 0;
  return {
    /** Start showing loads (after the boot screen is gone). */
    start() {
      if (unsub) return;
      unsub = loads.subscribe(paint);
      // The show delays need a repaint even when no bytes arrive.
      timer = setInterval(() => paint(loads.snapshot()), 250);
    },
    stop() {
      if (unsub) unsub();
      unsub = null;
      clearInterval(timer);
      el.hidden = true;
    },
  };
}
