#!/usr/bin/env node
/* Draw the link preview image for a Wrapped year.

     node scripts/build_wrapped_og.mjs --year 2026

   Opens scripts/wrapped_og.html (the picture's source, drawn with the
   Wrapped fonts, inks, terrain plate and model plotter) in headless Chromium
   at 1200 x 630 and saves wrapped/<year>/og.png. A one-shot, like
   scripts/build_og_card.py: the picture holds no count that can go stale,
   so nothing in the stats pipeline or CI runs this. Run it again only when
   the look changes or a new year page is made.

   Needs Playwright and its Chromium (a global install works with
   NODE_PATH=$(npm root -g)) and a full checkout with data/models and data/processed. */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml' };

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const year = Number(arg('year', ''));
if (!Number.isInteger(year) || year < 2000 || year > 2999) {
  console.error('usage: node scripts/build_wrapped_og.mjs --year 2026 [--out file.png]');
  process.exit(2);
}
const out = resolve(arg('out', join(ROOT, 'wrapped', String(year), 'og.png')));

/* A static server for the checkout, on this machine only. */
const server = createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = join(ROOT, path);
    if (file !== ROOT && !file.startsWith(ROOT + sep)) throw new Error('outside the checkout');
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

let code = 0;
let browser;
try {
  /* require, not import: it also finds a global install on NODE_PATH. */
  const { chromium } = createRequire(import.meta.url)('playwright');
  /* Software WebGL, so the model plotter draws the same on a machine with no GPU. */
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}/scripts/wrapped_og.html?year=${year}`);
  await page.waitForFunction(() => window.__ogReady || window.__ogError, null, { timeout: 60000 });
  const failed = await page.evaluate(() => window.__ogError || null);
  if (failed || errors.length) throw new Error([failed, ...errors].filter(Boolean).join('\n'));
  await page.screenshot({ path: out, type: 'png' });
  console.log(`wrote ${out}`);
} catch (err) {
  console.error(`build_wrapped_og: ${err.message}`);
  code = 1;
} finally {
  if (browser) await browser.close();
  server.close();
}
process.exit(code);
