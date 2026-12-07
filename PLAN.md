# Elo seasons: implementation plan

VSR-T and VSR-C each get a season rating per calendar half-year. A new pipeline step computes them from the two lifetime histories and writes two new files. The ELO page ladders gain a Season view, and the profile gains one season line. Lifetime ratings, their files and the rating modules do not change.

Line references are to commit `f442e63a8`.

## Scope

**Ships**
- A season walk for VSR-T and VSR-C, one per calendar half-year in UTC.
- `scripts/seasons.py`, run by `process_stats.py` after the rating and joint blocks.
- `data/processed/elo_seasons.json` (standings for every season, read by pages) and `data/processed/elo_seasons_history.json` (the per-game season walk, read by gates).
- A Season | Career toggle on both ELO page ladders, a past-season picker, and one season line on the profile hero.
- A seasons memo, a gate, two gate edits and doc updates.

**Does not change**
- `scripts/elo.py`, `scripts/elo_commander.py`, `scripts/elo_joint.py`, `scripts/joint_test.py`.
- `elo_current.json`, `elo_history.json`, `elo_commander_current.json`, `elo_commander_history.json`: not one byte.
- `ELO_SCHEMA_VERSION` 22, `CMDR_ELO_SCHEMA_VERSION` 15, `PIPELINE_VERSION`, `match.schema_version`.
- Everything that predicts a game or identifies a player: Balonce, Suggest, Tools, the name pill, the who picker, the profile title strip, main band and Peak, the directory and hub cards, the home climbers, the OG card, the map pages, the dashboard and the match Elo tab.
- VSR-1v1 and VSR-2v2: no season walk.

## 1. Rules

### 1.1 Calendar

- H1 runs from 1 January 00:00 UTC up to 1 July. H2 runs from 1 July up to the next 1 January. Ends are exclusive.
- The id is `2026-H2`. The label is "Jul–Dec 2026".
- Jul–Dec 2026 is **Season 1** (`SEASON_ONE`), and each later half counts up by one: Jan–Jun 2027 is Season 2. Earlier halves are **Preseason**, unnumbered. The number is display only and needs no `SEASON_SCHEMA_VERSION` bump.
- A recorded match belongs to the half of its `match_date`. An F9bomber duel belongs to the half of its day-precision `date`.
- The open season is the half that holds the newest entry in either lifetime history, F9bomber duels included. If that half has no rated recorded match yet, the VSR-T season view says so and lists no one.
- A new half opens on the first build that sees a game in it. The walk is a replay, so past halves always re-derive from history.

### 1.2 What a half resets

Each half starts a fresh season rating, game count, record, season best, form, VSR-T band walk and placement. Lifetime ratings, K, provisional status, career stats, career ladders and the activity clock carry on untouched.

### 1.3 Seed

seed = 1500 + 0.5 × (R − 1500), where R is the stored lifetime `before` on the player's first rated row of the half.

- A debut player seeds at 1500.
- Seeding is lazy: a player gets a season rating when their first game of the half is rated.
- Inside one match, every seed is set before any season rating moves.
- No clamp: lifetime VSR-T never drops below 1000, so a VSR-T seed never drops below 1250. VSR-C has no floor.

### 1.4 VSR-T season update

Input: the rated entries of `elo_history.json` in file order. Per row: `before` (seed only), `performance` (P), `wins.s` (team) and the entry's `match_date`.

1. S is the player's season rating this half, or their seed.
2. S_ref is the median S over the reference rows: the other team's rows, where a row's team is known from `wins.s`. When this row's team is unknown, or the other team has no row, the reference rows are every other row. This mirrors `_reference_indices` in `scripts/elo.py`.
3. E = `elo.expected_performance(S, S_ref)`.
4. K = `elo.k_factor(n, days)`: n is the player's rated games before this match, days the time since their previous rated match. This is the lifetime K.
5. dR = K × `ELO_RATING_SCALE` (2.5) × (P − E).
6. A negative dR is multiplied by `ELO_K_LOSS_AVERSION` (0.85) × `floor_taper(S)`.
7. The new S is S + dR, never below `ELO_RATING_FLOOR` (1000). All rows of a match update together.

