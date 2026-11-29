---
name: Continuous F9bomber feed
overview: Every pipeline run, including every upload processed in Actions, reads F9bomber's live feed at bz2stats.us. It adds only games we did not record and that the September spreadsheet never had, rates them on the first run (a recording uploaded later still replaces its F9 game), and leaves the 509 imported duels exactly as they are. F9 games that count for VSR-C and that we never recorded appear in the match list with a limited view. Recordings F9 also logged keep our data and get an F9 label. An unlinked `/f9/` page lists every F9 game read and what happened to it, with the spreadsheet pull in its own frozen section. All changes are in the vsr.bz repo; the upload server on Render is untouched.
todos:
  - id: split-files
    content: Rename f9_ledger.json to f9_sheet_ledger.json, point the importer and apply_f9_adjudications.py at it, and factor the rollup code out of run_import
    status: completed
  - id: feed-module
    content: "Write scripts/f9_feed.py: stdlib fetch and normalize, snapshot with sanity checks, sticky f9_row_ids.json seeded from the 1,309 sheet rows"
    status: completed
  - id: derive
    content: "Feed-era derivation: existing gates, duration-aware pairing against in-memory matches (rate at once; a recording supersedes at any time), unresolved-commander hold, merged ledger v2 and rebuilt community file"
    status: completed
  - id: wire-pipeline
    content: Wire into process_stats.py (--no-f9-fetch, derive after collapse), limit the map-blind guard in elo_commander.py to sheet duels, add the xmasgiza alias
    status: completed
  - id: ci
    content: "Actions: f9 mode, sweep trigger on the vsr feed sha, push trigger on alias files, output list, merge rules, merge_keyed_json rows map; mirror into portal/integration and extend test_ci_uploads.py"
    status: completed
  - id: f9-games-data
    content: Emit data/processed/f9_games.json (rated F9 games + matched map) after the VSR-C walk, and stamp manifest f9_row from rating overlaps plus a display-only pairing pass
    status: completed
  - id: gallery
    content: "Gallery/picker: merge community cards by date, F9bomber chip, tiny F9 tag on recordings with f9_row, Source facet (?src=, optional picker key), other facets applied to community cards"
    status: completed
  - id: community-view
    content: "js/community-match.js: ?match=f9-<row> view with hero (bz2stats.us link), team panels, Balonce pre-match call, VSR-C strip via VTMatchElo.renderCommunity, every tab kept with a shared greyed 'No telemetry for this match' note + upload.vsr.bz link, forward when superseded"
    status: completed
  - id: f9-links
    content: Hero chip on recordings F9 also logged; link existing F9 rows on map pages, the ELO ladder and player pages to the community view; F9bomber entry + intro line in the shared About modal (js/cursor-settings.js)
    status: completed
  - id: audit-data
    content: "Audit data: import_f9_ledger.py --audit writes frozen f9_sheet_audit.json (per-row fates, checked against the sheet ledger); pipeline writes f9_audit.json each run and appends to f9_pull_log.json only on change"
    status: completed
  - id: audit-page
    content: "f9/index.html + js/f9-audit.js + css/f9-audit.css: noindex, unlinked; live feed tiles + row table with fate chips, pull log, frozen historical section"
    status: completed
  - id: verify
    content: Freeze gate, pairing cases, extended check_f9_ledger.py, offline and truncated-feed runs, joint gates, VSR-T byte-identical
    status: completed
  - id: docs
    content: Memo amendment, DATA_DICTIONARY 15, DEVELOPER_GUIDE 13.12, data-schema and project-overview F9 entries, the F9Stats copy tweak in js/elo.js and js/player.js
    status: completed
isProject: false
---

# Continuous F9bomber feed

## Where it is built

Everything goes in the vsr.bz repo. The upload server on Render only checks files, queues them and starts runs, so it needs no change. Processing runs in GitHub Actions inside vsr.bz. Its two files, [.github/workflows/process-uploads.yml](.github/workflows/process-uploads.yml) and [scripts/ci_uploads.py](scripts/ci_uploads.py), were installed today (commit `d9d2d033e`) and match the drafts in `portal/integration/`. I edit the vsr.bz copies and apply the same edits to the drafts.

