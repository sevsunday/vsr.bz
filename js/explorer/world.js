/* 3D map world for the Game Explorer.

 * Reuses the replay engine's module instances (the query strings match the
 * imports inside `_map-analysis/render/js/`). World content sits in a group
 * with scale.z = -1; callers parent ships there in raw engine metres
 * (+X east, +Z north) and read scene positions with getWorldPosition.
 */

import * as THREE from 'three';
import { loadMapData } from '../../_map-analysis/render/js/loader.js?v=terrain1';
import { sampleTerrainHeight, sampleSheetHeight } from '../../_map-analysis/render/js/objects.js?v=pools4';
import {
  buildTerrainSurface, buildTunnelIndex, tunnelAt,
} from '../../_map-analysis/render/js/terrain-owners.js?v=3';
import { buildTileFloorMaterial } from '../../_map-analysis/render/js/tile-floor.js?v=tiles3';
import { buildPropsGroup } from '../../_map-analysis/render/js/props.js?v=props6';
import { mountLiquids } from '../../_map-analysis/render/js/liquids.js?v=liquids2';
import { attachSky, syncSky } from '../../_map-analysis/render/js/sky-dome.js?v=sky-atmo3';
import {
  resolveAtmosphere, applyEngineLights, applyEngineFog, applyTerrainMaterial,
  updateSun, sunDirectionAt,
} from '../../_map-analysis/render/js/atmosphere.js?v=atmo1';
import { createSunShadows, sceneMapBounds } from '../../_map-analysis/render/js/shadows.js?v=shadows1';
import { patchHeight, patchGap } from './pads.js';

const RENDER_PAGE = new URL('../../_map-analysis/render/', import.meta.url);

function heightRampColor(t) {
  const c = new THREE.Color();
  if (t < 0.5) {
    const k = t * 2;
    c.setRGB(0.20 + 0.45 * k, 0.40 + 0.15 * k, 0.18 + 0.14 * k);
  } else {
    const k = (t - 0.5) * 2;
    c.setRGB(0.65 + 0.20 * k, 0.55 + 0.30 * k, 0.32 + 0.53 * k);
  }
  return c;
}

function cellByte(mapData, x, z) {
  const ct = mapData.cellTypesMap;
  const hm = mapData.heightmap;
  if (!ct || !hm) return 0;
  const u = (x - hm.worldOriginX) / hm.cellMetersX;
  const v = (z - hm.worldOriginZ) / hm.cellMetersZ;
  const cx = Math.floor(u);
  const cz = Math.floor(v);
  if (cx < 0 || cz < 0 || cx >= ct.cellsX || cz >= ct.cellsZ) return 0;
  return ct.bytes[cz * ct.cellsX + cx] || 0;
}

function normalAt(hm, x, z) {
  const e = Math.min(hm.cellMetersX, hm.cellMetersZ) || 8;
  const hL = sampleTerrainHeight(hm, x - e, z);
  const hR = sampleTerrainHeight(hm, x + e, z);
  const hD = sampleTerrainHeight(hm, x, z - e);
  const hU = sampleTerrainHeight(hm, x, z + e);
  const n = new THREE.Vector3(hL - hR, 2 * e, hD - hU);
  if (n.lengthSq() < 1e-6) return { x: 0, y: 1, z: 0 };
  n.normalize();
  return { x: n.x, y: n.y, z: n.z };
}

async function drapeMinimap(mesh, mapData) {
  const rel = mapData.minimapRel;
  if (!rel) return false;
  // loader.js resolves minimapRel on the data root (absolute).
  const url = new URL(rel, RENDER_PAGE).href;
  const tex = await new Promise((resolve) => {
    new THREE.TextureLoader().load(url, resolve, undefined, () => resolve(null));
  });
  if (!tex) return false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  const wr = mapData.worldRect;
  const geom = mesh.geometry;
  const pos = geom.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    let u = (pos.getX(i) - wr.minX) / wr.width;
    let v = (wr.maxZ - pos.getZ(i)) / wr.depth;
    if (wr.xFlipped) u = 1 - u;
    if (wr.yFlipped) v = 1 - v;
    uvs[i * 2] = Math.max(0, Math.min(1, u));
    uvs[i * 2 + 1] = Math.max(0, Math.min(1, v));
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  mesh.material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 });
  return true;
}

