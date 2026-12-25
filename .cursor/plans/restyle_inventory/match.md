# Match dashboard feature inventory (`matches/index.html` + `js/app.js`)

- Tabs: 10 (you, overview, economy, elo, combat, rivalries, weapons, positioning, storyline, replay) + 1 browse view (gallery, no `?match=`) + community (F9bomber) mode of the same shell.
- Charts: 18 `new Chart(` call sites drawing 21 fixed canvases + N rivalry mini doughnuts + fullscreen re-renders; 2 raw-canvas heatmap kinds (not Chart.js).
- Tables: 8 (leaderboard, accuracy, 2 heatmap matrices, movement leaderboard, build log, per-ship combat, weapon breakdown).
- Dialogs: 8 modals (6 in shell + About + Who-are-you) + 1 inline error panel + 3 floating menus/popovers (player filter menu, Settings gear panel, heatmap hover tip) + chart tooltip layer.
- URL params: 24 (22 live, 1 retired `outcome`, 1 dev `scrapchart`); no hash use. Storage: 13 localStorage + 1 sessionStorage keys live (+7 legacy keys removed, 1 cookie, 1 Cache Storage bucket). Shortcuts: 8 page bindings + 3 generic ink-bs groups.

Line numbers are for this worktree at the time of writing. "app" = `js/app.js`, "html" = `matches/index.html`.
Items marked (unverified) were inferred from outline greps, not read line by line.


## Ticked in package B2

How each line was checked:

- Lines that name an element by `#id`: the element is present on the restyled page (all 10 tabs, the browse view, the single-player filter and the match-not-found panel were opened by script).
- Every other line (logic, URL parameters, storage keys, shortcuts, data rules): the code behind it was not changed in B2. Only stylesheets, colour sources and the chart engine changed.
- Structure: `scripts/restyle_check.mjs --only match --diff a3` in dark and light at 1440 and 390 wide: 0 differences, 0 page errors.
- Chart features: `scripts/restyle_charts.mjs`: 22 of 22 pass (hover readout, wheel zoom, drag box, Shift+drag pan, reset, linked lanes, series on and off, click a point, pinch, one-finger pan).

Not kept: the theme menu (replaced by the dark/light switch, by design). The ring histogram fullscreen still shows no chart, as before the restyle.

Changed on purpose: team 2 now wears one ink everywhere (it was green in some charts and purple in others); player series use eight inks instead of six.

---

## 0. Scripts and styles loaded (true list from the shell)

- [x] Head: `js/theme-boot.js`; `vendor/katex/katex.min.js` (defer)
- [x] `js/ink-bs.js` (Bootstrap replacement: modal, dropdown, tab, tooltip, collapse)
- [x] `vendor/chartjs/chart.umd.min.js`, `hammer.min.js`, `chartjs-plugin-zoom.umd.min.js` (v2.2.0) -> replaced by `js/ink/chart.js` (own engine; same features, see `scripts/restyle_charts.mjs`)
- [x] `js/data-root.js`, `theme.js`, `world-clocks.js`, `vtstats-fx.js`, `charts.js`, `charts-radar.js`, `video-links.js`, `storyline.js`, `vtsr-display.js`, `match-elo.js`, `match-you.js`, `balonce-meter.js`, `community-match.js`, `positioning-charts.js`, `highlights-render.js`, `bz2api.js`, `live-session-card.js`, `active-game-indicator.js`, `cursor-settings.js`, `replay-quality.js?v=rqsite2` (module), `vtsr-explainers.js`, inline boot-error handler, `js/app.js`
- [x] Injected at runtime by `js/cursor-settings.js:558-559`: `who.js`, `presence.js` (presence skipped when framed)
- [x] NOT on this page: `perf-ui.js`, `players-tab.js`, the meta charts in `charts.js:1384-1796`
- [x] `vtsr-explainers.js` is loaded but nothing on this page opens its methodology modal (only `js/elo.js` calls it)
- [x] CSS: ink-bs, bootstrap-icons, theme-system, main, layout, vtstats-theme, ink, ink-alias, replay-quality, gw, matches, katex
- [x] `<base href="../">` so all links resolve from site root

## 1. Page frame

### 1.1 Header / navbar (`header.vt-site-header`, sticky)
- [x] Brand link `#brand-home`
- [x] Live game indicator `#vt-active-game`: LIVE pill `#vt-active-game-pill`, `#vt-active-game-join` "Join", GameWatch link opening `#gamewatch-modal` (`js/active-game-indicator.js`; polls, pauses on `visibilitychange`)
- [x] "2026 Wrapped" button
- [x] Burger toggling `#topnav-collapse`
- [x] Upload link `https://upload.vsr.bz/`
- [x] Dropdown Matches (`#nav-matches-toggle`): `#nav-matches-browse` (matches/), `#nav-matches-recent` (matches/?match=latest)
- [x] Dropdown ODF: ODF Browser, Build Trees, ODF Guide, Weapons
- [x] Dropdown Models: Game Models, LEGO, Game Explorer
- [x] Maps link
- [x] Dropdown Players: Players, ELO, Meta, Wrapped
- [x] Dropdown Tools (`data-vt-tools-live`): Live Lobby, Game Watch, Discord Time, YouTube, Discord Invite, Record Stats, Beta Versions, Port Forwarding
- [x] Theme mode toggle `[data-mode-toggle]`
- [x] World clocks strip `.vt-world-clocks`: Local (hidden), Los Angeles, Chicago, New York, Berlin, Sydney (city, time, offset)
- [x] Presence pill / who pill painted by `who.js` + `presence.js` ("You · name" / "Set who you are")

### 1.2 Settings gear (built by `js/cursor-settings.js:398-460`)
- [x] Gear button "Settings" (dropdown, auto-close outside); closes when About / replay-quality modal opens
- [x] "About" item `#vt-settings-about` -> `#about-modal`
- [x] "This page" section holding relocated `[data-vt-page-control]` nodes: `#share-url-btn` "Share", `#live-sync-toggle` "Live sync", `#replay-quality-btn` "Replay quality"
- [x] Who block (`who.js:256-268`): `#vt-who-open` (`#vt-who-label` "Set who you are" / "You · name"), `#vt-who-clear` "Clear"
- [x] "Custom cursor": switch `#vt-cursor-enable` "Enable BZCC cursor"; slider `#vt-cursor-size` (+`#vt-cursor-size-val`, step 5); slider `#vt-cursor-speed` (+`#vt-cursor-speed-val`, 0-100, hints Slow/Fast); `#vt-cursor-reset` "Reset to defaults"
- [x] Custom cursor itself follows mouse, hides on document leave and on pointer lock