## What I measured

- The feed (`https://bz2stats.us/data/data.json`, 2 MB) is the spreadsheet's successor: 1,478 VSR games against the sheet's 1,309 rows. Up to the sheet's last date (Sept 7) it matches the sheet row for row, except 4 winner corrections.
- Running our existing funnel over the feed keeps all 509 current duels unchanged and adds 36 played since Sept 8. 111 post-September rows pair with our own recordings.
- The current pairing ignores duration, although F9 logs the engine timer (median gap 0.3 s over 197 pairs). That produces four errors:
  - It misses one duplicate: F9 "XMAS-Giza" on 11-17 is our "Snowy Giza" recording (627 s against 627.5 s).
  - It swaps the two Excavation games on 10-12.
  - It pairs F9's 1,115 s Oxide game on 11-08 with our 285 s restart.
  - The map-blind overlap check in [scripts/elo_commander.py](scripts/elo_commander.py) would block 6 F9-only games, probably real, played the same night by the same lobby.
- The feed has no row numbers, and its order within a day differs from the sheet: integer-like map keys such as "310" sort first. The existing `row` ids feed VSR-C sentinels (`f9:<row>`), [data/external/f9_video_links.json](data/external/f9_video_links.json), 50 adjudication notes and the inactivity clocks, so I carry them over by matching content. Each feed game has a unique natural key, its date key plus its map key (`10.11.26/Domain_1`).

## Rule: only the top-level `vsr` key

The feed also carries `stock`, `BZCC-2025-Tournament` and `last_updated` at the top level. Nothing outside `vsr` is ever read, hashed, stored or used to trigger a run.

- `normalize` reads only `vsr.<year>.raw_<year>.month.<month>.<date>.<map>` game records. Years are found from the keys, so a `2027` key needs no code change. Inside `vsr` it also skips F9's own summaries (`processed_data`, `data_<year>`), because we build ours from the games.
- The content sha256 that decides whether the snapshot changed, and whether the hourly sweep starts a run, covers only those `vsr` games. A change to stock or tournament data never starts a run.
- `f9_feed.json` stores only `vsr` games. F9's top-level `last_updated` is not stored, because it changes when stock data changes.
- A fetch with no `vsr` object, or with no games under it, is refused and the committed snapshot stays.
- The file is downloaded whole, since the feed is a single URL, and everything outside `vsr` is dropped right after parsing.

## How it works

```mermaid
flowchart LR
  Feed["bz2stats.us data.json"] -->|"fetch, normalize, sanity checks"| Snapshot["f9_feed.json"]
  Snapshot --> Derive["derive: gates, row ids, pairing"]
  Sheet["f9_sheet_ledger.json (frozen)"] --> Derive
  Corpus["all_match_data in memory"] --> Derive
  Derive --> Ledger["f9_ledger.json (merged)"]
  Derive --> Community["f9_community.json"]
  Ledger --> VSRC["VSR-C, inactivity, joint model, jogger, map pages"]
```

## Pipeline changes

- **Files in `data/external/`**:
  - Rename the current `f9_ledger.json` to `f9_sheet_ledger.json`. The pipeline never writes it; this is the freeze.
  - New `f9_feed.json`: the normalized `vsr` games with natural keys and a sha256 over those games. Written only when they change.
  - New `f9_row_ids.json`: a sticky `{natural key: row}` map in the style of `player_slugs.json`. It is seeded once by matching all 1,309 sheet rows to feed keys on date, map, commanders and time. New games get row 1311 and up.
  - `f9_ledger.json` becomes the merged output: frozen sheet duels and overlaps, plus `source: "feed"` duels, overlaps and a new `held[]` list. `schema_version` goes from 1 to 2 and nothing in it changes from run to run on timestamps alone.
  - `f9_community.json` is rebuilt every run from the merged duels.
- **New [scripts/f9_feed.py](scripts/f9_feed.py)** with these pieces:
  - `fetch` and `normalize` (the `vsr` rule above), stdlib only so the plan job can call them.
  - `update_snapshot` with a size cap and shape checks. It refuses a feed with no `vsr` games, or one that drops more than 10 known feed games or 2% of all VSR games in one fetch.
  - `allocate_rows`, which treats a renamed key whose content matches an existing row as a rename, not a new game.
  - `derive(snapshot, row_ids, sheet_ledger, all_match_data)`.
  - It reuses the gates, resolver, map join and rollups from [scripts/import_f9_ledger.py](scripts/import_f9_ledger.py). The rollup code is factored out of `run_import` so both share it.
