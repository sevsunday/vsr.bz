/* Sound and music. Both are off until the visitor turns them on (the two
 * footer buttons), then kept for the next visit.
 *
 * Sound is the interface: a card changing, a counter rolling, a stamp
 * landing, a menu opening. Every noise is made with Web Audio, no files.
 * SETS holds the candidate sets; the one in use is `vt.wrapped.sfx`
 * (default DEFAULT_SET).
 *
 * Music is the game's soundtrack, quiet under the cards: the files in
 * data/audio/music/, softened with a low-pass filter, one track cross-fading
 * into the next every few cards.
 *
 * Every call is a no-op while its switch is off or the browser has no Web
 * Audio. */
const KEY = 'vt.wrapped.sound';
const SET_KEY = 'vt.wrapped.sfx';
const MUSIC_KEY = 'vt.wrapped.music';
const DEFAULT_SET = 'glass';
const Ctx = window.AudioContext || window.webkitAudioContext || null;

const stored = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } };

/* ------------------------------------------------------------------ */
/* Synthesis. A bus is one context's output chain: `dry` straight out,
 * `wet` through a short generated reverb for the sense of a large room. */

export function makeBus(c, level = 0.6) {
  const dry = c.createGain();
  dry.gain.value = level;
  // Stacked sounds (a roll over a shutter) must never clip.
  const limit = c.createDynamicsCompressor();
  limit.threshold.value = -9;
  limit.knee.value = 6;
  limit.ratio.value = 8;
  limit.attack.value = 0.002;
  limit.release.value = 0.12;
  dry.connect(limit).connect(c.destination);

  const len = Math.floor(c.sampleRate * 1.3);
  const impulse = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.4;
  }
  const room = c.createConvolver();
  room.buffer = impulse;
  const wet = c.createGain();
  wet.gain.value = 0.9;
  wet.connect(room).connect(dry);

  const noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  return { c, dry, wet, noise };
}

function envelope(c, at, len, peak, attack = 0.004) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + Math.min(attack, len * 0.5));
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  return g;
}
function send(bus, node, wet = 0) {
  node.connect(bus.dry);
  if (wet > 0) {
    const s = bus.c.createGain();
    s.gain.value = wet;
    node.connect(s).connect(bus.wet);
  }
}
/* One oscillator: { type, f, to, len, peak, attack, lp, wet }. */
function tone(bus, at, o) {
  const { c } = bus;
  const osc = c.createOscillator();
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(o.f, at);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + o.len);
  let node = osc.connect(envelope(c, at, o.len, o.peak, o.attack));
  if (o.lp) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    node = node.connect(f);
  }
  send(bus, node, o.wet);
  osc.start(at);
  osc.stop(at + o.len + 0.03);
}
/* A two-operator FM voice, for bell and glass tones: { f, to, ratio, index, len, peak, wet }. */
function bell(bus, at, o) {
  const { c } = bus;
  const car = c.createOscillator();
  const mod = c.createOscillator();
  const depth = c.createGain();
  car.frequency.setValueAtTime(o.f, at);
  mod.frequency.setValueAtTime(o.f * o.ratio, at);
  if (o.to) {
    car.frequency.exponentialRampToValueAtTime(o.to, at + o.len);
    mod.frequency.exponentialRampToValueAtTime(o.to * o.ratio, at + o.len);
  }
  depth.gain.setValueAtTime(o.f * o.index, at);
  depth.gain.exponentialRampToValueAtTime(Math.max(1, o.f * 0.02), at + o.len);
  mod.connect(depth).connect(car.frequency);
  send(bus, car.connect(envelope(c, at, o.len, o.peak, o.attack)), o.wet);
  car.start(at); mod.start(at);
  car.stop(at + o.len + 0.03); mod.stop(at + o.len + 0.03);
}
/* Filtered noise: { len, type, f, to, q, peak, attack, wet }. */
function air(bus, at, o) {
  const { c } = bus;
  const src = c.createBufferSource();
  src.buffer = bus.noise;
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = o.type || 'bandpass';
  f.frequency.setValueAtTime(o.f, at);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, at + o.len);
  f.Q.value = o.q || 0.8;
  send(bus, src.connect(f).connect(envelope(c, at, o.len, o.peak, o.attack)), o.wet);
  src.start(at, Math.random() * 0.8);
  src.stop(at + o.len + 0.03);
}