### 1.3 Share and live sync
- [x] Share copies the full share URL (Clipboard API, hidden-textarea fallback) and flashes success/error icon for 1500 ms (app 475-523)
- [x] Live sync toggle: on = URL tracks state (catches up with replaceState); off = URL left as is; persisted in `vt-url-sync`
- [x] `window.vtSyncShareUrl`, `window.vtOpenReplayAtTick`, `window.vtRefreshOutcomeRoster`, `window.VTMapRegistry` globals stay available

### 1.4 Boot preloader `#loading`
- [x] Title `#vt-boot-title`: "Loading match data" -> "Rendering" -> "Could not load" / "Dashboard script failed"
- [x] Log `#vt-boot-log` rows: "Match index · matches.json", "Map catalog · map-registry.json" ("Map catalog · unavailable"), "Ratings and links", "Ratings · elo_history.json" ("… · unavailable"), "Match · <name> · <file>" with "· downloading <bytes>" / "· parsing"
- [x] Render rows: "Rendering overview", "Opening matches", "Rendering F9bomber game"
- [x] Inline handler writes an error row when app.js throws while `#loading` is visible

### 1.5 Match banner `#match-info`
- [x] Void banner `#match-void-banner`: "This match is void. It is excluded from ratings and career stats."
- [x] Map thumbnail button `#info-map-thumb-btn` (tooltip "View map details") -> `#map-info-modal`
- [x] Match picker trigger `#match-picker-trigger` (`#trigger-name`, `#trigger-badge` = active picker filter count, `#trigger-sub`)
- [x] `#info-duration`, `#info-players`, `#info-submitter`
- [x] `#info-raw-link` "View Raw Data" (raw/?match=id)
- [x] `#info-map-link` "View Map Page" (map/<key>/; hidden without a map key)
- [x] `#info-f9-link` (`#info-f9-link-text` "F9 Match Log" / "Logged by F9bomber")
- [x] `#info-video-cell`: single `#info-video-link` "Watch VOD" or dropdown `#info-video-dropdown` + `#info-video-menu` for several VODs
- [x] Document title "VSR" (match) / "VSR — Matches" (gallery)

### 1.6 Global filter bar `#filter-bar`
- [x] Segmented `#filter-mode`: `data-filter-mode` all / team / player ("All Players", "Team", "Player")
- [x] `#filter-team-select` (Team 1 / Team 2)
- [x] `#filter-player-picker` / `#filter-player-btn` "Select players…" -> floating `#filter-player-menu` appended to body (checkbox rows with team dots)
- [x] `#filter-clear`
- [x] `#filter-persist-toggle` "Persist across matches"
- [x] Filter change re-renders every filter-aware panel inside a view transition; URL wins on first load
- [x] Match-global (never filtered): economy, elo (filter only preselects a player), storyline, highlights, Balonce/outcome read, vehicle kills, For you

### 1.7 Tab strip `#match-tabs`
- [x] tab-you "For you" (li `#tab-you-li` hidden unless followed player is in the match)
- [x] overview
- [x] economy (li `#tab-economy-li` hidden unless resource/build data)
- [x] elo
- [x] combat
- [x] rivalries
- [x] weapons "Weapons & Accuracy"
- [x] positioning "Movemint"
- [x] storyline (li hidden unless the match has a storyline block)
- [x] replay "3D Replay"
- [x] Lazy render per tab on `shown.bs.tab` (`registerTabRenderer`); charts destroyed/rebuilt via `activeCharts`
- [x] Tab change writes `?tab=`; arrow/Home/End keys move between tabs (ink-bs)

### 1.8 Fullscreen card modal `#fullscreen-modal` (registry at app 7278)
- [x] Fullscreen button on each card header
- [x] Chart re-render into `modal-chart-canvas`: section-timeline, section-weapon-meta, section-economy-scrap, section-player-weapons, section-weapon-accuracy, section-weapon-range, section-vehicle-kills, section-rivalry-radar, section-faction-radar, section-combined-heatmap
- [x] DOM re-render: section-economy-pools (`modal-economy-pools-t1/-t2`, own linked zoom), section-economy-loose (`modal-economy-loose-chart` + caption), section-heatmap-grid (hi-res, DPR up to 3)
- [x] Body clone with canvases stripped: section-faction, section-leaderboard, section-kill-feed, section-snipe-feed, section-rivalries, section-heatmap, section-kill-heatmap, section-accuracy, section-movement-leaderboard, section-ring-histogram (so ring histogram fullscreen shows no chart today)

### 1.9 Shared chart behaviour
- [x] External HTML tooltip `.vt-chart-tooltip` for every chart (`glassTooltipConfig`, `js/charts.js:47-154`; options `vtMaxWidth`, `vtAlign:'above'`)
- [x] Global `vtShadow` plugin (`js/vtstats-fx.js:135/153`); radar opts out
- [x] Theme switch re-applies chart defaults (`applyThemeDefaults`)

## 2. Browse view (gallery, `matches/` with no `?match=`)

- [x] `#matches-gallery`: h1 "Matches", slots `#vt-matches-search`, `-summary`, `-filters`, `-grid`, `-empty`
- [x] Same picker controls as the modal, mounted in-page (`mountPickerIn`); see section 13.1
- [x] Cards `a.vt-match-picker-card`: thumbnail or placeholder, name, VOD mark (tooltip "YouTube VOD"), Void chip, F9bomber chip / F9 tag (tooltips), you-mark ("You commanded/played this match"), date, "duration · Np", leaders with faction letter I/S/H and winner class/title
- [x] Plain click loads the match in-page; modified click follows the href
- [x] Result count "N of M matches"
- [x] Empty texts: "No matches match the current filters." / "No matches match your search." (+ clear button)
- [x] F9 games arrive async (`f9_games.json`, `f9_video_links.json`)
- [x] `popstate` restores gallery <-> dashboard (app 7558)

