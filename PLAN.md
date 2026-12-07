# Elo seasons: technical plan

This plan adds seasons to VSR-T, then VSR-C, then states how they relate to the joint model's quarters. Every constant comes from the source files. Measured figures come from an offline replay of the published rating histories (see "How this was checked").

The plan was checked against the vt-stats repository at commit `f442e63a8` (2026-12-04). Every source, data and doc file in the review pack is byte-identical to its copy at that commit, and every gate file to its copy in the local `_investigation/` folder, which git ignores. Line numbers and figures hold in both. Files the pack lacked (`elo/index.html`, `.github/workflows/process-uploads.yml`, `CLAUDE.md`) are cited from the repository. The pack, with `GROK.md` and its own `README.md`, sits in `_review/elo-seasons-pack/`, also ignored by git. In this plan, `GROK.md` and "the pack's `README.md`" mean the copies there.

## Recommendation

Keep every lifetime walk exactly as it is. Beside it, run a season walk per player for each calendar half-year in UTC. A player's season rating starts at a soft-reset seed, halfway between 1500 and their lifetime rating just before their first rated game of the half, and then moves by the lifetime update rule.

The season walk runs as its own pipeline step, `scripts/seasons.py`, after VSR-T and VSR-C. It reads the two lifetime histories the pipeline has just built and writes two new files: `elo_seasons.json` (standings for every season, read by pages) and `elo_seasons_history.json` (the per-game season walk, read by gates). `elo.py`, `elo_commander.py` and the four lifetime rating files do not change by one byte.

The season shows on the ELO page ladders and as one line on the profile. Everything that predicts a game or identifies a player stays lifetime: Balonce, Suggest, Tools, the who picker, the profile's main band and title strip, the directory cards, the OG card and the home climbers. VSR-C keeps lifetime VSR-T as its handicap, so a VSR-T season moves no VSR-C number. The joint model does not change. Each half is exactly two of its quarters.

No existing version number moves. A new `SEASON_SCHEMA_VERSION` starts at 1.

## Decisions

GROK.md is a proposal. Each row says whether this plan follows it or departs from it.