/* Each set answers the same five cues:
 *   move(bus, at, forward)  one card to the next, or back
 *   tick(bus, at, p)        one step of a rolling counter; p runs 0 to 1
 *   select(bus, at)         a menu opening, a choice made
 *   stamp(bus, at)          a stamp landing
 *   hello(bus, at)          sound switched on */
export const SETS = {
  /* Soft sine chimes with a long tail and a breath of air. */
  glass: {
    name: 'Glass',
    move(bus, at, forward) {
      const [a, b] = forward ? [659.25, 987.77] : [987.77, 659.25];
      tone(bus, at, { f: a, len: 0.16, peak: 0.2, wet: 0.5 });
      tone(bus, at + 0.07, { f: b, len: 0.24, peak: 0.18, wet: 0.7 });
      tone(bus, at + 0.07, { type: 'triangle', f: b * 2, len: 0.1, peak: 0.03, wet: 0.7 });
      air(bus, at, { f: forward ? 1200 : 4200, to: forward ? 4200 : 1200, len: 0.28, peak: 0.045, attack: 0.1, wet: 0.3 });
    },
    tick(bus, at, p) { tone(bus, at, { f: 1500 - 500 * p, len: 0.03, peak: 0.09 - 0.04 * p, wet: 0.2 }); },
    select(bus, at) {
      tone(bus, at, { f: 1318.5, len: 0.07, peak: 0.15, wet: 0.4 });
      tone(bus, at + 0.035, { f: 1760, len: 0.11, peak: 0.1, wet: 0.6 });
    },
    stamp(bus, at) {
      tone(bus, at, { f: 95, to: 42, len: 0.26, peak: 0.8, attack: 0.005 });
      air(bus, at, { type: 'lowpass', f: 900, len: 0.07, peak: 0.25 });
      tone(bus, at + 0.01, { f: 392, len: 0.5, peak: 0.09, wet: 0.8 });
      tone(bus, at + 0.03, { f: 587.33, len: 0.6, peak: 0.07, wet: 0.8 });
    },
    hello(bus, at) { [523.25, 783.99, 1046.5].forEach((f, i) => tone(bus, at + i * 0.08, { f, len: 0.2, peak: 0.14, wet: 0.6 })); },
  },
  /* Glassy FM bells that bend in pitch, like a hologram switching. */
  holo: {
    name: 'Holo',
    move(bus, at, forward) {
      const [a, b] = forward ? [420, 630] : [630, 420];
      bell(bus, at, { f: a, to: b, ratio: 2.01, index: 2.2, len: 0.32, peak: 0.19, attack: 0.012, wet: 0.6 });
      tone(bus, at + 0.12, { f: b * 2, len: 0.2, peak: 0.045, wet: 0.8 });
      air(bus, at, { type: 'highpass', f: forward ? 3000 : 7000, to: forward ? 7000 : 3000, len: 0.3, peak: 0.03, attack: 0.14, wet: 0.4 });
    },
    tick(bus, at, p) { bell(bus, at, { f: 980 - 240 * p, ratio: 3.01, index: 1.2, len: 0.035, peak: 0.08 - 0.03 * p, wet: 0.25 }); },
    select(bus, at) {
      bell(bus, at, { f: 880, ratio: 1.5, index: 1.5, len: 0.09, peak: 0.14, wet: 0.5 });
      bell(bus, at + 0.05, { f: 1320, ratio: 1.5, index: 1.2, len: 0.13, peak: 0.1, wet: 0.6 });
    },
    stamp(bus, at) {
      tone(bus, at, { f: 60, to: 38, len: 0.3, peak: 0.7, attack: 0.005 });
      bell(bus, at, { f: 82, ratio: 1.41, index: 3, len: 0.7, peak: 0.45, wet: 0.5 });
      air(bus, at, { f: 1800, len: 0.05, peak: 0.2 });
    },
    hello(bus, at) { [440, 660, 880].forEach((f, i) => bell(bus, at + i * 0.09, { f, ratio: 2.01, index: 1.4, len: 0.22, peak: 0.13, wet: 0.6 })); },
  },
  /* Short, dry computer chirps: a ship's terminal. */
  console: {
    name: 'Console',
    move(bus, at, forward) {
      const notes = [880, 1174.66, 1760];
      if (!forward) notes.reverse();
      notes.forEach((f, i) => tone(bus, at + i * 0.05, { type: 'square', f, len: 0.045, peak: 0.09, lp: 3200, wet: 0.15 }));
      tone(bus, at, { f: 110, to: 70, len: 0.09, peak: 0.16 });
    },
    tick(bus, at, p) { tone(bus, at, { type: 'square', f: 2093 - 500 * p, len: 0.014, peak: 0.075 - 0.025 * p, lp: 4500 }); },
    select(bus, at) {
      tone(bus, at, { type: 'square', f: 1318.5, len: 0.03, peak: 0.1, lp: 4000, wet: 0.1 });
      tone(bus, at + 0.04, { type: 'square', f: 1975.5, len: 0.045, peak: 0.09, lp: 4000, wet: 0.15 });
    },
    stamp(bus, at) {
      tone(bus, at, { type: 'sawtooth', f: 73, to: 40, len: 0.2, peak: 0.5, lp: 420 });
      air(bus, at, { type: 'highpass', f: 2500, len: 0.02, peak: 0.3 });
      tone(bus, at + 0.12, { type: 'square', f: 659.25, len: 0.05, peak: 0.055, lp: 3500, wet: 0.15 });
      tone(bus, at + 0.19, { type: 'square', f: 987.77, len: 0.08, peak: 0.055, lp: 3500, wet: 0.2 });
    },
    hello(bus, at) { [880, 1174.66, 1760].forEach((f, i) => tone(bus, at + i * 0.06, { type: 'square', f, len: 0.05, peak: 0.1, lp: 3500, wet: 0.15 })); },
  },
};

