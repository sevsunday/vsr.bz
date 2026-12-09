/* Game Explorer: the game's console cheats. Pure, so node gates can load it.
 *
 * The game opens its console on Ctrl+` and runs `game.cheat <word>`
 * (rdata "game.cheat", handler 0x4989A2). The word is hashed and
 * dispatched at 0x4970AA; each profile cheat is a byte the handler XORs
 * with 1, so typing the same word again turns it back off (bzfree:
 * profile +0x4B9 at 0x49705C), and the toggle plays the word's on / off
 * voice clip (bzfree1 / bzfree0, bztnt, bzbody, bzradar; .rdata table).
 *
 *   bzfree   everything costs no scrap        (GetProfileCheatScrap)
 *   bzbody   the player takes no hull damage  (GetProfileCheatArmor)
 *   bztnt    the player's ammo never runs out (GetProfileCheatAmmo)
 *   bzradar  every enemy on both radars       (GetProfileCheatRadar)
 *   bzwinner the mission is won (dispatcher hash 0x8F4DC43F)
 *   bzall    the four toggles together. No dispatcher hash matched this
 *            word, so its rule (all on unless all four are on, then all
 *            off) is the Explorer's.
 */

export const CHEATS = ['free', 'body', 'tnt', 'radar'];
export const CHEAT_TAGS = { free: 'FREE', body: 'BODY', tnt: 'TNT', radar: 'RADAR' };
const CHEAT_SOUND = { free: 'bzfree', body: 'bzbody', tnt: 'bztnt', radar: 'bzradar' };

/** Parse one console line. `game.cheat bz<word>` with a single space;
 * returns { word } or null. */
export function parseCheat(line) {
  const m = /^game\.cheat bz([a-z]+)$/.exec(String(line || '').trim().toLowerCase());
  return m ? { word: m[1] } : null;
}

/** Cheat state. `run(line)` returns { ok, text, sounds[], won? }. */
export function createCheats() {
  const on = { free: false, body: false, tnt: false, radar: false };

  function toggle(name, value) {
    on[name] = value == null ? !on[name] : !!value;
    return CHEAT_SOUND[name] + (on[name] ? '1' : '0');
  }

  function run(line) {
    const cmd = parseCheat(line);
    if (!cmd) return { ok: false, text: `Unknown command: ${String(line || '').trim()}`, sounds: [] };
    const w = cmd.word;
    if (CHEATS.includes(w)) {
      const sound = toggle(w);
      return { ok: true, text: `bz${w} ${on[w] ? 'on' : 'off'}`, sounds: [sound] };
    }
    if (w === 'all') {
      const value = !CHEATS.every((c) => on[c]);
      const sounds = CHEATS.map((c) => toggle(c, value));
      // One clip for the batch (the first cheat's), not four at once.
      return { ok: true, text: `bzall ${value ? 'on' : 'off'}`, sounds: sounds.slice(0, 1) };
    }
    if (w === 'winner') return { ok: true, text: 'bzwinner', sounds: [], won: true };
    return { ok: false, text: `Unknown cheat: bz${w}`, sounds: [] };
  }

  return {
    run,
    get state() { return { ...on }; },
    is(name) { return !!on[name]; },
  };
}
