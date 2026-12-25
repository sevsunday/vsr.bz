# players: what the check saw

Address: `/player/`  
Title: VSR — Players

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

- [x] Players (#vt-hub-tab-players)
- [x] Leaderboards (#vt-hub-tab-leaderboards)
- [x] Commanders (#vt-hub-tab-commanders)
- [x] Trends (#vt-hub-tab-trends)
- [x] Highlights (#vt-hub-tab-highlights)

## States

### first

- [x] controls: 47
- [x] heading: Players

### tab-vt-hub-tab-players

- [x] controls: 47
- [x] heading: Players

### tab-vt-hub-tab-leaderboards

- [x] controls: 35
- [x] heading: Players
- [x] heading: Career Leaderboard Per matchTotalsAll
- [x] heading: Career Leaderboard
- [x] heading: Ship specialists
- [x] heading: Ship specialists
- [x] heading: Top 3 per ship — PvP K/D
- [x] heading: Role boards
- [x] heading: Role boards
- [x] heading: Best commanders (win %)
- [x] heading: Best thugs (win %)
- [x] heading: VSR-T ladder
- [x] heading: VSR-T ladder
- [x] table vt-hub-career-table (34 rows): # | Player | Matches | PvP/m | PvE/m | Dealt/m | Rcvd/m | Net/m | Ratio | Accuracy | K/m | D/m | Unit/m | Movemint | Fav weapon | # Wpns
- [x] table  (28 rows): # | Player | PvP K/D | K/D | Damage / min | Accuracy | Time in ship | Matches
- [x] table  (21 rows): # | Commander | Win % | W–L | VSR-C | Income/min | Ships/match
- [x] table  (31 rows): # | Thug | Win % | W–L | VSR-T | Axes z | K/D | Dealt/match

### tab-vt-hub-tab-commanders

- [x] controls: 30
- [x] heading: Players
- [x] heading: Commander cohort
- [x] heading: Commander cohort
- [x] heading: Commander leaderboard
- [x] heading: Commander leaderboard
- [x] heading: Economy leaders
- [x] heading: Economy leaders
- [x] heading: Head-to-head
- [x] heading: Head-to-head
- [x] heading: Faction picks
- [x] heading: Faction picks
- [x] chart: vt-hub-faction-picks
- [x] table  (8 rows): # | Commander | VSR-C | Recorded W–L (scope)
- [x] table vt-hub-cmdr-table (17 rows): # | Player | Cmd | Thug | W–L (cmd) | Win % cmd | Win % thug | Dealt/m cmd | Dealt/m thug | K/m cmd | K/m thug | Faction

### tab-vt-hub-tab-trends

- [x] controls: 47
- [x] heading: Players
- [x] heading: Stat trends by quarter
- [x] heading: Stat trends by quarter
- [x] heading: Ship usage by quarter
- [x] heading: Ship usage by quarter
- [x] heading: Faction picks & win rate
- [x] heading: Faction picks & win rate
- [x] heading: Player-base activity
- [x] heading: Player-base activity
- [x] heading: Strength of schedule Commanders Thugs Show under 8 matches Show unranked
- [x] heading: Strength of schedule
- [x] heading: Form over time
- [x] heading: Form over time
- [x] heading: VSR-C climb
- [x] heading: VSR-T climb
- [x] chart: vt-hub-trend-chart
- [x] chart: vt-hub-ship-meta
- [x] chart: vt-hub-faction-meta
- [x] chart: vt-hub-activity
- [x] chart: vt-players-schedule-chart
- [x] table vt-players-schedule-table (17 rows): Player | Matches | Opp. thugs | Thug gap | Opp. cmdr VSR-C | Current VSR-C

### tab-vt-hub-tab-highlights

- [x] controls: 30
- [x] heading: Players
- [x] heading: Career Highlights
- [x] heading: Career Highlights
- [x] heading: Global rivalries
- [x] heading: Global rivalries
- [x] table  (10 rows): # | Pair | A → B | B → A | Total | Tilt

## Rework, section by section (package B3)

- Hero: reworked. Stencil title with players, tier counts and rated matches as a ruled facts strip.
- Filter bar and tabs: kept as is, because they are controls; they wear the kit's segmented and tab styles.
- Players tab, cards: kept as is, because each card is already a small instrument plate (VSR-C numeral, VSR-T band bar, two form strips, role and ship tags, verdict chip).
- Players tab, table view: kept as a ledger: one row per player, many sortable columns.
- Leaderboards tab: kept as ledgers, because every board is a wide sortable table (12 and more columns) and a ranked board would drop columns.
- Commanders tab: reworked. Cohort record carries pips; Head-to-head is a list of tugs on wins. Commander leaderboard and Economy leaders stay ledgers (sortable, many columns). Faction picks stays a stacked bar chart on the site's engine.
- Trends tab: kept as is, because the charts are time lines on the site's own engine.
- Highlights tab: kept as is, because the cards are winner plates and Global rivalries already has a tilt bar per pair.