- **Feed rows only**: only keys that do not map to a sheet row enter the gates. F9's later edits to sheet-era rows are ignored and listed in the run log (4 today).
- **Pairing for feed rows**:
  - A candidate is one of our matches within ±1 day, with the same commander pair and roster Jaccard of at least 0.4.
  - It also needs a matching map, or a duration within 30 s and Jaccard of at least 0.6.
  - Greedy pairing goes by smallest duration gap first, then highest Jaccard.
  - Pairing runs against the in-memory `all_match_data`, so a recording uploaded in the same run supersedes its F9 row at once.
  - Feed duels skip the old map-blind check in `compute_commander_elo`. Sheet duels keep it, with exactly the sheet overlap ids as before, so their VSR-C walk is unchanged.
- **No waiting period**: a feed game that passes the gates and pairs with none of our recordings rates on the first run that sees it.
- **A recording always wins, however late**: pairing runs on every run, with no time limit. A recording uploaded days or months later moves that F9 game to `overlaps[]` on the next run, and the recording's duel replaces it. VSR-C recomputes from scratch, so nothing has to be undone by hand.
- **Name hold**: the only hold left is for a feed game whose commander does not resolve to a Steam64. It goes into `held[]` with the unresolved name until an alias lands in `f9_name_map.json`.
- **Wiring in [scripts/process_stats.py](scripts/process_stats.py)**:
  - The snapshot refreshes near the start, on by default, with a new `--no-f9-fetch` flag. It is separate from `--no-sync`, which CI already passes. A failed fetch warns and uses the committed snapshot.
  - `derive` replaces `_load_f9_ledger()` at the adjudication block, right after `collapse_duplicate_recordings()`. It writes the ledger and community files before VSR-C and map pages. All existing consumers keep reading `f9_ledger.json`.
- **Small fixes**:
  - Add the alias `xmasgiza -> stgizavsrxmas` to [data/external/f9_map_aliases.json](data/external/f9_map_aliases.json).
  - Point [scripts/apply_f9_adjudications.py](scripts/apply_f9_adjudications.py) and the importer at the sheet ledger.
  - The VSR-C copy in [js/elo.js](js/elo.js) and [js/player.js](js/player.js) calls F9Stats games "older games". Recent F9 games are not older, so that wording changes.
- **About modal credit**:
  - Where: `ensureAboutModal()` in [js/cursor-settings.js](js/cursor-settings.js) builds the one About modal every page uses, including the pre-generated player and map pages. No template bump is needed.
  - New `aboutEntryHtml` entry, placed right after VTrider's statsgate entry so the two match-data sources sit together:
    - label "Community match ledger", icon `bi-journal-text`;
    - name "F9bomber", linking to `https://f9bomber.com`;
    - description: "Hand-kept log of VSR games: teams, map, time and winner. Games nobody recorded count toward VSR-C." It ends with an inline link to `https://bz2stats.us/pages/vsr.html`.
  - The intro paragraph becomes: "Recorded match data comes from VTrider's statsgate collector. F9bomber's ledger adds the games nobody recorded."

## Actions changes (vsr.bz, mirrored into `portal/integration/`)

- **Uploads** already run `process_stats.py`, so each portal upload also checks the feed. No change is needed.
- **Hourly sweep**: when nothing is queued, the plan job fetches the feed. It starts a run in a new `f9` mode if the sha of the `vsr` games differs from `f9_feed.json`. The `f9` mode runs the pipeline once, like `outcomes`, and publishes with the message `[portal-publish] Update F9bomber community games`. It is not paced. The plan job's sparse checkout adds `scripts/f9_feed.py` and `data/external/f9_feed.json`.
- **Push trigger**: a push that changes `f9_name_map.json` or `f9_map_aliases.json` also starts an `f9` run, which releases held games once their names resolve.
- **Output list**: add `^data/external/f9_(feed|ledger|community|row_ids|pull_log)\.json$`. The sheet ledger, the name map and the map aliases stay off it as curated inputs.
- **Merge rules**: `f9_feed.json`, `f9_ledger.json` and `f9_community.json` get `merge=ours`. `f9_row_ids.json` gets `merge=keyedjson`, with [scripts/merge_keyed_json.py](scripts/merge_keyed_json.py) learning its `rows` map and stopping when two keys share a row number.
- Tests in `portal/tests/test_ci_uploads.py` cover the `f9` mode decision, the sweep trigger and the output list.