## 3. Tab: For you (`#tab-you`, `js/match-you.js`)

- [x] Root `#vt-you-root`; pill shown only when `VTWho.steam64()` is on the leaderboard; if hidden while active, falls back to Overview
- [x] Head: player name (profile link) + role chips (Spectating / Commander / Thug, Partial, Idle, Benched)
- [x] Card "Result" (jump -> overview): Won / Lost / Draw / Cancelled / Unclear + "faction · ship"
- [x] Card "Rating" (jump -> elo): VSR-T band before -> after + verdict chip; preview note "This is how the match would have read. VSR-T did not change."; VSR-C line; "Had you won" / "Had you lost" / "Neither happened."; VSR-1v1, VSR-2v2C, VSR-2v2T, "VSR-2v2T performance" lines (behind `SMALL_FORMAT_RATINGS_VISIBLE`)
- [x] Rating notes: camera-pod / partial / no-damage omit sentences; 7 exclusion-reason sentences; "No VSR-T result for this match."; "This match did not move your VSR-T."; "VSR-C did not change."
- [x] Card "Combat" (jump -> combat): Kills, Deaths, Enemy damage / Damage dealt; award chips from highlights
- [x] Card "Economy" (jump -> economy only when that tab is visible): commander: Scrap income, Loose collected, Ships built, Combat-ship value, Ships lost, On foot; thug: Ships lost, Value lost, On foot, Median re-ship
- [x] Card "Movement" (jump -> positioning): score meter + band (title tooltip about match-relative score), In base, Path
- [x] Card "Weapons" (jump -> weapons): Shots, Accuracy, T-key, top weapon
- [x] Card "Rivalries" (jump -> rivalries): "Dealt the most to", "Took the most from" with player links
- [x] Jump buttons `[data-vt-you-tab]` switch tabs; repaint after histories load; repaint on `vt-who-change`

## 4. Tab: Overview

### 4.1 `#section-player-profile` (single-player filter only; app 5497)
- [x] Title `#player-profile-title`, team badge, slot, status badges
- [x] Stat cards: Dealt, Received, Ratio, Accuracy, Kills, Deaths, K/D
- [x] Chart `#profile-doughnut` (see chart list)
- [x] Chart `#radar-profile-canvas` with info tooltip
- [x] Favourite weapon badge + "N weapons used"
- [x] Loadout Profile: stacked bar segments (tooltips), list, footer
- [x] Table Per-Ship Combat: Ship, Time, PvP K, PvE K, Deaths, Dmg dealt, Acc, PvP Acc, DPM (not sortable)
- [x] Table Weapon Breakdown: Weapon, Dmg, Shots, Hits, PvP Hits, Acc, PvP Acc (not sortable)
- [x] Top Rival, Most Hit

### 4.2 `#section-faction` "Outcome"
- [x] `#faction-outcome-badge` variants (app 6725): Voided; "<faction> wins" (adjudicated / attested / clean, disputed warning icon); "wins (contested)"; "Draw (attested)"; "Game cancelled"; "Outcome unclear"; reviewer check mark; tooltip per variant
- [x] `#outcome-info` tooltip
- [x] What-if links `#outcome-whatif`: `#balonce-whatif-then` "As played", `#balonce-whatif-now` "Today" (new tab, tooltips); shown only when a read exists
- [x] Fullscreen button
- [x] `#faction-content` (app 5841): two team panels with faction badge, trophy, "N selected" note, "Filtered out" badge, roster chips (commander shield pip, @nick, rating chips C nnnn / band / 2v2C / W/L / Perf with tooltips; campod and idle hidden), stats Dealt / Rec / Acc (tooltips), econ Scrap / Spent / Loose (only with resource data); "No players"
- [x] `<details id="outcome-elo-fold">` "Balonce & Elo" with `#outcome-read` and `#outcome-after` (`js/balonce-meter.js`)
- [x] Balonce read: headline, meter (track, tick, chevron, end labels, tooltip), parts chips (commander edge, thug edge; tooltips), "not rated" chip, main-reason line, joint-model strip "New model (in testing)" + "What is this?" link
- [x] Zone "What was at stake" (what-if rows "had they won / had they lost")
- [x] Zone "How it was going" (hypothetical matches): per-team verdicts, "Who was winning each axis", "How each game would have read" chips
- [x] Zone verdict row + provenance chip
- [x] Zone "How it actually played out": "Full breakdown" link (`?tab=elo`, intercepted to switch tab), "Commander duel" line + mover chips + commander economy rows, "Thugs" verdicts, "Where the match was won" axis bars
- [x] 2v2 variant: 2v2 chip link `elo/?tab=2v2c`, "Win/loss ladders", performance duel, "No verified winner" headline
- [x] Card class `vt-balonce-hypothetical` for draws/cancelled

### 4.3 `#section-highlights` "Match Highlights"
- [x] `#highlights-grid` tiles (`js/highlights-render.js:826-870`): icon, label, winner link, value + unit, breakdown line, flavour copy (also tooltip), runner-up "vs name value" or "solo standout", dominant style
- [x] 16 match categories: the_bully, the_grim_reaper, bullet_sponge, the_hustler, sharpshooter, gunner, puppeteer, frenemies, roadrunner, crate_pod_goblin, chris_kyle, the_locksmith, the_tycoon, loose_collector, war_machine, first_upgrade
- [x] Staggered tile entrance (`data-vt-stagger-child`)

### 4.4 `#section-leaderboard` "Player Leaderboard" (table `#leaderboard`, app 6198)
- [x] Columns in order: #, Player, Team, PvP, PvE, Dealt, PvP In, PvE In, Received, Net, Ratio, Accuracy, Kills, Deaths, VSR-T, Unit Dmg, Movemint, Fav Weapon, # Wpns
- [x] All but # sortable (`data-sort`); click toggles asc/desc; default dealt desc; caret on active column
- [x] 11 header info tooltips
- [x] Row: player link, @nick sub line, badges Campod / Partial / Idle / Benched / reroute (tooltips), dim classes
- [x] K/D chip "(pvp/pve)" + "+N" assist badge (tooltip)
- [x] VSR-T verdict chip with tooltip variants ("VSR-T data unavailable", "Match excluded from VSR-T (reason)", "Not rated in this match")
- [x] Movemint cell: score, band pill, bar, title tooltip (`js/positioning-charts.js:35`)
- [x] Favourite weapon badge
- [x] Fullscreen (clone)

