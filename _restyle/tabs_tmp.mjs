import { chromium } from 'playwright-core';
const [, , url, prefix, sel] = process.argv;
const br = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('kb-mode', 'dark'); sessionStorage.setItem('vt.who.sessionDismiss', '1'); } catch (e) {} });
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto('http://127.0.0.1:8770/' + url, { waitUntil: 'load' });
await p.waitForTimeout(2500);
const tabs = (await p.locator(sel).all()); const vis = []; for (const t of tabs) if (await t.isVisible()) vis.push(t); tabs.length = 0; tabs.push(...vis);
for (let i = 0; i < tabs.length; i++) {
  await tabs[i].click(); await p.waitForTimeout(1800);
  const name = (await tabs[i].textContent()).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
  await p.screenshot({ path: `C:/Github/vt-stats-restyle/_restyle/check/tri/${prefix}-${i}-${name}.png`, fullPage: true });
  console.log(i, name);
}
await br.close();