## F9 games in the match list

The rule: an F9 game gets its own entry only when it counts for VSR-C and we have no recording of it. A game F9 logged that we also recorded always opens our recording, with a label saying F9 logged it too. `matches.json` stays recordings-only: more than 25 scripts and pages read it (map play counts, home KPIs, Tools map roll, the upload workflow), and none of them should count F9 games.

- **Data**:
  - New `data/processed/f9_games.json`, written each run after the VSR-C walk. It has two parts:
    - `games[]`: every F9 game VSR-C actually rated, with `id` `f9-<row>`, date, map title, `map_key`, size, duration, commanders with factions, thugs and winner side;
    - `matched{row: match_id}`.
  - It has no timestamps, and it is already on the CI output list (`data/processed/*.json`).
  - New manifest field `f9_row` on recordings F9 also logged. It comes from the rating overlaps, plus a display-only pairing pass over corpus-era F9 rows that failed the gates (2v2s, uneven teams), using the same duration-aware rule. It is additive and needs no schema bump.
- **Gallery and picker** (`js/app.js`):
  - The card list becomes recordings plus `f9_games.json` games, sorted by date. F9 records only the day, so its games sort at the end of that day.
  - Community cards reuse `buildMatchPickerCardHtml` with an "F9bomber" chip. They show the date without a time, and the duration, player count, commander faction marks and winner ring from F9's data.
  - A recording card with `f9_row` gets a tiny "F9" tag next to the VOD and Void marks, with the tooltip "F9bomber logged this game too".
  - A new **Source** facet (Recorded, F9bomber; both on by default) uses URL `?src=` and is an optional key under `vt.picker.filters.v2`, with no storage-key bump. Duration, faction, format, player count, players and Has VOD (F9 video links) apply to community cards too. Any submitter selection hides them.
  - "Most recent" (`?match=latest`) and the home page's newest matches stay recordings-only.
- **Community match view** (`matches/?match=f9-<row>`, new `js/community-match.js`):
  - `loadMatch` branches before the per-match fetch.
  - The hero shows map name and thumbnail, date, duration, size, a VOD link when `f9_video_links.json` has one, and "Logged by F9bomber" linking to `https://bz2stats.us/pages/vsr.html`.
  - **Overview**: both team panels (commander first, thugs, faction badges, winner) and the pre-match call. The call is the duel's stored `expected` drawn through `VTBalonce.meterHtml({probT1})`, the thug gap phrased as win chance (never a VSR-T number), and the verdict.
  - **Elo**: the VSR-C two-row strip (before, after, change, expected), found in `elo_commander_history.json` by `source: "f9"` and `external_row`. A line says VSR-T did not change because F9 games carry no damage data. `js/match-elo.js` gains a `renderCommunity(duel)` entry, so the strip code is shared.
  - **Every tab we show today stays, and all of them are clickable**: For you, Economy, Combat, Rivalries, Weapons, Positioning, Storyline and 3D Replay included. Economy and Storyline also show for F9 games, although they hide on pre-v4 recordings. Each of those panes holds only a greyed-out note in its content area: "No telemetry for this match." Under it is a link line, "Recorded this game? Upload it at upload.vsr.bz", which opens `https://upload.vsr.bz/`. The note is one shared helper with muted `--kb-*` styling in `css/vtstats-theme.css`, so it looks the same in every pane and theme.
  - Overview and Elo show F9's data above. Below it, Overview carries the same note for the parts that need a recording: leaderboard, highlights and kill feed. The player filter bar and View Raw Data are hidden.
  - When a recording later supersedes the game, `?match=f9-<row>` forwards to `?match=<id>` through `matched`, so old links keep working.
