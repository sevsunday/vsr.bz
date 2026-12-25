/* Plotter: the site's hand-built time line.
 *
 * One module draws every chart that runs along match time or calendar time.
 * It has no chart library under it. What it keeps from the charts it
 * replaces: a hover readout, wheel zoom, drag-a-box zoom, shift-drag pan,
 * pinch zoom, a reset, series you can switch off, linked zoom and crosshair
 * across charts, a click on a moment, live resize. What it adds: an overview
 * strip to slide the window along, keyboard control, and a readout in the
 * page's own type.
 *
 * Two layouts:
 *   split  two groups stacked away from a shared zero line, the first group
 *          upward and the second downward (two teams over a match)
 *   lines  one line per series on a shared scale
 *
 * Colours come from CSS (css/ink.css), so a dark or light switch needs no
 * redraw. The page does no arithmetic on the data beyond stacking and
 * scaling what the pipeline already bucketed.
 */

const NS = 'http://www.w3.org/2000/svg';
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Shades of one team ink for its players: alternately lifted toward the text
 * ink and sunk toward the panel, so neighbours in a stack stay apart in both modes. */
const TINTS = [null, ['--ink', 32], ['--panel', 30], ['--ink', 60], ['--panel', 48], ['--ink', 80]];
const X_STEPS = [10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];

function el(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const k in attrs || {}) {
    if (attrs[k] == null || attrs[k] === false) continue;
    if (k === 'text') node.textContent = attrs[k];
    else node.setAttribute(k, attrs[k]);
  }
  for (const kid of kids.flat()) if (kid) node.append(kid);
  return node;
}
function sv(tag, attrs, ...kids) {
  const node = document.createElementNS(NS, tag);
  for (const k in attrs || {}) {
    if (attrs[k] == null || attrs[k] === false) continue;
    if (k === 'text') node.textContent = attrs[k];
    else node.setAttribute(k, attrs[k]);
  }
  for (const kid of kids.flat()) if (kid) node.append(kid);
  return node;
}

