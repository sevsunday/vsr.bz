/* Game Explorer: the game's Build effect, drawn while something is being
 * built or deployed.
 *
 * Builders carry the effect's look in their build section
 * (ConstructionRigClass, DeployBuildingClass, FactoryClass, ScavengerClass;
 * guide 3653-3700, 3871-3949, 4120-4140, 5807):
 *   ChromeEffect      builds with the Chrome method (default true for race f)
 *   BuildSparkConfig  render for the sparks ("sparker"), only without Chrome
 *   LineStartColor / LineFinishColor   the Extrude lines
 *   BeamColor         beams from the builder's hp_special to the lines
 *   lineSolidColor    LOD line colour
 * Those values, the node names and the render ODFs come from the game data.
 * How the object is revealed (a cut plane rising from the base, vertical
 * Extrude strokes at the cut, a faint wireframe above it, beams sweeping
 * the band) is a renderer choice: the engine's Extrude geometry was not
 * read.
 */
import * as THREE from 'three';
import { ShipController } from './ship-controller.js';
import { resolveEffect } from './effects.js';

export { buildLook, soundStem } from './build-look.js';

const STROKES = 28;          // Extrude strokes around the band (renderer choice)
const STROKE_LEN = 2.5;      // metres above the cut (renderer choice)
const BEAMS = 3;             // beams from hp_special (renderer choice)
const BEAM_SWEEP = 0.35;     // band laps per second (renderer choice)
const WIRE_ALPHA = 0.14;     // unbuilt part's outline (renderer choice)
const SPARK_GAP = 0.15;      // seconds between spark re-emits along the band

