/* What colour a card wears, and which game models dress the cards that
 * have nothing else to show.
 *
 * Colour follows meaning, not faction: a highlight is cool (blue, green,
 * violet), a lowlight is warm (red-orange, amber), and a card that is
 * neither stays bone. The stage's shutter takes the incoming card's
 * colour, so a lowlight arrives in red or amber. The three faction inks
 * are kept for charts that set the factions against each other. */
import { hash } from './kit.js';

const COOL = ['isdf', 'mint', 'violet'];
const WARM = ['hadean', 'amber'];

/* `tone` is 'hi', 'lo' or anything else; `id` spreads the cards of one
 * tone across its colours, the same way on every visit. */
export function toneSig(tone, id = '') {
  const pick = (list) => list[hash(String(id)) % list.length];
  return tone === 'hi' ? pick(COOL) : tone === 'lo' ? pick(WARM) : 'bone';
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