### 1.5 VSR-C season update

Input: the duels of `elo_commander_history.json` in file order. Per duel: `date`, `outcome` and `team_handicap` (`t1_thug_mean`, `t2_thug_mean`, `lambda`). Per side: `before` (seed only), `k` and `score_blend.s_blended`.

1. S is the commander's season rating this half, or their seed.
2. E = `elo_commander.expected_score(S_own, S_opp, T_own, T_opp, lam)`, with the stored thug means and lambda. The handicap is lifetime VSR-T, so a VSR-T season moves no VSR-C number.
3. The new S is S + k × (s − E), with k the stored lifetime K and s the stored `s_blended`. F9bomber duels count at full K like every other duel. No floor.

### 1.6 Placement, best, form, record, band

- **Placed**: 10 season games for VSR-T (`ELO_PROVISIONAL_THRESHOLD`), 5 season duels from any source for VSR-C (`CMDR_PROVISIONAL_THRESHOLD`). No activity clock. A placed player is never provisional, so the "?" band never appears in a season view.
- **Season best**: the highest season rating after a game this half. The seed does not count. VSR-C also records `peak_at` (match id or `f9:<row>`) and `peak_date`.
- **Form**: the last 10 season deltas, rounded to 2 dp as `win_history` is.
- **Record**: VSR-T W-L-D from `wins.s`. VSR-C W-L from `outcome`.
- **VSR-T band**: `vtsr_bands.walk_bands` over the seed followed by every season `after`. Null until placed.
- **Rounding**: `before`, `after`, `delta` and `seed` to 2 dp, `expected` to 4 dp. The running season rating stays unrounded.

### 1.7 Display

- The VSR-T season rating is never shown as a number: only the band, the position pin and season best as a raw band. No text, tooltip, `title` or `aria-label` carries its digits.
- The season VSR-T ladder keeps the career layout: tier and half groups, no `#`. The season VSR-C ladder is numbered, as the career one is, and shows the number.
- F9bomber duels keep their credit: the season VSR-C view shows the F9bomber credit line and link whenever a listed commander has F9bomber duels.

## 2. Data files

Both files are written with `json.dump(..., indent=2, ensure_ascii=False)` and carry no wall-clock stamp, so the same histories give the same bytes.

### 2.1 `elo_seasons.json`

Top level: `season_schema_version`, `season_compression` (0.5), `season_place_games` (10), `season_place_duels` (5), `open_season`, `season_one` (`2026-H2`), `external_provider` (copied from the commander history) and `seasons`, oldest first.

Each season: `id`, `label`, `number` (1 from Season 1, else null), `name` ("Season 1" or "Preseason"), `start`, `end`, `open`, `vsr_t` and `vsr_c`.

- `vsr_t`: `matches`, `players`, `rows`. One row per player who played that half, sorted by rating then name: `name`, `steam64`, `placed`, `games`, `record` `{w, l, d}`, `rating` (1 dp), `peak` (1 dp), `peak_at`, `seed`, `band_index`, `band_tier`, `band_half`, `band_label`, `win_history`.
- `vsr_c`: `duels`, `duels_external`, `rows`. One row per commander who played that half, sorted by rating then name: `key`, `name`, `steam64`, `placed`, `duels`, `duels_external`, `record` `{w, l}`, `rating` (2 dp), `peak`, `peak_at`, `peak_date`, `seed`, `win_history`.

About 150 KB.

### 2.2 `elo_seasons_history.json`

Top level: `season_schema_version`, `season_compression`, `vsr_t`, `vsr_c`.

