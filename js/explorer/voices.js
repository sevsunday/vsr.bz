/* Unit voices: the ODF's "AI Unit Message" lines (ODF guide, CraftClass,
 * lines 2319-2398) and a producer's FactoryClass messages (guide
 * 4113-4123), played as radio calls.
 *
 * - Select lines (select*Msg) say what a unit is doing when it is
 *   selected; any missing one falls back to selectOtherMsg ("Fallback for
 *   other Select* messages").
 * - Order lines (goMsg, attackMsg, ...) answer an order; a missing one
 *   falls back to otherMsg ("Default fallback for the rest"), and
 *   followMeMsg to followMsg ("Default is followMsg"). Stop reads stopMsg
 *   (set only on fvscav; not in the guide), else holdMsg.
 * - Event lines (deployedMsg, packedMsg, killedMsg, diedMsg) and the
 *   FactoryClass lines (reloadMsg "ordered to Build", rescueMsg "finished
 *   Building") have no fallback.
 *
 * Only the player's team speaks. The clips are the English ones in
 * data/audio (bz2r_loc/bz2r_en, see scripts/build_explorer_hud_assets.py).
 * Renderer choices: they play 2D on the master volume like a radio call;
 * one radio at a time, so a new line cuts off the one still playing; the
 * same clip again within REPEAT_SEC is dropped.
 */

const REPEAT_SEC = 0.3;

const SELECT_FALLBACK = 'selectOtherMsg';
const ORDER_LINES = new Set([
  'gomsg', 'goobjectmsg', 'followmsg', 'followmemsg', 'attackmsg', 'holdmsg', 'stopmsg',
  'user1msg', 'user2msg', 'repairmsg', 'reloadmsg', 'rescuemsg', 'recyclemsg',
]);

/** The wav stem a section gives `key` (case-insensitive): null when the
 * key is absent (a fallback applies), '' when it is set empty (silent: VSR
 * clears inherited lines this way, e.g. ivtank_vsr user1Msg ""). */
function clipOf(section, key) {
  if (!section) return null;
  const want = key.toLowerCase();
  const k = Object.keys(section).find((n) => n.toLowerCase() === want);
  if (!k) return null;
  const v = String(section[k]).trim().replace(/"/g, '');
  if (!v || /^null$/i.test(v)) return '';
  return v.toLowerCase().replace(/\.wav$/, '');
}

/**
 * `audio` is the page's odf-audio instance; `team()` the player's team.
 * say(unit, key) plays a CraftClass line (a building without CraftClass
 * reads its FactoryClass); sayFactory(unit, key) a FactoryClass line.
 */
export function createVoices({ audio, team }) {
  let radio = null;
  let lastStem = '';
  let lastAt = -Infinity;

  function play(stem) {
    if (!stem || !audio) return false;
    const now = performance.now() / 1000;
    if (stem === lastStem && now - lastAt < REPEAT_SEC) return false;
    lastStem = stem;
    lastAt = now;
    if (radio) radio.stop();
    radio = audio.play(stem, { loop: false });
    return true;
  }

  function mine(u) {
    return !!(u && u.data && u.team === team());
  }

  /** The stem for a CraftClass `key` on `u`, with the guide's fallbacks
   * (taken only when the key is absent), or '' for silence. */
  function lineOf(u, key) {
    const sec = u.data.CraftClass || u.data.FactoryClass || null;
    let stem = clipOf(sec, key);
    const k = key.toLowerCase();
    if (stem == null && k.startsWith('select')) stem = clipOf(sec, SELECT_FALLBACK);
    if (stem == null && k === 'followmemsg') stem = clipOf(sec, 'followMsg');
    // Stop: stopMsg where an ODF has one (fvscav; not in the guide), else
    // holdMsg ("ordered to Hold").
    if (stem == null && k === 'stopmsg') stem = clipOf(sec, 'holdMsg');
    if (stem == null && ORDER_LINES.has(k)) stem = clipOf(sec, 'otherMsg');
    return stem || '';
  }

  return {
    /** A unit's own line (select, order or event); true if one played. */
    say(u, key) {
      if (!mine(u)) return false;
      return play(lineOf(u, key));
    },
    /** A producer's FactoryClass line (reloadMsg, rescueMsg). */
    sayFactory(u, key) {
      if (!mine(u)) return false;
      return play(clipOf(u.data.FactoryClass, key) || '');
    },
    lineOf,
  };
}
