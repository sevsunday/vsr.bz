#!/usr/bin/env node
/* Restyle safety net.
 *
 * Opens every page family in dark and light at 1440 and 390 wide, clicks every
 * menu, tab and dialog opener it can see, records console errors and saves
 * screenshots plus a text outline (headings, table columns, chart count) of
 * each state. Run it before a change for a baseline and after for a diff.
 *
 *   node scripts/restyle_check.mjs --label baseline
 *   node scripts/restyle_check.mjs --label a2 --only match,home
 *   node scripts/restyle_check.mjs --label a2 --diff baseline
 *
 * Options: --base http://127.0.0.1:8770  --modes dark,light  --widths 1440,390
 *          --only <family,...>  --jobs 4  --no-click  --diff <label>
 *
 * Output: _restyle/check/<label>/report.json, summary.txt and PNGs (PNGs are
 * not committed). Needs playwright-core in node_modules (git ignores it) and
 * an installed Chrome. Requests to other hosts are blocked, so live lobby
 * polls never reach the network and never count as errors.
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : true;
};
const BASE = String(arg('base', 'http://127.0.0.1:8770')).replace(/\/$/, '');
const LABEL = String(arg('label', 'run'));
const MODES = String(arg('modes', 'dark,light')).split(',');
const WIDTHS = String(arg('widths', '1440,390')).split(',').map(Number);
const ONLY = arg('only', null);
const JOBS = Number(arg('jobs', 3));
const CLICK = !arg('no-click', false);
const DIFF = arg('diff', null);
const OUT = path.join(ROOT, '_restyle', 'check', LABEL);

/* A fixed match (10 players, v4 economy and storyline, Sev played) and the
 * player the "For you" surfaces follow in the check. */
const MATCH = '2026-11-18T05-20-02';
const WHO = { status: 'set', steam64: '76561199653748651', name: 'Sev', slug: 'sev' };

/* Every page family. `slow` pages build a 3D scene and get a longer settle. */
const PAGES = [
  ['home', '/'],
  ['home-first-visit', '/', { who: 'ask', noClick: true }],
  ['home-you', '/', { who: 'set', noClick: true }],
  ['matches', '/matches/'],
  ['match', `/matches/?match=${MATCH}`, { who: 'set' }],
  ['match-latest', '/matches/?match=latest', { noClick: true }],
  ['players', '/player/'],
  ['player', '/player/sev/'],
  ['player-compare', '/player/?compare=sev,domakus'],
  ['elo', '/elo/'],
  ['meta', '/meta/'],
  ['maps', '/map/'],
  ['map', '/map/vsrplaza/', { slow: true }],
  ['odf', '/odf/'],
  ['odf-one', '/odf/?odf=ivtank_vsr'],
  ['odf-compare', '/odf/?compare=ivtank_vsr,fvtank_vsr'],
  ['odf-guide', '/odf/guide/'],
  ['docs', '/docs/'],
  ['build', '/build/'],
  ['weapons', '/weapons/', { slow: true }],
  ['weapons-matrix', '/weapons/?tab=matrix'],
  ['models', '/models/'],
  ['model', '/models/?model=ivtank00', { slow: true }],
  ['lego', '/lego/'],
  ['lego-studio', '/lego/studio/', { slow: true }],
  ['tools', '/tools/'],
  ['explorer', '/explorer/', { slow: true }],
  ['gw', '/gw/'],
  ['raw', '/raw/'],
  ['youtube', '/youtube/'],
  ['time', '/time/'],
  ['discord', '/discord/'],
  ['join', '/join/'],
  ['record', '/record/'],
  ['beta', '/beta/'],
  ['ports', '/ports/'],
  ['f9', '/f9/'],
  ['wrapped', '/wrapped/2026/', { slow: true, noClick: true }],
  ['int-analysis', '/_analysis/'],
  ['int-axis', '/_axis-analysis/'],
  ['int-calibration', '/_map-analysis/calibration/'],
  ['int-render', '/_map-analysis/render/index.html', { slow: true }],
  ['int-cursor', '/_ui-cursor/'],
  ['int-elo-analysis', '/elo/analysis/'],
  ['int-restyle', '/_restyle/index.html'],
];

