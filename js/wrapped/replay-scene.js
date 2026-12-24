/* Gun camera scene: one clip drawn as line art.
 *
 * Like ship-plate.js, three.js is only a plotter here: no lights, no
 * textures, no glow. The terrain is the clip's height grid as a wire mesh.
 * Ships, buildings and the constructor are the site's own game models,
 * reduced to their hard edges and inked by side. A flat fill in the page's
 * base ink sits under every wire so lines behind a hill or a hull are
 * hidden, the way a pen plot would leave them out.
 *
 * Every position comes from the clip file (scripts/wrapped_replays.py). The
 * camera comes from replay-camera.js, which also owns the one conversion
 * between the game's axes and three.js's (toView).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { toView, poseAt, fovFor, heightAt, CAMERA } from './replay-camera.js';

const EDGE_ANGLE = 30;        // degrees; a crease sharper than this is a line
const SHIP_SCALE = 2.0;       // ships are drawn larger than life so they read at range
const FOOT_SIZE = 2.2;        // metres, the marker for a player on foot
const TRAIL_SEC = 10;         // game seconds of another player's path that stay drawn
const TRAIL_FOCUS_SEC = 40;   // ... and of the player the clip follows
const BUILDING_DIM = 0.5;     // buildings are inked this much fainter than ships
const TRACER_MAX = 40;
const BUILDING_YAW = -Math.PI / 2;   // no facing on record: face east, as the full 3D replay does
const JUMP_M = 30;

const models = new Map();     // url -> Promise<{ solid, lines, size }>

function bake(root) {
  root.updateMatrixWorld(true);
  const out = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry;
    const count = g.index ? g.index.count : g.attributes.position.count;
    for (let i = 0; i < count; i++) {
      o.getVertexPosition(g.index ? g.index.getX(i) : i, v);   // applies the skeleton's rest pose
      v.applyMatrix4(o.matrixWorld);
      out.push(v.x, v.y, v.z);
    }
  });
  return new Float32Array(out);
}

/* A game model as a fill and its hard edges, centred on its bounding box. */
function loadModel(url) {
  if (!models.has(url)) {
    models.set(url, new GLTFLoader().loadAsync(url).then((gltf) => {
      const flat = bake(gltf.scene);
      if (!flat.length) throw new Error('model has no triangles');
      const solid = new THREE.BufferGeometry();
      solid.setAttribute('position', new THREE.BufferAttribute(flat, 3));
      solid.computeBoundingBox();
      const centre = solid.boundingBox.getCenter(new THREE.Vector3());
      const size = solid.boundingBox.getSize(new THREE.Vector3());
      solid.translate(-centre.x, -centre.y, -centre.z);
      const lines = new LineSegmentsGeometry().setPositions(new THREE.EdgesGeometry(solid, EDGE_ANGLE).attributes.position.array);
      return { solid, lines, size };
    }));
  }
  return models.get(url);
}

function boxModel(w, hgt, d) {
  const solid = new THREE.BoxGeometry(w, hgt, d);
  const lines = new LineSegmentsGeometry().setPositions(new THREE.EdgesGeometry(solid).attributes.position.array);
  return { solid, lines, size: new THREE.Vector3(w, hgt, d) };
}

function footModel() {
  const solid = new THREE.OctahedronGeometry(FOOT_SIZE);
  solid.scale(0.6, 1, 0.6);
  const lines = new LineSegmentsGeometry().setPositions(new THREE.EdgesGeometry(solid).attributes.position.array);
  return { solid, lines, size: new THREE.Vector3(FOOT_SIZE, FOOT_SIZE * 2, FOOT_SIZE) };
}

/* opts: { inks: { base, grid, gridHi, focus, ally, enemy, target }, modelUrl(stem),
 *         onModel() called each time a game model arrives }
 * path: cameraPath(clip) from replay-camera.js */
