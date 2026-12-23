/* What colour a card wears, and which game models dress the cards that
 * have nothing else to show.
 *
 * Every card has a colour. A lowlight is warm (red-orange, amber) and
 * nothing else is: highlights and plain cards share seven cool colours
 * (blue, lime, purple, teal, green, violet, mint). The stage's shutter takes the
 * incoming card's colour, so a lowlight arrives in red or amber. Inside
 * a chart the three faction inks still mean the factions. The cover and
 * the poster wear the player's faction colour, whichever it is. */
import { hash } from './kit.js';

/* In an order that keeps look-alikes apart: purple is never next to
 * violet, teal never next to blue or mint, green never next to lime. */
export const COOL = ['isdf', 'scion', 'purple', 'teal', 'green', 'violet', 'mint'];
export const WARM = ['hadean', 'amber'];

/* A colour for one thing on its own (a board in board mode): `tone` 'lo'
 * is warm, anything else cool, and `id` picks which, the same on every
 * visit. */
export function toneSig(tone, id = '') {
  const list = tone === 'lo' ? WARM : COOL;
  return list[hash(String(id)) % list.length];
}

/* Colours for a run of cards. Call the result once per card, in story
 * order, with the card's tone: each tone walks its own list, and a card
 * never repeats the colour of the card before it. `seed` picks where the
 * walk starts, `after` is the colour of whatever comes before the first
 * card, and `avoid` (per call) is a colour the next card is already
 * known to wear. `fixed` gives a card a colour chosen elsewhere. */
export function dealer(seed = '', after = '') {
  const at = { cool: hash(`${seed}c`) % COOL.length, warm: hash(`${seed}w`) % WARM.length };
  let last = after;
  const deal = (tone, avoid = '') => {
    const key = tone === 'lo' ? 'warm' : 'cool';
    const list = key === 'warm' ? WARM : COOL;
    let i = at[key];
    for (let n = 0; n < list.length && (list[i % list.length] === last || list[i % list.length] === avoid); n++) i++;
    if (list[i % list.length] === last) i++;   // nothing clears both: the card before wins
    at[key] = i + 1;
    last = list[i % list.length];
    return last;
  };
  deal.fixed = (sig) => { last = sig; return sig; };
  return deal;
}

/* Ships and buildings worth looking at, a faction at a time. The ISDF
 * Scout is left out on purpose: most players drive it most, so it already
 * has its own card in most stories. */
const DECOR = {
  i: ['i:Assault Tank', 'i:Rocket Tank', 'i:Tank', 'i:Mortar Bike', 'i:Walker', 'i:Missile Scout', 'i:Turret', 'i:Gun Tower'],
  f: ['f:Warrior', 'f:Lancer', 'f:Titan', 'f:Mauler', 'f:Sentry', 'f:Scout', 'f:Guardian', 'f:Gun Spire'],
  e: ['e:Xares', 'e:Hedoux', 'e:Zeus', 'e:Krahanos', 'e:Locust', 'e:Xypos', 'e:Xerrakis', 'e:Defender'],
};
const FACTION = { i: 'ISDF', f: 'Scion', e: 'Hadean' };
const PLAIN = new Set(['Tank', 'Walker', 'Turret', 'Scout']);

/* Models to hand out in order, starting with the given faction and
 * taking the three factions in turn, skipping the keys in `taken` and anything without a model on file.
 * Each entry is { stem, name }. */
export function decorRota(data, fac, taken = new Set()) {
  const models = data.ship_models || {};
  const order = [fac, ...Object.keys(DECOR).filter((f) => f !== fac)].filter((f) => DECOR[f]);
  const out = [];
  // One from each faction in turn, so neighbouring cards never show the same hangar.
  for (let n = 0; n < 8; n++) {
    for (const f of order) {
      const key = DECOR[f][n];
      if (!key || taken.has(key) || !models[key]) continue;
      const base = key.split(':')[1];
      out.push({ stem: models[key], name: PLAIN.has(base) ? `${FACTION[f]} ${base}` : base });
    }
  }
  return out;
}
