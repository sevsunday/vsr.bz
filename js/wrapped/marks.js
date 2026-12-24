/* Faction marks: the game's three faction logos as flat shapes that take
 * the ink of whatever they sit in. The path data is in logos.js. */
import { s } from './kit.js';
import { LOGOS } from './logos.js';

const logoOf = (fac) => LOGOS[fac] || LOGOS.i;

export function factionMark(fac, cls = 'wr-mark') {
  const logo = logoOf(fac);
  return s('svg', { class: cls, viewBox: logo.box, 'aria-hidden': 'true', data: { fac: LOGOS[fac] ? fac : 'i' } },
    s('path', { d: logo.d, 'fill-rule': 'evenodd' }));
}

/* The same shape for a 2D canvas: fill `path` with the 'evenodd' rule,
 * inside a box `w` by `h` units. */
export function factionLogo(fac) {
  const logo = logoOf(fac);
  const [, , w, h] = logo.box.split(' ').map(Number);
  return { path: new Path2D(logo.d), w, h };
}
