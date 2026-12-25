# home: what the check saw

Address: `/`  
Title: VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b1` (dark and light, 1440 and 390 wide).
Reworked: hero band with facts strip; When we play is the kit cell histogram (was a canvas bar chart), same hours, same hover readout
Open lines: 1.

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

- [x] controls: 9 -> 33 now
- [x] heading: Online now
- [x] heading: Latest matches
- [x] heading: When we play
- [x] heading: Rising commanders
- [x] heading: Rising thugs
- [x] heading: Meta
- [x] chart: vt-home-hour-canvas -> replaced by the hand-built cell histogram `#vt-home-hour-plot` (same 24 hours, peak hour inked, hover readout per hour)

## Rework, section by section (package B1)

- Doors strip: kept as is, because the five links are cut plates with poster titles.
- Hero band: reworked. Stencil VSR title and the six numbers as one ruled facts strip.
- Online now: kept as is, because the lobby cards are live plates filled by the Game Watch poller.
- Latest matches: kept as is, because each row is a match plate with the map picture, the two commanders and the facts line.
- When we play: reworked. Hand-built cell histogram in place of the canvas bar chart.
- Rising commanders, Rising thugs: kept as is, because each is already a ranked board with a row of pips per player.
- Meta: kept as is, because the three faction win rates are ruled bars in faction inks and the map list is a ledger.

## Defect pass
- On a phone the hero strip comes first and the link plates follow it.