- **Hero label on our matches**: a recording with `f9_row` shows a chip in the match-info banner beside the VOD link, "F9bomber logged this game too", which opens `https://bz2stats.us/pages/vsr.html` in a new tab.
- **Existing F9 rows get links**: the map page's Recent matches table (`js/maps.js`), the ELO ladder's F9Stats duel rows (`js/elo.js`) and the player page's F9 rows (`js/player.js`) now open the community view instead of plain text.

## Audit page (`/f9/`)

An unlinked page for you that lists every F9 game we have read, and what happened to each one. Nothing on the site links to it. It carries `noindex,nofollow`, like `_analysis/`, and the repo has no sitemap to keep it out of. Files: `f9/index.html` (standard shell, `<base href="../">`, canonical topnav so you can leave), `js/f9-audit.js` and `css/f9-audit.css`, Bootstrap first, `--kb-*` colors.

- **Data**:
  - `data/external/f9_sheet_audit.json` is **frozen**. One run of `python scripts/import_f9_ledger.py --audit` writes it from the spreadsheet. That mode records each of the 1,309 rows as one of three fates:
    - rated duel;
    - matched to one of our recordings, with match id and Jaccard;
    - excluded, with the funnel reason: no rosters, uneven, size, straggler, winner, no duration, duplicate or excluded name.
  - The same file holds the sheet's sha and import date, plus the 50 outcomes applied from F9 on Sept 17 (read from the notes in `match_outcome_adjudications.json`).
  - The mode writes nothing else. It stops unless its rated and matched sets equal the duels and overlaps in `f9_sheet_ledger.json` exactly. The pipeline never writes this file, and it stays off the CI output list.
  - `data/processed/f9_audit.json` is rebuilt every run. It holds the feed's `vsr` game count and sha, the feed funnel, and one row per feed game (row, key, date, map, commanders, winner, duration). Each row's fate is one of:
    - rated (the link is `?match=f9-<row>`);
    - matched (match id, duration gap, Jaccard);
    - held for an unknown name;
    - excluded, with its reason;
    - sheet-era, skipped because it maps to a sheet row.
  - It also lists F9's later edits to sheet rows that we ignore (4 today), F9 winners that disagree with our decided matches (2 today), and how many of the 509 sheet duels VSR-C rates right now. It has no timestamps.
  - New `data/external/f9_pull_log.json` is an append-only log. The pipeline adds an entry only when something changed. An entry records:
    - the run's UTC time and the new sha;
    - rows added, removed or edited;
    - games newly rated;
    - games newly matched because a recording arrived;
    - names newly held or released.
  - A refused fetch is logged once per refused sha, so an hourly sweep cannot fill the log.
- **Page sections, top to bottom**:
  1. **Live feed**: summary tiles (games read, sheet-era skipped, rated, matched, held, excluded by reason), the sha, and the date of the last change from the log.
  2. A table of the feed rows with fate chips (Rated, Matched, Held, Excluded) and a search box. Rated rows open the community view, and matched rows open our match. Disagreements and ignored edits are flagged in their rows.
  3. **Pull log**, newest first.
  4. **Historical pull (frozen)**, labelled "Frozen. This section does not change". It shows the spreadsheet name, sha and import date, the funnel, and the 1,309-row table with the same chips. It also lists the 50 outcomes applied from F9, and one live line: how many of these 509 duels VSR-C rates today.
- **Pipeline**: `process_stats.py` writes `f9_audit.json` after the VSR-C walk, then appends to `f9_pull_log.json` when the derivation differs from the last entry. So every run, upload or sweep that pulls new F9 data updates the page.
- **CI**: add `f9_pull_log` to the `data/external/f9_*.json` output pattern. `f9_audit.json` is already covered by `data/processed/*.json`. `f9_pull_log.json` gets `merge=keyedjson`, with `merge_keyed_json.py` learning a `pulls` list keyed by `id`.

## Rating effect today

About 35 new VSR-C duels (36, minus the XMAS-Giza duplicate), all rated on the first run. The 509 sheet duels and VSR-T are unchanged. No `PIPELINE_VERSION`, `ELO_SCHEMA_VERSION` or `CMDR_ELO_SCHEMA_VERSION` bump: no rule changes for existing duels, so ratings stay comparable. The joint model and its frozen baseline see the new games as more data, which [critique/decisions/joint-skill-model.md](critique/decisions/joint-skill-model.md) already allows; the switch test logs recorded duels only.

