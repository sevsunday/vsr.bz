/* Game Explorer boot: real terrain, a driven ship, weapons, placed units. */

import * as THREE from 'three';
// First: it wraps fetch before any other Explorer module downloads.
import { loads } from './loads.js';
import { createLoadingScreen } from './loading-screen.js';
import { createBusyChip } from './busy-chip.js';
import {
  PRELOAD_MODES, readPreloadMode, hasSavedPreloadMode, writePreloadMode, factionTree, createPreloader,
} from './preload.js';
import { loadWorld } from './world.js?v=cells1';
import { loadManifest } from '../../_map-analysis/render/js/loader.js?v=terrain1';
import {
  loadModelIndex, loadOdfDb, loadReticles, loadExplorerHud, loadMapRegistry,
  modelForOdf, stemOf, unitNameOf, dataUrl, odfEntry, numOf,
} from './catalog.js';
import { ShipController, prefetchModel } from './ship-controller.js';
import { createFinder, readPref, writePref, PREF_MAP, PREF_SHIP } from './nav-search.js';
import { createCameraRig } from './camera.js';
import { createUnits, TEAM_HEX } from './units.js';
import { createCombat } from './combat.js';
import { createEffects } from './effects.js';
import { createPalette } from './palette.js';
import { createHud, RADAR_DEFAULT_RANGE } from './hud.js';
import { createHpBars } from './hpbars.js';
import { createShipLights } from './ship-lights.js';
import { createEconomy } from './economy.js';
import { createCommands, deployRule } from './commands.js';
import { createBuildFx } from './build-fx.js';
import { createConsole } from './console.js';
import { createRadar } from './radar.js';
import { createOrderMarks } from './order-marks.js';
import { createLooseScrap } from './loose-scrap.js';
import { createScrapGauge } from './scrap-gauge.js';
import { createGroups } from './groups.js';
import { createGroupBar } from './group-bar.js';
import { createVoices } from './voices.js';
import { profileFrom, bodyVelocity } from './physics.js';
import { createLoadout, createLoadoutBay, lockBadgeOf } from './loadout.js';
import { aimLimitsFrom } from '../fx/aim-limits.js';

const SITE_MAP = 'vsreuronig';
const SITE_SHIP = 'ivscout_vsr';
const DRIVEABLE = new Set(['hover', 'tracked', 'morph', 'walker']);
const SHIP_SKIP = /virtual_class|cpu|insane/i;
const SHIP_FACTIONS = [['all', 'All'], ['i', 'ISDF'], ['e', 'Hadean'], ['f', 'Scion'], ['c', 'Cerberi']];

const params = new URLSearchParams(location.search);
const team = Number(params.get('team')) === 2 ? 2 : 1;

/** URL param, then the saved default, then the site default. */
function resolveChoice(param, prefKey, site) {
  const fromUrl = params.get(param);
  if (fromUrl) return { value: String(fromUrl).trim().toLowerCase(), source: 'url' };
  const pref = readPref(prefKey);
  if (pref) return { value: pref, source: 'pref' };
  return { value: site, source: 'site' };
}

function stripTitlePrefixes(raw) {
  let title = String(raw || '');
  while (true) {
    const next = title.replace(/^[A-Za-z0-9]+:\s*/, '');
    if (next === title) break;
    title = next;
  }
  return title.trim();
}

function buildMapRows(manifest, registry) {
  const reg = registry && typeof registry === 'object' ? registry : {};
  return (manifest || []).map((entry) => {
    const id = String(entry.stem || '').toLowerCase();
    const info = reg[id] && typeof reg[id] === 'object' ? reg[id] : {};
    const raw = info.title || entry.name || id;
    const name = stripTitlePrefixes(raw) || id;
    const bits = [];
    if (info.author) bits.push(String(info.author));
    if (info.pools) bits.push(String(info.pools) + ' pools');
    if (info.formatted_size) bits.push(String(info.formatted_size));
    return {
      id,
      name,
      meta: bits.join(' · '),
      thumb: info.image_path ? dataUrl(String(info.image_path)) : '',
      vsr: /vsr/i.test(id) || /vsr/i.test(String(raw)),
      search: (name + ' ' + id + ' ' + raw).toLowerCase(),
    };
  }).filter((row) => row.id);
}

function buildShipRows(db, index) {
  const table = (db && db.Vehicle) || {};
  const rows = [];
  Object.keys(table).forEach((filename) => {
    if (SHIP_SKIP.test(filename)) return;
    const data = table[filename];
    const go = data.GameObjectClass || {};
    if (!go.geometryName && !go.unitName) return;
    const model = modelForOdf(index, filename);
    const archetype = model && model.drive && model.drive.archetype;
    if (!DRIVEABLE.has(archetype)) return;
    const id = stemOf(filename);
    const name = unitNameOf({ data, filename });
    rows.push({
      id,
      name,
      meta: id,
      thumb: model.thumb ? dataUrl('models/' + model.thumb) : '',
      faction: (filename[0] || '').toLowerCase(),
      vsr: /vsr/i.test(filename),
      search: (name + ' ' + id + ' ' + filename).toLowerCase(),
    });
  });
  return rows;
}
const spawnIndex = Number(params.get('spawn') || 0);

const VOLUME_KEY = 'vt.xp.volume';      // 0..100
const VOLUME_DEFAULT = 50;
const VOLUME_STEP = 10;
const QUICK_ADD_GAP_M = 12;             // clear space between the two hulls on a quick add
// Placement ghost: the game's building preview in its heavy mode, body at
// BuildingPreview_HeavyAlpha 160/255 and wireframe at
// BuildingPreview_WireHeavyAlpha 127/255 (bz2r_res/config/GamePrefs.ini).
// Heavy over light (31/255) is a renderer choice: it reads over terrain.
const GHOST_ALPHA = 160 / 255;
const GHOST_WIRE_ALPHA = 127 / 255;
const GHOST_TURN = Math.PI / 12;         // one wheel notch while a card is armed (renderer choice)
const PLACE_RING_M = 4;
const ORDER_RAY_M = 600;               // reticle reach for an order point (aimPoint's)
const ORDER_STEP_M = 2;                // probe walk step when the ray finds no ground mesh
// Satellite view: the player team's CommBunkerClass building, else the
// faction's own (renderer choice: the game needs the building placed).
const COMM_FALLBACK = { i: 'ibcbun_vsr', e: 'ebcbun_vsr', f: 'fbantm_vsr' };
// DoBettyOn plays the race's EVENT_SOUND_10 (bz2r_res/config/[if]event.odf);
// Hadean has no eevent.odf there, so it plays nothing.
const BETTY_ON = { i: 'abetty10', f: 'sbetty10' };

const canvas = document.getElementById('xp-canvas');
const stage = document.getElementById('xp-stage');
const status = document.getElementById('xp-status');

function say(text) { if (status) status.textContent = text; }

// Boot loading screen (loading-screen.js): the steps in order.
const BOOT_STEPS = [
  { id: 'catalogs', label: 'Catalogs' },
  { id: 'map', label: 'Map' },
  { id: 'effects', label: 'Weapons and effects' },
  { id: 'ship', label: 'Ship' },
  { id: 'faction', label: 'Faction models' },
  { id: 'gpu', label: 'Preparing the GPU' },
];
// The boot screen leaves this long after the last download ends, for
// textures that start late. And it waits at most READY_CAP_MS for open
// downloads after the first frame (a body nobody reads never ends).
const READY_SETTLE_MS = 250;
const READY_CAP_MS = 3000;
// Under this measured rate the boot screen explains the background preload.
const SLOW_RATE = 1e6;
const loadingEl = document.getElementById('xp-loading');
const screen = loadingEl ? createLoadingScreen(loadingEl, { steps: BOOT_STEPS, loads }) : null;
let bootStep = null;
function step(id, detail) {
  if (bootStep && bootStep !== id && screen) screen.done(bootStep);
  bootStep = id;
  if (screen) screen.begin(id, detail);
}

function resize(renderer, rig, world) {
  const w = stage.clientWidth || window.innerWidth;
  const h = stage.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  rig.resize(w, h);
  if (world && world.shadows) world.shadows.onCameraChange();
}

function typing() {
  const el = document.activeElement;
  if (!el) return false;
  const tag = String(el.tagName || '').toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select';
}

