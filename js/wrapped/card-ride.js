/* Ride card: one ship as a turning line schematic, with callouts pinned
 * to the model's real hardpoints. story-you.js decides which ship (the one
 * driven most, the one the player ranks best in, the one that went worst)
 * and passes the words and numbers in. */
import { animate, stagger, h, s, fmt, odometer, tracker, REDUCED, T } from './kit.js';
import { numClass } from './cards-you.js';

function inkOf(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/* spec: { sig, model, label, kind, scope, q, quip, note, tone,
 *         calls: [[anchor, label, value]], specs: [[label, value, place]],
 *         others: [[label, ship, time]] the ships driven next most }
 * Anchors are seat, gun and hull; each callout is pinned to that part of
 * the model. */
export function rideCard(ctx, spec) {
  const live = tracker();
  const { model, label, calls } = spec;
  const specs = spec.specs || [];

  const odos = calls.map(([, , value]) => odometer(value));
  const callEls = calls.map(([id, lb], i) => h('div', { class: `wr-call is-${id}` },
    h('span', { class: 'lb', text: lb }), h('span', { class: 'wr-num' }, odos[i].el)));
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const leads = s('svg', { 'aria-hidden': 'true' });
  const idEl = h('p', { class: 'wr-note wr-bay-id' });
  const bay = h('div', { class: 'wr-bay', role: 'img', 'aria-label': `Line drawing of the ${spec.ship || label}` }, canvas, leads, callEls, idEl);
  const len = label.length;

  const el = h('section', { class: 'wr-card wr-ride', data: { tone: spec.tone || 'file' } },
    h('div', { class: 'wr-ride-head' },
      h('p', { class: 'wr-tag' }, h('b', { class: spec.tone === 'lo' ? 'is-low' : null, text: spec.kind }), h('span', { text: spec.scope })),
      h('p', { class: 'wr-q', text: spec.q }),
      h('h2', { class: 'wr-label', data: { len: len > 18 ? 'xl' : len > 13 ? 'l' : len > 9 ? 'm' : 's' }, text: label }),
      h('p', { class: 'wr-quip', text: spec.quip }),
      specs.length ? h('ul', { class: 'wr-ride-specs' }, specs.map(([lb, v, pl]) => h('li', null,
        h('span', { class: 'lb', text: lb }), h('span', { class: numClass(v), text: v }), h('span', { class: 'pl', text: pl })))) : null,
      spec.others && spec.others.length ? h('ul', { class: 'wr-ride-specs is-others' }, spec.others.map(([lb, v, pl]) => h('li', null,
        h('span', { class: 'lb', text: lb }), h('span', { class: 'wr-num is-word', text: v }), h('span', { class: 'pl', text: pl })))) : null,
      spec.note ? h('p', { class: 'wr-note', text: spec.note }) : null),
    bay);

  let plate = null;
  let gone = false;
  const anchorFor = {};
  const narrow = () => window.matchMedia('(max-aspect-ratio: 4/5), (max-width: 720px)').matches;

  // Where each callout box sits in the bay, as fractions of its size.
  function slots() {
    return narrow()
      ? { seat: [0, 0.02, 'l'], gun: [1, 0.02, 'r'], hull: [0, 0.84, 'l'] }
      : { seat: [0.02, 0.06, 'l'], gun: [0.98, 0.1, 'r'], hull: [0.98, 0.74, 'r'] };
  }

  function place() {
    const box = bay.getBoundingClientRect();
    const sl = slots();
    callEls.forEach((callEl, i) => {
      const [fx, fy, side] = sl[calls[i][0]];
      callEl.classList.toggle('is-right', side === 'r');
      callEl.style.top = `${fy * box.height}px`;
      callEl.style.left = side === 'l' ? `${fx * box.width}px` : '';
      callEl.style.right = side === 'r' ? `${(1 - fx) * box.width}px` : '';
    });
    leads.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  }

  const paths = calls.map(() => s('path', { class: 'lead' }));
  const dots = calls.map(() => s('circle', { class: 'dot', r: 4 }));
  leads.append(...paths, ...dots);

  function track() {
    if (!plate) return;
    const box = bay.getBoundingClientRect();
    callEls.forEach((callEl, i) => {
      const p = plate.project(anchorFor[calls[i][0]]);
      if (!p) return;
      const b = callEl.getBoundingClientRect();
      const right = callEl.classList.contains('is-right');
      const x0 = (right ? b.right : b.left) - box.left;
      // The lead leaves the box on the side facing the ship.
      const above = p.y < b.top - box.top;
      const y0 = above ? b.top - box.top - 6 : b.bottom - box.top + 6;
      const y1 = above ? b.bottom - box.top : b.top - box.top;
      const elbow = right ? Math.max(p.x + 14, x0 - 60) : Math.min(p.x - 14, x0 + 60);
      paths[i].setAttribute('d', `M${x0} ${y1}V${y0}H${elbow}L${p.x} ${p.y}`);
      dots[i].setAttribute('cx', p.x);
      dots[i].setAttribute('cy', p.y);
    });
  }

  async function load() {
    if (!model) return;
    const { shipPlate } = await import('./ship-plate.js');
    const made = await shipPlate(canvas, window.vsrData(`models/geometry/${model}.glb`), {
      inks: { base: inkOf('--k0'), line: inkOf('--bone'), hatch: inkOf(`--${spec.sig}`), dim: inkOf('--dim') },
    });
    if (gone) { made.dispose(); return; }
    plate = made;
    const pick = (names) => names.find((n) => plate.has(n));
    anchorFor.seat = pick(['hp_eyepoint', 'cockpit1', 'hull']);
    anchorFor.gun = pick(['hp_gun_1', 'hp_cannon_1', 'hp_rocket_1', 'hp_special_1', 'nose']);
    anchorFor.hull = pick(['flame_1', 'hp_smoke_1', 'tail', 'hull']);
    const z = plate.size;
    idEl.replaceChildren(h('b', { text: `${model.toUpperCase()} · ${fmt.int(plate.triangles)} triangles` }), h('br'),
      `${z.length.toFixed(1)} × ${z.width.toFixed(1)} × ${z.height.toFixed(1)} m, drawn from the game model`);
    place();
    plate.resize();
    if (REDUCED) { plate.setPlot(1); plate.draw(); track(); return; }
    plate.setPlot(0);
    plate.setFill(false);
    plate.start(track);
    const pen = { t: 0 };
    live.add(animate(pen, { t: 1, duration: 1700, ease: 'inOutSine', onUpdate: () => plate.setPlot(pen.t), onComplete: () => plate.setFill(true) }));
  }

  if (!REDUCED) {
    [...callEls, ...paths, ...dots].forEach((n) => { n.style.opacity = 0; });
  }

  return {
    el,
    enter() {
      place();
      load().catch((err) => { console.error('[wrapped] ship plate failed', err); idEl.textContent = 'Drawing unavailable'; });
      if (REDUCED) return;
      const head = [...el.querySelectorAll('.wr-ride-head > *')];
      live.add(animate(head, { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
      callEls.forEach((callEl, i) => {
        const t = 1500 + i * 260;
        live.add(animate([callEl, paths[i], dots[i]], { opacity: [0, 1], duration: 1, delay: t }));
        live.add(odos[i].roll(t));
      });
    },
    exit() { gone = true; live.stop(); if (plate) plate.dispose(); },
    resize() { place(); if (plate) plate.resize(); track(); },
  };
}
