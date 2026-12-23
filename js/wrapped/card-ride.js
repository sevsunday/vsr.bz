/* Your Ride: the ship a player flew most, as a turning line schematic with
 * callouts pinned to the model's real hardpoints. With nobody followed, the
 * card shows the playerbase's most-flown ship. */
import { animate, stagger, h, s, fmt, odometer, tracker, REDUCED, T } from './kit.js';

const RIDE_QUIPS = {
  'i:Scout': 'It is the starter ship. You know that, right?',
  'f:Scout': 'Fast, fragile, and you flew it anyway.',
  'e:Xypos': 'Tiny ship, big mouth.',
  'i:Tank': 'Slow, heavy, and somehow still your best idea.',
};

function inkOf(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function rideCard(ctx, spec) {
  const { data, who, player } = ctx;
  const live = tracker();
  const mine = player && player.ships && player.ships.ride;
  const key = mine ? mine.key : Object.entries(data.ships).sort((a, b) => b[1].hours - a[1].hours)[0][0];
  const meta = data.ships[key] || { label: mine ? mine.label : key };
  const model = (data.ship_models || {})[key];
  const label = mine ? mine.label : meta.label;
  const hours = mine ? mine.sec / 3600 : meta.hours;

  const calls = mine
    ? [['seat', 'Seat time', fmt.hms(mine.sec)], ['gun', 'Kills in it', fmt.int(mine.kills)], ['hull', 'Deaths in it', fmt.int(mine.deaths)]]
    : [['seat', 'Hours flown, all pilots', fmt.int(meta.hours)], ['gun', 'Pilots with an hour in it', fmt.int(meta.pilots)]];
  const rank = (x) => (x ? `${fmt.ord(x.place)} of ${x.pool}` : '');
  const specs = mine
    ? [['Kills per death', fmt.dec(mine.kd.v, 2), rank(mine.kd)],
       ['Hits on players', fmt.pct(mine.hit.v), rank(mine.hit)],
       ['Damage a minute', fmt.int(mine.dpm.v), rank(mine.dpm)]]
    : [];

  const odos = calls.map(([, , value]) => odometer(value));
  const callEls = calls.map(([id, lb], i) => h('div', { class: `wr-call is-${id}` },
    h('span', { class: 'lb', text: lb }), h('span', { class: 'wr-num' }, odos[i].el)));
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const leads = s('svg', { 'aria-hidden': 'true' });
  const idEl = h('p', { class: 'wr-note wr-bay-id' });
  const bay = h('div', { class: 'wr-bay', role: 'img', 'aria-label': `Line drawing of the ${label}` }, canvas, leads, callEls, idEl);

  const quip = mine
    ? `${Math.floor(hours)} hours in ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}. ${RIDE_QUIPS[key] || 'You two should get a room.'}`
    : `${fmt.int(hours)} hours in one hull. The people have spoken.`;

  const el = h('section', { class: 'wr-card wr-ride' },
    h('div', { class: 'wr-ride-head' },
      h('p', { class: 'wr-tag' }, h('b', { text: mine ? 'Your ride' : 'The people’s ride' }),
        h('span', { text: mine ? `${who.name} · recorded matches` : 'All pilots · recorded matches' })),
      h('p', { class: 'wr-q', text: mine ? 'What did you fly?' : 'What does everyone fly?' }),
      h('h2', { class: 'wr-label', text: label }),
      h('p', { class: 'wr-quip', text: quip }),
      specs.length ? h('ul', { class: 'wr-ride-specs' }, specs.map(([lb, v, pl]) => h('li', null,
        h('span', { class: 'lb', text: lb }), h('span', { class: 'wr-num', text: v }), h('span', { class: 'pl', text: pl })))) : null,
      h('p', { class: 'wr-note', text: mine ? `Ranked against the ${mine.kd.pool} pilots with an hour or more in this ship.` : 'Pick who you are to see your own ship here.' })),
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
