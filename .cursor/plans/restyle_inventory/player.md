# player: what the check saw

Address: `/player/sev/`  
Title: Sev — VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b3` (dark and light, 1440 and 390 wide).
Reworked section by section (see the list at the end of this file).
Every line has a home.

## Menus

- [x] Matches (Matches#0)
- [x] ODF (ODF#1)
- [x] Models (Models#2)
- [x] Players (Players#3)
- [x] Tools (Tools#4)
- [x] (#5) -> the theme menu, replaced by the dark/light switch (by design)
- [x] Settings (Settings#6)

## Tabs

- [x] Overview (#vt-player-tab-overview)
- [x] Performance (#vt-player-tab-performance)
- [x] Trends (#vt-player-tab-trends)
- [x] Commander (#vt-player-tab-commander)
- [x] Highlights (#vt-player-tab-highlights)
- [x] Loadout (#vt-player-tab-loadout)

## States

### first

- [x] controls: 14
- [x] heading: Sev
- [x] heading: Career snapshot
- [x] heading: Performance profile
- [x] heading: Rivalries
- [x] chart: vt-player-overview-radar
- [x] table  (5 rows): Rival | Damage dealt | Damage taken | Balance

### tab-vt-player-tab-overview

- [x] controls: 14
- [x] heading: Sev
- [x] heading: Career snapshot
- [x] heading: Performance profile
- [x] heading: Rivalries
- [x] chart: vt-player-overview-radar
- [x] table  (5 rows): Rival | Damage dealt | Damage taken | Balance

### tab-vt-player-tab-performance

- [x] controls: 31
- [x] heading: Sev
- [x] heading: Performance profile
- [x] heading: How to read this
- [x] chart: vt-perf-radar

### tab-vt-player-tab-trends

- [x] controls: 212
- [x] heading: Sev
- [x] heading: VSR-T history
- [x] heading: Axis over time
- [x] heading: Match log
- [x] chart: vt-rating-chart
- [x] chart: vt-axis-trend-chart
- [x] table vt-matchlog-table (191 rows): Date | Map | Role | Result | K-D | Dealt | Acc | Game | Band after | VOD | 

### tab-vt-player-tab-commander

- [x] controls: 19
- [x] heading: Sev
- [x] heading: Commander rating
- [x] heading: VSR-C history
- [x] heading: Commander economy v4 telemetry · 53 commanded matches with telemetry
- [x] heading: Opposing commanders
- [x] heading: Favorite maps
- [x] heading: Faction when commanding
- [x] heading: Rated duels
- [x] chart: vt-cmdr-rating-chart
- [x] table  (19 rows): Opposing commander | Faced | W-L-D | Their VSR-C
- [x] table  (39 rows): Map | Commanded | W-L-D | Win %
- [x] table  (105 rows): Date | Opponent | Result | Expected | Δ VSR-C | Map

### tab-vt-player-tab-highlights

- [x] controls: 14
- [x] heading: Sev
- [x] heading: Awards cabinet 391 per-match awards over 203 matches
- [x] heading: Career highlights

### tab-vt-player-tab-loadout

- [x] controls: 14
- [x] heading: Sev
- [x] heading: Career loadout
- [x] heading: Per-ship combat
- [x] table  (35 rows): Ship | Time | K-D | Dealt | Accuracy

## Rework, section by section (package B3)

- Title strip: reworked. The name is the hero (stencil, up to 96px).
- Rating plate: reworked. Band, peak, season and form spark on the left; four ruled facts on the right.
- Career snapshot: reworked. Ruled tile plate with stencil values.
- Performance profile (radar): kept as is, because it is already the hand-built scope drawn by `js/ink/chart.js` (player polygon against the dashed median).
- Rivalries: reworked. Nemesis and Favorite target carry a tug of war (damage dealt against damage taken); the top-5 table stays a ledger behind its fold.
- Performance tab: kept as is, because each axis card is already an instrument (position bar, percentile chip, per-match strip).
- Trends tab: kept as is, because every chart is drawn by the site's own engine with zoom, pan and linked hover; the charts are time lines and that is their best form.
- Commander tab: reworked. W-L-D cells in Opposing commanders and Favorite maps carry pips (one square per decided game); the stat strips are ruled tile plates. The tables stay ledgers: many columns, read across.
- Highlights tab: reworked. Awards cabinet tiles are flat plates with stencil counts. Career highlights cards kept: each is already a winner / runner-up plate.
- Loadout tab: reworked. The primary ship is drawn as a ship line plate (`js/ink/ship.js`, the Wrapped schematic). Career loadout stays a ranked board of bars; Per-ship combat stays a ledger (five columns, sortable reading).
