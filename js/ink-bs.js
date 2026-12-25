/* Ink stand-in for Bootstrap's script.
 *
 * The site's pages and scripts were written against Bootstrap 5: its class
 * names, its data-bs-* attributes, window.bootstrap and the *.bs.* events.
 * Bootstrap is gone. This classic script answers to the same names so that
 * code keeps working unchanged while the page packages move it to the ink
 * kit (js/ink/ui.js). Its look lives in css/ink-bs.css.
 *
 * Covered, because the site uses them: Modal, Offcanvas, Dropdown, Tab,
 * Collapse, Tooltip, Popover, Toast, the "button" toggle, and the data API
 * (data-bs-toggle, data-bs-target, data-bs-dismiss, data-bs-auto-close,
 * data-bs-placement, data-bs-title, data-bs-content, data-bs-html,
 * data-bs-trigger, data-bs-custom-class, data-bs-backdrop, data-bs-keyboard,
 * data-bs-delay). Nothing is animated beyond what the CSS does.
 *
 * It is scaffolding: the cleanup package deletes it.
 */
(function () {
  'use strict';
  if (window.bootstrap && window.bootstrap.__ink) return;

  var store = new WeakMap();   // element -> { NAME: instance }
  function el(x) { return typeof x === 'string' ? document.querySelector(x) : x; }
  function data(node, key) {
    var v = node.getAttribute('data-bs-' + key);
    if (v === null) return undefined;
    if (v === 'true') return true;
    if (v === 'false') return false;
    return v;
  }
  function fire(node, type, detail) {
    var ev = new CustomEvent(type, { bubbles: true, cancelable: true });
    for (var k in detail || {}) ev[k] = detail[k];
    node.dispatchEvent(ev);
    return ev;
  }
  function later(fn) { setTimeout(fn, 0); }
  function targetOf(trigger) {
    var sel = trigger.getAttribute('data-bs-target');
    if (!sel || sel === '#') {
      var href = trigger.getAttribute('href');
      sel = href && href.charAt(0) === '#' && href.length > 1 ? href : null;
    }
    if (!sel) return null;
    try { return document.querySelector(sel); } catch (e) { return null; }
  }
  function visible(node) { return !!(node && (node.offsetWidth || node.offsetHeight || node.getClientRects().length)); }
  var FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

  /* ---- Base ---- */
  function Base(element, config) {
    element = el(element);
    if (!element) return;
    this._element = element;
    this._config = config || {};
    var bag = store.get(element);
    if (!bag) { bag = {}; store.set(element, bag); }
    bag[this.constructor.NAME] = this;
  }
  Base.prototype.dispose = function () {
    var bag = this._element && store.get(this._element);
    if (bag) delete bag[this.constructor.NAME];
    this._element = null;
  };
  function statics(Ctor, name) {
    Ctor.NAME = name;
    Ctor.getInstance = function (element) {
      element = el(element);
      var bag = element && store.get(element);
      return (bag && bag[name]) || null;
    };
    Ctor.getOrCreateInstance = function (element, config) {
      return Ctor.getInstance(element) || new Ctor(element, typeof config === 'object' ? config : null);
    };
  }
  function inherit(Ctor, name) {
    Ctor.prototype = Object.create(Base.prototype);
    Ctor.prototype.constructor = Ctor;
    statics(Ctor, name);
  }

  /* ---- Scroll lock and backdrops, shared by Modal and Offcanvas ---- */
  var locks = 0;
  function lock() { if (locks++ === 0) { document.body.classList.add('modal-open'); document.body.style.overflow = 'hidden'; } }
  function unlock() { if (--locks <= 0) { locks = 0; document.body.classList.remove('modal-open'); document.body.style.overflow = ''; } }
  function backdrop(cls, onClick) {
    var b = document.createElement('div');
    b.className = cls + ' show';
    b.addEventListener('mousedown', onClick);
    document.body.appendChild(b);
    return b;
  }
  function trapFocus(container, e) {
    if (e.key !== 'Tab') return;
    var items = Array.prototype.filter.call(container.querySelectorAll(FOCUSABLE), visible);
    if (!items.length) { e.preventDefault(); container.focus(); return; }
    var first = items[0]; var last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  var layers = [];   // open modals and offcanvases, newest last
  document.addEventListener('keydown', function (e) {
    var top = layers[layers.length - 1];
    if (!top) return;
    if (e.key === 'Escape') {
      if (top._keyboard()) { e.preventDefault(); top.hide(); }
      return;
    }
    trapFocus(top._element, e);
  });

  /* ---- Modal ---- */
  function Modal(element, config) { Base.call(this, element, config); this._shown = false; }
  inherit(Modal, 'modal');
  Modal.prototype._opt = function (key, dflt) {
    if (this._config[key] !== undefined) return this._config[key];
    var v = data(this._element, key);
    return v === undefined ? dflt : v;
  };
  Modal.prototype._keyboard = function () { return this._opt('keyboard', true) !== false; };
  Modal.prototype.toggle = function (related) { return this._shown ? this.hide() : this.show(related); };
  Modal.prototype.show = function (related) {
    var self = this; var node = this._element;
    if (!node || this._shown) return;
    if (fire(node, 'show.bs.modal', { relatedTarget: related || null }).defaultPrevented) return;
    this._shown = true;
    this._return = related || document.activeElement;
    lock();
    var mode = this._opt('backdrop', true);
    if (mode !== false) this._backdrop = backdrop('modal-backdrop', function () {});
    if (!node.parentNode || node.parentNode.nodeType !== 1) document.body.appendChild(node);
    node.style.display = 'block';
    node.removeAttribute('aria-hidden');
    node.setAttribute('aria-modal', 'true');
    node.setAttribute('role', 'dialog');
    node.scrollTop = 0;
    node.classList.add('show');
    layers.push(this);
    // A press that starts and ends on the dim area outside the dialog closes it.
    this._down = function (e) { self._downOn = e.target; };
    this._click = function (e) {
      if (e.target !== node || self._downOn !== node) return;
      if (mode === 'static') return;
      self.hide();
    };
    node.addEventListener('mousedown', this._down);
    node.addEventListener('click', this._click);
    if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
    later(function () {
      if (!self._shown || !self._element) return;
      var auto = node.querySelector('[autofocus]');
      try { (auto || node).focus({ preventScroll: true }); } catch (e) { /* not focusable */ }
      fire(node, 'shown.bs.modal', { relatedTarget: related || null });
    });
  };
  Modal.prototype.hide = function () {
    var self = this; var node = this._element;
    if (!node || !this._shown) return;
    if (fire(node, 'hide.bs.modal').defaultPrevented) return;
    this._shown = false;
    node.classList.remove('show');
    node.style.display = 'none';
    node.setAttribute('aria-hidden', 'true');
    node.removeAttribute('aria-modal');
    node.removeEventListener('mousedown', this._down);
    node.removeEventListener('click', this._click);
    if (this._backdrop) { this._backdrop.remove(); this._backdrop = null; }
    var i = layers.indexOf(this); if (i >= 0) layers.splice(i, 1);
    unlock();
    var back = this._return; this._return = null;
    later(function () {
      if (back && back.focus && document.contains(back)) { try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
      fire(node, 'hidden.bs.modal');
    });
  };
  Modal.prototype.handleUpdate = function () {};
  Modal.prototype.dispose = function () {
    if (this._shown && this._element) {
      var node = this._element;
      this._shown = false;
      node.classList.remove('show'); node.style.display = 'none';
      node.removeEventListener('mousedown', this._down); node.removeEventListener('click', this._click);
      if (this._backdrop) this._backdrop.remove();
      var i = layers.indexOf(this); if (i >= 0) layers.splice(i, 1);
      unlock();
    }
    Base.prototype.dispose.call(this);
  };

  /* ---- Offcanvas ---- */
  function Offcanvas(element, config) { Base.call(this, element, config); this._shown = false; }
  inherit(Offcanvas, 'offcanvas');
  Offcanvas.prototype._opt = Modal.prototype._opt;
  Offcanvas.prototype._keyboard = Modal.prototype._keyboard;
  Offcanvas.prototype.toggle = function (related) { return this._shown ? this.hide() : this.show(related); };
  Offcanvas.prototype.show = function (related) {
    var self = this; var node = this._element;
    if (!node || this._shown) return;
    if (fire(node, 'show.bs.offcanvas', { relatedTarget: related || null }).defaultPrevented) return;
    this._shown = true;
    this._return = related || document.activeElement;
    var mode = this._opt('backdrop', true);
    if (mode !== false) this._backdrop = backdrop('offcanvas-backdrop', function () { if (mode !== 'static') self.hide(); });
    if (!this._opt('scroll', false)) { lock(); this._locked = true; }
    node.setAttribute('aria-modal', 'true');
    node.setAttribute('role', 'dialog');
    node.classList.add('show');
    if (!node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
    layers.push(this);
    later(function () {
      if (!self._shown) return;
      try { node.focus({ preventScroll: true }); } catch (e) { /* not focusable */ }
      fire(node, 'shown.bs.offcanvas', { relatedTarget: related || null });
    });
  };
  Offcanvas.prototype.hide = function () {
    var node = this._element;
    if (!node || !this._shown) return;
    if (fire(node, 'hide.bs.offcanvas').defaultPrevented) return;
    this._shown = false;
    node.classList.remove('show');
    node.removeAttribute('aria-modal');
    node.removeAttribute('role');
    if (this._backdrop) { this._backdrop.remove(); this._backdrop = null; }
    if (this._locked) { unlock(); this._locked = false; }
    var i = layers.indexOf(this); if (i >= 0) layers.splice(i, 1);
    var back = this._return; this._return = null;
    later(function () {
      if (back && back.focus && document.contains(back) && visible(back)) { try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
      fire(node, 'hidden.bs.offcanvas');
    });
  };
  // A responsive offcanvas (offcanvas-md and friends) is plain content on a wide screen: close it when the window grows.
  window.addEventListener('resize', function () {
    for (var i = layers.length - 1; i >= 0; i--) {
      var l = layers[i];
      if (l instanceof Offcanvas && getComputedStyle(l._element).position !== 'fixed') l.hide();
    }
  });

  /* ---- Floating placement, shared by Dropdown, Tooltip and Popover ---- */
  function placeBy(panel, anchor, placement, gap) {
    var r = anchor.getBoundingClientRect();
    var w = panel.offsetWidth; var h = panel.offsetHeight;
    var vw = document.documentElement.clientWidth; var vh = window.innerHeight;
    var side = placement;
    if (side === 'auto') side = 'top';
    if (side === 'top' && r.top - h - gap < 4 && vh - r.bottom > r.top) side = 'bottom';
    else if (side === 'bottom' && r.bottom + h + gap > vh - 4 && r.top > vh - r.bottom) side = 'top';
    else if (side === 'left' && r.left - w - gap < 4) side = 'right';
    else if (side === 'right' && r.right + w + gap > vw - 4) side = 'left';
    var top; var left;
    if (side === 'top' || side === 'bottom') {
      top = side === 'top' ? r.top - h - gap : r.bottom + gap;
      left = r.left + r.width / 2 - w / 2;
    } else {
      left = side === 'left' ? r.left - w - gap : r.right + gap;
      top = r.top + r.height / 2 - h / 2;
    }
    left = Math.max(4, Math.min(left, vw - w - 4));
    top = Math.max(4, Math.min(top, vh - h - 4));
    panel.style.position = 'fixed';
    panel.style.top = Math.round(top) + 'px';
    panel.style.left = Math.round(left) + 'px';
    panel.setAttribute('data-popper-placement', side);
    var arrow = panel.querySelector('.tooltip-arrow, .popover-arrow');
    if (arrow) {
      if (side === 'top' || side === 'bottom') { arrow.style.left = Math.round(Math.max(8, Math.min(w - 8, r.left + r.width / 2 - left))) + 'px'; arrow.style.top = ''; }
      else { arrow.style.top = Math.round(Math.max(8, Math.min(h - 8, r.top + r.height / 2 - top))) + 'px'; arrow.style.left = ''; }
    }
    return side;
  }

  /* ---- Dropdown ---- */
  var openDrops = [];
  function Dropdown(element, config) {
    Base.call(this, element, config);
    if (!this._element) return;
    var t = this._element;
    var parent = t.parentNode;
    this._menu = null;
    for (var n = t.nextElementSibling; n; n = n.nextElementSibling) if (n.classList.contains('dropdown-menu')) { this._menu = n; break; }
    if (!this._menu) for (var p = t.previousElementSibling; p; p = p.previousElementSibling) if (p.classList.contains('dropdown-menu')) { this._menu = p; break; }
    if (!this._menu && parent) this._menu = parent.querySelector('.dropdown-menu');
  }
  inherit(Dropdown, 'dropdown');
  Dropdown.prototype._opt = Modal.prototype._opt;
  Dropdown.prototype._isShown = function () { return !!(this._menu && this._menu.classList.contains('show')); };
  Dropdown.prototype.toggle = function () { return this._isShown() ? this.hide() : this.show(); };
  Dropdown.prototype._static = function () {
    var t = this._element;
    if (this._opt('display', 'dynamic') === 'static') return true;
    // Inside the top bar the menu is laid out by CSS: under its button on a wide screen, in the flow of the folded menu on a phone.
    return !!t.closest('.navbar');
  };
  Dropdown.prototype.update = function () {
    var t = this._element; var m = this._menu;
    if (!t || !m || !this._isShown()) return;
    if (this._static()) { m.setAttribute('data-bs-popper', 'static'); return; }
    m.style.position = 'fixed';
    m.style.margin = '0';
    m.style.right = 'auto'; m.style.bottom = 'auto';
    var r = t.getBoundingClientRect();
    var w = m.offsetWidth; var h = m.offsetHeight;
    var vw = document.documentElement.clientWidth; var vh = window.innerHeight;
    var up = !!t.closest('.dropup');
    var end = m.classList.contains('dropdown-menu-end') || !!t.closest('.dropend');
    var top = up ? r.top - h - 2 : r.bottom + 2;
    if (!up && top + h > vh - 4 && r.top - h - 2 >= 4) top = r.top - h - 2;
    if (up && top < 4) top = r.bottom + 2;
    var left = end ? r.right - w : r.left;
    left = Math.max(4, Math.min(left, vw - w - 4));
    if (h > vh - 8) { top = 4; m.style.maxHeight = (vh - 8) + 'px'; m.style.overflowY = 'auto'; }
    m.style.top = Math.round(Math.max(4, top)) + 'px';
    m.style.left = Math.round(left) + 'px';
    m.setAttribute('data-bs-popper', 'fixed');
  };
  Dropdown.prototype.show = function () {
    var t = this._element; var m = this._menu;
    if (!t || !m || this._isShown() || t.disabled || t.classList.contains('disabled')) return;
    if (fire(t, 'show.bs.dropdown', { relatedTarget: t }).defaultPrevented) return;
    t.classList.add('show'); m.classList.add('show');
    t.setAttribute('aria-expanded', 'true');
    openDrops.push(this);
    this.update();
    fire(t, 'shown.bs.dropdown', { relatedTarget: t });
  };
  Dropdown.prototype.hide = function () {
    var t = this._element; var m = this._menu;
    if (!t || !m || !this._isShown()) return;
    if (fire(t, 'hide.bs.dropdown', { relatedTarget: t }).defaultPrevented) return;
    t.classList.remove('show'); m.classList.remove('show');
    t.setAttribute('aria-expanded', 'false');
    m.removeAttribute('data-bs-popper');
    m.style.position = ''; m.style.top = ''; m.style.left = ''; m.style.margin = ''; m.style.right = ''; m.style.bottom = ''; m.style.maxHeight = ''; m.style.overflowY = '';
    var i = openDrops.indexOf(this); if (i >= 0) openDrops.splice(i, 1);
    fire(t, 'hidden.bs.dropdown', { relatedTarget: t });
  };
  Dropdown.prototype.dispose = function () { if (this._element && this._isShown()) this.hide(); Base.prototype.dispose.call(this); };
  function closeDrops(e) {
    openDrops.slice().forEach(function (d) {
      var t = d._element; var m = d._menu;
      if (!t || !m) return;
      if (e) {
        if (t.contains(e.target)) return;
        var auto = d._opt('auto-close', d._opt('autoClose', true));
        var inside = m.contains(e.target);
        if (auto === false) return;
        if (auto === 'outside' && inside) return;
        if (auto === 'inside' && !inside) return;
        // A form control inside a menu is for typing in, not for dismissing.
        if (inside && e.target.closest && e.target.closest('input, select, textarea, label, form')) return;
      }
      d.hide();
    });
  }
  function repositionDrops() { openDrops.forEach(function (d) { d.update(); }); }
  window.addEventListener('scroll', repositionDrops, true);
  window.addEventListener('resize', repositionDrops);

  /* ---- Tab ---- */
  function Tab(element, config) { Base.call(this, element, config); }
  inherit(Tab, 'tab');
  var TAB_SEL = '[data-bs-toggle="tab"], [data-bs-toggle="pill"], [data-bs-toggle="list"]';
  Tab.prototype._list = function () { return this._element.closest('.nav, .list-group, [role="tablist"]'); };
  Tab.prototype.show = function () {
    var next = this._element;
    if (!next || next.classList.contains('active') || next.disabled || next.classList.contains('disabled')) return;
    var list = this._list();
    var prev = null;
    if (list) {
      var all = list.querySelectorAll(TAB_SEL);
      for (var i = 0; i < all.length; i++) if (all[i].classList.contains('active') && all[i].closest('.nav, .list-group, [role="tablist"]') === list) { prev = all[i]; break; }
    }
    if (prev && fire(prev, 'hide.bs.tab', { relatedTarget: next }).defaultPrevented) return;
    if (fire(next, 'show.bs.tab', { relatedTarget: prev }).defaultPrevented) return;
    if (prev) {
      prev.classList.remove('active');
      prev.setAttribute('aria-selected', 'false');
      prev.setAttribute('tabindex', '-1');
      var oldPane = targetOf(prev);
      if (oldPane) oldPane.classList.remove('active', 'show');
      fire(prev, 'hidden.bs.tab', { relatedTarget: next });
    }
    next.classList.add('active');
    next.setAttribute('aria-selected', 'true');
    next.removeAttribute('tabindex');
    var pane = targetOf(next);
    if (pane) {
      // Any sibling pane left marked active (set in markup, not by a tab) gives way.
      var sibs = pane.parentNode ? pane.parentNode.children : [];
      for (var j = 0; j < sibs.length; j++) if (sibs[j] !== pane && sibs[j].classList.contains('tab-pane')) sibs[j].classList.remove('active', 'show');
      pane.classList.add('active', 'show');
    }
    fire(next, 'shown.bs.tab', { relatedTarget: prev });
  };

  /* ---- Collapse ---- */
  function Collapse(element, config) {
    Base.call(this, element, config);
    if (!this._element) return;
    if (!config || config.toggle !== false) this.toggle();
  }
  inherit(Collapse, 'collapse');
  Collapse.prototype._triggers = function () {
    var node = this._element; var out = [];
    var all = document.querySelectorAll('[data-bs-toggle="collapse"]');
    for (var i = 0; i < all.length; i++) if (targetOf(all[i]) === node) out.push(all[i]);
    return out;
  };
  Collapse.prototype._mark = function (open) {
    this._triggers().forEach(function (t) { t.classList.toggle('collapsed', !open); t.setAttribute('aria-expanded', String(open)); });
  };
  Collapse.prototype._isShown = function () { return this._element.classList.contains('show'); };
  Collapse.prototype.toggle = function () { return this._isShown() ? this.hide() : this.show(); };
  Collapse.prototype.show = function () {
    var node = this._element;
    if (!node || this._isShown()) return;
    if (fire(node, 'show.bs.collapse').defaultPrevented) return;
    node.classList.add('collapse', 'show');
    this._mark(true);
    later(function () { fire(node, 'shown.bs.collapse'); });
  };
  Collapse.prototype.hide = function () {
    var node = this._element;
    if (!node || !this._isShown()) return;
    if (fire(node, 'hide.bs.collapse').defaultPrevented) return;
    node.classList.remove('show');
    this._mark(false);
    later(function () { fire(node, 'hidden.bs.collapse'); });
  };

  /* ---- Tooltip and Popover ---- */
  var ALLOWED = {
    a: ['target', 'href', 'title', 'rel'], area: [], b: [], br: [], col: [], code: [], dd: [], div: [], dl: [], dt: [], em: [], hr: [],
    h1: [], h2: [], h3: [], h4: [], h5: [], h6: [], i: [], img: ['src', 'srcset', 'alt', 'title', 'width', 'height'], li: [], ol: [], p: [],
    pre: [], s: [], small: [], span: [], sub: [], sup: [], strong: [], u: [], ul: [], table: [], thead: [], tbody: [], tr: [], th: [], td: [],
    kbd: [], mark: [], button: ['type'],
  };
  var GLOBAL_ATTR = /^(class|dir|id|lang|role|style|aria-[\w-]+|data-[\w-]+)$/i;
  var SAFE_URL = /^(?:(?:https?|mailto|ftp|tel|file|sms):|[^#&/:?]*(?:[#/?]|$))/i;
  function sanitize(html) {
    var doc = new DOMParser().parseFromString(String(html), 'text/html');
    var nodes = doc.body.querySelectorAll('*');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i]; var tag = n.nodeName.toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(ALLOWED, tag)) { n.remove(); continue; }
      var attrs = Array.prototype.slice.call(n.attributes);
      for (var j = 0; j < attrs.length; j++) {
        var name = attrs[j].nodeName.toLowerCase();
        var ok = GLOBAL_ATTR.test(name) || ALLOWED[tag].indexOf(name) >= 0;
        if (ok && (name === 'href' || name === 'src') && !SAFE_URL.test(attrs[j].nodeValue)) ok = false;
        if (ok && name === 'style' && /expression|url\s*\(|javascript:/i.test(attrs[j].nodeValue)) ok = false;
        if (!ok) n.removeAttribute(attrs[j].nodeName);
      }
    }
    return doc.body.innerHTML;
  }

  function Tip(element, config) {
    Base.call(this, element, config);
    if (!this._element) return;
    var self = this; var node = this._element;
    this._enabled = true;
    this._tip = null;
    this._hover = false;
    this._off = [];
    if (this._config.selector) {
      // Delegated: one instance on a container makes tips for matching descendants on demand.
      var sel = this._config.selector;
      var child = function (e) { return e.target.closest ? e.target.closest(sel) : null; };
      var cfg = {}; for (var k in this._config) if (k !== 'selector') cfg[k] = this._config[k];
      var Ctor = this.constructor;
      var into = function (e) { var c = child(e); if (c && node.contains(c)) Ctor.getOrCreateInstance(c, cfg)._enter(e.type === 'focusin'); };
      var out = function (e) { var c = child(e); var inst = c && Ctor.getInstance(c); if (inst) inst._leave(); };
      this._listen(node, 'mouseover', into); this._listen(node, 'mouseout', out);
      this._listen(node, 'focusin', into); this._listen(node, 'focusout', out);
      return;
    }
    // A native title would show a second, browser-drawn tip.
    var title = node.getAttribute('title');
    if (title) { node.setAttribute('data-bs-original-title', title); if (!node.getAttribute('aria-label') && !node.textContent.trim()) node.setAttribute('aria-label', title); node.removeAttribute('title'); }
    var trig = String(this._opt('trigger', this.constructor.TRIGGER)).split(' ');
    if (trig.indexOf('hover') >= 0) {
      this._listen(node, 'mouseenter', function () { self._enter(false); });
      this._listen(node, 'mouseleave', function () { self._leave(); });
    }
    if (trig.indexOf('focus') >= 0) {
      this._listen(node, 'focusin', function () { self._enter(true); });
      this._listen(node, 'focusout', function () { self._leave(); });
    }
    if (trig.indexOf('click') >= 0) this._listen(node, 'click', function (e) { e.preventDefault(); self.toggle(); });
  }
  Tip.prototype = Object.create(Base.prototype);
  Tip.prototype._listen = function (node, type, fn) { node.addEventListener(type, fn); this._off.push([node, type, fn]); };
  Tip.prototype._opt = function (key, dflt) {
    if (this._config[key] !== undefined) return this._config[key];
    var dashed = key.replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); });
    var v = data(this._element, dashed);
    return v === undefined ? dflt : v;
  };
  Tip.prototype._delay = function (which) {
    var d = this._opt('delay', 0);
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) { d = Number(d) || 0; } }
    return typeof d === 'object' && d ? Number(d[which]) || 0 : Number(d) || 0;
  };
  Tip.prototype._enter = function () {
    var self = this;
    this._hover = true;
    clearTimeout(this._timer);
    var wait = this._delay('show');
    if (wait) this._timer = setTimeout(function () { if (self._hover) self.show(); }, wait); else this.show();
  };
  Tip.prototype._leave = function () {
    var self = this;
    this._hover = false;
    clearTimeout(this._timer);
    var wait = this._delay('hide');
    if (wait) this._timer = setTimeout(function () { if (!self._hover) self.hide(); }, wait); else this.hide();
  };
  Tip.prototype._value = function (key) {
    var v = this._config[key];
    if (typeof v === 'function') v = v.call(this._element, this._element);
    if (v == null || v === '') v = this._element.getAttribute('data-bs-' + key);
    if ((v == null || v === '') && key === 'title') v = this._element.getAttribute('data-bs-original-title') || this._element.getAttribute('title');
    return v == null ? '' : v;
  };
  Tip.prototype._fill = function (slot, value) {
    if (!slot) return;
    if (value && value.nodeType) { slot.textContent = ''; slot.appendChild(value); return; }
    if (this._opt('html', false)) slot.innerHTML = this._opt('sanitize', true) === false ? String(value) : sanitize(value);
    else slot.textContent = String(value);
  };
  Tip.prototype.toggle = function () { return this._tip ? this.hide() : this.show(); };
  Tip.prototype.enable = function () { this._enabled = true; };
  Tip.prototype.disable = function () { this._enabled = false; };
  Tip.prototype.toggleEnabled = function () { this._enabled = !this._enabled; };
  Tip.prototype.update = function () {
    if (!this._tip || !this._element) return;
    var side = placeBy(this._tip, this._element, String(this._opt('placement', this.constructor.PLACEMENT)), this.constructor.GAP);
    this._tip.className = this._tip.className.replace(/\bbs-(tooltip|popover)-(top|bottom|start|end|auto)\b/g, '').trim() + ' bs-' + this.constructor.KIND + '-' + ({ left: 'start', right: 'end' }[side] || side);
  };
  Tip.prototype.show = function () {
    var node = this._element; var K = this.constructor;
    if (!node || !this._enabled || this._tip || this._config.selector) return;
    if (!document.contains(node) || !visible(node)) return;
    var parts = this._build();
    if (!parts) return;
    if (fire(node, 'show.bs.' + K.KIND).defaultPrevented) return;
    var tip = parts;
    var custom = this._opt('customClass', '');
    if (typeof custom === 'function') custom = custom.call(node);
    if (custom) String(custom).split(/\s+/).forEach(function (c) { if (c) tip.classList.add(c); });
    var id = 'ink-' + K.KIND + '-' + (++Tip._n);
    tip.id = id;
    node.setAttribute('aria-describedby', id);
    var host = this._opt('container', false);
    host = host ? el(host) : null;
    (host || document.body).appendChild(tip);
    this._tip = tip;
    fire(node, 'inserted.bs.' + K.KIND);
    tip.classList.add('show');
    this.update();
    openTips.push(this);
    fire(node, 'shown.bs.' + K.KIND);
  };
  Tip.prototype.hide = function () {
    var node = this._element; var K = this.constructor;
    if (!this._tip) return;
    if (node && fire(node, 'hide.bs.' + K.KIND).defaultPrevented) return;
    this._tip.remove(); this._tip = null;
    var i = openTips.indexOf(this); if (i >= 0) openTips.splice(i, 1);
    if (node) { node.removeAttribute('aria-describedby'); fire(node, 'hidden.bs.' + K.KIND); }
  };
  Tip.prototype.setContent = function (content) {
    this._content = content;
    if (this._tip) { for (var sel in content) this._fill(this._tip.querySelector(sel), content[sel]); this.update(); }
  };
  Tip.prototype.dispose = function () {
    clearTimeout(this._timer);
    if (this._tip) { this._tip.remove(); this._tip = null; var i = openTips.indexOf(this); if (i >= 0) openTips.splice(i, 1); }
    this._off.forEach(function (o) { o[0].removeEventListener(o[1], o[2]); });
    this._off = [];
    var node = this._element;
    if (node) {
      node.removeAttribute('aria-describedby');
      var orig = node.getAttribute('data-bs-original-title');
      if (orig) { node.setAttribute('title', orig); node.removeAttribute('data-bs-original-title'); }
    }
    Base.prototype.dispose.call(this);
  };
  Tip._n = 0;
  var openTips = [];
  function refreshTips() {
    openTips.slice().forEach(function (t) {
      if (!t._element || !document.contains(t._element) || !visible(t._element)) { if (t._tip) { t._tip.remove(); t._tip = null; } var i = openTips.indexOf(t); if (i >= 0) openTips.splice(i, 1); return; }
      t.update();
    });
  }
  window.addEventListener('scroll', refreshTips, true);
  window.addEventListener('resize', refreshTips);

  function Tooltip(element, config) { Tip.call(this, element, config); }
  Tooltip.prototype = Object.create(Tip.prototype);
  Tooltip.prototype.constructor = Tooltip;
  statics(Tooltip, 'tooltip');
  Tooltip.KIND = 'tooltip'; Tooltip.TRIGGER = 'hover focus'; Tooltip.PLACEMENT = 'top'; Tooltip.GAP = 6;
  Tooltip.prototype._build = function () {
    var title = this._content && this._content['.tooltip-inner'] != null ? this._content['.tooltip-inner'] : this._value('title');
    if (title === '' || title == null) return null;
    var tip = document.createElement('div');
    tip.className = 'tooltip bs-tooltip-auto';
    tip.setAttribute('role', 'tooltip');
    tip.innerHTML = '<div class="tooltip-arrow"></div><div class="tooltip-inner"></div>';
    this._fill(tip.querySelector('.tooltip-inner'), title);
    return tip;
  };

  function Popover(element, config) { Tip.call(this, element, config); }
  Popover.prototype = Object.create(Tip.prototype);
  Popover.prototype.constructor = Popover;
  statics(Popover, 'popover');
  Popover.KIND = 'popover'; Popover.TRIGGER = 'click'; Popover.PLACEMENT = 'right'; Popover.GAP = 8;
  Popover.prototype._build = function () {
    var c = this._content || {};
    var title = c['.popover-header'] != null ? c['.popover-header'] : this._value('title');
    var body = c['.popover-body'] != null ? c['.popover-body'] : this._value('content');
    if ((title === '' || title == null) && (body === '' || body == null)) return null;
    var tip = document.createElement('div');
    tip.className = 'popover bs-popover-auto';
    tip.setAttribute('role', 'tooltip');
    tip.innerHTML = '<div class="popover-arrow"></div><h3 class="popover-header"></h3><div class="popover-body"></div>';
    var head = tip.querySelector('.popover-header');
    if (title === '' || title == null) head.remove(); else this._fill(head, title);
    this._fill(tip.querySelector('.popover-body'), body);
    return tip;
  };

  /* ---- Toast ---- */
  function Toast(element, config) { Base.call(this, element, config); }
  inherit(Toast, 'toast');
  Toast.prototype._opt = Tip.prototype._opt;
  Toast.prototype.isShown = function () { return this._element.classList.contains('show'); };
  Toast.prototype.show = function () {
    var self = this; var node = this._element;
    if (!node) return;
    if (fire(node, 'show.bs.toast').defaultPrevented) return;
    node.classList.remove('hide');
    node.classList.add('show');
    clearTimeout(this._timer);
    if (this._opt('autohide', true) !== false) this._timer = setTimeout(function () { self.hide(); }, Number(this._opt('delay', 5000)) || 5000);
    later(function () { fire(node, 'shown.bs.toast'); });
  };
  Toast.prototype.hide = function () {
    var node = this._element;
    if (!node || !this.isShown()) return;
    if (fire(node, 'hide.bs.toast').defaultPrevented) return;
    clearTimeout(this._timer);
    node.classList.remove('show');
    node.classList.add('hide');
    later(function () { fire(node, 'hidden.bs.toast'); });
  };
  Toast.prototype.dispose = function () { clearTimeout(this._timer); if (this._element) this._element.classList.remove('show'); Base.prototype.dispose.call(this); };

  /* ---- Data API ---- */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;

    var dismiss = t.closest('[data-bs-dismiss]');
    if (dismiss) {
      var kind = dismiss.getAttribute('data-bs-dismiss');
      var host = targetOf(dismiss) || dismiss.closest('.' + kind);
      var Kind = { modal: Modal, offcanvas: Offcanvas, toast: Toast }[kind];
      if (host && Kind) { if (dismiss.tagName === 'A') e.preventDefault(); Kind.getOrCreateInstance(host).hide(); }
      else if (host && kind === 'alert') host.remove();
    }

    var trigger = t.closest('[data-bs-toggle]');
    var kindT = trigger ? trigger.getAttribute('data-bs-toggle') : '';
    if (kindT !== 'dropdown' || !trigger) closeDrops(e);
    if (!trigger) return;
    if (trigger.disabled || trigger.classList.contains('disabled')) { e.preventDefault(); return; }
    if (kindT === 'dropdown') {
      e.preventDefault();
      var dd = Dropdown.getOrCreateInstance(trigger);
      var was = dd._isShown();
      closeDrops(null);
      if (!was) dd.show();
    } else if (kindT === 'tab' || kindT === 'pill' || kindT === 'list') {
      if (trigger.tagName === 'A') e.preventDefault();
      Tab.getOrCreateInstance(trigger).show();
    } else if (kindT === 'modal') {
      var mt = targetOf(trigger);
      if (mt) { if (trigger.tagName === 'A') e.preventDefault(); Modal.getOrCreateInstance(mt).toggle(trigger); }
    } else if (kindT === 'offcanvas') {
      var ot = targetOf(trigger);
      if (ot) { if (trigger.tagName === 'A') e.preventDefault(); Offcanvas.getOrCreateInstance(ot).toggle(trigger); }
    } else if (kindT === 'collapse') {
      var ct = targetOf(trigger);
      if (ct) {
        if (trigger.tagName === 'A') e.preventDefault();
        var inst = Collapse.getInstance(ct);
        if (inst) inst.toggle(); else new Collapse(ct);   // a new one toggles as it starts, as Bootstrap's does
      }
    } else if (kindT === 'button') {
      var on = trigger.classList.toggle('active');
      trigger.setAttribute('aria-pressed', String(on));
    } else if (kindT === 'popover') {
      if (!Popover.getInstance(trigger)) { e.preventDefault(); Popover.getOrCreateInstance(trigger).show(); }
    }
  });
  // A click outside an open popover closes it, unless the popover is pinned by code.
  document.addEventListener('mousedown', function (e) {
    openTips.slice().forEach(function (tp) {
      if (!(tp instanceof Popover) || !tp._tip) return;
      if (tp._tip.contains(e.target) || tp._element.contains(e.target)) return;
      if (String(tp._opt('trigger', 'click')).indexOf('manual') >= 0) return;
      tp.hide();
    });
  });
  // Tooltips and focus popovers declared in markup start on first hover or focus.
  function lazyTip(e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-bs-toggle="tooltip"], [data-bs-toggle="popover"]') : null;
    if (!t) return;
    var kind = t.getAttribute('data-bs-toggle');
    if (kind === 'tooltip' && !Tooltip.getInstance(t)) Tooltip.getOrCreateInstance(t)._enter();
    else if (kind === 'popover' && !Popover.getInstance(t) && String(t.getAttribute('data-bs-trigger') || '').indexOf(e.type === 'focusin' ? 'focus' : 'hover') >= 0) Popover.getOrCreateInstance(t)._enter();
  }
  document.addEventListener('mouseover', lazyTip);
  document.addEventListener('focusin', lazyTip);

  document.addEventListener('keydown', function (e) {
    // Dropdown keys: Escape closes, arrows walk the items.
    var open = openDrops[openDrops.length - 1];
    if (open) {
      if (e.key === 'Escape') { e.stopPropagation(); open.hide(); try { open._element.focus(); } catch (x) { /* gone */ } return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (e.target.closest && e.target.closest('input, textarea, select')) return;
        var items = Array.prototype.filter.call(open._menu.querySelectorAll('.dropdown-item:not(.disabled):not(:disabled)'), visible);
        if (!items.length) return;
        var i = items.indexOf(document.activeElement);
        i = e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
        items[i < 0 ? 0 : i].focus();
        e.preventDefault();
      }
      return;
    }
    // A closed dropdown opens on ArrowDown from its button.
    var trig = e.target.closest ? e.target.closest('[data-bs-toggle="dropdown"]') : null;
    if (trig && e.key === 'ArrowDown') { e.preventDefault(); Dropdown.getOrCreateInstance(trig).show(); var first = Dropdown.getInstance(trig)._menu.querySelector('.dropdown-item:not(.disabled)'); if (first) first.focus(); return; }
    // Tab lists: arrows move between tabs.
    var tab = e.target.closest ? e.target.closest(TAB_SEL) : null;
    if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End')) {
      var list = tab.closest('.nav, .list-group, [role="tablist"]');
      if (!list) return;
      var tabs = Array.prototype.filter.call(list.querySelectorAll(TAB_SEL), function (x) { return visible(x) && !x.disabled && !x.classList.contains('disabled'); });
      var k = tabs.indexOf(tab);
      if (k < 0) return;
      var n = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (k + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      e.preventDefault();
      tabs[n].focus();
      Tab.getOrCreateInstance(tabs[n]).show();
    }
  }, true);

  window.bootstrap = { __ink: true, Modal: Modal, Offcanvas: Offcanvas, Dropdown: Dropdown, Tab: Tab, Collapse: Collapse, Tooltip: Tooltip, Popover: Popover, Toast: Toast };
})();