const TAB_SEL = '[data-bs-toggle="tab"],[data-bs-toggle="pill"],[role="tab"]';
const MENU_SEL = '[data-bs-toggle="dropdown"],[data-ink-menu]';
const OPEN_SEL = '[data-bs-toggle="modal"],[data-bs-toggle="offcanvas"],[data-ink-open]';

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'x';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* In the page: list visible elements for a selector, tagging each so it can be clicked by key. */
function listVisible(sel) {
  const out = [];
  let n = 0;
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (el.disabled || el.classList.contains('disabled') || el.getAttribute('aria-disabled') === 'true') continue;
    const key = el.id || el.getAttribute('data-bs-target') || el.getAttribute('href') || el.getAttribute('aria-controls')
      || el.getAttribute('data-ink-menu') || el.getAttribute('data-ink-open') || `${(el.textContent || '').trim().slice(0, 40)}#${n}`;
    el.setAttribute('data-rc-key', key);
    out.push({ key, text: (el.textContent || el.getAttribute('aria-label') || el.title || '').trim().replace(/\s+/g, ' ').slice(0, 60) });
    n++;
  }
  return out;
}

/* In the page: a text outline of what is on screen now. */
function outline() {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden'; };
  const txt = (el) => (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,.card-header,.card-title,.ink-plate-head')].filter(vis).map(txt).filter(Boolean);
  const tables = [...document.querySelectorAll('table')].filter(vis).map((t) => ({
    id: t.id || null,
    cols: [...t.querySelectorAll('thead th')].map(txt),
    rows: t.tBodies[0] ? t.tBodies[0].rows.length : 0,
  }));
  const charts = [...document.querySelectorAll('canvas, svg.ink-plot-svg, svg.ink-scope, svg.ink-dial, [data-ink-chart]')].filter(vis)
    .map((c) => c.id || c.getAttribute('data-ink-chart') || c.getAttribute('class') || c.tagName.toLowerCase());
  const controls = [...document.querySelectorAll('button, select, input, a.btn')].filter(vis).length;
  return { heads, tables, charts, controls, textLen: (document.body.innerText || '').length };
}

async function settle(page, slow) {
  await Promise.race([page.waitForLoadState('networkidle').catch(() => {}), sleep(slow ? 9000 : 5000)]);
  await sleep(slow ? 2500 : 900);
}

async function clickKey(page, key, notes) {
  const loc = page.locator(`[data-rc-key=${JSON.stringify(key)}]`).first();
  try {
    await loc.click({ timeout: 1500 });
    return true;
  } catch (e) {
    notes.push(`covered or unclickable: ${key}`);
    try { await loc.evaluate((el) => el.click()); return true; } catch (_) { return false; }
  }
}

async function runOne(browser, [name, url, opt = {}], mode, width) {
  const tag = `${name}/${mode}-${width}`;
  const dir = path.join(OUT, name);
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  // who: 'ask' leaves the first-visit Who-are-you prompt up, 'set' follows a player, default dismisses the prompt.
  await ctx.addInitScript(([m, who, rec]) => {
    try {
      localStorage.setItem('kb-mode', m);
      if (who === 'set') localStorage.setItem('vt.who.v1', JSON.stringify(rec));
      else if (who !== 'ask') sessionStorage.setItem('vt.who.sessionDismiss', '1');
    } catch (_) { /* closed */ }
  }, [mode, opt.who || '', WHO]);
  const res = { name, url, mode, width, errors: [], external: 0, notes: [], menus: [], tabs: [], dialogs: [], folds: [], states: {}, shots: 0 };
  const origin = new URL(BASE).origin;
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(origin) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    res.external++;
    return route.abort();
  });
  const page = await ctx.newPage();
  const local = (u) => !u || u.startsWith(origin);
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const loc = m.location() || {};
    const text = m.text();
    if (!local(loc.url)) return;
    if (/favicon\.ico/.test(loc.url || '') || /ERR_FAILED|ERR_BLOCKED|Failed to fetch|__proxy/.test(text)) return;
    res.errors.push(`console: ${text.slice(0, 300)}${loc.url ? ` @ ${loc.url.replace(origin, '')}:${loc.lineNumber}` : ''}`);
  });
  page.on('pageerror', (e) => res.errors.push(`pageerror: ${String(e.message).slice(0, 300)}`));
  page.on('response', (r) => {
    const u = r.url();
    if (r.status() >= 400 && local(u) && !/favicon\.ico/.test(u)) res.errors.push(`${r.status()} ${u.replace(origin, '')}`);
  });
  page.on('dialog', (d) => d.dismiss().catch(() => {}));

  const shot = async (label, full) => {
    try {
      await page.screenshot({ path: path.join(dir, `${mode}-${width}-${label}.png`), fullPage: !!full, timeout: 15000 });
      res.shots++;
    } catch (e) { res.notes.push(`screenshot failed: ${label}`); }
  };
  const state = async (label) => { try { res.states[label] = await page.evaluate(outline); } catch (_) { /* navigated */ } };

  try {
    await page.goto(BASE + url, { waitUntil: 'load', timeout: 45000 });
    await settle(page, opt.slow);
    res.finalUrl = page.url().replace(origin, '');
    res.title = await page.title();
    res.modeAttr = await page.evaluate(() => document.documentElement.getAttribute('data-mode'));
    await state('first');
    await shot('first', !opt.slow);

    if (CLICK && !opt.noClick) {
      // Menus. On a phone the bar is folded: open it first.
      const toggler = page.locator('.navbar-toggler:visible, .vt-navbar-toggler:visible, [data-ink-bar-toggle]:visible').first();
      if (await toggler.count()) { await toggler.click({ timeout: 1500 }).catch(() => {}); await sleep(700); await shot('nav-open'); }
      const menus = await page.evaluate(listVisible, MENU_SEL);
      for (const m of menus.slice(0, 20)) {
        if (!(await clickKey(page, m.key, res.notes))) continue;
        await sleep(200);
        const open = await page.evaluate(() => !!document.querySelector('.dropdown-menu.show, .ink-menu:not([hidden])'));
        res.menus.push({ text: m.text, key: m.key, opened: open });
        if (!open) res.notes.push(`menu did not open: ${m.text || m.key}`);
        await shot(`menu-${slug(m.text || m.key)}`);
        await page.keyboard.press('Escape').catch(() => {});
        await sleep(120);
      }
      if (await toggler.count()) { await toggler.click({ timeout: 1500 }).catch(() => {}); await sleep(250); }

      // Collapsible sections (not the bar's own fold).
      const folds = await page.evaluate(listVisible, '[data-bs-toggle="collapse"]:not(.navbar-toggler):not(.vt-navbar-toggler),[data-ink-collapse]');
      for (const f of folds.slice(0, 12)) {
        if (!(await clickKey(page, f.key, res.notes))) continue;
        await sleep(450);
        res.folds.push({ text: f.text, key: f.key });
      }
      if (folds.length) { await state('folds-open'); await shot('folds-open', !opt.slow); }

      // Tabs, including ones that appear inside a pane once it opens.
      const seen = new Set();
      for (let guard = 0; guard < 70; guard++) {
        const tabs = await page.evaluate(listVisible, TAB_SEL);
        const next = tabs.find((t) => !seen.has(t.key));
        if (!next) break;
        seen.add(next.key);
        const before = res.errors.length;
        if (!(await clickKey(page, next.key, res.notes))) continue;
        await sleep(opt.slow ? 1500 : 900);
        const label = `tab-${slug(next.key.replace(/^#/, ''))}`;
        res.tabs.push({ text: next.text, key: next.key, newErrors: res.errors.length - before });
        await state(label);
        await shot(label, !opt.slow);
      }

      // Dialogs and side panels.
      const openers = await page.evaluate(listVisible, OPEN_SEL);
      const done = new Set();
      for (const o of openers) {
        if (done.has(o.key) || done.size >= 14) continue;
        done.add(o.key);
        if (!(await clickKey(page, o.key, res.notes))) continue;
        await sleep(500);
        const open = await page.evaluate(() => !!document.querySelector('.modal.show, .offcanvas.show, dialog[open]'));
        res.dialogs.push({ text: o.text, key: o.key, opened: open });
        if (!open) res.notes.push(`dialog did not open: ${o.text || o.key}`);
        await shot(`dialog-${slug(o.key.replace(/^#/, ''))}`);
        await page.keyboard.press('Escape').catch(() => {});
        await sleep(450);
        await page.evaluate(() => {
          for (const d of document.querySelectorAll('dialog[open]')) d.close();
          const x = document.querySelector('.modal.show [data-bs-dismiss], .offcanvas.show [data-bs-dismiss]');
          if (x) x.click();
        }).catch(() => {});
        await sleep(350);
      }
    }
  } catch (e) {
    res.errors.push(`check: ${String(e.message).split('\n')[0].slice(0, 200)}`);
  }
  await ctx.close();
  process.stdout.write(`${res.errors.length ? 'ERR' : 'ok '} ${tag}  tabs ${res.tabs.length} menus ${res.menus.length} dialogs ${res.dialogs.length} shots ${res.shots}\n`);
  return res;
}

