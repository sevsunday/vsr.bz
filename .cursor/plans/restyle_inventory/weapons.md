# weapons: what the check saw

Address: `/weapons/`  
Title: Weapons Lab — VSR

Written by `scripts/restyle_inventory.mjs` from the baseline run. Tick a line when the restyled page has it.

Ticked by `scripts/restyle_tick.mjs` from check run `r-b8` (dark and light, 1440 and 390 wide).
Every line has a home.

## Menus

- [x] Matches (Matches#0)
- [x] ODF (ODF#1)
- [x] Models (Models#2)
- [x] Players (Players#3)
- [x] Tools (Tools#4)
- [x] (#5) -> the theme menu, replaced by the dark/light switch (by design)
- [x] Settings (Settings#6)
- [x] Sound volume100% (Sound volume100%#7)

## Tabs

- [x] Shooting range (vt-wpn-tab-range)
- [x] Damage matrix (vt-wpn-tab-matrix)

## States

### first

- [x] controls: 22 -> 28 now
- [x] heading: Weapons Lab
- [x] heading: AT-Stab (gatstabvsr_c) ×1 from Tank→Scavenger (H, 3,000 HP)HP_CANNON_1Exact
- [x] heading: AT-Stab (gatstabvsr_c) ×1 from Tank→Scavenger (H, 3,000 HP)
- [x] heading: Damage vs Scavenger
- [x] heading: Ammo · Tank
- [x] heading: Fire and flight
- [x] heading: Extras
- [x] chart: canvas
- [x] table  (5 rows): 
- [x] table  (8 rows): 
- [x] table  (6 rows): 

### tab-vt-wpn-tab-range

- [x] controls: 28
- [x] heading: Weapons Lab
- [x] heading: AT-Stab (gatstabvsr_c) ×1 from Tank→Scavenger (H, 3,000 HP)HP_CANNON_1Exact
- [x] heading: AT-Stab (gatstabvsr_c) ×1 from Tank→Scavenger (H, 3,000 HP)
- [x] heading: Damage vs Scavenger
- [x] heading: Ammo · Tank
- [x] heading: Fire and flight
- [x] heading: Extras
- [x] chart: canvas
- [x] table  (5 rows): 
- [x] table  (8 rows): 
- [x] table  (6 rows): 

### tab-vt-wpn-tab-matrix

- [x] controls: 23
- [x] heading: Weapons Lab
- [x] heading: Per hitDPS (1 hardpoint)GunCannonMortarRocketSpecialShieldHandPackNot in armoryL
- [x] table  (104 rows): Reticle | Weapon | ODF | Cat | C/A | Source | Shots/s | Ammo/shot | Range m | N | L | H | S | D | A

## Rework, section by section (package B8)

- Shooting range scene and its HUD: untouched by rule (3D scene).
- Time to kill: reworked. The result is a stencil hero numeral; the notes under it are unchanged.
- Weapon card: the two lead stats (per hit, burst DPS) are stencil numerals. The rest stay as short ledgers of name and value with help marks.
- Pickers (ship, weapon, target) and range controls: kept, same controls.
- Damage matrix: kept as a sortable ledger (it is a matrix), with each armour cell shaded by its share of that weapon's best column, so strong and weak armour classes read at a glance. Weapon names in poster type.