## 5. Tab: Economy (resource/build data only)

- [x] `#section-economy-production`: `#economy-production-t1`, `-t2`; heading "Team N — <commander link>" + trophy; "Unknown commander"; "No data."
- [x] Production rows with info tooltips: Scrap generated, from pools, loose collected (% of income), from refunds*, other*, Scrap spent, Peak bank (of cap), Average bank (% full), Pools peak/lost, pool tempo*, Upgrades built (first @), Scavs built, scrap-status band bar + legend, Units built (/min), combat ships (scrap), Structures built (+ "inferred" badge), Orders backed out*, Queue trimmed*, "Thug supply" subhead, Thug ships lost + per-thug rows + ship-loss lines + cmdr tag rows, Thug time on foot (at base) + rows, Median re-ship time (* = only when data present)
- [x] Cross-card row hover highlight (`data-econ-row`)
- [x] `#section-economy-loose` "Loose Collected Over Time": window pills `#economy-loose-windows` (1/2/5/10 min by duration), caption `#economy-loose-caption` "Most collected: Team N, a–b, X loose", canvas `#economy-loose-chart`, fullscreen
- [x] `#section-economy-pools` "Scrap Pools Over Time": `#economy-pools-zoom-reset`, fullscreen, canvases `#economy-pools-t1`, `-t2`
- [x] `#section-economy-buildlog` "Build Order Log" (app 4760)
  - [x] Help button -> `#economy-buildlog-help-modal`
  - [x] Scope radios `#economy-buildlog-scope`: Both / Team 1 / Team 2 (labels become commander names)
  - [x] Filter pills `#economy-buildlog-filter`: Queues, Builds (default), Cancels, Combat ships, Structures, All events
  - [x] `#economy-buildlog-sum` "Sum" toggle
  - [x] Search `#economy-buildlog-search` (placeholder "scav, spire", 120 ms debounce, Escape clears)
  - [x] `#economy-buildlog-content`: per-team column head "Team N — cmdr (count) · X scrap"
  - [x] Table columns: T, Ev, Src, Unit, ODF, Cst, Bnk, Cap, Pls, St, Vid (not sortable)
  - [x] Sum-mode columns: [Ev], Unit, Count, Scrap, ODF
  - [x] "No matching events."; "Show N more (M hidden)" paging at 250; dup badge; cancel strike-through; ODF links `odf/index.html?odf=`; VOD icons
  - [x] Filters + Sum persist across matches; query + scope reset
- [x] SHELVED `#section-economy-scrap` "Team Scrap Over Time" (`#economy-zoom-reset`, `#economy-scrap-chart`), only with `?scrapchart=1` (app 3912)

## 6. Tab: Elo (`js/match-elo.js`)

- [x] `#section-match-elo-vtsrc` "Commander ladder this match" (`#match-elo-vtsrc-body`): verdict sentence ("held as the favorite" / "won as the underdog" / "The commanders drew."), main-reason line, two commander rows (team badge, link, Cmdr tag, centered delta bar, signed delta, before -> after), joint-model preview; why-text "win/loss rating — not the enemy-damage score"
- [x] Commander rows are click / Enter / Space selectable when the commander is a rated lobby row (match-elo 1109-1133)
- [x] Preview variant (draw/cancelled): "had they won" / "had they lost" branches, "(unrated commander)", why-text "neither result was applied — VSR-C did not change"
- [x] `#section-match-elo-1v1` "1v1 ladder this match" (link elo/?tab=1v1; hidden while `SMALL_FORMAT_RATINGS_VISIBLE` is false); rows with win-chance title
- [x] `#section-match-elo-2v2` "2v2 ladders this match" (link elo/?tab=2v2c; same switch); rows "cmdr · 2v2C", "thug · W/L", "thug · perf"; performance duel sentence; "No verified winner…" note
- [x] `#match-elo-empty` / `#match-elo-empty-body`: "Rating data is not available for this match."; "Nobody in this lobby was rated."; 7 exclusion texts (match-elo 152-179)
- [x] `#section-match-elo-lobby` "Lobby rating moves": `#match-elo-lobby-why` ("how this match changed each player's VSR-T — click a row" / preview wording); `#match-elo-lobby-body` rows `[data-elo-key]` (role=button, tabindex 0): team badge, player link, Cmdr / Campod / Partial / Idle / Benched tags (titles), centered delta bar, verdict chip; "Not rated this match" sub-list; preview note paragraph
- [x] Row click / Enter / Space selects a player (links excluded) and repaints lobby, player card, scatter, commander card (match-elo 647-665, 1156)
- [x] Default selection follows the global player filter (`pickDefaultKey`)
- [x] `#section-match-elo-player`: `#match-elo-player-title` ("This player's rating" / name), `#match-elo-player-body`: headline verdict chip, band move (before -> after chips or "unchanged"), verdict sentence (3 variants) + expected info icon, "VSR-T did not change." note, commander cushion note, "Helped by… / hurt by…" sentence, axis bar grid ("Enemy damage share": Average / Above lobby / Below lobby, HTML tooltip); empty "Select a rated player to see how this match moved their VSR-T."; "No per-axis data for this player."
- [x] `#section-match-elo-scatter` "Over / under vs expectation": info tooltip `[data-elo-expected-tip]` (HTML, 2 variants), canvas `#match-elo-scatter`
- [x] Detail block `#section-match-elo-detail` hidden when only unrated players exist

## 7. Tab: Combat

