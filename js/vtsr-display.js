/*
 * VSR — shared VSR-T display layer (window.VTSRDisplay).
 *
 * VSR-T is never shown to players as a number. Every surface renders
 * it as a band (tier + Upper / Lower half), a fuzzy position bar inside
 * the tier, and per-game changes as Beat / On par / Below expectation.
 * Team VSR-T gaps are shown as their effect on win chance, through the
 * same logistic the Balonce gauge uses.
 *
 * Band rules come from elo_current.json `band_config` (scripts/vtsr_bands.py)
 * via setConfig(); the defaults below mirror that module. The sticky band
 * for a CURRENT rating is the pipeline's `band_index`; historical values
 * (a match's `before`, a match-log `after`, a peak) have no stored band and
 * use the raw lookup.
 *
 * Loaded on index.html, matches/index.html, elo/index.html, player/
 * (+ template) and tools/.
 */
(function (global) {
  'use strict';

  // VSR-1v1 and VSR-2v2 are hidden site-wide (2026-11-26). The pipeline
  // still writes elo_1v1_*.json / elo_2v2_*.json; no page fetches or
  // shows them while this is false. Flip to true to bring back the ELO
  // pills, the player Trends format control, the per-match cards, the
  // Outcome card's 2v2 branch and the Tools Balonce 2v2 mode. 1v1 / 2v2
  // stay match formats (picker and hub filters) either way.
  const SMALL_FORMAT_RATINGS_VISIBLE = false;

  const DEFAULT_CONFIG = {
    edges: [1150, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2100, 2200],
    tier_lines: [1300, 1500, 1700, 1900, 2100],
    splits: [1150, 1400, 1600, 1800, 2000, 2200],
    tier_width: 200,
    floor: 1000,
    buffer_pts: 20,
    on_par_delta_pts: 3,
  };
  const ROMAN = { 0: '0', 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII' };

  let config = DEFAULT_CONFIG;
  let provisionalThreshold = 10;
  // Derived from config by rebuild(): display track per tier, tier list
  // (top first), and the chart axis ticks. The top tier is open-ended;
  // its track is drawn one tier_width wide.
  let TIER_TRACK = {};
  let TIERS = [];
  let TIER_TICKS = [];

  function bottomTier() {
    return config.tier_lines.length;
  }

  function rebuild() {
    const lines = config.tier_lines;
    const width = Number(config.tier_width) || (lines[lines.length - 1] - lines[lines.length - 2]);
    const floor = Number.isFinite(config.floor) ? config.floor : 1000;
    const bounds = [floor].concat(lines, [lines[lines.length - 1] + width]);
    const bottom = bottomTier();
    TIER_TRACK = {};
    TIERS = [];
    TIER_TICKS = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const tier = bottom - i;
      TIER_TRACK[tier] = [bounds[i], bounds[i + 1]];
      TIERS.push({
        id: tier,
        label: `Tier ${tier}`,
        short: ROMAN[tier] || String(tier),
        min: bounds[i],
        max: tier === 0 ? Infinity : bounds[i + 1],
      });
      TIER_TICKS.push({ value: config.splits[i], label: `Tier ${tier}` });
    }
    TIERS.reverse();
  }
  rebuild();

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function setConfig(elo) {
    if (!elo || typeof elo !== 'object') return;
    const bc = elo.band_config;
    if (bc && Array.isArray(bc.edges) && Array.isArray(bc.tier_lines) && Array.isArray(bc.splits)
        && bc.splits.length === bc.tier_lines.length + 1
        && bc.edges.length === bc.tier_lines.length + bc.splits.length) {
      config = Object.assign({}, DEFAULT_CONFIG, bc);
      rebuild();
    }
    if (Number.isFinite(elo.provisional_threshold)) {
      provisionalThreshold = elo.provisional_threshold;
    }
  }

  function rawIndex(vtsr) {
    const v = Number(vtsr);
    if (!Number.isFinite(v)) return null;
    let i = 0;
    while (i < config.edges.length && v >= config.edges[i]) i++;
    return i;
  }

  const PROVISIONAL = Object.freeze({
    provisional: true, index: -1, tier: null, half: null,
    roman: '?', label: 'Provisional', shortLabel: 'Provisional',
  });

  function fromIndex(index) {
    if (index == null || !Number.isFinite(index)) return null;
    const tier = bottomTier() - Math.floor(index / 2);
    const half = index % 2 ? 'upper' : 'lower';
    const halfLabel = half === 'upper' ? 'Upper' : 'Lower';
    return {
      provisional: false,
      index,
      tier,
      half,
      roman: ROMAN[tier],
      label: `Tier ${tier} · ${halfLabel}`,
      shortLabel: `${ROMAN[tier]} · ${halfLabel}`,
      halfLabel,
    };
  }

  function isProvisional(matches) {
    return matches != null && Number.isFinite(Number(matches))
      && Number(matches) < provisionalThreshold;
  }

  // Sticky band for a current rating row (elo_current.json ratings[]).
  function bandFor(row) {
    if (!row) return null;
    if (isProvisional(row.matches_played)) return PROVISIONAL;
    if (Number.isFinite(row.band_index)) return fromIndex(row.band_index);
    return fromIndex(rawIndex(row.vtsr));
  }

  // Raw band for a historical value. Pass `matches` only when the
  // provisional gate should apply.
  function rawBandFor(vtsr, matches) {
    if (isProvisional(matches)) return PROVISIONAL;
    return fromIndex(rawIndex(vtsr));
  }

  const BAND_EXPLAINER = 'Labels move only after a clear margin, so one game rarely changes them.';

  function tooltipAttrs(title, opts) {
    if (!title) return '';
    if (opts && opts.bsTooltip === false) return ` title="${esc(title)}"`;
    return ` title="${esc(title)}" data-bs-toggle="tooltip" data-bs-placement="top"`;
  }

  // opts: { compact (roman + half caret), muted (one subtle tone),
  //         title (override), bsTooltip }
  function bandChipHtml(band, opts) {
    opts = opts || {};
    if (!band) return '<span class="text-muted">&mdash;</span>';
    if (band.provisional) {
      const t = opts.title != null ? opts.title
        : `Provisional — fewer than ${provisionalThreshold} rated matches. Rated, but still moving fast.`;
      return `<span class="vt-band-chip" data-tier="provisional"${tooltipAttrs(t, opts)}>`
        + '<span class="vt-vtsr-provisional">?</span>'
        + (opts.compact ? '' : '<span class="vt-band-half">Provisional</span>')
        + '</span>';
    }
    const t = opts.title != null ? opts.title : `${band.label}. ${BAND_EXPLAINER}`;
    const half = opts.compact
      ? `<span class="vt-band-half vt-band-half--compact" data-half="${band.half}">${band.half === 'upper' ? '▲' : '▼'}</span>`
      : `<span class="vt-band-half" data-half="${band.half}">${band.halfLabel}</span>`;
    return `<span class="vt-band-chip${opts.muted ? ' vt-band-chip--muted' : ''}" data-tier="${band.tier}"${tooltipAttrs(t, opts)}>`
      + `<span class="vt-tier-badge vt-tier-${band.tier}">${band.roman}</span>${half}</span>`;
  }

  // White pin on the sticky tier's display track: 0 at the demotion
  // edge, 100 at the promotion edge. Null when the row has no bar
  // (provisional, or no rating). `band` defaults to bandFor(row).
  // The ladder's Position column sorts on this so order matches the line.
  // Ratings past the track clamp to the same end and tie.
  function positionPinPct(row, band) {
    band = band || bandFor(row);
    if (!band || band.provisional) return null;
    const track = TIER_TRACK[band.tier];
    const v = Number(row && row.vtsr);
    if (!track || !Number.isFinite(v)) return null;
    const span = track[1] - track[0];
    if (!(span > 0)) return null;
    const clamped = Math.min(track[1], Math.max(track[0], v));
    return ((clamped - track[0]) / span) * 100;
  }

  // Row order of the ELO page's default VSR-T ladder, flattened: sticky
  // band top first (provisional last), then the white pin, then name A-Z.
  function ladderCompare(a, b) {
    const ba = bandFor(a);
    const bb = bandFor(b);
    const ia = ba ? ba.index : -1;
    const ib = bb ? bb.index : -1;
    if (ia !== ib) return ib - ia;
    const pa = positionPinPct(a, ba);
    const pb = positionPinPct(b, bb);
    const va = pa == null ? -1 : pa;
    const vb = pb == null ? -1 : pb;
    if (va !== vb) return vb - va;
    const na = String((a && a.name) || '').toLowerCase();
    const nb = String((b && b.name) || '').toLowerCase();
    return na < nb ? -1 : (na > nb ? 1 : 0);
  }

  // A season VSR-T row (elo_seasons.json seasons[].vsr_t.rows[]) in the
  // shape the career code reads, so bandFor, positionPinPct, ladderCompare
  // and the ELO page's sort and tier grouping work unchanged. Season games
  // stand in for matches_played: only placed rows (10+ games) reach the
  // band groups, so none reads as provisional.
  function seasonVtsrRow(row) {
    if (!row) return null;
    const form = Array.isArray(row.win_history) ? row.win_history : [];
    return {
      name: row.name,
      steam64: row.steam64,
      vtsr: row.rating,
      band_index: row.band_index,
      band_tier: row.band_tier,
      band_half: row.band_half,
      band_label: row.band_label,
      matches_played: row.games || 0,
      wins_record: row.record || {},
      peak_vtsr: row.peak,
      peak_at: row.peak_at,
      last_delta: form.length ? form[form.length - 1] : 0,
      win_history: form,
      placed: !!row.placed,
    };
  }

  // ---- Open season lookups (elo_seasons.json) ---------------------------
  // Shared by the profile season line and the landing cards so both read
  // the same season, place lines and records. Display only: every value
  // comes from the pipeline file.

  function openSeason(file) {
    const list = (file && Array.isArray(file.seasons)) ? file.seasons : [];
    return list.find(s => s.id === file.open_season) || null;
  }

  // Whole days until the season's exclusive end (ceil), 0 on its last
  // day, negative once it has passed.
  function seasonDaysLeft(season, now) {
    const end = Date.parse(season && season.end);
    if (!Number.isFinite(end)) return null;
    return Math.ceil((end - (now == null ? Date.now() : now)) / 86400000) - 1;
  }

  // "24 days left", "1 day left", "last day", or "final standings".
  function seasonLeftText(season, now) {
    const d = seasonDaysLeft(season, now);
    if (d == null) return '';
    if (d < 0) return 'final standings';
    if (d === 0) return 'last day';
    return `${d} day${d === 1 ? '' : 's'} left`;
  }

  // The player's open-season standing on each ladder. `t` / `c` are null
  // when the player has no game on that ladder this half. The VSR-T
  // season rating is never returned, only its band label once placed.
  function seasonStanding(file, steam64) {
    const season = openSeason(file);
    const sid = String(steam64 || '');
    if (!season || !sid) return { season, t: null, c: null };
    const t = ((season.vsr_t && season.vsr_t.rows) || []).find(r => String(r.steam64 || '') === sid);
    const c = ((season.vsr_c && season.vsr_c.rows) || []).find(r => String(r.steam64 || '') === sid);
    const band = t && t.placed ? bandFor(seasonVtsrRow(t)) : null;
    return {
      season,
      t: t ? {
        placed: !!t.placed,
        bandLabel: band && !band.provisional ? band.label : null,
        games: t.games || 0,
        need: file.season_place_games || 10,
        record: t.record || {},
      } : null,
      c: c ? {
        placed: !!c.placed,
        rating: c.rating,
        duels: c.duels || 0,
        need: file.season_place_duels || 5,
        record: c.record || {},
      } : null,
    };
  }

  // Fuzzy marker inside the displayed tier's track. `row` needs vtsr;
  // `band` defaults to bandFor(row). No digits are rendered. The pin
  // is positionPinPct; the soft width is the shared noise band.
  function positionBarHtml(row, sigma, opts) {
    opts = opts || {};
    const band = opts.band || bandFor(row);
    const pct = positionPinPct(row, band);
    if (pct == null) return '';
    const track = TIER_TRACK[band.tier];
    const span = track[1] - track[0];
    const s = Number.isFinite(sigma) && sigma > 0 ? sigma : 50;
    const width = Math.min(100, Math.max(12, ((2 * s) / span) * 100));
    const splitPct = band.tier === bottomTier()
      ? ((config.splits[0] - track[0]) / span) * 100
      : 50;
    const title = opts.title != null ? opts.title
      : `Where you sit in Tier ${band.tier}. The soft edge is the noise band: the rating can't tell apart players inside it.`;
    return `<span class="vt-band-bar${opts.compact ? ' vt-band-bar--compact' : ''}" data-tier="${band.tier}"${tooltipAttrs(title, opts)}>`
      + `<span class="vt-band-bar-seg${band.half === 'lower' ? ' is-lit' : ''}" style="width:${splitPct.toFixed(1)}%"></span>`
      + `<span class="vt-band-bar-seg${band.half === 'upper' ? ' is-lit' : ''}" style="width:${(100 - splitPct).toFixed(1)}%"></span>`
      + `<span class="vt-band-bar-marker" style="left:${pct.toFixed(1)}%;width:${width.toFixed(1)}%"></span>`
      + '</span>';
  }

  const VERDICTS = {
    beat:  { key: 'beat',  label: 'Beat expectation',  short: 'Beat',   icon: 'bi-arrow-up-right' },
    par:   { key: 'par',   label: 'On par',            short: 'On par', icon: 'bi-dash' },
    below: { key: 'below', label: 'Below expectation', short: 'Below',  icon: 'bi-arrow-down-right' },
  };

  function deltaVerdict(delta) {
    const d = Number(delta);
    if (delta == null || !Number.isFinite(d)) return null;
    const onPar = Number(config.on_par_delta_pts) || 3;
    if (Math.abs(d) < onPar) return VERDICTS.par;
    return d > 0 ? VERDICTS.beat : VERDICTS.below;
  }

  // opts: { long (full label), title (override), bsTooltip, prefix }
  function verdictChipHtml(delta, opts) {
    opts = opts || {};
    const v = deltaVerdict(delta);
    if (!v) return '<span class="text-muted">&mdash;</span>';
    const text = (opts.prefix || '') + (opts.long ? v.label : v.short);
    const title = opts.title != null ? opts.title : v.label;
    return `<span class="vt-verdict-chip" data-verdict="${v.key}"${tooltipAttrs(title, opts)}>`
      + `<i class="bi ${v.icon}" aria-hidden="true"></i>${esc(text)}</span>`;
  }

  // Count Beat / On par / Below over a list of per-game changes.
  function formCounts(deltas) {
    const out = { beat: 0, par: 0, below: 0, total: 0 };
    (deltas || []).forEach(d => {
      const v = deltaVerdict(d);
      if (!v) return;
      out[v.key] += 1;
      out.total += 1;
    });
    return out;
  }

  // Effect of a team VSR-T gap on win chance, in [-0.5, 0.5]. Same
  // logistic as scripts/elo_commander.py expected_score with the
  // commander term removed.
  function gapToWinShift(gap, lambda, scale) {
    const g = Number(gap);
    if (!Number.isFinite(g)) return null;
    const l = Number.isFinite(lambda) ? lambda : 1;
    const s = Number.isFinite(scale) && scale > 0 ? scale : 400;
    return 1 / (1 + Math.pow(10, -(l * g) / s)) - 0.5;
  }

  function winShiftText(shift) {
    if (shift == null || !Number.isFinite(shift)) return '—';
    const pct = Math.round(shift * 100);
    if (pct === 0) return '±0%';
    return `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
  }

  // Chart.js y-axis that labels tiers instead of rating numbers. Ticks
  // (TIER_TICKS, built in rebuild()) sit at each tier's midpoint; tier
  // lines are drawn by the caller's band plugin.
  function tierAxisLabel(value) {
    const hit = TIER_TICKS.find(t => t.value === value);
    return hit ? hit.label : '';
  }
  function applyTierAxis(scaleOptions) {
    const opts = scaleOptions || {};
    opts.afterBuildTicks = (axis) => {
      axis.ticks = TIER_TICKS
        .filter(t => t.value >= axis.min && t.value <= axis.max)
        .map(t => ({ value: t.value }));
    };
    opts.ticks = Object.assign({}, opts.ticks, {
      callback: (value) => tierAxisLabel(value),
    });
    return opts;
  }

  global.VTSRDisplay = {
    SMALL_FORMAT_RATINGS_VISIBLE,
    setConfig,
    bandFor,
    rawBandFor,
    bandChipHtml,
    positionPinPct,
    ladderCompare,
    seasonVtsrRow,
    openSeason,
    seasonDaysLeft,
    seasonLeftText,
    seasonStanding,
    positionBarHtml,
    deltaVerdict,
    verdictChipHtml,
    formCounts,
    gapToWinShift,
    winShiftText,
    applyTierAxis,
    tierAxisLabel,
    get TIER_TICKS() { return TIER_TICKS; },
    // Tiers top first: { id, label, short, min, max } (top tier max is Infinity).
    tiers() { return TIERS.slice(); },
    tierFor(vtsr) {
      const v = Number(vtsr);
      if (!Number.isFinite(v)) return null;
      return TIERS.find(t => v >= t.min && v < t.max) || TIERS[TIERS.length - 1];
    },
    BAND_EXPLAINER,
    get config() { return config; },
    get provisionalThreshold() { return provisionalThreshold; },
  };
})(window);
