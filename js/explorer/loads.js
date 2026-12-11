/* What the Explorer is downloading, for the boot loading screen and the
 * progress chip.
 *
 * - Every same-origin fetch() (JSON, audio, and the GLBs: three's
 *   FileLoader and the replay model cache both use fetch) becomes an item.
 *   Its body is counted as it streams in. Content-Length is the total only
 *   when the response is not content-encoded (a gzip length counts
 *   compressed bytes; the stream yields decompressed ones).
 * - Images loaded through three's TextureLoader (an <img>, not fetch)
 *   report to THREE.DefaultLoadingManager and become items without bytes.
 * - Jobs are named pieces of work ("Start base: Recycler"). The chip lists
 *   them; files are listed globally, not filed per job.
 *
 * Installed on import, before any other Explorer module fetches.
 */
import * as THREE from 'three';
import { DATA_ROOT } from '../data-root.mjs';

const DATA_ORIGIN = new URL(DATA_ROOT).origin;
/** A URL as "/data/…" when it is under the data root, else its path. */
function pathOf(abs) {
  return abs.href.startsWith(DATA_ROOT) ? '/data/' + abs.href.slice(DATA_ROOT.length) : abs.pathname + abs.search;
}

const NOTIFY_MS = 120;
// A body nobody reads stops after one chunk (stream backpressure) and would
// stay "open" for good. One that has not moved for this long is dropped
// from the open list (state 'idle'); bytes still count if it resumes.
const IDLE_MS = 15000;

const LABELS = [
  [/\/odf\.min\.json/, 'ODF database'],
  [/\/models\/index\.json/, 'model index'],
  [/\/fx\/index\.json/, 'effects index'],
  [/\/_manifest\.json/, 'map manifest'],
  [/\/tiles\/_manifest\.json/, 'terrain tile manifest'],
  [/\.props\.json/, 'map props'],
  [/\.sky\.json/, 'map sky'],
  [/\/ui\/explorer\/index\.json/, 'HUD art index'],
  [/\/ui\/explorer\/palette\.json/, 'HUD palette'],
  [/\/geometry\/([^/?]+)\.glb/, (m) => 'model ' + m[1]],
  [/\/audio\/([^/?]+)\.wav/, (m) => 'sound ' + m[1]],
  // One material has up to four maps (perf, emissive, normal, specular).
  [/\/textures\/(?:(emissive|normal|specular)\/)?(?:[^?]*\/)?([^/?]+)\.(?:png|jpe?g|dds)/, (m) => (m[1] ? m[1] + ' map ' : 'texture ') + m[2]],
  [/\/tiles\/([^/?]+)\.(?:png|jpe?g|ktx2|dds)/, (m) => 'terrain tile ' + m[1]],
  [/\.glb(\?|$)/, null],
];

/** A readable name for a URL. */
export function labelOf(url) {
  const s = String(url || '');
  for (const [re, name] of LABELS) {
    const m = s.match(re);
    if (!m) continue;
    if (typeof name === 'function') return name(m);
    if (name) return name;
    break;
  }
  const file = s.split('?')[0].split('/').pop() || s;
  return decodeURIComponent(file);
}

