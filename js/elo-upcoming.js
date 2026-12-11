/* js/elo-upcoming.js — the ELO page's Upcoming tab (window.VTUpcoming).
 *
 * Explains the joint commanding-and-fighting model that is in testing
 * (scripts/elo_joint.py, critique/decisions/joint-skill-model.md) in
 * plain words, with the math in collapsed disclosures and a numbered
 * source list. js/elo.js calls render() once KaTeX has loaded.
 *
 * Two kinds of numbers appear here:
 *   - Live: read from data/processed/validation_summary.json, which the
 *     validator rewrites at the end of every pipeline run. Test status
 *     and scores (latest_detail.joint_model), model size (.model),
 *     preview-vs-meter agreement (.agreement), VSR-C accuracy
 *     (latest_detail.vtsr_c) and the faction term (latest_detail.faction_term).
 *   - Dated: quoted from a signed memo or the analysis notes, each with
 *     its citation. They describe a fixed sample and do not move between
 *     runs. Gate: _investigation/check_upcoming_tab.mjs pins them to the
 *     memos and checks every cite key and local source path.
 *
 * No fighting skill is ever shown per player: at a switch it becomes the
 * VSR-T band, and VSR-T is never a number.
 */
(function () {
  'use strict';

  const GH = 'https://github.com/sevsunday/vsr.bz/blob/main/';
  const PUB = '../critique/publications/';
  const MEMO = '../critique/decisions/';

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
  const pct = (x, digits = 0) => (isNum(x) ? (x * 100).toFixed(digits) + '%' : '\u2014');
  const fmtInt = (x) => (isNum(x) ? Math.round(x).toLocaleString('en-US') : '\u2014');
  const fix = (x, digits) => (isNum(x) ? x.toFixed(digits) : '\u2014');
  // "2026-11-26" -> "26 Nov 2026".
  function dayMonthYear(iso) {
    const d = iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00Z') : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  }
  // [200, 300, 400] -> "200, 300 and 400".
  function listAnd(xs) {
    const parts = xs.map(fmtInt);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] || '');
  }

  // ------------------------------------------------------------------
  // Sources. List order sets the numbers. `links` are [label, href];
  // a local copy is the archived file under critique/publications/
  // (scripts/archive_sources.py) or the committed repo file.
  // ------------------------------------------------------------------
  const ORIGINAL = 'original \u2197';
  const SOURCES = [
    // Our research and data.
    { key: 'joint', group: 'ours',
      html: 'VSR (2026). <em>Joint commanding-and-fighting model: pre-registered switch test.</em> Signed 26 Nov 2026. Model, settings, back-test, the rule and the display rule at a switch.',
      links: [['local copy', MEMO + 'joint-skill-model.md'], ['GitHub \u2197', GH + 'critique/decisions/joint-skill-model.md']] },
    { key: 'analysis', group: 'ours',
      html: 'VSR (2026). <em>Next-generation rating analysis</em>, working notes, 20 to 25 Nov 2026. Five passes over 292 rated matches and 508 F9bomber games, with three peer reviews.',
      links: [['GitHub \u2197', GH + '.cursor/plans/vtsr_next-gen_analysis_4d5207d7.plan.md']] },
    { key: 'interim', group: 'ours',
      html: 'VSR (2026). <em>VSR-T interim revision: opponents-only bar, late-demolition trim, lift retired.</em> Signed and shipped 26 Nov 2026.',
      links: [['local copy', MEMO + 'vtsr-t-interim-revision.md'], ['GitHub \u2197', GH + 'critique/decisions/vtsr-t-interim-revision.md']] },
    { key: 'enemy', group: 'ours',
      html: 'VSR (2026). <em>VSR-T enemy-damage refactor.</em> Registered 24 Oct 2026. Why VSR-T is one stat: your share of the lobby&rsquo;s damage to the enemy.',
      links: [['local copy', MEMO + 'vtsr-t-enemy-damage.md'], ['GitHub \u2197', GH + 'critique/decisions/vtsr-t-enemy-damage.md']] },
    { key: 'tterm', group: 'ours',
      html: 'VSR (2026). <em>Balonce meter thug term: pre-registered ablation.</em> Rescore of 25 Nov 2026: counting the commander&rsquo;s own fighting named 65.8% of winners against 62.3% on 292 duels.',
      links: [['local copy', MEMO + 'balonce-meter-t-term.md'], ['GitHub \u2197', GH + 'critique/decisions/balonce-meter-t-term.md']] },
    { key: 'phase6', group: 'ours',
      html: 'VSR (2026). <em>Faction-advantage term in the VSR-C expected score (pre-registered).</em> 4 Oct 2026, on hold.',
      links: [['local copy', MEMO + 'phase-6-faction-advantage-term.md'], ['GitHub \u2197', GH + 'critique/decisions/phase-6-faction-advantage-term.md']] },
    { key: 'critique', group: 'ours',
      html: 'VSR (2026). <em>VSR v5: Both Sides of the Coin.</em> &sect;5.2 (your team&rsquo;s result moves your rating), &sect;7 (faction-based ratings), &sect;13 (the joint model), roadmap item 9.',
      links: [['\u00a75.2', 'analysis/#sec-complaint-2'], ['\u00a77', 'analysis/#sec-faction'], ['\u00a713', 'analysis/#sec-joint'], ['roadmap 9', 'analysis/#roadmap-9']] },
    { key: 'code', group: 'ours',
      html: 'Model, test and study code: <code>scripts/elo_joint.py</code>, <code>scripts/joint_test.py</code>, <code>scripts/study_joint_skill.py</code>, <code>scripts/validate_elo.py</code> (&sect;19 faction, &sect;24 switch test).',
      links: [['elo_joint.py', '../scripts/elo_joint.py'], ['joint_test.py', '../scripts/joint_test.py'],
        ['study_joint_skill.py', '../scripts/study_joint_skill.py'], ['validate_elo.py', '../scripts/validate_elo.py'],
        ['GitHub \u2197', 'https://github.com/sevsunday/vsr.bz/tree/main/scripts']] },
    { key: 'data', group: 'ours',
      html: 'Test data: <code>data/joint_test_ledger.json</code> (every logged prediction, append-only) and <code>data/processed/validation_summary.json</code> (the live numbers on this tab, rewritten every pipeline run).',
      links: [['joint_test_ledger.json', vsrData('joint_test_ledger.json')], ['validation_summary.json', vsrData('processed/validation_summary.json')]] },
    { key: 'f9', group: 'ours',
      html: 'F9bomber&rsquo;s match log: community games from January 2025 on, used for who won only.',
      links: [['F9bomber \u2197', 'https://f9bomber.com'], ['games \u2197', 'https://bz2stats.us/pages/vsr.html']] },
    // Published work.
    { key: 'elo', group: 'pub',
      html: 'Elo, A. E. (1978). <em>The Rating of Chessplayers, Past and Present.</em> Arco.',
      links: [[ORIGINAL, 'https://openlibrary.org/works/OL6807294W']] },
    { key: 'bt', group: 'pub',
      html: 'Bradley, R. A., &amp; Terry, M. E. (1952). Rank analysis of incomplete block designs: I. The method of paired comparisons. <em>Biometrika</em> 39(3/4), 324&ndash;345.',
      links: [[ORIGINAL, 'https://doi.org/10.2307/2334029']] },
    { key: 'davidson', group: 'pub',
      html: 'Davidson, R. R., &amp; Beaver, R. J. (1977). On extending the Bradley&ndash;Terry model to incorporate within-pair order effects. <em>Biometrics</em> 33(4), 693&ndash;702.',
      links: [[ORIGINAL, 'https://doi.org/10.2307/2529467']] },
    { key: 'glicko', group: 'pub',
      html: 'Glickman, M. E. (1999). Parameter estimation in large dynamic paired comparison experiments (Glicko). <em>Applied Statistics</em> 48(3), 377&ndash;394.',
      links: [[ORIGINAL, 'https://doi.org/10.1111/1467-9876.00159'], ['local copy', PUB + '04-glickman-1999-glicko.pdf']] },
    { key: 'glicko2', group: 'pub',
      html: 'Glickman, M. E. (2001). Dynamic paired comparison models with stochastic variances (Glicko-2). <em>Journal of Applied Statistics</em> 28(6), 673&ndash;689.',
      links: [[ORIGINAL, 'https://www.glicko.net/research/dpcmsv.pdf'], ['local copy', PUB + '05-glickman-2001-glicko2.pdf']] },
    { key: 'trueskill', group: 'pub',
      html: 'Herbrich, R., Minka, T., &amp; Graepel, T. (2006). TrueSkill: A Bayesian skill rating system. <em>NIPS 19</em>, 569&ndash;576.',
      links: [[ORIGINAL, 'http://papers.neurips.cc/paper/3079-trueskilltm-a-bayesian-skill-rating-system.pdf'], ['local copy', PUB + '08-herbrich-minka-graepel-2006-trueskill.pdf']] },
    { key: 'trueskill2', group: 'pub',
      html: 'Minka, T., Cleven, R., &amp; Zaykov, Y. (2018). <em>TrueSkill 2: An improved Bayesian skill rating system.</em> Microsoft Research MSR-TR-2018-8.',
      links: [[ORIGINAL, 'https://www.microsoft.com/en-us/research/publication/trueskill-2-improved-bayesian-skill-rating-system/'], ['local copy', PUB + '09-minka-cleven-zaykov-2018-trueskill2.pdf']] },
    { key: 'wenglin', group: 'pub',
      html: 'Weng, R. C., &amp; Lin, C.-J. (2011). A Bayesian approximation method for online ranking. <em>JMLR</em> 12, 267&ndash;300.',
      links: [[ORIGINAL, 'https://jmlr.org/papers/volume12/weng11a/weng11a.pdf'], ['local copy', PUB + '10-weng-lin-2011-bayesian-online-ranking.pdf']] },
    { key: 'openskill', group: 'pub',
      html: 'Joshy, V. (2024). OpenSkill: A faster asymmetric multi-team, multiplayer rating system. <em>JOSS</em> 9(93), 5901.',
      links: [[ORIGINAL, 'https://doi.org/10.21105/joss.05901'], ['local copy', PUB + '11-joshy-2024-openskill.pdf']] },
    { key: 'whr', group: 'pub',
      html: 'Coulom, R. (2008). Whole-History Rating: A Bayesian rating system for players of time-varying strength. <em>Computers and Games 2008</em>, LNCS 5131, 113&ndash;124.',
      links: [[ORIGINAL, 'https://www.remi-coulom.fr/WHR/WHR.pdf'], ['local copy', PUB + '12-coulom-2008-whole-history-rating.pdf']] },
    { key: 'rosenbaum', group: 'pub',
      html: 'Rosenbaum, D. T. (2004). Measuring how NBA players help their teams win. 82games.com. Adjusted plus-minus, mixed with a box-score index.',
      links: [[ORIGINAL, 'https://www.82games.com/comm30.htm'], ['local copy', PUB + '15-rosenbaum-2004-adjusted-plus-minus.pdf']] },
    { key: 'sill', group: 'pub',
      html: 'Sill, J. (2010). Improved NBA adjusted +/&minus; using regularization and out-of-sample testing. <em>MIT Sloan Sports Analytics Conference.</em>',
      links: [[ORIGINAL, 'https://www.sloansportsconference.com/research-papers/improved-nba-adjusted-using-regularization-and-out-of-sample-testing'], ['local copy', PUB + '16-sill-2010-improved-nba-adjusted-plus-minus.pdf']] },
    { key: 'ghimire', group: 'pub',
      html: 'Ghimire, S., Ehrlich, J. A., &amp; Sanders, S. D. (2020). Does regularized adjusted plus minus isolate individual NBA player contributions? <em>PLOS ONE</em> 15(8), e0237920.',
      links: [[ORIGINAL, 'https://doi.org/10.1371/journal.pone.0237920'], ['local copy', PUB + '17-ghimire-ehrlich-sanders-2020-rapm.pdf']] },
    { key: 'cs', group: 'pub',
      html: 'Bober-Irizar, M., Dua, N., &amp; McGuinness, M. (2024). Skill Issues: An analysis of CS:GO skill rating systems. arXiv:2410.02831.',
      links: [[ORIGINAL, 'https://arxiv.org/abs/2410.02831'], ['local copy', PUB + '31-bober-irizar-2024-skill-issues-csgo.pdf']] },
    { key: 'sc2', group: 'pub',
      html: 'Blizzard Entertainment (2016). Patch 3.7: Separate MMR per race. StarCraft II.',
      links: [[ORIGINAL, 'https://news.blizzard.com/en-us/article/20308080/patch-3-7-separate-mmr-per-race'], ['local copy', PUB + '36-blizzard-2016-separate-mmr-per-race.pdf']] },
    { key: 'allegskill', group: 'pub',
      html: 'FreeAllegiance Wiki. AllegSkill: TrueSkill-based ratings with separate skills for commanders and pilots.',
      links: [[ORIGINAL, 'https://www.freeallegiance.org/FAW/index.php/Allegskill'], ['local copy', PUB + '50-freeallegiance-allegskill.pdf']] },
    { key: 'hive', group: 'pub',
      html: 'Unknown Worlds (2020). Introducing Hiveskill 3.0: per-team and commander Hiveskill. Natural Selection 2.',
      links: [[ORIGINAL, 'https://unknownworlds.com/en/news/introducing-hiveskill-3-0-per-team-and-commander-hiveskill-thank-you-moultano'], ['local copy', PUB + '58-unknown-worlds-2020-hiveskill-3-0.pdf']] },
    { key: 'nosek', group: 'pub',
      html: 'Nosek, B. A., &amp; Lakens, D. (2014). Registered Reports: A method to increase the credibility of published results. <em>Social Psychology</em> 45(3), 137&ndash;141.',
      links: [[ORIGINAL, 'https://doi.org/10.1027/1864-9335/a000192'], ['local copy', PUB + '74-nosek-lakens-2014-registered-reports.pdf']] },
    { key: 'chambers', group: 'pub',
      html: 'Chambers, C. D. (2013). Registered Reports: A new publishing initiative at Cortex. <em>Cortex</em> 49(3), 609&ndash;610.',
      links: [[ORIGINAL, 'https://doi.org/10.1016/j.cortex.2012.12.016'], ['local copy', PUB + '75-chambers-2013-registered-reports-cortex.pdf']] },
  ];
  const SOURCE_INDEX = {};
  SOURCES.forEach((s, i) => { SOURCE_INDEX[s.key] = i + 1; });

  // Citation marker: [n] or [n, m], each number scrolls to its source.
  // citeInline() is the same marker on the text baseline (for a
  // "Sources:" line, where a superscript reads oddly).
  function citeMarker(cls, keys) {
    const known = keys.filter((k) => {
      if (SOURCE_INDEX[k]) return true;
      console.warn('[upcoming] unknown source', k);
      return false;
    }).sort((a, b) => SOURCE_INDEX[a] - SOURCE_INDEX[b]);
    const links = known.map(k => `<a href="#up-src-${k}" data-up-cite="up-src-${k}">${SOURCE_INDEX[k]}</a>`);
    return links.length ? `<span class="${cls}">[${links.join(',&nbsp;')}]</span>` : '';
  }
  const cite = (...keys) => citeMarker('vt-elo-cite', keys);
  const citeInline = (...keys) => citeMarker('vt-elo-cite vt-elo-cite--inline', keys);

  function sourcesHtml() {
    const item = (s) => {
      const pills = s.links.map(([label, href]) =>
        `<a class="vt-elo-src-pill" href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`).join('');
      return `<li id="up-src-${s.key}" value="${SOURCE_INDEX[s.key]}">${s.html}${pills}</li>`;
    };
    const ours = SOURCES.filter(s => s.group === 'ours').map(item).join('');
    const pub = SOURCES.filter(s => s.group === 'pub').map(item).join('');
    return `<div class="vt-elo-sources-group">Our research and data</div>
      <ol class="vt-elo-sources">${ours}</ol>
      <div class="vt-elo-sources-group">Published work</div>
      <ol class="vt-elo-sources">${pub}</ol>`;
  }

  // ------------------------------------------------------------------
  // Live pieces.
  // ------------------------------------------------------------------

  // Badge label, tone and one sentence for the switch test's status.
  // Shared with the Does it work? tab so the two always agree.
  function statusOf(jm) {
    const looksAt = (jm && Array.isArray(jm.looks_at) && jm.looks_at.length) ? jm.looks_at : [200, 300, 400];
    const last = looksAt[looksAt.length - 1];
    const n = jm && isNum(jm.duels) ? jm.duels : 0;
    const next = jm && isNum(jm.next_look) ? jm.next_look : looksAt[0];
    const STATUS = {
      not_started: ['Not started', 'ok', 'The rule is written but not signed, so no game counts yet.'],
      running: ['Running', 'info', `${fmtInt(n)} test ${n === 1 ? 'game' : 'games'} logged so far. The next check is at ${fmtInt(next)}.`],
      passed: ['Passed', 'good', 'It predicted clearly better at a check. The switch is being prepared under its own plan.'],
      withdrawn: ['Withdrawn', 'bad', 'It fell clearly behind the frozen formula at a check, so the preview came down.'],
      ended: ['Ended', 'ok', `It did not pass by ${fmtInt(last)} games. Today\u2019s ratings stay.`],
    };
    const hit = STATUS[jm && jm.status];
    return hit
      ? { label: hit[0], tone: hit[1], text: hit[2] }
      : { label: String((jm && jm.status) || 'Unknown'), tone: 'ok', text: '' };
  }

  function statusStripHtml(jm) {
    if (!jm) {
      return `<p class="vt-elo-up-note mb-3">The test&rsquo;s status is not available. Run the pipeline to generate <code>validation_summary.json</code>.</p>`;
    }
    const st = statusOf(jm);
    const m = jm.model && jm.model.available ? jm.model : null;
    const n = isNum(jm.duels) ? jm.duels : 0;
    const value = jm.status === 'running'
      ? `${fmtInt(n)} <span class="vt-elo-up-of">of ${fmtInt(jm.next_look)}</span>`
      : esc(st.label);
    const testCard = `<div class="vt-elo-statcard">
        <div class="vt-elo-stat-head">
          <span class="vt-elo-stat-label">Switch test</span>
          <span class="vt-elo-badge is-${st.tone}">${esc(st.label)}</span>
        </div>
        <div class="vt-elo-stat-value">${value}</div>
        <div class="vt-elo-stat-caption">${st.text}${jm.freeze_date ? ` Only recorded games dated after ${esc(dayMonthYear(jm.freeze_date))} count.` : ''}</div>
      </div>`;
    let modelCard = '';
    if (m) {
      const f9 = (isNum(m.games) && isNum(m.recorded_games)) ? m.games - m.recorded_games : null;
      modelCard = `<div class="vt-elo-statcard">
          <div class="vt-elo-stat-head"><span class="vt-elo-stat-label">Learns from</span></div>
          <div class="vt-elo-stat-value">${fmtInt(m.games)} <span class="vt-elo-up-of">games</span></div>
          <div class="vt-elo-stat-caption">${fmtInt(m.recorded_games)} recorded games and ${fmtInt(f9)} from <a href="https://f9bomber.com" target="_blank" rel="noopener">F9bomber</a>&rsquo;s <a href="https://bz2stats.us/pages/vsr.html" target="_blank" rel="noopener">match log</a>, plus ${fmtInt(m.damage_rows)} damage rows from the recorded games.</div>
        </div>`;
    }
    const updated = m && m.computed_at ? String(m.computed_at).slice(0, 10) : '';
    return `<div class="vt-elo-statgrid">${testCard}${modelCard}</div>
      ${updated ? `<p class="vt-elo-up-note mb-3">Updated ${esc(updated)}. These numbers refresh with every pipeline run.</p>` : ''}`;
  }

  // One plain sentence for the Hadean bonus, built from #19's verdict.
  function factionLineHtml(ft) {
    if (!ft) return 'It is on hold.';
    const n = isNum(ft.n_confirmation) ? ft.n_confirmation : 0;
    const min = isNum(ft.min_confirmation) ? ft.min_confirmation : 60;
    const verdict = String(ft.verdict || '');
    const REASONS = [
      [/worsens confirmation accuracy/, 'it named fewer winners'],
      [/does not improve confirmation log-loss/, 'its win chances were not clearly better'],
      [/magnitude below half/, 'the Hadean edge on new games was less than half the first estimate'],
      [/sign disagrees/, 'the edge pointed the other way'],
    ];
    const clauses = (ft.reasons || []).map((r) => {
      const hit = REASONS.find(([re]) => re.test(r));
      return hit ? hit[1] : null;
    }).filter(Boolean);
    const games = `the ${fmtInt(n)} games played since then between different factions`;
    if (verdict === 'PROMOTE-CANDIDATE') return `On ${games} it passes its rule. Switching it on needs a sign-off.`;
    if (verdict === 'DISCARD') return `On ${games} the edge pointed the other way, so it is being dropped.`;
    if (verdict.startsWith('HOLD (sample')) return `It needs ${fmtInt(min)} games between different factions, and ${fmtInt(n)} have been played. It stays on hold.`;
    if (verdict === 'NOT YET TESTABLE') return 'Too few games between different factions have been played to test it.';
    if (verdict === 'HOLD' && clauses.length) {
      const list = clauses.length > 1 ? `${clauses.slice(0, -1).join(', ')} and ${clauses[clauses.length - 1]}` : clauses[0];
      return `On ${games}, ${list}. It stays on hold.`;
    }
    return 'It is on hold.';
  }

  // Score table once test games exist: new model, frozen formula, live.
  function runningHtml(jm) {
    const run = jm && jm.running;
    if (!run || !isNum(run.n) || !run.n) {
      const from = jm && jm.freeze_date ? dayMonthYear(jm.freeze_date) : 'the sign-off';
      return `<p class="vt-elo-up-note">No test game has been logged yet. Scores appear here once recorded games dated after ${esc(from)} come in.</p>`;
    }
    const gapLine = isNum(run.gain)
      ? `<p class="vt-elo-up-note">So far the new model is ${run.gain >= 0 ? 'ahead of' : 'behind'} the frozen formula by ${fix(Math.abs(run.gain), 3)} log-loss, give or take ${fix(run.gain_se, 3)}. A check needs a lead of at least ${fix(jm.pass_se, 1)} times that margin.</p>`
      : '';
    const looks = (jm.looks || []).map((lk) => {
      const res = lk.passed ? 'passed' : lk.withdraw ? 'withdrawn' : lk.over_confident ? 'over-confident' : 'not passed';
      return `<li>Check at ${fmtInt(lk.look)} games: ${res} (lead ${fix(lk.gain, 3)}, ${fix(lk.z, 1)} standard errors).</li>`;
    }).join('');
    return `<table class="vt-elo-gap-table">
        <thead><tr><th>On the ${fmtInt(run.n)} test games so far</th><th class="text-end">New model</th><th class="text-end">Formula on 25 Nov</th><th class="text-end">Today&rsquo;s formula</th></tr></thead>
        <tbody>
          <tr><td>Favorite won</td><td class="text-end">${pct(run.accuracy_joint, 1)}</td><td class="text-end">${pct(run.accuracy_baseline, 1)}</td><td class="text-end">${pct(run.accuracy_live, 1)}</td></tr>
          <tr><td>Log-loss (lower is better)</td><td class="text-end">${fix(run.log_loss_joint, 3)}</td><td class="text-end">${fix(run.log_loss_baseline, 3)}</td><td class="text-end">${fix(run.log_loss_live, 3)}</td></tr>
        </tbody>
      </table>
      ${gapLine}
      ${looks ? `<ul class="vt-elo-up-list vt-elo-up-note">${looks}</ul>` : ''}`;
  }

  // ------------------------------------------------------------------
  // Render.
  // ------------------------------------------------------------------

  function render(pane, ctx) {
    if (!pane) return;
    const v = (ctx && ctx.validation) || null;
    const ld = (v && v.latest_detail) || {};
    const jm = (ld.joint_model && ld.joint_model.available) ? ld.joint_model : null;
    const agr = (jm && jm.agreement && jm.agreement.available) ? jm.agreement : null;
    const ft = (ld.faction_term && ld.faction_term.available) ? ld.faction_term : null;
    const vc = (ld.vtsr_c && ld.vtsr_c.available) ? ld.vtsr_c : null;
    const E = window.VTSRExplain;
    const eq = (tex) => {
      const html = E && E.eqHtml ? E.eqHtml(tex) : null;
      return html ? `<div class="text-center my-2" style="overflow-x: auto;">${html}</div>` : '';
    };
    const details = (summary, inner) => (E && E.mathDetailsHtml ? E.mathDetailsHtml(summary, inner) : '');
    const looksAt = (jm && Array.isArray(jm.looks_at) && jm.looks_at.length) ? jm.looks_at : [200, 300, 400];
    const lastLook = looksAt[looksAt.length - 1];
    const passSe = jm && isNum(jm.pass_se) ? jm.pass_se : 2.0;
    const guardSe = jm && isNum(jm.guard_se) ? jm.guard_se : 2.0;
    const withdrawSe = jm && isNum(jm.withdraw_se) ? jm.withdraw_se : 2.0;
    const signedOn = jm && jm.freeze_date ? dayMonthYear(jm.freeze_date) : '26 Nov 2026';
    const m = jm && jm.model && jm.model.available ? jm.model : null;

    // Dated numbers below come from the memos named in each cite (the
    // check script pins them): joint-skill-model.md "What was already
    // seen" and the switch test; vtsr-t-interim-revision.md results;
    // the analysis notes' findings; critique §7.
    const vcLine = vc && isNum(vc.accuracy)
      ? `VSR-C names <strong>${pct(vc.accuracy)}</strong> of winners on ${fmtInt(vc.n_scored)} duels. We estimate no rating that looks only at commanders can pass about 65%.${cite('analysis')} The rest has to come from the fighters.`
      : `VSR-C is close to the about 65% of winners we estimate any rating that looks only at commanders can reach.${cite('analysis')} The rest has to come from the fighters.`;

    const agreeLine = agr
      ? `On ${fmtInt(agr.n)} recorded games the two readings differ by ${fmtInt(agr.gap_points)} points of win chance or more <strong>${pct(agr.gap_share)}</strong> of the time and name a different favorite <strong>${pct(agr.flip_share)}</strong> of the time. That is why it is a labelled second reading and not a silent swap.`
      : 'It often disagrees with the meter, which is why it is a labelled second reading and not a silent swap.';

    const ftDetails = ft ? details('The numbers', `
        <p class="mb-2">The term gives Hadean a fixed +60 commander-rating head start in VSR-C&rsquo;s win formula, like the first-move edge in chess rating models.${cite('davidson')} It was frozen on ${esc(dayMonthYear(ft.since) || '4 Oct 2026')} and is judged only on games after that day.${cite('phase6')}</p>
        <table class="vt-elo-gap-table">
          <tbody>
            <tr><td>Games between different factions since then</td><td class="text-end">${fmtInt(ft.n_confirmation)} <span class="text-muted">(needs ${fmtInt(ft.min_confirmation)})</span></td></tr>
            <tr><td>Winners named, with the term against without</td><td class="text-end">${isNum(ft.accuracy_delta) ? `${ft.accuracy_delta >= 0 ? '+' : '&minus;'}${Math.abs(ft.accuracy_delta * 100).toFixed(1)} points` : '\u2014'}</td></tr>
            <tr><td>Log-loss improvement (above 0 is better)</td><td class="text-end">${isNum(ft.log_loss_delta) ? `${ft.log_loss_delta >= 0 ? '+' : '&minus;'}${Math.abs(ft.log_loss_delta).toFixed(4)}` : '\u2014'}</td></tr>
            <tr><td>Status</td><td class="text-end">${esc(ft.verdict || '\u2014')}</td></tr>
          </tbody>
        </table>
        <p class="mb-0 mt-2">To switch on it must improve log-loss by at least 0.005 and name no fewer winners, and a fresh fit on the new games must keep at least half of the first estimate.</p>`) : '';

    pane.innerHTML = `<div class="vt-elo-doc vt-elo-up">
      ${statusStripHtml(jm)}

      <section class="vt-vtsr-doc-section">
        <h6>The short version</h6>
        <p class="mb-0">We are testing one model that rates every player on two skills: <strong>commanding</strong> and <strong>fighting</strong>. It learns both from who won and from how your damage compared with your own teammates&rsquo;. It changes no rating today. If it predicts new games clearly better than today&rsquo;s formula, it replaces VSR-T and VSR-C together.${cite('joint')}</p>
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>Today and the new model</h6>
        <table class="vt-elo-gap-table vt-elo-up-compare">
          <thead><tr><th></th><th>Today</th><th>New model</th></tr></thead>
          <tbody>
            <tr><td>What a game tells it</td><td>VSR-T: your damage. VSR-C: the commanders&rsquo; win or loss.</td><td>Who won, for everyone on the team, plus your damage.</td></tr>
            <tr><td>Your damage is compared with</td><td>The whole lobby. Since 26 Nov your bar is set by the other team.</td><td>Your own teammates.</td></tr>
            <tr><td>Does winning count?</td><td>Not for VSR-T. Only for commanders, in VSR-C.</td><td>Yes, for every player on the team.</td></tr>
            <tr><td>The commander&rsquo;s own fighting</td><td>Not part of VSR-C.</td><td>Counts. The commander is one of the team&rsquo;s fighters.</td></tr>
            <tr><td>Faction</td><td>Can tilt VSR-T when the teams play different factions.</td><td>Cannot tilt fighting skill. Teammates share a faction.</td></tr>
            <tr><td>Old games</td><td>Each game moves the rating once, in order.</td><td>Every game is refit each run. Skill can change from one quarter of the year to the next.</td></tr>
            <tr><td>What you see</td><td>A VSR-T band and a VSR-C number.</td><td>The same, if it passes.</td></tr>
          </tbody>
        </table>
        <p class="vt-elo-up-note">Sources: ${citeInline('joint', 'enemy', 'interim', 'analysis')}</p>
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>Why change</h6>
        <p class="mb-2">VSR-T and VSR-C see the same players and don&rsquo;t share what they learn.${cite('analysis')}</p>
        <ul class="vt-elo-up-list">
          <li><strong>The team result leaks into VSR-T.</strong> Win or loss explained 23% of a thug&rsquo;s score, and 14% since the 26 Nov fixes.${cite('interim')} Comparing you only with your teammates removes it, because the result is the same for everyone on a team.${cite('analysis')}</li>
          <li><strong>VSR-C leaves out the commander&rsquo;s own fighting.</strong> It affects the result at least as much as a thug&rsquo;s fighting does.${cite('analysis', 'tterm')}</li>
          <li><strong>Damage is quick evidence.</strong> One game&rsquo;s damage says about as much about a thug as 28 results. After 10 games damage already ranks thugs close to their long-run effect on winning; win rate does not.${cite('analysis')}</li>
          <li>${vcLine}</li>
        </ul>
        <p class="mb-0">On the 252 recorded games played before the test, the new model named <strong>67.9%</strong> of winners against <strong>62.7%</strong> for the formula then in use.${cite('joint')} Those games also helped choose its settings, so they don&rsquo;t count. Only games played after the sign-off do.</p>
        ${details('Already fixed on 26 Nov', `
          <p class="mb-2">Three VSR-T rules changed on 26 Nov to narrow the leak until this test ends.${cite('interim')}</p>
          <ul class="vt-elo-up-list">
            <li>Your bar is set by the other team only. Before, strong teammates lowered it and weak ones raised it.</li>
            <li>Building damage in the last three minutes is left out. It was 8.5% of a winning thug&rsquo;s enemy damage and 1.9% of a losing thug&rsquo;s.</li>
            <li>The low-tier lift is retired. With the first two fixes in place it made predictions worse.</li>
          </ul>
          <p class="mb-0">The team result&rsquo;s share of a thug&rsquo;s score fell from 23% to 14%, and split-half agreement rose from 0.957 to 0.983. The rule was written after these numbers were seen, so a forward check runs once 40 more decided games are in.</p>`)}
        ${details('The back-test in full', `
          <p class="mb-2">252 recorded duels after the first 40, out of 800 games (292 recorded) and 2,465 damage rows.${cite('joint', 'code')}</p>
          <table class="vt-elo-gap-table">
            <thead><tr><th>Model</th><th class="text-end">Log-loss</th><th class="text-end">Winners named</th></tr></thead>
            <tbody>
              <tr><td>New model, frozen settings</td><td class="text-end">0.5886</td><td class="text-end">67.9%</td></tr>
              <tr><td>The win formula then in use</td><td class="text-end">0.6280</td><td class="text-end">62.7%</td></tr>
              <tr><td>One fixed skill per player, with damage</td><td class="text-end">0.5910</td><td class="text-end">67.9%</td></tr>
              <tr><td>One fixed skill per player, results only</td><td class="text-end">0.6127</td><td class="text-end">68.7%</td></tr>
            </tbody>
          </table>
          <p class="mb-0 mt-2">Log-loss measures how far off the stated win chances were, and lower is better. The last two rows show what damage adds: sharper chances, about the same picks.</p>`)}
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>How it works</h6>
        <ul class="vt-elo-up-list">
          <li><strong>Before a game.</strong> Each side&rsquo;s strength is its commander&rsquo;s commanding skill plus the average fighting skill of everyone on the side, commander included. The stronger side is the favorite. TrueSkill builds team strength from its players the same way.${cite('trueskill')}</li>
          <li><strong>Who won</strong> counts for the whole team at once, as basketball&rsquo;s adjusted plus-minus rates players from team results.${cite('rosenbaum', 'sill')}</li>
          <li><strong>Damage splits the credit.</strong> After a recorded game each thug&rsquo;s damage to the enemy is compared with their teammates&rsquo;. A commander is compared the same way, with an allowance for time at base. TrueSkill 2 added in-game stats to TrueSkill in the same spirit.${cite('trueskill2')}</li>
          <li><strong>Over time.</strong> Skill can drift from one quarter of the year to the next, fighting faster than commanding. A 2025 game is judged with 2025 skills and keeps its full weight. This is Whole-History Rating.${cite('whr')} These quarters are the model&rsquo;s time step, not seasons. A season on the VSR-T and VSR-C ladders is a calendar half-year, so each one spans two quarters.</li>
          <li><strong>F9bomber&rsquo;s games</strong> count for who won. They carry no damage.${cite('f9')}</li>
        </ul>
        ${details('The math: who is favored', `
          ${eq('\\operatorname{logit} P(\\text{team 1 wins}) \\;=\\; C_1 - C_2 \\;+\\; \\overline{F}_1 - \\overline{F}_2')}
          <p class="mb-0"><em>C</em> is commanding skill: what a commander adds beyond their own fighting. <em>F&#772;</em> is the average fighting skill of a side&rsquo;s fighters, its rated thugs plus its commander. Skills are in logit units, and one unit is about 174 Elo points. There is no faction, map or headcount term. Uneven sides use the average of the fighters present.${cite('joint', 'bt')}</p>`)}
        ${details('The math: how damage is scored', `
          ${eq('v \\;=\\; \\ln(\\text{enemy damage} + 100) \\;-\\; \\text{team average}')}
          ${eq('v_{\\text{thug}} \\sim \\mathcal{N}\\!\\left(0.12\\,\\bigl(F - \\overline{F}_{\\text{thugs}}\\bigr),\\ \\sigma\\right) \\qquad v_{\\text{cmdr}} \\sim \\mathcal{N}\\!\\left(0.12\\,\\bigl(F - \\overline{F}_{\\text{thugs}}\\bigr) + o_{\\text{player}} + \\mu,\\ \\sigma_c\\right)')}
          <p class="mb-0">Each recorded game of at least 240 seconds gives one row per player with enemy damage above zero, as long as two thugs on the team dealt damage. Because every row is measured against its own team, the result, the faction and the commander&rsquo;s supply cancel out. A commander&rsquo;s row adds a personal offset <em>o</em>, shrunk toward the group. The noise &sigma; depends on team size and match length, measured on 1,844 thug rows and 510 commander rows.${cite('joint')}</p>`)}
        ${details('The math: skill over time and the fit', `
          <p class="mb-2">In a player&rsquo;s first quarter, <em>C</em> starts near 0 with spread 0.75 and <em>F</em> near 0 with spread 2.0. Each later quarter takes a random step with spread 0.055 for <em>C</em> and 0.40 for <em>F</em>, which is 0.11 and 0.8 a year.${cite('joint', 'whr')}</p>
          <p class="mb-2">The fit is maximum a posteriori, by Newton steps with step-halving. The objective is strictly convex, so there is one answer. Each game&rsquo;s win chance comes from a fit on earlier games only.${cite('code')}</p>
          <p class="mb-0">The settings are frozen (hash <code>6b38185d5538c351</code>). Changing any of them restarts the test.${m ? ` Today the fit has ${fmtInt(m.parameters)} parameters and the current block is ${esc(m.current_block || '\u2014')}.` : ''}</p>`)}
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>What about factions?</h6>
        <p class="mb-2"><strong>Partly.</strong> Players asked for faction-based ratings.${cite('critique')}</p>
        <ul class="vt-elo-up-list">
          <li><strong>Fixed:</strong> faction can no longer push your fighting skill up or down. Your damage is only compared with teammates, and teammates always play the same faction.${cite('analysis')}</li>
          <li><strong>Not changed:</strong> who is favored has no faction term.${cite('joint')} If a faction wins more than skill explains, the model credits that edge to the players on it, mostly the commanders who pick it, as VSR-C does today.</li>
          <li><strong>The Hadean bonus</strong> for VSR-C has been on test since ${esc(dayMonthYear(ft && ft.since) || '4 Oct 2026')}. ${factionLineHtml(ft)}${cite('phase6')}</li>
          <li><strong>No separate ladder per faction.</strong> Split three ways in October, a player had a median of 9 games per faction.${cite('critique')} StarCraft II keeps a rating per race, but there each player picks their own race.${cite('sc2')} Natural Selection 2 adds a small per-side bias to each player&rsquo;s skill instead.${cite('hive')}</li>
        </ul>
        ${ftDetails}
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>How we&rsquo;ll know it works</h6>
        <p class="mb-2">The rule was signed on ${esc(signedOn)}, before any test game was played.${cite('joint')} Writing the rule first is called pre-registration.${cite('nosek', 'chambers')}</p>
        <ul class="vt-elo-up-list">
          <li>Only recorded games played after that day count. For each one we log three win chances when it is rated: the new model&rsquo;s, the formula as it stood on 25 Nov (frozen, so it can&rsquo;t move mid-test) and today&rsquo;s formula. A logged entry is never changed.${cite('data')}</li>
          <li>We check at ${listAnd(looksAt)} games. It passes if it beats the frozen formula by a clear margin, isn&rsquo;t over-confident, and beats today&rsquo;s formula too.</li>
          <li>If it falls clearly behind, the preview comes down. At ${fmtInt(lastLook)} games the test ends either way.</li>
          <li>At about 80 recorded games a month, the checks fall roughly 2.5, 4 and 5 months after sign-off.${cite('joint')}</li>
        </ul>
        ${runningHtml(jm)}
        ${details('The math: the pass rule', `
          <p class="mb-2">For each test game, take the frozen formula&rsquo;s log-loss minus the new model&rsquo;s. Positive means the new model&rsquo;s chance was closer. A check passes when all three hold:</p>
          <ol class="vt-elo-up-list">
            <li>The average gain is at least ${fix(passSe, 1)} standard errors above zero.</li>
            <li>It is not over-confident: the slope of the results on its log-odds is not more than ${fix(guardSe, 1)} standard errors below 1.</li>
            <li>It is also ahead of today&rsquo;s formula on the same games.</li>
          </ol>
          <p class="mb-0">It is withdrawn if it is ${fix(withdrawSe, 1)} standard errors behind at a check. If the two are truly equal it passes 5% of the time. If the new model is truly better by 0.03 or 0.04 log-loss, it passes 56% or 77% of the time.${cite('joint')}</p>`)}
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>Where you see it now</h6>
        <p class="mb-2">Under the Balonce meter on a match&rsquo;s Outcome card, on the match Elo tab and on Tools, as the line <em>New model (in testing)</em>. It changes no rating, band or Suggest pick.</p>
        <p class="mb-2">${agreeLine}</p>
        <p class="mb-0"><strong>If it passes,</strong> the meter, the VSR-T bands and VSR-C switch together. VSR-T stays a band: fighting skill is scaled so regulars keep today&rsquo;s spread. VSR-C would also count a commander&rsquo;s own fighting.${cite('joint')}</p>
        ${details('The math: the display rule at a switch', `
          <p class="mb-2">VSR-T band: fighting skill is mapped by a straight line, chosen so players with 25 or more rated matches keep the mean and spread of the VSR-T that is live that day. The band rules then apply as today.</p>
          ${eq('\\text{VSR-C} \\;=\\; 1500 + 173.72\\,\\bigl(C + F/5\\bigr)')}
          <p class="mb-0">Commanding skill plus the commander&rsquo;s own share of a five-fighter team, on the Elo scale. The meter uses <em>C</em> and <em>F</em> with the real team sizes.${cite('joint')}</p>`)}
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>Other rating systems</h6>
        <p class="mb-0">Each piece of the new model comes from published work.</p>
        ${details('The rating systems side by side', `
          <table class="vt-elo-gap-table vt-elo-up-systems">
            <thead><tr><th>System</th><th>What it does</th><th>Here</th></tr></thead>
            <tbody>
              <tr><td>Elo (1978)${cite('elo')}</td><td>One number per player. The win chance comes from the gap, and an upset moves it more.</td><td>VSR-C and VSR-T use it today. The new model keeps its win curve.</td></tr>
              <tr><td>Bradley&ndash;Terry (1952)${cite('bt')}</td><td>The paired-comparison model behind Elo&rsquo;s formula.</td><td>The new model&rsquo;s win side is Bradley&ndash;Terry on team strength.</td></tr>
              <tr><td>Glicko, Glicko-2 (1999, 2001)${cite('glicko', 'glicko2')}</td><td>Adds an uncertainty that shrinks with games and grows with time away.</td><td>Today the move speed falls with games. In the new model uncertainty grows between quarters.</td></tr>
              <tr><td>TrueSkill (2006)${cite('trueskill')}</td><td>Bayesian team rating. A team&rsquo;s strength is the sum of its players.</td><td>Team strength comes from every fighter, commander included. It uses the average, so uneven sides compare fairly.</td></tr>
              <tr><td>TrueSkill 2 (2018)${cite('trueskill2')}</td><td>Adds in-game stats. It named 68% of Halo 5 winners, against 52% for TrueSkill.</td><td>Damage against teammates is the in-game stat.</td></tr>
              <tr><td>OpenSkill, Weng&ndash;Lin (2011, 2024)${cite('wenglin', 'openskill')}</td><td>Fast TrueSkill-style updates for teams of any size, one game at a time.</td><td>Not used. The new model refits every game on each run.</td></tr>
              <tr><td>Whole-History Rating (2008)${cite('whr')}</td><td>Fits all games at once and lets skill drift over time.</td><td>Skills step by calendar quarter.</td></tr>
              <tr><td>Adjusted plus-minus (2004, 2010)${cite('rosenbaum', 'sill', 'ghimire')}</td><td>Rates players from team results while they played, accounting for teammates and opponents. Shrinkage keeps small samples near average.</td><td>The win side works this way. Rosenbaum also mixed in a box-score index, as damage is here.</td></tr>
              <tr><td>AllegSkill, Hiveskill 3.0${cite('allegskill', 'hive')}</td><td>Games like ours, part shooter and part strategy, that rate commanders apart from players. Hiveskill 3.0 drops a commander&rsquo;s player skill from the prediction.</td><td>Two skills per player, and the commander&rsquo;s fighting stays in.</td></tr>
            </tbody>
          </table>
          <p class="mb-0 mt-2">For scale, TrueSkill and Glicko-2 name about 63% of winners in professional CS:GO.${cite('cs')}</p>`)}
      </section>

      <section class="vt-vtsr-doc-section">
        <h6>Sources</h6>
        ${sourcesHtml()}
      </section>
    </div>`;

    wireCites(pane);
  }

  // Cite markers scroll to their source without touching the URL, so the
  // ?tab= routing and Back history stay clean.
  function wireCites(root) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.querySelectorAll('[data-up-cite]').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const li = document.getElementById(a.dataset.upCite);
        if (!li) return;
        li.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
        li.classList.add('is-flash');
        window.setTimeout(() => li.classList.remove('is-flash'), 1600);
      });
    });
  }

  window.VTUpcoming = {
    render,
    statusOf,
    SOURCES,
    // For _investigation/check_upcoming_tab.mjs.
    _testables: { factionLineHtml },
  };
})();
