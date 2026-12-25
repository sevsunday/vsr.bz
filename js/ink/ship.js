/* Ship line plate for site pages: the Wrapped schematic (js/wrapped/ship-plate.js)
 * drawn in the page's inks. mount(host) reads data-ink-ship="<odf or model stem>"
 * and data-sig (the hatch ink) from the host. three.js is loaded only when a
 * plate is first asked for; the page needs the "three" import map. */
let odfMap = null;
const live = new Map(); // host -> plate

const ink = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';

async function stemFor(key) {
  if (!odfMap) {
    odfMap = fetch(window.vsrData('models/odf_models.json')).then((r) => (r.ok ? r.json() : { odf: {} })).then((d) => d.odf || {}).catch(() => ({}));
  }
  const map = await odfMap;
  const k = String(key || '').toLowerCase().replace(/\.odf$/, '');
  return map[k] || map[k.replace(/_vsr$/, '')] || null;
}

export async function mount(host) {
  if (live.has(host) || host.dataset.inkShipState === 'loading') return;
  host.dataset.inkShipState = 'loading';
  try {
    const stem = host.dataset.inkModel || await stemFor(host.dataset.inkShip);
    if (!stem) { host.dataset.inkShipState = 'none'; host.hidden = true; return; }
    const { shipPlate } = await import('../wrapped/ship-plate.js');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.replaceChildren(canvas);
    const sig = host.dataset.sig || 'teal';
    const plate = await shipPlate(canvas, window.vsrData(`models/geometry/${stem}.glb`), {
      inks: { base: ink('--panel'), line: ink('--ink'), hatch: ink(`--${sig}`), dim: ink('--dim') },
      fit: Number(host.dataset.inkFit) || undefined,
    });
    if (!host.isConnected) { plate.dispose(); return; }
    const cap = document.createElement('p');
    cap.className = 'vt-ship-plate-cap';
    cap.textContent = `${host.dataset.inkName ? host.dataset.inkName + ' · ' : ''}${stem.toUpperCase()} · ${plate.triangles.toLocaleString()} triangles`;
    host.append(cap);
    plate.resize(); plate.setPlot(1); plate.setFill(true);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) plate.draw(); else plate.start();
    live.set(host, plate);
    host.dataset.inkShipState = 'ready';
    host.setAttribute('role', 'img');
    host.setAttribute('aria-label', `Line drawing of ${host.dataset.inkName || stem}`);
  } catch (e) {
    host.dataset.inkShipState = 'none';
    host.hidden = true;
  }
}

function sweep() {
  for (const [host, plate] of live) if (!host.isConnected) { plate.dispose(); live.delete(host); }
  for (const host of document.querySelectorAll('[data-ink-ship]:not([data-ink-ship-state]), [data-ink-model]:not([data-ink-ship-state])')) {
    if (host.offsetParent !== null) mount(host);
  }
}

/* Watch the page: any element that appears with data-ink-ship gets its plate. */
export function watch() {
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; sweep(); }); };
  new MutationObserver(later).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'data-ink-ship'] });
  window.addEventListener('resize', () => { for (const p of live.values()) p.resize(); });
  // A mode change re-inks every plate.
  document.addEventListener('kb:themechange', () => {
    for (const [host, plate] of live) { plate.dispose(); live.delete(host); host.removeAttribute('data-ink-ship-state'); host.replaceChildren(); }
    later();
  });
  later();
}
