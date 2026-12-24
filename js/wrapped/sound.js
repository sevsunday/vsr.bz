/* Sound and music. Both are on unless the visitor has turned them off (the
 * two footer buttons, kept for the next visit). A browser plays nothing
 * before the visitor's first tap or key, so both start with that: on a
 * first visit it is the OK of the note that says the page has sound
 * (js/wrapped/main.js), afterwards whatever the visitor presses first.
 *
 * Sound is the interface: a card changing, a counter rolling, a stamp
 * landing, a menu opening. Every noise is made with Web Audio and no files,
 * except the stamp, which is the game's Prox Mine being dropped.
 *
 * Music is the game's soundtrack, quiet under the cards: the files in
 * data/audio/music/, softened with a low-pass filter, one track cross-fading
 * into the next every few cards.
 *
 * Every call is a no-op while its switch is off or the browser has no Web
 * Audio. */
const KEY = 'vt.wrapped.sound';
const MUSIC_KEY = 'vt.wrapped.music';
const Ctx = window.AudioContext || window.webkitAudioContext || null;

const stored = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } };

/* ------------------------------------------------------------------ */
/* Synthesis. A bus is one context's output chain: `dry` straight out,
 * `wet` through a short generated reverb for the sense of a large room. */

function makeBus(c, level = 0.6) {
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

/* Two sounds are the game's own, the files the ODF browser plays (both
 * named in data/odf.min.json):
 *   stamp   the Prox Mine's drop, `fireSound` of gproxminvsr.odf. Until it
 *           has loaded, or if it cannot, the stamp is the synthesized one.
 *   finale  bombgen02.wav, a unit's `killedMsg`: the last card of a story
 *           (Sev's pick, 2026-12-24). With no file there is no finale. */
const SAMPLES = {
  stamp: { file: 'audio/mmine01.wav', level: 0.6 },
  finale: { file: 'audio/bombgen02.wav', level: 0.5 },
};
const buffers = {};
let samplesAsked = false;

function loadSamples(c) {
  if (samplesAsked || typeof fetch !== 'function') return;
  samplesAsked = true;
  for (const [name, s] of Object.entries(SAMPLES)) {
    fetch(window.vsrData(s.file))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => new Promise((done, fail) => c.decodeAudioData(data, done, fail)))
      .then((buffer) => { buffers[name] = buffer; })
      .catch((e) => console.warn(`[wrapped] ${name} sound did not load`, e));
  }
}
/* A recorded sound: { peak, wet }. */
function sample(bus, at, buffer, o) {
  const src = bus.c.createBufferSource();
  src.buffer = buffer;
  const g = bus.c.createGain();
  g.gain.value = o.peak;
  send(bus, src.connect(g), o.wet);
  src.start(at);
}

/* The cues, the "Glass" set Sev picked by ear from three (2026-12-23):
 * soft sine chimes with a long tail and a breath of air.
 *   move(bus, at, forward)  one card to the next, or back
 *   tick(bus, at, p)        one step of a rolling counter; p runs 0 to 1
 *   select(bus, at)         a menu opening, a choice made
 *   stamp(bus, at)          a stamp landing (the Prox Mine drop, Sev's pick)
 *   finale(bus, at)         the last card of a story (bombgen02.wav, Sev's pick)
 *   hello(bus, at)          sound switched on */
const CUES = {
  move(bus, at, forward) {
    const [a, b] = forward ? [659.25, 987.77] : [987.77, 659.25];
    tone(bus, at, { f: a, len: 0.16, peak: 0.2, wet: 0.5 });
    tone(bus, at + 0.07, { f: b, len: 0.24, peak: 0.18, wet: 0.7 });
    tone(bus, at + 0.07, { type: 'triangle', f: b * 2, len: 0.1, peak: 0.03, wet: 0.7 });
    air(bus, at, { f: forward ? 1200 : 4200, to: forward ? 4200 : 1200, len: 0.28, peak: 0.045, attack: 0.1, wet: 0.3 });
  },
  // Counters only ever count up, so the roll climbs: each tick a little higher, the last one the highest.
  tick(bus, at, p) { tone(bus, at, { f: 1000 + 520 * p, len: 0.03, peak: 0.065 + 0.02 * p, wet: 0.2 }); },
  select(bus, at) {
    tone(bus, at, { f: 1318.5, len: 0.07, peak: 0.15, wet: 0.4 });
    tone(bus, at + 0.035, { f: 1760, len: 0.11, peak: 0.1, wet: 0.6 });
  },
  stamp(bus, at) {
    if (buffers.stamp) { sample(bus, at, buffers.stamp, { peak: SAMPLES.stamp.level, wet: 0.25 }); return; }
    tone(bus, at, { f: 95, to: 42, len: 0.26, peak: 0.8, attack: 0.005 });
    air(bus, at, { type: 'lowpass', f: 900, len: 0.07, peak: 0.25 });
    tone(bus, at + 0.01, { f: 392, len: 0.5, peak: 0.09, wet: 0.8 });
    tone(bus, at + 0.03, { f: 587.33, len: 0.6, peak: 0.07, wet: 0.8 });
  },
  finale(bus, at) { if (buffers.finale) sample(bus, at, buffers.finale, { peak: SAMPLES.finale.level, wet: 0.2 }); },
  hello(bus, at) { [523.25, 783.99, 1046.5].forEach((f, i) => tone(bus, at + i * 0.08, { f, len: 0.2, peak: 0.14, wet: 0.6 })); },

};

