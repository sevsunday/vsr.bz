# elo: what the check saw

Address: `/elo/`  
Title: ELO — VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b4` (dark and light, 1440 and 390 wide).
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

- [x] VSR-C Elo (elo-tab-vtsr-c-btn)
- [x] VSR-T (elo-tab-leaderboard-btn)
- [x] How it works (elo-tab-how-btn)
- [x] Does it work? (elo-tab-accuracy-btn)
- [x] Upcoming (elo-tab-upcoming-btn)

## States

### first

- [x] controls: 15
- [x] heading: ELO
- [x] heading: Commander Ratings — VSR-C Includes 71 games from F9bomber. SeasonCareer Season 1
- [x] heading: Commander Ratings — VSR-C
- [x] heading: Placing
- [x] table vtsr-c-table (18 rows):  | # | Commander | VSR-C | Record | Win % | Games | Season best | Last
- [x] table vtsr-c-unranked-table (12 rows):  | # | Commander | VSR-C | Record | Win % | Games | Season best | Last

### tab-elo-tab-vtsr-c-btn

- [x] controls: 15
- [x] heading: ELO
- [x] heading: Commander Ratings — VSR-C Includes 71 games from F9bomber. SeasonCareer Season 1
- [x] heading: Commander Ratings — VSR-C
- [x] heading: Placing
- [x] table vtsr-c-table (18 rows):  | # | Commander | VSR-C | Record | Win % | Games | Season best | Last
- [x] table vtsr-c-unranked-table (12 rows):  | # | Commander | VSR-C | Record | Win % | Games | Season best | Last

### tab-elo-tab-leaderboard-btn

- [x] controls: 16
- [x] heading: ELO
- [x] heading: VSR-T Ladder SeasonCareer Season 1 · Jul–Dec 2026Preseason · Jan–Jun 2026 · Fina
- [x] heading: VSR-T Ladder
- [x] heading: Placing
- [x] table vtsr-table (39 rows): Band | Player | Position | Season W–L | Season best | Season games
- [x] table vtsr-unranked-table (12 rows): Band | Player | Position | Season W–L | Season best | Season games

### tab-elo-tab-how-btn

- [x] controls: 31
- [x] heading: ELO
- [x] heading: The short version
- [x] heading: How VSR-T moves
- [x] heading: Why winning doesn’t move VSR-T
- [x] heading: Bands and tiers
- [x] heading: Commanders: VSR-C
- [x] heading: Seasons
- [x] heading: Which ladder rates my game?
- [x] heading: What’s next
- [x] table  (6 rows): Tier | Rating range | 
- [x] table  (4 rows): Players per side | Rated by | Notes

### tab-elo-tab-accuracy-btn

- [x] controls: 12
- [x] heading: ELO
- [x] heading: Bigger gaps, better calls
- [x] heading: Is it getting better?
- [x] heading: Commander ratings (VSR-C)
- [x] heading: Do winners deal more damage?
- [x] heading: Commander economy (recorded, not scored)
- [x] heading: New model in testing Running
- [x] chart: elo-history-chart
- [x] table  (3 rows): Stronger team’s edge, as win chance | Games | Favorite won
- [x] table  (6 rows): Main reason | Favorite won
- [x] table  (4 rows): Thug weight | Favorite won | Log-loss
- [x] table  (4 rows): Win/loss share | Favorite won | Log-loss

### tab-elo-tab-upcoming-btn

- [x] controls: 12
- [x] heading: ELO
- [x] heading: The short version
- [x] heading: Today and the new model
- [x] heading: Why change
- [x] heading: How it works
- [x] heading: What about factions?
- [x] heading: How we’ll know it works
- [x] heading: Where you see it now
- [x] heading: Other rating systems
- [x] heading: Sources
- [x] table  (7 rows):  | Today | New model
- [x] table  (4 rows): Model | Log-loss | Winners named
- [x] table  (4 rows): 
- [x] table  (9 rows): System | What it does | Here

## Rework, section by section (package B4)

- Hero: reworked. Stencil ELO title with ruled facts (top commander by career rating, commanders on the ladder, players rated on VSR-T, the open season).
- VSR-C ladder: reworked. The top three stand as podium plates (rank, name, rating, record with pips or a win bar) above the ledger. The ledger itself is kept: eight sortable columns and an expanding detail row per commander.
- VSR-T ladder: kept as is, because it is already a band ledger with a position bar per player; VSR-T is never shown as a number.
- How it works, Does it work?, Upcoming: reworked for reading. Long paragraphs in the reading face at 15px with a 74 character measure; section heads in poster type over a rule. Tables, KPI tiles and the accuracy chart are kept.

## Defect pass
- On a phone the ladder pins its marker, rank and name columns and shows the sideways-scroll cue.
