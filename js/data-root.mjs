/* Where modules read data/ from. Uses window.VSR_DATA_ROOT when the page
 * loaded js/data-root.js; otherwise applies the same rule from this file's
 * own URL, so a module works on a page without the classic tag. */
const LIVE = 'https://data.vsr.bz/';
// Keep in step with LIVE_ON in js/data-root.js.
const LIVE_ON = false;
const LIVE_HOSTS = new Set(['vsr.bz', 'www.vsr.bz']);
const siteRoot = new URL('../', import.meta.url).href;

function pick() {
  let forced = null;
  try { forced = new URLSearchParams(location.search).get('data'); } catch (e) { /* no location */ }
  if (!forced) { try { forced = localStorage.getItem('vt.dataRoot'); } catch (e) { /* private mode */ } }
  if (forced === 'live') return LIVE;
  if (forced === 'local') return siteRoot + 'data/';
  if (forced && /^https?:\/\//.test(forced)) return forced.replace(/\/?$/, '/');
  if (LIVE_ON && LIVE_HOSTS.has(location.hostname)) return LIVE;
  return siteRoot + 'data/';
}

/** Absolute URL of data/, ending in "/". */
export const DATA_ROOT = globalThis.VSR_DATA_ROOT || pick();

/** DATA_ROOT + rel; a leading "data/" or "./" in rel is dropped. */
export function dataUrl(rel) {
  return DATA_ROOT + String(rel || '').replace(/^\.?\/+/, '').replace(/^data\//, '');
}

/** True when data/ is served from another origin than the page. */
export const DATA_CROSS_ORIGIN = new URL(DATA_ROOT).origin !== location.origin;
