/* Save card: the small button beside Sound and Music makes a PNG of the card
 * on screen and offers three things to do with it: copy it to the clipboard,
 * save it as a file, or both. A browser that cannot put a picture on the
 * clipboard gets no list: the button saves the file, as it always did.
 * html-to-image (vendor/html-to-image/) redraws the page's own DOM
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
const SKIP = ['is-next', 'is-prev', 'wr-sound', 'wr-hush', 'wr-menu', 'wr-savemenu'];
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

/* The three things a press can do. `copy` and `file` say which halves run. */
const CHOICES = [
  { id: 'copy', text: 'Copy to clipboard', copy: true, file: false, busy: 'Copying' },
  { id: 'save', text: 'Save photo', copy: false, file: true, busy: 'Saving' },
  { id: 'both', text: 'Save and copy', copy: true, file: true, busy: 'Saving' },
];
const canCopy = () => !!(navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== 'undefined');

/* The picture of the frame as a PNG blob. */
async function shoot(root, slot, address) {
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
  stampAddress(canvas, root, slot, address.replace(/^https?:\/\//, '').replace(/\/$/, ''));
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('the browser returned no picture');
  return blob;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.png`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* A browser only lets a page write to the clipboard as part of a press, and
 * the picture takes a second to draw. So the write starts at once, inside the
 * press, with a promise of the picture; Safari accepts nothing else. A browser
 * that wants the finished blob gets it once it is drawn. */
function toClipboard(picture) {
  let item;
  try {
    item = new ClipboardItem({ 'image/png': picture });
  } catch (err) {
    return picture.then((blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]));
  }
  return navigator.clipboard.write([item]);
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

  async function run(choice) {
    if (busy) return;
    busy = true;
    clearTimeout(timer);
    btn.textContent = choice.busy;
    const picture = shoot(root, btn.parentElement, opts.address());
    // Started here, inside the press. Its failure is its own: the file is still saved.
    const copied = choice.copy
      ? toClipboard(picture).then(() => true, (err) => { console.error('[wrapped] copy card failed', err); return false; })
      : null;
    try {
      const blob = await picture;
      // The clipboard first: a download can take the page's focus, and a page without focus may not write.
      const onClipboard = copied ? await copied : false;
      if (choice.file) download(blob, opts.name());
      if (choice.copy && choice.file) say(onClipboard ? 'Saved and copied' : 'Saved, not copied');
      else if (choice.copy) say(onClipboard ? 'Copied' : 'Could not copy');
      else say('Saved');
    } catch (err) {
      console.error('[wrapped] save card failed', err);
      say(choice.file ? 'Could not save' : 'Could not copy');
    } finally {
      busy = false;
    }
  }

  btn.hidden = false;
  if (!canCopy()) {
    btn.addEventListener('click', (ev) => { ev.stopPropagation(); run(CHOICES[1]); });
    return;
  }

  /* The list opens above the button and closes on a choice, Escape, or a press anywhere else. */
  const list = document.createElement('div');
  list.className = 'wr-savemenu';
  list.setAttribute('role', 'menu');
  list.setAttribute('aria-label', 'Save card');
  list.hidden = true;
  const items = CHOICES.map((choice) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'wr-savemenu-item';
    item.setAttribute('role', 'menuitem');
    item.textContent = choice.text;
    item.addEventListener('click', (ev) => { ev.stopPropagation(); close(false); run(choice); });
    list.append(item);
    return item;
  });
  btn.title = 'Copy or save this card as a picture';
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  btn.after(list);

  function close(refocus) {
    if (list.hidden) return;
    list.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus();
  }
  function open() {
    list.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    items[0].focus();
  }
  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (busy) return;
    if (list.hidden) open(); else close(true);
  });
  // Keys stay in the list while it is open: the arrows must not turn the card.
  list.addEventListener('keydown', (ev) => {
    const at = items.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(true); }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault(); ev.stopPropagation();
      items[(at + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    } else if (ev.key === 'Tab') close(false);
    else if (ev.key.startsWith('Arrow') || ev.key.startsWith('Page') || ev.key === 'Home' || ev.key === 'End' || ev.key === ' ') ev.stopPropagation();
  });
  // A press anywhere else only puts the list away: it must not also turn the card.
  let swallow = 0;
  document.addEventListener('pointerdown', (ev) => {
    if (list.hidden || list.contains(ev.target) || ev.target === btn) return;
    close(false);
    swallow = Date.now();
  }, true);
  document.addEventListener('click', (ev) => {
    const mine = swallow && Date.now() - swallow < 700;
    swallow = 0;
    if (mine) { ev.stopPropagation(); ev.preventDefault(); }
  }, true);
}
