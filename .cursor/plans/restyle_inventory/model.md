# model: what the check saw

Address: `/models/?model=ivtank00`  
Title: Models — VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b9` (dark and light, 1440 and 390 wide).
Every line has a home.

## Menus

- [x] Matches (Matches#0)
- [x] ODF (ODF#1)
- [x] Models (Models#2)
- [x] Players (Players#3)
- [x] Tools (Tools#4)
- [x] (#5) -> the theme menu, replaced by the dark/light switch (by design)
- [x] Settings (Settings#6)
- [x] View0 (view-menu-btn)
- [x] Panels7 (panels-menu-btn)

## Dialogs

- [x] What these numbers mean (size-help)

## Phone only: menus

- [x] Panels0 (panels-menu-btn)

## States

### first

- [x] controls: 88
- [x] chart: canvas

## Rework, section by section (package B9)

- Page title: reworked. Stencil hero title (Models, LEGO Models, Studio renders) above the filters; the Models gallery had no title before.
- Gallery of picture plates, search, faction and type chips, sort: kept, because it is already a plate grid with its facts under each picture.
- 3D viewer and its panels: untouched by rule (3D scene). In light mode the viewer keeps its own backdrop.

## Defect pass
- Light mode: the viewer's flat light backdrop is the bone panel tone (`SCENE_BG.light` in `js/models-viewer.js`). The viewer's logic is unchanged.
