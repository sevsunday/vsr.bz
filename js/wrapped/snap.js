/* Save card: the small button beside Sound and Music saves the card on screen
 * as a PNG. html-to-image (vendor/html-to-image/) redraws the page's own DOM
 * into a canvas, so the picture is the frame as it stands (top bar, card,
 * credit) without the buttons, and with the page's address where the buttons
 * were. The library loads on the first press, not with the page.
 *
 * Four things the capture needs, each found the hard way:
 *   - the page colour is passed in, or the picture has a clear background;
 *   - <noscript> is left out, or its text is drawn over the card;
 *   - a WebGL canvas must keep its drawing (ship-plate.js asks for
 *     preserveDrawingBuffer), or the ship models come out blank;
 *   - the library copies an <svg> whole without the styles its shapes get
 *     from css/wrapped.css, so those are written onto the shapes for the
 *     length of the capture (pinSvg), or every line comes out thick and black. */
const LIB = new URL('../../vendor/html-to-image/html-to-image.js', import.meta.url).href;
/* Left out of the picture: the turn buttons, the footer buttons, the sound note, the Contents panel. */
const SKIP = ['is-next', 'is-prev', 'wr-sound', 'wr-hush', 'wr-menu'];
/* The picture is twice the screen's size, held under about eight megapixels
 * (a 4K screen at 2x is past what a phone browser will draw). */
const MAX_PIXELS = 8.3e6;

let lib = null;
function load() {
  if (window.htmlToImage) return Promise.resolve(window.htmlToImage);
  if (!lib) {
    lib = new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = LIB;
      tag.onload = () => (window.htmlToImage ? resolve(window.htmlToImage) : reject(new Error('html-to-image did not load')));
      tag.onerror = () => reject(new Error('html-to-image did not load'));
      document.head.append(tag);
    }).catch((err) => { lib = null; throw err; });
  }
  return lib;
}

/* What an SVG shape takes from the stylesheet and the copy would lose. */
const SVG_PROPS = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'opacity', 'display', 'visibility',
  'vector-effect', 'paint-order', 'mix-blend-mode', 'transform', 'transform-origin', 'transform-box',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'text-transform'];
/* Write each shape's computed style onto it; the function returned puts every style attribute back. */
function pinSvg(root) {
  const shapes = [...root.querySelectorAll('svg *')];
  const read = shapes.map((el) => {
    const css = getComputedStyle(el);
    return SVG_PROPS.map((p) => css.getPropertyValue(p));
  });
  const before = shapes.map((el) => el.getAttribute('style'));
  shapes.forEach((el, i) => SVG_PROPS.forEach((p, j) => { if (read[i][j]) el.style.setProperty(p, read[i][j]); }));
  return () => shapes.forEach((el, i) => {
    if (before[i] == null) el.removeAttribute('style'); else el.setAttribute('style', before[i]);
  });
}

const keep = (node) => !(node.tagName === 'NOSCRIPT' || (node.classList && SKIP.some((c) => node.classList.contains(c))));

function paper(root) {
  for (const el of [root, document.body, document.documentElement]) {
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c;
  }
  return '#0b0c0a';
}

/* The address goes where the footer buttons sit, in the footer's own type. */
function stampAddress(canvas, root, slot, text) {
  if (!slot || !text) return;
  const box = root.getBoundingClientRect();
  const at = slot.getBoundingClientRect();
  if (!box.width || !at.width) return;
  const k = canvas.width / box.width;
  const css = getComputedStyle(slot);
  const size = parseFloat(css.fontSize) || 8;
  const c = canvas.getContext('2d');
  c.font = `${css.fontWeight} ${size * k}px ${css.fontFamily}`;
  if ('letterSpacing' in c) c.letterSpacing = `${size * k * 0.16}px`;
  c.fillStyle = getComputedStyle(root).getPropertyValue('--dust').trim() || '#9a9686';
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  c.fillText(text.toUpperCase(), (at.right - box.left) * k, (at.top + at.height / 2 - box.top) * k);
}

/* btn: the footer button. opts.name() is the file's name without ".png";
 * opts.address() is the address printed on the picture. */
export function wireSave(btn, root, opts) {
  if (!btn || !HTMLCanvasElement.prototype.toBlob) return;
  const idle = btn.textContent;
  let busy = false;
  let timer = 0;
  const say = (text) => {
    btn.textContent = text;
    clearTimeout(timer);
    timer = setTimeout(() => { btn.textContent = idle; }, 2400);
  };
  btn.hidden = false;
  btn.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    btn.textContent = 'Saving';
    try {
      const { toCanvas } = await load();
      const box = root.getBoundingClientRect();
      const pixelRatio = Math.max(1, Math.min(2, Math.sqrt(MAX_PIXELS / Math.max(1, box.width * box.height))));
      const unpin = pinSvg(root);
      let canvas;
      try {
        canvas = await toCanvas(root, { pixelRatio, backgroundColor: paper(root), filter: keep });
      } finally {
        unpin();
      }
      stampAddress(canvas, root, btn.parentElement, opts.address().replace(/^https?:\/\//, '').replace(/\/$/, ''));
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('the browser returned no picture');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${opts.name()}.png`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      say('Saved');
    } catch (err) {
      console.error('[wrapped] save card failed', err);
      say('Could not save');
    } finally {
      busy = false;
    }
  });
}
