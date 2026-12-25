/**
 * Mode system: dark or light, nothing else.
 *
 * The 44 themes are gone. The site wears one set of inks (css/ink.css) in two
 * modes, set by data-mode on <html> and saved under localStorage "kb-mode"
 * (the key the old theme system used, so a visitor's choice carries over).
 * js/theme-boot.js applies the saved mode before first paint; this file wires
 * the toggle buttons ([data-mode-toggle]) and tells charts and canvases when
 * the mode changes.
 *
 * Kept from the old theme system because other scripts call them:
 * window.KBTheme, kbThemeColor, kbThemeAlpha, kbGridColor, kbResolveColor and
 * the "kb:themechange" event. "ink:modechange" fires alongside it.
 */

// Shared with upload.vsr.bz: browser storage is per address, so the last
// choice also lives in a vsr.bz cookie, `vsr_theme=<id>.<mode>.<epoch ms>`.
// The id is always "default" now; only the mode carries meaning.
const SHARED_THEME_COOKIE = 'vsr_theme';
const SHARED_THEME_STAMP = 'vsr-theme-at';
const THEME_ID = 'default';

function readSharedTheme() {
    const pair = document.cookie.split('; ').find(c => c.startsWith(SHARED_THEME_COOKIE + '='));
    if (!pair) return null;
    const [theme, mode, ts] = pair.slice(SHARED_THEME_COOKIE.length + 1).split('.');
    if (!/^[a-z0-9-]{1,40}$/.test(theme || '') || (mode !== 'light' && mode !== 'dark')) return null;
    const at = parseInt(ts, 10);
    return isFinite(at) ? { mode, at } : null;
}

function adoptSharedTheme() {
    const shared = readSharedTheme();
    try {
        if (shared && shared.at > (parseInt(localStorage.getItem(SHARED_THEME_STAMP), 10) || 0)) {
            localStorage.setItem('kb-mode', shared.mode);
            localStorage.setItem(SHARED_THEME_STAMP, String(shared.at));
        }
    } catch (e) { /* localStorage not available */ }
}

function shareTheme() {
    const mode = document.documentElement.dataset.mode;
    if (mode !== 'light' && mode !== 'dark') return;
    const at = Date.now();
    const onVsr = location.hostname === 'vsr.bz' || location.hostname.endsWith('.vsr.bz');
    document.cookie = `${SHARED_THEME_COOKIE}=${THEME_ID}.${mode}.${at}; Path=/; Max-Age=31536000; SameSite=Lax` +
        (location.protocol === 'https:' ? '; Secure' : '') + (onVsr ? '; Domain=vsr.bz' : '');
    try { localStorage.setItem(SHARED_THEME_STAMP, String(at)); } catch (e) { /* localStorage not available */ }
}

/**
 * Tell mode-aware visuals (charts, Three.js scenes, canvases) to re-read their
 * colours. Listen with: document.addEventListener('kb:themechange', fn).
 * Fired once per task at most, after the new attribute is in place.
 */
let themeChangeQueued = false;
function announceThemeChange() {
    if (themeChangeQueued) return;
    themeChangeQueued = true;
    // Microtask, not rAF: rAF stalls in hidden tabs.
    queueMicrotask(() => {
        themeChangeQueued = false;
        const detail = { theme: THEME_ID, mode: document.documentElement.dataset.mode || 'dark' };
        document.dispatchEvent(new CustomEvent('kb:themechange', { detail }));
        document.dispatchEvent(new CustomEvent('ink:modechange', { detail }));
    });
}

/** Set the mode: 'light' or 'dark'. */
function setMode(mode) {
    if (mode !== 'light' && mode !== 'dark') return;
    document.documentElement.dataset.mode = mode;
    try { localStorage.setItem('kb-mode', mode); } catch (e) { /* localStorage not available */ }
    shareTheme();
    updateModeIndicator();
    announceThemeChange();
}

function toggleMode() {
    setMode((document.documentElement.dataset.mode || 'dark') === 'dark' ? 'light' : 'dark');
}

