# player: what the check saw

Address: `/player/sev/`  
Title: Sev — VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b3` (dark and light, 1440 and 390 wide).
Reworked: hub hero with a ruled facts strip; player page name as the hero; rating plate split into band and form on the left and four ruled facts on the right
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
