/* Model bay: a game model plotted as a turning line drawing, for cards that
 * want a prop from the game beside their numbers (a pilot, a scavenger, a
 * recycler, the ship a player is best in). The plotter itself is
 * ship-plate.js; it is loaded only when a card with a model is opened. */
import { animate, h, fmt, tracker, REDUCED } from './kit.js';

/* Stock models by role and faction (stems under data/models/geometry). */
const PROPS = {
  pilot: { i: 'ispilo_rifle_skel', f: 'fspilo_rifle_skel', e: 'espilo_rifle_skel' },
  scav: { i: 'ivscav00', f: 'fvscav00', e: 'evscav00' },
  recycler: { i: 'ibrecy00', f: 'fbrecy00', e: 'ebrecy00' },
  factory: { i: 'ibfact00', f: 'fbforg00', e: 'ebfact00' },
  extractor: { i: 'ibscup01', f: 'fbscup00', e: 'ebscup00' },
  /* The plain extractor a scav deploys into, before its upgrade. */
  pool: { i: 'ibscav01', f: 'fbext00', e: 'ebscav00' },
  tower: { i: 'ibgtow01', f: 'fbspir00', e: 'ebgt2g00' },
  constructor: { i: 'ivcons_skel', f: 'fvconst_skel', e: 'evcon_skel' },
  turret: { i: 'ivturr00', f: 'fvturr_skel', e: 'evturr00' },
  pod: { i: 'apammo00', f: 'apammo00', e: 'apammo00' },
  crate: { i: 'apgun00', f: 'apgun00', e: 'apgun00' },
  scrap: { i: 'npscr200', f: 'npscr200', e: 'npscr200' },
};
/* Extractors are drawn standing on the ground and deployed: the plain one and the upgrade, every faction. */
const DEPLOYS = new Set([...Object.values(PROPS.pool), ...Object.values(PROPS.extractor)]);
/* The tech-up buildings stand on the ground too. */
const GROUNDED = new Set([...DEPLOYS, 'ibarmo00', 'ibcbun00', 'ibtcen00', 'fbforg00', 'fbdowe00', 'fbover00', 'ebarmo00', 'ebfact02']);
export const propStem = (kind, fac) => (PROPS[kind] ? PROPS[kind][fac] || PROPS[kind].i : null);
/* What the game calls a stock model, where the three factions differ. */
const NAMES = {
  constructor: { i: 'Constructor', f: 'Builder', e: 'Creator' },
  turret: { i: 'Turret', f: 'Guardian', e: 'Xyr Guard' },
  pool: { i: 'Extractor', f: 'Extractor', e: 'Refinery' },
};
export const propName = (kind, fac) => (NAMES[kind] ? NAMES[kind][fac] || NAMES[kind].i : null);

const ink = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function modelBay(stem, sig, o = {}) {
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  const cap = o.caption === false ? null : h('p', { class: 'wr-note wr-prop-cap' });
  const el = h('div', { class: `wr-prop${o.cls ? ' ' + o.cls : ''}`, role: 'img', 'aria-label': o.label || 'Line drawing of a game model' }, canvas, cap);
  let plate = null;
  let gone = false;

  async function load(live, delay) {
    if (!stem) return;
    const { shipPlate } = await import('./ship-plate.js');
    const made = await shipPlate(canvas, window.vsrData(`models/geometry/${stem}.glb`), {
      inks: { base: ink('--k0'), line: ink('--bone'), hatch: ink(`--${sig}`), dim: ink('--dim') },
      fit: o.fit, heading: o.heading, ground: GROUNDED.has(stem), deploy: DEPLOYS.has(stem),
    });
    if (gone) { made.dispose(); return; }
    plate = made;
    // A corner model is too small for the full line: its caption is the name alone.
    if (cap) cap.textContent = o.caption === 'name' ? (o.name || stem.toUpperCase()) : `${o.name ? o.name + ' · ' : ''}${stem.toUpperCase()} · ${fmt.int(plate.triangles)} triangles`;
    plate.resize();
    if (REDUCED || o.still) { plate.setPlot(1); plate.setFill(true); plate.draw(); if (o.onReady) o.onReady(plate); return; }
    plate.setPlot(0);
    plate.setFill(false);
    // An extractor is plotted folded, then deploys once the drawing is done.
    if (plate.deploys) plate.setDeploy(0);
    plate.start(o.onFrame);
    const pen = { t: 0 };
    const arm = { t: 0 };
    live.add(animate(pen, { t: 1, duration: 1500, delay, ease: 'inOutSine', onUpdate: () => plate.setPlot(pen.t), onComplete: () => {
      plate.setFill(true);
      if (plate.deploys && !gone) live.add(animate(arm, { t: 1, duration: Math.max(900, Math.min(2600, plate.deploySec * 1000)), delay: 250, ease: 'inOutSine', onUpdate: () => { if (plate) plate.setDeploy(arm.t); } }));
    } }));
    if (o.onReady) o.onReady(plate);
  }

  return {
    el, canvas,
    get plate() { return plate; },
    enter(live, delay = 0) {
      load(live, delay).catch((err) => { console.error('[wrapped] model failed', stem, err); if (cap) cap.textContent = 'Drawing unavailable'; });
    },
    exit() { gone = true; if (plate) plate.dispose(); plate = null; },
    resize() { if (plate) plate.resize(); },
  };
}

/* A small model in the corner of a card that has no instrument to put one
 * beside: decoration only. `card` is what a layout returned; the result is
 * the same card with the model's life tied to it. `model` is { stem, name }. */
export function withCorner(card, model, sig) {
  if (!card || !model || !model.stem) return card;
  const bay = modelBay(model.stem, sig, { name: model.name, cls: 'wr-corner', caption: 'name', label: `Line drawing of a ${model.name || 'game model'}` });
  const live = tracker();
  card.el.classList.add('has-corner');
  card.el.append(bay.el);
  return {
    ...card,
    enter() { card.enter(); bay.enter(live, 700); },
    exit() { live.stop(); bay.exit(); card.exit(); },
    resize() { if (card.resize) card.resize(); bay.resize(); },
  };
}