- [x] `#section-faction-radar` "Team Performance": info tooltip `[data-vt-radar-info]`, canvas `#faction-radar-canvas`, fullscreen
- [x] `#section-weapon-meta` "Weapon Meta": `#weapon-meta-chart`, fullscreen; empty "No weapon data for selection."
- [x] `#section-kill-feed` "Kill Feed": search `#kill-feed-search` ("Type to filter...", Escape clears), `#kill-feed-content` rows (time, killer link @nick, ODF link, mine badge, victim, pilot badge, assist trailer, VOD icon), milestone divider "<loser>'s base falls — <winner> wins"; empty "No kill events recorded." / "No kills match this filter."; fullscreen (clone)
- [x] `#section-vehicle-kills` "Vehicle Destruction Breakdown": `#vehicle-kills-chart`, fullscreen; unfiltered; empty "No kill events recorded."
- [x] `#section-snipe-feed` "Snipe Feed": info tooltip; rows; card hidden (`.vt-hide`) when empty; fullscreen (clone)
- [x] `#section-timeline` "Combat Timeline": `#timeline-zoom-reset`, mode toggle `data-timeline-mode` player / faction ("Players" / "Teams"), `#timeline-chart`, fullscreen

## 8. Tab: Rivalries

- [x] `#section-rivalries` "Top Rivalries": `#rivalries-container` cards (role=button, tabindex, mini doughnut, names, totals); click / Enter / Space selects the pair into the radar (links excluded, app 7231); empty "No rivalries for this selection."
- [x] `#section-rivalry-radar` "Rivalry Comparison": info tooltip; `#rivalry-radar-custom-toggle` "Pick players"; `#rivalry-radar-custom-picker` with dropdowns `#rivalry-radar-slot-a` / `-b` (menus `#rivalry-radar-menu-a` / `-b`, "No players in view"), `#rivalry-radar-swap`, `#rivalry-radar-clear`; canvas `#rivalry-radar-canvas`; hint `#rivalry-radar-hint` ("Need at least two players in view to compare." / "Pick two different players to compare."); fullscreen
- [x] `#section-heatmap` "Rivalry Heatmap": table `#heatmap` (player x player matrix, cell title "A → B: N dmg", staggered cell animation, not sortable); fullscreen (clone)
- [x] `#section-kill-heatmap` "Kill Rivalry Heatmap": table `#kill-heatmap` (cell title "A → B: N kills"); empty "No kill events recorded."; fullscreen (clone)

## 9. Tab: Weapons & Accuracy

- [x] `#section-player-weapons` "Per-Player Weapon Breakdown": `#player-weapons-chart`, fullscreen
- [x] `#section-accuracy` "Accuracy & Range": table `#accuracy-table` columns Player, Fired, Hit, Accuracy, Range, Envelope, T-Key; no header sort (auto-sorted by envelope mean desc); range fingerprint cell (tooltip), envelope bar (tooltip), T-Key em-dash tooltips, gap / estimate titles (`ACC_GAP_TITLE`, `ACC_EST_TITLE`); fullscreen (clone)
- [x] `#section-weapon-range` "Weapon Engagement Range": unit pills `#weapon-range-unit` (Meters / % of max; hidden without pct edges), channel pills `#weapon-range-channel` (PvP / PvE / Both default), `#weapon-range-chart`, fullscreen; card hidden without distance data
- [x] `#section-weapon-accuracy` "Weapon Accuracy Ranking": `#weapon-accuracy-chart`, fullscreen

## 10. Tab: Movemint (positioning)

- [x] Intro banner `#positioning-intro-banner`
- [x] Empty card `#section-positioning-empty`: "No positioning data for this match" + paragraph
- [x] `#section-movement-leaderboard`: table `#movement-leaderboard` columns #, Player, Team, Movemint Profile, Mean Dist, Max Dist, Path Length, Time in Base; last 5 sortable (app 5063; caret ▲/▼); default activity score desc; row title tooltip (band, Area covered, First leave, Returns to base, P95 distance); no row click; empty row "No positioning data for this match."; fullscreen (clone)
- [x] `#section-combined-heatmap` "All Players Heatmap": raw canvas `#combined-heatmap-canvas` (`js/positioning-charts.js:479`), legend strip (Team 1 spawn, Team 2 spawn, fewer -> more visits gradient, "N up / E right", "~Nm per cell"), compass rose, spawn markers, hover tip `#vt-heatmap-hover-tip` ("N visits" + top 3 contributors %), fullscreen hi-res
- [x] `#section-heatmap-grid` "Per-Player Movemint Heatmaps": `#heatmap-grid-content`, legend, one cell per player (`heatmap-canvas-<name>`; team diamond, name, score chip, band), shared crop + shared p95 intensity; fullscreen re-render (`heatmap-fs-canvas-<name>`); empty "No positioning data for this match."
- [x] `#section-ring-histogram` "Time by Distance Band": `#ring-histogram-chart`; empty "No positioning data."

## 11. Tab: Storyline (`js/storyline.js`)

- [x] `#story-verdict-card` "The Verdict": `#story-verdict-grid` cells Scrap income, Extractor war, Field control (or "—" without positioning), Materiel lost, Structure investment, Result; each with tooltip, team chips, trophy
- [x] Result decided-by labels + tips: reviewer-confirmed, host-attested, kill-feed evidence, contested, draw, cancelled, unclear (storyline 13-40)
- [x] `#story-timeline-card` "Match Timeline": `#story-zoom-reset` "Reset zoom" (appears after zoom)
- [x] Lanes with titles + legends: `#story-lane-momentum` "Momentum" (+ band strip `#story-bands` with red/yellow/green legend), `#story-lane-map` "Map control" (wrapper hidden without front data), `#story-lane-war` "War machine", `#story-lane-intensity` "Combat intensity"
- [x] `#story-beats-card` "Key Moments": `#story-beats` rows (time, icon, title, detail, side chip, VOD link); 9 beat kinds: first_blood, pool_tempo, upgrade, structure_kill, demolition, kill_burst, snipe, tide_turn, result
- [x] kill_burst rows expand (chevron) into sub-rows
- [x] Hover a beat -> crosshair on all lanes; click a beat -> `vtOpenReplayAtTick(tick)` (opens 3D Replay at that time)
- [x] Major beats (weight >= 5) highlighted and flagged on the lanes

## 12. Tab: 3D Replay (app 2751-3118)

