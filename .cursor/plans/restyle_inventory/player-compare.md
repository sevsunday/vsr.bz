# player-compare: what the check saw

Address: `/player/?compare=sev,domakus`  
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

## States

### first

- [x] controls: 30
- [x] heading: Compare
- [x] heading: Performance profile
- [x] heading: VSR-T band over time
- [x] heading: Stat-by-stat
- [x] heading: Common matches
- [x] chart: vt-compare-radar
- [x] chart: vt-compare-ts
- [x] table  (26 rows):  | Sev | Domakus
- [x] table  (105 rows): Map | Date | Winner | Sev | Domakus

## Rework, section by section (package B3)

- Hero: reworked. Stencil COMPARE title.
- Player slots: kept as is, because each slot is a plate in its player's ink with band bar and tags.
- Performance profile: kept as is, because it is the scope with one polygon per player.
- VSR-T band over time: kept as is, because it is a time line on the site's engine.
- Stat-by-stat: reworked into a mirrored board. Each cell carries a bar in its player's ink scaled to the row's largest value (hollow when negative); best and worst stay marked.
- Common matches: kept as a ledger: one row per match with each player's verdict.

## Defect pass
- Stat-by-stat: the better cell is bright ink with a mint edge, the worse is dim with a muted amber edge. No red or green text. The legend chips match.
