# match: what the check saw

Address: `/matches/?match=2026-11-18T05-20-02`  
Title: VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b2` (dark and light, 1440 and 390 wide).
Reworked section by section (see the list at the end of this file).
Open lines: 5.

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

- [x] controls: 40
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
- [x] chart: economy-loose-chart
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

- [x] controls: 32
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
- [x] chart: weapon-meta-chart
- [x] chart: vehicle-kills-chart
- [x] chart: timeline-chart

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
- [x] chart: canvas  <- rivalry ring replaced by a tug of war on the same two numbers (checked by script: five tugs, click still picks the pair)
- [x] chart: canvas  <- rivalry ring replaced by a tug of war on the same two numbers (checked by script: five tugs, click still picks the pair)
- [x] chart: canvas  <- rivalry ring replaced by a tug of war on the same two numbers (checked by script: five tugs, click still picks the pair)
- [x] chart: canvas  <- rivalry ring replaced by a tug of war on the same two numbers (checked by script: five tugs, click still picks the pair)
- [x] chart: canvas  <- rivalry ring replaced by a tug of war on the same two numbers (checked by script: five tugs, click still picks the pair)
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
- [x] chart: weapon-accuracy-chart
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
- [x] chart: ring-histogram-chart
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

- Match header: reworked. The map name is the hero (stencil), duration and players are stencil numerals, the submitter is in poster type. The picker, raw data, map page and F9 log buttons and the filter are unchanged controls.
- Outcome: kept as is, because the two team cards are already plates in the team inks with stencil numerals; names and numbers read clearly in both modes.
- Match highlights: kept as is, because each is already a small plate with a stencil numeral.
- Player leaderboard and the other tables: kept as ledgers: wide, sortable, read across.
- Economy tab: kept as two mirrored ledgers with the bank-state strip; charts on the site's engine.
- Elo tab: kept as is, because Commander ladder and Lobby rating moves are already diverging bars per player, with the expectation scatter beside them.
- Combat tab: kept as is, because Team performance is the scope and the rest are bars, feed and timeline on the site's engine with zoom, pan and linked hover.
- Rivalries tab: reworked. Top rivalries is a list of tugs of war (damage each way) in place of five small ring charts; the check reads this as "charts 6 -> 1". Rivalry comparison stays the scope; the two heat grids stay.
- Weapons & Accuracy, Movemint, Storyline: kept as is, because they are already instruments (stacked bars, range and envelope bars, heat maps, verdict plates, the match timeline with linked lanes).
- 3D Replay: untouched by rule.
