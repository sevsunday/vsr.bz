/* Preloading the models the player's team can reach from its Recycler:
 * the deploy building, every build list (recycler, factory, armory,
 * constructor), each scavenger's extractor and each upgrade. It is the
 * closure over deployName / deployClass / buildItemN / upgradeName in the
 * ODF DB, a few MB of GLBs per faction (ISDF 3.4, Scion 5.8, Hadean 10.1).
 *
 * Modes (localStorage vt.xp.preload; renderer choices):
 * - sooner (default): the boot waits for the essentials only; the tree
 *   loads in the background.
 * - all: the boot screen also waits for the tree (Play now skips it).
 * - saver: no background preload; models load when first needed.
 *
 * At most CONCURRENCY models download at a time, and none starts while an
 * on-demand job (Start base, a quick-add) is open, so the player's own
 * request never queues behind the preload.
 */
const KEY = 'vt.xp.preload';
const CONCURRENCY = 2;
const YIELD_MS = 250;

export const PRELOAD_MODES = [
  { value: 'sooner', label: 'Play sooner, load the rest in the background' },
  { value: 'all', label: 'Load everything first' },
  { value: 'saver', label: 'Data saver: load models when needed' },
];

export function readPreloadMode() {
  let v = '';
  try { v = localStorage.getItem(KEY) || ''; } catch { v = ''; }
  return PRELOAD_MODES.some((m) => m.value === v) ? v : 'sooner';
}

export function hasSavedPreloadMode() {
  try { return !!localStorage.getItem(KEY); } catch { return false; }
}

export function writePreloadMode(v) {
  try { localStorage.setItem(KEY, v); } catch { /* private mode */ }
}

const REF_RE = /^(builditem\d+|deployname|deployclass|upgradename)$/i;

/** ODF names (no .odf) reachable from `root`, breadth first, so the
 * nearest steps (the Recycler's building, then its build list) come first. */
export function factionTree(db, odfEntry, root) {
  const seen = new Set();
  const out = [];
  let level = [String(root || '').toLowerCase().replace(/\.odf$/, '')];
  while (level.length) {
    const next = [];
    for (const name of level) {
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const found = odfEntry(db, name);
      if (!found) continue;
      out.push(name);
      for (const sec of Object.values(found.data || {})) {
        if (!sec || typeof sec !== 'object') continue;
        for (const [k, v] of Object.entries(sec)) {
          if (!REF_RE.test(k) || typeof v !== 'string') continue;
          const ref = v.trim().replace(/"/g, '').toLowerCase().replace(/\.odf$/, '');
          if (ref && ref !== 'null' && !seen.has(ref)) next.push(ref);
        }
      }
    }
    level = next;
  }
  return out;
}

/**
 * `models`: [{ odf, entry }] in priority order (one per model stem).
 * `fetchModel(entry)` downloads one. `busy()` is true while an on-demand
 * job is open. `job` is a loads.js job for the chip's progress line.
 */
export function createPreloader({ models, fetchModel, busy, job }) {
  const queue = models.slice();
  const total = queue.length;
  let done = 0;
  let running = 0;
  let stopped = false;
  let resolveAll;
  const finished = new Promise((r) => { resolveAll = r; });

  function report() {
    if (job) job.setDetail(`${done} / ${total} models`);
    if (done >= total) {
      if (job) job.end();
      resolveAll();
    }
  }

  function pump() {
    if (stopped) return;
    while (running < CONCURRENCY && queue.length) {
      if (busy()) {
        setTimeout(pump, YIELD_MS);
        return;
      }
      const item = queue.shift();
      running++;
      Promise.resolve(fetchModel(item.entry)).catch(() => null).then(() => {
        running--;
        done++;
        report();
        pump();
      });
    }
  }

  report();
  return {
    total,
    get done() { return done; },
    /** Resolves once every model has been fetched (or failed). */
    finished,
    start() { pump(); return finished; },
    stop() { stopped = true; },
  };
}
