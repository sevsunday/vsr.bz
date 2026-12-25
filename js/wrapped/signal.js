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
  i: ['i:Assault Tank', 'i:Rocket Tank', 'i:Constructor', 'i:Tank', 'i:Hammer', 'i:Mortar Bike', 'i:Walker', 'i:Missile Scout',
    'i:Turret', 'i:Service Truck', 'i:Gun Tower', 'i:Tug', 'i:APC', 'i:Bomber'],
  f: ['f:Warrior', 'f:Lancer', 'f:Builder', 'f:Titan', 'f:Mauler', 'f:Sentry', 'f:Scout', 'f:Guardian',
    'f:Archer', 'f:Healer', 'f:Gun Spire', 'f:Hauler', 'f:Brawler'],
  e: ['e:Xares', 'e:Hedoux', 'e:Creator', 'e:Zeus', 'e:Krahanos', 'e:Locust', 'e:Xypos', 'e:Xyr Guard',
    'e:Atlas', 'e:Xerrakis', 'e:Defender', 'e:Repair Drone'],
};
/* The ships a cover can wear, from all three factions. Most players are
 * ISDF, so a cover drawn from the player's own faction would repeat. */
const COVER = ['i:Missile Scout', 'i:Rocket Tank', 'i:Assault Tank', 'i:Walker', 'i:Hammer', 'i:Tank', 'i:Mortar Bike',
  'f:Lancer', 'f:Warrior', 'f:Sentry', 'f:Mauler', 'f:Titan',
  'e:Xares', 'e:Hedoux', 'e:Krahanos', 'e:Zeus', 'e:Locust'];
/* The model file behind each name above (stems under data/models/geometry).
 * The year's own `ship_models` wins where it names one; this table covers
 * what nobody flew that year (the Hammer, the constructors, the trucks).
 * check_wrapped.py reads this block and fails on a stem with no file. */
const STOCK = {
  'i:Assault Tank': 'ivatnk00', 'i:Rocket Tank': 'ivrckt00', 'i:Constructor': 'ivcons_skel', 'i:Tank': 'ivtank00',
  'i:Hammer': 'ivrbombvsr00', 'i:Mortar Bike': 'ivmbik00', 'i:Walker': 'ivwalk_skel', 'i:Missile Scout': 'ivmisl00',
  'i:Turret': 'ivturr00', 'i:Service Truck': 'ivserv00', 'i:Gun Tower': 'ibgtow00', 'i:Tug': 'ivtug00',
  'i:APC': 'ivapc00', 'i:Bomber': 'ivbomb00',
  'f:Warrior': 'fvtank_skel', 'f:Lancer': 'fvlancer_skel', 'f:Builder': 'fvconst_skel', 'f:Titan': 'fvtitan_skel',
  'f:Mauler': 'fvwalk_skel', 'f:Sentry': 'fvsent_skel', 'f:Scout': 'fvscout_skel', 'f:Guardian': 'fvturr_skel',
  'f:Archer': 'fvartl_skel', 'f:Healer': 'fvserv00', 'f:Gun Spire': 'fbspir00', 'f:Hauler': 'fvtug00',
  'f:Brawler': 'fvrbombvsr00',
  'e:Xares': 'evtank00', 'e:Hedoux': 'evatank00', 'e:Creator': 'evcon_skel', 'e:Zeus': 'evmisl00',
  'e:Krahanos': 'evwalk_skel', 'e:Locust': 'evmort00', 'e:Xypos': 'evscout00', 'e:Xyr Guard': 'evturr00',
  'e:Atlas': 'evartl00', 'e:Xerrakis': 'evkami00', 'e:Defender': 'ebgt4g00', 'e:Repair Drone': 'evserv_skel',
};
const FACTION = { i: 'ISDF', f: 'Scion', e: 'Hadean' };
const PLAIN = new Set(['Tank', 'Walker', 'Turret', 'Scout', 'Constructor', 'Tug']);

/* One model by its name above: { key, stem, name }, or null with no file known. */
function modelOf(data, key) {
  const stem = (data.ship_models || {})[key] || STOCK[key];
  if (!stem) return null;
  const [f, base] = key.split(':');
  return { key, stem, name: PLAIN.has(base) ? `${FACTION[f]} ${base}` : base };
}

/* Models to hand out in order, starting with the given faction and
 * taking the three factions in turn, skipping the keys in `taken`.
 * `seed` (a player's id) picks where each faction's list starts, so two
 * players of one faction are not dealt the same models in the same order;
 * without it the lists run from the top. Each entry is { key, stem, name }. */
export function decorRota(data, fac, taken = new Set(), seed = '') {
  const order = [fac, ...Object.keys(DECOR).filter((f) => f !== fac)].filter((f) => DECOR[f]);
  const lists = order.map((f) => {
    const at = seed ? hash(`${seed}${f}`) % DECOR[f].length : 0;
    return [...DECOR[f].slice(at), ...DECOR[f].slice(0, at)];
  });
  const out = [];
  const seen = new Set();
  // One from each faction in turn, so neighbouring cards never show the same hangar.
  for (let n = 0; n < Math.max(...lists.map((l) => l.length)); n++) {
    for (const list of lists) {
      const m = list[n] && !taken.has(list[n]) ? modelOf(data, list[n]) : null;
      if (!m || seen.has(m.stem)) continue;
      seen.add(m.stem);
      out.push(m);
    }
  }
  return out;
}

/* The model on a player's cover: one of COVER, chosen by the player's id,
 * so it differs from player to player and is the same on every visit. */
export function coverModel(data, id, taken = new Set()) {
  const pool = COVER.filter((key) => !taken.has(key)).map((key) => modelOf(data, key)).filter(Boolean);
  return pool.length ? pool[hash(`${id}cover`) % pool.length] : null;
}