## Checks before I call it done

- Freeze: with the feed section emptied, `f9_ledger.json` equals the sheet ledger, and `elo_commander_*.json` match a run before the change except `computed_at`. `elo_history.json` is byte-identical with the feed on.
- Override: a new feed game rates on the first run. A test recording added later for that game moves it to `overlaps[]` on the next run, and VSR-C rates the recording instead. A test game with an unknown commander name is held until its alias is added.
- Pairing cases: XMAS-Giza pairs, the 10-12 Excavation games are no longer swapped, the 11-08 Oxide game pairs with the 1,116 s recording, and the six same-night games stay unpaired.
- `_investigation/check_f9_ledger.py` is extended:
  - both funnels partition their rows;
  - every sheet row maps to one feed key or is listed as missing;
  - row ids are unique;
  - held games appear in neither the duels nor the rollups.
- An offline run (`--no-f9-fetch`, and a failed fetch) succeeds on the committed snapshot. A truncated feed is refused, and so is a feed with no `vsr` key.
- Changing only `stock`, `BZCC-2025-Tournament` or `last_updated` in a test copy of the feed leaves the sha unchanged, writes nothing and starts no sweep run.
- The existing joint gates and `portal/tests` pass.
- Audit page:
  - the `--audit` run refuses to write if its sets differ from the sheet ledger;
  - a second pipeline run with no feed change adds no pull-log entry and leaves `f9_audit.json` byte-identical;
  - a test feed edit adds exactly one entry;
  - `/f9/` loads in light and dark themes, and no page on the site links to it.
- About modal: the F9bomber entry shows on the home page, `/matches/`, a pre-generated player page and a map page, with both links opening in a new tab.
- Match list, in a browser: community cards appear mixed by date and disappear with Source set to Recorded only. A recording F9 also logged shows the "F9" tag and the hero chip. `?match=f9-<row>` opens with every tab clickable. Overview and Elo show F9's data, and each of the other panes shows the "No telemetry for this match" note with a working upload.vsr.bz link. A superseded `f9-<row>` link forwards to the recording. Light and dark themes are checked.

## Docs

An amendment to [critique/decisions/f9-external-duels.md](critique/decisions/f9-external-duels.md) records the feed source, the `vsr`-only rule, the freeze, the feed pairing rule, "rate at once, a recording wins whenever it arrives", and the defaults below. I also update `docs/DATA_DICTIONARY.md` §15 (plus `f9_games.json` and the manifest `f9_row`), `DEVELOPER_GUIDE.md` §13.12 and its URL parameters (`?match=f9-<row>`, `?src=`), the F9 entries in `data-schema.mdc` and `project-overview.mdc`, and two new rows in the `filter-contract.mdc` table. `project-overview.mdc` gets one line on `/f9/` as an unlinked, `noindex` audit page, next to the Playstyle Analysis entry. Its "keep crediting VTrider's statsgate collector" note names the About modal's F9bomber entry as well.

## Defaults I chose (say if any is wrong)

- A feed game whose commander does not resolve to a Steam64 is held until you add an alias. Unresolved thugs rate as today, and the handicap skips them. All names in today's new games resolve.
- `lateJoiners` count as stragglers, so the game is excluded. `cameras` are ignored.
- A game held for an unknown commander name does not appear in the match list until it rates.
- Existing F9 credits keep `https://f9bomber.com`. The new hero chip and the community view link to `https://bz2stats.us/pages/vsr.html`, as you asked.
- Winner disagreements between F9 and our decided matches go to the run log and are never applied. Two remain after the pairing fix, on 10-07 and 10-24.

## Known limits

- If one of our recordings is cut short and F9 logged the map under another name, the two do not pair, and the game can count twice. A short recording with no winner does not rate, so this needs a cut-short recording that still got a winner.
- Until a late recording arrives, the F9 version rates. When the recording replaces it, the commanders' VSR-C can move slightly, because the recording's thug handicap comes from its own roster.