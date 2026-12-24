/* Wrapped kit: DOM helpers, number formats, and the small set of mechanical
 * moves every card shares (odometer, stamp, plot). All motion on the page
 * goes through anime.js with the timings and eases named here, so the whole
 * thing moves like one machine. */
import { animate, stagger, steps, svg as animeSvg } from 'animejs';
import { sound } from './sound.js';

export const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Timings (ms) and eases. Nothing bounces and nothing fades softly. */
export const T = { tick: 70, snap: 160, move: 380, plot: 900, roll: 1100 };
export const E = { snap: 'outExpo', slide: 'inOutQuart', plot: 'inOutSine' };

const SVG_NS = 'http://www.w3.org/2000/svg';

function fill(node, attrs, kids) {
  if (attrs) {
    for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') node.setAttribute('class', v);
      else if (k === 'text') node.textContent = v;
      else if (k === 'data') Object.assign(node.dataset, v);
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

/* Text always goes in as text nodes, never as markup. */
export function h(tag, attrs, ...kids) {
  return fill(document.createElement(tag), attrs, kids);
}

/* A card's label. When the label names something worth explaining
 * (`gloss`: { term, text }), a small "?" sits beside it and opens a note:
 * on hover or focus with a mouse or keyboard, on a tap anywhere else. */
let glossSeq = 0;
export function labelEl(tag, text, len, gloss) {
  const el = h(tag, { class: 'wr-label', data: { len } }, text);
  if (!gloss) return el;
  const id = `wr-gloss-${++glossSeq}`;
  const tip = h('span', { class: 'wr-gloss-tip', id, role: 'tooltip', data: { noNav: '' } }, h('b', { text: gloss.term }), gloss.text);
  const btn = h('button', { class: 'wr-gloss', type: 'button', text: '?', 'aria-label': `What is a ${gloss.term}?`,
    'aria-describedby': id, 'aria-expanded': 'false' });
  const set = (open) => { el.classList.toggle('is-glossed', open); btn.setAttribute('aria-expanded', String(open)); };
  const away = (ev) => { if (!el.contains(ev.target)) { set(false); document.removeEventListener('pointerdown', away, true); } };
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const open = !el.classList.contains('is-glossed');
    set(open);
    if (open) document.addEventListener('pointerdown', away, true);
  });
  btn.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') set(false); });
  el.classList.add('has-gloss');
  el.append(btn, tip);
  return el;
}
export function s(tag, attrs, ...kids) {
  return fill(document.createElementNS(SVG_NS, tag), attrs, kids);
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const fmt = {
  int: (v) => INT.format(Math.round(v)),
  dec: (v, d = 1) => Number(v).toFixed(d),
  pct: (v, d = 1) => (v * 100).toFixed(d) + '%',
  /* hr:mm:ss, the way Sev asked for times. */
  hms(sec) {
    const t = Math.round(sec);
    const p = (n) => String(n).padStart(2, '0');
    return `${Math.floor(t / 3600)}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
  },
  short(v) {
    if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M';
    if (v >= 1e4) return Math.round(v / 1e3) + 'K';
    if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return String(Math.round(v));
  },
  /* m:ss for build timings. */
  clock(sec) {
    const t = Math.round(sec);
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  },
  /* "14 Nov" from an ISO night. */
  day(iso) {
    const d = new Date(iso + 'T12:00:00Z');
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  },
  /* A stat value in the unit the builder names for it. */
  by(kind, v) {
    switch (kind) {
      case 'pct': return fmt.pct(v);
      case 'd1': return fmt.dec(v, 1);
      case 'd2': return fmt.dec(v, 2);
      case 'hours': return fmt.dec(v, 1);
      case 'sec': return fmt.clock(v);
      case 'hms': return fmt.hms(v);
      case 'km': return fmt.int(v);
      default: return fmt.int(v);
    }
  },
  ord(n) {
    const v = n % 100;
    const suf = v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][Math.min(n % 10, 4)] || 'th';
    return n + suf;
  },
};

/* A card keeps every animation it starts so the stage can stop them when
 * the card leaves. With reduced motion set, animations jump to their end. */
export function tracker() {
  const live = new Set();
  return {
    add(anim) {
      if (!anim) return anim;
      live.add(anim);
      if (REDUCED && typeof anim.complete === 'function') anim.complete();
      return anim;
    },
    stop() {
      for (const a of live) {
        if (typeof a.pause === 'function') a.pause();
      }
      live.clear();
    },
  };
}

/* Odometer: one window per digit, each holding a strip of numerals that
 * rolls up and stops on the right one. Separators do not roll. */
export function odometer(text, opts = {}) {
  const root = h('span', { class: 'wr-odo', 'aria-label': text, role: 'img' });
  const strips = [];
  let nth = 0;
  for (const ch of String(text)) {
    if (ch >= '0' && ch <= '9') {
      const turns = Math.min(1 + nth, 3);
      const strip = h('span', { 'aria-hidden': 'true' });
      for (let i = 0; i <= turns * 10 + Number(ch); i++) strip.append(h('i', { text: String(i % 10) }));
      strips.push({ strip, to: turns * 10 + Number(ch) });
      root.append(h('span', { class: 'wr-odo-d' }, strip));
      nth++;
    } else {
      root.append(h('span', { class: 'wr-odo-s', 'aria-hidden': 'true', text: ch }));
    }
  }
  const set = (frac) => {
    for (const d of strips) d.strip.style.transform = `translateY(${-d.to * frac}em)`;
  };
  set(REDUCED || opts.start === 'end' ? 1 : 0);
  return {
    el: root,
    roll(delay = 0) {
      if (REDUCED) { set(1); return null; }
      sound.roll(delay, T.roll);
      return animate(strips.map((d) => d.strip), {
        translateY: (el, i) => ['0em', `${-strips[i].to}em`],
        duration: T.roll,
        delay: stagger(60, { start: delay }),
        ease: 'outQuart',
      });
    },
  };
}

/* Stamp: lands oversized and settles at once, then the card takes the hit. */
export function stamp(el, delay = 0, shake = null) {
  if (REDUCED) { el.style.opacity = 1; return null; }
  el.style.opacity = 0;
  sound.stamp(delay + T.snap);
  const base = getComputedStyle(el).transform;
  const rot = base && base !== 'none' ? Math.round(Math.atan2(Number(base.split('(')[1].split(',')[1]), Number(base.split('(')[1].split(',')[0])) * 180 / Math.PI) : 0;
  return animate(el, {
    opacity: [{ to: 1, duration: 1 }],
    scale: [2.6, 1],
    rotate: [rot - 9, rot],
    duration: T.snap,
    delay,
    ease: 'inQuart',
    onComplete() {
      if (shake) animate(shake, { x: [0, -5, 4, -2, 0], y: [0, 3, -2, 1, 0], duration: 220, ease: 'linear' });
    },
  });
}

/* Plot: draw SVG lines the way a pen plotter would. */
export function plot(nodes, opts = {}) {
  const list = Array.from(nodes);
  if (!list.length) return null;
  const drawables = animeSvg.createDrawable(list);
  if (REDUCED) return null;
  return animate(drawables, {
    draw: ['0 0', '0 1'],
    duration: opts.duration || T.plot,
    delay: stagger(opts.gap == null ? 40 : opts.gap, { start: opts.delay || 0 }),
    ease: opts.ease || E.plot,
  });
}

/* Seeded random (mulberry32) so a card looks the same on every visit. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(str) {
  let x = 2166136261;
  for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); }
  return x >>> 0;
}

export { animate, stagger, steps };
