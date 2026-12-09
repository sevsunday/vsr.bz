/* Game Explorer: the Build effect's look, read from a builder's ODF
 * (guide 3653-3700, 3871-3949, 4120-4140, 5807). Pure, so node gates can
 * load it; build-fx.js draws it. */
import * as THREE from 'three';

const LOOK_SECTIONS = [
  'ConstructionRigClass', 'DeployBuildingClass', 'DeployBuildingHClass',
  'FactoryClass', 'ArmoryClass', 'ScavengerClass', 'ScavengerHClass',
];
// Guide defaults (3673-3690).
const LOOK_DEFAULTS = {
  spark: 'sparker',
  lineStart: '0 127 255 255',
  lineFinish: '0 0 255 0',
  beam: '0 127 255 31',
  lineSolid: '0 63 255 127',
};
function rgba(raw, fallback) {
  const parts = String(raw == null ? fallback : raw).replace(/"/g, '').trim().split(/\s+/).map(Number);
  const [r, g, b, a] = parts.length >= 3 && parts.every(Number.isFinite) ? parts : String(fallback).split(/\s+/).map(Number);
  return { color: new THREE.Color(r / 255, g / 255, b / 255), a: (a == null ? 255 : a) / 255 };
}

function num(raw, fallback) {
  const v = parseFloat(String(raw == null ? '' : raw).replace(/f$/i, ''));
  return Number.isFinite(v) ? v : fallback;
}

function key(obj, name) {
  if (!obj) return undefined;
  const k = Object.keys(obj).find((x) => x.toLowerCase() === name.toLowerCase());
  return k ? obj[k] : undefined;
}

/** The Build effect look a builder's ODF data asks for. `odf` gives the
 * race letter (ChromeEffect defaults true for race f). */
export function buildLook(data, odf) {
  let sec = null;
  for (const name of LOOK_SECTIONS) {
    const s = data && data[name];
    if (!s) continue;
    if (!sec) sec = s;
    if (key(s, 'BuildSparkConfig') || key(s, 'LineStartColor') || key(s, 'ChromeEffect') != null) { sec = s; break; }
  }
  sec = sec || {};
  const race = String(odf || '').replace(/^.*[\\/]/, '').charAt(0).toLowerCase();
  const chromeRaw = key(sec, 'ChromeEffect');
  const chrome = chromeRaw == null ? race === 'f' : /^(1|true)$/i.test(String(chromeRaw).trim());
  const spark = String(key(sec, 'BuildSparkConfig') || LOOK_DEFAULTS.spark).replace(/"/g, '').trim();
  return {
    chrome,
    spark: spark && spark.toLowerCase() !== 'null' ? spark : '',
    lineStart: rgba(key(sec, 'LineStartColor'), LOOK_DEFAULTS.lineStart),
    lineFinish: rgba(key(sec, 'LineFinishColor'), LOOK_DEFAULTS.lineFinish),
    beam: rgba(key(sec, 'BeamColor'), LOOK_DEFAULTS.beam),
    lineSolid: rgba(key(sec, 'lineSolidColor'), LOOK_DEFAULTS.lineSolid),
    // Extrude LOD (guide 3688-3692): lineSolidColor past SolidColorDistance,
    // no lines past MaxLineDistance.
    solidDistance: num(key(sec, 'SolidColorDistance'), 150),
    maxLineDistance: num(key(sec, 'MaxLineDistance'), 250),
  };
}

/** Sound stem from an ODF sound value ("ibrecy02.wav" -> "ibrecy02"). */
export function soundStem(raw) {
  const s = String(raw || '').replace(/"/g, '').trim().toLowerCase().replace(/\.wav$/, '');
  return s && s !== 'null' ? s : '';
}