function createLoads() {
  const items = new Map();     // id -> item
  const jobs = new Map();      // id -> job
  const listeners = new Set();
  let seq = 0;
  let bytes = 0;
  let finished = 0;
  let errors = 0;
  let openFetches = 0;
  let busySince = 0;
  let busyMs = 0;
  let timer = 0;
  const log = [];               // finished items, newest first

  function notify() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      const snap = snapshot();
      listeners.forEach((fn) => { try { fn(snap); } catch (err) { console.error(err); } });
    }, NOTIFY_MS);
  }

  function start(url, kind) {
    const it = {
      id: ++seq, url, label: labelOf(url), kind, loaded: 0, total: 0,
      started: performance.now(), ended: 0, state: 'open', moved: performance.now(),
    };
    items.set(it.id, it);
    if (kind === 'fetch') {
      if (openFetches++ === 0) busySince = performance.now();
    }
    notify();
    return it;
  }

  function end(it, state) {
    if (it.state !== 'open') return;
    it.state = state || 'done';
    it.ended = performance.now();
    items.delete(it.id);
    if (it.kind === 'fetch' && --openFetches === 0) busyMs += performance.now() - busySince;
    if (it.state === 'error') errors++;
    else finished++;
    log.unshift(it);
    if (log.length > 60) log.length = 60;
    notify();
  }

  // ---- fetch ------------------------------------------------------------------------
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function trackedFetch(input, init) {
    let raw = '';
    if (typeof input === 'string') raw = input;
    else if (input instanceof URL) raw = input.href;
    else if (input && input.url) raw = input.url;
    let abs = null;
    try { abs = new URL(raw, location.href); } catch { abs = null; }
    // This origin and the data root's (data.vsr.bz) only; blob: and data:
    // URLs are already-downloaded bytes.
    const ours = abs && (abs.origin === location.origin || abs.origin === DATA_ORIGIN);
    if (!ours || abs.protocol === 'blob:' || abs.protocol === 'data:') {
      return nativeFetch(input, init);
    }
    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    if (method !== 'GET') return nativeFetch(input, init);
    const it = start(pathOf(abs), 'fetch');
    return nativeFetch(input, init).then((res) => {
      it.moved = performance.now();
      it.headers = true;
      const enc = res.headers.get('content-encoding');
      const len = Number(res.headers.get('content-length'));
      it.total = !enc && len > 0 ? len : 0;
      // A missing optional file (a 404 the caller expects) is not an error.
      if (!res.ok || !res.body) {
        end(it, res.ok ? 'done' : 'missing');
        return res;
      }
      const counter = new TransformStream({
        transform(chunk, ctl) {
          it.loaded += chunk.byteLength;
          it.moved = performance.now();
          bytes += chunk.byteLength;
          notify();
          ctl.enqueue(chunk);
        },
        flush() { end(it, 'done'); },
      });
      const out = new Response(res.body.pipeThrough(counter), {
        status: res.status, statusText: res.statusText, headers: res.headers,
      });
      try { Object.defineProperty(out, 'url', { value: res.url }); } catch { /* read-only */ }
      return out;
    }, (err) => {
      end(it, 'error');
      throw err;
    });
  };

  setInterval(() => {
    const now = performance.now();
    for (const it of [...items.values()]) {
      // Only after the headers: a request the browser queues (6 per host)
      // can wait far longer than this for its turn on a slow link.
      if (it.kind === 'fetch' && it.headers && now - it.moved > IDLE_MS) end(it, 'idle');
    }
  }, 1000);

  // ---- three's loading manager (images) --------------------------------------------
  const mgr = THREE.DefaultLoadingManager;
  const imageItems = new Map();   // url -> [items]
  const IMAGE_RE = /\.(png|jpe?g|webp|gif)(\?|$)/i;
  const prevStart = mgr.itemStart.bind(mgr);
  const prevEnd = mgr.itemEnd.bind(mgr);
  const prevError = mgr.itemError.bind(mgr);
  mgr.itemStart = function itemStart(url) {
    prevStart(url);
    const s = String(url || '');
    if (!IMAGE_RE.test(s) || /^(blob|data):/.test(s)) return;
    const list = imageItems.get(s) || [];
    list.push(start(s, 'image'));
    imageItems.set(s, list);
  };
  const finishImage = (url, state) => {
    const list = imageItems.get(String(url || ''));
    const it = list && list.shift();
    if (list && !list.length) imageItems.delete(String(url || ''));
    if (it) end(it, state);
  };
  mgr.itemEnd = function itemEnd(url) { prevEnd(url); finishImage(url, 'done'); };
  mgr.itemError = function itemError(url) { prevError(url); finishImage(url, 'missing'); };

  // ---- jobs -------------------------------------------------------------------------
  /** Open a named job. `opts.background` marks preload work. */
  function begin(label, opts) {
    const job = {
      id: ++seq, label, detail: '', started: performance.now(), ended: 0,
      state: 'open', background: !!(opts && opts.background), error: '',
      setDetail(text) { job.detail = text || ''; notify(); },
      end(err) {
        if (job.state !== 'open') return;
        job.state = err ? 'error' : 'done';
        job.error = err ? String(err && err.message || err) : '';
        job.ended = performance.now();
        notify();
        // Kept briefly so the chip can show "done" / the error.
        setTimeout(() => { jobs.delete(job.id); notify(); }, err ? 4000 : 1000);
      },
    };
    jobs.set(job.id, job);
    notify();
    return job;
  }

  /** Run `work` (a promise or a function returning one) as a named job. */
  function job(label, work, opts) {
    const j = begin(label, opts);
    let p;
    try { p = Promise.resolve(typeof work === 'function' ? work(j) : work); }
    catch (err) { p = Promise.reject(err); }
    return p.then((v) => { j.end(); return v; }, (err) => { j.end(err); throw err; });
  }

  /** Received bytes per second of fetch-busy time (0 until 0.5 s of it). */
  function rate() {
    const busy = busyMs + (openFetches ? performance.now() - busySince : 0);
    return busy > 500 ? bytes / (busy / 1000) : 0;
  }

  function snapshot() {
    const open = [...items.values()].sort((a, b) => a.started - b.started);
    return {
      open,
      jobs: [...jobs.values()],
      bytes,
      finished,
      errors,
      rate: rate(),
      log: log.slice(0, 30),
    };
  }

  return {
    begin,
    job,
    rate,
    snapshot,
    get openCount() { return items.size; },
    get bytes() { return bytes; },
    subscribe(fn) {
      listeners.add(fn);
      fn(snapshot());
      return () => listeners.delete(fn);
    },
  };
}

export const loads = createLoads();

/** "1.2 MB", "340 KB". */
export function formatBytes(n) {
  if (!(n > 0)) return '0 KB';
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + ' MB';
  return Math.max(1, Math.round(n / 1e3)) + ' KB';
}
