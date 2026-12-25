// Drives the chart interactions on the match dashboard and prints pass/fail:
// hover readout, wheel zoom, drag-box zoom, Shift+drag pan, reset, linked
// lanes, series on/off from the legend, click a point.
//
//   node scripts/restyle_charts.mjs [--base http://127.0.0.1:8770]
import { chromium } from 'playwright-core';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const base = arg('base', 'http://127.0.0.1:8770');
const MATCH = '2026-11-18T05-20-02';
const browser = await chromium.launch({ channel: 'chrome' });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { sessionStorage.setItem('vt.who.sessionDismiss', '1'); localStorage.setItem('kb-mode', 'dark'); } catch (e) {} });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_FAILED|ERR_BLOCKED|ERR_CONNECTION_REFUSED/.test(m.text())) errors.push('console: ' + m.text()); });
await page.route('**/*', r => { const u = new URL(r.request().url()); return u.hostname === '127.0.0.1' || u.hostname === 'localhost' ? r.continue() : r.abort(); });
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); } };
const range = id => page.evaluate(i => { const c = Chart.getChart(i); return c && c.scales.x ? [c.scales.x.min, c.scales.x.max] : null; }, id);
const area = id => page.evaluate(i => { const c = Chart.getChart(i); const r = c.canvas.getBoundingClientRect(); const a = c.chartArea; return { l: r.left + a.left, r: r.left + a.right, t: r.top + a.top, b: r.top + a.bottom }; }, id);
const tab = async id => { await page.click('#' + id); await page.waitForTimeout(900); };
const into = async id => { await page.locator('#' + id).scrollIntoViewIfNeeded(); await page.waitForTimeout(200); return area(id); };
const tipText = () => page.evaluate(() => { const t = document.querySelector('.vt-chart-tooltip'); return t && t.style.opacity !== '0' ? t.textContent : ''; });

await page.goto(`${base}/matches/?match=${MATCH}`, { waitUntil: 'load' });
await page.waitForSelector('#tab-overview-btn');
await page.waitForTimeout(1500);