export function clock(sec) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}
export function short(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e4) return `${Math.round(v / 1e3)}K`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1).replace('.0', '')}K`;
  return String(Math.round(v));
}
function niceStep(max, want) {
  const raw = max / Math.max(1, want);
  const pow = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
}
function tint(ink, i) {
  const t = TINTS[Math.min(i, TINTS.length - 1)];
  return t ? `color-mix(in oklab, ${ink}, var(${t[0]}) ${t[1]}%)` : ink;
}
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);

/* Charts that share one time window and one crosshair (the pool charts, the
 * Storyline's four). Each plotter joins with opts.link. */
export function timeLink() {
  const members = new Set();
  return {
    join(p) { members.add(p); },
    leave(p) { members.delete(p); },
    view(src, a, b) { for (const p of members) if (p !== src) p.setView(a, b, false, true); },
    hover(src, t) { for (const p of members) if (p !== src) p.setHover(t, true); },
  };
}

export function plotter(host, opts) {
  let o;
  let groups;
  let span;            // whole run in seconds
  let view;            // [a, b] in seconds
  let hover = null;    // seconds, or null
  let reveal = REDUCED ? 1 : 0;
  let W = 0, H = 0;    // svg pixel size
  let frame = 0;
  let tween = 0;
  let drag = null;
  let lay = null;      // last layout, for hit tests
  const pointers = new Map();
  const uid = `ip${Math.random().toString(36).slice(2, 8)}`;
  const M = { l: 44, r: 10, t: 10, b: 22 };

  /* ---- DOM ---- */
  const keys = el('div', { class: 'ink-plot-keys' });
  const resetBtn = el('button', { class: 'ink-btn is-quiet is-small', type: 'button', text: 'Whole match', disabled: '' });
  const tools = el('div', { class: 'ink-plot-tools' }, resetBtn);
  const top = el('div', { class: 'ink-plot-top' }, keys, tools);
  const clipRect = sv('rect', { x: 0, y: 0, width: 0, height: 0 });
  const gAxis = sv('g');
  const gData = sv('g', { 'clip-path': `url(#${uid})` });
  const gOver = sv('g');
  const hit = sv('rect', { class: 'hit' });
  const svg = sv('svg', { class: 'ink-plot-svg', tabindex: 0, role: 'img' },
    sv('defs', null, sv('clipPath', { id: uid }, clipRect)), gAxis, gData, gOver, hit);
  const read = el('div', { class: 'ink-plot-read', hidden: '' });
  const stage = el('div', { class: 'ink-plot-stage' }, svg, read);
  const over = sv('svg', { class: 'ink-plot-over', role: 'slider', 'aria-label': 'Slide the window along the whole run', tabindex: -1 });
  const hint = el('p', { class: 'ink-plot-hint' });
  const root = el('div', { class: 'ink-plot' }, top, stage, over, hint);
  host.append(root);

  /* ---- Data ---- */
  function setData(next) {
    o = Object.assign({ mode: 'split', step: 10, unit: '', fmt: (v) => Math.round(v).toLocaleString('en-US'), whole: 'Whole match' }, next);
    resetBtn.textContent = o.whole;
    groups = o.groups.map((g, gi) => {
      const series = g.series.map((s) => ({
        name: s.name, values: s.values, step: s.step || o.step, dash: !!s.dash,
        total: s.values.reduce((a, b) => a + b, 0), hidden: false,
      }));
      // Split layout: the biggest contributor sits on the zero line in the fullest ink.
      if (o.mode === 'split') series.sort((a, b) => b.total - a.total);
      series.forEach((s, i) => {
        s.color = o.mode === 'split'
          ? tint(g.ink, i)
          : g.ink;
      });
      return { name: g.name, ink: g.ink, series, dir: gi === 0 ? 1 : -1 };
    });
    span = Math.max(...groups.flatMap((g) => g.series.map((s) => s.values.length * s.step)));
    if (!view || view[1] > span) view = [0, span];
    svg.setAttribute('aria-label', o.label || 'Time line');
    hint.textContent = o.hint || '';
    buildKeys();
    draw();
    drawOverview();
  }

  function buildKeys() {
    keys.replaceChildren(...groups.map((g) => {
      const many = g.series.length > 1 || o.mode === 'split';
      return el('div', { class: 'ink-plot-group', style: `--c:${g.ink}` },
        many && g.name ? el('b', { text: g.name }) : null,
        g.series.map((s) => {
          const b = el('button', { class: 'ink-key', type: 'button', 'aria-pressed': 'true', style: `--c:${s.color}`, title: `Show or hide ${s.name}` },
            el('i'), el('span', { text: s.name }));
          b.addEventListener('click', () => {
            s.hidden = !s.hidden;
            b.setAttribute('aria-pressed', String(!s.hidden));
            draw(); drawOverview();
          });
          return b;
        }));
    }));
  }

  /* ---- Scales ---- */
  const live = (g) => g.series.filter((s) => !s.hidden);
  function stride(step) {
    const samples = (view[1] - view[0]) / step;
    return Math.max(1, Math.ceil(samples / Math.max(60, (W - M.l - M.r) / 1.6)));
  }
  /* Stacked tops for one group over the visible window: rows[k][j] is the
   * running total after series k at column j. Columns average `st` samples. */
  function stack(g, st) {
    const step = o.step;
    const i0 = Math.max(0, Math.floor(view[0] / step / st) * st - st);
    const n = g.series[0] ? g.series[0].values.length : 0;
    const i1 = Math.min(n, Math.ceil(view[1] / step / st) * st + st);
    const cols = [];
    for (let i = i0; i < i1; i += st) cols.push(i);
    const rows = [];
    let prev = new Float64Array(cols.length);
    for (const s of live(g)) {
      const row = new Float64Array(cols.length);
      cols.forEach((i, j) => {
        let sum = 0; let c = 0;
        for (let q = i; q < Math.min(i + st, n); q++) { sum += s.values[q] || 0; c++; }
        row[j] = prev[j] + (c ? sum / c : 0);
      });
      rows.push({ s, row });
      prev = row;
    }
    let max = 0; let maxAt = 0;
    const seen = [];
    cols.forEach((i, j) => {
      const t0 = i * step; const t1 = (i + st) * step;
      if (t1 > view[0] && t0 < view[1]) { seen.push(prev[j]); if (prev[j] > max) { max = prev[j]; maxAt = j; } }
    });
    // One freak moment should not flatten the rest of the match: when the
    // tallest column towers over the 99th percentile, the scale stops just
    // above that and the tall columns are cut and labelled with their value.
    seen.sort((a, b) => a - b);
    const p99 = seen.length ? seen[Math.floor((seen.length - 1) * 0.99)] : 0;
    const cap = seen.length > 40 && max > p99 * 1.8 && p99 > 0 ? p99 * 1.35 : max;
    return { cols, rows, max, maxAt, cap, st, step };
  }

  function layout() {
    const L = M.l, T = M.t, PW = Math.max(40, W - M.l - M.r), PH = Math.max(60, H - M.t - M.b);
    const x = (t) => L + ((t - view[0]) / (view[1] - view[0])) * PW;
    const tAt = (px) => view[0] + ((px - L) / PW) * (view[1] - view[0]);
    return { L, T, PW, PH, x, tAt };
  }

  /* ---- Draw ---- */
  function ask() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); }

  function draw() {
    if (!groups || W < 80) return;
    const g0 = layout();
    const { L, T, PW, PH, x } = g0;
    clipRect.setAttribute('x', L);
    clipRect.setAttribute('y', T - 2);
    clipRect.setAttribute('width', PW * reveal);
    clipRect.setAttribute('height', PH + 4);
    hit.setAttribute('x', L); hit.setAttribute('y', T); hit.setAttribute('width', PW); hit.setAttribute('height', PH);

    const axis = [];
    const data = [];
    let y; let zeroY; let yInv;

    if (o.mode === 'split') {
      const st = stride(o.step);
      const up = stack(groups[0], st);
      const dn = groups[1] ? stack(groups[1], st) : { rows: [], cols: [], max: 0, cap: 0 };
      const peak = Math.max(up.cap, dn.cap, 1);
      const tick = niceStep(peak, PH / 2 / 34);
      const upTop = Math.max(tick, Math.ceil(up.cap / tick) * tick);
      const dnTop = groups[1] ? Math.max(tick, Math.ceil(dn.cap / tick) * tick) : 0;
      const k = PH / (upTop + dnTop);
      zeroY = T + upTop * k;
      y = (v, dir) => zeroY - dir * Math.min(v, dir > 0 ? upTop : dnTop) * k;
      yInv = { upTop, dnTop };
      for (let v = tick; v <= upTop + 1e-6; v += tick) axis.push(hline(y(v, 1), L, PW, short(v)));
      for (let v = tick; v <= dnTop + 1e-6; v += tick) axis.push(hline(y(v, -1), L, PW, short(v)));
      for (const [grp, stk] of [[groups[0], up], [groups[1], dn]]) {
        if (!grp) continue;
        const xs = stk.cols.map((i) => x((i + stk.st / 2) * stk.step));
        const half = xs.length > 1 ? (xs[1] - xs[0]) / 2 : 0;
        const stepped = half * 2 >= 5;
        let base = null;
        stk.rows.forEach(({ s, row }) => {
          let d = '';
          if (stepped) {
            // Zoomed in far enough to see single buckets: draw them as the blocks they are.
            for (let j = 0; j < row.length; j++) { const yy = y(row[j], grp.dir).toFixed(1); d += `${j ? 'L' : 'M'}${(xs[j] - half).toFixed(1)} ${yy}L${(xs[j] + half).toFixed(1)} ${yy}`; }
            for (let j = row.length - 1; j >= 0; j--) { const yy = y(base ? base[j] : 0, grp.dir).toFixed(1); d += `L${(xs[j] + half).toFixed(1)} ${yy}L${(xs[j] - half).toFixed(1)} ${yy}`; }
          } else {
            for (let j = 0; j < row.length; j++) d += `${j ? 'L' : 'M'}${xs[j].toFixed(1)} ${y(row[j], grp.dir).toFixed(1)}`;
            for (let j = row.length - 1; j >= 0; j--) d += `L${xs[j].toFixed(1)} ${y(base ? base[j] : 0, grp.dir).toFixed(1)}`;
          }
          data.push(sv('path', { class: 'band', d: `${d}Z`, style: `fill:${s.color}` }));
          base = row;
        });
        const top = grp.dir > 0 ? upTop : dnTop;
        if (stk.max > top && xs.length) {
          const px = xs[stk.maxAt]; const edge = y(top, grp.dir);
          const flip = px > L + PW - 70;
          axis.push(sv('path', { class: 'cutmark', d: `M${px - 4} ${edge + grp.dir * 5}L${px} ${edge}L${px + 4} ${edge + grp.dir * 5}` }));
          axis.push(sv('text', { class: 'cut', x: px + (flip ? -8 : 8), y: edge + (grp.dir > 0 ? 12 : -5), 'text-anchor': flip ? 'end' : 'start', text: `PEAK ${short(stk.max)}` }));
        }
      }
      axis.push(sv('line', { class: 'zero', x1: L, x2: L + PW, y1: Math.round(zeroY) + 0.5, y2: Math.round(zeroY) + 0.5 }));
      if (groups[0].name) axis.push(sv('text', { class: 'side', x: L + 6, y: T + 14, style: `fill:${groups[0].ink}`, text: groups[0].name.toUpperCase() }));
      if (groups[1] && groups[1].name) axis.push(sv('text', { class: 'side', x: L + 6, y: T + PH - 6, style: `fill:${groups[1].ink}`, text: groups[1].name.toUpperCase() }));
    } else {
      let peak = 1;
      const drawn = [];
      for (const grp of groups) {
        for (const s of live(grp)) {
          const st = stride(s.step);
          const i0 = Math.max(0, Math.floor(view[0] / s.step) - st);
          const i1 = Math.min(s.values.length, Math.ceil(view[1] / s.step) + st);
          const pts = [];
          // Keep each column's low and high so a thinned line still shows its spikes.
          for (let i = i0; i < i1; i += st) {
            let lo = Infinity; let hi = -Infinity; let li = i; let hi_i = i;
            for (let q = i; q < Math.min(i + st, i1); q++) {
              const v = s.values[q];
              if (v < lo) { lo = v; li = q; }
              if (v > hi) { hi = v; hi_i = q; }
            }
            if (st === 1) pts.push([i, hi]);
            else if (li <= hi_i) pts.push([li, lo], [hi_i, hi]);
            else pts.push([hi_i, hi], [li, lo]);
            if (hi > peak) peak = hi;
          }
          drawn.push({ s, pts, grp });
        }
      }
      const tick = niceStep(peak, PH / 40);
      const topV = Math.ceil(peak / tick) * tick;
      zeroY = T + PH;
      y = (v) => zeroY - (v / topV) * PH;
      yInv = { upTop: topV, dnTop: 0 };
      for (let v = tick; v <= topV + 1e-6; v += tick) axis.push(hline(y(v), L, PW, short(v)));
      for (const { s, pts } of drawn) {
        let d = '';
        pts.forEach(([i, v], j) => { d += `${j ? 'L' : 'M'}${x((i + 0.5) * s.step).toFixed(1)} ${y(v).toFixed(1)}`; });
        data.push(sv('path', { class: `line${s.dash ? ' is-step' : ''}`, d, style: `stroke:${s.color}` }));
      }
    }

    // Time axis.
    const secs = view[1] - view[0];
    const xStep = X_STEPS.find((sx) => secs / sx <= PW / 74) || X_STEPS[X_STEPS.length - 1];
    for (let t = Math.ceil(view[0] / xStep) * xStep; t <= view[1] + 1e-6; t += xStep) {
      const px = Math.round(x(t)) + 0.5;
      axis.push(sv('line', { class: 'tick', x1: px, x2: px, y1: T + PH, y2: T + PH + 5 }));
      axis.push(sv('text', { x: px, y: T + PH + 16, 'text-anchor': px > L + PW - 18 ? 'end' : px < L + 18 ? 'start' : 'middle', text: clock(t) }));
    }
    axis.push(sv('rect', { class: 'frame', x: L + 0.5, y: T + 0.5, width: PW - 1, height: PH - 1 }));
    if (o.unit) axis.push(sv('text', { x: L + PW - 6, y: o.mode === 'split' ? T + PH - 6 : T + 13, 'text-anchor': 'end', text: o.unit.toUpperCase() }));

    gAxis.replaceChildren(...axis);
    gData.replaceChildren(...data);
    lay = Object.assign(g0, { y, zeroY, yInv });
    drawHover();
    resetBtn.disabled = view[0] <= 0 && view[1] >= span;
    drawWindow();
  }

  function hline(py, L, PW, label) {
    const yy = Math.round(py) + 0.5;
    return sv('g', null,
      sv('line', { class: 'grid', x1: L, x2: L + PW, y1: yy, y2: yy }),
      sv('text', { x: L - 6, y: yy + 3.5, 'text-anchor': 'end', text: label }));
  }

  /* ---- Hover readout ---- */
  function valueAt(s, t) {
    const i = clamp(Math.floor(t / s.step), 0, s.values.length - 1);
    return s.values[i] || 0;
  }
  function drawHover() {
    if (!lay) return;
    const narrow = root.classList.contains('is-narrow');
    if (hover == null && !narrow) { gOver.replaceChildren(drag && drag.box ? drag.box : ''); read.hidden = true; return; }
    const t = hover == null ? defaultMoment() : clamp(hover, 0, span - 0.001);
    const snap = Math.floor(t / o.step) * o.step;
    const mid = snap + o.step / 2;
    const nodes = [];
    if (hover != null && mid >= view[0] && mid <= view[1]) {
      const px = Math.round(lay.x(mid)) + 0.5;
      nodes.push(sv('line', { class: 'cross', x1: px, x2: px, y1: lay.T, y2: lay.T + lay.PH }));
      if (o.mode === 'lines') {
        for (const g of groups) for (const s of live(g)) nodes.push(sv('circle', { class: 'cross-dot', cx: px, cy: lay.y(valueAt(s, mid)), r: 3.5, style: `fill:${s.color}` }));
      }
      const label = clock(snap);
      const tw = label.length * 6.4 + 10;
      const tx = clamp(px - tw / 2, lay.L, lay.L + lay.PW - tw);
      nodes.push(sv('rect', { class: 'cross-tab', x: tx, y: lay.T + lay.PH + 4, width: tw, height: 15 }));
      nodes.push(sv('text', { class: 'cross-tab-t', x: tx + tw / 2, y: lay.T + lay.PH + 15, 'text-anchor': 'middle', text: label }));
    }
    if (drag && drag.box) nodes.push(drag.box);
    gOver.replaceChildren(...nodes);

    // Readout plate.
    const kids = [el('h4', { text: o.step >= 5 ? `${clock(snap)} to ${clock(snap + o.step)}` : clock(snap) })];
    const dl = el('dl');
    for (const g of groups) {
      const vis = live(g);
      if (!vis.length) continue;
      if (o.mode === 'split') {
        const sum = vis.reduce((a, s) => a + valueAt(s, mid), 0);
        dl.append(el('div', { class: 'is-total', style: `--c:${g.ink}` }, el('span', { text: g.name }), el('span', { text: o.fmt(sum) })));
      }
      const rows = o.mode === 'split' ? vis.slice().sort((a, b) => valueAt(b, mid) - valueAt(a, mid)) : vis;
      for (const s of rows) dl.append(el('dt', null, el('i', { style: `--c:${s.color}` }), el('span', { text: s.name })), el('dd', { text: o.fmt(valueAt(s, mid)) }));
    }
    kids.push(dl);
    if (hover == null) kids.unshift(el('div', { class: 'ink-label', text: o.restLabel || 'Busiest moment' }));
    read.replaceChildren(...kids);
    read.hidden = false;
    if (!narrow) {
      const px = lay.x(mid);
      const rw = read.offsetWidth || 200;
      const left = px + 14 + rw > W - 4 ? px - 14 - rw : px + 14;
      read.style.left = `${clamp(left, 2, Math.max(2, W - rw - 2))}px`;
    } else {
      read.style.left = '';
    }
  }
  function defaultMoment() {
    let best = 0; let at = 0;
    const n = Math.floor(span / o.step);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (const g of groups) for (const s of live(g)) sum += valueAt(s, (i + 0.5) * o.step);
      if (sum > best) { best = sum; at = i; }
    }
    return (at + 0.5) * o.step;
  }

  /* ---- View ---- */
  const minSpan = () => Math.min(span, Math.max(o.step * 6, 30));
  function setView(a, b, animate, fromLink) {
    let w = clamp(b - a, minSpan(), span);
    let na = clamp(a, 0, span - w);
    const target = [na, na + w];
    cancelAnimationFrame(tween);
    if (animate && !REDUCED) {
      const from = view.slice(); const t0 = performance.now();
      const run = (now) => {
        const p = clamp((now - t0) / 380, 0, 1); const e = ease(p);
        view = [from[0] + (target[0] - from[0]) * e, from[1] + (target[1] - from[1]) * e];
        draw();
        if (p < 1) tween = requestAnimationFrame(run);
      };
      tween = requestAnimationFrame(run);
    } else {
      view = target;
      ask();
    }
    if (!fromLink && o.link) o.link.view(api, target[0], target[1]);
  }
  function zoomAt(t, factor) {
    const w = clamp((view[1] - view[0]) * factor, minSpan(), span);
    const f = (t - view[0]) / (view[1] - view[0]);
    setView(t - f * w, t - f * w + w);
  }
  function setHover(t, fromLink) {
    hover = t;
    drawHover();
    if (!fromLink && o.link) o.link.hover(api, t);
  }
  const reset = () => setView(0, span, true);

  /* ---- Pointer, wheel, keys ---- */
  const local = (e) => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const inPlot = (p) => lay && p.x >= lay.L - 2 && p.x <= lay.L + lay.PW + 2;

  svg.addEventListener('pointerdown', (e) => {
    if (!lay) return;
    const p = local(e);
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { svg.setPointerCapture(e.pointerId); } catch (_) { /* a synthetic pointer has no capture */ }
    pointers.set(e.pointerId, p);
    cancelAnimationFrame(tween);
    if (e.pointerType === 'mouse') {
      if (!inPlot(p)) return;
      drag = e.shiftKey ? { type: 'pan', x0: p.x, view0: view.slice() } : { type: 'box', x0: p.x, x1: p.x, box: null };
    } else if (pointers.size === 1) {
      drag = { type: 'scrub' };
      setHover(lay.tAt(clamp(p.x, lay.L, lay.L + lay.PW)));
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const mid = (a.x + b.x) / 2;
      drag = { type: 'pinch', d0: Math.max(24, Math.abs(a.x - b.x)), t0: lay.tAt(mid), span0: view[1] - view[0] };
      setHover(null);
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!lay) return;
    const p = local(e);
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, p);
    if (!drag) {
      if (e.pointerType === 'mouse') setHover(inPlot(p) ? lay.tAt(clamp(p.x, lay.L, lay.L + lay.PW)) : null);
      return;
    }
    if (drag.type === 'box') {
      drag.x1 = clamp(p.x, lay.L, lay.L + lay.PW);
      const x0 = Math.min(drag.x0, drag.x1); const w = Math.abs(drag.x1 - drag.x0);
      drag.box = w > 4 ? sv('rect', { class: 'box', x: Math.round(x0) + 0.5, y: lay.T + 0.5, width: w, height: lay.PH - 1 }) : null;
      hover = lay.tAt(drag.x1);
      drawHover();
    } else if (drag.type === 'pan') {
      const dt = ((p.x - drag.x0) / lay.PW) * (drag.view0[1] - drag.view0[0]);
      setView(drag.view0[0] - dt, drag.view0[1] - dt);
    } else if (drag.type === 'scrub') {
      setHover(lay.tAt(clamp(p.x, lay.L, lay.L + lay.PW)));
    } else if (drag.type === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.max(24, Math.abs(a.x - b.x));
      const mid = (a.x + b.x) / 2;
      const w = clamp(drag.span0 * (drag.d0 / d), minSpan(), span);
      const start = drag.t0 - ((mid - lay.L) / lay.PW) * w;
      setView(start, start + w);
    }
  });
  function lift(e) {
    const had = drag;
    pointers.delete(e.pointerId);
    if (!had) return;
    if (had.type === 'box') {
      drag = null;
      const w = Math.abs(had.x1 - had.x0);
      if (w > 5) {
        setView(lay.tAt(Math.min(had.x0, had.x1)), lay.tAt(Math.max(had.x0, had.x1)), true);
      } else if (e.type === 'pointerup' && o.onPick) {
        o.onPick(Math.floor(lay.tAt(had.x0) / o.step) * o.step);
      }
      drawHover();
    } else if (had.type === 'pinch') {
      // A finger still down after a pinch does nothing until it is lifted too.
      drag = pointers.size ? { type: 'idle' } : null;
    } else if (!pointers.size) {
      if (had.type === 'scrub' && e.type === 'pointerup' && o.onPick && hover != null) o.onPick(Math.floor(hover / o.step) * o.step);
      drag = null;
    }
  }
  svg.addEventListener('pointerup', lift);
  svg.addEventListener('pointercancel', lift);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !drag) setHover(null); });
  svg.addEventListener('dblclick', reset);
  svg.addEventListener('wheel', (e) => {
    if (!lay) return;
    const p = local(e);
    if (!inPlot(p)) return;
    e.preventDefault();
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      const dt = (e.deltaX / lay.PW) * (view[1] - view[0]);
      setView(view[0] + dt, view[1] + dt);
    } else {
      const unit = e.deltaMode === 1 ? 18 : 1;
      zoomAt(lay.tAt(p.x), Math.exp(clamp(e.deltaY * unit, -240, 240) * 0.0016));
    }
    hover = lay.tAt(p.x);
  }, { passive: false });
  svg.addEventListener('keydown', (e) => {
    const w = view[1] - view[0];
    const at = hover == null ? (view[0] + view[1]) / 2 : hover;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const t = clamp(at + (e.key === 'ArrowLeft' ? -1 : 1) * o.step * (e.shiftKey ? 6 : 1), 0, span - 1);
      if (t < view[0] || t > view[1]) setView(t - w / 2, t + w / 2);
      setHover(t);
    } else if (e.key === '+' || e.key === '=') zoomAt(at, 0.7);
    else if (e.key === '-' || e.key === '_') zoomAt(at, 1 / 0.7);
    else if (e.key === '0' || e.key === 'Escape') { reset(); setHover(null); } else return;
    e.preventDefault();
  });
  resetBtn.addEventListener('click', reset);

  /* ---- Overview strip ---- */
  let oPath = null; let oWin = null; let oL = null; let oR = null;
  function drawOverview() {
    if (!groups || W < 80) return;
    const PW = W - M.l - M.r; const OH = 34; const L = M.l;
    over.setAttribute('viewBox', `0 0 ${W} ${OH}`);
    const n = Math.floor(span / o.step);
    const cols = Math.max(20, Math.floor(PW / 2));
    const per = n / cols;
    const ups = new Float64Array(cols); const dns = new Float64Array(cols);
    let peak = 1;
    for (let c = 0; c < cols; c++) {
      const i0 = Math.floor(c * per); const i1 = Math.max(i0 + 1, Math.floor((c + 1) * per));
      let u = 0; let d = 0;
      for (let i = i0; i < i1; i++) {
        const t = (i + 0.5) * o.step;
        if (o.mode === 'split') {
          let a = 0; let b = 0;
          for (const s of live(groups[0])) a += valueAt(s, t);
          if (groups[1]) for (const s of live(groups[1])) b += valueAt(s, t);
          u = Math.max(u, a); d = Math.max(d, b);
        } else {
          for (const g of groups) for (const s of live(g)) u = Math.max(u, valueAt(s, t));
        }
      }
      ups[c] = u; dns[c] = d; peak = Math.max(peak, u, d);
    }
    const sorted = [...ups, ...dns].filter((v) => v > 0).sort((a, b) => a - b);
    const q = sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.98)] : peak;
    if (peak > q * 1.8) peak = q * 1.35;
    const split = o.mode === 'split' && groups[1];
    const zero = split ? OH / 2 : OH - 2;
    const k = (split ? OH / 2 - 2 : OH - 5) / peak;
    let d = '';
    for (let c = 0; c < cols; c++) d += `${c ? 'L' : 'M'}${(L + (c / (cols - 1)) * PW).toFixed(1)} ${(zero - Math.min(ups[c], peak) * k).toFixed(1)}`;
    for (let c = cols - 1; c >= 0; c--) d += `L${(L + (c / (cols - 1)) * PW).toFixed(1)} ${(zero + Math.min(dns[c], peak) * k).toFixed(1)}`;
    oPath = sv('path', { class: 'sil', d: `${d}Z` });
    oL = sv('rect', { class: 'shade', y: 0, height: OH });
    oR = sv('rect', { class: 'shade', y: 0, height: OH });
    oWin = sv('rect', { class: 'win', y: 0.5, height: OH - 1 });
    over.replaceChildren(sv('line', { class: 'edge', x1: L, x2: L + PW, y1: OH - 0.5, y2: OH - 0.5 }), oPath, oL, oR, oWin);
    drawWindow();
  }
  function drawWindow() {
    if (!oWin) return;
    const PW = W - M.l - M.r; const L = M.l;
    const a = L + (view[0] / span) * PW; const b = L + (view[1] / span) * PW;
    oWin.setAttribute('x', Math.round(a) + 0.5); oWin.setAttribute('width', Math.max(3, b - a - 1));
    oL.setAttribute('x', L); oL.setAttribute('width', Math.max(0, a - L));
    oR.setAttribute('x', b); oR.setAttribute('width', Math.max(0, L + PW - b));
    over.setAttribute('aria-valuenow', Math.round(view[0]));
  }
  let oDrag = null;
  over.addEventListener('pointerdown', (e) => {
    const r = over.getBoundingClientRect();
    const PW = W - M.l - M.r;
    const t = clamp(((e.clientX - r.left - M.l) / PW) * span, 0, span);
    const w = view[1] - view[0];
    if (t < view[0] || t > view[1]) setView(t - w / 2, t + w / 2);
    oDrag = { x0: e.clientX, view0: [clamp(t < view[0] || t > view[1] ? t - w / 2 : view[0], 0, span - w)] };
    oDrag.view0[1] = oDrag.view0[0] + w;
    try { over.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer */ }
    cancelAnimationFrame(tween);
  });
  over.addEventListener('pointermove', (e) => {
    if (!oDrag) return;
    const dt = ((e.clientX - oDrag.x0) / (W - M.l - M.r)) * span;
    setView(oDrag.view0[0] + dt, oDrag.view0[1] + dt);
  });
  const oEnd = () => { oDrag = null; };
  over.addEventListener('pointerup', oEnd);
  over.addEventListener('pointercancel', oEnd);

  /* ---- Size and entry ---- */
  function resize() {
    const r = svg.getBoundingClientRect();
    if (!r.width) return;
    W = r.width; H = r.height;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    root.classList.toggle('is-narrow', W < 620);
    draw();
    drawOverview();
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(svg);

  function enter() {
    if (REDUCED || reveal >= 1) { reveal = 1; ask(); return; }
    const t0 = performance.now();
    const run = (now) => {
      reveal = clamp((now - t0) / 900, 0, 1);
      reveal = 1 - Math.pow(1 - reveal, 2);
      draw();
      if (reveal < 1) requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
  }

  const api = {
    el: root, setData, setView, setHover, reset, resize, enter,
    get view() { return view.slice(); },
    get span() { return span; },
    destroy() { if (ro) ro.disconnect(); if (o.link) o.link.leave(api); cancelAnimationFrame(tween); cancelAnimationFrame(frame); root.remove(); },
  };
  setData(opts);
  if (o.link) o.link.join(api);
  resize();
  return api;
}