export function replayScene(canvas, clip, path, opts) {
  const inks = opts.inks;
  const { tracks, line } = path;
  const focus = clip.focus;
  const sideInk = (side, pi) => (pi === focus ? inks.focus : side === clip.focus_side ? inks.ally : inks.enemy);

  // preserveDrawingBuffer: Save card (snap.js) reads the canvas after the frame is on screen.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  // The page's inks are sRGB values and must reach the screen untouched.
  THREE.ColorManagement.enabled = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(inks.base).getHex(), 420, 2700);
  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far);
  const owned = [];            // geometries and materials this scene made
  const fat = [];              // LineMaterials, which need the canvas size
  const keep = (x) => { owned.push(x); return x; };
  const fatMat = (ink, width, extra) => {
    const m = keep(new LineMaterial({ color: new THREE.Color(ink).getHex(), linewidth: width, ...extra }));
    fat.push(m);
    return m;
  };
  const fillMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(inks.base).getHex(), fog: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }));

  /* ---------- Terrain ---------- */
  const tr = clip.terrain;
  const ground = (x, z) => heightAt(tr, x, z);
  const gridPos = new Float32Array(tr.nx * tr.nz * 3);
  for (let j = 0; j < tr.nz; j++) {
    for (let i = 0; i < tr.nx; i++) {
      gridPos.set(toView([tr.x0 + i * tr.step, tr.h[j * tr.nx + i] / 10, tr.z0 + j * tr.step]), (j * tr.nx + i) * 3);
    }
  }
  const tris = [];
  const wire = [];
  const wireHi = [];
  for (let j = 0; j < tr.nz; j++) {
    for (let i = 0; i < tr.nx; i++) {
      const a = j * tr.nx + i;
      if (i + 1 < tr.nx) (j % 4 === 0 ? wireHi : wire).push(a, a + 1);
      if (j + 1 < tr.nz) (i % 4 === 0 ? wireHi : wire).push(a, a + tr.nx);
      if (i + 1 < tr.nx && j + 1 < tr.nz) tris.push(a, a + 1, a + tr.nx, a + 1, a + tr.nx + 1, a + tr.nx);
    }
  }
  const posAttr = new THREE.BufferAttribute(gridPos, 3);
  const landGeo = keep(new THREE.BufferGeometry());
  landGeo.setAttribute('position', posAttr);
  landGeo.setIndex(tris);
  scene.add(new THREE.Mesh(landGeo, fillMat));
  const wires = [[wire, inks.grid], [wireHi, inks.gridHi]].map(([index, ink]) => {
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', posAttr);
    geo.setIndex(index);
    const mesh = new THREE.LineSegments(geo, keep(new THREE.LineBasicMaterial({ color: new THREE.Color(ink).getHex() })));
    scene.add(mesh);
    return { geo, count: index.length };
  });

  /* ---------- Actors: players, buildings, the constructor ---------- */
  const foot = footModel();
  keep(foot.solid); keep(foot.lines);
  function body(model, ink, width, scale) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(model.solid, fillMat), new LineSegments2(model.lines, fatMat(ink, width)));
    g.scale.setScalar(scale);
    return g;
  }
  const players = clip.players.map((p, pi) => {
    const group = new THREE.Group();
    const ink = sideInk(p.side, pi);
    const width = pi === focus ? 1.9 : 1.25;
    const onFoot = body(foot, ink, width, 1);
    group.add(onFoot);
    scene.add(group);
    return { group, ink, width, onFoot, hulls: new Map(), yaw: null };
  });
  const structs = clip.structs.map((st) => {
    const ink = '#' + new THREE.Color(st.side === clip.focus_side ? inks.ally : inks.enemy).lerp(new THREE.Color(inks.base), BUILDING_DIM).getHexString();
    const group = new THREE.Group();
    const box = boxModel(st.main ? 26 : 14, st.main ? 14 : 9, st.main ? 26 : 14);
    keep(box.solid); keep(box.lines);
    let shown = body(box, ink, 1, 1);
    group.add(shown);
    group.position.set(...toView([st.x, st.y + box.size.y / 2, st.z]));
    scene.add(group);
    return { st, group, ink, swap(model) {
      group.remove(shown);
      shown = body(model, ink, 1, 1);
      group.add(shown);
      group.rotation.y = BUILDING_YAW;
      group.position.set(...toView([st.x, st.y + model.size.y / 2, st.z]));
    } };
  });
  let target = null;
  if (clip.target) {
    const tg = clip.target;
    const box = boxModel(7, 5, 10);
    keep(box.solid); keep(box.lines);
    const group = new THREE.Group();
    let shown = body(box, inks.target, 1.6, SHIP_SCALE * 0.6);
    group.add(shown);
    const y0 = ground(tg.x, tg.z);
    group.position.set(...toView([tg.x, y0 + 4, tg.z]));
    scene.add(group);
    target = { group, swap(model) {
      group.remove(shown);
      shown = body(model, inks.target, 1.6, SHIP_SCALE * 0.75);
      group.add(shown);
      group.position.set(...toView([tg.x, y0 + (model.size.y * SHIP_SCALE * 0.75) / 2, tg.z]));
    } };
  }

  /* ---------- Trails ---------- */
  const n = tracks.n;
  const trails = clip.players.map((p, pi) => {
    const seg = new Float32Array((n - 1) * 6);
    for (let i = 0; i + 1 < n; i++) {
      if (p.x[i] == null || p.x[i + 1] == null) continue;
      const a = [p.x[i] / 10, p.y[i] / 10, p.z[i] / 10];
      const b = [p.x[i + 1] / 10, p.y[i + 1] / 10, p.z[i + 1] / 10];
      if (Math.hypot(b[0] - a[0], b[2] - a[2]) > JUMP_M) { seg.set([...toView(a), ...toView(a)], i * 6); continue; }
      seg.set([...toView(a), ...toView(b)], i * 6);
    }
    if (pi === focus) {
      const geo = keep(new LineSegmentsGeometry().setPositions(seg));
      const mesh = new LineSegments2(geo, fatMat(inks.focus, 2.4));
      mesh.frustumCulled = false;
      scene.add(mesh);
      // An instanced line always draws from its first segment, so the part of the path on show is copied
      // into a buffer of its own each time the newest sample changes.
      const window = TRAIL_FOCUS_SEC * clip.hz;
      geo.setPositions(new Float32Array(window * 6));
      const live = geo.attributes.instanceStart.data;
      let at = -1;
      return (i) => {
        const to = Math.max(0, Math.min(n - 1, i));
        if (to === at) return;
        at = to;
        const from = Math.max(0, to - window);
        live.array.fill(0);
        live.array.set(seg.subarray(from * 6, to * 6));
        live.needsUpdate = true;
        geo.instanceCount = to - from;
      };
    }
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(seg, 3));
    const mesh = new THREE.LineSegments(geo, keep(new THREE.LineBasicMaterial({ color: new THREE.Color(sideInk(p.side, pi)).getHex(), transparent: true, opacity: 0.55 })));
    mesh.frustumCulled = false;
    scene.add(mesh);
    return (i) => {
      const from = Math.max(0, i - TRAIL_SEC * clip.hz);
      geo.setDrawRange(from * 2, Math.max(0, i - from) * 2);
    };
  });

  /* ---------- Tracers: shots in the air ---------- */
  const tracerGeo = keep(new LineSegmentsGeometry());
  tracerGeo.setPositions(new Float32Array(TRACER_MAX * 6));
  tracerGeo.setColors(new Float32Array(TRACER_MAX * 6).fill(1));
  const tracerMesh = new LineSegments2(tracerGeo, fatMat('#ffffff', 1.6, { vertexColors: true }));
  tracerMesh.frustumCulled = false;
  scene.add(tracerMesh);
  const tracerPos = tracerGeo.attributes.instanceStart.data;
  const tracerCol = tracerGeo.attributes.instanceColorStart.data;
  const inkRgb = {};
  const rgbOf = (ink) => { if (!inkRgb[ink]) { const c = new THREE.Color(ink); inkRgb[ink] = [c.r, c.g, c.b]; } return inkRgb[ink]; };

  /* ---------- Where each kill happened ---------- */
  const marks = clip.kills.filter((k) => k.k === focus).map((k) => {
    const r = k.v < 0 ? 6 : 4;
    const y = ground(k.x, k.z) + 0.8;
    const pts = [[-r, 0, -r, r, 0, r], [-r, 0, r, r, 0, -r]].flatMap(([x0, , z0, x1, , z1]) => [...toView([k.x + x0, y, k.z + z0]), ...toView([k.x + x1, y, k.z + z1])]);
    const geo = keep(new LineSegmentsGeometry().setPositions(pts));
    const side = k.v < 0 ? null : clip.players[k.v].side;
    const mesh = new LineSegments2(geo, fatMat(k.v < 0 ? inks.target : sideInk(side, k.v), 1.6));
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    return { k, mesh };
  });

  /* ---------- Models arrive after the first frame ---------- */
  let gone = false;
  const pending = [];
  const want = (stem, use) => {
    if (!stem) return;
    pending.push(loadModel(opts.modelUrl(stem)).then((model) => { if (gone) return; use(model); if (opts.onModel) opts.onModel(); })
      .catch(() => { /* the stand-in stays */ }));
  };
  const hullStems = new Set();
  clip.players.forEach((p) => p.ship.forEach((row) => { if (row[3]) hullStems.add(row[3]); }));
  hullStems.forEach((stem) => want(stem, (model) => {
    players.forEach((pl, pi) => {
      if (!clip.players[pi].ship.some((row) => row[3] === stem)) return;
      const hull = body(model, pl.ink, pl.width, SHIP_SCALE);
      hull.visible = false;
      pl.group.add(hull);
      pl.hulls.set(stem, hull);
    });
  }));
  const ships = Promise.all(pending.slice());
  if (target) want(clip.target.model, (model) => target.swap(model));
  structs.forEach((sx) => want(sx.st.model, (model) => sx.swap(model)));

  /* ---------- Frame ---------- */
  let width = 1;
  let height = 1;
  function resize() {
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width));
    height = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = fovFor(camera.aspect);
    camera.updateProjectionMatrix();
    fat.forEach((m) => m.resolution.set(width, height));
  }

  const tmp = new THREE.Vector3();
  /* A game point on the canvas, or null when it is behind the camera. */
  function project(p) {
    tmp.set(...toView(p)).applyMatrix4(camera.matrixWorldInverse);
    if (tmp.z > -CAMERA.near) return null;
    const depth = -tmp.z;
    tmp.applyMatrix4(camera.projectionMatrix);
    return { x: (tmp.x * 0.5 + 0.5) * width, y: (-tmp.y * 0.5 + 0.5) * height, depth };
  }

  let plotFrac = 1;
  function render(tau) {
    const t = line.tAt(tau);
    const idx = Math.floor(tracks.idx(t));
    const pose = poseAt(path, tau);
    camera.position.set(...toView(pose.eye));
    camera.up.set(0, 1, 0);
    camera.lookAt(...toView(pose.look));
    camera.updateMatrixWorld(true);

    players.forEach((pl, pi) => {
      const pos = tracks.pos(pi, t);
      pl.group.visible = !!pos;
      if (!pos) return;
      pl.group.position.set(...toView(pos));
      // Along its travel, or nose on what its straight shots are landing on.
      const face = tracks.facing(pi, t, pl.yaw);
      pl.yaw = face.travel;
      if (face.yaw != null) pl.group.rotation.y = face.yaw;
      const stem = tracks.ship(pi, t)[3];
      const hull = stem ? pl.hulls.get(stem) : null;
      pl.hulls.forEach((obj) => { obj.visible = obj === hull; });
      pl.onFoot.visible = !hull;
      trails[pi](idx);
    });
    structs.forEach((sx) => { sx.group.visible = sx.st.t0 <= t && (sx.st.t1 == null || sx.st.t1 > t); });
    if (target) target.group.visible = t < clip.target.kill_sec;
    marks.forEach((m) => { m.mesh.visible = t >= m.k.t; });

    let used = 0;
    for (const [sh, vi, a, b] of clip.fire) {
      if (t < a || t > b || used >= TRACER_MAX - 1) continue;
      const from = tracks.pos(sh, t);
      const to = vi < 0 ? (clip.target ? [clip.target.x, clip.target.y + 3, clip.target.z] : null) : tracks.pos(vi, t);
      if (!from || !to) continue;
      const rgb = rgbOf(sideInk(clip.players[sh].side, sh));
      for (let d = 0; d < 2; d++) {
        const u = (tau * 3.2 + d * 0.5 + sh * 0.17) % 1;
        const v = Math.min(1, u + 0.16);
        const at = (k) => toView([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k]);
        tracerPos.array.set([...at(u), ...at(v)], used * 6);
        tracerCol.array.set([...rgb, ...rgb], used * 6);
        used += 1;
      }
    }
    tracerGeo.instanceCount = used;
    tracerPos.needsUpdate = true;
    tracerCol.needsUpdate = true;

    wires.forEach((w) => w.geo.setDrawRange(0, Math.round(w.count * plotFrac / 2) * 2));
    renderer.render(scene, camera);
  }

  resize();
  return {
    ships,                    // resolves once the ship models are in
    resize,
    render,
    project,
    ground,
    get size() { return { width, height }; },
    /* How much of the terrain is plotted, 0 to 1. */
    setPlot(frac) { plotFrac = Math.max(0, Math.min(1, frac)); },
    dispose() {
      gone = true;
      owned.forEach((x) => x.dispose());
      renderer.dispose();
    },
  };
}
