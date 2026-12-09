/* Game Explorer: loose scrap on the map (the map's loose_scrap objects,
 * e.g. npscrx), drawn with its own model and worth its GameObjectClass
 * scrapValue. Scavengers pick it up (commands.js). ScrapClass lifeTime
 * (3600 s for npscrx) is not modelled: pieces stay until collected.
 */
import { ShipController } from './ship-controller.js';
import { numOf, odfEntry } from './catalog.js';

export function createLooseScrap({ world, catalog, db }) {
  const pieces = [];
  for (const o of (world.mapData && world.mapData.objects) || []) {
    if (!o || o.kind !== 'loose_scrap') continue;
    const found = odfEntry(db, o.objClass);
    const go = (found && found.data.GameObjectClass) || {};
    pieces.push({
      uid: o.uid, x: o.x, z: o.z, odf: o.objClass,
      value: numOf(go, 'scrapValue', 5),
      ship: null, taken: false,
    });
  }

  // Load the props once; models are shared by the asset cache.
  for (const p of pieces) {
    const model = catalog.modelFor(p.odf);
    if (!model) continue;
    const ship = new ShipController();
    p.ship = ship;
    ship.load(model, null).then(() => {
      if (p.taken) { ship.disposeBody(); return; }
      const y = world.probe(p.x, p.z, 1e4).height;
      ship.applyBody({ x: p.x, y, z: p.z, yaw: (p.x * 13.1 + p.z * 7.7) % (Math.PI * 2) });
      world.worldGroup.add(ship.rig);
    }).catch(() => { p.ship = null; });
  }

  /** Nearest uncollected piece within `r` of raw (x, z). */
  function near(x, z, r) {
    let best = null;
    let bestD = r;
    for (const p of pieces) {
      if (p.taken) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) { best = p; bestD = d; }
    }
    return best;
  }

  function take(p) {
    if (!p || p.taken) return 0;
    p.taken = true;
    if (p.ship) {
      if (p.ship.rig.parent) p.ship.rig.parent.remove(p.ship.rig);
      p.ship.disposeBody();
    }
    return p.value;
  }

  return {
    near,
    take,
    get left() { return pieces.filter((p) => !p.taken).length; },
    get pieces() { return pieces; },
  };
}