export function createBuildFx({ worldGroup, catalog, db, fx, audio, teamHex }) {
  const jobs = new Set();
  const _v = new THREE.Vector3();
  const _w = new THREE.Vector3();

  /**
   * Start a build. opts: { odf, x, y, z (raw), yaw, team, time, look,
   * builder (unit or null), sound (loop stem) }. Returns a job:
   * { t, time, progress, ready, cancel(), finish() }.
   */
  function start(opts) {
    const model = catalog.modelFor(opts.odf);
    const job = {
      t: 0,
      time: Math.max(0.2, opts.time || 1),
      get progress() { return Math.min(1, this.t / this.time); },
      ready: false,
      over: false,
      opts,
      cancel() { end(job); },
      finish() { end(job); },
    };
    if (!model) return job;
    const ship = new ShipController();
    job.ship = ship;
    const tint = (teamHex && teamHex[opts.team]) || '#5dadff';
    ship.load(model, tint).then(() => {
      if (job.over) { ship.disposeBody(); return; }
      ship.applyBody({ x: opts.x, y: opts.y, z: opts.z, yaw: opts.yaw || 0 });
      worldGroup.add(ship.rig);
      ship.rig.updateWorldMatrix(true, true);
      dress(job, ship, opts.look);
      job.ready = true;
    }).catch(() => { job.over = true; });
    const at = new THREE.Vector3(opts.x, opts.y, -opts.z);
    if (opts.sound) job.loop = audio.play(opts.sound, { loop: true, multi: true, at });
    if (opts.once) audio.play(opts.once, { loop: false, at });
    jobs.add(job);
    return job;
  }

  /** Clip the model's materials, add the Extrude strokes, beams and sparks. */
  function dress(job, ship, look) {
    // Local bounds of the hull, in the rig's frame.
    const inv = new THREE.Matrix4().copy(ship.rig.matrixWorld).invert();
    const box = new THREE.Box3();
    const meshes = [];
    ship.rig.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      meshes.push(o);
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      box.union(b);
    });
    if (box.isEmpty()) box.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 4, 3));
    job.box = box;
    // The cut planes live in scene space; built part below, outline above.
    job.below = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    job.above = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const wire = new THREE.MeshBasicMaterial({
      color: look.lineSolid.color, transparent: true, opacity: WIRE_ALPHA,
      wireframe: true, depthWrite: false, clippingPlanes: [job.above],
    });
    job.wire = wire;
    for (const o of meshes) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const next = mats.map((m) => {
        if (look.chrome) {
          // Chrome method (renderer choice for the look): a bright metal
          // that gives way to the real materials when the build ends.
          const c = new THREE.MeshPhongMaterial({ color: 0x9aa6b4, specular: 0xffffff, shininess: 120 });
          c.clippingPlanes = [job.below];
          return c;
        }
        m.clippingPlanes = [job.below];
        m.needsUpdate = true;
        return m;
      });
      o.material = Array.isArray(o.material) ? next : next[0];
      o.castShadow = false;
      o.add(new THREE.Mesh(o.geometry, wire));
    }
    // Extrude strokes around the footprint, start colour at the cut fading
    // to the finish colour above it.
    const pos = new Float32Array(STROKES * 2 * 3);
    const col = new Float32Array(STROKES * 2 * 4);
    for (let i = 0; i < STROKES; i++) {
      const [x, z] = perimeter(box, i / STROKES);
      pos.set([x, 0, z, x, STROKE_LEN, z], i * 6);
      const s = look.lineStart;
      const f = look.lineFinish;
      col.set([s.color.r, s.color.g, s.color.b, s.a, f.color.r, f.color.g, f.color.b, f.a], i * 8);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    job.strokes = new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    job.strokes.renderOrder = 6;
    ship.rig.add(job.strokes);
    // Beams from the builder's hp_special to the band.
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BEAMS * 2 * 3), 3));
    job.beams = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({
      color: look.beam.color, transparent: true, opacity: Math.max(0.35, look.beam.a * 3),
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    job.beams.frustumCulled = false;
    job.beams.visible = false;
    worldGroup.add(job.beams);
    // Sparks ride the band (BuildSparkConfig; not drawn with Chrome).
    job.spark = !look.chrome && look.spark ? resolveEffect(db, look.spark) : null;
    job.sparkT = 0;
  }

  /** Point at fraction u around the box's footprint, in rig-local x/z. */
  function perimeter(box, u) {
    const w = box.max.x - box.min.x;
    const d = box.max.z - box.min.z;
    let s = ((u % 1) + 1) % 1 * 2 * (w + d);
    if (s < w) return [box.min.x + s, box.min.z];
    s -= w;
    if (s < d) return [box.max.x, box.min.z + s];
    s -= d;
    if (s < w) return [box.max.x - s, box.max.z];
    s -= w;
    return [box.min.x, box.max.z - s];
  }

  function builderPoint(builder, target) {
    if (!builder || !builder.alive || !builder.ship) return null;
    return builder.ship.worldPointOf('hp_special', target)
      || builder.ship.worldPointOf('hp_special_1', target)
      || null;
  }

  function end(job) {
    if (job.over) return;
    job.over = true;
    jobs.delete(job);
    if (job.loop && job.loop.stop) job.loop.stop();
    if (job.beams) {
      worldGroup.remove(job.beams);
      job.beams.geometry.dispose();
      job.beams.material.dispose();
    }
    if (job.strokes) {
      job.strokes.geometry.dispose();
      job.strokes.material.dispose();
    }
    if (job.wire) job.wire.dispose();
    if (job.ship) {
      if (job.ship.rig.parent) job.ship.rig.parent.remove(job.ship.rig);
      job.ship.disposeBody();
    }
  }

  function update(dt) {
    for (const job of jobs) {
      // A clock (a factory order's elapsed time) drives it when given, so a
      // paused order pauses the build.
      job.t = job.opts.clock ? job.opts.clock() : job.t + dt;
      if (!job.ready) continue;
      const k = job.progress;
      const box = job.box;
      const cutLocal = box.min.y + (box.max.y - box.min.y) * k;
      // Cut height in scene space (buildings stand level).
      const cut = job.ship.rig.localToWorld(_v.set(0, cutLocal, 0)).y;
      job.below.constant = cut;
      job.above.constant = -cut;
      job.strokes.position.y = cutLocal;
      job.strokes.visible = k < 1 && !job.opts.look.chrome;
      // Beams sweep the band from the builder's hp_special.
      const from = builderPoint(job.opts.builder, _w);
      job.beams.visible = !!from && k < 1;
      if (from) {
        const a = job.beams.geometry.attributes.position;
        const local = worldGroup.worldToLocal(from.clone());
        for (let i = 0; i < BEAMS; i++) {
          const [x, z] = perimeter(box, job.t * BEAM_SWEEP + i / BEAMS);
          const p = job.ship.rig.localToWorld(_v.set(x, cutLocal, z));
          worldGroup.worldToLocal(p);
          a.setXYZ(i * 2, local.x, local.y, local.z);
          a.setXYZ(i * 2 + 1, p.x, p.y, p.z);
        }
        a.needsUpdate = true;
      }
      // Sparks: re-emit the spark render at a band point.
      if (job.spark && fx && k < 1) {
        job.sparkT -= dt;
        if (job.sparkT <= 0) {
          job.sparkT = SPARK_GAP;
          const [x, z] = perimeter(box, Math.random());
          const p = job.ship.rig.localToWorld(_v.set(x, cutLocal, z)).clone();
          try {
            const h = fx.attach(job.spark.map, job.spark.ref);
            h.setOrigin(p, new THREE.Vector3());
            setTimeout(() => h.release(), 300);
          } catch { job.spark = null; }
        }
      }
    }
  }

  /** One-shot sound at a raw position (soundFinish, soundUndeploy). */
  function sound(stem, x, y, z) {
    if (stem) audio.play(stem, { loop: false, at: new THREE.Vector3(x, y, -z) });
  }

  return { start, update, sound, get active() { return jobs.size; } };
}