/* ------------------------------------------------------------------ */
/* The page's own context, shared by sound and music. */

let on = !!Ctx && stored(KEY) === '1';
let setName = SETS[stored(SET_KEY)] ? stored(SET_KEY) : DEFAULT_SET;
let ctx = null;
let bus = null;
let rollUntil = 0;

function boot() {
  if (ctx) return ctx;
  ctx = new Ctx();
  bus = makeBus(ctx);
  return ctx;
}

/* The clock to schedule on, or null when nothing should play. A context
 * made before the first tap or key starts suspended: ask it to resume and
 * skip this sound, so nothing piles up and plays late. */
function clock() {
  if (!on) return null;
  const c = boot();
  if (c.state !== 'running') { c.resume().catch(() => {}); return null; }
  return c;
}
const kit = () => SETS[setName];

export const sound = {
  available: !!Ctx,
  get on() { return on; },
  get current() { return setName; },
  sets: Object.keys(SETS).map((id) => ({ id, name: SETS[id].name })),

  /* Called from the button's click, so the browser lets the context start. */
  set(value) {
    on = !!value && !!Ctx;
    store(KEY, on ? '1' : '0');
    if (!on) return;
    const c = boot();
    c.resume().then(() => kit().hello(bus, c.currentTime + 0.02)).catch(() => {});
  },

  /* Switch to another set of noises, and keep the choice. */
  use(id) {
    if (!SETS[id]) return;
    setName = id;
    store(SET_KEY, id);
  },

  /* One card to the next. */
  shutter(forward = true) {
    const c = clock();
    if (c) kit().move(bus, c.currentTime + 0.01, forward);
  },

  /* A card change with no shutter (reduced motion). */
  tick() {
    const c = clock();
    if (c) kit().tick(bus, c.currentTime + 0.01, 0);
  },

  /* A menu opening, a choice made. */
  select() {
    const c = clock();
    if (c) kit().select(bus, c.currentTime + 0.01);
  },

  /* A counter rolling to a stop: ticks that slow down. Counters that roll
   * together share one run. */
  roll(delayMs = 0, durationMs = 1100) {
    const c = clock();
    if (!c) return;
    const start = c.currentTime + delayMs / 1000;
    if (start < rollUntil - 0.25) return;
    const len = durationMs / 1000;
    rollUntil = start + len;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      kit().tick(bus, start + len * (1 - (1 - p) ** 2.4) * 0.96, p);
    }
  },

  /* A stamp landing. */
  stamp(delayMs = 0) {
    const c = clock();
    if (c) kit().stamp(bus, c.currentTime + delayMs / 1000);
  },
};

