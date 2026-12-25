/**
 * Mode boot: runs synchronously in <head>, before any stylesheet, so a saved
 * mode is on <html> before first paint (no flash of the wrong page colour).
 * Mirrors theme.js's storage contract: kb-mode in localStorage, and a newer
 * `vsr_theme=<id>.<mode>.<ms>` cookie (shared with upload.vsr.bz) wins. Only
 * the mode is read; the id is a leftover of the old themes.
 */
(function () {
    try {
        var root = document.documentElement;
        var c = document.cookie.match(/(?:^|; )vsr_theme=([a-z0-9-]{1,40})\.(light|dark)\.(\d+)/);
        var at = parseInt(localStorage.getItem('vsr-theme-at'), 10) || 0;
        if (c && parseInt(c[3], 10) > at) {
            localStorage.setItem('kb-mode', c[2]);
            localStorage.setItem('vsr-theme-at', c[3]);
        }
        var mode = localStorage.getItem('kb-mode');
        root.dataset.theme = 'default';
        if (mode === 'light' || mode === 'dark') root.dataset.mode = mode;
    } catch (e) { /* storage blocked: keep the markup default */ }
})();