export async function loadWorld(stem, renderer, opts) {
  // opts.onStage(text): which part of the map is loading (the boot screen).
  const stage = (text) => { if (opts && typeof opts.onStage === 'function') opts.onStage(text); };
  stage('heights and cells');
  const mapData = await loadMapData(String(stem || 'vsreuronig').toLowerCase());
  const hm = mapData.heightmap;
  const surface = buildTerrainSurface(hm, mapData.props, mapData.terrainHires);
  hm.surface = surface;

  const positions = surface.positions;
  const base = surface.base;
  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < base.length; i++) {
    if (base[i] < minH) minH = base[i];
    if (base[i] > maxH) maxH = base[i];
  }
  const colors = new Float32Array(base.length * 3);
  const span = Math.max(1, maxH - minH);
  for (let i = 0; i < base.length; i++) {
    positions[i * 3 + 1] = base[i];
    const c = heightRampColor((base[i] - minH) / span);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(surface.uvs, 2));
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setIndex(new THREE.BufferAttribute(surface.index, 1));
  geom.computeVertexNormals();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(mapData.skyTint || '#1a2030');
  const worldGroup = new THREE.Group();
  worldGroup.name = 'world-reflect';
  worldGroup.scale.z = -1;
  scene.add(worldGroup);

  const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.9, metalness: 0,
  }));
  mesh.name = 'terrain';
  worldGroup.add(mesh);

  const wantTiles = !opts || opts.tiles !== false;
  let onTiles = false;
  if (wantTiles && mapData.tileComposite) {
    stage('terrain tiles');
    try {
      const built = await buildTileFloorMaterial(renderer, mapData);
      if (built && built.material) {
        mesh.material = built.material;
        onTiles = true;
      }
    } catch (err) {
      console.warn('tile floor', err);
    }
  }
  if (mesh.material && mesh.material.vertexColors) {
    stage('minimap');
    try { await drapeMinimap(mesh, mapData); }
    catch (err) { console.warn('minimap', err); }
  }

  const liquids = mountLiquids(worldGroup, mapData);
  const props = mapData.props || [];
  let propsGroup = null;
  if (props.length) {
    stage(props.length + ' props');
    try {
      propsGroup = await buildPropsGroup(props, hm, renderer);
      worldGroup.add(propsGroup);
    } catch (err) {
      console.warn('props', err);
    }
  }

  // Engine lighting from the .sky sidecar: a flat ambient plus the sun on
  // its east-west arc (the world group is Z-mirrored, hence mirrorZ). The
  // game tiles take the .trn material diffuse (178/255 by default); the
  // minimap drape is an already-shaded fallback and keeps its colour.
  const atmo = resolveAtmosphere(mapData);
  const lights = applyEngineLights(scene, atmo, { mirrorZ: true });
  if (onTiles) applyTerrainMaterial(mesh, atmo);
  const sunDir = sunDirectionAt(atmo, 0, true);

  const wr = mapData.worldRect;
  const camera = new THREE.PerspectiveCamera(62, 1, 0.15, 8000);
  camera.position.set(wr.centerX, 80, -wr.centerZ + 40);
  // mirrorZ: the world group is reflected on Z, so sky sprites authored
  // with compass azimuths (0 = north) point at -Z here.
  const skyState = { scene, camera, mapData, renderer, sun: lights.sun, sunDir, mirrorZ: true };
  stage('sky');
  try { await attachSky(skyState); }
  catch (err) { console.warn('sky', err); }

  // The explorer is always on the ground, so it gets the engine's exact
  // distance fog and visibility clip (nothing drawn past `visibilityrange`).
  // `attachSky` already set the clear colour; the fog keeps its own colour.
  if (opts && opts.fog !== false) applyEngineFog(scene, camera, atmo);
  // The explorer is in the world, so shadows run out to the visibility clip.
  // `?shadows=0` leaves the plain directional sun in place.
  let shadows = null;
  if (!opts || opts.shadows !== false) {
    shadows = createSunShadows({
      scene,
      camera,
      renderer,
      mapBounds: sceneMapBounds(wr, true),
      followFar: true,
    });
    shadows.adoptSun(lights.sun);
    shadows.prepare(mesh);
    if (liquids.waterMesh) shadows.prepare(liquids.waterMesh, { cast: false });
    if (liquids.lavaMesh) shadows.prepare(liquids.lavaMesh, { cast: false });
    if (propsGroup) shadows.prepare(propsGroup);
    shadows.setRange(camera.far, true);
  }
  const startedAt = performance.now();

  const tunnelIndex = buildTunnelIndex(mapData.props);

  function inBounds(x, z) {
    const u = (x - hm.worldOriginX) / hm.cellMetersX;
    const v = (z - hm.worldOriginZ) / hm.cellMetersZ;
    return u >= 0 && v >= 0 && u < hm.cellsX - 1 && v < hm.cellsZ - 1;
  }

  // Stamped building pads, newest last: { patch, inv (raw -> GLB local),
  // y, blend (m) }. probe reads them so physics stands on the same ground
  // the picture shows.
  const pads = [];
  const _v = new THREE.Vector3();

  /** Height of the pads at raw (x, z) blended over `ground`, or null. */
  function padHeight(x, z, ground) {
    for (let i = pads.length - 1; i >= 0; i--) {
      const pad = pads[i];
      _v.set(x, 0, z).applyMatrix4(pad.inv);
      const lx = _v.x;
      const lz = -_v.z;
      const h = patchHeight(pad.patch, lx, lz);
      if (h != null) return pad.y + h;
      if (pad.blend > 0) {
        const d = patchGap(pad.patch, lx, lz);
        if (d > 0 && d < pad.blend) {
          const w = 1 - d / pad.blend;
          return ground + (pad.y - ground) * w;
        }
      }
    }
    return null;
  }

  /**
   * Flatten the terrain under a building, as the engine does when it
   * stands: every surface vertex over a non-null patch cell goes to
   * y + patch height. `toRaw` maps the model's GLB-local frame into raw
   * world metres. `blendRings` is GameObjectClass TerrainBlendRadius
   * ("vertices around the border blended to its height", guide 1430;
   * Building default 3, VSR 0); the ramp across them is linear (renderer
   * choice). The stamp is not undone.
   */
  function stampPad(patch, toRaw, y, blendRings) {
    if (!patch || !patch.heights || !(patch.step > 0)) return 0;
    const inv = toRaw.clone().invert();
    const cell = Math.max(hm.cellMetersX || 8, hm.cellMetersZ || 8);
    const blend = Math.max(0, Number(blendRings) || 0) > 0 ? (Number(blendRings) + 1) * cell : 0;
    const pos = positions;
    const n = Math.min(base.length, (pos.length / 3) | 0);
    let moved = 0;
    for (let i = 0; i < n; i++) {
      _v.set(pos[i * 3], 0, pos[i * 3 + 2]).applyMatrix4(inv);
      const lx = _v.x;
      const lz = -_v.z;
      let want = null;
      const h = patchHeight(patch, lx, lz);
      if (h != null) want = y + h;
      else if (blend > 0) {
        const d = patchGap(patch, lx, lz);
        if (d > 0 && d < blend) want = base[i] + (y - base[i]) * (1 - d / blend);
      }
      if (want == null || Math.abs(want - base[i]) < 1e-4) continue;
      base[i] = want;
      pos[i * 3 + 1] = want;
      moved++;
    }
    pads.push({ patch, inv, y, blend });
    if (moved) {
      geom.attributes.position.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingSphere();
    }
    return moved;
  }

  function probe(x, z, refY) {
    const terrain0 = sampleTerrainHeight(hm, x, z);
    const pad = pads.length ? padHeight(x, z, terrain0) : null;
    const height0 = pad == null ? terrain0 : pad;
    const sheet = sampleSheetHeight(hm, x, z);
    const baseM = hm.baseOffsetM || 0;
    const refAbs = (Number.isFinite(refY) ? refY : height0) + baseM;
    const tube = tunnelAt(tunnelIndex, x, z, refAbs, sheet + baseM);
    const bits = cellByte(mapData, x, z);
    return {
      height: tube ? tube.floorAbs - baseM : height0,
      ceiling: tube ? tube.ceilAbs - baseM : null,
      inBounds: inBounds(x, z),
      cliff: !!(bits & 1),
      water: !!(bits & 2),
      normal: tube || pad != null ? { x: 0, y: 1, z: 0 } : normalAt(hm, x, z),
    };
  }

  const spawns = (mapData.objects || [])
    .filter((o) => o && o.kind === 'spawn_point')
    .map((o, i) => ({ index: i, x: o.x, z: o.z, objClass: o.objClass || '' }));

  return {
    scene,
    camera,
    worldGroup,
    mapData,
    mesh,
    skyState,
    atmosphere: atmo,
    lights,
    spawns,
    probe,
    stampPad,
    groundAt(x, z) { return probe(x, z).height; },
    /** Raw cell_types_map byte at raw (x, z): cliff 1, water 2, building 4,
     * lava 8, sloped 16. */
    cellBits(x, z) { return cellByte(mapData, x, z); },
    /** Cell size (m) and origin of the cell grid, raw metres. */
    cellGrid() {
      const hm = mapData.heightmap;
      return hm ? { size: hm.cellMetersX || 8, x0: hm.worldOriginX, z0: hm.worldOriginZ } : { size: 8, x0: 0, z0: 0 };
    },
    shadows,
    // Per frame: the sun advances along its arc in real time (`sun.period`
    // is in real-time hours), the sprite follows it, and the dome rig is
    // re-fitted to the camera's far plane. `opts.moved` redraws the shadow
    // maps (a still scene keeps the last ones).
    syncSky(camera, frameOpts) {
      skyState.camera = camera;
      const elapsed = (performance.now() - startedAt) / 1000;
      const dir = updateSun(lights, atmo, elapsed, { mirrorZ: true }) || sunDir;
      skyState.sunDir = dir;
      if (skyState.skyRig) syncSky(skyState.skyRig, camera, dir);
      if (shadows) shadows.sync(frameOpts);
    },
  };
}
