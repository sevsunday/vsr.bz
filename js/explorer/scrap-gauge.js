/* Scrap gauge: the game's vertical scrap bar (bzgame_scrap.cfg: anchored
 * LEFT / BOTTOM at Pos(5, -115), width 22), banded from the bottom by
 * extractor upgrades (red), extractors (yellow) and the recycler (green),
 * 20 scrap a tick, with the count beside it. The banding and fill follow
 * the replay viewer's paintMeter (_map-analysis/render/js/replay-hud.js),
 * copied here so the Explorer keeps its own module.
 */

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

export function createScrapGauge(root) {
  const box = el('div', 'vt-xp-scrap-gauge');
  box.hidden = true;
  box.setAttribute('role', 'meter');
  box.setAttribute('aria-label', 'Scrap');
  const track = el('div', 'vt-xp-scrap-track');
  const bands = el('div', 'vt-xp-scrap-bands');
  const ticks = el('div', 'vt-xp-scrap-ticks');
  const fill = el('div', 'vt-xp-scrap-fill');
  track.append(bands, ticks, fill);
  const num = el('div', 'vt-xp-scrap-num');
  box.append(track, num);
  root.append(box);
  let last = '';

  /** `sample` = { scrap, maxScrap, pools, upgrades, recAlive } or null. */
  function update(sample) {
    if (!sample) {
      box.hidden = true;
      last = '';
      return;
    }
    const key = [Math.round(sample.scrap), sample.maxScrap, sample.pools, sample.upgrades, sample.recAlive].join('|');
    box.hidden = false;
    if (key === last) return;
    last = key;
    const red = 20 * sample.upgrades;
    const yellow = 20 * Math.max(0, sample.pools - sample.upgrades);
    const green = sample.recAlive ? 40 : 0;
    const painted = Math.max(1, red + yellow + green);
    const pct = (v) => `${(100 * v / painted).toFixed(2)}%`;
    box.style.setProperty('--scrap-red', pct(red));
    box.style.setProperty('--scrap-yellow', pct(yellow));
    box.style.setProperty('--scrap-green', pct(green));
    box.style.setProperty('--scrap-tick', pct(20));
    const frac = sample.maxScrap > 0 ? Math.max(0, Math.min(1, sample.scrap / sample.maxScrap)) : 0;
    box.style.setProperty('--scrap-fill', `${(100 * frac).toFixed(2)}%`);
    num.textContent = String(Math.floor(sample.scrap));
    box.setAttribute('aria-valuenow', String(Math.floor(sample.scrap)));
    box.setAttribute('aria-valuemax', String(sample.maxScrap));
    box.title = `Scrap ${Math.floor(sample.scrap)} / ${sample.maxScrap}`;
  }

  return { el: box, update };
}