/** The toggle shows where a press takes you: a sun in dark mode, a moon in light. */
function updateModeIndicator() {
    const mode = document.documentElement.dataset.mode || 'dark';
    const icon = mode === 'dark' ? 'bi-sun-fill' : 'bi-moon-fill';
    const title = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    document.querySelectorAll('[data-mode-toggle]').forEach(btn => {
        const iconEl = btn.tagName === 'I' ? btn : btn.querySelector('i');
        if (iconEl) {
            iconEl.className = iconEl.className.replace(/bi-\S+/g, '').trim();
            iconEl.classList.add('bi', icon);
        }
        btn.setAttribute('title', title);
        btn.setAttribute('aria-label', title);
        btn.setAttribute('aria-pressed', String(mode === 'light'));
    });
}

function setupModeToggles() {
    document.querySelectorAll('[data-mode-toggle]').forEach(btn => {
        if (btn.dataset.modeToggleInit) return;
        btn.dataset.modeToggleInit = 'true';
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            toggleMode();
        });
    });
    updateModeIndicator();
}

function initThemeSystem() {
    // A newer choice made on upload.vsr.bz wins.
    adoptSharedTheme();
    document.documentElement.dataset.theme = THEME_ID;
    try {
        // The theme a visitor once picked no longer exists; forget it.
        localStorage.removeItem('kb-theme');
        const savedMode = localStorage.getItem('kb-mode');
        if (savedMode === 'light' || savedMode === 'dark') document.documentElement.dataset.mode = savedMode;
    } catch (e) { /* localStorage not available */ }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupModeToggles);
    else setupModeToggles();
}

/**
 * Resolve any CSS colour (oklch(), color-mix(), var(), hex, named) to a
 * canvas-safe "#rrggbb" (or "rgba(...)" when translucent). Theme tokens are
 * declared in oklch/color-mix, so code that appends hex alpha ("+ 'cc'") or
 * parses hex must go through this. Results are cached per theme+mode.
 */
const colorCache = new Map();
let colorProbe = null;
let colorCtx = null;
function resolveColor(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
    const key = (document.documentElement.dataset.theme || '') + '|' + (document.documentElement.dataset.mode || '') + '|' + raw;
    if (colorCache.has(key)) return colorCache.get(key);
    let out = raw;
    try {
        if (!colorProbe) {
            colorProbe = document.createElement('span');
            // No transition: site-wide colour transitions would make the computed value mid-animation.
            colorProbe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;transition:none!important;animation:none!important';
            colorCtx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        }
        if (!colorProbe.isConnected) (document.body || document.documentElement).appendChild(colorProbe);
        // !important: site rules may force span colours (inline beats them).
        colorProbe.style.removeProperty('color');
        colorProbe.style.setProperty('color', raw, 'important');
        if (colorProbe.style.getPropertyValue('color')) {
            const computed = getComputedStyle(colorProbe).color;
            colorCtx.clearRect(0, 0, 1, 1);
            colorCtx.fillStyle = '#000';
            colorCtx.fillStyle = computed;
            colorCtx.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = colorCtx.getImageData(0, 0, 1, 1).data;
            const hex = '#' + [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('');
            out = a >= 255 ? hex : `rgba(${r}, ${g}, ${b}, ${+(a / 255).toFixed(3)})`;
        }
    } catch (e) { /* leave the raw value */ }
    if (colorCache.size > 2000) colorCache.clear();
    colorCache.set(key, out);
    return out;
}

/** Read a --kb-* / --vt-* token as a canvas-safe colour (see resolveColor). */
function themeColor(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v ? resolveColor(v) : (fallback || '');
}

/** "#rrggbb" + alpha 0..1 -> "rgba(...)"; works on any resolvable colour. */
function themeAlpha(color, a) {
    const c = resolveColor(color);
    const m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) {
        const n = parseInt(m[1], 16);
        return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
    }
    const r = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
    return r ? `rgba(${r[1]}, ${r[2]}, ${r[3]}, ${a})` : c;
}

/*
 * Live chart recolour. Chart.js bakes colours into options/datasets at build
 * time, so on kb:themechange every live chart has each colour that came from
 * a theme token (exact, "#rrggbbaa" or "rgba(r,g,b,a)" forms) swapped for the
 * same token's new value, keeping its alpha. Scriptable colours re-run on
 * update. Pages that rebuild their charts themselves still can.
 */
