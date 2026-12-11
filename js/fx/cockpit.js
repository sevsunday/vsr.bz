/* Cockpit models shared by the Weapons Lab range and the Game Explorer.
 *
 * `data/models/cockpits/index.json` maps a hull's geometry stem
 * (`ivtank00`) to the baked `cockpitName` mesh (ODF GameObjectClass
 * cockpitName, guide 1768-1782) and its `cockpitScale`. The mesh is
 * authored around the pilot's eye (the ivtank glass sits ~1.1 m ahead of
 * its origin), so a caller parents it to the view camera at the origin and
 * only the scale applies. It casts and receives no shadows.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { dataUrl } from '../data-root.mjs';

const BASE = new URL(dataUrl('models/cockpits/'));
const TEX_BASE = new URL(dataUrl('models/textures/perf/'));
const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const texCache = new Map();
let indexPromise = null;

/** The cockpit index (cached). Resolves to null when it is not published. */
export function loadCockpitIndex() {
  if (!indexPromise) {
    indexPromise = fetch(new URL('index.json', BASE).href)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return indexPromise;
}

/** Index entry for a geometry stem, or null. */
export function cockpitInfo(index, geomStem) {
  const key = String(geomStem || '').toLowerCase();
  return (index && index.models && index.models[key]) || null;
}

/** Perf-quality model texture by material name (the models viewer's rule). */
function defaultTexture(name) {
  if (texCache.has(name)) return texCache.get(name);
  const pending = new Promise((resolve) => {
    texLoader.load(new URL(name + '.png', TEX_BASE).href, (tex) => {
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      resolve(tex);
    }, undefined, () => resolve(null));
  });
  texCache.set(name, pending);
  return pending;
}

/**
 * Load one cockpit mesh. `info` is an index entry; `loadTexture(name)` may
 * override the texture source (the range passes the models viewer's).
 * Resolves to the scaled root, or null when the file is missing.
 */
export async function loadCockpitModel(info, loadTexture) {
  if (!info || !info.file) return null;
  try {
    const gltf = await gltfLoader.loadAsync(new URL(info.file, BASE).href);
    const root = gltf.scene;
    const mats = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      mats.push(o.material);
    });
    const fetchTex = loadTexture || defaultTexture;
    await Promise.all(mats.map(async (mat) => {
      if (!mat.name) return;
      const tex = await fetchTex(mat.name);
      if (tex) {
        mat.map = tex;
        mat.color = new THREE.Color(0xffffff);
        mat.needsUpdate = true;
      }
    }));
    root.scale.setScalar(info.scale || 1);
    root.name = 'cockpit';
    return root;
  } catch {
    return null;
  }
}