function readVolume() {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw == null) return VOLUME_DEFAULT;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : VOLUME_DEFAULT;
  } catch { return VOLUME_DEFAULT; }
}

function cssColor(name, fallback) {
  const v = getComputedStyle(stage).getPropertyValue(name).trim();
  return v || fallback;
}

async function boot() {
  say('Loading catalogs\u2026');
  step('catalogs', 'ODF database, model index, reticles, HUD art, map list');
  const [index, db, reticles, hudArt, manifest, registry] = await Promise.all([
    loadModelIndex(), loadOdfDb(), loadReticles(), loadExplorerHud(),
    loadManifest(), loadMapRegistry(),
  ]);
  const catalog = {
    db,
    index,
    modelFor: (name) => modelForOdf(index, name),
    reticles,
  };

  let mapChoice = resolveChoice('map', PREF_MAP, SITE_MAP);
  let shipChoice = resolveChoice('ship', PREF_SHIP, SITE_SHIP);
  let mapStem = mapChoice.value;
  let shipOdf = stemOf(shipChoice.value);
  let rig = null;
  let units = null;
  let hud = null;
  let mapFallbackNote = '';

  function note(text) {
    if (hud) hud.toast(text);
    else say(text);
  }

  const mapMount = document.querySelector('[data-xp-finder="map"]');
  const shipMount = document.querySelector('[data-xp-finder="ship"]');
  const mapFinder = mapMount ? createFinder(mapMount, {
    id: 'map',
    icon: 'bi-map',
    placeholder: 'Search maps',
    rows: buildMapRows(manifest, registry),
    currentId: mapStem,
    defaultId: readPref(PREF_MAP),
    onOpen() { if (rig) rig.releaseLock(); },
    onPick(row) { goToMap(row.id); },
    onDefault(id, row) {
      writePref(PREF_MAP, id);
      note(id ? ('Default map: ' + row.name) : 'Default map cleared');
    },
  }) : null;
  const shipFinder = shipMount ? createFinder(shipMount, {
    id: 'ship',
    icon: 'bi-joystick',
    placeholder: 'Search ships',
    rows: buildShipRows(db, index),
    currentId: shipOdf,
    defaultId: readPref(PREF_SHIP),
    factions: SHIP_FACTIONS,
    onOpen() { if (rig) rig.releaseLock(); },
    onPick(row) {
      if (rig) rig.requestLock();
      swapShip(row.id);
    },
    onDefault(id, row) {
      writePref(PREF_SHIP, id);
      note(id ? ('Default ship: ' + row.name) : 'Default ship cleared');
    },
  }) : null;

  function goToMap(stem) {
    const url = new URL(location.href);
    const current = units && units.player();
    url.searchParams.set('map', stem);
    url.searchParams.set('ship', current ? stemOf(current.odf) : shipOdf);
    url.searchParams.set('team', String(current ? current.team : team));
    url.searchParams.delete('spawn');
    location.assign(url.href);
  }

  const shadowsOn = params.get('shadows') !== '0';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = shadowsOn;
  renderer.localClippingEnabled = true;   // the Build effect's cut plane

  say('Loading ' + mapStem + '\u2026');
  if (screen) screen.setTitle('Map ' + mapStem + ' \u00b7 ship ' + shipOdf);
  step('map', mapStem);
  const onStage = (text) => { if (screen) screen.detail('map', text); };
  let world;
  try {
    world = await loadWorld(mapStem, renderer, { tiles: true, fog: true, shadows: shadowsOn, onStage });
  } catch (err) {
    if (mapChoice.source !== 'pref' || mapStem === SITE_MAP) throw err;
    writePref(PREF_MAP, '');
    if (mapFinder) mapFinder.setDefault('');
    mapFallbackNote = 'Saved map unavailable, loading the site default';
    mapStem = SITE_MAP;
    mapChoice = { value: SITE_MAP, source: 'site' };
    if (mapFinder) mapFinder.setCurrent(SITE_MAP);
    say('Loading ' + SITE_MAP + '\u2026');
    if (screen) screen.setNote(mapFallbackNote);
    world = await loadWorld(SITE_MAP, renderer, { tiles: true, fog: true, shadows: shadowsOn, onStage });
  }
  rig = createCameraRig(world.camera, canvas, world);
  resize(renderer, rig, world);
  window.addEventListener('resize', () => resize(renderer, rig, world));

  // The loadout bay's mount rule (js/weapons-calc.js, shared with the
  // Weapons Lab); `lo` params mount the driven ship on load.
  const loadout = createLoadout(db);
  units = createUnits(world, catalog, loadout);
  say('Loading weapons\u2026');
  step('effects', 'effects index');
  // Scene-space ground: shots and effects live outside the mirrored group.
  const groundScene = (x, z) => world.probe(x, -z, 0).height;
  const combat = await createCombat(world.scene, world.camera, renderer, db, groundScene);
  combat.setRoster(() => units.living());
  const splashFile = hudArt && hudArt.files && hudArt.files.splash;
  const effects = createEffects(combat.fx, combat.audio, db, (hudArt && hudArt.sound_rates) || {}, {
    textures: combat.textures,
    splashUrl: splashFile ? dataUrl('ui/explorer/' + splashFile) : null,
  });

  hud = createHud(stage, reticles, hudArt);
  if (mapFallbackNote) hud.toast(mapFallbackNote);
  const palette = createPalette(stage, catalog);
  const economy = createEconomy(stage, catalog, units);
  const buildFx = createBuildFx({
    worldGroup: world.worldGroup, world, catalog, db, fx: combat.fx, audio: combat.audio, teamHex: TEAM_HEX,
  });
  const looseScrap = createLooseScrap({ world, catalog, db });
  // The game's console (Ctrl+`) and its cheats (cheats.js). They apply to
  // the player: bzfree to the player's team, bzbody / bztnt to the hull
  // being driven, bzradar to both radars.
  /** A unit's display name for the progress chip. */
  const nameOf = (odf) => {
    const found = odfEntry(db, odf);
    return found ? unitNameOf(found).trim() : stemOf(odf);
  };
  const devConsole = createConsole(stage, {
    onOpen: () => rig.releaseLock(),
    play: (stem) => combat.audio.play(stem, { loop: false }),
    onChange: (state) => {
      const me = units.player();
      const t = me ? me.team : team;
      [1, 2].forEach((side) => economy.setFree(side, !!state.free && side === t));
    },
  });
  // Order markers: a line and target mark for what a command click would
  // order, flashed when it goes out (order-marks.js).
  const orderMarks = createOrderMarks(world);
  // F1-F10 unit groups of the player's team (groups.js).
  const groups = createGroups({ team: () => { const me = units.player(); return me ? me.team : team; } });
  // Unit voices: the ODF's AI Unit Messages, for the player's team only.
  const voices = createVoices({ audio: combat.audio, team: () => { const me = units.player(); return me ? me.team : team; } });
  /** Download a model an order will need while the order runs (a deploy's
   * building, a scavenger's extractor, a site, an upgrade, a factory
   * order), so the unit appears on time. A background job on the chip. */
  const prefetched = new Set();
  function prefetchOdf(odf) {
    const entry = odf ? catalog.modelFor(odf) : null;
    if (!entry || prefetched.has(entry.stem)) return;
    prefetched.add(entry.stem);
    loads.job('Fetching ' + nameOf(odf), prefetchModel(entry), { background: true }).catch(() => prefetched.delete(entry.stem));
  }
  economy.onQueue(prefetchOdf);
  const commands = createCommands({
    groups,
    voices,
    prefetch: prefetchOdf,
    onOrder: (r) => orderMarks.flash(r),
    buildFx,
    looseScrap,
    root: stage,
    units,
    world,
    economy,
    catalog,
    // `spec.job` ("Building", "Deploying", "Start base:") names the
    // progress chip's line while the model loads.
    spawn: (spec) => loads.job((spec.job || 'Loading') + ' ' + nameOf(spec.odf), async () => {
      const u = await units.spawn(spec);
      if (u) combat.arm(u);
      return u;
    }),
    // A unit that deploys into a building leaves the field at once.
    retire: (u) => {
      effects.drop(u);
      combat.drop(u.id);
      units.remove(u);
    },
    note: (text) => hud.toast(text),
    // A morph switches drive profile; deployed switchMask hardpoints take
    // the altName weapon.
    onMorph: (u) => {
      u.profile = profileFrom(u.model.drive, u.data, { deployed: u.ship.deployed });
      rearm(u);
    },
  });
  const scrapGauge = createScrapGauge(hud.el);
  // The game's top bar: base panel and F1-F10 group buttons (group-bar.js).
  const iconFiles = new Map(((hudArt && hudArt.icons) || []).map((i) => [String(i.stem).toLowerCase(), i.file]));
  const groupBar = createGroupBar(hud.el, {
    iconUrl: (name) => {
      const f = iconFiles.get(String(name || '').toLowerCase());
      return f ? dataUrl('ui/explorer/' + f) : '';
    },
    onToggle: (n) => commands.toggleGroup(n),
  });
  // Cockpit and map radars, R toggles (radar_mode, bzinput_common.cfg).
  const radar = createRadar(hud.el, world);
  economy.onStartBase(async () => {
    const why = await commands.startBase();
    hud.toast(why || 'Recycler is on the field: ` or 1 selects it, then 2 deploys');
    if (!why) {
      economy.close();
      rig.requestLock();
    }
  });

  // ---- volume ----------------------------------------------------------------
  let volume = readVolume();
  let lastVolume = volume || VOLUME_DEFAULT;
  combat.audio.setVolume(volume / 100);
  // Esc pauses all sound until the pointer locks again (a click back into
  // the view). It is not the volume setting: vt.xp.volume is untouched, and
  // M / [ / ] keep working underneath it.
  let soundPaused = false;
  function pauseSound(on) {
    if (soundPaused === !!on) return;
    soundPaused = !!on;
    combat.audio.setVolume(soundPaused ? 0 : volume / 100);
    if (hud) hud.setSoundPaused(soundPaused);
  }
  function setVolume(next, quiet) {
    volume = Math.max(0, Math.min(100, Math.round(next)));
    if (volume > 0) lastVolume = volume;
    combat.audio.setVolume(soundPaused ? 0 : volume / 100);
    try { localStorage.setItem(VOLUME_KEY, String(volume)); } catch { /* private mode */ }
    if (!quiet) hud.toast(volume > 0 ? `Volume ${volume}%` : 'Muted');
  }
  function toggleMute() {
    if (volume > 0) {
      lastVolume = volume;
      setVolume(0);
    } else {
      setVolume(lastVolume || VOLUME_DEFAULT);
    }
  }

  // ---- placement ring (scene space, at the crosshair) ------------------------
  const placeRing = new THREE.Mesh(
    new THREE.RingGeometry(PLACE_RING_M * 0.82, PLACE_RING_M, 48),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(cssColor('--kb-primary', '#ffffff')),
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  placeRing.rotation.x = -Math.PI / 2;
  placeRing.visible = false;
  placeRing.renderOrder = 5;
  world.scene.add(placeRing);

  const spawns = world.spawns;
  const spawnAt = spawns[Math.max(0, Math.min(spawns.length - 1, spawnIndex))] || {
    x: world.mapData.worldRect.centerX,
    z: world.mapData.worldRect.centerZ,
  };
  let lastSpawn = {
    odf: shipOdf, x: spawnAt.x, z: spawnAt.z, team, yaw: team === 2 ? Math.PI : 0,
    mounts: loadout.readLo(params, shipOdf),
  };

  function takeControl(unit) {
    unit.occupied = true;
    unit.empty = false;
    unit.directLob = true;      // the player's mortar follows the reticle ray
    units.playerId = unit.id;
    combat.arm(unit);
  }

  async function spawnPlayer(spec) {
    const unit = await units.spawn(spec);
    if (!unit) return null;
    takeControl(unit);
    return unit;
  }

  say('Loading ' + shipOdf + '\u2026');
  step('ship', shipOdf);
  let player = await spawnPlayer(lastSpawn);
  palette.setTeam(team === 1 ? 2 : 1);
  if (!player && shipChoice.source === 'pref' && shipOdf !== SITE_SHIP) {
    writePref(PREF_SHIP, '');
    if (shipFinder) shipFinder.setDefault('');
    hud.toast('Saved ship unavailable');
    shipOdf = SITE_SHIP;
    shipChoice = { value: SITE_SHIP, source: 'site' };
    lastSpawn.odf = SITE_SHIP;
    if (shipFinder) shipFinder.setCurrent(SITE_SHIP);
    player = await spawnPlayer(lastSpawn);
  }
  if (!player) {
    say('No mesh for ' + shipOdf);
    if (screen) screen.fail('ship', 'No mesh for ' + shipOdf);
    return;
  }
  if (screen) screen.detail('ship', 'weapon effects');
  await combat.warm();

  // ---- preload: the faction's models (preload.js) -------------------------------
  let preloadMode = readPreloadMode();
  const preloaders = new Map();   // race -> preloader
  /** On-demand work is open: the preload waits. */
  const userBusy = () => loads.snapshot().jobs.some((j) => j.state === 'open' && !j.background);
  function preloadFaction(race) {
    if (preloadMode === 'saver' || preloaders.has(race)) return preloaders.get(race) || null;
    const root = race + 'vrecy_vsr';
    if (!odfEntry(db, root)) return null;
    const seen = new Set();
    const models = [];
    for (const odf of factionTree(db, odfEntry, root)) {
      const entry = catalog.modelFor(odf);
      if (!entry || seen.has(entry.stem)) continue;
      seen.add(entry.stem);
      models.push({ odf, entry });
    }
    const name = { i: 'ISDF', f: 'Scion', e: 'Hadean' }[race] || race.toUpperCase();
    const job = loads.begin('Preloading ' + name, { background: true });
    const pre = createPreloader({ models, fetchModel: prefetchModel, busy: userBusy, job });
    preloaders.set(race, pre);
    pre.start();
    return pre;
  }
  const raceOf = (odf) => (stemOf(odf)[0] || 'i').toLowerCase();
  const busyChip = createBusyChip(stage, loads);
  xpBoot = {
    preloadFaction,
    raceOf,
    busyChip,
    getMode: () => preloadMode,
    setMode: (v) => {
      preloadMode = v;
      writePreloadMode(v);
    },
  };
  // The same choice in the settings gear; it applies from now on (Data
  // saver stops nothing already running, Play sooner / everything start
  // the faction preload if it has not run).
  hud.setLoadingModes({
    value: preloadMode,
    options: PRELOAD_MODES,
    onChange: (v) => {
      xpBoot.setMode(v);
      const me = units.player();
      if (v !== 'saver' && me) preloadFaction(raceOf(me.odf));
    },
  });

  // Death explosion: effect, explSound, splash damage and kick (P4).
  units.setFx((unit, stem, pos) => combat.deathBlast(unit, stem, pos));
  combat.setOnKick((unit, from, veloc, spin) => units.kick(unit, from, veloc, spin));
  /** A snipe, or Ctrl+B for the player: the pilot leaves an empty hull. */
  async function ejectUnit(unit) {
    const spec = units.eject(unit);
    if (!spec) return;
    const wasPlayer = units.playerId === unit.id;
    const pilot = await loads.job('Loading ' + nameOf(spec.odf), units.spawn(spec));
    if (!pilot) return;
    combat.arm(pilot);
    if (wasPlayer) {
      takeControl(pilot);
      syncUrl(pilot);
    }
  }
  units.setOnEject(ejectUnit);
  units.setOnTerrainHit((unit, stem) => {
    if (stem === 'silence') return;
    combat.audio.play(stem, { at: unit.ship.rig.getWorldPosition(new THREE.Vector3()) });
  });
  const shipLights = createShipLights();
  const TARGET_VIEW_KEY = 'vt.xp.targetview';
  let targetViewOn = true;
  try { targetViewOn = localStorage.getItem(TARGET_VIEW_KEY) !== '0'; }
  catch { /* default on */ }
  units.setOnDeath((unit) => {
    // diedMsg (the unit's own last call, e.g. the Recycler's betty line);
    // the player's ship stays quiet.
    if (unit !== units.player()) voices.say(unit, 'diedMsg');
    effects.wreck(unit, unit.wreckFor || 6);
    effects.drop(unit);
    shipLights.drop(unit);
    combat.drop(unit.id);
  });
  combat.setOnHit((victim, amount, info) => {
    const before = victim.hp;
    units.damage(victim, amount, { snipe: !!(info && info.snipe) });
    if (victim !== units.player() && hpbars && victim.ship) {
      hpbars.floatDamage(victim.id, Math.min(amount, before), projectToStage(combat.lockAnchor(victim, new THREE.Vector3())));
    }
  });

  // ---- drawers and pointer lock -------------------------------------------
  let lockChipWanted = true;
  rig.onLockChange((locked, byUser) => {
    lockChipWanted = !rig.locked;
    // Esc (or leaving the page) pauses the sound; locking again resumes it.
    // A drawer, the console or the satellite view releasing the lock
    // themselves (releaseLock) does not.
    if (byUser) pauseSound(true);
    else if (locked) pauseSound(false);
    // Esc (the browser's lock release) cancels an armed placement.
    if (!rig.locked && palette.armed && !palette.isOpen) disarm();
  });
  // A click in the view resumes too (views without pointer lock: free,
  // satellite).
  canvas.addEventListener('pointerdown', () => pauseSound(false));
  palette.onClose(() => { if (!economy.isOpen) rig.requestLock(); });

  function disarm() {
    if (!palette.armed) return;
    palette.clearArmed();
    ghostYaw = 0;
    say(world.mapData.name || mapStem);
  }

  // ---- loadout bay (P) -------------------------------------------------------
  /** Re-arm after the groups changed: keep the active group when it still
   * holds a weapon, else the first armed group, else none. */
  function rearm(unit) {
    const groups = unit.ship.hardpointGroups();
    let slot = unit.slot;
    if (!groups[slot] || !groups[slot].weaponOdf) {
      slot = groups.findIndex((g) => g.weaponOdf);
    }
    combat.setSlot(unit, slot < 0 ? unit.slot : slot);
  }

  function mountWeapon(unit, key, stem) {
    if (!unit.mounts) unit.mounts = new Map();
    if (stem === undefined) unit.mounts.delete(key);
    else unit.mounts.set(key, stem);
    unit.mountsRev = (unit.mountsRev || 0) + 1;
    rearm(unit);
    if (unit === units.player()) {
      lastSpawn.mounts = new Map(unit.mounts);
      syncUrl(unit);
    }
  }

  function labUrl(unit) {
    const url = new URL('../weapons/', location.href);
    url.searchParams.set('s', stemOf(unit.odf));
    loadout.writeLo(url, unit);
    return url.href;
  }

  const bay = createLoadoutBay(stage, {
    loadout,
    getUnit: () => units.player(),
    badgeOf: (stem) => lockBadgeOf(combat.profileFor(stem)),
    onMount: mountWeapon,
    onClose: () => rig.requestLock(),
    labUrl,
  });

  function toggleBay(key) {
    if (bay.open && key == null) {
      bay.hide();
      return;
    }
    if (!loadout.available) {
      note('Loadout bay unavailable (weapons-calc.js missing)');
      return;
    }
    palette.close();
    economy.close();
    rig.releaseLock();
    bay.show(key);
  }
  hud.onWeaponRow((key) => toggleBay(key || ''));

  function openPalette() {
    bay.hide();
    economy.close();
    rig.releaseLock();
    palette.open();
  }
  function toggleBuild() {
    if (economy.isOpen) {
      economy.close();
      if (!palette.isOpen) rig.requestLock();
    } else {
      palette.close();
      rig.releaseLock();
      economy.toggle();
    }
  }

  // ---- placement ghost ----------------------------------------------------------
  let ghost = null;      // { odf, ship, ready, lift }
  let ghostYaw = 0;      // wheel offset from facing the player
  let lastCard = '';     // G drops this again

  function dropGhost() {
    if (!ghost) return;
    if (ghost.ship.rig.parent) ghost.ship.rig.parent.remove(ghost.ship.rig);
    ghost.ship.disposeBody();
    ghost = null;
  }

  /** The armed card's model as a building-preview ghost (built once per card). */
  function ghostFor(odf) {
    if (ghost && ghost.odf === odf) return ghost;
    dropGhost();
    const model = catalog.modelFor(odf);
    const found = odfEntry(db, odf);
    if (!model || !found) return null;
    const rec = { odf, ship: new ShipController(), ready: false, lift: 0 };
    const data = found.data;
    if (found.bucket === 'Powerup') rec.lift = numOf(data.PowerUpClass || {}, 'FLOAT_HEIGHT', 1.0);
    else if (found.bucket !== 'Building') rec.lift = profileFrom(model.drive, data).setAltitude || 0;
    ghost = rec;
    const tint = TEAM_HEX[palette.team] || TEAM_HEX[2];
    rec.ship.load(model, tint).then(() => {
      if (ghost !== rec) { rec.ship.disposeBody(); return; }
      const meshes = [];
      rec.ship.rig.traverse((o) => { if (o.isMesh) meshes.push(o); });
      const wireMat = new THREE.MeshBasicMaterial({
        color: tint, wireframe: true, transparent: true, opacity: GHOST_WIRE_ALPHA, depthWrite: false,
      });
      for (const o of meshes) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const faded = mats.map((m) => {
          const c = m.clone();
          c.transparent = true;
          c.opacity = GHOST_ALPHA;
          c.depthWrite = false;
          return c;
        });
        o.material = Array.isArray(o.material) ? faded : faded[0];
        o.castShadow = false;
        o.receiveShadow = false;
        o.add(new THREE.Mesh(o.geometry, wireMat));
      }
      rec.ship.rig.visible = false;
      world.worldGroup.add(rec.ship.rig);
      rec.ready = true;
    }).catch(() => { if (ghost === rec) ghost = null; });
    return rec;
  }

  /** Heading that faces the player from raw (x, z), plus the wheel offset. */
  function facingPlayer(rawX, rawZ) {
    const me = units.player();
    return (me ? Math.atan2(me.body.z - rawZ, me.body.x - rawX) : 0) + ghostYaw;
  }

  function showGhost(point) {
    const armedOdf = palette.armed || commands.placing;
    const g = armedOdf && point ? ghostFor(armedOdf) : null;
    if (!g || !g.ready) {
      if (ghost && ghost.ready) ghost.ship.rig.visible = false;
      return;
    }
    const rawX = point.x;
    const rawZ = -point.z;
    const yaw = facingPlayer(rawX, rawZ);
    g.ship.applyBody({ x: rawX, y: point.y + g.lift, z: rawZ, yaw, pitch: 0, roll: 0 });
    g.ship.rig.visible = true;
    if (commands.placing) {
      commands.siteYaw = yaw;
      commands.preview({ x: rawX, z: rawZ }, g.ship.radius);
    }
  }

  /** Place the armed card where the reticle points, facing the player. */
  async function placeArmed(point) {
    const me = units.player();
    if (!palette.armed || !point) return;
    const rawX = point.x;
    const rawZ = -point.z;
    const g = world.probe(rawX, rawZ, 0);
    if (!g.inBounds) return;
    const odf = palette.armed;
    const placeTeam = palette.team;
    const yaw = facingPlayer(rawX, rawZ);
    palette.clearArmed();
    ghostYaw = 0;
    lastCard = odf;
    say(world.mapData.name || mapStem);
    const unit = await loads.job('Placing ' + nameOf(odf), units.spawn({ odf, x: rawX, z: rawZ, team: placeTeam, yaw }));
    if (unit) {
      combat.arm(unit);
      hud.toast('Placed ' + unit.name);
      // A unit spawned with no producer reports in with its idle line.
      voices.say(unit, 'selectWaitMsg');
    }
  }

  /** Drop a unit a hull-length or so ahead of the player, facing it. */
  async function quickAdd(odf) {
    const me = units.player();
    if (!me || !me.alive) return;
    const model = catalog.modelFor(odf);
    const myR = (me.model && me.model.radius) || 4;
    const theirR = (model && model.radius) || 4;
    const d = myR + theirR + QUICK_ADD_GAP_M;
    const yaw = me.body.yaw || 0;
    const rawX = me.body.x + Math.cos(yaw) * d;
    const rawZ = me.body.z + Math.sin(yaw) * d;
    if (!world.probe(rawX, rawZ, 0).inBounds) {
      hud.toast('No room ahead');
      return;
    }
    lastCard = odf;
    const unit = await loads.job('Adding ' + nameOf(odf), units.spawn({ odf, x: rawX, z: rawZ, team: palette.team, yaw: yaw + Math.PI }));
    if (!unit) return;
    combat.arm(unit);
    hud.toast('Added ' + unit.name);
    voices.say(unit, 'selectWaitMsg');
  }

  /** G (unbound in the game): drop the last placed card ahead again. */
  function dropAgain() {
    if (!lastCard) {
      hud.toast('Place something first (Q)');
      return;
    }
    quickAdd(lastCard);
  }

  /**
   * PowerUpClass pickup (guide 5498-5540, 6008-6030, 7034-7058). A service
   * pod adds serviceUp to both hull and ammo (healthUp / ammoUp otherwise,
   * default 1000 by class label). A weapon crate mounts through the E7 rule
   * (loadout.pickupFor), so it does what the loadout bay does. A pod with
   * nothing to give (full hull and ammo, a weapon that fits no group) plays
   * soundReject and stays (calibrated: the reject test was not read).
   */
  function pickUp(pod, craft) {
    if (!pod.alive || !craft.alive) return;
    const data = pod.data;
    const pu = data.PowerUpClass || {};
    const at = pod.ship.rig.getWorldPosition(new THREE.Vector3());
    const svc = data.ServicePowerupClass || data.HealthPowerupClass || data.AmmoPowerupClass;
    const wpn = data.WeaponPowerupClass;
    let took = '';
    if (svc) {
      const label = String((data.GameObjectClass || {}).classLabel || '').toLowerCase();
      let health = numOf(svc, 'healthUp', label === 'repairkit' || label === 'servicepod' ? 1000 : 0);
      let ammo = numOf(svc, 'ammoUp', label === 'ammopack' || label === 'servicepod' ? 1000 : 0);
      const both = numOf(svc, 'serviceUp', 0);
      if (both > 0) { health = both; ammo = both; }
      const tank = combat.ammoOf(craft);
      const needHull = health > 0 && craft.hp < craft.maxHp;
      const needAmmo = ammo > 0 && tank && tank.ammo < tank.max;
      if (needHull || needAmmo) {
        if (needHull) craft.hp = Math.min(craft.maxHp, craft.hp + health);
        if (needAmmo) combat.giveAmmo(craft, ammo);
        took = pod.name;
      }
    } else if (wpn) {
      const stem = stemOf(String(wpn.weaponName || '').replace(/"/g, ''));
      const refreshOnly = /^(1|true)$/i.test(String(wpn.RefreshWeaponOnly || wpn.refreshWeaponOnly || ''));
      const pick = loadout.pickupFor(craft, stem);
      if (pick && (!refreshOnly || pick.same)) {
        if (!pick.same) mountWeapon(craft, pick.key, pick.stem);
        took = loadout.nameOf(pick.stem) || pod.name;
      }
    }
    const soundKey = took ? 'soundPickup' : 'soundReject';
    const raw = pu[soundKey] != null ? pu[soundKey] : (took ? (svc ? 'repair.wav' : 'weapon.wav') : '');
    const sound = String(raw || '').replace(/"/g, '').replace(/\.wav$/i, '').toLowerCase();
    if (sound && sound !== 'null') combat.audio.play(sound, { loop: false, at });
    if (!took) {
      hud.toast(svc ? 'Hull and ammo are full' : 'No hardpoint takes ' + pod.name);
      return;
    }
    hud.toast('Picked up ' + took);
    pod.alive = false;
    effects.drop(pod);
    combat.drop(pod.id);
    units.remove(pod);
  }

  // A left click while a card is armed places it at the crosshair (no shot).
  // Fire while dead respawns (R is radar_mode in the game).
  rig.onPrimary(() => {
    combat.audio.unlock();
    const me = units.player();
    if (!me || !me.alive) {
      respawn();
      return true;
    }
    if (commands.waiting) {
      commands.act(orderPoint(me), frameLock);
      return true;
    }
    if (!palette.armed) return false;
    placeArmed(rig.aimPoint(me.ship, units.living()));
    return true;
  });
  palette.onPick((armed) => {
    if (!armed) return;
    palette.close();
    rig.requestLock();
    say('Place at the crosshair');
  });
  palette.onQuickAdd((odf) => { quickAdd(odf); });

  economy.onSpawn((spec) => commands.deliver(spec.producer, spec));

  /**
   * This frame's lock-on (commands.lockOn) along the reticle's centre ray:
   * the friendly Space would link to, or the enemy / pool / unit an order
   * would go to. The order line, Space, a click and the HUD ring all read
   * it. Null while a card is armed or the satellite view is up.
   */
  let frameLock = null;
  function lookLock(me) {
    if (!me || !me.alive || palette.armed || rig.mode === 'satellite') return null;
    rig.aimRay(_oo, _od);
    return commands.lockOn(_oo, _od);
  }

  /**
   * Where an order at the reticle lands (raw x, z): the centre
   * ray's first unit or terrain hit, passing through the unit being
   * ordered. The terrain mesh is cut open inside some pieces (a scrap
   * pool's bowl), so a ray that finds no ground is walked over the height
   * probe instead, which covers them.
   */
  const _oo = new THREE.Vector3();
  const _od = new THREE.Vector3();
  function orderPoint(me) {
    rig.aimRay(_oo, _od);
    const ordered = commands.open ? commands.selected : null;
    const list = ordered ? units.living().filter((u) => u !== ordered) : units.living();
    const hit = rig.castLine(_oo, _od, ORDER_RAY_M, list, me);
    if (hit.terrain || hit.unit) return { x: hit.point.x, z: -hit.point.z };
    for (let t = ORDER_STEP_M; t <= ORDER_RAY_M; t += ORDER_STEP_M) {
      const x = _oo.x + _od.x * t;
      const y = _oo.y + _od.y * t;
      const z = -(_oo.z + _od.z * t);
      const g = world.probe(x, z, y);
      if (!g.inBounds) break;
      if (y <= g.height) return { x, z };
    }
    return { x: hit.point.x, z: -hit.point.z };
  }

  /** The select line's marker: from the player's ship to `u`. */
  function linkMark(me, u) {
    return { kind: 'link', from: me, unit: me, target: u, x: u.body.x, z: u.body.z };
  }

  /**
   * The order marker this frame (order-marks.js), or null: what a waiting
   * menu command would order at the reticle; else, while driving, the
   * select line to the friendly the reticle locks, or what Space would
   * order the selected unit to do there. `lock` is this frame's lookLock().
   */
  function orderPreview(me, drawerOpen, lock) {
    if (!me || !me.alive) return null;
    if (commands.waiting) return commands.resolve(orderPoint(me), lock);
    if (!rig.locked || drawerOpen) return null;
    if (lock && lock.kind === 'link') return linkMark(me, lock.unit);
    if (!commands.directing || palette.armed || rig.mode === 'satellite') return null;
    return commands.resolveLook(orderPoint(me), lock);
  }

  async function enterNearest() {
    const me = units.player();
    if (!me) return;
    let best = null;
    let bestD = 14;
    units.living().forEach((u) => {
      if (u === me || u.team !== me.team) return;
      if (u.role !== 'vehicle' || u.occupied) return;
      const d = Math.hypot(u.body.x - me.body.x, u.body.z - me.body.z);
      if (d < bestD) { best = u; bestD = d; }
    });
    if (!best) return;
    if (me.role === 'pilot') {
      effects.drop(me);
      combat.drop(me.id);
      me.alive = false;
      units.remove(me);
    } else {
      me.occupied = false;
      me.directLob = false;
      me.input = null;
    }
    takeControl(best);
    syncUrl(best);
  }

  async function respawn() {
    const me = units.player();
    if (me && me.alive) return;
    const unit = await loads.job('Loading ' + nameOf(lastSpawn.odf), spawnPlayer(lastSpawn));
    if (unit) syncUrl(unit);
    rig.requestLock();
  }

  /** Replace the driven hull in place. Spawn first so a missing mesh
   * leaves the current one where it is. */
  async function swapShip(odf) {
    if (!units || !units.player()) {
      note('Ship not ready');
      return;
    }
    const me = units.player();
    const spec = {
      odf,
      x: me.body.x,
      z: me.body.z,
      yaw: me.body.yaw || 0,
      team: me.team,
    };
    const unit = await loads.job('Loading ' + nameOf(odf), units.spawn(spec));
    if (!unit) {
      note('No mesh for ' + odf);
      return;
    }
    effects.drop(me);
    combat.drop(me.id);
    units.remove(me);
    takeControl(unit);
    preloadFaction(raceOf(odf));
    lastSpawn.odf = odf;
    lastSpawn.mounts = null;
    lastSpawn.x = spec.x;
    lastSpawn.z = spec.z;
    lastSpawn.yaw = spec.yaw;
    lastSpawn.team = spec.team;
    syncUrl(unit);
  }

  // ---- satellite view (Shift+F10) -------------------------------------------
  function scenePoint(unit) {
    return unit.ship.rig.getWorldPosition(new THREE.Vector3());
  }

  function commBuilding(me) {
    const own = units.living().find((u) => u.team === me.team && u.data && u.data.CommBunkerClass);
    if (own) return { odf: stemOf(own.odf), section: own.data.CommBunkerClass, placed: true };
    const letter = stemOf(me.odf).charAt(0);
    const odf = COMM_FALLBACK[letter] || COMM_FALLBACK.i;
    const entry = db.Building && db.Building[odf + '.odf'];
    return entry && entry.CommBunkerClass ? { odf, section: entry.CommBunkerClass, placed: false } : null;
  }

  let satComm = null;
  function enterSatellite() {
    const me = units.player();
    if (!me || !me.alive) return;
    const comm = commBuilding(me);
    if (!comm) {
      hud.toast('No satellite building for this faction');
      return;
    }
    satComm = comm;
    rig.enterSatellite(comm.section, scenePoint(me));
    const sat = rig.satellite;
    const betty = BETTY_ON[comm.odf.charAt(0)];
    if (sat && sat.spec.bettyOn && betty) combat.audio.play(betty);
  }
  function logoutSatellite() {
    if (rig.mode !== 'satellite') return;
    rig.exitSatellite();
    satComm = null;
    rig.requestLock();
  }
  function focusPlayer() {
    const me = units.player();
    if (me) rig.satelliteFocus(scenePoint(me));
  }
  function focusBase() {
    const me = units.player();
    const team = me ? me.team : lastSpawn.team;
    const recycler = units.living().find((u) => u.team === team && u.data && u.data.RecyclerClass);
    if (recycler) {
      rig.satelliteFocus(scenePoint(recycler));
      return;
    }
    const g = world.probe(lastSpawn.x, lastSpawn.z, 0);
    rig.satelliteFocus(new THREE.Vector3(lastSpawn.x, g.height, -lastSpawn.z));
  }
  hud.onSatellite({ logout: logoutSatellite, player: focusPlayer, base: focusBase });
  const hpbars = createHpBars(hud.el, TEAM_HEX);
  hud.setHpBars(hpbars.enabled);
  hud.onHpBarsToggle((on) => {
    hpbars.setEnabled(on);
    hud.toast(on ? 'Health bars shown' : 'Health bars hidden');
  });
  hud.onTargetViewToggle((on) => {
    targetViewOn = !!on;
    try { localStorage.setItem(TARGET_VIEW_KEY, targetViewOn ? '1' : '0'); }
    catch { /* applies this session */ }
    hud.toast(targetViewOn ? 'Target view shown' : 'Target view hidden');
  });
  hud.onCockpitToggle((on) => {
    rig.setCockpit(on);
    hud.toast(on ? 'Cockpit shown' : 'Cockpit hidden');
  });

  /** Shift+F-key views (bzgame_keys.cfg). */
  function applyViewKey(action) {
    if (action.view) {
      if (rig.mode === 'satellite') logoutSatellite();
      rig.setMode(action.view);
      if (action.view !== 'free') rig.requestLock();
    } else if (action.cockpit != null) {
      hud.toast(rig.cockpitAvailable
        ? (action.cockpit ? 'Cockpit shown' : 'Cockpit hidden')
        : 'No cockpit model for this ship');
    } else if (action.hud) {
      hud.setHidden(!hud.hidden);
    } else if (action.satellite) {
      if (rig.mode === 'satellite') logoutSatellite();
      else enterSatellite();
    }
  }

  // weapon_special (middle mouse): fire the Special group while held, then
  // go back to the selected group.
  let specialRestore = null;
  function updateSpecial(unit, want) {
    if (want && specialRestore == null) {
      const groups = unit.ship.hardpointGroups();
      const spec = groups.findIndex((g) => g.category === 'SPEC' && g.weaponOdf);
      if (spec < 0) return false;
      specialRestore = unit.slot;
      if (unit.slot !== spec) combat.setSlot(unit, spec);
    } else if (!want && specialRestore != null) {
      if (unit.slot !== specialRestore) combat.setSlot(unit, specialRestore);
      specialRestore = null;
    }
    return want && specialRestore != null;
  }

  function syncUrl(current) {
    const url = new URL(location.href);
    shipOdf = stemOf(current.odf);
    url.searchParams.set('map', mapStem);
    url.searchParams.set('ship', shipOdf);
    url.searchParams.set('team', String(current.team));
    loadout.writeLo(url, current);
    if (url.search !== location.search) history.replaceState(null, '', url);
    if (shipFinder) shipFinder.setCurrent(shipOdf);
  }

  say(world.mapData.name || mapStem);
  // Debug handle for headless checks (read-only use).
  window.__xp = {
    console: devConsole,
    radar,
    orderMarks,
    commands,
    groups,
    buildFx,
    looseScrap,
    voices,
    units, world, combat, rig, palette, economy, effects, hud, hpbars, shipLights, setVolume, getVolume: () => volume,
    placement: () => ({ ghost, ghostYaw, lastCard }),
  };
  let last = performance.now();
  let deployHintAt = 0;
  const hintCtx = { deploy: null, menu: null };
  let accUrl = 0;
  const idle = { fwd: 0, strafe: 0, turn: 0, jump: false, fire: false, special: false };
  const sceneVel = new THREE.Vector3();
  let specialFire = false;
  let reticleAt = null;
  const projected = new THREE.Vector3();
  // Target View (bz2r_res/config/GamePrefs.ini TargetView*): the current
  // target drawn into a 0.25 W x 0.25 H viewport at x = 0.75 W - 10,
  // y = 60, in screen px. The game's framing was not read: the camera sits
  // on the player's side of the target, TARGET_VIEW_RADII hull radii out and
  // a little above, looking at its hp_com (calibrated). Shown while a target
  // exists, outside the satellite view and with the HUD on (renderer choice).
  const TARGET_VIEW = { wMult: 0.25, hMult: 0.25, xMult: 0.75, xDiff: -10, yMult: 0, yDiff: 60 };
  const TARGET_VIEW_FOV = 40;
  const TARGET_VIEW_RADII = 3.2;
  const TARGET_VIEW_MIN_M = 8;
  const targetCam = new THREE.PerspectiveCamera(TARGET_VIEW_FOV, 1, 0.3, 2000);
  const tvSize = new THREE.Vector2();
  const tvAt = new THREE.Vector3();
  const tvOff = new THREE.Vector3();
  function renderTargetView(tgt, me) {
    renderer.getSize(tvSize);
    const W = tvSize.x;
    const H = tvSize.y;
    const w = Math.round(W * TARGET_VIEW.wMult);
    const h = Math.round(H * TARGET_VIEW.hMult);
    const x = Math.round(W * TARGET_VIEW.xMult + TARGET_VIEW.xDiff);
    const top = Math.round(H * TARGET_VIEW.yMult + TARGET_VIEW.yDiff);
    if (w < 16 || h < 16 || top + h > H) return;
    combat.lockAnchor(tgt, tvAt);
    const r = Math.max(1, tgt.ship.radius || 3);
    me.ship.rig.getWorldPosition(tvOff).sub(tvAt);
    tvOff.y = 0;
    if (tvOff.lengthSq() < 1e-6) tvOff.set(1, 0, 0);
    tvOff.normalize().multiplyScalar(Math.max(TARGET_VIEW_MIN_M, r * TARGET_VIEW_RADII));
    targetCam.position.copy(tvAt).add(tvOff);
    targetCam.position.y += r * 0.9;
    // Keep the eye above the ground (the world group is Z-mirrored).
    const g = world.probe(targetCam.position.x, -targetCam.position.z, targetCam.position.y);
    if (g && targetCam.position.y < g.height + 1.5) targetCam.position.y = g.height + 1.5;
    targetCam.aspect = w / h;
    targetCam.far = world.camera.far;
    targetCam.updateProjectionMatrix();
    targetCam.lookAt(tvAt);
    const y = H - top - h;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;   // reuse this frame's shadow maps
    renderer.setScissorTest(true);
    renderer.setScissor(x, y, w, h);
    renderer.setViewport(x, y, w, h);
    renderer.render(world.scene, targetCam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, W, H);
    renderer.shadowMap.autoUpdate = shadowAuto;
  }

  /** Point just above a hull, for its health label. */
  function hpAnchor(u) {
    const p = u.ship.rig.getWorldPosition(hpAnchorV);
    p.y += Math.max(2, (u.ship.radius || 3) * 0.9);
    return p;
  }
  const hpAnchorV = new THREE.Vector3();
  /** Scene point -> stage px, or null when behind the camera. */

  function projectToStage(point) {
    projected.copy(point).project(world.camera);
    if (projected.z > 1 || projected.z < -1) return null;
    return {
      x: (projected.x + 1) * 0.5 * (stage.clientWidth || window.innerWidth),
      y: (1 - projected.y) * 0.5 * (stage.clientHeight || window.innerHeight),
    };
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const current = units.player();
    const drawerOpen = palette.isOpen || economy.isOpen || bay.open;

    // Keys that work with or without a drawer up.
    if (!typing()) {
      if (rig.consumePress('Escape')) {
        pauseSound(true);
        if (palette.isOpen || economy.isOpen || bay.open) {
          palette.close();
          economy.close();
          bay.hide();
        } else if (commands.open) {
          commands.close();
        } else if (palette.armed) {
          disarm();
        } else if (rig.mode === 'satellite') {
          logoutSatellite();
        }
      }
      if (rig.consumePress('KeyQ')) {
        disarm();
        if (palette.isOpen) palette.close();
        else openPalette();
      }
      if (rig.consumePress('KeyB')) toggleBuild();
      if (rig.consumePress('KeyP')) toggleBay();
      if (rig.consumePress('KeyG')) dropAgain();
      if (rig.consumePress('KeyL')) hud.toast(shipLights.toggle() ? 'Ship lights on' : 'Ship lights off');
      const view = rig.consumeViewKeys();
      if (view) applyViewKey(view);
      if (rig.consumePress('Home')) rig.recentreView();
      if (rig.consumePress('Insert')) rig.resetZoom();
      if (rig.mode === 'satellite') {
        // center_player / center_recycler (bzinput_common.cfg)
        if (rig.consumePress('KeyC')) focusPlayer();
        if (rig.consumePress('KeyR')) focusBase();
      } else if (rig.consumePress('KeyR')) {
        hud.toast(radar.toggle() === 'map' ? 'Map radar' : 'Cockpit radar');
      }
      if (rig.consumePress('BracketLeft')) setVolume(volume - VOLUME_STEP);
      if (rig.consumePress('BracketRight')) setVolume(volume + VOLUME_STEP);
      if (rig.consumePress('KeyM')) toggleMute();
    } else {
      rig.flushPresses();
    }

    const driving = current && current.alive && !drawerOpen && rig.locked;
    frameLock = driving ? lookLock(current) : null;
    const weaponSteps = rig.consumeWeaponSteps();
    if (current && current.alive) {
      current.input = driving ? rig.readInput(current.profile.archetype, current.body) : { ...idle };
      if (driving) {
        // The command menu owns ` and 1-0, Tab, Space and (with a unit
        // selected) C, as in the game; weapon groups cycle on the wheel and
        // right click only.
        commands.keys((code) => rig.consumePress(code));
        if (commands.waiting && rig.consumePress('Space')) {
          commands.act(orderPoint(current), frameLock);
        } else if (!commands.waiting) {
          // menu_action (Space): on a friendly the reticle locks, link to it
          // (select it); else, with a unit selected, order it where the
          // reticle points (resolveLook on the same lock as the line).
          if (frameLock && frameLock.kind === 'link') {
            const link = frameLock.unit;
            if (rig.consumePress('Space') && commands.selectUnit(link)) orderMarks.flash(linkMark(current, link));
          } else if (commands.directing && !palette.armed && rig.mode !== 'satellite') {
            if (rig.consumePress('Space')) commands.actLook(orderPoint(current), frameLock);
          }
        }
        // While a card or a build site is armed the wheel turns its ghost instead.
        if (weaponSteps && (palette.armed || commands.placing)) ghostYaw += weaponSteps * GHOST_TURN;
        else if (weaponSteps) combat.stepSlot(current, weaponSteps);
        if (rig.consumePress('KeyV')) enterNearest();
        if (rig.consumePress('KeyC')) commands.setDeploy(current, !commands.isDown(current));
        if (rig.consumePress('Ctrl+KeyB')) ejectUnit(current);
        if (rig.consumePress('KeyT')) {
          // frontal_target (bzinput_common.cfg): pin what is in front.
          const o = new THREE.Vector3();
          const d = new THREE.Vector3();
          rig.aimRay(o, d);
          const pinned = combat.pinFront(current, o, d);
          note(pinned ? 'Target: ' + (pinned.name || pinned.odf) : 'Target cleared');
        }
      }
      specialFire = updateSpecial(current, !!(driving && current.input && current.input.special));
      // Aim: the camera's centre ray (first unit or terrain hit) is where
      // the turret looks; the fire line is where the active group's
      // muzzles actually point, and the reticle is drawn where it lands.
      const live = units.living();
      // The aim window is the driven unit's own (turret / head limits, or
      // its reticle's [-MinWeaponPitch, +MaxWeaponPitch]).
      if (current.aimWindow === undefined) current.aimWindow = aimLimitsFrom(current.data);
      rig.setAimPitchLimits(current.aimWindow);
      const viewPoint = rig.aimPoint(current.ship, live);
      // The turret / head slews toward the view point at the ODF's rates,
      // so the reticle (drawn on the fire line) trails a fast mouse turn.
      if (current.ship.hardpointGroups().length) current.ship.aimAtWorldPoint(viewPoint, dt, current.slew);
      const line = combat.fireLine(current, rig.aimPitch);
      let firePoint = viewPoint;
      if (line) {
        firePoint = rig.castLine(line.origin, line.dir, line.range, live, current).point;
        combat.setAim(current, firePoint, line.origin, line.dir);
      } else {
        const camPos = world.camera.getWorldPosition(new THREE.Vector3());
        combat.setAim(current, viewPoint, camPos, viewPoint.clone().sub(camPos).normalize());
      }
      reticleAt = projectToStage(firePoint);
      placeRing.visible = !!(palette.armed || commands.placing) && !drawerOpen;
      if (placeRing.visible) placeRing.position.set(viewPoint.x, viewPoint.y + 0.2, viewPoint.z);
      showGhost(placeRing.visible ? viewPoint : null);
    } else {
      placeRing.visible = false;
      showGhost(null);
      reticleAt = null;
    }
    rig.flushPresses();

    // Fire set: the player while locked, turrets with a ready bearing.
    const firing = new Set();
    if (driving && current.input && (current.input.fire || specialFire) && !current.empty && !palette.armed && !commands.waiting) firing.add(current.id);
    // Console cheats on the hull being driven.
    const godBody = devConsole.is('body');
    for (const u of units.living()) u.noDamage = godBody && u === current;
    if (current && current.alive && devConsole.is('tnt')) combat.giveAmmo(current, 1e6);
    units.update(dt, current);
    commands.update(dt);
    orderMarks.preview(orderPreview(current, drawerOpen, frameLock));
    orderMarks.update(dt);
    buildFx.update(dt, world.camera);
    for (const p of units.takePickups()) pickUp(p.pod, p.craft);
    units.living().forEach((u) => {
      if (u.role !== 'turret' || !u.aimReady || u === current) return;
      if (!economy.powered(u.team)) return;
      combat.setAim(u, u.aimPoint || null);
      firing.add(u.id);
    });
    for (const u of commands.attackers()) {
      combat.setAim(u, u.attackPoint);
      firing.add(u.id);
    }
    // canAttackWhenDeployed / canAttackWhenUndeployed (guide 3835-3840).
    for (const id of [...firing]) {
      const u = units.get(id);
      if (u && !commands.canAttack(u)) {
        firing.delete(id);
        if (u === current && performance.now() - deployHintAt > 3000) {
          deployHintAt = performance.now();
          hud.toast('Deploy to fire (C)');
        }
      }
    }
    combat.update(dt, firing);
    {
      const rule = current && deployRule(current.data);
      const canDeploy = rule ? (rule.morph ? (commands.isDown(current) ? 'unmorph' : 'morph') : (commands.isDown(current) ? 'undeploy' : 'deploy')) : '';
      if (canDeploy !== hintCtx.deploy || commands.open !== hintCtx.menu) {
        hintCtx.deploy = canDeploy;
        hintCtx.menu = commands.open;
        hud.context(hintCtx);
      }
    }
    economy.update(dt);

    // Engine effects and sounds for every living hull.
    units.living().forEach((u) => {
      const input = u.input || idle;
      const vel = bodyVelocity(u.body);
      sceneVel.set(vel.x, vel.y, -vel.z);
      const ground = world.probe(u.body.x, u.body.z, u.body.y).height;
      effects.update(dt, u, {
        pressed: !!(input.fwd || input.strafe || input.turn),
        thrust: Math.max(Math.abs(input.fwd || 0), Math.abs(input.strafe || 0) * 0.7),
        fwd: input.fwd || 0,
        strafe: input.strafe || 0,
        speed: u.body.speed || 0,
        topSpeed: u.profile.velocForward || 15,
        altitude: u.body.y - ground,
        occupied: !!u.occupied,
        player: u === current,
        velocity: sceneVel,
      });
    });
    effects.tick(dt);
    shipLights.update(units.living(), current, rig.firstPerson);

    if (current) {
      rig.update(dt, current.ship);
      let moving = rig.locked;
      if (!moving) {
        const live = units.living();
        for (let i = 0; i < live.length; i++) {
          const body = live[i].body;
          if ((body && body.speed > 0.04) || (live[i].role === 'turret' && live[i].aimReady)) {
            moving = true;
            break;
          }
        }
      }
      world.syncSky(world.camera, { moved: moving });
    }
    const ground = current ? world.probe(current.body.x, current.body.z, current.body.y).height : 0;
    const aimed = current ? combat.aimedUnit(current) : null;
    const showTargetView = targetViewOn && !!aimed && !!current && current.alive && !hud.hidden
      && rig.mode !== 'satellite' && !!aimed.ship;
    const lock = current && current.alive ? combat.lockOf(current) : null;
    const sim = current ? combat.hudOf(current.id) : null;
    let lockAt = null;
    if (lock && lock.unit) lockAt = projectToStage(combat.lockAnchor(lock.unit, new THREE.Vector3()));
    const tagged = current && current.alive ? combat.tagOf(current) : null;
    const tagAt = tagged ? projectToStage(combat.lockAnchor(tagged, new THREE.Vector3())) : null;
    const linked = frameLock && frameLock.kind === 'link' && frameLock.unit.alive ? frameLock.unit : null;
    const linkAt = linked ? projectToStage(combat.lockAnchor(linked, new THREE.Vector3())) : null;
    const radarM = current ? parseFloat(String((current.data.CraftClass || {}).rangeScan || '')) || 0 : 0;
    hpbars.update(units.living(), current, hpAnchor, projectToStage, radarM || RADAR_DEFAULT_RANGE);
    hud.update({
      lockAt,
      tagAt,
      // The friendly Space would link to (name, screen point).
      link: linkAt ? { at: linkAt, name: linked.name, selected: commands.directed === linked } : null,
      // The team-filter rejection, else the sim's lock hint (locking %,
      // out of range, outside the cone) while a unit is in play.
      lockHint: lock ? (lock.hint || (lock.unit && sim ? sim.hint : '') || '') : '',
      player: current,
      sim,
      groups: current ? current.ship.hardpointGroups() : [],
      units: units.living(),
      ground,
      mode: rig.mode,
      reticleAt,
      satellite: rig.mode === 'satellite' ? { odf: satComm ? satComm.odf : '', placed: !!(satComm && satComm.placed) } : null,
      cockpit: { on: rig.cockpitOn, available: rig.cockpitAvailable },
      locked: rig.locked,
      lockChip: lockChipWanted && !drawerOpen && rig.fine && !(current && !current.alive) && rig.mode !== 'satellite',
      dead: !!(current && !current.alive) || !current,
      scrap: current ? economy.scrap(current.team) : null,
      target: aimed,
      targetView: showTargetView,
      targetViewOn,
      fine: rig.fine,
      placing: !!palette.armed && !drawerOpen,
      radarRange: radarM,
      db,
    });
    radar.update({
      player: current && current.alive ? current : null,
      units: units.living(),
      range: radarM,                      // 0 -> rangeScan default 200 in radar.js
      full: devConsole.is('radar'),
      hidden: hud.hidden,
      // Horizontal FOV of the view camera for the radar's view cone.
      hfov: 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(world.camera.fov) / 2) * world.camera.aspect),
    });
    groups.sync(units.living(), current);
    if (current) {
      const gTeam = current.team;
      groupBar.update({
        groups,
        living: units.living(),
        team: gTeam,
        census: economy.census(gTeam),
        orders: economy.orders(gTeam),
        iconFor: (odf) => { const e = odfEntry(db, odf); return e ? e.data : null; },
      });
    } else groupBar.update(null);
    if (current) {
      const info = economy.census(current.team);
      scrapGauge.update(info.max > 0 ? {
        scrap: economy.scrap(current.team), maxScrap: info.max,
        pools: info.pools, upgrades: info.upgrades, recAlive: !!info.recycler,
      } : null);
    } else scrapGauge.update(null);
    renderer.render(world.scene, world.camera);
    if (showTargetView) renderTargetView(aimed, current);

    accUrl += dt;
    if (accUrl > 1 && current) {
      accUrl = 0;
      syncUrl(current);
    }
    requestAnimationFrame(frame);
    if (!firstFrame) {
      firstFrame = true;
      onFirstFrame();
    }
  }
  let firstFrame = false;
  let onFirstFrame = () => {};
  const firstFramed = new Promise((resolve) => { onFirstFrame = resolve; });
  requestAnimationFrame(frame);
  await handOff(firstFramed, player);
}

/** Leave the boot screen once the first frame has drawn and the downloads
 * have settled; in Load everything first, after the faction preload too. */
async function handOff(firstFramed, player) {
  if (!xpBoot) return;
  const { preloadFaction, raceOf, busyChip, getMode, setMode } = xpBoot;
  if (screen) {
    screen.setMode({
      value: getMode(),
      options: PRELOAD_MODES,
      onChange: (v) => {
        setMode(v);
        if (v === 'all') preloadFaction(raceOf(player.odf));
      },
    });
  }
  // Load everything first: the faction preload runs now and the screen
  // waits for it. Play sooner starts it once the screen is gone, so the
  // hand-off below is not held up by background downloads.
  const pre = getMode() === 'all' ? preloadFaction(raceOf(player.odf)) : null;
  if (pre) {
    step('faction', '0 / ' + pre.total + ' models');
    let skip;
    const skipped = new Promise((resolve) => { skip = resolve; });
    if (screen) screen.onPlayNow(() => skip());
    const tick = setInterval(() => { if (screen) screen.detail('faction', pre.done + ' / ' + pre.total + ' models'); }, 250);
    await Promise.race([pre.finished, skipped]);
    clearInterval(tick);
    if (screen) screen.onPlayNow(null);
  } else if (screen) {
    screen.skip('faction', getMode() === 'saver' ? 'off (data saver)' : 'in the background once you start');
  }
  step('gpu', 'shaders and first frame');
  await firstFramed;
  // Settle: no open download for READY_SETTLE_MS, or READY_CAP_MS at most.
  const t0 = performance.now();
  let quietSince = performance.now();
  while (performance.now() - t0 < READY_CAP_MS) {
    await new Promise((r) => setTimeout(r, 50));
    if (loads.openCount) quietSince = performance.now();
    else if (performance.now() - quietSince >= READY_SETTLE_MS) break;
  }
  if (screen) {
    screen.done('gpu');
    const rate = loads.rate();
    if (!hasSavedPreloadMode() && rate > 0 && rate < SLOW_RATE) {
      screen.setNote('Slow connection (' + (rate / 1e6).toFixed(1) + ' MB/s): your faction\u2019s models keep loading in the background. Settings \u2192 Loading changes this.');
    }
    await screen.close();
  }
  busyChip.start();
  if (getMode() === 'sooner') preloadFaction(raceOf(player.odf));
}
let xpBoot = null;

boot().catch((err) => {
  console.error(err);
  say(String(err && err.message || err));
  if (screen) screen.fail(bootStep, err);
});
