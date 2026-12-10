/* The player's unit groups, F1-F10 (bzgame_group.cfg GroupPanel, bzgame_keys.cfg
 * control.group.toggleN / moveN).
 *
 * Rules:
 * - Ten groups of at most ten units each: the group button has ten health
 *   lights (bzgame_group.cfg Light1..Light10).
 * - A recycler vehicle goes to the first group (VSR strategy02.cpp:955,
 *   SetGroup(Recycler, 0)).
 * - Every other vehicle, turret or pilot on the player's team goes to its
 *   "best" group: the first non-full group of the same type, else the
 *   first empty group, else none (ScriptUtils.h SetBestGroup; VSR calls it
 *   for built, spawned and undeployed units, bz1helper.cpp:2021, 2552,
 *   undeployhelper.cpp:224). "Same type" is the same ODF.
 * - Buildings, empty or occupied hulls and the flown ship are in no group.
 *   A unit that becomes eligible again (the player leaves it) goes back
 *   through the best-group rule.
 *
 * Renderer choice: the SDK notes GetFirstEmptyGroup only looks at groups
 * 1-6 in TeamPlay; the Explorer has no teamplay, so all ten are used.
 *
 * Pure logic, no three.js: _investigation/check_explorer_groups.mjs
 * imports it directly.
 */

export const GROUP_COUNT = 10;
export const GROUP_SIZE = 10;

const GROUPED_ROLES = new Set(['vehicle', 'turret', 'pilot']);

/** A recycler vehicle: its ODF chain ends in recyclervehicle (the same
 * rule as catalog.js chainTerminal). */
function isRecyclerVehicle(u) {
  const chain = u && u.data && u.data.inheritanceChain;
  return Array.isArray(chain) && chain.length > 0
    && String(chain[chain.length - 1]).toLowerCase() === 'recyclervehicle';
}

/**
 * @param {object} opts
 * @param {() => number} opts.team   the player's team
 * @param {(u: object) => boolean} [opts.isRecycler]  recycler-vehicle test
 */
export function createGroups(opts = {}) {
  const team = opts.team || (() => 1);
  const isRecycler = opts.isRecycler || isRecyclerVehicle;
  const slots = Array.from({ length: GROUP_COUNT }, () => []);
  const groupOf = new Map();       // unit id -> group index, or -1 (seen, ungrouped)
  let selected = -1;
  let rev = 0;

  function eligible(u, player) {
    return !!u && u.alive && !u.removed && u.team === team() && u !== player
      && GROUPED_ROLES.has(u.role) && !u.empty && !u.occupied;
  }

  function place(u, n) {
    slots[n].push(u);
    groupOf.set(u.id, n);
    rev++;
  }

  function take(u) {
    const n = groupOf.get(u.id);
    groupOf.delete(u.id);
    if (n == null || n < 0) return;
    const i = slots[n].indexOf(u);
    if (i >= 0) slots[n].splice(i, 1);
    rev++;
  }

  /** The group SetBestGroup would pick for a unit of this ODF, or -1. */
  function bestFor(odf) {
    for (let n = 0; n < GROUP_COUNT; n++) {
      const g = slots[n];
      if (g.length && g.length < GROUP_SIZE && g[0].odf === odf) return n;
    }
    for (let n = 0; n < GROUP_COUNT; n++) if (!slots[n].length) return n;
    return -1;
  }

  function assignBest(u) {
    const n = bestFor(u.odf);
    if (n < 0) { groupOf.set(u.id, -1); return -1; }
    place(u, n);
    return n;
  }

  function assignNew(u) {
    if (isRecycler(u) && slots[0].length < GROUP_SIZE) {
      place(u, 0);
      return 0;
    }
    return assignBest(u);
  }

  /** Bring the groups in line with the live units: drop the dead, the
   * removed and the ineligible; group the new. Call once a frame. */
  function sync(living, player) {
    const live = new Set();
    for (const u of living) if (eligible(u, player)) live.add(u.id);
    // A member must still be on the field: a removed hull (a deploy swap)
    // leaves its group even if something kept it marked alive.
    for (let n = 0; n < GROUP_COUNT; n++) {
      const g = slots[n];
      for (let i = g.length - 1; i >= 0; i--) {
        if (!live.has(g[i].id) || g[i].removed) take(g[i]);
      }
    }
    for (const u of living) {
      if (!live.has(u.id)) continue;
      if (!groupOf.has(u.id)) assignNew(u);
    }
    // Forget ungrouped ids that left, so they are regrouped if they return.
    for (const [id, n] of groupOf) if (n < 0 && !live.has(id)) groupOf.delete(id);
    if (selected >= 0 && !slots[selected].length) selected = -1;
  }

  return {
    sync,
    bestFor,
    assignBest,
    /** SetGroup: put the unit in group n (if it has room). */
    assign(u, n) {
      if (n < 0 || n >= GROUP_COUNT || slots[n].length >= GROUP_SIZE) return false;
      take(u);
      place(u, n);
      return true;
    },
    remove(u) { take(u); },
    /** control.group.moveN: move a unit into group n when it has room. */
    move(u, n) {
      if (n < 0 || n >= GROUP_COUNT || !u || groupOf.get(u.id) === n) return false;
      if (slots[n].length >= GROUP_SIZE) return false;
      take(u);
      place(u, n);
      return true;
    },
    members(n) { return slots[n] || []; },
    groupOf(u) { const n = u && groupOf.get(u.id); return n == null ? -1 : n; },
    /** control.group.toggleN: select group n, or deselect it if selected. */
    toggle(n) {
      selected = selected === n ? -1 : n;
      rev++;
      return selected;
    },
    clearSelection() { if (selected >= 0) { selected = -1; rev++; } },
    get selected() { return selected; },
    /** Changes on every membership or selection change (repaint key). */
    get rev() { return rev; },
  };
}