- [x] `#tab-replay` (`data-ink-keep`) filled by JS: `.vt-replay-3d-wrap` > iframe `.vt-replay-3d-frame` -> `_map-analysis/render/replay.html?match=<id>[&t=<sec>]`
- [x] Gate: `has_position_data` and map stem in `data/render/_manifest.json`; else empty state "3D replay not available" + reason (2 variants)
- [x] postMessage in: hello, exit-expand, toggle-expand, need-quality, open-quality; out: expand-state + `eloHistoryEntry` / `commanderDuel`
- [x] Expand mode (`body.vt-replay-expand-active`) + native fullscreen on the wrap; pushState on expand (app 2906), Back / Escape exits
- [x] Auto-expand on compact viewports; scroll into view on desktop
- [x] Viewer state kept when the tab is re-activated
- [x] Replay quality modal opens from inside the viewer and on first run ("Continue" vs "Save")
- [x] `?t=<tick>` forces this tab and seeks

## 13. Dialogs and floating UI

### 13.1 `#match-picker-modal` "Select a match"
- [x] Search `#match-picker-search` (debounced; typing pushes once then replaces history; focus on open)
- [x] Mobile filter toggle `#match-picker-filters-toggle`
- [x] Sort `#match-picker-sort`: Newest first, Oldest first, Longest, Shortest, Most players, Fewest players, Map A–Z
- [x] `#match-picker-result-count`, `#match-picker-clear`
- [x] Duration chips: Any, <10m, 10–20m, 20m+
- [x] Has VOD: Any, Has VOD, No VOD
- [x] Source: Any, Recorded, F9bomber
- [x] Faction selects `#match-picker-faction` and `-vs` (second disabled until first is set)
- [x] Format chips with counts: 1v1, 2v2, 3+v3+, Other
- [x] Players count dropdown `#match-picker-count-toggle` / `#match-picker-facet-players` (checkboxes; label "Any" or list)
- [x] Submitter chips
- [x] Roster disclosure `#match-picker-players-toggle` / `-panel`: `#match-picker-players-search`, mode Any of these / All of these, role Any role / Commander / Thug, player chips, summary; "No players captured yet."; collapses on each open
- [x] `#match-picker-grid` cards (same as gallery); active card scrolled into view
- [x] `#match-picker-empty` + `#match-picker-empty-clear`

### 13.2 Other modals
- [x] `#map-info-modal`: title link, image, description, sections Map (Author, Canonical size, Canonical base-to-base, Pools, Loose scrap, Tags, Map file, Mod link, Team 1/2 name), This match (Terrain size, Elevation, Empirical base-to-base), Attribution (Source), "View full map page"; empty "No additional metadata available for this map."
- [x] `#replay-quality-modal` (`#replay-quality-body`, `#replay-quality-save` "Save" / "Continue"; `js/replay-quality.js:318-520`): lead paragraph; Preset select (Low, Medium, High, Custom); Model quality (Off — simple shapes / Reduced — smaller textures / Full — game textures); Map ground (Minimap / Game tiles); Motion (Smooth (20/30 Hz) / Coarse (1 Hz)); checkboxes In-Game Lighting, Fog, Shadows (hint each); Unit look radios (Stock, ISDF & Scion Enhanced, ISDF Redux, LEGO; Steam credit links; disabled when models off); "Keep replay files on this device" checkbox; "Stored on this device: <size>"; "Clear stored files"; purge confirm "Delete the files already stored on this device?" Delete / Keep them; custom dressed selects; preset <-> rows two-way sync; cross-tab `storage` sync
- [x] `#economy-buildlog-help-modal` (column/abbreviation help)
- [x] `#gamewatch-modal` (iframe `#gamewatch-modal-frame` loaded on show, cleared on hide; footer GameWatch link)
- [x] `#fullscreen-modal` (section 1.8)
- [x] `#about-modal` "About VSR" (built by cursor-settings 299-340): 6 entries (Source repository, Stats collector, Community match ledger, Game session data, Session client, Documentation)
- [x] Who modal "Who are you?" (`who.js:296-330`): lead text, save-error line "This browser is not saving the choice.", search `#vt-who-query` (placeholder "Name"), status `#vt-who-status` ("Loading players…" / "The player list could not be loaded."), list `#vt-who-list` (role listbox), `#vt-who-retry` "Retry", `#vt-who-skip` "Not now", close `#vt-who-x`

### 13.3 Inline panels / popovers
- [x] Match-not-found panel: "Match not found", the id in code, "Pick a match instead:" select `#vt-error-match-picker` (URL replaced)
- [x] Floating player filter menu `#filter-player-menu` (Escape closes)
- [x] Heatmap hover tip `#vt-heatmap-hover-tip`
- [x] Chart tooltip layer `.vt-chart-tooltip`

## 14. Community (F9bomber) mode (`?match=f9-<row>`)

- [x] `#dashboard[data-mode=community]`, `.vt-community-pane` hosts
- [x] Banner shows F9 size, submitter "F9bomber", "Logged by F9bomber" link
- [x] Overview pane: "Outcome" card with "F9bomber's record" chip, two team panels (faction badge, trophy, commander chip with "C nnnn" tooltip, thug chips), Balonce community read, no-telemetry note
- [x] Elo pane: "Commander ladder this match" strip ("win/loss rating from F9bomber's record") or "This game is not in the commander ladder."; line "VSR-T did not change: F9bomber logs teams, map, time and winner, not damage."
- [x] Every other pane: note "No telemetry for this match." + lead + "Recorded this game? Upload it at upload.vsr.bz"
- [x] `?match=f9-N` forwards to the recording that supersedes it

## 15. URL parameters (read by `parseUrlState`, app 209; written by `buildShareUrl`)