const PALETTE_TOKENS = [
    '--kb-primary', '--kb-accent', '--kb-info', '--kb-success', '--kb-warning', '--kb-danger',
    '--kb-text-primary', '--kb-text-secondary', '--kb-text-muted', '--kb-text-link',
    '--kb-text-accent', '--kb-text-info',
    '--kb-bg-body', '--kb-bg-card', '--kb-bg-popover', '--kb-bg-subtle', '--kb-bg-muted',
    '--kb-border-default', '--kb-border-subtle', '--kb-border-strong',
    '--kb-primary-fg', '--kb-accent-fg', '--kb-info-fg', '--kb-danger-fg',
];
let lastPalette = null;
function readPalette() {
    const out = {};
    PALETTE_TOKENS.forEach(t => {
        const c = themeColor(t);
        if (/^#[0-9a-f]{6}$/.test(c)) out[t] = c;
    });
    return out;
}
function hexRgb(h) {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function recolorValue(v, map) {
    if (typeof v !== 'string') return v;
    const s = v.trim().toLowerCase();
    let m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
    if (m) {
        const to = map.hex['#' + m[1]];
        return to ? to + (m[2] || '') : v;
    }
    m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(s);
    if (m) {
        const to = map.rgb[`${m[1]},${m[2]},${m[3]}`];
        if (!to) return v;
        return m[4] != null ? `rgba(${to.join(', ')}, ${m[4]})` : `rgb(${to.join(', ')})`;
    }
    return v;
}
function recolorDeep(obj, map, seen) {
    if (!obj || typeof obj !== 'object' || seen.has(obj)) return;
    seen.add(obj);
    if (typeof HTMLElement !== 'undefined' && (obj instanceof HTMLElement || obj instanceof CanvasRenderingContext2D)) return;
    const keys = Array.isArray(obj) ? obj.keys() : Object.keys(obj);
    for (const k of keys) {
        if (k === 'data' && !Array.isArray(obj) && Array.isArray(obj[k]) && typeof obj[k][0] !== 'object') continue;
        let val;
        try { val = obj[k]; } catch (e) { continue; }
        if (typeof val === 'string') {
            const nv = recolorValue(val, map);
            if (nv !== val) { try { obj[k] = nv; } catch (e) { /* read-only */ } }
        } else if (val && typeof val === 'object' && !(val instanceof Date)) {
            recolorDeep(val, map, seen);
        }
    }
}
function recolorCharts() {
    const next = readPalette();
    const prev = lastPalette;
    lastPalette = next;
    const Chart = window.Chart;
    if (!Chart || !prev) return;
    Chart.defaults.color = next['--kb-text-muted'] || Chart.defaults.color;
    Chart.defaults.borderColor = next['--kb-border-subtle'] || Chart.defaults.borderColor;
    const map = { hex: {}, rgb: {} };
    PALETTE_TOKENS.forEach(t => {
        const a = prev[t], b = next[t];
        if (!a || !b || a === b || map.hex[a]) return;
        map.hex[a] = b;
        map.rgb[hexRgb(a).join(',')] = hexRgb(b);
    });
    const instances = Chart.instances ? Object.values(Chart.instances) : [];
    instances.forEach(chart => {
        try {
            const seen = new WeakSet();
            recolorDeep(chart.config && chart.config._config ? chart.config._config.options : chart.options, map, seen);
            (chart.data && chart.data.datasets || []).forEach(ds => recolorDeep(ds, map, seen));
            chart.update('none');
        } catch (e) { /* a chart mid-destroy: skip */ }
    });
}
document.addEventListener('kb:themechange', recolorCharts);
// Baseline palette for the first switch (after the DOM exists for the probe).
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { if (!lastPalette) lastPalette = readPalette(); });
} else {
    lastPalette = readPalette();
}

/**
 * Chart.js grid/angle-line colour as a scriptable option: body text at a low
 * alpha, so lines read on dark and light themes and follow theme switches.
 */
function gridColor(a) {
    return () => themeAlpha(themeColor('--kb-text-primary', '#f0f0f5'), a);
}

window.kbResolveColor = resolveColor;
window.kbGridColor = gridColor;
window.kbThemeColor = themeColor;
window.kbThemeAlpha = themeAlpha;

// Initialize
initThemeSystem();

// Export for external use. setTheme and getThemes stay as harmless stand-ins
// for callers written against the old 44-theme API.
const ONE_THEME = { id: THEME_ID, name: 'Ink' };
window.KBTheme = {
    setTheme: () => {},
    setMode,
    toggleMode,
    getThemes: () => [ONE_THEME],
    getCurrentTheme: () => ONE_THEME,
    getCurrentMode: () => document.documentElement.dataset.mode || 'dark',
    color: themeColor,
    alpha: themeAlpha,
    resolveColor
};
