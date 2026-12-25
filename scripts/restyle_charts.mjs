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

console.log('Combat timeline');
await tab('tab-combat-btn');
let a = await into('timeline-chart');
const r0 = await range('timeline-chart');
await page.mouse.move((a.l + a.r) / 2, (a.t + a.b) / 2);
await page.waitForTimeout(150);
ok('hover readout shows', (await tipText()).length > 3);
await page.mouse.wheel(0, -300); await page.waitForTimeout(400);
const r1 = await range('timeline-chart');
ok('wheel zooms in', r1 && r0 && (r1[1] - r1[0]) < (r0[1] - r0[0]), JSON.stringify([r0, r1]));
ok('reset button appears', await page.evaluate(() => { const b = document.getElementById('timeline-zoom-reset'); return !!b && getComputedStyle(b).display !== 'none' && !b.hidden && !b.classList.contains('d-none'); }));
await page.keyboard.down('Shift');
await page.mouse.move((a.l + a.r) / 2, (a.t + a.b) / 2); await page.mouse.down(); await page.mouse.move((a.l + a.r) / 2 - 200, (a.t + a.b) / 2, { steps: 6 }); await page.mouse.up();
await page.keyboard.up('Shift'); await page.waitForTimeout(200);
const r2 = await range('timeline-chart');
ok('Shift+drag pans', r2[0] > r1[0] && Math.abs((r2[1] - r2[0]) - (r1[1] - r1[0])) < 1e-6, JSON.stringify([r1, r2]));
await page.evaluate(() => document.getElementById('timeline-zoom-reset').click()); await page.waitForTimeout(300);
const r3 = await range('timeline-chart');
ok('reset restores the range', r3[0] === r0[0] && r3[1] === r0[1], JSON.stringify([r0, r3]));
a = await into('timeline-chart');
await page.mouse.move(a.l + (a.r - a.l) * 0.3, (a.t + a.b) / 2); await page.mouse.down(); await page.mouse.move(a.l + (a.r - a.l) * 0.6, (a.t + a.b) / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
const r4 = await range('timeline-chart');
ok('drag box zooms', (r4[1] - r4[0]) < (r0[1] - r0[0]) * 0.5, JSON.stringify(r4));
await page.evaluate(() => Chart.getChart('timeline-chart').resetZoom());
const vis0 = await page.evaluate(() => Chart.getChart('timeline-chart').getVisibleDatasetCount());
const hit = await page.evaluate(() => { const c = Chart.getChart('timeline-chart'); const h = c._legendHits[0]; const r = c.canvas.getBoundingClientRect(); return h ? { x: r.left + h.x + h.w / 2, y: r.top + h.y + h.h / 2 } : null; });
if (hit) { await page.mouse.click(hit.x, hit.y); await page.waitForTimeout(200); }
const vis1 = await page.evaluate(() => Chart.getChart('timeline-chart').getVisibleDatasetCount());
ok('legend click hides a series', hit && vis1 === vis0 - 1, `${vis0} -> ${vis1}`);
if (hit) { const hit2 = await page.evaluate(() => { const c = Chart.getChart('timeline-chart'); const h = c._legendHits[0]; const r = c.canvas.getBoundingClientRect(); return { x: r.left + h.x + h.w / 2, y: r.top + h.y + h.h / 2 }; }); await page.mouse.click(hit2.x, hit2.y); await page.waitForTimeout(200); }
ok('legend click shows it again', await page.evaluate(() => Chart.getChart('timeline-chart').getVisibleDatasetCount()) === vis0);
await page.click('#timeline-mode-teams, [data-timeline-mode="faction"], [data-mode="faction"]').catch(() => {});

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
  const c = Chart.getChart('timeline-chart'); if (!c) return null;
  c.canvas.scrollIntoView({ block: 'center' });
  await new Promise(r => setTimeout(r, 200));
  const r = c.canvas.getBoundingClientRect(), a = c.chartArea, y = r.top + (a.top + a.bottom) / 2, mid = r.left + (a.left + a.right) / 2;
  const before = [c.scales.x.min, c.scales.x.max];
  const t = (id, x) => new Touch({ identifier: id, target: c.canvas, clientX: x, clientY: y });
  const fire = (type, xs) => c.canvas.dispatchEvent(new TouchEvent(type, { touches: xs.map((x, i) => t(i, x)), targetTouches: xs.map((x, i) => t(i, x)), changedTouches: xs.map((x, i) => t(i, x)), bubbles: true, cancelable: true }));
  fire('touchstart', [mid - 30, mid + 30]); fire('touchmove', [mid - 60, mid + 60]); fire('touchmove', [mid - 90, mid + 90]);
  c.canvas.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(0, mid)], bubbles: true }));
  const zoomed = [c.scales.x.min, c.scales.x.max];
  fire('touchstart', [mid]); fire('touchmove', [mid - 40]); fire('touchmove', [mid - 80]);
  c.canvas.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t(0, mid)], bubbles: true }));
  return { before, zoomed, panned: [c.scales.x.min, c.scales.x.max] };
});
ok('pinch zooms in', pinch && (pinch.zoomed[1] - pinch.zoomed[0]) < (pinch.before[1] - pinch.before[0]), JSON.stringify(pinch));
ok('one finger pans', pinch && pinch.panned[0] > pinch.zoomed[0], JSON.stringify(pinch));

console.log(`\n${pass} passed, ${fail} failed, ${errors.length} page errors`);
errors.slice(0, 10).forEach(e => console.log('  ' + e));
await browser.close();
process.exit(fail || errors.length ? 1 : 0);
