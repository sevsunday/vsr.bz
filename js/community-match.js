/**
 * VSR — F9bomber community games (window.VTCommunityMatch).
 *
 * A game F9bomber logged that we never recorded, opened at
 * matches/?match=f9-<row> from data/processed/f9_games.json. F9 logs
 * teams, map, time and winner, so the view is the team panels, the
 * pre-match call and the VSR-C change from its rated duel. Every other
 * tab keeps its place and says there is no telemetry. js/app.js owns the
 * routing and the panes; this module only builds markup.
 */
(function () {
  'use strict';

  const UPLOAD_URL = 'https://upload.vsr.bz/';
  const SOURCE_PAGE_URL = 'https://bz2stats.us/pages/vsr.html';
  const FACTION_NAME = { i: 'ISDF', f: 'Scion', e: 'Hadean' };

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function playerLinkHtml(name, steam64) {
    if (typeof window.vtPlayerLinkHtml === 'function') return window.vtPlayerLinkHtml(name, steam64);
    return `<span class="vt-player-link-fallback">${esc(name)}</span>`;
  }

  /** The greyed note every pane without data shows. */
  function noteHtml(lead) {
    return `
      <div class="vt-no-telemetry" role="note">
        <i class="bi bi-database-slash vt-no-telemetry-icon" aria-hidden="true"></i>
        <p class="vt-no-telemetry-title">No telemetry for this match.</p>
        ${lead ? `<p class="vt-no-telemetry-lead">${esc(lead)}</p>` : ''}
        <p class="vt-no-telemetry-upload">Recorded this game?
          <a href="${UPLOAD_URL}" target="_blank" rel="noopener">Upload it at upload.vsr.bz</a></p>
      </div>`;
  }

  /** The rated VSR-C duel for an F9 row, from elo_commander_history.json. */
  function findDuel(row) {
    const hist = window.__vtCmdrEloHistory;
    if (!hist || !Array.isArray(hist.duels)) return null;
    const r = Number(row);
    return hist.duels.find((d) => d && d.source === 'f9' && Number(d.external_row) === r) || null;
  }

  function fmtDay(isoDay) {
    const d = new Date(`${isoDay}T12:00:00`);
    if (Number.isNaN(d.getTime())) return isoDay || '';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function teamPanelHtml(game, side, duel) {
    const s = String(side);
    const cmdr = (game.commanders && game.commanders[s]) || {};
    const thugs = (game.thugs && game.thugs[s]) || [];
    const code = cmdr.faction || '';
    const badge = FACTION_NAME[code]
      ? `<span class="vt-faction-badge" data-faction-code="${esc(code)}">${esc(FACTION_NAME[code])}</span>`
      : '';
    const won = game.winner_side === side;
    const trophy = won ? '<i class="bi bi-trophy-fill vt-faction-winner-icon" title="Match winner"></i>' : '';
    const dc = duel && duel.commanders && duel.commanders[s];
    const cChip = dc && typeof dc.before === 'number'
      ? `<span class="vt-faction-elo vt-mono" data-bs-toggle="tooltip" data-bs-placement="top"
           title="Commander rating (VSR-C) going into this game. This is the term the prediction uses.">C ${Math.round(dc.before)}</span>`
      : '';
    const chips = [
      `<span class="vt-faction-player-chip vt-faction-player-chip--cmdr"><i class="bi bi-shield-fill vt-faction-cmdr-pip" title="Commander"></i>${playerLinkHtml(cmdr.name, cmdr.steam64)}${cChip}</span>`,
      ...thugs.map((t) => `<span class="vt-faction-player-chip">${playerLinkHtml(t.name, t.steam64)}</span>`),
    ].join('');
    return `
      <div class="vt-faction-panel vt-faction-panel--t${side}${won ? ' vt-faction-panel--winner' : ''}">
        <h6 class="vt-faction-heading"><span>Team ${side}</span>${badge}${trophy}</h6>
        <div class="vt-faction-roster">${chips}</div>
      </div>`;
  }

  /** Overview: what F9 logged, the pre-match call, and the note. */
  function overviewHtml(game, duel) {
    const read = duel && window.VTBalonce && VTBalonce.communityReadHtml
      ? VTBalonce.communityReadHtml(duel)
      : '';
    return `
      <div class="card mb-4">
        <div class="card-header d-flex align-items-center justify-content-between flex-wrap gap-2">
          <div class="d-flex align-items-center gap-2">
            <h5 class="mb-0">Outcome</h5>
            <span class="vt-f9-chip">F9bomber's record</span>
          </div>
          <a class="small" href="${SOURCE_PAGE_URL}" target="_blank" rel="noopener">Logged by F9bomber <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i></a>
        </div>
        <div class="card-body">
          <div class="vt-community-teams">
            ${teamPanelHtml(game, 1, duel)}
            ${teamPanelHtml(game, 2, duel)}
          </div>
          ${read ? `<div class="vt-community-read">${read}</div>` : ''}
        </div>
      </div>
      ${noteHtml('F9bomber logged the teams, map, time and winner. The leaderboard, highlights and kill feed need a recording.')}`;
  }

  /** Elo: the VSR-C strip from the rated duel. */
  function renderElo(container, duel) {
    if (!container) return;
    if (window.VTMatchElo && VTMatchElo.renderCommunity) {
      VTMatchElo.renderCommunity(duel, container);
    } else {
      container.innerHTML = noteHtml();
    }
  }

  window.VTCommunityMatch = {
    UPLOAD_URL,
    SOURCE_PAGE_URL,
    noteHtml,
    findDuel,
    fmtDay,
    overviewHtml,
    renderElo,
  };
})();
