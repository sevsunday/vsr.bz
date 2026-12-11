/**
 * VSR — F9bomber data audit (/f9/). Unlinked, noindex.
 *
 * Reads three files, all written outside the browser:
 *   data/processed/f9_audit.json      the live feed, rebuilt every run
 *   data/external/f9_pull_log.json    one entry per run that changed something
 *   data/external/f9_sheet_audit.json the September spreadsheet, frozen
 * Display only.
 */
(function () {
  'use strict';

  const FATES = {
    rated: { label: 'Rated', cls: 'is-rated' },
    matched: { label: 'Matched', cls: 'is-matched' },
    held: { label: 'Held', cls: 'is-held' },
    excluded: { label: 'Excluded', cls: 'is-excluded' },
  };
  const FUNNEL_ORDER = [
    'x_no_rosters', 'x_bad_cmdr_parse', 'x_uneven', 'x_size', 'x_straggler',
    'x_late_joiner', 'x_winner', 'x_nodur', 'x_short', 'x_bad_date',
    'x_exact_dup', 'x_sheet_duplicate', 'g7_overlap', 'x_excluded_name',
    'held', 'FINAL',
  ];
  const FUNNEL_LABELS = {
    g7_overlap: 'Matched to our recordings',
    held: 'Held: commander name not known yet',
    FINAL: 'Rated (VSR-C)',
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  async function load(url) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      return res.ok ? await res.json() : null;
    } catch (_) {
      return null;
    }
  }

  function fmtDuration(sec) {
    if (sec == null || !isFinite(sec)) return '—';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function fmtWhen(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso || '';
    return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function matchLink(id, label) {
    return `<a href="matches/?match=${encodeURIComponent(id)}">${esc(label || id)}</a>`;
  }

  function f9Link(row) {
    return `<a href="matches/?match=f9-${encodeURIComponent(row)}">f9-${esc(row)}</a>`;
  }

  function chip(fate) {
    const f = FATES[fate] || { label: fate || '—', cls: '' };
    return `<span class="vt-f9a-fate ${f.cls}">${esc(f.label)}</span>`;
  }

  function funnelHtml(funnel, reasons, total) {
    const rows = FUNNEL_ORDER
      .filter(k => funnel[k])
      .map(k => `<tr><td>${esc(FUNNEL_LABELS[k] || (reasons && reasons[k]) || k)}</td>
        <td class="text-end vt-mono">${funnel[k]}</td></tr>`)
      .join('');
    return `<table class="table table-sm mb-0 vt-f9a-table">
      <tbody>
        <tr class="vt-f9a-total"><td>Games read</td><td class="text-end vt-mono">${total}</td></tr>
        ${rows}
      </tbody></table>`;
  }

  // ---- Filterable row table (live and frozen use the same shape) ------

  function wireTable(opts) {
    const state = { fate: 'all', q: '' };
    const counts = { all: opts.rows.length };
    opts.rows.forEach(r => { counts[r.fate] = (counts[r.fate] || 0) + 1; });
    const fates = ['all', ...Object.keys(FATES).filter(f => counts[f])];
    const chipsEl = $(opts.chipsId);
    chipsEl.innerHTML = fates.map(f => `<button type="button" class="vt-f9a-chip${f === 'all' ? ' is-active' : ''}"
        data-fate="${f}" role="radio" aria-checked="${f === 'all'}">${f === 'all' ? 'All' : FATES[f].label}
        <span class="vt-mono">${counts[f] || 0}</span></button>`).join('');

    function render() {
      const q = state.q;
      const shown = opts.rows.filter(r => (state.fate === 'all' || r.fate === state.fate)
        && (!q || r._blob.includes(q)));
      $(opts.bodyId).innerHTML = shown.map(opts.rowHtml).join('')
        || '<tr><td colspan="7" class="text-muted">No rows.</td></tr>';
      $(opts.countId).textContent = `${shown.length} of ${opts.rows.length} rows`;
    }

    chipsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fate]');
      if (!btn) return;
      state.fate = btn.dataset.fate;
      chipsEl.querySelectorAll('[data-fate]').forEach(b => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      render();
    });
    let timer = null;
    $(opts.searchId).addEventListener('input', (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.q = (e.target.value || '').trim().toLowerCase();
        render();
      }, 100);
    });
    render();
  }

  // ---- Live feed ------------------------------------------------------

  function renderLive(audit, log) {
    const reasons = audit.reasons || {};
    const fn = audit.funnel || {};
    const feed = audit.feed || {};
    const disagreeRows = new Set((audit.disagreements || []).map(d => d.row));
    const tiles = [
      ['Games read', feed.game_count],
      ['Spreadsheet era, skipped', feed.sheet_era],
      ['Rated', fn.FINAL || 0],
      ['Matched to recordings', fn.g7_overlap || 0],
      ['Held', fn.held || 0],
      ['Excluded', (feed.feed_era || 0) - (fn.FINAL || 0) - (fn.g7_overlap || 0) - (fn.held || 0)],
    ];
    $('f9a-tiles').innerHTML = tiles.map(([label, value]) => `
      <div class="col-6 col-md-4 col-xl-2">
        <div class="card h-100 vt-f9a-tile">
          <div class="card-body">
            <div class="stat-label">${esc(label)}</div>
            <div class="vt-f9a-tile-value vt-mono">${value == null ? '—' : value}</div>
          </div>
        </div>
      </div>`).join('');

    const pulls = (log && log.pulls) || [];
    const lastChange = pulls.filter(p => p.kind === 'pull').slice(-1)[0];
    const sd = audit.sheet_duels || {};
    $('f9a-feed-meta').innerHTML = [
      `Feed sha <span class="vt-mono">${esc(String(feed.sha256 || '').slice(0, 16))}</span>`,
      lastChange ? `last change ${esc(fmtWhen(lastChange.at))}` : '',
      `${audit.games_listed || 0} F9 games in the match list`,
      `${audit.recordings_labelled || 0} recordings labelled F9`,
      (feed.sheet_rows_absent && feed.sheet_rows_absent.length)
        ? `${feed.sheet_rows_absent.length} spreadsheet rows missing from the feed` : '',
      sd.total != null && sd.rated_now != null ? `VSR-C rates ${sd.rated_now} of ${sd.total} spreadsheet duels` : '',
    ].filter(Boolean).join(' · ');

    const rows = (audit.rows || []).map(r => ({
      ...r,
      _blob: [r.row, r.key, r.date, r.map, r.commanders, r.winner, r.match_id, r.reason]
        .filter(v => v != null).join(' ').toLowerCase(),
    }));
    wireTable({
      rows,
      chipsId: 'f9a-live-chips',
      searchId: 'f9a-live-search',
      bodyId: 'f9a-live-body',
      countId: 'f9a-live-count',
      rowHtml: (r) => {
        let detail = '';
        if (r.fate === 'rated') detail = f9Link(r.row);
        else if (r.fate === 'matched') {
          const gap = r.duration_gap_sec != null ? `, ${r.duration_gap_sec} s apart` : '';
          detail = `${matchLink(r.match_id)} <span class="text-muted">(Jaccard ${r.jaccard}${gap})</span>`;
        } else if (r.fate === 'held') detail = `unknown: ${esc((r.unresolved || []).join(', '))}`;
        else detail = esc(reasons[r.reason] || r.reason || '');
        if (r.logged_match_id) detail += ` <span class="text-muted">· logged as</span> ${matchLink(r.logged_match_id)}`;
        const flag = disagreeRows.has(r.row)
          ? ' <span class="vt-f9a-flag" title="F9 and our recording name different winners">winner differs</span>' : '';
        return `<tr>
          <td class="vt-mono">${r.row}</td>
          <td class="vt-mono">${esc(r.date)}</td>
          <td>${esc(r.map)}</td>
          <td>${esc(r.commanders)}</td>
          <td>${esc(r.winner)}</td>
          <td class="text-end vt-mono">${fmtDuration(r.duration_sec)}</td>
          <td>${chip(r.fate)} ${detail}${flag}</td>
        </tr>`;
      },
    });

    $('f9a-live-funnel').innerHTML = funnelHtml(fn, reasons, fn.rows_total || 0);

    const dis = audit.disagreements || [];
    $('f9a-disagreements').innerHTML = dis.length
      ? `<table class="table table-sm mb-0 vt-f9a-table"><thead><tr>
          <th>Row</th><th>Recording</th><th>F9 winner</th><th>Our winner</th><th>Ours from</th></tr></thead><tbody>
          ${dis.map(d => `<tr><td class="vt-mono">${d.row}</td><td>${matchLink(d.match_id)}</td>
            <td>${esc(d.f9_winner)} (Team ${d.f9_team})</td><td>Team ${d.our_team}</td>
            <td>${esc(d.decided_by || '')}</td></tr>`).join('')}
        </tbody></table>
        <p class="small text-muted px-3 py-2 mb-0">Never applied. Our recording's result stands.</p>`
      : '<p class="small text-muted p-3 mb-0">None.</p>';

    const edits = audit.edits_ignored || [];
    $('f9a-edits').innerHTML = edits.length
      ? `<table class="table table-sm mb-0 vt-f9a-table"><thead><tr>
          <th>Row</th><th>Changed</th><th>Spreadsheet</th><th>Feed now</th></tr></thead><tbody>
          ${edits.map(e => `<tr><td class="vt-mono">${e.row}</td><td>${esc(e.fields.join(', '))}</td>
            <td>${esc(e.sheet.commanders)}, won by ${esc(e.sheet.winner || '—')}</td>
            <td>${esc(e.feed.commanders)}, won by ${esc(e.feed.winner || '—')}</td></tr>`).join('')}
        </tbody></table>
        <p class="small text-muted px-3 py-2 mb-0">The spreadsheet pull is frozen, so these edits do not change any rating.</p>`
      : '<p class="small text-muted p-3 mb-0">None.</p>';

    $('f9a-live').classList.remove('d-none');
  }

  // ---- Pull log ---------------------------------------------------------

  function listOrCount(label, items, fmt) {
    if (!items || (Array.isArray(items) && !items.length)) return '';
    if (!Array.isArray(items)) return `<li><strong>${esc(label)}:</strong> ${items}</li>`;
    const shown = items.slice(0, 40).map(fmt || (x => esc(x))).join(', ');
    const more = items.length > 40 ? `, and ${items.length - 40} more` : '';
    return `<li><strong>${esc(label)} (${items.length}):</strong> ${shown}${more}</li>`;
  }

  function renderLog(log) {
    const pulls = ((log && log.pulls) || []).slice().reverse();
    if (!pulls.length) return;
    $('f9a-log').innerHTML = pulls.map(p => {
      if (p.kind === 'refused') {
        return `<div class="card mb-2 vt-f9a-log-entry is-refused"><div class="card-body py-2">
          <div><strong>${esc(fmtWhen(p.at))}</strong> · fetch refused: ${esc(p.reason || '')}
          <span class="text-muted vt-mono">${esc(String(p.sha256 || '').slice(0, 12))}</span></div></div></div>`;
      }
      const items = [
        p.first ? listOrCount('First pull, games read', p.added) : listOrCount('Added', p.added),
        listOrCount('Removed', p.removed),
        listOrCount('Edited', p.edited),
        listOrCount('Newly rated', p.rated, f9Link),
        listOrCount('Matched to a recording', p.matched, m => `${m.row} → ${matchLink(m.match_id)}`),
        listOrCount('No longer rated', p.unrated),
        listOrCount('Held', p.held),
        listOrCount('Released', p.released),
      ].filter(Boolean).join('');
      return `<div class="card mb-2 vt-f9a-log-entry"><div class="card-body py-2">
        <div><strong>${esc(fmtWhen(p.at))}</strong>
          <span class="text-muted vt-mono">${esc(String(p.sha256 || '').slice(0, 12))}</span></div>
        <ul class="mb-0 small">${items || '<li>No change in fates.</li>'}</ul>
      </div></div>`;
    }).join('');
    $('f9a-log-section').classList.remove('d-none');
  }

  // ---- Historical pull (frozen) -------------------------------------------

  function renderFrozen(sheet, audit) {
    const reasons = sheet.reasons || {};
    const notRated = new Set(((audit && audit.sheet_duels) || {}).not_rated_rows || []);
    const sd = (audit && audit.sheet_duels) || {};
    $('f9a-frozen-meta').innerHTML = [
      `${esc(sheet.source_file || 'spreadsheet')}`,
      `sha <span class="vt-mono">${esc(String(sheet.sheet_sha256 || '').slice(0, 16))}</span>`,
      sheet.imported_at ? `imported ${esc(fmtWhen(sheet.imported_at))}` : '',
      sheet.amendment ? esc(sheet.amendment) : '',
      sd.rated_now != null ? `VSR-C rates ${sd.rated_now} of these ${sd.total} duels today` : '',
    ].filter(Boolean).join(' · ');
    $('f9a-frozen-funnel').innerHTML = funnelHtml(sheet.funnel || {}, reasons, (sheet.funnel || {}).rows_total || 0);

    const applied = sheet.auto_applied_outcomes || [];
    $('f9a-applied').innerHTML = applied.length
      ? `<table class="table table-sm mb-0 vt-f9a-table"><thead><tr><th>Row</th><th>Recording</th><th>Outcome</th></tr></thead><tbody>
        ${applied.map(a => `<tr><td class="vt-mono">${a.row != null ? a.row : '—'}</td><td>${matchLink(a.match_id)}</td>
          <td>${esc(a.outcome)}</td></tr>`).join('')}</tbody></table>`
      : '<p class="small text-muted p-3 mb-0">None.</p>';

    const rows = (sheet.rows || []).map(r => ({
      ...r,
      _blob: [r.row, r.date_raw, r.map, r.commanders, r.winner, r.match_id, r.reason,
        ...(r.team_one || []), ...(r.team_two || [])].filter(v => v != null).join(' ').toLowerCase(),
    }));
    wireTable({
      rows,
      chipsId: 'f9a-frozen-chips',
      searchId: 'f9a-frozen-search',
      bodyId: 'f9a-frozen-body',
      countId: 'f9a-frozen-count',
      rowHtml: (r) => {
        let detail = '';
        if (r.fate === 'rated') {
          detail = notRated.has(r.row)
            ? '<span class="text-muted">VSR-C skips it today (overlap check)</span>'
            : f9Link(r.row);
        } else if (r.fate === 'matched') {
          detail = `${matchLink(r.match_id)} <span class="text-muted">(Jaccard ${r.jaccard})</span>`;
        } else {
          detail = esc(reasons[r.reason] || r.reason || '');
        }
        return `<tr>
          <td class="vt-mono">${r.row}</td>
          <td class="vt-mono">${esc(r.date_raw)}</td>
          <td>${esc(r.map)}</td>
          <td>${esc(r.commanders)}</td>
          <td>${esc(r.winner)}</td>
          <td class="text-end vt-mono">${fmtDuration(r.duration_sec)}</td>
          <td>${chip(r.fate)} ${detail}</td>
        </tr>`;
      },
    });
    $('f9a-frozen').classList.remove('d-none');
  }

  async function boot() {
    const [audit, log, sheet] = await Promise.all([
      load(vsrData('processed/f9_audit.json')),
      load(vsrData('external/f9_pull_log.json')),
      load(vsrData('external/f9_sheet_audit.json')),
    ]);
    const status = $('f9a-status');
    if (!audit && !sheet) {
      status.textContent = 'No F9 audit data found. Run the pipeline first.';
      return;
    }
    status.classList.add('d-none');
    if (audit) renderLive(audit, log);
    renderLog(log);
    if (sheet) renderFrozen(sheet, audit);
  }

  boot();
})();
