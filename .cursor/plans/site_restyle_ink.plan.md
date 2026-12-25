# Site restyle: ink

Started 2026-12-25. Owner: Sev. Branch `restyle/ink`, worktree `C:\Github\vt-stats-restyle`, local preview on `http://localhost:8770/`.

## Hard rules

- Local only. Never push, never merge into main, never deploy, never open a pull request. The live upload.vsr.bz service is never touched; its code is restyled locally in package U. Sev approves the local preview before anything is published.
- Commit locally, on `restyle/ink` only.
- Leave Sev's own checkout (`C:\Github\vt-stats`, its branch, its server on port 8765) alone.

## The goal

Give the whole site the look of its 2026 Wrapped page (`css/wrapped.css`, `js/wrapped/`).

- Flat ink. No blur, glow, soft shadow, fading gradient or rounded corner.
- Type: Big Shoulders Stencil for numerals and titles, Big Shoulders for headings, Martian Mono for data and controls, Geist only for long paragraphs in guides and docs.
- Two modes only: dark (default) and light (bone page, dark ink). Set by `data-mode` on `<html>`, saved under the existing `localStorage` key `kb-mode`.
- Remove Bootstrap and the 44 themes.
- Remove Chart.js. Every chart is hand-built: time lines with `js/ink/plotter.js`, simple charts with instruments. Every interactive feature a chart has today is kept: hover readout, wheel zoom, drag-box zoom, pan, pinch, reset, linked zoom, click a point, series on and off, redraw on filters.
- Bootstrap Icons stay.
- No sound outside Wrapped.
- Wrapped itself stays dark only and is not redesigned.
- All dependencies stay vendored, no CDN. The pipeline still computes; the browser only renders.

## Sev's rule: nothing is lost

Every redesigned page keeps all its data and every function. For each page:

1. Write an inventory first, from the code and from clicking the page before the change: every tab, panel, chart, table and column, control, filter, URL parameter, keyboard shortcut, saved setting, empty and error state. Save it as `.cursor/plans/restyle_inventory/<page>.md`.
2. Build until every line has a home.
3. Compare old and new on the same data with a script and tick each line.

Logic stays; only the surface changes. 3D scenes, the replay, the Game Explorer's in-game HUD and all maths stay untouched.

## Work packages, in order

Commit after each, with the inventory ticked.

- **A0 Safety net.** A Playwright script (`scripts/restyle_check.mjs`) that opens every page family in both modes at 1440 and 390 wide, clicks every menu, tab and dialog, records console errors and saves screenshots. Take a baseline before changing anything.
- **A1 Finish the kit** in `css/ink.css` and `js/ink/`: add calendar strip, cell histogram, heat grid, popover, collapse, side panel, toast.
- **A2 Recolour everything.** Point the 85 `--kb-*` variables at the inks in one alias file, delete `css/themes.css` and the theme picker, add the mode toggle, switch the glass layer's blur, shadow and rounding off through its `--vt-*` variables, new fonts.
- **A3 Bootstrap out.** Own CSS and JS that answer to the Bootstrap class names and `data-bs-*` attributes the site uses, then delete `vendor/bootstrap`. Rebuild the shared topnav, Settings gear, About, Who-are-you prompt and Wrapped button once.
- **B Pages**, each with its inventory:
  - B2 match dashboard first, all 10 tabs (overview, combat, weapons, rivalries, positioning, economy, storyline, elo, replay, you) and its dialogs
  - B1 home
  - B3 players hub, player template (regenerate pages) and compare
  - B4 ELO, Meta
  - B5 maps and map template (regenerate)
  - B6 ODF Browser and compare
  - B7 ODF Guide, Docs, Build Trees
  - B8 Weapons Lab
  - B9 Models, LEGO, LEGO Studio
  - B10 Tools, Game Explorer frame, Game Watch
  - B11 Raw browser
  - B12 YouTube, Discord Time, Discord, Join, Record, Beta, Ports, F9
  - B13 internal pages (colours and type only)
- **U Upload site** (added by Sev, 2026-12-25: "add upload.vsr.bz to your plan as well"). upload.vsr.bz is a FastAPI app in its own repository, `sevsunday/stats-portal`, deployed on Render. Sev's copy sits in the gitignored folder `C:\Github\vt-stats\portal`; never work there. Work in a separate worktree of that repository (`C:\Github\stats-portal-restyle`, local branch `restyle/ink`, no upstream).
  - Inventory every page, form, state and message first (templates: base, login, password, not_approved, upload, games, admin, selftest, error).
  - Keep every function: Steam sign-in, password check, upload with checks and progress, outcome confirmation, My games, Admin, health panel.
  - Swap the copied theme files (`static/css`, `static/js/theme.js`, `static/vendor/bootstrap`) for the ink kit. Point `tools/sync_site_theme.py` and its drift check at the new files.
  - The shared `vsr_theme` cookie carries only dark or light on both sites. Keep the server-side allow-list.
  - Run the portal's own tests (`pytest`).
  - Testing never reaches the live service. Run only `tools/dev_server.py` on this computer (port 8800, test sign-in form, state in `.local/state`, uploads to the bare `.local/site.git`). No real GitHub App keys, tokens, inbox branch, workflow or Render. If it cannot run without real credentials, stop and report.
  - Commit locally only. Never push, never deploy to Render, never open a pull request.
- **C Cleanup.** Remove the `--kb` aliases, the Bootstrap-named stand-ins, the glass layer and Chart.js. Rewrite `.cursor/rules/styling.mdc` and the developer guide.

## Copy rules

For any visible words: plain short sentences. People are "players". They "command" or "thug". They "drive" ships. Say "matches". "3v3s and up". Never show VSR-T as a number.

## Reporting

After setup, and after each package: what changed, the check script's result (pages checked, errors), anything from an inventory that could not be kept and why, and the local address to open. If something would require breaking a hard rule, stop and report.

## Starting kit (commit d84b1e56)

- `css/ink.css`: tokens for both modes, type classes, frame bar, plates, hero, tiles, buttons, segmented control, tags, fields, tab strip, ledger table, menu, dialog, tooltip, notice, plotter and instrument styles.
- `js/ink/plotter.js`: the time line (`plotter(host, opts)`, `timeLink()`), split and lines layouts, hover readout, wheel, box, pan, pinch, reset, overview strip, keys, linked window and crosshair.
- `js/ink/instruments.js`: ranked board, scope (radar), pips, tug of war, clock dial, contours.
- `js/ink/ui.js`: mode toggle, tabs, menus, dialogs, tooltips, sortable tables.
- `_restyle/`: the look-check page (`_restyle/index.html`).

## Log

- 2026-12-25 Setup. Worktree and branch created from `origin/claude/project-thread-zpdb9r` (main plus the kit; main was not ahead). Server on 8770. `_restyle/index.html` loads with no console errors (the only 404 is `/favicon.ico`, which the site has never had).