/* ------------------------------------------------------------------ */
/* Music: the game's soundtrack. `trim` evens the tracks out (each one's
 * measured loudness against the quietest, as a linear gain). */

const TRACKS = [
  { file: 'cdaudiotrack2', trim: 0.77 }, { file: 'cdaudiotrack3', trim: 0.88 }, { file: 'cdaudiotrack4', trim: 0.68 },
  { file: 'cdaudiotrack5', trim: 0.69 }, { file: 'cdaudiotrack6', trim: 0.8 }, { file: 'cdaudiotrack7', trim: 0.87 },
  { file: 'cdaudiotrack8', trim: 0.81 }, { file: 'cdaudiotrack9', trim: 0.88 }, { file: 'cdaudiotrack10', trim: 0.83 },
  { file: 'cdaudiotrack12', trim: 1 }, { file: 'cdaudiotrack13', trim: 0.79 },
];
const MUSIC_LEVEL = 0.2;   // under the interface sounds, never over them
const MUSIC_SOFTEN = 5200; // low-pass cutoff in Hz
const FADE = 2.2;          // seconds for one track to hand over to the next
const MIN_CARDS = 3;       // a new chapter changes the track only after this many cards
const MAX_CARDS = 8;       // and a long chapter changes it anyway

const probe = typeof Audio === 'function' ? new Audio() : null;
const EXT = probe && probe.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
const musicOk = !!Ctx && !!probe && !!(probe.canPlayType('audio/ogg; codecs="vorbis"') || probe.canPlayType('audio/mpeg'));
const trackUrl = (t) => window.vsrData(`audio/music/${t.file}.${EXT}`);

let musicOn = musicOk && stored(MUSIC_KEY) === '1';
let musicBus = null;
let decks = null;      // two players, so one track can fade in while the other fades out
let live = -1;         // the deck that is playing
let trackAt = -1;
let scene = null;
let sinceChange = 0;
let armed = false;