console.log('Combat timeline (mirrored plotter)');
await tab('tab-combat-btn');
const pview = () => page.evaluate(() => (window.__vtPlots && window.__vtPlots.timeline ? window.__vtPlots.timeline.view : null));
const parea = async () => { await page.locator('#section-timeline .ink-plot-svg').scrollIntoViewIfNeeded(); await page.waitForTimeout(200); return page.evaluate(() => { const r = document.querySelector('#section-timeline .ink-plot-svg').getBoundingClientRect(); return { l: r.left + 44, r: r.right - 10, t: r.top + 10, b: r.bottom - 22 }; }); };
const readText = () => page.evaluate(() => { const t = document.querySelector('#section-timeline .ink-plot-read'); return t && !t.hidden ? t.textContent : ''; });
let a = await parea();
const r0 = await pview();
await page.mouse.move((a.l + a.r) / 2, (a.t + a.b) / 2);
await page.waitForTimeout(150);
ok('hover readout shows', (await readText()).length > 3);
await page.mouse.wheel(0, -300); await page.waitForTimeout(500);
const r1 = await pview();
ok('wheel zooms in', r1 && r0 && (r1[1] - r1[0]) < (r0[1] - r0[0]), JSON.stringify([r0, r1]));
ok('reset button appears', await page.evaluate(() => { const b = document.getElementById('timeline-zoom-reset'); const w = document.querySelector('#section-timeline .ink-plot-tools button'); return !!b && getComputedStyle(b).display !== 'none' && !!w && !w.disabled; }));
await page.keyboard.down('Shift');
await page.mouse.move((a.l + a.r) / 2, (a.t + a.b) / 2); await page.mouse.down(); await page.mouse.move((a.l + a.r) / 2 - 200, (a.t + a.b) / 2, { steps: 6 }); await page.mouse.up();
await page.keyboard.up('Shift'); await page.waitForTimeout(200);
const r2 = await pview();
ok('Shift+drag pans', r2[0] > r1[0] && Math.abs((r2[1] - r2[0]) - (r1[1] - r1[0])) < 1e-6, JSON.stringify([r1, r2]));
await page.evaluate(() => document.getElementById('timeline-zoom-reset').click()); await page.waitForTimeout(700);
const r3 = await pview();
ok('reset restores the range', Math.abs(r3[0] - r0[0]) < 1e-6 && Math.abs(r3[1] - r0[1]) < 1e-6, JSON.stringify([r0, r3]));
a = await parea();
await page.mouse.move(a.l + (a.r - a.l) * 0.3, (a.t + a.b) / 2); await page.mouse.down(); await page.mouse.move(a.l + (a.r - a.l) * 0.6, (a.t + a.b) / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(700);
const r4 = await pview();
ok('drag box zooms', (r4[1] - r4[0]) < (r0[1] - r0[0]) * 0.5, JSON.stringify(r4));
await page.evaluate(() => window.__vtPlots.timeline.reset()); await page.waitForTimeout(600);
const keyState = () => page.evaluate(() => [...document.querySelectorAll('#section-timeline .ink-key')].filter(k => k.getAttribute('aria-pressed') === 'true').length);
const vis0 = await keyState();
await page.click('#section-timeline .ink-key'); await page.waitForTimeout(200);
const vis1 = await keyState();
ok('legend click hides a series', vis1 === vis0 - 1, `${vis0} -> ${vis1}`);
await page.click('#section-timeline .ink-key'); await page.waitForTimeout(200);
ok('legend click shows it again', (await keyState()) === vis0);
await page.click('[data-timeline-mode="faction"]'); await page.waitForTimeout(500);
ok('Teams mode draws one series a team', (await page.evaluate(() => document.querySelectorAll('#section-timeline .ink-key').length)) === 2);
await page.click('[data-timeline-mode="player"]'); await page.waitForTimeout(300);

console.log('Fullscreen draws the same plotter and board');
await page.click('[data-expand="section-timeline"]'); await page.waitForTimeout(900);
const mview = () => page.evaluate(() => (window.__vtPlots && window.__vtPlots.modalTimeline ? window.__vtPlots.modalTimeline.view : null));
const marea = await page.evaluate(() => { const s = document.querySelector('#fullscreen-modal .ink-plot-svg'); if (!s) return null; const r = s.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; });
ok('fullscreen timeline is the plotter, no chart canvas drawn', !!marea && await page.evaluate(() => !Chart.getChart('modal-chart-canvas') && document.querySelectorAll('#fullscreen-modal .ink-key').length > 2));
if (marea) {
  const m0 = await mview();
  await page.mouse.move((marea.l + marea.r) / 2, (marea.t + marea.b) / 2); await page.waitForTimeout(150);
  ok('fullscreen hover readout shows', await page.evaluate(() => { const t = document.querySelector('#fullscreen-modal .ink-plot-read'); return !!t && !t.hidden && t.textContent.length > 3; }));
  await page.mouse.wheel(0, -300); await page.waitForTimeout(500);
  const m1 = await mview();
  ok('fullscreen wheel zooms in', m1 && m0 && (m1[1] - m1[0]) < (m0[1] - m0[0]), JSON.stringify([m0, m1]));
}
await page.keyboard.press('Escape'); await page.waitForTimeout(700);
ok('closing fullscreen clears it', await page.evaluate(() => !document.querySelector('#fullscreen-modal .ink-plot-svg')));
await page.click('[data-expand="section-weapon-meta"]'); await page.waitForTimeout(900);
ok('fullscreen weapon meta is the ranked board', await page.evaluate(() => document.querySelectorAll('#fullscreen-modal .ink-board li').length > 2 && !Chart.getChart('modal-chart-canvas')));
await page.keyboard.press('Escape'); await page.waitForTimeout(700);

console.log('Storyline lanes');
await tab('tab-storyline-btn');
const lanes = await page.evaluate(() => ['story-lane-momentum', 'story-lane-map', 'story-lane-war', 'story-lane-intensity'].filter(i => Chart.getChart(i)));
ok('lanes drawn', lanes.length >= 3, lanes.join(','));
const edges = await page.evaluate(ls => ls.map(i => { const c = Chart.getChart(i); const r = c.canvas.getBoundingClientRect(); return [Math.round(r.left + c.chartArea.left), Math.round(r.left + c.chartArea.right)]; }), lanes);
ok('lanes share the same left and right edge', edges.every(e => e[0] === edges[0][0] && e[1] === edges[0][1]), JSON.stringify(edges));
a = await into(lanes[0]);
const s0 = await range(lanes[0]);
await page.mouse.move((a.l + a.r) / 2, (a.t + a.b) / 2); await page.mouse.wheel(0, -300); await page.waitForTimeout(500);
const all = await Promise.all(lanes.map(range));
ok('wheel zoom on one lane', (all[0][1] - all[0][0]) < (s0[1] - s0[0]));
ok('zoom is linked across lanes', all.every(r => Math.abs(r[0] - all[0][0]) < 1e-6 && Math.abs(r[1] - all[0][1]) < 1e-6), JSON.stringify(all));
ok('lane reset button shows', await page.evaluate(() => { const b = document.getElementById('story-zoom-reset'); return !!b && !b.hidden && getComputedStyle(b).display !== 'none' && !b.classList.contains('d-none'); }));
a = await into(lanes[lanes.length - 1]);
await page.mouse.move((a.l + a.r) / 2, (a.t + a.b) / 2); await page.waitForTimeout(150);
ok('lane hover readout', (await tipText()).length > 3);
await page.evaluate(() => document.getElementById('story-zoom-reset').click()); await page.waitForTimeout(400);
const back = await Promise.all(lanes.map(range));
ok('reset restores every lane', back.every(r => r[0] === s0[0] && r[1] === s0[1]), JSON.stringify(back));
ok('reset button hides again', await page.evaluate(() => { const b = document.getElementById('story-zoom-reset'); return !b || b.hidden || getComputedStyle(b).display === 'none' || b.classList.contains('d-none'); }));

console.log('Economy pools');
await tab('tab-economy-btn');
const pools = await page.evaluate(() => ['economy-pools-t1', 'economy-pools-t2'].filter(i => Chart.getChart(i)));
if (pools.length === 2) {
  a = await into(pools[0]);
  const p0 = await range(pools[0]);
  await page.mouse.move((a.l + a.r) / 2, (a.t + a.b) / 2); await page.mouse.wheel(0, -300); await page.waitForTimeout(500);
  const p = await Promise.all(pools.map(range));
  ok('pool lanes zoom together', (p[0][1] - p[0][0]) < (p0[1] - p0[0]) && Math.abs(p[0][0] - p[1][0]) < 1e-6 && Math.abs(p[0][1] - p[1][1]) < 1e-6, JSON.stringify(p));
  await page.evaluate(() => document.getElementById('economy-pools-zoom-reset').click()); await page.waitForTimeout(300);
  const pb = await Promise.all(pools.map(range));
  ok('pool reset restores both', pb.every(r => r[0] === p0[0] && r[1] === p0[1]), JSON.stringify(pb));
} else ok('pool lanes drawn', false, pools.join(','));

console.log('Elo scatter');
await tab('tab-elo-btn');
await page.waitForTimeout(1500);
const pt = await page.evaluate(() => { const c = Chart.getChart('match-elo-scatter'); if (!c) return null; const r = c.canvas.getBoundingClientRect(); for (const m of c._metas) { if (m.type !== 'scatter') continue; for (const el of m.data) if (!el.skip) return { x: r.left + el.x, y: r.top + el.y, key: m.dataset.data[el.index].key }; } return null; });
if (pt) {
  await page.locator('#match-elo-scatter').scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
  const find = () => page.evaluate(() => { const c = Chart.getChart('match-elo-scatter'); c.canvas.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = c.canvas.getBoundingClientRect(); const out = []; for (const m of c._metas) { if (m.type !== 'scatter') continue; m.data.forEach(el => { if (!el.skip) out.push({ x: r.left + el.x, y: r.top + el.y, key: m.dataset.data[el.index].key, r: m.dataset.data[el.index].r }); }); } const free = out.filter(p => document.elementFromPoint(p.x, p.y) === c.canvas && p.r <= 4); const t = free[free.length - 1] || out[out.length - 1]; return { t, on: free.length > 0 }; });
  // The tab keeps settling for a moment (smooth scroll, late panels), so aim, check, and aim again.
  let target = null;
  for (let i = 0; i < 12; i++) {
    const f = await find();
    await page.mouse.move(f.t.x, f.t.y); await page.waitForTimeout(250);
    const g = await find();
    if (Math.abs(f.t.y - g.t.y) < 0.5 && await page.evaluate(() => Chart.getChart('match-elo-scatter')._active.length > 0)) { target = g.t; break; }
  }
  ok('scatter hover readout', !!target && (await tipText()).length > 3);
  if (!target) target = (await find()).t;
  await page.mouse.click(target.x, target.y); await page.waitForTimeout(500);
  const sel = await page.evaluate(k => { const c = Chart.getChart('match-elo-scatter'); for (const m of c._metas) for (const d of m.dataset.data) if (d && d.key === k) return { bw: d.borderWidth, r: d.r }; return null; }, target.key);
  ok('click a point selects that player', sel && (sel.bw > 1 || sel.r > target.r), JSON.stringify([target, sel]));
} else ok('scatter drawn', false);

console.log('Touch');
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await phone.addInitScript(() => { try { sessionStorage.setItem('vt.who.sessionDismiss', '1'); } catch (e) {} });
const pp = await phone.newPage();
pp.on('pageerror', e => errors.push('phone pageerror: ' + e.message));
await pp.route('**/*', r => { const u = new URL(r.request().url()); return u.hostname === '127.0.0.1' ? r.continue() : r.abort(); });
await pp.goto(`${base}/matches/?match=${MATCH}&tab=combat`, { waitUntil: 'load' });
await pp.waitForTimeout(2500);
const pinch = await pp.evaluate(async () => {
  const api = window.__vtPlots && window.__vtPlots.timeline; if (!api) return null;
  const svg = document.querySelector('#section-timeline .ink-plot-svg');
  svg.scrollIntoView({ block: 'center' });
  await new Promise(r => setTimeout(r, 300));
  const r = svg.getBoundingClientRect(), y = r.top + r.height / 2, mid = r.left + r.width / 2;
  const before = api.view;
  const fire = (type, id, x) => svg.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: id === 1 }));
  fire('pointerdown', 1, mid - 30); fire('pointerdown', 2, mid + 30);
  fire('pointermove', 1, mid - 60); fire('pointermove', 2, mid + 60);
  fire('pointermove', 1, mid - 90); fire('pointermove', 2, mid + 90);
  fire('pointerup', 1, mid - 90); fire('pointerup', 2, mid + 90);
  const zoomed = api.view;
  // Two fingers sliding together move the window along.
  fire('pointerdown', 1, mid - 30); fire('pointerdown', 2, mid + 30);
  fire('pointermove', 1, mid - 90); fire('pointermove', 2, mid - 30);
  fire('pointerup', 1, mid - 90); fire('pointerup', 2, mid - 30);
  const panned = api.view;
  // One finger slides the readout.
  fire('pointerdown', 1, mid); fire('pointermove', 1, mid - 40);
  const read = document.querySelector('#section-timeline .ink-plot-read');
  const scrub = !!read && !read.hidden && read.textContent.length > 3;
  fire('pointercancel', 1, mid - 40);
  return { before, zoomed, panned, scrub };
});
ok('pinch zooms in', pinch && (pinch.zoomed[1] - pinch.zoomed[0]) < (pinch.before[1] - pinch.before[0]), JSON.stringify(pinch));
ok('two fingers slide the window', pinch && pinch.panned[0] > pinch.zoomed[0], JSON.stringify(pinch));
ok('one finger slides the readout', pinch && pinch.scrub, JSON.stringify(pinch));

console.log(`\n${pass} passed, ${fail} failed, ${errors.length} page errors`);
errors.slice(0, 10).forEach(e => console.log('  ' + e));
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