| Choice | Pick | GROK.md | Main reason |
|---|---|---|---|
| Kind of reset | Soft reset in a second walk. Lifetime walk untouched. | Follow | A hard reset gives 21 of 38 players a season band unlike their career band in 2026-H2, against 10 for the soft reset. |
| Where the season walk runs | A separate step over the published lifetime histories | Depart. GROK puts it inside `_rating_pass` and says opponent pools cannot be rebuilt from history. | The histories rebuild every stored update, so the rating modules need no change. |
| Where season data lives | Two new files | Depart. GROK adds season fields to the four lifetime files. | Those fields would add 78 KB gzipped to the two history files that the dashboard, the ELO page and every profile download. |
| Seed | 1500 + 0.5 × (lifetime rating before the player's first rated game of the half − 1500) | Depart. GROK seeds from the last season's final season rating, halves it again per half skipped, and seeds 1500 below the provisional line. | One compression of the best estimate. No compounding, no decay by another name, no games thrown away. |
| Length | Calendar half-year, UTC | Follow | 2026 Q3 had 71 rated matches and a median of 10.5 games per player. A calendar year would make the first VSR-T season the whole career. |
| Calendar source | Computed from the date | Depart. GROK keeps a hand-edited table in `elo.py`. | A missing table row would end seasons on 1 January. |
| K inside a season | Lifetime K: lifetime game count plus the inactivity boost | Follow | A season K reset gives veterans rookie K (52) in their first games of each half. |
| Pre-game gauge | Lifetime | Follow | Lifetime predicts 2026-H2 VSR-C duels better by 0.0133 ± 0.0066 log-loss per duel. |
| VSR-C handicap in the season walk | Lifetime VSR-T | Depart. GROK uses season VSR-T. | The same fit (0.6191 against 0.6194), and the VSR-T season walk keeps no downstream reader. |
| Identity surfaces | Lifetime | Depart. GROK shows the season on the hero, hub cards, home climbers, name pill and OG card. | On the seed alone, 16 of 48 players would change tier overnight. |
| Ladders | Season view by default, a Career toggle, a past-season picker | Follow | The season race needs one place to live. |
| Season ladder layout | The same as each career ladder: VSR-T in tier groups with no `#`, VSR-C numbered | Depart. GROK gives VSR-T a season place number. | The career VSR-T ladder prints no `#` (`js/elo.js:13–14`). A season view should not add one. |
| Season place line | 10 season games (VSR-T), 5 season duels (VSR-C), no activity clock | Depart. GROK adds the 90-day clock. | Placed then means not provisional, and standings never depend on the day someone reads them. |
| Season provisional flag | None. Placing replaces it. | Depart | Lifetime provisional already drives the "?" band. |
| Career stats | Unchanged | Follow | Career K/D and accuracy describe the career. |
| Schema | New `SEASON_SCHEMA_VERSION` 1. `ELO_SCHEMA_VERSION` 22 and `CMDR_ELO_SCHEMA_VERSION` 15 stay. | Depart. GROK bumps to 23 and 16. | The lifetime files do not change, so a bump would be false. |
| Past seasons | Kept in `elo_seasons.json` beside the open season | Depart. GROK lists seasons in the current files only. | Past standings stay viewable after the boundary. |
| Joint model | No change, and no season label on the preview line | Follow on the model, depart on the label | A season label beside the quarter label suggests the preview resets with the season. |
| New gate | `_investigation/check_seasons.py`: lifetime files unchanged plus an independent season replay | Extends GROK's `check_season_lifetime_stable.py` | The first half proves lifetime is untouched. The second proves the season math. |

## How this was checked

**Repository match.** All 109 files of the pack that came from the repository compare byte-identical with their repository copies at `f442e63a8`. The pack's `repo-README.md` is the repository's `README.md`.

**Review (2026-12-06).** A second pass checked every citation against the full working tree and re-derived every figure below from the committed histories. Where it found a wrong figure, input or line number, this plan now carries the corrected one.

**Replay.** A scratch replay read `data/processed/elo_history.json` and `elo_commander_history.json` and nothing else. It reproduces every published VSR-T `after` within 0.02, all 48 published VSR-T bands, and every stored VSR-C `expected` within 0.0001. F9bomber commander sides that have no steam64 are keyed by name, as `compute_commander_elo` keys them (`scripts/elo_commander.py:812–814`). Without that, five sides collide and the error rises to 0.037.

**Row rebuild.** Calling the rating modules' own functions (`elo.k_factor`, `elo.expected_performance`, `elo.floor_taper`, `elo_commander.expected_score`) on the stored fields of each row rebuilds every stored update. On VSR-T's 2,505 rated rows the largest miss is 0.0131 on `after` and 0.00006 on `expected`. On VSR-C's 837 duels it is 0.0098 on `after` and 0.00006 on `expected`, with the update reading each side's stored `score_blend.s_blended`. The misses come from rounding of the stored inputs. This is what lets the season walk run outside the rating modules.

**Snapshot.** 292 rated recorded matches (first 2026-04-16, last 2026-11-18), 48 rated VSR-T players and 2,505 rated deltas. 837 VSR-C duels: 545 from F9bomber and 292 recorded, first 2025-01-02, last 2026-11-28.

**Download cost.** As committed (LF line endings), `elo_history.json` is 1.44 MB and 122 KB gzipped, and `elo_commander_history.json` is 1.51 MB and 101 KB gzipped. Season fields inside them would add 25.5% (38% gzipped, 46 KB) and 17.5% (31% gzipped, 32 KB). The dashboard fetches `elo_history.json` on every session (`js/app.js:3718`), and the ELO page (`js/elo.js:2879`, `:2884`) and profiles (`js/player.js:756–757`) fetch both. The separate `elo_seasons_history.json` is about 0.89 MB and 77 KB gzipped, and no page fetches it.

**Medians.** The pack's `README.md` and `GROK.md` quote 30 games as the 2026-H2 median per player. The list has an even length and its median is 24.5. The lifetime median is 25.5 games.

## 1. Shared season rules

### 1.1 Calendar

- H1 runs from 1 January 00:00 UTC up to 1 July 00:00 UTC. H2 runs from 1 July up to the next 1 January. Ends are exclusive.
- The id is `2026-H2`. The display label is "Jul–Dec 2026". Seasons get no ordinal. VSR-C's first season is 2025-H1 (F9bomber duels only) and VSR-T's is 2026-H1, so "Season 1" would name two different halves.
- A recorded match belongs to the half that contains its `match_date`, the field both walks already order by. An F9bomber duel belongs to the half that contains its day-precision `date`.
- Seasons in the snapshot: VSR-T has 2026-H1 (closed) and 2026-H2 (open). VSR-C has 2025-H1, 2025-H2 and 2026-H1 (closed) and 2026-H2 (open).
- The next boundary is 2027-01-01. The season walk is a replay of history, so shipping after that date loses nothing. 2026-H2 closes and 2027-H1 opens on the first build that sees a 2027 game.
- Any change to the calendar, the compression, the seed rule or the place lines bumps `SEASON_SCHEMA_VERSION` and edits the seasons memo (section 7). Past seasons re-derive from history under the new rule.

### 1.2 The open season

The open season is the half that contains the newest entry in either lifetime history: the newest rated recorded match in `elo_history.json`, or the newest duel in `elo_commander_history.json`, F9bomber duels included. In the snapshot it is 2026-H2 (recorded 2026-11-18, F9bomber 2026-11-28).

If a new half has F9bomber duels and no recorded match yet, the VSR-T season view is empty and says the season has no rated games yet.

The open id lives only in `elo_seasons.json`. `elo_history.json` stays byte-identical after F9-only changes, as the manual reminder in `check_f9_ledger.py` requires, because the season step writes nothing into it. The two season files do change after F9-only changes.

### 1.3 Seed

seed = 1500 + 0.5 × (R − 1500), where R is the player's lifetime rating just before their first rated game of the half: the stored `before` on that row. The rule is the same on both ladders. The anchor is `ELO_ANCHOR` (`scripts/elo.py:82`) and `CMDR_ELO_ANCHOR` (`scripts/elo_commander.py:214`), both 1500.

- A debut player has R = 1500 and seeds at 1500. No special case is needed.
- Seeding is lazy. A player gets a season rating when their first game of the half is rated. Nobody gets a placeholder row.
- Inside one match, every seed is set before any season rating moves.
- Seeds stay inside the VSR-T floor without a clamp. Lifetime VSR-T never falls below 1000 (`ELO_RATING_FLOOR`, `scripts/elo.py:128`), so a seed never falls below 1250. VSR-C has no floor, and the lowest lifetime VSR-C in the snapshot (1279.7) seeds at 1389.9.
- 0.5 is a stated choice, not a fitted one. It halves every head start and keeps the order. A fit against VSR-C log-loss would push it toward 1, no reset at all, because lifetime is the better predictor (section 1.5). The memo records it as a product choice.

GROK.md seeds from the player's final season rating of their last season, multiplies the gap by 0.5 once per half crossed since then, and seeds 1500 for anyone under the lifetime provisional line. This plan departs on all three parts.

- Seeding from the last season compounds. That rating began from a compressed seed, so each season pulls the estimate further from the best one the site has. Lifetime is never compressed. On 2026-H2 VSR-C duels the lifetime seed scores 0.6191 log-loss and GROK's seed scores 0.6228.
- Extra halving per half skipped is decay. It pulls a returning player toward 1500 for being away. The site handles absence with the inactivity K boost (`K_INACTIVITY_BOOST_RATE` 0.05 per day, capped at `K_INACTIVITY_BOOST_MAX` 20, `scripts/elo.py:247–248`), and the joint model's decay test already lost (`critique/decisions/joint-skill-model.md`).
- A 9-game player already loses half their gap at the seed. Resetting them to 1500 throws away the games they did play.

### 1.4 What a new half resets and keeps

| | Resets each half | Kept (lifetime) |
|---|---|---|
| Rating | Season rating, to the seed | `vtsr`, `vtsr_c` |
| Games and record | Season games, season W-L | `matches_played`, `wins_record`, `matches_commanded_rated`, `wins`, `losses`, `draws` |
| K | Nothing | Lifetime game count and inactivity boost |
| Peak | Season best | `peak_vtsr`, `peak_vtsr_c` |
| Form | Season form (last 10 season deltas) | `win_history` |
| Band | Season band walk (VSR-T) | `band_index` and the other band fields |
| Ladder listing | Season placement (`placed`) | Career ladder listing (`leaderboard_eligible`) |
| Provisional | Nothing | `matches_provisional`, `provisional` |
| Career stats | Nothing | K/D, accuracy and every other career stat |
| Activity clock | Nothing | Unchanged and display-only |

### 1.5 The four named choices

**Reset: a soft reset in a second walk.** VSR-T in 2026-H2 as of 2026-11-18, with 38 players and 26 placed:

| Rule | Season band differs from career band | Of those, a different tier | Gap closed by players with 10+ season games (median) | Places changed among placed |
|---|---|---|---|---|
| Soft reset, lifetime seed, 0.5 | 10 | 6 | 0.85 | 5 (Spearman 0.997) |
| GROK seed | 9 | 6 | n/a | n/a |
| Hard reset to 1500 | 21 | 13 | 0.77 | 9 |

The soft reset gives a real race early in the half and converges toward the career picture as games accumulate. Players whose season band differs from their career band, by month end: August 5 of 9 (1 by a tier), September 9 of 28 (6), October 12 of 35 (7), November 10 of 38 (6).

VSR-C log-loss on the 275 duels of 2026-H2: lifetime 0.6058, soft reset with lifetime seed 0.6191, GROK seed 0.6228, hard reset 0.6463. Each season walk uses the stored lifetime K and team handicap.

Rejected:

- Hard reset to 1500 each half. It doubles the band churn, scores worst on VSR-C, and ranks the first weeks of every half by noise.
- Archive only: snapshot the lifetime ladder at each boundary and run no second walk. The season ladder would equal the career ladder, so there would be no race. Its useful part, past standings that stay viewable, survives in `elo_seasons.json`.
- K reset each half. See the Decisions table.
- Decay at the season start. See 1.3.
- Season ratings replacing lifetime ratings. Lifetime is the better estimate, and the joint switch test compares against lifetime `expected` (`scripts/joint_test.py:184`, `299–300`).

**Length: a calendar half-year.** Rated recorded matches by month: April 30, May 47, June 5, July 0, August 5, September 66, October 91, November 48 (to 11-18).

| Half | VSR-T matches | VSR-T players | Median games | 10+ games |
|---|---|---|---|---|
| 2026-H1 | 82 | 34 | 19 | 21 |
| 2026-H2 (open) | 210 | 38 | 24.5 | 26 |

| Half | VSR-C duels | F9bomber | Recorded | Commanders | 5+ duels |
|---|---|---|---|---|---|
| 2025-H1 | 65 | 65 | 0 | 23 | 8 |
| 2025-H2 | 166 | 166 | 0 | 29 | 14 |
| 2026-H1 | 331 | 249 | 82 | 37 | 27 |
| 2026-H2 (open) | 275 | 65 | 210 | 30 | 18 |

Rejected:

- Calendar quarter. 2026 Q3 had 71 matches, 28 players, a median of 10.5 games and 15 players with 10 or more. The summer lull left July and August with 5 rated matches between them, so a Q3 ladder would have held 5 matches in its first two months.
- Calendar year. Every rated recorded match is in 2026, so the first VSR-T season would be the career ladder.
- Rolling 90-day or 180-day window. It has no start, no end and no final standings. The 90-day window already exists as a display-only activity rule.

**Career stats do not move.** K/D, accuracy, `wins_record`, `matches_played` and the career peak stay career figures. The season adds season games, season W-L and season best only. Career K/D, accuracy and the per-axis detail panel appear on the Career view of the ladder, not beside a season band.

**The pre-game gauge stays lifetime.** The Balonce meter, Suggest, the Tools page (`js/tools/team-balonce.js`, `js/tools/match-seed.js`, `js/tools/player-resolver.js`), the match Elo tab, the replay strip and the map pages' best players keep reading lifetime values. Lifetime beats the season rating by 0.0133 ± 0.0066 log-loss per duel on 2026-H2 VSR-C. A season gauge would also shift on 1 January with no game played.

**The 90-day window stays display-only.** It keeps gating the career ladders (`leaderboard_eligible`, `scripts/elo.py:2003–2004` and `scripts/elo_commander.py:1305–1309`). It moves no rating, lifetime or season, and the season ladder does not use it (2.2, "Provisional and placement").

### 1.6 The season step: `scripts/seasons.py`

**Where it runs.** `process_stats.py` calls it after the joint-model block (`scripts/process_stats.py:12918–12985`) and before the forensic passes (`:12987`). It gets its own soft-fail block, the `try` / `except Exception` / `print("WARN: ...")` pattern of the VSR-1v1 and VSR-2v2 blocks (`:12869–12916`). It runs only when both `elo_history` and `cmdr_history` are set. If either rating step failed, it prints why and writes nothing.

It receives those two in-memory history dicts, already written to disk at `:12811–12813` and `:12848–12850`, and returns the two season payloads. `process_stats.py` writes them with the same `json.dump(..., indent=2, ensure_ascii=False)` call. It never changes its inputs. The joint model and its switch-test ledger read `cmdr_history` after the VSR-C block (`:12940`, `:12956`), so running after them keeps a season fault away from `build_duels` and `p_live`.

A failure leaves every other output as it is. It also leaves the previous season files on disk, as the VSR-1v1 and VSR-2v2 blocks leave theirs, and Gate B reports them stale (section 6).

**What it contains.** The calendar (season id for a date, start, end, label), `SEASON_COMPRESSION` 0.5 and the seed, `SEASON_SCHEMA_VERSION` 1, the open-season rule, the two season walks and one standings builder. For VSR-T the builder computes the season band with `vtsr_bands.walk_bands`, the seed as the first point. The place lines equal each module's provisional threshold (`ELO_PROVISIONAL_THRESHOLD` 10, `scripts/elo.py:86`; `CMDR_PROVISIONAL_THRESHOLD` 5, `scripts/elo_commander.py:225`), read from those modules. Neither season file carries a wall-clock stamp, so the same two histories always produce the same bytes.

**One copy of each formula.** It imports `k_factor`, `expected_performance`, `floor_taper` and the VSR-T constants from `elo.py`, and `expected_score` from `elo_commander.py`. A formula change in a rating module reaches the season walk with no second copy to update. `elo.py` and `elo_commander.py` do not import it.

**Self-check before it publishes.** The step first rebuilds every stored lifetime update from the published fields, as in "How this was checked". It publishes nothing if any `after` on either ladder misses by more than 0.02, or any `expected` misses by more than 0.0001. Today's largest misses are 0.0131 and 0.00006 on VSR-T, and 0.0098 and 0.00006 on VSR-C. The check catches a lifetime rule change that needs an input the history does not store. It also catches the one opponent-pool case the VSR-T walk cannot rebuild (2.2, step 2).

**Keys.** VSR-T players are keyed by steam64. Commanders are keyed by steam64, else `name:` plus the name, the rule `compute_commander_elo` uses (`scripts/elo_commander.py:812–814`).

**Names it must not use.** It must not name any token `check_joint_separation.py` or `check_f9_ledger.py` forbids in `elo.py` (section 6). It reads F9bomber duels only as rows of `elo_commander_history.json`.

**Cache.** Add both new files to the explicit skip list in `load_cache_index` (`scripts/process_stats.py:3291–3305`), beside every other rating file. A file left off the list is not dropped. It is opened and parsed on every run, then left out of the cache index because it has no `match.pipeline_version` (`:3315`). The list saves that 1 MB parse. CI needs no change to publish them: the allow-list already matches `^data/processed/[A-Za-z0-9._-]+\.json$` (`scripts/ci_uploads.py:80–95`).

## 2. VSR-T

### 2.1 Today

**Who is rated.** A recorded match is rated when it has a recorded team winner, at least 6 leaderboard rows that are not camera pods (`ELO_MIN_PLAYER_COUNT`, `scripts/elo.py:100`) and at least 3 such rows per side (`ELO_MIN_PER_SIDE`, `scripts/elo.py:104`, set from `match_format.TEAM_MIN_PER_SIDE`). Both gates count leaderboard rows. The rated lobby can then drop idle and partial rows, so a side can rate with fewer than 3 rows. The match-level gates sit at `scripts/elo.py:1611–1636`. Every rated row moves, commanders included. F9bomber duels never touch VSR-T: `elo.py` reads no ledger, and `check_f9_ledger.py` fails if it names one.

**Order and update rule.** `_rating_pass` (`scripts/elo.py:1414–2206`) walks matches in (match date, match id) order from 1500 (`ELO_ANCHOR`, `:82`). Every row reads the pre-match snapshot (`:1729`). For row i:

- P is the lobby z-scored performance on `enemy_damage_share`.
- E = 2 / (1 + 10^((R_ref − R) / 800)) − 1 (`expected_performance`, `:480`; `ELO_LOGISTIC_SCALE` 800, `:121`). R_ref is the median pre-match rating of the other team's rated rows (`EXPECTED_REFERENCE_POOL` "opponents", `:163`; `_reference_indices`, `:1291`, falls back to every other row).
- dR = K × 2.5 × (P − E) (`ELO_RATING_SCALE`, `:116`). A negative dR is multiplied by 0.85 (`ELO_K_LOSS_AVERSION`, `:124`) and by `floor_taper(R)` (`:454`), which is 0 at 1000 and 1 at 1150 (`ELO_RATING_FLOOR` 1000 and `ELO_FLOOR_TAPER_WINDOW` 150, `:128–129`). The new rating never falls below 1000.
- K = 40 × (1 − n / (n + 10)) + 12, plus min(20, 0.05 × days since the player's last rated match) (`k_factor`, `:433`; constants at `:83–85` and `:247–248`).

A wins-only walk runs beside it and writes the `wins` block, but `ALPHA` 0 (`:165`) keeps it out of the published number. The low-tier lift is off (`LOWTIER_LIFT_ENABLED`, `:284`). When it is on, `compute_elo` (`:2209`) runs `_rating_pass` twice, and the joint switch test's frozen baseline turns it on (section 4.1).

**History file.** `elo_history.json` holds one entry per match, rated (`:1945–1950`) or excluded (`:1639–1692`), inside the wrapper built at `:2195–2204`. Each entry has `match_id`, `match_date`, `match_excluded` and `deltas`. A rated entry has one delta per rated row with `name`, `steam64`, `before`, `after`, `delta` (2 dp), `performance` (4 dp), `expected` (4 dp), `axis_contributions`, optional `axis_contributions_meta`, and `wins` `{before, after, delta, s, e}` (`:1780–1931`). `wins.s` is the team's outcome, 1 for the winners and 0 for the losers. The `wins` block is left off a row whose team is unknown, and off every row of a match whose rated rows sit on one team (`:1895`). In the snapshot every rated row carries it. The pipeline writes it with `indent=2` (`scripts/process_stats.py:12811–12813`).

**Current file.** `elo_current.json` rows (`:1993–2040`) carry `vtsr`, `matches_played`, `matches_provisional`, `leaderboard_eligible`, `wins_games`, `wins_record`, `peak_vtsr`, `peak_at`, `win_history`, the band fields and the activity fields. The top-level block is built at `:2046–2193`.

**Who downloads them.** The dashboard fetches `elo_history.json` on every session (`js/app.js:3718`). The ELO page fetches both VSR-T files (`js/elo.js:2878–2879`) and profiles fetch the history (`js/player.js:756`, `:1731`).

**Peaks.** `peak_vtsr` starts as a default of 1500 (`:1518`), so the published peak is the larger of 1500 and the best `after` (`:1924–1930`).

**Provisional and the ladder.** A player is provisional under 10 rated matches (`ELO_PROVISIONAL_THRESHOLD`, `:86`). The ladder lists a player in its tier groups only with 25 rated matches (`ELO_LADDER_MIN_MATCHES`, `:93`) and an active status: a game in the 90-day window, or 3 comeback games after a longer break (`:98–99`, `scripts/inactivity.py`). F9bomber appearances count toward activity. Everyone else shows under "Not on the ladder yet". The VSR-T ladder prints no `#` (`js/elo.js:13–14`). `critique/decisions/vtsr-t-ladder-eligibility.md` freezes the 25.

**Form.** `win_history` keeps the last 10 rounded deltas (`:1851`). The home climbers read it.

**Bands.** `vtsr_bands.walk_bands` walks the player's `after` sequence (`:2034–2039`). There are 11 edges (1150, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2100, 2200), 12 bands, a sticky buffer of 20 and Tier 0 at 2100 and above. The alpha-override passes skip the bands (comment at `:2031–2033`).

**What the site may show.** Never the VSR-T number. The site shows the band, the position pin (`positionPinPct`, `js/vtsr-display.js:183`, places a mark with no digits), the peak as a raw band (`rawBandFor`, `:144`) and the verdict words (`deltaVerdict`, `:243`).

**Schema.** `ELO_SCHEMA_VERSION` is 22 (`:426`). The notes at `:316–425` tie each bump to "pre-vN `peak_vtsr` is no longer comparable". No JavaScript branches on it. The Tools resolver copies it into its metadata (`js/tools/player-resolver.js:181`), and nothing in `js/` compares it.

### 2.2 The season

**Start and end.** A VSR-T season is the calendar half from 1.1. A player's season starts with their first rated match of the half and ends at the boundary.

**Resets and keeps.** As in the 1.4 table. `elo_current.json` and `elo_history.json` keep every byte.

**Starting rating.** The seed from 1.3.

**Inputs.** The rated entries of `elo_history.json` in file order, which is the walk order. Per row: the stored `before` (for the seed only), `performance` (P), `wins.s` (the team) and the entry's `match_date` (the half, and the days for K).

**Update rule.**

1. Each rated row's season rating S is the player's current season rating if they have played this half, otherwise their seed.
2. S_ref is the median S over the reference rows. A row that carries `wins` has a known team, and rows with the same `wins.s` share a team. The reference rows are the other team's known rows. When this row's team is unknown, or no such row exists, they are every other row. This is `_reference_indices` (`scripts/elo.py:1291`) with `wins` standing in for `_row_team`, since `wins` is written exactly when `_row_team` finds a team and the match has two sides (`:1895`). One case stays out of reach: when the rated lobby and the leaderboard rows differ in length, the lifetime pass treats every team as unknown (`:1731`). The self-check catches that through `expected` and the step publishes nothing.
3. Season E = `expected_performance(S, S_ref)`.
4. K = `k_factor(n, days)`, with n the player's rated games before this match and days the time since their previous rated match. This is the lifetime K. Nothing in K resets at a boundary.
5. Season dR = K × 2.5 × (P − season E).
6. A negative season dR is multiplied by 0.85 × `floor_taper(S)`.
7. The new season rating is S + season dR, never below 1000. All season ratings in the match move together after the row loop.

A season delta can have the opposite sign to the lifetime delta on the same row. That is expected: the season E reads compressed ratings.

The step reads only the canonical history. The forensic passes (`scripts/process_stats.py:12987–13127`), excluded entries and the shadow what-if blocks (`_shadow_score_match`, `scripts/elo.py:1306`) play no part.

**Peaks.** Season best is the highest season rating the player has posted after a game this half. The seed does not count, so the season best always comes from a game. Lifetime `peak_vtsr` is unchanged.

**Provisional and placement.** No season provisional flag. A player is placed once they have 10 rated games this half. Every placed player has at least 10 lifetime games, so the "?" band never shows in a season view. Before placement the ladder row and the profile line read "Placing: 4 of 10 games". No activity clock: a player placed in July stays placed for the half, and standings read the same on any day. The career ladder keeps its 25-game bar and 90-day clock. `vtsr-t-ladder-eligibility.md` governs the career ladder and does not change. The new seasons memo freezes the season line (section 7).

Ten games is enough for a ladder line because the seed carries the career estimate. Players with 10 or more season games have closed a median 0.85 of the gap between seed and lifetime. The line places 21 players in 2026-H1 and 26 so far in 2026-H2.

**Form.** The season row keeps the last 10 season deltas, rounded like `win_history`. Only the season ladder reads them. The home climbers keep lifetime `win_history`.

**Bands.** The season band is `walk_bands` over the seed followed by the season ratings after each game. It uses the same edges, buffer and labels as the lifetime band. It shows only once the player is placed. Lifetime bands are untouched, so `check_vtsr_bands.py` passes as it is.

**Never a number.** The season rating sits in JSON as `vtsr` does. Pages show the season band, a position pin and season best as a raw band. No text, tooltip, `title` or `aria-label` carries its digits. `js/vtsr-display.js` gains one adapter: a view of a season row that maps its rating onto `vtsr` and its band fields onto the band fields, and carries the player's lifetime `matches_played` from `elo_current.json`. `bandFor` (`:135`), `positionPinPct` (`:183`) and `ladderCompare` (`:197`) then work unchanged on a season row. `deltaVerdict` and `gapToWinShift` (`:277`) stay lifetime.

**F9bomber.** F9bomber duels write no VSR-T row, lifetime or season.

**`elo_seasons_history.json`, VSR-T part.** Under `vsr_t`, one entry per rated match in walk order with `match_id`, `season_id` and `rows`. Each row has `steam64`, `before`, `after`, `delta` (2 dp), `expected` (4 dp), and `seed` (2 dp) on the player's first game of the half only. The whole file, both ladders, is about 0.89 MB and 77 KB gzipped. No page fetches it.

**`elo_seasons.json`, VSR-T part.** Each season's `vsr_t` block carries its match and player counts and one row per player who played that half, sorted by rating and then name, as `elo_current.json` sorts. Each row has `name`, `steam64`, `placed`, `games`, `record` `{w, l, d}` counted from `wins.s`, `rating` (1 dp, like `vtsr`), `peak` (1 dp), `peak_at` (match id), `seed`, `band_index`, `band_tier`, `band_half`, `band_label` (null until placed) and `win_history`. The file's top level and the VSR-C part are in 3.2. The whole file is about 150 KB before compression by estimate.

**Schema and comparability.** No `ELO_SCHEMA_VERSION` bump: the lifetime files do not change. Season values are comparable only between builds with the same `SEASON_SCHEMA_VERSION`, which both season files carry. `PIPELINE_VERSION` and `match.schema_version` do not move: no per-match output changes.

**UI that changes.**

- ELO page, VSR-T ladder. The card header `#section-vtsr` (`elo/index.html:280–287`) gains a Season | Career toggle beside the "How It's Calculated" button (`#vtsr-how-link`, `:283–285`), Season by default. The Season view keeps the career layout: tier and half groups, `ladderCompare` order, and no `#`. Its columns are Band, Player, Position, Season W-L, Season best (raw band of `peak`) and Season games.
  - The table header is static markup (`elo/index.html:290` onward, copied by `js/elo.js:804`), so the Season view needs its own header.
  - `renderVtsrLadderRow` (`js/elo.js:621–712`) fills the career columns (Win%, PvP K/D, Acc, Peak, Matches) from career stats, so it cannot render a season row. The Season view gets its own row renderer, built from `bandChipHtml`, `positionBarHtml` and `rawBandFor` over the adapter. `renderVtsrGroupedRows` (`:719`) takes the row renderer as a parameter.
  - Placed players sit in the tier groups. Unplaced players sit below under "Placing", where the Career view says "Not on the ladder yet". The per-axis detail panel opens on Career view only. The Career view is today's ladder. A past-season picker labels closed seasons "Final standings". The pane already opens from `?tab=vsr-t` (comment at `elo/index.html:274–276`). Add `view=career` and `season=2026-H1` so a link can open a view or a past season.
- `js/elo.js` adds `elo_seasons.json` to the boot `Promise.all` (`:2876–2884`) through `fetchJson` (`:94–100`), which returns null on a 404. Without the file, the toggle hides and the page looks as it does today.
- Profile overview hero (`renderOverviewTab`, hero card `js/player.js:4459–4514`). Keep the career band as the main chip and the Peak line (`:4470–4480`). Add one season line below the Peak line. It shows the season label, then the VSR-T season band or "Placing: n of 10 games" and the season W-L. When the player commanded this half, it adds the season VSR-C or "Placing: n of 5 duels" and that W-L (3.2). Boot adds `elo_seasons.json` to its `Promise.all` (`js/player.js:6012–6023`) with the same `.catch(() => null)` as its neighbours. The spark-history loader at `:756–757` does not change. No season series on the rating chart in this change.
- `js/vtsr-explainers.js`. Add a short Seasons paragraph: halves, the halfway seed in words, the 10-game place line, and that the gauge and the profile's main band stay career. `check_explainer_examples.mjs` reads this file (`:53`) but bans only five stale worked-example strings (`:113`), not digits. No gate checks the new copy for a VSR-T figure, so the paragraph states the seed rule in words and carries none.

**UI that does not change.** The navbar name pill (`#vt-who-pill`, `paintPill`, `js/who.js:123–153`), which shows a name and no rating. The who picker's band chip (`bandHtml`, `js/who.js:368–378`). The profile title strip (`renderSingle`, `js/player.js:1336–1358`), the hero's main band and Peak, the directory cards (`js/player.js:795` onward), the hub and players-tab cards and quarterly form (`js/players-hub.js`, `js/players-tab.js`), the home climbers (`js/landing.js`: `pickRising` `:500–523` needs a full 10-entry lifetime list and a game within `RISE_DAYS` 30, and `paintThugs` `:593` derives the starting band from `vtsr` minus the net), the OG card (`scripts/generate_player_pages.py:593–612`), the map pages' best players (`scripts/generate_map_pages.py:741–780`), the dashboard and match Elo tab (`js/app.js`, `js/match-elo.js`: no new fetch, so no season caption), the Balonce meter, Suggest, and the Tools page (empty seats at the 1000 floor in `js/tools/team-balonce.js:55`, `:125`, `:346`; debut at 1500 in `js/tools/player-resolver.js:100`).

**Gates.** See section 6.

## 3. VSR-C

### 3.1 Today

**Who is rated.** The two commanders of each rated recorded match with a decided outcome. Draws are not rated. F9bomber duels from the community ledger are part of the same walk and stay credited to F9bomber.

**Order.** `compute_commander_elo` (`scripts/elo_commander.py:746–1383`) merges recorded matches and F9bomber duels by day. Recorded matches come first within a day: the sort keys are (day, 0, index) and (day, 1, row) (`:916–923`).

**Update rule.**

- E = 1 / (1 + 10^(−((R_own − R_opp) + λ(T_own − T_opp)) / 400)) (`expected_score`, `:397`; `CMDR_LOGISTIC_SCALE` 400, `:230`; λ = `CMDR_LAMBDA_TEAM_HANDICAP` 1.0, `:237`).
- On a recorded match, T is the mean pre-match lifetime VSR-T `before` of the side's non-commander rated rows (`_team_thug_means`, `:464`). The handicap is 0 when either side has no mean.
- On an F9bomber duel, T comes from `vtsr_t_now` (`:849`), the latest lifetime VSR-T `after` per player, folded from the history as recorded matches pass (`:1052–1056`). Before the recorded corpus starts it is empty and the handicap is 0.
- dR = K × (s − E), where s is the blended score stored as `score_blend.s_blended` (`:1195`). While `CMDR_ALPHA_C` is 1.0 (`:249`), s is the outcome, 1 or 0, and equals the stored `score`. K = 20 + 20 × max(0, 1 − games / 5) (`k_factor`, `:414`; `CMDR_K_BASE` 40, `CMDR_K_FLOOR` 20, `CMDR_PROVISIONAL_PRIOR` 5, `:219–221`). F9bomber duels take full K (`CMDR_K_EXTERNAL_SCALE` 1.0, `:320`). No floor.
- An overlap guard skips F9bomber duels that duplicate recorded ones (`:860–910`).
- The economy composite is recorded, not scored.

**History file.** `elo_commander_history.json` `duels[]`, 837 entries. Each duel has `source` ("telemetry" or "f9"), `match_id`, `date`, `external_row` (F9bomber only), `outcome`, `team_handicap` `{t1_thug_mean, t2_thug_mean, diff, lambda}` (`:1030`, `:1242`) and `commanders` "1" and "2", each with `name`, `steam64`, `before`, `after`, `delta`, `expected`, `k`, `score` and `score_blend`. The dashboard (`js/app.js:2828`), the ELO page (`js/elo.js:2884`), profiles (`js/player.js:757`) and the Balonce meter fetch it.

**Current file.** Rows (`:1270–1320`) carry `vtsr_c`, `matches_commanded_rated`, `wins`, `losses`, `draws`, `peak_vtsr_c`, `peak_at`, `peak_date`, `win_history`, `provisional` (under 5 games, `CMDR_PROVISIONAL_THRESHOLD`, `:225`), `duels_with_telemetry`, `duels_external` (`:992`), `duels_non_v4` and `leaderboard_eligible`. The numbered ladder needs 8 recorded v4 duels or 25 older ones, plus an active player who has commanded recently (`critique/decisions/vtsr-c-ladder-eligibility.md`). The top level carries the `external_provider` credit block (`:1354`): `EXTERNAL_PROVIDER_NAME` "F9bomber" and `EXTERNAL_PROVIDER_URL` https://f9bomber.com (`:324–325`).

**Peaks.** Peak starts at 1500. An F9bomber peak is recorded as `f9:<row>` (`:978`).

**What the site may show.** VSR-C is shown as a number: on the directory card (`js/player.js:783–793`), the profile title strip (`:1343–1349`) and the who picker (`js/who.js:383–384`).

**Schema.** `CMDR_ELO_SCHEMA_VERSION` is 15 (`:379`). Unlike VSR-T, VSR-C bumped on display-only changes before (v4 ladder inclusion, v5 activity).

### 3.2 The season

**Start and end.** The calendar from 1.1. An F9bomber duel counts in the half of its day.

**Resets and keeps.** As in the 1.4 table. `elo_commander_current.json` and `elo_commander_history.json` keep every byte.

**Starting rating.** The seed from 1.3 on the stored lifetime VSR-C `before`.

**Inputs.** The duels of `elo_commander_history.json` in file order, which is the walk order. Per duel: the `date`, `outcome`, `team_handicap` means, and each side's stored `before` (for the seed only), `k` and `score_blend.s_blended`.

**Update rule.**

1. Each side's season rating S is the commander's season rating this half, otherwise their seed.
2. Season E = `expected_score(S_own, S_opp, T_own, T_opp)`, with T the stored `t1_thug_mean` and `t2_thug_mean`.
3. The new season rating is S + k × (s − season E), with k the stored lifetime K and s the stored `score_blend.s_blended`, the value the lifetime update used. Reading `score` instead would drift from the lifetime walk if `CMDR_ALPHA_C` ever drops below 1. F9bomber duels keep full K. No floor. Draws are not rated.

**A VSR-T season moves no VSR-C handicap.** Both VSR-C walks, lifetime and season, read lifetime VSR-T: the stored means come from `_team_thug_means` on recorded matches and from `vtsr_t_now` on F9bomber duels. GROK.md feeds the season walk season VSR-T. This plan departs for three reasons:

- The fit is the same. On 2026-H2 duels, season VSR-C scores 0.6191 with the lifetime handicap and 0.6194 with season VSR-T.
- Lifetime VSR-T is the better estimate of a roster. A compressed roster estimate early in a half would credit commanders with wins that stacked rosters earned.
- With no reader, a fault in the VSR-T season walk cannot reach any VSR-C number.

Lifetime VSR-C does not change, so the lifetime `expected` that the joint switch test logs as `p_live` does not change (section 4.3).

**Peaks.** Season best is the highest season rating posted after a duel this half, never the seed. `peak_at` is the match id or `f9:<row>`, and `peak_date` its date. Lifetime `peak_vtsr_c` is unchanged.

**Provisional and placement.** No season provisional flag. A commander is placed after 5 season duels from any source, the lifetime provisional line. No activity clock. The career split (8 v4 duels or 25 older) guards the career `#` against a list built on pre-telemetry duels. Within one half the seed carries the career estimate, and 5 duels is where K settles to its floor. The line places 8, 14, 27 and 18 commanders in 2025-H1, 2025-H2, 2026-H1 and 2026-H2. `vtsr-c-ladder-eligibility.md` does not change.

**Form.** The season row keeps the last 10 season deltas.

**F9bomber credit.** F9bomber duels count toward the season rating, the season record and placement, as they do for lifetime. `elo_seasons.json` copies the `external_provider` block from the commander history, which carries the same block as `elo_commander_current.json`. The step then reads the two histories and nothing else. The season ladder shows the same credit line and link as the career ladder (`#vtsr-c-f9-credit`, `elo/index.html:262`, filled at `js/elo.js:1256` and hidden at `:1217` when there are no ratings) whenever a listed row has F9bomber duels. F9bomber duels still write nothing to VSR-T, lifetime or season.

**`elo_seasons_history.json`, VSR-C part.** Under `vsr_c`, one entry per duel in walk order with `source`, `match_id`, `external_row`, `season_id` and `sides` "1" and "2". Each side has `key`, `before`, `after`, `delta` (2 dp), `expected` (4 dp), and `seed` on that commander's first duel of the half only.

**`elo_seasons.json`.** The top level carries `season_schema_version`, `season_compression`, `season_place_games` (10), `season_place_duels` (5), `open_season`, `external_provider` and `seasons`, oldest first. Each season carries `id`, `label`, `start`, `end`, `open`, the `vsr_t` block from 2.2 and a `vsr_c` block. The `vsr_c` block carries its duel count, its F9bomber duel count and one row per commander who played that half, sorted by rating and then name, as `elo_commander_current.json` sorts. Each row has `key`, `name`, `steam64`, `placed`, `duels`, `duels_external`, `record` `{w, l}` counted from `outcome`, `rating` (2 dp, like `vtsr_c`), `peak`, `peak_at`, `peak_date`, `seed` and `win_history`.

**Schema and comparability.** `CMDR_ELO_SCHEMA_VERSION` stays 15: its files do not change. `SEASON_SCHEMA_VERSION` versions the season block.

**UI that changes.**

- ELO page, VSR-C ladder. The card header `#section-vtsr-c` (`elo/index.html:257–263`) gains the same Season | Career toggle and past-season picker, with one toggle state for both ladders. Career rows render in `renderCmdrLadderRow` (`js/elo.js:1130–1175`) inside `renderCmdrTableHtml` (`:1177–1200`), which numbers ranked rows by their order on the page. The Season view gets its own row renderer with these columns: #, name, season VSR-C, season W-L, season duels with the F9bomber count, season best. Placed commanders are numbered the same way. Unplaced commanders sit below under "Placing: n of 5 duels", where the Career view says "Unranked".
- Profile overview hero. The season line from 2.2 carries the season VSR-C or "Placing: n of 5 duels" and the season W-L.

**UI that does not change.** The who picker's VSR-C chip (`js/who.js:383–384`), the profile title strip's VSR-C chip (`js/player.js:1343–1349`), the directory card's VSR-C value (`cardVtsrCValueHtml`, `js/player.js:783–793`), the Balonce meter and every Tools surface.

**Gates.** See section 6.

## 4. Joint model (labelled preview)

### 4.1 Today

`scripts/elo_joint.py` fits one commander skill C and one fighting skill F per player per calendar quarter (`block_months` 3 and `origin_year` 2025 in `DEFAULT_CONFIG`, `:85–104`). Blocks count from January 2025 (`block_index`, `:264–270`). Skills drift between blocks as a random walk (0.11 and 0.8 per year), fitted walk-forward by MAP. `build_duels` (`:130–236`) reads `elo_history.json` only for which steam64 ids played each match, and `elo_commander_history.json` only for duel order, commanders and outcome. `check_joint_separation.py` forbids it from reading any rating field. `_duel_digest` (`:239`) hashes `source`, `match_id`, `external_row`, `date`, `y`, `c`, `thugs` and `blocks` into the chain. The output files carry `schema_version` 1 (`JOINT_SCHEMA_VERSION`, `:70`) and a `current_block` label (`:790`).

The site shows it as a labelled preview line under the Balonce meter (`jointPreviewHtml`, `js/balonce-meter.js:545–567`, label "New model (in testing)") and in the Upcoming tab copy (`js/elo-upcoming.js:358`, `:403`, `:414–416`). It changes no published rating.

The switch test is frozen: config hash `6b38185d5538c351` and `FREEZE_DATE` 2026-11-26 (`scripts/joint_test.py:43`), looks at 200, 300 and 400 duels (`:46`). The hash is `elo_joint.config_hash()` of `DEFAULT_CONFIG`. The memo records it (`critique/decisions/joint-skill-model.md:7`), and `append_ledger` refuses to log once it changes (`scripts/joint_test.py:151–155`). Each ledger row logs `p_joint`, `p_baseline` and `p_live` (`append_ledger`, `:138`). `p_baseline` comes from `frozen_baseline_expected` (`:75`), which replays `elo.compute_elo` and `elo_commander.compute_commander_elo` under `BASELINE_RULES` (`:52`): reference pool "lobby", late-structure trim off, low-tier lift on. `p_live` is the lifetime VSR-C `expected` of commander "1" (`:184`). `score_ledger` (`:239`) passes the model only at z ≥ 2, with no over-confidence guard, and only if it beats `p_live` (`:299–300`). `critique/decisions/joint-skill-model.baseline.json` stores the baseline `expected` for 292 duels under a sha256 fingerprint (6684454654c9928e…).

### 4.2 How a season relates to the quarters

A season is exactly two joint blocks: H1 is Q1 and Q2 of its year, H2 is Q3 and Q4. That holds because 3 divides 6 and `origin_year` blocks start in January. 2026-H2 is blocks 6 and 7, the 2026 Q3 and Q4 blocks. Every season boundary is a block boundary. The block boundaries on 1 April and 1 October fall inside seasons.

The two clocks do different jobs. A block is the model's time step for skill drift. A season is a product reset of a ranked race. The joint memo found half-year blocks fit worse by 0.0038 ± 0.0016, so the model keeps quarters whatever the product season is. Seasons never read, write or relabel blocks, and the joint config and `FREEZE_DATE` do not change.

### 4.3 What must not change

- **Chain and fit.** `build_duels` reads only the two lifetime histories, and the season step writes nothing into them. Every `_duel_digest` is unchanged, the chain stays valid and nothing refits.
- **`p_live`.** Lifetime VSR-C `expected` stays byte-identical, so the ledger's live column and the `ahead_of_live` condition mean what they meant at the freeze.
- **`p_baseline`.** `frozen_baseline_expected` replays `compute_elo` and `compute_commander_elo`. Seasons change neither, so `p_baseline` does not move.
- **Separation.** The joint model never reads a season file, and `seasons.py` names no joint symbol. The season step runs after the joint block has written its files and its ledger (1.6).

### 4.4 Copy and UI

The preview line does not change. GROK.md adds a quarter and half label to it. This plan does not: the line already carries the model's own label, and its tooltip says the model changes no rating, which covers season ratings too.

The Upcoming tab (`js/elo-upcoming.js`) gains two sentences in the joint section: seasons are calendar halves, and each half covers two of the model's quarters, which are its time step and not seasons. `check_upcoming_tab.mjs` checks sources and dated numbers in this file. The new sentences carry no dated number, so they pass as written.

## 5. VSR-1v1 and VSR-2v2

Out of scope. `scripts/elo_1v1.py` and `scripts/elo_2v2.py` get no season walk, and `seasons.py` does not read their files. Their ladders stay hidden (`SMALL_FORMAT_RATINGS_VISIBLE` false, `js/vtsr-display.js:28`). `check_1v1_separation.py` passes unchanged. If those ladders become visible, a later spec can give them seasons through `seasons.py` with the same calendar and seed rule.

## 6. Gates

No gate runs in CI, and no gate is in git. `.gitignore:18` ignores `/_investigation/`, and `git ls-files _investigation` lists nothing. Every gate this section names, new or changed, lives only in a local checkout. `.github/workflows/process-uploads.yml` runs `scripts/ci_uploads.py` (plan, preflight, process, publish, report), and `ci_uploads.py` names no `_investigation` script. Gates run by hand, the season gate included. This plan keeps that convention. The self-check inside `seasons.py` (1.6) is the only season check that ships with the code and runs on every build.

### New: `_investigation/check_seasons.py`

Modeled on `golden_wins_elo.py`, which cannot be rerun today: it is a one-patch A/B that asserts the baseline lacks `WINS_K_BASE`. Its two-gate shape carries over.

- **Gate A, lifetime untouched.** Three checks.
  - `scripts/elo.py` and `scripts/elo_commander.py` show no diff against the pre-season commit.
  - Deep copies of the two in-memory lifetime history dicts equal the dicts after `seasons.py` has run on them.
  - Run `process_stats.py` on the same raw corpus at the pre-season commit and at the season commit. `elo_history.json` must be byte-identical. Every other output except the two season files must be equal once the wall-clock `computed_at` and `generated_at` keys are dropped. Those stamps sit in `elo_current.json` (`:72`), both commander files, the forensic `elo_current_*.json` files, the VSR-1v1 and VSR-2v2 files, `elo_joint_current.json`, `validation_summary.json`, `map_stats.json` and `player_slugs.json`, so a byte comparison of those files fails on any two runs.
- **Gate B, independent season replay.** A second implementation inside the gate, which does not import `seasons.py`, rebuilds both season walks from the committed lifetime histories. Every season `before`, `after` and `expected` in `elo_seasons_history.json` must match within rounding. Standings rebuilt from that walk must equal `elo_seasons.json`, which also flags season files left stale by a failed step. Every player's first rated game falls in or after the first half of each ladder (VSR-T 2026-H1, VSR-C 2025-H1), so in that half every seed is 1500 and the season walk is the lifetime walk. There, season `after` must equal lifetime `after` within 0.02 on every row. The largest gaps today are 0.018 and 0.005. Seeds must follow the rule in 1.3 and appear only on first games of a half. VSR-C season E must use the stored `team_handicap` means.
- **Self-check margin.** Run the step's lifetime rebuild and print the largest misses next to the 0.02 and 0.0001 limits (today 0.0131 and 0.00006 on VSR-T, 0.0098 and 0.00006 on VSR-C), so a shrinking margin is visible before it fails.
- **Counts and credit.** VSR-T `record` W + L + D equals `games`. VSR-C W + L equals `duels`. `duels_external` sums to the half's F9bomber duel count. `external_provider` equals the commander file's block.

### Changed

- `check_joint_separation.py`: add `scripts/seasons.py` to the files that must not name `elo_joint`, `joint_test`, `__vtJoint`, `jointWinProb` or `jointLobbyProb`. Add a check that `elo_joint.py` and `joint_test.py` name neither season file nor `seasons`.
- `check_f9_ledger.py`: add `scripts/seasons.py` to the files that must not name the ledger. Add the season record sums beside the lifetime W + L + D check (`:225–229`). That check prints its "ok" line even after a row fails, though the failure still fails the gate. Print the season sums' line only when they pass.

### Unchanged and must still pass

`check_vtsr_bands.py`, `check_balonce_parity.mjs`, `check_explainer_examples.mjs` (it bans five stale example strings in `js/vtsr-explainers.js` and does not check the new copy for digits), `check_upcoming_tab.mjs`, `golden_joint_inert.py`, `check_joint_config.py`, `check_joint_parity.mjs`, `check_1v1_separation.py`, `check_f9_feed_scenarios.py`. The manual reminder in `check_f9_ledger.py` holds by construction: the season step writes nothing into `elo_history.json`.

`scripts/ci_uploads.py` `PARITY_FILES` (`:53–57`) stays as it is. `elo_seasons_history.json` depends on F9bomber data, as `elo_commander_history.json` does, and that file is not a parity file either.

## 7. Docs and memos

- New memo `critique/decisions/elo-seasons.md`. It freezes the calendar halves in UTC, compression 0.5, the seed rule, the place lines (10 and 5, tied to the provisional lines), lifetime for the gauge, the identity surfaces and the VSR-C handicap, the separate-step design, and the `SEASON_SCHEMA_VERSION` bump rule. It records the measured figures in this plan and the rejected options.
- `DEVELOPER_GUIDE.md` §13 gets a subsection after 13.17 on seasons for both ladders, and §13.12 a pointer from the VSR-C section.
- `docs/DATA_DICTIONARY.md` gets a new section for the two season files after §20, and §20 states the season-to-quarter relation.
- `.cursor/rules/filter-contract.mdc` gets a row for the two season files beside the rating-file rows (`:114–119`): corpus-wide, never filter-aware, `elo_seasons.json` fetched by the ELO page and profiles, `elo_seasons_history.json` fetched by no page.
- `.cursor/rules/project-overview.mdc` gets a Seasons bullet beside the rating bullets (`:74–80`).
- Rule 3 of `CLAUDE.md` and `AGENTS.md` (`AGENTS.md:28`) names the three version constants. Add `SEASON_SCHEMA_VERSION` as a fourth, orthogonal to the other three: the season comparability signal, bumped when any season rule changes. `schema-migration.mdc` covers the raw proto and needs no change.

## 8. Build order

1. `scripts/seasons.py` and the memo.
2. The self-check, both season walks, the standings builder and the soft-fail block in `process_stats.py`, with the cache skip list.
3. `check_seasons.py` and the two gate changes, in the local `_investigation/` folder. Git ignores it, so this step lands in no commit.
4. Ship the data. No page reads the season files yet, so the site does not change.
5. The ELO page ladders, the profile lines, the explainer and the Upcoming copy.
6. Docs.

## 9. Found in passing

- `_map-analysis/render/js/replay-elo.js:89–108` would print the VSR-T `before` number and a "before → after" tooltip. That breaks the rule that VSR-T is never shown as a number. The strip is off today (`ELO_STRIP_ENABLED` false, `:9`), so nothing shows. Seasons do not touch it. It needs its own fix before anyone turns it on.
- `_investigation/check_2v2_separation.py` and `_investigation/golden_shadow_inert.py` are not in the local `_investigation/` folder. Git ignores that folder, so no gate has git history and the local copy is the only place one can exist. Both are cited as gates in `DEVELOPER_GUIDE.md:2616` and `:2997`, `docs/DATA_DICTIONARY.md:3141`, `scripts/elo.py:1336`, `.cursor/rules/project-overview.mdc:54` and `:79`, `.cursor/rules/filter-contract.mdc:119` and `critique/decisions/vtsr-2v2-ladders.md:8`. The shadow-block and 2v2 separation contracts are written down but not checked. Seasons touch neither.
- The pack's `README.md` (`:32`) says `load_cache_index` skips every `elo_*.json`. It skips an explicit list (`scripts/process_stats.py:3291–3305`), so a new rating file must be added by hand. A file left off is parsed on every run and then ignored, not dropped (1.6).
- GROK.md says an offline gate cannot rebuild opponent pools from history. It can: `wins` marks each row's team exactly where `_row_team` finds one, and `wins.s` splits each match into teams (2.2, step 2). This plan builds on that.
