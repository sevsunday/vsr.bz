/* Wrapped's own marks: three faction badges and a few small pictograms,
 * drawn for this page as flat cut shapes. They are not the game's logos. */
import { s } from './kit.js';

const FACTION = {
  // ISDF: a double chevron over a keel bar.
  i: ['M4 21 20 5l16 16-5 5L20 15 9 26Z', 'M11 31 20 22l9 9-4 4-5-5-5 5Z', 'M17 36h6v3h-6Z'],
  // Scion: three blades round a hollow core.
  f: ['M20 2c5 6 6 11 3 16h-6c-3-5-2-10 3-16Z', 'M37 31c-8 1-12-1-15-6l3-5c6 0 10 4 12 11Z', 'M3 31c2-7 6-11 12-11l3 5c-3 5-7 7-15 6Z'],
  // Hadean: a split spearhead.
  e: ['M21.5 2 32 18 21.5 38Z', 'M18.5 2 8 18l10.5 20Z', 'M2 22h7v3H2Z', 'M31 22h7v3h-7Z'],
};

export function factionMark(fac, cls = 'wr-mark') {
  const paths = FACTION[fac] || FACTION.i;
  return s('svg', { class: cls, viewBox: '0 0 40 40', 'aria-hidden': 'true' }, paths.map((d) => s('path', { d })));
}

/* The same shapes as Path2D, for the service record canvas. */
export function factionPaths(fac) {
  return (FACTION[fac] || FACTION.i).map((d) => new Path2D(d));
}
