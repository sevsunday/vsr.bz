/**
 * Theme boot: runs synchronously in <head>, before any stylesheet, so a saved
 * theme/mode is on <html> before first paint (no flash of the default theme).
 * Mirrors theme.js's storage contract: kb-theme / kb-mode in localStorage, and a
 * newer `vsr_theme=<id>.<mode>.<ms>` cookie (shared with upload.vsr.bz) wins.
 * theme.js still validates/migrates the id and builds the menus later.
 */
(function () {
    try {
        var root = document.documentElement;
        var c = document.cookie.match(/(?:^|; )vsr_theme=([a-z0-9-]{1,40})\.(light|dark)\.(\d+)/);
        var at = parseInt(localStorage.getItem('vsr-theme-at'), 10) || 0;
        if (c && parseInt(c[3], 10) > at) {
            localStorage.setItem('kb-theme', c[1]);
            localStorage.setItem('kb-mode', c[2]);
            localStorage.setItem('vsr-theme-at', c[3]);
        }
        var theme = localStorage.getItem('kb-theme');
        var mode = localStorage.getItem('kb-mode');
        if (theme && /^[a-z0-9-]{1,40}$/.test(theme)) root.dataset.theme = theme;
        if (mode === 'light' || mode === 'dark') root.dataset.mode = mode;
    } catch (e) { /* storage blocked: keep the markup default */ }
})();
