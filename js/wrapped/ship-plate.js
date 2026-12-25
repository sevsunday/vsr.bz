/* Ship schematic: a site 3D model drawn as a technical line plate.
 *
 * three.js is used only as a plotter here. The model's own materials and
 * textures are thrown away. Its triangles are baked into one mesh and drawn
 * twice: a flat fill in the page's base ink with pen hatching on the faces
 * turned away from the light, and the model's hard edges as ink lines on
 * top. No shading, no lights, no glow.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const EDGE_ANGLE = 24;          // degrees; a crease sharper than this is a line
const VIEW_DIR = new THREE.Vector3(1.0, 0.62, 1.3).normalize();
const TURN_RATE = 0.16;         // radians a second

const HATCH_VERT = /* glsl */`
  varying vec3 vView;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const HATCH_FRAG = /* glsl */`
  uniform vec3 uBase;
  uniform vec3 uInk;
  uniform float uGap;
  uniform float uWidth;
  varying vec3 vView;
  void main() {
    // Face normal from screen-space derivatives: flat per triangle, and it
    // always faces the viewer, so the model's own normals are not needed.
    vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
    float lit = dot(n, normalize(vec3(-0.55, 0.75, 0.45)));
    float a = step(mod(gl_FragCoord.x + gl_FragCoord.y, uGap), uWidth);
    float b = step(mod(gl_FragCoord.x - gl_FragCoord.y, uGap), uWidth);
    float ink = 0.0;
    if (lit < 0.28) ink = a;
    if (lit < -0.08) ink = max(a, b);
    gl_FragColor = vec4(mix(uBase, uInk, ink), 1.0);
  }`;

/* `floor`: nothing is drawn under this height. A building's model keeps
 * y = 0 at ground level and carries its footings below it; those are
 * pressed flat onto the ground so the base sits level on the ring. */
function bake(scene, floor) {
  scene.updateMatrixWorld(true);
  const out = [];
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const g = o.geometry;
    const count = g.index ? g.index.count : g.attributes.position.count;
    for (let i = 0; i < count; i++) {
      o.getVertexPosition(g.index ? g.index.getX(i) : i, v);   // applies the skeleton's current pose
      v.applyMatrix4(o.matrixWorld);
      out.push(v.x, floor != null && v.y < floor ? floor : v.y, v.z);
    }
  });
  return new Float32Array(out);
}

/* Hard edges of a baked pose, sorted nose to tail so they can be plotted in order. */
function hardEdges(flat, centre) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(flat.slice(), 3));
  geo.translate(-centre.x, -centre.y, -centre.z);
  const edges = new THREE.EdgesGeometry(geo, EDGE_ANGLE).attributes.position.array;
  geo.dispose();
  const segs = [];
  for (let i = 0; i < edges.length; i += 6) segs.push(edges.subarray(i, i + 6));
  segs.sort((a, b) => Math.min(a[2], a[5]) - Math.min(b[2], b[5]));
  const sorted = new Float32Array(edges.length);
  segs.forEach((seg, i) => sorted.set(seg, i * 6));
  return sorted;
}

const DEPLOY_FRAMES = 24;

function ring(radius, y, ticks) {
  const pts = [];
  const N = 96;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    const a1 = ((i + 1) / N) * Math.PI * 2;
    pts.push(Math.cos(a0) * radius, y, Math.sin(a0) * radius, Math.cos(a1) * radius, y, Math.sin(a1) * radius);
  }
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2;
    const len = i % 9 === 0 ? 0.1 : i % 3 === 0 ? 0.06 : 0.03;
    pts.push(Math.cos(a) * radius, y, Math.sin(a) * radius, Math.cos(a) * radius * (1 + len), y, Math.sin(a) * radius * (1 + len));
  }
  return pts;
}

export async function shipPlate(canvas, url, opts = {}) {
  const inks = Object.assign({ base: '#0a0b09', line: '#ece6d3', hatch: '#4da3ff', dim: '#5f5d50' }, opts.inks);
  const gltf = await new GLTFLoader().loadAsync(url);
  // opts.ground: the model's y = 0 is the ground, and the ring lies on it.
  // opts.deploy: the model's `deploy` clip is baked as a run of poses, folded
  // first and deployed last. setDeploy() picks one; the plate starts deployed.
  const floor = opts.ground ? 0 : null;
  const clip = opts.deploy ? THREE.AnimationClip.findByName(gltf.animations || [], 'deploy') : null;
  const poses = [];
  if (clip && clip.duration > 0) {
    const mixer = new THREE.AnimationMixer(gltf.scene);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;   // stopping would put the folded pose back
    action.play();
    for (let i = 0; i < DEPLOY_FRAMES; i++) {
      mixer.setTime((clip.duration * i) / (DEPLOY_FRAMES - 1));
      poses.push(bake(gltf.scene, floor));
    }
  } else {
    poses.push(bake(gltf.scene, floor));
  }
  const flat = poses[poses.length - 1];
  if (!flat.length) throw new Error('model has no triangles');

  // Framed on the finished pose, so the drawing does not change size as it deploys.
  const solidGeo = new THREE.BufferGeometry();
  solidGeo.setAttribute('position', new THREE.BufferAttribute(flat.slice(), 3));
  solidGeo.computeBoundingBox();
  const box = solidGeo.boundingBox.clone();
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  solidGeo.translate(-centre.x, -centre.y, -centre.z);
  const radius = size.length() / 2;

  const sorted = hardEdges(flat, centre);

  // preserveDrawingBuffer: Save card (snap.js) reads the canvas after the frame is on screen.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, radius * 20);
  camera.position.copy(VIEW_DIR).multiplyScalar(radius * 6);
  camera.lookAt(0, 0, 0);

  const hatch = new THREE.ShaderMaterial({
    vertexShader: HATCH_VERT,
    fragmentShader: HATCH_FRAG,
    uniforms: {
      uBase: { value: new THREE.Color(inks.base) },
      uInk: { value: new THREE.Color(inks.hatch) },
      uGap: { value: 7 },
      uWidth: { value: 1 },
    },
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  });
  // The page's inks are sRGB values and must reach the screen untouched.
  hatch.toneMapped = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  THREE.ColorManagement.enabled = false;
  hatch.uniforms.uBase.value.set(inks.base);
  hatch.uniforms.uInk.value.set(inks.hatch);

  let lineGeo = new LineSegmentsGeometry().setPositions(sorted);
  const lineMat = new LineMaterial({ color: new THREE.Color(inks.line).getHex(), linewidth: 1.5 });
  let total = sorted.length / 6;
  let plotted = 1;

  const turn = new THREE.Group();
  const lines = new LineSegments2(lineGeo, lineMat);
  turn.add(new THREE.Mesh(solidGeo, hatch), lines);
  scene.add(turn);

  // One line drawing per pose, made the first time the pose is shown.
  const lineGeos = poses.map(() => null);
  lineGeos[poses.length - 1] = lineGeo;
  let pose = poses.length - 1;
  function showPose(i) {
    if (i === pose || !poses[i]) return;
    pose = i;
    const at = solidGeo.attributes.position;
    const src = poses[i];
    for (let k = 0; k < src.length; k += 3) at.setXYZ(k / 3, src[k] - centre.x, src[k + 1] - centre.y, src[k + 2] - centre.z);
    at.needsUpdate = true;
    if (!lineGeos[i]) lineGeos[i] = new LineSegmentsGeometry().setPositions(hardEdges(src, centre));
    lineGeo = lineGeos[i];
    lines.geometry = lineGeo;
    total = lineGeo.attributes.instanceStart.count;
    lineGeo.instanceCount = Math.max(0, Math.min(total, Math.round(total * plotted)));
  }

  // Turntable ring with degree ticks, fixed while the ship turns. A grounded
  // building stands on it; anything else floats a little above.
  const deckY = opts.ground ? -centre.y : -size.y / 2 - size.y * 0.18;
  const deckGeo = new LineSegmentsGeometry().setPositions(ring(Math.max(size.x, size.z) * 0.56, deckY, 72));
  const deckMat = new LineMaterial({ color: new THREE.Color(inks.dim).getHex(), linewidth: 1 });
  scene.add(new LineSegments2(deckGeo, deckMat));

  // Named points on the hull (the model's own hardpoints) for callouts.
  const anchors = {};
  gltf.scene.traverse((o) => {
    if (o.name && !o.isMesh && !anchors[o.name]) {
      anchors[o.name] = o.getWorldPosition(new THREE.Vector3()).sub(centre);
    }
  });
  anchors.hull = new THREE.Vector3(0, -size.y * 0.2, 0);
  anchors.nose = new THREE.Vector3(0, 0, box.min.z - centre.z);
  anchors.tail = new THREE.Vector3(0, 0, box.max.z - centre.z);

  let width = 0;
  let height = 0;
  function resize() {
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width));
    height = Math.max(1, Math.round(r.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    const fit = radius * (opts.fit || 0.92);
    const aspect = width / height;
    const halfH = aspect >= 1 ? fit : fit / aspect;
    camera.top = halfH; camera.bottom = -halfH;
    camera.left = -halfH * aspect; camera.right = halfH * aspect;
    camera.updateProjectionMatrix();
    lineMat.resolution.set(width, height);
    deckMat.resolution.set(width, height);
    hatch.uniforms.uGap.value = 7 * dpr;
    hatch.uniforms.uWidth.value = dpr;
  }

  const tmp = new THREE.Vector3();
  function project(name) {
    const a = anchors[name];
    if (!a) return null;
    tmp.copy(a).applyMatrix4(turn.matrixWorld).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * width, y: (-tmp.y * 0.5 + 0.5) * height };
  }

  let raf = 0;
  let last = 0;
  let onFrame = null;
  function draw() {
    turn.updateMatrixWorld(true);
    renderer.render(scene, camera);
    if (onFrame) onFrame();
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    turn.rotation.y += dt * TURN_RATE;
    draw();
  }

  turn.rotation.y = opts.heading == null ? Math.PI * 0.82 : opts.heading;
  resize();

  return {
    size: { length: size.z, width: size.x, height: size.y },
    triangles: flat.length / 9,
    get edges() { return total; },
    has: (name) => !!anchors[name],
    project,
    resize() { resize(); draw(); },
    /* How much of the drawing is plotted, 0 to 1. */
    setPlot(frac) { plotted = frac; lineGeo.instanceCount = Math.max(0, Math.min(total, Math.round(total * frac))); },
    /* Whether the model has a deploy to play, and how far through it the drawing is: 0 folded, 1 deployed. */
    deploys: poses.length > 1,
    deploySec: clip ? clip.duration : 0,
    setDeploy(frac) { showPose(Math.max(0, Math.min(poses.length - 1, Math.round(frac * (poses.length - 1))))); },
    setFill(on) { hatch.uniforms.uInk.value.set(on ? inks.hatch : inks.base); },
    draw,
    start(cb) { onFrame = cb || null; if (!raf) { last = 0; raf = requestAnimationFrame(loop); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    dispose() {
      cancelAnimationFrame(raf); raf = 0;
      solidGeo.dispose(); lineGeos.forEach((g) => g && g.dispose()); deckGeo.dispose();
      hatch.dispose(); lineMat.dispose(); deckMat.dispose();
      renderer.dispose();
    },
  };
}