function musicBoot() {
  const c = boot();
  if (decks) return c;
  const soften = c.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = MUSIC_SOFTEN;
  soften.Q.value = 0.5;
  musicBus = c.createGain();
  musicBus.gain.value = MUSIC_LEVEL;
  soften.connect(musicBus).connect(c.destination);
  decks = [0, 1].map(() => {
    const el = new Audio();
    // The files come from the data host; without this the audio graph gets silence.
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    const gain = c.createGain();
    gain.gain.value = 0;
    c.createMediaElementSource(el).connect(gain).connect(soften);
    const deck = { el, gain, stop: 0 };
    el.addEventListener('ended', () => { if (musicOn && decks[live] === deck) play((trackAt + 1) % TRACKS.length); });
    el.addEventListener('error', () => { if (musicOn && decks[live] === deck && el.src) console.warn('[wrapped] music track did not load', el.src); });
    return deck;
  });
  return c;
}
function ramp(gain, to, seconds) {
  const now = ctx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(to, now + seconds);
}
function play(n) {
  const old = live >= 0 ? decks[live] : null;
  live = live === 0 ? 1 : 0;
  const deck = decks[live];
  clearTimeout(deck.stop);
  trackAt = n;
  sinceChange = 0;
  deck.el.src = trackUrl(TRACKS[n]);
  const started = deck.el.play();
  if (started) started.catch(() => {});
  ramp(deck.gain, TRACKS[n].trim, old ? FADE : 1.2);
  if (old) {
    ramp(old.gain, 0, FADE);
    old.stop = setTimeout(() => old.el.pause(), FADE * 1000 + 150);
  }
}
function startMusic() {
  const c = musicBoot();
  c.resume().catch(() => {});
  if (live >= 0 && !decks[live].el.ended && decks[live].el.src) {
    const deck = decks[live];
    clearTimeout(deck.stop);
    const again = deck.el.play();
    if (again) again.catch(() => {});
    ramp(deck.gain, TRACKS[trackAt].trim, 0.8);
    return;
  }
  // Both players are started inside the visitor's tap, so the browser lets the second one play later.
  const spare = decks[live === 0 ? 0 : 1];
  spare.el.muted = true;
  spare.el.src = trackUrl(TRACKS[(trackAt + 2) % TRACKS.length]);
  const unlock = spare.el.play();
  if (unlock) unlock.then(() => { if (decks[live] !== spare) spare.el.pause(); spare.el.muted = false; }, () => { spare.el.muted = false; });
  play((trackAt + 1) % TRACKS.length);
}
function stopMusic(seconds = 0.5) {
  if (!decks) return;
  for (const deck of decks) {
    ramp(deck.gain, 0, seconds);
    clearTimeout(deck.stop);
    deck.stop = setTimeout(() => deck.el.pause(), seconds * 1000 + 100);
  }
}
/* A preference kept from the last visit cannot start audio by itself: wait for the first tap or key. */
function arm() {
  if (armed || !musicOn) return;
  armed = true;
  const go = () => {
    window.removeEventListener('pointerdown', go, true);
    window.removeEventListener('keydown', go, true);
    armed = false;
    if (musicOn && live < 0) startMusic();
  };
  window.addEventListener('pointerdown', go, true);
  window.addEventListener('keydown', go, true);
}
if (musicOk) {
  document.addEventListener('visibilitychange', () => {
    if (!musicOn || !decks || live < 0) return;
    if (document.hidden) stopMusic(0.3); else startMusic();
  });
  arm();
}

export const music = {
  available: musicOk,
  get on() { return musicOn; },
  get track() { return trackAt >= 0 ? TRACKS[trackAt].file : null; },
  /* Seconds into the track that is playing. */
  get time() { return live >= 0 ? decks[live].el.currentTime : 0; },

  /* Called from the button's click. */
  set(value) {
    musicOn = !!value && musicOk;
    store(MUSIC_KEY, musicOn ? '1' : '0');
    if (musicOn) startMusic(); else stopMusic();
  },

  /* On to the next track now. */
  next() { if (musicOn && live >= 0) play((trackAt + 1) % TRACKS.length); },

  /* The stage reports each card's chapter. A new chapter brings the next
   * track, but not more often than every MIN_CARDS cards; a long chapter
   * changes it after MAX_CARDS. */
  scene(key) {
    sinceChange++;
    const changed = scene !== null && key !== scene;
    scene = key;
    if (!musicOn || live < 0 || document.hidden) return;
    if ((changed && sinceChange > MIN_CARDS) || sinceChange > MAX_CARDS) play((trackAt + 1) % TRACKS.length);
  },
};
