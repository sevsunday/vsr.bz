# meta: what the check saw

Address: `/meta/`  
Title: Meta — VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b4` (dark and light, 1440 and 390 wide).
Reworked section by section (see the list at the end of this file).
Open lines: 7.

## Menus

- [x] Matches (Matches#0)
- [x] ODF (ODF#1)
- [x] Models (Models#2)
- [x] Players (Players#3)
- [x] Tools (Tools#4)
- [x] (#5) -> the theme menu, replaced by the dark/light switch (by design)
- [x] Settings (Settings#6)

## Tabs

- [x] Faction (meta-tab-faction-btn)
- [x] Playtime (meta-tab-playtime-btn)
- [x] F9 stats (meta-tab-f9-btn)

## States

### first

- [x] controls: 13
- [x] heading: Meta
- [x] heading: Faction win rate by map
- [x] heading: Faction win rate by map
- [x] heading: Faction Matchups
- [x] heading: Faction Matchups
- [x] heading: Faction Win Rate
- [x] heading: Faction Win Rate
- [x] chart: meta-faction-winrate-canvas  <- replaced by a hand-built instrument in place; the full chart still draws in fullscreen (checked by script)
- [x] table  (15 rows): Map | Matches | ISDF | Hadean | Scion
- [x] table  (3 rows):  | ISDF | Hadean | Scion

### tab-meta-tab-faction-btn

- [x] controls: 13
- [x] heading: Meta
- [x] heading: Faction win rate by map
- [x] heading: Faction win rate by map
- [x] heading: Faction Matchups
- [x] heading: Faction Matchups
- [x] heading: Faction Win Rate
- [x] heading: Faction Win Rate
- [x] chart: meta-faction-winrate-canvas  <- replaced by a hand-built instrument in place; the full chart still draws in fullscreen (checked by script)
- [x] table  (15 rows): Map | Matches | ISDF | Hadean | Scion
- [x] table  (3 rows):  | ISDF | Hadean | Scion

### tab-meta-tab-playtime-btn

- [x] controls: 19 -> 92 now
- [x] heading: Meta
- [x] heading: Match Duration
- [x] heading: Match Duration
- [x] heading: Player Count
- [x] heading: Player Count
- [x] heading: Start hour Timezone Your timezone (UTC−6) Pacific (UTC−8) Mountain (UTC−7) Centr
- [x] heading: Start hour
- [x] heading: Day of week
- [x] heading: Day of week
- [x] heading: Month
- [x] heading: Month
- [x] heading: Matches Over Time Weeks Months
- [x] heading: Matches Over Time
- [x] chart: meta-duration-canvas  <- replaced by a hand-built instrument in place; the full chart still draws in fullscreen (checked by script)
- [x] chart: meta-playercount-canvas  <- replaced by a hand-built instrument in place; the full chart still draws in fullscreen (checked by script)
- [x] chart: meta-when-hour-canvas  <- replaced by a hand-built instrument in place; the full chart still draws in fullscreen (checked by script)
- [x] chart: meta-when-weekday-canvas  <- replaced by a hand-built instrument in place; the full chart still draws in fullscreen (checked by script)
- [x] chart: meta-when-month-canvas  <- replaced by a hand-built instrument in place; the full chart still draws in fullscreen (checked by script)
- [x] chart: meta-overtime-canvas

### tab-meta-tab-f9-btn

- [x] controls: 10
- [x] heading: Meta
- [x] heading: F9bomber's stats
- [x] heading: F9bomber's stats
- [x] table  (3 rows): Faction | Picks | Wins | Win %
- [x] table  (8 rows): Commander | W–L | Games
- [x] table  (8 rows): Map | Games

## Rework, section by section (package B4)

- Hero: reworked. Stencil META title with four ruled facts (matches, top faction, most played map, busiest hour).
- Faction win rate by map: kept as a ledger: one row per map, three faction rates read across.
- Faction matchups: kept as a ledger: a three by three grid of rates with counts.
- Faction win rate: reworked. Three rate rows (stencil percent, bar in the faction ink with the 50% mark, wins of decided games) in place of the canvas bar chart. The fullscreen button still draws the full chart.
- Match duration, Player count, Start hour, Day of week, Month: reworked. Hand-built cell histograms (peak column in signal ink, value on hover or focus) in place of five canvas bar charts. Fullscreen still draws the full chart. The check reads this as "charts 6 -> 1" on the Playtime tab and "1 -> 0" on Faction; that is this swap.
- Matches over time: kept as is, because it is a time line on the site's own engine with zoom and pan.
- F9bomber's stats: kept as three ledgers.

## Defect pass
- On a phone the map table pins its map column and shows the sideways-scroll cue.
