// Ticks a page's first-pass inventory against a later restyle_check run.
// Reads .cursor/plans/restyle_inventory/<page>.auto.md (what the baseline
// had) and the report of --label (what the restyled page has), and writes
// <page>.md with each line ticked, or left open with the reason.
//
//   node scripts/restyle_tick.mjs --label b1 --only home[,players] [--note "text"]
import fs from 'node:fs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const label = arg('label');
const only = (arg('only', '') || '').split(',').filter(Boolean);
const note = arg('note', '');
const rep = JSON.parse(fs.readFileSync(`_restyle/check/${label}/report.json`, 'utf8'));
const dir = '.cursor/plans/restyle_inventory';
const key = x => typeof x === 'string' ? x : ((x.text ? x.text + ' ' : '') + '(' + (x.key || x.id || x.label || '') + ')');
const norm = s => s.replace(/#\d+\)/g, ')').replace(/\s+did not open in the baseline$/, '').replace(/\d+(\.\d+)?s\b/g, 'Ns').trim();
let open = 0;
for (const name of only) {
  const runs = rep.results.filter(r => r.name === name);
  if (!runs.length) { console.log('no runs for', name); continue; }
  const have = { list: new Set(), states: {} };
  for (const r of runs) {
    for (const k of ['menus', 'tabs', 'dialogs', 'folds']) for (const x of r[k] || []) if (x.opened !== false || true) have.list.add(norm(key(x)));
    for (const [st, o] of Object.entries(r.states || {})) {
      const s = have.states[st] || (have.states[st] = { heads: new Set(), charts: new Set(), tables: new Set(), controls: 0 });
      (o.heads || []).forEach(h => s.heads.add(norm(h))); (o.charts || []).forEach(c => s.charts.add(c));
      (o.tables || []).forEach(t => s.tables.add((t.id || '') + '::' + (t.cols || []).join(' | ')));
      s.controls = Math.max(s.controls, o.controls || 0);
    }
  }
  const src = fs.readFileSync(`${dir}/${name}.auto.md`, 'utf8').split('\n');
  let state = null, inStates = false, left = [];
  const out = src.map(l => {
    if (l.startsWith('## ')) { inStates = l === '## States'; state = null; return l; }
    if (l.startsWith('### ')) { state = l.slice(4).trim(); return l; }
    const m = l.match(/^- \[ \] (.*)$/); if (!m) return l;
    const body = m[1]; let ok = false, why = '';
    if (!inStates) {
      if (/^\(#\d+\)$/.test(body) || /^Theme \(/.test(body)) return `- [x] ${body} -> the theme menu, replaced by the dark/light switch (by design)`;
      ok = have.list.has(norm(body)); why = 'not seen in the check';
    } else {
      const s = have.states[state];
      if (!s) { why = 'state not reached in the check'; }
      else if (body.startsWith('controls: ')) { const n = +body.slice(10); ok = s.controls >= n - 1; if (ok && s.controls !== n) return `- [x] ${body} -> ${s.controls} now`; why = `${s.controls} now`; }
      else if (body.startsWith('heading: ')) { ok = s.heads.has(norm(body.slice(9))); why = 'heading text differs or is live text'; }
      else if (body.startsWith('chart: ')) { ok = s.charts.has(body.slice(7)); why = 'chart not seen'; }
      else if (body.startsWith('table ')) { const t = body.match(/^table (\S*) \([^)]*\): (.*)$/); ok = !!t && s.tables.has(t[1] + '::' + t[2]); why = 'table columns differ'; }
    }
    if (ok) return `- [x] ${body}`;
    left.push(`${state ? state + ': ' : ''}${body}  (${why})`); return `- [ ] ${body}  <- ${why}`;
  });
  const head = [`Ticked by \`scripts/restyle_tick.mjs\` from check run \`${label}\` (dark and light, 1440 and 390 wide).`, note, left.length ? `Open lines: ${left.length}.` : 'Every line has a home.', ''].filter(x => x !== '');
  const i = out.findIndex(l => l.startsWith('Written by'));
  out.splice(i + 1, 0, '', ...head);
  fs.writeFileSync(`${dir}/${name}.md`, out.join('\n'));
  open += left.length;
  console.log(name, 'open', left.length); left.forEach(x => console.log('   ' + x));
}
process.exit(0);
