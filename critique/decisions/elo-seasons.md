# Elo seasons (decision memo)

Status: **ADOPTED** (2026-12-07). New pipeline step `scripts/seasons.py`,
new files `data/processed/elo_seasons.json` and
`data/processed/elo_seasons_history.json`, own `SEASON_SCHEMA_VERSION`
(1). The lifetime ratings and their four files must stay byte-identical
(gate: `_investigation/check_seasons.py`).

VSR-T and VSR-C each get a season rating per calendar half-year. The
season rating is a second walk over the lifetime histories. It feeds
nothing back: lifetime VSR-T, lifetime VSR-C, the joint model and every
prediction stay as they are.

## What is frozen

**Calendar.** H1 runs from 1 January 00:00 UTC up to 1 July, H2 from 1
July up to the next 1 January. Ids look like `2026-H2`, labels like
"Jul–Dec 2026". A recorded match belongs to the half of its
`match_date`, an F9bomber duel to the half of its day-precision `date`.
The open season is the half holding the newest entry in either history.
A quarter is too thin to rate (see the figures), and a year is too long
to feel like a season.

**Numbering.** Jul–Dec 2026 (`SEASON_ONE`, `2026-H2`) is Season 1, and
each later half counts up by one: Jan–Jun 2027 is Season 2. The three
earlier halves keep their final standings as Preseason, unnumbered. The
number is display only and changes no season value, so it is not a
`SEASON_SCHEMA_VERSION` change. `SEASON_ONE` is frozen, because moving it
would rename every season.

**Seed.** seed = 1500 + 0.5 × (R − 1500), where R is the player's stored
lifetime `before` on their first rated game of the half. A debut seeds at
1500. Seeds are set lazily, on that first game, and every seed in a match
is set before any season rating in it moves. No clamp: lifetime VSR-T
never drops below 1000, so a VSR-T seed never drops below 1250.

**Updates.** The season walk uses the lifetime rules with the season
rating in place of the lifetime one.

- VSR-T: the median season rating of the opponents (the lifetime
  reference rule), `expected_performance`, the lifetime K, the 2.5 scale,
  loss aversion 0.85 with the floor taper, and the 1000 floor. The
  performance P is the stored lifetime P.
- VSR-C: `expected_score` with the stored thug means and lambda, the
  stored lifetime K and the stored blended score. F9bomber duels count at
  full K. No floor.

**Place lines.** 10 season games for VSR-T, 5 season duels from any
source for VSR-C. Placement has no activity clock.

**Lifetime stays the gauge.** On 2026-H2 VSR-C duels the lifetime rating
predicts better than the season rating: log-loss 0.6058 against 0.6191,
a gap of 0.0133 ± 0.0066 per duel. Balonce, Suggest, Tools and the match
Elo tab keep reading lifetime.

**Identity surfaces stay lifetime.** Seeding from today's ratings would
move 16 of 48 players to a different tier. The name pill, the who picker,
the profile title strip, main band and Peak, the directory and hub cards,
the home climbers, the OG card and the map pages keep the career band.
The home page's personal block (a followed player) keeps the career
rating on its top line, but once the player has placed this half its
form bars, net and ladder neighbors follow the season, so they agree
with the season line under the name. Before placing it stays career.

**The VSR-C handicap stays lifetime.** Season VSR-T as the handicap
scores 0.6194 against 0.6191 for lifetime. A VSR-T season therefore moves
no VSR-C number.

**Separate step.** The season walk reads the two lifetime histories after
they are written and produces its own two files. Season fields inside the
lifetime histories would add 46 KB (32 KB gzipped) to every page that
loads them. The separate history is 77 KB gzipped and no page loads it.
`seasons.py` imports the lifetime helpers it reuses, and neither rating
module imports it.

**Self-check.** Before walking, the step rebuilds every stored lifetime
update from the stored fields. It raises if any `after` misses by more
than 0.02 or any `expected` by more than 0.0001, so a lifetime rule
change cannot publish wrong seasons. The pipeline then writes no season
file and prints a warning.

**Display.** VSR-T season ratings are never shown as numbers, the same
rule as career VSR-T: band, position pin and season best as a raw band.
The season VSR-C ladder is numbered and shows the rating, as the career
one does. The season VSR-C view keeps the F9bomber credit line.

**Version.** `SEASON_SCHEMA_VERSION` starts at 1. Bump it when the
calendar, compression, seed rule, place lines or either update rule
changes. It is orthogonal to `ELO_SCHEMA_VERSION`,
`CMDR_ELO_SCHEMA_VERSION`, `PIPELINE_VERSION` and `match.schema_version`,
none of which moves.

## Joint model

Each half is exactly two quarters of the joint model's grid
(`block_months` 3, `origin_year` 2025): 2026-H2 is blocks 6 and 7. The
quarters are the joint model's time step, not seasons. Its config, its
frozen hash `6b38185d5538c351` and `FREEZE_DATE` 2026-11-26 do not
change. The season step runs after the joint block and writes nothing
into the lifetime histories, so the switch test cannot move.

## Figures

All from the committed histories at `f442e63a8`.

- **Corpus.** 292 rated recorded matches (2026-04-16 to 2026-11-18), 48
  VSR-T players, 2,505 rated rows. 837 VSR-C duels (545 F9bomber),
  2025-01-02 to 2026-11-28.
- **Halves.**
  - VSR-T 2026-H1: 82 matches, 34 players, median 19 games, 21 placed.
  - VSR-T 2026-H2 to date: 210 matches, 38 players, median 24.5, 26
    placed.
  - Placed commanders per half: 8 (2025-H1), 14 (2025-H2), 27 (2026-H1),
    18 (2026-H2).
  - A quarter is too thin: 2026 Q3 had 71 matches and a median of 10.5
    games, and July plus August held 5 rated matches.
- **Soft reset in 2026-H2.** The season band differs from the career band
  for 10 of 38 players (6 by a tier). Players with 10+ season games have
  closed a median 0.85 of the seed gap. Spearman 0.997 between the two
  orders among the 26 placed. A hard reset to 1500 would differ for 21
  (13 by a tier).
- **Self-check margin.** The largest lifetime-rebuild misses are 0.0131
  (`after`) and 0.00006 (`expected`) on VSR-T, 0.0098 and 0.00006 on
  VSR-C.
- **First halves.** In each ladder's first half every seed is 1500, so
  the season walk equals the lifetime walk. The largest gaps are 0.018
  (VSR-T 2026-H1) and 0.005 (VSR-C 2025-H1).
