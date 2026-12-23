/* Sound: off until the visitor turns it on (the footer button), then kept
 * for the next visit. Three mechanical noises made with Web Audio, no
 * files: a shutter when a card changes, a slowing run of ticks while a
 * counter rolls, and a thud when a stamp lands. Every call is a no-op
 * while sound is off or the browser has no Web Audio. */
const KEY = 'vt.wrapped.sound';
const Ctx = window.AudioContext || window.webkitAudioContext || null;

let on = false;
try { on = !!Ctx && localStorage.getItem(KEY) === '1'; } catch (e) { /* private mode */ }

let ctx = null;
let out = null;
let hiss = null;
let rollUntil = 0;

function boot() {
  if (ctx) return ctx;
  ctx = new Ctx();
  out = ctx.createGain();
  out.gain.value = 0.2;
  out.connect(ctx.destination);
  hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = hiss.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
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

/* A burst of filtered noise. */
function burst(c, at, len, type, freq, peak, sweepTo = null) {
  const src = c.createBufferSource();
  src.buffer = hiss;
  src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, at);
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, at + len);
  filter.Q.value = type === 'bandpass' ? 1.4 : 0.7;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.012, len * 0.3));
  gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
  src.connect(filter).connect(gain).connect(out);
  src.start(at, Math.random() * 0.8);
  src.stop(at + len + 0.02);
}

const tickAt = (c, at, peak = 0.5) => burst(c, at, 0.014, 'highpass', 2600, peak);

export const sound = {
  available: !!Ctx,
  get on() { return on; },

  /* Called from the button's click, so the browser lets the context start. */
  set(value) {
    on = !!value && !!Ctx;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* private mode */ }
    if (!on) return;
    const c = boot();
    c.resume().then(() => tickAt(c, c.currentTime + 0.02)).catch(() => {});
  },

  /* One card to the next. */
  shutter(forward = true) {
    const c = clock();
    if (!c) return;
    const at = c.currentTime + 0.01;
    burst(c, at, 0.34, 'bandpass', forward ? 500 : 2200, 0.55, forward ? 2200 : 500);
    tickAt(c, at + 0.36, 0.6);
  },

  /* A card change with no shutter (reduced motion). */
  tick() {
    const c = clock();
    if (c) tickAt(c, c.currentTime + 0.01);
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
    const n = 16;
    for (let i = 0; i < n; i++) {
      const p = i / (n - 1);
      tickAt(c, start + len * (1 - (1 - p) ** 2.4) * 0.96, 0.34 - 0.16 * p);
    }
  },

  /* A stamp landing. */
  stamp(delayMs = 0) {
    const c = clock();
    if (!c) return;
    const at = c.currentTime + delayMs / 1000;
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, at);
    osc.frequency.exponentialRampToValueAtTime(46, at + 0.13);
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(1, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + 0.22);
    burst(c, at, 0.06, 'lowpass', 1100, 0.7);
  },
};
