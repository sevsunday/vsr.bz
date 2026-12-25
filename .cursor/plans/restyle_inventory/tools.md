# tools: what the check saw

Address: `/tools/`  
Title: Lobby Tools — VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b12` (dark and light, 1440 and 390 wide).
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

- [x] ShitWheel (vt-tools-pill-shitwheel)
- [x] Coinflip (vt-tools-pill-coinflip)
- [x] Map Picker (vt-tools-pill-maproll)

## Dialogs

- [x] Reset (vt-tools-reset-all)
- [x] (#vt-tools-drand-howto-modal)

## Folds

- [x] (vt-tools-drand-collapse-toggle)

## States

### first

- [x] controls: 27
- [x] heading: Lobby 0
- [x] heading: Team Balonce 0/2 cmdrs Live
- [x] heading: Drand Verification drand quicknet ONLINE · next round in 2.3s
- [x] heading: Heads up — this page doesn't persist
- [x] chart: vt-tools-wheel-canvas

### folds-open

- [x] controls: 35
- [x] heading: Lobby 0
- [x] heading: Team Balonce 0/2 cmdrs Live
- [x] heading: Drand Verification drand UNREACHABLE · next round in —
- [x] heading: Verify a roll
- [x] heading: Session log
- [x] heading: Heads up — this page doesn't persist
- [x] chart: vt-tools-wheel-canvas

### tab-vt-tools-pill-shitwheel

- [x] controls: 35
- [x] heading: Lobby 0
- [x] heading: Team Balonce 0/2 cmdrs Live
- [x] heading: Drand Verification drand UNREACHABLE · next round in —
- [x] heading: Verify a roll
- [x] heading: Session log
- [x] heading: Heads up — this page doesn't persist
- [x] chart: vt-tools-wheel-canvas

### tab-vt-tools-pill-coinflip

- [x] controls: 34
- [x] heading: Lobby 0
- [x] heading: Team Balonce 0/2 cmdrs Live
- [x] heading: Drand Verification drand UNREACHABLE · next round in —
- [x] heading: Verify a roll
- [x] heading: Session log
- [x] heading: Heads up — this page doesn't persist

### tab-vt-tools-pill-maproll

- [x] controls: 35
- [x] heading: Lobby 0
- [x] heading: Team Balonce 0/2 cmdrs Live
- [x] heading: Drand Verification drand UNREACHABLE · next round in —
- [x] heading: Verify a roll
- [x] heading: Session log
- [x] heading: Heads up — this page doesn't persist

## Rework, section by section (package B10)

- Lobby, Team balance, Drand verification, ShitWheel, Coinflip, Map Picker: kept as the control panel they are. Every state past the empty one needs a live lobby, which a local preview does not have, so reshaping them could not be checked by eye. They carry the flat look, poster heads and mono controls of the base coat.
