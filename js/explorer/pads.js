/* Building pads. A building model's hidden terrain__h surface is baked into
 * data/models/index.json as `terrainPatch` {minX, minZ, step, cols, rows,
 * heights} in engine-local metres (null where the model owns no ground).
 * The engine snaps the terrain under a building to that surface; the 3D
 * replay does the same (terrain-owners.js stampStructurePads). Engine
 * local (lx, lz) is the model's GLB point (lx, 0, -lz) (the GLB stores Z
 * negated). */

/** Patch height at engine-local (lx, lz), null outside or on a null cell. */
export function patchHeight(p, lx, lz) {
  const u = (lx - p.minX) / p.step;
  const v = (lz - p.minZ) / p.step;
  if (u < -1e-3 || v < -1e-3 || u > p.cols - 1 + 1e-3 || v > p.rows - 1 + 1e-3) return null;
  const c0 = Math.max(0, Math.min(p.cols - 2, Math.floor(u)));
  const r0 = Math.max(0, Math.min(p.rows - 2, Math.floor(v)));
  const fu = Math.max(0, Math.min(1, u - c0));
  const fv = Math.max(0, Math.min(1, v - r0));
  const H = p.heights;
  const i = r0 * p.cols + c0;
  const h00 = H[i]; const h10 = H[i + 1]; const h01 = H[i + p.cols]; const h11 = H[i + p.cols + 1];
  if (h00 == null || h10 == null || h01 == null || h11 == null) return null;
  return (h00 * (1 - fu) + h10 * fu) * (1 - fv) + (h01 * (1 - fu) + h11 * fu) * fv;
}

/** Distance (m) from engine-local (lx, lz) to the patch rectangle; 0 inside. */
export function patchGap(p, lx, lz) {
  const x1 = p.minX + (p.cols - 1) * p.step;
  const z1 = p.minZ + (p.rows - 1) * p.step;
  const dx = Math.max(p.minX - lx, 0, lx - x1);
  const dz = Math.max(p.minZ - lz, 0, lz - z1);
  return Math.hypot(dx, dz);
}
