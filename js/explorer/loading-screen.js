/* The boot loading screen: it covers the stage until the Explorer is ready
 * and says what is loading (the steps, the files in flight with their
 * bytes, totals, speed and a log of finished files). Renderer choice
 * throughout; the game shows a static loading screen. */
import { formatBytes } from './loads.js';

const MAX_NOW = 8;
const FADE_MS = 200;

function mmss(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}

/**
 * `el` is the static #xp-loading overlay from explorer/index.html. `steps`
 * is [{ id, label }] in order. `loads` is the tracker (loads.js).
 */
export function createLoadingScreen(el, { steps, loads }) {
  const panel = el.querySelector('.vt-xp-loading__panel') || el;
  const sub = el.querySelector('.vt-xp-loading__sub') || panel.appendChild(h('p', 'vt-xp-loading__sub'));
  const stepList = panel.appendChild(h('ol', 'vt-xp-loading__steps'));
  const totals = panel.appendChild(h('div', 'vt-xp-loading__totals'));
  const bar = totals.appendChild(h('div', 'vt-xp-loading__bar'));
  const barFill = bar.appendChild(h('span'));
  const totalsText = totals.appendChild(h('p', 'vt-xp-loading__totals-text'));
  const nowBox = panel.appendChild(h('section', 'vt-xp-loading__now'));
  nowBox.appendChild(h('h2', null, 'Downloading now'));
  const nowList = nowBox.appendChild(h('ul'));
  const note = panel.appendChild(h('p', 'vt-xp-loading__note'));
  note.hidden = true;
  const controls = panel.appendChild(h('div', 'vt-xp-loading__controls'));
  const modeWrap = controls.appendChild(h('label', 'vt-xp-loading__mode'));
  modeWrap.hidden = true;
  const actions = controls.appendChild(h('div', 'vt-xp-loading__actions'));
  const playNow = actions.appendChild(h('button', 'btn btn-sm btn-primary', 'Play now'));
  playNow.type = 'button';
  playNow.hidden = true;
  const reload = actions.appendChild(h('button', 'btn btn-sm btn-outline-secondary', 'Reload'));
  reload.type = 'button';
  reload.hidden = true;
  reload.addEventListener('click', () => location.reload());
  const errBox = panel.appendChild(h('p', 'vt-xp-loading__error'));
  errBox.hidden = true;
  const logBox = panel.appendChild(h('section', 'vt-xp-loading__log'));
  logBox.appendChild(h('h2', null, 'Finished'));
  const logList = logBox.appendChild(h('ol'));

  const state = new Map();   // id -> { label, status, detail, started, ended }
  for (const s of steps) {
    const li = stepList.appendChild(h('li', 'is-pending'));
    const mark = li.appendChild(h('span', 'vt-xp-loading__mark'));
    mark.setAttribute('aria-hidden', 'true');
    const name = li.appendChild(h('span', 'vt-xp-loading__step', s.label));
    const info = li.appendChild(h('span', 'vt-xp-loading__info'));
    state.set(s.id, { ...s, status: 'pending', detail: '', started: 0, ended: 0, li, name, info });
  }
  sub.textContent = 'Starting…';

  function paintStep(st) {
    st.li.className = 'is-' + st.status;
    const took = st.ended ? mmss(st.ended - st.started) : '';
    st.info.textContent = st.status === 'done' ? took
      : st.status === 'failed' ? 'failed'
        : st.detail;
  }

  let last = null;
  function paint(snap) {
    last = snap;
    const open = snap.open;
    // Totals and the bar over the open files whose size is known.
    let have = 0;
    let want = 0;
    for (const it of open) if (it.total > 0) { have += it.loaded; want += it.total; }
    barFill.style.width = want > 0 ? Math.min(100, (have / want) * 100).toFixed(1) + '%' : (open.length ? '8%' : '100%');
    bar.classList.toggle('is-indeterminate', !(want > 0) && open.length > 0);
    const bits = [formatBytes(snap.bytes) + ' received', snap.finished + ' files'];
    if (snap.rate > 0) bits.push(formatBytes(snap.rate) + '/s');
    if (snap.rate > 0 && want > have) bits.push('about ' + mmss(((want - have) / snap.rate) * 1000) + ' left in these files');
    bits.push(mmss(performance.now()) + ' elapsed');
    totalsText.textContent = bits.join(' · ');
    // Files in flight.
    nowList.textContent = '';
    for (const it of open.slice(0, MAX_NOW)) {
      const li = nowList.appendChild(h('li'));
      li.appendChild(h('span', 'vt-xp-loading__file', it.label));
      li.appendChild(h('span', 'vt-xp-loading__url', it.url));
      const size = it.total > 0 ? formatBytes(it.loaded) + ' / ' + formatBytes(it.total)
        : it.loaded > 0 ? formatBytes(it.loaded) : (it.kind === 'image' ? 'image' : 'waiting');
      li.appendChild(h('span', 'vt-xp-loading__size', size));
      const b = li.appendChild(h('span', 'vt-xp-loading__filebar'));
      const f = b.appendChild(h('span'));
      f.style.width = it.total > 0 ? Math.min(100, (it.loaded / it.total) * 100).toFixed(1) + '%' : '0%';
    }
    if (open.length > MAX_NOW) nowList.appendChild(h('li', 'vt-xp-loading__more', '+' + (open.length - MAX_NOW) + ' more'));
    if (!open.length) nowList.appendChild(h('li', 'vt-xp-loading__more', 'Nothing right now'));
    // Finished files, newest first.
    logList.textContent = '';
    for (const it of snap.log) {
      const took = mmss(it.ended - it.started);
      const size = it.loaded ? formatBytes(it.loaded) : '';
      const li = logList.appendChild(h('li', it.state === 'missing' || it.state === 'error' ? 'is-missing' : ''));
      li.textContent = [it.label, size, took, it.state === 'missing' ? 'not found' : it.state === 'error' ? 'failed' : '']
        .filter(Boolean).join(' · ');
    }
  }
  const stop = loads.subscribe(paint);
  const tick = setInterval(() => { if (last) paint(loads.snapshot()); }, 1000);

  return {
    /** The map and ship line under the title. */
    setTitle(text) { sub.textContent = text; },
    begin(id, detail) {
      const st = state.get(id);
      if (!st) return;
      st.status = 'active';
      st.started = st.started || performance.now();
      st.detail = detail || '';
      paintStep(st);
    },
    detail(id, text) {
      const st = state.get(id);
      if (!st) return;
      st.detail = text || '';
      paintStep(st);
    },
    done(id) {
      const st = state.get(id);
      if (!st) return;
      if (!st.started) st.started = performance.now();
      st.status = 'done';
      st.ended = performance.now();
      paintStep(st);
    },
    /** A step that does not run now; `text` says why or when. */
    skip(id, text) {
      const st = state.get(id);
      if (!st) return;
      st.status = 'skipped';
      st.detail = text || '';
      paintStep(st);
    },
    /** The step turns red, the error shows, Reload appears. */
    fail(id, err) {
      const st = id && state.get(id);
      if (st) {
        st.status = 'failed';
        paintStep(st);
      }
      errBox.hidden = false;
      errBox.textContent = String(err && err.message || err || 'Loading failed');
      reload.hidden = false;
    },
    /** The Loading mode select: { value, options: [{ value, label }], onChange }. */
    setMode({ value, options, onChange }) {
      modeWrap.textContent = '';
      modeWrap.hidden = false;
      modeWrap.appendChild(h('span', null, 'Loading'));
      const sel = modeWrap.appendChild(h('select', 'form-select form-select-sm'));
      for (const o of options) {
        const opt = sel.appendChild(h('option', null, o.label));
        opt.value = o.value;
        if (o.value === value) opt.selected = true;
      }
      sel.addEventListener('change', () => onChange(sel.value));
    },
    setNote(text) {
      note.hidden = !text;
      note.textContent = text || '';
    },
    /** A Play now button (Load everything first); null hides it. */
    onPlayNow(fn) {
      playNow.hidden = !fn;
      playNow.onclick = fn ? () => { playNow.disabled = true; fn(); } : null;
    },
    /** Fade out and remove the overlay. */
    close() {
      stop();
      clearInterval(tick);
      el.classList.add('is-leaving');
      return new Promise((resolve) => setTimeout(() => {
        el.hidden = true;
        el.classList.remove('is-leaving');
        resolve();
      }, FADE_MS));
    },
  };
}
