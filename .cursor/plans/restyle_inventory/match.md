# match: what the check saw

Address: `/matches/?match=2026-11-18T05-20-02`  
Title: VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b2` (dark and light, 1440 and 390 wide).
Open lines: 11.

## Menus

- [x] Matches (nav-matches-toggle)
- [x] ODF (ODF#1)
- [x] Models (Models#2)
- [x] Players (Players#3)
- [x] Tools (Tools#4)
- [x] (#5) -> the theme menu, replaced by the dark/light switch (by design)
- [x] Settings (Settings#6)

## Tabs

- [x] For you (tab-you-btn)
- [x] Overview (tab-overview-btn)
- [x] Economy (tab-economy-btn)
- [x] Elo (tab-elo-btn)
- [x] Combat (tab-combat-btn)
- [x] Rivalries (tab-rivalries-btn)
- [x] Weapons & Accuracy (tab-weapons-btn)
- [x] Movemint (tab-positioning-btn)
- [x] Storyline (tab-storyline-btn)
- [x] 3D Replay (tab-replay-btn)

## Dialogs

- [x] GameWatch (#gamewatch-modal)
- [x] (info-map-thumb-btn)
- [x] Match Snowy Giza 0 STGizavsrXmas.bzn · Nov 17, 2026, 11:20 P (match-picker-trigger)

## States

### first

- [x] controls: 25
- [x] heading: Outcome What-if As played Today
- [x] heading: Outcome
- [x] heading: Team 1ISDF
- [x] heading: Team 2ISDF
- [x] heading: How it actually played out
- [x] heading: Match Highlights
- [x] heading: Match Highlights
- [x] heading: Player Leaderboard
- [x] heading: Player Leaderboard
- [x] table leaderboard (10 rows): # | Player | Team | PvP | PvE | Dealt | PvP In | PvE In | Received | Net | Ratio | Accuracy | Kills | Deaths | VSR-T | Unit Dmg | Movemint | Fav Weapon | # Wpns

### tab-tab-you-btn

- [x] controls: 30
- [x] heading: Result
- [x] heading: Rating
- [x] heading: Combat
- [x] heading: Economy
- [x] heading: Movement
- [x] heading: Weapons
- [x] heading: Rivalries

### tab-tab-overview-btn

- [x] controls: 25
- [x] heading: Outcome What-if As played Today
- [x] heading: Outcome
- [x] heading: Team 1ISDF
- [x] heading: Team 2ISDF
- [x] heading: How it actually played out
- [x] heading: Match Highlights
- [x] heading: Match Highlights
- [x] heading: Player Leaderboard
- [x] heading: Player Leaderboard
- [x] table leaderboard (10 rows): # | Player | Team | PvP | PvE | Dealt | PvP In | PvE In | Received | Net | Ratio | Accuracy | Kills | Deaths | VSR-T | Unit Dmg | Movemint | Fav Weapon | # Wpns

### tab-tab-economy-btn

- [x] controls: 40 -> 43 now
- [x] heading: Team 1 — Sev
- [x] heading: Team 1 — Sev
- [x] heading: Team 2 — mort
- [x] heading: Team 2 — mort
- [x] heading: Loose Collected Over Time 1 min2 min
- [x] heading: Loose Collected Over Time
- [x] heading: Scrap Pools Over Time
- [x] heading: Scrap Pools Over Time
- [x] heading: Build Order Log Both Sev mort Queues Builds Cancels Combat ships Structures All 
- [x] heading: Build Order Log
- [x] chart: economy-loose-chart -> replaced by the mirrored plotter (2 team series, 1 min / 2 min steps, zoom, pan, readout); counted by script
- [x] chart: economy-pools-t1
- [x] chart: economy-pools-t2
- [x] table  (45 rows): T | Ev | Src | Unit | ODF | Cst | Bnk | Cap | Pls | St | Vid
- [x] table  (67 rows): T | Ev | Src | Unit | ODF | Cst | Bnk | Cap | Pls | St | Vid

### tab-tab-elo-btn

- [x] controls: 23
- [x] heading: Commander ladder this match win/loss rating — not the enemy-damage score
- [x] heading: Commander ladder this match
- [x] heading: Lobby rating moves how this match changed each player’s VSR-T — click a row
- [x] heading: Lobby rating moves
- [x] heading: dd
- [x] heading: dd
- [x] heading: Over / under vs expectation above the line = played better than this lobby expec
- [x] heading: Over / under vs expectation
- [x] chart: match-elo-scatter

### tab-tab-combat-btn

- [x] controls: 32 -> 43 now
- [x] heading: Team Performance
- [x] heading: Team Performance
- [x] heading: Weapon Meta
- [x] heading: Weapon Meta
- [x] heading: Kill Feed
- [x] heading: Kill Feed
- [x] heading: Vehicle Destruction Breakdown
- [x] heading: Vehicle Destruction Breakdown
- [x] heading: Combat Timeline Players Teams
- [x] heading: Combat Timeline
- [x] chart: faction-radar-canvas
- [x] chart: weapon-meta-chart -> replaced by a ranked board, one row a weapon with damage, share and accuracy (13 rows counted by script)
- [x] chart: vehicle-kills-chart -> replaced by a ranked board, one row a unit type (7 rows counted by script)
- [x] chart: timeline-chart -> replaced by the mirrored plotter (10 player series or 2 team series; wheel, pinch, box zoom, pan, reset, key toggles, click opens the replay); covered by restyle_charts.mjs

### tab-tab-rivalries-btn

- [x] controls: 28
- [x] heading: Top Rivalries
- [x] heading: Top Rivalries
- [x] heading: Rivalry Comparison Pick players
- [x] heading: Rivalry Comparison
- [x] heading: Rivalry Heatmap
- [x] heading: Rivalry Heatmap
- [x] heading: Kill Rivalry Heatmap
- [x] heading: Kill Rivalry Heatmap
- [x] chart: canvas -> replaced by a tug of war for this rivalry (5 tugs counted by script)
- [x] chart: canvas -> replaced by a tug of war for this rivalry (5 tugs counted by script)
- [x] chart: canvas -> replaced by a tug of war for this rivalry (5 tugs counted by script)
- [x] chart: canvas -> replaced by a tug of war for this rivalry (5 tugs counted by script)
- [x] chart: canvas -> replaced by a tug of war for this rivalry (5 tugs counted by script)
- [x] chart: rivalry-radar-canvas
- [x] table heatmap (10 rows):  | VTrider | dd | sponge | F9bomber | HappyOtter | DraconisMarch | Darkvale | mort | Sev | Monkey
- [x] table kill-heatmap (10 rows):  | VTrider | dd | sponge | F9bomber | HappyOtter | DraconisMarch | Darkvale | mort | Sev | Monkey

### tab-tab-weapons-btn

- [x] controls: 32
- [x] heading: Per-Player Weapon Breakdown
- [x] heading: Per-Player Weapon Breakdown
- [x] heading: Accuracy & Range
- [x] heading: Accuracy & Range
- [x] heading: Weapon Engagement Range Meters % of max PvP PvE Both
- [x] heading: Weapon Engagement Range
- [x] heading: Weapon Accuracy Ranking
- [x] heading: Weapon Accuracy Ranking
- [x] chart: player-weapons-chart
- [x] chart: weapon-range-chart
- [x] chart: weapon-accuracy-chart -> replaced by a ranked board on a 0 to 100 scale with hits of shots (6 rows counted by script)
- [x] table accuracy-table (10 rows): Player | Fired | Hit | Accuracy | Range | Envelope | T-Key

### tab-tab-positioning-btn

- [x] controls: 27
- [x] heading: Movemint Leaderboard
- [x] heading: Movemint Leaderboard
- [x] heading: All Players Heatmap
- [x] heading: All Players Heatmap
- [x] heading: Per-Player Movemint Heatmaps
- [x] heading: Per-Player Movemint Heatmaps
- [x] heading: Time by Distance Band
- [x] heading: Time by Distance Band
- [x] chart: combined-heatmap-canvas
- [x] chart: heatmap-canvas-Sev
- [x] chart: heatmap-canvas-dd
- [x] chart: heatmap-canvas-VTrider
- [x] chart: heatmap-canvas-HappyOtter
- [x] chart: heatmap-canvas-DraconisMarch
- [x] chart: heatmap-canvas-mort
- [x] chart: heatmap-canvas-F9bomber
- [x] chart: heatmap-canvas-sponge
- [x] chart: heatmap-canvas-Monkey
- [x] chart: heatmap-canvas-Darkvale
- [x] chart: ring-histogram-chart -> replaced by band rails, one row a player with four bands and hover values (10 rows, 40 bands counted by script)
- [x] table movement-leaderboard (10 rows): # | Player | Team | Movemint Profile ▼ | Mean Dist | Max Dist | Path Length | Time in Base

### tab-tab-storyline-btn

- [x] controls: 26
- [x] heading: The Verdict where the match was won and lost
- [x] heading: The Verdict
- [x] heading: Match Timeline drag to zoom — all lanes stay in sync; gold flags mark decisive m
- [x] heading: Match Timeline
- [x] heading: Key Moments hover to locate on the timeline — click to open in the Replay player
- [x] heading: Key Moments
- [x] chart: story-lane-momentum
- [x] chart: story-lane-map
- [x] chart: story-lane-war
- [x] chart: story-lane-intensity

### tab-tab-replay-btn

- [x] controls: 23

## Rework, section by section (package B2)

Checked with `restyle_check --label r-b2 --only match --diff a3` (0 errors; the only differences are the charts replaced below) and `restyle_charts.mjs` (24 tests, 0 failures). Fullscreen views of the replaced charts still draw the chart-engine version.

### Page frame
- Match header: reworked. Map name as stencil hero, duration and players as stencil numerals, the map's own contour lines behind (from `data/maps/contours/<map>.json`). Picker, raw data, map page, F9 log and the filter are the same controls.
- Phone first screen: reworked. World clocks slide in one row and the header packs to five short rows, so the tabs and the first card start on the first screen.

### For you
- Result: reworked. Adds a line plate of the ship driven longest and its proper name.
- Rivalries: reworked. A rope under each rival: what you dealt against what they dealt.
- Rating, Combat, Economy, Movement, Weapons: kept, because each is already a plate of stencil numerals with its facts strip.

### Overview
- Outcome: reworked. Under the two team plates, five ropes set team against team: damage dealt, player on player, damage to bases and units, scrap generated, loose collected. Shown for the whole match only. The What-if switch and Balance & Elo fold are unchanged.
- Match highlights: kept, because each is already a small plate with a stencil numeral and its runner-up line.
- Player leaderboard: kept as a ledger (16 sortable columns read across), with a rail added under Dealt (team ink) and Received.
- Single-player view: reworked. Facts strip, a Dealt against Received rope in place of the ring chart, the ship line plate with a ranked board of ships driven, a rope on the top rival, proper ship names in the per-ship ledger. The scope against the match median stays. Per-ship and weapon ledgers stay as ledgers.

### Economy
- Team against team: new. Seven ropes: scrap generated, from pools, loose collected, scrap spent, units, combat ships and structures built.
- Team ledgers: kept, because they are aligned line-by-line ledgers with nested thug rows and help marks; a rope cannot carry them.
- Loose collected over time: reworked to the mirrored plotter (Team 1 above the line, Team 2 below), with the 1 min / 2 min switch.
- Scrap pools over time: kept, because it is already two linked lanes on the site's engine, covered by the tests.
- Build order log: kept, because it is a timed, filterable log.

### Elo
- Commander ladder, Lobby rating moves: kept as diverging bars per player (they already read as tugs from the middle); type moved to poster and stencil, tracks flat.
- Selected player and Over / under scatter: kept, because the scatter is the one true two-axis picture on the page and it selects players on click (tested).

### Combat
- Team performance: kept as the two-shape scope. The kit scope draws one shape against a median; this one overlays both teams with hover values.
- Weapon meta: reworked to a ranked board.
- Kill feed: kept, because it is a timed, filterable log.
- Vehicle destruction breakdown: reworked to a ranked board.
- Combat timeline: reworked to the mirrored plotter. Players or Teams, zoom by wheel, pinch or box, pan, reset, key toggles, readout, click a moment to open it in the 3D replay.

### Rivalries
- Top rivalries: reworked to tugs of war (first pass).
- Rivalry comparison scope and the two heat grids: kept, because the scope overlays two chosen players and the grids are already cell grids.

### Weapons & Accuracy
- Per-player weapon breakdown: kept, because a stacked bar a player is the one form that shows the mix and the total together.
- Accuracy & Range: kept as a ledger with its inline range and envelope bars.
- Weapon engagement range: kept, because it is a range strip with a median mark and three switches.
- Weapon accuracy ranking: reworked to a ranked board on a 0 to 100 scale.

### Movemint
- Heat maps (team and one a player): kept, because they are already cell grids on the map.
- Movemint leaderboard: kept as a ledger.
- Time by distance band: reworked to band rails, one row a player.

### Storyline
- The verdict: reworked. Flat plates, stencil values, a rope under each of the five team comparisons.
- Match timeline lanes: kept, because they are already linked lanes on the site's engine, covered by the tests.
- Key moments: kept, because it is a timed log that links into the lanes and the replay.

### 3D Replay
- Frame: square corners and a ruled edge. The replay and its HUD are untouched by rule. Opened live on 2026-11-18T05-43-51 in dark and light, 1440 and 390: the quality dialog shows, the scene loads, play advances the clock.

## Defect pass
- Fullscreen: the combat timeline and the loose-scrap chart open as the same plotter (wheel, pinch, box zoom, strip, readout; the timeline still opens the 3D replay on a click); weapon meta, weapon accuracy and vehicle kills open as the same ranked board. Covered by five tests in `scripts/restyle_charts.mjs`.
- For you: plates fill every row (no empty cells on desktop). Single-player facts fill their rows on a phone. The ship plate caption sits in its own ruled band under the drawing.
- Wide ledgers on a phone (leaderboard, accuracy table): the rank and name columns stay pinned, a stripe on the right edge and a line under the table say there is more, and both change at the last column.
