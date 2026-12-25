// Writes a first-pass inventory for each page family from a restyle_check
// report: every menu, tab, dialog, fold, heading, table (with columns) and
// chart the check saw at desktop width. A person then adds what a script
// cannot see (URL parameters, shortcuts, saved settings, empty states) and
// ticks each line once the restyled page has it.
//
//   node scripts/restyle_inventory.mjs [--label baseline] [--only a,b] [--force]
import fs from 'node:fs';
import path from 'node:path';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const label = arg('label', 'baseline');
const only = (arg('only', '') || '').split(',').filter(Boolean);
const force = process.argv.includes('--force');
const rep = JSON.parse(fs.readFileSync(`_restyle/check/${label}/report.json`, 'utf8'));
const out = '.cursor/plans/restyle_inventory';
fs.mkdirSync(out, { recursive: true });
const names = [...new Set(rep.results.map(r => r.name))].filter(n => !only.length || only.includes(n));
for (const name of names) {
  const file = path.join(out, `${name}.auto.md`);
  if (fs.existsSync(file) && !force) continue;
  const runs = rep.results.filter(r => r.name === name);
  const wide = runs.find(r => r.width >= 1000 && r.mode === 'dark') || runs[0];
  const phone = runs.find(r => r.width < 1000 && r.mode === 'dark');
  const L = [`# ${name}: what the check saw`, '', `Address: \`${wide.url}\`  `, `Title: ${wide.title}`, '',
    'Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.', ''];
  const list = (h, a) => { if (a && a.length) { L.push(`## ${h}`, '', ...a.map(x => `- [ ] ${typeof x === 'string' ? x : ((x.text ? x.text + ' ' : '') + '(' + (x.key || x.id || x.label || '') + ')' + (x.opened === false ? ' did not open in the baseline' : ''))}`), ''); } };
  list('Menus', wide.menus); list('Tabs', wide.tabs); list('Dialogs', wide.dialogs); list('Folds', wide.folds);
  if (phone) { const extra = k => (phone[k] || []).filter(x => !(wide[k] || []).some(y => JSON.stringify(y) === JSON.stringify(x))); for (const k of ['menus', 'tabs', 'dialogs', 'folds']) list(`Phone only: ${k}`, extra(k)); }
  L.push('## States', '');
  for (const [state, o] of Object.entries(wide.states || {})) {
    L.push(`### ${state}`, '', `- [ ] controls: ${o.controls}`);
    for (const h of o.heads || []) L.push(`- [ ] heading: ${h}`);
    for (const c of o.charts || []) L.push(`- [ ] chart: ${c}`);
    for (const t of o.tables || []) L.push(`- [ ] table ${t.id || ''} (${t.rows ?? '?'} rows): ${(t.cols || []).join(' | ')}`);
    L.push('');
  }
  fs.writeFileSync(file, L.join('\n'));
  console.log('wrote', file);
}
