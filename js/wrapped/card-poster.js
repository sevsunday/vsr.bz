/* Service record: the whole year on one sheet, drawn on a 2D canvas so it
 * can be saved as a PNG. The ship is the same line drawing the ride card
 * uses, plotted once off screen and copied onto the sheet. */
import { animate, steps, h, fmt, tracker, REDUCED, T } from './kit.js';
import { factionName } from './copy.js';
import { factionLogo } from './marks.js';
import { propStem } from './prop.js';

const W = 1080;
const H = 1350;
const ink = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function fitText(c, text, font, max, size) {
  let px = size;
  do { c.font = font(px); px -= 4; } while (c.measureText(text).width > max && px > 24);
  return px + 4;
}

function sheet(cv, ctx, shipImg) {
  const { player: P, year, subject } = ctx;
  const A = P.activity;
  const R = P.record || { w: 0, l: 0 };
  const c = cv.getContext('2d');
  const K = { k0: ink('--k0'), k2: ink('--k2'), k3: ink('--k3'), dim: ink('--dim'), dust: ink('--dust'), bone: ink('--bone'), sig: ink(`--${ctx.facSig}`), red: ink('--hadean') };
  const mono = (px, wt = 500) => `${wt} ${px}px "Martian Mono", ui-monospace, monospace`;
  const poster = (px) => `900 ${px}px "Big Shoulders", Impact, sans-serif`;
  const stencil = (px) => `900 ${px}px "Big Shoulders Stencil", "Big Shoulders", Impact, sans-serif`;
  const condensed = (on) => { if ('fontStretch' in c) c.fontStretch = on ? 'condensed' : 'normal'; };
  const spaced = (em) => { if ('letterSpacing' in c) c.letterSpacing = em; };
  const label = (text, x, y, px = 19, col = K.dust, align = 'left') => {
    condensed(true); spaced('0.18em'); c.font = mono(px, 600); c.fillStyle = col; c.textAlign = align;
    c.fillText(text.toUpperCase(), x, y); spaced('0px'); condensed(false); c.textAlign = 'left';
  };
  const M = 54;

  c.fillStyle = K.k0;
  c.fillRect(0, 0, W, H);

  // Frame and corner marks.
  c.strokeStyle = K.k3; c.lineWidth = 2;
  c.strokeRect(M / 2, M / 2, W - M, H - M);
  c.strokeStyle = K.dim; c.lineWidth = 1.5;
  for (const [x, y] of [[M / 2, M / 2], [W - M / 2, M / 2], [M / 2, H - M / 2], [W - M / 2, H - M / 2]]) {
    c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.moveTo(x - 17, y); c.lineTo(x + 17, y); c.moveTo(x, y - 17); c.lineTo(x, y + 17); c.stroke();
  }

  label(`VSR // ${year} DEBRIEF`, M, 96, 20, K.bone);
  label(ctx.data.final ? 'SERVICE RECORD' : `SERVICE RECORD · ON FILE THROUGH ${fmt.day(ctx.data.corpus_latest)}`, W - M, 96, 20, K.dust, 'right');
  c.fillStyle = K.sig; c.fillRect(M, 116, W - M * 2, 5);

  // Name.
  const nm = subject.name.toUpperCase();
  const npx = fitText(c, nm, poster, W - M * 2, 230);
  c.font = poster(npx); c.fillStyle = K.bone; c.textBaseline = 'alphabetic';
  const nameY = 150 + npx * 0.78;
  c.fillText(nm, M - 4, nameY);

  // Role line with the faction mark.
  const roleY = nameY + 58;
  const logo = factionLogo(ctx.fac);
  const lk = 40 / logo.h;
  c.save(); c.translate(M, roleY - 32); c.scale(lk, lk); c.fillStyle = K.sig;
  c.fill(logo.path, 'evenodd');
  c.restore();
  const cmdMore = P.roles.commanded > P.roles.thugged;
  label(`${cmdMore ? 'Commander' : 'Thug'} · ${factionName(ctx.fac)} · ${fmt.day(A.first)} to ${fmt.day(A.last)}`, M + Math.round(logo.w * lk) + 14, roleY - 4, 21, K.dust);

  // Verdict: the label on one line, as large as it fits.
  const t = P.title || {};
  const vy = roleY + 70;
  c.fillStyle = K.sig; c.fillRect(M, vy - 26, 186, 34);
  label('The verdict', M + 12, vy - 2, 18, K.k0);
  const title = (t.label || 'The Player').toUpperCase();
  const tpx = fitText(c, title, stencil, W - M * 2, 150);
  c.font = stencil(tpx); c.fillStyle = K.sig;
  const titleY = vy + 26 + tpx * 0.8;
  c.fillText(title, M - 3, titleY);

  // Ship on the right, the labels beside it.
  const bandY = titleY + 26;
  const gy = 912;
  if (shipImg) {
    const bw = 600;
    const bh = (shipImg.height / shipImg.width) * bw;
    c.drawImage(shipImg, W - M - bw + 26, Math.min(bandY - 6, gy - 34 - bh), bw, bh);
  }
  const ride = P.ships && P.ships.ride;
  label(ride ? `Most driven: ${ride.label} · ${fmt.hms(ride.sec)}` : 'No ship on file', W - M, gy - 30, 16, K.dim, 'right');
  const pair = (lb, v, y, col) => {
    label(lb, M, y, 16, K.dim);
    const text = String(v).toUpperCase();
    const px = fitText(c, text, poster, 400, 46);
    c.font = poster(px); c.fillStyle = col; c.fillText(text, M, y + 44);
  };
  const hl = ctx.headline || {};
  const rt = P.ratings || {};
  const vt = rt.vsr_t;
  const vc = rt.vsr_c;
  let py = bandY + 30;
  if (t.place) { label(`${fmt.ord(t.place)} of ${t.pool} on that board`, M, py, 17, K.dust); py += 48; }
  const step2 = Math.min(86, (gy - 40 - py) / 3 + 10);
  pair('Best label', hl.best || 'None on file', py, K.bone);
  pair('Worst label', hl.worst || 'None on file', py + step2, K.bone);
  // VSR-T is a band and a place, never a number.
  if (vt && vt.band) pair('VSR-T band', vt.band, py + step2 * 2, K.sig);
  else if (vc && vc.eligible) pair('VSR-C ladder', `${fmt.ord(vc.place)} of ${vc.ladder}`, py + step2 * 2, K.sig);

  // Numbers.
  const cells = [
    ['Games', fmt.int(A.games)], ['Hours', fmt.int(A.hours)], ['Record', `${R.w}–${R.l}`],
    ['Commanded', fmt.int(P.roles.commanded)], ['Thugged', fmt.int(P.roles.thugged)], ['Game nights', fmt.int(A.nights)],
  ];
  const gx = M; const cw = (W - M * 2) / 3; const ch = 132;
  c.strokeStyle = K.k3; c.lineWidth = 2;
  cells.forEach(([lb, v], i) => {
    const x = gx + (i % 3) * cw;
    const y = gy + Math.floor(i / 3) * ch;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + cw - 18, y); c.stroke();
    label(lb, x, y + 30, 17, K.dust);
    c.font = stencil(86); c.fillStyle = K.bone; c.fillText(v, x - 2, y + 112);
  });

  // The year on a punch tape, one column a week.
  const ty = gy + ch * 2 + 14;
  const th = 62;
  const start = Date.UTC(year, 0, 1);
  const cols = 53;
  const counts = new Array(cols).fill(0);
  for (const [night, n] of Object.entries(A.by_night || {})) {
    const d = Math.round((Date.parse(night + 'T00:00:00Z') - start) / 864e5);
    if (d >= 0 && d < cols * 7) counts[Math.floor(d / 7)] += n;
  }
  const tracks = 4;
  const per = Math.max(1, Math.ceil(Math.max(...counts) / tracks));
  c.fillStyle = K.bone;
  c.beginPath(); c.moveTo(M, ty); c.lineTo(W - M - 12, ty); c.lineTo(W - M, ty + th / 2); c.lineTo(W - M - 12, ty + th); c.lineTo(M, ty + th); c.lineTo(M + 10, ty + th / 2); c.closePath(); c.fill();
  const step = (W - M * 2 - 40) / cols;
  c.fillStyle = K.k0;
  for (let i = 0; i < cols; i++) {
    const x = M + 22 + step * (i + 0.5);
    const holes = counts[i] ? Math.min(tracks, Math.ceil(counts[i] / per)) : 0;
    for (let k = 0; k < holes; k++) { c.beginPath(); c.arc(x, ty + th - 12 - k * 12.5, 4.4, 0, Math.PI * 2); c.fill(); }
  }

  // Stamp.
  // FINAL once the builder has closed the year; until then only the date the file runs to.
  const final = !!ctx.data.final;
  if (final) {
    c.save();
    c.translate(W - M - 150, 236); c.rotate(-0.12);
    c.strokeStyle = K.red; c.fillStyle = K.red; c.lineWidth = 6;
    c.strokeRect(-105, -44, 210, 88);
    c.font = stencil(50); c.textAlign = 'center'; spaced('0.06em');
    c.fillText('FINAL', 0, 8);
    spaced('0px');
    label(`Records closed ${year}`, 0, 32, 13, K.red, 'center');
    c.restore();
  }

  label(ctx.href.share().replace(/^https?:\/\//, ''), M, H - 68, 17, K.dust);
  label('Recorded with VTrider’s statsgate. Includes games by F9bomber.', M, H - 44, 12, K.dim);
}

export function posterCard(ctx) {
  const live = tracker();
  const cv = h('canvas', { class: 'wr-poster-sheet', width: W, height: H, role: 'img',
    'aria-label': `${ctx.subject.name}: service record for ${ctx.year}` });
  const hidden = h('canvas', { class: 'wr-poster-src', 'aria-hidden': 'true' });
  const said = h('p', { class: 'wr-note wr-poster-said', 'aria-live': 'polite' });

  const save = h('button', { class: 'wr-btn', type: 'button', text: 'Save as PNG', onclick: (ev) => {
    ev.stopPropagation();
    cv.toBlob((blob) => {
      if (!blob) { said.textContent = 'Could not save here. Take a screenshot instead.'; return; }
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: `vsr-wrapped-${ctx.year}-${ctx.subject.page}.png` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      said.textContent = 'Saved.';
    }, 'image/png');
  } });
  const copy = h('button', { class: 'wr-btn wr-btn--line', type: 'button', text: 'Copy the link', onclick: (ev) => {
    ev.stopPropagation();
    const url = ctx.href.share();
    const done = () => { said.textContent = `Copied ${url.replace(/^https?:\/\//, '')}`; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, () => { said.textContent = url; });
    else said.textContent = url;
  } });
  const more = ctx.onYearPage
    ? (ctx.hasCommunity ? h('button', { class: 'wr-btn wr-btn--line', type: 'button', text: 'The whole community', onclick: (ev) => { ev.stopPropagation(); ctx.goCommunity(); } }) : null)
    : h('a', { class: 'wr-btn wr-btn--line', href: ctx.href.year(), text: ctx.mine ? `The whole ${ctx.year}` : 'See yours' });

  const head = h('header', { class: 'wr-pc-head' },
    h('p', { class: 'wr-tag' }, h('b', { text: 'For the wall' }), h('span', { text: `${ctx.subject.name} · ${ctx.year}` })),
    h('h2', { class: 'wr-label', data: { len: 'l' }, text: 'Service Record' }),
    h('p', { class: 'wr-quip', text: 'The whole year on one sheet. Frame it or burn it.' }),
    h('div', { class: 'wr-cta' }, save, copy, more),
    said,
    h('p', { class: 'wr-note', text: `Anyone can open this file at ${ctx.href.share().replace(/^https?:\/\//, '')}` }));
  const el = h('section', { class: 'wr-card wr-pc wr-poster' }, head, h('div', { class: 'wr-poster-wrap' }, cv), hidden);

  let gone = false;
  async function drawShip() {
    const ride = ctx.player.ships && ctx.player.ships.ride;
    const stem = ride ? (ctx.data.ship_models || {})[ride.key] : propStem('pilot', ctx.fac);
    if (!stem) return null;
    const { shipPlate } = await import('./ship-plate.js');
    const plate = await shipPlate(hidden, window.vsrData(`models/geometry/${stem}.glb`), {
      inks: { base: ink('--k0'), line: ink('--bone'), hatch: ink(`--${ctx.facSig}`), dim: ink('--dim') }, fit: 0.66,
    });
    plate.resize(); plate.setPlot(1); plate.setFill(true); plate.draw();
    // Copy the frame out before the GL buffer is cleared.
    const copyCv = document.createElement('canvas');
    copyCv.width = hidden.width; copyCv.height = hidden.height;
    copyCv.getContext('2d').drawImage(hidden, 0, 0);
    plate.dispose();
    return copyCv;
  }

  if (!REDUCED) { cv.style.clipPath = 'inset(0 0 100% 0)'; [...head.children].forEach((n) => { n.style.opacity = 0; }); }
  sheet(cv, ctx, null);

  return {
    el,
    enter() {
      drawShip().then((img) => { if (!gone && img) sheet(cv, ctx, img); }).catch((err) => console.error('[wrapped] poster ship failed', err));
      if (REDUCED) return;
      // The sheet feeds out of the printer a strip at a time.
      live.add(animate(cv, { clipPath: ['inset(0 0 100% 0)', 'inset(0 0 0% 0)'], duration: 1100, delay: 200, ease: steps(18) }));
      live.add(animate([...head.children], { opacity: [0, 1], x: [-14, 0], duration: T.snap, delay: (el2, i) => 300 + i * 90, ease: 'outExpo' }));
    },
    exit() { gone = true; live.stop(); },
  };
}
