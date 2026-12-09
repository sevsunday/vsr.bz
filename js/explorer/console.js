/* Game Explorer: the in-game console (Ctrl+`), its cheat tags and the
 * bzwinner modal. Cheat rules live in cheats.js.
 *
 * Ctrl+` is the game's console key. Enter runs the line, Esc or Ctrl+`
 * closes it, Up recalls the last line (renderer choice). While it is open
 * the pointer is released and keys go to the line, not the ship.
 */
import { createCheats, CHEATS, CHEAT_TAGS } from './cheats.js';

const LOG_LINES = 4;
const PRIZE_URL = 'https://youtu.be/dQw4w9WgXcQ';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/**
 * root: the stage element. opts: { onOpen(), play(stem), onChange(state) }.
 */
export function createConsole(root, opts) {
  const cheats = createCheats();
  let last = '';

  const box = el('div', 'vt-xp-console');
  box.hidden = true;
  const log = el('div', 'vt-xp-console-log');
  const form = el('form', 'vt-xp-console-line');
  const prompt = el('span', 'vt-xp-console-prompt', '>');
  const input = el('input', 'vt-xp-console-input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Console');
  form.append(prompt, input);
  box.append(log, form);
  root.append(box);

  const tags = el('div', 'vt-xp-cheats');
  tags.setAttribute('aria-label', 'Cheats on');
  root.append(tags);

  function paintTags() {
    tags.replaceChildren(...CHEATS.filter((c) => cheats.is(c)).map((c) => el('span', 'vt-xp-cheat', CHEAT_TAGS[c])));
    tags.hidden = !tags.childElementCount;
  }
  paintTags();

  function print(text, bad) {
    log.append(el('div', bad ? 'vt-xp-console-msg is-bad' : 'vt-xp-console-msg', text));
    while (log.childElementCount > LOG_LINES) log.firstChild.remove();
  }

  function open() {
    box.hidden = false;
    if (opts && opts.onOpen) opts.onOpen();
    input.value = '';
    setTimeout(() => input.focus(), 0);
  }

  function close() {
    box.hidden = true;
    input.blur();
  }

  function won() {
    const shade = el('div', 'vt-xp-win');
    const card = el('div', 'vt-xp-win-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    const title = el('h2', 'vt-xp-win-title', 'Congratulations, you won!');
    const link = el('a', 'vt-xp-win-prize', 'Redeem your prize');
    link.href = PRIZE_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const shut = el('button', 'vt-xp-win-close', 'Close');
    shut.type = 'button';
    const dismiss = () => shade.remove();
    shut.addEventListener('click', dismiss);
    shade.addEventListener('click', (e) => { if (e.target === shade) dismiss(); });
    card.append(title, link, shut);
    shade.append(card);
    root.append(shade);
    close();
    if (opts && opts.onOpen) opts.onOpen();
    link.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const line = input.value;
    input.value = '';
    if (!line.trim()) return;
    last = line;
    print('> ' + line.trim());
    const r = cheats.run(line);
    print(r.text, !r.ok);
    if (r.ok) {
      for (const s of r.sounds) if (opts && opts.play) opts.play(s);
      paintTags();
      if (opts && opts.onChange) opts.onChange(cheats.state);
      if (r.won) won();
    }
  });

  input.addEventListener('keydown', (e) => {
    // Keys typed here never reach the ship.
    e.stopPropagation();
    if (e.code === 'Escape' || (e.ctrlKey && e.code === 'Backquote')) {
      e.preventDefault();
      close();
    } else if (e.code === 'ArrowUp' && last) {
      e.preventDefault();
      input.value = last;
    }
  });

  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey && e.code === 'Backquote') || e.repeat) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (box.hidden) open();
    else close();
  }, true);

  return {
    open,
    close,
    get isOpen() { return !box.hidden; },
    is: (name) => cheats.is(name),
    get state() { return cheats.state; },
    run: (line) => {
      input.value = line;
      form.requestSubmit();
    },
  };
}