- [x] `match` (id | `latest` | `all` | `f9-<row>`)
- [x] `filter` (all / team / player), `team`, `players` (names or Steam64)
- [x] `tab` (you, overview, economy, elo, combat, rivalries, weapons, positioning, storyline, replay)
- [x] `t` (tick; forces replay tab and seeks)
- [x] `who` (legacy, read only)
- [x] Picker: `q`, `dur`, `cnt`, `fmt`, `sub`, `roster`, `mode`, `role`, `sort`, `vod`, `fac`, `vs`, `src`
- [x] `outcome` (retired; stripped)
- [x] `scrapchart=1` (shows the shelved scrap chart; app 3912)
- [x] `data` (`js/data-root.js:27`), `mslmode` (`js/bz2api.js:81`)
- [x] Legacy redirects: `?match=all&tab=commanders|players|meta` -> `player/?tab=commanders`, `player/?tab=trends(&who=)`, `meta/`
- [x] History: replace on boot, push after; picker changes push; search typing push-then-replace; live-sync replace; replay expand push + popstate exit; match-not-found replace; `popstate` restore (app 7558)
- [x] No `location.hash` use
- [x] Replay iframe params: `match`, `t`

## 16. Keyboard

- [x] Escape closes the floating player filter menu (app 2349)
- [x] Escape clears `#kill-feed-search` (app 2454)
- [x] Escape exits replay expand (app 3013 / 3025)
- [x] Escape clears `#economy-buildlog-search` (app 4966)
- [x] Enter / Space on a rivalry card selects the pair (app 7231)
- [x] Enter / Space on a lobby rating row selects the player (match-elo 658)
- [x] Enter / Space on a commander ladder row selects the commander (match-elo 1123)
- [x] ArrowDown / ArrowUp / Enter in the who picker search (who.js 346-355)
- [x] Generic ink-bs: Escape closes modals (ink-bs 102); dropdown Escape / ArrowUp / ArrowDown (ink-bs 733); tabs ArrowLeft / ArrowRight / Home / End
- [x] Chart modifier: Shift + drag pans zoomable charts

## 17. Storage

- [x] localStorage `vt-url-sync`, `vt-url-sync-default-on-v1`, `vt-filter-persist` (app)
- [x] localStorage `vt.who.v1` (who.js; also `storage` event + `vt-who-change` event)
- [x] localStorage `vt.cursor.settings.v1` (cursor-settings)
- [x] localStorage `vt.replay.quality.v1`, `vt.replay.textureSet`, `vt.replay.models` (replay-quality; `storage` event)
- [x] localStorage `kb-mode`, `vsr-theme-at` (theme / theme-boot) + cookie `vsr_theme`
- [x] localStorage `vt.dataRoot` (data-root), `vt.msl.mode` (bz2api), `vt.presence.v1` (presence)
- [x] sessionStorage `vt.picker.filters.v2` (migrates and removes `vt.picker.filters.v1`)
- [x] Legacy keys removed on boot: `vt-landing-pref`, `vt.elo_mode`, `vt-record-stats-dismissed`, `vt-career-radar-mode`, `vt-career-cols-view`, `kb-theme`
- [x] Cache Storage bucket `vt-replay-assets-v1` deleted on load (replay-quality 14)

## 18. Empty / loading / error states (text)

- [x] Boot texts (section 1.4) and match-not-found panel (13.3)
- [x] Gallery/picker: "No matches match the current filters.", "No matches match your search.", "No players captured yet."
- [x] Overview: "No players"
- [x] Economy: "No data.", "Unknown commander", "No matching events."
- [x] Elo: "Rating data is not available for this match.", "Nobody in this lobby was rated.", 7 exclusion texts, "Select a rated player…", "No per-axis data for this player."
- [x] Combat: "No weapon data for selection.", "No kill events recorded." (kill feed, vehicle kills), "No kills match this filter."
- [x] Rivalries: "No rivalries for this selection.", "No players in view", 2 radar hints, "No kill events recorded."
- [x] Radar canvas messages: "No player data for current selection.", "No faction data for current filter."
- [x] Weapons: accuracy chart empties incl. `ACC_GAP_TITLE`; range: "No engagement-range data for this match.", "No weapon-max-range data for this match.", "No [PvP|PvE] engagement-range data for this selection."
- [x] Movemint: "No positioning data for this match" card, table row, grid text, "No positioning data.", "No position data for this player"
- [x] Storyline: Field control "—"
- [x] Replay: "3D replay not available" + 2 reasons
- [x] Community: "No telemetry for this match."
- [x] Who: "Loading players…", "The player list could not be loaded.", "This browser is not saving the choice."
- [x] Map info: "No additional metadata available for this map."

## 19. Tooltips / popovers with real content (by group)

- [x] Leaderboard header info: 11
- [x] Leaderboard row: status badges (5 kinds), assist badge, VSR-T chip (4 variants), Movemint cell, K/D
- [x] Outcome: badge variants (about 8), `#outcome-info`, what-if links (2), roster rating chips (5 kinds), team stat labels (3 + 3 econ)
- [x] Balonce: meter, parts chips, not-rated chip, reason line, joint tag, provenance, mover chips, econ head, 2v2 chips
- [x] Highlights: one flavour tooltip per tile (up to 16)
- [x] Economy production rows: one info tooltip per row (about 20) + band bar
- [x] Elo: expected tip (HTML, 2 variants), axis rows, Cmdr / Campod / Partial / Idle / Benched titles, band chips, 1v1 win-chance title
- [x] Radar info tooltips: 3 (faction, rivalry, profile)
- [x] Snipe feed info: 1
- [x] Accuracy table: fingerprint, envelope, T-Key, gap, estimate
- [x] Heatmap cell titles (2 tables), movement row titles, heatmap card name titles
- [x] Storyline verdict cells: 6 + decided-by tips 7
- [x] Banner: map thumb, VOD mark, F9 chip/tag, you-mark, winner title
- [x] Chart tooltips: every Chart.js chart (see list)

## 20. Conditional features

- [x] Economy tab + team econ stats: only with resource/build data (`has_resource_data`)
- [x] Storyline tab: only with a storyline block; map lane only with front data
- [x] For you tab: only when the followed player is in the match
- [x] 3D replay: position data + map in render manifest
- [x] Movemint cards: `positioning.has_position_data`
- [x] T-Key column / stat: `has_target_lock_data`; accuracy gap: `has_bullet_hit_data === false`
- [x] Weapon range card: distance data; unit pills: pct edges
- [x] VOD link / dropdown / per-row VOD icons: video links present
- [x] F9 log link and community mode: F9 data
- [x] 1v1 / 2v2 ladder cards and rating lines: `VTSRDisplay.SMALL_FORMAT_RATINGS_VISIBLE`
- [x] Commander ladder card: commander history loaded and a duel for this match
- [x] Joint "New model (in testing)" strip: both joint files loaded and test live
- [x] Void banner / Voided badge: void matches
- [x] Map page link + map info rows: map registry entry
- [x] Snipe feed card: snipes present
- [x] Shelved scrap chart: `?scrapchart=1`

