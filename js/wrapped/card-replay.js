/* Gun camera card: a short stretch of one recorded game, replayed as line
 * art with the camera riding behind one player.
 *
 * The clip file (scripts/wrapped_replays.py) carries every position, beat
 * and number; this file only plays it. story-all.js picks the clips and
 * passes the words in from copy-all.js. The three.js scene is loaded when
 * the card is first shown (replay-scene.js), the way the ride card loads
 * its ship plate.
 */
import { animate, stagger, h, s, fmt, tracker, stamp, REDUCED, T } from './kit.js';
import { sound } from './sound.js';
import { say, fill } from './copy.js';
import { smallPrint } from './cards-you.js';
import { cameraPath, radarUV, boxOf } from './replay-camera.js';

const FAC = { i: 'ISDF', f: 'Scion', e: 'Hadean' };
const PLOT_MS = 900;            // the terrain draws itself in before the clip runs
const BURST_SEC = 1.3;          // playback seconds a kill ring stays up
const HULL_LEAD_SEC = 0.3;      // game seconds before the player's fire lands that an enemy's hull comes up
const HULL_HOLD_SEC = 1.5;      // ... and that it stays up after the fire stops
const END_HOLD_SEC = 0.5;       // playback seconds the last frame holds before the plate

const inkOf = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const mixInk = (a, b, k) => {
  const p = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const [ca, cb] = [p(a), p(b)];
  return '#' + ca.map((v, i) => Math.round(v + (cb[i] - v) * k).toString(16).padStart(2, '0')).join('');
};
const clockOf = (sec) => {
  const t = Math.max(0, sec);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t * 10) % 10)}`;
};
const stop = (go) => (ev) => { ev.stopPropagation(); go(); };
/* A sentence that opens with a player's name keeps the name as the player writes it. */
const tell = (tpl, tokens) => (tpl.charAt(0) === '{' ? fill(tpl, tokens) : say(tpl, tokens));

/* o: { sig, number, clip (file under the year's replays/), copy (ALL.gun),
 *      label, q, scope, tone } */
export function replayCard(ctx, o) {
  const live = tracker();
  const copy = o.copy;
  const len = o.label.length;

  /* ---------- Frame ---------- */
  const canvas = h('canvas', { class: 'wr-gc-view', 'aria-hidden': 'true' });
  const marksEl = h('div', { class: 'wr-gc-marks', 'aria-hidden': 'true' });
  const head = h('header', { class: 'wr-gc-head' },
    h('p', { class: 'wr-tag' }, h('b', { text: `${copy.kind} ${String(o.serial || 1).padStart(2, '0')}` }), h('span', { text: o.scope })),
    h('p', { class: 'wr-q', text: o.q }),
    h('h2', { class: 'wr-label', data: { len: len > 18 ? 'xl' : len > 13 ? 'l' : len > 9 ? 'm' : 's' }, text: o.label }));
  const loadEl = h('ul', { class: 'wr-gc-load', hidden: '' });
  head.append(loadEl);
  const clockEl = h('p', { class: 'wr-num wr-gc-time', text: '00:00.0' });
  const speedEl = h('p', { class: 'wr-gc-speed', text: copy.loading });
  const hud = h('div', { class: 'wr-gc-clock', 'aria-hidden': 'true' }, clockEl, speedEl);
  const capTitle = h('p', { class: 'wr-gc-cap-t' });
  const capSub = h('p', { class: 'wr-gc-cap-s' });
  const caption = h('div', { class: 'wr-gc-cap', 'aria-live': 'off' }, capTitle, capSub);
  const radar = s('svg', { class: 'wr-gc-radar', 'aria-hidden': 'true' });
  const legend = h('ul', { class: 'wr-gc-legend' });
  const playBtn = h('button', { class: 'wr-gc-play', type: 'button', 'aria-label': copy.pause });
  const barFill = h('i');
  const barTicks = h('span', { class: 'tk' });
  const bar = h('div', { class: 'wr-gc-bar', role: 'slider', tabindex: '0', 'aria-label': copy.scrub, 'aria-valuemin': '0', 'aria-valuemax': '100', data: { noNav: '' } }, barFill, barTicks);
  const tools = h('div', { class: 'wr-gc-tools' }, h('div', { class: 'wr-gc-side' }, radar, legend), h('div', { class: 'wr-gc-transport' }, playBtn, bar));
  const endEl = h('div', { class: 'wr-gc-end', hidden: '' });
  const el = h('section', { class: 'wr-card wr-gc', data: { tone: o.tone || 'hi', state: 'loading' } },
    canvas, marksEl, h('div', { class: 'wr-gc-top' }, head, hud), caption, tools, endEl);
  if (!REDUCED) [...head.children].forEach((n) => { n.style.opacity = 0; });

  /* ---------- State ---------- */
  let clip = null;
  let path = null;
  let scene = null;
  let gone = false;
  let raf = 0;
  let last = 0;
  let tau = 0;
  let playing = false;
  let ended = false;
  let beatAt = -2;
  let labels = [];
  let bursts = [];
  let radarDots = [];

  const nameOf = (pi) => clip.players[pi].name;
  const tokens = () => {
    const tg = clip.target;
    const fp = clip.players[clip.focus];
    const r = clip.result;
    return {
      name: fp.name,
      fac: FAC[fp.fac] || '',
      cmd: tg && tg.queued.by && ctx.nameOf ? ctx.nameOf(tg.queued.by) : '',
      build: tg ? tg.queued.name : '',
      target: tg ? tg.name : '',
      targetFac: tg ? FAC[tg.fac] || '' : '',
      queued: tg ? fmt.clock(tg.queued.sec) : '',
      killed: tg ? fmt.clock(tg.kill_sec) : '',
      wait: r.queue_to_kill_sec != null ? fmt.dec(r.queue_to_kill_sec, 1) : '',
      after: r.over_after_sec < 60 ? `${r.over_after_sec} seconds` : fmt.clock(r.over_after_sec),
      winner: FAC[r.winner_fac] || '',
      kills: r.kills,
      span: r.span_sec != null ? fmt.dec(r.span_sec, 1) : '',
      map: clip.map.title,
      hits: tg ? fmt.int(tg.fix.hits) : '',
      within: tg ? fmt.dec(tg.fix.within_m, 0) : '',
      weapon: r.weapon || '',
      radius: r.base_radius_m != null ? fmt.int(r.base_radius_m) : '',
      foe: r.victim != null ? clip.players[r.victim].name : '',
      full: r.full_hull != null ? fmt.int(r.full_hull) : '',
      sec: r.full_to_dead_sec != null ? String(r.full_to_dead_sec) : '',
      damage: r.damage != null ? fmt.int(r.damage) : '',
      blows: r.hits === 1 ? 'one hit' : r.hits != null ? `${r.hits} hits` : '',
      deaths: r.scan ? fmt.int(r.scan.deaths) : '',
      games: r.scan ? fmt.int(r.scan.games) : '',
      next: r.scan ? String(r.scan.next_sec) : '',
      ...rideTokens(),
    };
  };
  /* The ship the clip follows: whose it was, and the weapon on it that another faction made. */
  const oddGun = () => {
    const lo = clip.loadout;
    return lo ? lo.weapons.find((w) => w.crate && w.crate.fac && w.crate.fac !== lo.fac) || null : null;
  };
  const rideTokens = () => {
    const lo = clip.loadout;
    if (!lo) return {};
    const tk = { ride: lo.ship };
    if (lo.taken) Object.assign(tk, { owner: lo.taken.from, takenAt: fmt.clock(lo.taken.sec), takenAfter: fmt.dec(lo.taken.after_sec, 1), takenWithin: fmt.int(lo.taken.within_m) });
    const odd = oddGun();
    if (odd) Object.assign(tk, { gun: odd.name, crateFac: FAC[odd.crate.fac] || '', crateAt: fmt.clock(odd.crate.sec) });
    return tk;
  };

  /* The caption for a beat: [title, sub]. */
  function beatWords(beat) {
    const base = tokens();
    const taken = !beat && clip.loadout && clip.loadout.taken;
    const pair = (taken && copy.beats.any.startTaken) || copy.beats[clip.kind][beat ? beat.key : 'start'];
    const extra = {
      ship: (beat && beat.ship) || path.tracks.ship(clip.focus, beat ? beat.t : clip.t0)[2],
      range: beat ? beat.range_m : '', weapon: (beat && beat.weapon) || base.weapon || '', n: beat ? beat.n : '',
      victim: beat && beat.v != null ? nameOf(beat.v) : '',
      dist: beat && beat.dist_m != null ? fmt.int(beat.dist_m) : '', device: (beat && beat.device) || '',
      lead: beat && beat.to_kill_sec != null ? fmt.dec(beat.to_kill_sec, 1) : '',
    };
    return pair.map((tpl) => tell(tpl, { ...base, ...extra }));
  }

  /* ---------- Labels over the scene ---------- */
  function buildLabels() {
    const mk = (cls, ...kids) => { const n = h('div', { class: `wr-gc-lb ${cls}` }, ...kids); marksEl.append(n); return n; };
    labels = [];
    // A hull readout: the number and, where the full hull is known, a bar.
    const gauge = () => {
      const fill = h('i');
      const num = h('span', { class: 'sub' });
      const barEl = h('i', { class: 'hp', 'aria-hidden': 'true' }, fill);
      return { num, bar: barEl, fill };
    };
    clip.players.forEach((p, pi) => {
      const mine = pi === clip.focus;
      const foe = p.side !== clip.focus_side;
      // The player's own hull is always up; an enemy's shows while the player is firing on them.
      const g = mine || foe ? gauge() : null;
      // ... or for the whole clip when the clip is about their ship (clip.watch).
      const under = !foe ? null : (clip.watch || []).includes(pi) ? [[clip.focus, pi, clip.t0, clip.t1]]
        : clip.fire.filter((f) => f[0] === clip.focus && f[1] === pi);
      labels.push({ kind: 'player', pi, rank: mine ? 0 : foe ? 2 : 3, gauge: g, under,
        el: mk(mine ? 'is-focus' : foe ? 'is-enemy' : 'is-ally', h('b', { text: p.name }), ...(g ? [g.num, mine ? null : g.bar].filter(Boolean) : [])) });
    });
    if (clip.target) {
      const tg = clip.target;
      const rng = h('span', { class: 'sub' });
      const g = tg.hull ? gauge() : null;
      labels.push({ kind: 'target', rank: 1, rng, gauge: g,
        el: mk('is-target', h('i', { class: 'bk' }), h('b', { text: `${copy.tgt} ${FAC[tg.fac] || ''} ${tg.name}` }),
          h('span', { class: 'sub', text: `${copy.queuedTag} ${tg.queued.name}` }), rng, ...(g ? [g.num, g.bar] : [])) });
    }
    clip.structs.forEach((st, si) => {
      if (!st.main) return;
      labels.push({ kind: 'struct', si, rank: 4, el: mk(st.side === clip.focus_side ? 'is-ally is-struct' : 'is-enemy is-struct', h('b', { text: st.name })) });
    });
    labels.sort((a, b) => a.rank - b.rank);
    bursts = clip.kills.map((k) => {
      const mineKill = k.k === clip.focus;
      const n = h('div', { class: `wr-gc-burst${mineKill ? ' is-mine' : ''}` }, h('i'), h('i'));
      marksEl.append(n);
      return { k, el: n, fired: false };
    });
  }

  function buildRadar() {
    const box = boxOf(clip.terrain);
    const w = 100;
    const hgt = Math.round(100 * (box.z1 - box.z0) / (box.x1 - box.x0));
    radar.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    radar.style.aspectRatio = `${w} / ${hgt}`;
    const at = (x, z) => { const [u, v] = radarUV(x, z, box); return [u * w, v * hgt]; };
    radar.append(s('rect', { class: 'fr', x: 0.5, y: 0.5, width: w - 1, height: hgt - 1 }));
    radar.append(s('text', { class: 'n', x: w - 3, y: 8, 'text-anchor': 'end' }, 'N'));
    clip.structs.forEach((st) => {
      if (!st.main) return;
      const [x, y] = at(st.x, st.z);
      radar.append(s('rect', { class: st.side === clip.focus_side ? 'b is-ally' : 'b is-enemy', x: x - 3, y: y - 3, width: 6, height: 6 }));
    });
    let tgDot = null;
    if (clip.target) {
      const [x, y] = at(clip.target.x, clip.target.z);
      tgDot = s('path', { class: 'tg', d: `M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z` });
      radar.append(tgDot);
    }
    const trail = s('polyline', { class: 'tr' });
    radar.append(trail);
    radarDots = clip.players.map((p, pi) => {
      const dot = s('circle', { class: pi === clip.focus ? 'p is-focus' : p.side === clip.focus_side ? 'p is-ally' : 'p is-enemy', r: pi === clip.focus ? 2.6 : 1.8 });
      radar.append(dot);
      return dot;
    });
    return { at, trail, tgDot, pts: [] };
  }
  let radarApi = null;

  function buildLegend() {
    const fp = clip.players[clip.focus];
    const foe = clip.players.find((p) => p.side !== clip.focus_side);
    const row = (cls, text) => h('li', { class: cls }, h('i'), h('span', { text }));
    legend.replaceChildren(...[
      row('is-focus', fp.name),
      row('is-ally', FAC[fp.fac] || copy.allies),
      foe ? row('is-enemy', FAC[foe.fac] || copy.enemies) : null,
      clip.target ? row('is-target', copy.targetKey) : null].filter(Boolean));
  }

  /* The loadout under the label: the ship, then each weapon the recording shows on it. */
  function buildLoad() {
    const lo = clip.loadout;
    if (!lo) return;
    const tk = tokens();
    const row = (cls, name, tag) => h('li', { class: cls }, ...[h('b', { text: name }), tag ? h('span', { text: tag }) : null].filter(Boolean));
    loadEl.replaceChildren(
      h('li', { class: 'hd', text: copy.load.title }),
      row(lo.taken ? 'is-ship is-odd' : 'is-ship', lo.ship, lo.taken ? say(copy.load.taken, tk) : null),
      ...lo.weapons.map((w) => {
        const odd = w.crate && w.crate.fac && w.crate.fac !== lo.fac;
        const tag = !w.crate ? null : say(w.crate.fac ? copy.load.crate : copy.load.crateAny, { fac: FAC[w.crate.fac] || '', at: fmt.clock(w.crate.sec) });
        return row(odd ? 'is-odd' : '', w.name, tag);
      }));
    loadEl.hidden = false;
  }

  function buildBar() {
    barTicks.replaceChildren(...clip.beats.map((b) => h('i', { style: `left:${(path.line.tauAt(b.t) / path.line.dur) * 100}%` })));
  }

  /* ---------- One frame ---------- */
  function boxesHit(a, b) { return !(a.r < b.l || a.l > b.r || a.b < b.t || a.t > b.b); }

  function frame() {
    const t = path.line.tAt(tau);
    scene.render(tau);
    const { width, height } = scene.size;

    // Clock, speed, bar.
    clockEl.textContent = clockOf(t);
    const speed = path.line.speedAt(tau);
    speedEl.textContent = ended ? copy.done : !playing ? copy.paused : speed === 1 ? copy.realTime : say(speed > 1 ? copy.fast : copy.slow, { x: speed });
    speedEl.classList.toggle('is-fast', playing && speed > 1);
    barFill.style.width = `${(tau / path.line.dur) * 100}%`;
    bar.setAttribute('aria-valuenow', String(Math.round((tau / path.line.dur) * 100)));

    // Caption: the latest beat reached.
    let at = -1;
    clip.beats.forEach((b, i) => { if (t >= b.t) at = i; });
    if (at !== beatAt) {
      const words = beatWords(at < 0 ? null : clip.beats[at]);
      capTitle.textContent = words[0];
      capSub.textContent = words[1];
      if (beatAt !== -2 && playing && !REDUCED) {
        live.add(animate(caption, { opacity: [0, 1], x: [18, 0], duration: T.snap, ease: 'outExpo' }));
        if (at > beatAt) sound.tick();
      }
      beatAt = at;
    }

    // Labels: pinned to their thing, the less important ones give way.
    // An enemy the player is firing on moves up to just under the player.
    const placed = [];
    const showHull = (g, v, full) => {
      g.num.textContent = v == null ? '' : `${copy.hull} ${fmt.int(v)}`;
      g.bar.hidden = v == null || !full;
      if (v != null && full) g.fill.style.width = `${Math.max(0, Math.min(1, v / full)) * 100}%`;
    };
    labels.forEach((lb) => {
      lb.hot = !!lb.under && lb.under.some((f) => t >= f[2] - HULL_LEAD_SEC && t <= f[3] + HULL_HOLD_SEC);
      lb.order = lb.hot ? 0.5 : lb.rank;
    });
    [...labels].sort((a, b) => a.order - b.order).forEach((lb) => {
      let p = null;
      let lift = 14;
      if (lb.kind === 'player') {
        const pos = path.tracks.pos(lb.pi, t);
        p = pos ? scene.project([pos[0], pos[1] + 5, pos[2]]) : null;
        lb.el.classList.toggle('is-hit', lb.hot);
        if (lb.gauge && pos) {
          const pl = clip.players[lb.pi];
          const on = lb.rank === 0 || lb.hot;
          // A ship's hull, never a player on foot.
          const stint = path.tracks.ship(lb.pi, t);
          const v = on && pl.hp && (lb.rank === 0 || stint[3]) ? pl.hp[Math.floor(path.tracks.idx(t))] : null;
          showHull(lb.gauge, v, stint[4]);
        }
      } else if (lb.kind === 'target') {
        const tg = clip.target;
        const alive = t < tg.kill_sec;
        p = scene.project([tg.x, tg.y + 3, tg.z]);
        lb.el.classList.toggle('is-down', !alive);
        let rng = null;
        for (const [rt, m] of tg.range) if (rt <= t) rng = m;
        lb.rng.textContent = !alive ? copy.destroyed : rng == null ? '' : `${copy.range} ${String(Math.round(rng)).padStart(3, '0')} M`;
        if (lb.gauge) {
          let left = null;
          for (const [ht, v] of tg.hull.left) if (ht <= t) left = v;
          showHull(lb.gauge, alive ? left : null, tg.hull.max);
        }
        lift = 0;
      } else {
        const st = clip.structs[lb.si];
        p = st.t0 <= t && (st.t1 == null || st.t1 > t) ? scene.project([st.x, st.y + 22, st.z]) : null;
      }
      const inView = p && p.x > -40 && p.x < width + 40 && p.y > 0 && p.y < height;
      if (!inView) { lb.el.style.opacity = 0; return; }
      lb.el.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y - lift).toFixed(1)}px) ${lb.kind === 'target' ? 'translate(calc(-100% - 26px), -50%)' : 'translate(10px, -100%)'}`;
      const w = lb.el.offsetWidth;
      const hh = lb.el.offsetHeight;
      const rect = lb.kind === 'target'
        ? { l: p.x - w - 26, r: p.x + 26, t: p.y - hh / 2, b: p.y + hh / 2 }
        : { l: p.x + 10, r: p.x + 10 + w, t: p.y - lift - hh, b: p.y - lift };
      const clash = lb.order > 1 && placed.some((q) => boxesHit(rect, q));
      lb.el.style.opacity = clash ? 0 : 1;
      if (!clash) placed.push(rect);
    });

    // Kill rings.
    bursts.forEach((b) => {
      const age = tau - path.line.tauAt(b.k.t);
      const on = t >= b.k.t && age >= 0 && age < BURST_SEC;
      const p = on ? scene.project([b.k.x, b.k.y + 2, b.k.z]) : null;
      if (!p) { b.el.style.opacity = 0; return; }
      const k = age / BURST_SEC;
      b.el.style.opacity = 1 - k;
      b.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${(0.3 + k * 1.5).toFixed(3)})`;
    });

    // Radar.
    const idx = Math.floor(path.tracks.idx(t));
    clip.players.forEach((p, pi) => {
      const pos = path.tracks.pos(pi, t);
      radarDots[pi].style.display = pos ? '' : 'none';
      if (pos) { const [x, y] = radarApi.at(pos[0], pos[2]); radarDots[pi].setAttribute('cx', x.toFixed(1)); radarDots[pi].setAttribute('cy', y.toFixed(1)); }
    });
    radarApi.trail.setAttribute('points', radarApi.pts.slice(0, idx + 1).filter(Boolean).join(' '));
    if (radarApi.tgDot) radarApi.tgDot.classList.toggle('is-down', t >= clip.target.kill_sec);
  }

  /* ---------- Playback ---------- */
  function setState(name) { el.dataset.state = name; }
  function setPlaying(on) {
    playing = on;
    playBtn.setAttribute('aria-label', on ? copy.pause : copy.play);
    playBtn.classList.toggle('is-paused', !on);
    if (on && !raf) { last = 0; raf = requestAnimationFrame(loop); }
  }
  function loop(now) {
    raf = 0;
    if (gone) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (playing) {
      tau += dt;
      if (tau >= path.line.dur + END_HOLD_SEC) { tau = path.line.dur; finish(); }
    }
    frame();
    if (playing) raf = requestAnimationFrame(loop);
  }
  function seek(x, keepGoing) {
    tau = Math.max(0, Math.min(path.line.dur, x));
    if (ended) { ended = false; endEl.hidden = true; setState('playing'); }
    if (keepGoing) setPlaying(true); else frame();
  }
  function finish() {
    ended = true;
    setPlaying(false);
    setState(REDUCED ? 'still' : 'ended');
    endEl.hidden = false;
    const kids = [...endEl.querySelectorAll('.wr-gc-end-body > *')];
    const mark = endEl.querySelector('.wr-stamp');
    if (REDUCED) return;
    kids.forEach((n) => { if (n !== mark) n.style.opacity = 0; });
    if (mark) live.add(stamp(mark, 120, endEl));
    live.add(animate(kids.filter((n) => n !== mark), { opacity: [0, 1], y: [10, 0], duration: T.snap, delay: stagger(110, { start: 420 }), ease: 'outExpo' }));
  }

  function buildEnd() {
    const r = clip.result;
    const tk = tokens();
    const words = copy.end[clip.kind];
    // Which wording: what the recording shows and nothing past it. A result is only named when the host confirmed it.
    // A streak whose every ship fell inside the player's own base is a defence, and is worded as one.
    const home = clip.kind === 'streak' && r.kills > 0 && r.in_own_base === r.kills;
    const away = clip.kind === 'streak' && r.kills > 0 && r.in_enemy_base === r.kills;
    const quick = clip.kind === 'fast_kill';
    const key = clip.kind === 'denied_build' ? (r.never_built ? 'never' : 'late')
      : quick ? (r.full_to_dead_sec <= r.tick_sec + 1e-9 ? 'tick' : 'any')
      : home ? (r.as_commander ? 'homeCmd' : 'home') : r.as_commander ? 'cmd' : !r.confirmed ? 'open' : r.won ? 'won' : 'lost';
    // The ship itself, when it was taken from an enemy or carries another faction's weapon.
    const lo = clip.loadout;
    const odd = oddGun();
    const rideFact = !lo ? null : lo.taken && odd ? copy.end.any.takenOdd : lo.taken ? copy.end.any.taken : odd ? copy.end.any.odd : null;
    const facts = [...(words.facts[key] || []), ...(away ? words.facts.away || [] : []),
      ...(quick ? words.facts.blow : []), ...(rideFact ? [rideFact] : []), ...(quick && r.scan ? words.facts.scan : []),
      ...(r.confirmed ? words.facts.result : []), ...(r.own_deaths === 0 ? words.facts.clean || [] : [])]
      .map((tpl) => tell(tpl, tk));
    const notes = [clip.target ? copy.fixNote : null, clip.target && clip.target.hull ? copy.hullNote : null, home || away ? copy.baseNote : null,
      lo ? copy.loadNote : null, lo && lo.taken ? copy.takenNote : null]
      .filter(Boolean).map((tpl) => say(tpl, tk));
    const replay3d = new URL(`_map-analysis/render/replay.html?match=${encodeURIComponent(clip.game)}&t=${Math.floor(clip.t0)}&focus=${encodeURIComponent(clip.players[clip.focus].name)}`, ctx.href.site()).href;
    endEl.replaceChildren(h('div', { class: 'wr-gc-end-body' },
      h('p', { class: 'wr-stamp', text: say((home && words.stamp.home) || words.stamp[key] || words.stamp.any, tk) }),
      h('p', { class: 'wr-quip', text: say(words.line[key], tk) }),
      h('ul', { class: 'wr-gc-facts' }, facts.map((text) => h('li', { text }))),
      h('div', { class: 'wr-cta' },
        h('button', { class: 'wr-btn', type: 'button', text: copy.again, onclick: stop(() => seek(0, true)) }),
        h('a', { class: 'wr-btn wr-btn--line', href: replay3d, text: copy.full }),
        h('a', { class: 'wr-link', href: ctx.href.match(clip.game), text: copy.match })),
      smallPrint({ what: say(copy.what, tk), note: notes.length ? notes.join(' ') : null })));
  }

  /* ---------- Loading ---------- */
  async function load() {
    const [data, mod] = await Promise.all([
      fetch(window.vsrData(`processed/wrapped/${ctx.year}/replays/${o.clip}.json`)).then((res) => { if (!res.ok) throw new Error(`clip ${res.status}`); return res.json(); }),
      import('./replay-scene.js'),
    ]);
    if (gone) return;
    clip = data;
    path = cameraPath(clip);
    const sig = inkOf(`--${o.sig}`);
    const base = inkOf('--k0');
    scene = mod.replayScene(canvas, clip, path, {
      modelUrl: (stem) => window.vsrData(`models/geometry/${stem}.glb`),
      // A model that arrives while nothing is moving (paused, ended, reduced motion) still gets drawn.
      onModel: () => { if (!playing && !gone && radarApi) frame(); },
      inks: { base, grid: mixInk(base, inkOf('--dust'), 0.36), gridHi: mixInk(base, inkOf('--dust'), 0.68),
        focus: sig, ally: inkOf('--teal'), enemy: inkOf('--amber'), target: inkOf('--hadean') },
    });
    buildLabels();
    radarApi = buildRadar();
    const fp = clip.players[clip.focus];
    radarApi.pts = fp.x.map((x, i) => (x == null ? null : radarApi.at(x / 10, fp.z[i] / 10).map((v) => v.toFixed(1)).join(',')));
    buildLegend();
    buildLoad();
    buildBar();
    buildEnd();
    wire();
    await Promise.race([scene.ships, new Promise((res) => setTimeout(res, 2500))]);
    if (gone) return;
    if (REDUCED) {
      // No motion: the moment itself as a still, with the result beside it.
      const key = clip.beats[clip.beats.length - 1].t;
      tau = path.line.tauAt(key - 0.4);
      setState('still');
      frame();
      finish();
      return;
    }
    setState('playing');
    const pen = { k: 0 };
    scene.setPlot(0);
    frame();
    live.add(animate(pen, { k: 1, duration: PLOT_MS, ease: 'inOutSine', onUpdate: () => { scene.setPlot(pen.k); if (!playing) frame(); },
      onComplete: () => { scene.setPlot(1); setPlaying(true); } }));
  }

  function wire() {
    playBtn.addEventListener('click', stop(() => {
      if (ended) { seek(0, true); return; }
      setPlaying(!playing);
      if (!playing) frame();
    }));
    const toTau = (ev) => {
      const r = bar.getBoundingClientRect();
      return ((ev.clientX - r.left) / r.width) * path.line.dur;
    };
    let drag = false;
    bar.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); drag = true; bar.setPointerCapture(ev.pointerId); setPlaying(false); seek(toTau(ev), false); });
    bar.addEventListener('pointermove', (ev) => { if (drag) seek(toTau(ev), false); });
    const drop = () => { drag = false; };
    bar.addEventListener('pointerup', drop);
    bar.addEventListener('pointercancel', drop);
    bar.addEventListener('click', (ev) => ev.stopPropagation());
    bar.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      ev.stopPropagation();
      setPlaying(false);
      seek(tau + (ev.key === 'ArrowRight' ? 1 : -1), false);
    });
  }

  return {
    el,
    enter() {
      load().catch((err) => {
        console.error('[wrapped] gun camera failed', err);
        setState('failed');
        speedEl.textContent = copy.failed;
      });
      if (REDUCED) return;
      live.add(animate([...head.children], { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: stagger(90), ease: 'outExpo' }));
    },
    exit() {
      gone = true;
      playing = false;
      cancelAnimationFrame(raf);
      live.stop();
      if (scene) scene.dispose();
    },
    resize() { if (scene) { scene.resize(); frame(); } },
  };
}