function summarize(results) {
  const lines = [];
  const pages = new Set(results.map((r) => r.name));
  const errs = results.reduce((n, r) => n + r.errors.length, 0);
  lines.push(`label ${LABEL}  base ${BASE}`);
  lines.push(`pages ${pages.size}  runs ${results.length}  screenshots ${results.reduce((n, r) => n + r.shots, 0)}  errors ${errs}`);
  lines.push('');
  for (const r of results) {
    if (!r.errors.length && !r.notes.length) continue;
    lines.push(`${r.name} ${r.mode} ${r.width}`);
    for (const e of [...new Set(r.errors)]) lines.push(`  ERROR ${e}`);
    for (const n of [...new Set(r.notes)]) lines.push(`  note  ${n}`);
  }
  return lines.join('\n') + '\n';
}

/* Compare two runs: what the old run showed that the new one does not. */
function diff(oldLabel) {
  const a = JSON.parse(fs.readFileSync(path.join(ROOT, '_restyle', 'check', oldLabel, 'report.json'), 'utf8'));
  const b = JSON.parse(fs.readFileSync(path.join(OUT, 'report.json'), 'utf8'));
  const key = (r) => `${r.name}|${r.mode}|${r.width}`;
  const bm = new Map(b.results.map((r) => [key(r), r]));
  const lines = [`diff ${oldLabel} -> ${LABEL}`, ''];
  let lost = 0;
  for (const ra of a.results) {
    const rb = bm.get(key(ra));
    if (!rb) continue;
    const out = [];
    const newErr = [...new Set(rb.errors)].filter((e) => !ra.errors.includes(e));
    for (const e of newErr) out.push(`  NEW ERROR ${e}`);
    const tabsB = new Set(rb.tabs.map((t) => t.key));
    for (const t of ra.tabs) if (!tabsB.has(t.key)) out.push(`  LOST TAB ${t.text || t.key}`);
    const menusB = new Set(rb.menus.map((t) => t.text));
    for (const t of ra.menus) if (!menusB.has(t.text)) out.push(`  LOST MENU ${t.text || t.key}`);
    const dB = new Set(rb.dialogs.map((t) => t.key));
    for (const t of ra.dialogs) if (!dB.has(t.key)) out.push(`  LOST DIALOG ${t.text || t.key}`);
    for (const label of Object.keys(ra.states)) {
      const sa = ra.states[label]; const sb = rb.states[label];
      if (!sb) { out.push(`  LOST STATE ${label}`); continue; }
      const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const hb = new Set(sb.heads.map(norm));
      for (const hd of new Set(sa.heads)) if (!hb.has(norm(hd))) out.push(`  ${label}: heading gone: ${hd}`);
      const colsB = new Set(sb.tables.flatMap((t) => t.cols.map(norm)));
      for (const c of new Set(sa.tables.flatMap((t) => t.cols))) if (c && !colsB.has(norm(c))) out.push(`  ${label}: column gone: ${c}`);
      if (sb.tables.length < sa.tables.length) out.push(`  ${label}: tables ${sa.tables.length} -> ${sb.tables.length}`);
      if (sb.charts.length < sa.charts.length) out.push(`  ${label}: charts ${sa.charts.length} -> ${sb.charts.length}`);
      if (sb.controls < sa.controls * 0.9) out.push(`  ${label}: controls ${sa.controls} -> ${sb.controls}`);
    }
    if (out.length) { lost += out.length; lines.push(`${ra.name} ${ra.mode} ${ra.width}`, ...out); }
  }
  lines.push('', `${lost} difference${lost === 1 ? '' : 's'} to review`);
  const text = lines.join('\n') + '\n';
  fs.writeFileSync(path.join(OUT, `diff-vs-${oldLabel}.txt`), text);
  process.stdout.write(text);
}