- `vsr_t`: one entry per rated match in walk order: `match_id`, `season_id`, `rows` (`steam64`, `before`, `after`, `delta`, `expected`, and `seed` on the player's first game of the half).
- `vsr_c`: one entry per duel in walk order: `source`, `match_id`, `external_row`, `season_id`, `sides` "1" and "2" (`key`, `before`, `after`, `delta`, `expected`, and `seed` on the commander's first duel of the half).

About 0.89 MB, 77 KB gzipped. No page fetches it.

### 2.3 Versioning

`SEASON_SCHEMA_VERSION` starts at 1 and appears in both files. Bump it when the calendar, compression, seed rule, place lines or either update rule changes. Season values compare only across builds with the same version.

## 3. Pipeline step: `scripts/seasons.py`

**Contents.** Pure functions, no I/O:
- The calendar: season id for a timestamp, start, end, label and the open season.
- `SEASON_COMPRESSION`, `SEASON_SCHEMA_VERSION` and the seed.
- `self_check(elo_history, cmdr_history)`.
- `walk_vsr_t(elo_history)` and `walk_vsr_c(cmdr_history)`, returning the history payload rows.
- `standings(...)`, building the season blocks.
- `build(elo_history, cmdr_history)`, returning both payloads or raising.

**Reuse.** Import `k_factor`, `expected_performance`, `floor_taper`, `ELO_ANCHOR`, `ELO_RATING_SCALE`, `ELO_K_LOSS_AVERSION`, `ELO_RATING_FLOOR` and `ELO_PROVISIONAL_THRESHOLD` from `elo.py`. Import `expected_score`, `CMDR_ELO_ANCHOR` and `CMDR_PROVISIONAL_THRESHOLD` from `elo_commander.py`, and `walk_bands` and the band helpers from `vtsr_bands.py`. Neither rating module imports `seasons.py`.

**Keys.** VSR-T players by steam64. Commanders by steam64, else `name:` plus the name, the rule in `compute_commander_elo` (`scripts/elo_commander.py:812–814`).

**Self-check.** Before walking, rebuild every stored lifetime update from the stored fields with the same imported functions. Raise if any `after` misses by more than 0.02 or any `expected` by more than 0.0001. Today's largest misses are 0.0131 and 0.00006 on VSR-T, 0.0098 and 0.00006 on VSR-C. This stops a lifetime rule change, or a match whose teams the history cannot recover, from publishing wrong seasons.

**Inputs are read-only.** The step never mutates the dicts it receives.

**Forbidden names.** `seasons.py` must not name `elo_joint`, `joint_test`, `__vtJoint`, `jointWinProb`, `jointLobbyProb`, or any F9 ledger token `check_f9_ledger.py` bans in `elo.py`. It sees F9bomber duels only as rows of the commander history.

**`process_stats.py` wiring.**
- Add a block after the joint-model block (ends `:12985`) and before the forensic passes (`:12987`).
- Run it only when both `elo_history` and `cmdr_history` are set.
- Use the soft-fail pattern of the VSR-1v1 and VSR-2v2 blocks: `try`, call `seasons.build`, write both files and print a one-line summary. `except Exception` prints `WARN: ...` and writes nothing.
- Add both files to the `load_cache_index` skip set (`:3291–3305`).

CI needs no change: its publish allow-list already matches `data/processed/*.json`.

## 4. Site changes

### 4.1 ELO page (`elo/index.html`, `js/elo.js`, `js/vtsr-display.js`)

**Loading.** Add `elo_seasons.json` to the boot `Promise.all` in `js/elo.js` through `fetchJson`, which returns null on a 404. With no file, the toggle stays hidden and the page renders as today.

**Toggle.** Add a Season | Career control to the `#section-vtsr` and `#section-vtsr-c` card headers.
- One state for both ladders, Season by default.
- A past-season picker beside it lists `seasons`. Closed seasons read "Final standings".
- URL params `view=career` and `season=<id>` set the state, next to the existing `?tab=`.

**VSR-T Season view.**
- `VTSRDisplay.seasonVtsrRow(row)` maps a season row onto the fields the career code reads: `rating` → `vtsr`, the band fields → the band fields, `games` → `matches_played`, `record` → `wins_record`, `peak` → `peak_vtsr`, the last form entry → `last_delta`. `bandFor`, `positionPinPct`, `ladderCompare`, `vtsrSort` and the tier grouping then work unchanged. Only placed rows (10+ games) are grouped, so none reads as provisional.
- `renderVtsrGroupedRows` gains `rowRenderer` and `colSpan` parameters. Their defaults keep today's output.
- New `renderSeasonVtsrRow` columns: Band, Player, Position, Season W-L, Season best (`rawBandFor(peak)`), Season games. It has no detail panel.
- `renderLeaderboard` branches on the view. In Season view it swaps in a season `<thead>` (the career one is static in `elo/index.html`), groups placed rows, and lists unplaced rows under "Placing" with "n of 10 games". The banner explains the season in one sentence.

**VSR-C Season view.**
- An adapter maps a season row onto the career fields: `rating` → `vtsr_c`, `record` → `wins` and `losses` (draws 0), win share → `win_pct`, `duels` → `matches_commanded_rated`, `peak` → `peak_vtsr_c`, plus `peak_date`, `duels_external` and `last_delta`.
- `renderCmdrLadderRow` gains an option that drops the detail row and the progress chip. `cmdrSort` and `renderCmdrTableHtml` then serve both views.
- Placed commanders are numbered. Unplaced ones sit under "Placing" with "n of 5 duels".
- The F9bomber credit line uses the season's `duels_external` and `external_provider`.

### 4.2 Profile (`js/player.js`)

- Add `elo_seasons.json` to the boot `Promise.all` with `.catch(() => null)`.
- In the `renderOverviewTab` hero card, add one line under the Peak line: the open season's label, then the VSR-T season band or "Placing: n of 10 games", and the season W-L.
- If the player commanded this half, the line adds the season VSR-C or "Placing: n of 5 duels" and that W-L.
- No line when the player has no game this half.

### 4.3 Copy

- `js/vtsr-explainers.js`: a short Seasons paragraph covering halves, the halfway seed in words, the 10-game and 5-duel place lines, and that the gauge and the profile's main band stay career. No VSR-T figures.
- `js/elo-upcoming.js`, joint section: two sentences. Seasons are calendar halves, and each half spans two of the joint model's quarters, which are its time step and not seasons.

## 5. Joint model and switch test

- Each half is exactly two quarters of the joint model's grid (`block_months` 3, `origin_year` 2025). 2026-H2 is blocks 6 and 7.
- `DEFAULT_CONFIG`, the frozen config hash `6b38185d5538c351` and `FREEZE_DATE` 2026-11-26 do not change.
- The season step runs after the joint block and its ledger append, and writes nothing into the lifetime histories. So `build_duels` digests, `p_live` and `p_baseline` cannot move.
- The preview line under the Balonce meter does not change.

## 6. Gates

Gates live in the local `_investigation/` folder, which git ignores, and run by hand. The self-check in `seasons.py` is the season check that runs on every build.

**New: `_investigation/check_seasons.py`**
- **Lifetime untouched.**
  - `scripts/elo.py` and `scripts/elo_commander.py` show no diff against the pre-season commit.
  - The step leaves its input dicts equal to deep copies taken before it ran.
  - A full `process_stats.py` run at the pre-season and season commits gives a byte-identical `elo_history.json`. Every other output except the two season files matches once `computed_at` and `generated_at` are dropped.
- **Independent replay.** A second implementation that does not import `seasons.py` rebuilds both walks from the committed histories.
  - Every season `before`, `after` and `expected` matches within rounding.
  - Rebuilt standings equal `elo_seasons.json`. This also catches files left stale by a failed step.
  - In each ladder's first half (VSR-T 2026-H1, VSR-C 2025-H1) every seed is 1500, so season `after` equals lifetime `after` within 0.02. Today's largest gaps are 0.018 and 0.005.
  - Seeds follow 1.3 and appear only on first games of a half.
- **Self-check margin.** Print the largest lifetime-rebuild misses next to the 0.02 and 0.0001 limits.
- **Counts and credit.** VSR-T W + L + D = `games`. VSR-C W + L = `duels`. `duels_external` sums to the half's F9bomber duels. `external_provider` matches the commander file.

**Edited**
- `check_joint_separation.py`: add `scripts/seasons.py` to the files that must not name joint symbols. Fail if `elo_joint.py` or `joint_test.py` names either season file or `seasons`.
- `check_f9_ledger.py`: add `scripts/seasons.py` to the ledger-free list. Add the season record sums, printing "ok" only when they pass.

**Must still pass, unedited**: `check_vtsr_bands.py`, `check_balonce_parity.mjs`, `check_explainer_examples.mjs`, `check_upcoming_tab.mjs`, `golden_joint_inert.py`, `check_joint_config.py`, `check_joint_parity.mjs`, `check_1v1_separation.py`, `check_f9_feed_scenarios.py`.

## 7. Implementation order

1. **Memo.** Write `critique/decisions/elo-seasons.md`. It freezes the calendar, compression 0.5, the seed rule, the place lines, the lifetime gauge, identity surfaces and VSR-C handicap, and the separate-step design, and records the appendix figures.
2. **`scripts/seasons.py`.** Build calendar, seed, self-check, both walks and standings, and run `build()` on the committed histories by hand.
   - Done when: the self-check passes, the first-half equality holds, and the 2026-H2 counts match the appendix (38 VSR-T players with 26 placed, 18 placed commanders).
3. **Pipeline.** Wire the block into `process_stats.py` and add the cache skip entries. Run the full pipeline.
   - Done when: both season files are written, a second run gives identical bytes, and `git diff` shows no change to any lifetime file.
4. **Gates.** Write `check_seasons.py` and edit the two gates. Run every gate in section 6.
   - Done when: all pass.
5. **Ship the data.** Commit the code, the memo and the two season files. No page reads them yet.
6. **ELO page.** Add the adapters, the renderer parameters, both season views, the toggle, the picker and the URL params.
   - Done when: Season and Career views render on both ladders, an old season opens from its URL, deleting `elo_seasons.json` restores today's page, and no VSR-T season digit shows in the DOM.
7. **Profile and copy.** Add the profile season line, the explainer paragraph and the Upcoming sentences, then rerun `check_explainer_examples.mjs` and `check_upcoming_tab.mjs`.
8. **Docs.**
   - `DEVELOPER_GUIDE.md`: a §13 subsection after 13.17 and a pointer in 13.12.
   - `docs/DATA_DICTIONARY.md`: a section for both files after §20, and the season-to-quarter note in §20.
   - `.cursor/rules/filter-contract.mdc`: rows for both files (corpus-wide, not filter-aware).
   - `.cursor/rules/project-overview.mdc`: a Seasons bullet.
   - `CLAUDE.md` and `AGENTS.md` rule 3: add `SEASON_SCHEMA_VERSION` as a fourth, orthogonal version.

## Appendix: figures for the memo

All from the committed histories at `f442e63a8`.

- **Corpus.** 292 rated recorded matches (2026-04-16 to 2026-11-18), 48 VSR-T players, 2,505 rated rows. 837 VSR-C duels (545 F9bomber), 2025-01-02 to 2026-11-28.
- **Halves.**
  - VSR-T 2026-H1: 82 matches, 34 players, median 19 games, 21 placed.
  - VSR-T 2026-H2 to date: 210 matches, 38 players, median 24.5, 26 placed.
  - Placed commanders per half: 8 (2025-H1), 14 (2025-H2), 27 (2026-H1), 18 (2026-H2).
  - A quarter is too thin: 2026 Q3 had 71 matches and a median of 10.5 games, and July plus August held 5 rated matches.
- **Soft reset in 2026-H2.** The season band differs from the career band for 10 of 38 players (6 by a tier). Players with 10+ season games have closed a median 0.85 of the seed gap. Spearman 0.997 between the two orders among the 26 placed. A hard reset to 1500 would differ for 21 (13 by a tier).
- **Gauge.** On 2026-H2 VSR-C duels, lifetime log-loss is 0.6058 and season is 0.6191. Lifetime is better by 0.0133 ± 0.0066 per duel, so the gauge stays lifetime.
- **Handicap.** Season VSR-T as the handicap scores 0.6194 against 0.6191 for lifetime, so the handicap stays lifetime.
- **Identity.** Seeding from today's ratings moves 16 of 48 players to a different tier, so identity surfaces stay lifetime.
- **Files.** Season fields inside the lifetime histories would add 46 KB and 32 KB gzipped to pages that load them. The separate history is 77 KB gzipped and no page loads it.
