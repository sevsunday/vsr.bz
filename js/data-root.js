/* Where the browser reads data/ from (classic script; load before any script
 * that fetches data). js/data-root.mjs is the module twin; keep the rule in
 * step.
 *
 * vsr.bz serves data/ from Cloudflare R2 at https://data.vsr.bz/ once
 * LIVE_ON is true; everywhere else (localhost, file previews) data/ is read
 * from the checkout beside the pages. To test a local checkout against R2:
 * ?data=live, or localStorage vt.dataRoot = "live" (any other value is used
 * as the root itself; remove the key to go back).
 *
 *   window.VSR_DATA_ROOT  absolute URL ending in "/"
 *   window.vsrData(rel)   VSR_DATA_ROOT + rel ("processed/matches.json")
 */
(function () {
  'use strict';
  var LIVE = 'https://data.vsr.bz/';
  // false sends vsr.bz back to /data/ on Pages, which only works while
  // Pages still carries data/ (DEVELOPER_GUIDE §9.1).
  var LIVE_ON = true;
  var LIVE_HOSTS = { 'vsr.bz': 1, 'www.vsr.bz': 1 };

  var me = document.currentScript && document.currentScript.src;
  var siteRoot = me ? new URL('../', me).href : new URL('/', location.href).href;

  function pick() {
    var forced = null;
    try { forced = new URLSearchParams(location.search).get('data'); } catch (e) { /* old browser */ }
    if (!forced) { try { forced = localStorage.getItem('vt.dataRoot'); } catch (e) { /* private mode */ } }
    if (forced === 'live') return LIVE;
    if (forced === 'local') return siteRoot + 'data/';
    if (forced && /^https?:\/\//.test(forced)) return forced.replace(/\/?$/, '/');
    if (LIVE_ON && LIVE_HOSTS[location.hostname]) return LIVE;
    return siteRoot + 'data/';
  }

  var root = pick();
  window.VSR_DATA_ROOT = root;
  window.vsrData = function (rel) {
    return root + String(rel || '').replace(/^\.?\/+/, '').replace(/^data\//, '');
  };
})();