async function main() {
  if (DIFF && fs.existsSync(path.join(OUT, 'report.json')) && arg('diff-only', false)) return diff(String(DIFF));
  const only = ONLY ? new Set(String(ONLY).split(',')) : null;
  const jobs = [];
  for (const p of PAGES) {
    if (only && !only.has(p[0])) continue;
    for (const m of MODES) for (const w of WIDTHS) jobs.push([p, m, w]);
  }
  fs.mkdirSync(OUT, { recursive: true });
  // A stopped run leaves partial.json; set it aside before this run overwrites it.
  const left = path.join(OUT, 'partial.json');
  const PRIOR = fs.existsSync(left) && !fs.existsSync(path.join(OUT, 'report.json')) ? path.join(OUT, 'partial.prev.json') : null;
  if (PRIOR) fs.copyFileSync(left, PRIOR);
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.max(1, JOBS) }, async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      let r = await runOne(browser, ...j);
      // The static server sometimes refuses a connection under load. That is the server, not the page: try once more.
      if (r.errors.some((e) => /CONNECTION_REFUSED|ERR_EMPTY_RESPONSE|ERR_CONNECTION_RESET/.test(e))) { await sleep(1500); r = await runOne(browser, ...j); }
      results.push(r);
      // Keep what is done so far, so a stopped run can be finished with --only.
      fs.writeFileSync(path.join(OUT, 'partial.json'), JSON.stringify({ results }));
    }
  }));
  await browser.close();
  const order = new Map(PAGES.map((p, i) => [p[0], i]));
  results.sort((x, y) => order.get(x.name) - order.get(y.name) || x.mode.localeCompare(y.mode) || y.width - x.width);
  // A partial run (--only) merges into the label's existing report.
  const file = path.join(OUT, 'report.json');
  let merged = results;
  const partial = path.join(OUT, 'partial.json');
  const prior = fs.existsSync(file) ? file : (only && PRIOR ? PRIOR : null);
  if (only && prior) {
    const prev = JSON.parse(fs.readFileSync(prior, 'utf8')).results.filter((r) => !only.has(r.name));
    merged = [...prev, ...results].sort((x, y) => order.get(x.name) - order.get(y.name) || x.mode.localeCompare(y.mode) || y.width - x.width);
  }
  for (const f of [partial, path.join(OUT, 'partial.prev.json')]) if (fs.existsSync(f)) fs.rmSync(f);
  fs.writeFileSync(file, JSON.stringify({ label: LABEL, base: BASE, at: new Date().toISOString(), results: merged }, null, 1));
  const sum = summarize(merged);
  fs.writeFileSync(path.join(OUT, 'summary.txt'), sum);
  process.stdout.write('\n' + sum);
  if (DIFF) diff(String(DIFF));
}

main().catch((e) => { console.error(e); process.exit(1); });
