/* Ink chart engine.
 *
 * The site's own canvas chart drawer. It replaces the vendored Chart.js,
 * its zoom plugin and Hammer, and reads the same chart descriptions the
 * pages already write (`new Chart(canvas, { type, data, options, plugins })`),
 * so each chart's data wiring and behaviour stay where they are.
 *
 * It draws in the ink look: flat colour, hairline rules, Martian Mono labels,
 * no shadow, no easing. It keeps every interaction the old charts had and
 * adds pinch zoom on touch screens:
 *
 *   hover readout (HTML plate, or the page's own handler via tooltip.external)
 *   wheel zoom, drag-box zoom, drag or Shift+drag pan, pinch zoom, one-finger pan
 *   resetZoom(), zoomScale() and the onZoom / onPan callbacks (linked lanes)
 *   click a point or bar (options.onClick), click a legend entry to hide a series
 *   plugin hooks: beforeDatasetsDraw, afterDatasetsDraw, afterDraw, afterEvent
 *
 * Chart kinds: line, bar (vertical, horizontal, stacked, floating), scatter,
 * mixed, radar and doughnut. Axes: category and linear.
 *
 * Classic script, no imports: it defines window.Chart and window.ChartZoom.
 */
(function (global) {
  'use strict';

  var instances = {};
  var seq = 0;
  var registered = [];
  var defaults = {
    color: null,
    borderColor: null,
    animation: { duration: 0, easing: 'linear' },
    font: { family: null, size: 11 },
  };

  // ---------- small helpers ----------

  function css(name, fb) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name);
    v = v ? v.trim() : '';
    return v || fb;
  }
  function inks() {
    return {
      ink: css('--ink', '#ece6d6'),
      page: css('--page', '#0f0f0d'),
      dim: css('--dim', '#8d897a'),
      faint: css('--faint', '#5a574d'),
      rule: css('--rule', '#2b2a25'),
      mono: css('--f-mono', "'Martian Mono', ui-monospace, monospace"),
    };
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function val() {
    for (var i = 0; i < arguments.length; i++) if (arguments[i] !== undefined && arguments[i] !== null) return arguments[i];
    return undefined;
  }
  function resolve(v, ctx, i) {
    if (typeof v === 'function') { try { return v(ctx); } catch (e) { return undefined; } }
    if (Array.isArray(v)) return v.length ? v[i % v.length] : undefined;
    return v;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pf(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function visibleColor(c) { return !!c && c !== 'transparent' && c !== 'rgba(0,0,0,0)' && c !== 'rgba(0, 0, 0, 0)'; }
  function lines(v) {
    if (v === undefined || v === null || v === '') return [];
    if (Array.isArray(v)) { var out = []; v.forEach(function (x) { out = out.concat(lines(x)); }); return out; }
    return String(v).split('\n');
  }
  function niceNum(x) {
    if (!(x > 0)) return 1;
    var e = Math.floor(Math.log10(x));
    var f = x / Math.pow(10, e);
    var n = f <= 1.0000001 ? 1 : f <= 2.0000001 ? 2 : f <= 5.0000001 ? 5 : 10;
    return n * Math.pow(10, e);
  }
  function tidy(x) { return Math.round(x * 1e10) / 1e10; }
  function fmtNum(v, spacing) {
    if (!isNum(v)) return '';
    var d = 3;
    if (spacing > 0) d = clamp(-Math.floor(Math.log10(spacing) + 1e-9), 0, 6);
    return v.toLocaleString('en-US', { maximumFractionDigits: d });
  }

  // ---------- the readout plate (for charts without their own handler) ----------

  var tipEl = null;
  var tipOwner = null;
  function tipNode() {
    if (tipEl) return tipEl;
    tipEl = document.createElement('div');
    tipEl.className = 'ink-chart-tip';
    tipEl.setAttribute('role', 'status');
    tipEl.style.cssText = 'position:fixed;z-index:2000;left:0;top:0;display:none;pointer-events:none;' +
      'background:var(--ink);color:var(--page);font:400 11px/1.45 var(--f-mono);font-stretch:75%;' +
      'padding:6px 9px;max-width:320px;white-space:pre-wrap;';
    document.body.appendChild(tipEl);
    global.addEventListener('scroll', function () { hideTip(null); }, { passive: true, capture: true });
    return tipEl;
  }
  function hideTip(owner) {
    if (!tipEl) return;
    if (owner && tipOwner !== owner) return;
    tipEl.style.display = 'none';
    tipOwner = null;
  }
  function showTip(chart, model) {
    var el = tipNode();
    el.textContent = '';
    function row(text, color, bold, dimmed) {
      var d = document.createElement('div');
      if (bold) d.style.fontWeight = '700';
      if (dimmed) d.style.opacity = '0.75';
      if (color) {
        var sw = document.createElement('span');
        sw.style.cssText = 'display:inline-block;width:8px;height:8px;margin-right:7px;vertical-align:baseline;outline:1px solid var(--page);';
        sw.style.background = color;
        d.appendChild(sw);
      }
      d.appendChild(document.createTextNode(text));
      el.appendChild(d);
    }
    model.title.forEach(function (t) { row(t, null, true); });
    model.body.forEach(function (b, i) {
      var c = model.labelColors[i] || {};
      b.lines.forEach(function (t) { row(t, c.backgroundColor || c.borderColor); });
    });
    model.afterBody.forEach(function (t) { row(t, null, false, true); });
    if (!el.firstChild) { hideTip(chart); return; }
    el.style.display = 'block';
    tipOwner = chart;
    var r = chart.canvas.getBoundingClientRect();
    var w = el.offsetWidth, h = el.offsetHeight;
    var x = r.left + model.caretX + 14;
    if (x + w > global.innerWidth - 6) x = r.left + model.caretX - 14 - w;
    var y = r.top + model.caretY - h / 2;
    x = clamp(x, 6, Math.max(6, global.innerWidth - w - 6));
    y = clamp(y, 6, Math.max(6, global.innerHeight - h - 6));
    el.style.left = Math.round(x) + 'px';
    el.style.top = Math.round(y) + 'px';
  }

  // ---------- Chart ----------

  function Chart(item, config) {
    var canvas = item && item.canvas ? item.canvas : item;
    if (typeof canvas === 'string') canvas = document.getElementById(canvas);
    if (!canvas || !canvas.getContext) throw new Error('Chart: no canvas');
    var old = canvas.__inkChart;
    if (old) old.destroy();
    this.id = seq++;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.config = config = config || {};
    this.data = config.data || (config.data = {});
    if (!this.data.datasets) this.data.datasets = [];
    this.options = config.options || (config.options = {});
    this.scales = {};
    this.chartArea = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    this.width = 0;
    this.height = 0;
    this._vis = {};
    this._hiddenIdx = {};
    this._metas = [];
    this._active = [];
    this._legendHits = [];
    this._z = null;
    this._drag = null;
    this._swallow = false;
    this._tipOn = false;
    this._init = {
      w: canvas.getAttribute('width'), h: canvas.getAttribute('height'),
      sw: canvas.style.width, sh: canvas.style.height, sd: canvas.style.display,
      ta: canvas.style.touchAction, cur: canvas.style.cursor,
    };
    this._attrW = pf(this._init.w) || 300;
    this._attrH = pf(this._init.h) || 150;
    instances[this.id] = this;
    canvas.__inkChart = this;
    canvas.style.display = 'block';
    canvas.style.boxSizing = 'border-box';
    this._bind();
    this.update();
  }

  Chart.instances = instances;
  Chart.defaults = defaults;
  Chart.version = 'ink';
  Chart.register = function () {
    for (var i = 0; i < arguments.length; i++) {
      var p = arguments[i];
      if (p && typeof p === 'object' && registered.indexOf(p) < 0) registered.push(p);
    }
  };
  Chart.unregister = function (p) { var i = registered.indexOf(p); if (i >= 0) registered.splice(i, 1); };
  Chart.getChart = function (x) {
    if (typeof x === 'string') x = document.getElementById(x);
    if (x && x.canvas && !x.getContext) x = x.canvas;
    return (x && x.__inkChart) || undefined;
  };

  var P = Chart.prototype;

  P._kind = function () {
    var t = this.config.type;
    if (t === 'radar') return 'radar';
    if (t === 'doughnut' || t === 'pie') return 'round';
    return 'xy';
  };

  P._plugins = function () {
    var po = this.options.plugins || {};
    return registered.concat(this.config.plugins || []).filter(function (p) { return p && !(p.id && po[p.id] === false); });
  };
  P._hook = function (name, args) {
    var self = this, po = this.options.plugins || {};
    this._plugins().forEach(function (p) {
      if (typeof p[name] === 'function') p[name](self, args || {}, (p.id && po[p.id]) || {});
    });
  };

  // ---------- size ----------

  P._measure = function () {
    var c = this.canvas, o = this.options, par = c.parentNode;
    var round = this._kind() !== 'xy';
    var w, h;
    if (o.responsive === false || !par || !par.clientWidth && !par.clientHeight && !par.getClientRects) {
      w = this._attrW; h = this._attrH;
    } else {
      var cs = getComputedStyle(par);
      var pw = par.clientWidth - pf(cs.paddingLeft) - pf(cs.paddingRight);
      var ph = par.clientHeight - pf(cs.paddingTop) - pf(cs.paddingBottom);
      var ccs = getComputedStyle(c);
      var mw = ccs.maxWidth, mh = ccs.maxHeight;
      var maxW = !mw || mw === 'none' ? Infinity : (mw.indexOf('%') > 0 ? pw * pf(mw) / 100 : pf(mw));
      var maxH = !mh || mh === 'none' ? Infinity : (mh.indexOf('%') > 0 ? ph * pf(mh) / 100 : pf(mh));
      w = Math.min(pw, maxW);
      if (o.maintainAspectRatio === false) {
        h = Math.min(ph, maxH);
      } else {
        var ar = o.aspectRatio || (round ? 1 : 2);
        h = w / ar;
        if (h > maxH) { h = maxH; w = h * ar; }
      }
    }
    return { w: Math.max(0, Math.floor(w)), h: Math.max(0, Math.floor(h)) };
  };

  P._applySize = function () {
    var s = this._measure(), c = this.canvas;
    var dpr = global.devicePixelRatio || 1;
    this.width = s.w; this.height = s.h;
    if (!s.w || !s.h) return false;
    var bw = Math.round(s.w * dpr), bh = Math.round(s.h * dpr);
    if (c.width !== bw) c.width = bw;
    if (c.height !== bh) c.height = bh;
    c.style.width = s.w + 'px';
    c.style.height = s.h + 'px';
    this._dpr = dpr;
    return true;
  };

  P.resize = function () {
    var s = this._measure();
    if (s.w === this.width && s.h === this.height) return;
    if (typeof this.options.onResize === 'function') {
      try { this.options.onResize(this, { width: s.w, height: s.h }); } catch (e) { /* page hook */ }
    }
    this.update('resize');
  };

  // ---------- text ----------

  P._font = function (size, weight) {
    var ctx = this.ctx;
    ctx.font = (weight ? weight + ' ' : '') + (size || 11) + 'px ' + this._ink.mono;
    if ('fontStretch' in ctx) { try { ctx.fontStretch = 'condensed'; } catch (e) { /* older engines */ } }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  };
  P._textW = function (s) { return this.ctx.measureText(String(s)).width; };

  // ---------- data ----------

  P._parse = function () {
    var self = this, d = this.data, root = this.config.type, horiz = this.options.indexAxis === 'y';
    this._metas = d.datasets.map(function (ds, i) {
      var type = ds.type || root || 'line';
      var hidden = self._vis[i] === undefined ? ds.hidden === true : self._vis[i] === false;
      var m = { index: i, type: type, dataset: ds, order: ds.order || 0, hidden: hidden, data: [], _parsed: [], label: ds.label };
      m.xAxisID = ds.xAxisID || 'x';
      m.yAxisID = ds.yAxisID || 'y';
      m.iAxisID = horiz ? m.yAxisID : m.xAxisID;
      m.vAxisID = horiz ? m.xAxisID : m.yAxisID;
      var data = ds.data || [];
      for (var j = 0; j < data.length; j++) {
        var r = data[j], p;
        if (r === null || r === undefined) p = { i: j, v: null };
        else if (Array.isArray(r)) p = { i: j, v: +r[1], lo: +r[0], float: true };
        else if (typeof r === 'object') p = horiz ? { i: r.y, v: r.x } : { i: r.x, v: r.y };
        else p = { i: j, v: +r };
        p.j = j;
        p.skip = !isNum(p.v) || !isNum(p.i);
        m._parsed.push(p);
      }
      return m;
    });
  };

  P._sorted = function () {
    return this._metas.slice().sort(function (a, b) { return (a.order - b.order) || (a.index - b.index); });
  };

  // ---------- axes ----------

  function Scale(chart, def) {
    this.chart = chart;
    this.id = def.id;
    this.axis = def.axis;
    this.type = def.type;
    this.options = def.opts;
    this.position = def.position;
    this._def = def;
    this._offset = false;
    this.min = 0; this.max = 1;
    this.ticks = [];
    this.left = this.right = this.top = this.bottom = this.width = this.height = 0;
  }
  Scale.prototype._len = function () { return this.axis === 'x' ? this.right - this.left : this.bottom - this.top; };
  Scale.prototype.getPixelForValue = function (v) {
    if (this.type === 'category' && typeof v !== 'number') {
      var k = (this.chart.data.labels || []).indexOf(v);
      v = k < 0 ? NaN : k;
    }
    var a = this.axis === 'x' ? this.left : this.top, len = this._len(), f;
    if (this.type === 'category') {
      var n = this.max - this.min;
      f = this._offset ? (v - this.min + 0.5) / (n + 1) : (n > 0 ? (v - this.min) / n : 0.5);
    } else {
      f = this.max === this.min ? 0.5 : (v - this.min) / (this.max - this.min);
      if (this.axis === 'y') f = 1 - f;
    }
    return a + f * len;
  };
  Scale.prototype.getValueForPixel = function (px) {
    var a = this.axis === 'x' ? this.left : this.top, len = this._len() || 1;
    var f = (px - a) / len;
    if (this.type === 'category') {
      var n = this.max - this.min;
      return Math.round(this._offset ? f * (n + 1) - 0.5 + this.min : f * n + this.min);
    }
    if (this.axis === 'y') f = 1 - f;
    return this.min + f * (this.max - this.min);
  };
  Scale.prototype.getLabelForValue = function (v) {
    if (this.type === 'category') {
      var l = (this.chart.data.labels || [])[v];
      return l === undefined ? '' : l;
    }
    return fmtNum(v, this._spacing);
  };
  Scale.prototype._count = function () {
    var n = (this.chart.data.labels || []).length;
    this._def.metas.forEach(function (m) { n = Math.max(n, m._parsed.length); });
    return n;
  };
  Scale.prototype.buildTicks = function (len) {
    var o = this.options, t = o.ticks || {}, def = this._def, self = this;
    var fs = (t.font && t.font.size) || 11;
    this._fs = fs;
    if (this.type === 'category') {
      var n = this._count();
      var mn = isNum(o.min) ? Math.round(o.min) : 0, mx = isNum(o.max) ? Math.round(o.max) : n - 1;
      mn = clamp(mn, 0, Math.max(0, n - 1)); mx = clamp(mx, mn, Math.max(mn, n - 1));
      this.min = mn; this.max = mx;
      this._offset = o.offset !== undefined ? !!o.offset : (def.hasBar || this.axis === 'y');
      this.ticks = [];
      if (n) for (var i = mn; i <= mx; i++) this.ticks.push({ value: i });
      this._spacing = 1;
    } else {
      var dmin = def.dmin, dmax = def.dmax;
      var uMin = isNum(o.min) ? o.min : null, uMax = isNum(o.max) ? o.max : null;
      var baz = o.beginAtZero !== undefined ? o.beginAtZero : (def.hasBar && !def.isIndex);
      var min = uMin !== null ? uMin : dmin, max = uMax !== null ? uMax : dmax;
      if (uMin === null && isNum(o.suggestedMin)) min = isNum(min) ? Math.min(min, o.suggestedMin) : o.suggestedMin;
      if (uMax === null && isNum(o.suggestedMax)) max = isNum(max) ? Math.max(max, o.suggestedMax) : o.suggestedMax;
      if (!isNum(min) && !isNum(max)) { min = 0; max = 1; }
      else if (!isNum(min)) min = max - 1;
      else if (!isNum(max)) max = min + 1;
      if (baz) { if (uMin === null && min > 0) min = 0; if (uMax === null && max < 0) max = 0; }
      if (min >= max) {
        if (uMax === null) max = min + 1; else if (uMin === null) min = max - 1; else max = min + 1e-9;
      }
      var horiz = this.axis === 'x';
      var room = horiz ? Math.ceil(len / 44) : Math.ceil(len / (fs * 2.4));
      var limit = Math.max(2, Math.min(t.maxTicksLimit || 11, room));
      var unit = t.stepSize > 0 ? t.stepSize : 1;
      var spaces = limit - 1;
      var spacing = t.stepSize > 0 ? Math.max(1, Math.ceil(tidy((max - min) / spaces / unit))) * unit : niceNum((max - min) / spaces);
      if (t.stepSize > 0) spacing = niceNum(tidy((max - min) / spaces / unit)) * unit;
      if (t.stepSize > 0 && spacing < unit) spacing = unit;
      if (!(t.stepSize > 0) && isNum(t.precision)) {
        var fct = Math.pow(10, t.precision);
        spacing = Math.ceil(tidy(spacing * fct)) / fct;
      }
      var lo = Math.floor(tidy(min / spacing)) * spacing, hi = Math.ceil(tidy(max / spacing)) * spacing;
      if (tidy((hi - lo) / spacing) > spaces + 1e-9) {
        spacing = niceNum(tidy((hi - lo) / spaces / unit)) * unit;
        lo = Math.floor(tidy(min / spacing)) * spacing; hi = Math.ceil(tidy(max / spacing)) * spacing;
      }
      var first = uMin !== null ? min : lo, last = uMax !== null ? max : hi;
      var out = [first], near = spacing * 0.3;
      for (var k = Math.ceil(tidy(first / spacing)); k * spacing < last - 1e-9 && out.length < 400; k++) {
        var tv = tidy(k * spacing);
        if (tv <= first + 1e-9) continue;
        if ((uMin !== null && tv - first < near) || (uMax !== null && last - tv < near)) continue;
        out.push(tv);
      }
      out.push(last);
      this.min = first; this.max = last;
      this._spacing = spacing;
      this._offset = false;
      this.ticks = out.map(function (v) { return { value: tidy(v) }; });
    }
    if (typeof o.afterBuildTicks === 'function') { try { o.afterBuildTicks(this); } catch (e) { /* page hook */ } }
    var cb = t.callback, list = this.ticks;
    list.forEach(function (tk, idx) {
      var lab;
      if (typeof cb === 'function') {
        try { lab = cb.call(self, tk.value, idx, list); } catch (e) { lab = ''; }
        if (lab === undefined || lab === null) { tk.hide = true; lab = ''; }
      } else lab = self.getLabelForValue(tk.value);
      tk.label = lab;
      tk._lines = lines(lab);
    });
  };
  // Decide which tick labels are drawn so they do not run into each other.
  Scale.prototype.thin = function () {
    var c = this.chart, t = this.options.ticks || {}, list = this.ticks.filter(function (k) { return !k.hide; });
    var fs = this._fs, len = this._len(), self = this;
    c._font(fs);
    var maxW = 0, maxL = 1;
    list.forEach(function (k) {
      k._w = 0;
      k._lines.forEach(function (s) { k._w = Math.max(k._w, c._textW(s)); });
      maxW = Math.max(maxW, k._w); maxL = Math.max(maxL, k._lines.length);
      k.show = true;
    });
    this._maxW = maxW; this._maxL = maxL; this._rot = 0;
    if (!list.length) return;
    var need = this.axis === 'x' ? maxW + 8 : fs * maxL * 1.25 + 2;
    if (this.type === 'category') {
      var n = this.max - this.min + 1;
      var slot = len / Math.max(1, this._offset ? n : n - 1 || 1);
      var step = 1;
      if (t.autoSkip !== false) {
        if (slot > 0 && need > slot) step = Math.ceil(need / slot);
        if (t.maxTicksLimit > 0 && list.length / step > t.maxTicksLimit) step = Math.ceil(list.length / t.maxTicksLimit);
      } else if (this.axis === 'x' && slot > 0 && need > slot && (t.maxRotation === undefined || t.maxRotation > 0)) {
        this._rot = Math.min(t.maxRotation === undefined ? 50 : t.maxRotation, 60) * Math.PI / 180;
      }
      if (step > 1) list.forEach(function (k, i) { k.show = i % step === 0; });
    } else {
      // Linear: drop a label that would touch the one before it.
      var lastPx = null;
      var order = list.slice();
      order.forEach(function (k) {
        var px = self.getPixelForValue(k.value);
        var half = self.axis === 'x' ? k._w / 2 + 4 : fs * 0.65;
        if (lastPx !== null && Math.abs(px - lastPx.px) < half + lastPx.half) k.show = false;
        else lastPx = { px: px, half: half };
      });
    }
  };
  Scale.prototype.fit = function () {
    var o = this.options, t = o.ticks || {}, title = o.title || {};
    if (o.display === false) { this._size = 0; return 0; }
    var fs = this._fs, size = 0;
    var showTicks = t.display !== false;
    if (this.axis === 'x') {
      if (showTicks) size += 7 + (this._rot ? Math.sin(this._rot) * this._maxW + fs * 0.9 : this._maxL * fs * 1.25);
      else size += 2;
      if (title.display && title.text) size += ((title.font && title.font.size) || 10) + 9;
    } else {
      if (showTicks) size += this._maxW + 9 + (t.padding || 0);
      else size += 2;
      if (title.display && title.text) size += ((title.font && title.font.size) || 10) + 9;
    }
    size = Math.ceil(size);
    if (this.axis === 'x') this.height = size; else this.width = size;
    if (typeof o.afterFit === 'function') {
      try { o.afterFit(this); } catch (e) { /* page hook */ }
      size = this.axis === 'x' ? this.height : this.width;
    }
    this._size = size;
    return size;
  };

  P._scaleDefs = function () {
    var so = this.options.scales || {}, root = this.config.type, horiz = this.options.indexAxis === 'y';
    var defs = {};
    function def(id, isIndex) {
      if (defs[id]) return defs[id];
      var opts = so[id] || (so[id] = {});
      var axis = opts.axis || (id.charAt(0) === 'x' ? 'x' : 'y');
      var type = opts.type || (isIndex && root !== 'scatter' ? 'category' : 'linear');
      defs[id] = { id: id, opts: opts, axis: axis, type: type, isIndex: isIndex, metas: [], hasBar: false,
        position: opts.position || (axis === 'x' ? 'bottom' : 'left'), dmin: null, dmax: null };
      return defs[id];
    }
    if (!this.options.scales) this.options.scales = so;
    this._metas.forEach(function (m) {
      var a = def(m.iAxisID, true), b = def(m.vAxisID, false);
      a.metas.push(m); b.metas.push(m);
      if (m.type === 'bar') { a.hasBar = true; b.hasBar = true; }
      m._idef = a; m._vdef = b;
    });
    Object.keys(so).forEach(function (id) {
      if (id === 'r' || defs[id]) return;
      var ax = so[id].axis || (id.charAt(0) === 'x' ? 'x' : 'y');
      def(id, horiz ? ax === 'y' : ax === 'x');
    });
    if (!defs.x) def('x', !horiz);
    if (!defs.y) def('y', horiz);
    return defs;
  };

  P._stackAndLimits = function (defs) {
    var acc = {};
    function grow(d, v) {
      if (!isNum(v)) return;
      d.dmin = d.dmin === null ? v : Math.min(d.dmin, v);
      d.dmax = d.dmax === null ? v : Math.max(d.dmax, v);
    }
    // Bars that share a place on the index axis.
    Object.keys(defs).forEach(function (id) {
      var d = defs[id];
      if (!d.isIndex) return;
      var st = d.opts.stacked, stacks = [];
      d.metas.forEach(function (m) {
        if (m.type !== 'bar' || m.hidden) return;
        var s = m.dataset.stack;
        var own = st === false || (st === undefined && s === undefined);
        if (own || stacks.indexOf(s) === -1) stacks.push(s);
        m._slot = own ? stacks.length - 1 : stacks.indexOf(s);
      });
      d.slots = Math.max(1, stacks.length);
    });
    this._metas.forEach(function (m) {
      var vd = m._vdef, id = m._idef, ds = m.dataset;
      var s = vd.opts.stacked;
      var stacked = s === true || (s === undefined && ds.stack !== undefined);
      m._stacked = stacked;
      var key = vd.id + '|' + id.id + '|' + (ds.stack !== undefined ? ds.stack : m.type);
      m._parsed.forEach(function (p) {
        if (p.skip) return;
        if (stacked && !m.hidden) {
          var bag = acc[key] || (acc[key] = {});
          var a = bag[p.i] || (bag[p.i] = { pos: 0, neg: 0 });
          if (p.v >= 0) { p.base = a.pos; a.pos += p.v; p.end = a.pos; }
          else { p.base = a.neg; a.neg += p.v; p.end = a.neg; }
        } else {
          p.end = p.v;
          p.base = p.float ? p.lo : 0;
        }
        if (m.hidden) return;
        if (id.type === 'linear') grow(id, p.i);
        grow(vd, p.end);
        if (p.float) grow(vd, p.lo);
      });
    });
  };

  // ---------- legend ----------

  P._legendItems = function () {
    var self = this, o = (this.options.plugins || {}).legend || {}, lo = o.labels || {};
    var items;
    if (this._kind() === 'round') {
      var ds0 = this.data.datasets[0] || {};
      items = (this.data.labels || []).map(function (l, i) {
        return { text: String(l), index: i, hidden: !!self._hiddenIdx[i], fillStyle: resolve(ds0.backgroundColor, {}, i), strokeStyle: null };
      });
    } else {
      items = this._sorted().map(function (m) {
        var ds = m.dataset, c0 = { chart: self, raw: (ds.data || [])[0], dataIndex: 0, datasetIndex: m.index, dataset: ds };
        var bg = resolve(val(m.type === 'bar' ? undefined : ds.pointBackgroundColor, ds.backgroundColor), c0, 0);
        var bc = resolve(val(ds.borderColor, m.type === 'bar' ? undefined : ds.pointBorderColor), c0, 0);
        var liney = (m.type === 'line' || self._kind() === 'radar') && ds.showLine !== false;
        return { text: ds.label === undefined ? '' : String(ds.label), datasetIndex: m.index, hidden: m.hidden,
          fillStyle: liney && visibleColor(bc) ? bc : (visibleColor(bg) ? bg : bc), strokeStyle: bc,
          lineDash: ds.borderDash && ds.borderDash.length ? ds.borderDash : null, liney: liney };
      });
    }
    if (typeof lo.filter === 'function') items = items.filter(function (it) { try { return lo.filter(it, self.data); } catch (e) { return true; } });
    return items;
  };

  P._layoutLegend = function (box) {
    var o = (this.options.plugins || {}).legend || {}, lo = o.labels || {};
    this._legend = null; this._legendHits = [];
    if (o.display === false) return;
    var items = this._legendItems();
    if (!items.length) return;
    var fs = (lo.font && lo.font.size) || 11;
    var bw = Math.min(val(lo.boxWidth, 12), 14), pad = val(lo.padding, 10);
    this._font(fs);
    var rows = [[]], x = 0, maxW = box.r - box.l, self = this;
    items.forEach(function (it) {
      it.w = bw + 6 + self._textW(it.text);
      if (x > 0 && x + it.w > maxW) { rows.push([]); x = 0; }
      rows[rows.length - 1].push(it);
      x += it.w + pad + 6;
    });
    var rowH = fs + Math.max(6, pad);
    var h = rows.length * rowH + 4;
    var top = o.position === 'bottom' ? box.b - h + 4 : box.t;
    if (o.position === 'bottom') box.b -= h; else box.t += h;
    this._legend = { rows: rows, rowH: rowH, top: top, fs: fs, bw: bw, pad: pad, color: lo.color, l: box.l, r: box.r };
  };

  P._drawLegend = function () {
    var L = this._legend, ctx = this.ctx, I = this._ink, self = this;
    this._legendHits = [];
    if (!L) return;
    this._font(L.fs);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    L.rows.forEach(function (row, r) {
      var total = row.reduce(function (s, it) { return s + it.w; }, 0) + (row.length - 1) * (L.pad + 6);
      var x = L.l + Math.max(0, ((L.r - L.l) - total) / 2);
      var y = L.top + r * L.rowH + L.rowH / 2;
      row.forEach(function (it) {
        var b = L.bw;
        ctx.save();
        ctx.globalAlpha = it.hidden ? 0.35 : 1;
        if (it.liney && it.lineDash) {
          ctx.strokeStyle = it.strokeStyle || I.dim; ctx.lineWidth = 2; ctx.setLineDash(it.lineDash);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + b, y); ctx.stroke();
        } else {
          if (visibleColor(it.fillStyle)) { ctx.fillStyle = it.fillStyle; ctx.fillRect(x, y - b / 2 + 0.5, b, b - 1); }
          else { ctx.strokeStyle = it.strokeStyle || I.dim; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y - b / 2 + 1, b - 1, b - 2); }
        }
        ctx.fillStyle = L.color || defaults.color || I.dim;
        ctx.fillText(it.text, x + b + 6, y + 0.5);
        if (it.hidden) {
          ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.setLineDash([]);
          ctx.beginPath(); ctx.moveTo(x + b + 6, y); ctx.lineTo(x + it.w, y); ctx.stroke();
        }
        ctx.restore();
        self._legendHits.push({ x: x - 3, y: y - L.rowH / 2, w: it.w + 6, h: L.rowH, item: it });
        x += it.w + L.pad + 6;
      });
    });
  };

  // ---------- layout ----------

  P.update = function (mode) {
    if (!this.canvas) return;
    this._ink = inks();
    // A page that rewrites the axis range itself takes the chart out of zoom.
    if (this._z) {
      var zo = (this.options.scales || {})[this._z.id] || {};
      if (zo.min !== this._z.set.min || zo.max !== this._z.set.max) this._z = null;
    }
    this._parse();
    var sized = this._applySize();
    this._sized = sized;
    if (!sized) { this._active = []; return; }
    var kind = this._kind();
    var pad = (this.options.layout || {}).padding || 0;
    if (typeof pad === 'number') pad = { top: pad, right: pad, bottom: pad, left: pad };
    var box = { l: pad.left || 0, t: pad.top || 0, r: this.width - (pad.right || 0), b: this.height - (pad.bottom || 0) };
    this._layoutLegend(box);
    if (kind === 'xy') this._layoutXY(box);
    else if (kind === 'radar') this._layoutRadar(box);
    else this._layoutRound(box);
    // Keep the hover on the same data points across a redraw.
    var self = this;
    this._active = this._active.map(function (a) {
      var m = self._metas[a.datasetIndex];
      var el = m && !m.hidden && m.data[a.index];
      return el && !el.skip ? { datasetIndex: a.datasetIndex, index: a.index, element: el } : null;
    }).filter(Boolean);
    this.draw();
  };

  P._layoutXY = function (box) {
    var self = this, defs = this._scaleDefs();
    this._stackAndLimits(defs);
    var scales = {}, ids = Object.keys(defs);
    ids.forEach(function (id) { scales[id] = new Scale(self, defs[id]); });
    this.scales = scales;
    var area = { l: box.l + 40, r: box.r - 8, t: box.t + 8, b: box.b - 24 };
    for (var pass = 0; pass < 3; pass++) {
      var sum = { left: 0, right: 0, top: 0, bottom: 0 };
      ids.forEach(function (id) {
        var s = scales[id];
        if (s.axis === 'x') { s.left = area.l; s.right = area.r; } else { s.top = area.t; s.bottom = area.b; }
        s.buildTicks(Math.max(10, s._len()));
        s.thin();
        sum[s.position] = (sum[s.position] || 0) + s.fit();
      });
      // Room for a label that hangs past the end of its axis.
      var hang = { left: 0, right: 0, top: 0, bottom: 0 };
      ids.forEach(function (id) {
        var s = scales[id], t = s.options.ticks || {};
        if (s.options.display === false || t.display === false) return;
        var shown = s.ticks.filter(function (k) { return k.show && !k.hide; });
        if (!shown.length) return;
        if (s.axis === 'x' && !s._offset && !s._rot) {
          hang.left = Math.max(hang.left, shown[0]._w / 2 - (s.getPixelForValue(shown[0].value) - s.left));
          hang.right = Math.max(hang.right, shown[shown.length - 1]._w / 2 - (s.right - s.getPixelForValue(shown[shown.length - 1].value)));
        } else if (s.axis === 'x' && s._rot) {
          hang.left = Math.max(hang.left, Math.cos(s._rot) * shown[0]._w - (s.getPixelForValue(shown[0].value) - s.left));
        } else if (s.axis === 'y' && !s._offset) {
          hang.top = Math.max(hang.top, s._fs * 0.6); hang.bottom = Math.max(hang.bottom, s._fs * 0.6);
        }
      });
      area = {
        l: box.l + Math.max(sum.left, Math.ceil(hang.left) + 1),
        r: box.r - Math.max(sum.right, Math.ceil(hang.right) + 1),
        t: box.t + Math.max(sum.top, Math.ceil(hang.top) + 1),
        b: box.b - Math.max(sum.bottom, Math.ceil(hang.bottom) + 1),
      };
      if (area.r < area.l + 10) area.r = area.l + 10;
      if (area.b < area.t + 10) area.b = area.t + 10;
    }
    var edge = { left: area.l, right: area.r, top: area.t, bottom: area.b };
    ids.forEach(function (id) {
      var s = scales[id], sz = s._size || 0;
      if (s.axis === 'x') {
        s.left = area.l; s.right = area.r; s.width = area.r - area.l;
        if (s.position === 'top') { s.bottom = edge.top; s.top = edge.top - sz; edge.top -= sz; }
        else { s.top = edge.bottom; s.bottom = edge.bottom + sz; edge.bottom += sz; }
        s.height = sz;
      } else {
        s.top = area.t; s.bottom = area.b; s.height = area.b - area.t;
        if (s.position === 'right') { s.left = edge.right; s.right = edge.right + sz; edge.right += sz; }
        else { s.right = edge.left; s.left = edge.left - sz; edge.left -= sz; }
        s.width = sz;
      }
      s.buildTicks(Math.max(10, s._len()));
      s.thin();
    });
    this.chartArea = { left: area.l, right: area.r, top: area.t, bottom: area.b, width: area.r - area.l, height: area.b - area.t };
    this._elementsXY(defs);
  };

  P._elementsXY = function (defs) {
    var self = this, horiz = this.options.indexAxis === 'y', labels = this.data.labels || [];
    this._metas.forEach(function (m) {
      var is = self.scales[m.iAxisID], vs = self.scales[m.vAxisID], ds = m.dataset;
      m.iScale = is; m.vScale = vs; m.xScale = horiz ? vs : is; m.yScale = horiz ? is : vs;
      var vmin = vs.min, vmax = vs.max;
      var thick = 0, shift = 0;
      if (m.type === 'bar') {
        var slots = m._idef.slots || 1, step;
        if (is.type === 'category') step = is._len() / Math.max(1, is._offset ? (is.max - is.min + 1) : Math.max(1, is.max - is.min));
        else {
          // A linear axis has no slots: use the smallest gap between neighbours.
          var gap = Infinity, prev = null;
          m._parsed.forEach(function (p) { if (p.skip) return; if (prev !== null && p.i > prev) gap = Math.min(gap, p.i - prev); prev = p.i; });
          step = isFinite(gap) ? Math.abs(is.getPixelForValue(is.min + gap) - is.getPixelForValue(is.min)) : is._len() / 10;
        }
        var cat = val(ds.categoryPercentage, 0.8), barp = val(ds.barPercentage, 0.9);
        if (isNum(ds.barThickness)) { thick = ds.barThickness; shift = (m._slot - (slots - 1) / 2) * thick; }
        else {
          var slotW = step * cat / slots;
          thick = slotW * barp;
          if (isNum(ds.maxBarThickness)) thick = Math.min(thick, ds.maxBarThickness);
          shift = (m._slot - (slots - 1) / 2) * slotW;
        }
        thick = Math.max(1, thick);
      }
      m.data = m._parsed.map(function (p) {
        var el = { skip: p.skip, index: p.j, parsed: horiz ? { x: p.v, y: p.i } : { x: p.i, y: p.v }, _p: p };
        if (p.skip) return el;
        var ip = is.getPixelForValue(p.i), vp = vs.getPixelForValue(p.end);
        if (m.type === 'bar') {
          var base = p.float || m._stacked ? p.base : clamp(0, vmin, vmax);
          var bp = vs.getPixelForValue(base);
          el.bar = true; el.horizontal = horiz; el.base = bp;
          if (horiz) { el.y = ip + shift; el.x = vp; el.height = thick; el.width = Math.abs(vp - bp); }
          else { el.x = ip + shift; el.y = vp; el.width = thick; el.height = Math.abs(vp - bp); }
        } else if (horiz) { el.x = vp; el.y = ip; }
        else { el.x = ip; el.y = vp; }
        return el;
      });
      m._labels = labels;
    });
  };

  P._layoutRadar = function (box) {
    var self = this, o = (this.options.scales || {}).r || {}, labels = this.data.labels || [], n = labels.length;
    var t = o.ticks || {}, pl = o.pointLabels || {};
    var fs = (pl.font && pl.font.size) || 11;
    var dmin = null, dmax = null;
    this._metas.forEach(function (m) {
      if (m.hidden) return;
      m._parsed.forEach(function (p) { if (p.skip) return; dmin = dmin === null ? p.v : Math.min(dmin, p.v); dmax = dmax === null ? p.v : Math.max(dmax, p.v); });
    });
    var min = isNum(o.min) ? o.min : (o.beginAtZero || dmin === null ? 0 : Math.min(0, dmin));
    var max = isNum(o.max) ? o.max : (dmax === null ? 1 : dmax);
    if (isNum(o.suggestedMax) && !isNum(o.max)) max = Math.max(max, o.suggestedMax);
    if (max <= min) max = min + 1;
    var step = t.stepSize > 0 ? t.stepSize : niceNum((max - min) / 4);
    var ticks = [];
    for (var v = min; v <= max + 1e-9 && ticks.length < 50; v += step) ticks.push({ value: tidy(v) });
    var W = box.r - box.l, H = box.b - box.t, cx = box.l + W / 2, cy = box.t + H / 2;
    // Fit the spokes inside their labels. In a small box, drop to a smaller
    // face and one word per line before giving up radius.
    var R, labs;
    function fit(size, wrap) {
      self._font(size);
      var r = Math.min(W, H) / 2;
      var out = labels.map(function (l, i) {
        var ls = lines(l);
        if (wrap) ls = ls.reduce(function (acc, s) { return acc.concat(String(s).split(/\s+/)); }, []);
        var w = 0;
        ls.forEach(function (s) { w = Math.max(w, self._textW(s)); });
        var a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, n);
        var sx = Math.abs(Math.cos(a)), sy = Math.abs(Math.sin(a)), lh = ls.length * size * 1.2;
        if (sx > 0.05) r = Math.min(r, (W / 2 - w - 8) / sx);
        else r = Math.min(r, H / 2 - lh - 8);
        if (sy > 0.05) r = Math.min(r, (H / 2 - lh - 6) / sy);
        return { lines: ls, w: w, a: a };
      });
      R = r; labs = out;
    }
    fit(fs, false);
    if (R < Math.min(W, H) * 0.24) { fs = Math.min(fs, 9); fit(fs, true); }
    R = Math.max(R, Math.min(W, H) * 0.2);
    R = Math.max(12, R);
    var sc = { id: 'r', min: min, max: max, ticks: ticks, options: o, xCenter: cx, yCenter: cy, drawingArea: R,
      getDistanceFromCenterForValue: function (x) { return (x - min) / (max - min) * R; } };
    this.scales = { r: sc };
    this._radar = { cx: cx, cy: cy, R: R, labs: labs, fs: fs, n: n };
    this.chartArea = { left: box.l, right: box.r, top: box.t, bottom: box.b, width: W, height: H };
    this._metas.forEach(function (m) {
      m.data = m._parsed.map(function (p, i) {
        var el = { skip: p.skip, index: i, parsed: { r: p.v }, _p: p };
        if (p.skip) return el;
        var a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, n), d = clamp(sc.getDistanceFromCenterForValue(p.v), 0, R);
        el.x = cx + Math.cos(a) * d; el.y = cy + Math.sin(a) * d; el.angle = a;
        return el;
      });
    });
  };

  P._layoutRound = function (box) {
    var self = this, m = this._metas[0];
    var W = box.r - box.l, H = box.b - box.t, cx = box.l + W / 2, cy = box.t + H / 2;
    var outer = Math.max(1, Math.min(W, H) / 2 - 1);
    var cut = this.config.type === 'pie' ? 0 : val(this.options.cutout, '50%');
    var inner = typeof cut === 'string' ? outer * pf(cut) / 100 : pf(cut);
    this.chartArea = { left: box.l, right: box.r, top: box.t, bottom: box.b, width: W, height: H };
    this.scales = {};
    this._round = { cx: cx, cy: cy, outer: outer, inner: inner };
    if (!m) return;
    var total = 0;
    m._parsed.forEach(function (p, i) { if (!p.skip && !self._hiddenIdx[i]) total += Math.abs(p.v); });
    var a = -Math.PI / 2;
    m.data = m._parsed.map(function (p, i) {
      var el = { skip: p.skip || !!self._hiddenIdx[i] || !total, index: i, parsed: p.v, _p: p, arc: true };
      if (el.skip) return el;
      var span = Math.abs(p.v) / total * Math.PI * 2;
      el.startAngle = a; el.endAngle = a + span; a += span;
      el.innerRadius = inner; el.outerRadius = outer;
      var mid = (el.startAngle + el.endAngle) / 2, rr = (inner + outer) / 2;
      el.x = cx + Math.cos(mid) * rr; el.y = cy + Math.sin(mid) * rr;
      return el;
    });
  };

  // ---------- drawing ----------

  P.render = function () { this.draw(); };
  P.stop = function () { return this; };

  P.draw = function () {
    if (!this.canvas || !this._sized) return;
    var ctx = this.ctx, dpr = this._dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent'; ctx.globalAlpha = 1; ctx.setLineDash([]);
    var kind = this._kind();
    if (kind === 'xy') this._drawAxes();
    else if (kind === 'radar') this._drawRadarGrid();
    if (kind === 'xy') this._drawOverlays();
    ctx.save();
    this._hook('beforeDatasetsDraw');
    ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    var order = this._sorted();
    for (var i = order.length - 1; i >= 0; i--) {
      var m = order[i];
      if (m.hidden) continue;
      ctx.save();
      if (kind === 'xy') this._drawXY(m); else if (kind === 'radar') this._drawRadar(m); else this._drawRound(m);
      ctx.restore();
    }
    this._hook('afterDatasetsDraw');
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._drawLegend();
    this._hook('afterDraw');
  };

  P._drawAxes = function () {
    var self = this, ctx = this.ctx, A = this.chartArea, I = this._ink;
    var textCol = defaults.color || I.dim, gridCol = defaults.borderColor || I.rule;
    Object.keys(this.scales).forEach(function (id) {
      var s = self.scales[id], o = s.options, t = o.ticks || {}, g = o.grid || {}, b = o.border || {}, title = o.title || {};
      if (o.display === false) return;
      var shown = s.ticks.filter(function (k) { return !k.hide && k.show !== false; });
      // grid
      if (g.display !== false && g.drawOnChartArea !== false) {
        var gc = resolve(g.color, { scale: s }, 0) || gridCol;
        ctx.save();
        ctx.strokeStyle = gc; ctx.lineWidth = 1; ctx.beginPath();
        shown.forEach(function (k) {
          var px = s.getPixelForValue(k.value);
          if (s.type === 'category' && s._offset) return; // bars: the rule under them is enough
          px = Math.round(px) + 0.5;
          if (s.axis === 'x') { if (px < A.left - 1 || px > A.right + 1) return; ctx.moveTo(px, A.top); ctx.lineTo(px, A.bottom); }
          else { if (px < A.top - 1 || px > A.bottom + 1) return; ctx.moveTo(A.left, px); ctx.lineTo(A.right, px); }
        });
        ctx.stroke(); ctx.restore();
      }
      // axis rule
      if (b.display !== false) {
        ctx.save(); ctx.strokeStyle = gridCol; ctx.lineWidth = 1; ctx.beginPath();
        if (s.axis === 'x') { var y = Math.round(s.position === 'top' ? A.top : A.bottom) + 0.5; ctx.moveTo(A.left, y); ctx.lineTo(A.right, y); }
        else { var x = Math.round(s.position === 'right' ? A.right : A.left) + 0.5; ctx.moveTo(x, A.top); ctx.lineTo(x, A.bottom); }
        ctx.stroke(); ctx.restore();
      }
      // labels
      var fs = s._fs;
      if (t.display !== false) {
        self._font(fs);
        ctx.fillStyle = resolve(t.color, {}, 0) || textCol;
        shown.forEach(function (k) {
          var px = s.getPixelForValue(k.value);
          if (s.axis === 'x') {
            if (px < A.left - 2 || px > A.right + 2) return;
            var top = s.position === 'top' ? s.bottom - 7 : s.top + 7;
            if (s._rot) {
              ctx.save(); ctx.translate(px, top + fs * 0.4); ctx.rotate(-s._rot);
              ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
              ctx.fillText(k._lines.join(' '), 0, 0); ctx.restore();
            } else {
              ctx.textAlign = 'center'; ctx.textBaseline = s.position === 'top' ? 'bottom' : 'top';
              k._lines.forEach(function (ln, i) {
                var yy = s.position === 'top' ? top - (k._lines.length - 1 - i) * fs * 1.25 : top + i * fs * 1.25;
                ctx.fillText(ln, px, yy);
              });
            }
          } else {
            if (px < A.top - 2 || px > A.bottom + 2) return;
            ctx.textBaseline = 'middle';
            var pad = 8 + (t.padding || 0), x0;
            if (s.position === 'right') { ctx.textAlign = 'left'; x0 = s.left + pad; }
            else { ctx.textAlign = 'right'; x0 = s.right - pad; }
            var off = (k._lines.length - 1) * fs * 1.2 / 2;
            k._lines.forEach(function (ln, i) { ctx.fillText(ln, x0, px - off + i * fs * 1.2 + 0.5); });
          }
        });
      }
      // title
      if (title.display && title.text) {
        var tf = (title.font && title.font.size) || 10;
        self._font(tf);
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0.08em';
        ctx.fillStyle = title.color || textCol;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var txt = lines(title.text).join(' ').toUpperCase();
        if (s.axis === 'x') {
          ctx.fillText(txt, (A.left + A.right) / 2, s.position === 'top' ? s.top + tf / 2 + 2 : s.bottom - tf / 2 - 2);
        } else {
          ctx.save();
          ctx.translate(s.position === 'right' ? s.right - tf / 2 - 2 : s.left + tf / 2 + 2, (A.top + A.bottom) / 2);
          ctx.rotate(s.position === 'right' ? Math.PI / 2 : -Math.PI / 2);
          ctx.fillText(txt, 0, 0); ctx.restore();
        }
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      }
    });
  };

  P._drawOverlays = function () {
    var ctx = this.ctx, A = this.chartArea, I = this._ink;
    // Hover hairline for charts read by column.
    var mode = (this.options.interaction || {}).mode;
    if (mode === 'index' && this._active.length && this.options.indexAxis !== 'y') {
      var x = Math.round(this._active[0].element.x) + 0.5;
      if (x >= A.left && x <= A.right) {
        ctx.save(); ctx.strokeStyle = I.faint; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, A.top); ctx.lineTo(x, A.bottom); ctx.stroke(); ctx.restore();
      }
    }
    // Drag-box zoom.
    var d = this._drag;
    if (d && d.mode === 'box' && d.live) {
      var zc = (((this.options.plugins || {}).zoom || {}).zoom || {}).drag || {};
      var x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1);
      ctx.save();
      ctx.fillStyle = zc.backgroundColor || 'rgba(128,128,128,0.2)';
      ctx.fillRect(x0, A.top, x1 - x0, A.bottom - A.top);
      ctx.strokeStyle = zc.borderColor || I.ink; ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(x0) + 0.5, A.top + 0.5, Math.round(x1 - x0), A.bottom - A.top - 1);
      ctx.restore();
    }
  };

  function splitRuns(els, spanGaps) {
    var runs = [], cur = [];
    els.forEach(function (el) {
      if (el.skip) { if (!spanGaps && cur.length) { runs.push(cur); cur = []; } return; }
      cur.push(el);
    });
    if (cur.length) runs.push(cur);
    return runs;
  }
  function controlPoints(run, t) {
    for (var i = 0; i < run.length; i++) {
      var p = run[i], a = run[i - 1] || p, b = run[i + 1] || p;
      var d01 = Math.hypot(p.x - a.x, p.y - a.y), d12 = Math.hypot(b.x - p.x, b.y - p.y);
      var s = d01 + d12, fa = s ? t * d01 / s : 0, fb = s ? t * d12 / s : 0;
      p.c1x = p.x - fa * (b.x - a.x); p.c1y = p.y - fa * (b.y - a.y);
      p.c2x = p.x + fb * (b.x - a.x); p.c2y = p.y + fb * (b.y - a.y);
      // A curve never swings past its own two points.
      var lo = Math.min(a.y, p.y), hi = Math.max(a.y, p.y);
      p.c1y = clamp(p.c1y, lo, hi);
      lo = Math.min(b.y, p.y); hi = Math.max(b.y, p.y);
      p.c2y = clamp(p.c2y, lo, hi);
    }
  }
  function trace(ctx, run, o, move, reverse) {
    var k, prev, cur;
    if (!reverse) {
      if (move) ctx.moveTo(run[0].x, run[0].y); else ctx.lineTo(run[0].x, run[0].y);
      for (k = 1; k < run.length; k++) {
        prev = run[k - 1]; cur = run[k];
        if (o.stepped === 'after') { ctx.lineTo(prev.x, cur.y); ctx.lineTo(cur.x, cur.y); }
        else if (o.stepped === 'middle') { var mx = (prev.x + cur.x) / 2; ctx.lineTo(mx, prev.y); ctx.lineTo(mx, cur.y); ctx.lineTo(cur.x, cur.y); }
        else if (o.stepped) { ctx.lineTo(cur.x, prev.y); ctx.lineTo(cur.x, cur.y); }
        else if (o.tension) ctx.bezierCurveTo(prev.c2x, prev.c2y, cur.c1x, cur.c1y, cur.x, cur.y);
        else ctx.lineTo(cur.x, cur.y);
      }
    } else {
      ctx.lineTo(run[run.length - 1].x, run[run.length - 1].y);
      for (k = run.length - 1; k > 0; k--) {
        cur = run[k]; prev = run[k - 1];
        if (o.stepped) { ctx.lineTo(cur.x, prev.y); ctx.lineTo(prev.x, prev.y); }
        else if (o.tension) ctx.bezierCurveTo(cur.c1x, cur.c1y, prev.c2x, prev.c2y, prev.x, prev.y);
        else ctx.lineTo(prev.x, prev.y);
      }
    }
  }

  P._isActive = function (m, j) {
    for (var i = 0; i < this._active.length; i++) if (this._active[i].datasetIndex === m.index && this._active[i].index === j) return true;
    return false;
  };
  P._sctx = function (m, j, active) {
    var ds = m.dataset;
    return { chart: this, dataIndex: j, datasetIndex: m.index, dataset: ds, raw: (ds.data || [])[j], parsed: m.data[j] && m.data[j].parsed, active: !!active, type: 'data' };
  };
  P._pointStyle = function (m, j, active) {
    var ds = m.dataset, c = this._sctx(m, j, active);
    var r = resolve(val(ds.pointRadius, ds.radius), c, j);
    if (r === undefined) r = 3;
    if (active) {
      var hr = resolve(val(ds.pointHoverRadius, ds.hoverRadius), c, j);
      r = hr === undefined ? Math.max(r, 4) : hr;
    }
    var liney = m.type === 'line' || this._kind() === 'radar';
    var bg = resolve(val(ds.pointBackgroundColor, liney ? undefined : ds.backgroundColor), c, j);
    var bc = resolve(val(ds.pointBorderColor, ds.borderColor), c, j);
    if (bg === undefined) bg = liney ? bc : resolve(ds.backgroundColor, c, j);
    var bwRaw = liney ? ds.pointBorderWidth : val(ds.pointBorderWidth, ds.borderWidth);
    var bw = resolve(bwRaw, c, j);
    return { r: r || 0, bg: bg, bc: bc, bw: bw === undefined ? 1 : bw, style: resolve(ds.pointStyle, c, j) || 'circle',
      hit: val(resolve(val(ds.pointHitRadius, ds.hitRadius), c, j), 1) };
  };
  P._drawPoint = function (el, st) {
    var ctx = this.ctx;
    if (!(st.r > 0)) return;
    ctx.beginPath();
    if (st.style === 'rectRot') {
      ctx.moveTo(el.x, el.y - st.r); ctx.lineTo(el.x + st.r, el.y); ctx.lineTo(el.x, el.y + st.r); ctx.lineTo(el.x - st.r, el.y); ctx.closePath();
    } else if (st.style === 'rect') ctx.rect(el.x - st.r, el.y - st.r, st.r * 2, st.r * 2);
    else ctx.arc(el.x, el.y, st.r, 0, Math.PI * 2);
    if (visibleColor(st.bg)) { ctx.fillStyle = st.bg; ctx.fill(); }
    if (st.bw > 0 && visibleColor(st.bc)) { ctx.strokeStyle = st.bc; ctx.lineWidth = st.bw; ctx.setLineDash([]); ctx.stroke(); }
  };

  P._drawXY = function (m) {
    var self = this, ctx = this.ctx, A = this.chartArea, ds = m.dataset, I = this._ink;
    if (m.type === 'bar') {
      ctx.save(); ctx.beginPath(); ctx.rect(A.left, A.top, A.width, A.height); ctx.clip();
      m.data.forEach(function (el, j) {
        if (el.skip) return;
        var c = self._sctx(m, j, false);
        var bg = resolve(ds.backgroundColor, c, j), bc = resolve(ds.borderColor, c, j), bw = resolve(ds.borderWidth, c, j) || 0;
        var x, y, w, h;
        if (el.horizontal) { x = Math.min(el.x, el.base); w = Math.abs(el.x - el.base); y = el.y - el.height / 2; h = el.height; }
        else { y = Math.min(el.y, el.base); h = Math.abs(el.y - el.base); x = el.x - el.width / 2; w = el.width; }
        if (visibleColor(bg)) { ctx.fillStyle = bg; ctx.fillRect(x, y, w, h); }
        if (bw > 0 && visibleColor(bc) && w > bw && h > bw) {
          ctx.strokeStyle = bc; ctx.lineWidth = bw; ctx.setLineDash([]);
          ctx.strokeRect(x + bw / 2, y + bw / 2, w - bw, h - bw);
        }
        if (self._isActive(m, j) && w > 2 && h > 2) {
          ctx.strokeStyle = I.ink; ctx.lineWidth = 1; ctx.setLineDash([]);
          ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
        }
      });
      ctx.restore();
      return;
    }
    var showLine = m.type === 'line' ? ds.showLine !== false : ds.showLine === true;
    var tension = val(ds.tension, ((this.options.elements || {}).line || {}).tension, 0);
    var o = { stepped: ds.stepped, tension: ds.stepped ? 0 : tension };
    var runs = splitRuns(m.data, !!ds.spanGaps);
    if (o.tension) runs.forEach(function (r) { controlPoints(r, o.tension); });
    var bw = val(resolve(ds.borderWidth, {}, 0), 3);
    var bc = resolve(ds.borderColor, {}, 0), bg = resolve(ds.backgroundColor, {}, 0);
    if (showLine) {
      ctx.save(); ctx.beginPath(); ctx.rect(A.left - 1, A.top - bw, A.width + 2, A.height + bw * 2); ctx.clip();
      var fill = ds.fill;
      if (fill !== undefined && fill !== false && visibleColor(bg) && this.options.indexAxis !== 'y') {
        ctx.fillStyle = bg;
        var rel = typeof fill === 'string' && /^[+-]\d+$/.test(fill) ? parseInt(fill, 10) : null;
        var other = rel !== null ? this._metas[m.index + rel] : null;
        runs.forEach(function (run) {
          if (run.length < 1) return;
          ctx.beginPath();
          trace(ctx, run, o, true, false);
          if (other && !other.hidden) {
            var a = run[0].index, b = run[run.length - 1].index;
            var back = other.data.filter(function (e) { return !e.skip && e.index >= a && e.index <= b; });
            if (!back.length) return;
            var oo = { stepped: other.dataset.stepped, tension: other.dataset.stepped ? 0 : val(other.dataset.tension, 0) };
            if (oo.tension) controlPoints(back, oo.tension);
            trace(ctx, back, oo, false, true);
          } else {
            var vs = m.vScale, zero = m._stacked && false ? 0 : clamp(0, vs.min, vs.max);
            var base = vs.getPixelForValue(zero);
            ctx.lineTo(run[run.length - 1].x, base); ctx.lineTo(run[0].x, base);
          }
          ctx.closePath(); ctx.fill();
        });
      }
      if (bw > 0 && visibleColor(bc)) {
        ctx.strokeStyle = bc; ctx.lineWidth = bw; ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
        ctx.setLineDash(ds.borderDash || []);
        runs.forEach(function (run) {
          if (run.length < 2) return;
          ctx.beginPath(); trace(ctx, run, o, true, false); ctx.stroke();
        });
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
    m.data.forEach(function (el, j) {
      if (el.skip) return;
      if (el.x < A.left - 0.5 || el.x > A.right + 0.5 || el.y < A.top - 0.5 || el.y > A.bottom + 0.5) return;
      self._drawPoint(el, self._pointStyle(m, j, self._isActive(m, j)));
    });
  };

  P._drawRadarGrid = function () {
    var ctx = this.ctx, g = this._radar, sc = this.scales.r, o = sc.options, I = this._ink, self = this;
    if (!g || !g.n) return;
    var grid = o.grid || {}, al = o.angleLines || {}, pl = o.pointLabels || {}, t = o.ticks || {};
    var gc = resolve(grid.color, {}, 0) || defaults.borderColor || I.rule;
    ctx.save(); ctx.lineWidth = 1;
    if (grid.display !== false) {
      ctx.strokeStyle = gc;
      sc.ticks.forEach(function (tk) {
        var d = sc.getDistanceFromCenterForValue(tk.value);
        if (d <= 0) return;
        ctx.beginPath();
        g.labs.forEach(function (l, i) { var x = g.cx + Math.cos(l.a) * d, y = g.cy + Math.sin(l.a) * d; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
        ctx.closePath(); ctx.stroke();
      });
    }
    if (al.display !== false) {
      ctx.strokeStyle = resolve(al.color, {}, 0) || gc;
      ctx.beginPath();
      g.labs.forEach(function (l) { ctx.moveTo(g.cx, g.cy); ctx.lineTo(g.cx + Math.cos(l.a) * g.R, g.cy + Math.sin(l.a) * g.R); });
      ctx.stroke();
    }
    if (pl.display !== false) {
      this._font(g.fs);
      ctx.fillStyle = resolve(pl.color, {}, 0) || defaults.color || I.dim;
      g.labs.forEach(function (l) {
        var cx = Math.cos(l.a), sy = Math.sin(l.a);
        var x = g.cx + cx * (g.R + 7), y = g.cy + sy * (g.R + 7);
        ctx.textAlign = Math.abs(cx) < 0.05 ? 'center' : (cx > 0 ? 'left' : 'right');
        var lh = g.fs * 1.2, top;
        if (sy < -0.5) top = y - l.lines.length * lh + lh / 2;
        else if (sy > 0.5) top = y + lh / 2;
        else top = y - (l.lines.length - 1) * lh / 2;
        ctx.textBaseline = 'middle';
        l.lines.forEach(function (s, i) { ctx.fillText(s, x, top + i * lh); });
      });
    }
    if (t.display !== false && t.display !== undefined) {
      this._font(9); ctx.fillStyle = defaults.color || I.dim; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      sc.ticks.forEach(function (tk) { var d = sc.getDistanceFromCenterForValue(tk.value); if (d > 0) ctx.fillText(fmtNum(tk.value), g.cx + 3, g.cy - d); });
    }
    ctx.restore();
    void self;
  };

  P._drawRadar = function (m) {
    var self = this, ctx = this.ctx, ds = m.dataset;
    var pts = m.data.filter(function (e) { return !e.skip; });
    if (!pts.length) return;
    var bg = resolve(ds.backgroundColor, {}, 0), bc = resolve(ds.borderColor, {}, 0), bw = val(resolve(ds.borderWidth, {}, 0), 3);
    ctx.beginPath();
    pts.forEach(function (p, i) { if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
    ctx.closePath();
    if (ds.fill !== false && visibleColor(bg)) { ctx.fillStyle = bg; ctx.fill(); }
    if (bw > 0 && visibleColor(bc)) { ctx.strokeStyle = bc; ctx.lineWidth = bw; ctx.lineJoin = 'miter'; ctx.setLineDash(ds.borderDash || []); ctx.stroke(); ctx.setLineDash([]); }
    m.data.forEach(function (el, j) { if (!el.skip) self._drawPoint(el, self._pointStyle(m, j, self._isActive(m, j))); });
  };

  P._drawRound = function (m) {
    var self = this, ctx = this.ctx, g = this._round, ds = m.dataset, I = this._ink;
    if (m.index !== 0 || !g) return;
    m.data.forEach(function (el, j) {
      if (el.skip) return;
      var bg = resolve(ds.backgroundColor, self._sctx(m, j), j);
      var bw = val(resolve(ds.borderWidth, {}, j), 2);
      ctx.beginPath();
      ctx.arc(g.cx, g.cy, el.outerRadius, el.startAngle, el.endAngle);
      ctx.arc(g.cx, g.cy, el.innerRadius, el.endAngle, el.startAngle, true);
      ctx.closePath();
      if (visibleColor(bg)) { ctx.fillStyle = bg; ctx.fill(); }
      if (bw > 0) { ctx.strokeStyle = visibleColor(resolve(ds.borderColor, {}, j)) ? resolve(ds.borderColor, {}, j) : I.page; ctx.lineWidth = bw; ctx.stroke(); }
      if (self._isActive(m, j)) { ctx.strokeStyle = I.ink; ctx.lineWidth = 1; ctx.stroke(); }
    });
  };

  // ---------- hit testing and readout ----------

  P._inArea = function (x, y) {
    var A = this.chartArea;
    return x >= A.left - 0.5 && x <= A.right + 0.5 && y >= A.top - 0.5 && y <= A.bottom + 0.5;
  };

  P._hits = function (x, y, mode, intersect, axis) {
    var self = this, kind = this._kind(), out = [];
    function reach(m, j) { var st = self._pointStyle(m, j, false); return st.hit <= 0 && st.r <= 0 ? -1 : st.r + st.hit; }
    function inside(m, el, j) {
      if (el.arc) {
        var g = self._round, dx = x - g.cx, dy = y - g.cy, d = Math.hypot(dx, dy);
        if (d < el.innerRadius || d > el.outerRadius) return false;
        var a = Math.atan2(dy, dx); if (a < -Math.PI / 2) a += Math.PI * 2;
        return a >= el.startAngle && a <= el.endAngle;
      }
      if (el.bar) {
        var x0, x1, y0, y1;
        if (el.horizontal) { x0 = Math.min(el.x, el.base); x1 = Math.max(el.x, el.base); y0 = el.y - el.height / 2; y1 = el.y + el.height / 2; }
        else { y0 = Math.min(el.y, el.base); y1 = Math.max(el.y, el.base); x0 = el.x - el.width / 2; x1 = el.x + el.width / 2; }
        return x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1;
      }
      var r = reach(m, j);
      if (r < 0) return false;
      if (kind === 'radar') r += 5;
      return Math.hypot(x - el.x, y - el.y) <= Math.max(r, 3);
    }
    function centre(el) {
      if (el.bar) return el.horizontal ? { x: (el.x + el.base) / 2, y: el.y } : { x: el.x, y: (el.y + el.base) / 2 };
      return { x: el.x, y: el.y };
    }
    function dist(el) {
      var c = centre(el), dx = axis.indexOf('x') >= 0 ? x - c.x : 0, dy = axis.indexOf('y') >= 0 ? y - c.y : 0;
      return Math.hypot(dx, dy);
    }
    var metas = this._sorted().filter(function (m) { return !m.hidden; });
    if (kind === 'xy' && !this._inArea(x, y)) return out;
    if (mode === 'index') {
      var best = null, bd = Infinity, along = this.options.indexAxis === 'y' ? 'y' : 'x';
      metas.forEach(function (m) {
        m.data.forEach(function (el, j) {
          if (el.skip) return;
          if (intersect && !inside(m, el, j)) return;
          var d = Math.abs((along === 'x' ? x : y) - (el.bar ? el[along] : el[along]));
          if (d < bd) { bd = d; best = j; }
        });
      });
      if (best === null) return out;
      metas.forEach(function (m) { var el = m.data[best]; if (el && !el.skip) out.push({ datasetIndex: m.index, index: best, element: el }); });
      return out;
    }
    if (mode === 'point') {
      metas.forEach(function (m) { m.data.forEach(function (el, j) { if (!el.skip && inside(m, el, j)) out.push({ datasetIndex: m.index, index: j, element: el }); }); });
      return out;
    }
    // nearest
    var nd = Infinity;
    metas.forEach(function (m) {
      m.data.forEach(function (el, j) {
        if (el.skip) return;
        if (intersect) { if (!inside(m, el, j)) return; }
        else if (!el.bar && !el.arc && reach(m, j) < 0) return;
        var d = dist(el);
        if (d < nd - 1e-6) { nd = d; out = [{ datasetIndex: m.index, index: j, element: el }]; }
        else if (Math.abs(d - nd) <= 1e-6) out.push({ datasetIndex: m.index, index: j, element: el });
      });
    });
    return out;
  };

  P._interaction = function () {
    var it = this.options.interaction || {};
    var mode = it.mode || (this.config.type === 'scatter' ? 'point' : 'nearest');
    return { mode: mode, intersect: it.intersect !== undefined ? it.intersect : true, axis: it.axis || (mode === 'index' ? 'x' : 'xy') };
  };
  P._elementsAt = function (x, y) {
    var it = this._interaction();
    return this._hits(x, y, it.mode, it.intersect, it.axis);
  };
  P.getElementsAtEventForMode = function (e, mode, opts) {
    var p = this._pos(e.native || e);
    opts = opts || {};
    return this._hits(p.x, p.y, mode || 'nearest', opts.intersect !== false, opts.axis || (mode === 'index' ? 'x' : 'xy'));
  };
  P.getActiveElements = function () { return this._active.slice(); };
  P.setActiveElements = function (a) { this._active = (a || []).map(function (x) { return x; }); };

  P._item = function (a) {
    var m = this._metas[a.datasetIndex], ds = m.dataset, el = a.element, p = el._p, kind = this._kind();
    var labels = this.data.labels || [], label, formatted, parsed = el.parsed;
    if (kind === 'round' || kind === 'radar') { label = labels[a.index]; formatted = fmtNum(p.v); }
    else {
      var is = m.iScale;
      label = this.config.type === 'scatter' ? '' : (is.type === 'category' ? labels[p.i] : fmtNum(p.i));
      if (p.float) formatted = '[' + fmtNum(p.lo) + ', ' + fmtNum(p.v) + ']';
      else if (m.type === 'scatter' || this.config.type === 'scatter') formatted = '(' + fmtNum(parsed.x) + ', ' + fmtNum(parsed.y) + ')';
      else formatted = fmtNum(p.v);
    }
    if (label === undefined || label === null) label = '';
    return { chart: this, label: Array.isArray(label) ? label.join(' ') : String(label), parsed: parsed, raw: (ds.data || [])[a.index],
      formattedValue: formatted, dataset: ds, datasetIndex: a.datasetIndex, dataIndex: a.index, element: el };
  };

  P._tipModel = function () {
    var self = this, act = this._active, to = (this.options.plugins || {}).tooltip || {}, cb = to.callbacks || {};
    var kind = this._kind();
    var items = act.map(function (a) { return self._item(a); });
    function call(fn, arg, fb) {
      if (typeof fn !== 'function') return fb;
      var r;
      try { r = fn.call(self, arg); } catch (e) { return fb; }
      return r === undefined ? fb : r;
    }
    var defTitle = kind === 'round' || this.config.type === 'scatter' ? '' : (items[0] ? items[0].label : '');
    var title = lines(call(cb.title, items, defTitle));
    var body = [], colors = [];
    items.forEach(function (it, i) {
      var def;
      if (kind === 'round') def = (it.label ? it.label + ': ' : '') + it.formattedValue;
      else def = (it.dataset.label ? it.dataset.label + ': ' : '') + it.formattedValue;
      body.push({ before: [], lines: lines(call(cb.label, it, def)), after: [] });
      var m = self._metas[it.datasetIndex], ds = it.dataset, c = self._sctx(m, it.dataIndex, true), bg, bc;
      if (m.type === 'bar' || kind === 'round') { bg = resolve(ds.backgroundColor, c, it.dataIndex); bc = resolve(ds.borderColor, c, it.dataIndex); }
      else { var st = self._pointStyle(m, it.dataIndex, false); bc = st.bc; bg = visibleColor(resolve(ds.borderColor, c, it.dataIndex)) && m.type === 'line' ? resolve(ds.borderColor, c, it.dataIndex) : st.bg; }
      if (!visibleColor(bg)) bg = bc;
      colors.push({ backgroundColor: bg, borderColor: bc });
    });
    var afterBody = lines(call(cb.afterBody, items, []));
    var cx = 0, cy = 0;
    act.forEach(function (a) {
      var el = a.element;
      if (el.bar) { cx += el.horizontal ? (el.x + el.base) / 2 : el.x; cy += el.horizontal ? el.y : (el.y + el.base) / 2; }
      else { cx += el.x; cy += el.y; }
    });
    var n = act.length || 1;
    return { opacity: act.length ? 1 : 0, title: title, body: body, afterBody: afterBody, labelColors: colors,
      caretX: cx / n, caretY: cy / n, x: cx / n, y: cy / n, dataPoints: items };
  };

  P._tip = function () {
    var to = (this.options.plugins || {}).tooltip || {};
    var model = this._tipModel();
    this.tooltip = model;
    if (typeof to.external === 'function') {
      if (model.opacity || this._tipOn) { try { to.external({ chart: this, tooltip: model }); } catch (e) { /* page handler */ } }
      this._tipOn = !!model.opacity;
      return;
    }
    if (to.enabled === false) return;
    if (model.opacity) { showTip(this, model); this._tipOn = true; }
    else if (this._tipOn) { hideTip(this); this._tipOn = false; }
  };

  P._setActive = function (list) {
    var a = this._active, same = a.length === list.length;
    for (var i = 0; same && i < a.length; i++) same = a[i].datasetIndex === list[i].datasetIndex && a[i].index === list[i].index;
    if (same) return false;
    this._active = list;
    this.draw();
    this._tip();
    return true;
  };

  // ---------- events ----------

  P._pos = function (e) {
    var r = this.canvas.getBoundingClientRect();
    var sx = r.width ? this.width / r.width : 1, sy = r.height ? this.height / r.height : 1;
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };
  P._legendAt = function (x, y) {
    for (var i = 0; i < this._legendHits.length; i++) {
      var h = this._legendHits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.item;
    }
    return null;
  };
  P._zoomCfg = function () {
    var z = (this.options.plugins || {}).zoom;
    if (!z || this._kind() !== 'xy' || !this.scales.x) return null;
    var zz = z.zoom || {}, pan = z.pan || {};
    var wheel = !!(zz.wheel && zz.wheel.enabled), box = !!(zz.drag && zz.drag.enabled), p = !!pan.enabled;
    if (!wheel && !box && !p && !(zz.pinch && zz.pinch.enabled)) return null;
    return { raw: z, zoom: zz, pan: pan, wheel: wheel, box: box, panOn: p, speed: (zz.wheel && zz.wheel.speed) || 0.1,
      threshold: (zz.drag && zz.drag.threshold) || 0, key: pan.modifierKey || null };
  };

  P._bind = function () {
    var self = this, c = this.canvas;
    var L = this._listeners = [];
    function on(target, type, fn, opts) { target.addEventListener(type, fn, opts); L.push([target, type, fn, opts]); }

    function move(e) {
      if (!self.canvas || !self._sized) return;
      var p = self._pos(e);
      if (self._drag) return;
      var leg = self._legendAt(p.x, p.y);
      var list = leg ? [] : self._elementsAt(p.x, p.y);
      self._setActive(list);
      c.style.cursor = leg || (list.length && typeof self.options.onClick === 'function') ? 'pointer' : (self._init.cur || '');
      self._hook('afterEvent', { event: { type: 'mousemove', x: p.x, y: p.y, native: e, chart: self }, changed: false });
    }
    function out(e) {
      if (!self.canvas) return;
      if (self._drag) return;
      self._setActive([]);
      c.style.cursor = self._init.cur || '';
      self._hook('afterEvent', { event: { type: 'mouseout', x: null, y: null, native: e, chart: self }, changed: false });
    }
    function click(e) {
      if (!self.canvas || !self._sized) return;
      if (self._swallow) { self._swallow = false; return; }
      var p = self._pos(e);
      var leg = self._legendAt(p.x, p.y);
      if (leg) {
        if (leg.datasetIndex !== undefined) self._vis[leg.datasetIndex] = !!leg.hidden;
        else self._hiddenIdx[leg.index] = !leg.hidden;
        self.update();
        return;
      }
      var evt = { type: 'click', x: p.x, y: p.y, native: e, chart: self };
      if (typeof self.options.onClick === 'function' && (self._kind() !== 'xy' || self._inArea(p.x, p.y))) {
        try { self.options.onClick.call(self, evt, self._elementsAt(p.x, p.y), self); } catch (err) { setTimeout(function () { throw err; }); }
      }
      if (self.canvas) self._hook('afterEvent', { event: evt, changed: false });
    }
    on(c, 'mousemove', move);
    on(c, 'mouseleave', out);
    on(c, 'click', click);

    // --- zoom and pan ---
    function wheel(e) {
      var z = self._zoomCfg();
      if (!z || !z.wheel || !self._sized) return;
      var p = self._pos(e);
      if (!self._inArea(p.x, p.y)) return;
      e.preventDefault();
      var s = z.speed, factor = e.deltaY < 0 ? 1 + s : 2 - 1 / (1 - s);
      self._zoomAt(p.x, factor, z);
    }
    on(c, 'wheel', wheel, { passive: false });

    function docMove(e) {
      var d = self._drag; if (!d || !self.canvas) return;
      var p = self._pos(e), A = self.chartArea;
      if (d.mode === 'box') {
        d.x1 = clamp(p.x, A.left, A.right);
        d.live = Math.abs(d.x1 - d.x0) >= Math.max(2, d.threshold);
        self.draw();
      } else {
        var dx = p.x - d.x0;
        if (!d.live && Math.abs(dx) < 10) return;
        d.live = true;
        self._panTo(d, dx);
      }
    }
    function endDrag(e, cancel) {
      var d = self._drag; if (!d) return;
      self._drag = null;
      document.removeEventListener('mousemove', docMove);
      document.removeEventListener('mouseup', docUp);
      document.removeEventListener('keydown', docKey);
      if (!self.canvas) return;
      var z = d.z;
      if (d.mode === 'box') {
        if (d.live && !cancel) {
          var s = self.scales.x;
          var a = s.getValueForPixel(Math.min(d.x0, d.x1)), b = s.getValueForPixel(Math.max(d.x0, d.x1));
          self._swallow = true;
          self._setRange(a, b);
          self._fire(z.zoom.onZoom); self._fire(z.zoom.onZoomComplete);
        } else self.draw();
        if (d.live) self._swallow = true;
      } else if (d.live) {
        self._swallow = true;
        self._fire(z.pan.onPanComplete);
      }
      if (self._swallow) setTimeout(function () { self._swallow = false; }, 0);
      void e;
    }
    function docUp(e) { endDrag(e, false); }
    function docKey(e) { if (e.key === 'Escape') endDrag(e, true); }
    function down(e) {
      if (e.button !== 0 || !self._sized) return;
      var z = self._zoomCfg(); if (!z) return;
      var p = self._pos(e);
      if (!self._inArea(p.x, p.y) || self._legendAt(p.x, p.y)) return;
      var held = z.key ? !!e[z.key + 'Key'] : false;
      var mode = null;
      if (z.panOn && (z.key ? held : !z.box)) mode = 'pan';
      else if (z.box && !held) mode = 'box';
      if (!mode) return;
      var s = self.scales.x;
      self._drag = { mode: mode, x0: clamp(p.x, self.chartArea.left, self.chartArea.right), x1: p.x, live: false, z: z,
        threshold: z.threshold, min: s.min, max: s.max };
      document.addEventListener('mousemove', docMove);
      document.addEventListener('mouseup', docUp);
      document.addEventListener('keydown', docKey);
      if (mode === 'pan') e.preventDefault();
    }
    on(c, 'mousedown', down);

    // --- touch: one finger pans, two fingers pinch ---
    var touch = null;
    function tpos(t) { return self._pos(t); }
    function tstart(e) {
      var z = self._zoomCfg();
      if (!z || !self._sized) { touch = null; return; }
      var s = self.scales.x;
      if (e.touches.length === 2) {
        var a = tpos(e.touches[0]), b = tpos(e.touches[1]);
        touch = { mode: 'pinch', d0: Math.max(10, Math.abs(a.x - b.x)), mid: s.getValueForPixel((a.x + b.x) / 2), midPx: (a.x + b.x) / 2, min: s.min, max: s.max, z: z, live: true };
        e.preventDefault();
      } else if (e.touches.length === 1 && z.panOn) {
        var p = tpos(e.touches[0]);
        if (!self._inArea(p.x, p.y)) { touch = null; return; }
        touch = { mode: 'pan', x0: p.x, y0: p.y, min: s.min, max: s.max, z: z, live: false };
      } else touch = null;
    }
    function tmove(e) {
      if (!touch || !self.canvas) return;
      var s = self.scales.x; if (!s) return;
      if (touch.mode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        var a = tpos(e.touches[0]), b = tpos(e.touches[1]);
        var k = Math.max(10, Math.abs(a.x - b.x)) / touch.d0;
        var range = (touch.max - touch.min) / k, A = self.chartArea;
        var f = clamp((touch.midPx - A.left) / (A.width || 1), 0, 1);
        self._setRange(touch.mid - range * f, touch.mid + range * (1 - f));
        self._fire(touch.z.zoom.onZoom);
      } else if (touch.mode === 'pan' && e.touches.length === 1) {
        var p = tpos(e.touches[0]), dx = p.x - touch.x0, dy = p.y - touch.y0;
        if (!touch.live) {
          if (Math.abs(dx) < 10 || Math.abs(dy) > Math.abs(dx)) return;
          touch.live = true;
        }
        e.preventDefault();
        self._panTo(touch, dx);
      }
    }
    function tend() {
      if (!touch) return;
      var t = touch; touch = null;
      if (!self.canvas || !t.live) return;
      if (t.mode === 'pinch') self._fire(t.z.zoom.onZoomComplete); else self._fire(t.z.pan.onPanComplete);
    }
    on(c, 'touchstart', tstart, { passive: false });
    on(c, 'touchmove', tmove, { passive: false });
    on(c, 'touchend', tend);
    on(c, 'touchcancel', tend);

    if (typeof ResizeObserver !== 'undefined' && this.options.responsive !== false && c.parentNode) {
      var pending = false;
      this._ro = new ResizeObserver(function () {
        if (pending) return;
        pending = true;
        requestAnimationFrame(function () { pending = false; if (self.canvas) self.resize(); });
      });
      this._ro.observe(c.parentNode);
    }
    if (document.fonts && document.fonts.ready && !Chart._fontsWaited) {
      Chart._fontsWaited = true;
      document.fonts.ready.then(function () { Object.keys(instances).forEach(function (k) { instances[k].update('none'); }); });
    }
  };

  P._fire = function (fn) {
    if (typeof fn === 'function') { try { fn({ chart: this }); } catch (e) { setTimeout(function () { throw e; }); } }
  };

  // Write a new visible range on the x axis, inside the range the chart had
  // before any zoom.
  P._setRange = function (min, max) {
    var s = this.scales.x; if (!s) return false;
    var so = this.options.scales || (this.options.scales = {}), xo = so.x || (so.x = {});
    if (!this._z) {
      this._z = { id: 'x', orig: { min: xo.min, max: xo.max, hadMin: 'min' in xo, hadMax: 'max' in xo }, lim: { min: s.min, max: s.max }, set: {} };
    }
    var lim = this._z.lim, cat = s.type === 'category';
    if (min > max) { var t = min; min = max; max = t; }
    var full = lim.max - lim.min;
    var least = cat ? (s._offset ? 0 : 1) : full * 1e-6;
    if (cat) { min = Math.round(min); max = Math.round(max); }
    if (max - min < least) { var mid = (min + max) / 2; min = cat ? Math.floor(mid - least / 2) : mid - least / 2; max = min + least; }
    if (max - min >= full) { min = lim.min; max = lim.max; }
    if (min < lim.min) { max += lim.min - min; min = lim.min; }
    if (max > lim.max) { min -= max - lim.max; max = lim.max; }
    min = Math.max(min, lim.min); max = Math.min(max, lim.max);
    var changed = min !== s.min || max !== s.max;
    xo.min = min; xo.max = max;
    this._z.set = { min: min, max: max };
    if (changed) this.update('zoom');
    return changed;
  };
  P._zoomAt = function (px, factor, z) {
    var s = this.scales.x, A = this.chartArea;
    var range = s.max - s.min, shrink = range * (factor - 1);
    var f = clamp((px - A.left) / (A.width || 1), 0, 1);
    var min = s.min + shrink * f, max = s.max - shrink * (1 - f);
    if (s.type === 'category') {
      if (s._offset) { range += 1; shrink = range * (factor - 1); min = s.min + shrink * f; max = s.max - shrink * (1 - f); }
      var a = Math.round(min), b = Math.round(max);
      if (a === s.min && b === s.max) {
        // Always move by at least one step, on the side away from the pointer.
        if (factor > 1) { if (f >= 0.5 && a < b) a += 1; else if (b > a) b -= 1; }
        else { if (f >= 0.5) a -= 1; else b += 1; if (a === s.min && b === s.max) { a -= 1; b += 1; } }
      }
      min = a; max = b;
    }
    var self = this;
    this._setRange(min, max);
    this._fire(z.zoom.onZoom);
    clearTimeout(this._zt);
    this._zt = setTimeout(function () { if (self.canvas) self._fire(z.zoom.onZoomComplete); }, 250);
  };
  P._panTo = function (d, dx) {
    var s = this.scales.x, A = this.chartArea;
    var range = d.max - d.min;
    var per = (s.type === 'category' ? range + (s._offset ? 1 : 0) : range) / (A.width || 1);
    var shift = -dx * per;
    if (s.type === 'category') shift = Math.round(shift);
    var lim = this._z ? this._z.lim : { min: s.min, max: s.max };
    shift = clamp(shift, lim.min - d.min, lim.max - d.max);
    if (!this._z && !shift) return;
    this._setRange(d.min + shift, d.max + shift);
    this._fire(d.z.pan.onPan);
  };

  P.zoomScale = function (id, range, mode) {
    if (id !== 'x' || !range || !this.scales.x) return;
    this._setRange(range.min, range.max);
    var z = this._zoomCfg();
    if (z) this._fire(z.zoom.onZoom);
    void mode;
  };
  P.resetZoom = function (mode) {
    if (this._z) {
      var xo = (this.options.scales || {}).x || {}, o = this._z.orig;
      if (o.hadMin) xo.min = o.min; else delete xo.min;
      if (o.hadMax) xo.max = o.max; else delete xo.max;
      this._z = null;
      this.update(mode || 'reset');
    }
    var z = this._zoomCfg();
    if (z) this._fire(z.zoom.onZoomComplete);
  };
  P.isZoomedOrPanned = function () { return !!this._z; };
  P.getZoomLevel = function () {
    if (!this._z || !this.scales.x) return 1;
    var s = this.scales.x, l = this._z.lim;
    return (l.max - l.min) / ((s.max - s.min) || 1);
  };

  // ---------- public bits ----------

  P.getDatasetMeta = function (i) {
    return this._metas[i] || { index: i, hidden: false, data: [], type: this.config.type };
  };
  P.isDatasetVisible = function (i) { var m = this._metas[i]; return !!m && !m.hidden; };
  P.setDatasetVisibility = function (i, v) { this._vis[i] = !!v; };
  P.hide = function (i) { this._vis[i] = false; this.update(); };
  P.show = function (i) { this._vis[i] = true; this.update(); };
  P.toggleDataVisibility = function (i) { this._hiddenIdx[i] = !this._hiddenIdx[i]; };
  P.getDataVisibility = function (i) { return !this._hiddenIdx[i]; };
  P.toBase64Image = function (type, q) { return this.canvas.toDataURL(type, q); };
  P.getVisibleDatasetCount = function () { return this._metas.filter(function (m) { return !m.hidden; }).length; };

  P.destroy = function () {
    var c = this.canvas;
    if (!c) return;
    (this._listeners || []).forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); });
    this._listeners = [];
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    clearTimeout(this._zt);
    if (this._tipOn) {
      var to = (this.options.plugins || {}).tooltip || {};
      if (typeof to.external === 'function') {
        try { to.external({ chart: this, tooltip: { opacity: 0, title: [], body: [], afterBody: [], labelColors: [], caretX: 0, caretY: 0, dataPoints: [] } }); } catch (e) { /* page handler */ }
      } else hideTip(this);
    }
    this._drag = null;
    try { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, c.width, c.height); } catch (e) { /* detached */ }
    var i = this._init;
    if (i.w === null) c.removeAttribute('width'); else c.setAttribute('width', i.w);
    if (i.h === null) c.removeAttribute('height'); else c.setAttribute('height', i.h);
    c.style.width = i.sw; c.style.height = i.sh; c.style.display = i.sd; c.style.cursor = i.cur; c.style.touchAction = i.ta;
    delete c.__inkChart;
    delete instances[this.id];
    this.canvas = null;
    this.ctx = null;
  };

  // Zoomable charts take sideways touches themselves and leave up and down to the page.
  var baseUpdate = P.update;
  P.update = function (mode) {
    if (this.canvas) {
      var z = (this.options.plugins || {}).zoom;
      this.canvas.style.touchAction = z ? 'pan-y' : this._init.ta;
    }
    return baseUpdate.call(this, mode);
  };

  global.Chart = Chart;
  // The pages check for the old zoom plugin before they ask for zoom.
  global.ChartZoom = { id: 'zoom', ink: true };
})(window);
