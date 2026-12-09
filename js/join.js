/**
 * Join page (join/index.html).
 *
 * WatchBot's Join Game button links to join/?args=<hex>, because Discord
 * buttons only take http(s) links. <hex> is the connect string that
 * BZ2API.buildSteamJoinUrl() hex-encodes, so this page needs no lobby lookup:
 * it checks the hex, shows the lobby name and hands
 * BZ2API.STEAM_JOIN_BASE + <hex> to Steam.
 *
 * Steam opens once on load (desktop only). The Open in Steam button repeats
 * it, since Chrome will not launch Steam a second time without a click, and
 * the copy box holds the command to paste into a browser.
 */
(function () {
  'use strict';

  // A long lobby name plus several mods stays far below this.
  const MAX_ARGS_LENGTH = 1000;
  const HEX_PATTERN = /^(?:[0-9a-f]{2})+$/;
  const PHONE_PATTERN = /Android|iPhone|iPad|iPod/i;

  function hexToString(hex) {
    let out = '';
    for (let i = 0; i < hex.length; i += 2) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    }
    return out;
  }

  /**
   * The connect string is N,<name length>,<name>,<mods length>,<mods>,<NAT>,0,
   * The name can hold commas, so the fixed fields are read from the right.
   * @returns {{name: string, mods: string[]}|null}
   */
  function parseConnectString(text) {
    if (!text.startsWith('N,') || !text.endsWith(',')) return null;
    const parts = text.slice(0, -1).split(',');
    if (parts.length < 7) return null;
    parts.pop(); // 0
    parts.pop(); // NAT address
    const mods = parts.pop();
    parts.pop(); // mods length
    return {
      name: parts.slice(2).join(','),
      mods: mods ? mods.split(';').filter((id) => id && id !== 'undefined') : [],
    };
  }

  /** @returns {{args: string, lobby: {name: string, mods: string[]}}|null} */
  function readArgs() {
    const raw = new URLSearchParams(window.location.search).get('args');
    if (!raw || raw.length > MAX_ARGS_LENGTH) return null;
    const args = raw.trim().toLowerCase();
    if (!HEX_PATTERN.test(args)) return null;
    const lobby = parseConnectString(hexToString(args));
    return lobby ? { args, lobby } : null;
  }

  function renderMods(container, mods) {
    if (!mods.length) return;
    const api = window.BZ2API;
    container.append(mods.length === 1 ? 'Mod: ' : 'Mods: ');
    mods.forEach((id, i) => {
      if (i) container.append(', ');
      const label = id === api.VSR_MOD_ID ? 'VSR' : id;
      const url = api.buildWorkshopUrl(id);
      if (!url) {
        container.append(label);
        return;
      }
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = label;
      container.append(link);
    });
  }

  function wireCopy(button, input, text) {
    const label = button.querySelector('span');
    const done = (word) => {
      label.textContent = word;
      setTimeout(() => { label.textContent = 'Copy'; }, 2000);
    };
    const selectField = () => {
      input.focus();
      input.select();
    };
    input.addEventListener('focus', () => input.select());
    button.addEventListener('click', () => {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(
          () => done('Copied'),
          () => { selectField(); done('Press Ctrl+C'); },
        );
      } else {
        selectField();
        done('Press Ctrl+C');
      }
    });
  }

  function init() {
    const parsed = readArgs();
    const api = window.BZ2API;
    if (!parsed || !api || !api.STEAM_JOIN_BASE) {
      document.getElementById('join-error').hidden = false;
      return;
    }

    const steamUrl = api.STEAM_JOIN_BASE + parsed.args;
    const name = parsed.lobby.name || 'BZ2 lobby';

    document.title = `Join ${name} — VSR`;
    document.getElementById('join-name').textContent = name;
    renderMods(document.getElementById('join-mods'), parsed.lobby.mods);
    document.getElementById('join-open').href = steamUrl;

    const command = document.getElementById('join-command');
    command.value = steamUrl;
    wireCopy(document.getElementById('join-copy'), command, steamUrl);

    document.getElementById('join-ready').hidden = false;

    if (PHONE_PATTERN.test(navigator.userAgent)) {
      document.getElementById('join-status').textContent =
        'Steam can only open BZ2 on a computer. Open this link on the PC where BZ2 is installed.';
      // Phones never try to open Steam, so there is nothing to retry.
      document.getElementById('join-retry-hint').hidden = true;
      return;
    }
    // Let the page paint first, so the fallback is on screen behind the browser's prompt.
    setTimeout(() => { window.location.href = steamUrl; }, 300);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