## 21. Every `new Chart(` call site on this page

- [x] `js/app.js:5598` -> `#profile-doughnut` -> doughnut (Dealt / Received) -> native Chart.js tooltip, no legend; single-player filter only; rebuilt on filter change
- [x] `js/charts.js:332` renderTimeline -> `#timeline-chart` (+ `modal-chart-canvas`) -> line, stacked area per player or per team -> glass tooltip (index mode), legend bottom (click toggles series), wheel zoom x (speed 0.08), drag-rectangle zoom x (threshold 5), Shift+drag pan x, pinch off, limits = original, reset `#timeline-zoom-reset`, Players/Teams mode redraw, fullscreen, redraw on filter
- [x] `js/charts.js:433` renderEconomyScrapChart -> `#economy-scrap-chart` (shelved, `?scrapchart=1`) -> line: scrap per team (y) + stepped dashed pools (y1) -> same wheel/drag zoom + Shift-pan, reset `#economy-zoom-reset`, legend bottom, tooltip, fullscreen
- [x] `js/charts.js:572` renderEconomyPoolsChart -> `#economy-pools-t1`, `#economy-pools-t2` (+ `modal-economy-pools-t1/-t2`) -> stepped stacked line (Upgraded, Un-upgraded) -> tooltip (clock title), no legend, wheel/drag zoom x + Shift-pan x, pinch off, zoom/pan linked between the two lanes, shared y max, reset `#economy-pools-zoom-reset` resets both, fullscreen with its own link, unfiltered
- [x] `js/charts.js:767` renderEconomyLooseChart -> `#economy-loose-chart` (+ `modal-economy-loose-chart`) -> grouped bar Team 1 / Team 2 -> tooltip (window range, "N loose"), legend bottom, window pills redraw, fullscreen, no zoom
- [x] `js/charts.js:816` renderWeaponMeta -> `#weapon-meta-chart` -> horizontal bar top 15 + `rankedBarTrack` plugin -> tooltip (dmg, %, acc), no legend, fullscreen, filter redraw
- [x] `js/charts.js:910` renderPlayerWeapons -> `#player-weapons-chart` -> stacked bar (top 8 weapons + Other) -> tooltip nearest/intersect with Other breakdown (cap 12, `vtMaxWidth` 340), legend bottom (toggles), fullscreen, filter redraw
- [x] `js/charts.js:963` renderRivalryDoughnut -> id-less 44 px canvas in each rivalry card -> doughnut (a_to_b / b_to_a) -> tooltip, no legend
- [x] `js/charts.js:1013` renderWeaponAccuracy -> `#weapon-accuracy-chart` -> horizontal bar top 12 (>= 10 shots), colour thresholds 70 / 40 -> tooltip "% (hits/shots)", fullscreen, filter redraw
- [x] `js/charts.js:1270` renderWeaponRange -> `#weapon-range-chart` -> horizontal floating bar p10–p95 + `rangeMarkers` plugin (median tick, dashed whisker to max, book-range tick / 100% line) -> multi-line tooltip, unit + channel pills redraw, fullscreen, filter redraw
- [x] `js/charts.js:1339` renderVehicleKills -> `#vehicle-kills-chart` -> horizontal bar + `rankedBarTrack` -> tooltip "N destroyed", fullscreen, unfiltered
- [x] `js/charts-radar.js:667` _buildRadarChart -> `#faction-radar-canvas` (Team 1 vs Team 2), `#rivalry-radar-canvas` (two players, or one + "Match median" ghost), `#radar-profile-canvas` (player + median), `modal-chart-canvas` -> radar, 8 axes (Damage Dealt, Accuracy, Kills, Survivability, Mobility, Weapon Diversity, PvP Share, T-Key Usage) -> glass tooltip with raw value per axis, legend bottom, vtShadow off, fullscreen (faction + rivalry), canvas-drawn empty messages, redraw on filter / pair pick
- [x] `js/storyline.js:452` buildMomentumLane -> `#story-lane-momentum` -> bar (net value delta) + stepped dashed line (pools delta, y2) + scatter beat markers -> tooltip, crosshair plugin synced across lanes, gold beat-flag plugin, wheel/drag zoom + Shift-pan linked across all 4 lanes, band strip re-renders on zoom, `#story-zoom-reset` appears after zoom
- [x] `js/storyline.js:549` buildMapLane -> `#story-lane-map` -> 2 lines (front lines, fill between) + 2 bar sets (intruders, y2) -> same linked interactions; hidden without front data
- [x] `js/storyline.js:620` buildWarLane -> `#story-lane-war` -> 4 lines (fielded solid / lost dashed per team) -> same linked interactions
- [x] `js/storyline.js:663` buildIntensityLane -> `#story-lane-intensity` -> bar -> same linked interactions
- [x] `js/match-elo.js:560` paintScatter -> `#match-elo-scatter` -> scatter (Team 1, Team 2 points + dashed "played as expected" diagonal line) -> click a point selects that player (repaints lobby, player card, scatter), selected point enlarged with outline, glass tooltip `vtAlign:'above'` ("Played x vs expected y → verdict", "· measured, not applied" in preview), legend top (diagonal filtered out; click toggles teams), axes labelled worse / average / better, animation off, no zoom, no fullscreen
- [x] `js/positioning-charts.js:814` renderRingHistogram -> `#ring-histogram-chart` -> horizontal stacked bar, % of match time per player in 4 bands (Inner Base, Outer Base, Front Line, Deep Push) -> glass tooltip "band: N%", legend bottom (toggles), no zoom, fullscreen shows no chart (clone strips canvases), redraw on filter
- [x] Not Chart.js: `#combined-heatmap-canvas` and per-player heatmap canvases (raw 2D; hover tip on combined, legend, hi-res fullscreen)
