# odf-guide: what the check saw

Address: `/odf/guide/`  
Title: VSR — ODF Guide

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b7` (dark and light, 1440 and 390 wide).
Every line has a home.

## Menus

- [x] Matches (Matches#0)
- [x] ODF (ODF#1)
- [x] Models (Models#2)
- [x] (#3) -> the theme menu, replaced by the dark/light switch (by design)
- [x] Settings (Settings#4)

## States

### first

- [x] controls: 8
- [x] heading: Start here
- [x] heading: Base classes
- [x] heading: Units
- [x] heading: Weapons
- [x] heading: Ordnance
- [x] heading: Effects
- [x] heading: Console commands
- [x] heading: About This Document
- [x] heading: What this covers
- [x] heading: How to use this page
- [x] heading: Mods and the current copy
- [x] heading: On this page

## Rework, section by section (package B7)

Checked with `restyle_check --label r-b7 --only odf-guide,docs,build --diff a3`: 0 errors, 0 differences.

- Reading layout (index, article, on this page): kept. It is long prose with property rows; Geist for the paragraphs, stencil chapter titles, mono property names. A reading page should stay a reading page.
- Top bar: fixed. The search sat centred over Upload and Matches (it did on the old site too); it now has its own place after the brand.
- Property rows: kept as name, default and description rows.