/* ------------------------------------------------------------------ */
/* The page's own context, shared by sound and music. */

let on = !!Ctx && stored(KEY) !== '0';
let ctx = null;
let bus = null;
let rollUntil = 0;
let unlockedAt = 0;   // when the visitor first tapped or pressed a key; 0 before that
const WAKE_MS = 1500; // how long a context may take to start after that

function boot() {
  if (ctx) return ctx;
  ctx = new Ctx();
  bus = makeBus(ctx);
  loadSamples(ctx);
  return ctx;
}

/* The clock to schedule on, or null when nothing should play. Before the
 * first tap or key the browser plays nothing, so nothing is scheduled:
 * it would pile up and play late. The tap that unlocks sound still gets
 * its own sound, scheduled on the context while it starts. */
function clock() {
  if (!on || !unlockedAt) return null;
  const c = boot();
  if (c.state === 'running') return c;
  c.resume().catch(() => {});
  return performance.now() - unlockedAt < WAKE_MS ? c : null;
}

export const sound = {
  available: !!Ctx,
  get on() { return on; },

  /* Called from the button's click, so the browser lets the context start. */
  set(value) {
    on = !!value && !!Ctx;
    store(KEY, on ? '1' : '0');
    if (!on) return;
    if (!unlockedAt) unlockedAt = performance.now();
    const c = boot();
    c.resume().then(() => CUES.hello(bus, c.currentTime + 0.02)).catch(() => {});
  },

  /* One card to the next. */
  shutter(forward = true) {
    const c = clock();
    if (c) CUES.move(bus, c.currentTime + 0.01, forward);
  },

  /* A card change with no shutter (reduced motion). */
  tick() {
    const c = clock();
    if (c) CUES.tick(bus, c.currentTime + 0.01, 0);
  },

  /* A menu opening, a choice made. */
  select() {
    const c = clock();
    if (c) CUES.select(bus, c.currentTime + 0.01);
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
      CUES.tick(bus, start + len * (1 - (1 - p) ** 2.4) * 0.96, p);
    }
  },

  /* A stamp landing. */
  stamp(delayMs = 0) {
    const c = clock();
    if (c) CUES.stamp(bus, c.currentTime + delayMs / 1000);
  },

  /* The last card of a story coming up. */
  finale(delayMs = 0) {
    const c = clock();
    if (c) CUES.finale(bus, c.currentTime + delayMs / 1000);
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

let musicOn = musicOk && stored(MUSIC_KEY) !== '0';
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
/* Nothing can start audio by itself: wait for the visitor's first tap or
 * key. A tap counts when the finger lifts, so listen for that, not the
 * press. A press on one of the two switches is left to the switch. */
const GESTURES = ['pointerup', 'click', 'keydown'];
let held = false;   // the first-visit note is up: nothing starts until its OK
const NOT_A_PRESS = ['Escape', 'Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock'];   // keys a browser does not count
function onGesture(ev) {
  if (held || (ev.type === 'keydown' && NOT_A_PRESS.includes(ev.key))) return;
  const press = ev.type !== 'keydown' || ev.key === 'Enter' || ev.key === ' ';
  if (press && ev.target && ev.target.closest && ev.target.closest('.wr-sound')) return;
  unlock();
}
function unlock() {
  if (!armed) return;
  GESTURES.forEach((type) => window.removeEventListener(type, onGesture, true));
  armed = false;
  unlockedAt = performance.now();
  if (on) boot().resume().catch(() => {});
  if (musicOn && live < 0) startMusic();
}
function arm() {
  if (armed || !Ctx) return;
  armed = true;
  GESTURES.forEach((type) => window.addEventListener(type, onGesture, true));
}

/* The first-visit note's two ends. */
export const audio = {
  /* Whether anything would play: the note has nothing to say otherwise. */
  get wanted() { return on || musicOn; },
  hold() { held = true; },
  /* Called from the OK's click, so the browser lets sound and music start. */
  start() { held = false; unlock(); },
  /* The note went away without a press (Escape): the next tap or key starts things. */
  release() { held = false; },
};
if (musicOk) {
  document.addEventListener('visibilitychange', () => {
    if (!musicOn || !decks || live < 0) return;
    if (document.hidden) stopMusic(0.3); else startMusic();
  });
}
arm();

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
