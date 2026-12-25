# VSR Developer Guide

## 1. Project Architecture

VSR is a static site for Battlezone: Combat Commander match statistics. It has no backend, no build step (no Webpack or Vite) and no server-side rendering. Two parts do the work:

1. **Python pipeline.** `scripts/process_stats.py` reads the raw `.binpb.gz` protobuf sessions, aggregates every statistic, runs the rating ladders and writes pre-computed JSON to `data/processed/`. It also writes the pre-generated `player/<slug>/` and `map/<mapfile>/` page stubs.
2. **Static pages.** Plain HTML and JS load that JSON and render charts and tables. The browser does not aggregate, with one exception: `js/all-matches-aggregator.js` sums `match_contributions.json` for the Players hub, the Meta page and the ELO page.

**Naming.** The site was VT Stats on vtstats.bz until November 2026 and is now VSR on vsr.bz. Its ratings were called VTSR-T, VTSR-C, VTSR-1v1 and VTSR-2v2. They are now VSR-T, VSR-C, VSR-1v1 and VSR-2v2. Code, JSON keys, file names, CSS classes, JS globals and `vt.*` storage keys keep the old `vtsr` / `vtstats` / `VT*` names (`vtsr`, `peak_vtsr`, `js/vtsr-display.js`, `window.VTSRDisplay`, `css/vtstats-theme.css`), so a field called `vtsr` holds the VSR-T rating. Do not rename them for branding.

### File Map

Tracked directories and the files a new developer opens first. Gitignored scratch folders such as `_investigation/` are not listed.

```
vsr.bz/
├── index.html                  # Home landing dashboard (js/landing.js, css/landing.css)
├── matches/index.html          # Match gallery + ?match=<id> dashboard (<base href="../">)
├── player/                     # Players hub, profiles, Compare; <slug>/ stubs are generated
├── meta/   elo/                # Meta page; ELO page (elo/analysis/ = standalone critique)
├── map/                        # Map browser; <mapfile>/ stubs are generated
├── tools/  gw/                 # Lobby Tools; Game Watch
├── models/ lego/ explorer/     # 3D model viewer; Darkvale's LEGO builds; Game Explorer
├── odf/    build/ weapons/     # ODF Browser (+ guide/); Build Trees; Weapons Lab
├── raw/                        # Raw Data Browser
├── docs/                       # Docs page, DATA_DICTIONARY.md, reference/ guides
├── beta/   ports/ record/      # How-tos: beta branches, port forwarding, recording stats
├── time/   discord/ youtube/   # Discord Time, Discord invite, YouTube gallery
├── f9/                         # F9bomber data audit (unlinked)
├── join/                       # Steam join page for WatchBot links (unlinked)
├── css/
│   ├── ink-bs.css              # Grid, utility and component classes (the site's own; replaces Bootstrap)
│   ├── ink.css  ink-alias.css  ink-site.css   # Ink tokens, fonts, --kb-* aliases, shared plates and tabs
│   ├── theme-system.css        # Older variable foundation
│   ├── main.css  layout.css    # Shared components and page layout
│   ├── vtstats-theme.css       # Component layout from before the restyle
│   └── <page>.css              # Page styles (landing, matches, player, elo, tools, ...)
├── js/
│   ├── app.js                  # Match dashboard + gallery: tabs, picker, player filter
│   ├── charts.js  charts-radar.js  positioning-charts.js  storyline.js
│   ├── all-matches-aggregator.js   # The one browser aggregator (VTAggregate)
│   ├── vtsr-display.js         # VSR-T bands and position bar (VTSRDisplay)
│   ├── balonce-meter.js        # Win-probability gauge (Outcome card, Tools)
│   ├── match-elo.js            # Per-match Elo tab
│   ├── landing.js  player.js  players-hub.js  meta.js  elo.js  maps.js
│   ├── raw-browser.js  odf-browser.js  models.js  models-viewer.js  weapons-calc.js
│   ├── theme.js  cursor-settings.js  who.js  presence.js   # Shared shell
│   ├── bz2api.js               # Live lobby client (MultiplayerSessionList)
│   └── explorer/  fx/  gw/  tools/   # Multi-file page modules
├── vendor/                     # Bootstrap Icons, three.js r170, KaTeX 0.16.11, protobufjs,
│                               #   marked, drand, anime.js, fonts (Big Shoulders, Martian Mono, Geist)
├── data/
│   ├── sessions/<submitter>/   # Raw .binpb.gz recordings
│   ├── processed/              # Pipeline output
│   │   ├── matches.json        # Manifest (gallery, picker)
│   │   ├── <match_id>.json     # One match, e.g. 2026-04-16T01-27-48.json
│   │   ├── match_contributions.json   # Slim per-match rows for the aggregator
│   │   ├── elo_*.json          # Rating ladders + histories (and forensic variants)
│   │   ├── player_slugs.json  map_stats.json  ship_names.json
│   │   ├── validation_summary.json    # Validator headline metrics
│   │   ├── f9_games.json  f9_latest.json  f9_audit.json
│   │   └── replay/<match_id>.bin.gz   # Native-rate 3D replay sidecar
│   ├── odf.min.json            # ODF database (weapon and unit names)
│   ├── map-registry.json  maps/       # Map metadata + top-down images
│   ├── vsrmaplist.json         # Vendored BZCC-Website map index
│   ├── match_outcome_adjudications.json   # Human outcome sign-offs
│   ├── external/               # F9bomber ledger + feed, YouTube VOD links
│   ├── render/                 # Per-map 3D terrain, sky and tile extracts
│   ├── models/ lego/ audio/ fx/ ui/   # Model, LEGO, ODF audio, effect and HUD assets
│   └── proto-docs.json         # Proto field comments for the Raw Data Browser
├── scripts/
│   ├── process_stats.py        # Pipeline entry point
│   ├── statsgate.proto  statsgate_pb2.py      # Current raw schema (v5)
│   ├── statsgate_v1.proto  statsgate_v2.proto # Frozen older schemas (+ _pb2.py)
│   ├── elo.py  elo_commander.py               # VSR-T and VSR-C
│   ├── elo_1v1.py  elo_2v2.py  elo_joint.py   # VSR-1v1, VSR-2v2, joint model
│   ├── validate_elo.py         # Rating validator (runs every pipeline pass)
│   ├── adjudication.py  identity_aliases.py  f9_feed.py
│   ├── build_map_registry.py  build_3d_extracts.py  extract_proto_docs.py
│   ├── generate_player_pages.py  generate_map_pages.py  (+ *_template.html)
│   ├── ci_uploads.py           # GitHub Actions driver
│   ├── dev_server.py           # Local static server + CORS relay
│   ├── object-render/  odf/    # Model converter; ODF database builder
│   └── requirements.txt        # protobuf, Pillow, psutil; numpy for the joint model
├── _map-analysis/render/       # 3D replay and map viewer engine
├── _analysis/                  # Playstyle Analysis (unlinked)
├── critique/decisions/         # Pre-registered rating decision memos
├── contrib/                    # Community weapon packs
├── statsgate/                  # Gitignored clone of VTrider/statsgate (sync source)
├── .github/workflows/process-uploads.yml  # Publishes upload-portal sessions
└── .cursor/rules/              # Agent rules: architecture, schema, filter contract
```

### Data Flow

```
data/sessions/<submitter>/*.binpb.gz
          │
          ▼
scripts/process_stats.py ◄── data/odf.min.json, data/vsrmaplist.json,
          │                   data/external/ (F9bomber ledger + feed)
          ▼
data/processed/*.json  + data/map-registry.json, data/maps/, data/render/,
          │              player/<slug>/ and map/<mapfile>/ stubs
          ▼
static pages (index.html, matches/, player/, meta/, elo/, map/, raw/, ...)
```

The Data Dictionary [overview](docs/DATA_DICTIONARY.md#1-overview) draws the same flow in more detail, including the map-registry sources.

`scripts/build_map_registry.py` runs after the per-match pass and before the manifest is written, so match names come from registry titles. It covers every map in `data/vsrmaplist.json`, every played map and `data/map-catalog-extra.json`. It is idempotent: a map whose `data/maps/<mapFile>.json` and image are already on disk costs no network request. A new map is fetched from iondriver, with a 2 s pause between fetches (`INTER_MAP_REQUEST_DELAY_SEC`).

### Pipeline Invocation

`python scripts/process_stats.py` is the single entry point. With no flags it syncs, then processes incrementally: it runs `git pull --ff-only` in the `statsgate/` clone at the repo root, copies any new `.binpb.gz` files into `data/sessions/`, and reprocesses only new or changed matches.

| Flag | Effect |
|---|---|
| (none) | Sync, then process incrementally. The normal run after new uploads. |
| `--no-sync` | Skip the pull and copy. Process only what is already in `data/sessions/`. Use offline. |
| `--sync-only` | Sync, then exit without processing. `--force` has no effect with it. |
| `--force` | Ignore the per-match cache and reprocess every match. Also rebuilds every played map's 3D extract in `data/render/` and refits every joint-model duel. |
| `--no-prompt` | Never prompt for outcome review. Unreviewed matches publish with their interim resolution and prompt on the next interactive run. |
| `--force-prompt` | Prompt even when stdin is not a TTY. Answers come from piped stdin, and EOF defers the rest. A testing aid. |
| `--adjudicate-all` | Also review pre-v3 matches (optional winner backfill). By default only proto v3+ matches are reviewed. |
| `--adjudicate-f9` | Also review matches that carry an outcome hint from [F9bomber](https://f9bomber.com)'s ledger, including proto v1/v2 matches. The hint is display-only. |
| `--no-f9-fetch` | Skip fetching F9bomber's live feed and use the committed snapshot `data/external/f9_feed.json`. |

argparse rejects `--no-sync` with `--sync-only`, and `--no-prompt` with `--force-prompt`.

**Sync.** Sync only adds files. It never deletes from `data/sessions/`, never overwrites an existing file (a size mismatch prints a warning) and never restores a recording that duplicate collapsing removed (receipt: `data/duplicate_recordings.json`). Local-only submitter folders survive. A missing `statsgate/` clone is skipped with a note, so a manual-drop workflow needs no flag. A missing `git` or a failed pull exits with code 2 and suggests `--no-sync`.

**Prompts.** Two checks can stop for a human:

- **Outcome review** (`scripts/adjudication.py`) asks once about every proto v3+ match not yet in `data/match_outcome_adjudications.json` ([human adjudication](docs/DATA_DICTIONARY.md#human-adjudication)). It runs only when stdin is a TTY and `--no-prompt` is off, or under `--force-prompt`. A non-TTY run skips it, prints how many matches await review and publishes interim results, so automation does not hang.
- **Identity-alias conflict.** When both Steam64s of a silent alias appear in one match, an interactive run asks whether to accept it (`y` keeps the two identities separate for that match, `n` aborts). With `--no-prompt` or a non-TTY stdin the pipeline exits with code 1 ([§10.4](docs/DATA_DICTIONARY.md#104-silent-steam64-identity-aliases)).

GitHub Actions runs the pipeline through `scripts/ci_uploads.py` as `process_stats.py --no-sync --no-prompt`.

**One run, in order:**

1. Sync, unless `--no-sync`. Stop here under `--sync-only`.
2. Refresh the F9bomber feed snapshot, unless `--no-f9-fetch`.
3. Load `data/odf.min.json` and build the name and classification resolvers (writes `data/combat_ship_odfs.json`).
4. Process each session or reuse its cached JSON, writing `data/processed/<match_id>.json`.
5. Collapse duplicate recordings of one game (`collapse_duplicate_recordings()`).
6. Build the map registry and the 3D extracts.
7. Merge the F9bomber ledger, run outcome review (ledger hints appear as memory joggers), then apply every stored adjudication to its match.
8. Write `matches.json`, `match_contributions.json` and `ship_names.json`.
9. Rate: VSR-T (`elo.py`), VSR-C (`elo_commander.py`), the F9 outputs, VSR-1v1, VSR-2v2, the joint model, then the forensic VSR-T variants.
10. Write player slugs and stubs, map stats and stubs, `data/proto-docs.json`, then run the validator (`validation_summary.json`).

Steps 5 onward work on every match, cached or not. The registry, extract, rating and page steps each print `WARN` and continue when they fail.

**Cache.** `load_cache_index()` reuses a cached `data/processed/<match_id>.json` when its `submitter` and `source_file` match a session on disk, its `source_size_bytes` equals that file's size, and its `pipeline_version` equals `PIPELINE_VERSION` (currently 64). Bump `PIPELINE_VERSION` whenever `process_match()` or any helper it calls (positioning, highlights, weapon meta, rivalry matrices) changes the per-match output. `_extract_contribution()`, the manifest, the ratings and the page stubs rebuild from all matches every run, so they need a bump only when they read a per-match field that cached files lack. If you forgot a bump and see stale data, run once with `--force`.

`PIPELINE_VERSION` is an internal cache invalidator. `match.schema_version` (37) versions the per-match JSON contract. No JS reads that number: renderers check whether a field or block is present. `ELO_SCHEMA_VERSION` (22) marks a change in rating semantics. The three move independently, and `.cursor/rules/schema-migration.mdc` has the playbook.

---

## 2. Data Schema: Protobuf

Each match recording is one protobuf `ClientStatSession`: a header and an ordered event stream, saved gzip-compressed as `.binpb.gz`. `scripts/statsgate.proto` is the current schema (proto v5) and the reference for new code. The pipeline reads five wire eras through three descriptors and normalizes them to one internal shape, so nothing after the decode step branches on schema.

Field tables for every message are in [Data Dictionary §2](docs/DATA_DICTIONARY.md#2-source-data-protobuf-schema).

### Schema eras

| Era | Descriptor | What it changed |
|---|---|---|
| v5 (current) | `scripts/statsgate.proto` | v4 plus the `PoolPlanted pool_planted = 10` arm. Field 10 was never written before, so v4 needed no freeze. A v5-era file with no plant events stamps `"v4"`. |
| v4 | current | Purely additive over v3: `ResourceState team1_resources = 3` / `team2_resources = 4` on every `UpdateTick`, and the `BuildEvent build_event = 9` arm. `StatHeader` is unchanged, so v3 needed no freeze. |
| v3 | current | The header identity maps (fields 6, 7, 9, 10) became `reserved`, replaced by `repeated PlayerInfo players = 22`, a roster the collector builds by scanning all 10 slots every tick, which catches late joiners. Adds `Outcome game_outcome = 21`. Event messages are unchanged from v2. |
| v2 (frozen, 2026-04 to 2026-08) | `scripts/statsgate_v2.proto`, package `statsgate_v2` | One `DamageDealt` carries both sides (`StatEvent` field 4 reserved). Adds `shutdown_requested`, `team1_race` / `team2_race` and `BulletHit.distance_to_target`. Identity comes from the header maps. |
| v1 (frozen, pre-Nomad) | `scripts/statsgate_v1.proto`, package `statsgate_v1` | Separate `DamageDealt` and `DamageReceived` events in adjacent pairs. Identity comes from the header maps. |

Each descriptor has a Python module (`statsgate_pb2.py`, `statsgate_v2_pb2.py`, `statsgate_v1_pb2.py` in `scripts/`) and a protobufjs JSON (`statsgate.proto.json`, `statsgate_v2.proto.json`, `statsgate_v1.proto.json` in `vendor/protobufjs/`). The frozen pairs use renamed packages so the descriptor pools do not collide, and they change only for a backported fix. Fields added inside an era (object handles, `PlayerState.orientation`, `BuildEvent` fields 6-8, `PoolPlanted.orientation`, `StatHeader.recorder_type`) are additive and do not change the stamp.

### Decode order

Parse success cannot tell v2, v3, v4 and v5 apart. None has a wire-type conflict with another, so each decodes cleanly under the others' descriptors and silently drops the fields it lacks. Detection checks field presence, in a fixed order, and both decoders follow it.

**Python**, `load_session()` in `scripts/process_stats.py`, returns `(session, schema)`:

1. Parse with the current descriptor (`statsgate_pb2`). The parser skips unknown and reserved fields, so success proves nothing. A `DecodeError` falls back to the v1 descriptor.
2. Scan the event stream for v4 and v5 payloads. The first `pool_planted` arm returns `"v5"`. A `build_event` arm, or an `update_tick` with `HasField("team1_resources")` or `team2_resources`, marks the file v4, and the scan runs to the end so a later plant is not missed. A marked file returns `"v4"`.
3. A non-empty `header.players` returns `"v3"`.
4. Otherwise re-parse with the frozen v2 descriptor (`statsgate_v2_pb2`) so the identity maps are readable. A non-zero `team1_race` or `team2_race` returns `"v2"`, since the v1 collector cannot set them.
5. Otherwise scan once for an event whose `WhichOneof("event_type")` is `None`. That is v1's `damage_received` under the reserved field 4, and one is proof: re-parse with the v1 descriptor and return `"v1"`. With none, return `"v2"`.

The payload scan must run before the roster check. A v4 or v5 file with an empty roster would otherwise fall through to the v2 re-parse and lose its resource and build data. Two harmless edges remain: a v4-era file with neither payload classifies as v3 (the layouts are then identical), and a v3 file with an empty roster classifies as v2 (its identity maps are empty either way).

**JS**, `fetchAndDecodeBinpb()` in `js/raw-browser.js`, gunzips with the native `DecompressionStream` and decodes with the current descriptor. protobufjs is strict about wire types, so a v1 file throws (v1 `DamageDealt` field 5 is a fixed32 `amount` where v2 and later expect a varint `victim`), and the catch re-decodes with the v1 descriptor. On success it runs the same presence checks:

1. Any `poolPlanted` event: v5.
2. Else a `buildEvent`, or an `updateTick` with `team1Resources` or `team2Resources`: v4.
3. Else an empty `header.players`: lazy-load `statsgate_v2.proto.json` and re-decode as v2. That costs one extra decode per v2 match view.
4. Else v3.

Python cannot use the try/catch route because its parser stores wire-type mismatches as unknown fields instead of raising.

The detected era is stamped on every output as `match.proto_schema_version` (`"v1"` to `"v5"`). It is debugging telemetry. The UI never reads it, and `scripts/adjudication.py` uses it only to keep v1 and v2 matches out of outcome review. Three normalization points keep everything downstream schema-blind:

- The damage loop in `process_match()` reads a v1 pair or a unified `DamageDealt` into one set of `de_*` locals. v1 carries no event-time ODFs, so its structure damage joins the matching `BulletHit` victim through the `bh_pending` queue, while v2+ reads `victim_odf` directly. On v2+ `shooter_odf` also names the ship at the event, which beats the `UpdateTick`-derived `_ship_key()` lookup at ship-switch moments.
- `_build_identity_maps()` turns the v1/v2 header maps or the v3+ tick-union roster into the same three dicts (see Player Identity below).
- The v4 blocks are additive and absent before v4. `_schema_v4_family()` lets every v4-gated consumer treat v5 as v4.

### Proto v4 economy, builds and thug supply

Proto v4's team scrap banks and producer orders become the match-global `economy` and `builds` blocks, present only when `has_resource_data` / `has_build_data` is true (absent means `false`). The `thug_supply` block sits beside them on every match from `match.schema_version` 18, because it needs only the combat rows, the ODF cost DB and positioning. Field reference: [`economy`](docs/DATA_DICTIONARY.md#economy), [`builds`](docs/DATA_DICTIONARY.md#builds), [`thug_supply`](docs/DATA_DICTIONARY.md#thug_supply).

Consumers:

- The per-match Economy tab.
- Highlights 12 → 16: `the_tycoon` (Elon Musk, scrap income), `loose_collector` (Loose Collector, scrap of loose collected), `war_machine` (Conveyor Belt, combat-ship value fielded) and `first_upgrade`.
- The `commander_economy` contribution slice. The aggregator sums it into the Players hub Commanders tab's Economy leaders card, the player-page commander economy block, and the `career_tycoon` / `career_loose_collector` / `career_war_machine` cards.
- The VSR-C economy composite (§13.12), recorded, not scored.
- The Raw Data Browser's `buildEvent` events-mode arm and its economy and builds reconcile rows.
- `scripts/audit_build_events.mjs`, the audit runbook for each new v4 batch.

No rating reads these blocks. Three gates prove it, each requiring byte-identical VSR-T and VSR-C: `_investigation/golden_v18_no_drift.py` strips every v18 field, `_investigation/golden_income_thug_inert.py` perturbs every income and `thug_supply` value, and `_investigation/golden_builds_inert.py` perturbs every ledger field and blanks the whole feed. The builds gate spares `scrap_spent_units` and `ships_built`, which VSR-C's economy composite reads. Of the four VSR-T and VSR-C files, only `elo_history.json` lacks a `computed_at` stamp, so its hash is the zero-drift proof after a reprocess.

Implementation rules:

- **Income classifier.** Each positive full-rate bank delta splits into `income_regen`, `income_loose`, `income_refund` and `income_unclassified`, a strict partition of `scrap_income` (gated in `_investigation/run_all_gates.py`). A refund must be at least `ECON_REFUND_MIN_MATCH = ECON_LOOSE_SIZE` (5). A loose pickup clipped by the storage cap books to loose and carries its remainder in a per-side `pending_overflow`, which a later sub-cap 2, 3 or 4 delta draws down. Headroom releases withheld scrap, not planting a scavenger. `income_unclassified` should sit near zero, so a large value flags an anomaly. Order and evidence: [`economy`](docs/DATA_DICTIONARY.md#economy).
- **Charge at build start.** The engine charges a unit when it starts building, not at QUEUE. Each producer (recycler, factory, armory) is one per team, and a faction factory upgrade replaces its predecessor. A producer holds one order, stackable several units deep with one ODF, and a bulk cancel clears the whole queue while only the unit in production was charged.
- **Two-level bookkeeping.** `build_open_units`, a FIFO per `(side, stem)`, matches BUILD and CANCEL events to orders, since both carry the ODF. `build_lane_queue`, a mirror per `(side, lane)`, tracks which unit is in production. Do not re-key the stem FIFO to lane: blind head-popping mis-attributes as soon as tracking drifts.
- **Bulk-cancel cap.** The collector emits at most 10 CANCEL events per bulk cancel, and only Service Pod queues get deeper than that. `orders_trimmed` comes from tracked depth, never burst size, and `cancel_events_truncated` counts the shortfall. The pipeline resets the tracked lane queue on every burst, which matches the engine and resyncs against the missing events.
- **Outflow partition.** The five outflow components (`outflow_built_cost`, `outflow_cancelled_cost`, `outflow_pending_at_end_cost`, `outflow_structure_orders`, `outflow_clamped_cost`) plus `scrap_outflow_unaccounted` sum to `scrap_outflow_gross` exactly (gated). What remains in the residual is the inferred-mode constructor lane. We leave it alone because it has no BUILD events and several constructors can coexist, so one order per producer does not hold there.
- **Feed context.** `builds.feed[]` rows carry `scrap_at_event` / `max_scrap_at_event` / `pool_count_at_event` from the same latest-wire-value join that stamps `scrap_status_at_*`. `econ_state[side]` keeps `cur_bank` / `cur_cap` / `cur_pools` next to `cur_status`, written on every full-rate resource tick. Do not read the income classifier's `prev_bank` / `prev_max_scrap` / `prev_pools` instead: they hold the same numbers at rest but are reassigned partway through the per-tick delta comparison. The open-order FIFO stores the QUEUE-time triad so a matched BUILD can copy it. A missing reading is `null` and renders as an em dash, never `0`. `max_scrap_at_event` is the wire's own cap, so never recompute it from the pool count. `_investigation/probe_feed_context.py` replays the wire to check all three fields.
- **Re-ship spells.** `_reship_spells()` measures shipless time from the 1 Hz pilot series (rules under [`thug_supply`](docs/DATA_DICTIONARY.md#thug_supply), `RESHIP_MIN_SPELL_SEC = 10`). Team medians pool the raw spells, so the positioning pass hands them to `process_match()` on a private `_reship_spells_by_name` key that is popped before serialization.
- **Name collision.** VSR-C's weight-0 `replacement_ratio` audit axis, the formula once called `thug_supply`, has nothing to do with the `thug_supply` block. Do not wire the block into it.
- **Regen bands.** The Economy tab's regen bands come from the wire `scrap_status` enum. The `ExtractorClass` properties the engine actually reads (`ScrapDelay`, `initDelay`, `scrapHold`, `detectRange`, from the decrypted loader's internal table) do not feed them.

#### Build Order Log

`renderBuildLog()` in `js/app.js` draws one table per team on the Economy tab, with columns `T`, `Ev`, `Src`, `Unit`, `ODF`, `Cst`, `Bnk`, `Cap`, `Pls` (cost, bank when queued, storage cap, pools), `St` and `Vid`. Four header controls compose:

- **Commander scope** (`#economy-buildlog-scope`): both teams or one commander. `syncBuildLogScopeLabels()` relabels the buttons from `builds.teams{n}.commander.name` on every render, and one commander renders that log at `col-12`.
- **Type and kind pills** (`#economy-buildlog-filter`): Queues / Builds / Cancels and Combat ships / Structures are two axes ANDed together, an empty axis meaning any. All events is an exclusive reset. Combat ships are stems in `data/combat_ship_odfs.json` minus constructor rows (the `ships_built` / Conveyor Belt set), and Structures are `producer === 'constructor'`. The pipeline writes that sidecar with `write_combat_ship_odfs()` (`schema_version: 1`), so the dashboard never loads `odf.min.json` for it.
- **Find bar** (`#economy-buildlog-search`, 120 ms debounce, Esc clears): matches the displayed unit name through `econRowDisplayName()`, so a row with a null pipeline `name` still matches its `odf_map` fallback, plus the ODF stem and the resolved producer lane. A comma splits independent terms, and a row stays if any term matches (`scav, spire`). The input sits in the card header, so re-rendering the log cannot steal focus.
- **Sum** (`#economy-buildlog-sum`): one line per displayed name and event type, sorted by count then scrap, with an ODF link when the group shares one stem. The event column appears only when a team's groups span more than one type. Show more does not apply.

Each team heading shows the filtered event count and sums `scrap_cost` over the same rows, including rows behind Show more, skipping null costs and `dedup_folded` duplicates. A queue row and its build row carry the same cost, so Queues plus Builds counts an order twice. `resetBuildLogFindState()` clears the scope and query on every match switch, while the type and kind pills and Sum persist.

New build-log helpers go at or after `buildlogFilterFn`. `_investigation/check_econ_tooltips.mjs` slices `js/app.js` from `renderEconomyProductionCard` to that marker.

#### History

- v24 (`match.schema_version` 24, `PIPELINE_VERSION` 42): a matched BUILD copies its QUEUE-time scrap triad. Adds `builds.teams.{n}.scavs_built` and `thug_supply.{n}.commander_row`, both display only and outside `_extract_contribution()`.
- v21 (`PIPELINE_VERSION` 36): the `builds.feed[]` scrap triad and the `Cst` / `Bnk` / `Cap` / `Pls` columns, with the scope group and find bar. No new gate was needed, since `golden_builds_inert.py` already blanks the feed.
- v20 (`PIPELINE_VERSION` 35): charge-at-start ledger, bulk-cancel handling, `outflow_clamped_cost` and the five order fields. On the reference match the outflow residual went from -552 to +24.
- v19 (`PIPELINE_VERSION` 34): refund floor, cap-clamp rule and `thug_supply.{n}.thugs[]`. Thug losses became human-piloted only, the one non-additive change, so `thug_ships_lost` moved on existing matches (team 1 on the first v4 match: 54 → 29).
- v18 (`PIPELINE_VERSION` 33): `thug_supply`, `economy.teams` `peak_max_scrap` / `green_sec` / `yellow_sec` / `red_sec` / `upgrades_built`, and positioning `pilot_sec` / `reship_median_sec` / `reship_spells`. Spell-based re-ship time replaced `median_rebuild_latency_sec` on the Economy card, which still emits it for career surfaces.
- v17 (`PIPELINE_VERSION` 30): `economy` and `builds` blocks added.

### Messages and events

A `ClientStatSession` holds `header` (`StatHeader`) and `event_stream` (`repeated StatEvent`). Each `StatEvent` carries one arm of the `event_type` oneof: fields 1-3 and 5-11, with 4 reserved for v1's `DamageReceived`. Field tables are in [Data Dictionary §2](docs/DATA_DICTIONARY.md#2-source-data-protobuf-schema), and its §3 Step 5 lists what each event feeds.

Pitfalls when reading the stream:

- **Header fields an era lacks** decode as type defaults. The race and shutdown fields read 0 and `false` on v1, `game_outcome` reads 0 and `players` reads empty on v1/v2, and Python reads `game_outcome` with `getattr(header, "game_outcome", 0)` because the frozen descriptor classes lack it. All six `terrain_*` at 0.0 means unset, and `positioning.map_bounds` falls back to observed player extents. `author_nickname` reads `'Unknown'` on v3+, so submitter identity comes from the sessions folder name.
- **`UpdateTick`** feeds the identity tick union, the 1 Hz `positioning` samples, the full-rate replay track and, from v4, the `ResourceState` series.
- **`BulletHit`**: collector builds before statsgate commit `572d010` (2026-10-17) wrote a hit only when shooter and victim were both players. Later builds record every hit from player-fired ordnance, with `victim` 0 on a non-player target, and the pipeline counts those wire hits directly (`event_calibration.hits_est_source: "wire"`) instead of rebuilding them from damage events. See [BulletHit](docs/DATA_DICTIONARY.md#bullethit).
- **`UnitDestroyed`** goes through the four-way classification below before any kill accumulator.
- **`UnitSniped`**: the pipeline takes sniper and victim from `slot_to_s64[shooter_team]` and `slot_to_s64[victim_team]` and ignores the wire Steam64s, which a collector typo poisoned through about 2026-05-04. A fixed collector needs no code change. See [UnitSniped](docs/DATA_DICTIONARY.md#unitsniped).
- **`PickupPowerup`** fills `pickups.feed` with picker context after a 3 s dedup for contact spam. Older collector builds also wrote a synthetic `UnitDestroyed` per pickup, which the classification suppresses. See [PickupPowerup](docs/DATA_DICTIONARY.md#pickuppowerup).
- **`PoolPlanted`** (v5) comes from the collector's `AddObject` hook for `CLASS_EXTRACTOR` only, with no ODF and no handle. An upgrade replaces the extractor object, so it plants again at the same spot. The pipeline drops team 0, clamps plants before the match window to `tick_range[0]`, and turns plants into extractor instances in `structures`. See [PoolPlanted](docs/DATA_DICTIONARY.md#poolplanted-v5).
- **`MagnetForce`** (field 11) is declared but never recorded, because the collector callback is commented out.

### Damage Event Semantics

Every `team`, `*_team` and `teamnum` field is the owning player's slot (1-10), not a faction. Slots 1-5 are Team 1 and slots 6-10 are Team 2, and AI units and structures carry their owner's slot. A `shooter` or `victim` of 0 means a non-player entity, whose damage goes to the owning slot's asset totals instead of a personal total. A `shooter_team` of 0 (world prop) or an `amount` of 0 skips only the shooter side, and a `victim_team` of 0 skips the victim side. Damage between two players also feeds the rivalry matrix. Full table: [Attribution Logic](docs/DATA_DICTIONARY.md#attribution-logic).

**Sentinel damage filter.** The pipeline drops any damage event with `amount > SENTINEL_DAMAGE_THRESHOLD` (1e6) before any accumulator, in the main loop and the timeline recompute alike. These are engine force-kill sentinels (`2^28`), not combat. Counts are logical records (a v1 pair counts once) on `match.sentinel_damage`, summed into `meta.total_sentinel_damage_dropped` and `meta.matches_with_sentinel_damage`. The Raw Browser Reconcile view applies the same filter, and its raw events table still shows the wire values. Evidence chain: [§7 Sentinel Damage Filter](docs/DATA_DICTIONARY.md#7-sentinel-damage-filter).

### UnitDestroyed Classification

At the top of its `unit_destroyed` branch, `process_match()` sorts each event into one of four buckets before `player_kills`, `kill_feed`, `vehicle_destruction_count` or `kill_rivalry` see it:

- **Deployable destruction:** `victim_odf` in `KNOWN_DEPLOYABLE_ODFS`, routed to `deployable_destructions`.
- **Powerup pickup:** a known powerup ODF with `killer_team == 0`, suppressed.
- **Powerup or crate destruction:** a known powerup ODF with a real killer, routed to `powerup_destructions`.
- **Real vehicle:** everything else, which flows to the kill accumulators.

`_load_known_powerup_odfs(odf_db)` builds the powerup set once per run from the `Powerup` bucket of `data/odf.min.json` plus a `*vsr.odf` and `*_vsr.odf` variant of each entry, and `main()` passes it to `process_match()` as `known_powerup_odfs`. There is no module constant. A missing powerup belongs in the ODF DB, not a hand list. `KNOWN_DEPLOYABLE_ODFS` stays hand-curated (`fball2c.odf`), and `scripts/audit_pickup_powerup.mjs` lists promotion candidates. Display names, the pilot-victim gate and the evidence: [§8 UnitDestroyed Classification & Powerup Economy](docs/DATA_DICTIONARY.md#8-unitdestroyed-classification-powerup-economy).

### Faction Resolution

`slot_to_faction()` maps slots 1-5 to Team 1 and 6-10 to Team 2. The faction a team plays (ISDF, Hadean or Scion) comes from the v2+ header race fields when set, otherwise from ODF votes in `detect_team_factions()` ([§9](docs/DATA_DICTIONARY.md#9-team-faction-detection)).

### Statsgate Collector Reference

VTrider's [statsgate](https://github.com/VTrider/statsgate) is the C++ client that writes every recording. Unless `--no-sync` is passed, `sync_upstream()` pulls the reference clone at `statsgate/` and copies new recordings into `data/sessions/`. Behaviors the pipeline relies on:

- Collision damage (`DAMAGE_TYPE_COLLISION`) is filtered at the source.
- A v1 `DamageDealt` and its `DamageReceived` carry the same `amount` (the engine's `dmg.value`).
- `ordnance_odf` is empty for water and other environmental damage.
- `BulletInit` records recognized players only: on v1/v2 members of the first-tick `s64_to_nick`, on v3+ any non-zero Steam64. AI and structure shots are not recorded. `BulletHit` coverage changed at commit `572d010` (see Messages and events).
- The v1/v2 header maps were a first-tick snapshot, so later joiners and players the host's scan missed are absent. v3's per-tick roster fixed that.
- The first v3-collector batch (an upstream exu2 hook regression) recorded zero `BulletHit`, zero `PickupPowerup` and `UnitSniped` events blank except `tick`. `match.has_bullet_hit_data` and `has_pickup_data` let the UI show an em dash instead of 0.

Full list: [Source-Level Filters](docs/DATA_DICTIONARY.md#source-level-filters).

Open upstream asks: BUILD timing semantics (factory exit or placement complete, which only affects latency labels), engine confirmation of the cancel-refund policy (measured about 50% on factory lanes and 0% on the armory, small sample), and an optional `producer_odf` on `BuildEvent` to tell multiple producers and mods apart.

### Player Identity

Players are keyed by `uint64` Steam64 IDs. `_build_identity_maps(header, schema, events)` in [scripts/process_stats.py](scripts/process_stats.py) gives every era the same three dicts (`slot_to_s64`, `s64_to_slot`, `s64_to_nick`), and `nick_map` (slot → name) joins them, so nothing downstream branches on schema.

- **v1/v2:** copied from the header maps.
- **v3 and later:** the participants are the valid Steam64s (`_valid_steam64()`: `(s64 >> 32) == 0x01100001`) on at least one `UpdateTick`. `header.players` is only a nickname and first-seen-slot hint, always compared with the tick union in `match.roster_qa`. A player with event evidence sits at the majority-vote slot from the engine-stamped `team` fields. A player with none (a camera-pod spectator) keeps a free roster-hint slot, or moves to the lowest free same-side slot when `presence_share >= ROSTER_OVERFLOW_MIN_SHARE` (0.25), or drops. Every correction and drop lands on `match.roster_conflicts`, and the raw roster stays on `match.roster`.

Rules and reasons: [Player Identity](docs/DATA_DICTIONARY.md#player-identity).

**Account reroutes.** `ACCOUNT_REROUTES` in [scripts/process_stats.py](scripts/process_stats.py) moves a borrowed account's slot to the real player's Steam64 when the in-game nick matches a rule. It runs right after the identity shim and rewrites the identity dicts and every player-id field in the event stream before any aggregator, so every downstream surface follows. The leaderboard shows a `via dd` chip, and the Raw Data Browser's processed tier carries a provenance banner, while tiers 1 and 2 stay byte-accurate to the recording. Mechanism and audit: [§10.3 Account Reroutes](docs/DATA_DICTIONARY.md#103-account-reroutes). Silent aliases with no chip: [§10.4](docs/DATA_DICTIONARY.md#104-silent-steam64-identity-aliases).

History: reroutes arrived at `match.schema_version` 7 (`PIPELINE_VERSION` 17). At v23 the tick union became the participant set, dropping header-only ghosts (`reason: "no_tick_presence"`) left by a collector leak on 2026-09-07.

---

## 3. Schema Evolution

`scripts/statsgate.proto` is the source of truth for the current raw schema, v5 (v4 plus the `PoolPlanted` arm). It mirrors VTrider's upstream [statsgate](https://github.com/VTrider/statsgate) collector verbatim, and `statsgate/` holds a reference copy of the collector source. The full playbook is `.cursor/rules/schema-migration.mdc`.

Three version numbers move independently, each for its own reason:

- **`PIPELINE_VERSION`** (64, `scripts/process_stats.py`) is the cache invalidator. Bump it when pipeline output changes, and every cached per-match JSON is reprocessed.
- **`match.schema_version`** (37) is the per-match JSON contract the frontend reads. Bump it when that contract changes.
- **`ELO_SCHEMA_VERSION`** (22, `scripts/elo.py`) is the re-rate and comparability signal. Bump it when rating semantics change. Ratings recompute on every run either way.

### When the Schema Changes

1. **Freeze first if the new schema removes or reshapes fields the corpus depends on** (the v3 precedent: the `StatHeader` identity maps became `reserved`). Copy the outgoing proto to `scripts/statsgate_vN.proto` with its package renamed to `statsgate_vN` (two descriptors with one package name collide in the descriptor pool), generate `statsgate_vN_pb2.py` and `vendor/protobufjs/statsgate_vN.proto.json`, and extend the decode chains in `load_session()` and `js/raw-browser.js::fetchAndDecodeBinpb`. An additive schema needs no freeze.
2. Replace `scripts/statsgate.proto` with the upstream version, verbatim.
3. Recompile the current Python descriptor: `python -m grpc_tools.protoc --proto_path=scripts --python_out=scripts statsgate.proto`.
4. Regenerate the current protobufjs descriptor: `npx -y -p protobufjs-cli pbjs -t json scripts/statsgate.proto > vendor/protobufjs/statsgate.proto.json`. Name `protobufjs-cli` explicitly, because a bare `npx pbjs` can resolve to an unrelated npm package. On PowerShell, run the redirect through `cmd /c` so the JSON is not written as UTF-16. The frozen v1 and v2 pairs regenerate only when you backport a fix to a frozen proto.
5. Update `scripts/process_stats.py` for new or changed event types, and run the `.cursor/rules/filter-contract.mdc` checklist for every new output field.
6. Update `js/raw-browser.js` for new oneof arms: `PROTO_TYPE_MAP` (field tooltips), `EVENT_ARMS_BY_SCHEMA` and `EVENT_ARM_LABELS` (event chips), and `renderReconcile()` if the arm needs a reconcile row.
7. Run `scripts/verify_proto_decode.mjs` on one file per schema era (v1 to v5). Its total and per-arm event counts must match the Python pipeline for the same file.
8. Reprocess with `--force` and run `git diff data/processed`. The only differences may be the version bumps and the new fields you meant to add. Every v1 and v2 session must still produce byte-identical JSON.
9. Update §2 of this guide and `.cursor/rules/data-schema.mdc`.

Tell eras apart by field presence, never by parse failure. v2 through v5 have no wire-type conflicts, so a file parses cleanly under another era's descriptor and silently drops what it does not know. Only v1 stands out: protobufjs throws on it, and Python sees an unidentifiable oneof arm. The v4 and v5 markers are checked before `header.players`, so a file with an empty roster cannot fall through to the frozen-v2 re-parse (§2 has the exact order).

The first `pool_planted` arm in the marker scan stamps a file v5, and a recording with no plants stays v4. v5 shares the v4 roster, economy and damage-calibration paths (`_schema_v4_family()`). Its gates are `_investigation/check_pool_structures.py` (fixtures) and `_investigation/probe_pool_planted.py` (first real batch).

History: proto v5 (2026-10-26) added `PoolPlanted` as oneof field 10. `MagnetForce` moved to field 11 and is not recorded, so no file on disk used field 10 and v4 needed no freeze.

### Future Schema Considerations

- **`DamageType` on `DamageDealt`** (proposed upstream, still unshipped). The engine's `DAMAGE` struct carries a type byte (`DAMAGE_TYPE_UNKNOWN` / `ORDNANCE` / `EXPLOSION` / `COLLISION` / `WATER` / `UNDERWATER` / `SCRIPT`). On the wire it would let the pipeline filter on type instead of the `amount > 1e6` sentinel heuristic, and break damage down by cause. It is a new field, so no freeze. The proposed shape (field 12) is under "Future schema enhancement" in [§7 Sentinel Damage Filter in docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md#7-sentinel-damage-filter).

---

## 4. ODF Integration: Name Resolution

`data/odf.min.json` is the flattened BZCC Object Definition File (ODF) database. The pipeline uses it to turn raw ODF strings into display names: one resolver for ordnance, one for every other game object, and `prettify_odf` to combine them. The output field is [`odf_map`](docs/DATA_DICTIONARY.md#odf_map) in the Data Dictionary.

`scripts/odf/build_odf_db.py` builds the database from the local install in the order the game mounts files: the VSR config mod, then its `assetDependencies` in INI order, then the base game, and the first copy found wins (the game log's `AddWorkshopConfigs` / `AddGlobalConfigMod` lines show the order, and VSR's overrides of base-game files depend on it). The builder merges with later roots overriding, so its root list (`resolve_root_dirs()`) runs the other way: base game, dependencies last to first, config mod last. That is why the VSR copies of the Flame Mine family (`gmflamemin`, `fball2a`–`fball2c`, `xfbseek`), the Hadean and Cerberi pilots and some of their hand weapons beat the Forgotten Enemies copies. `scripts/build_fx_assets.py` (first match wins) and `_map-analysis/scripts/bz2_paths.py` (the models and map tools, last match wins) search in the same order.

### Weapon Resolution Chain (`build_weapon_name_resolver`)

Resolves ordnance ODFs (`chain_c.odf` → `Chain Gun`). It strips `.odf`, and the first hit wins:

1. `WeaponClass.ordName` → `WeaponClass.wpnName`
2. `DispenserClass.objectClass` → `wpnName`
3. `TargetingGunClass.leaderName` → `wpnName`
4. The `TorpedoClass.xplBlast` or `GameObjectClass.explosionName` of a `Vehicle` a weapon dispenses → that weapon's name
5. The child-ODF reverse map (`build_child_odf_reverse_map`, below), looked up lowercased because the wire is inconsistent about case (`KAMIORDXPL`)
6. Fallback: the raw stem
7. Empty ordnance: `"Unknown"`

Layers 1 to 5 name a weapon that only weapon mines carry after the player weapon that lays the mine (below).

#### Child-ODF reverse map (layer 5)

A weapon often deals damage through an object it spawns, and the wire names that object: the Scion Seeker (`gseekervsr`) drops a mine whose blast, `xseekvsrxpl`, carries the damage. `build_child_odf_reverse_map(odf_db)` maps such children back to the weapon. It walks each named weapon's references up to `CHILD_MAP_MAX_HOPS = 3` hops, collecting stems named by `CHILD_REF_FIELDS` (case-insensitive). The flattened DB inlines a weapon's ordnance and payload blocks, so most children are one hop away. `gmaggun_c → charge6_c → xmagcar6_c` is the deepest real chain.

| Field family | Covers |
|---|---|
| `xplVehicle` / `xplBuilding` / `xplGround` / `xplExpire` | Per-target-class impact explosions |
| `xplBlast` / `xplPulse` / `xplEnter` / `xplExit` | Mine blasts, pulse shells, Blink in/out |
| `explosionName` / `payloadName` / `launchOrd` | Dispensed payloads and secondary launches |
| `ordName<N>` / `altName` | Charge-gun levels (`charge1_c`..`charge6_c` → MAG), alt-fire modes |
| `Expl*.ExplosionClass.classLabel` | Nested explosion blocks that name themselves rather than being pointed at |

**Exclusions.** A stem is skipped if it has its own `GameObjectClass.unitName` (the unit resolver owns it, and `prettify_odf` asks the weapon resolver first, so a claim would shadow the better name) or is itself a named weapon. A final pass maps every Weapon-bucket stem to its own `wpnName`, because a hitscan weapon declares `ordName = NULL` and the wire reports the weapon's ODF. That recovers `garcvsr_a` → `Arc Stream`.

**Contested children.** Sibling weapons share explosion assets, so `xbazxpl_c` is claimed by both the Rocket and the Burst Gun EX. The first decisive step of a fixed chain picks the winner: curated generic name, single claimant name, fewest hops, longest common prefix, majority claimant, alphabetical. The prefix step compares the child stem without its leading `x` to the weapon stem without its leading `g`, and needs at least 2 characters. When no weapon stem gets there it compares ordnance stems instead, which is what picks `bazooka_c` (Rocket) over `eburst_a`. Every step is order-independent, so do not add a tie-break that depends on dict iteration order.

**Generic wreck explosions.** The engine plays `xvehxpl` and `xcarxpl` (each with an `_e` Hadean twin), `xsgnxpl`, `xpwrxpl` and `kamixpl` for any dying object of that class. Hundreds of weapons reference them, so no claimant is honest. `GENERIC_EXPLOSION_NAMES` gives these seven stems curated labels (`Vehicle Explosion`, `Craft Explosion`, …) and is checked before weapon claims, so a stray claimant (the Wasp reaches `xpwrxpl`) cannot win.

**Display names only.** Explosion stems record zero shots and hits, so no rating input changes. Rows stay per ODF: the map renames and never merges statistics, so a child that shares its parent's name gets the `Name (raw_stem)` suffix (`FAF Msl (fafmsl_c)` beside `FAF Msl (xfafmsl)`).

History: `PIPELINE_VERSION` 49 added the layer. Before it, 88 child stems carried about 15% of all corpus weapon damage (13.9M) as raw text, and `elo_history.json` hashed byte-identical across the reprocess.

#### Weapon-mine weapons (`build_mine_weapon_owners`)

A weapon that only weapon mines carry is never in a player's hands, and its own `wpnName` misleads: VSR names the Flame Mine's fireball weapon (`fball2b`) "Wasp", also the name of a real torpedo, and the Snare Field's mine weapon "Snare Trap". `build_mine_weapon_owners(odf_db)` finds each weapon whose every carrying `GameObjectClass` (one naming it in `weaponNameN`) has `classLabel = weaponmine`, and names it after the player weapon whose own entry inlines that mine (`DispenserObj.GameObjectClass`, `…Payload.GameObjectClass`, at any depth). The shallowest inline wins. Two different names at that depth keep the weapon's own name.

Four mine weapons qualify, and their children read the same name: the Flame Mine (`fball2b`, plus its fireball `fball2c` / `xfbseek` / `xfbseeke`), the Spore mine (`mcsporminb`, plus `mcsporminc`, `sporexpl`, `sporexpir`), the Snare Field (`gmsnaremn`, `xsnarexpl`) and the Arc Mine (`gmboltmn`). The Jolt Cap's mine carries the Arc Cannon, which ships also mount, so it is left alone.

The owner name never moves a name another weapon shares. Layers 1 to 4 apply it only to a key (ordnance, dispensed object, leader) that nothing but that owner's mine weapons use. Layer 5 votes with each weapon's own name and renames a child only when every claimant carrying the winning name is that owner's mine weapon. So the shared Scion lightning impact (`xlgtcar` / `xlgtbld`, claimed by the sniper, the Lightning gun, the Spire and the Arc Mine) keeps `Arc Blast`. The Arc Mine's own damage also stays `Arc Blast`: its bolt fires `mbolt`, the Spire tower's ordnance, and the wire records damage under the ordnance.

History: `PIPELINE_VERSION` 55 added the owners. The reprocess changed only display names ("Fireball" became "Flame Mine" in all 94 matches that showed it, "Snare Trap" became "Snare Field" in 8), and `elo_history.json` hashed byte-identical.

### Unit Resolution Chain (`build_unit_name_resolver`)

Resolves any game-object ODF to its `GameObjectClass.unitName`. Every game-object ODF inherits `GameObjectClass`, so the resolver indexes every top-level bucket of the ODF DB: `Vehicle`, `Building` (`ibscav_vsr.odf` → `Extractor`), `Powerup` (`apeburst.odf` → `Burst Gun`, `apchainvsr.odf` → `Chain Gun`), `Pilot`, `Ordnance` and the rest. The flattened DB stores each entry's own `unitName`, so a VSR override whose name differs from its stock parent resolves by direct key lookup. It returns `None` when there is no entry or no `unitName`, so callers can fall through.

### Combined `prettify_odf` Chain

`prettify_odf`, a closure in `process_match()`, is the pipeline's single entry point for ODF names. It fills `odf_map`, `kills.by_vehicle[].name` and the other per-match name fields:

1. Try the weapon resolver. Use its answer if it is anything other than the raw stem.
2. Otherwise try the unit resolver. Use the name if there is one.
3. Otherwise title-case the stem, `_` becoming a space (`ivscav_vsr.odf` → `Ivscav Vsr`).

`disambiguate_names` renders a same-name collision inside one match, `_vsr` siblings of stock units included, as `Name (raw_stem)`: `Pulse (epulse)` / `Pulse (fpulse)`, `Scavenger (ivscav)` / `Scavenger (ivscav_vsr)`. It runs separately over the match's weapon ODFs and unit ODFs, and only over ODFs the match used, so a suffix marks a real collision.

---

## 5. Pre-Computed Output Format

The pipeline writes everything the browser shows into `data/processed/`, and the pages only render it. The one aggregation in the browser is `js/all-matches-aggregator.js`, which sums `match_contributions.json` for the Players hub, the Meta page and the ELO page. Field tables, derivations and per-block history live in [Data Dictionary §5](docs/DATA_DICTIONARY.md#5-output-json-reference).

### Files in `data/processed/`

| File | Written by | Read by | Field reference |
|---|---|---|---|
| `matches.json` | `scripts/process_stats.py` | `js/app.js` (the `/matches/` gallery and picker), `js/landing.js` (home), `js/raw-browser.js`, `js/tools/map-roll.js` | [Manifest](docs/DATA_DICTIONARY.md#matchesjson-manifest) |
| `<match_id>.json` | `process_stats.py` | `js/app.js` on `matches/index.html`, the 3D replay iframe (`_map-analysis/render/replay.html`), the Raw Data Browser | [Per-match JSON](docs/DATA_DICTIONARY.md#per-match-json) |
| `replay/<match_id>.bin.gz` | `process_stats.py` | The 3D replay. Without it the replay uses the 1 Hz `positioning` trail | [`positioning`](docs/DATA_DICTIONARY.md#positioning) |
| `match_contributions.json` | `_extract_contribution()` in `process_stats.py` | `js/all-matches-aggregator.js` on the Players hub and profiles, the Meta page and the ELO page | [Contributions](docs/DATA_DICTIONARY.md#match_contributionsjson-in-memory-aggregate) |
| `ship_names.json` | `process_stats.py` | Players hub and profiles (`js/perf-ui.js`, `js/player.js`) | [Contribution notes](docs/DATA_DICTIONARY.md#contribution-shape-per-match-in-match_contributionsjson) |
| `elo_current.json`, `elo_history.json`, `elo_commander_current.json`, `elo_commander_history.json` | `scripts/elo.py`, `scripts/elo_commander.py` | Home, the match dashboard, player pages, the ELO page, Tools | [DD §11](docs/DATA_DICTIONARY.md#11-vsr-t-and-vsr-c-outputs) |
| `elo_1v1_*.json`, `elo_2v2_*.json` | `scripts/elo_1v1.py`, `scripts/elo_2v2.py` | No page while `SMALL_FORMAT_RATINGS_VISIBLE` in `js/vtsr-display.js` is false. The validator still reads them | [DD §18](docs/DATA_DICTIONARY.md#18-vsr-1v1-outputs), [DD §19](docs/DATA_DICTIONARY.md#19-vsr-2v2-outputs-and-match_format) |
| `elo_joint_current.json`, `elo_joint_history.json` | `scripts/elo_joint.py` | The "New model (in testing)" line in `js/balonce-meter.js` | [DD §20](docs/DATA_DICTIONARY.md#20-joint-model-outputs-and-the-test-ledger) |
| `elo_current_<variant>.json` and `elo_history_<variant>.json` for `alpha10`, `alpha25`, `alpha50`, `alpha100`, `max`, `softmax`, `ranks`, `unlocked` | Forensic `compute_elo()` passes in `process_stats.py` | `scripts/validate_elo.py` comparison modes. No page reads them | §13 |
| `player_slugs.json` | `scripts/generate_player_pages.py` | Every page that links a player | §14 |
| `map_stats.json` | `scripts/generate_map_pages.py` | `js/maps.js`, `js/tools/map-roll.js` | [DD §14](docs/DATA_DICTIONARY.md#14-map-browser-outputs-map_statsjson) |
| `validation_summary.json` | `scripts/validate_elo.py` | The ELO page's Does it work? tab, rating noise bands on player and ELO pages, the Tools Balonce footer | [DD §11](docs/DATA_DICTIONARY.md#validation_summaryjson-rating-accuracy-fields) |
| `f9_games.json`, `f9_latest.json`, `f9_audit.json` | `scripts/f9_feed.py` | [F9bomber](https://f9bomber.com) games in the gallery, the home Latest matches card, `/f9/` | [DD §15](docs/DATA_DICTIONARY.md#15-external-community-ledger-f9bomber) |

`load_cache_index()` skips the cross-match files by name when it scans for cached matches. A new cross-match file goes on that list.

`matches.json` holds one summary per published match. Its `name` comes from `resolve_match_name()`: the `data/map-registry.json` title with each leading `XYZ: ` prefix stripped and the rest kept as-is (`vsrv8` becomes `Island of *~V8~*+`), else the map file minus `.bzn`. The pipeline refreshes the registry before it writes the manifest, so a new map gets its title in the same run. Run on its own, `scripts/build_map_registry.py` finds maps by scanning `matches.json` (`discover_map_files()`). The prefix rule has three more copies (§15.8).

### Version stamps

Every per-match file carries three stamps, and they move independently.

- **`match.schema_version`** (currently 37) is the frontend contract. Bump it when the shape of the per-match JSON changes. The comment above `"schema_version"` in `scripts/process_stats.py` lists every version, and each Data Dictionary field names the version that added it. A missing value means legacy data.
- **`match.pipeline_version`** is the `PIPELINE_VERSION` (currently 64) that wrote the file. It is the cache invalidator. `load_cache_index()` keys cached files by `(submitter, source_file)`, and a run reuses one only when its `source_size_bytes` equals the current file size and its `pipeline_version` equals `PIPELINE_VERSION`. Anything else is reprocessed from raw, and `--force` reprocesses everything. Bump it whenever `process_match()` output changes, with or without a shape change.
- **`match.proto_schema_version`** (`"v1"` to `"v5"`) names the descriptor that decoded the file. It is debugging telemetry, and the UI never branches on it ([DD §10.1](docs/DATA_DICTIONARY.md#101-proto-v2-capture-fields)).

Some blocks version themselves: `highlights.schema_version` is 2 and `structures.schema_version` is 3. The rating files use `ELO_SCHEMA_VERSION` and its siblings, which change only when rating semantics do (§13).

`matches.json` and `match_contributions.json` are rebuilt from every cached and new match on each run. A manifest or contribution field derived from fields the per-match JSON already has needs no `PIPELINE_VERSION` bump.

### Numbers and missing data

The pipeline rounds before writing: damage to 1 decimal, accuracy and other ratios to 3, and the damage ratio (`personal.ratio`) and `kd_ratio` to 2. `personal.ratio` is `null` when the player dealt damage and took none (the dashboard shows ∞), and `kd_ratio` is `null` with no deaths. The aggregator mirrors Python's `round(x, 1)` and `round(x, 3)` with its `r1` and `r3` helpers, so its unfiltered output matches the Python reference byte for byte.

Readers treat a missing field or file as no data, never as zero:

- Absent `has_bullet_hit_data` means `true`. Absent `has_resource_data`, `has_build_data` and `has_pool_plant_data` mean `false`, because legacy files lack that telemetry.
- Absent row flags (`is_zero_damage`, `kills.feed[].is_pilot_victim`) and manifest `winner_adjudicated` mean `false`. `self_*` fields absent before v8 read as 0. A missing `match_format` reads as `other`.
- When a match predates a block, its tab or card hides: `highlights` before v2, `economy` and `builds` before v17, `storyline` without both v4 halves. The 3D replay rebuilds ships from kill, pickup and snipe events before `ship_timeline` (v25) and attack lines from the kill feed before `engagements` (v27).
- Pages fetch the side files (`elo_*`, `player_slugs.json`, `validation_summary.json`, `map_stats.json`, the F9 files) 404-safe. A missing file hides the card that needs it or leaves an em dash. Without the slug map, player links fall back to `player/?p=<steam64>`.

### Match-global or narrowed

The match dashboard's player filter (`getFilteredData()` in `js/app.js`) runs once per render. Each per-match field belongs to one of four groups:

- **Match-global.** Renderers read the unfiltered `currentData`, so the filter never changes it: `match` (winner, factions, flags), `highlights`, `economy`, `builds`, `thug_supply`, `storyline`, `structures`, `engagements`, `odf_map`, `kills.by_vehicle`, `timeline.by_faction` and every `*.totals` block.
- **Narrowed upstream** with the row: `leaderboard[]`, `faction_totals`, `rivalry_matrix`, `top_rivalries`, `timeline.by_player`, `asset_damage.by_player`, the rest of `kills`, and the `feed` and `by_player` parts of `pickups`, `powerup_destructions`, `deployable_destructions` and `snipes`.
- **Narrowed at render time.** `positioning` passes through whole. The Movemint renderers narrow `positioning.players` themselves, so the combined heatmap keeps both teams' spawns.
- **Recomputed.** Under a filter, `weapon_meta` is rebuilt from the narrowed `leaderboard[].weapon_breakdown`, without `odf` or the estimate fields.

Corpus-wide files (the ratings, `map_stats.json`, `validation_summary.json`) never respond to a filter. The Players hub filter bar narrows which players show, never their ratings, and the match picker only chooses which match cards the gallery shows.

`.cursor/rules/filter-contract.mdc` classifies every field and holds the six-question checklist a new field must pass. Its human-readable companion is the Global Player Filter section in §6.

### Per-match blocks

Each `<match_id>.json` has these top-level keys, in file order. Each key links to its Data Dictionary entry.

| Key | Holds | Present |
|---|---|---|
| [`match`](docs/DATA_DICTIONARY.md#match) | Identity, timing, version stamps, `has_*` flags, roster audit, [`winner`](docs/DATA_DICTIONARY.md#10-match-winner-resolution), [`team_factions`](docs/DATA_DICTIONARY.md#9-team-faction-detection), [`sentinel_damage`](docs/DATA_DICTIONARY.md#7-sentinel-damage-filter) | Every match |
| [`leaderboard`](docs/DATA_DICTIONARY.md#leaderboard) | One row per slot: personal combat stats with PvP, PvE, self and enemy splits, weapons, loadout, per-ship combat, exclusion flags | Every match |
| [`faction_totals`](docs/DATA_DICTIONARY.md#faction_totals) | Per-team damage, shots and hits | Every match |
| [`rivalry_matrix`](docs/DATA_DICTIONARY.md#rivalry_matrix), [`top_rivalries`](docs/DATA_DICTIONARY.md#top_rivalries) | Player-on-player damage grid and the top 5 pairs | Every match |
| [`weapon_meta`](docs/DATA_DICTIONARY.md#weapon_meta) | Per-weapon totals for player-fired weapons | Every match |
| [`odf_map`](docs/DATA_DICTIONARY.md#odf_map) | Raw ODF to display name for every ODF in the match | Every match |
| [`timeline`](docs/DATA_DICTIONARY.md#timeline) | Damage per 10 s bucket, by player and by team. The Combat tab chart (`renderTimeline` in `js/charts.js`) | Every match |
| [`engagements`](docs/DATA_DICTIONARY.md#step-6b-combat-engagements) | Player-vs-player damage intervals for the 3D replay's attack lines | From v27 |
| [`asset_damage`](docs/DATA_DICTIONARY.md#asset_damage) | Damage by and to AI units and buildings, per owning slot | Every match |
| [`kills`](docs/DATA_DICTIONARY.md#kills) | Kill feed, kill leaderboard, `by_vehicle`, kill rivalry matrix | Every match |
| [`pickups`](docs/DATA_DICTIONARY.md#pickups), [`powerup_destructions`](docs/DATA_DICTIONARY.md#powerup_destructions), [`deployable_destructions`](docs/DATA_DICTIONARY.md#deployable_destructions) | The non-kill buckets of the [UnitDestroyed split](docs/DATA_DICTIONARY.md#8-unitdestroyed-classification-powerup-economy) | Every match. `pickups` is empty before the collector recorded `PickupPowerup` |
| [`snipes`](docs/DATA_DICTIONARY.md#snipes) | Pilot snipes, names from slots | Every match |
| [`positioning`](docs/DATA_DICTIONARY.md#positioning) | 1 Hz trails, heatmaps, movement metrics, `activity_score`, T-key share | Every match, with `has_position_data: false` when there are no `UpdateTick` events |
| [`economy`](docs/DATA_DICTIONARY.md#economy), [`builds`](docs/DATA_DICTIONARY.md#builds) | Proto v4 scrap telemetry and the build feed | From v17, only with `has_resource_data` / `has_build_data` |
| [`thug_supply`](docs/DATA_DICTIONARY.md#thug_supply) | Ships each team's thugs lost and time they spent on foot | From v18 |
| [`highlights`](docs/DATA_DICTIONARY.md#highlights) | Per-match award cards | From v2 |
| [`storyline`](docs/DATA_DICTIONARY.md#storyline) | Lanes, scrap-status bands and beats for the Storyline tab | From v22, only with both v4 halves |
| [`structures`](docs/DATA_DICTIONARY.md#structures) | Buildings and pools for the 3D replay | From v26 |

The match banner and the Map Info Modal join `match` with `data/map-registry.json` through `getMapMeta()` in `js/app.js`. The merge order for each row is in [Map Info Modal](docs/DATA_DICTIONARY.md#map-info-modal), and every tab's field-to-display mapping is in [DD §4](docs/DATA_DICTIONARY.md#4-source-display-mapping).

#### Positioning and the Movemint tab

`_compute_positioning()` downsamples `UpdateTick` positions to 1 Hz per player (+X East, +Y Up, +Z North, distances in the horizontal plane) and derives trails, heatmaps, distance metrics, the T-key share and a 0-100 `activity_score`. `POSITIONING_BANDS` names the score bands Garden Gnome, Territorial, Balanced, Mobile and Aggressive. The score is normalized against this match's p95 values, so it ranks players within one match. `career_stats[].mean_movement_score` averages those relative scores and is an approximation, while `target_lock_pct` is absolute and averages cleanly.

The Movemint pill (`#tab-positioning`, `?tab=positioning`) draws the block with `js/positioning-charts.js`: the Movemint leaderboard (`renderMovementLeaderboard`), the combined heatmap (`renderCombinedHeatmap`), per-player heatmaps on a shared intensity scale (`renderHeatmapGrid`) and the ring histogram (`renderRingHistogram`). With no position data, `renderPositioningTab()` shows `#section-positioning-empty` instead. Animated playback lives in the 3D replay iframe (`renderReplayTab()`), which the player filter never reaches. Derivation, worked example and limits: [`positioning`](docs/DATA_DICTIONARY.md#positioning), [Movemint Tab](docs/DATA_DICTIONARY.md#movemint-tab) and [3D Replay Tab](docs/DATA_DICTIONARY.md#3d-replay-tab).

#### Match Highlights

`compute_highlights()` builds up to 16 cards from blocks the match already has: 12 that work on any match with the data, and four commander-economy cards on proto v4 matches. A card whose data gate fails is omitted. `renderHighlights()` in `js/app.js` hands `currentData.highlights` to `js/highlights-render.js` (`window.VTHighlights`), which fills `#section-highlights` under the Outcome card (`#section-faction`) in `#tab-overview` of `matches/index.html`. The Players hub reuses the renderer for career cards. Styles are the `.vt-highlights-card` and `.vt-highlight-tile` blocks in `css/vtstats-theme.css`. Copy (`HIGHLIGHT_COPY`), unit suffixes (`HIGHLIGHT_UNITS`) and label overrides (`HIGHLIGHT_LABEL_OVERRIDES`) are renderer-side, so changing them needs no pipeline run. The Bully ranks damage dealt to players only, and Bullet Sponge ranks all damage taken. Keep that asymmetry. Catalog, gates, tiebreaks and `value_breakdown` keys: [`highlights`](docs/DATA_DICTIONARY.md#highlights).

### `match_contributions.json` and the client aggregate

`_extract_contribution()` cuts each match down to the fields career and corpus totals need, keyed by `<match_id>.json`. `VTAggregate.build(contributions, fileIds, elo, opts)` sums a chosen subset in the browser. We sum there so the Players hub filter bar (period, format, faction, ship, weapon, role) can rescope career totals without fetching every per-match file or pre-computing every combination. The heavy per-match work stays in the pipeline. Three pages call `build()`:

- **Players hub and player profiles** pass every id for the all-time rows. The hub filter bar and the profile's Performance tab pick `fileIds` by period and format and pass faction, ship, weapon and role as `opts.rowFilter` (built by `js/perf-axes.js`).
- **Meta page** passes every id, for `meta_charts` and `faction_stats`.
- **ELO page** passes every id, to join `career_stats` onto the ladder.

The match dashboard does not load the aggregator, and the match picker never scopes it.

After summing, `build()` drops `career_stats[]` rows with fewer than `MIN_CAREER_MATCHES` (5) matches in scope and filters `global_rivalries[]` to the kept names. `meta.min_career_matches` and `meta.players_dropped_by_min_matches` report the cut, so labels read the live value. The hub, profiles and ELO page pass `opts.minMatchesThreshold: 0` and apply their own floors.

A new career field needs both halves: the per-match value in `_extract_contribution()` and its summation in `VTAggregate.build()`, with the same rounding. The pipeline no longer writes `all_matches.json` and deletes a leftover copy on each run. `build_all_matches_aggregate()` stays in `process_stats.py` as unwired reference code.

Field tables: [contribution shape](docs/DATA_DICTIONARY.md#contribution-shape-per-match-in-match_contributionsjson), [per-match range and mine fields](docs/DATA_DICTIONARY.md#per-match-range-and-mine-fields), [aggregate shape](docs/DATA_DICTIONARY.md#aggregate-shape-built-in-memory-by-vtaggregatebuild) with [`meta`](docs/DATA_DICTIONARY.md#meta), [`career_stats`](docs/DATA_DICTIONARY.md#career_stats), [`global_weapon_meta`](docs/DATA_DICTIONARY.md#global_weapon_meta) and [`global_rivalries`](docs/DATA_DICTIONARY.md#global_rivalries), and [DD §12](docs/DATA_DICTIONARY.md#12-aggregator-output-keys) for `commander_stats`, `faction_stats`, `meta_charts` and `career_highlights`. The Career Leaderboard's columns are in [Players Hub: Career Leaderboard](docs/DATA_DICTIONARY.md#players-hub-career-leaderboard). In `js/players-hub.js` they are `CAREER_COLS`: Player, Matches, Ratio, Accuracy, Movemint, Fav weapon and # Wpns show in every view, and the Per match / Totals / All pills (`hub.careerCols`) switch the `avg` and `total` groups.

### History

- v35 (`PIPELINE_VERSION` 60): laid-mine damage and kills moved from `assets.dealt` to the player who laid the mine. `ELO_SCHEMA_VERSION` 18 → 19, and pre-v19 `peak_vtsr` is not comparable (max drift 7.40).
- v28 (`PIPELINE_VERSION` 50): death-tick `(0,0,0)` placeholders dropped from trails and hit ranges. That moved `activity_score` and the old `mobility` axis, so `ELO_SCHEMA_VERSION` 10 → 11 and pre-v11 `peak_vtsr` is not comparable (max drift 1.00).
- v23: tick-union roster QA, `match.roster_qa` and `roster_conflicts[].reason`.
- v16: human outcome adjudication, `winner.adjudicated` and `decided_by: "adjudicated"`.
- v15: proto v3 migration. Extended `winner`, plus `game_outcome`, `roster`, `roster_conflicts` and `has_bullet_hit_data`.
- v5: proto v2 capture fields `proto_schema_version`, `shutdown_requested` and `bullet_hit_distance`.
- v4: PvP and PvE leaderboard fields and the per-ship combat blocks.
- v3: `match.team_factions` and `match.winner`.
- v2: top-level `highlights` block.
- The match dashboard had an All Matches view built from the aggregate, with the Career Leaderboard on it. The view is gone, its career cards moved to the Players hub, and `?match=all&tab=...` links redirect.

---

## 6. Styling Standards

Every shell shares the look described first (flat ink, two modes, fonts, the chart engine). The rest specifies the match dashboard: tabs, the player filter, URL state and script load order.

### The ink look

Every page wears the look of the 2026 Wrapped page: flat ink on a dark or bone page. No blur, glow, soft shadow, fading gradient or rounded corner; `css/ink-alias.css` enforces that everywhere except under `[data-ink-keep]` (the Game Explorer stage and the 3D replay). The site loads no Bootstrap, no theme list and no Chart.js. `.cursor/rules/styling.mdc` is the rule file; this section explains the parts.

| File | What it holds |
|---|---|
| `css/ink.css` | Tokens (`--page`, `--panel`, `--panel-2`, `--rule`, `--faint`, `--dim`, `--ink`, the nine inks, `--on-sig`), the four font families, the kit classes |
| `css/ink-alias.css` | Each old `--kb-*` name mapped to an ink token, and the flat-ink overrides |
| `css/ink-site.css` | Shared pieces: the plate with its cut corner, tab strips, team inks (`--team-a` violet, `--team-b` teal), tooltips, the reading face for guides |
| `css/ink-bs.css` | The grid, utility and component class names the pages use (`.row`, `.card`, `.btn`, `.d-flex`…), written for this site |
| `js/ink-bs.js` | Dropdowns, tabs, modals, collapse, offcanvas, tooltips behind the same `data-bs-*` attributes and events (`window.bootstrap`) |
| `js/ink/chart.js` | The chart engine (`window.Chart`, `window.ChartZoom`) |

**Rules:**
- No hardcoded colours in HTML, CSS or JS. Use the ink tokens; old `--kb-*` names still resolve through the aliases.
- A team is `--team-a` or `--team-b`, never a faction ink. Faction inks (`--isdf`, `--scion`, `--hadean`) mark factions only.
- Charts read colours from the tokens at render time (`getThemeColors()`, `kbThemeColor()`), and recolour on a mode change.
- No inline `<style>` blocks in HTML.

### Type

Vendored in `vendor/fonts/`:
- **Big Shoulders Stencil** (`--f-stencil`): numerals and page titles
- **Big Shoulders** (`--f-poster`): headings, tab labels, names
- **Martian Mono** (`--f-mono`): data, tables, controls and body text, with `font-variant-numeric: tabular-nums` on numbers
- **Geist** (`--f-read`): long paragraphs in guides and docs only

### Charts

`js/ink/chart.js` draws every chart on the site. It implements the part of the Chart.js API the renderers were written against (line, bar, scatter, mixed, radar and doughnut charts; scales, legends, tooltips including external ones; wheel zoom, drag-box zoom, pan and pinch; `zoomScale` / `resetZoom` for linked charts; plugin hooks), so `js/charts.js`, `js/storyline.js`, `js/match-elo.js` and the page scripts call `new Chart(...)` as before. `node scripts/restyle_charts.mjs` drives the match page's charts in a browser and checks hover, zoom, pan, reset, legend toggles, linked lanes and touch.

### Checking the look

- `node scripts/restyle_check.mjs --label <name> [--only pages] [--diff <label>]` loads each page in both modes at 1440 and 390 px, opens every menu, tab, modal and collapse, records headings, controls, tables, canvases and errors under `_restyle/check/<label>/`, and with `--diff` lists what an earlier run had that this one lacks.
- `.cursor/plans/restyle_inventory/<page>.md` lists every feature of each page; `node scripts/restyle_tick.mjs --label <name> --only <pages>` ticks the lists against a run.

### Mode Switching

`theme.js` exposes `window.KBTheme` with `setMode()` and `toggleMode()`. The mode persists in `localStorage` `kb-mode` and in the `vsr_theme` cookie shared with upload.vsr.bz; `js/theme-boot.js` applies it before first paint.

HTML attributes: `<html data-theme="default" data-mode="dark">`.

### Tab Navigation

The match dashboard (`matches/index.html`) puts its content in Bootstrap nav-pills tabs, in this order:

- **For you** (only when the followed player is in the match), **Overview**, **Economy** (v4 matches with resource or build data), **Elo**, **Combat**, **Rivalries**, **Weapons & Accuracy**, **Movemint** (slug `positioning`), **Storyline** (v4 matches with both halves), **3D Replay**.

There is no All Matches tab set. Career leaderboards, highlights and commanders live on the Players hub (`/player/`, §14.7), and the faction and play-time charts on `/meta/`. `?match=all&tab=commanders` / `&tab=players` / `&tab=meta` still redirect there, and any other `?match=all` opens the `/matches/` gallery.

An F9bomber game we never recorded (`?match=f9-<row>`) opens in community mode. Every pill shows. Overview and Elo show what F9bomber logged and the VSR-C change, and every other pane shows a no-telemetry note.

Tabs render lazily. Overview renders on match load. Every other tab renders on first activation, from the Bootstrap `shown.bs.tab` event. `renderMatchData()` runs on every match switch and every filter change. It calls `destroyAllCharts()` and `resetTabState()`, re-registers the deferred tab renderers and the fullscreen chart renderers (`registerMatchCharts()`), then renders the active tab.

### Storyline Tab

The Storyline tab (`#tab-storyline`, the pill left of 3D Replay) tells the match as one story built from economy, builds, positioning, kill-feed and timeline data. [`js/storyline.js`](js/storyline.js) (`window.VTStoryline = { render, destroy }`) renders it from the pipeline's `storyline` block, present from `match.schema_version` 22 on matches that carry both v4 halves. Match-global.

Three cards, top to bottom:

1. **The Verdict**: six cells with team-colored names. Scrap income, Extractor war, Field control (average front line, em dash without positioning), Materiel lost (every combat hull, AI-owned included, unlike `thug_supply`'s human-only count; the tooltip says so), Structure investment, and Result (the tooltip explains `decided_by` with the same copy as `applyWinnerBadge`). A trophy marks the winning side of every cell except Structure investment.
2. **Match Timeline**: four Chart.js lanes on one x-axis. Momentum (net combat-ship value bars, pool-advantage line, beat flags, and the scrap-status band strips under it), Map control (smoothed front lines and base-intruder bars, which show rushes), War machine (fielded and lost cumulatives) and Combat intensity. The lanes share a crosshair and an x-only drag-zoom (vendored `chartjs-plugin-zoom`) with one Reset zoom button. The band strips re-clip to the zoom window. Gold vertical lines mark weight-5 beats on every lane.
3. **Key Moments**: the beats rail, with an icon per kind, team chips and detail lines. Kill-burst rows expand via a chevron, and recycler and factory kills are title-only. Hovering a row shows the beat on every lane. Clicking a row opens the 3D Replay at that moment through `window.vtOpenReplayAtTick(tick)`, which `app.js` exposes: it sets `pendingReplayTick`, clears the replay pane's rendered flag and shows the tab, so the iframe reboots with `?t=<sec>`. A same-second `result` beat sorts after the recycler or factory kill that decided the match.

Deep link: `?match=<id>&tab=storyline`. Without the block the pill is hidden and the deep link falls back to Overview, the same way Economy does. Copy changes need no pipeline rerun. All English lives in the `BEAT_COPY` / `DECIDED_BY_COPY` / `LANE_TITLES` tables in `js/storyline.js`, checked by `_investigation/check_story_templates.mjs`. Block schema: `docs/DATA_DICTIONARY.md` §5 `storyline`. Pipeline rules: `.cursor/rules/data-schema.mdc` "Storyline block".

History: the auto-generated **The Story** paragraph (the `facts` + `archetype` clause system) was removed from the tab. The pipeline still emits `facts` and `archetype`, and nothing renders them.

### Elo Tab (per-match VSR-T)

The Elo tab (`#tab-elo`, always shown, after Economy or after Overview when Economy is hidden) explains how this match moved VSR-T, with a VSR-C strip when the match has a commander duel. [`js/match-elo.js`](js/match-elo.js) (`window.VTMatchElo = { render, destroy, renderCommunity, ensureCommanderHistoryLoaded }`) joins `elo_history.json` (fetched on boot by `ensureEloLoaded()`) to `currentData.match.id` and reads the unfiltered `currentData.leaderboard` for team, commander and exclusion badges. It gets `elo_commander_history.json` through `VTBalonce.ensureCmdrHistoryLoaded()`, so the tab and the Outcome card share one 404-safe request.

Four cards, commander first:

1. **Commander ladder this match** (`#section-match-elo-vtsrc`): two VSR-C rows with signed change and `before → after`, a favorite or underdog sentence, the Balonce main-reason line (`VTBalonce.mainReasonHtml`, with the corpus record for that reason in the tooltip), and the joint model's `New model (in testing)` line while its test is running or has passed. Hidden when `elo_commander_history.json` has no `duels[]` row for the match. VSR-C economy is recorded, not scored, and stays off this card.
2. **Lobby rating moves**: a diverging bar per rated player, sorted by change and team-colored, with a verdict chip (Beat expectation, On par or Below expectation) in place of a number. Click a row to select it. The default selection is the biggest gainer (`rated[0]`), not the largest absolute change. A single-player filter preselects that player instead. Rows without a delta (Campod, Partial, Idle) sit in a muted "Not rated this match" group. A Benched badge marks a terminal-bench row.
3. **Selected player**: the verdict chip and the band chip (old band → new band when it changed), a played-vs-expected sentence ("Played better than this lobby expected") with an (i) tooltip, a helped or hurt sentence from `MATCH_ELO_COPY`, a commander-cushion note when `axis_contributions_meta` is present, and one bar per scored axis read as `Above lobby` / `Average` / `Below lobby`. Since v2.14 that is one axis, `enemy_damage_share`. Snipes and T-key usage are display stats, never rating causes.
4. **Over / under vs expectation**: a Chart.js scatter of the rated lobby (x = expected, y = performance, dashed `y = x` for "played as expected"). Click a point to select it. The glass tooltip sits above the point (`vtAlign: 'above'`) so it does not cover the hit target.

A cancelled or drawn match with a `shadow` block in `elo_history.json` shows a preview built from `shadow.deltas` (`would_delta`). The commander card shows had-they-won and had-they-lost branches, and the copy says VSR-T and VSR-C did not change. Any other `match_excluded` reason (`low_player_count`, `short_side`, `no_winner`, a legacy `short_duration`) shows an empty card with the reason. A missing history shows "Rating data is not available", and a lobby with no rated row shows "Nobody in this lobby was rated." The 1v1 and 2v2 cards (`#section-match-elo-1v1` / `#section-match-elo-2v2`) stay hidden and their histories unfetched while `VTSRDisplay.SMALL_FORMAT_RATINGS_VISIBLE` is false.

Match-global. The player filter only preselects a row, and only when exactly one player is selected. No pipeline or schema bump.

Deep link: `?match=<id>&tab=elo`.

### Who this browser follows

A visitor can point this browser at one corpus player. The choice lives in `localStorage` key `vt.who.v1` (`status` `set` or `skipped`, `steam64` as a string, cached `name` / `slug` / `names`). It is not a sign-in. [`js/cursor-settings.js`](js/cursor-settings.js) assigns a `window.VTWho` stub (get, status, steam64, names, played, commanded) before `DOMContentLoaded`, then loads [`js/who.js`](js/who.js), which replaces the stub with the same methods and adds the picker, the gear row and the highlight stylesheet. Pages that personalize register a `vt-who-change` listener while they parse. `who.js` opens the picker by itself on a first visit, except in a frame or on a page whose `<html>` carries `data-vt-who-prompt="off"` (the join page, where visitors come from Discord to launch a game).

VSR-T on these surfaces is a band and a verdict. VSR-C keeps its number. `played(entry)` matches `matches.json` `players` (display names) against the cached name list, so a rename whose old nick is in neither the slug map nor an alias source stays unmarked. `commanded(entry)` compares `team_leaders['1'|'2'].s64` to the stored Steam64. The choice never enters the query string. `?who=` is unrelated: it only rides along on the legacy `?match=all&tab=players` redirect.

While a player is followed, `who.js` puts a pill right after `.navbar-brand` on every shell (`#vt-who-pill`: person icon and name, linking to the profile). The pill turns green (`data-vt-online="ingame|lobby"`) while live presence sees that player in a VSR lobby.

The home page swaps the two rising cards for a thug card and a command card, with a You | Climbers toggle (Climbers is stored in `sessionStorage` `vt.who.homeView`). Each card puts the followed player's block (`.vt-home-you`: name, chip, last-10 magnitude bars) between one ladder neighbor above and one below (`.vt-home-near`: name and flat last-10 pills). Thug neighbors follow the ELO page's default VSR-T ladder order, `VTSRDisplay.ladderCompare` (sticky band, then the white pin, then name). Commander neighbors follow VSR-C descending. Both use `leaderboard_eligible` rows only, so a player who is not ranked gets no neighbors. The match gallery cards and the home page's latest matches mark You played / You commanded.

#### Live presence

[`js/presence.js`](js/presence.js) (`window.VTPresence`) knows who is in a VSR lobby right now. `cursor-settings.js` loads it after `who.js` on every unframed page. A player is online when their 17-digit Steam64 is in a live session whose host (`players[0]`) is in `data/known-hosts.json`, the same rule as the home Online now card. Each id keeps its best session state (`InGame` beats `PreGame`).

- **Snapshots.** `BZ2API.fetchSessions()` dispatches `vt-live-sessions` (`{sessions, at}`) after every successful fetch and keeps the last one on `window.__vtLiveSnapshot`. Pages that already poll (home, Game Watch, Tools, matches) feed presence with no extra request.
- **Own polling.** Presence fetches only when no snapshot is newer than 55 s, in this tab or another. Each poll is one attempt (`fetchSessions({ presence: true, quiet: true })`, no public CORS proxy chain), and `bz2api.js` is lazy-loaded when the page has none. It polls on `player/` and `elo/` always, elsewhere only while a player is followed, and never on a page that sets `window.__vtPresenceFed` (home, whose Online now poller feeds it). The cadence is 60 s plus up to 5 s of jitter, paused while the tab is hidden. Errors back off by doubling, capped at 120 s.
- **Cache.** `localStorage` `vt.presence.v1` holds `{at, ids: {steam64: state}}` and is shared across tabs (`storage` event). A snapshot older than 3 minutes counts as unknown and clears every green state.
- **API.** `has(steam64)`, `state(steam64)`, `ids()`, `at()`. It dispatches `vt-presence-change` (`{at, ids}`) when the online set changes.
- **Row highlights.** These apply only on home, `player/` and `elo/` (`html[data-vt-presence-rows]`), so past-match tables elsewhere never turn green. A generated `<style id="vt-presence-style">` tints leaf table rows (`tr[data-steam64]`, `tr[data-vtsr-steam64]`, `tr:has(a[data-steam64])`) and puts a green edge on their first cell. It skips rows with a colspan cell or a nested table (expanded detail panels, group headers). It also outlines player cards, compare cards and highlight tiles, tints the home `.vt-home-rise` / `.vt-home-near` rows, and puts a green dot before inline `a[data-steam64]` name links. The followed player's own block on the home VSR-C and VSR-T cards (`.vt-home-you`) takes no tint, because its last-10 bars are already green and red and the navbar pill shows the live state. Green out-ranks the follow wash. Live-session rows (`.gw-prow`) are left alone because everyone in them is live.
- **Profile chip.** A profile of an online player shows an `In game` / `In lobby` chip in its title strip (`syncLiveChip()` in `js/player.js`).

A new surface opts in by stamping `data-steam64` on its row or name link. The match page shows a For you pill ([`js/match-you.js`](js/match-you.js)) only when the unfiltered leaderboard contains that Steam64, a camera pod included. For you reads `currentData` and ignores the player filter. `?tab=you` opens it when the pill is visible, otherwise Overview stays up.

### Global Player Filter

The filter bar on the match info banner narrows one match's view to a team or a set of players. It runs entirely in the browser, in `js/app.js`.

**Scope.** `filterState` applies to the per-match view only. Career rollups on the Players hub, the Meta page and the ELO page come from `VTAggregate.build()` over `match_contributions.json` ([`js/all-matches-aggregator.js`](js/all-matches-aggregator.js)) and never see `filterState`. The Players hub's filter bar (§14.7) is a separate, URL-carried scope that re-aggregates with `opts.rowFilter` and does not interact with `filterState` or the match picker.

**Picker filter (separate axis).** The match picker (`pickerState`) decides which match cards show. `mountPickerIn()` places the same nodes inline on the `/matches/` gallery or inside `#match-picker-modal` while a match is open. Facets: search, duration band, format, active player count, submitter, Has VOD, source (recordings or F9bomber games), faction (unordered Any vs Any, codes `i` / `f` / `e`), and full-roster Players with Match mode (`any of these` / `all of these`) and Role (`any` / `Commander` / `Thug`). The roster chip cloud starts collapsed. `applyPickerFilters()` sorts and hides cards, updates the "K of N matches" count and the filter badges, saves `pickerState` to sessionStorage `vt.picker.filters.v2` (a v1 entry is migrated once on first read), and writes the picker URL keys. It never re-aggregates anything and never combines with `filterState`.

**Canonical filter contract.** `.cursor/rules/filter-contract.mdc` holds the full contract and the six-question checklist every new pipeline output field must pass. That rule is the source of truth, and what follows is its readable companion.

The filter bar has three modes:

- **All Players** (default): no filtering.
- **Team**: Team 1 or Team 2. Every visual scopes to that team's players.
- **Player**: one or more players from a checkbox dropdown. When exactly one player is selected, a profile card replaces the team panels, and the Outcome card's Balonce read stays.

`getFilteredData(data, filter)` derives the filtered object from the loaded JSON. It narrows `leaderboard`, `rivalry_matrix`, `top_rivalries`, `kills` (`feed`, `kill_rivalry_matrix`, `leaderboard`), `timeline.by_player`, `asset_damage`, `faction_totals`, the `feed` and `by_player` of `pickups`, `powerup_destructions` and `snipes`, and `deployable_destructions.by_player`. A player token may be a display name or a Steam64, because the profile match log links by Steam64.

`weapon_meta` is recomputed by summing `leaderboard[].weapon_breakdown` (dealt, shots, hits) over the filtered players and recalculating accuracy. The pipeline's `weapon_meta` array serves only the unfiltered All Players view. `kills.by_vehicle` always passes through unchanged.

**Match-global identity and outcome blocks.** `match.team_leaders`, `match.team_factions` and `match.winner` pass through unchanged, and renderers read them from `currentData.match`, never from the filtered view. The pipeline resolves the winner from the full kill feed, so a filter that hides the loser's recycler or factory kill cannot change it ([§10](docs/DATA_DICTIONARY.md#10-match-winner-resolution)). Matches before `match.schema_version` 3 have no `team_factions` or `winner`, and the UI hides the badge. `kills.feed[].killer_team` and `kills.feed[].victim_team` (raw slot ints 1-10 or 0) narrow with the rest of `kills.feed`.

**Positioning block (including `activity_score` and `target_lock_pct`).** The `positioning` block passes through `getFilteredData` unchanged, and `renderPositioningTab` narrows `positioning.players` at render time. Spatial renderers (combined heatmap, spawn markers) keep the full match while per-player charts scope to the focused player.

- `positioning.players[].metrics.activity_score` is match-relative (p95-normalized across the full match roster). Its career aggregate `career_stats[].mean_movement_score` is an average of relatives, labeled as an approximation.
- `positioning.players[].metrics.target_lock_pct` is absolute (the fraction of 1 Hz samples with a target lock active) and comparable across matches. Its career aggregate `career_stats[].mean_target_lock_pct` is a valid direct average and drives the Career Radar's 8th T-Key Usage axis on the Players hub. The flags `positioning.has_target_lock_data`, `match.has_target_lock_data` and `career_stats[].matches_with_target_lock_data` tell "no data" (an older match, or nobody ever used target mode) apart from "0% lock" in tooltips.

All renderers and the timeline toggle read the filtered object from `currentFilteredData`, not `currentData`. `renderMatchData(data)` is the shared render function behind both `loadMatch()` and `applyFilter()`.

The **Persist across matches** checkbox (`#filter-persist-toggle`, `localStorage` `vt-filter-persist`) keeps the filter across match switches. A player filter is reconciled with the new match's roster: players not in it are dropped, and an empty list falls back to All Players.

### URL Parameters

Match, filter, tab and picker state can all be shared as query parameters on `/matches/`.

**Live Sync** (Settings gear, `bi-broadcast`, `#live-sync-toggle`) gates URL writes for match, tab and filter. It is on by default. `localStorage` `vt-url-sync` turns it off only when it holds `'false'`. The one-time `vt-url-sync-default-on-v1` flag switched every existing visitor on once, an old stored `'false'` included, and a later toggle-off sticks. With Live Sync off, `syncUrl()` does nothing, so Back leaves the page.

**History entries.** The first load and `setLiveSync(true)` replace the entry you landed on. After that, a match, tab or filter change pushes an entry (`pushState`), so Back and Forward walk those views. `popstate` applies the URL with writes suppressed. Picker keys always write through `syncPickerUrl()`, Live Sync off included: a chip pushes, the first committed search pushes, and later commits while that field stays focused replace. Replay fullscreen pushes a same-URL entry, and Back on it only exits fullscreen.

**Share** (Settings gear, `bi-link-45deg`, `#share-url-btn`) calls `copyShareUrl()`, which copies `buildShareUrl()` whatever the toggle says: the match, the filter, a non-default tab and every non-default picker key. It uses `navigator.clipboard.writeText` in a secure context and a hidden textarea with `document.execCommand('copy')` otherwise (`file://`, plain `http://`). The icon flips to a check or a warning for 1.5 s.

The gallery never writes `?match=`. Boot replaces a leftover `?match=all` with the gallery URL and keeps the picker keys.

| Param | Values | Notes |
|---|---|---|
| `match` | match ID (e.g. `2026-04-16T01-27-48`), `f9-<row>`, `latest`, or legacy `all` | Omitted: the gallery. `latest`: the newest non-void recording, and Live Sync then rewrites the URL to its id. `f9-<row>`: an F9bomber game we never recorded (from `data/processed/f9_games.json`), opened in community mode. When a recording has superseded it (`matched` map), the URL is rewritten to that recording's id. `all`: the gallery, picker keys kept. A root `index.html` URL carrying `match`, `tab`, `filter`, `team`, `players` or `t` is forwarded to `/matches/` with the same query. |
| `filter` | `all` \| `team` \| `player` | Omitted or `all` means no filter |
| `team` | `1` \| `2` | Only with `filter=team` |
| `players` | comma-separated canonical names or Steam64 IDs | Only with `filter=player`. Tokens resolve case-insensitively |
| `tab` | a slug below | Omitted on the default Overview tab |
| `t` | raw tick (uint32) | One-shot Replay seek from the Raw Data Browser's events-table row click. Forces `tab=replay` when no `tab` is given. Read once on initial load: `js/app.js` converts the tick to seconds and boots the 3D replay iframe at `?t=<sec>`. |

**Valid tab slugs:** `you`, `overview`, `economy`, `elo`, `combat`, `rivalries`, `weapons`, `positioning`, `storyline`, `replay`. `MATCH_TAB_SLUGS` at the top of `js/app.js` maps them to buttons. A slug whose pill is hidden (`economy` on a pre-v4 match, `you` without a followed player in the match) falls back to Overview. On `?match=all`, `commanders`, `players` and `meta` redirect to `player/?tab=commanders`, `player/?tab=trends` and `meta/` (`LEGACY_ALL_TAB_REDIRECTS`), and any other tab opens the gallery.

**Picker keys.** Each is omitted at its default and written as CSV where it is a multi-select. `roster` is the picker's full-roster filter, separate from the per-match `players`.

| Param | Values | Notes |
|---|---|---|
| `q` | text | Search, lowercased on read |
| `dur` | `short` \| `medium` \| `long` | Under 10 min, 10-20 min, 20 min and over |
| `cnt` | ints | Active player counts, checked against the facet list |
| `fmt` | `1v1`, `2v2`, `team`, `other` | Format (manifest `match_format`) |
| `sub` | submitters | Checked against the facet list |
| `roster` | names | Full-roster Players, matched case-insensitively |
| `mode` | `all` | Match mode `all of these` (default `any`) |
| `role` | `commander` \| `thug` | Default `any` |
| `sort` | `date-asc`, `duration-desc`, `duration-asc`, `players-desc`, `players-asc`, `name-asc` | Default `date-desc` |
| `vod` | `yes` \| `no` | Has VOD (default `any`) |
| `fac`, `vs` | `i` \| `f` \| `e` | Faction pair, unordered. `vs` only when `fac` is set |
| `src` | `recorded` \| `f9` | Source. Omitted means both |

The picker keys are optional fields of `vt.picker.filters.v2`, so adding one needed no storage-key bump. The next picker write deletes a retired `?outcome=`.

The 3D replay's transport state (play position, speed, camera) is not URL-synced, apart from the one-shot `?t=` seek.

#### Player Identifier Resolution

The pipeline applies `data/steamid_to_name.txt` before writing JSON, so `leaderboard[].name` is already canonical. The browser does not load `steamid_to_name.txt`.

- **Write:** `syncUrl()` always emits `leaderboard[].name`, which is readable and canonical.
- **Read:** `resolvePlayerTokens()` matches each `players=` token against the current match's leaderboard:
  1. Tokens matching `/^\d{16,}$/` match `leaderboard[].steam64` (for players not in `steamid_to_name.txt`)
  2. Otherwise, a case-insensitive match against `leaderboard[].name`
  3. Unresolved tokens are dropped silently
- Mixed tokens are allowed: `?players=VTrider,76561198025561228`

#### Load Flow

`parseUrlState()` reads every param once, and `runInitialBoot()` branches:

- `match=all` with `tab=commanders|players|meta` -> `redirectLegacyAllTab()` (on `tab=players`, a `who` param rides along)
- `match=all` otherwise -> the gallery (`showGallery()`), picker keys kept
- `match=latest` -> `loadMatch()` of the newest non-void match
- `match=f9-<row>` -> the community game, its superseding recording, or the not-found panel
- `match=<valid ID>` -> `loadMatch(file, urlState)`
- `match=<unknown ID>` -> `showMatchNotFound(badId)`, an error panel with a match dropdown built from the manifest. Picking from it loads normally.
- No `match` param, but `tab` / `filter` / `team` / `players` -> the newest non-void match with that URL state
- Anything else -> the gallery. The site root (`index.html`) is the home dashboard, not this shell.

Inside the loader, `hydrateFilterFromUrl()` applies the URL's filter state. On initial load the URL wins over the persist preference, because the URL is explicit intent. The `vt-filter-persist` checkbox keeps its value and governs later in-session match switches.

#### Two Independent Preferences

`vt-url-sync` and `vt-filter-persist` are separate preferences with no interaction:

- **`vt-url-sync`** (Live Sync toggle, Settings gear): whether state changes write to the browser URL. On by default.
- **`vt-filter-persist`** (Persist across matches checkbox, filter bar): whether the filter carries across in-session match switches. Off by default.

#### Live Sync Gate Bypasses

Four paths write the URL even with Live Sync off. Picker keys always write as well (see History entries above).

1. **`setLiveSync(true)`**: turning Live Sync on mid-session writes the current state at once so the URL catches up. Turning it off leaves the URL alone, so a refresh still keeps state and Share still works.
2. **Match-not-found recovery**: picking a valid match from the error panel after `?match=<bogus-id>` first clears the stale URL with `history.replaceState(null, '', pathname)`.
3. **`?match=all` cleanup**: boot and Back drop `match`, `tab` and `t` from a leftover `?match=all` (`dropAggregateParams()`).
4. **Superseded F9bomber link**: `?match=f9-<row>` is rewritten to the recording that replaced it.

#### Edge Cases

| Input | Behavior |
|---|---|
| Bare `/matches/` visit | The gallery. Live Sync does not add `?match=`. |
| `?match=latest`, Live Sync on | Opens the newest non-void match and `replaceState`s `?match=<id>` onto that entry |
| Root `/?match=<id>` (or `?tab=` / `?filter=` / `?t=`) | `location.replace` to `/matches/` with the same query, before the home page paints |
| Shared URL opened, Live Sync off | Applied on load, URL kept verbatim (even if some players do not resolve) |
| Shared URL opened, Live Sync on | Applied, then rewritten cleanly by `syncUrl()` at the end of the load |
| `?match=all&tab=weapons` | Gallery. `match` and `tab` are dropped, picker keys stay |
| `?match=all&filter=team` | Gallery. `filter` is a per-match param, and a match opened from a gallery card does not read it |
| `?filter=team` missing `team=` | Falls back to `all` |
| `?filter=player` with empty or unresolved players | Falls back to `all` |
| Some `players=` tokens unresolved, some valid | Valid ones kept. If the list empties, falls back to `all` |
| `?tab=bogus` | Falls back to Overview via the `slugMap[slug]` guard in `activateTabFromSlug()` |
| Insecure context (`file://`, plain `http://`) | Share uses the textarea + `execCommand` fallback |
| Share clicked on the gallery | `buildShareUrl()` returns the pathname plus any picker keys |

### CSS Load Order (required)

The site sheets load in this order, and page sheets come after them. The match dashboard (`matches/index.html`):

```html
<link rel="stylesheet" href="css/ink-bs.css">          <!-- Grid, utilities, component classes -->
<link rel="stylesheet" href="vendor/bootstrap-icons/bootstrap-icons.min.css">
<script src="js/theme-boot.js"></script>               <!-- Saved mode, before first paint -->
<link rel="stylesheet" href="css/theme-system.css">
<link rel="stylesheet" href="css/main.css">            <!-- Component styles -->
<link rel="stylesheet" href="css/layout.css">          <!-- Layout/responsive -->
<link rel="stylesheet" href="css/vtstats-theme.css">   <!-- Component layout from before the restyle -->
<link rel="stylesheet" href="css/ink.css">             <!-- Tokens, fonts, kit -->
<link rel="stylesheet" href="css/ink-alias.css">       <!-- --kb-* aliases, flat-ink overrides -->
<link rel="stylesheet" href="css/ink-site.css">        <!-- Shared plates, tabs, team inks -->
<link rel="stylesheet" href="css/replay-quality.css">  <!-- Page sheets from here on -->
<link rel="stylesheet" href="css/gw.css">
<link rel="stylesheet" href="css/matches.css">
<link rel="stylesheet" href="vendor/katex/katex.min.css">
```

### JS Load Order

The match dashboard (`matches/index.html`) loads KaTeX with `defer` in `<head>`, then at the end of `<body>`:

```html
<script src="js/ink-bs.js"></script>                 <!-- Dropdowns, tabs, modals (window.bootstrap) -->
<script src="js/ink/chart.js"></script>              <!-- Chart engine, zoom and pan built in -->
<script src="js/theme.js"></script>                  <!-- Mode switch and colour helpers -->
<script src="js/world-clocks.js"></script>
<script src="js/vtstats-fx.js"></script>             <!-- Counters and entrance stagger -->
<script src="js/charts.js"></script>                 <!-- Chart renderers + shared chart globals -->
<script src="js/charts-radar.js"></script>
<script src="js/video-links.js"></script>            <!-- window.VTVideoLinks -->
<script src="js/storyline.js"></script>              <!-- window.VTStoryline (needs charts.js) -->
<script src="js/vtsr-display.js"></script>           <!-- window.VTSRDisplay -->
<script src="js/match-elo.js"></script>              <!-- window.VTMatchElo (needs charts.js) -->
<script src="js/match-you.js"></script>              <!-- window.VTMatchYou -->
<script src="js/balonce-meter.js"></script>          <!-- window.VTBalonce -->
<script src="js/community-match.js"></script>        <!-- window.VTCommunityMatch -->
<script src="js/positioning-charts.js"></script>     <!-- Movemint tab renderers -->
<script src="js/highlights-render.js"></script>      <!-- window.VTHighlights -->
<script src="js/bz2api.js"></script>                 <!-- window.BZ2API -->
<script src="js/live-session-card.js"></script>      <!-- Before active-game-indicator.js -->
<script src="js/active-game-indicator.js"></script>
<script src="js/cursor-settings.js"></script>        <!-- Settings gear; injects who.js + presence.js -->
<script type="module" src="js/replay-quality.js?v=rqsite2"></script>
<script src="js/vtsr-explainers.js"></script>        <!-- window.VTSRExplain, read by app.js -->
<script src="js/app.js"></script>                    <!-- Main application -->
```

An inline `error` listener right before `app.js` shows an `app.js` failure on the loading screen. `js/all-matches-aggregator.js` is not loaded here.

---

## 7. Chart Architecture

Charts are drawn by the site's own engine, `js/ink/chart.js`, which the renderers call through the Chart.js-shaped API they were written against (`new Chart(ctx, config)`). Renderers read the ink tokens at draw time, and a mode change recolours live charts.

1. **Token colours**: `getThemeColors()` in `js/charts.js` reads the colour variables via `getComputedStyle()` at render time. `team1` and `team2` come from `--team-a` (violet) and `--team-b` (teal); a team is never drawn in a faction ink.
2. **Destroy on switch**: call `destroyAllCharts()` before rendering new match data. Filter and theme changes use the same destroy and re-render cycle.
3. **Player palette**: `getPlayerColor(index)` cycles eight inks (`SERIES_INKS`: violet, teal, amber, green, purple, mint, ink, dim), and `buildPlayerColorMap(names)` keeps one color per player within a match.
4. **Chart types used**: line (stacked area for the Combat Timeline, Economy lanes, Meta trends), bar (horizontal for weapon meta and weapon accuracy, stacked for player weapons, vehicle kills), doughnut (rivalry cards, player profile dealt/received), radar (`js/charts-radar.js`) and scatter (the Elo tab's P-vs-E plot). `chartjs-plugin-zoom` adds drag zoom where a chart opts in. The Replay tab is the 3D iframe, not a Chart.js chart.
5. **Partial data handling**: renderers accept filtered data. With one player selected, the timeline draws a non-stacked line with point markers. An empty `weapon_meta` after filtering shows a placeholder message. Heatmaps take the full player names array for their axes while the matrix may hold one row (single-player mode).
6. **No glow**: lines and bars are flat. The old `vtShadow` plugin is gone.
7. **Tooltips**: `glassTooltipConfig` swaps the default tooltip for `glassTooltipHandler`, an HTML panel (`.vt-chart-tooltip`): a flat plate with an ink border. The names are historical.
8. **Animation**: 450 ms (`chartMotionMs()`, 0 under `prefers-reduced-motion`) with `easeOutQuart` easing.
9. **Imperative canvas for spatial layouts**: the combined top-down heatmap and the per-player small multiples draw directly on a 2D canvas, because Chart.js does not express a fitted world-space viewport with intensity shared across cards. They live in `js/positioning-charts.js` and read the same `--kb-*` variables at draw time.

### Fullscreen Modal

A dashboard card's expand button (`data-expand="<section-id>"`) calls `expandSection()` in `js/app.js`, which fills `#fullscreen-modal` one of three ways: a renderer from `registerDomRenderer()` draws into the modal body itself once it is shown, a renderer from `registerChartRenderer()` redraws the chart on a fresh full-height `<canvas>`, and any other card gets a clone of its body with `id` attributes stripped and canvases removed. The modal's chart is destroyed on close.

---

## 8. Adding New Matches

Recorders who upload at `https://upload.vsr.bz/` need no manual step: the portal queues each file on an `inbox/*` branch, and the hourly `Process uploads` workflow runs the pipeline through `scripts/ci_uploads.py` with `--no-sync --no-prompt`. To add a session by hand:

1. Place the session file in `data/sessions/<username>/`:
   - Format: `.binpb.gz` (gzip-compressed protobuf)
   - Filename: timestamp-based (e.g. `2026-04-16-01-27-48.binpb.gz`)
   - The `<username>` folder identifies who submitted the session
2. Run `python scripts/process_stats.py` (from the repo root or from `scripts/`).
3. The pipeline finds every `.binpb.gz` across all user folders and writes `data/processed/`.
4. Refresh the browser.

Before processing, each run handles three things:

- **Sync** (default on): `git pull --ff-only` in the sibling `statsgate/` clone, then copy new `.binpb.gz` files into `data/sessions/`. The copy never deletes or overwrites. With no clone the step is skipped. A failed pull exits with code 2. `--no-sync` skips the sync, `--sync-only` syncs and exits.
- **Cache**: a match is reused when its cached JSON has the same submitter, file name, file size and `PIPELINE_VERSION`. `--force` reprocesses everything.
- **Prompts**: each proto v3+ match without a stored answer asks once for an outcome sign-off (`data/match_outcome_adjudications.json`). Automation must pass `--no-prompt` or the run waits on stdin.

### Adding New Event Types

1. Update `scripts/statsgate.proto`. If the change removes or reshapes fields the corpus uses, freeze the old schema first.
2. Recompile: `python -m grpc_tools.protoc --proto_path=scripts --python_out=scripts statsgate.proto`, then regenerate the browser descriptor with `npx -y -p protobufjs-cli pbjs -t json scripts/statsgate.proto > vendor/protobufjs/statsgate.proto.json` (through `cmd /c` on PowerShell).
3. Add processing logic in `process_stats.py` (the event loop in `process_match()`).
4. Add new fields to the output JSON and classify each under the filter contract.
5. Update `js/app.js` to render the new data, and `PROTO_TYPE_MAP` / `EVENT_ARMS_ALL` / `EVENT_ARM_LABELS` in `js/raw-browser.js`.
6. Run `scripts/verify_proto_decode.mjs` on one file per schema era.
7. Update this document and `.cursor/rules/data-schema.mdc`. The full playbook is `.cursor/rules/schema-migration.mdc`.

---

## 9. Dependencies

All browser dependencies are vendored under `vendor/`. No CDN usage, except the `elo/analysis/` critique page.

| Dependency | Version | Location |
|---|---|---|
| Bootstrap Icons | 1.11.2 | `vendor/bootstrap-icons/` |
| Big Shoulders + Big Shoulders Stencil | variable woff2 (OFL) | `vendor/fonts/BigShoulders-latin-VF.woff2`, `vendor/fonts/BigShouldersStencil-latin-VF.woff2` |
| Martian Mono | variable woff2 (OFL) | `vendor/fonts/MartianMono-latin-VF.woff2` |
| Geist Sans | 1.8.0 | `vendor/fonts/GeistVF.woff2` |
| Geist Mono | 1.8.0 | `vendor/fonts/GeistMonoVF.woff2` |
| KaTeX (+ `contrib/auto-render`, woff2 fonts) | 0.16.11 | `vendor/katex/` |
| marked (docs page) | 15.0.7 | `vendor/marked/marked.min.js` |
| protobufjs (light build) | 7.4.0 | `vendor/protobufjs/protobuf.min.js` + generated descriptor `vendor/protobufjs/statsgate.proto.json` and the frozen `statsgate_v1.proto.json` / `statsgate_v2.proto.json` |
| three.js + addons | r170 | `vendor/three/three.module.js`, `vendor/three/addons/` |
| anime.js (Wrapped) | 4.5.0 | `vendor/animejs/anime.esm.min.js` |
| html-to-image (Wrapped, Save card; MIT) | 1.11.13 | `vendor/html-to-image/html-to-image.js` (the package's `dist/` build, source-map line removed) |
| Big Shoulders Stencil, Big Shoulders, Martian Mono (Wrapped; Latin variable fonts, OFL) | — | `vendor/fonts/BigShouldersStencil-latin-VF.woff2`, `BigShoulders-latin-VF.woff2`, `MartianMono-latin-VF.woff2` |
| drand quicknet client (Tools) | from drand-client 1.4.2 | `vendor/drand/drand-quicknet.js` |
| Python protobuf | >=4.25.0 | `scripts/requirements.txt` |
| psutil, Pillow, numpy | >=5.9.0, >=10.0.0, >=1.26 | `scripts/requirements.txt`. numpy serves `scripts/elo_joint.py`, and the pipeline skips that step without it. |
| grpcio-tools | (dev only) | For `protoc` compilation. Not in `requirements.txt`: install with `pip install grpcio-tools` |
| protobufjs-cli (dev only) | 1.1.3 | Regenerates the descriptor (command in §8) |
| Playwright (dev only) | — | Only for `scripts/build_wrapped_og.mjs`, the one-shot that draws a Wrapped year's link preview picture (§20). Not a pipeline dependency. |
| yt-dlp / opencv-python / easyocr / ffmpeg (**operator-only**) | — | **Not a pipeline dependency.** Needed only by the standalone `scripts/map_match_video.py` YouTube VOD mapper. `ffmpeg` may be on PATH or bundled via `pip install imageio-ffmpeg`. |

`vendor/three/addons/` holds `OrbitControls`, `CSM`, the `DDSLoader`, `GLTFLoader` and `LDrawLoader` loaders, `LDrawConditionalLineMaterial`, `SimplexNoise`, `BufferGeometryUtils`, and the `postprocessing/` passes and `shaders/` behind the Models viewer's Ultra mode. `_map-analysis/render/vendor/three/` (the 3D replay) and `portal/static/vendor/` (the upload portal) carry their own copies.

### 9.1 Data hosting (`data.vsr.bz`)

`data/` is mirrored to a Cloudflare R2 bucket (`vsr-data`) served at `https://data.vsr.bz/`. This is data hosting, not a dependency CDN: the files are the repo's own `data/` tree, git stays the source of truth, and the vendoring rule above still holds for code.

**One data root.** Every browser URL into `data/` goes through one helper:

- classic scripts: `vsrData('processed/matches.json')` or `window.VSR_DATA_ROOT`, from `js/data-root.js`, which every page loads before `js/theme.js` (the player and map templates too);
- ES modules: `dataUrl('models/index.json')` or `DATA_ROOT` from `js/data-root.mjs`.

The root is `https://data.vsr.bz/` on `vsr.bz` and `www.vsr.bz` (`LIVE_ON` in both files), and the checkout's own `data/` everywhere else. Pages does not carry `data/` at all (`pages.yml`), so a push that changes only data never deploys Pages. Social preview images (`og:image`, `twitter:image`, from `DATA_URL` in the page generators) and the ELO paper's source links point at data.vsr.bz directly. To try a local checkout against R2, add `?data=live` (one page load) or set localStorage `vt.dataRoot` to `live` (or to any root URL; remove the key to go back). `?data=local` forces the checkout.

Paths stored in JSON stay relative to `data/` and are joined with the root. `minimap_png_rel` (`../../../data/maps/<stem>.png`) is rewritten onto the root in `_map-analysis/render/js/loader.js`. Session files are not mirrored: the Raw browser reads them from `raw.githubusercontent.com` on the live site.

`scripts/check_data_urls.py` fails on any string that starts a data path by itself (`'data/…'`, `"../data/…"`, `` `${prefix}data/…` ``) in `js/`, the render viewer or the page HTML. `pages.yml` runs it before every deploy. A line that must keep a literal path ends with `// data-url-ok`.

**Cross-origin rules.** The bucket's CORS policy allows `GET` and `HEAD` from `https://vsr.bz`, `https://www.vsr.bz`, `http://localhost:8765` and `http://127.0.0.1:8765`. An image that is read back into a canvas needs `img.crossOrigin = 'anonymous'` (see the models viewer's cutout sample). `<a download>` is ignored across origins, so downloads fetch into a blob first (Raw browser).

**Sync.** `.github/workflows/data-sync.yml`:

- on a push to `main` that touches `data/` (not `data/sessions`), it diffs `before..after`, fetches only the changed blobs, `rclone copy`s them and deletes the removed ones, usually in well under a minute;
- `workflow_dispatch` and a weekly run do a full `rclone sync --checksum` (also the fallback when a push has no usable `before`);
- it needs the repo variable `R2_ACCOUNT_ID` and the secrets `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY`, and every job is skipped while the variable is empty.

**Caching.** Cloudflare cache rules on `data.vsr.bz`: 60 s for the aggregates that change with every publish (`processed/matches.json`, `processed/match_contributions.json`, `processed/elo_*`, `processed/player_slugs.json`, `processed/map_stats.json`, `processed/ship_names.json`, `map-registry.json`), one day for everything else. After every upload the sync purges the zone's cache (`CF_PURGE_TOKEN`, a token limited to Cache Purge on vsr.bz, plus the variable `CF_ZONE_ID`), so the edge serves new files at once; the 60 s browser TTL on the aggregates bounds how long a returning visitor keeps an old copy. Responses carry `Vary: Origin`, and Cloudflare keeps one cached copy per origin, so the CORS header always matches the page that asked.

**Rollback.** Revert the cutover commit: it sets `LIVE_ON = true` and takes `data/` out of `pages.yml` together, and both have to go back at once. That deploy is the full multi-GB site again, which Pages handles poorly. Fixing R2 or a sync is almost always quicker: run "Sync data to R2" by hand for a full `rclone sync --checksum`.

---

## 10. Map Assets & Overlays

`scripts/build_map_registry.py` fetches each map's top-down image during the pipeline run (iondriver's `gamelistassets` `getdata.php`, else the `Image` URL in `data/vsrmaplist.json`) and saves it as `data/maps/<map_file>.<ext>`, recorded as `image_path` in `data/map-registry.json`. Today the image is display only: the match-info hero thumbnail, the Map Info Modal and the match-picker cards show it, and no surface draws match data on top of it.

The builder also classifies each image's brightness as `luma_band` (`normal`, `dim` below 95, `dark` below 60 mean luminance). `lumaLiftClass()` (in `js/app.js` and `js/maps.js`) maps `dim` and `dark` to the `vt-map-img-lift-1` / `vt-map-img-lift-2` brightness filters on the dashboard and map-page images.

### Projection contract

The Positioning heatmaps project through `positioning.map_bounds`, not the image. The pipeline bins positions into `heatmap_grid_xz` over those bounds. `_computeSharedGridCrop()` in `js/positioning-charts.js` crops the grid to the visited cells and spawns (padded one cell, squared), then:

```
gx = (worldX - map_bounds.min.x) / (map_bounds.max.x - map_bounds.min.x) * gridSize
gz = (worldZ - map_bounds.min.z) / (map_bounds.max.z - map_bounds.min.z) * gridSize
px = (gx - crop.rx0) / cols * canvasW
py = (crop.cz1 + 1 - gz) / rows * canvasH
```

Axis convention: +X East, +Z North, image top = north. `py` is inverted so world +Z renders up on screen.

`getMapMeta(match)` in `js/app.js` still computes an image projection, `imageBounds` = `image_calibration.image_bounds_world` when set, else the xz slice of `match.terrain_bounds`, else `null`, and `window.VTMapRegistry` exposes it with an image cache (`getMapImage()`). Nothing reads either today.

### Calibration workflow

An image's world extents are not always `terrain_bounds` (some images show a border, some are cropped), so each per-map JSON at `data/maps/<mapFile>.json` can carry an optional override:

```json
{
  "image_calibration": {
    "image_bounds_world": {
      "min": { "x": -1200, "z": -1200 },
      "max": { "x":  1200, "z":  1200 }
    },
    "note": "image shows ~12% buffer around terrain; widen projection to compensate"
  }
}
```

When set, `image_bounds_world` is the authoritative image-to-world mapping. `build_per_map()` preserves it across reruns (it reads the existing value and writes it back) and backfills `null` where the key is missing. No map sets it (0 of 156 registry entries, 2026-11-28). `_map-analysis/scripts/prove_png_calibration.py` fits the transform from pool markers on five maps and prints a ready-to-paste block.

### Per-surface integration

| Surface | Renderer | Image use |
|-|-|-|
| Hero thumbnail | `js/app.js` `renderMapBannerFields()` | 70×70 `<img>` inside `#info-map-thumb-btn` with a `bi-zoom-in` corner overlay. Click opens the Map Info Modal. Hidden when there is no image. |
| Map Info Modal image | `js/app.js` `renderMapInfoModal()` | Full-size `<img id="map-info-modal-image">` from the same `registry.image_path`. The description (BOM-stripped, `<br>`-rendered) sits below it in the left column. |
| Match picker card | `js/app.js` `buildMatchPickerCardHtml()` | 96×96 `<img>` per card. Placeholder icon when the map is not in the registry. |
| Combined heatmap | `js/positioning-charts.js` `renderCombinedHeatmap()` | None. A `--kb-bg-subtle` backdrop with grid lines, then cells, team spawn markers and a compass rose. |
| Per-player heatmap grid | `js/positioning-charts.js` `renderPlayerHeatmap()` | None. Same backdrop, the player's cells in team color, their spawn and base radius. |

### Filter-contract classification

- `registry[key].image_path`, `registry[key].image_calibration`, `registry[key].canonical_*`: external reference data. Match-global.
- `match.terrain_bounds`: already classified, match-global.
- No per-player narrowing, no aggregation.

See `.cursor/rules/filter-contract.mdc` for the complete table.

History: the heatmaps and the old 2D Replay tab used to draw the image under the data (`_drawMapImageLayer()` at `globalAlpha` 0.45, tuned with an alignment page from `_investigation/build_alignment_page.py`, which is not in the current checkout). Spawn centroids then sat about 10% closer to the centre than the bases in the image on the first four terrain-bounds maps, a framing difference rather than a code bug, which calibration was meant to fix.

---

## 11. Raw Data Browser (`raw/index.html`)

The Raw Data Browser shows one match at every layer, from the recorded bytes to the processed JSON. It lives at `/raw/` with its own `css/raw-browser.css` and `js/raw-browser.js`, and shares no state with the match dashboard.

### Three tiers

| Tier | What | Where surfaced |
|---|---|---|
| **1. Raw binpb** | Gzipped protobuf wire format, exactly as produced by `statsgate` | Header card (sizes, decode time, download button). No tree view. |
| **2. Decoded JSON** | Faithful 1-to-1 JSON mirror of `scripts/statsgate.proto`. Every `StatEvent` in `event_stream` fully deserialized. Nothing summed or attributed. | View tab "Decoded JSON": the Events table (default) or a virtualized tree. |
| **3. Processed JSON** | The `data/processed/<match_id>.json` the dashboard reads | View tab "Processed JSON", a virtualized tree. |

A third view tab, Reconcile, checks tier 3 against tier 2. The header card downloads all three tiers. Tier 2 never exists on disk: the browser builds it from tier 1 on each load.

### Decode pipeline

1. Fetch `../data/sessions/<submitter>/<basename>.binpb.gz` (`buildBinpbUrl()`: the match id with `T` replaced by `-`). The file is served statically.
2. Gunzip via the native `DecompressionStream('gzip')` API (no vendored lib).
3. **Schema detection** in `fetchAndDecodeBinpb()`, in the same order as the pipeline's `load_session()`:
   - Decode with the current descriptor (`vendor/protobufjs/statsgate.proto.json`). protobufjs is strict about wire types, so a v1 file throws and is re-decoded with `vendor/protobufjs/statsgate_v1.proto.json`.
   - A `poolPlanted` arm stamps v5. A `buildEvent` arm or an `updateTick` with `team1Resources` / `team2Resources` stamps v4. This scan runs before the roster check so an empty-roster v4 file is not mistaken for v2.
   - Otherwise an empty `header.players` means v2: lazy-load the frozen `vendor/protobufjs/statsgate_v2.proto.json` and re-decode so the identity maps (reserved since v3) are readable.

   The result is stamped on `state.protoSchemaVersion` (`"v1"` to `"v5"`).
4. `ClientStatSession.toObject(msg, { longs: String, defaults: false, oneofs: true, bytes: String, enums: String })` produces a plain JS object.
   - `longs: String` is lossless only after `installSteam64Long()`. The light build has no Long library, so a bare uint64 becomes a JS number and rounds past 2^53. The shim rebuilds the decimal Steam64 the pipeline writes, then `protobuf.configure()` rebinds the reader. Without it, Reconcile cannot match a player.
   - `defaults: false` omits zero-valued scalars, matching the Edition 2023 implicit-presence wire format and the proto's `// undefined if not a player` comments.
   - `oneofs: true` adds an `eventType` discriminator naming the active `StatEvent` arm.

### URL schema

```
raw/?match=<id>
        &view=decoded|processed|reconcile
        &mode=tree|events        (only meaningful when view=decoded)
        &path=<json-pointer>     (tree only)
        &q=<search>              (tree and events; see "Search" + "JSONPath" below)
        &regex=1                 (Words vs Regex; omit for Words)
        &types=<csv>|none        (events mode only; arm names, or none for zero rows)
        &tick=<lo>-<hi>          (events mode only; inclusive tick range)
        &player=<steam64>        (events mode only; filter to rows involving this player)
```

- Absent `match` → match picker. Absent `view` → `decoded`. Absent `mode` → `events`, and `mode=tree` opens the tree. Defaults are never written.
- On `view` change, `path` and `q` reset (paths don't translate across tiers). Reconcile writes only `match` and `view`.
- `path` uses RFC 6901 JSON Pointer format (e.g. `/eventStream/5/damageDealt/amount`).
- `types` accepts any subset of the schema's event arms. Omit it for every arm. `types=none` shows zero rows.

### Domain-aware resolvers

Resolvers label values at render time and never mutate the decoded object.

- **Steam64 → nickname**: a 15-20 digit string (`/^\d{15,20}$/`) found in the roster, built from `header.s64ToNick` (v1, v2) or `header.players[]` (v3+).
- **ODF → pretty name**: a string that is a key in the processed JSON's top-level `odf_map`. See `odf_map` in `.cursor/rules/data-schema.mdc` for scope.

### Virtualization contract

Fixed 28px row height: `ROW_HEIGHT` in `js/raw-browser.js` must match `.vt-raw-tree-row` and `.vt-raw-events-row` in `css/raw-browser.css`. Rows are absolutely positioned, and only the visible rows plus `OVERSCAN` (6) on each side render.

A collapsed subtree is one summary row (`[ n items ]` / `{ n keys }`). On load the tree expands to depth 2 (`DEFAULT_EXPAND_DEPTH`) but skips containers with more than 200 children (`AUTO_EXPAND_MAX_CHILDREN`). An array over 2,000 items (`BULK_THRESHOLD`) expands without building child rows: the virtualizer projects them on demand.

### Search

One find bar serves the tree and the Events table. The default mode is **Words**: a case-insensitive AND of whitespace-separated tokens (`Gun Spire` matches that unit name, `sev spire` matches a row that has both). The **Regex** pill runs one JS `RegExp` with the `i` flag. Invalid patterns show `bad regex` and do not run. Hits jump on Enter / Shift+Enter / the arrows, not on every keystroke.

Haystacks include raw strings **and** resolved nicknames / ODF names (`resolveSteam64` / `resolveOdf`), so the name on screen is the name you can search. Tree walks run 8,000 nodes per frame (`SEARCH_WALK_CHUNK`), store at most 2,000 hits (`SEARCH_HIT_CAP`) and show a `Searching…` status, so a large object cannot freeze the tab. The `eventStream` row offers **Open in Events**.

### Entry surfaces

- **Match dashboard**: the **View Raw Data** button (`#info-raw-link` in `matches/index.html`) on the match-info banner. `renderBanner()` in `js/app.js` points it at `raw/?match=<id>`. Community-mode games, which have no recording, hide it.
- **Direct URL**: `raw/?match=<id>`. The page's Back to dashboard link returns to `matches/?match=<id>`.

### Schema-migration verify tool

`scripts/verify_proto_decode.mjs` decodes a real `*.binpb.gz` in Node with the browser's descriptor chain and prints the detected schema, a header summary and per-oneof event counts. Compare them with the Python pipeline's event count for the same file, on one file per schema era, after any change to `scripts/statsgate.proto`. One-off setup: `npm i --no-save protobufjs@7`.

### Events-mode view (`view=decoded&mode=events`)

The default view of `event_stream`: one virtualized row per event, columns `Tick · Time · Type · Shooter · Actor ODF · Victim · Victim ODF · Ordnance · Amount`. Time is seconds since the first event at `match.tick_rate`. `buildEventsModel()` extracts the hot columns once per match load, so filtering stays cheap.

Actor ODF is the acting ship's stem (`shooterOdf`, else `killerOdf`, else `pickerOdf`). Victim ODF is `victimOdf`. Ordnance stays the weapon, powerup, or built unit. Each ODF cell shows the resolved name plus a stem link to `../odf/?odf=<stem>`. BulletHit rows with no damage amount show `distance_to_target` in the Amount cell as meters. UpdateTick player ODFs and BuildEvent positions stay in the tree.

**Filters** (all URL-synced):

- **Find bar**: the same Words / Regex control as the tree. It filters the row haystack (type label, sub-type, both players, every ODF field raw and pretty, amount, hit distance). The card's row count is the result (`842 of 129,730`).
- **Event-type chips**: one per arm, with counts. Every chip can be turned off. Zero selected types renders 0 rows (`types=none`).
- **Tick range slider**: dual-handle, seconds labels from `match.tick_rate`.
- **Player cell click**: narrows to rows where that Steam64 is the shooter or victim, with a dismissable badge above the table.
- **Reset**: restores the type, tick and player filters. The find-bar query is independent.

**Pair outline** (v1 only): hovering a `DamageDealt` row outlines the adjacent `DamageReceived` row and vice versa, per the [adjacent-pair rule](.cursor/rules/data-schema.mdc). A one-pass `pairIdx: Int32Array` makes hover O(1). On v2 and later the unified `DamageDealt` carries both sides, so `pairIdx` stays `-1` and the outline is off.

**Schema-aware chips**: `currentEventArms()` returns the schema's subset of `EVENT_ARMS_ALL`. v2 and later omit `damageReceived`, `buildEvent` appears from v4, and `poolPlanted` / `magnetForce` from v5.

**Cross-link to Replay**: clicking a row opens `../index.html?match=<id>&tab=replay&t=<tick>`, which the home page forwards to `matches/` (see "Replay deep link").

### Search + JSONPath subset (tree mode)

A query starting with `$` is JSONPath, tree only (the Events table shows `tree only`), evaluated against the current tier's root. Explicit subset, **not** a full JSONPath spec:

```
path     = '$' segment*
segment  = ('.' name)
         | ('[' integer ']')
         | ('[' '*' ']')            # wildcard — all array elements / object keys
         | ('[?(' predicate ')]')   # filter expression
name     = identifier (letters / digits / _ / $)
predicate = @[.name | [n]]* OP (number | 'str' | "str" | true | false | null)
          | @[.name | [n]]*          # truthy test
OP       = == | != | < | <= | > | >=
```

Examples:

- `$.leaderboard[*].name`: every name in the leaderboard
- `$.leaderboard[?(@.kills >= 5)].name`: names of all players with 5+ kills
- `$.leaderboard[?(@.faction == 1)].personal.pvp_dealt`: PvP damage dealt by Team 1 players
- `$.eventStream[?(@.eventType == 'damageDealt')]`: every damageDealt event (decoded tier)

Unsupported on purpose: deep descent (`..`), unions (`[1,2,3]`), slices (`[1:3]`), function calls, multi-predicate boolean ops (`&&`/`||`). Syntax errors show "bad path" in the result count and tint the input danger-red.

### Reconciliation view (`view=reconcile`)

Checks that dashboard totals match a recount of the raw events. A red row is a real disagreement. The page shows a one-line result (`N checks, M mismatches`). Adding a new mapping is an explicit plan update, not a freeform feature.

Match-level rows always run (the build, economy and pool rows only when their block is present). Personal rows run for the player picked in the selector.

| Field | Rule |
|---|---|
| `match.snipe_count` | `count(unitSniped)` |
| `builds.feed.length` | `count(buildEvent)` |
| `economy.ticks.length` | Resource-bearing `updateTick` count through the pipeline's 1 Hz gate |
| `structures.pool_plant_count` | `count(poolPlanted with teamnum 1-10)` |
| `leaderboard[i].personal.dealt` | `Σ damageDealt.amount where shooter == s64 ∧ team > 0 ∧ amount > 0 ∧ amount ≤ 1e6` |
| `leaderboard[i].personal.received` | Same sum keyed on `victim == s64`, over `damageReceived` (v1) or `damageDealt` (v2+) |
| `leaderboard[i].personal.pvp_dealt` | The `dealt` rule where the victim is a player other than the shooter |
| `leaderboard[i].personal.self_dealt` | The `dealt` rule where the victim is the shooter |
| `leaderboard[i].personal.self_kills` | `count(unitDestroyed where killer == s64 ∧ victim == s64)` |
| Raw destructions | `count(unitDestroyed where killer == s64)`. Informational, not pass/fail. |
| Counted kills | `pvp_kills + pve_kills` vs `unitDestroyed` excluding self-kills and pilot victims (`user_m` in the victim ODF). Powerup and deployable exclusions need the ODF category DB, which this page does not load, so that gap vs dashboard kills remains. |

Personal sums add laid-mine credit from `match.mine_attribution.by_player`, because a mine's wire shooter is 0. Damage sums skip sentinel amounts above 1e6 like the pipeline (a badge shows the dropped total) and multiply by `match.event_calibration.damage_scale` so pre-2026-08-30 recordings, which wrote each damage event once per game world, still match.

Delta tolerance: `±0.1` for float fields (`RECONCILE_EPSILON`, rounding slop per `.cursor/rules/data-schema.mdc`), exact for integer fields. A row outside tolerance turns danger-red with the offset in the Δ column, which means a pipeline bug or a schema change the rules have not caught up to.

Unset scalars are absent after `toObject(defaults: false)`, so `(team > 0)` rejects an unset or zero team, matching the pipeline's `skip_shooter` gate. `computePersonalReceived(s64)` and `computePersonalPvpDealt(s64)` read the paired `damageReceived` rows on v1 and the `damageDealt` victim on later schemas. `computeSentinelSummary()` counts one record per sentinel `damageDealt` row on any schema.

### Proto schema tooltips

Field tooltips merge two files. `data/proto-docs.json` comes from `scripts/extract_proto_docs.py` (run by the pipeline), which parses the inline `//` comments in `scripts/statsgate.proto` into keys like `MessageName.fieldName` (camelCase) and `MessageName`. The hand-written `data/field-docs-manual.json` uses path keys such as `leaderboard.*.personal.dealt` and wins on a collision. Proto keys resolve in the Decoded tier only, manual keys in both. A documented field shows a `bi-info-circle` icon with a tooltip. Message-level comments (e.g. the `// Either shooter or victim must be a player...` block above `message BulletHit`) show on the events-table type tag.

Field-to-type resolution is a static map in `js/raw-browser.js` (`PROTO_TYPE_MAP`), because protobufjs reflection needs much more plumbing to walk nested oneofs. A new message needs an entry, a step listed in `.cursor/rules/schema-migration.mdc`.

### Replay deep link

`?t=<tick>` is a raw tick. `renderReplayTab()` divides it by `match.tick_rate` and appends `&t=<sec>` to the iframe URL (`_map-analysis/render/replay.html`). When `?t=` is present and `?tab=` is not, the dashboard opens the Replay tab so the seek is visible. The value is cleared after that first boot.

History: the Words / Regex pills replaced a Ctrl+Enter regex toggle.

---

## 12. ODF Browser (`odf/index.html`)

The ODF Browser is a read-only reference for the BZ2 Object Definition File (ODF) database, `data/odf.min.json`, the same file the pipeline uses to name weapons and units. `scripts/odf/build_odf_db.py` builds it in the game's lookup order: the VSR config mod, then its asset dependencies in INI order, then the base game, and the first copy of a file wins.

### Files

| File | Purpose |
|---|---|
| `odf/index.html` | Page shell: sidebar + content layout, the shared topnav (Shortcuts in the Settings gear), the page-local ODF count, VSR switch and Compare button, and the shortcuts modal. Asset paths use `../`. |
| `js/odf-compare.js` | `window.VTOdfCompare`: the compare model (row alignment, value normalization, views, pins, presets, `?compare=` resolution). It touches no DOM, so the gate `_investigation/check_odf_compare.mjs` loads it in Node. Loaded before `odf-browser.js`. |
| `js/odf-browser.js` | The single `ODFBrowser` class. Reads `../data/odf.min.json`, then `../data/odf-guide.json` once the browser is idle, and plays `../data/audio/<file>.wav`. The compare tray, builder modal and compare view are its Compare section. Exposes `window.browser` for inline `onclick` handlers. |
| `css/odf-browser.css` | Structural rules, the scoped `.vt-odf-*` classes, the 3-column property-card layout, and the `.vt-odf-cmp-*` compare matrix, phone reflow and builder modal. |
| `data/audio/*.wav` | Vendored clips for `.wav`-valued ODF properties, loaded on demand. The Weapons Lab shooting range and the Game Explorer play them too (`js/fx/odf-audio.js`). `scripts/build_fx_assets.py` and `scripts/build_explorer_hud_assets.py` add missing clips. |
| `data/audio/music/cdaudiotrack<N>.{ogg,mp3}` | The game's soundtrack, 11 tracks, each as the original OGG and an MP3 copy. Only the Wrapped page plays them, and only after the visitor turns Music on (§20.5). |

### Features

- **Sidebar**: compact `nav-pills` tabs, one per top-level category in `data/odf.min.json` (Vehicle, Weapon, Pilot, Building, Ordnance, Powerup, Explosion, Mine, Spawn, Misc, Config, Effect), a fuzzy search, and a scrollable `list-group`: named ODFs first by display name, then the rest by file name. The search row has Clear (`bi-x-lg`) and Reset (`bi-arrow-counterclockwise`) icons.
- **Detail view**: one card per ODF class block, laid out with CSS `column-count: 3` (2 below 1200px, 1 below 768px). A per-property fuzzy filter sits in the header. Group tabs (`All` + one per class) appear when an ODF declares several class blocks.
- **Renders tab**: appears left of All when `data/models/shots/<geometry stem>/hero.png` exists. It shows the seven committed angles with a lightbox, embeds `models/?model=<stem>&embed=1` on Load 3D render, and links to the Models browser.
- **Compare mode**: up to 5 ODFs of one category in a spec-sheet matrix. See [Compare](#compare).
- **Property docs**: once the browser is idle the page fetches `data/odf-guide.json` and indexes its `property` entries. Each documented property name, in the single view and in compare, gets a book link to `guide/?section=<id>#<anchor>` with the guide's description and default as its tooltip. When several guide sections document a name, the one whose id starts with the lowercased class name wins.
- **Audio preview**: a value ending in `.wav` gets an inline play button that streams from `../data/audio/`. One clip plays at a time. A missing file shows "Sound file not found." in `.vt-odf-text-danger`.
- **Popovers**: `subAttackClass` and `engageRange` (Vehicle category) carry context popovers. Every popover uses `customClass: 'vt-odf-popover'` so it takes the theme tokens, the same pattern as `js/raw-browser.js`.
- **Right-click menu** on a list item: "Open in new tab" and "Add to compare".
- **Keyboard shortcuts**: `↑/↓` cycle the ODF list, `←/→` cycle category tabs, `Ctrl+K` focuses search, `Esc` clears the search, `Esc Esc` within 750 ms resets the view, and `C` opens the compare builder. `Esc` inside the property filter clears only that filter. While comparing, the arrows are left to the page and `Esc` clears the compare filter. An open modal owns the keyboard. The Shortcuts modal opens from the Settings gear.
- **Phones and tablets**: below `lg` the list is capped at 45vh, and picking an item scrolls the detail into view.

### Compare

Up to 5 ODFs of the same top-level category (`VTOdfCompare.MAX_UNITS`), with properties as rows and units as columns.

- **Entry points.** The topnav Compare button (count badge, icon-only below 576px and from 768px to 1399px) and `C` open the builder. The detail header's Add to compare toggle and the list's right-click item add the current ODF to that category's tray. A vs parent button appears in the detail header when `inheritanceChain[0]` is an ODF of the same category. It opens `?compare=<child>,<parent>&missing=1`, which shows the values the child changed plus the properties it added or dropped. `?embed=1` hides all of these.
- **Tray.** `sessionStorage` `vt.odf.compare.v1` = `{ <Category>: { units: [stem], pins: [key] } }`. The badge and builder follow the category on screen. Switching category in the builder switches trays, so nothing is discarded. An empty tray is seeded with the ODF on screen. While comparing, the active category's tray is the compare.
- **Builder modal** (`#odfCompareModal`, built once, fullscreen below `md`). Step 1, Units: category pills with tray counts, five slots, a search ranked exact > prefix > substring > fuzzy with VSR-playset units first, a mirrored VSR switch, and a checkbox list with lazy thumbnails (`data/models/thumbnails/<geometry stem>.png`, category icon when missing). Step 2, Properties: category presets, the pinned list in table order (up / down / remove), and a searchable checklist grouped like the table. The Compare button needs at least 2 units.
- **Row alignment** (`buildModel`). Rows are keyed by section + property, case-insensitively, because the engine reads ODF keys without case and the database mixes `renderName` / `rendername`. A unit with both casings in one section keeps the second as its own row, so neither value is hidden. Within one section prefix, rows for the same property then merge when both sections are engine classes (leaf ends in `Class`) and no unit has a value in both. So hover, tracked and walker `velocForward` share a row, while a morph tank's `MorphTankClass.maxHealth` (its deployed value, beside `GameObjectClass.maxHealth`) stays separate. Component sections (`Render`, `Light`, `Smoke`, ...) are arbitrary labels and never merge. A merged row lives in its largest section's group, and the group header names the other sections.
- **Views.** `Pinned` (flat, in pin order, section caption on each row), `Diff` (the default) and `All`. Diff keeps a row when any two units that set the property disagree, and shows the whole row. Units are compared with each other, not with the baseline, so re-basing never changes which rows show. The Include missing switch (Diff only, off by default, on for vs parent) also counts a unit that lacks the property. It stays off because class-specific sections make it nearly All on mixed-archetype sets. Values compare unquoted, trimmed and case-folded, numbers as numbers, so `5.0f` equals `5`. Groups whose leaf does not end in `Class` start collapsed (unless every group is one) and render their rows only when expanded. The filter matches property, section and value text.
- **Pins.** A pin is a qualified key (`GameObjectClass.scrapCost`), a bare name (`velocForward`, every row with that property) or either with `*`, which never crosses a dot (`Ordnance.OrdnanceClass.damageValue(*)`). Presets (`VTOdfCompare.PRESETS`) store their own patterns, which keeps links short and survives unit swaps. Unpinning a row covered by a bare or wildcard pin replaces that pin with the rows it still covers. Pins live in the URL and the tray.
- **Cells.** A left accent marks rows that differ (`--kb-warning`) or are missing on some units (`--kb-text-info`). Column 1 is the baseline: the first `?compare=` stem (the builder's pick order, or the child for vs parent), or whichever unit the column menu's Set as baseline / Move left / Move right put there. In a row that differs, each other numeric cell shows its difference from the baseline (`+15 (+37.5%)`), and a cell holding the baseline's value is dimmed. Identical rows, rows the baseline lacks and non-numeric values get no delta. On merged rows the cell tooltip names the true section. `formatValue()` renders the cells, so ODF links, audio buttons and the Vehicle popovers work in place.
- **Delta colors.** `VTOdfCompare.POLARITY` lists the properties with a clear direction. Higher is better for health, ammo, movement speeds and turn rates, scan and weapon range, shot speed, salvo count, damage and damage radius. Lower is better for cost and build time, power cost, shot / salvo / lock / initial-shot delays, ammo cost, shot variance and the three signatures. A better delta is green (`--kb-success`), a worse one red (`--kb-danger`), and everything else (`setAltitude`, `scrapValue`, `mass`, `lifeSpan`, `engageRange`) neutral grey. The tooltip names the direction ("lower is better"), and a visually hidden "better" / "worse" carries it for screen readers. We draw no magnitude bars: from zero they made 3800 and 3600 look the same, and many ODF values have no meaningful zero.
- **Toolbar.** Units, Properties, Copy link, Copy as text (the visible rows as an aligned table in a code block for Discord, differing numbers with their baseline delta, e.g. `3500 (-300)`), and Exit (back to the first unit).
- **Layout.** The sidebar hides while comparing. The table scrolls in its own box with a sticky header row and property column. That column is a plain length (11.5rem, 14rem from 1200px), because table layout treats a `clamp()` that mixes `%` and `rem` as `auto`. Below 576px the table reflows into stacked property cards, each value labelled by its unit (`td::before { content: attr(data-unit) }`).
- **Gate.** `node _investigation/check_odf_compare.mjs` (gitignored) loads `js/odf-compare.js` against `data/odf.min.json` and checks the alignment cases above, normalization, pin and URL round-trips (`lightColor.r`, `Explosion.Explosion.*`, `can Snipe`), wildcard unpinning, that every preset pattern matches a VSR ODF of its category, and the 5-unit and same-category rules.

History: compare began as a 2-way view (old 2-way links still load). The Common view and the Hide identical switch were removed when Diff replaced both.

### URL routing

| Param | Effect |
|---|---|
| `?odf=<name>` | Open one ODF by basename (no `.odf` extension). Case-insensitive. |
| `?cat=<Category>` | Open that sidebar category. Written when the user switches tabs; omitted for Vehicle, the default. |
| `?compare=<a>,<b>[,...]` | Open a comparison of up to 5 ODFs. The first known stem's category wins. Unknown stems, other categories and anything past 5 are dropped with an inline "Left out" notice, and the URL is rewritten to what was kept. Fewer than 2 usable stems shows a danger alert. |
| `&props=<pin>,<pin>` | Pinned properties for the compare (qualified key, bare name or `*` pattern; see Pins). |
| `&view=pinned\|diff\|all` | Compare view. Omitted when it is the default: `pinned` when `props` is set, otherwise `diff`. Old `view=common` links open Diff. |
| `&missing=1` | Include missing: in Diff, a unit that lacks the property also counts as a difference. |
| `?vsr=1` | Turn on the VSR playset filter. Absent on a fresh visit, then remembered in `localStorage` `vt.odf.vsrOnly` once the user toggles it. |
| `?embed=1` | Hide the navbar, the sidebar and the compare controls. Build Trees and the ODF Guide embed the page this way. |

`window.history.pushState` records every selection, category switch and change to the compared unit set. Pin, view, Include missing and VSR changes use `replaceState`. Commas and parentheses stay readable in the query. The `popstate` handler re-renders through `handleODFState` / `openCompareFromUrl` with a restoring flag that turns pushes into replaces, so Back and Forward keep the forward history. A bad ODF name renders the `.vt-odf-alert-danger` "Could not find ODF" alert.

### VSR playset

The VSR only switch, right of the nav ODF count, limits the sidebar to ODFs a VSR match can build or mount. Default off. `buildVsrPlayset()` computes the set once from `data/odf.min.json`:

- **Seeds**: the recyclers `ibrecy_vsr`, `ebrecym_vsr` and `fbrecy_vsr`, plus the six on-foot pilots (`isuser`, `isuser_m`, `esuser`, `esuser_m`, `fsuser`, `fsuser_m`), which the recycler graph never names and VSR still uses as stock files.
- **Followed fields**: factory, constructor and armory `buildItem`s, `upgradeName`, hardpoint `weaponName`s, powerup `weaponName`, weapon `altName` / `ordName`, the composition refs in `scripts/odf/build_odf_db.py` (`xpl*`, `explosionName`, `payloadName`, `objectClass` and the rest of that table), and `lightName`s. A value is followed only when that stem exists in the database.
- **Not followed**: `inheritanceChain`, so a VSR child does not pull its stock parent back in (`gchainvsr_a` does not keep `gchain_a`). `weaponConfig` and the Explosion `class*` fanout are skipped for the same reason. Stock Minigun stays because `ivtank_vsr` mounts `gminigun_c` and the armory builds `apmini`.

A category with nothing in the set hides its tab. `?odf=` and `?compare=` still open a file outside the set, and the detail header says so. Reset clears the search and keeps the toggle (and `embed`). The nav count is the playset size while the switch is on and the full database while it is off.

### Performance

`odfIndex` (`Map<filename, { category, data }>`) is built once after `loadData()` resolves. `findODFCategory()`, `selectODFByName()` and the compare URL resolver use it for O(1) lookups instead of walking the per-category dicts.

### Theming

Every Bootstrap utility class and inline color from the original port is a scoped `.vt-odf-*` class, so the page takes the `--kb-*` palette. The mapping is section 3e of `.cursor/plans/archive/odf/port_odf_browser_5997731a.plan.md`. The sidebar `#categoryTabs` pills get a scoped `--bs-nav-pills-*` override. Info-colored text (ODF cross-links, the inheritance line, the compare's partial-row accent) uses `--kb-text-info`, not `--kb-info`, because some themes (Clean Slate) make `--kb-info` a dark fill that vanishes as text on a dark card.

The page adds four controls to the canonical bar: ODF count, VSR switch, Compare and View ODF Guide. From 768px to 1399px the count pill hides and the Guide and Compare buttons go icon-only so the bar fits. Below about 935px the canonical destination links alone still overflow the expanded bar, a limit of the shared nav.

### Cross-page integration

- **Topnav**: every production shell carries the ODF dropdown (ODF Browser, Build Trees, ODF Guide, Weapons).
- **Kill feed**: each killer / victim ODF chip in `renderKillFeed()` (`js/app.js`) links to `odf/index.html?odf=<basename>` in a new tab. The basename is `entry.killer_odf` (or `victim_odf`) lowercased, `.odf`-stripped and URL-encoded. The `.vt-odf-link` / `.vt-odf-link-fallback` styles live in `css/vtstats-theme.css`, not `css/odf-browser.css`, because the match dashboard does not load the ODF stylesheet.
- **Other `?odf=` links**: the Economy tab's Build Order Log, the Raw Data Browser, the Models loadout panel, the Weapons Lab, the Players hub ship pill and the Build Trees modal.

### VSR Faction Build Trees

`build/index.html` (`js/build-tree.js`, `css/build-tree.css`) walks `data/odf.min.json` from each VSR recycler through its constructor, factory and armory menus. The roots are the `FACTION_ROOTS` constant in `js/build-tree.js`, the one table to retarget for a non-VSR mod. Faction tabs colored by `--kb-faction-*` show one tree at a time (`?faction=hadean|scion`, ISDF writes no param), and a find box filters units. Clicking a unit opens a modal: its shot, role, key stats and weapon chips beside an iframe of `odf/?odf=<stem>&embed=1`, plus links to the full ODF page and the model. Corpus-wide, picker-unaware, not in the pipeline cache key.

### ODF Guide + the Console commands group

`odf/guide/index.html` (`js/odf-guide.js`, `css/odf-guide.css`) is a searchable reader over `data/odf-guide.json`, the vendored GenBlackDragon / Ultraken ODF Documentation Steam guide (BZCC 2.0.185). `scripts/build_odf_guide.py` is its only parser and reads `docs/reference/odf-properties-guide.md`. The sections stay the Steam guide's own chapters.

The reader is a generic engine: a book is `{groups[], sections[{id, title, group, blocks[]}], entries[]}` with block kinds `para`, `subhead`, `list`, `code`, `note` and `property`, plus `?section=` routing, a TOC filter and a search index. ODF names in the text open a modal that embeds `odf/?odf=<stem>&embed=1`. The boot `Promise.all` also loads a second, 404-safe book, `data/console-reference.json`, and `mergeConsoleBook` appends it as one more TOC group, Console commands:

- **Order**: `Using the console`, the 36 `ls` namespaces by theme (`sky sun fog dome stars sprites rain splat chrome terrain bump mesh vid` · `game mission script ai scrap control status view editor` · `network` · `options gameprefs keybind inputbind audio iface shell` · `console sys debug profile multilanguage iam`), then `Console output formats`.
- **Ids** start with `console-`, so they cannot collide with guide ids.
- **No ODF links**: the sections carry `linkify: false`, honoured by `linkify()`, so filename-shaped names such as `ivar1` never become links.
- **Evidence tiers**: every command and variable is a `property` block with a tier badge: `verified` (in-game), `engine` (text from the exe, `GamePrefs.ini` or editor panel labels), `usage` (shell `.cfg` `Cmd(...)` calls), `inferred` (from the name) or `unverified` (community knowledge). Nothing reads as fact without one.
- **Credit**: the credit aside switches to the console provenance while a console section is open.

The standalone `scripts/extract_console_reference.py` builds the book (read-only over the install, not pipeline-invoked, not in the pipeline cache key):

1. It parses the in-game `console.log` session dumps into the committed, scrubbed `data/reference/console-dump.json`. Example values are kept only for the engine and map namespaces in `EXAMPLE_NAMESPACES` and never for `VALUE_DENYLIST` leaves, so `options`, `gameprefs`, `inputbind`, `network`, `keybind` and `audio` carry names and value types only. The raw logs carry the Steam UID and machine details and are never committed.
2. It merges the `battlezone2.exe` dotted identifiers and output format strings, the `.cfg` `Cmd` / `UseVar` usage, the `GamePrefs.ini` comment blocks, the editor panel labels and the curated `scripts/console_reference_notes.json`.
3. It writes `data/console-reference.json` and the markdown twin `docs/reference/bzcc-console-reference.md`, whose provenance header records the exe version, SHA-256 and harvest dates.

Gate: `_investigation/check_console_reference.py`, registered in `_investigation/run_all_gates.py`. It checks coverage (every dump name in exactly one property), tiers, the six block kinds, `console-` ids that miss every guide id, the single group, `linkify: false`, the privacy allowlist and denylist, and markdown parity. The `sky.*` / `sun.*` / `terrain.*` entries are the ones the 3D atmosphere work depends on (§12.2).

### Known limitations

- Inline `onclick` handlers in generated HTML (audio buttons, ODF cross-links) depend on the global `window.browser`. Moving them to `addEventListener` is out of scope, so the global stays.
- No `aria-live` on sidebar search results, and no explicit `role` on ODF list buttons beyond Bootstrap's defaults.

### Weapons Lab (`weapons/index.html`)

The Weapons Lab is a client-side calculator, the fourth item of the ODF dropdown. It answers "what does weapon X do to target Y when fired from ship Z": per hit, burst DPS, time to kill, ammo per second, damage per ammo, regen-limited DPS, shots per tank, range, splash, pulses and charge levels. Each number carries a tier that says how directly it follows from the ODF. Corpus-wide and picker-unaware, and not in the pipeline cache key.

| File | Role |
|---|---|
| `weapons/index.html` | Shell (canonical topnav, ODF dropdown active), Shooting range / Damage matrix pills, the ship / weapon / target pick bar, one picker offcanvas (`#vt-wpn-drawer`) with Your ship / Weapon / Target tabs, the Numbers card |
| `js/weapons-calc.js` | Engine, `window.VTWeaponsCalc`. Pure, no DOM at load |
| `js/weapons.js` | Page controller: pickers, result card, matrix, URL state. Lazy-imports the range |
| `js/weapons-range.js` | Shooting range scene: ObjectViewer shooter, target prop, cameras, HUD (weapon pills, gauge, target card, readout), volume, reset |
| `css/game-hud.css` + `js/explorer/hud.js` | Shared with the Game Explorer: the `.vt-xp-*` gauge and weapon pill styles, `createStatusGauge()` and `applyGamePalette()` |
| `js/fx/weapon-profile.js` | Archetype classification. No DOM, no three.js |
| `js/fx/weapon-sim.js` | Per-archetype state machine. Weapon-switch mode shares the trigger between groups |
| `js/weapons-weave.js` | Weapon-switch schedule (`decide()`) and planned kill time (`planWeave()`). Pure, no DOM, no three.js |
| `js/fx/odf-fx.js` | `renderBase` / `simulateBase` interpreter |
| `js/fx/odf-audio.js` | Fire, lock, flight and impact sounds, master and lock-tone gain |
| `css/weapons.css` | `.vt-wpn-*` styles (`--kb-*` / `--vt-*` only) |
| `scripts/build_hud_assets.py` | Standalone. Lifts reticles and hardpoint icons from the local BZ2R install |
| `data/ui/reticles/*.png` + `index.json` | 100 reticle frames (65 stems), committed |
| `data/ui/hud/hp_<cat>.png` | The 8 in-game weapon-slot icons, committed |
| `_investigation/check_weapons_calc.mjs` | Gitignored gate: `node _investigation/check_weapons_calc.mjs` |
| `_investigation/check_weapon_weave.mjs` | Gitignored gate for the weapon switch: `node _investigation/check_weapon_weave.mjs` |

#### Data joins

`data/odf.min.json` stores every value as a string with inheritance pre-merged. The engine reads sections and keys case-insensitively (`addhealth` / `addHealth`) and parses numbers with `parseFloat` (`"170e-3"`, `"1e30"`, `"250.0f"`).

| Need | Source |
|---|---|
| Weapon identity | `WeaponClass.wpnName`, `wpnCategory` (4-char prefix, so the legacy `CANNON` reads as `CANN`), `isAssault`, `altName` |
| Fire rate | Each key from the first fire section that sets it: the terminal's own class, then `CannonClass` / `LauncherClass` / `TargetingGunClass` / `DispenserClass` / ... (`shotDelay`, `salvoCount`, `salvoDelay`, `shotAlternate`, `firstDelay`, `lockDelay`). `InitialShotDelay` comes from `CannonClass` or `DispenserClass` only, the two loaders whose fire gate was read |
| Damage | The `Ordnance` bucket entry named by `WeaponClass.ordName` (identical to the inlined `Ordnance.*` sections, and it carries the ordnance `inheritanceChain`): `OrdnanceClass.damageValue(N..A)`, `ammoCost`, `shotSpeed`, `lifeSpan`. Splash from `ExplVehicle` / `ExplBuilding` `ExplosionClass`, pulses from `PulseShellClass` + `ExplPulse.ExplosionClass`, stuck damage from `LeaderRoundClass` |
| Charge guns | `ChargeGunClass.ordNameN`, `salvoCountN`, `salvoDelayN`, `shotDelayN` (the hold time), `holdRate` |
| Droppers | `DispenserClass` / `SatchelPackClass.objectClass` → the object in any bucket (the Wasp missile lives in `Misc`) → `MineClass.xplBlast` or `TorpedoClass.xplBlast` → `Explosion` bucket |
| Shooter | `GameObjectClass.weaponHardN` (category = the node name after an optional `HP_`), `weaponNameN`, `weaponAssaultN`, `maxAmmo`, `addAmmo`. Deployed: `MorphTankClass.maxAmmo` / `addAmmo`, and `switchMask` (read right to left, hardpoint 1 = last char, default `11111`) flips a hardpoint to assault and mounts its stock weapon's `altName` |
| Target | `armorClass` (default `N`), `maxHealth`, `addhealth`. Deployed: `MorphTankClass.maxHealth` / `addhealth`. Shield = the `ShieldUpgradeClass.shieldClass` of a mounted `shieldup` weapon (the Dread carries Stasis), or the user's pick for an empty shield slot |

**Damage column:** `S` / `D` / `A` while the target's shield is up, otherwise its `armorClass` `N` / `L` / `H`. Match telemetry agrees: a Snare Trap hit on an armor-N ship with an Absorption shield records `damageValue(A)`.

#### Scope and families

- **Ships and targets**: every Vehicle, Building and Pilot entry except stems starting with `virtual_class` (placeholders, including silo classes also named Extractor). The walk reaches the VSR extractors through the scavenger that deploys into them (`ScavengerClass.deployClass`) and their upgrades through `upgradeName`: Extractor / Extractor+ (`ibscav_vsr` / `ibscup_vsr`, `fbscav_vsr` / `fbscup_vsr`) and the Hadean Resourcer / Refinery+ (`ebscav_vsr` / `ebscup_vsr`). Stock `ibscav`, `fbscav` and `extract` are found only by search.
- **Weapons**: the armory powerups of the ship's faction (`ibarmo_vsr` / `ebarmo_vsr` / `fbstro_vsr`), each `weaponName` plus its `altName` twin, plus every weapon that ship mounts. No ship, or a ship with no faction armory, gets the union of the three. An undeployed Warrior's cannons are the stronghold's four: Plasma Cannon, Sonic Blast, Quill, Arc Cannon. Every other weapon in the Weapon bucket with a real `wpnName` (the unnamed class shells stay out) is the library, listed as `Not in the VSR armory` (`weaponStemsFor().library`) unless the current ship mounts it. Flash Beam is the worked example: `gflash_c` / `gflash_a` require the Armory, but neither `ibarmo` nor `ibarmo_vsr` sells them. Community packs stay in their own group. The Damage matrix includes the library (Source `Not in armory`) with a chip that filters to it.
- **Build-tree walk**: from `ibrecy_vsr` / `ebrecym_vsr` / `fbrecy_vsr`, using ports of `js/build-tree.js`'s `numbered()` / `armoryItems()` (case-sensitive `buildItemN`: `ebfact2_vsr` carries both `buildItem7` and `builditem7`), following `upgradeName` on every entry and `ScavengerClass.deployClass` (scavenger to extractor).
  - Ships and buildings are the Vehicle and Building entries reached.
  - Weapons are the armory powerups, the reached ships' `weaponNameN` and their `altName` links.
  - Pilots are Vehicle entries with chain terminal `person` and `vsr` in the stem.
  - Result: 56 ships, 34 buildings, 3 pilots, 123 weapons, 85 families.
- **VSR only** (navbar switch, default off) limits the ship, target and weapon lists to the build-tree set. `?vsr=1` turns it on, and a visit with no `vsr` param reads `localStorage` `vt.wpn.vsrOnly`. A pick already in the URL stays and still computes, and its summary says "Not in the VSR build tree." when it is outside the set. Community packs and library weapons outside the set leave the list, even under Show all weapons. A weapon a reached ship mounts that no armory sells stays under `Not in the VSR armory`. The Damage matrix and the shooting-range loadout stay on the full catalog.
- **Families** are altName pairs whose `isAssault` flags differ, with mutual links paired first (`gminidm` points one-way at `gminigun_a`, which pairs with `gminigun_c`). Twins with different names form one family (Quill / Fang). The key is the combat stem minus `_c` unless that collides with another weapon stem (`giongn_c`, `gslicer_c`, `gtagcr_c`, `gshellgun_c`, `gguardgn_c` keep the suffix). Assault-only families use the assault stem. `family()` also accepts any variant stem.

#### Variant and firing group

With a shooter, the matching hardpoints are those in the family's category.

- **Variant**: the assault twin when a matching hardpoint is assault and the twin exists, otherwise the combat one. The Combat / Assault buttons stay enabled only for a twin with a matching hardpoint, so an override can never produce an impossible mount. With no matching hardpoint the page warns and computes a hypothetical single mount.
- **Firing group `g`**: every matching hardpoint with the chosen variant's flag (same-type hardpoints fire together, and `shotAlternate` splits the same total). Pilots and HAND / PACK force 1. Otherwise `g` is always the full count.
- **Default weapon**: picking a ship selects `defaultWeapon()`, the first hardpoint that has a stock weapon and is not a shield. `v` is pinned to that exact stem when the family would otherwise resolve to the other twin. The Tank opens on AT-Stab, the Scout on Minigun (both guns), the Archer on the Howitzer. A URL with no weapon runs the same selection, so the landing weapon comes from the ship, never a constant. A URL that names a weapon keeps it.
- **Deploy** keeps the current family when a twin still fits the deployed loadout, and otherwise selects the deployed loadout's first weapon.
- `weaponMask` is the AI's preference and is not used.

**Weapon list.** With a ship picked, the Weapon picker lists the home armory first, then a muted `Other factions` divider with the other two armories' weapons that fit the same hardpoints (a crate steal or a snipe), then community packs, then `Not in the VSR armory`.

- A family in the armory blocks is listed only when at least one variant fits a hardpoint. `fittingVariants(family, shooter)` applies the same category and combat / assault match as `resolveVariant`, so a listed armory weapon never lands on the hypothetical-mount warning.
- When only one twin fits, the row becomes that variant: its name, stem, reticle and a single C / A tag (the Assault Tank sees `Fang` / `gquill_a`). When both fit (pilot hand slots), the row stays the family. Morph tanks follow the Deployed toggle.
- A sticky note at the top counts the home-armory fits and carries the `Show all weapons` opt-out, which resets on every new ship. Show all stays on the home armory and drops the `Other factions` block.
- While the fit filter is on, category chips for slot types the ship lacks are disabled, except an active one so it can be cleared.
- Show all does not apply to `Not in the VSR armory`. Search, the category chips and the selected hardpoint group narrow it.

**Hardpoint groups.** The ship card groups hardpoints the way the range loadout does (same category and combat / assault flag), so the Tank's two guns are one `HP_GUN ×2` chip.

- Exactly one group is selected whenever a ship is shown. Clicking it again does not clear it, and only that group is marked.
- The selection filters every weapon section to that mount, and a picked weapon goes onto that slot's loadout.
- The Weapon summary and the result card follow the selection (`shownScenario()`). The group holding `w` is the Scenario weapon itself, so the variant pills and charge stages keep working there. Any other group shows what it carries, fired by every hardpoint in the group: `computeGroup(stem, shooter, target, key)` in the engine, the same `g` rule as the weapon switch's `weaveInput()`. The Tank's `HP_GUN ×2` reads Minigun ×2 at 100 DPS against the Scavenger. Its variant pills are read-only (`Set by HP_GUN ×2`), and an empty group says so. The card header shows the group as a tag with its HUD icon.
- A missing or stale selection falls back to the group of the same category (a deploy that flips the flag), then the group holding `w`, then `Not mounted` when `w` has no group here, then the first group. A weapon-list pick with no group selected, a Damage matrix row and the variant pills move the selection onto `w` (`focusScenarioSlot()`).
- When `w` has no group on the ship (a matrix row, a link), a dashed `Not mounted` chip appears, selected. The card shows the hypothetical single mount with its warning, the way the range fires it from a virtual slot. Pressing a real chip leaves it.
- The shooting range still fires `w`, so inspecting or editing another slot does not take over the active gun. The selection is view state, not in the URL: a reload opens on the group holding `w`.

#### Formulas

| Quantity | Formula |
|---|---|
| Per hit | `damageValue(<column>)` of the resolved ordnance. Charge guns: the selected Scenario stage, or the last stage with an ordnance when none is selected and on the Damage matrix. Droppers: the detonation. Splash-only ordnance: the splash value |
| Cycle | `max(shotDelay, salvoCount × salvoDelay + firstDelay)`. `firstDelay` applies to TAG-style targeting guns only |
| Hits per second | `salvoCount / cycle`, per hardpoint. DPS uses this rate. A weapon with no per-hit number that still spends ammo per round or per drop (mines, flares, poppers, EMP rounds) keeps the same cycle, so its ammo per second and time to empty fill in. Per-use items (blink, jetpacks) and shields stay unrated |
| Shots per second | `1 / interval`. `interval` is the cycle, except when `shotAlternate` is set and `g > 1`: `max(shotDelay / g, salvoCount × salvoDelay + firstDelay)` |
| DPS | `per hit × (salvoCount / cycle) × g` |
| Ammo per second | `ammoCost × (salvoCount / cycle) × g`. Continuous weapons: `ammoCost × g` |
| Rounds / shots per tank | `floor(maxAmmo / ammoCost)` / `floor(maxAmmo / (ammoCost × roundsPerShot))`. The second row shows only when it differs |
| Time to empty | `maxAmmo / (ammo per second − addAmmo)`, never when regen covers the drain. A `SpecialItemClass` toggle (Phantom VIR, RED Field, SITE Camera, force field: `variant.toggle`) drains `ammoCost` every second it is on |
| Burst DPS | Full fire-rate DPS while the ammo tank lasts (Damage panel). Labelled plain DPS when no ship is selected |
| Damage per ammo | `per hit / ammoCost` (Ammo panel) |
| Regen-limited DPS | Ammo panel. `min(burst DPS, addAmmo / ammoCost × per hit)`. Continuous: `burst DPS × min(1, addAmmo / ammo per second)`. The long-run rate, so high-`ammoCost` weapons fall well below burst |
| Hits / shots to kill | `ceil(maxHealth / per hit)` / `ceil(hits / roundsPerShot)`. `roundsPerShot = salvoCount × barrels`, and `barrels` is 1 when `shotAlternate` and `g > 1`, otherwise `g`. Hits are the damage-event count, a shot is one trigger pull. The hits row hides when the two counts match |
| Time to kill | `InitialShotDelay + (shots − 1) × interval` (`InitialShotDelay` defaults to 0). Continuous weapons: `maxHealth / DPS` |
| Time to kill, lock-on | `InitialShotDelay + lock + release + (shots − 1) × max(interval, InitialShotDelay + lock + release + one turn)`. Every shot clears the lock and the next lock starts a 20 Hz turn later, so each shot waits for the slower of the fire cycle and a fresh lock. `lock` is the turn-exact time, `release` the pilot's 0.20 s after the ring turns red (see **Lock-on launchers** under Shooting range). Always `estimated`. Never (`Infinity`, with a warning) when the seeker's signature on the target is 0. Shadower on the Tank vs a Scavenger (image 3): 0.40 s lock (8 turns) + 0.20 s release, 22 shots, 21.60 s |
| Ammo used | `hits × ammoCost / maxAmmo` (a warning above 100%) |
| Net of target repair | `DPS − addhealth` (a warning when the target out-repairs the DPS) |
| Range | `shotSpeed × lifeSpan`. Above 2000 m it reads as lobbed and `aiRange` is shown |
| Pulses | `floor((lifeSpan − pulseDelay) / pulsePeriod)` × the `ExplPulse` value within its radius, labelled as potential |
| Arc Cannon | Per hit `damageValue × salvoDelay`. DPS `per hit × ARC_HITS_PER_SEC (30) × g` |
| Damage field | `damageValue` as damage per second within `damageRadius` |

Worked examples the gate pins:

- Blast (`gblast_c`, Tank) vs Scavenger: 300 per hit, 150 DPS, 10 shots (one round each), 18 s, 11 rounds per 2200 tank.
- Chain Gun ×2 (`gchainvsr_c`, Tank) vs Warrior + Absorption: 16 per hit, 320 DPS, 50 ammo/s.
- Blast on the Assault Tank resolves `gblast_a`: 400 vs H, 10 rounds per 3000 tank.
- A deployed Warrior mounts `gsplasma_a` + `giongn_a` ×2 with `maxAmmo` 2200, `addAmmo` 0, `maxHealth` 3000, `addhealth` 12.
- Hits / shots on a 3,000 HP heavy Scavenger: Arc Cannon on the Scout 36 / 8 (a salvo of 5), on the Titan 36 / 4 (both cannons, 10 bolts). Salvo Rkt 34 / 4. TAG Cannon on the Missile Scout 56 / 5 (one pull is 6 missiles from each of 2 hardpoints, 12 hits). Gauss on the Warrior 86 / 86 in 21.25 s at 140 DPS (each barrel is its own shot). Sprinkler Msl on the Zeus 75 / 19 (alternating, salvo of 4). Walker Laser 400 / 400.
- Combat MAG (`gmaggunvsr_c`) vs that Scavenger from one cannon: stage 1 (`charge_c`) is 5 per hit, 600 hits, 200 shots. Stage 6 (`charge5_c`) is 450 per hit, 7 hits, 2 shots. Stage 7 (`charge6_c`) is 125 per hit, 24 hits, 3 shots. Assault MAG stage 1 has no ordnance, and stage 7 is 2250 vs H, 2 hits. Laser Stream stages 3 and 7 are both 250 vs H, salvo 2 then 6 (6 shots, then 2).
- Per hardpoint group on the Tank (`computeGroup`, agreeing with the Scenario weapon path on every armed VSR stock group): Minigun ×2 is 100 DPS, 300 shots, 25 ammo/s. Mortar ×1 is 150 DPS.
- Specials on the Tank's 2200 tank with 5/s regen: RED Field drains 14/s and runs 2200 / 9 = 244.4 s. Phantom VIR drains 16/s and runs 200 s. SITE Camera (2/s) never empties. M-Curtain drops every 2.5 s for 18 ammo/s, 169.2 s, 48 drops per tank. Solar Flare is 50 ammo/s, 48.9 s. Blink on the Warrior is 7 uses per tank and unrated.

#### Arc Cannon calibration

The guide describes `ArcCannonClass.salvoDelay` as the time between shots, which suggests DPS = `damageValue / salvoDelay` (Arc Stream vs H = 4,000). Match telemetry disagrees. Every recorded Arc Stream `DamageDealt` against heavy armor is exactly 40 = `damageValue(H)` 400 × `salvoDelay` 0.1, and Snare Trap events likewise read 0.4 / 0.5 / 0.3. Bursts against a single mobile Scavenger arrive at about 30 events per second on 20 Hz recordings (alternating 1 and 2 per tick). The engine therefore uses per hit = `damageValue × salvoDelay` and `ARC_HITS_PER_SEC = 30`, so Arc Stream vs H is 1,200 DPS. It stays in the `estimated` tier because the engine timing is not published.

#### Damage kinds and tiers

| Kind | When | Tier |
|---|---|---|
| `direct` | cannon / machinegun / mortar / detonator / launchers / targeting whose ordnance carries direct damage, splash or stuck damage | `exact` |
| `pulse` | ordnance with `PulseShellClass` | `exact` |
| `charge` | `chargegun`. Every stage is listed, including a stage with no ordnance. The Scenario headline follows the selected stage, the Damage matrix the last stage with an ordnance | `exact` |
| `blast` | dispenser or satchel pack whose object has a `MineClass` / `TorpedoClass` `xplBlast` | `exact` |
| `arc` / `field` | `arccannon` / `damagefield` | `estimated` |
| `components` | ordnance terminal `spraybomb` / `popper` / `radarpopper` / `laserpopper` / `seismic`, trip, flare and weapon mines, drones, torpedo launchers. Each part with damage is listed with its own values, including weapons fired by a dropped object | `components` |
| `utility` | shields, jetpacks, blink, phantom / RED field / SITE camera, magnet guns, force fields, day wreckers, zero-damage ordnance (EMP lockdown) | `none` |

Satchel packs resolve like dispensers (their object has a real detonation). Torpedo launchers stay `components` and list the launched object's detonation and blast.

The Scenario card for a `none`-tier weapon (any kind except a charge stage) drops the damage group and the target. Its ammo group leads with the number the item is read by:

- a toggle or a held drain: time to empty
- a shield: `Ammo · none`
- anything else: drops, uses or rounds per tank

Rate rows with no number are left out. Toggles add `Trigger · Toggle`, and per-use items with a `shotDelay` add a `Cooldown` row. A `components` weapon keeps its damage group, footnoted to the parts table.

#### Engine class defaults

Defaults apply only when an ODF omits the key and come from `docs/reference/odf-properties-guide.md`. A defaulted `shotDelay`, `firstDelay`, `lockDelay`, `salvoDelay`, `ammoCost`, `lifeSpan`, `shotSpeed`, `pulseDelay` or `pulsePeriod` is listed as an assumption (`REPORTED_DEFAULTS`).

| Class | Defaults |
|---|---|
| Weapons (all) | `salvoCount 1`, `salvoDelay 0`, `shotAlternate false` |
| `cannon` / `machinegun` / `salvo` | `shotDelay 0.2` (`machinegun` / `mortar` / `chargegun` / `detonator` inherit from `cannon`) |
| `mortar` | `shotDelay 1.0` |
| `chargegun` | `holdRate 100` |
| `targeting` | `shotDelay 1.0`, `salvoCount 10`, `salvoDelay 0.2`, `firstDelay 1.0` |
| Launchers | `shotDelay 0`, `lockDelay 5.0`, `coneAngle 1.5707`. Omitted `lockRange` = the round's `shotSpeed × lifeSpan`, not the guide's 0 |
| `dispenser` / `satchelpack` | `shotDelay 0` / `1.0` |
| `arccannon` | `salvoDelay 0.1`, `startDist 10`, `finishDist 100` |
| `jetpack` / special items / `magnetgun` / `blink` | `ammoCost 1` + `burnTime 10` / `ammoCost 100` per second / `ammoCost 10` per second / `ammoBase 100` + `ammoDist 10` |
| Ordnance base / `bullet` / `beam` / `grenade` | `ammoCost 0, lifeSpan 1e30, shotSpeed 0` / `1, 5, 200` / `1, 200e-6, 1e6` / `10, 1e30, 50` |
| Missiles / `pulse` / `magnetshell` / `leader` | `ammoCost 10` / `10, 1e30, 50` + `pulseDelay 1.0`, `pulsePeriod 0.5` / `10, 1e30, 50` / `stickTime 2.0` |
| Objects | `armorClass N`, `shieldClass N`, `addAmmo 0`, `addhealth 0`, `weaponAssaultN false`, `switchMask 11111` |

#### Reticles and HUD art

`python scripts/build_hud_assets.py [--bz2r PATH] [--force]` rebuilds the committed HUD art from a local BZ2R install. The VSR config mod ships no sprite overrides, so the stock art is what VSR players see.

1. It parses the HUD sprite table (`bz2r_res/interface/sprite.txt`, rows `"name" sheet U V W H TW TH 0xFLAGS`) and keeps the rows on the ten reticle sheets (`ir_cann ir_mag ir_mort ir_horn ir_shad ir_com ir_rckt sr_cann sr_mort sr_rcksp`).
2. It decodes each 512×512 DX10 BC3 sheet with `scripts/object-render/dds_decode.py` and crops each rect, scaled by `sheet width / TW` (×4), into `data/ui/reticles/<name>.png` (lowercased, dot kept: `gmaggun.0.png`).
3. It converts `baked/HUD/hp/hp_<cat>.dds` into `data/ui/hud/`.

Existing PNGs are skipped unless `--force`. `index.json` is rewritten deterministically, so an unchanged install leaves no diff.

`index.json`: `{schema_version: 1, source, table_px: 128, frames: {name: {file, sheet, u, v, w, h, px_w, px_h, stem, frame}}, stems: {stem: [frame names in table order]}}`.

- A weapon's reticle is `WeaponClass.wpnReticle` lowercased, resolved as `name` or `name.0`. The malformed `gbolt" / "octagon` on the snare ODFs sanitizes to `gbolt`.
- Its frame strip is every frame of that stem plus any frame named by `lockingReticle` / `lockedReticle` / `armedReticle` / `busyReticle` / `targetReticle` / `wpnReticle1..7`.
- The field that names a frame becomes its label. MAG levels read Level 1..7, and launcher `targetReticle` frames read Stage 1..N (`LauncherClass.targetCount`). `lockingReticle` / `lockedReticle` frames are labelled with those ODF keys: they are square target markers, not crosshair stages.
- A missing index or image renders a placeholder, never an error.

#### URL contract

All state is written with `history.replaceState`. A URL with none of `w`, `s` or `t` opens `?s=ivtank_vsr&t=ivscav_vsr` and then names the ship's own first weapon, so the Tank lands on `?w=gatstabvsr&s=ivtank_vsr&t=ivscav_vsr` with its stock AT-Stab, Minigun and Mortar. Unknown stems, and `lo` mounts the engine would refuse, are dropped and named in the status line.

| Param | Meaning |
|---|---|
| `w` | Weapon family key (any variant stem is accepted and normalized). The Scenario weapon, mounted on the hardpoint group it fits |
| `v` | `c` / `a`: picks the twin without a ship. With a ship it applies only when that twin has a matching hardpoint |
| `s`, `sd=1` | Shooter stem, deployed |
| `lo` | One per hardpoint group carrying something other than the ship's stock weapon: `CAT.flag.stem`, or `CAT.flag.-` for a group stripped bare. Repeatable (`&lo=GUN.c.gchainvsr_c&lo=MORT.c.gsplintvsr`) |
| `t`, `td=1` | Target stem, deployed |
| `sh` | Target shield `N` / `S` / `D` / `A` (`N` forces no shield on a shielded ship) |
| `vsr=1` | VSR only: the ship, target and weapon lists are the recycler build tree. Absent on a fresh visit, remembered in `localStorage` `vt.wpn.vsrOnly` |
| `tab=matrix` | Damage matrix tab |
| `tab=range`, `tab=scenario` | Both open the shooting range, as does a link with no `tab`. The page never writes them back. Only `tab=matrix` is written |
| `cat` | Weapon category filter, shared by the weapon picker and the matrix |
| `g`, `scope` | Ignored. The firing group is always every matching hardpoint, and the catalog filter is `vsr` |

**Loadout links.** `w` and `lo` together are the whole loadout, so a tank carrying a Chain Gun and a Splinter shares as `?w=gatstabvsr&s=ivtank_vsr&lo=GUN.c.gchainvsr_c&lo=MORT.c.gsplintvsr&t=ivscav_vsr&tab=range`. The codec (`VTWeaponsCalc.encodeLo` / `decodeLo` / `groupKeyOf`) and the mount rule (`ctx.mountOptions`) live in `js/weapons-calc.js`, shared with the Game Explorer's loadout bay (§12.1), which reads and writes the same `lo` params; the slots header links "Drive in Explorer".

- Mount order is stock, then `lo`, then `w` on its own group. `normalizeLoadout()` keeps `lo` off that group and drops anything that merely repeats stock, so the calculator and the range can never disagree and a default link stays short.
- Only `*-._` and alphanumerics survive `URLSearchParams` unescaped, which is why each group is its own `lo` rather than one delimited value.
- Editing the firing group in the range moves `w`, and the calculator follows the mount. Stripping that group moves `w` to whatever is still mounted. Stripping everything leaves a weaponless link that reopens exactly that way.
- A pick from the Weapon list, the variant pills or the Damage matrix wins on its own group.
- Changing ships drops every override. A deploy that flips a group to its assault twin drops the overrides that no longer have a hardpoint.

#### Assumptions shown on the page

- Splash is the maximum value within its radius (no falloff).
- Pulse counts are potential.
- Lock-on time is in the time to kill only, not the fire rate or DPS. The `Lock-on` row gives it per target in whole 20 Hz game turns, with the continuous `lockDelay × (targetCount − 1) / targetCount / signature` beside it (see **Lock-on launchers** under Shooting range).
- TAG cycles add `firstDelay` and ignore leader flight time. The leader round's ammo is not included.
- Dropper ammo per drop is the dropped object's `maxAmmo` (engine convention, unverified).
- Mine damage is the full detonation at its centre.
- Charge-gun Scenario numbers follow the selected stage. A stage with no ordnance has no per-hit.
- The target's repair rate is not in the kill time.
- Snipes (cockpit kills) are not modeled.
- Arc and field timing are estimates.

#### Shooting range

The Shooting range is the Weapons Lab's default pill (`?tab=range`, also the old `?tab=scenario`), beside the Damage matrix. It fires the picked weapon from the picked ship at the picked target in a three.js scene. The Numbers card under the stage always shows the calculator's results (boot removes the orphaned `localStorage` key `vt.wpn.numbersOpen`).

- three.js loads at boot unless the page opens on the matrix (import map on `weapons/index.html`).
- The scene is `ObjectViewer` with the shooter's GLB, the target as a second prop, and `js/fx/odf-fx.js` playing the weapon entry's inlined renders. Nothing on screen is invented art: muzzle flash, projectile, trail, impact, shield bubble and death explosion are the `renderBase` sections the ODF names, textured with the files it names. The viewer's axis helper is hidden and the floor grid stays.
- Range hotkeys are ignored while a drawer is open.

**Pick bar and drawer.** Three buttons sit above the stage: ship (thumbnail, deploy state), weapon (reticle, variant) and target (thumbnail, damage letter, image / heat / radar signatures). The weapon button's pick is the Scenario weapon (URL `w`). Each button opens its picker (`pickerSkeleton` / `renderChips` / `renderList` / `renderControls`) in one Bootstrap offcanvas.

- The drawer header repeats the pick bar as three full-width tabs with the current picks (`renderDrawerNav()`, re-rendered with the bar). A tab switches the picker (`showDrawerPane()`) without closing the drawer.
- A hardpoint chip on the ship tab presses that slot and switches to the weapon tab.
- The weapon tab leads with the ship's hardpoint chips (`renderWeaponSlots()`): groups that can mount the shown weapon (by `fittingVariants`) are marked, the pressed one is active, and `Empty slot` and `Change ship` links follow. Its category chips mark the ship's own slot types even with `Show all weapons` on.
- A weapon pill's swap button (`bi-arrow-left-right`) opens the weapon tab on that slot (`shared.onPickSlot`, which is `openSlotPicker()`) without changing the firing slot.

**Ship pose and aim.** Models follow `data/models/index.json` as on `/models/`: the shooter's joints come only from its `parts` block (empty hints when absent, never the name-convention fallback). So the ISDF Tank's undeclared `turret_y` stays fixed while the Assault Tank's turret aims.

- Turrets (`TurretTankClass`: Turret, Guardian, Xyr Guard, Sentinel) fire only deployed and cannot move deployed. `shooter()` returns `alwaysDeployed: true` with no deploy switch and no drive speed, so Closing is disabled.
- Any deployed shooter, turret or morph tank, holds the `deploy` clip's last frame (`ObjectViewer.setDeployPose()`). The aim joints follow the shared rig (`js/fx/turret-aim.js`, see the turret aim note under §12.1), so they aim from that animated pose. The ISDF Turret's clip turns `turret_y` from +90° folded to level, so aiming from the bind rotation would tip the head 90°.
- Aim limits are the shooter ODF's own (`aimLimitsFrom`; the ISDF Turret VSR −57°..+86°, the original ±57°). A ship with no pitch joint tilts its hull inside its reticle window `[-MinWeaponPitch, +MaxWeaponPitch]` (−25°..+45° only when the ODF has nothing), and the hint line reads "Outside the gun's pitch range" when the target is beyond it.
- A ship with no turret or walker head (`ObjectViewer.canAimTurret()` false) turns its whole hull toward the target at the index's `drive.omegaTurn` (`HULL_TURN_FALLBACK` 1.5 rad/s when absent).
- A ship with no pitch joint (`canPitchAim()` false) also tilts its nose at that rate until the firing muzzle points at the target's centre, clamped to −25°..+45° (`HULL_PITCH_MIN` / `HULL_PITCH_MAX` in `js/weapons-range.js`). Without the tilt the Scout's hull-fixed Shadower could not hold a hovering Bomber inside its 0.05 rad (2.9°) lock cone.
- Both turns go through `setRangeShipAim(yaw, pitch)`: the spin pivot turns about world up, then about the hull's level side axis (positive pitch is nose up).
- The range is laid along the hull's forward captured at load, so target placement, closing and the chase camera never follow that yaw.
- Hover and morph craft, shooter and target, float at `drive.setAltitude`. Turrets (`alwaysDeployed`, also set on `target()`) sit on the ground.

**Views.** The views are fixed, with no mouse control. Fire is the button or Space, and keys 1-5 pick a slot.

- Chase (the default) sits behind the hull looking down range. Orbit circles the ship at `ORBIT_RATE` (0.16 rad/s).
- First person puts the camera on the shooter's eyepoint, hides the hull, and shows the cockpit mesh (authored around that eye) when the toggle is on. `ObjectViewer.eyepointWorld()` takes the `hp_eyepoint` node, else a numbered variant: the Lancer, the Mauler and the pilot and soldier skeletons name it `hp_eyepoint_1`. The Game Explorer's ship controller uses the same prefix rule (`_findPrefix('hp_eyepoint')`, which also finds `hp_eyepoint5` / `hp_eyepoint6`). Only a model with no eyepoint node falls back to a point above its origin, and no armed VSR shooter is one.
- The turret tracks the target on its own (`ObjectViewer.aimAtWorldPoint`, the point-to-aim yaw math plus elevation pitch), so the first-person reticle sits on the target.

**HUD.** The overlay reuses the Game Explorer's HUD: `css/game-hud.css` (the `.vt-xp-*` gauge, weapon pill and panel rules, linked by `explorer/index.html` and `weapons/index.html`) and two exports of `js/explorer/hud.js`. `createStatusGauge()` builds the elliptical hull / ammo "C" (`{ el, paint(hullFrac, hull, ammoFrac, ammo) }`). `applyGamePalette(target)` sets the `bzgame_init_color.cfg` colours from `data/ui/explorer/palette.json` as `--vt-xp-*` properties.

- **Bottom right:** the gauge, the weapon pills beside it, and the sim's hint line above (`Hold to fire`, `Locking 40%`, or a lock-miss reason). The gauge's hull is the shooter's `maxHealth`, which the range never damages. Its ammo is the sim's tank.
- **Bottom left:** the target card with name, hull bar and, for lock-on weapons, a lock bar. The bar fills while a lock builds (`Locking N%`, or `k / N` locks on a Multi-Lock) and stays full and red from the completing turn until the shot leaves (`Locked · X s` while the reload or release turn is still to come, then `Locked`).
- **Top left:** a mono readout with the honesty tier (`Data-driven` / `Approximated`), weapon name and archetype, then `TTK` (the planner's figure when it can time the weapon, else the calculator's lock-inclusive time to kill tagged `est.`), `LOCK` (time and signature read, or `never`), `DPS` (per hit and armour letter), `SHOTS` (to kill, share of the tank), `GAP` (clear air to the hull against the weapon's reach, or `lockRange` for launchers, warning colour when over) and `KILL` (last live kill). With the weapon switch on, `TTK` is the planned switch time and `SWITCH` gives the set size and switch delay.
- **Pill states:** the active slot is filled (`is-on`, a `visually-hidden` radio), the group firing this frame is `is-firing`, an empty group is `is-empty` with ⊗, and a Scenario weapon with no group on the ship is a dashed `is-virtual` pill tagged `Not mounted`. With the weapon switch on, each pill's radio becomes a visible checkbox.
- **Layout:** the pill column spans the gauge arc's height (`renderPills()` sets `--vt-xp-wpn-rows`) and is `max-content` wide, 200 to 245 units (245 fits "Sprinkler Launcher ×2", the longest armory name). `--vt-xp-scale` is 1.35, 1.1 below 992 px and 1 at 720 px and under. Below 768 px the column stays at 200 units so it clears the 14rem target card, and at 720 px the card shrinks to `min-width: 12rem`. At 640 px the readout keeps only `TTK` and `LOCK`, the card turns compact, and pill rows stay at least 28 px tall for touch.

**Loadout.** There is one pill per hardpoint group: every `weaponHardN` sharing a `wpnCategory` and an `isAssault` flag (`buildSlots()` keys them `CAT:c` / `CAT:a`). In-game a weapon powerup replaces the whole group, and the group fires together. The ISDF Tank's two guns are one `Minigun ×2` pill. The Rocket Tank's two combat rocket pods and one assault pod are two pills.

- A pill shows the key `1`–`5`, the hardpoint icon, the mounted weapon, the `×N` badge, what is left in the tank (shots for a per-shot weapon, seconds for a per-second one, `∞` when it costs nothing) and the swap button. Clicking it makes it the firing slot.
- The drawer's weapon tab lists every weapon that fits the group, from the armories, community packs and the non-armory library, with the same `wpnCategory` and `isAssault` (via `weaponStemsFor` + `variant`).
- **The page owns the loadout.** `js/weapons.js` keeps it in the URL and passes it as `rangeSnapshot().loadout` (the effective mount per group, from `effectiveLoadout()`) through `VTWeaponsRange.sync()`. `buildSlots()` reads `snap.loadout` (`hp.mounted` only as a fallback) and never edits it, so every drawer pick goes through page state and the URL. The firing slot follows a new Scenario weapon and otherwise stays put, and keys `1`–`5` do not touch the link.
- `firingNodes()` returns the active group's nodes. Ammo is charged per round per hardpoint (`ammoCost`) from the ship's tank, and the ship's `addAmmo` regenerates it.
- With no ship, a virtual slot fires the Scenario weapon from the origin. With every group stripped there is no armed slot.

**Trigger semantics.** Every CannonClass-derived archetype keeps firing at its `shotDelay` while Fire is held: `AUTOFIRE` in `js/fx/weapon-sim.js` (direct fire, mortar, popper, spray, missile, beam, tag, torpedo, dispenser). `HOLD_ARCHETYPES` keep their own semantics: lock-on, multi-lock, charge, arc, fields, blink, the MDM detonator and the toggles. The gate asserts every archetype is in exactly one set.

- Lock-on and multi-lock acquire while Fire is held and fire on release. A release during the reload launches when the reload ends (see Lock-on launchers below).
- `shotDelay` is read from `CannonClass`, else `LauncherClass`, else `TargetingGunClass`.
- A fresh press first waits `InitialShotDelay`, read by the `CannonClass` and `DispenserClass` loaders (clamped at 0, default 0). The engine counts it down only while the trigger is held, fires the frame it runs out, and resets it to full on every frame the trigger is up, so a release restarts the wait (CannonClass update `0xac9eaa`, DispenserClass `0xacbccc`).
- Two ODFs declare `InitialShotDelay`: the VSR Acid Cloud mortar (`ggasmortvsr`, 1.5 s) and the Wasp that the Flame Mine's weapon mine fires (0.5 s). The weapon-switch planner does not model it, and neither weapon can join the switch (their damage is not one direct hit).

**Charge guns.** The rules come from chargegun.cpp and the engine.

- Stage N arms at `shotDelayN` seconds of hold (MAG full charge is 7.5 s). Recorded games agree: the shortest gap into a stage-N salvo sits slightly above that threshold.
- Release fires `salvoCountN` rounds at `salvoDelayN`, with no cooldown and no new charge until that salvo ends. The round's `ammoCost` is not charged again on release.
- Ammo drains from the press, sliding between each stage's `salvoCount × ammoCost` and the next (the opening frame also pays `salvoCount` times that cache), then a flat `holdRate` per second once the last stage is armed. A frame the tank cannot pay stalls the charge instead of firing.
- The hold loops `fireSound` at `startRate + deltaRate × seconds`, and that clock stops at the last stage's `shotDelay`: a full MAG is 11025 + 4000 × 7.5 s = 41025 Hz, then flat. Volume is the loader's 0.01-scaled `startVolume + deltaVolume × seconds`, clamped to 0–1. `fireSoundN` is the per-round discharge sound at native pitch.

**Rave screen flash.** `CannonClass.raveFlash` (Rave! `gtechno`, Yule! `gyule`) is an engine screen wash, not a `renderBase`. The ODF names no colour and no duration.

- Each volley `fireMuzzles` fires calls `onRaveFlash` once: one wash per shot, not per barrel.
- The range paints a full-stage overlay under the HUD in the weapon's `Ordnance.Light`, `TrailR` and `TrailB` start colours, fading from `RAVE_PEAK` to clear across `shotDelay`. With none of those colours it uses the Rave! triad (magenta, yellow, cyan).
- `prefers-reduced-motion: reduce` skips it. Reset and a weapon change clear a wash on screen.

**Salvos.** One trigger pull is `startSalvo()`: the first round now, `salvoCount − 1` more at `salvoDelay` through the salvo timer, then `shotDelay` before the next pull. The salvo completes even after the trigger is released. The cooldown rule lives in `pullCooldown()` (`js/weapons-weave.js`) so the weapon switch plans with the same numbers.

- The salvo timer banks like the engine's CannonClass loop (`0x0061920D` adds the step, `0x00619276`-`0x006195A3` fires). Each sim step subtracts `stepDt`, fires every round the timer owes, adds `salvoDelay` back per round, and stops when the tank cannot pay (`0x0061929F`).
- `salvoDelay 0` drains the salvo in one step (the Burst Gun's 10 pellets, the Pummels). The Fang (`gquill_a`, 15 rounds at 0.001 s from two guns) puts all 30 pellets out in the opening frame at 60 fps, and within about 20 ms at any frame rate, so the burst reads as one cone.
- Releases are not quantized to 20 Hz turns, so MAG stage 4 (`salvoDelay4` 0.035) keeps its cadence instead of bunching as 1, 1, 1, 2 per turn.
- Hitscan beams (`BoltClass` ordnance: laser, gauss, arc) take the same `fireMuzzles()` path with `extra.beam`, so the CannonClass numbers apply to them as to projectiles.
- The Arc Cannon (`garcvsr_c`) is a plain `cannon` whose ordnance is `arcbolt`, not an `ArcCannonClass` weapon like the Arc Stream. With `salvoCount 5`, `salvoDelay 0.07` and `shotDelay 2.0`, one pull is five 85-damage bolts against heavy armour (vs H) inside 0.28 s, the calculator's 212.5 DPS vs H. The Scenario card calls that pull one shot: 8 shots / 36 hits to kill a 3,000 HP heavy Scavenger from the Scout's single cannon, 4 shots / 36 hits from the Titan's two cannons, which fire together.

**Alternation.** `shotAlternate` is a `CannonClass` key on the weapon ODF (`ggauss_c` declares `1`, its assault twin `ggauss_a` `0`). The ship ODF has no say. It fires one grouped hardpoint per pull, rotating, with the cooldown `shotDelay / hardpoints`, per the guide's "ShotDelay is divided evenly between the amount of Hard Points".

- The Gauss Gun on a two-gun ship fires left, 0.25 s, right, 0.25 s: the same total rate. Each barrel's round is its own shot, so killing that Scavenger takes 86 shots and 86 hits, in 21.25 s, at 140 DPS.
- A weapon that alternates and also salvos keeps the salvo on one barrel: Sprinkler Msl (`gsprink_c`, `salvoCount 4`, two rocket hardpoints on the Zeus) is 19 shots, not 10.

**Fire sounds.** They follow the engine's one handle per weapon (`+0x4C8`).

- With `SoundPerShot` 1, a new `fireSound` starts at most once per `TURN_SEC` (1/20 s) of sim time per weapon. The turn's first round starts it (`0x00619228`), and later rounds skip it while it plays (`0x0061934D`). It is keyed by weapon, so a weave swap still plays the next weapon's report. The sim has no clip length, so a sound that ends mid-turn is not restarted early.
- `SoundPerShot` 2 and `OnlyOneSound` (class `+0x790`) stop the playing sound and restart it on every round (`0x0061931F`-`0x00619340`). Only `glockvsr_a` (a looping machine gun) sets `OnlyOneSound` and no ODF sets 2, so the fx gate covers it with a synthetic profile.
- Two renderer choices differ from the engine. The engine plays every round's ordnance `shotSound` (`0x00669152`), but the range merges identical starts within `TURN_SEC` into one voice, because thirty in-phase copies only clip in Web Audio. The engine also has a weapon instance and a handle per hardpoint, but the range plays one report per volley across a group's hardpoints.

**Spread.** Every ODF variance scales entries of the game's random table, which the engine fills at startup with `−1 + 0.2 × (ten uniforms on [0, 1))`: mean 0, σ 0.183 (`tableRand()` in `js/fx/odf-fx.js`).

- `applyCone()` deflects each round of a CannonClass weapon: yaw by `sample × shotVariance` radians about world up, then a climb of `shotPitch − sample × shotVariance` with a fresh sample. A lob builds its own elevation, so it takes only the sample term.
- `shotVariance` scales the sample and is not the half-angle of a uniform cone. Fang (`gquill_a`, 0.5 rad) puts a typical pellet about 5° off the aim line and 99% of them within 16°.
- Hitscan beams are traced along the same cone. A beam hits the target if the line passes within its radius (ending at the point closest to the centre), else the floor, else it ends `shotSpeed × lifeSpan` down range with no impact and no damage.
- A ChargeGun stage fires with its own `shotVarianceN` in place of the CannonClass value (MAG: 0.25 for stages 1–4, then 0.2, 0.1 and 0 at full charge) plus CannonClass `shotPitch`.
- A popper's second stage uses the popper round's own `ShotVariance` (Popper / RadarPopper / LaserPopperClass), never the weapon's spread or `shotPitch`. No ODF sets it, the engine default is 0, and the engine applies it only above 1e-4.

**Payload emitters.** Flare mines and spray buildings bank elapsed time once `triggerDelay` has passed and fire while the bank is at least 0, one `shotDelay` per round. A `shotDelay` shorter than a frame fires several rounds in that frame, each late round starting that far down its path.

- **FlareMineClass:** a round goes straight up, tilted off vertical by `sample × shotVariance`, at a uniform heading, for the mine's whole `lifeSpan` (defaults `shotDelay` 0.05, `shotVariance` 0.5, `triggerDelay` 0). Dispensed flare mines (VSR Flare, Flare S, Fountain, Tornado, Snare, Meteor) fire their payload as well.
- A flare mine with a `damageRadius` R also burns what is near it once `triggerDelay` has passed: `damageValue` per second, full inside 0.2 R and falling to 0 at R as `(R² − d²) / (R² − 0.04 R²)` with `d² = dist² − objR² / 2` (`flareFieldFactor()`). Solar Flare is 20 m and 100 vs N (no armour). Its kick is not modeled.
- **SprayBuildingClass:** a round leaves at pitch `sample × anglePitch` around level and heading `omegaSpin × t + sample × anglePitch`, or a uniform heading when `shotDelay` is under 1e-4 (defaults `anglePitch` 0.25, `omegaSpin` 0, `shotDelay` 0, `triggerDelay` 1). It pays the payload's `ammoCost` from its own `maxAmmo` each round and retires when it cannot. The Splinter fires 384 splinters 0.01 s apart, and Resin, with no `shotDelay`, fires its one round at once. A spray building hovers at `setAltitude` (default 2).

**Effects and waver.**

- Render emitters add `emitVariance × sample` to the fixed `emitVelocity` and `emitPosVariance × sample` to `emitPosBias`, and schedule each emission `emitDelay + emitDelayVar × sample` after the one before.
- Explosion particles take `particleVeloc × sample + particleBias` and a `particlePosVar × sample` offset, and an explosion spawns its full `particleCountN`.
- With `rotationRate` set, a particle spins at `rotationBias + rotationRate × sample` rad/s from a random starting angle.
- A MissileClass round with `omegaWaver` turns at `sin(phase) × omegaWaver` rad/s about each of its pitch and yaw axes. Each phase starts at 0 and advances by `rateWaver × dt × (two uniforms)`.
- Steering (homing and waver together) starts at `delayTime` and scales up from 0 over `rampTime`.
- The engine never reads `lifeSpanVariance` (16 ordnance) or `particleVarianceN` (90 explosion rows), so the range ignores them too.

**Class defaults.** A key an ODF omits takes its class default, walked up the class chain from the calculator's tables (`WEAPON_DEFAULTS` / `ORD_DEFAULTS`, mirrored in `js/fx/weapon-profile.js`). The gate fails if the copies drift.

- Ordnance: a bullet is `ammoCost` 1, `lifeSpan` 5, `shotSpeed` 200, a beam 1 / 200e-6 / 1e6, a grenade 10 / 1e30 / 50, and a missile `ammoCost` 10.
- Weapons: `shotDelay` is 0.2 for a cannon, 1.0 for a mortar, 1.0 for a TAG cannon (with `salvoCount` 10), and 0 for launchers, dispensers and the blink.
- Where the engine and the guide disagree, the engine wins. An omitted LauncherClass `lockRange` is the round's own reach, `shotSpeed × lifeSpan` (the guide says 0).
- Lock and lose cones default to π/2, thermal seek cones to 0.314.
- Authored values stand as written, with no floor (a 0.05 rad lock cone, a 10 m trip trigger, an `ammoCost` of 0). A round lives its `lifeSpan`. One with an infinite life is dropped only 5 km out, past the far plane (`OFFSCREEN_CULL_M`).
- Aiming is the gunner's. A lob takes the elevation that lands on the target (out of reach, the one that throws farthest), an authored `shotPitch` adds to the aim (the poppers' steep lob), and lead on a moving target is bounded by the round's `LeadPositionMinTime` / `LeadPositionMaxTime` (0 / 60 s).
- A bolt's head reaches its end at `shotSpeed`.

**Mines, fields and torpedoes.**

- Proximity and trip mines arm at once (neither class reads a `triggerDelay`) and trigger on a target whose origin is within `triggerRadius` (default 20) of theirs. A triggered mine detonates with its MineClass `xplBlast`. One whose `lifeSpan` runs out (default 60 s, 1e30 for proximity and trip mines) uses `xplBlast` only with `detonateExpire`, otherwise its death explosion.
- A sprung trip mine releases its payload object (seeker, magnet mine or weapon mine) under that object's own class defaults.
- A SeekerClass object floats at `setAltitude` (2) and drifts at `floatVeloc` (10) onto a target inside `searchRange` (50), bursting on contact.
- A WeaponMineClass object (what the VSR Flame Mine drops, the Snare's mines) takes a target whose `dx² + dy² + heightScale × dz²` is inside `searchRadius²`: the engine weights the world z axis by `heightScale`, which the guide calls an emission height. The mine aims and holds the trigger, so its `weaponName1` fires by its own ODF rules from the mine (`runWeaponMine()`, a second range sim), paid from the mine's `maxAmmo` (the Flame Mine's 300 buys two 120-ammo fireballs). Rounds it fired keep flying when the mine expires.
- The mine's weapon keeps its own `InitialShotDelay`, counted from when the mine takes the target, so the Flame Mine's fireballs (the Wasp, `fball2b`) leave at 0.5 s and 3.5 s and burst for 96 vs H.
- A DamageFieldClass weapon (Static Charge) deals `damageValue × dt` every frame to a target whose origin is inside `damageRadius` of the ship's, with no falloff.
- The Arc Stream ticks at ArcCannonClass `salvoDelay` (0.1) and deals telemetry's 30 hits a second of `damageValue × salvoDelay`, the calculator's rate, inside its own `coneAngle`.
- Field damage is summed and shown every 0.12 s (`FIELD_READOUT_SEC`, display only).
- TorpedoClass objects (the TAG torpedo, the Wasp dispenser) are homing rounds with their own speed, turn and life (defaults 25, 1.0, 60) and no delay. They detonate with `xplBlast`: the TAG torpedo bursts for 800 vs H.
- A popper pops once it is falling and has a target. `salvoCount` ≤ 0 (the default) launches at once, otherwise that many after `initDelay`, `salvoDelay` apart. Only `launchXpl` plays.
- Bounce and spray bombs bounce the engine's way. Each contact reflects the velocity and scales it by `bounceRatio`, and a bounce that leaves the round under 1 m/s stops it (`BOUNCE_REST_SPEED`), with no cap on the count.
- A spray bomb's contact ends the bounce at once when its `HitExplodeTypes` mask names it (16 the ground, 1 | 2 | 4 the three object kinds). It then detonates only with `ExplodeOnHit` and, with `BuildSprayOnHit` (default on), leaves its payload where it stopped. So the Splinter hops at the default `bounceRatio` 0.1 before it builds, Resin (23) and Hellfire (31) build on first contact, and a spray bomb with no object bit bounces off a ship.
- The magnet gun keeps its muzzle flash showing the engine's way: every active frame it makes a new one when none is left.

Still approximated: a shell that would come to rest on the target slides off at 1 m/s, a weapon mine fires from its origin rather than its weapon hardpoint, the Seeker snaps to `setAltitude` where the engine springs it there, and the three object bits of `HitExplodeTypes` are not told apart (every VSR mask sets all three or none).

**Distance.** The slider is centre to centre, and its readout adds the clear air: `62 m (26 m to hull)`.

- The floor is where the hull boxes clear: `shipFront` (the shooter's box face along the hull, or a muzzle ahead of it) plus the target's near face plus `SURFACE_MARGIN_M` (1 m). The near face comes from the target's GLB box (the box the `.msh` header bakes around the visible geometry), measured in its own frame with the centre offset and turned the way `placeTarget` turns it.
- Direct hits test that box with a slab test in the target's frame. The half-diagonal sphere is the fallback and still serves splash and the shield bubble.
- The opening distance comes from `engagementReach(profile, gravity)` and `openingCentre(eng, floor)` in `js/weapons-weave.js` on the live profile, capped by `OPENING_MAX_M` (400). A launcher opens at 90% of `lockRange` measured to the centre (the memdump rule, Shadower 180 m). A TAG cannon opens at 90% of the leader round's reach measured to the hull, since the leader has to touch it (`gtaggunvsr_c` 175 m, so 158 m of air). Direct fire opens with `START_REACH_FRACTION` (0.5, a renderer choice) of `shotSpeed × lifeSpan` as air: the Mauler opens 25 m off the ISDF Factory's face, 62 m centre to centre.
- TAG is tested before the lobbed branch because TAG weapons also declare `aiRange` (`gtagcr_c` 160 against a 165 m leader).
- The calculator mirrors the rule as `ctx.engagementOf(stem)`, since it is a classic script and cannot import the module. For launchers and TAG the Numbers card shows Engagement range beside Flight range.
- The planner and the live reach gate measure to the hull (`hullGap`). Closing stops `CLOSE_STOP_M` (20 m) past the floor.

**TAG cannon.** `TargetingGunClass` fires a leader round from every free hardpoint of the group at once, and each leader carries its hardpoint node.

- A leader that lands on the target or terrain (`LeaderRoundClass` sticks to both) starts a tag field bound to that node, with its own `firstDelay` / `salvoDelay` / `salvoCount` timers. The salvo leaves that hardpoint, looked up by node each round so it tracks the turret, and homes on the tag point.
- Two fields started on the same frame fire in pairs. A hardpoint is busy while its leader flies or its salvo runs, so a later pull re-tags only the hardpoints whose leaders expired, and those start their salvo partway through the other's.
- A leader that expires in flight tags nothing (`tagMissed`, shown in the HUD hint).
- There is no `shotAlternate`, so one pull is one shot. `gtaggunvsr_c` on the Missile Scout's two rocket hardpoints sends a salvo of 6 from each, 12 missile hits per shot (56 hits / 5 shots against the same Scavenger). The leader's stick damage stays out of the hit count.

**Multi-Lock.** `MultiLauncherClass` releases exactly one missile per lock, each its own launcher shot gated by `LauncherClass.shotDelay` (0.4 s VSR, 1.0 s stock, with no separate release cadence in the guide). The shots alternate barrels on a multi-hardpoint ship and queue through the salvo timer. The HUD reads `Releasing k of N` on the idle crosshair until the queue drains.

- The two `targetCount`s are different quantities. `MultiLauncherClass.targetCount` is how many locks the weapon holds: 5 on the VSR Multi-Lock, stored at member `+7F0` (default 5), and 1 on a plain launcher. `LauncherClass.targetCount` is how many `targetReticle` crosshair stages there are (3 on the Shadower and the Multi-Lock).
- Each completed lock adds one circle (`006214F4`) at `16 + 3k` px, k being the 1-based count of locks already on that target. Five locks on one ship are concentric rings at 19, 22, 25, 28 and 31 px, with the in-progress lock's shrinking yellow circle on top.
- MultiLauncher derives from ImageLauncher (guide 7696), so it reads the image signature. Its vtable is built at runtime, so the static dump cannot confirm the slot.

**Lock time and signatures.** The on-disk `battlezone2.exe` `.text` is Steam-DRM ciphertext, so we read the lock rule from the decrypted image of the running process (`_investigation/bz2_memdump.py`).

- The launcher constructor sets the stage interval to `lockDelay / targetCount` (`0061E6CD`), and the lock completes after `targetCount - 1` stages. The Shadower (1.5 s, 3 stages) needs 1.0 s of signature against a signature of 1, which is 1.05 s in whole game turns (see Lock-on launchers below).
- Each launcher class accumulates through vtable `+0x16C`. The base LauncherClass adds `dt` (`0x0061E173`), ImageLauncher `imageSignature × dt` (`0x0061CB33`), RadarLauncher and TorpedoLauncher `radarSignature × dt` (`0x00621A17`, `0x00626AC9`), and ThermalLauncher `heatSignature × dt` (`0x00626553`). The GameObjectClass loader stores the signatures at `+0x7E8` / `+0x7EC` / `+0x7F0` (`0x0056E1B8`...), and the guide (1590-1597) defaults all three to 1.0.
- The continuous lock time is `lockDelay × (targetCount − 1) / targetCount / signature`. The game counts it in whole turns, and a signature of 0 never locks. The Shadower takes 0.40 s on a Scout (image 3.0, 8 turns, 0.33 s continuous), 0.50 s on an ISDF Tank (10), 1.05 s on a Factory (21) and 10.1 s on the Scion Archer (`fvartl_vsr`, image 0.1, 202). The Hornet (thermal) takes 2.75 s on a Scout (heat 0.5, 55) and 0.35 s on a Scavenger (heat 5.0, 7). The stock Mini-Comet (radar) never locks the Archer (radar 0).
- `buildProfile` records `lockSignature`, and the target hands `signatures: { image, heat, radar }` to the sim (missing reads as 1). `ctx.lockTime(stem, targetStem)` returns `{ seconds, turns, release, continuous, never, signature, signatureValue, base }` for the Numbers card's Lock-on row (`seconds = turns / 20`).
- Leaving the cone restarts the lock. Each update picks a candidate through vtable `+0x168` (`0x0061E1DE`), and a candidate that differs from the held target, including none, zeroes the accumulator and the stage (`0x0061E26E`).
- The sim's cone test runs from the first firing muzzle to the target's centre: `dist <= lockRange` and the angle off the muzzle's forward `<= coneAngle`. While Fire is held and the lock is not filling, the hint says why (`lockMiss` in `js/fx/weapon-sim.js`): `Out of lock range (200 m)`, `Outside the lock cone (0.05 rad)`, or `No signature for this seeker: it never locks`. A Multi-Lock appends it to its lock count.
- `lockedSound` plays once per completed lock.

**Lock reticle and rings.**

- The first-person crosshair walks the `targetReticle` stages. Against a signature of 1 the Shadower shows `gshadow.1` until the first stage completes on the 11th turn (0.50 s after the press), `gshadow.2` until the 21st (1.00 s), and `gshadow.3` once locked (the shot can leave on the next turn, 1.05 s). It returns to `wpnReticle` `gshadow.0` on release.
- A separate screen-space circle is queued on the target (`0061E41B`, flushed by `005C42C4` as a 32-segment loop after the world-to-screen projection), only while Fire is held. Its radius is `128 - 112 * progress` pixels while locking and 16 px once locked. The square `lockingReticle` / `lockedReticle` sprites are not what that loop draws.
- Locking passes the yellow D3DCOLOR global (`[00AF2490]`, `0xFFFFFF00`) with its alpha byte set to 255 × progress, so the ring fades in as it shrinks and is invisible on the pick turn. The locked ring is opaque red (`[00AF23E8]`, `0xFFFF0000`). Yellow is never a lock: only red means the shot can leave.
- The flush blends each ring's last two turns by the sub-turn fraction, so it shrinks smoothly rather than in 20 Hz steps. `lockMarkers()` returns `radius`, `color` and `alpha`, and `paintLockCircles()` in `js/weapons-range.js` sets the opacity.
- The circle is centred on the target's `hp_com` hardpoint (`00615A9C("hp_com")` then `005661EC`, posit `+0x30`), else on the object's own transform. The Scavenger's origin is at ground level and its `hp_com` sits ~4.3 m up.

**Audio.** `js/fx/odf-audio.js` plays every clip with a world position through a `PannerNode` (`equalpower`, inverse distance, `AUDIO_REF_DISTANCE` 15 m, `AUDIO_ROLLOFF` 1, `AUDIO_MAX_DISTANCE`), with the active camera as the listener (`setListener(camera)` every tick after `placeCamera`). The ODFs carry no per-sound range, so the rolloff constants are viewer tunables.

- Fire, shot and leader sounds sit at the muzzle, `explSound` at the impact, and bounces at the shell. Looping ship sounds (machine-gun loop, arc stream, charge whine, field hum) ride the ship. Lock tones stay 2D like cockpit cues.
- `SoundPerShot` 0 is the guide's "Looping" mode: MachineGun's default, also set by the Flash, Crapier, Slicer and Mag Focus beams and the lobbed machine guns. The weapon's `fireSound` loops from its first round until the next round is overdue (its pull cooldown plus `FIRE_LOOP_GRACE_SEC`), another weapon fires, or Fire is released. It never starts on the trigger alone, so a held Fire with nothing in reach, a dry tank or a weapon switch waiting on another weapon is silent.
- Every clip, positioned or 2D, ends in one master `GainNode`. Lock tones (`lockingSound`, `lockedSound`, which the sim plays with `channel: 'lock'`) pass through a lock `GainNode` into it first.
- The control bar's volume button (speaker icon and master percentage) opens two sliders. Master drives `audio.setVolume(0..1)` (1 = the tuned `AUDIO_GAIN` loudness) and persists as `localStorage` `vt.wpn.range.volume` (0..100, missing = 100). Lock-on tones drives `audio.setLockVolume(0..1)` and persists as `vt.wpn.range.lockVolume` (0..100, missing = 50). A lock tone plays at master × lock. Both scale sounds already playing.

**Refill ammo and Reset.** Refill ammo fills the ship's tank (`sim.refillAmmo()`) and changes nothing else. Reset (`sim.resetEngagement()`) releases the trigger, kills in-flight rounds, tag fields, armed ordnance and looping sounds, and refills ammo. The range also restores the target's hull to `maxHealth` and cancels a pending respawn. Ship, target, equipped weapons, active slot, distance, view, cockpit and moving-target settings stay as they are, and a weapon-switch approach goes back to the Distance slider's start.

**Weapon switch.** The VSR tactic of firing a slow weapon and filling its cooldown with a faster one (Xares Burst Gun with Dragon Blast, ISDF Tank Blast with Chain Gun, Warrior Arc Cannon with Gauss Gun). The `Weapon switch` checkbox beside Fire turns it on. One held trigger then serves every ticked group, and the time-to-kill panel under the stage becomes the switch planner.

- **Ticks.** Each weapon pill's firing radio becomes a checkbox (a click on the pill toggles it). A weapon the planner cannot time is disabled, with its reason in the tooltip, and keys 1–5 do nothing. Every mounted group starts ticked except a mortar (`MORT`) group, which joins only once ticked (`isPicked()`). Ticks last until the ship changes.
- **Priority.** `decide()` in `js/weapons-weave.js` picks each pull. A weapon's cycle is `max(pull cooldown, (salvoCount − 1) × salvoDelay)`, the pull cooldown being `shotDelay` (÷ hardpoints under `shotAlternate`, floor 0.05 s, `pullCooldown()`). The longest cycle has priority. A lower-priority weapon fires at its earliest time only when its salvo plus the switch back leaves every higher-priority weapon on time. Equal cycles follow the user's order (drag within the tie, or the arrow buttons). A switch waits for a salvo to finish.
- **Ammo** gates only a weapon's own pull, so a dry tank never holds a cheap filler back to save rounds for an expensive cannon.
- **Switch time.** Changing weapon takes `switchSec`, default `TURN_SEC` = 1/20 s. BZCC simulates in lockstep turns at 20 per second (`BZCC_DEFAULT_TPS 20` in `statsgate/include/ScriptUtils.h`, and every recorded match has `tick_rate` 20), so a new weapon fires a turn after the last at the earliest. No ODF property or guide entry sets a switch delay. The panel lets the user raise it to 1 s (`SWITCH_MAX_SEC`) for their own key presses. On the Xares that gives Burst at 0, 1 and 2 s with 3 or 4 Dragon Blasts between, and 2 at a 0.25 s switch.
- **Reach** is `shotSpeed × lifeSpan` (Burst Gun 300 × 0.30 = 90 m, Dragon Blast 200 × 0.72 = 144 m). Lobbed rounds use `aiRange` capped at the ballistic `shotSpeed² / SIM_GRAVITY`. It is measured to the target's hull (the clear air the Distance readout shows), and a weapon out of range waits. Players report the Burst landing at 100–110 m, but the guide documents no carry-over of ship velocity into rounds, so the range keeps the ODF's 90 m.

**Closing** drives the ship toward the target at its top speed while Fire is held. The target stays put on the ground.

- Speed is `shooter().velocForward` / `velocSource` from `HoverCraftClass` / `TrackedVehicleClass` / `WalkerClass` (guide defaults 20 / 10 / 4), `MorphTankClass` when deployed (falling back to `HoverCraftClass`), or `PersonClass.velocForwardRun` for pilots: Xares 30.5, ISDF Tank 28.5, Scout 40. It is constant, with no acceleration.
- The ship stops `CLOSE_STOP_M` 20 m off the hull, past the no-overlap floor, so it never drives into a building.
- The viewer's `setRangeShipOffset()` carries the ship `startDistance − distance` ahead of its home pivot, reusing drive mode's floor follow (the grid moves in whole cells, and the shadow catcher and sun shadow frustum follow). The floor is sized from the start distance, so an approach never rebuilds it.
- The Distance slider is the start. A respawn, Reset, a new ship or a morph deploy returns to it. From 135 m the Xares fires Dragon Blast alone until the target reaches 90 m at 1.48 s.

`planWeave()` replays `decide()` as discrete events from Fire at t = 0 until the hull reaches 0.

- Hitscan rounds land at once, others after distance / `shotSpeed`. Lobs fly the range's flat-ground low arc at `SIM_GRAVITY`, or the ODF's fixed `shotPitch` (`flightTime()`).
- Every pull draws on one shared tank (`maxAmmo`, `addAmmo`, starting full).
- Every round counts as a hit (the live range scatters spread weapons, and the notes say which). The target's repair stays out of the kill time, with a warning. Pulse extras are not added. A kill drops later pulls and their counts.
- One weapon alone reproduces the calculator's kill time plus the last round's flight (Blast vs Scavenger 18 s).
- The readout gives the kill time with a tier (`estimated` when a lobbed or homing round is in the set, else `exact`), the switch order as a ribbon of runs, each weapon's landed damage and its time alone, and, while closing, the time if Fire were held until every ticked weapon is in range.
- A live line times real kills from a full hull in simulated seconds. Every step is capped at 0.05 s, so a slow frame rate slows the range down rather than skipping time.

The planner schedules direct fire, beams, mortars, missiles fired without a lock (the `missile` archetype, timed as homing), the MDM, the TAG cannon and single-lock launchers (Shadower, Hornet, Worm, see **Lock-on launchers**), each with one per-hit damage. Multi-lock (Multi Lock, Bazooka), charge, arc stream, fields, torpedoes, poppers, payloads, dispensers and utilities stay out with a reason on their card. So does a launcher whose seeker reads a signature of 0 on the target, or whose ODF gives no lock range.

**TAG** (`gtaggunvsr_c`: `shotDelay` 0.5, `firstDelay` 0.5, `salvoDelay` 0.2, `salvoCount` 6, leader `leadervsr_c` 200 × 0.875 = 175 m with `stickTime` 4.0) is a one-pull marker, the way players use it with a Chain Gun.

- **Description.** `weaveWeapon()` hands it to `tagWeapon()` before the generic reach / salvo code. The description has `tag`, `busy` 0 (the missiles fire themselves), reach = the leader's, and `cooldown` = the cycle = `max(pullCooldown(shotDelay), leader lifeSpan + stickTime)` (`TAG_RETAG_AFTER` `'leader'`; `'salvo'` swaps `stickTime` for `firstDelay + (salvoCount − 1) × salvoDelay`). So `cycle = max(cooldown, busy)` still holds, and the longest cycle puts TAG first whenever it can tag.
- **Engine read.** The TargetingGun fires a leader only when that hardpoint has none alive and its timer is above 0, then subtracts `shotDelay` (`0x00625A9A`). A leader with the stuck flag sets `salvoLeft = salvoCount` and the timer to `−firstDelay` (`0x00625C63`). The salvo is the cannon's catch-up loop (`0x00625813`-`0x00625A1B`). The state lives on the weapon, not the trigger.
- **Planner.** A TAG pull lands `salvoCount` missiles per hardpoint at hit + `firstDelay` + k × `salvoDelay` + flight, frees the hardpoint at hit + `stickTime`, and deals nothing outside leader reach. The leader costs its `ammoCost` (1) and each swarmer its own (8) from the shared tank. The planner sets the salvo's ammo aside at the pull and, as a planner choice, holds a tag until the tank can also pay the first missile volley, since a tag no missile follows deals nothing. Chain Gun + TAG on the ISDF Scout against a Scavenger tags at 0, 4.4 and 8.8 s, six missiles each, and kills in 10.0 s, with at least 95% of pulls on the Chain Gun.
- **Live.** A terrain hit or an expired leader is a miss (no salvo, and `shotDelay` gates the next tag). Each tag field carries its own weapon's ordnance, sound and hardpoint (`tagPack`), its missile timer banks, and the weave's `readyAt` for the slot is the soonest hardpoint able to tag. A weapon switch (weave or single, `setWeapon`) keeps leaders, tag salvos and rounds in flight. Reset and a new ship or target clear them.

In the range, `sim.setWeave({ slots, switchSec, closing }, db, ammo, keep)` runs the switch. It keeps each group's cooldown and barrel, calls `decide()` every frame, passes the group to `getMuzzles(key)` and emits `onEvent('weave-fire', { key })`. It follows the current weapon with `onRaveFlash(profile)`. Rounds in flight carry on when the set changes. Entering the mode drops the held trigger like a weapon swap. All of it is range view state, not in the URL.

**Lock-on launchers.** The players' Scout meta is Laser plus Shadower: two Shadowers fit between Laser shots, and a Scout that switches beats one that fires the Laser alone. The range times the lock the way `LauncherClass` does in the decrypted engine image (`_investigation/output/bz2.asm`), in 20 Hz game turns:

- The first turn with Fire held only picks the target (`0x0061E26E`).
- Each later turn adds `float32(signature × 0.05)` through vtable `+0x16C`. A stage completes when the sum is strictly above `lockDelay / targetCount` (`0x0061E2B5`), and the excess carries into the next stage.
- The lock completes after `targetCount − 1` stages (`0x0061E31A`).
- Press to earliest shot is `turns / 20`. The lock itself completes, and the ring turns red, one turn earlier.

`lockTurns()` in `js/fx/weapon-profile.js` replays that in float32 (`lockSpec()` / `lockTurnStep()`, simulated up to `LOCK_TURNS_SIM` 4096 turns, then closed form). `lockTurnCount()` in `js/weapons-calc.js` mirrors it, and `_investigation/check_weapons_calc.mjs` compares the two on every VSR launcher against every VSR ship, building and pilot. Shadower press-to-shot times: Scout (image 3) 8 turns = 0.40 s (red at 0.35 s), Tank (2.5) 0.50 s, signature 1 is 21 turns = 1.05 s (the float32 sum of twenty 0.05 steps does not clear 1.0), signature 0.5 2.05 s, Talon (40) 0.10 s.

The live sim counts the same turns with `advanceLock(dt, sig, pickNow)`, a `lockClock` that steps every 0.05 s.

- For a launcher the press frame is the pick turn, so turn boundaries line up with the press.
- The completing turn sets `lock = 1` and `launchAt` = that turn + 0.05 s. No shot leaves before `launchAt` (single mode holds a release in between as `pendingLaunch`).
- Each turn the progress is `(stage + acc / interval) / (targetCount − 1)`. Between turns the ring and the lock bar blend the last two turns' values by `lockClock / 0.05` (`lockShown()`), as the renderer lerps the queued old and new radius (`0x005C43AA`) and colour (`0x004210CE`) by the sub-turn fraction (`[00B14E1C]`).
- The Multi-Lock keeps a pick turn per lock on the same clock: 15 turns = 0.75 s at signature 1, five locks stacked at 3.75 s.

**Fire and reload.** The engine's fire timer (`+0x4B4`) keeps counting while the lock builds, so the lock overlaps the reload (`0x0061EB23`).

- A release with a completed lock and the timer above 0 fires, clears the lock (`0x0061EAF4`) and subtracts `shotDelay` from the timer (`0x0061EB09`).
- A trigger-up turn zeroes the accumulator and the stage but keeps a completed lock (`0x0061E5E2`).
- The trigger byte is set per turn and cleared every update, so a lock completed during the reload stays armed. The missile leaves on the first trigger-up turn after the reload, even with another weapon selected, and holding Fire again first suppresses that shot. Single mode does the same (`pendingLaunch`, and `fireLocked()` sets the `shotDelay` cooldown).
- Consecutive locked shots are therefore `max(shotDelay, lock + one turn)` apart.
- While Fire is held the timer is capped at 0 (`0x0061EB2B`), so a shot held past its reload leaves on the release turn and the next comes 19 turns later. The average stays `shotDelay`, and the range keeps the exact spacing.

**Pilot release.** The engine launches on the first trigger-up turn after the lock, so a release on that turn shows the red ring for one 50 ms turn, too short to read as a lock. Nothing in the engine or the ODF sets a wait, but a pilot lets go only after seeing red. So the plan, the weapon switch and the calculator's time to kill let go `LOCK_RELEASE_TURNS` (4 turns, 0.20 s, `js/weapons-calc.js`) after the ring turns red. `lockTime()` returns it as `release` beside the engine's `seconds`, and a launcher's shots are `max(shotDelay, lock + release + one turn)` apart. The LOCK readout keeps the engine lock, and single mode leaves the release to you. Letting go of Fire during the switch's release launches on that trigger-up turn (`releaseTurn`, the engine's earliest).

**In the planner** a launcher's description (`launcherWeapon()` in `js/weapons-weave.js`) has `lock.seconds` (engine), `lock.release` and `busy` = `lock.hold` = their sum (the switch holds Fire on it), `cycle = max(cooldown, hold + TURN_SEC)`, `rank` = its reload, `reach` = `lockRange`, `homing`, and tier `estimated`.

- `priorityOrder()` ranks by `rank` when present. Ranked by its full cycle, a Shadower with a 2.05 s lock on a Bomber would lead the Laser and shut it out.
- A launcher pull is the lock's start. Its shot leaves at `shotTime(slot, t) = max(t + hold, readyAt)`, and `decide()` checks a filler against the higher-priority launchers' shot times, not their starts. The next lock may start at `lockFrom = shot + TURN_SEC`.
- When the earliest other valid pull comes before a launcher's shot, and deferring the lock behind it (that pull's ammo taken first) leaves the shot time unchanged, `decide()` returns that pull instead. A lock is then never built and let go across another weapon's pull: on a Scout the third lock starts at 2.05 s, after the Laser at 2.0 s, not at 1.70 s, and every shot and the time to kill stay the same.

**In the range** the switch's `startLock()` puts the launcher on the trigger.

- On the completing turn `holdLocked()` keeps the trigger on the lock (`weave.held`, the red 16 px ring) until `launchAt` plus the release and its reload. Then the slot fires through its own profile, muzzles and barrel (`fireArmed()`, `onEvent('weave-fire')`).
- If another pull is due first, Fire is released or the set changes, `releaseHeld()` turns it into an armed slot that still fires once reloaded, with no ring since circles need the trigger. A release or a lost lock drops an unfinished one (`dropWeaveLock()`).
- The lock range test uses `getDistance()` against `desc.reach`, as `decide()` does. `refreshWeave()` turns the centre-measured `lockRange` into the hull gap (`lockRange − targetNear`), and the notes give both.
- HUD hints: `Locking <name> N%`, `<name> locked · releases in X s` while held, `<name> locked, launches in X s` once armed, and `Reloading <name>` when the next pull, re-picked right after each shot, is the current weapon.
- The lock bar (`hud.lockBar`) fills while a lock builds and stays red with `Locked · X s` until the shot leaves, in the switch and in single mode. The pill of an armed slot carries `is-lock-armed`.
- The planner card shows `lock X s (N turns) + 0.2 s release · lock range R m`. Its notes add the lock line, a warning when one weapon alone kills sooner than the switch, and one when a launcher's lock and release never fit before the leader is due again.

A Scout-mounted Laser + Shadower at 60 m kills in these times:

| Target | Laser alone | Shadower alone | Switching |
|---|---|---|---|
| Scout | 6.0 s | 9.2 s | 4.0 s |
| ISDF Tank | 22 s | 20.3 s | 10.35 s (two Shadowers per gap) |
| Turret (signature 1) | 16 s | 18.75 s | 10 s (one per gap) |
| Bomber | 12 s | 28.15 s | 12 s (its 2.05 s lock never fits, so only Lasers fire) |
| Talon | 18 s | 24.9 s | 10 s |

On the Scout the order is Laser 0, Shadower 0.65 and 1.65, Laser 2, Shadower 2.65 and 3.65, Laser 4, with lock 1 red from 0.40 to 0.65 s and lock 2 red from 1.05 to 1.65 s. The live sim kills it with the 4.0 s Laser shot. Against a Gun Tower (H armour, signature 1) switching wins, 41.9 s against 47.35 s for the Shadower alone, whose cycle the release stretches to 1.30 s. Against the ISDF Factory the Laser cannot finish on its tank and spends the shared ammo, so the Shadower alone wins, 56.45 s against 195 s, and the card warns.

Recorded games (182 matches, `bullet_init` per shooter) run slower because players re-aim after a switch. Laser to Shadower is at least 0.50 s, median 0.80 s, against the range's 0.65 s (0.45 s with an instant release). Shadower to Shadower is 0.95 / 1.00 s, the held-trigger cap, and Laser to Laser has a median of 2.33 s over 381 Laser, Shadower, Shadower, Laser cycles.

**Time to kill with one weapon.** With the switch off, the same panel times the firing slot alone: `planWeave()` over that slot's one description, exactly the switch panel's "alone" figure.

- The notes drop the switch-only lines. When two or more mounted, timeable, ticked groups exist, one comparison line built from `weaveEntries()` reads "Weapon switch (Dragon Blast + Burst Gun): 5.36 s, 2.16 s faster", or "is no faster here" when switching does not help.
- A weapon the planner cannot time shows its exclusion reason and keeps the live kill line.
- Closing and its speed work in both modes. Switch time shows only with the switch on.
- **Reach gate.** While Closing is on, `sim.setReachGate(desc.reach)` holds a single timed weapon's trigger (its first pull, AUTOFIRE refire and MDM lobbing) until the target is within its reach. That is the planner's rule, so live and planned kills agree (Dragon Blast from 160 m: 7.53 s planned, 7.63 s live). The HUD reads "Closing · fires inside R m" while it waits. Detonating armed MDM shells is never gated. `setWeapon()` and `setWeave()` clear the gate, and with Closing off a single weapon fires at once.
- The live kill timer runs in both modes. Keys 1–5, the Distance slider, Closing and its speed replan the readout.

**MDM.** `RemoteDetonatorClass.maxCount` caps armed shells (guide default 4, max 8, and `gmdmgun` omits it). Holding Fire lobs another shell every `shotDelay` (2.0) while fewer than `maxCount` are armed.

- A fresh press with shells armed bursts them all where they lie (their ground explosion, splash within `damageRadius`), and so does the Detonate button.
- A shell that touches a ship or turret bursts as a direct hit (`damageValue`, 400 vs H) and frees its slot. A building bounces it at `BounceBombClass.bounceRatio` 0.5 and it stays armed. On the ground it bounces the same way and lies armed once a bounce leaves it under 1 m/s. A resting shell still bursts on a ship that touches it.
- That contact rule is `GameObjectClass.allowMDMCollisionDetonation` −1 (auto: a hit on a non-building), which no ODF in the database overrides. The range reads the target's own value (`target().mdmRule`, `mdmDetonates()`). Gun towers, spires, Defenders and Spikes are Vehicle-bucket craft, so a shell bursts on them. Factory, Kiln and Extractor are buildings.
- An armed shell expires at the ordnance `lifeSpan` (300 s) with its `xplExpire`.
- Changing weapon bursts every armed shell where it is, with the same ground explosion (`detonateArmed()` in `js/fx/weapon-sim.js`). That covers a weapon-switch pull of another group (`fireSlot()`), unticking the MDM or mounting another weapon on its group (`setWeave()`), turning the switch on, and a single-mode slot change (`setWeapon()`, keys 1–5 and the slot cards). Re-applying the same MDM (`sameDetonator()`) and Reset clear the shells without a burst.
- The planner bursts each shell at the other weapon's pull. `shellGap()` places it on the same flat-ground lob as `flightTime()`, and `burstDamage()` counts the ground explosion's `damageValue` inside its `damageRadius` plus the target radius (`weaveInput().burst`, read from the inlined `ExplGround` section, else the `xplGround` Explosion entry). One turn after its pull a shell is still about 57 m from a target 60 m out, outside the 50 m explosion, so a weaved MDM rarely deals damage (5 vs H when it does). A lone MDM never changes weapon, so its planned kill time is unchanged. Against a building that plan still leaves the MDM out and says so.

The Fire Detonator (`hgpackbomb2`) is the other `RemoteDetonatorClass` weapon and follows the same rules. The range has one target, so a shell that bounces off a building into another ship is not modelled.

**Damage.** The target card shows the ODF `maxHealth` as a hull bar, and each impact follows the calculator's per-hit rule.

- A direct hit is the round's own `damageValue(<letter>)` for the target's shield-or-armor class and nothing more.
- The impact explosion's `damageValue` reaches the target only when the round carries no direct value at all (splash-only ordnance), or when it landed elsewhere (ground, near miss) inside its `damageRadius`: the maximum anywhere within the radius, no falloff.
- So the Rocket Tank's Salvo Rkt (10 rockets of `damageValue(H) 90`, whose `ExplVehicle` also carries 75) takes four salvos of 900 to kill a 3,000 HP Scavenger, as the calculator says (`hitsToKill` 34, `shotsToKill` 4).
- Pulses, arcs and damage fields follow their own rules. Floating `-N` numbers project the hit point.
- A shielded target plays the `ShieldUpgradeClass` bubble (`textureName`, `scaleStart -> scaleFinish`, start / middle / finish colours over `animateTime`) on each hit.
- At zero hull the target's death explosion plays, the prop hides for `RESPAWN_SEC` (2.5 s), and it comes back full. The explosion comes from `deathExplosionStem` in `js/fx/weapon-profile.js`, shared with the Game Explorer: `GameObjectClass explosionName` if the merged entry names one (`NULL` means none), otherwise the race's `<r>explosion.odf` (then `explosion.odf`) `[Explosion] class<Type>` for the object's class sections (guide 1011-1058, 1621-1623). No VSR hull names one, so a Tank dies in `xcarxpl`, an Assault Tank in `xvehxpl` and a Hadean Tank in `xcarxpl_e`. Before, the range read `explosionName` alone, so every stock target died silently.

`js/fx/weapon-profile.js` classifies every armory weapon into one of 22 archetypes: direct fire (including pulse, anchor, magnet-shell and sniper flags), beam, arc stream, mortar, homing missile, lock-on launcher, multi-lock, steered torpedo, tag-then-salvo, popper, spray payload, remote detonation, charge, dispenser, shield, blink, image refract, radar damper, terrain expose, push field, thrust pack, damage field. Flight numbers (`shotSpeed`, `lifeSpan`, `lockDelay`, `omegaTurn`, `salvoCount`, `shotPitch`) are read from the ODF. Homing, lock acquisition and mortar gravity (`SIM_GRAVITY`, 12.5 m/s², the lobby gravity setting rather than a per-map value) are demo-grade and labelled "Approximated". Renders, sounds and straight-line ballistics that follow the ODF are labelled "Data-driven". The chip is never hidden.

**Render fidelity rules** (`js/fx/odf-fx.js`, following `docs/reference/odf-render-guide.md`):

- **Colour.** ODF colour bytes are display values (BZ2 has no colour management), so they enter three.js as sRGB (`setRGB(..., SRGBColorSpace)`) and round-trip to the same pixels. Fed as linear, they rendered too bright (`232 155 64` came out `#f5cd89`).
- **Cross-file section names.** A `file.section` name reads that section of another ODF. BZCC resolves `renderName = "shellgun_c.render"` from `shellgun_c.odf`, and the VSR Hellfire mine's `effectName1 = "hfire2.render"` is the `[render]` of `hfire2.odf`. `odf.min.json` inlines only a weapon's own ordnance and explosions, so `mergeCrossRefs()` in `js/fx/weapon-profile.js` (run by `buildProfile(entry, ordDb, db)`, `ordnanceEntry()` and `explosionEntry()`) copies any render, flash, emitter, particle or effect section the weapon's tree cannot resolve, plus everything it names in turn, from the named file under `xref.<file>.`. Names that already resolve are untouched. `sectionByRef()` reaches a borrowed section only through its own file name, and its children resolve inside it like an inlined ordnance. A file-less `effectName` (`dusttrail`, `emit_redblink`) is not a cross-file ref. `profileAssets()` preloads the borrowed sections' textures, and `scripts/build_fx_assets.py` follows the same names (`section_ref_files()`).

  The FX gate requires every such name to resolve, apart from two sections that exist in no ODF (`techno.sparkb`, `yule.sparkb`). It skips names past a `draw_multi`'s count, because the engine reads only `renderName1` to `renderName<renderCount>` (VSR's `fball2a` render lists `renderName5 = xfball1b.trailer2` past its count of 4, and no `xfball1b.odf` exists).
- **No untextured frames while loading.** `profileAssets(entry, db)` walks the weapon plus the Ordnance, Explosion and Mine entries it names but does not inline (charge `ordName#`, `leaderName`, `launchOrd`, `objectClass`, `xpl*`). When a slot is applied, `fx.preload()` warms the file caches for those stems, the target's death explosion and the shield texture. `fx.warm()` then uploads the images and compiles three effect programs (a mapped sprite, a mapped basic mesh and a vertex-coloured ribbon), lit by the scene's lights because light counts are part of every program key, so the first shots compile nothing new. The prototype materials live as long as the runtime, since disposing one drops its program and the next shot pays the compile again. Live rounds stay out of that compile: three's `compileAsync` polls each material it compiled and throws, never settling, when one is disposed meanwhile. A node whose texture is still loading stays hidden until its map lands. A section that names no texture draws untextured, as the game would. The same pass prefetches the weapon's wavs, which decode on the next user gesture, when the `AudioContext` may run.
- **Loading chip.** A `Loading visuals` chip sits at the top centre of the stage while a ship, target or effect warm is in flight. Ship and target programs compile through `ObjectViewer.warmGpu()` once their GLBs are in the scene, and the animation loop keeps running. The chip does not block Fire, Space or the slot keys. A newer scenario sync drops the previous jobs, so the chip cannot stick. Below 640px the HUD cards stack full-width at the bottom of the stage (side by side at a 16rem minimum each, they overlapped), and the reticle moves up into the open view above them.
- **Lifetimes.** `animateTime` defaults to the guide's `1e30` (hold the start values). Only `draw_bolt` (0.1) and trails (`segmentTime`) have their own defaults. A node lives:
  - `lifeTime` (or `staticTime`) when the section gives one.
  - 1.0 s, the `ParticleSimulateClass` default, as a free particle with a `simulateBase` (an explosion's `particleClass`, an emitted item).
  - as long as its round, when attached to one (`fx.attach` passes `free: false`).
  - `WeaponClass.flashTime + 0.1 s` as a muzzle-flash burst (`FLASH_EXTRA_SEC`, from the guide's `flashTime` entry: "time for the flash effect to play … + 0.1 seconds"). The flash section's own `lifeTime` caps that and never extends it. `garc_c.flash` declares a `draw_sphere` growing from 0.5 to 10 m over a 5 s `lifeTime`, and the game shows its first tenth of a second (about 0.7 m). `glaser_c.flash`'s 3.5 s, 20 m light likewise plays as a 0.1 s pulse. In the Game Explorer the flash rides its hardpoint while it lives (`fx.burst` `extra.follow`, set from `combat.js` `muzzlesOf`), so a moving hull no longer leaves it behind. The Weapons Lab passes none.

  `maxCount` (default 128) culls the oldest live node of the same section.
- **`draw_trail`** ages each cross-section over `segmentTime` through RGBA vertex colours (head = start radius and colour, tail = finish). `textureRate` repeats the texture along the trail at `TRAIL_SEGMENT_HZ`, a nominal 20 segments/s (the guide gives the rate per segment, not the cadence), and `textureSpeed` scrolls it. On `shot.kill()` the round `release()`s its trail, which drains on its own instead of popping. Tracers, sprites and geoms go with the round.
- **`draw_bolt`** is laid once per render and then only fades (`boltPath()`, cached on the node), as in the game. Re-rolled every frame, the Arc Cannon's five-bolt salvo writhed like a stream. The path follows the engine: a vertex every `segmentLength` along the straight line from muzzle to impact, each offset by `segmentVariance × sample` per axis in its segment frame (x side, y up, z along), with the muzzle and impact points exact. The offset is the same size along the whole bolt, so the Arc's `2 2 0.5` keeps every vertex within about 2.8 m of the line and 0.5 m of its step. `0 0 0` (Gauss, Blast) is a straight beam. Sparks at `segmentLength 0.2` and variance `2 2 2` get their crinkle, and the service truck's `2.0 / 0.5` repair bolt a gentle wobble. Width fade and `textureSpeed` still animate on the cached path.
- **`draw_geom`** scales the mesh by `startRadius` directly (FX meshes are authored at unit size: `g_sflash` is 1 m, `fireballORD` 6.9 m at `startRadius 0.1`) and points its local −Z along the emitter's forward or the round's velocity. Initial and Add pitch, yaw and roll apply in an inner group.
- **`draw_emit`** draws nothing itself (EmitRender is not a ColorRender). It emits on its first update, then every `emitDelay + emitDelayVar × sample`, doubled by the range (`EMIT_LOD_SCALE`, the guide's particle-LOD step). The child named by `emitName` spawns as its own class, with its own `renderBase`, `simulateBase`, `lifeTime` and emitter (forcing a nested `draw_emit` into an untextured twirl drew Hellfire's ground fire as white squares). Only a `draw_twirl_trail`'s self-emission is a puff lasting `emitLife`.
  - An `emitDelay` longer than the emitter's `lifeTime` is the ODF emit-once idiom: one child, then the emitter dies (Hellfire's `fire2` is 1.1 s on a 1.0 s `sim_dust`, and building-collapse smoke uses `1e6` on a 0.1 s puff).
  - A `draw_multi` that carries a `simulateBase` is one particle. The group steps that sim and its children ride it until it dies (Hellfire's `fire3` flame, smoke and sparks, or a mortar blast's `secondaryrender`).
  - `sim_dust` snaps a free particle onto the ground at birth.
  - The particle budget drops the oldest free sprite, never a host-attached emitter, so a mine's own chain stays up.
- **`draw_static`** emits triangles into the `innerRadius`..`outerRadius` shell every `emitDelay + emitDelayVar × sample`, each at a uniform heading and an elevation of `sample × π`. The Static Charge's `flashName` uses it, attached for the hold. Where a spark sits between the radii and how it turns are not confirmed, so both stay uniform.
- **`draw_wave`** is a flat sector of `waveSegments` quads over ±`waveAngle` (π = full circle) about the emitter's forward, `waveDepth` of the radius deep, shaded from `waveColorCenter` to `waveColorEdge` across the band. We read `waveDepth` as a fraction, the only reading under which `1.0` is the fireball's disc and `0.3` the sonic wave's ring.
- **`draw_light`** with `lensFlare` draws both `lightflare.tga` and `lighthalo.tga`. `FX_HALO_RATIO` sizes the halo against the core (the guide names the pair, not the ratio). The real point light is one slot from a fixed pool of `FX_LIGHT_POOL` (8) created with the effect runtime, so a burst cannot change `numPointLights` and recompile the ship. A full pool retargets its oldest slot, and the flare sprites still draw. Reach is not the raw `startRadius`. BZCC forces the light to 0 at that radius on top of `1/(Kc + Kl*d + Kq*d^2)`, and the pool light cuts off at half brightness of that curve (`decay` 0, so it does not blow up as `1/d^2` at the hardpoint). Fang's flash (`R` 20, `Kq` 15, red alpha 300) is therefore a small muzzle flash, and the flare sprites are capped to the same reach.
- **`draw_twirl`**: `BottomInteractsWithTerrain` defaults to true and squashes the sprite so its bottom rests on the ground.
- **`RENDER_BASES`** lists every class drawn by name. An unknown `renderBase` warns once and falls back to a sprite, and the gate fails if the corpus names a class outside the list.

**FX assets.** `python scripts/build_fx_assets.py` walks the VSR scope (123 weapons), the named weapons the armories do not sell (`library_weapon_stems()`, the same set as `weaponStemsFor().library`) and the separate ODFs those weapons name (`named_refs`: dispensed mines and payloads, leader rounds, charge ordnances, poppers' second stages and non-inlined explosions, the same set as `profileAssets`). It decodes effect textures to `data/fx/textures/` (≤256 px), copies missing wavs into `data/audio/`, and writes FX meshes that are not already model GLBs to `data/fx/geometry/`. `data/fx/index.json` records the files plus the Workshop packs the art came from, the Forgotten Enemies: Remastered packs among them. Field reference: [Data Dictionary §17](docs/DATA_DICTIONARY.md#datafxindexjson). Some `shotGeometry` names were never baked to `.msh`. They stay in `missing.geometry`, and the shot falls back to its sprite or trail render. The FX gate asserts the VSR scope only. A library weapon whose art is not in the install has it listed missing, and the range draws that render without a texture.

**Cockpits.** The range's Cockpit switch loads `data/models/cockpits/<stem>.glb`, emitted by `python scripts/object-render/convert_msh.py --cockpits`, and parents it to the camera at the origin, scaled by the ODF `cockpitScale`. The mesh is authored around the pilot's eye (`ivtank_cockpit` spans x ±1.4, y −0.84..0.89, z −2.33..0.05, and a raycast from the eye clears every direction except the dash below and one overhead strut), so the bbox centre in the index is informational, not an offset. The baked meshes do not carry the declared bank clips, so the range does not play them. Cockpit textures load through `ObjectViewer._loadTexture`, with `needsUpdate` set after the lazy assignment, because three.js ignores a `map` swapped in after material creation otherwise. Field reference: [Data Dictionary §17](docs/DATA_DICTIONARY.md#cockpits-datamodelscockpits-datamodelsindexjson).

**FX gate.** `node _investigation/check_weapon_fx.mjs` checks:

- Coverage: every VSR weapon classifies and builds, every texture, sound and geometry reachable through `profileAssets` is indexed or listed missing, every archetype is in exactly one of `AUTOFIRE` / `HOLD_ARCHETYPES`, and every `renderBase` the corpus names is in `RENDER_BASES`.
- Trigger rules, on the simulator run headlessly (`_investigation/three-node-hooks.mjs` is a `node:module` resolve hook mapping the import map's `three` / `three/addons/` to `vendor/three/`, and `fx` and `audio` are stubs that record volleys and bursts). The Arc Cannon fires five 85-damage bolts vs H inside 0.35 s per pull for 100 ammo, starts a second salvo only after `shotDelay` 2.0, finishes the salvo after an early release, and its flash bursts carry `life 0.1`. The Gauss Gun alternates barrels 0.25 s apart on a two-gun ship (`ggauss_a` fires both together). Blast stays one bolt per pull. Each of the Salvo Rkt's ten rockets lands exactly `damageValue(H) 90` with no explosion added, and a mortar shell 300 direct or splash below it.
- Spread, from a seeded generator so every count repeats run to run: the table sample (mean 0, σ 0.183) scaled per axis by `randVec`, Fang's `shotVariance 0.5` (15 rounds, yaw spread about 0.091 rad), `shotPitch` raising a round by exactly its angle, Flash Burst hitting and missing a 1 m target at 90 m, MAG stage 7 (spread 0) landing all 8 rounds on a 0.5 m target at 20 m while stage 4 scatters, the Medusa's launch spread at the engine default 0, about 50 VSR Flare puffs within 0.2 rad of vertical after `triggerDelay`, 384 Splinter rounds against one Resin round, and waver turn rates bounded by `omegaWaver` while the Swarm still homes.
- Class defaults: the range's default tables match the calculator's, and the gate fails if an invented fallback or floor creeps back into `weapon-sim.js`.
- Damage laws: the Solar Flare field (100 vs N per second from 2 s to its 10 s life), the Static Charge (200 vs H in 2 s at 15 m, nothing at 25 m whatever the target's size), the Arc Stream (about 2,400 vs H in 2 s), the Prox Mine (550 vs N at once at 20 m, quiet at 24 m), one 800-vs-H burst each for the Wasp and the TAG torpedo, and the Seeker (36 m at 30 m/s, bursting near 1.2 s). A 0.05 rad lock cone still locks a target dead ahead. An MDM shell bounces more than four times before it rests. Resin and Hellfire end on first contact, the Splinter hops before it builds, and the Snare's mines arc onto the target.
- `InitialShotDelay`: declared only on `CannonClass` / `DispenserClass` sections. The Flame Mine's weapon mine fires two 96-vs-H fireballs at 45 m, the first no earlier than the Wasp's 0.5 s `InitialShotDelay` and the second 3 s later, and fires at 170 m but not at 200 m (its `heightScale` 2 search). The Acid Cloud's first round leaves at 1.5 s, and at 2.7 s after a release at 1.0 s and a press at 1.2 s. The Wasp held as a weapon drops at 0.5 s and 3.5 s.
- Database order: the game's file order is pinned (the Flame Mine drops `fball2a` with a 20 s life, `xfbseek` deals 96 vs H, the Hadean pilot carries `egsnip_vsr_c`), so a rebuild in the old order fails.
- Renderer, run headlessly through `createFxRuntime(new THREE.Scene(), { textures: {}, geometry: {} })` (unknown stems resolve to `null` without touching the DOM). The Arc bolt's centreline has about 13 vertices for 80 m at `segmentLength 7`, runs from the muzzle to the impact point, stays byte-stable across frames, and keeps every vertex within `segmentVariance 2 2 0.5` of its 7 m step. Two bolts never share a path. The Gauss beam is straight with 17 vertices.
- Range behaviour: Fang ×2 spawns 30 rounds by 0.08 s with one `chaff` report and one `gquil` voice. `engagementReach` / `openingCentre` give the Shadower 180 m, Fang against a 38 m factory floor a gap inside its 50 m reach, and TAG a gap inside its 175 m leader. A TAG fired at 4000 m starts no salvo. The Shadower on image signature 3 shows `gshadow.3` by 0.4 s. A tag salvo survives `setWeapon(chain, …, true)`. A synthetic `OnlyOneSound` Salvo Rkt restarts its `fireSound` on each of its 10 rounds and stops the previous handle.

The calculator gate (`_investigation/check_weapons_calc.mjs`) pins `ctx.lockTime` (the signature lock times, ±0.02, and `never` for the Mini-Comet against the Archer), `ctx.engagementOf` (Shadower 200, TAG 175, Fang 50) and the shared `lockRange` default for four launchers.

**Tunables.** All viewer-side. No ODF publishes them.

- `js/fx/odf-audio.js`: `AUDIO_GAIN`, `AUDIO_REF_DISTANCE`, `AUDIO_ROLLOFF`, `AUDIO_MAX_DISTANCE`.
- `js/fx/odf-fx.js`: `TRAIL_SEGMENT_HZ`, `FX_HALO_RATIO`, `FX_FLARE_BASE` / `FX_FLARE_MAX`, `FX_LIGHT_SCALE`, `FX_LIGHT_POOL`, `SIM_SMOKE_DRAG` / `SIM_SMOKE_RISE` / `SIM_EMBER_DRAG` / `SIM_BOUNCE`, `EMIT_LOD_SCALE`, `FX_PARTICLE_BUDGET`.
- `js/fx/weapon-sim.js`: `FLASH_EXTRA_SEC` (the guide's published `+ 0.1 s`) and `FIRE_LOOP_GRACE_SEC` (one capped 0.05 s sim step). Neither is a tuning.
- `js/weapons-weave.js`: `MIN_COOLDOWN_SEC`, `CLOSE_STOP_M`, `START_REACH_FRACTION`, `SURFACE_MARGIN_M`, `OPENING_MAX_M`, `TAG_RETAG_AFTER`. `TURN_SEC` there is the SDK's turn rate, not a tuning.
- `js/weapons-range.js`: `VOLUME_KEY`, `RAVE_PEAK`, `SWITCH_MAX_SEC`, `RIBBON_RUNS`.

**Weapon-switch gate.** `node _investigation/check_weapon_weave.mjs` checks:

- Eligibility: every VSR weapon either schedules (direct fire, TAG or a single-lock launcher, with a finite cycle and reach and a per-hit value) or carries a reason. MAG, Arc Stream and Multi-Lock are refused, and so is a launcher on a signature-0 target, with the signature named. `gtagcr_c` is planned as `tag` with `busy` 0 and its leader's reach. A launcher's cycle is `max(cooldown, lock + one turn)`, its `busy` the lock plus the release, its reach `lockRange`.
- Plans: Chain Gun + TAG on the ISDF Scout at 80 m puts at least 95% of pulls on the Chain Gun. The Xares weave in range at one-turn switching is exactly Burst 0, Dragon Blast 0.05 / 0.35 / 0.65 / 0.95, Burst 1, and so on: a 20-pellet Burst every 1.00 s with 3 or 4 Dragon Blasts between (2 at a 0.25 s switch). Closing from 135 m at 30.5 m/s, only Dragon Blast fires until the first Burst at 90 m and 1.4754 s, and the kill comes later than from a 60 m start but earlier than holding fire until both are in range. The ISDF Tank's Blast fires every 2.0 s with 20 Chain Gun pulls between, and Blast, Mortar and Chain open at 0, 0.05 and 0.10 (Mortar first when listed first). Laser + Shadower on an ISDF Scout against a Scout fires Laser 0, Shadower 0.65 and 1.65, Laser 2, and kills in 4.0 s (Laser alone 6.0 s). One weapon alone matches the calculator's kill time plus flight, and a dry tank lets the Chain Gun fire on regen.
- MDM: it stops at 4 armed shells and 0 damage against the Factory but lands 400 a shell and keeps lobbing against a Scavenger. With the Chain Gun in the set, every shell bursts when the Chain takes the trigger one turn later, about 57 m out: 0 damage on the Factory from 60 m (the MDM keeps lobbing past 4), its 5 (H) splash from 40 m, and 400 at a 1 s switch.
- Live simulator in weave mode: it fires the planned order within one 10 ms step, keeps rounds in flight when the set changes, puts 20 Burst pellets out on one tick, enforces `maxCount` and detonates on a fresh press. The armed MDM shell bursts when the Chain Gun fires, when the MDM is unticked, and on a single-mode change to the Chain Gun (5 vs H from 30 m, nothing from 60 m). It clears without a burst on a re-apply of the same MDM and on Reset, and expires after 300 s.
- Fire sounds, through a recording audio stub: the Tank's Chain Gun + Blast held at 300 m plays nothing. The Chain loop starts with its first round and stops at every Blast pull and when the target leaves its reach. One Chain Gun alone plays one unbroken loop at 10 ms and 50 ms steps. A tank under one round's cost stays silent, a tank running dry ends the loop within one cycle, and the Crapier beam (`gcrapiervsr_c`) loops while it fires.
- Reach gate: one Chain Gun gated at 135 m stays idle and silent at 300 m and fires on the first step inside its reach. `setWeapon()` clears the gate, an ungated Chain Gun fires at once at 300 m, and a gated MDM lobs nothing beyond its reach.

##### History

Fixes to the range, so old notes and screenshots make sense:

- Assets: before `mergeCrossRefs()` borrowed cross-file sections, 360 names on 66 weapons resolved to nothing. Their rounds still flew and hit, but 20 rounds, 30 muzzle flashes and 298 impact-explosion particles and render children drew nothing.
- Lock-on: `lockedSound` replayed every frame while a lock was held (`lock` grew past 1, so the `lock !== 1` guard never held), which made lock tones far too loud. Leaving the cone drained the lock at 1/s instead of restarting it, and lock-on weapons opened at 45% of the missile's flight range. `fireLocked()` also skipped setting the `shotDelay` cooldown.
- Fire rate: the salvo timer reset after each round (Fang's pellets left one per frame), the Arc Cannon fired one bolt per pull, and `shotAlternate` counted both barrels as one volley (43 Gauss shots on the heavy Scavenger, not 86).
- Damage: the range added the impact explosion on top of a direct hit, so the Salvo Rkt killed a Scavenger in two salvos instead of four.
- Distance: direct fire opened the Mauler 3.5 m off the ISDF Factory's face. The target slid toward a parked ship while closing, so every round gained the closing speed (a Burst pellet carried about 99 m).

#### Community weapon packs

Weapons outside the stock BZCC / VSR database ship as one pack per creator. The Weapons Lab merges them at load, so they can be mounted on stock ships and fired at stock targets. The ODF Browser does not list them. Corpus-wide, picker-unaware, not in the pipeline cache key. `scripts/process_stats.py`, `scripts/elo.py`, `scripts/elo_commander.py` and `js/all-matches-aggregator.js` never read a pack.

| Path | Role |
|---|---|
| `contrib/README.md` | How to drop a pack |
| `contrib/<id>/contrib.json` | Manifest: `schema_version` 1, `id` (must match the folder, `^[a-z0-9][a-z0-9_-]*$`), `name`, optional `url`, `description`, `received` |
| `contrib/<id>/weapons/` | The pack as received. Any subfolders. Never rewritten by the builder |
| `scripts/build_contrib_weapons.py` | Standalone builder. Not invoked by `process_stats.py` |
| `data/contrib/index.json` | `{schema_version, built_at, contributors[]}` with paths relative to `data/` |
| `data/contrib/<id>/odf.min.json` | Pack ODFs only, same 12-bucket shape as `data/odf.min.json`, inheritance and composition refs already expanded |
| `data/contrib/<id>/fx.json` | Texture / geometry / sound map plus `missing` |
| `data/contrib/<id>/textures/` , `audio/` | Assets that came from the pack itself |

`python scripts/build_contrib_weapons.py` (`--only <id>`, `--force`, `--bz2r`, `--workshop`) parses a pack with the `scripts/odf/build_odf_db.py` stages (`parse_odf_text`, `process_inheritance`, `expand_refs`, `apply_powerup_push`, `categorize_corpus`) on top of a read-only flatten of `data/odf.min.json`. Stock names are pre-seeded as already expanded, so a pack's `ordName` / `xpl*` reference inlines the stock sections and the stock file is never rewritten. An ODF basename that already exists in the stock database is a hard failure. The builder globs `weapons/` recursively and case-insensitively. When two files share a stem, the later sorted path wins.

**`.dxtbz2` is not bzip2.** `decode_dxtbz2()` in `scripts/object-render/dds_decode.py` reads a 24-byte header (magic `!HSG`, `format`, average colour, mip count, width, height), then mip 0 as raw DXT blocks sized by a leading `u32`. `format` 1 is DXT1/BC1, 5 is DXT5/BC3, and 3 decodes as BC3 the same way DDS DXT3 does. It returns an RGBA image, downscaled when `max_dim` is set (the builder uses 256, the same cap as `build_fx_assets.py`).

**Asset resolution**, for every texture, sound and mesh stem the pack's weapons reach (`walk_refs` + `follow_dispensed`, the same walk as `scripts/build_fx_assets.py`):

1. A file in the pack (`.dxtbz2` / `.dds` / `.tga` / `.png`, or `.wav`) is written to `data/contrib/<id>/textures/<stem>.png` or `audio/<stem>.wav`.
2. Else an existing `data/fx/textures/<stem>.png` or `data/audio/<stem>.wav` is referenced, not copied.
3. Else the local BZ2R install and workshop tree are searched, and the stock asset is written into those shared directories.
4. Else the stem is listed under `fx.json` `missing` and printed. The weapon still ships, and the range draws or plays without that one asset.

Geometry is never decoded from the pack (packs ship `.xsi` names, not meshes). A stem is recorded only when `data/models/geometry/<stem>.glb` or `data/fx/geometry/<stem>.glb` already exists.

**Page merge.** `js/weapons.js` fetches `data/contrib/index.json` (404-safe: a missing index leaves the lab stock-only) and each pack's `odf.min.json` and `fx.json`. Buckets merge into the stock database, and stock wins a name collision (`console.warn`, the pack entry is dropped). `VTWeaponsCalc.init(db, reticles, { packs })` then exposes `packOf(stem)` and a `community` set on `weaponStemsFor()`, beside `home`, `other` and `library`. The VSR build-tree counts (56 / 28 / 3 / 123 / 85) do not move, because no recycler root reaches a pack weapon.

- **Weapon picker:** a `Community weapons · <name>` group, fit-filtered like the armory, with a creator chip (a link only when the manifest `url` is set). Pack stems render as plain text, not ODF Browser links.
- **Damage matrix:** appends the same weapons, adds a sortable Source column and shows one toggle chip per pack.
- **Shooting range:** receives the merged database. `mergeFxIndex` keeps stock `data/fx/index.json` entries and lets each pack's `fx.json` fill gaps only. `createAudio({ urls })` plays a pack wav from `data/contrib/<id>/audio/` and leaves stock clips on `data/audio/`. The range's credits line names the contributors.

Lamper (`contrib/lamper/`) is the first pack. Both gates cover the merge: `node _investigation/check_weapons_calc.mjs` (VSR counts unchanged, no stock-name collision, every pack weapon computes, the Lamper Machine Gun deals 7.5 per hit vs a heavy target) and `node _investigation/check_weapon_fx.mjs` (every pack weapon classifies into exactly one trigger set, and every texture, sound and mesh it reaches is indexed or listed missing).

---

## 12.1 Game Explorer

The Game Explorer (`explorer/`) puts a driven ship on a map's real 3D terrain. You fly or drive it, fire its weapons, and place ships and buildings around it. It is corpus-wide, picker-unaware and not in the pipeline cache key. Nothing it does changes a rating.

| File | Role |
|---|---|
| `explorer/index.html` | Shell, canonical topnav, import map pointing at the repo-root `vendor/three` |
| `js/explorer/main.js` | Boot, URL (`map`, `ship`, `team`, `spawn`), frame loop |
| `js/explorer/catalog.js` | Loaders for the model index, ODF database, reticles, HUD art and map registry |
| `js/explorer/world.js` | Terrain, tiles, props, liquids and sky from `_map-analysis/render/js/` |
| `js/explorer/ship-controller.js` | Catalog mesh, turret, bank poses, team colour, lights, snipe point |
| `js/explorer/physics.js` | Hover spring, tracked / walker / pilot kinematics, collision damage |
| `js/explorer/camera.js` | Pointer-lock input with chorded mouse buttons, the game's key bindings, chase camera in a view frame (arrow orbit, PageUp/Down distance), cockpit / forward first person with the baked cockpit, free look, satellite view, view zoom |
| `js/fx/cockpit.js` | Cockpit index and loader shared with the Weapons Lab range (`cockpitName` meshes in `data/models/cockpits/`) |
| `js/explorer/combat.js` | One shooting-range sim per armed unit, aim target vs hit list |
| `js/explorer/effects.js` | ODF `effectNameN` renders, `flame_N` thrust flames, engine and thrust sound loops |
| `js/explorer/units.js` | Placement, hull, gun-tower slew, sphere collisions, powerup pickups |
| `js/explorer/turret.js` | Turret and walker-head slew rates from the ODF (`slewSpecFrom`, `slewStep`) |
| `js/explorer/loadout.js` | Loadout bay and `lo` URL on the shared mount rule; WeaponPowerup pickup (`pickupFor`) |
| `js/explorer/hpbars.js` | Health labels over units and floating damage numbers |
| `js/explorer/ship-lights.js` | ODF `lightHardN` / `lightNameN` ship lights (real lights on the driven ship, bulbs on the rest) |
| `js/explorer/palette.js` | Add-object drawer: single click arms crosshair placement, double-click or + quick-adds ahead |
| `js/explorer/economy.js` | Scrap bank and one build order per producer |
| `js/explorer/commands.js` | Command menu (`` ` `` / 1-0, Tab, Space, C), unit AI orders, recycler deploy, constructor build sites and upgrades, scavengers on pools and loose scrap, in-place Deploy / Morph and the fire rule (`deployRule`), build delivery at `hp_vehicle` |
| `js/explorer/build-fx.js`, `build-look.js` | The game's Build effect (Extrude strokes, beams, sparks, Chrome) read from the builder's ODF |
| `js/explorer/loose-scrap.js` | The map's `loose_scrap` pieces and their `scrapValue` |
| `js/explorer/scrap-gauge.js` | The game's vertical scrap bar (banded red / yellow / green) |
| `js/explorer/hud.js` | Segmented hull / ammo "C" gauge, weapon pill rows, reticle, toast chip, per-key control badges |
| `js/explorer/radar.js` | The cockpit radar (3D `ihrad00` dish) and the map radar, R toggles; the shared ping contact model |
| `js/explorer/order-marks.js` | Order markers: the line and end mark for what a command click would order, flashed when it goes out |
| `js/explorer/voices.js` | Unit voices: the ODF's `CraftClass` and `FactoryClass` `*Msg` lines for the player's team, one radio at a time |
| `js/explorer/pads.js` | Pure `terrainPatch` sampling (`patchHeight`, `patchGap`) for building pads |
| `js/explorer/cheats.js`, `console.js` | The in-game console (Ctrl+`) and its `game.cheat bz*` toggles, HUD cheat tags, the win modal |
| `js/explorer/nav-search.js` | Topnav map and ship finders (combobox, pin-to-default) |
| `js/explorer/loads.js` | Load tracker: wraps same-origin `fetch` (bytes per file) and three's `DefaultLoadingManager` (images), named jobs, measured rate |
| `js/explorer/loading-screen.js` | The boot screen over the stage: steps, files downloading now, totals, finished log, Loading mode, error with Reload |
| `js/explorer/busy-chip.js` | The progress chip after boot (jobs open 300 ms or more, untagged downloads past 1 s) |
| `js/explorer/preload.js` | The faction tree from the ODF database and its background preload (2 at a time, waits while a unit is loading); the three Loading modes |
| `scripts/build_explorer_hud_assets.py` | HUD sheets, the radar dish mesh (`ihrad00.glb`), every VSR unit's `wire_*` status image, flame `splash` / `flame` art, the `bzgame_init_color` palette, the ship sound wavs, the unit voice clips (`CraftClass` / `FactoryClass` `*Msg`), the satellite-view event sounds and the cheat on / off clips, read from the game install and workshop (English voice clips only: any `bz2r_<lang>` folder but `bz2r_en` and any `radio_mute` folder are skipped) |

**Frame.** The world group is mirrored on Z like the replay's, so ships are parented in raw engine metres. The catalog wrapper puts the nose on rig-local +X, so `applyBody` uses rotation order `YZX`: heading about Y, pitch about Z (positive is nose up), roll about X (positive is left side down, since raw +Z is the craft's left after the mirror). Thrust dips the nose by `pitchThrust`, a turn banks by `rollSteer` and a strafe leans by `rollStrafe`.

**Input.** Clicking the canvas takes pointer lock. While locked, the canvas carries `.is-locked` (`cursor: none`) and `js/cursor-settings.js` adds `.is-suppressed` to the BZCC cursor sprite, so the reticle is the only pointer. The mouse is the game's open-loop analog input (`bzinput_mouse.cfg`: `BindAnalog("steer", "MouseX")`, `BindAnalog("pitch", "MouseY")`): each frame's motion, divided by the frame time and scaled by `STEER_FULL_PX_S` / `PITCH_FULL_PX_S` (900 px/s for full deflection, calibrated; the engine's axis scale at `0x6BBDE8` was not decoded), clamped to ±1. A still mouse reads exactly 0, and nothing feeds the hull's own turn back into the input, so the hull settles after a flick instead of swinging. A / D override steer while held.

The bindings are the game's own (`bz2r_res/config/input/bzinput_common.cfg`, `bzinput_mouse.cfg`, `game/bzgame_keys.cfg`). Explorer-only actions sit on keys the game leaves free (Q, B, V, G, P, L, `[` `]`, PageUp / PageDown).

- **Mouse buttons are a chorded mask.** Under Pointer Events, a second button pressed while another is held fires `pointermove` with a new `buttons` mask, never `pointerdown`. `syncButtons(e)` diffs `e.buttons` on every pointer event and acts on the edges, so a right click steps the weapon while the left button is held, and letting go of left while right is held stops fire. Mouse motion steers whatever buttons are held. The mask clears on blur and when the pointer lock is lost.
- **Drive:** W/S throttle. A/D strafe on hover and morph craft and steer everything else. E jumps. C toggles a morph tank's deploy. Ctrl+B ejects the pilot and leaves the hull empty.
- **Weapons:** LMB (`weapon_fire`) fires. The digits belong to the command menu (see Base building), as in the game. A right press (`weapon_next`) steps to the next weapon on the press; the wheel steps next / previous, one step per notch (`WHEEL_STEP_MS` debounce). Both skip groups with no weapon (`combat.stepSlot`), such as the Tank's empty Special slot. Holding the middle button (`weapon_special`) fires the Special group and then returns to the selected group.
- **Views** (`bzgame_keys.cfg`): Shift+F1 cockpit, Shift+F2 forward, Shift+F3 chase, Shift+F12 free, Shift+F10 satellite. Shift+F4 (`view.cockpit`) shows or hides the cockpit model, Shift+F5 (`view.interface`) hides the HUD. The arrows orbit the chase camera (`track_yaw` / `track_pitch`), Home recentres, PageUp / PageDown set its distance. `-` / `=` zoom and Insert resets (`zoom_factor`).
- **Volume:** `[` / `]` step the master volume by 10%, M mutes and restores. The level persists in `localStorage` `vt.xp.volume` (0..100, default 50) and shows as a HUD toast.
- **Other:** Q and B open the Add-object and Build drawers, which release the pointer. V enters the nearest friendly empty hull within 14 m. G drops the last placed card again, P opens the loadout bay and L toggles ship lights. Fire while dead respawns. R switches radars (`radar_mode`); in the satellite view it centres on the base. Ctrl+` opens the console. Esc releases the mouse, closes a drawer, cancels an armed placement or logs out of the satellite view.

**Camera.** Engine reads are in `_investigation/output/explorer_engine_reads.md`.

- **Chase.** The camera is built rigidly in a view frame: the hull's heading, filtered at `CHASE_YAW_RATE` (8/s, calibrated), plus the mouse aim pitch. The hull's terrain pitch and roll stay out of the frame. The camera, the pivot 1.2 m above the rig and the look point share one vertical plane, so the hull stays on the screen's vertical centre line through any turn. Where the terrain cuts the pivot-to-camera line the camera pulls in toward the hull (`CLAMP_SAMPLES` along the line), so a hill brings it closer instead of under the ground.
- **Reticle on the fire line.** `combat.fireLine(unit, pitch)` is the active group's mean muzzle origin and forward out to `shotSpeed x lifeSpan` (40..600 m). Hull-fixed hardpoints add the aim pitch about the hull's side axis; turret and head hardpoints already point where they aim (`ship.aimsHardpoints()`). `rig.castLine` finds the first unit (bounding sphere) or terrain hit along it, the HUD draws the reticle at that point's projection, and that point is the aim target. The turret follows the camera's centre ray, which now hits units before the terrain.
- **Zoom** (engine `0x0052987E`): `=` narrows the FOV by `fov x dt` per second down to 6 degrees, `-` widens it by `(1 + dt)` up to the base FOV, Insert resets.
- **First person.** Shift+F1 is the eye camera with the hull's baked cockpit, Shift+F2 the same camera without it. The cockpit is the ODF `cockpitName` mesh from `data/models/cockpits/` (`js/fx/cockpit.js`, shared with the Weapons Lab range), parented to the camera at the origin and scaled by `cockpitScale`, with no shadows. Shift+F4 toggles it; in the game that is a saved setting too (`[0x910030]+0xCB9`), here `localStorage` `vt.xp.cockpit` (default on), also in the HUD settings gear. A ship with no baked cockpit greys the switch out.
- **Satellite** (engine `0x0052E937`). Shift+F10 opens the view of the player team's first `CommBunkerClass` building, or the faction's own when none is placed (`ibcbun_vsr`, `ebcbun_vsr`, `fbantm_vsr`; a renderer choice, since the game needs the building). The camera orbits a ground focus at `viewDist` (clamped to `MinViewDist..MaxViewDist`, which default to `viewDist`); pitch is below the horizon and yaw 0 faces north. The arrows move pitch at 0.5 rad/s and yaw at 1 rad/s inside the ODF limits. `-` / `=` scale the zoom target by `(1 +/- 0.5 dt)` (the distance, when the zoom range is fixed), and Insert resets it. Every value eases to its target at 5/s. Zoom divides the FOV, and the near and far planes and `disableFog` come from the ODF. The view pans at `dist / zoom` m/s with the cursor at a screen edge; WASD and a left drag stand in for the game's analog pan (renderer choice). C and R centre on the player and the team's Recycler (`center_player` / `center_recycler`, the panel's Player and Base buttons), and Logout, Esc or Shift+F10 return to the previous view. The ship idles while you are in it. `DoBettyOn` plays the race's `EVENT_SOUND_10` (`abetty10` ISDF, `sbetty10` Scion; Hadean ships no `eevent.odf`, so nothing plays).

**Navbar finders.** Two topnav comboboxes (`js/explorer/nav-search.js`, mounted at `[data-xp-finder]`) pick the map and the ship.

- **Map** lists every stem in `data/render/_manifest.json` (the maps with 3D terrain), joined to `data/map-registry.json` for title, author, pools, size and thumbnail. A pick reloads (`location.assign`) with `?map=<stem>`, keeping `ship` and `team` and dropping `spawn`, so Back returns to the previous map.
- **Ship** lists every Vehicle ODF with a model and a `drive` block of archetype hover, tracked, morph or walker, so no pilots or static hulls. VSR stems rank first, the ODF stem is the secondary line, and faction chips filter. A pick swaps the hull in place at the same position and heading and writes `?ship=`.

A row's pin, or Shift+Enter, stores a default in `localStorage` `vt.xp.map` / `vt.xp.ship`. At boot the URL param wins, then the saved default, then the site defaults `vsreuronig` / `ivscout_vsr` (the ISDF Scout). A saved default that fails to load is cleared. Focusing a finder releases pointer lock, and a ship pick re-locks in the same click.

**Loadout bay.** P (unbound in the game) or a press on a HUD weapon row opens the bay (`js/explorer/loadout.js`), which mounts any weapon that validly fits the driven ship.
- **Groups come from the driven VSR ODF** (`weaponHardN` / `weaponNameN` / `weaponAssaultN`) through the Weapons Lab's parser in `js/weapons-calc.js`, loaded as a classic script ahead of the module. Every unit with a Vehicle or Pilot record gets them, so the explorer fires the VSR weapons its ODF names (`gatstabvsr_c`, `gshadowvsr_c`), not the model index's base-game loadout. Buildings keep the model index groups.
- **The mount rule is the engine's:** the weapon's `wpnCategory` equals the hardpoint's category and its `isAssault` equals `weaponAssaultN` (guide 7106-7118). Hardpoints sharing both form one group that mounts one weapon, as the WeaponPowerup mount loop fills one weapon group, combat half on combat hardpoints and the `altName` assault half on assault ones (E7, `0x005B57A0`). So the Rocket Tank's assault rocket lists the Hornet and never FAF Msl.
- **One rule for both pages:** `ctx.mountOptions(sh, hp)` (moved out of the Lab's `slotOptions`) lists the fits with a source: home (the ship's armory and stock), other (another armory: a crate or a snipe), community, library (behind the bay's "All weapons" box). Each option carries the lock badge from its profile (Image, Thermal, Radar, Multi-lock, TAG). Every group also offers Stock and Empty.
- **Deploy switches weapons:** a deployed MorphTank's `switchMask` hardpoints take the `altName` of whatever is mounted (guide 7082-7083). The Lancer's Multi Lock becomes the Wasp. The active group re-arms on deploy and on every mount; ammo is ship-wide and kept (E7 saw no ammo write).
- **One URL contract:** the explorer reads and writes the Lab's `lo` params (`CAT.flag.stem`, `CAT.flag.-` for an emptied group; `VTWeaponsCalc.encodeLo` / `decodeLo`), validated by the same rule. The bay links "Open in Weapons Lab" and the Lab's slots header links "Drive in Explorer". Placed units keep their stock loadout (renderer choice).

**Placing units.** A **single click** on a palette card arms it, closes the drawer and re-locks the pointer. A ring (`PLACE_RING_M`, 4 m) follows the reticle's terrain point, the chip reads "Click to place at the crosshair", and the next LMB spawns the unit there facing the player without firing (`rig.onPrimary` swallows the press). Esc, Q or losing the lock disarms. A **double-click** or the card's **+** button quick-adds: the unit spawns `player radius + unit radius + QUICK_ADD_GAP_M` (12 m) ahead along the nose, facing the player, terrain-snapped, and the drawer stays open. **G** (unbound in the game) drops the last placed card ahead again without opening the drawer.

- **Placement ghost.** While a card is armed, its real model stands at the ring, drawn like the game's building preview in its heavy mode: the body at `BuildingPreview_HeavyAlpha` 160/255 and a wireframe in the team colour at `BuildingPreview_WireHeavyAlpha` 127/255 (`bz2r_res/config/GamePrefs.ini`; heavy over the light mode's 31 is a renderer choice, since it reads better over terrain). Hover hulls ride at `setAltitude` and powerups at `FLOAT_HEIGHT`. The wheel (or a right click) turns the ghost 15 degrees a notch instead of cycling weapons; the placed unit keeps that turn on top of facing the player.
- **Powerups.** The palette's Powerups chip lists the ServicePowerup (`ServicePowerupClass` / `HealthPowerupClass` / `AmmoPowerupClass`) and `WeaponPowerupClass` ODFs with a model. A pod floats `PowerUpClass FLOAT_HEIGHT` (guide 5532, default 1.0) over the ground and is picked up when the player's craft touches it; it is never pushed (AI pickup is out of scope, a renderer choice).
  - A service pod adds `serviceUp` to hull and ammo (else `healthUp` / `ammoUp`, default 1000 by class label; guide 6008-6030). `apserv` gives 1500.
  - A weapon crate mounts through the engine's mount loop (E7, `0x005B57A0`, `loadout.pickupFor`): candidates are the groups whose category is the weapon's `wpnCategory` and whose combat or assault flag has a half (the weapon or its `altName` twin). One pickup fills one group with the matching half, and the mount goes into the `lo` URL like a bay mount. The engine's ranking of candidates (`0x005B5860..0x005B5956`) was not read, so we take the first group in ODF hardpoint order (calibrated). `RefreshWeaponOnly` crates only take on a group that already holds the weapon.
  - Pickup plays `soundPickup` (`pickup01` on VSR ODFs; guide default `repair.wav` / `weapon.wav`). A pod with nothing to give (full hull and ammo, a weapon no group takes) plays `soundReject` and stays. That reject test is calibrated, since it was not read. Pods can be shot (`maxHealth` 150) and die in `xpwrxpl`.

**Physics.** Hover craft run a port of the engine's own hover step (`js/explorer/physics.js` `hoverStep`; disassembly notes in `_investigation/output/explorer_engine_reads.md`, R1 round 2). The dispatcher `0x45EC00` sends `HoverCraftClass MoreLike12Physics` craft to `0x45B60B` and the rest to the default `0x45A2C0`. Each body carries a world velocity, a quaternion and a body-frame angular velocity (pitch, yaw, roll), integrated at 1/60 s. Per step, as the engine does it:
- **Inputs.** Steer, throttle and strafe are low-passed at `5·dt`; mouse pitch is direct.
- **Ground factor.** With `x = height / setAltitude − 1`, `gf = 1 / (1 + 0.25·x²)` above the set height, else 1. Everything that grips the ground scales with it.
- **Lift** along the terrain normal `n`: `12.5·n_y − LIFT_SPRING·x·n_y − LIFT_DAMP·(n·v)·gf`, only when positive (a repulsor never pulls). An ODF that sets no `LIFT_SPRING` / `LIFT_DAMP` gets the engine's 25 / 6.25.
- **Thrust** chases target speeds along the body's own front and right axes: `velocForward` / `velocReverse` × throttle and `velocStrafe` × strafe, times the land, water or airborne multipliers over the `airborneMin/MaxHeightRatio` band (the blend shape is calibrated). The gain is `accelDragStop·gf / |error|` with no input, blending to `(minThrustRatio + (1 − minThrustRatio)·gf) · tilt · accelThrust / |target|` with full input, capped at `1/dt`. So the hull approaches top speed exponentially (time constant `velocForward / accelThrust`), coasts to a stop at `accelDragStop` on the ground (`accelDragEmpty` when unpiloted, calibrated: the empty path `0x459D7F` was not decoded), and keeps only `minThrustRatio` air control. `offsetDownwardThrust` removes thrust into the ground (scaled by gf, calibrated).
- **Tilt cut.** The default path's `tilt` is `minThrustReduce + (1 − minThrustReduce)·lerp(up_y², n_y², gf)`: a hull tilted off level in the air loses thrust. Like12 uses `n_y²` only.
- **Jump** adds `accelJump·gf` along the body's up axis. `coeffDrag` adds `−coeffDrag·|v|·v`.
- **Rotation.** Pitch and roll are damped by `alphaDamp` and pulled toward the terrain normal (plus `flattenTrackNormal` on its y) by `alphaTrack·gf`. Mouse pitch adds `alphaTrack·pitchPitch·input` (not gf-scaled), so on the ground it tilts the hull about `asin(pitchPitch)` and in the air it turns the nose freely. Throttle dips the nose (`pitchThrust`), strafe and steer bank it (`rollStrafe`, `rollSteer`). Yaw is `alphaSteer·clamp(steer − ω/ωmax)` about the body's own up axis, `ωmax` blending `omegaSpin` (stopped) to `omegaTurn` (at `velocForward`).
- **Ground and hulls.** Landing below the floor bounces with `GROUND_ELASTICITY` (0.03125) above `MIN_BOUNCE_VEL` (0.5 m/s). Two hulls trade their closing speed by mass with `OBJECT_ELASTICITY` (0.125); a building does not move (guide 2471-2481).
- **Like12 sideways hover.** Because Like12 thrust follows the full body axes with no tilt cut, a Like12 craft (83 ODFs, among them the Scouts, Xares, Sentry and Missile Scout) that gets air, points its nose down with the mouse and yaws onto its side has its right axis pointing up; holding A or D then pushes it upward at up to `velocStrafe`. The Scout on its side climbs slowly (about 3 m/s) and holds position; the Bike, on the default path, falls. Nothing here is scripted: it falls out of the engine law.
- **Mouse.** Mouse X builds a yaw debt that the body's actual yaw pays down, so it holds a heading in any attitude. Mouse Y builds a self-centring pitch command (decays at 4/s, renderer choice). The chase and first-person cameras follow the hull's heading (its nose's ground track, or its up axis's when the nose points down), so a tumbling hull leaves the view level. The aim pitch for the reticle is unchanged.
- `heightLookaheadTime` (0.05 s, default path only) raises the ground read to the ground just ahead, unless that ground is a wall. `terrainLookaheadTime` is parsed but not applied: how the engine combines the ahead sample was not read.
- Tracked hulls, walkers and pilots keep their kinematic movers, on the same quaternion and world-velocity state.

Terrain contact:
- The `cell_types_map` cliff bit is pathing data, not a wall. In the corpus (probe E4, `_investigation/probe_cliff_traversal.py`), 9.1% of human craft samples sit in cliff cells, 98% of them moving, at a median 33 m/s. Tank speed holds at 26 to 29 m/s across grades of ±0.8.
- A wall is the map edge, or rising ground whose face steepness (tan of the slope, from the probe normal) or rise over run exceeds `WALL_GRADE` (2.0, about 63 degrees). It is calibrated on the same probe: under ground-hugging (< 4 m) craft moving uphill, the face steepness p99 is 0.93 for the Tank (54k samples) and 1.04 for the Scout (241k), and only about 0.25% of samples exceed 2.0. A hull still a full `setAltitude` above that ground passes over it.
- A blocked move slides along the wall's tangent (the downhill gradient, or back into the map at an edge). Hover hulls lose only the velocity into the wall. Tracked hulls and walkers keep their commanded track speed and slide.
- A contact of 3 m/s or more into the wall plays `CraftClass collideTerrainSound` (guide default `collide03`; `silence` plays nothing), at most every 0.4 s. The threshold and gap are calibrated.
- On a slope, gravity's along-slope part and the `n_y²` thrust factor slow a hover climb (the Tank keeps over half its speed up a 0.6 grade), as the engine law gives. Unit contacts separate the mesh bounding spheres (45% of the radius for hulls, 30% for buildings) and deal the guide's `(DAMAGE_SCALE x massDifference x closingSpeed - 10) x armor x shield` once per contact, with each victim's own `CraftClass` / `GameObjectClass` `DAMAGE_SCALE` (guide 1306, default 0.05; the Scout's 0.01, camera pods' 0). We cap that at `COLLISION_MAX_FRAC` (30%) of the victim's hull because the raw formula one-shots a Tank that taps a Gun Tower. The cap stays a tunable until the engine's collision path is read.

**Base building.** The Build panel (B) offers **Start base** while the player's team has no recycler: it drives the faction's Recycler vehicle (`ivrecy_vsr` / `fvrecy_vsr` / `evrecy_vsr`) onto the field 30 m from the nearest `spawn_point`. Units are ordered through the game's command menu (`bzinput_common.cfg`):
- `` ` `` opens the unit list (recycler, factory, armory, constructor, scavengers, then the rest, up to ten); 1-9 and 0 pick a unit, then its command. Tab steps back, Escape closes. Weapon groups moved to the wheel and right click, as in the game.
- **Go** waits for a left click or Space at the reticle. A scavenger sent near a free scrap pool scavenges it instead. Go, Follow and Attack stop the unit's previous order first, so a scavenger heading to a pool frees it and a constructor still driving to its site gets its scrap back.
- **Deploy** (or C with the unit selected) waits the ODF's `timeDeploy` (Recycler 10 s), then swaps the vehicle for its `DeployBuildingClass deployName` (`ibrecy_vsr` / `fbrecy_vsr` / `ebrecym_vsr`). The economy then counts the recycler: cap 40, the opening 40 scrap and its `FactoryClass` build list.
- **Build** on a recycler, factory or armory queues at it through the economy (cost charged at the start, one order per producer). On a constructor it lists `ConstructionRigClass buildItemN`, greyed out until each `requireNameN` stands. Picking one arms the building's ghost and draws its footprint cells on the terrain, green or red. A click on an all-green site charges `scrapCost`; the constructor drives there, works for `buildTime` and the building appears.
- **Scavenge** (or C) sends a scavenger to the nearest free `scrap_pool`. It parks at `deployOffset`, waits `timeDeploy` (5 s) and becomes its `ScavengerClass deployClass` extractor on the pool: +20 cap and a yellow band.
- **Follow** and **Attack** (AI command ids FOLLOW / ATTACK, guide 949-1003) wait for a click near a unit (30 m). A follower keeps 18 m behind its leader. An attacker closes to 0.8 of a 120 m engage range, holds and turns to face the target, and fires its own weapon sims once the heading error is under 0.2 rad (articulated turrets aim at the target). Scavengers and constructors can follow; only combat craft attack. Distances and gains are calibrated.
- **Stop** cancels; a constructor that has not reached its site gets the scrap back.
- **Upgrade** (constructors, `CMD_UPGRADE`, guide 830 / 983) waits for a click near an own object with a `GameObjectClass upgradeName` (an extractor, the Kiln, the Xenomator). It charges the upgrade's `scrapCost`; the constructor drives over, builds for `buildTime` (guide default 5 s) and the object is replaced in place. Extractor+ / Refinery+ (`scrapDelay` 0.5) count as upgrades: red band, +20 cap.
- **Deploy / Undeploy** for in-place deployables (`DeployableClass`: turret tanks, Guardian, Xyr Guard, artillery) and **Morph / Unmorph** for `MorphTankClass` craft, from the menu or C (C also works on the flown craft). `deployRule()` reads guide 3809-3840: `timeDeploy` / `timeUndeploy` (default 5 s), `heightDeploy`, `canAttackWhenDeployed` (default true) and `canAttackWhenUndeployed` (default false for TurretTank, true otherwise; `fvartl_vsr` sets 0). A deployable stands still from the order until undeployed and plays its deploy clip over the ODF time; fire is gated for the player ("Deploy to fire (C)") and the AI alike. An Attack order to a turret tank closes to range undeployed, stops, deploys, fires when deployed and undeploys to follow a target that leaves range. A morph switches at once and plays its clip at its own length (calibrated). Unmorphed, Scion craft drive on `HoverCraftClass`: the model index's `drive` block carries the `MorphTankClass` (deployed) numbers (guide 5032).

**Build location.** A finished factory or recycler order appears at the producer model's `hp_vehicle` node (on the ISDF Recycler's pad, 16.75 m off centre and 8 m up; on the Scion and Hadean centre platforms) and glides out to `DropoffDX` / `DropoffDZ` (default 32 m; 40 on `fbrecy` / `fbforg`) along the hardpoint's own frame, "based off the location of the hp_vehicle in the model" (guide 4170-4178). Hardpoints face local −Z in the converted models (the weapons' convention). `KickAllCraft` false or an armory pod appears at the dropoff point. The glide speed (10 m/s) is calibrated. The order is built on the ground at the build point: the first visible surface of the producer's mesh under `hp_vehicle` (`deckUnder`), else the terrain. The node itself floats above the deck (7.6 m over the ISDF Recycler's ground-level pad, 6.3 m over the ISDF Factory deck), so building at the node put units in the air. The Build effect ghost and the finished unit both sit on the deck, hover craft at `setAltitude` above it, so the unit does not move vertically when it finishes. Driving out, it follows the deck under it, then the terrain, sinking at most `DROP_DESCENT` 6 m/s off an edge (calibrated); the Explorer has no building collision, so reading the deck from the mesh is a renderer choice. A producer with a `powerCost` pauses its order while the team is short of power (FactoryClass `selectUser2Msg`).

**Build effect** (`build-fx.js`). Constructor sites, upgrades and factory orders draw the game's Build effect from the builder's section (`ConstructionRigClass`, `FactoryClass`; guide 3653-3700): `LineStartColor` / `LineFinishColor` Extrude strokes at a cut that rises over the build time, `BeamColor` beams from the builder's `hp_special`, the `BuildSparkConfig` render (`sparker`, `sparker_hadean`, `sparker_cerberi`, already in `data/odf.min.json`'s Effect bucket) through the weapon-fx runtime, and for race f (`ChromeEffect`) a chrome material instead of sparks. The values and node names are the game's. The cut follows the engine's Extrude draw (`0x596630`): a clip plane with normal (0, −1, 0) at `minY + k·(maxY − minY + 5)` over the *seated* model's bounds (the +5 m overshoot is the constant at `0x745A80`), so strokes, beams and sparks ride the hull and stop once the cut clears its top. Lines draw only within `MaxLineDistance` (250) and switch to `lineSolid` colour past `SolidColorDistance` (150), as the engine's distance LOD does (`0x59671F`-`0x59682C`; its graphics-detail scale is not modelled). The stroke shape is a renderer choice. A deploy draws no Build effect. The vehicle plays its `deploy` clip stretched to `timeDeploy`, and the building replaces it when the clip ends: "The Building is constructed after the Deploy animation finishes, and replaces this object's Handle" (guide, DeployBuildingClass). A scavenger unfolding onto a pool hands over to its extractor the same way. The ISDF Recycler's four `spotorange` lights still rise about 1.6 m as it unfolds: they sit on `front2`, the cab the clip lifts. `soundDeploy` / `soundUndeploy`, `soundBuild` (looped) / `soundFinish` and `soundPickup` play; the HUD bake vendors them.

**Loose scrap** (`loose-scrap.js`). The map's `loose_scrap` objects (`npscrx`, `scrapValue` 5) are drawn with their model. A scavenger picks up a piece within reach into its `scrapHold` (20), moves what fits into the scrap bar at once and keeps collecting until the hold is full (`doDrop` false; guide 5727-5745). An idle AI scavenger drives to the nearest piece within 150 m. Reach and search range are calibrated; `ScrapClass lifeTime` is not modelled.

**Buildings on the terrain.** A building loads seated (`cloneModelBody` `seat: true`): model y = 0 is its floor, like the replay's deployed `seatBase`, instead of the lowest vertex. When it first stands (map start, constructor finish, recycler or scavenger deploy, upgrade swap) `world.stampPad` flattens its `terrainPatch` (the model's hidden `terrain__h` surface from `data/models/index.json`, 2 m cells, null cells for sunken bays) into the terrain mesh at pad y + patch height, and blends `TerrainBlendRadius` rings outward (guide 1430; default 3, VSR sets 0; linear falloff is a renderer choice). `world.probe` reads the stamped pads, so craft ride the flat pad and the radar wireframe shows it. The pivot is the centre's terrain height + `SEAT_LIFT` 0.35 m, the replay's `STRUCTURE_GROUND_LIFT` against z-fighting. Pure sampling helpers live in `pads.js`.

**Console and cheats** (`console.js`, `cheats.js`). Ctrl+` (the game's console key) opens a one-line console that takes the keyboard until Esc; Up recalls the last line. `game.cheat bz<name>`, with exactly one space, toggles a cheat: the first time on, the next off. The engine's `game.cheat` handler (`0x4989A2`) hashes the word and dispatches at `0x4970AA` (bzfree `0xfb348232` toggles profile byte +0x4B9 at `0x497038`).
- `bzfree`: every scrap cost is 0 for the player's team (`economy.priceOf`: build cards, the build queue, constructor sites, upgrades).
- `bzbody`: the player's hull takes no damage.
- `bztnt`: the player's ammo stays full.
- `bzradar`: every detectable enemy shows on both radars, live.
- `bzall`: all four on, or all off when all four are already on. The engine's dispatcher has no `bzall` hash; it is the Explorer's shorthand.
- `bzwinner`: a win modal with a "Redeem your prize" link. Not a toggle.

Tags at the top right (FREE, BODY, TNT, RADAR) show what is on. The game's English `bzfree1/0`, `bzbody1/0`, `bztnt1/0` and `bzradar1/0` clips play on each toggle. Anything else prints "Unknown command".

**Radars** (`radar.js`). R (`radar_mode`, `bzinput_common.cfg:55`) switches between the game's two radars, remembered in `localStorage` `vt.xp.radar`.
- **Cockpit radar** (the default; `GamePrefs.ini` `Play_CockpitRadar*`): 260 x 140 at XDiff 35 on the bottom edge (drawn 1.25x, 325 x 175, a renderer choice), drawn by its own three.js renderer into a 640 x 480 target under a camera at Dist 8, Near 6, Far 10, FOV 9°, Angle 30°. The dish is the game's `ihrad00` mesh (`bakedm/ihrad00_0.75.msh`, converted by the HUD bake into `data/ui/explorer/ihrad00.glb`) with `ihrad00.dds` (`radar.png`), whose N E S W letters turn with the heading. Inside it: a wireframe of the ground every 16 m (`GridStep` 8 grids) in (0, 120, 255), sampled from the stamped terrain and rebuilt every 4 m / 0.5 s; blips at their true height relative to the ground under the player, each with a stem down to the terrain below it; range = the driven craft's `rangeScan`; no edge carets (`CaretMode` 0). The player is a white caret at the centre pointing at the heading, with a view cone: two lines to the rim at ± half the view camera's horizontal FOV (`2·atan(tan(vfov/2)·aspect)`, passed in each frame). Craft blips are round, buildings and turrets square. The dish radius that range maps to (0.74), the dish opacity, the caret and the blip size (14 px in the target) are calibrated or renderer choices.
- **Map radar** (`Play_MapRadar*`): 128 x 128 at X 30, 10 up from the bottom (drawn 1.25x, 160 x 160). Every friendly on the map shows. The north-up minimap image (`mapData.minimapRel`) placed with the same `worldRect` and flip flags the replay drapes it with; buildings and turrets as squares, craft as heading carets, the player in white.
- **Who shows** (both): own team (green) always; an enemy (red) once a friendly scanner's ping has seen it. A scanner is any friendly with `CraftClass` or `CommBunkerClass` `rangeScan` (default 200); it pings every `periodScan` seconds (guide 2058-2062; 0 = continuous). An enemy flashes where a ping saw it and fades out over that scanner's period (alpha = 1 − age / period; the freshest ping wins), and a continuous scanner keeps it solid and live. The fade shape is a renderer choice. `canDetect` false (pilots by default), `isStealth` and `ScanTeamLimit` hide objects (guide 1203, 1261, 1285).

**Order markers** (`order-marks.js`). With a unit selected, or while a command waits for a point, a ribbon draped on the terrain runs from the selected unit to what the reticle would order, with a mark at the end:
- **Go:** green line, green square at the point.
- **Scavenger Go at a free pool** (the pool the reticle locks, else one within 30 m of the point): the line locks to the pool centre and turns white, with a white ring (deploy).
- **Attack:** red line to the enemy the reticle locks, else the nearest within `PICK_M` of the point (other team), with a red ring.
- **Follow:** green. **Upgrade:** white. **Nothing valid there:** a dim grey line.
- **Link:** the friendly Space would select. A dashed green line runs from the player's ship to it, with a green ring.

Issuing the order flashes the marker and fades it over 1.5 s. `commands.resolve(point, lock)` does the picking for both the marker and `act()`, and `commands.resolveLook(point, lock)` for both the look preview and `actLook()`, on the same frame's lock. The order point is the reticle ray's first unit or terrain hit; the ray passes through the unit being ordered. The terrain mesh is cut open inside some pieces (a scrap pool's bowl), so a ray that finds no ground is walked over the height probe in 2 m steps (`orderPoint` in `main.js`). The markers are scene-space and drawn over the world (`depthTest` off), so they show in every drivable view. Shapes are a renderer choice; the colours are the user's spec.

**Controls list.** One small badge per binding, grouped Drive / Fire / Command / View / Tools (`HINT_GROUPS` in `hud.js`), inside the settings gear behind **Show controls** (`localStorage` `vt.xp.controls`, default off), so nothing covers the game view. The C badge is labelled for the flown craft (deploy or morph).

**Link by looking.** The reticle locked on a friendly the player can command (see Lock-on) shows a dashed green line from the ship to it, a dashed green ring and "Space · <name>" (`hud.js` link marker and the `link` order marker, renderer choices). That is a crewed vehicle of the player's team, or its recycler, factory or armory, but not another building, a gun tower, an empty hull or the flown ship. Space (`menu_action`) selects it, as picking it from the ` 1-0 menu does. A producer opens straight on its build list. The ring turns solid while the unit is selected.

**Ordering by looking.** While a unit is selected and no menu command waits, the reticle previews the order Space would give (`commands.resolveLook`):
- an enemy the reticle locks: Attack, red line (combat craft only)
- a free scrap pool the reticle locks, or one within 30 m of the reticle point, for a scavenger: Scavenge, white line
- anywhere else: Go, green line

Space gives the order to the unit and its group and closes the menu. Looking at another friendly draws the link line instead, and Space switches the selection. Follow and Upgrade stay in the menu. Left click still fires, so the player can fight with a unit selected. A Go, Follow or Attack picked from the menu still takes a click or Space. A building, or a unit unfolding its deploy, shows no look order. `commands.canLink` holds the link rule.

**Lock-on** (`commands.lockOn`). The order line, Space, a click and the HUD link ring read one lock, taken once a frame from the camera's centre ray (`rig.aimRay`), so the line on screen is the order Space gives. Candidates depend on the menu:
- own units Space can link to, always;
- enemies, when the selected unit has Attack;
- free pools, when it is a scavenger;
- while Attack, Follow or Upgrade waits for a target, units of that kind.

The player's ship and the selected unit are never candidates. Each candidate's miss is the angle from the ray to its centre less `atan(0.6 r / d)`, the aim assist's measure (`combat.unitUnderAim`). A unit's sphere is the one `castLine` uses; a pool's is `POOL_CLEAR_M` (10 m) at ground height. The smallest miss inside 0.07 rad and 600 m wins, the aim assist's cone and reach. A held lock stays while its miss is under 0.11 rad, unless another candidate beats it by 0.02 rad, so the line does not flicker at an edge (both calibrated).

**The menu closes after an order.** Any order that goes through closes the command menu, whether it came from the menu, Space or C: Go, Follow, Attack, Stop, Deploy, Scavenge, a deploy or morph toggle, a constructor site or upgrade, a factory build. A refused one ("Not enough scrap", "No free scrap pool", a point off the map) leaves it open. A recycler that finishes deploying hands its selection to the building and opens no menu.

**Loading** (`loads.js`, `loading-screen.js`, `busy-chip.js`, `preload.js`). The Explorer stays behind a full-stage screen until it is ready. The screen lists the boot steps (catalogs, map, weapons and effects, ship, faction models, GPU), every file downloading with its bytes, the totals with the measured rate and an estimate, and a log of finished files. It goes after the first frame and 250 ms with nothing downloading (3 s cap). A boot error marks its step, shows the message and offers Reload. After boot, a chip at the top left names each load the game waits on ("Start base: Recycler", "Adding …", "Building …", "Deploying …", "Loading <ship>") with its files, while the game keeps running. A unit that turns into another (a deploy, a scavenger on a pool, an upgrade) loads the new model first and retires the old one in the same tick, so there is no frame with neither; the vehicle holds its unfolded pose and the order reads "Deploying (loading model)" until then. The model an order will need starts downloading when the order is given (deploy, scavenge, site, upgrade, a queued factory build). The player's faction tree (from the Recycler through `deployName`, `deployClass`, `buildItemN` and `upgradeName`; about 35 models, 3-10 MB of GLB) preloads per the Loading setting (`localStorage` `vt.xp.preload`, on the boot screen and in the settings gear): Play sooner (default) loads it in the background once the screen goes, Load everything first holds the screen for it (Play now skips the wait), and Data saver loads models only when needed. Below 1 MB/s with no saved choice, the screen notes the slow connection. A ship swap to another faction preloads that faction too.

**Esc pauses sound.** Esc, or the pointer lock ending without the Explorer releasing it (`releaseLock()` clears `lockWanted` first), sets the master gain to 0 and shows "Sound paused (Esc)". Locking again or a click in the view restores it. `vt.xp.volume` is untouched, and M / `[` / `]` keep working under the pause.

**Voices** (`js/explorer/voices.js`). Units on the player's team speak their ODF's AI Unit Messages (`CraftClass` `*Msg` keys, guide 2319-2398), and a producer its `FactoryClass` lines (guide 4113-4123):

| When | Line |
|---|---|
| Selected | `selectWaitMsg` idle, `selectGoMsg` on a Go or heading to a pool, `selectFollowMsg`, `selectAttackMsg`, `selectPickupMsg` collecting scrap, `selectDeployMsg` unfolding, `selectUser1Msg` a constructor at work |
| Go / to a pool | `goMsg` / `goObjectMsg` |
| Follow | `followMsg`, or `followMeMsg` when it follows the player |
| Attack | `attackMsg`; `killedMsg` when the target dies |
| Stop | `stopMsg` where the ODF has one (only `fvscav`; not in the guide), else `holdMsg` |
| Deploy (recycler) | `user1Msg` on the order, `deployedMsg` when the building takes over |
| Deploy or morph toggle | `otherMsg` on the order, `deployedMsg` / `packedMsg` when it finishes |
| Constructor site / upgrade | `user1Msg` / `user2Msg` |
| Producer told to build / done | `FactoryClass` `reloadMsg` / `rescueMsg`; the new unit stays quiet |
| Placed, quick-added, Start base | `selectWaitMsg` |
| Dies | `diedMsg` (never the player's ship) |

A missing `select*` line falls back to `selectOtherMsg`, a missing order line to `otherMsg`, and `followMeMsg` to `followMsg` (guide). A key set empty is silent, not a fallback (`ivtank_vsr` `user1Msg ""`). A selected producer reads `selectUser1Msg` (building), `selectUser2Msg` (short of power) or `selectWaitMsg` from its `FactoryClass`; the VSR producers set none, so they stay quiet. Renderer choices: lines play 2D on the master volume like a radio call, one at a time (a new line cuts off the one still playing), the same clip again within 0.3 s is dropped, and a group order speaks once, from its lead unit. The HUD bake vendors every clip a VSR Vehicle or Building names in those keys, English only (see the file table); `eivturr07`, `fsent01j` and `svhrazvb` are found nowhere and stay silent.

**Top bar: base panel and unit groups** (`js/explorer/group-bar.js`, `js/explorer/groups.js`). The game's `bzgame_base.cfg` BasePanel and `bzgame_group.cfg` GroupPanel, drawn to their reference pixels (`Pos(5, 5)`, 232 + 5 + 398 px wide, 54 tall) and scaled with the HUD; the strip is centred (renderer choice).
- **Base panel:** the team's power balance (`%+d`, supply minus demand), Nav `~`, and slots 1-3 for the team's recycler, factory and armory, each with a HULLGAUGE health light. The cfg gives all three slots `icon_base_recy`; slots 2 and 3 show the factory and armory icons (renderer choice).
- **Groups F1-F10:** each button shows its first unit's icon (`unitIcon`, else `icon_<baseName>`, guide 1164-1166, baked by `scripts/build_explorer_hud_assets.py`; a missing icon shows the unit's name) and one 2 x 5 light per unit, green / yellow / red by health. Ten units per group (ten lights).
- **Who goes where:** a recycler vehicle goes to F1 (VSR `strategy02.cpp:955`, `SetGroup(Recycler, 0)`). Every other vehicle, turret or pilot on the player's team goes to its best group, the first non-full group of the same ODF, else the first empty one (`ScriptUtils.h` `SetBestGroup`; VSR calls it for built, spawned and undeployed units, `bz1helper.cpp:2021, 2552`, `undeployhelper.cpp:224`). Buildings, empty or occupied hulls and the flown ship are in no group; a hull the player leaves goes back through the same rule. The SDK says `GetFirstEmptyGroup` looks only at groups 1-6 in TeamPlay; the Explorer has no teamplay and uses all ten (renderer choice).
- **Build fill:** a recycler or factory order shades the icon of the group its unit will join, draining as it builds (the group is predicted with the same rule; renderer choice, the engine's build-to-group link was not read).
- **Keys** (`bzgame_keys.cfg`): F1-F10 select a group (again to deselect), opening the command menu on its first unit; Go, Follow, Attack, Stop and Deploy (C) go to every unit in it. Ctrl+F1-F10 moves the menu's selected unit into that group if it has room. Clicking a button selects too. While the Explorer is open, F1-F10 no longer reach the browser (help, reload).

**Power** uses each object's `powerCost`, else its class default: PoweredBuilding and every class under it (factory, armory, comm bunker and tower, barracks, supply depot, shield tower, jammer, tech centre, teleportal, motion sensor) draw 1 (guide 5401-5411), the recycler 0 (5589), a power plant gives 3 and a power lung 1 (5480-5489), and a gun tower (TurretCraft) draws 1 (6751). Most VSR buildings leave `powerCost` to the class, so before this fix the Explorer counted VSR power plants and factories as 0. A team short of power pauses powered production and stops its gun towers firing.

Site legality follows `buildRequire` (guide 1665-1690, 1966-2002; class defaults when the ODF is silent: power plants, powered buildings, silos and comm towers need the base, turrets adjacency, everything flat ground). A footprint cell is red when the map's own `cell_types_map` marks it cliff, water, building, lava or sloped (the game's build-grid bits), or when it lies under a standing building or within 10 m of a scrap pool. B also needs the site within 250 m of the team's recycler and A within 60 m of one of its buildings. Calibrated, not read from the engine: the footprint (cells overlapped by 0.6 of the building's radius), the base and adjacency distances, the AI steering and the 7 m arrival radius. The units drive through the same physics as the player.

Regen starts with the team's first planted pool (`regenStep`): until a scavenger plants one, the recycler's 40 seed and loose scrap are all there is; after that regen runs at the band rate even if every pool is lost. This follows the user's description of the game, not an engine read. The Build drawer repaints only when what it shows changes, so its buttons survive a press.

The **scrap gauge** follows `bzgame_scrap.cfg` (left edge, above the radar, width 22): banded from the bottom by upgrades (red), extractors (yellow) and the recycler (green), 20 scrap a tick, with the count beside it. It reuses the replay viewer's `paintMeter` banding.

**Weapons.** Each armed unit owns a shooting-range sim. Its hit list is every live unit (`getTargets`). Its aim target (`getAimTarget`) is the enemy within `AIM_ASSIST_RAD` (0.07 rad) of the reticle ray, else a ghost point where the ray meets the terrain. The `UNIT_ONLY` archetypes (launcher, multilock, targeting, torpedo, missile) get no ghost, so lock-on weapons only ever aim at real units. For the player, the ray is the fire line (see Camera).

- **Hardpoint-true fire.** The player's sim runs with `fireAlong: 'hardpoint'` (`createRangeSim` option, off by default): a round without gravity leaves along `muzzle.forward` through the weapon's own `shotVariance` / `shotPitch` cone, with no lead and no pull toward the aim target, so it goes where the reticle shows. The mouse aim pitch turns hull-fixed hardpoints about the hull's side axis (`unit.aimPitchDeg`, calibrated: the engine's launch matrix, E1, was not read). Turret and head hardpoints already point where they aim. Lock weapons still steer to their lock, and gun towers and the Weapons Lab range keep leading their targets.
- **Lock pick.** For the `LOCKING` archetypes (launcher, multilock) the target is picked each frame: the T-pinned unit first, else the live unit inside `lockRange` and inside `coneAngle` of the fire line, smallest angle first, that passes the weapon's own `TeamFilter` (guide 7594-7595: 0 all teams, the default; 1 same team; 2 allies, which here means same team, since the explorer has no alliances; 3 enemies; 4 not the same team). So the Shadower and the Hornet (3) never lock a friendly, while Multi Lock (0) does. `targetDescr` passes each unit's `imageSignature` / `heatSignature` / `radarSignature` (guide 1590-1597, default 1.0), so lock times scale as in the Lab and a signature of 0 never locks. When the filter turns away the unit under the reticle, the hint names the rule ("Shadower Msl locks enemies only"). Multi Lock stacks its locks on the one picked unit; spreading them over several units would need a sim change.
- **Lock HUD.** The sim's lock rings (`js/fx/lock-rings.js`, shared with the range's `paintLockCircles`) centre on the target's `hp_com`, else the hull centre, and its hint sits 40 px under the reticle. T (`frontal_target`) pins the unit nearest the fire line inside 0.35 rad, or clears the pin. A TAG Cannon's stuck tag puts a diamond on the tagged unit until its salvo is spent (`combat.tagOf`; renderer choice).
- **Teams.** After the first spawn the palette defaults to the player's opponent, so a fresh placement is a valid target for a `TeamFilter` 3 weapon.
- **Turret slew** (`js/explorer/turret.js`). Turrets and walker heads turn at the ODF's rates instead of snapping: `AssaultTankClass` / `AssaultHoverClass` `yawRate` / `yawAlpha` (rad/s, rad/s², defaults 2.0 / 5.0; the Rocket Tank's 2.0 / 5.0 turn 90 degrees in about 1.19 s), `pitchMin` / `pitchMax` and `pitchFilter`; `TurretTankClass` (pitchFilter default 10, engine 0x490dd0), `TurretCraftClass` and `ArtilleryClass` `omegaTurret` / `alphaTurret`, `yawMin` / `yawMax` and the weapon-pitch window; the `WalkerClass` head's `headYawRate`, `min/maxHeadYaw`, `min/maxHeadPitch` and `headYaw/PitchFilter` (guide 3085-3194, 6817-6899, 6993-7016). Yaw runs at the rate with the acceleration ramp and brakes to stop on the bearing; pitch and the walker head close a first-order filter. The controller shape is calibrated, since the engine's was not read. The player's turret slews toward the camera's centre ray, so the reticle (drawn on the fire line) trails a fast mouse turn. Gun towers use the same law at their `omegaTurret` / `alphaTurret`.

Lobbed rounds follow the reticle ray. The player's unit carries `directLob`, which `combat.arm` passes to the sim as `lobDirect`, and a gravity round then fires along `normalize(target - muzzle)` lifted by `shotPitch` instead of solving the lob. For the `LOBBED` archetypes (mortar, popper, spray), `aimTargetFor` aims at a ghost `AIM_RAY_FAR` (400 m) down the ray, so pointing up lobs far and pointing down drops short, as in the game. The range and gun towers leave `lobDirect` off and still solve the lob.

A direct hit uses the round's own `damageValue`. A sniper round inside `killRadius` of `hp_eyepoint` ejects the pilot. Gun towers slew through `js/explorer/turret.js` at `omegaTurret` / `alphaTurret` inside `yawMin` / `yawMax` and their pitch window, and fire once the error is under `TURRET_FIRE_ERR`.

- **Turret aim** (`js/fx/turret-aim.js`, `js/fx/aim-limits.js`; shared by `/models/`, the Weapons Lab and the Explorer).
  - *Joints.* `turretName1` is the yaw joint and every later `turretName` is a pitch joint (guide note; the engine builds a pitch controller from index 1 on, 0x48dd99 / 0x3ce38f; at most 8 names, 0x457346). A walker head does both. The models index carries them as `parts.turretNodes` / `parts.pitchNodes` / `parts.head`, so a declared `hp_eyepoint` or `hp_light_1` under the head pitches once and never yaws twice.
  - *Base pose.* The aim composes on the joint's current pose, whatever the mixer put there (bind, the deploy clip, bank clips): `joint x Ry(yaw)` / `joint x Rx(pitch)` (head `joint x Ry x Rx`). The joint controller copies the joint matrix and turns in the joint's own frame (0x536428, apply 0x5365da / 0x5365eb). The animated base is inferred: the game's deployed Turret aims level. Positive pitch raises the muzzle.
  - *Wrapper node.* The aim never writes the joint. `bindAimJoints` inserts `<joint>__aim` between each joint J and its parent, and `applyAim` (every frame, after `mixer.update`) sets it to `J x R x J^-1`, so the parent sees `J x R`. three's mixer writes a property only when its own output changes (`PropertyMixer.apply`), so a held last frame stops writing: an earlier rig that reset joints to bind each frame tipped the deployed Turret's head straight up and snapped the Guardian's gun arms back to 45 deg once the deploy clip ended.
  - *Deployed bank clips.* A deployed unit plays only its own `forward2` / `neutral2` / `reverse2` (morph tanks). A deployed turret has none and cannot move, so it holds the deploy clip's last frame (the travel `neutral` would fold the Guardian's arms back).
  - *Limits* (`aimLimitsFrom`, degrees, `null` = free):

    | Class | Pitch | Yaw | Source |
    |---|---|---|---|
    | AssaultTank / AssaultHover | `pitchMin`..`pitchMax` (rad, signed, default ±0.5) | `yawMin` / `yawMax` | engine 0x426513 |
    | Walker head | `minHeadPitch`..`maxHeadPitch` | `minHeadYaw`..`maxHeadYaw` | ODF, degrees |
    | Every other turret, and the player's reticle | `-MinWeaponPitch`..`+MaxWeaponPitch` | `yawMin` / `yawMax` (TurretTank, TurretCraft) | both default `+weaponPitch` (0.5; PersonClass 1.0), 0x43d474 / 0x43d4c0; Min negated, 0x48de0a; reticle 0x43a567 |

    Examples: Rocket Tank −11.5°..+57.3°, Assault Tank VSR −5.7°..+51.6°, ISDF Turret VSR −57.3°..+85.9°, Gun Tower VSR ±103°, Mauler head ±30° pitch / ±80° yaw. No VSR ODF sets `yawMin` / `yawMax`.
  - *Explorer.* Each unit takes its own ODF's limits (`ShipController.setAimLimits`), so a VSR variant differs from the mesh's primary ODF. The mouse aim pitch (`rig.setAimPitchLimits`) is the driven unit's window; −25°..+45° only when the ODF gives nothing.
  - *Gate.* `node _investigation/check_turret_aim.mjs` plays each `deploy` clip through a real `AnimationMixer` (LoopOnce, clamped, 2 s of hold, aim applied every frame) and checks: every aim joint holds the clip's last key; the aim at zero leaves the clip pose untouched; the deployed gun is level, and the ISDF Turret's and Guardian's face where they faced folded; the yaw axis stays within 2° of hull up; positive pitch raises the muzzle (within 1° where the pitch axis is level); nothing yaws twice; Rest restores bind; Python `parts.aim` equals JS `aimLimitsFrom`; spot limits match.

**Damage and destruction.**
- **Death explosion.** A unit that dies plays `deathExplosionStem` (see the Weapons Lab range: `explosionName`, else the race's `explosion.odf` class: hover and air craft `classCraft`, tracked and walkers `classVehicle`, powered buildings `classBuilding`, other buildings including the gun tower `classStruct`, people `classPerson`) with its `explSound`. Its `damageRadius` / `damageValue(N..A)` reaches every other live unit inside it, by armor or shield letter (the calculator's max-within-radius rule), so a blast can chain. `kickRadius` / `kickVeloc` / `kickOmega` push the units inside that radius away from the blast and spin them (`physics.kickBody`). The added speed is capped by `GameObjectClass MaxPostExplosionVelocity` (guide 1433: default 250% of `velocForward` for tracked hulls, 50 m/s otherwise; no VSR ODF sets it). Full strength inside the radius and the spin's sense are calibrated. Examples: `xcarxpl` 15 m / 50 N, kick 30 m 3 m/s 2 rad/s; `xvehxpl` 30 m / 100 N, kick 60 m 5 m/s 3 rad/s.
- **Splash and self-damage.** The sim's `getSelf` option adds the shooter to every splash list but never to contact tests. With a target list, a direct hit's explosion also reaches the other units in its radius; the struck unit keeps the calculator's rule (its round's own value, no explosion on top). The corpus confirms that splash hurts its own shooter (E5: Shell Gun 209 self-hits, Splinter, MDM Mortar, Plasma Cannon).
- **Damage smoke.** Craft below 50%, 25% and 12.5% hull carry `CraftClass damageEffect1..3` (guide 1625-1631, default `dmgvhcl1..3`; Hadean `dmgvhcl_e*`, Cerberi `dmgvhcl_c*`), and `damageEffect4` burns on the wreck for its 6 s. Only the deepest stage plays, and it sits at the hull centre (renderer choices: the engine's attach point and stacking were not read).
- **Health bars** (`js/explorer/hpbars.js`; a renderer choice, the game draws none). A label over every other living unit inside the driven ship's radar range (`CraftClass rangeScan`, else 300 m) shows its name and a hull bar banded like the replay's `applyVitalBars` (green above 50%, yellow above 25%, red), with its team colour underneath. Hits on those units float their damage like the Weapons Lab range. The settings gear toggles them (`localStorage` `vt.xp.hpbars`, default on); Shift+F5 and the satellite view hide them.

**Effects and sound.** `effects.js` reads `GameObjectClass.effectNameN / effectHardN / effectFlagsN / effectMin|MaxVelocityN / effectMin|MaxAltitudeN` and attaches the named render through `fx.attach`, following the hardpoint each frame (`dusttrail` under ISDF hovers, `engglow_e.small` on the Hadean tank's `flame_N` nodes, `dusttrail3` on tracked hulls). `setOrigin` places the render at once rather than at the next `fx.update`, which has already run that frame, so it sits on its hardpoint from its first frame. A cleared bit 9 plays the effect only while a movement input is pressed, which is how every hover dust trail is authored. `createFxRuntime` takes an optional `groundY(x, z)` so `sim_dust` lands on the terrain. `soundThrust` loops at `(11025 + 5000 x thrust) / nativeRate` with gain `0.4 + 0.4 x thrust` (the guide's `THRUST_PITCH_*` / `THRUST_VOLUME_*`), and tracked hulls loop `engineSound` and `treadSound`. Native sample rates are `sound_rates` in `data/ui/explorer/index.json`, written by the asset script, which also vendors the ship wavs into `data/audio/`.

**Engine flames.** The engine draws thrust flames itself, outside `effectNameN`. `parseFlameDefs` reads `flameNameN` / `flameTextureNameN` / `flameSpriteNameN` (N = 1..16) from the `GameObjectClass`, `CraftClass`, `HoverCraftClass` or `MorphTankClass` section, with the guide defaults `flame_N` / `trail.tga` / `splash.0`. Every catalog GLB keeps its `flame_N` nodes (the ISDF Tank has `flame_1` / `flame_2`, the Hadean tank four).

- Each node gets two crossed additive quads along node-local +Z (the rear), tapered by `FLAME_TAPER`, faded by vertex colour and textured with the vendored `trail.png`, plus a `splash.png` sprite at the nozzle. The asset script decodes `splash.dds` / `flame.dds` from `baked/Effects/Textures` into `data/ui/explorer/` (`files.splash` / `files.flame`).
- Length is `FLAME_LENGTH_RADII` (7) nozzle radii at full forward throttle, `FLAME_REVERSE_FRAC` in reverse, `FLAME_STRAFE_FRAC` on a strafe, `FLAME_IDLE_FRAC` at idle and zero on an unpiloted hull, smoothed at `FLAME_SMOOTH` with `FLAME_FLICKER`.
- The nozzle radius comes from the node's parent mesh, clamped to `FLAME_NOZZLE_MAX_FRAC` of the model radius so a flame node parented to the whole hull does not read the hull as its nozzle. The flame takes the trail texture's own colour (a grey sprite drawn additive), untinted: nothing in the ODFs or the game configs tints it, and the engine read (E3) found that the `flame_%d` / `trail.tga` / `splash.0` strings belong to the scrap extractor, not to craft engines. All `FLAME_*` lengths, widths and brightness are **calibrated**, because the ODF carries none and no engine law was read.

**Ship lights.** `ship-lights.js` draws the ODF's hardpoint lights as the models index resolves them per model (`lights`: hardpoint, spot or point, colour, range, attenuation, cone, and `onlyWhenPiloted` from `LightsOnlyWhenPiloted`; `lightHard1` is engine-read). The driven ship carries real three.js lights, so its headlight lights the terrain ahead. Other hulls show only the bulb and burst sprites, since a real light per hull would add a light to every lit shader (renderer choice). Intensity, the attenuation fit, the 0.14 rad down-tilt and the sprites are the models viewer's (`js/models-viewer.js` `SHIPLIGHT_*`), so the two pages agree. A light marked `onlyWhenPiloted` goes dark once a hull has no pilot (ejected or sniped). In first person the driven ship's bulb and burst sprites hide with its hull, since they would hang in front of the eye; its real lights stay on. **L** (unbound in the game) toggles them, stored as `localStorage` `vt.xp.lights` (default on).

**HUD.** `hud.js` lays the cockpit out from `bz2r_res/config/game/bzgame_weapon.cfg`, coloured from the harvested `bzgame_init_color` palette (`--vt-xp-*` custom properties with theme fallbacks).

- **Radars:** see Radars above (`radar.js`); the HUD only hosts them.
- **StatusPanel:** 5 px left of the weapon column (about 181 px in from the right). It is the left half of a wide oval, `GAUGE_RX` 108 x `GAUGE_RY` 40 in a `GAUGE_W` 164 x `GAUGE_H` 90 box (`ellipseArcPath`, `stroke-dasharray` ticks), where the game's is 90 x 90. `GAUGE_OPEN` 90 ends the arc at 12 and 6 o'clock. Hull fills the top half (HULLGAUGE green / yellow / red) and ammo the bottom (AMMOGAUGE blue). Each fill is anchored at its open end and drains back from 9 o'clock, so the dash ticks stay put, and the numbers sit right of the open ends. `.vt-xp-gaugepanel` is the same box in scaled px, so one viewBox unit is one px.
- **WeaponPanel:** the game's 128 px widened by 12 / 9 for the larger font. Pill rows 3 px apart span the arc's 93-unit height (`GAUGE_CY` ± (`GAUGE_RY` + half the 13 px stroke)): three rows are 29 units tall, four 21, five 16.2, and one or two stay at 29 and centre. `paintWeapons()` sets `--vt-xp-wpn-rows`, and `css/game-hud.css` derives row height, radius, padding, badge and font (9 to 12) from it. A row shows a hardpoint-icon badge, the weapon name and shots left: the active row filled gauge green, the rest translucent dark, an empty hardpoint dimmed with a circled-cross glyph.

- **StatusIcon:** the driven hull's status image, 128 x 128 at RIGHT -5, BOTTOM -80 in the game (5 px over its 70 px weapon panel); ours sits 5 px over our taller panel. The image is the ODF's `unitStatus`, else `wire_<baseName>`, with `baseName` defaulting to the ODF name (guide 1159-1168); a deployed MorphTank asks for the same name with `2` appended (guide 5034). `statusWireOf(odf, data, deployed)` in `hud.js` resolves it. `scripts/build_explorer_hud_assets.py` harvests every name a VSR ODF asks for, in the game's search order (67 found: the stock and workshop craft; buildings and powerups name none that exist), into `data/ui/explorer/wire_*.png` and `index.json` `wires`. A hull whose image is missing shows none.
- **Target View** (`GamePrefs.ini` `TargetView*`): the current target (T-pinned, else the lock, else the unit under the reticle) rendered into a 0.25 W x 0.25 H viewport at x = 0.75 W - 10, y = 60 screen px, through `renderer.setViewport` / `setScissor` after the main pass, reusing that frame's shadow maps. The game's framing was not read, so the camera is **calibrated**: on the player's side of the target, 3.2 hull radii out (at least 8 m) and 0.9 radii up, looking at its `hp_com`, 40-degree FOV. It shows while a target exists, outside the satellite view and with the HUD on (renderer choice; the game binds no key to it), with a thin frame (renderer choice). The settings gear toggles it (`localStorage` `vt.xp.targetview`, default on).
- **Per-frame cost.** The weapon rows rebuild only when a group, its weapon, the active slot or a shot count changes. `units.living()` returns one shared array, rebuilt only when the list changes or a member dies (callers must not mutate it).

`hud.toast(text)` is the transient centre chip (volume, quick add, placement). The settings gear (top right) holds the cockpit, health bar and target view switches. In the satellite view the radar, gauge and weapon panel give way to the `bzgame_satellite.cfg` panel: Base, Player and Logout stacked 20 px in from the bottom right at -100 / -60 / -20 px, with the satellite building's ODF named at the bottom centre. Shift+F5 hides the HUD (`.is-hidden`). `window.__xp` is a read-only debug handle for headless checks (`units`, `world`, `combat` with `shotsOf(id)`, `rig`, `palette`, `economy`, `effects`, `hud`, `setVolume` / `getVolume`).

**World lighting and fog.** `world.js` builds the world with the shared `_map-analysis/render/js/atmosphere.js` (§12.2) in this order: `resolveAtmosphere(mapData)`, `applyEngineLights` (with `mirrorZ` for the reflected world group), `applyTerrainMaterial` on the game-tile floor only, `attachSky`, `applyEngineFog`. The explorer camera is always in the world, so the exact engine fog and the `visibilityrange` clip are always on (`opts.fog === false` is the headless escape hatch). `syncSky()` advances the sun with wall-clock time (`updateSun`) and moves the sky's sun sprite with it. Sun shadows (`_map-analysis/render/js/shadows.js`) are on unless `?shadows=0`, with terrain, props and ships casting. First person (Shift+F1 / F2) hides the hull and its light sprites from the view and keeps the hull casting, so the ship still shades the ground.

**Gate.** `node _investigation/check_explorer_physics.mjs` covers the physics (settle height, top speed, coast-down, the Tank's airborne ratios, a cliff cell crossed, a cliff-flagged 0.6 hill climbed at full speed, a steep wall slid along at 30 degrees and stopped head-on without tunnelling, turning off it, a 40 m crest flown as an arc no faster than g, a tracked hull sliding, the map edge, the Rocket Tank turret reaching a 90-degree bearing in the time `yawRate` / `yawAlpha` give and never faster than `yawRate`, the walker head limits, per-ODF `DAMAGE_SCALE` (Scout 0.01, Tank 0.05), the death-explosion resolver (Tank `xcarxpl`, Assault Tank and walker `xvehxpl`, gun tower and Recycler `xbldxpl`, Hadean `_e`, Talon `xairxpl_c`, camera pod none), the explosion kick on a body, orientation axes with thrust pitching and never rolling, analog steering, the collision formula and relative-velocity rule), effect-flag gating and resolution for the ISDF dust trail and Hadean engine glow, the thrust sound laws, `getTargets` vs `getTarget` with one target, the `lobDirect` mortar (within 2 degrees of a ghost 30 degrees up, while the default sim lobs above it) and the flame defaults (`flame_1` / `trail.tga` / `splash.0`, with `flame_1` / `flame_2` in the Tank GLB). `node _investigation/check_explorer_view.mjs` covers the camera rig on a stub DOM: chorded buttons (a right press as a `pointermove` with `buttons` 3 steps the weapon once and keeps fire held; `buttons` 2 stops fire; motion steers with right held; middle holds `weapon_special`), the hull on the vertical centre line through a 2.5 rad/s turn, the zoom law (floor 6 degrees, capped at the base FOV, Insert resets), the Relay Bunker satellite view (300 m, pitch 1.0, FOV / 1.5, far 1000, fog off, pitch clamped to 0.75..1.5, zoom to 1..3, pan at `dist / zoom`, logout restoring far, fog and FOV) and the Shift+F4 flag, plus the StatusIcon rule (Tank `wire_ivtank` from `baseName`, `unitStatus` overriding it, a deployed Lancer asking for `wire_fvarch2`, and the stock hulls' images all harvested). `node _investigation/check_weapons_calc.mjs` also checks the pickup rule: a FAF crate fills a Rocket Tank rocket group with a FAF half, the Tank (no rocket hardpoint) rejects it, a Splinter crate fills the Tank's mortar group, and a crate for the held Minigun reports `same`. `node _investigation/check_weapon_fx.mjs` checks that `fireAlong: 'hardpoint'` sends an AT-Stab round along the muzzle with an enemy 3 degrees off it, and that the default gunner aims at that enemy. It also checks explorer splash: a Plasma Cannon round that strikes unit A also reaches unit B 4 m away through its `xplascar_c` explosion, a round striking 6 m out reaches its own shooter through `getSelf`, and a shooter 40 m away takes nothing. Input, flame growth, placement, lock-on, the TAG marker, ship lights (the Tank's spot aims along the nose, an ejected Scout goes dark, L persists) and the HUD shapes were verified headless over CDP against `http://127.0.0.1:8765/explorer/` with a faked `pointerLockElement`. The physics gate also checks pad sampling (`pads.js`), the cheat parser and toggles (`cheats.js`) the radar contact model (a ping shows only in-range enemies, a contact holds until the next ping and fades 1 → 0.6 over 2 s of a 5 s period, a continuous scanner keeps it solid, `bzradar` shows all, own team always) and the scrap regen latch. The view gate replays a flick then release through `readInput` and the body step for the Scout, Bike and Tank at 60 and 20 Hz: input is exactly 0 without motion, and the yaw rate settles with no sign flips. `python _investigation/check_audio_lang.py` checks every vendored clip that the game localizes is byte-identical to its `bz2r_en` copy.

### History

- The extent-based fog fallback and the `.TRN` fog colour gave way to the `.SKY` atmosphere (§12.2).
- Engine flames added. The first pass drew `effectNameN` dust but no fire, because the engine draws thrust flames outside `effectNameN`.
- Flames used to carry per-faction tints (`FLAME_TINT`) that had no source. They now take the trail texture's own colour. Ship lights were added.
- The HUD used to rebuild its weapon rows and read the radar's computed style every frame, and `units.living()` allocated on each of its calls. The StatusIcon wire and the Target View were added; the asset script used to harvest five hand-picked wires.
- The player's lobbed rounds used to solve the lob (`lobAngle`) like the range, whose out-of-reach fallback fired mortars into the sky. They now follow the reticle ray.
- The wheel used to zoom the chase camera. It now cycles weapons, and PageUp / PageDown zoom.
- The free-cursor placement path was removed: the cursor seen before locking was never where the ship was aiming.
- The chase camera used to lerp its position toward a point behind the hull while looking rigidly at the nose, so a mouse turn swung the hull off centre, and shots converged on wherever that lagging view pointed. The camera is now built in a view frame and the reticle is drawn on the fire line.
- Mouse buttons used to be read from `pointerdown` / `pointerup` and `e.button`, so a right click while firing never registered (a chorded press arrives as a `pointermove`) and a right drag orbited the camera. Buttons are now a diffed mask, and the arrows alone orbit.
- The explorer used to build weapon groups from the model index's base-game loadout (`ivtank.odf`: `gatstab_c`, `gshadow_c`), so a VSR ship fired the stock weapons. Groups now come from the driven VSR ODF through `js/weapons-calc.js`.
- Cliff-flagged cells and any 2 m step per 1/60 s (`CLIFF_STEP_M`) used to be walls, and a blocked move returned the old position, so big hills stopped the hull dead until you turned back. Cliff cells now pass, walls are steep faces only, and blocked moves slide.
- The player's rounds used to be aimed from each muzzle at the reticle point, with lead and a 0.07 rad pull toward any enemy near the ray, so shots converged on targets the hardpoints did not face. They now leave along the hardpoint (`fireAlong`).
- Lock weapons used to aim at a ground point behind the target (the aim ray ignored units) and skipped every same-team unit whatever the weapon's `TeamFilter`, and placed units defaulted to the player's team, so the Shadower never locked. The pick now follows `lockRange`, `coneAngle`, `TeamFilter` and the signatures.
- Quick-adds used to spawn on the player's heading. They now face the player, and G repeats the last card. An armed card showed only a ring; it now shows its model as a building-preview ghost.
- Units used to die with no explosion: no VSR hull names `explosionName`, and the explorer's death hook played only that name. Death explosions now resolve through the race's `explosion.odf`, and they deal damage and kick. Splash never reached the shooter, and collisions used the 0.05 `DAMAGE_SCALE` for every hull.
- Turrets used to snap to the aim point each frame. They now slew at the ODF rates, and the gun tower's private slew was folded into the same code.
- Friendly units could only be ordered through the ` 1-0 menu or a group key. Looking at one now shows a link ring, and Space selects it.
- A selected unit showed no order line until Go, Follow or Attack was picked from the menu, so a scavenger looking at a pool drew nothing. Looking now previews the order and Space gives it. A recycler, factory or armory can be selected by looking at it. A ray aimed at a scrap pool fell through the hole the pool cuts in the terrain mesh and landed hundreds of metres away. A Go also left a scavenger's pool marked as taken for good.
- Deploying drew the building's Build effect over the unfolding vehicle, so spark glows climbed the Recycler as the cut rose. A deploy is now the unfold, then the swap.
- Attached effects (dust trails, engine glows, damage smoke) drew one frame behind their hardpoint (about 0.7 m at 40 m/s and 60 fps) and at the scene origin on their first frame, and muzzle flashes stayed where they were fired. In first person the ship's own light sprites hung in the view. All now stay on the hull.
- A slow connection showed only the top-left status line while about 15 MB of catalogs downloaded, and units ordered after boot (Start base, a quick-add) appeared seconds later with no sign of loading. The boot screen and the progress chip replace that. A deploy used to retire the vehicle before its building's model had loaded, so the Recycler vanished for the length of the download.
- The look lines took their target from the gun's fire line while the order point came from the camera, the selected unit blocked its own order, a recycler beside a pool took the look, and pools matched only from the ground point. A scavenger looking at a pool or a tank looking at an enemy often drew no line. One lock from the camera ray now drives the line and Space.
- After an order the menu stayed open on the unit. Every order now closes it.
- Units had no voices. They now speak their ODF lines.
- The Explorer's key list used to cover the top centre of the game view. It now sits in the settings gear behind Show controls, and the top centre shows the game's base panel and F1-F10 unit groups. Power used to read only an ODF's own `powerCost`, so VSR power plants supplied nothing and factories drew nothing; class defaults now apply.
- After the deploy clip ended, the ISDF Turret's head (and guns) pointed straight up and the Guardian's gun arms snapped back to 45°: the aim rig reset the joints each frame and three's mixer stops writing a held frame. The aim now rides on a wrapper node, and deployed units no longer fall back to their travel bank clips in the Explorer.
- A deployed ISDF Turret used to yaw about a tipped axis: the aim wrote over the deploy clip from the folded load-time pose. Every turret was also held to a generic −25°..+45° (the Rocket Tank could aim 14° too low and 12° too short of its top), and `hp_eyepoint` / `hp_light` nodes under a head yawed twice. Aim now composes on the animated pose, and joints and limits come from the ODF.
- Mouse steering used to be a heading servo: mouse X built a yaw debt that the hull's own turn paid down, a closed loop (damping ratio about 0.3 on Scout-like numbers) that swung left and right after a flick. It is now the game's open-loop analog input.
- Every hull used to be lifted so its lowest vertex sat on the ground, so buildings floated (the Scavenger 10 m, the Factory 4.9 m) on unflattened slopes, factory builds started in the air and fell, and the Build effect, bounded by the lifted model, rose above the hull. Buildings now seat on stamped pads and the effect follows the seated bounds.
- The satellite-view voice clips were German: the bakes took the first `bz2r_loc` language folder they found. They now read `bz2r_en` only.
- The 2D canvas radar (an ellipse with theme colours) gave way to the game's cockpit and map radars.
- The Build drawer rebuilt its buttons every frame, so no click landed: Start base and the build cards were dead.
- Factory and recycler orders were built at the `hp_vehicle` node, up to 7.6 m above the deck, and then sank. They now start on the deck.
- Scrap used to regrow at the green rate as soon as a recycler stood.
- Commands were blind point-and-click; order markers now show the target.
- The bindings moved to the game's: Space jump became E, F deploy became C, C camera cycle became the Shift+F-key views, `-` / `=` volume became zoom (volume moved to `[` `]`), and R respawn became fire while dead.

---

## 12.2 Engine-true world lighting and fog

The Game Explorer, the 3D replay and the map viewer light and fog the world from each map's `.SKY` file, the way the engine does. `_map-analysis/render/js/atmosphere.js` holds the model, `sky-dome.js` draws the sky and `shadows.js` the sun shadows. None of it has a `PIPELINE_VERSION`, `match.schema_version` or rating interaction. The byte layout, the sidecar example and the calibration numbers live in [`_map-analysis/render/README.md`](_map-analysis/render/README.md#atmosphere-stemskyjson-schema-5-and-the-lighting--fog-model), and the console queries in [`docs/reference/bzcc-console-reference.md`](docs/reference/bzcc-console-reference.md).

**Source data.** The `.SKY` file is the source of truth for fog colour and ranges, the visibility clip, the sun (colour, intensity, hour on its arc, period), the flat ambient, the `sky.color` tint and alpha, the cloud layer, dome, stars, sprites and the `sky.flags` layer switches. The `.TRN` `[NormalView]` section supplies only the terrain material (diffuse default `178 178 178`, console-confirmed). Its `[Light]` and fog keys are legacy data the engine does not read, and the `.3d.json` `lighting` block built from them is a fallback only.

`scripts/_wat_sky.py::parse_sky()` decodes the `SKY1` block, the `FOG ` chunk, the `STAR` chunk, the `DOME` extras and the `SPRT` header and records, alpha bytes included. `scripts/extract_sky.py` writes the `atmosphere` block into `data/render/<stem>.sky.json` (schema 5), which `loader.js::loadSkySidecar` fetches with the `?v=sky-atmo5` key. Every value was read back from the running game's console (`sky.fogcolor`, `sky.fogrange`, `sky.visibilityrange`, `sky.fogmode` 3 / `sky.fogbreak` 0.5, `sun.color`, `sun.angle`, `sun.period`, `sky.ambientcolor`, `terrain.diffusecolor`), and the sun arc was probed live: `sun.angle` 6 is the east horizon, 12 the zenith, 18 west. A sidecar without `layers` (schema 3), or none at all, falls back to the pre-flags sky: the dome if present, else a tinted gradient.

**Lighting model.**

- `resolveAtmosphere(mapData)` resolves the `.sky` atmosphere, then the legacy `lighting` block, then defaults, so every renderer gets the same inputs.
- `applyEngineLights()` adds one `AmbientLight(sky.ambientcolor, alpha)` and one `DirectionalLight(sun.color, alpha)`, no hemisphere term. Both intensities are × π because three.js r170 normalises Lambert by 1/π.
- `engineColor()` feeds shader-side colour bytes (sun, ambient, dome and sprite tints) in as linear values (`LinearSRGBColorSpace`, no decode), because the game's textures are sRGB DDS and its shaders carry no gamma code. `displayColor()` sets the fog colour as sRGB so it displays as its raw bytes, as in the game: Remnant's fogged horizon reads `120 109 78` for `120 110 80`, Europa Night's `13 18 24` for `20 25 30`.
- The fog colour is also the clear colour (`resolveAtmosphere().clearColor`, `scene.background` on every surface). The game shows it wherever no sky layer draws: Europa Night's dome-off sky reads exactly the fully fogged value between its cloud wisps up to 30°. `sky.color` only tints the dome and the cloud layer (its alpha is that layer's opacity), never the backdrop. A map with no `.sky` keeps the legacy tint as its backdrop.
- `sunDirectionAt()` is `θ = 2π·(angle + elapsed/3600)/period`, `dir = (sin θ, −cos θ, 0)`, Z negated for mirrored world groups. `SUN_ORBIT_AZIMUTH_DEG` = 0 is engine-true. `updateSun()` advances it each frame (match time in the replay, wall-clock time in the explorer and viewer) and fades the sun out below the horizon.
- `applyTerrainMaterial()` multiplies the game-tile floor by the `.trn` diffuse. The minimap drape and height ramp are already-shaded fallbacks and keep their colour.
- `installLinearFog()` runs on import and swaps the three.js smoothstep `fog_fragment` chunk for the engine's linear ramp. `applyEngineFog()` is `Fog(fogColor, start, end)` plus `camera.far = max(visibility, end) × 1.02`. `clearFog()` restores 8000 m.
- `applyStudioLights()` keeps the pre-atmosphere stack: ambient 0.9 + hemisphere 0.85 + directional 2.0 at the TRN elevation.

**Sky layers.** `sky.flags` decides what the sky contains. `scripts/extract_sky.py` decodes it into `atmosphere.layers`, one bit per editor toggle in `bzeditor_sky.cfg`, named as the engine's `sky.toggle` print-out names them (`DOME= STARS= FLAT= CLOUDS= SPRITES= SUN=`). The stock template every VSR `.SKY` descends from names a dome, a cloud texture, 44 sprite slots and a star field on every map, so `sky-dome.js` gates on the flags, never on an asset being present. `attachSky(state)` builds one layer per switch:

| Bit | Layer | Drawn as |
|---|---|---|
| `1` | Dome | Dome GLB × `sky.color` raw-as-linear (calibrated), opaque pass, depth test off so terrain overwrites it, fullbright when the material ambient is 0, `dome.uspeed` / `vspeed` drift |
| `2` | Stars | `THREE.Points`: `count` points of `size` metres at `distance`, seeded per map (the engine rolls them at load), at least 2 px of texture core, additive when `modulate` is 1, `stars.colora` opacity |
| `4` | Flat | The `sky.texturename` cloud plane (legacy `.TRN` `[Sky] SkyTexture / SkyHeight / SkyColor`): a camera-locked, world-anchored disc at `sky.height` with `tilesize` tiling and `uspeed` / `vspeed` scroll, `sky.modulate` 1 = Add / 0 = Blend, × `sky.color` as a display-space product, alpha × `sky.colora` (255 on 106 skies, 50-200 on the rest) |
| `8` | Clouds | Nothing: the legacy `[Clouds]` billboards have `Count = 0` on every VSR `.TRN` |
| `16` | Sprites | The SPRT billboards (below) |
| `32` | Sun | The `sun.size`-degree sun sprite, additive at full strength |

Remnant is `49` (dome, sprites, sun). Europa Night is `54` (stars, flat, sprites, sun) with no dome: its template `miredome` is never drawn, and its sky is the fog colour with 128 star points, the nebula sprite, the full-moon "sun" and faint cloud wisps above about 17°. The game lights the dome with `dome.light`, but neither that nor `dome.height` is applied yet (`DOME_HEIGHT_SCALE` stays 0 until the height's sign is verified). With no `.material` or sibling `.dds`, the mesh's own group texture is the fallback, which is how `banedome` gets `banesky.dds`.

A sprite's `size` is metres at `sprite_distance` (100 m), so Remnant's size-40 moon spans 22.6°. Azimuths are compass bearings (0 north, 90 east), and since the scene reflects the world on Z, `state.mirrorZ` (true in the replay and explorer, `embed || topdown` in the map viewer) points north at `-Z`. Tint bytes are B,G,R,A, × `sprites.colora`. "Add" sprites (`modulate` 1) are truly additive, so only a moon's lit crescent shows, scaled by `SPRITE_ADDITIVE_GAIN` 0.135 because three.js adds the encoded fragment on the display canvas. "Blend" (0) is an alpha disc. DDS rows are stored top-first, so sprite, sun and star textures get `repeat.y = -1` (`flipDdsV`). Without it the authored `roll` mirrors the moon left to right. The dome's MSH UVs expect that row order and are left alone.

Every layer but the dome needs real blending, which three.js only enables on `transparent` materials. Those draw in the transparent pass, depth-tested against the terrain, single-pass (`forceSinglePass`, or a DoubleSide additive quad adds twice) and at the far edge of the rig (`SKY_FAR_FRACTION` 0.995, shells 0.96-0.99), so every hill inside the visibility range is in front. A fog skirt reproduces the engine's sky fog, distance fog on a layer `sky.height` up: `(h / sin e − fogstart) / (fogend − fogstart)`. Europa Night's layers vanish into the fog colour below about 14°. The cloud plane has no fog of its own, so it is fogged once. `syncSky()` scales the rig into `camera.far`, holds the cloud plane at its metre height, sizes the star points for the viewport and advances the texture drift. The README's "Sky layers" section has the `STAR` / `SPRT` / `DOME` layouts, the sprite calibration and the open questions (bit 64, `dome.type` Dome vs Planet, star positions, the cause of the sprite attenuation).

**Engine-verified vs calibrated.** The game's compiled DX11 shaders (`bz2r_res/baked/shaders/dx11_default_psh_*.fxc`, disassembled with `d3dcompiler_47.dll`) settle part of the sky. The sky has no shader of its own: every layer uses the `default` family.

- **Verified:** `out = lerp(texel × g_MaterialDiffuse, g_FogColor, fog)`, alpha `texel.a × diffuse.a`, no gamma step. Fog is range fog on `|viewPos|` through the `fogbreak` two-segment ramp (0.5 = linear), plus a height-fog term that is off by default. Lit materials are `texel × diffuse × (g_LightAmbient + Σ light × (1 − (d/range)²)/(a0 + a1 d + a2 d²) × spot × sat(N·L))`. Sky textures are sRGB DDS.
- **Pinned by the shaders:** since the fog constant displays as its bytes, a `texel × constant` product is a display-space product on screen. So `addFlatClouds` tints the cloud plane with `displayColor(sky.color)`, which puts Europa Night's wisps +11 over the fog at the 95th percentile at 28-30° (the game: +20, the raw byte-as-linear tint: +70). The fog skirt's `h / sin e` rule comes from the same shader.
- **Calibrated**, and labelled so in the code: the dome's constants, the sprite gain and star fogging. The dome's material is white and the DOME chunk carries `dome.ambient` / `dome.light`, so `sky.color` is probably not its tint. We keep the raw-as-linear tint because it matches the in-game Remnant average.

Full derivation: README "What the engine's shaders say".

**Fog follows the camera.** Exact engine fog applies only where the camera is in the world.

| Surface | Lights | Fog |
|---|---|---|
| Game Explorer | engine | exact engine fog and visibility clip, always |
| 3D replay, chase camera | engine (In-Game Lighting on) / studio (off) | engine fog and clip while the Fog quality setting is on (`applyCameraFog()` in `setCameraMode`) |
| 3D replay, free / cinema / top-down | same | none, far plane 8000 m |
| Map viewer, orbit and embed | engine, sun shadows on (checkbox, `?shadows=0` off) | none |
| Map viewer, `?topdown=1` capture / batch | studio | none. Recapture `data/render/topdown/*.png` when terrain, tiles, liquids or props change, not for a lighting-only change |

**Sun shadows** (`_map-analysis/render/js/shadows.js`, the vendored three.js r170 CSM at `vendor/three/addons/csm/`). The lit DX11 shaders (`*z*` / `BZ_WANT_SHADOW`) sample four cascaded maps, pick a cascade by view depth with no blend, and multiply the factor into the sun only. `createSunShadows()` hides the atmosphere directional light (the sky sprite still follows it) and drives four cascade lights from it.

- Every lit material must be `prepare`d. An unprepared one adds the sun four times (`?shadowdebug=1` warns).
- The game-tile floor groups same-size DDS files into compressed texture arrays so its program fits 16 samplers: five atlases, one per group, four cascades. Any new sampler on that shader must fit `5 + groups + 4 <= 16`. `tile-floor.js` also keeps one spare, so a 16-unit GPU takes six groups. The corpus tops out at four.
- Terrain, props, ships and buildings cast and receive. Liquids only receive.
- The explorer (`followFar`) shadows out to `camera.far`. The replay and the map page fit the cascades to the visible map. The map page's embed and HUD have a Shadows checkbox (`setEnabled`). `?shadows=0` and the `?topdown=1` capture build no shadows.
- `SHADOW_CASCADES` and `SHADOW_FADE` match the shader. Shadow map size, the practical split, bias and the light margin are calibration.

**Pools and building cuts.** Props sidecars are schema 4. A deposit (`inheritanceChain` ending in `deposit`) owns its terrain: the pad is flattened, the bowl cell is cut, and `props.js` draws the pad over the coplanar ground (`POOL_DEPTH_OFFSET` −2). The yellow cylinder is only the fallback (`unmeshedPools`, no deposit row within 2 m). In the replay a living catalog extractor hides its pool and sits on its row (`applyPoolOccupancy`). A box or LEGO body leaves the pool showing, and a census or kill death brings it back.

`data/render/building_cuts.json` lists the open cells of every other building ODF that declares some. In the replay only, `terrain-cuts.js` discards terrain inside those rects while a catalog model of that building is alive. The Explorer does not cut placed buildings. The rects are uniforms, capped at 64, so they add no sampler, and the terrain's depth material discards the same fragments. A deployed building with a `terrainPatch` is seated on model y = 0, while ships and mobile hulls stay on the lowest vertex. Nothing flattens the ground for these buildings at runtime, so a cut on a slope may not meet the floor exactly. No pipeline, match-schema or rating change. Detail: [`_map-analysis/render/README.md`](_map-analysis/render/README.md#building-cuts-building_cutsjson).

**Replay quality settings** (`js/replay-quality.js`, `vt.replay.quality.v1`): **In-Game Lighting** (`lighting: 'engine' | 'studio'`, default `engine`), **Fog** (default on, chase camera only) and **Shadows** (on in the High preset, off in Low and Medium). Shadows is part of `matchPreset`, so toggling it alone reads Custom. Settings saved before the lighting switch have no `lighting` key and take both defaults once (`normalize()`). Settings with no `shadows` key take the matching preset's value, and a custom mix takes High's (on). `writeSettings()` must always carry `lighting` and `shadows`, or a stored draft re-migrates. All three reload the replay through the existing `onQualityStorage` / Apply path, and the dashboard Settings gear mounts the same panel.

**Calibration** against 2.0.206 screenshots taken under 3 minutes into a mission. Remnant's dome renders `137 138 103` against the in-game `146 143 100`, with flat ground within 5-10% in sRGB. On Europa Night the tank's cast shadow is 5-6× darker than the lit snow in linear light in both, which pins the ambient : sun ratio and confirms that sun alpha is the intensity (ignoring it would read about 175 against the game's 95-100). The ground there still reads about 20% brighter than the game, a uniform factor we left unattributed rather than tuned. Lunar's flat light (black sun, white ambient) and the fog from `-30` / `-50` m on Aussault / Bolt are the game's look.

Not drawn: local and ground fog volumes (decoded), the legacy `[Clouds]` billboards (bit 8) and terrain specular.

---

## 13. VSR-T Methodology {#vtsr-methodology}

**VSR-T** (VSR Rating, Thug) rates how much damage a player does to the enemy compared with the rest of the lobby. Who won does not enter the score, but only matches with a recorded winner are rated (§13.9). The published rating blends a wins ladder in at `ALPHA = 0.0`, so VSR-T equals Thug ELO ($R^T$). The JSON field keeps the name `vtsr`.

Current rules in `scripts/elo.py`:

- **One axis**, `enemy_damage_share`: the player's `personal.enemy_dealt` over the rated lobby's total, with every enemy target (players, scavengers, extractors, AI units, buildings) paid the same per point.
- **Late demolition trimmed.** Building damage in the last 180 s leaves the axis (`ENEMY_DAMAGE_TRIM_LATE_STRUCTURE = True`).
- **Opponents-only reference.** The expected score is set against the other team's rated rows (`EXPECTED_REFERENCE_POOL = "opponents"`).
- **Commander shift.** Commander rows get a role shift so building the base does not read as a weak thug game (§13.4).
- **No low-tier lift.** The v2.8 lift is retired (`LOWTIER_LIFT_ENABLED = False`). Its code stays so `scripts/study_vtsr_t_fairness.py` can replay it.

The decisions behind the axis and the v22 rules are in `critique/decisions/vtsr-t-enemy-damage.md` and `critique/decisions/vtsr-t-interim-revision.md`.

`scripts/process_stats.py` re-rates the whole corpus on every run: `compute_elo()` walks the matches in `(match.date, match.id)` order and writes `data/processed/elo_current.json` and `elo_history.json` ([field reference](docs/DATA_DICTIONARY.md#11-vsr-t-and-vsr-c-outputs)). Ratings are corpus-wide. The match picker and the Players hub filters change which players are shown, never a rating. The UI never shows VSR-T as a number: it draws a band, a position bar and verdicts (§13.8). The numbers below are raw pipeline values.

`ELO_SCHEMA_VERSION` is 22, and pre-v22 `peak_vtsr` is not comparable. §13.7 lists every version change with its comparability break. The joint model in §13.17 is under test against this rating and changes no rating. The season ratings in §13.18 are a second walk over the same history and change no rating either.

### 13.1 Final equation

The published rating is a linear blend of a **wins ladder** ($R^W_i$) and **Thug ELO** ($R^T_i$):

$$
\boxed{\;\mathrm{VSR\text{-}T}_i \;=\; \alpha \cdot R^W_i \;+\; (1 - \alpha) \cdot R^T_i\;}
$$

$\alpha$ is `ALPHA = 0.0` in `scripts/elo.py`, so VSR-T equals Thug ELO for every player. The wins ladder is real. It updates after every rated match and ships per player as `wins_elo` in `elo_current.json`. It stays out of the blend until it passes the pre-registered promote rule in `critique/decisions/phase-5-wins-blend.md`. §13.13 covers it. With both components at the 1500 anchor, VSR-T is 1500 for any $\alpha$.

### 13.2 Thug ELO derivation

Each rated match moves Thug ELO by the gap between what the player did ($P_i$, §13.4) and what their rating predicted ($E_i$):

$$
\Delta R^T_{i,\text{raw}} \;=\; K_i \cdot S_O \cdot (P_i - E_i)
$$

The **expected performance** $E_i$ is a logistic curve on the rating gap, mapped onto the same $[-1, +1]$ range as $P_i$:

$$
E_i \;=\; \frac{2}{1 + 10^{(\bar{R}_i - R^T_i) / S_R}} \;-\; 1
$$

and $\bar{R}_i$ is the **median** pre-match rating of the **other team's** rated rows (`EXPECTED_REFERENCE_POOL = "opponents"`):

$$
\bar{R}_i \;=\; \mathrm{median}\{\, R^T_j \,:\, \mathrm{team}(j) \neq \mathrm{team}(i) \,\}
$$

`_reference_indices()` falls back to every other rated row when the other team has no rated row or a row's team is unknown. The worked examples in §13.7 that predate v22 used that wider pool and keep their digits.

| Symbol | Meaning | Value |
|---|---|---|
| $K_i$ | Per-player K-factor (§13.3) | $\leq 52$ from match count, plus up to $20$ after a break |
| $S_O$ | Per-match outcome scale (`ELO_RATING_SCALE`) | $2.5$ |
| $S_R$ | Rating-logistic scale (`ELO_LOGISTIC_SCALE`) | $800$ |
| $P_i$ | Player $i$'s performance index in this match | $\in [-1, +1]$ |
| $E_i$ | Expected performance for player $i$ against the other team | $\in [-1, +1]$ |
| $\bar{R}_i$ | Median rating of the other team's rated rows | $\geq F = 1000$ |

**Why the median.** One very high-rated opponent pulls a mean so far up that everyone else looks like an underdog. The median barely moves.

**Why $S_R = 800$.** A 200-point edge expects $E \approx +0.28$, 400 points $+0.52$, 800 points $+0.82$. We tested $S_R \in \{200, 300, 400, 600, 800, 1200\}$ when calibrating v2.1. At 400 a 200-point edge already expects $+0.52$, and the leaderboard spread shrank to about 200 points (Tiers 3 and 4 only). At 800 it spread to about 440 points. $P_i$ is continuous and noisy, so the binary-outcome scale of 400 claims too much certainty for a league this small.

Ratings are rebuilt on every run, so changing one of these constants needs no `PIPELINE_VERSION` bump. It does move every rating, which is what an `ELO_SCHEMA_VERSION` bump signals.

**Cold start.** With every player at the 1500 anchor, $E_i = 0$ and the update is $K_i \cdot S_O \cdot P_i$.

### 13.3 K-factor decay

K shrinks as a player's rated match count $n_i$ grows (`k_factor()`):

$$
K_i \;=\; K_{\text{base}} \cdot \left(1 - \frac{n_i}{n_i + n_{\text{prior}}}\right) + K_{\text{floor}}
$$

with $K_{\text{base}} = 40$ (`ELO_K_BASE`), $K_{\text{floor}} = 12$ (`ELO_K_FLOOR`) and $n_{\text{prior}} = 10$ (`ELO_PROVISIONAL_PRIOR`). A new player has $K = 52$. K is 32 after 10 matches and about 18.7 after 50.

A returning player gets a larger K. `k_factor()` adds $\min(20,\ 0.05 \cdot d)$ for $d$ days since the player's last rated match (`K_INACTIVITY_BOOST_RATE`, `K_INACTIVITY_BOOST_MAX`), so 400 days away or more adds the full 20. A player's first match gets no boost.

| Career stage | $K_i$ | Gain at $P_i - E_i = +0.4$ | Loss at $P_i - E_i = -0.4$ ($R \geq 1150$) |
|---|---|---|---|
| 0 matches  | 52   | ~52 | ~44 |
| 5 matches  | 38.7 | ~39 | ~33 |
| 20 matches | 25.3 | ~25 | ~22 |
| 50+ matches | ~18.7 | ~19 | ~16 |

### 13.4 Performance index

$P_i$ scores one thug axis (`THUG_WEIGHTS` in `scripts/elo.py`, since v2.14):

| Axis | Weight | Per-match metric (before z-score) |
|---|---|---|
| `enemy_damage_share` | 1.0 | $\text{enemy\_dealt} / \max(1, \sum_{\text{lobby}} \text{enemy\_dealt})$: damage to enemy players, scavengers, extractors, AI units and buildings, every point the same, minus building damage in the last 180 s |

The lobby is the rated lobby. `_rated_lobby()` drops rows flagged `is_campod`, `is_low_activity` or `is_zero_damage` before any share is taken ([flags](docs/DATA_DICTIONARY.md#102-spectator-style-exclusion-flags)). `ENEMY_DAMAGE_TRIM_LATE_STRUCTURE = True` subtracts `personal.enemy_structure_dealt_late`, the building damage in the last `STRUCTURE_LATE_SEC` (180 s): that is the winners knocking down a beaten base.

Each axis is z-scored within the rated lobby (population standard deviation), clipped to $[-2, +2]$ and halved, so it lands in $[-1, +1]$. When every player ties ($\sigma < 10^{-9}$), everyone scores 0 on that axis. `compute_performance_index` builds only the axes named in `THUG_WEIGHTS`, through the `AXIS_BUILDERS` registry, and renormalizes their weights over the axes available in that lobby:

$$
P_i \;=\; \sum_{a \in \mathcal{A}_{\text{available}}} \frac{w_a}{\sum_{a' \in \mathcal{A}_{\text{available}}} w_{a'}} \cdot \frac{\mathrm{clip}_{[-2,+2]}(z_a(x_{i,a}))}{2}
$$

With one axis, $P_i$ is that axis's clipped z, and `axis_contributions` on each `elo_history.json` delta equals its `performance`.

**Commander rows.** A commander (`is_commander`, slot 1 or 6) builds the base and deals less enemy damage than a thug. After the clip, each commander row is shifted by $-b$ and re-clipped to $[-1, +1]$. The baseline $b$ (`commander_shrunk_baseline()`) blends the seed prior $-0.171$ (`COMMANDER_AXIS_PRIOR`) with the running mean of commander z-scores from earlier matches, at a strength of 30 pseudo-rows (`COMMANDER_BASELINE_SHRINKAGE`). No axis is locked (`COMMANDER_BASELINE_LOCKED_AXES` is empty). The pre-shift value, the shift and the result go to `axis_contributions_meta` on that delta. §13.7.1 has the derivation.

**Benched players.** When a match carries `match.bench`, the benched player's $P_i$ comes from a second pass over the lobby cut at the bench time. Everyone else keeps the full-match value ([terminal bench](docs/DATA_DICTIONARY.md#terminal-bench)).

**Not inputs.** The six retired axes (`net_damage_share`, `thug_kill_rate`, `pve_share`, `mobility`, `thug_accuracy`, `thug_efficiency`) and the unshipped candidate `enemy_net_damage_share` stay in `AXIS_BUILDERS`. `scripts/vtsr_t_variants.py` replays them, and `scripts/perf_axes.py` shows the six retired ones as descriptive axes. `ALPHA_PVE = 0.5` (`alpha_pve` in `elo_current.json`) weights PvE kills, hits and AI damage inside those retired builders only. Snipes, T-key usage, accuracy, pickups and damage by a player's AI units are display stats, never rating inputs. §13.7 records when each axis left.

### 13.4.1 Assist-aware effective kills

VSR-T does not read kills. Its only input since v2.14 is enemy damage share, so `personal.effective_pvp_kills` ([field reference](docs/DATA_DICTIONARY.md#leaderboard)) now feeds only the descriptive kill-rate axis that `scripts/perf_axes.py` computes through the retired `thug_kill_rate` builder.

Raw last-hit kills over-credit whoever lands the final blow on a focus-fired target. An audit of 100 rated matches found that in 46% of victim cases the top damage dealer to that victim was not the credited killer. The pipeline (`_compute_effective_kills()` in `scripts/process_stats.py`, `match.schema_version` 13) splits each PvP kill of victim $V$ by finisher $K$ at tick $T$ among the shooters who damaged $V$ in the window $[T - W, T]$, where $W$ = `EFFECTIVE_KILL_WINDOW_SEC` (10 s) $\times$ `tick_rate`:

$$
\text{credit}_s \;=\; (1 - F)\cdot\frac{\text{dmg}_{s \to V}^{[T-W,\,T]}}{\sum_{s'} \text{dmg}_{s' \to V}^{[T-W,\,T]}}, \qquad \text{credit}_K \mathrel{+}= F
$$

with finisher floor $F$ = `EFFECTIVE_KILL_FINISHER_FLOOR` (0.30). Closing a kill before the enemy repairs is a real skill, so the finisher keeps at least that share. Credit per kill sums to 1, so the lobby's $\sum \text{effective\_pvp\_kills}$ equals its $\sum \text{pvp\_kills}$. With no damage in the window, the finisher gets 1.0. PvE kills stay raw, because the `rivalry_matrix` that drives the split is human-only. Changing either constant needs a `PIPELINE_VERSION` bump.

History: at `match.schema_version` 13 (`PIPELINE_VERSION` 25) the then-scored `thug_kill_rate` axis switched from raw `pvp_kills` to `effective_pvp_kills`. `ELO_SCHEMA_VERSION` stayed at 8, but ratings moved, so pre-v2.9 `peak_vtsr` is not comparable. v2.14 took the axis out of VSR-T.

### 13.5 Hope mechanics: loss aversion and soft floor

Gains apply in full. A loss ($\Delta R^T_{i,\text{raw}} < 0$) is multiplied by a loss-aversion factor $L = 0.85$ (`ELO_K_LOSS_AVERSION`) and a soft-floor taper $\varphi(R)$ (`floor_taper()`):

$$
\varphi(R) \;=\; \mathrm{clamp}\!\left(0,\;1,\;\frac{R - F}{W}\right)
$$

with floor $F = 1000$ (`ELO_RATING_FLOOR`) and taper window $W = 150$ (`ELO_FLOOR_TAPER_WINDOW`). The final per-match update:

$$
\boxed{\;\Delta R^T_i \;=\; \begin{cases}
\Delta R^T_{i,\text{raw}} & \text{if } \Delta R^T_{i,\text{raw}} \geq 0 \\
\Delta R^T_{i,\text{raw}} \cdot L \cdot \varphi(R^T_i) & \text{otherwise}
\end{cases}\;}
$$

A player at $R = 1000$ who loses 30 raw points drops 0. At $R = 1075$ they drop $-30 \cdot 0.85 \cdot 0.5 = -12.75$. At $R \geq 1150$ they drop $-30 \cdot 0.85 = -25.5$. After the update `compute_elo()` clamps the rating to at least $F$ in case floating-point rounding lands below it.

**Loss aversion** follows Kahneman and Tversky's 1979 prospect theory: a loss stings more than an equal gain pleases. The cost is upward drift of about 5 to 8 points per player per year at our match rate. $E_i$ is set on absolute ratings and moves with the league, so $P_i - E_i$ stays centred without a separate correction.

**The soft floor** sits 500 points under the 1500 anchor, inside Tier 5 (§13.8). The 150-point taper makes the approach gradual instead of a cliff.

### 13.6 Worked example

Real values from `data/processed/elo_history.json` under the v22 rules: match `2026-11-18T05-20-02` (STGizavsrXmas, 10 rated rows, Team 1 won). **dd** played thug for Team 1 at $R^T = 1627.51$ after 28 rated matches.

**Step 1: performance.** dd's `enemy_dealt` was 19,543.6, of which 4,474.0 hit buildings in the last 180 s, so the axis uses 15,069.6. The rated lobby dealt 98,604.5 by the same measure, so dd's share is 0.1528. Shares sum to 1, so the lobby mean is $1/10 = 0.1$. The population standard deviation is 0.0572.

$$
z = \frac{0.1528 - 0.1}{0.0572} \approx 0.923, \qquad P_i = \frac{\mathrm{clip}_{[-2,+2]}(0.923)}{2} \approx 0.4615
$$

**Step 2: K-factor.** dd's previous rated match started 20 minutes earlier, so the inactivity boost adds 0.0007.

$$
K_i = 40 \cdot \left(1 - \frac{28}{28 + 10}\right) + 12 \approx 22.53
$$

**Step 3: opponent reference.** The median of Team 2's pre-match ratings:

$$
\bar{R}_i = \mathrm{median}\{1446.38,\, 1551.34,\, \mathbf{1580.03},\, 1686.04,\, 1772.20\} = 1580.03
$$

**Step 4: expected performance** ($S_R = 800$):

$$
E_i = \frac{2}{1 + 10^{(1580.03 - 1627.51) / 800}} - 1 = \frac{2}{1 + 10^{-0.05935}} - 1 \approx +0.0682
$$

dd out-rates the opponents' median by about 47 points, so the model expects a little above the lobby average.

**Step 5: update.** The change is a gain, so no loss aversion or floor taper applies:

$$
\Delta R^T_i = 22.53 \cdot 2.5 \cdot (0.4615 - 0.0682) \approx +22.15 \quad\Rightarrow\quad R^T_i = 1627.51 + 22.15 = 1649.66
$$

The stored delta reads `before` 1627.51, `expected` 0.0682, `performance` 0.4615, `delta` 22.15, `after` 1649.66, `axis_contributions` `{"enemy_damage_share": 0.4615}`. In the same match VTrider's share was 0.2384 ($z = 2.42$), which the clip caps at $P = +1$.

**Top-player plateau.** Match `2026-11-11T03-36-42` (vsrscammed, 10 rated rows). **VTrider** played thug for Team 2 at $R^T = 2200.07$ after 163 rated matches, and dealt the lobby's largest enemy-damage share, 0.1803, for $P_i = +0.7245$. The median of Team 1's ratings was 1524.28:

$$
E_i = \frac{2}{1 + 10^{(1524.28 - 2200.07) / 800}} - 1 \approx +0.7498
$$

VTrider's K is $40 \cdot 10/173 + 12 = 14.31$, plus 0.15 for the 2.97 days since the previous rated match, so 14.46. The floor taper is 1 above 1150:

$$
\Delta R^T_{i,\text{raw}} = 14.46 \cdot 2.5 \cdot (0.7245 - 0.7498) \approx -0.915, \qquad \Delta R^T_i = -0.915 \cdot 0.85 \approx -0.78
$$

VTrider topped the lobby and still lost 0.78 points, because a rating 676 points above the opponents' median expects even more. A rating settles where $P_i \approx E_i$ on average, so a top player cannot climb forever by beating weaker lobbies.

### 13.7 Version history

Every change to how VSR-T is computed, newest first. `ELO_SCHEMA_VERSION` in `scripts/elo.py` (22 today) bumps when ratings move or the output shape changes. The pipeline re-rates the whole corpus on every run, so after a bump every rating and every `peak_vtsr` is recomputed under the new rules, and a `peak_vtsr` recorded before it is not comparable with one recorded after. Most changes through v2.14 also carry a named revision (v2.0 to v2.14), shown in parentheses. Later ones go by their schema number.

| `ELO_SCHEMA_VERSION` | What changed | Older `peak_vtsr` |
|---|---|---|
| 22 | Interim revision: expected score set against the other team only, building damage in the last 180 s trimmed, low-tier lift retired (§13.7.10) | Not comparable |
| 21 | A match rates only with a recorded team winner. Unclear matches are excluded as `no_winner`, draws as `draw` (largest move 50.7) | Not comparable |
| 20 | No minimum match length on any ladder, `ELO_MIN_DURATION_SEC` 240 → 0 (largest move 32.4) | Not comparable |
| 19 | Damage and kills from a player's laid mines count as theirs (`match.schema_version` 35, largest move 7.4) | Not comparable |
| 18 (v2.14) | One axis, `enemy_damage_share`, replaces the four-axis composite (§13.7.9) | Not comparable |
| 17 (v2.13) | `thug_efficiency` retired (§13.7.8) | Not comparable |
| 16 (v2.12) | `thug_accuracy` retired (§13.7.7) | Not comparable |
| 15 (v2.11) | `snipe_bonus` and `target_lock_pct` retired (§13.7.6) | Not comparable |
| 14 | The six-player gate counts non-campod leaderboard rows, not occupied slots | Not comparable where the peak was a match this excludes |
| 13 | Terminal bench: a benched player's $P_i$ comes from the lobby cut when they went quiet (`match.schema_version` 31) | Not comparable where the bench match was the peak |
| 12 | Idle thugs (`is_zero_damage`) leave the rated lobby (`match.schema_version` 30) | Not comparable |
| 11 | Death-tick `(0,0,0)` position samples dropped, which moved the `mobility` axis (`match.schema_version` 28, largest move 1.0) | Not comparable |
| 10 (v2.10) | `snipe_bonus` and `target_lock_pct` cut to 0.005 each (§13.7.5) | Not comparable |
| 9 (v2.9) | Kills and deaths of on-foot pilots stop counting (`match.schema_version` 14, §13.7.4) | Not comparable |
| 8, no bump | Assist-aware kills: `thug_kill_rate` reads `effective_pvp_kills` (`match.schema_version` 13, §13.4.1) | Not comparable before the change |
| 8 (v2.8) | Low-tier at-base lift (§13.7.3) | Not comparable |
| 7 | Self-damage leaves the PvP buckets (`match.schema_version` 8) | Not comparable |
| 6 (v2.5) | Campod and low-activity rows leave the rated lobby, with `rows_excluded_*` counters (§13.7.2) | Not comparable for players with an excluded row |
| 5 (v2.4) | Commander rows get a per-axis shift. Adds `axis_contributions_meta`, `matches_as_commander` / `matches_as_thug` and the `commander_*` fields (§13.7.1) | Not comparable |
| 4 (v2.3) | PvE credited at `ALPHA_PVE` 0.5 on the thug axes, per-weapon accuracy, `pve_share` replaces `structure_share`. Combat ELO becomes Thug ELO (`combat_elo` → `thug_elo`), and `axis_contributions` / `axis_means` appear | Not comparable |
| 3 (v2.2) | `asset_multiplier` out, `structure_share` and `target_lock_pct` in (eight axes) | Not comparable |
| 2 (v2.1) | Rating-logistic scale $S_R$ 400 → 800, same schema | Not comparable |
| 2 (v2.0) | Expected score $E_i$ from opponent strength replaces the lobby-median baseline | Not comparable |
| 1 (v1) | Lobby-median baseline $P_{\text{med}}$, seven-axis composite | n/a |

Two more changes carried no bump and have no row:

- **v2.7.** A thugs-only variant (`elo_*_thugs_only.json` plus an `[All matches | Thug-only]` toggle) scored VSR-T without commander rows. It is retired: one canonical `compute_elo()` pass, no `exclude_commanders` argument, and `js/app.js` and `js/elo.js` remove the orphaned `vt.elo_mode` `localStorage` key on boot. Its lobby-index fix stays: `_rating_pass` filters the lobby with `_rated_lobby()`, the same predicate `compute_performance_index` uses.
- **Short-side gate.** `ELO_MIN_PER_SIDE` (3, reason `short_side`) moved no rating when it was added.

Several bumps reached the sibling ladders. v22 bumped `CMDR_ELO_SCHEMA_VERSION` 14 → 15, so pre-v15 `peak_vtsr_c` is not comparable. v21 made VSR-C (`CMDR_ELO_SCHEMA_VERSION` 14), VSR-1v1 (`ELO_1V1_SCHEMA_VERSION` 2) and VSR-2v2 (`ELO_2V2_SCHEMA_VERSION` 4) skip draws, and the 2v2 performance duel needs a winner. v20 bumped VSR-C 12 → 13, so pre-v13 `peak_vtsr_c` is not comparable. v19 moved VSR-C (12) and VSR-2v2T performance (3) through the thug-mean handicap, by at most 0.43 and 0.05.

Since v21 unclear matches count in `matches_excluded_no_winner` and draws in `matches_excluded_draw`, and draws are scored in the shadow like cancellations (§13.9.1). Since v20 a game with no enemy damage still rates: every thug ties at $P_i = 0$ and the commander shift alone separates the lobby.

#### Early versions (v1 to v2.3)

- **v1 to v2.0.** v1 compared each player with the lobby median ($P_{\text{med}}$), which rewarded being the best of whoever showed up: Lamper gained +49 and +45 in soft lobbies while econchump lost 32 and 26 in heavyweight ones. v2.0 sets the bar from opponent strength ($E_i$), so top players plateau where their typical $P_i$ meets $E_i$ and players in strong lobbies stop losing rating for average games.
- **v2.0 to v2.1.** At $S_R = 400$ every established player landed within a 200-point band (Tiers 3 and 4 only, VTrider at 1644), because the composite stays near ±0.7 and in a league of about 25 players small rating gaps already pin $E_i$ near its limit. $S_R = 800$ widened the predicted spread to about 440 points.
- **v2.1 to v2.2.** `asset_multiplier` (damage by a player's own AI) measures how well the commander built and routed, not dogfighting, so it left VSR-T and was reserved for a commander rating. `structure_share` (damage to enemy buildings) and `target_lock_pct` (T-key use) took its weight. `assets.dealt` still feeds `match_contributions.json`, so the Puppeteer card keeps working.
- **v2.2 to v2.3.** Players said role players in defensive or utility ships were rated down because the composite assumed everyone had the same chance at PvP. v2.3 credited PvE at half weight on `thug_kill_rate`, `thug_accuracy` and `thug_efficiency` (`ALPHA_PVE` 0.5, still emitted as `alpha_pve`), compared `thug_accuracy` per weapon against the lobby so sniper mains stopped losing score to the rifle's hit rate, and widened `structure_share` into `pve_share` (all enemy non-human damage). It also renamed Combat ELO to Thug ELO ($R^C \to R^T$, `COMBAT_WEIGHTS` → `THUG_WEIGHTS`, `ratings[].combat_elo` → `ratings[].thug_elo`), renamed the axes (`kill_rate` → `thug_kill_rate`, `accuracy` → `thug_accuracy`, `pvp_share` → `thug_efficiency`) and added per-axis attribution (`axis_contributions` per delta, `axis_means` per rating).

### 13.7.1 v2.4: commander role adjustment

Commander rows get an additive shift on each axis in `COMMANDER_AXIS_PRIOR`, so a commander is not rated down for the time the role keeps them at base. Today that is one axis: `enemy_damage_share`, seeded at −0.171 and shrunk toward the observed commander mean at `COMMANDER_BASELINE_SHRINKAGE` 30. The ladder stays one VSR-T rating with commanders on it.

**Why.** An audit ([_investigation/audit_commander_bias.py](_investigation/audit_commander_bias.py)) found commander rows scored $-0.115$ lower on $P_i$ than thug rows, about 8 rating points a match, and the gap held within players (median $+0.103$ across 13 players who played both roles). A role-baseline shift brings the commander mean back to about 0 without a separate rating. VSR-C (§13.12) now rates commanders on their own wins, reading thug VSR-T only as the team handicap.

**Math.** For commander row $i$ and shifted axis $a \in \mathrm{COMMANDER\_AXIS\_PRIOR}$:

$$
z'_{i,a} \;=\; \mathrm{clip}\!\left(\frac{\mathrm{clip}(z_{i,a},\, -2,\, +2)}{2} \;-\; \mathrm{baseline}[a],\; -1,\; +1\right)
$$

Thug rows, and axes outside the prior, use the unshifted form:

$$
z'_{i,a} \;=\; \frac{\mathrm{clip}(z_{i,a},\, -2,\, +2)}{2}
$$

The composite $P_i = \sum_a w'_a \cdot z'_{i,a}$ feeds the usual update. The shift is applied in post-clip space (after the $\div 2$) because the audit measured the priors there. Applied to raw z it would be half strength. A commander who posts the typical commander score lands at 0. One who out-fights that baseline keeps the surplus, capped at +1.

**Rolling baseline.** The baseline blends the seed prior with the running mean of earlier commander rows' pre-shift post-clip z:

$$
\mathrm{baseline}[a] \;=\; \frac{n \cdot \overline{z}^{\,\mathrm{pre}}_a \;+\; s \cdot \mathrm{prior}[a]}{n + s}, \qquad s = 30
$$

At $n = 0$ the baseline equals the prior. As $n$ grows it tracks the observed commander mean. `commander_shrunk_baseline(axis, running_sum, running_count)` in `scripts/elo.py` computes it. `_rating_pass` walks matches in `(date, id)` order and takes the snapshot before each match's `compute_performance_index()` call, so a match never sees its own rows and a rerun reproduces every rating byte for byte.

A **locked** axis (listed in `COMMANDER_BASELINE_LOCKED_AXES`) skips the shrinkage:

$$
\mathrm{baseline}[a] \;=\; \mathrm{prior}[a] \quad\text{(exactly, no shrinkage)}
$$

The set has been empty since v2.14. A locked axis's running mean is still reported in `commander_baseline_observed`, so drift from the seed stays visible.

**Forensic emit.** Each commander delta in `elo_history.json` carries `axis_contributions_meta` (`{axis: {z_pre_shift, shift, z_post_shift}}`) beside the flat `axis_contributions`, and `axis_contributions[a]` equals its `z_post_shift`. Field reference: [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md#dataprocessedelo_historyjson).

#### History

- v2.14 (`ELO_SCHEMA_VERSION` 18): one prior, `enemy_damage_share` −0.171, the observed commander running mean over 508 rows when v2.14 shipped. `scripts/vtsr_t_variants.py` keeps the v2.13 priors for the v17 replay.
- v2.13 (17): the `thug_efficiency` prior (−0.106) left with its axis.
- v2.11 (15): the locked `target_lock_pct` prior (−0.10) left with its axis. `pve_share` stayed locked at −0.05 until v2.14, a sign inversion that rewarded commanders for PvE.
- v2.4 (`ELO_SCHEMA_VERSION` 5, `PIPELINE_VERSION` 15): eight axes in three groups: four shrinking priors from the audit (`mobility` −0.488, `thug_kill_rate` −0.164, `net_damage_share` −0.131, `thug_efficiency` −0.106), two locked hand-tuned priors (`target_lock_pct` −0.10, `pve_share` −0.05) and two role-blind axes (`thug_accuracy`, `snipe_bonus`). Frequent commanders gained about 50 to 150 points, and pre-v2.4 `peak_vtsr` is not comparable.

### 13.7.2 v2.5: row-level exclusion gates

A row whose player did not really take part leaves the rated lobby before z-scoring. `_rated_lobby()` in [scripts/elo.py](scripts/elo.py) drops any row flagged `is_campod`, `is_low_activity` or `is_zero_damage`. That player gets no delta in `elo_history.deltas[]`, no `matches_played` bump and no rating change for the match. The match still rates: everyone else is scored against the smaller lobby.

The flags are set per row in [scripts/process_stats.py](scripts/process_stats.py):

- `is_campod`: more than `CAMPOD_MAX_SHARE` (0.25) of match wall-clock in a camera pod (`CAMPOD_ODFS`: `evcamr_vsr`, `fvcamr_vsr`, `ivcamr_vsr`, `camerapod_vsr`). The share is `campod_share`.
- `is_low_activity`: the event-stream presence window, `(last_event_tick - first_event_tick)`, covers less than `LOW_ACTIVITY_MIN_PRESENCE` (0.75) of the match. One check catches late joiners and mid-match disconnects. The window is `presence_window_sec`.
- `is_zero_damage` (since v12): a thug who dealt 0 personal damage in a match where someone dealt some. Commanders are never flagged.

Retuning a threshold needs no schema bump, only a `PIPELINE_VERSION` bump so cached matches are restamped.

**Why.** A campod row scores zero damage and zero kills, which reads as the lobby floor on every axis and drags every other player's mean and spread. A late joiner lands near zero on every share of the full match. Omission is cleaner than a correction: the affected player keeps their rating exactly, and everyone else is z-scored against a lobby of real participants. The thresholds are conservative, so brief campod use and a player who dropped for the last 10% of a long match stay rated.

**Visibility.** The per-match Player Leaderboard keeps flagged rows at 55% opacity with `Campod` / `Partial` / `Idle` badges. The Campod and Partial tooltips quote `campod_share` and `presence_window_sec`. The Outcome card's team rosters (`renderFactionScoreboard()` in `js/app.js`) leave out campod and idle rows. `elo_current.json` counts each gate in `rows_excluded_campod`, `rows_excluded_low_activity` and `rows_excluded_zero_damage`. Field reference: [docs/DATA_DICTIONARY.md §10.2](docs/DATA_DICTIONARY.md#102-spectator-style-exclusion-flags).

History: v12 (`ELO_SCHEMA_VERSION` 12, `match.schema_version` 30) added `is_zero_damage`. v2.5 (`ELO_SCHEMA_VERSION` 6, `PIPELINE_VERSION` 16, `match.schema_version` 6) added the first two gates, which omitted 13 campod and 6 low-activity rows on the 84-match rated corpus of the time (about 2% of rated rows). Pre-v6 `peak_vtsr` is not comparable for players who had an excluded row.

#### 13.7.2.1 Worked example (v2.5 Domakus)

Real numbers from `data/processed/elo_history.json`, match `2026-05-08T23-46-02`: a 10-player rated lobby with no excluded rows. The digits are from the v2.5 rules, when the reference median still included teammates and the composite had eight axes.

**Inputs:**

- Player: **Domakus** at $R^T = 1689.81$, $n \approx 28$ prior rated matches.
- Lobby reference: $\bar{R}_i \approx 1500$ (median of the other 9 players' Thug ELO).
- Performance index: $P_i = +0.5665$, top of the lobby.

**Step 1: K-factor.**

$$
K_i = 40 \cdot \left(1 - \frac{28}{28 + 10}\right) + 12 \approx 22.53
$$

That is a settled veteran's K, about half a rookie's.

**Step 2: expected performance** ($S_R = 800$, Domakus out-rates the lobby by about 190 points):

$$
E_i = \frac{2}{1 + 10^{(1500 - 1689.81) / 800}} - 1 \approx +0.2667
$$

The model expects about $+0.27$ in lobby-z units. He scored $+0.567$, clearly above a bar that started high.

**Step 3: delta.**

$$
\Delta R^T_i = 22.53 \cdot 2.5 \cdot (0.5665 - 0.2667) \approx +16.89
$$

**Result:** $R^T = 1689.81 \to 1706.70$.

Domakus played this match as a thug (career split $43$ thug / $4$ commander), so the v2.4 commander shift does not apply, and every row cleared the gates. v2.5 changes only which rows enter the lobby. A campod row in this lobby would appear neither in Step 2's median nor in any axis's z-score.

### 13.7.3 v2.8: low-tier at-base lift

Retired in v22 (§13.7.10). `LOWTIER_LIFT_ENABLED = False`, so `compute_elo` returns its first, canonical pass, `elo_current.json` `lowtier_lift.enabled` is `false` and every `lowtier_lift_factor` is 0. The code stays because `scripts/study_vtsr_t_fairness.py` and the joint model's frozen baseline (`BASELINE_RULES` in `scripts/joint_test.py`, which turns the lift back on) replay it.

**What it did.** Low-rated thugs are often left without a ship by their commander and sit on foot at base, while every share axis still divides by the whole match. The lift rescored those rows over the time they were not stranded.

**Signal.** `_compute_positioning` in [scripts/process_stats.py](scripts/process_stats.py) emits `metrics.at_base_pilot_sec`: seconds on foot (`is_pilot_odf()`, substring `user_m`) within `personal_base_radius` of spawn, the same base region the mobility axis used. Walking back from a death in the field does not count.

**The lift.** In [scripts/elo.py](scripts/elo.py) `compute_performance_index`, for each non-commander row with eligibility and at-base time above 0:

$$\text{kr}_{\text{eff}} = \frac{\text{pvp\_kills} + \alpha_{\text{PvE}}\cdot\text{pve\_kills}}{\text{minutes} - \text{at\_base}/60}, \quad z_{\text{eff}} = \frac{\text{clip}(\frac{\text{kr}_{\text{eff}} - \mu}{\sigma}, -2, +2)}{2}$$

$\mu$ and $\sigma$ are the canonical full-time lobby mean and standard deviation. Since v2.14 `LOWTIER_LIFT_AXIS` is `enemy_damage_share`, and the effective value is the player's share scaled by $\text{minutes} / (\text{minutes} - \text{at\_base}/60)$ against the unchanged lobby total. The kill-rate form above stays for the v17 replay. The row's post-clip z becomes $z' = \text{clip}(z_{\text{full}} + (z_{\text{eff}} - z_{\text{full}})\cdot\text{factor}, -1, +1)$, and every other row is untouched. `LOWTIER_LIFT_MIN_SHIP_MIN` (2.0) skips rows with less than 2 effective minutes.

**Eligibility.** With the switch on, `compute_elo` runs `_rating_pass` twice: a canonical pass, then `eligibility = clip((LOWTIER_LIFT_CUTOFF − canonical_vtsr) / LOWTIER_LIFT_TAPER, 0, 1)` (cutoff 1460, taper 60), then a lifted pass. Keying on the canonical rating means the lift cannot sustain its own eligibility. Commanders were never eligible, since they build their own ships.

**Outputs.** `elo_current.json` keeps the top-level `lowtier_lift` block (`enabled`, `cutoff`, `taper`, `axis`, `min_ship_minutes`, `eligible_count`) and the per-rating `lowtier_lift_factor`.

#### History

- v22 (`ELO_SCHEMA_VERSION` 22): retired. With the reference set against opponents, the lift made thug ratings worse at predicting winners and lifted players past the ones above them (§13.7.10).
- v2.14 (18): `LOWTIER_LIFT_AXIS` moved from `thug_kill_rate` to `enemy_damage_share`.
- v2.8 (`ELO_SCHEMA_VERSION` 8, `PIPELINE_VERSION` 21, `match.schema_version` 9): added on `thug_kill_rate`, with `at_base_pilot_sec` / `at_base_pilot_share` in positioning. About 10 eligible players gained (Monkey and judgeguns about 15 to 19 points), and pre-v8 `peak_vtsr` is not comparable.

### 13.7.4 v2.9: pilot-victim kill/death exclusion

A kill whose victim is an on-foot pilot (`is_pilot_odf(victim_odf)`, substring `user_m`) counts for neither side. The `UnitDestroyed` real-vehicle branch in [scripts/process_stats.py](scripts/process_stats.py) drops it from kills, deaths, `kill_rivalry`, `per_ship_combat`, `effective_pvp_kills` and `kills.by_vehicle`, and keeps it in `kills.feed[]` with `is_pilot_victim: true`. The gate reads only the victim, so a pilot who destroys a ship keeps the kill. Full rule: [docs/DATA_DICTIONARY.md §8.1](docs/DATA_DICTIONARY.md#81-pilot-victim-exclusion-v29).

Ejected pilots are near-harmless, so farming them earned easy kills and dying on foot to artillery cost an unearned death. The gate no longer moves VSR-T: since v2.14 the rating reads only damage, and damage to, from or as a pilot always counted.

History: v2.9 (`ELO_SCHEMA_VERSION` 8 → 9, `PIPELINE_VERSION` 25 → 26, `match.schema_version` 13 → 14) added the gate while `thug_kill_rate` was an axis, so the corpus was re-rated. Pre-v9 `peak_vtsr` is not comparable.

### 13.7.5 v2.10: snipe/T-key de-weight

Superseded by v2.11 (§13.7.6), which removed both axes. v2.10 cut `snipe_bonus` from 0.05 and `target_lock_pct` from 0.04 to 0.005 each in `THUG_WEIGHTS` ([scripts/elo.py](scripts/elo.py)).

**Why.** Each axis is z-scored against the lobby, so a player who never snipes or never uses the T-key lands below the mean and takes a negative contribution. Strong thugs who skipped the two least important signals were handicapped. A smoke-test re-rate lifted exactly those players (Sev +12.6, blue +15.5, econchump +21) with no inversions at the top.

The six core axes kept their weights, so the raw dict summed to about 0.92. The composite renormalizes over the axes present (`weights[a] = THUG_WEIGHTS[a] / sum(available)`), so each core axis rose about 8.7% in effective weight and the two luxury axes sat near 0.5% each. The Player Profile dropped both axes from its coaching cards and ordered its Strengths & weaknesses panel by weight. Both panels have since been retired ([js/player.js](js/player.js)).

History: v2.10 (`ELO_SCHEMA_VERSION` 9 → 10, no `PIPELINE_VERSION` or `match.schema_version` bump) changed weight values only, and the output kept 8 weight keys. Pre-v10 `peak_vtsr` is not comparable.

### 13.7.6 v2.11: luxury axes retired

`snipe_bonus` and `target_lock_pct` are not rating inputs. v2.10 had kept them at 0.005 so the bars could show them, and players read those bars as rating causes. v2.11 removed both from `THUG_WEIGHTS` and `compute_performance_index`, and dropped the locked `target_lock_pct` commander prior.

**Where the stats went.** Snipes stay on the per-match snipe feed and the Chris Kyle card. T-key usage is a column on the per-match Weapons & Accuracy table (`#accuracy-table`, joined from the unfiltered `positioning` block). Both are descriptive performance axes on the player pages (§14.8: the v2.11 builders as lobby z-scores, display only). The Player Performance Radar (`js/charts-radar.js`) keeps its T-Key spoke. Neither radar is the rating composite.

History: v2.11 (`ELO_SCHEMA_VERSION` 14 → 15, no `PIPELINE_VERSION` or `match.schema_version` bump) left six axes (raw sum 0.91), and `axis_means` / `axis_contributions` carried 6 keys. Max |ΔVSR-T| was 3.6 (2026-10-06, 45 players), and pre-v15 `peak_vtsr` is not comparable.

### 13.7.7 v2.12: accuracy axis retired, hits reconstructed

`thug_accuracy` is not a rating input, and accuracy has a reconstructed estimate that counts hits on AI and buildings.

**Why the axis left.** The collector writes a `BulletHit` only when shooter and victim are both players (`record_bullet_hit` returns otherwise), while `BulletInit` counts every round a player fires. A chain gun or Plasma Stream fired at an extractor is a fired round and a `DamageDealt` row, never a `BulletHit`. `thug_accuracy` divided human hits by every round fired, so economy fire scored as misses, and its sign agreement with the winner on determined matches was 39.5%. `_thug_accuracy_lobby` stays in `scripts/elo.py` for the candidate in `critique/decisions/accuracy-recon-axis.md`. `compute_performance_index` does not call it.

**Damage normalization.** Before collector commit `103284d` (2026-08-30), each damage event was written once per game world. `r = DD_pvp / BH_pvp` (PvP `DamageDealt` events per PvP `BulletHit`) is 1.0 on later v4 matches and about 2.15 before. `match.event_calibration.damage_scale` is `1/r` when `r >= 1.5` (`DAMAGE_DUP_MIN_R`), applied after the sentinel filter and in the timeline recompute. Memo: `critique/decisions/damage-multiworld-dedup.md`.

**Reconstructed hits.** `pve_hits_est = min(non-human damage events / r, shots − human hits − self hits)`, and `accuracy_est` is total hits over rounds fired. Human hits stay exact. The UI marks the estimate with `~`.

**Slot-credited recordings.** Three recordings from 2026-04-16 (`SLOT_CREDITED_MATCHES`, collector `d72eb40`) credit every unit on a team slot to that slot's player in `BulletInit` and `BulletHit`, so their PvP accuracy read 52–84%. `_repair_slot_credited_events()` runs before calibration. It sets the victim to 0 on a hit whose victim ODF is not the ship that player is in, and the shooter to 0 on a shot or hit whose ordnance the shooter's ship cannot fire (`scripts/odf_fit.py`, shared with the Playstyle Analysis build). That collector build recorded non-human hits, so `hits_est_source` is `wire` for them. Their damage events were never mis-credited and the damage scale keeps the fallback r, so ratings did not move (gate `_investigation/golden_slot_credit_inert.py`).

History: `PIPELINE_VERSION` 63 → 64 added the slot-credit repair. v2.12 (`ELO_SCHEMA_VERSION` 15 → 16, with `PIPELINE_VERSION` 55 → 56 and `match.schema_version` 31 → 32 for the calibration and estimates) retired `thug_accuracy`, leaving five axes with a raw sum of 0.76. Pre-v16 `peak_vtsr` is not comparable.

### 13.7.8 v2.13: efficiency axis retired

`thug_efficiency` is not a rating input. It was `(pvp_dealt + 0.5 * (pve_dealt − structure_dealt)) / max(1, dealt − structure_dealt)`, about 21% of the index. Spending damage on scavengers and bases lowers the ratio, so the winning side scored lower on it: sign agreement on 188 determined matches was 38.8% (Wilson CI 32.2–46.0%). Agreement stayed below 50% on v4 and v1 recordings alike, and the ranking was unrelated to damage volume (Spearman −0.04 against net damage). `_thug_efficiency_lobby` stays in `scripts/elo.py`, uncalled, and is not a re-admit candidate. Memo: `critique/decisions/thug-efficiency-retirement.md`.

We did not add damage per minute in its place. Lobby z-scoring cancels the shared match clock, so damage per minute ranks the same as damage dealt, which net damage share already carried (correlation 0.89 inside a lobby).

History: v2.13 (`ELO_SCHEMA_VERSION` 16 → 17, no `PIPELINE_VERSION` or `match.schema_version` bump) removed the axis and its −0.106 commander prior, leaving net damage and kill rate at 33.3% each, PvE share 20% and mobility 13.3% after renormalization. Max |ΔVSR-T| was 82.0 (dd, 2026-10-12), and pre-v17 `peak_vtsr` is not comparable.

### 13.7.9 v2.14: enemy-damage rating

VSR-T scores one axis, `enemy_damage_share`: the player's `personal.enemy_dealt` over the lobby total. Every enemy target (players, scavengers, extractors, AI units, buildings) pays the same per point. Friendly units, loose scrap and props do not count. `THUG_WEIGHTS = {"enemy_damage_share": 1.0}`, and `weights`, `axis_means` and `axis_contributions` carry that one key. The commander prior is in §13.7.1.

**Why.** Players read the four-axis composite as anti-PvE: PvE kills counted at half on kill rate, and players with a PvE-heavy damage mix rated lower (career Spearman −0.81 between PvE share and VSR-T). Per unit the scorer did the opposite: damage to AI earned about twice the score of damage to a player through `pve_share`, and a scav kill scored 1.21× a tank kill. The ranking came from volume, because every thug's PvE is a similar 6–9% of lobby damage and extra PvP is what separated players. `dealt` and `pve_dealt` also never checked the victim's side, so 16% of "PvE" was friendly AI and buildings, loose scrap and props. Kill rate (correlation 0.72 with damage dealt) and mobility (0.62) mostly repeated damage, and kill rate missed bail-outs and snipes.

**Input.** `_damage_category()` in `scripts/process_stats.py` buckets every player-dealt damage event by shooter side against victim side into the `enemy_*`, `friendly_*` and `noteam_*` fields on `leaderboard[].personal` (and `bench_prefix.personal`). The six `*_dealt` categories plus `self_dealt` partition `dealt`. Gate `_investigation/golden_enemy_damage_inert.py` (ratings byte-identical, partition holds on every row) passed before the rating changed. Field reference: [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md#leaderboard).

**Decision.** The rule was pre-registered in `critique/decisions/vtsr-t-enemy-damage.md`. `scripts/vtsr_t_variants.py` replays `compute_elo` in memory per variant and scores each on decided matches with pre-match ratings only: thug-gap AUC with a paired bootstrap against v17, log-likelihood gained over the commanders' VSR-C gap, and split-half reliability. No variant predicted winners (AUC 0.51–0.54), so the rule walked the candidates simplest-first and promoted enemy damage alone: AUC 0.527 (no different from v17), reliability 0.951 against 0.878. Late building damage was 8.3% of the winners' enemy damage, under the memo's 10% trim threshold, so v2.14 kept it.

**Forward check.** After 40 decided matches dated after 2026-10-24, run `python scripts/vtsr_t_variants.py --since 2026-10-25` and revert if the shipped AUC falls more than 0.05 below the v17 replay.

**PvE premium.** `scripts/study_pve_denial.py` measured the pool income an enemy loses per kill on 144 telemetry matches. An extractor kill costs about 28 scrap over 2 minutes (79 over 5, an upper bound), against the 1.43× tank credit its 5000 HP earns at 1:1 pay. A scavenger kill costs 8–43 scrap of income on top of its 20-scrap price, against 0.86×. We propose no premium above 1:1.

**Frontend.** Axis lists render from `elo_current.weights`. Player-page radars fall back to bars below three axes (`VTSR_RADAR_MIN_AXES` in `js/player.js`, `.vt-axis-bar-median` marks the median). The ELO page's axes pane is **What counts** (pill hidden, pane and `?tab=axes` link kept), and its copy (`AXES` / `RETIRED_AXES_NOTE` in `js/vtsr-explainers.js`) names the one key.

#### History

- v22 (`ELO_SCHEMA_VERSION` 22): building damage in the last 180 s leaves the axis (§13.7.10).
- v19 (19, `match.schema_version` 35): damage from a player's laid mines counts in `enemy_dealt`. Pre-v19 `peak_vtsr` is not comparable.
- v2.14 (`ELO_SCHEMA_VERSION` 17 → 18, input fields first at `PIPELINE_VERSION` 56 → 57 and `match.schema_version` 32 → 33): replaced net damage share, thug kill rate, PvE share and mobility. Max |ΔVSR-T| was 309.9 (VTrider, 2026-10-24), and pre-v18 `peak_vtsr` is not comparable.

### 13.7.10 v22 interim revision: opponents-only reference, late-demolition trim, lift retired

v22 changed three constants in `scripts/elo.py` so the team result stops leaking into a personal rating. Memo: `critique/decisions/vtsr-t-interim-revision.md`. Harness: `python scripts/study_vtsr_t_fairness.py` (stdlib, writes `_validation/vtsr_t_fairness.{md,json}`).

| Constant | Before | v22 |
|---|---|---|
| `EXPECTED_REFERENCE_POOL` | `"lobby"` | `"opponents"` |
| `ENEMY_DAMAGE_TRIM_LATE_STRUCTURE` | `False` | `True` |
| `LOWTIER_LIFT_ENABLED` | `True` | `False` |

- `_reference_indices(i, teams)` picks the rows whose ratings set player `i`'s expected score, falling back to every other rated row when the other team has none. Both callers use it: `_rating_pass` and `_shadow_score_match`. Teams come from `_row_team()` (the row's `team`, else its slot), as the wins ladder derives them.
- The trim subtracts `personal.enemy_structure_dealt_late`, building damage in the last `STRUCTURE_LATE_SEC` (180, `scripts/process_stats.py`) of the recording. It anchors on the end of the recording because the deciding tick is missing for most rated matches (209 of 292 at adoption).
- The lift goes because it reacts to the other two. With the reference fixed and the lift on, the thug gap's likelihood gain over the commander gap fell from 4.87 to 3.37 and today's win formula got worse by 0.009 log-loss. With the lift off the figures were 5.15 and +0.0002. The lift is about 120 points at a factor of 0.6, larger than its 60-point taper, so it lifted players past the ones above them.

**Why.** VSR-T is a personal performance rating, and the team result leaked into it two ways. With teammates in the reference, strong teammates lowered a thug's bar and weak ones raised it: score minus expectation rose +0.040 per 100 points of team gap (z 4.0). Late demolition paid the winners: building damage in the last 180 s was 8.5% of a winning thug's enemy damage and 1.9% of a losing thug's. With the match result held fixed the gap slope disappears, so the two are one leak seen twice.

**The rule (five gates, all passed).** Team-gap slope +0.040 → −0.001. Team-result share 23.2% → 13.7%. Split-half reliability 0.957 → 0.983. Same-game tier ordering 70.7% → 73.4%. Today's win formula on 292 recorded duels +0.0002 ± 0.0040 log-loss. Winner AUC is reported and is not a gate (0.610 → 0.609 on the 57 matches since 2026-10-25). The rule was written after these numbers were seen. The memo says so and registers a forward check after 40 more decided matches.

**Output shape.** `elo_current.json` gains `expected_reference_pool` and `trim_late_structure_damage`. `CMDR_ELO_SCHEMA_VERSION` 14 → 15. No `PIPELINE_VERSION` or `match.schema_version` change.

**Frontend.** In `js/vtsr-explainers.js` the match-score and expected-bar captions and both worked examples read their rows live from `elo_history.json` / `elo_commander_history.json` on the ELO page and print no VSR-T rating, change or team gap. The v22 values remain only as a fallback (gate `_investigation/check_explainer_examples.mjs`). In `js/elo.js` `renderFairnessTab()` the "Stranded at base?" card is gone and "Your teammates don't set your bar" and "Knocking down a beaten base doesn't count" are new.

**Undo.** Set the three constants back and bump both schema versions. At the old values `elo_history.json` is byte-identical to the v21 file.

History: v22 (`ELO_SCHEMA_VERSION` 21 → 22, 2026-11-26) moved 24 players with 25+ rated matches by up to 110 points (mean 44, 7 half-band changes). Pre-v22 `peak_vtsr` and pre-v15 `peak_vtsr_c` are not comparable.

### 13.8 Tier ladder

VSR-T is shown as a band, never a number. Six numbered tiers with no flavor names, each 200 points wide and anchored at 1500, run from Tier 0 at the top to Tier 5. A new player starts at the bottom of Tier 3. The lines live in `scripts/vtsr_bands.py` (`TIER_LINES`, `TIER_SPLITS`, `TIER_WIDTH`, `RATING_FLOOR`). The open-ended Tier 0 bar is drawn 200 points wide and pins once a rating passes 2300 (`TIER_0_TRACK_TOP`). Re-space the lines if the ladder gets there.

| Tier | Badge | VSR-T range | Width | What it takes |
|---|---|---|---|---|
| 0 | 0   | $\geq 2100$  | open  | Top of the ladder. Sustained dominance of the lobby's enemy damage across many matches. |
| 1 | I   | 1900 – 2099 | 200   | Consistently well above the lobby. |
| 2 | II  | 1700 – 1899 | 200   | Above-median performance. |
| 3 | III | 1500 – 1699 | 200   | League anchor. Every fresh player starts at the bottom of this band. |
| 4 | IV  | 1300 – 1499 | 200   | Below median, still rated. Loss aversion buffers the slide. |
| 5 | V   | 1000 – 1299 | 300   | Training band. Floor at 1000. Losses taper to zero as you approach it. |
| none | ?   | Provisional | n/a  | $\texttt{matches\_played} < 10$ (`ELO_PROVISIONAL_THRESHOLD`). Rated, but shown with a `?` chip instead of a tier: `tier: null`, `data-tier="provisional"` (Tier 0 is a real tier). |

**Why bands.** VSR-T is a thug form rating, not a win/loss Elo. Each match scores the player's share of the lobby's enemy damage (`enemy_damage_share`), and the rating moves by how far that score beat or missed the prediction. One game moves it 10 to 25 points, and players closer than the bootstrap noise σ (`latest.bootstrap_proxy_std_median` in `validation_summary.json`) cannot be told apart. So no page shows a VSR-T number: not the rating, the peak, a team mean, gap or sum, before and after, or a per-game change. VSR-C keeps its numbers. Balonce, Tools Suggest and every sort still read the raw values.

**Bands.**

- Each tier splits at its midpoint into an Upper and a Lower half (splits 1150 / 1400 / 1600 / 1800 / 2000 / 2200, Tier 0 split as if 200 wide): twelve bands, index 0 (Tier 5 Lower) to 11 (Tier 0 Upper).
- `walk_bands()` replays each player's post-match ratings in order. A player enters an adjacent band only after clearing its edge by `BAND_BUFFER` (20) points, tier lines included, so the displayed tier is sticky too.
- `elo.py` writes per-rating `band_index` / `band_tier` / `band_half` / `band_label` and the top-level `band_config` on the canonical pass only (the alpha-override files publish a blend the thug sequence does not describe). Bands never change a rating. Field reference: [DATA_DICTIONARY §11](docs/DATA_DICTIONARY.md#dataprocessedelo_currentjson).
- Pages read the tiers from `band_config` through `VTSRDisplay.tiers()` / `tierFor()`, and `js/vtsr-display.js` keeps a copy as its default until `setConfig(elo)` runs. `scripts/generate_player_pages.py` reads `vtsr_bands.tiers()` and `scripts/generate_map_pages.py` reads `vtsr_bands.ON_PAR_DELTA`. Nothing else hardcodes tier lines. Check: `python _investigation/check_vtsr_bands.py`.

**Shared renderer.** `js/vtsr-display.js` (`window.VTSRDisplay`) draws every VSR-T display. The home page, the match dashboard, `/elo/`, `/player/` (and its stubs) and `/tools/` load it.

- `bandFor`: the pipeline's sticky band for a current row, raw lookup as fallback, Provisional below `provisional_threshold`. `rawBandFor` covers historical values with no stored band (a match's `before`, a match-log `after`, a peak).
- `bandChipHtml`: tier badge plus Upper / Lower, or a compact ▲ / ▼ caret. `{ muted: true }` adds `.vt-band-chip--muted`.
- `positionBarHtml`: the tier track with the current half lit and a soft marker ±σ wide, no digits. `positionPinPct` is the white pin.
- `deltaVerdict` / `verdictChipHtml`: Beat expectation, On par or Below expectation. A change under `on_par_delta_pts` (3) either way is On par.
- `gapToWinShift` / `winShiftText`: a team VSR-T gap as its effect on win chance, the `scripts/elo_commander.py::expected_score` logistic without the commander term (defaults λ 1, scale 400).
- `ladderCompare`: the `/elo/` default order as one list (band, then pin, then name). The home page uses it to find a followed player's ladder neighbours.
- `applyTierAxis`: a Chart.js y-axis labelled by tier.
- `SMALL_FORMAT_RATINGS_VISIBLE`: the site-wide switch for VSR-1v1 and VSR-2v2, `false` today. While false, no page fetches or shows their JSON.

**Surfaces.**

- `/elo/` holds the only full VSR-T ladder, grouped by tier with Upper / Lower sub-groups. The default sort is Position (`vtsrSortState = { key: 'position', asc: false }` in `js/elo.js`): the white pin orders players inside each half, closest to promotion first. Band sorts names A–Z inside a half. Any other column reorders the whole tier.
- Columns: Band · Player · Position · Win% · PvP K/D · Acc · Peak · Matches. Peak is a muted chip. Position is wider (`min-width: 8rem`) with a 6 px bar. The expandable detail panel shows the last match.
- The banner reads: "VSR-T is a performance rating, not a win/loss Elo. It moves when you play better or worse than expected, and winning the game does not move it."
- A legacy `?rating=wins` link opens the thug pane, and `stripLegacyRatingParams()` drops `rating` and `w`.
- Charts keep the line on a tier-labelled axis: the player Trends tab, the Compare view and the Players hub's quarterly form chart (`js/players-tab.js`).
- The topnav name stays ELO, because VSR-C is a classical Elo.

#### History

- 2026-10-24 (display-only): six 200-point tiers (`band_index` 0–11) replaced five 150-point tiers. The v2.14 single axis had widened the rating spread (std 109 → 177) and pinned the top player past the Tier 1 bar.
- Sticky bands shipped with no `ELO_SCHEMA_VERSION` or `PIPELINE_VERSION` bump, and `elo_history.json` stayed byte-identical. On the 2026-10-22 corpus the buffer cut label changes from 413 to 173.
- Retired on `/elo/`: the σ `≈` tie chips, the wins-weighted preview toggle and the Last game column.

### 13.9 Match exclusion + provisional rules

A match rates only when it is a full team game with a recorded team winner.

**Match gates.** `compute_elo` tests these in order and records the first that fires as `exclusion_reason`:

1. `void`: the operator voided the match during adjudication.
2. `low_player_count`: fewer than 6 leaderboard rows with `is_campod` false (`ELO_MIN_PLAYER_COUNT`). Idle thugs and partial rows count here, then drop out of the rated lobby while the match still rates. Raw `player_count` is the slot count, not the gate.
3. `short_side`: a side with fewer than 3 such rows (`ELO_MIN_PER_SIDE`, from `scripts/match_format.py`).
4. `short_duration`: cannot fire, because `ELO_MIN_DURATION_SEC` is 0. The branch and counter stay so old reasons reconcile.
5. `cancelled`: the host attested `GAME_CANCELLED` (`winner.decided_by == "cancelled"`).
6. `draw`.
7. `no_winner`: `winner.decided_by` is not `attested` (host dialog), `clean_win` / `contested` (recycler and factory deaths) or `adjudicated` (operator sign-off), or `winner.team` is not 1 or 2. That covers unclear games and games signed off as unknown.

A match that clears every gate with no row left after the row flags is `empty_lobby`. An excluded match bumps no `matches_played` and moves no rating. It stays in `elo_history.json` with `match_excluded: true` and empty `deltas`, so the `matches_excluded_*` counters reconcile. Cancelled and drawn matches also get a never-applied `shadow` block (§13.9.1). VSR-C, VSR-1v1 and the three VSR-2v2 ladders apply the same recorded-winner rule. Field reference: [DATA_DICTIONARY §11](docs/DATA_DICTIONARY.md#dataprocessedelo_historyjson).

- **Provisional.** A player with `matches_played < 10` (`ELO_PROVISIONAL_THRESHOLD`) shows a `?` chip instead of a tier. They are rated, and the chip says the rating still moves fast. It is independent of ladder eligibility: a 12-match player has a tier badge and still sits under Not on the ladder yet.
- **Ladder eligibility.** A place on the `/elo/` ladder needs `matches_played >= 25` (`ELO_LADDER_MIN_MATCHES`) and `inactive_status == "active"`: a corpus `leaderboard[]` row or a duel in [F9bomber](https://f9bomber.com)'s ledger within 90 days of the newest corpus match (`INACTIVITY_WINDOW_DAYS`), or 3 games after a gap (`COMEBACK_GAMES_REQUIRED`). A lookup miss is inactive. Everyone else sits under Not on the ladder yet with no place number and a chip (`Inactive · Nd ago`, `Returning · N of 3` or a match count). A player never seen reads `Inactive` with no day count. The rule is display-only (`leaderboard_eligible`, top-level `inactivity_window_days` / `comeback_games_required` / `corpus_latest_date`), and the activity clock is `scripts/inactivity.py`. Memos: `critique/decisions/vtsr-t-ladder-eligibility.md`, `critique/decisions/vtsr-inactivity-threshold.md`. Do not retune 25 / 90 / 3 to chase a name. It is separate from the K-factor inactivity boost (`K_INACTIVITY_BOOST_*`), and Tools and Balonce read the rating, not ladder membership.
- **Career visibility floor.** `VTAggregate.build()` drops `career_stats[]` rows under 5 matches in scope (`MIN_CAREER_MATCHES`) unless the caller passes `minMatchesThreshold`. No rating reads it. Details: [DATA_DICTIONARY](docs/DATA_DICTIONARY.md#aggregate-shape-built-in-memory-by-vtaggregatebuild).
- **Ratings are corpus-wide.** The match picker never touches them, and the Players hub filter bar narrows who is listed without re-rating anyone. A rating that changed with the viewer's filter would mean something different on every screen.

History: v21 (`ELO_SCHEMA_VERSION` 21) made a recorded team winner a requirement on every ladder (reasons `no_winner` and `draw`). Pre-v21 `peak_vtsr` is not comparable. v20 (`ELO_SCHEMA_VERSION` 20, 2026-11-08) dropped the 240 s minimum match length. Pre-v20 `peak_vtsr` is not comparable.

#### 13.9.1 Shadow scoring for cancelled and drawn matches (display-only)

A cancelled or drawn game was really played, but its result does not rate. `_shadow_score_match()` in [scripts/elo.py](scripts/elo.py) scores it anyway, with the same `compute_performance_index()` call, opponent reference and delta arithmetic as the rated path, and publishes the answer marked as never applied:

```json
"shadow": {
  "applied": false,
  "reason": "cancelled",
  "deltas": [
    { "name": "Domakus", "steam64": "...", "is_commander": true,
      "before": 1685.93, "performance": -0.3669, "expected": 0.2023,
      "would_delta": -20.51, "axis_contributions": { } }
  ]
}
```

The entry's own `deltas` stays `[]`, so `elo_commander.py`'s `match_excluded` skip and every other consumer are unaffected. The field is `would_delta`, never `delta`, so no consumer reads it by accident. Field reference: [DATA_DICTIONARY](docs/DATA_DICTIONARY.md#historyshadow-never-applied-scoring-for-cancelled-and-drawn-matches).

**Scope.** `SHADOW_EXCLUSION_REASONS = ("cancelled", "draw")`. The player-count gates run first, so a shadowed match has a full lobby, and any length qualifies. `void` and `no_winner` matches get no block: the operator said the game does not count, or there is no result to frame. Neither does a lobby with no row left after the row flags.

**Read-only by construction.** The scorer receives rating state as plain-dict snapshots (`dict(thug_elo)`, `dict(matches_played)`, `dict(last_match_dt)`), so a stray write cannot reach `_rating_pass`'s live dicts. None of the rated path's mutations may happen here: no `thug_elo` advance, no `matches_played` bump (it would shift every later K-factor), no `last_match_dt` stamp (it would shift every later inactivity boost), no `axis_running_*` / `commander_axis_running_*` accumulation, no `win_history` append. Its one write, `canonical_before_out[match_id]`, is read back only for that match.

**Gate.** `_investigation/golden_shadow_inert.py` checks three things across `elo_current.json`, `elo_history.json`, the forensic variant pairs and `elo_commander_history.json`:

- Presence: the block is emitted, so the inertness test cannot pass vacuously.
- Strip: re-run with `SHADOW_EXCLUSION_REASONS` disabled. `elo_history.json` must be byte-identical once `shadow` is removed, and every rating must match.
- Perturb: corrupt every shadow value, including flipping `applied` to `true`. VSR-C's duel stream must stay byte-identical.

**Consumers.** The Balonce Meter's How it was going zone (§13.14), the per-match Elo tab, the match leaderboard's VSR-T Δ column and the For you rating card (`js/match-you.js`). They label it measured, not applied: VSR-T shows the verdict and the unchanged band, and VSR-C shows both branches (had they won, had they lost).

History: shadow scoring shipped for cancelled matches with no version bump: the elo files sit in the `load_cache_index()` skip set and regenerate every run, per-match JSON is untouched and nothing re-rates. v21 added draws to `SHADOW_EXCLUSION_REASONS`.

### 13.10 File-format reference

`scripts/elo.py` writes two files every run:

- `data/processed/elo_current.json`: one row per rated player, plus the run's constants, band rules and exclusion counters.
- `data/processed/elo_history.json`: per-match deltas in chronological order, with `axis_contributions` and, on commander rows, `axis_contributions_meta`. Excluded matches keep an entry with empty `deltas`.

Field reference: [DATA_DICTIONARY §11](docs/DATA_DICTIONARY.md#11-vsr-t-and-vsr-c-outputs). The constants sit at the top of [scripts/elo.py](scripts/elo.py).

### 13.11 Loadout and per-ship combat

Every `leaderboard[]` row carries two per-ship blocks built from `UpdateTick` ship samples. `loadout` holds time per ship plus the primary and secondary ship. `per_ship_combat` holds kills, deaths, damage, shots, hits, accuracy and PvP K/D per ship, each event joined to the player's ship at that moment through the running `s64_to_current_odf` map. Ships are keyed by raw ODF stem, with no class taxonomy, and pages label them from `data/processed/ship_names.json`. Events before a player's first `UpdateTick` land in an `"unknown"` bucket with no ship time, so no row is emitted for them.

No rating script reads either block, though `_is_campod_row()` in `scripts/process_stats.py` derives `is_campod` from `loadout.ships`, and that flag drops the row from the rated lobby. Display consumers: the match dashboard's player card (Loadout Profile, Per-Ship Combat), the `/elo/` detail panel, the profile's Loadout tab, the Players hub's Ship specialists and ship filter, and the `thug_supply` loss counts. `js/all-matches-aggregator.js` sums them into `career_loadout` and `career_per_ship_combat`, rederiving primary and secondary ship from summed seconds. Field reference: [`leaderboard[]`](docs/DATA_DICTIONARY.md#leaderboard), [`career_stats[]`](docs/DATA_DICTIONARY.md#career_stats).

History: v2.3 (`match.schema_version` 4) added both blocks with display names from `prettify_odf()`. A later pipeline change switched `name` and `ship_name` to the raw stem, because ships sharing a `unitName` produced mixed labels such as "Scout (fvscout_vsr)".

### 13.12 VSR-C commander rating (experimental)

VSR-C rates commanders on wins and losses alone. Every rated match with a recorded winner is a duel between its two commanders, and the expected score accounts for which side had the stronger thugs. Duels from [F9bomber](https://f9bomber.com)'s match log add games we never recorded. Duels with economy telemetry also carry an economy composite. It is recorded, not scored.

`scripts/elo_commander.py` holds the model (`CMDR_ELO_SCHEMA_VERSION` 15). `compute_commander_elo(all_match_data, elo_history, external_duels=None, external_overlap_ids=None, combat_ship_stems=None)` returns `(current, history)`, and `scripts/process_stats.py` calls it after the canonical VSR-T emit to write `data/processed/elo_commander_current.json` and `elo_commander_history.json`. Both files sit in the `load_cache_index()` skip set and recompute every run, so VSR-C has no `PIPELINE_VERSION`, `ELO_SCHEMA_VERSION` or `match.schema_version` interaction. The ladder is corpus-wide and picker-unaware. The module does no I/O when the pipeline passes the combat-ship stems. A standalone call reads `data/combat_ship_odfs.json` once. Field reference: [DATA_DICTIONARY.md §11](docs/DATA_DICTIONARY.md#dataprocessedelo_commander_currentjson-elo_commander_historyjson-vsr-c). A season rating per calendar half, seeded from this one, is in §13.18.

#### Rated set and update rule

A recorded match becomes a duel when all of these hold:

- It is in `elo_history.json` with non-empty deltas, so every §13.9 gate has passed. Match length is not a gate.
- `winner.decided_by` is in `DETERMINED_DECIDED_BY` (`adjudicated`, `attested`, `clean_win`, `contested`) and `winner.team` is 1 or 2.
- Both commanders are found: `leaderboard[].is_commander` first, then `match.team_leaders`.
- The match id has not already rated a duel. Two submitters' files on one id give two `elo_history` entries, and the walk rates the first (`matches_skipped_duplicate_recording`), so one game is one duel.

Draws are not rated (`matches_skipped_draw`). Undetermined matches count in `matches_skipped_undetermined`, and roster gaps or join failures in `matches_skipped_missing_commander`. VSR-T v21 excludes draws and no-winner matches first, so the draw and undetermined counters read 0.

$$E_A = \frac{1}{1 + 10^{-\left((R_A - R_B) + \lambda\,(T_A - T_B)\right)/400}} \qquad \Delta R_A = K_A\,(S_A - E_A)$$

- $T$ is the mean pre-match VSR-T of each team's non-commander rated rows (`_team_thug_means`), read from the `before` values on that match's `elo_history` deltas, so the duel's own result never leaks in. A side with no joinable thug row zeroes the handicap term.
- $\lambda$ = `CMDR_LAMBDA_TEAM_HANDICAP` = 1.0: a 100-point average-thug advantage counts like 100 rating points. The validator ablates it over {0, 0.5, 1.0, 1.5}. It stays 1.0 until that ablation separates from noise.
- The logistic scale is 400, as in chess. VSR-T's 800 is tuned for performance against a lobby median, and a head-to-head win probability is the textbook case.
- K is symmetric: `K = K_FLOOR + (K_BASE − K_FLOOR) · max(0, 1 − games/PRIOR)`, 40 falling to 20 over the first 5 duels. A duel is zero-sum, so there is no loss aversion. The pool is small, so there is no rating floor.

| Constant | Value | Meaning |
|---|---|---|
| `CMDR_ELO_ANCHOR` | 1500.0 | Debut rating |
| `CMDR_K_BASE` / `CMDR_K_FLOOR` | 40.0 / 20.0 | K decay endpoints |
| `CMDR_PROVISIONAL_PRIOR` | 5.0 | K decay horizon (games) |
| `CMDR_PROVISIONAL_THRESHOLD` | 5 | Provisional badge below this many rated duels |
| `CMDR_LOGISTIC_SCALE` | 400.0 | Expected-score logistic scale |
| `CMDR_LAMBDA_TEAM_HANDICAP` | 1.0 | Thug-strength handicap weight |
| `CMDR_K_EXTERNAL_SCALE` | 1.0 | K multiplier on F9bomber duels |
| `DETERMINED_DECIDED_BY` | adjudicated · attested · clean_win · contested | Rated-outcome gate |
| `CMDR_LADDER_MIN_V4` | 8 | Display-only: proto-v4 duels to hold a ranked `#` |
| `CMDR_LADDER_MIN_NON_V4` | 25 | Display-only: older duels (F9 + pre-v4) to hold a ranked `#` |
| `INACTIVITY_WINDOW_DAYS` | 90 | Display-only: any-appearance idle window back from the newest corpus match |
| `COMEBACK_GAMES_REQUIRED` | 3 | Display-only: games (command games on VSR-C) to rejoin after a gap |
| `CMDR_STALE_WINDOW_DAYS` | 90 | Display-only: commander grace while still thugging |

#### Economy composite (recorded, not scored)

Every duel whose match carries both `has_resource_data` and `has_build_data` records an economy composite, built from the match's `economy` and `builds` blocks, in its `performance` block. It moves no rating, because `CMDR_ALPHA_C` is 1.0. The composite ignores the constructor lane: structure-completion quality differs by collector era and must never feed a rating axis.

Since the 2026-10-23 amendment (`ECON_SEMANTICS_AMENDED_ON`) every axis covers the whole game. Each telemetry game carries a recorded outcome, so the end of the game is the decision. `COMMANDER_ECON_WEIGHTS` holds equal priors, not fitted values:

| Axis | Weight | Per-side value (higher is the hypothesized better) |
|---|---|---|
| `pool_lead` | 0.25 | Mean `pool_count`. |
| `non_green_share` | 0.25 | Share of live-recycler samples with `scrap < 20 × pool_count` (red or yellow). Green, the cap included, is the slow band and counts against. |
| `combat_conversion` | 0.25 | Combat-ship BUILD scrap over positive 1 Hz income, starter ships in `STARTER_SHIP_STEMS` excluded. |
| `upgrade_time` | 0.25 | Mean `upgrade_count`. |
| `replacement_ratio` | 0 | Combat ships built over human vehicle deaths, capped at `THUG_SUPPLY_CAP` (3). |
| `replacement_ratio_real` | 0 | The same without starter ships. |
| `loose_share` | 0 | `income_loose / max(scrap_income, 1)`, whole match. |

`performance.prefix_diffs` re-measures every axis except `loose_share` over 0–240, 0–480 and 0–720 s (`ECON_PREFIX_SECS`). Prefixes never enter P. They feed the promote rule's prefix gate, which guards against whole-game values that only read the scoreboard (a winning side keeps its pools). The outcome-blind preflight `_investigation/cmdr_axes_preflight.py` set the seed stds (`CMDR_ECON_STD_PRIOR`) and found the `pool_lead` and `non_green_share` diffs correlate at r = 0.91.

**Normalization.** Lobby z-scores are degenerate with two players, so each axis uses the difference between the two commanders, which also controls for map, patch and lobby size:

```
d   = v_team1 - v_team2
z   = clip(d / shrunk_std(axis), -2, 2) / 2
P_1 = sum(w * z) / sum(w)   over available axes with w > 0
P_2 = -P_1
```

`shrunk_std` is a rolling RMS of team-1 diffs: `sqrt((SHRINK · prior² + Σd²) / (SHRINK + n))` with `CMDR_ECON_STD_SHRINKAGE` = 10 pseudo-duels, so the seed dominates early and live telemetry takes over. Each duel reads the std as it stood before the duel and folds its own diffs in afterwards, the same snapshot-then-update pattern as `commander_shrunk_baseline` in `scripts/elo.py`. Weight-0 axes stay in the audit and the rolling std but never enter P.

**Blend.** `S' = α_c·S + (1 − α_c)·(P + 1)/2` would apply to telemetry duels only. The code branches on `CMDR_ALPHA_C < 1.0`, so at 1.0 the blend arithmetic never runs. `_investigation/golden_vtsrc_v2.py` proved every duel byte-identical to the pre-composite ladder. Duels without telemetry (every pre-v4 match, collector gaps, F9bomber duels) score the outcome alone at any α_c, because a recorded outcome is always a valid duel signal (ratified 2026-09-03). Win, loss and draw records tally the raw outcome, never the blended score.

**Promote rule.** Frozen in `critique/decisions/vtsr-c-v2-composite.md` (2026-10-23 amendment). Telemetry duels dated after 2026-10-23 are the confirmation sample, and everything earlier is discovery only. `CMDR_ALPHA_C` drops below 1.0 only when all of these hold on the confirmation sample:

1. At least 25 confirmation duels.
2. At least 2 of the 4 scored axes have a Wilson lower bound above 0.55 on same-match sign agreement.
3. On close duels (`decided_by == "contested"`, or the duel's pre-match expected score within [0.40, 0.60]) those axes are not below 0.50. Fewer than 15 close duels blocks a flip.
4. An axis at or below 0.50 sign agreement in every prefix cannot count toward condition 2.
5. The α_c ablation over {1.0, 0.9, 0.8, 0.5}, scored on confirmation duels, improves log-loss by at least 0.01 without worsening accuracy.

Anything else holds. Report §12b prints the verdict, and `validation_summary.json` carries it at `latest_detail.vtsr_c_perf.promote`.

#### Ranked ladder (display-only)

Every commander has a rating, but only some hold a numbered rank. `leaderboard_eligible` needs `duels_with_telemetry >= CMDR_LADDER_MIN_V4` (8) or `duels_non_v4 >= CMDR_LADDER_MIN_NON_V4` (25), where `duels_non_v4` counts F9bomber duels and pre-v4 recordings. The commander must also be:

- **Globally active:** a corpus `leaderboard[]` row or F9 duel within 90 days of the newest corpus match, or 3 games back after a gap.
- **Command-recent:** commanded within 90 days (corpus `is_commander` / `team_leaders` or F9 `commanders.{1,2}`), or 3 command games after going stale while still thugging.

A lookup miss reads inactive and stale. Everyone else lists as Unranked, visible with no `#`. Ratings, K and `duels[]` do not change. The clocks live in `scripts/inactivity.py`. Memos: `critique/decisions/vtsr-c-ladder-eligibility.md` and `critique/decisions/vtsr-inactivity-threshold.md`. Do not retune 8, 25, 90 or 3 to chase a name.

#### Community duels (F9bomber)

The walk also rates the pre-gated duels in `data/external/f9_ledger.json`. Memo: `critique/decisions/f9-external-duels.md`. The ledger, its gates and its files are in [DATA_DICTIONARY.md §15](docs/DATA_DICTIONARY.md#15-external-community-ledger-f9bomber).

- **Order.** Recorded entries keep their history order (sort key `(day, 0, history_index)`). Community duels sort at `(day, 1, row)`. F9bomber logs calendar days, so they land after same-day recordings, in row order. K bounds the error of that approximation.
- **Scoring.** Outcome only, S = 1 or 0 from `winner_side`, at `k_factor(games) · CMDR_K_EXTERNAL_SCALE` (full K). The operator ratified the outcomes as definitive after 28 of 28 agreed with our recordings on Steam64-paired overlaps. Community duels count toward `games` (K decay, provisional) and the W-L-D record. `rated_match_count` stays recordings-only, and the community count is top-level `external_duels_rated` and per-rating `duels_external`.
- **Handicap.** A running `vtsr_t_now` snapshot, each player's latest VSR-T `after` folded from every recorded history entry the walk has passed, gives each side's mean over its resolved thugs. A side with none zeroes the term, as for our earliest recordings.
- **Runtime overlap guard.** A spreadsheet duel is skipped (WARN, `external_skipped_overlap_runtime`) when a recording within ±1 day has the same commander Steam64 pair and at least 60% of the duel's resolved participants. Matches the importer already paired (`external_overlap_ids`) are exempt, so a consumed recording cannot also block a sibling rematch row. Feed duels (`source: "feed"`) skip this map-blind guard because `scripts/f9_feed.py` already paired them by map and duration.
- **Provenance.** A community duel carries `source: "f9"`, `match_id: ""`, `external_row`, `map`, `decided_by: "external"` and `performance: {available: false}`. Recorded duels carry `source: "telemetry"`. `last_match_id` and `peak_at` use the sentinel `f9:<row>`. `external_provider {name, url}` feeds the UI credit line ("Includes N community match records from F9bomber").
- **VSR-T is not rated from the ledger.** `scripts/elo.py` passes the gated `duels[]` only to `compute_activity`, so F9 appearances refresh the display-only inactivity clocks and `elo_history.json` stays byte-identical. Gate: `_investigation/check_f9_ledger.py`.

**The feed in the pipeline.** Each run merges the frozen spreadsheet import (`data/external/f9_sheet_ledger.json`, written once by the standalone `scripts/import_f9_ledger.py`) with F9bomber's live feed (`https://bz2stats.us/data/data.json`, top-level `vsr` key only) into `f9_ledger.json`:

1. `f9_feed.refresh_snapshot()` fetches the feed early in the run. `--no-f9-fetch` skips the fetch, and a failed or refused fetch keeps the committed snapshot.
2. After `collapse_duplicate_recordings()`, `f9_feed.run()` gives every feed game a sticky row (`allocate_rows()`), runs the spreadsheet's gates on feed-era games and pairs them with this run's recordings (`derive()`). A paired game becomes an `overlaps[]` entry on whichever run first sees the recording, so a late recording supersedes its F9 game. A game with an unresolved commander waits in `held[]`.
3. Spreadsheet duels keep the runtime guard with exactly the spreadsheet overlap ids (`f9_feed.sheet_overlap_ids()`), so their walk matches the pre-feed ladder.
4. After VSR-C, `f9_feed.write_outputs()` writes `data/processed/f9_games.json`, `f9_latest.json` and `f9_audit.json`, plus a `data/external/f9_pull_log.json` entry when something changed.

Gates: `_investigation/check_f9_ledger.py` and `_investigation/check_f9_feed_scenarios.py`.

**F9 games in the match list.** `js/app.js` merges `f9_games.json` into the gallery as community entries (sorted to the end of F9bomber's calendar day, `vt-f9-chip`) and adds a Source facet (`?src=`). `?match=f9-<row>` opens community mode: `#dashboard[data-mode="community"]` keeps every tab, CSS hides each pane's own content, and one `.vt-community-pane` host per pane takes its place. Overview and Elo render from `js/community-match.js` (`VTCommunityMatch`), the Balonce read (`VTBalonce.communityReadHtml`) and the VSR-C strip (`VTMatchElo.renderCommunity`). Every other pane shows the greyed "No telemetry for this match" note with the upload.vsr.bz link. A recording with manifest `f9_row` gets the picker's "F9" tag and the banner link "F9 Match Log" (`#info-f9-link`, to `https://bz2stats.us/pages/vsr.html`). "Most recent" and the home page KPI tiles stay recordings-only.

The home page's Latest matches card mixes in `f9_latest.json` behind an F9 toggle in its header, on by default. Turning it off stores `localStorage` `vt.home.f9` = `'0'` and skips the fetch. F9 rows there show "F9bomber" for the submitter and a day count ("today", "3d ago"), because F9bomber logs no time of day. The unlinked, `noindex` `/f9/` page (`f9/index.html`, `js/f9-audit.js`, `css/f9-audit.css`) lists every feed game's fate, the pull log, and the frozen spreadsheet pull from `f9_sheet_audit.json`.

#### Consumers

Every consumer is 404-safe: a missing file hides the surface or shows an em dash.

- **ELO page** (`js/elo.js`): the default VSR-C Elo pane (`#elo-tab-vtsr-c`, card `#section-vtsr-c`, `?tab=vsr-c`) with Ranked and Unranked tables and per-row duel logs, the How it works section (`commanderLadderHtml()` in `js/vtsr-explainers.js`, where the card's "How It's Calculated" button lands), the Commanders & fairness cards, and Does it work (accuracy cards, λ table, main-reason table, axis-outcome bars).
- **Player page** Commander tab (`?tab=commander`): rating, history chart, opposing commanders and the rated duel log. `js/player.js` tallies opponents client-side from the contributions walk, because the aggregator's `head_to_head` keeps only the global top 10.
- **Elsewhere:** the Players hub's Commander cohort card (`js/players-hub.js`), the home page's commander form card (`js/landing.js`), `js/who.js`, the per-match Elo tab (`js/match-elo.js`), the Balonce Meter (§13.14) and the Tools resolver (`js/tools/player-resolver.js`). Tools and the Balonce Meter read the rating, not the rank.

#### Validator sections

`scripts/validate_elo.py` reads the VSR-C files and writes nothing back to them.

- **§10** (`metric_vtsr_c`): replays the ladder from `elo_commander_history.json` alone, reports accuracy and log-loss (draws left out of the accuracy count), cross-checks the replay against the emitted ratings, and ablates λ over {0, 0.5, 1.0, 1.5}. The main-reason record (`drivers`, §13.14) rides in the same block. Output: `validation_summary.json` `latest.vtsr_c_*` and `latest_detail.vtsr_c`.
- **§11** (`metric_axis_outcome`): per VSR-T axis, the team-mean `axis_contributions` difference (winner minus loser) over determined rated matches, the empirical check on `THUG_WEIGHTS` (`latest_detail.axis_outcome`).
- **§12 and §13**: per economy axis, whether the axis leader won, on telemetry duels only (the promote rule's main input, with §12b the verdict), and the α_c ablation over {1.0, 0.9, 0.8, 0.5}. The ablation replays every duel but scores only telemetry duels, and its 1.0 row doubles as a replay check (`latest_detail.vtsr_c_perf`).
- **§14** (`metric_cmdr_t_term`): the pre-registered commander-VSR-T variants (§13.14).
- **§15 to §20** are descriptive: §15 `thug_elo` against `wins_elo`, §16 the stomp effect (how much a thug's `P_i` depends on the team result), §17 the ship-denial gradient, §18 commander selection and the v2.4 role-adjustment audit, §19 the faction effect, §20 the format gate. Only §19's promote status reaches `validation_summary.json`. §19 fits a pure-Python offset logistic on the VSR-C duel stream (canonical `expected` as the offset, factions from `matches.json` and `data/external/f9_ledger.json`) and prints the verdict for the frozen +60 Hadean term in `critique/decisions/phase-6-faction-advantage-term.md` (confirmation: at least 60 non-mirror duels after 2026-10-04). Since validator v1.14 that status, and only it, is mirrored as `latest_detail.faction_term` (`verdict`, `reasons`, `since`, `n_confirmation`, `min_confirmation`, `frozen_points`, `accuracy_delta`, `log_loss_delta`; the deltas compare the frozen term with the canonical prediction, positive is better) for the ELO page's Upcoming tab. The fits stay in `report.json`. §20 loads the excluded matches' files separately in `main()`, never merged into `per_match`, and tests whether reconstructed pre-match VSR-T and VSR-C predict small-format winners. Narratives: `elo/analysis/index.html` §5, §7 and §10.

#### History

- 2026-11-28 (no schema bump): F9bomber's live feed joined the frozen spreadsheet import.
- v15 (`CMDR_ELO_SCHEMA_VERSION` 15): the thug-mean handicap reads VSR-T v22. Pre-v15 `peak_vtsr_c` is not comparable where that duel was the peak.
- v14: draws are not rated (they scored 0.5 each). Pre-v14 `peak_vtsr_c` is not comparable.
- v13: the 240 s minimum match length is gone. Pre-v13 `peak_vtsr_c` is not comparable.
- v12: laid-mine damage enters the thug-mean handicap. Pre-v12 `peak_vtsr_c` is not comparable where that duel was the peak.
- v11 (2026-10-23 amendment): whole-game economy axes and a fresh promote clock. Ratings comparable with schema 10.
- v10: camera-pod spectators no longer keep a sub-6 lobby rated. Pre-v10 `peak_vtsr_c` is not comparable where that duel was the peak.
- v9: idle thugs leave the thug-mean handicap. Pre-v9 `peak_vtsr_c` is not comparable.
- v6 to v8: opening-window economy axes, then the weight-0 `loose_share` readout. Ratings stayed comparable.
- v5: inactivity and command-stale clocks join the ranked gate (display-only). The global window moved from 30 to 90 days on 2026-09-24 without a bump.
- v4: duel-count ranked gate (display-only).
- v3: F9bomber community duels. Pre-v3 `vtsr_c` and `peak_vtsr_c` are not comparable.
- v2: economy composite added, inert at α_c 1.0.

### 13.13 VSR-T wins ladder (R^W)

`scripts/elo.py` keeps a second per-player ladder, R^W, scored on wins and losses alone. It is real and updates on every rated match, but the published blend `vtsr = ALPHA · wins_elo + (1 − ALPHA) · thug_elo` (§13.1) gives it weight `ALPHA = 0.0`, so no published rating moves. Field reference: [DATA_DICTIONARY.md §11](docs/DATA_DICTIONARY.md#dataprocessedelo_currentjson).

- **Rated set.** Every rated match. Since `ELO_SCHEMA_VERSION` 21 a match rates only with a recorded team winner (`WINS_DETERMINED_DECIDED_BY`: `adjudicated`, `attested`, `clean_win`, `contested`, with `winner.team` 1 or 2), so `wins_matches_skipped_undetermined` is a guard that reads 0. `wins_matches_skipped_one_sided` counts lobbies whose rated rows all sit on one side. Commanders are included. Camera-pod, low-activity and idle rows are left out by the shared lobby predicate.
- **Update.** Per row, `ΔR^W = K_w(n) · (S − E_side)`, where `E_side` is the logistic (scale `WINS_LOGISTIC_SCALE` = 400) on the difference between the two teams' mean R^W. Always the team mean: MAX and softmax inflate the pool as an update reference and live in the validator only.
- **K.** `wins_k_factor(n)` is symmetric and falls from `WINS_K_BASE` 24 to `WINS_K_FLOOR` 12 over the first `WINS_PROVISIONAL_PRIOR` 10 wins-rated games. There is no loss aversion (the ladder is zero-sum), no floor and no inactivity boost. Revisit those if ALPHA ever rises above 0.
- **State lives inside `_rating_pass`.** With the low-tier lift on, `compute_elo()` runs that pass twice, and state leaked across passes would double every wins delta while the byte-identity gate, blind to wins at ALPHA 0, kept passing. The lift is off today (`LOWTIER_LIFT_ENABLED = False`), so the canonical run is one pass.
- **Emissions.** Each rating carries `wins_elo`, `wins_games` and `wins_record {w, l, d}`. Each delta carries `wins {before, after, delta, s, e}`. The top level carries the `wins_*` constants and counters, `alpha` (the effective weight) and `alpha_overridden`. `ELO_SCHEMA_VERSION` does not bump while ALPHA stays 0. In the browser, the `/elo/` VSR-T ladder's Win% column reads `wins_record`, and the Tools resolver copies `wins_elo` (no card draws it).
- **Forensic alpha sweep.** `scripts/process_stats.py` reruns `compute_elo(alpha_override=...)` at 0.10, 0.25, 0.50 and 1.0 and writes `elo_current_alpha{10,25,50,100}.json` plus histories, all in the `load_cache_index()` skip set. In those files `vtsr` is the real blend, `peak_vtsr` tracks the blended value per match, and `last_delta` stays the performance step. The 1.0 pair is the wins ladder with the axes off and is not a promote candidate. No page reads these files: the ELO page's wins-weighted preview was retired with the move to bands (§13.8), and a legacy `?rating=wins` link opens the thug pane. They are validator inputs only.
- **Promote rule.** `validate_elo.py --elo-mode alpha10|alpha25|alpha50` scores the grid {0.10, 0.25, 0.50} against the pre-registered rule in `critique/decisions/phase-5-wins-blend.md`. Some α must improve determined-outcome accuracy by at least 5 points, strictly improve log-loss, hold Spearman within −0.01 and calibration MAE within +0.005, and keep the blend's mean published rating at or below the ALPHA = 0 mean on the same snapshot. Any α that drops Spearman by more than 0.03 is discarded. Anything else holds at ALPHA = 0. Every sweep so far has held: accuracy does not move, while Spearman, self-consistency and log-loss improve slightly as α rises.
- **Golden gates** (`_investigation/golden_wins_elo.py`). Gate A runs baseline and modified `compute_elo` on the same manifest-reconstructed corpus and requires every pre-existing field byte-identical. The committed files cannot serve as the baseline, because the duplicate-id match exists as two recordings in pipeline memory but one on disk. Gate B replays the wins ladder independently from the emitted files and must reproduce every `wins_elo` and `wins_games` exactly, which catches leaked state.

#### History

- v21 (`ELO_SCHEMA_VERSION` 21, 2026-11-08): only matches with a recorded winner rate, so draws (which scored S = 0.5) and undetermined matches no longer reach the wins ladder.
- 2026-10-25: promote condition 5 changed from "mean drift under 50 above the 1500 anchor" to "mean not above the ALPHA = 0 mean". The third sweep held (the second ran 2026-10-13).
- 2026-09-04: the ladder went live, inert at ALPHA 0. The first sweep ran twice that day, the first time with two synthetic v4 fixtures on disk, and both runs held. The memo's "Corrected sweep" section is the binding record.

### 13.14 Balonce Meter

`js/balonce-meter.js` (`window.VTBalonce`) draws the win-probability gauge on two surfaces: the Tools Team Balonce card and the match dashboard's Outcome card (`#section-faction`, read slots `#outcome-read` / `#outcome-after`). It is display-only. It adds no pipeline code, no schema bump and no emission, and every number comes from committed JSON.

**One formula.** The meter runs `scripts/elo_commander.py::expected_score` verbatim:

$$P(\text{T1}) = \frac{1}{1 + 10^{-\left((R^C_1 - R^C_2) + \lambda\,(T_1 - T_2)\right) / S}}$$

with $R^C$ = commander VSR-C (the anchor when unrated), $T$ = mean thug VSR-T per side (commanders excluded, as in `_team_thug_means`), and $\lambda$ / $S$ read from the emitted `lambda_team_handicap` / `logistic_scale`, never hardcoded. `computeWinProb()` reproduces each duel's stored `expected` to four decimals. That is what lets the Tools footer quote the validator's §10 accuracy: ship the formula the number was earned on, or omit the number. The Outcome card does not print that corpus figure.

**Commander VSR-T is context, never scored.** Only VSR-C enters the probability. Tools shows the commander's VSR-T band beside the VSR-C number, and the Outcome card shows VSR-C alone. VSR-C is outcome-pure, so a commander's own fighting is already priced into the wins that built it, and adding their VSR-T would count it twice. Validator §14 (`metric_cmdr_t_term`) scores the pre-registered alternatives in `critique/decisions/balonce-meter-t-term.md`: the commander in the team mean, provisional-only inclusion, a three-term grid, and softmax or MAX aggregation. On 2026-11-25 the team-mean variant cleared the promote rule (+3.4 points of accuracy over 292 duels). We kept the formula: re-rating VSR-C that way pulls strong fighters down and lifts weak ones, so it would stop meaning wins as a commander, and the joint model (§13.17) carries the same information without that side effect.

#### Bands and verdicts

Bands key off the favorite's probability (`BANDS`, `bandFor()`):

| Favorite probability | Band | Token |
|---|---|---|
| under 60% | Good game | `green` |
| 60–70% | Slight edge | `yellow` |
| 70–80% | PLAYEDathon | `orange` |
| 80%+ | PLAYEDalocalypse | `red` |

The band label is the only status string, and `meterHtml()` renders it in one place: the gauge's in-track text. There is no band pill beside the headline and no short or long variant. The surrounding copy names the disadvantaged side: the caller's `Team N favored X%` headline, the gauge's `Team N disadv` end labels, and on Tools the `Disadvantaged` team-header badge at `DISADVANTAGE_PROB` 0.60. That is the end of Good game, so a good game never badges a side.

The Outcome card's verdict chip (`outcomeVerdict()`) uses the same edges. Under 60% the chip names the winner either way. From 60% to 70% it reads Edge held when the favorite won and Turn when it lost. From 70% up it reads Favorite held or Upset. With no recorded winner it reads Outcome unrecorded. The tooltip adds the surprise in bits.

#### Main reason

`VTBalonce.mainReason()` names why the favorite is favored by splitting the logit into `cmdrTerm = R^C_1 − R^C_2` and `thugTerm = λ(T_1 − T_2)`. `classifyDriver()` files every pairing in one class:

- **even**: both terms under `DRIVER_EVEN_PTS` (25).
- **thug edge**: the commander term is under 25 and the thug term is not, or the terms oppose, the thug term is larger and the commander gap is under `DRIVER_STACK_GAP_MIN` (50).
- **commander edge**: the thug term is under 25 and the commander term is not, or the terms oppose and the commander term is at least as large.
- **both**: both terms at least 25, same sign.
- **stacked**: the terms oppose, the thug term is larger, and the commander gap is at least 50. A clearly better commander faces much stronger thugs.

`mainReasonHtml()` renders a label pill (`.vt-balonce-reason[data-reason]`) and one sentence. Its tooltip quotes the corpus record for the class from `validation_summary.json` `latest_detail.vtsr_c.drivers` (also `report.json` `vtsr_c.drivers`, shape in DATA_DICTIONARY.md §11), which `duel_drivers()` in `scripts/validate_elo.py` builds with `classify_driver()` and the same thresholds. The module reads `even_pts` / `gap_min` from that block and falls back to `DRIVER_EVEN_PTS_FALLBACK` / `DRIVER_GAP_MIN_FALLBACK`, so change the Python and JS constants together. On 2026-10-22 (293 duels) the favorite won 102 of 153 on a commander edge but only 4 of 9 when stacked. The line appears on the Outcome card, on Tools (`renderPlayedMeter()`) and on the per-match Elo tab's commander card. The ELO page's Does it work tab tables the full record ("Why was the favorite favored?").

#### Tools card

The Team Balonce card (`js/tools/team-balonce.js`) prices the live or hand-built lobby.

- **Ratings.** Rows show a VSR-T band chip, never a number. A commander row adds its numeric VSR-C (`C 1523`, with `*` when unrated and placed at the anchor). Its VSR-T band is context only. The thug term reads `Thugs: Team N +X%`, its effect on win chance. The banner carries a commander-gap chip with provisional badges, and the card shows a count-based confidence chip.
- **Commanders.** The commander term needs both commanders set. With 0 or 1 set it is dropped entirely rather than pitting a known rating against an unknown one.
- **Suggest.** `findBestBalance()` tries every ordered commander pair in the playing roster and, under each, every thug split (`findBestPartition()`, all 2^M subsets). It keeps the layout with the smallest $|P - 0.5|$, then the smallest $|\Sigma_1 - \Sigma_2|$, then the fewest players moved, and sets the commanders it chose. Because the commander gap is a fixed term inside $P$, a weaker commander gets stronger thugs. Teams stay within one player of each other (6 splits 3v3, 7 splits 4v3) and between 1 and 5 a side.
- **Empty-seat rule (Tools only).** The validated handicap compares thug means, which reads a 4v3 as fair. When the columns differ in headcount, Tools pads the short side's thug list with phantom thugs at `elo_current.rating_floor` (1000) before taking its mean, in the live meter and inside Suggest. The `NvM` chip labels it a house rule: only 8 uneven rated games existed when it shipped, so it is unvalidated, and the footer flags its accuracy figure as even-team. The Outcome card never applies it, because it must reproduce the pipeline's stored `expected`.
- **Footer.** It quotes the validator's even-team accuracy and stamps `Ratings as of <computed_at>` from `elo_current.json`. Ratings change after every pushed match, and Suggest's objective is a plateau: in one real ten-player lobby about half of the commander pairings had a split within half a point of 50%. Two screens loaded across a push can show different, equally fair picks, and the stamp shows why.

#### Outcome card

The Outcome card sits ahead of Match Highlights on the Overview tab. Match-global: `VTBalonce.renderMatchSection(currentData)` gets the unfiltered `currentData`, and the player filter never recomputes the gauge, verdict or roster ratings. A single-player filter hides the team panels and keeps the read. Top to bottom:

1. **Team panels**: roster, combat and scrap, always first. `rosterRatings()` feeds the chips. Thugs show their pre-match VSR-T band, and the commander shows numeric VSR-C (`C 1523`, `*` at the anchor). `rosterRatings()` also returns the team thug means (`avgT`) and the commander's VSR-T (`cmdrT`), but the panels print neither.
2. **Balonce & Elo fold** (`#outcome-elo-fold`): a `<details>` that starts closed and holds items 3 and 4. CSS hides it when both slots are empty. It stays open across match switches in one visit and starts closed after a refresh.
3. **Read** (`#outcome-read`): the favored headline, the main-reason line, the gauge, commander-gap and thug-gap chips, the new-model preview line, then the verdict chip with the outcome's provenance.
4. **How it actually played out** (`#outcome-after`). The Commander duel sub-section comes first: whether the pre-match call and its main reason held ("the commander edge held", "the stacked side won"), each commander's VSR-C before and after, and both commanders' whole-game economy from `duel.performance` (pools held, time out of green, real-ship spending, upgrades held), Team 1 first. Each axis names its leader as even, narrow, clear or commanding by |z| (cut points 0.1, 0.4 and 0.8), under a "recorded, not scored" label ($\alpha_c = 1$). The Thugs sub-section shows each side's mean performance against expectation and the top axis gaps (winner minus loser) with corpus sign agreement from `validation_summary.json` `latest_detail.axis_outcome`. Since v2.14 that is one axis, `enemy_damage_share`.

Per-commander stakes and the Does it work receipts are not on this card. Corpus accuracy stays on the ELO page.

**Degradation:**

- Match absent from `elo_history.json`: the read stays empty, and the team panels render without ratings.
- Rated with a duel row: the full card.
- Rated without a duel row: VSR-C is reconstructed from each commander's last prior duel `after` (`reconstructVtsrC()`), and a match with no recorded winner reads Outcome unrecorded. VSR-T v21 rates only matches with a winner, so the unrecorded case appears only in history files written before it.
- `exclusion_reason` `cancelled` or `draw`: the what-if below.
- Any other exclusion (`void`, `low_player_count`, `short_side`, `no_winner`): the read stays empty and the team panels remain.
- `elo_commander_history.json` missing: a thug-only gauge.

**Cancelled and drawn matches.** A host-cancelled or drawn game is a real match whose result does not rate, and nothing about the pre-match state changes, so the card renders it as a what-if (`HYPOTHETICAL_REASONS`). The gate chain in `scripts/elo.py` tests void, player count and side size before cancellation and draw, so both imply the lobby minimums were met. Match length is not a gate.

- The gauge is real. The card gains a `Not rated · cancelled` or `Not rated · draw` chip and the dashed `vt-balonce-hypothetical` treatment. There is no verdict chip and no new-model line, and the copy never says Upset.
- **What was at stake**, under the gauge, shows both branches per commander (`had they won 1468 → 1482 +13.8` / `had they lost 1468 → 1462 −6.2`). Ratings come from `reconstructVtsrC()` and `reconstructVtsrT()`. Both are exact, because VSR-T moves only when a player appears in a rated match and the inactivity mechanism boosts K, not the rating. K comes from `cmdrKFactor()` reading `k_base`, `k_floor` and `provisional_prior` off the emitted JSON.
- **How it was going** renders from the never-applied `shadow` block (§13.9.1): per-team played against expected, which side led each axis, and how each player's VSR-T would have moved. Shadow rows share the `{before, performance, expected, axis_contributions}` shape of real deltas, so `teamMeans()` and `teamAxisMeans()` read them unchanged. Without a shadow block this zone drops out, and the card still shows the gauge and What was at stake.

#### New-model preview

While the joint model's switch test (§13.17) has status `running` or `passed` (`JOINT_SHOWN_STATUSES`), one line labelled `New model (in testing)` shows that model's win chance (`jointPreviewHtml()`) with a link to the ELO page's Upcoming tab. On the Outcome card and the per-match Elo tab's commander strip it uses the skills the model held before the match (`jointMatchProb()`). On Tools it uses current skills (`jointLobbyProb()`), counting a player the model has never seen as average. It hides in 2v2, on uneven sides, without both commanders, on what-if cards and on Tools' As played basis. It never changes a rating, band or Suggest result.

#### Conventions

Shared CSS is the `.vt-balonce-*` block in `css/vtstats-theme.css`, loaded by both pages. The legacy `.vt-tools-balonce-played-meter-*` rules in `css/tools.css` stay as the Tools card's outer wrapper, following the `.vt-active-game-modal-*` class-stability precedent. The module initializes tooltips for the Outcome read slots, the header info icon and the What-if pills. `js/match-elo.js` delegates its `elo_commander_history.json` fetch to `ensureCmdrHistoryLoaded()`, so both consumers share one request behind the `window.__vtCmdrEloHistory` sentinel.

#### What-if lobby

The card header's What-if pills open Tools in a new tab with this match's rated lobby placed. As played links to `tools/index.html?from=<match id>&ratings=then#vt-tools-balonce`, and Today uses `ratings=now`. `js/tools/match-seed.js` loads the match, `elo_history.json` and `elo_commander_history.json`, sets the roster to Manual, and seats each player on their real team in their real role. The roster is the rated set: rows with a pre-match `before` in that match's `deltas`, or in `shadow.deltas` for a cancelled or drawn match. Camera-pod, partial and idle rows are left out, so As played opens on the same people as the card. As played freezes VSR-T at that `before` and VSR-C at the duel's commander `before` (else the last prior duel `after`, else the anchor). Today uses the resolver's current ratings. The same two pills on the Team Balonce card switch the basis without reloading or clearing team swaps, and the reset icon restores the match's teams and commanders. Refresh replays the URL, and Reset all strips `from` and `ratings`. Nothing is written to `localStorage`, and neither basis feeds a rating.

#### History

- The band label once also rendered as a pill beside the headline, with a `compact` mode and `defaultStatusText` / `shortStatusText` exports. All three are gone.
- With the move to bands (§13.8), Tools dropped its ΔΣVSR readout, team sums and per-row VSR-T numbers.
- The Tools banner's "commander ability and thug VSR are different skills" disclaimer was retired when the commander term moved to VSR-C.

### 13.15 VSR-1v1 head-to-head ladder

VSR-1v1 is a plain win/loss Elo for recorded games with one player on each side. A 1v1 is two commanders and nothing else. VSR-T needs a six-player lobby and VSR-C carries a thug handicap, so both drop every 1v1 as `low_player_count` (VSR-C rates only what VSR-T kept). This ladder cannot double-count and never feeds either of them.

> **Hidden on the site since 2026-11-26, with VSR-2v2 (§13.16).** `SMALL_FORMAT_RATINGS_VISIBLE` in `js/vtsr-display.js` (`window.VTSRDisplay`) is false, so no page fetches or shows `elo_1v1_*.json` or `elo_2v2_*.json`. The ELO page hides the `2v2C`, `2v2T` and `1v1` pills and sends `?tab=1v1|2v2|2v2c|2v2t` to VSR-C. The How tab drops both ladders and its format table reads 1v1 and 2v2 as not rated. The player Trends tab shows only 3v3+, and the per-match Elo cards, For you rating lines, Outcome card 2v2 branch and Tools 2v2 mode are off. The pipeline, validator and separation gates still run, and `1v1` / `2v2` stay match formats in the picker and hub filters. The rating consumers in §13.15 and §13.16 are described as they render with the switch on.

`scripts/elo_1v1.py` is pure (no I/O): `compute_1v1_elo(all_match_data, match_names=None) -> (current, history)`, with `match_names` the manifest's registry-resolved map title per match id. `scripts/process_stats.py` calls it right after VSR-C in its own soft-fail block and writes `data/processed/elo_1v1_current.json` and `elo_1v1_history.json` (`ELO_1V1_SCHEMA_VERSION` 2, both in the `load_cache_index()` skip set, fields in [Data Dictionary §18](docs/DATA_DICTIONARY.md#18-vsr-1v1-outputs)). Corpus-wide, picker-unaware and not in the pipeline cache key. It does not interact with `PIPELINE_VERSION`, `match.schema_version`, `ELO_SCHEMA_VERSION` or `CMDR_ELO_SCHEMA_VERSION`. Memo: `critique/decisions/vtsr-1v1-ladder.md`.

**Isolation.** The module reads neither `elo_history.json` nor anything under `data/external/`, and `scripts/elo.py`, `scripts/elo_commander.py`, `js/all-matches-aggregator.js` and `js/balonce-meter.js` never read its files. The gate `_investigation/check_1v1_separation.py` checks that VSR-T and VSR-C recomputed around a 1v1 run are identical, that no forbidden consumer or F9 source appears, and that every rated game is a true 1v1, zero-sum, on a continuous before/after chain, with the current file equal to the replay.

**Recorded games only.** [F9bomber](https://f9bomber.com)'s spreadsheet is left out. Every row before 2025 lists only the two commanders, so a 1v1 and a team game look the same, and none of the roughly 19 later roster-less rows can be confirmed (evidence in the memo).

**Eligible game.**

- Not `void`.
- Exactly one leaderboard row per side with `is_campod` false (`one_v_one_players()`, shared with the separation gate). A low-activity row does not void the game.
- Any length (`ONE_V_ONE_MIN_DURATION_SEC` 0).
- `winner.decided_by` in `adjudicated` / `attested` / `clean_win` / `contested`, with `team` 1 or 2. Draws are not rated.

Unclear, cancelled, drawn and same-id dual recordings are skipped and counted. Games run in `match.date` order. Players are keyed by Steam64, with `identity_aliases` pinned names.

$$E_A = \frac{1}{1 + 10^{-(R_A - R_B)/400}} \qquad \Delta R_A = \bar K\,(S_A - E_A) = -\Delta R_B$$

$\bar K$ is the mean of both players' scheduled K (`40 → 20` linear over the first 5 rated 1v1s), so every game is exactly zero-sum. Anchor 1500, no floor, provisional below 5 games.

| Constant | Value | Meaning |
|---|---|---|
| `ONE_V_ONE_ANCHOR` | 1500.0 | Debut rating |
| `ONE_V_ONE_K_BASE` / `ONE_V_ONE_K_FLOOR` | 40.0 / 20.0 | K schedule endpoints (shared per game as the mean) |
| `ONE_V_ONE_PROVISIONAL_PRIOR` | 5.0 | K decay horizon (games) |
| `ONE_V_ONE_PROVISIONAL_THRESHOLD` | 5 | Provisional badge floor |
| `ONE_V_ONE_LOGISTIC_SCALE` | 400.0 | Expected-score scale |
| `ONE_V_ONE_MIN_DURATION_SEC` | 0 | Duration gate (0 = off) |
| `ONE_V_ONE_LADDER_MIN_GAMES` | 5 | Display-only: rated 1v1s for a ranked `#` |
| `INACTIVITY_WINDOW_DAYS` / `COMEBACK_GAMES_REQUIRED` | 90 / 3 | Display-only global activity clock (`scripts/inactivity.py`, recorded corpus only) |

**Ranked (display only).** `leaderboard_eligible` = at least 5 rated 1v1s and globally active. Everyone else is in the unnumbered Unranked table. Do not lower the bar to fill the table (on 2026-10-24 only one player cleared it).

**Validator.** §22 `metric_vtsr_1v1` in `scripts/validate_elo.py` (v1.11) replays the games from `elo_1v1_history.json` and reports accuracy with a Wilson CI, log-loss, the coin-flip count (expected score exactly 0.5) and a replay-integrity diff. Forensic only: it is in `report.json`, never in `validation_summary.json`, and has no UI card.

**Consumers** (all 404-safe):

- ELO page `1v1` pill (`?tab=1v1`, `#elo-tab-1v1`, `render1v1Ladder()` in `js/elo.js`): Ranked and Unranked tables with expandable game logs (map, factions, Δ, expected).
- How-it-works section (`oneVOneLadderHtml()` in `js/vtsr-explainers.js`).
- Player page Commander tab block (`render1v1BlockHtml()` in `js/player.js`): rating, record, peak, standing, rating chart, head-to-head and game log. It hides without a rated 1v1.
- Per-match Elo tab card `#section-match-elo-1v1` (`paint1v1()` in `js/match-elo.js`) on rated 1v1s, next to the VSR-T exclusion note, plus a rating line on the For you tab (`js/match-you.js`).

History: v2 (`ELO_1V1_SCHEMA_VERSION` 2) stopped rating draws, which had scored 0.5 each. No draw had been rated, so no rating moved. On 2026-11-08 the 240 s minimum length was removed (`ONE_V_ONE_MIN_DURATION_SEC` 240 → 0) with no schema bump.

### 13.16 VSR-2v2 ladders and the shared format lines

VSR-2v2 is three separate ladders over recorded strict 2v2s: two commanders, each with one thug, all four active. The format lines that decide which ladder considers any match are defined here too. The ratings are hidden with VSR-1v1 (§13.15), so the rating consumers below render only while `VTSRDisplay.SMALL_FORMAT_RATINGS_VISIBLE` is true. The format consumers are always on.

`scripts/elo_2v2.py` is pure (no I/O): `compute_2v2_elo(all_match_data, match_names=None, canonical_names=None) -> (current, history)`, where `canonical_names` (Steam64 to known-player name) fills a row with no name. It runs right after VSR-1v1 in its own soft-fail block and writes `data/processed/elo_2v2_current.json` and `elo_2v2_history.json` (`ELO_2V2_SCHEMA_VERSION` 4, both in the `load_cache_index()` skip set, fields in [Data Dictionary §19](docs/DATA_DICTIONARY.md#19-vsr-2v2-outputs-and-match_format)). Recorded games only: it reads neither `elo_history.json` nor `data/external/`, and [F9bomber](https://f9bomber.com)'s 2v2 rows were removed by operator decision (memo amendment, 2026-10-27) with `f9_ledger.json` and VSR-C unaffected. Corpus-wide, picker-unaware and not in the pipeline cache key, with no version interaction (`ELO_1V1_SCHEMA_VERSION` included). The memo `critique/decisions/vtsr-2v2-ladders.md` freezes the math and the pre-registered pick-one rule. Every surface presents the ladders as experimental.

**The format lines.** One classifier, `classify_format()` in `scripts/match_format.py`, decides which ladder considers a match. Each ladder then applies its own outcome, void and cancellation gates, and match length is a gate on none of them. Shape counts non-campod leaderboard rows per side (slots 1-5 / 6-10), so camera-pod spectators never count, no matter how many there are.

| `match_format` | Shape | Ladder |
|---|---|---|
| `1v1` | 1 and 1 | VSR-1v1 (§13.15) |
| `2v2` | 2 and 2, each side's commander row among them, all four active (no `is_low_activity` row, no `is_zero_damage` thug) | VSR-2v2 |
| `team` | at least 3 per side (`TEAM_MIN_PER_SIDE`) and at least 6 total (`TEAM_MIN_TOTAL`) | VSR-T, then VSR-C |
| `other` | anything else (2v1, 3v1, 3v2, 4v2, 1v0, an inactive 2v2) | none |

Every `matches.json` and `match_contributions.json` entry carries the stamp as `match_format` ([Data Dictionary §19.1](docs/DATA_DICTIONARY.md#191-match_format-manifest-contributions)). It is a display and filter field, never a rating input. The main ladder enforces the team line: `scripts/elo.py` sets `ELO_MIN_PER_SIDE = match_format.TEAM_MIN_PER_SIDE` (3) and excludes a match with a smaller side as `short_side`, tested after `low_player_count`. `elo_current.json` reports `min_per_side` and `matches_excluded_short_side`.

**Three ratings, three ladders** (`ladders.commander` / `ladders.thug_wl` / `ladders.thug_perf`):

- **VSR-2v2C**: commander, win/loss.
- **VSR-2v2T (win/loss)**: thug, win/loss, in the same walk as 2v2C:

$$E_1 = \frac{1}{1 + 10^{-((C_1 - C_2) + \lambda (T_1 - T_2))/400}} \qquad \Delta C = K_c (S - E) \qquad \Delta T = K_t (S - E)$$

  This is VSR-C's formula with the thug term drawn from the 2v2 thug ladder, `λ = TWO_V_TWO_LAMBDA = 1.0`. Within a side the commander and thug move by the same amount whenever their K matches.
- **VSR-2v2T (performance)**: thug vs thug damage duel, $S_A = e_A / (e_A + e_B)$ with $e$ = `personal.enemy_dealt` (VSR-T's own axis), $E_A = 1/(1 + 10^{-(R_A - R_B)/400})$, $\Delta R_A = K (S_A - E_A)$. It rates the same games as the other two and skips a game where both thugs dealt 0.

Both thug ratings are published side by side by operator decision. The memo's pick-one rule opens at 30 recorded determined 2v2s (`TWO_V_TWO_REVIEW_GAMES` in `scripts/validate_elo.py` and in `js/tools/team-balonce.js` for the Tools footer). Do not retune λ, K or the scale to produce a winner. Every role uses one K per game (the mean of both players' scheduled K, `40 → 20` linear over their first 5 games in that ladder), so each role is exactly zero-sum. Anchor 1500, no floor, no seeding, provisional below 5 games. All three ladders show numbers, like VSR-1v1. The never-a-number rule belongs to the main VSR-T ladder only.

**Eligible games** (all three ladders): a recorded strict 2v2, not void, not cancelled, any length (`TWO_V_TWO_MIN_DURATION_SEC` 0), with `winner.decided_by` in `adjudicated` / `attested` / `clean_win` / `contested` and team 1 or 2. Draws and unclear games are not rated (`skipped_draw` / `skipped_undetermined`). Dual recordings sharing one match id rate once. Each game also stores each commander's `combat_share` of the side's enemy damage, recorded but not scored.

| Constant | Value | Meaning |
|---|---|---|
| `TWO_V_TWO_ANCHOR` | 1500.0 | Debut rating, every ladder |
| `TWO_V_TWO_K_BASE` / `TWO_V_TWO_K_FLOOR` | 40.0 / 20.0 | K schedule endpoints (shared per role per game as the mean) |
| `TWO_V_TWO_PROVISIONAL_PRIOR` | 5.0 | K decay horizon (games in that ladder) |
| `TWO_V_TWO_PROVISIONAL_THRESHOLD` | 5 | Provisional badge floor |
| `TWO_V_TWO_LOGISTIC_SCALE` | 400.0 | Expected-score scale (all three) |
| `TWO_V_TWO_LAMBDA` | 1.0 | Thug-gap weight in the win/loss walk |
| `TWO_V_TWO_MIN_DURATION_SEC` | 0 | Duration gate (0 = off) |
| `TWO_V_TWO_LADDER_MIN_GAMES` | 5 | Display-only: games in that ladder for a ranked `#` |
| `INACTIVITY_WINDOW_DAYS` / `COMEBACK_GAMES_REQUIRED` | 90 / 3 | Display-only global activity clock (recorded corpus only, as VSR-1v1) |

**Why the handicap reads the 2v2 thug ladder.** On F9bomber's 2v2 rows, measured before they were removed (memo §Evidence, so it cannot be rerun), the main VSR-C gap alone called the winner 75% of 52 times, and adding the thugs' VSR-T gap made the call worse as λ grew. Commander skill transfers. The main thug rating does not. Seeding 2v2C from VSR-C is a follow-up candidate that needs its own memo.

**Separation gate.** `_investigation/check_2v2_separation.py` checks that the forbidden consumers (`scripts/elo.py`, `scripts/elo_commander.py`, `scripts/elo_1v1.py`, `js/all-matches-aggregator.js`, `js/players-tab.js`) never name the 2v2 files and that `scripts/elo_2v2.py` imports no other ladder and does no I/O. A recompute and the validator's replay must match the committed history, with every eligible strict 2v2 rated, zero-sum roles and continuous chains. No F9 data or `f9_ledger_2v2.json` reference may appear, and `f9_ledger.json`, `f9_community.json` and `elo_history.json` must match git HEAD.

**Validator.** §23 `metric_vtsr_2v2` in `scripts/validate_elo.py` (v1.12) replays the history: win/loss accuracy with a Wilson CI and log-loss, performance sign agreement and mean |S − E|, whether the pick-one review is open, and a replay-integrity diff. Only the win/loss headline reaches `validation_summary.json` (`latest.vtsr_2v2_n` / `vtsr_2v2_accuracy`, for the Tools footer).

**Rating consumers** (all 404-safe, shown only with the switch on):

- **ELO page:** pills `?tab=2v2c` (commander ladder) and `?tab=2v2t` (thug ladders with a `Performance | Win/loss | Compare` view, `&view=`, Performance default). `?tab=2v2` is an alias for `2v2c`. Rows expand to a game log linking each match. The How tab carries the 2v2 section (`twoVTwoLaddersHtml()`, a real worked example) and a Which ladder rates my game? box (`formatLinesHtml()`), both in `js/vtsr-explainers.js`.
- **Player page** Commander tab: `#vt-player-2v2` (`render2v2BlockHtml()` in `js/player.js`), the three ratings and a game log with partner, opponents, both deltas and map. It hides without a 2v2.
- **Per-match Elo tab:** `#section-match-elo-2v2` (`paint2v2()` in `js/match-elo.js`) on rated recorded 2v2s, plus rating lines on the For you tab (`js/match-you.js`).
- **Outcome card:** a 2v2 branch in `js/balonce-meter.js`. A 2v2 is never in the main join, so `render()` reads `ensure2v2HistoryLoaded()` (`window.__vtElo2v2History`, one request shared with `js/match-elo.js`). It shows the gauge, headline and verdict from the stored `wl.expected`, the main-reason line (`mainReason({cmdrLabel: 'VSR-2v2C', thugNoun: 'thug', validation: {}})`, empty validation because the per-class record comes from team games), both win/loss moves and the performance duel. A 2v2 with no recorded winner has no row, card or what-if. `rosterRatings()` returns `{format: '2v2', ...}`: `2v2C N` on commanders, `W/L N · Perf N` on thugs. Unlike VSR-1v1, the meter may read 2v2 data (the memo records why).
- **Tools Balonce:** `Team | 2v2` format pills (`#vt-tools-balonce-format`). 2v2 mode scores 2v2C and 2v2T (win/loss) with the file's own λ and scale, shows the performance rating on thug rows as context, and needs exactly 4 playing players in a 2-2 layout. The lobby API cannot tell a spectator from a player, so the user right-clicks to ignore spectators, and hidden lobby members are auto-ignored while 2v2 is on (restorable, back on leaving 2v2). A Team-mode hint offers 2v2 when 4 are counted. The empty-seat rule is off and Suggest keeps set commanders. The footer quotes the validator's 2v2 call rate and the review threshold. A `?from=` seed on As played ratings still shows today's 2v2 numbers, since As played covers the main ladders only.

**Format consumers** (always on):

- **Match picker:** a Format facet (`1v1 · 2v2 · 3+v3+ · Other` chips with counts) from `manifest[].match_format`, state `pickerState.formats`, URL `?fmt=`, an optional key under `vt.picker.filters.v2` (no storage-key bump). A missing stamp reads as `other`.
- **Players hub Trends** (`js/players-tab.js`): a recorded game counts only when `match_format === 'team'`. The F9 ledger stays size-based (3v3+).

#### History

- v4 (`ELO_2V2_SCHEMA_VERSION` 4): a game rates only with a recorded team winner. Draws had scored 0.5 on win/loss and the performance duel had rated undecided games. Pre-v4 performance peaks are not comparable.
- 2026-11-08, no schema bump: the 240 s minimum length was removed (`TWO_V_TWO_MIN_DURATION_SEC` 240 → 0).
- Memo amendment, 2026-10-27: the first version also rated F9bomber's 2v2 rows from `data/external/f9_ledger_2v2.json` (a 2v2 pass of `scripts/import_f9_ledger.py`). The operator removed the rows, that pass and `scripts/study_2v2_transfer.py` the same day, cutting the win/loss walk from 71 games to 8. Validator report schema 14 dropped the F9 split.
- Format lines, 2026-10-27: `scripts/elo.py` gained `ELO_MIN_PER_SIDE` and `short_side`. No rated match had a side below 3, so `elo_history.json` stayed byte-identical with no `ELO_SCHEMA_VERSION` bump, and the Trends `3+ a side / All rated` Schedule toggle was retired as redundant.

### 13.17 Joint commanding-and-fighting model (forensic) and its switch test

The joint model is one fit over every rated team game and every [F9bomber](https://f9bomber.com) ledger duel. Each player has a commanding skill `C` and a fighting skill `F`, in logit units, for every calendar quarter, learned from who won and from damage dealt compared with their own teammates. It is forensic: it writes its own two files and feeds no published rating until the registered switch test passes.

Memo: `critique/decisions/joint-skill-model.md` (signed 2026-11-26 UTC). Study: `python scripts/study_joint_skill.py` (writes `_validation/joint_skill.{md,json}`). Field reference: [Data Dictionary §20](docs/DATA_DICTIONARY.md#20-joint-model-outputs-and-the-test-ledger).

```
logit P(team 1 wins) = C[c1,q] - C[c2,q] + mean F[team 1 fighters,q] - mean F[team 2 fighters,q]

damage rows (recorded matches of 240 s or more; rows with enemy damage; teams with 2+ such thugs):
  v = ln(enemy_dealt + 100) - mean over the team's thugs
  thug       v ~ Normal(0.12 * (F - mean F of the team's thugs), noise)
  commander  v ~ Normal(0.12 * (F - mean F of the team's thugs) + offset[player] + mu, noise_c)

first quarter played   C ~ Normal(0, 0.75)          F ~ Normal(0, 2.0)
each later quarter     C ~ Normal(C before, 0.055)  F ~ Normal(F before, 0.40)
commander offset       offset ~ Normal(0, 0.22)
```

- A side's fighters are its rated thugs plus its commander.
- Damage is scored inside the player's own team, so no team-level quantity can enter: not the result, the faction or the commander's supply. A team's `k` thug rows are scored together with the per-thug noise before centring.
- Noise is Gaussian, set by the number of thugs with damage on the team (2, 3, 4+) and the match length band (under 12, 12-20, 20-30, 30+ minutes). Matches under four minutes, rows with no enemy damage and a benched player (`match.bench`) give no damage row.
- Skill steps by quarter (Whole-History Rating on quarterly blocks), 0.11 a year for commanding and 0.8 for fighting. Old games count at full weight for the quarter they were played in.
- Fit: Newton steps with step-halving, tolerance 1e-9. The objective is strictly convex.

**Module.** `scripts/elo_joint.py` (numpy, pure, no I/O). `compute_joint(all_match_data, elo_history, cmdr_history, external_duels, previous_history) -> (current, history)`. `elo_history` and `cmdr_history` supply membership only (which rows are rated, the order of the duels). No rating is read. `DEFAULT_CONFIG` is the frozen configuration and `config_hash()` its 16-character hash (`6b38185d5538c351`). Changing any value restarts the test.

**Pipeline.** A soft-fail block in `scripts/process_stats.py` after VSR-2v2 writes `data/processed/elo_joint_current.json` and `elo_joint_history.json` (both in the `load_cache_index()` skip set). History is walk-forward: a duel's `expected` comes from the fit on all earlier games, and rows start at the first recorded match (earlier F9 duels are in the fit with no row). Each row carries a chain digest of the settings and its inputs and is reused from the previous history file while that digest holds, so a normal run refits only new duels. `--force` or a settings change rebuilds everything (about 50 seconds for 800 games). numpy is in `scripts/requirements.txt`. Without it the block warns and the rest of the pipeline runs. No `PIPELINE_VERSION` or `match.schema_version` interaction.

**The switch test** (`scripts/joint_test.py`, stdlib):

- `FREEZE_DATE` = `2026-11-26`. Recorded duels dated strictly after it count, so the first are dated 2026-11-27 UTC.
- `append_ledger()` logs each such duel once in `data/joint_test_ledger.json` (committed, append-only): the joint model's, the frozen baseline's and the live formula's win chance for team 1, as first computed. Reprocessing cannot change a logged entry. A settings hash that differs from the ledger's stops the append with an error.
- `frozen_baseline_expected()` replays today's VSR-C expected score on the VSR-T rules that were live at signing (`BASELINE_RULES`: lobby reference, no late-demolition trim, low-tier lift on), in memory. The v22 VSR-T revision therefore cannot move the yardstick. Fingerprint: `critique/decisions/joint-skill-model.baseline.json`.
- `score_ledger()` scores each duel as baseline log-loss minus joint log-loss and looks at 200, 300 and 400 duels (`LOOKS`). A look passes when the mean is at least 2.0 standard errors above zero (`PASS_SE`), the joint model's calibration slope is not more than 2.0 standard errors below 1 (`GUARD_SE`), and the joint model is ahead of the live formula. Changing these or `FREEZE_DATE` restarts the test.
- The first passing look makes the joint model a switch candidate: the Balonce meter, the VSR-T bands and VSR-C move to it together under their own plan, never before. No pass by 400 ends the test. Behind by 2.0 standard errors at a look (`WITHDRAW_SE`) withdraws the preview and ends the test.
- Status (`not_started` / `running` / `passed` / `withdrawn` / `ended`) is stamped on `elo_joint_current.json` `test` and reported by `scripts/validate_elo.py` §24 `metric_joint_model` (`report.json` `joint_model` since schema 15, now schema 16, mirrored at `validation_summary.json` `latest_detail.joint_model`, fields in [Data Dictionary §20.3](docs/DATA_DICTIONARY.md#203-datajoint_test_ledgerjson)).
- Since validator v1.14 the block also carries `withdraw_se`, `running.accuracy_live` (display only, the rule reads log-loss) and `agreement` `{n, gap_points, gap_share, flip_share}`. On recorded duels in both histories, `agreement` says how often the joint model's walk-forward win chance and today's VSR-C win chance (from `elo_commander_history.json`, the number the meter reproduces) differ by `JOINT_AGREEMENT_GAP` (0.10) or more, and how often they name different favourites. It is descriptive, and the test never reads it.

**Back-test (not part of the test).** 252 recorded duels after the first 40: log-loss 0.5886 against 0.6280 for today's formula, 67.9% of winners against 62.7%. Those games also chose the settings, so they do not count.

**Preview (display only).** `js/balonce-meter.js`: `ensureJointLoaded()`, `jointWinProb()`, `jointMatchProb()`, `jointLobbyProb()`, `jointPreviewHtml()`. One line labelled "New model (in testing)" sits under the gauge on the Outcome card, in the per-match Elo tab's commander strip (`js/match-elo.js`) and on Tools (`js/tools/team-balonce.js`, from current skills). It changes no rating, band or Suggest result. It shows only while the test is `running` or `passed`, and is hidden when the files are missing, the sides are uneven, a commander is not set, or Tools is in 2v2 mode or on as-played ratings. Its "What is this?" link opens the ELO page's Upcoming tab (`?tab=upcoming`, `renderUpcomingTab()` in `js/elo.js`, content from `js/elo-upcoming.js` / `window.VTUpcoming`), which explains the model and shows the test's status and scores. The Does-it-work tab (`renderAccuracyTab()`) keeps a short "New model in testing" pointer to it.

**ELO page Upcoming tab.** `js/elo-upcoming.js` renders once KaTeX has loaded and explains the model for players: a status strip, the short version, a Today-vs-new table, why change, how it works (math in collapsed disclosures), What about factions?, how the test works with the live score table (new model, the formula as of 25 Nov, today's formula), where the preview shows and the display rule at a switch, the rating systems it borrows from, and a numbered source list (original links plus local copies from `critique/publications/` and the memos). Live numbers come from `validation_summary.json` (`latest_detail.joint_model`, its `agreement`, `latest_detail.faction_term`, `latest_detail.vtsr_c`), which the validator rewrites every pipeline run. Dated numbers are quoted from the memos with a citation. `VTUpcoming.statusOf()` also feeds the status badge on the Does-it-work tab. No per-player fighting skill is shown (at a switch it would become the VSR-T band).

**Forbidden consumers:** `scripts/elo.py`, `scripts/elo_commander.py`, `scripts/elo_1v1.py`, `scripts/elo_2v2.py`, `js/all-matches-aggregator.js`.

**Gates** (`_investigation/`): `check_joint_separation.py`, `golden_joint_inert.py` (VSR-T and VSR-C byte-identical with the joint model run, its inputs unmutated), `check_joint_parity.mjs` (JS win chance equals the stored `expected`), `check_joint_config.py` (settings hash, freeze date and fingerprint match the memo), `check_balonce_parity.mjs` (today's meter against `elo_commander_history.json`), `check_upcoming_tab.mjs` (every cite resolves, every local source exists, memo-quoted numbers still match the memos, and the summary keys exist).

### 13.18 Seasons: VSR-T and VSR-C per calendar half

Both ladders keep a season rating for each calendar half-year, beside the lifetime rating. The season walk replays the two lifetime histories with the lifetime rules and its own starting point. It changes no lifetime rating, band, file or schema version.

Memo: `critique/decisions/elo-seasons.md` (adopted 2026-12-07). Field reference: [Data Dictionary §21](docs/DATA_DICTIONARY.md#21-season-outputs).

**Calendar.** H1 runs from 1 January 00:00 UTC up to 1 July, H2 from 1 July up to the next 1 January, ends exclusive. The id is `2026-H2` and the label `Jul–Dec 2026`. A recorded match belongs to the half of its `match_date`, an F9bomber duel to the half of its day-precision `date`. The open season is the half of the newest entry in either lifetime history, excluded recordings and F9bomber duels included. A half opens on the first build that sees a game in it, and past halves re-derive from history on every run. Numbering is display only: `SEASON_ONE` (`2026-H2`) is Season 1 and each later half counts up by one (`season_number()`, `season_name()`). Earlier halves are named Preseason and carry no number. `SEASON_ONE` is frozen, and the number changes no season value, so it needs no `SEASON_SCHEMA_VERSION` bump.

**What resets.** Each half starts a fresh season rating, game count, record, season best, form, VSR-T band walk and placement. The lifetime rating, K, provisional status, career stats, career ladders and the activity clock carry on.

```
seed = 1500 + 0.5 * (R - 1500)        R = stored lifetime `before` on the player's first rated row of the half

VSR-T  (rated entries of elo_history.json, match_excluded skipped, file order)
  S_ref = elo.opponent_reference_rating(season ratings of the reference rows)
          reference rows from elo._reference_indices, teams from wins.s
  E     = elo.expected_performance(S, S_ref)
  K     = elo.k_factor(lifetime rated games before this match, days since the previous one)
  dR    = K * 2.5 * (P - E)                                  P = stored lifetime performance
  dR   *= 0.85 * floor_taper(S)  when dR < 0;  S never falls below 1000

VSR-C  (duels of elo_commander_history.json, F9bomber duels included, file order)
  E1    = elo_commander.expected_score(S1, S2, t1_thug_mean, t2_thug_mean, lambda)
  dR    = k * (s_blended - E)                                k and s_blended as stored; no floor
```

- Seeding is lazy (a player gets a season rating on their first rated game of the half), and every seed in a match is set before any season rating moves. A debut player seeds at 1500. There is no clamp: a VSR-T seed never falls below 1250 because lifetime VSR-T never falls below 1000.
- The VSR-C handicap reads the stored lifetime thug means, so a VSR-T season moves no VSR-C number.
- **Placed**: 10 season games for VSR-T (`ELO_PROVISIONAL_THRESHOLD`), 5 season duels from any source for VSR-C (`CMDR_PROVISIONAL_THRESHOLD`). No activity clock. A placed VSR-T player is never provisional, so no season view shows the "?" band.
- **Season best** is the highest season rating after a game this half (the seed does not count). **Form** is the last 10 season deltas at 2 dp. **Record** is W-L-D from `wins.s` for VSR-T and W-L from `outcome` for VSR-C. The **VSR-T band** is `vtsr_bands.walk_bands` over the seed and every season `after`, null until placed.
- Rounding: `before`, `after`, `delta` and `seed` to 2 dp, `expected` to 4 dp. The running season rating stays unrounded.

**Module.** `scripts/seasons.py` (stdlib, pure, no I/O). `build(elo_history, cmdr_history) -> (elo_seasons, elo_seasons_history)` runs `self_check`, `walk_vsr_t`, `walk_vsr_c` and `standings`. It imports `k_factor`, `expected_performance`, `opponent_reference_rating`, `floor_taper`, `_reference_indices` and the VSR-T constants from `elo.py`, `expected_score` and the VSR-C constants from `elo_commander.py`, and `walk_bands` from `vtsr_bands.py`. Neither rating module imports it, and it never mutates its inputs. Keys: VSR-T players by `steam64`, else name. Commanders by `steam64`, else `name:` plus the name, the rule in `compute_commander_elo`.

**Self-check.** Before walking, `self_check()` rebuilds every stored lifetime `after` and `expected`, and the before-to-after chain, from the stored fields with the same imported functions. It raises if any `after` misses by more than 0.02 or any `expected` by more than 0.0001 (`SELF_CHECK_AFTER_TOL`, `SELF_CHECK_EXPECTED_TOL`). The stored inputs are rounded, so a correct rebuild misses by about 0.013 at most. A lifetime rule change that the season walk does not follow therefore stops the step instead of publishing wrong seasons.

**Pipeline.** A soft-fail block in `scripts/process_stats.py` after the joint-model block runs when both lifetime histories are set, writes `data/processed/elo_seasons.json` and `elo_seasons_history.json` (both in the `load_cache_index()` skip set), and prints one summary line. On any error it prints `WARN: failed to compute seasons (...)` and writes nothing. Both files carry no wall-clock stamp, so the same histories give the same bytes. No `PIPELINE_VERSION`, `ELO_SCHEMA_VERSION`, `CMDR_ELO_SCHEMA_VERSION` or `match.schema_version` interaction.

**Versioning.** `SEASON_SCHEMA_VERSION` (1) is in both files. Bump it when the calendar, compression, seed rule, place lines or either update rule changes. It is orthogonal to `PIPELINE_VERSION`, `match.schema_version` and `ELO_SCHEMA_VERSION`.

**Display.**
- ELO page (`js/elo.js`): one Season | Career state for both ladders, Season by default, with a season picker (closed seasons read "Final standings"). URL params `view=career` and `season=<id>` sit next to `?tab=` on the VSR-C and VSR-T tabs only. The season VSR-T ladder keeps the career grouping (`renderVtsrGroupedRows` takes `rowRenderer` and `colSpan`) and shows Band, Player, Position, Season W-L, Season best (as a raw band) and Season games. Unplaced players sit under "Placing" with "n of 10 games". The season VSR-C ladder is numbered, shows the number, and carries the F9bomber credit from the season's `duels_external`. `VTSRDisplay.seasonVtsrRow()` maps a season row onto the career row fields so `bandFor`, `positionPinPct`, `vtsrSort` and the tier grouping work unchanged. Without `elo_seasons.json` the controls stay hidden and the page renders the career view.
- Profile (`js/player.js`): one line under Peak on the Overview hero for the open season, with the VSR-T band or "Placing: n of 10 games" and the season W-L, plus VSR-C when the player commanded this half. No line when the player has no game this half.
- Landing (`js/landing.js`, loads `elo_seasons.json` after first paint, 404-safe): in the climbers view each of the two rating cards carries a chip before its ladder link ("Season 1 · 24 days left", shortened to "Season 1" under 400 px or beside the You / Climbers toggle) that opens that ladder's season view. In the personal view (a followed player, cards titled VSR-C and VSR-T) the player's own block gets one season line: the season band or VSR-C with the season W-L, "placing, n of 10 games" / "n of 5 duels", or "no games yet". The climbers lists stay career. In the personal block the top line stays career, and once the player has placed this half the form bars, net (captioned "season net", else "career net") and neighbors come from the season rows, with neighbors taken from placed season rows in the ELO page's season order (`seasonSource()` in `js/landing.js`). Before placing, the block is career throughout. The profile and landing share `VTSRDisplay.openSeason()`, `seasonDaysLeft()`, `seasonLeftText()` and `seasonStanding()`.
- Copy: a Seasons section on the How tab (`VTSRExplain.seasonsSectionHtml()`, shown only when the file loaded) and one note on the Upcoming tab that the joint model's quarters are its time step, not seasons.
- The VSR-T season rating is never shown as a number: no text, tooltip, `title` or `aria-label` carries its digits.

**Stays lifetime.** The Balonce Meter, Suggest, Tools, the match Elo tab, the name pill, the who picker, the profile title strip, main band and Peak, the directory and hub cards, the home climbers, the OG card and the map pages. VSR-1v1 and VSR-2v2 have no season walk.

**Joint model.** Each half is exactly two of the joint model's quarters (`block_months` 3, `origin_year` 2025). The season step runs after the joint block and its ledger append and writes nothing into the lifetime histories, so the joint fit, the test ledger and the frozen settings cannot move.

**Forbidden names.** `seasons.py` names no joint symbol (`elo_joint`, `joint_test`, `__vtJoint`, `jointWinProb`, `jointLobbyProb`) and no F9 ledger token. It sees F9bomber duels only as rows of the commander history.

**Gates** (`_investigation/`): `check_seasons.py` (lifetime modules unchanged since the pre-season commit, inputs unmutated, an independent replay that rebuilds every season row and both standings, the first-half equality with lifetime, the self-check margin, and the record and F9bomber sums), `check_joint_separation.py` (no joint symbol in `seasons.py`, no season name in the joint modules) and `check_f9_ledger.py` (`seasons.py` is ledger-free, and its per-half F9bomber duel counts match the commander history).

---

## 14. Player Profile Pages (`player/`)

The player pages run two ways, both driven by `js/player.js`:

1. **Pre-generated stubs** at `player/<slug>/index.html`, one per player with `matches_played >= 5`. `scripts/generate_player_pages.py` renders them from `scripts/player_template.html`. Each stub carries per-player Open Graph tags so Discord, Slack and Twitter unfurl a preview, plus a small `window.__vtPlayerBoot` script that tells `js/player.js` who to render before any fetch.
2. **The runtime shell** `player/index.html`. With no params it is the Players hub (§14.7). It renders a single player from `?p=<steam64>` or `?slug=<slug>` (for players without a stub) and the Compare view from `?compare=<csv-of-slugs>` (up to 5 players).

### 14.1 Files

| File | Purpose |
|---|---|
| `player/index.html` | Shell for the hub, the runtime single profile and Compare. Loads Chart.js with the zoom plugin. |
| `js/player.js` | Dispatches on `?p`, `?slug`, `?compare` or no params. Renders the directory cards, the six profile tabs (Overview, Performance, Trends, Commander, Highlights, Loadout) and Compare. Exposes `window.VTPlayer` (state and helpers) for `js/players-hub.js`. |
| `js/players-hub.js` | The hub's filter bar, scope pills, Players table and the Leaderboards / Commanders / Trends / Highlights tabs (`window.VTPlayersHub`). One `VTAggregate.build()` per filter change. |
| `js/perf-axes.js` | DOM-free data layer for the descriptive axes (`window.VTPerfAxes`): axis catalog, filter predicates and URL state, per-player series, population percentiles, quarterly buckets. Gate: `_investigation/check_perf_axes.mjs`. |
| `js/perf-ui.js` | Shared rendering (`window.VTPerfUI`): filter bar, scope pills, 10-axis radar, axis cards, percentile chips, ship labels from `data/processed/ship_names.json`. |
| `js/highlights-render.js` | Match and Career Highlights tile renderer (`window.VTHighlights`), one copy table for the match dashboard and the hub. |
| `js/players-tab.js` | Schedule strength, quarterly form and climbers, mounted in the hub's Trends tab through `[data-vt-players-tab]`. |
| `scripts/perf_axes.py` | Stamps `perf_axes` and `highlight_awards` onto `match_contributions.json` (§14.8). Gate: `_investigation/check_perf_axes.py`. |
| `css/player.css` | Styles for the hub, profile and Compare. |
| `scripts/generate_player_pages.py` | Sticky slug allocator and idempotent stub writer. `scripts/process_stats.py::main()` calls `run()` after writing `elo_current.json`. |
| `scripts/player_template.html` | `{{...}}` template for the stubs: player name, Steam64, slug, canonical URL, OG title / description / image, template version. |
| `scripts/build_og_card.py` | One-shot Pillow script that builds `data/og/player-card.png`. Run by hand, never by the pipeline. |
| `data/processed/player_slugs.json` | The sticky Steam64 → slug map (§14.2). |
| `data/og/player-card.png` | The one 1200x630 OG image every stub uses. |

### 14.2 Slug allocation

`sanitize_to_slug(name)` in `scripts/generate_player_pages.py` turns a display name into a slug body:

1. NFKD-normalize, then drop non-ASCII characters (accents fall away, the base letter stays).
2. Lowercase, replace every run of non-`[a-z0-9]` characters with `-`, and strip leading and trailing dashes.
3. Cut to `MAX_SLUG_BODY` (48) characters and strip a trailing dash.

`allocate_slug(name, steam64, existing_slugs=..., claimed_by_id=...)` applies these rules in order:

- A Steam64 that already has a slug keeps it, even after a rename. **Stability is the contract.**
- An empty body, or a route word in `RESERVED_SLUGS` (`index`, `compare`, `api`, `404` and 18 more), becomes `player-<6 hex>`, the hex taken from a SHA-1 of name and Steam64.
- A body another player holds gets `-<6 hex>` from the same hash, growing a digit at a time on the rare repeat collision.

`run()` slugs every `elo_current.ratings` row and keeps entries for players who left the ratings (`matches_played: 0`), so old URLs keep working. It stamps `alias_of` on alias source accounts from `scripts/identity_aliases.py` and drops the stamp when an alias is undone.

`data/processed/player_slugs.json`:

```json
{
  "schema_version": 1,
  "template_version": 36,
  "generated_at": "2026-11-29T03:52:16Z",
  "site_url": "https://vsr.bz",
  "slugs": {
    "76561197974548434": { "slug": "vtrider", "name": "VTrider", "matches_played": 187 },
    "76561198026325621": { "slug": "f9bomber", "name": "F9bomber", "matches_played": 205 }
  }
}
```

`write_slug_map()` skips the write when only `generated_at` changed. **Never bump `schema_version` to signal slug changes.** Slug churn is forbidden by design, and the version moves only if the JSON shape changes.

### 14.3 Template + generation

`_render_player_stubs()` runs inside `run()`:

1. Take each `elo_current.ratings[]` row with `matches_played >= PREGEN_MIN_MATCHES` (5) and a slug, skipping alias source accounts.
2. Build the title, canonical URL (from `SITE_URL`) and OG description (§14.9) in `_player_og_summary()`.
3. Fill the `{{...}}` markers (`{{PLAYER_NAME}}`, `{{STEAM64}}`, `{{SLUG}}`, `{{CANONICAL_URL}}`, the OG fields, `{{TEMPLATE_VERSION}}`). A leftover `{{` raises an error naming the marker.
4. Write `player/<slug>/index.html` only when the content changed, then print `Player stubs: wrote N, skipped M unchanged (of K eligible).`

`_render_alias_trampolines()` then turns each alias source's stub into a `noindex` redirect to the target's page ([Data Dictionary §10.4](docs/DATA_DICTIONARY.md#104-silent-steam64-identity-aliases)). The generator never deletes a stub.

`PLAYER_TEMPLATE_VERSION` (currently 37) is bumped whenever the stub HTML changes shape, such as a topnav change or a new OG tag. The version sits in every stub's boot script, so a bump rewrites every stub on the next run. The stubs sit downstream of the JSON contract, so no `PIPELINE_VERSION` bump is needed. The template's `<main>` and script block mirror `player/index.html` with paths adjusted (`../` becomes `../../`, `./` becomes `../`). Keep the two in step.

#### History

- v26, v28-v36: topnav changes (the Players dropdown, Tools items, Meta, the Matches dropdown, the Upload link). v35 rebranded the site to VSR on vsr.bz.
- v27: VSR-T became the default `Sort by` option, and Net damage / match was added.
- v25: the Players hub and profile rework (hub tabs, filter bar, Performance and Trends tabs, and the `perf-axes` / `perf-ui` / `highlights-render` / `players-tab` / `players-hub` scripts).
- v22: VSR-T numbers left the OG description and the directory sorts, and `js/vtsr-display.js` joined the stub.

### 14.4 Pages: three modes

**Directory** (`player/index.html` with no params) is the hub's Players tab (§14.7). `buildPlayerRows()` lists ranked players only: those on the VSR-T ladder (`leaderboard_eligible`, 25+ matches and globally active) or the VSR-C ladder (its own `leaderboard_eligible`). Other profiles still open by direct link, and the `Include unranked` switch adds players with 5+ matches in scope. The toolbar holds name search, tier chips (plus `?` for provisional), the `Include unranked` switch, activity chips on career `matches_played` (All, Default 10+, Active 20+, Zoner 40+, with Default selected on load), `Sort by` (VSR-T highest, VSR-C highest, Net damage / match, Name, Matches played, Most recent activity), the Cards / Table toggle and the Compare toggle.

**Automatic sort.** With no explicit pick, the cards sort by VSR-T at the hub's default scope and by Net damage / match once the hub filter bar narrows the scope (ship, weapon, faction, role, period, or a format other than 3v3+), because a corpus-wide rating cannot rank play inside a filtered scope. Tier, activity and `Include unranked` do not trigger the switch. An explicit pick sticks until `Clear`, or until the user picks what the automatic sort would show. The Table view's header sort follows the same rule: the VSR-T band column at the default scope (raw `vtsr` breaks ties inside a band), `Net/m` once scoped. VSR-T order uses the raw value with provisional rows last, which §13.8 allows: the order is fine, the number never shows.

**Cards.** Each card shows the name and two rating rows with one layout (`.vt-player-card-rating-row`). **VSR-C** is on top (`bi-shield-fill`, the number in mono, a dashed `prov.` tag when provisional, an em-dash for players never rated as commander). **VSR-T** is below (`bi-lightning-charge-fill`, band chip and position bar). Full-width form bars (`.vt-player-card-sparks`, C over T) draw the last 40 rating changes from `elo_history.json` and `elo_commander_history.json`, falling back to the stored last-10 `win_history`. They show shape only, no digits. Role and primary-ship pills and the footer close the card, which links to the profile.

Directory URL keys, written only when they differ from the defaults:

- `q` and `tier` (CSV).
- `activity`: `any`, `veteran` or `pillar` (`active` is omitted).
- `sort`, only for an explicit pick: `vtsrt-desc`, `vtsrc-desc`, `net-desc`, `name-asc`, `matches-desc`, `last-desc`. Any other value, such as an old `vtsr-*` or `peak-desc` link, falls back to the automatic sort.
- `view` (`table` / `cards`), only when it differs from the stored layout preference.
- `unranked=1` for the Include-unranked switch.

The hub writes its own keys (§14.7), `role` among them. Search commits push one history entry, then replace while the field keeps focus.

**Single profile** (a stub, or `?p=<steam64>` / `?slug=<slug>`): a one-line title strip (name, VSR-T band chip, VSR-C number when rated, role pill, match count, `Compare with…`) above six tabs. Overview omits `tab`, and the others write `?tab=performance|trends|commander|highlights|loadout`. A redundant `overview` or unknown slug is stripped, and the legacy `rating` / `axes` / `rivals` slugs are rewritten to Trends / Performance / Overview. The Performance tab also writes the perf filter params (`f`, `ship`, `wpn`, `role`, `fmt`, `period`), dropped when another tab opens. Tab clicks `pushState`, so Back returns to the previous tab. The same query works on `/player/<slug>/`.

| Tab | Contents |
|---|---|
| Overview | **Rating hero card**: band chip and position bar, peak band, rated-match C/T split, `win_history` spark, and Last game / Last 10 / Ladder / Last match tiles. **Career snapshot**: matches, W–L on decided matches, games per format, K/D, PvP K/D, accuracy, damage / match, PvE / match, T-key, snipes / match, primary-ship and faction chips. A compact **10-axis radar** of all-time `career_stats[].perf_axes` means against the player-base median. **Rivalries** tiles: nemesis (most damage taken from) and favorite target (most dealt to), with the top-5 two-way table behind a toggle. The F9 community team-record strip. |
| Performance | The descriptive axes (§14.8). The filter bar (faction, role, format and period chips, ship and weapon selects) scopes both the player's matches and the comparison population. A 10-axis radar of mean lobby z with the filtered median dashed. One card per axis: signed mean-z bar with a population-median tick, rank-based percentile chip (`Top 18% of 42`), the n with data, a per-match z sparkline and a recent-vs-rest trend. **How to read this** explains z in two sentences and adds a **What each axis means** grid, one `<details>` per axis from the `explain` and `higher` copy on `VTPerfAxes.AXES` (`desc` is the one-line card copy). |
| Trends | 3v3+, 2v2 and 1v1 format chips (default: the most-played format), not drawn while VSR-1v1 and VSR-2v2 are hidden (`SMALL_FORMAT_RATINGS_VISIBLE` false in `js/vtsr-display.js`, §13.15). 3v3+ shows the VSR-T band chart, the **Axis over time** card (per-match z bars with a trailing 5-match mean for the picked axis) and the virtualized match log (1v1 and 2v2 games left out). With the switch on, 2v2 and 1v1 show the VSR-2v2 and VSR-1v1 blocks. |
| Commander | VSR-C rating, ladder rank, corpus W-L-D, the VSR-C history chart, and Vs the call and Squad gap tiles. **Economy tiles** as per-match averages (income / min, income / match, loose / match, ships built / match, combat value / match, avg float, avg peak pools, rebuild latency), recorded, not scored. **Opposing commanders** with a `Recorded` / `With F9bomber` source toggle, offered only when the ladder holds F9 duels for this commander (`localStorage` `vt.player.cmdrOppSource`). F9-inclusive rows carry an `F9 ×n` tag and the caption credits `external_provider` ([F9bomber](https://f9bomber.com)). Then favorite maps, faction when commanding and the rated duel log. |
| Highlights | **Awards cabinet** from `career_stats[].award_counts`: for each per-match Highlights card, wins, runner-ups, win rate per match played and the most recent win. Below it, the `career_highlights.cards[]` the player wins or places in. |
| Loadout | `career_loadout` ship-share bars and a per-ship combat table from `career_per_ship_combat`. Ship names come from `data/processed/ship_names.json`, with the faction appended when two ships share a name. |

**Rating history charts** (VSR-T on Trends, VSR-C on Commander, VSR-1v1 on the Trends 1v1 view when visible) share `ratingSeriesChart()` in `js/player.js`. `Trend | Exact | By date` chips set one preference for all of them (`localStorage` `vt.player.ratingChartMode`):

- **Trend** (default): games on an index axis with a centered moving average of `after` (odd window `clamp(round(n/6), 5, 15)`, clamped at the ends). Dates are ignored.
- **Exact**: the index axis with every game's `after`, verdict or win/loss point colours and per-game tooltips. On VSR-T a click opens the match-log row.
- **By date**: the calendar axis with wheel zoom, drag pan and the `90d` / `30d` chips. `All` and `Last 10` work in every mode.

VSR-T keeps `VTSRDisplay.applyTierAxis` in every mode. Trend skips the peak marker, because a raw peak would float above a smoothed line.

**Compare view** (`?compare=<slug1>,<slug2>,...`, `COMPARE_MAX = 5`): mini-cards (name, band, remove `×`, an "Add player" slot under the cap) and the perf filter bar, which scopes the radar and the stat grid. Ratings over time and common matches stay all-time. Four panels follow:

1. Overlaid 10-axis radar, one polygon per player, with the filtered population median dashed.
2. Overlaid VSR-T time series with a `By date` / `By matches played` toggle (`x=matches` in the URL when not by date).
3. Transposed stat grid (rows are stats, columns are players) with a `Performance axes (scoped)` section of mean z and percentile per axis, best and worst cells marked.
4. Common matches: every match all the selected players appeared in.

The profile Performance tab and Compare open on all formats. Only the hub defaults to 3v3+.

The other standalone pages follow the same push / popstate contract:

- Map directory: `q`, `pools`, `size`, `tag`, `played`, `author`, `sort` (`played-desc` omitted). `?file=` is not rewritten to a stub.
- Models directory: `q`, `faction` (omitted when every faction shows), `cat` (omitted for the default `Building,Pilot,Vehicle`, `all` when none is picked), `sort` (`name` omitted). Opening a model keeps them.
- LEGO directory: `q`, `faction` (`all` omitted), `sort` (`name` omitted). A model opens on HQ, so `view` is written only for `standard` or `photos`.
- Tools randomizer pills: `?tab=coinflip|maproll` (`shitwheel` omitted).
- ODF browser: `?cat=` when the category is not Vehicle and no ODF or compare is open.
- Build trees: `?faction=hadean|scion` (`isdf` omitted).
- ELO pills: `?tab=`, omitted for the default `vsr-c` pane. The `vtsr-c` / `vtsr-t` / `leaderboard` aliases are rewritten to the canonical slug on boot.

### 14.5 Aggregator extension: `opts.minMatchesThreshold`

`VTAggregate.build()` in `js/all-matches-aggregator.js` drops career rows under a match floor after summing. `opts.minMatchesThreshold` sets the floor:

```js
window.VTAggregate.build(contributions, fileIds, elo, opts)
//   opts.minMatchesThreshold: number | undefined
//   - undefined → MIN_CAREER_MATCHES (5)
//   - 0         → no threshold (every career consumer passes this)
//   - N         → apply threshold N
```

The Players hub, both `js/player.js` builds (all-time and Performance tab) and the ELO page pass `0`, so a player with 1 to 4 matches still gets a career row. Only the Meta page calls `build()` without options, and it reads only `meta_charts` and `faction_stats`, so the 5-match default hides nothing it shows. `meta.min_career_matches` echoes the floor used. On the player pages that is 0, so `perfMinN()` in `js/player.js` falls back to `VTPerfAxes.DEFAULT_MIN_N` (5) for the hub lists, percentile populations and the Include-unranked switch.

`opts.rowFilter(row, entry) -> boolean` (Players hub and Performance tab) omits rejected rows from every per-player tally (career rows, the commander-economy slice, the awards cabinet), the same way the exclusion flags do. Match-level rollups (`meta`, `faction_stats`, `meta_charts`, `global_weapon_meta`, `global_rivalries`) ignore it. `js/perf-axes.js::rowFilter(filters)` builds the predicate from the faction, ship, weapon and role facets. Period and format pick `fileIds` instead.

The player pages read these aggregator fields ([Data Dictionary `career_stats[]`](docs/DATA_DICTIONARY.md#career_stats), [`commander_stats`](docs/DATA_DICTIONARY.md#commander_stats)):

- `career_stats[]`: `perf_axes` (`{axis: {mean_z, mean_raw, n}}`), `award_counts` (`{category: {wins, runner_ups, last_win_id, last_win_date}}`), `format_counts`, `wins` / `losses` (`{total, as_commander, as_thug}`), `matches_with_determined_winner`.
- `commander_stats.rows[]`: the per-match averages `avg_peak_pools`, `avg_scrap_income`, `avg_income_loose`, `avg_ships_built`, `avg_combat_ship_value` and `avg_scrap_spent`, beside the `total_*` fields.

History: the floor was a hard-coded `MIN_CAREER_MATCHES = 5` until the player pages needed career rows for new players. The removed All Matches view used the default.

### 14.6 Cross-link helpers in `js/app.js`

Three helpers on `window` link player names on the match dashboard:

| Helper | Purpose |
|---|---|
| `vtPlayerHref(steam64)` | `player/<slug>/` when the slug map has the Steam64 (the alias target's page when the entry carries `alias_of`), else `player/index.html?p=<steam64>`. Returns `null` for an empty Steam64. `ensureEloLoaded()` fetches the map once into `window.__vtSlugMap` (the whole `player_slugs.json`, 404-safe). |
| `vtPlayerLinkHtml(name, steam64, opts)` | An `<a class="vt-player-link">` with `data-steam64` for a slugged player. An unslugged player gets the same anchor to `?p=` with `vt-player-link-fallback` added. With no Steam64 (legacy data) it returns `<span class="vt-player-link-fallback">`. `opts.title` sets a tooltip. |
| `vtSteam64FromName(name)` | Case-insensitive name → Steam64 lookup for the current match, built from `header.s64_to_nick`, then `match.teams`, then `leaderboard` (processed JSON has no header) and cached on `currentData`. Returns `null` on a miss. `renderKillFeed()` uses it because kill-feed rows carry names only, and `renderRivalries()` falls back to it. |

The aggregator joins `a_steam64` / `b_steam64` onto `commander_stats.head_to_head[]` and `global_rivalries[]` (through a `nameToSid` map built from the kept career rows), so links resolve without a reverse lookup.

Link sites on the match dashboard:

1. `renderLeaderboard()`: the per-match leaderboard.
2. `renderKillFeed()`: killer and victim.
3. `renderFactionScoreboard()`: the Outcome card's roster chips.
4. `renderRivalries()`: the per-match rivalries.
5. The Economy cards: the commander name and the per-thug rows.
6. `js/highlights-render.js`: winner and runner-up on the Match Highlights card. It calls `window.vtPlayerLinkHtml` when the dashboard defines it, else `VTPlayer.playerHref` on `/player/`.

The Players hub (`js/players-hub.js`) links its career table, head-to-head and global rivalries through `VTPlayer.playerHref`. `.vt-player-link` and `.vt-player-link-fallback` live in `css/vtstats-theme.css`, following the `.vt-odf-link` pattern.

### 14.7 Players hub (`player/` directory landing)

The directory landing is a hub: one perf filter bar (`VTPerfUI.filterBarHtml`) above five tabs (`?tab=`, `players` omitted). The hub opens on 3v3+. `defaultFilters()` in `js/players-hub.js` is the empty scope with `formats: ['team']`, the format both main ladders rate, and `Clear` returns there rather than to all formats. The filter helpers take that default as an argument (`filtersFromParams(params, defaults)`, `applyFiltersToParams(params, f, defaults)`, `isEmptyFilters(f, defaults)`, `wireFilterBar(..., { defaults })`), so an absent `fmt` key reads as 3v3+ and a cleared format is written as `fmt=any`.

**Scope pills** (`VTPerfUI.scopePillsHtml` / `wireScopePills`) sit under the bar: one removable pill per active filter, value over kind (`Tank` / Ship, `3v3+` / Format, `ISDF` / Faction, `Commander` / Role, `Last 90 days` / Period, a weapon name / Weapon). Each selected format gets its own pill, and each `×` drops only its filter. Match and player counts sit to the right with an info icon saying ratings are never recomputed by these filters. With no active filter the strip shows one muted `All matches` pill. The ship pill leads with the hull's hero shot (`data/models/shots/<mesh>/hero.png`), linking to `odf/index.html?odf=<stem>`. `shipHeroUrl()` fetches `data/models/index.json` once and reads `odf_index[<stem>.odf]` for the mesh. No mesh, or a 404, leaves the pill as text.

| Tab | Contents |
|---|---|
| Players | The ranked-player card grid (§14.4) or, through the Cards / Table toggle, a sortable table: Player, VSR-T band, VSR-C, Matches (format split in the tooltip), W–L, K/D, PvP K/D, Acc, Dealt/m, Net/m, Awards, then one 0–100 percentile cell per descriptive axis against players with 5+ matches in scope. |
| Leaderboards | **Career Leaderboard**: column-definition driven, `Per match` / `Totals` / `All` views, header sort, no VSR-T column. **Ship specialists**: per-ship K/D, PvP K/D, damage / min, accuracy and time in ship from `career_per_ship_combat`, with floors `SHIP_BOARD_MIN_MINUTES` 60 and `SHIP_BOARD_MIN_MATCHES` 5, a metric picker and a top-3-per-ship grid. **Role boards**: best commanders and best thugs by win % on 5+ decided games (`ROLE_BOARD_MIN_DETERMINED`). The **VSR-T ladder** teaser: highest bands, names A–Z, linking to `/elo/`. |
| Commanders | **Commander cohort**: the top of the VSR-C ladder (`COMMANDER_STANDINGS_LIMIT` 8) with their recorded W–L in scope. The commander leaderboard (VSR-C ladder only, sortable). **Economy leaders** as per-match averages (`ECON_LEADER_MIN_MATCHES` 2). Head-to-head. The faction picks chart (`renderCommanderFactionPicks` from `js/charts.js`). |
| Trends | **Stat trends by quarter**: median and interquartile band of an absolute per-row stat (`VTPerfAxes.ABS_STATS`: accuracy, kills / min, damage / min, PvE share, damage trade, K/D, T-key, mobility, snipes) with an overlay-player picker. Lobby z cannot trend (its lobby mean is 0 by construction). **Ship usage by quarter**: stacked share of active time, top 8 plus Other, pilots excluded. **Faction picks & win rate** per quarter. **Player-base activity** per month: active, new, returning after 90+ days, lapsed 90+ days (the ladder's inactivity window). Then `js/players-tab.js`: schedule strength, quarterly form and climbers, corpus-wide, `?who=`. |
| Highlights | Career Highlights cards through `VTHighlights.render(..., 'career', { cardId, gridId })`, and the global rivalries table. |

Period and format pick the match subset (`VTPerfAxes.fileIdsFor`). Faction, ship, weapon and role go through `opts.rowFilter`. One `VTAggregate.build()` per filter change feeds every tab with `minMatchesThreshold: 0`, and each tab applies the 5-match floor itself (§14.5). Only the all-formats, no-filter scope reuses the page's all-time aggregate, so the 3v3+ default builds once and is cached. `js/player.js::buildPlayerRows()` reads the hub's scoped career rows, so a player with no matches in scope drops out of the roster.

The hub is corpus-wide, not match-picker aware, and never recomputes a rating. URL keys: `tab`, `f`, `ship`, `wpn`, `role`, `fmt` (CSV, omitted for the 3v3+ default, `any` for all formats), `period`, `who`. Old links `?match=all&tab=commanders`, `&tab=players` and `&tab=meta` redirect to `player/?tab=commanders`, `player/?tab=trends` and `meta/` (`redirectLegacyAllTab()` in `js/app.js`).

History: the hub took over the player-centric half of the match dashboard's All Matches view (Career Leaderboard, Career Highlights, Commanders, and the Experimental tab now inside Trends) when that view was removed.

### 14.8 Descriptive performance axes (`scripts/perf_axes.py`, `perf_axes` on contributions)

The axes VSR-T scored before it settled on `enemy_damage_share` (v2.14) are back as a display-only picture of how a player compared with their lobby. `scripts/perf_axes.py::compute_perf_axes(match_data)` runs in `_extract_contribution()` on the full cached match and stamps every rated row (`elo._rated_lobby`) with:

```json
"perf_axes": { "<axis>": { "raw": 0.1843, "z": 0.607 }, ... }   // null on campod / partial / idle rows
```

`z = clip(zscore_lobby(raw), -2, +2) / 2`, the same `[-1, +1]` convention as `axis_contributions`, with no commander shift and no low-tier lift. Those are fairness adjustments the rating needs. The description scopes by role instead.

The catalog (`PERF_AXES`, display order) is `enemy_damage_share`, `net_damage_share`, `thug_kill_rate`, `thug_efficiency`, `thug_accuracy` (gated on `has_bullet_hit_data`), `pve_share`, `survivability` (a port of `_compositeSurvivability` from `charts-radar.js`, p95 inside the lobby), `mobility`, and `target_lock_pct` and `snipe_bonus` (the v2.11 builders, restored verbatim from `74adb9ece^`). An axis unavailable for the whole lobby is left out of that match's dicts. Each contribution entry also carries `perf_axes_version` (1) and `highlight_awards`, the awards-cabinet slice. `data/processed/ship_names.json` labels the raw loadout stems. Field shapes: [Data Dictionary, contribution shape](docs/DATA_DICTIONARY.md#contribution-shape-per-match-in-match_contributionsjson).

Contributions are rebuilt from the cache every run, so changing this block needs no `PIPELINE_VERSION` bump. **Forbidden consumers:** `scripts/elo.py`, `elo_commander.py`, `elo_1v1.py`, `elo_2v2.py`, `js/balonce-meter.js`, `js/players-tab.js`. Gates:

- `_investigation/check_perf_axes.py`: presence, range, recompute, lobby centering, ship-name coverage and the forbidden consumers.
- `_investigation/check_perf_axes.mjs`: filter predicates reproduce `faction_match_count` and the role split, series means match the aggregator, percentile edges, URL round-trip.

Lobby z feeds per-player means, radars and percentiles against the player base (`VTPerfAxes.percentileOf`, with rank-based labels so #1 of 20 reads "Top 5%"). The absolute per-row stats feed the hub's time trends.

History: `elo_history.json` hashed byte-identical across the change that added the block.

### 14.9 OG image

Every stub points `og:image` at `data/og/player-card.png` (1200x630). `scripts/build_og_card.py` builds it once from `isdf-logo.png` at the repo root plus a text overlay (Pillow, not run by the pipeline). An unfurl shows that image, the OG title `<Name> — VSR` and the OG description: the VSR-T band label (or `Provisional` under 10 matches), the career match count and the role, for example `Tier 2 · Upper · 111 career matches · Thug`. VSR-T never appears as a number. Per-player images were deferred to keep generation fast and repo churn low. A per-player URL would drop into the `{{OG_IMAGE_URL}}` marker with no other change.

### 14.10 Production host

`SITE_URL = "https://vsr.bz"` is a module constant in `scripts/generate_player_pages.py`, matching the repo `CNAME`. It builds the absolute OG URLs and each stub's canonical link, and `player_slugs.json` records it as `site_url`. If the host changes, this is the one place to update.

### 14.11 Picker filter contract

The player pages ignore the match picker. A profile is a stable identity page and should not shift under filter chips chosen elsewhere. The Players hub and the Performance tab have their own filter bar (§14.7), which re-aggregates career rows client-side through `VTAggregate.build(contributions, fileIds, elo, { rowFilter })`. That scope shows in the URL and the scope pills, and it never touches a rating.

---

## 15. Map Browser Pages (`map/`)

The Map Browser is a catalog of every VSR map, with one page per map. It follows the player-pages design without a slug allocator, because a map's slug is already the lowercased `map_file` stem from `build_map_registry.map_key()`. It runs two ways:

1. **Pre-generated stubs** at `map/<mapfile>/index.html`, one per entry in `data/processed/map_stats.json` (every `data/map-registry.json` map, plus any played or F9-logged map the registry lacks). `scripts/generate_map_pages.py` renders them from `scripts/map_template.html`. Each stub carries Open Graph tags pointing at the map's own top-down screenshot, and a `window.__vtMapBoot` script naming the map.
2. **Runtime fallback** at `map/index.html`. The same `js/maps.js` renders the **Directory** (no params) and a single map from `?file=<slug>`. Without `map_stats.json` it renders from the registry alone.

The Directory is a card grid with search, Pools / Size / Tags / Played / Author filters and a sort (default Most played), kept in the URL (`?q= ?pools= ?size= ?tag= ?played= ?author= ?sort=`). The single-map view shows a hero card with metadata chips and match totals, an embedded 3D map (`_map-analysis/render/index.html?map=<stem>&embed=1`), four insight cards (Faction balance, Faction win rate, Player count, Best thug performance), Top Commanders and Recent matches. Its Matches figure counts recorded sessions plus [F9bomber](https://f9bomber.com) community games. A map with no recorded session gets an empty-history card instead of the lower sections.

### 15.1 Files

| File | Purpose |
|---|---|
| `map/index.html` | Shell for the Directory, the runtime single map and the error state. Loads Bootstrap, the theme layer, `js/vtstats-fx.js`, `js/maps.js` and `js/cursor-settings.js`. No Chart.js. |
| `js/maps.js` | One bundle. Dispatches on `?file` or the `window.__vtMapBoot` hint and renders the Directory and the single-map view. Shares no state with the dashboard. Also reads `player_slugs.json` (commander links), `data/external/f9_community.json` and `data/render/loose_overlay.json`. |
| `css/maps.css` | Map-page styles: hero, card grid, single-map sections, insight cards. |
| `scripts/generate_map_pages.py` | `compute_map_stats()` aggregator, `_render_map_stubs()` renderer and the `run()` entry point. `scripts/process_stats.py::main()` calls it after the player-slug block, inside a try/except, so a failure only warns. |
| `scripts/map_template.html` | `{{...}}` template for the stubs: title, file slug, OG title / description / url / image, canonical link, boot hint, template version. |
| `data/processed/map_stats.json` | Per-map roll-up keyed by `map_file`, `schema_version` 2 (`MAP_STATS_SCHEMA_VERSION`). Field reference: [DATA_DICTIONARY.md §14](docs/DATA_DICTIONARY.md#14-map-browser-outputs-map_statsjson). |
| `data/og/map-card.png` | Generic 1200×630 OG image for maps without a screenshot. A byte copy of `data/og/player-card.png`. |

### 15.2 Slug derivation (no allocator)

The slug is the lowercased `map_file` stem (`havenvsr`, `stredslopevsr`, `vsr-training`). VSR map file names are already URL-safe, so there is no allocator and no slug map to keep stable.

`map_slug(map_field)` in `scripts/generate_map_pages.py` strips `.bzn`, lowercases, rejects anything that fails `SLUG_SAFE_RE = ^[a-z0-9_-]+$`, and renames a stem in `RESERVED_MAP_SLUGS` (`index`, `compare`, `all`, `search`, `new`, `api`) to `<slug>-map`. Neither guard fires on the current catalog. Both are defensive.

### 15.3 Catalog completeness contract

`compute_map_stats()` emits an entry for every registry key, played or not, plus any played or F9-logged map the registry lacks. Unplayed maps get the same shape with zeroed fields (`match_count: 0`, empty lists, `null` dates). The Directory's "with match data" counter and its Unplayed filter depend on this.

Aggregation rules (field table in [DATA_DICTIONARY.md §14](docs/DATA_DICTIONARY.md#14-map-browser-outputs-map_statsjson)):

- Voided matches (`match.void`) are skipped everywhere. Every other recorded match counts toward `match_count`, durations and dates, with no exclusion gate.
- `play_count` adds F9bomber community games to `match_count` for display. `popular` marks the top 15 maps by `play_count` (ties at the cutoff included) with at least 3 plays (`POPULAR_TOP_N`, `POPULAR_MIN_PLAYS`).
- `top_commanders` counts slot 1 / slot 6 rows that are not `is_campod` or `is_low_activity`, plus F9 ledger duels. Sort: wins, win rate, matches commanded, name. Capped at `MAX_TOP_COMMANDERS` (10).
- `recent_matches` is the 10 newest games (`MAX_RECENT_MATCHES`), recorded and F9 mixed, with no exclusion gate. An unfilled team-leader slot is `null` and renders as an em dash. `winner_team` is `null` unless a team won.

### 15.4 OG strategy (per-map images)

Each stub's `og:image` is `https://vsr.bz/data/maps/<slug>.png` when that file exists at render time, else `https://vsr.bz/data/og/map-card.png`. `_resolve_og_image_url()` checks the disk, not the registry, because a registry row can carry an `image_path` whose download failed.

`_build_og_description()` writes:

```
"<author> · <pools>p / <loose> loose · <formatted_size> · <match_count> matches recorded"
```

A missing field is left out. With `match_count` 0 the last segment is `"no matches recorded yet"`, so an unfurl never says "0 matches". The row is cut at 220 characters. When it is under 140, the registry blurb goes in front and the whole is cut at 280. Full tag table: [DATA_DICTIONARY.md §14](docs/DATA_DICTIONARY.md#14-map-browser-outputs-map_statsjson).

### 15.5 Pre-gen invariants

- `MAP_TEMPLATE_VERSION` (27, in `scripts/generate_map_pages.py`) changes only when the stub HTML changes. A bump re-renders every stub on the next run. It is independent of `PIPELINE_VERSION`.
- A stub is written only when the rendered HTML differs from the file on disk, so a run with no changes writes nothing. Same as `_render_player_stubs()`.
- `write_map_stats()` compares with `_stable_equals`, which ignores `generated_at`, so a new timestamp alone never rewrites `map_stats.json`.
- Stubs are never deleted, even when a map leaves the registry. The URL stays valid and the page renders whatever data remains.

### 15.6 Picker filter contract

Map pages ignore the match picker, like the VSR-T ladder. The picker narrows a set of matches. The map browser is a catalog. Per-map stats are computed corpus-wide in the pipeline, and `js/maps.js` renders `map_stats.json` and `map-registry.json` without aggregating anything.

### 15.7 Cross-links

| Site | Wiring |
|---|---|
| Topnav `Maps` link | On every shell and both pre-gen templates. |
| Map Info Modal title | `#map-info-modal-title-link` opens `map/<slug>/` in a new tab (`target="_blank" rel="noopener"`), so the modal stays open. Set in `renderMapInfoModal()` in `js/app.js`. Points at `map/` when no `meta.key` resolves. |
| Map Info Modal footer | `#map-info-modal-page-link` (`View full map page`). Same new-tab behavior. Hidden with `d-none` when `meta.key` is empty. |
| Match-info banner | `#info-map-link` beside `#info-raw-link`, set in `renderMapBannerFields()`. Hidden with `d-none` when no map key resolves. |
| Meta page | `renderFactionMaps()` in `js/meta.js` links each map name to `../map/<slug>/` in the same tab. |
| Tools Map Picker | Each reveal card links `../map/<file>/` (§16.1). |

`.vt-map-title-link` lives in `css/vtstats-theme.css` (styled like `.vt-odf-link`), so the dashboard and the Meta page get it without loading `css/maps.css`.

### 15.8 Title-resolver duplication caveat

The iterative `XYZ: ` prefix strip for map display titles (`"ST: VSR: TVD: Ebola"` → `"Ebola"`) lives in four places:

1. `resolve_match_name()` in `scripts/process_stats.py` (manifest names).
2. `map_title_resolver()` in `scripts/generate_map_pages.py` (stub titles).
3. `mapNameResolver` in `js/meta.js` (Meta page labels).
4. `stripTitlePrefixes()` in `js/maps.js` (Directory and single-map titles).

Change all four together. They already differ: the Python copies strip any text before a colon (`^[^:]+:\s*`), while the two JS copies strip only alphanumeric prefixes.

### 15.9 Production host

`SITE_URL = "https://vsr.bz"` in `scripts/generate_map_pages.py`, the same constant as the player generator, from the repo `CNAME`. It builds the absolute OG URLs and the canonical link.

### History

- `MAP_TEMPLATE_VERSION` bumps follow the shared topnav and the static fold. For example 7 dropped the Tools-link live poller from stubs, 12 replaced the Directory chip rows with Any-default dropdowns, and 26 added Upload.
- `map_stats.json` `schema_version` 2 added `community_games`, `play_count`, `popular` and `insights`, and mixed F9 ledger duels into `top_commanders` and `recent_matches`. Top Commanders used to sort by matches commanded, newest appearance first on ties.
- The single-map view's six greyed-out "Coming soon" cards gave way to the insight cards and the 3D map.

---

## 16. Lobby Tools Page (`tools/`)

The Lobby Tools page helps a lobby decide things while someone screen-shares: who commands, how to split the teams, which map, which side. It runs entirely in the browser and has no pipeline output of its own. It reads existing rating, slug, map and match files (§16.1), polls the live lobby list, and draws coinflip and wheel results from the public drand quicknet beacon.

Page state lives in memory, so a refresh wipes it. The only `localStorage` key is `vt-tools-ephemeral-ack`, set by "Don't show me this again" on the notice that the page does not persist. URL params:

- `?tab=shitwheel|coinflip|maproll` opens that Randomizer pill. The default `shitwheel` is not written.
- `?from=<match id>&ratings=then|now` seeds a Manual roster from a match's rated lobby (`js/tools/match-seed.js`).
- `?verify=...` opens the drand verifier pre-filled.

### 16.1 Files

| File | Purpose |
|---|---|
| `tools/index.html` | Page shell: topnav with the Ignore live switch and the Reset button, four cards in a two-column grid (§16.11), the reset / discard / ephemeral-notice / player-picker / How-Suggest-works / drand how-to modals, and the toast container. No pre-gen stubs. |
| `css/tools.css` | Page styles: grid, card chrome, wheel canvas, reels, coinflip, Balonce columns and the Tools wrapper around the meter, drand panel, toasts. The gauge itself uses the shared `.vt-balonce-*` rules in `css/vtstats-theme.css`. |
| `js/live-session-card.js` | Stateless session renderer, `window.VTLiveSessionCard.{renderTitle, renderBody, renderFooter, renderInto}`. Keeps the `.vt-active-game-modal-*` class names for stability. |
| `js/live-map-enrich.js` | `window.VTLiveMaps` (alias `VTGwMaps`). Fills `svar1` / `svar2` team names and local thumbnails from `data/map-registry.json`. Never fetches GameListAssets `getdata.php` from the browser. |
| `js/tools/player-resolver.js` | Steam64 resolver (§16.4), `window.VTToolsResolver` (`ready`, `resolve`, `resolveCustom`, `searchByName`, `getDirectory`, `getKnownHosts`, `getKnownHostNames`, `getVsrMapByFile`, `getCanonicalNames`, `getEloMeta`, `getCmdrEloMeta`, `get2v2Meta`, `tierFor`). Loads known hosts, `elo_current.json`, `elo_commander_current.json`, `player_slugs.json` and `vsrmaplist.json` at boot, `elo_2v2_current.json` only while `SMALL_FORMAT_RATINGS_VISIBLE` is true, and `steamid_to_name.txt` on first need. |
| `js/tools/live-session.js` | `window.VTLiveSession`. Polls `BZ2API.fetchSessions()` every 60 s, or 15 s while a known-host VSR lobby is live (60 s floor while hidden, error backoff capped at 120 s). Keeps sessions whose host is in `known-hosts.json` and whose `gameBalance` is `VSR`. With several, a picker in the Lobby card chooses one, largest first. Owns Lock lobby and Ignore live. |
| `js/tools/toast-manager.js` | Join/leave toasts (`showJoin` / `showLeave`), at most 5 visible, 4 s autohide. `live-session.js` suppresses them while `lobbyLocked`, `ignoreLive` or `mode === 'manual'`, and resets the baseline on first load, a new session, unlock and Ignore live turning off. |
| `vendor/drand/drand-quicknet.js`, `js/tools/drand-source.js` | `window.VTToolsDrand`. Commits to a future quicknet round and derives the outcome from its randomness (relays `api.drand.sh`, `drand.cloudflare.com`), with a health monitor and session log. When drand is unreachable it falls back to `crypto.getRandomValues()` and marks the result unaudited. |
| `js/tools/drand-panel.js` | The Drand Verification card: health pill, fallback banner, verifier form, session log, receipt download. It never starts a roll. |
| `js/tools/wheel.js` | ShitWheel canvas, slices alternating `--kb-primary` / `--kb-secondary` (re-read by a `MutationObserver` on `<html>`). A spin turns at constant speed until the drand outcome arrives, then eases out over 3.3 s inside a 4.8 s envelope (800 ms snap under `prefers-reduced-motion`). `removedSteam64s` survives roster updates. |
| `js/tools/sniper/` | The wheel's Sniper method. `sniper-modal.js` locks a roster snapshot at Take Aim and lazy-loads `sniper-game.js`. A sniped player leaves the wheel pool too. |
| `js/tools/coinflip.js` | Two team cards (live `svar1` / `svar2` names when present) and a shuffling selector. The drand winner is known before the 3.5 s animation starts (500 ms under reduced motion). |
| `js/tools/map-roll.js` | Map Picker reels: Popular (`map_stats.json` entries with `popular` true), Played (map files in `matches.json`) and Unplayed (`map-registry.json` minus Played). The 7+ / 6+ / All pills filter every reel. Reels stop at 3, 4 and 5 s, and reveal cards link `../map/<file>/`. Data loads on the first Roll. Uses `Math.random()`, not drand, because a map roll is low stakes. |
| `js/tools/team-balonce.js` | The Team Balonce card (§16.6 to §16.8). The misspelling is a community joke, kept in file, title and class names. |
| `js/tools/match-seed.js` | `window.VTToolsMatchSeed`. `?from=<match id>` builds a Manual roster from that match's rated lobby (`elo_history.json` deltas, or the cancelled-match `shadow` block) with both rating eras, so Team Balonce can flip As played / Today (`&ratings=then|now`). |
| `js/tools/randomizer-tabs.js` | Randomizer pills, `?tab=` sync, and a `vt-tools:tab-shown` event so a pane can measure itself once visible. |
| `js/tools/main.js` | Boot, page state (§16.2), the toggles, the manual player picker and the `beforeunload` guard. Waits on `VTToolsResolver.ready` and `VTLiveMaps.ready`, then broadcasts `vt-tools:roster` and `vt-tools:reset-all`. |

### 16.2 Page state machine

```
pageState = {
  mode:          'auto' | 'manual',
  ignoreLive:    bool,                    // master kill switch
  lobbyLocked:   bool,                    // mirrored from VTLiveSession
  liveRoster:    ResolvedPlayer[],        // filled by VTLiveSession
  manualRoster:  ResolvedPlayer[],        // filled by the player picker or ?from=
  activeRoster:  ResolvedPlayer[],        // mode === 'auto' ? liveRoster : manualRoster
  lastSessionId: string | null,
  hostName:      string | null,
  matchSeed:     object | null,           // set by ?from=
  components: {
    wheel:    { lastWinner, removedSteam64s: Set, isSpinning, method },
    coin:     { lastResult, mode },
    mapRoll:  { lastResults: [r1, r2, r3], poolFilter, isRolling },
    balonce:  { commanderSetup: {team1, team2}, manualSwaps: Set, partition, mode, format },
  },
}
```

`setIgnoreLive()` and `setMode()` in `main.js` enforce the cross-toggle rules:

| Trigger | Effect |
|---|---|
| `ignoreLive` on | Polling stops. `mode` is forced to `manual`, the Auto radio is disabled with a tooltip, and `lobbyLocked` is cleared. |
| `ignoreLive` off | Polling resumes and the Auto radio is enabled again. Mode stays Manual until the user switches back. |
| Mode Auto → Manual | Copies `liveRoster` into `manualRoster`, clears `matchSeed`, and unlocks if locked. |
| Mode Manual → Auto | Opens `#vt-tools-discard-modal` when `manualRoster` is not empty. On confirm, clears `manualRoster` and `matchSeed` and returns to the polled roster. |
| `?from=` seed | `setManualRoster()` switches to Manual with the match's lobby, without copying the live roster, and unlocks if locked. |
| `lobbyLocked` on | Polling continues. The surfaced session and roster freeze (a "Frozen at" banner shows the time), and join/leave toasts stop. |
| `lobbyLocked` off | The latest polled state applies at once and the toast baseline resets. |
| `Reset all` confirmed | §16.9. |

### 16.3 Beforeunload (dirty) flag

`VTToolsMain.isDirty()` guards `beforeunload`. It returns `true` when any of these holds:

- `mode === 'manual'` and `manualRoster.length > 0`
- `wheel.lastWinner` is set (the wheel has been spun)
- `wheel.removedSteam64s.size > 0` (a player was removed)
- `coin.lastResult` is set (the coin has been flipped)
- `mapRoll.lastResults.some(r => r !== null)` (a reel has landed)
- `balonce.partition` is set or `balonce.manualSwaps.size > 0`
- `balonce.mode === 'manual'` (any commander edit, swap or Suggest)

### 16.4 Identity resolution

`VTToolsResolver.resolve(steam64, lobbyNick)` returns a `ResolvedPlayer`:

```js
{
  steam64,                // string, or null for a custom entry
  displayName,            // first hit of the chain below
  lobbyNick,              // null when it matches displayName (case-insensitive)
  slug,                   // VSR slug or null
  steamProfileUrl,        // https://steamcommunity.com/profiles/<steam64>/ or null
  vtstatsUrl,             // ../player/<slug>/ or ../player/index.html?p=<steam64>
  vtsr,                   // VSR-T, 1500 when unrated or custom
  thugElo, winsElo,       // numbers or null
  vtsrC,                  // VSR-C, null when unrated
  vtsrCEffective,         // vtsrC, or the commander anchor when unrated (what the meter uses)
  vtsrCGames, vtsrCProvisional, vtsrCUnrated, vtsrCRecord,
  vtsr2v2c, vtsr2v2tWl, vtsr2v2tPerf,  // plus *Effective / *Games / *Provisional; null unless the 2v2 file loaded
  matchesPlayed, matchesAsCmdr, matchesAsThug,
  cmdrShare,              // matchesAsCmdr / matchesPlayed
  tier,                   // VSR-T tier 0..5 (0 is the top), null while provisional or unrated
  band,                   // the pipeline's sticky VSR-T band, or null
  cmdrHint,               // 'strong' | 'curious' | 'rare' | null
  isProvisional, isUnknown, isCustom,
}
```

`displayName` takes the first hit of `player_slugs.json` name → `elo_current.ratings[].name` → `steamid_to_name.txt` → lobby nickname → `"Unknown player"`. An alias source Steam64 (`steam64_aliases` in `elo_current.json`, or `alias_of` in `player_slugs.json`) shows the live lobby nick first and takes its ratings, slug and VSR link from the alias target. Its Steam link stays on the live account.

Anchoring, used by the Balonce math and the roster chips:

- **Unrated** (no `elo_current.ratings[]` entry): VSR-T 1500 (`PROVISIONAL_ANCHOR_VTSR`) and `isProvisional` true. `isUnknown` is true only when no source at all knows the Steam64.
- **Rated but provisional** (`matches_provisional` true): the real VSR-T, with `isProvisional` true.
- **Custom** (`resolveCustom(name)`, no Steam64): VSR-T 1500, VSR-C at the commander anchor, `isCustom` and `isProvisional` true. The manual picker no longer creates custom entries. The API stays for older state.

Roster rows show the VSR-T band chip (never the number) and a `provisional` or `custom` chip.

### 16.5 Topnav scope

Only the match dashboard (`matches/index.html`) carries the `#vt-active-game` widget (LIVE pill, Join button, GameWatch button), whose `#gamewatch-modal` frames `gw/index.html?embed=1`. Full live-session work (roster, lock, ignore) happens on `/tools/`.

- `js/active-game-indicator.js` loads only on the dashboard, and `init()` returns early without `#vt-active-game`. It polls every 60 s (60 s floor while hidden, 120 s error cap), keeps known-host lobbies, renders the LIVE pill and sets `data-vt-tools-live="0|1"` on every `[data-vt-tools-link]`.
- At `1`, rules in `css/vtstats-theme.css` pulse the Tools button (`.vt-nav-icon-btn--tools`, icon `bi-controller`) and tint the Live Lobby menu row (`[data-vt-tools-item]`).
- Game Watch (`js/gw/poller.js`) polls every 60 s, or 15 s while an of-interest INGAME / PREGAME lobby is live and the tab is visible (60 s hidden floor, 120 s error cap). `/gw/` does not load the indicator.
- The Tools live session uses the same 60 s / 15 s / 60 s hidden / 120 s error cadence. Ignore live stops it entirely.

### 16.6 Balonce Meter (win-probability gauge)

Team Balonce scores a layout with the shared Balonce Meter in `js/balonce-meter.js`. The formula, the band table and the reason commander VSR-T is shown but not scored are in [§13.14](#1314-balonce-meter). The gauge markup (`VTBalonce.meterHtml()`) and its `.vt-balonce-*` styles are shared with the dashboard's Outcome card, so the two cannot drift.

The chevron sits at `P(Team 1 wins) × 100%`, so right of centre favours Team 1 and the centre tick is a coin flip. Until both commanders are set, both count as the anchor and only the thug term moves the needle. Around the gauge the Tools card adds:

- **Headline**: `Team N favored X%`, or `Dead even`. The band label (Good game, Slight edge, PLAYEDathon, PLAYEDalocalypse) appears only inside the gauge.
- **Main reason**: the `VTBalonce.mainReasonHtml()` line, with the corpus record for that reason class from `validation_summary.json` in its tooltip.
- **Readout chips**: `Cmdr gap` in VSR-C points, and `Thugs: Team N +X%`, the thug term alone as win chance (seat-adjusted under §16.7's rule).
- **New model line**: the joint model's `New model (in testing)` preview when both commanders are set, under the same rules as elsewhere (§13.17).
- **Footer**: a confidence chip, the `NvM` chip for uneven columns, the model claim with the validator's accuracy for this formula (from `validation_summary.json`, left out when the file is missing), a `Ratings as of <computed_at>` stamp from `elo_current.json`, and a How it works link to `elo/index.html?tab=how`. The confidence chip counts causes (an unrated or provisional commander, any unrated, provisional or custom thug, commanders not both set): none is High, one or two Medium, three or more Low.

The disadvantaged column gets a `Disadvantaged` badge once the favourite reaches `VTBalonce.DISADVANTAGE_PROB` (0.60). The value is read from the module, so Tools and the dashboard always agree.

**2v2 format.** The `Team | 2v2` pills (`#vt-tools-balonce-format`) stay `d-none` while `SMALL_FORMAT_RATINGS_VISIBLE` in `js/vtsr-display.js` is false. The resolver then skips `elo_2v2_current.json`, the "Use 2v2" hint is never offered, and Team is the only format. With the switch on, 2v2 mode feeds VSR-2v2C and VSR-2v2T win/loss into the same formula, needs exactly four playing players (spectators are ignored by right-click), ignores hidden lobby members on its own, and turns the empty-seat rule off.

History: the gauge replaced a raw ΔΣVSR meter that ignored who commands (a measured lobby at ΔΣVSR −72 with a 168-point commander gap read green, and the model called it `PLAYEDathon` at 69%). The `MAX_PLAYED_METER_DELTA` / `CMDR_BAND_*` constants are gone, and the ΔΣVSR readout left with the move to VSR-T bands (§13.8).

### 16.7 Partition algorithm (even-first, empty-seat aware)

**Suggest** (`#vt-tools-balonce-auto-suggest`, `autoSuggestBoth()`) picks both commanders and the thug split whose predicted win chance is closest to 50%. It always switches the card to Manual. The button says Suggest, not "Auto balance", so players read the result as one fair layout rather than a verdict.

- `findBestBalance(roster)` tries every ordered commander pair among the playing players (ignored players are out, hidden and unsplit ones stay in). For each pair, `findBestPartition(thugs, cmdr1, cmdr2)` enumerates all `2^M` thug subsets.
- A split is valid when each side holds 1 to `TEAM_SLOT_CAP` (5) players, commander included, and the sizes differ by at most `MAX_TEAM_SIZE_GAP` (1). An even lobby splits evenly (6 → 3v3, 10 → 5v5) and an odd one differs by exactly one (7 → 4v3). Never 4v2. Manual drags are not bound by the size rule.
- The objective is `|P − 0.5|`, then the rating-sum gap `|ΣVSR team 1 − ΣVSR team 2|`, then the number of players moved off their current column (`movesFromCurrent()`). The commander gap is a fixed term inside P, so a weaker commander gets stronger thugs.
- More than 10 playing players cannot fit, and Suggest leaves the layout alone. Ten players is the worst case (90 commander pairs × 256 thug masks) and runs instantly.
- Given fewer than two commanders, `findBestPartition` minimizes the rating-sum gap alone. Suggest always passes two, so the page never takes that branch today.
- After a Suggest the card shows a "Suggested balance, not a verdict" note (`renderSuggestNote()`, flag `suggestionActive`) with a How Suggest works button (`#vt-tools-balonce-suggest-modal`). Any edit to the layout, or a player joining or leaving, clears it. A poll that returns the same people keeps it.

**Empty-seat rule.** The validated handicap compares thug means, so a 4v3 with equal means reads as fair. On Tools only, `padShortSide()` pads the short side's thug list with one phantom thug per missing body at the VSR-T floor (`elo_current.rating_floor`, 1000, through the resolver's `getEloMeta()`) before taking the mean. Headcount is bodies with the commander included, so the rule behaves the same with 0, 1 or 2 commanders set. It runs in `balanceState()` for the live meter, so a hand-dragged 4v3 is priced too, and inside Suggest, which then gives the short side stronger thugs. At equal commanders, a 4v3 with thugs near 1550 gives the short side a mean of (3 × 1550 + 1000) / 4 = 1412, about 69% for the full side.

It is a house rule, not the pipeline formula. Only `SEAT_RULE_UNEVEN_GAMES_SEEN` (8) rated games were uneven when it shipped, and the F9 ledger is even-only, so nothing can be fitted. The `NvM` chip reads "empty seat scored as a floor-rated thug" with an unvalidated-rule tooltip, the footer flags the accuracy figure as even-team, and the dashboard Outcome card never applies it, because it must reproduce the pipeline's stored `expected`. Promotion needs a `critique/decisions/` memo and a `validate_elo.py` ablation over the seat value once at least 30 uneven determined duels exist.

History: Suggest first minimized the rating-sum gap with the commanders fixed. The `|P − 0.5|` objective replaced it so a commander gap gets compensated. On a measured lobby (mort at VSR-C 1468 against VTrider at 1616) it stacked Team 1's thugs and landed at 52%.

### 16.8 Commander picks

Nothing fills a commander slot on its own. In **Live** mode (header chip) the card mirrors the live lobby: commanders come from the lobby's `isCommander` flags and columns from each player's team slot. Setting a commander (dropdown, right-click menu or a commander-row drag), dragging a player across, swapping commanders (`#vt-tools-balonce-swap-cmdrs`) or Suggest switches the card to **Manual**, and roster updates stop re-syncing commanders. A Manual page roster keeps the card in Manual.

The reset icon (`#vt-tools-balonce-reset`) calls `snapToLive()` to return to the live layout. When the page came from `?from=` and the lobby has no live teams, it restores the seeded match layout instead.

Right-click on a row opens a menu: set or clear commander, ignore or restore, player profile, Steam profile. Ignore is session-only and does not leave Live. The player moves to a strip under the columns and out of the math. The ignore set clears on snap-to-live, Reset all, Manual → Auto, a new lobby session, the player leaving, or a refresh.

The banner above the columns follows the commander count:

- **0 set** (orange): the prediction uses thug ratings only, and Suggest picks both commanders.
- **1 set** (yellow): VSR-C stays out of the prediction until both are set.
- **2 set**: a `Cmdr ΔVTSR-C` chip with the gap and the stronger commander, plus a chip for any commander with no rating or a provisional one.

Any provisional player adds a reduced-confidence note. The resolver still computes `cmdrHint` (`strong` / `curious` / `rare`), but no row badge renders it.

History: unset commanders used to be auto-suggested by `candidacy = vtsr_zscore + 1.5 * cmdr_experience_zscore` (roster-local z-scores, ties to `matches_as_commander`), and rows carried `Strong cmdr` / `Cmdr-curious` / `Rare cmdr` badges. Suggest's search over every commander pair replaced both.

### 16.9 Reset all + dirty flag

The topnav `Reset` button opens `#vt-tools-reset-modal`, which lists what will be cleared. On confirm, `resetAll()`:

- sets `mode` to `'auto'` and `ignoreLive` / `lobbyLocked` to false, and re-enables the Auto radio
- empties `manualRoster`, clears `matchSeed` and strips `from` / `ratings` from the URL
- resets the wheel, the coin, the map roll (`poolFilter` back to `'7'`) and Balonce (empty `commanderSetup`, cleared `manualSwaps`, `partition` null, `mode: 'live'`, `format: 'team'`)
- clears the drand session log (the health pill stays, since it reflects the network, not the user)
- calls `VTLiveSession.refreshNow()`

Then it dispatches `vt-tools:reset-all` so each module resets its own UI. The dirty flag (§16.3) reads false afterwards.

### 16.10 Disabled pill convention

Never add "Coming soon" chips, labels or tooltip teasers to a disabled pill. The disabled state alone says the option is not available yet. Today that covers Plinko on the ShitWheel and Bo5 (best 3 of 5) on Coinflip, and it applies to any future disabled pill. Sniper started out disabled and is now live.

### 16.11 Page grid

Above 1280px, `.vt-tools-grid` places two independent column stacks side by side (`grid-template-columns: 1fr 1fr`):

- Left: Lobby (live session and roster in one card) and Team Balonce.
- Right: Drand Verification (collapsed by default) and the Randomizer card with its ShitWheel / Coinflip / Map Picker pills.

Cards size to their content and the page scrolls. Below 1280px it is one column. `--vt-tools-grid-breakpoint` in `:root` records 1280px, but the `@media` rule hardcodes the value, because a custom property cannot drive a media query.

History: the page launched as six viewport-fit cards (Live Session, Active Roster, Team Balonce, Player Wheel, Coinflip, Random Map), each capped at a third of the viewport through `--vt-tools-chrome-offset`. Live Session and Active Roster merged into Lobby, and the three randomizers moved into one tabbed card beside the drand panel.

### 16.12 Picker filter contract

The Tools page ignores the match picker, like the VSR-T ladder and the player and map pages. Roster, Balonce, wheel slices and map pools come from live data and manual curation, not from a corpus aggregate.

### 16.13 Discord Time (`time/`)

Discord Time turns a date and time into Discord timestamp codes. It is a static page in the Tools dropdown. The browser's own date and time fields set the instant, so a US, Canadian, German or Australian visitor gets that system's date order and clock. The page shows one `<t:UNIX:F>` code to copy and three quieter ones (`t` short time, `D` long date, `R` relative). A world-clock bar under the result shows the same instant in Los Angeles · Vancouver, Chicago, New York · Toronto, Berlin (`de-DE`, 24-hour) and Sydney (`en-AU`, day/month). `?t=<unix>` reopens an instant. Not in the pipeline cache key, picker-unaware.

The Tools dropdown button keeps `data-vt-tools-link` and `vt-nav-icon-btn--tools`. The dashboard poller still pulses that button when a known-host lobby is live, and the Live Lobby menu row tints with it. The Discord Time row does not.

### 16.13.1 How-to guides (`beta/`, `ports/`)

Two static how-to pages in the Tools dropdown, built on the same shell as the Record page:

- **Beta Versions** (`beta/`) walks a player onto Steam's `devtest` or `communitypatch` beta branch. It offers two private codes, both XOR-hidden the same way.
- **Port Forwarding** (`ports/`) walks a host through a static IP and a UDP `17770` forward so the lobby reports Full Cone NAT.

Screenshots live beside each page in `beta/img/` and `ports/img/`. Shared assets:

- `css/guides.css`: step lists, and one fixed-height `.vt-guide-shot-frame` per screenshot (220px, 170px below `md`), fitted and never upscaled, so the frames line up.
- `js/guides.js`: any `[data-vt-lightbox]` frame opens its image in the page's `#vt-guide-lightbox` `modal-xl`, at up to 2x natural width. Any `[data-vt-copy-enc]` button copies a hex string XOR'd with a short key and decodes it only on click, so the beta code never sits in the page source as plain text. That stops scrapers and is not security. A successful copy plays a scramble-then-lock reveal in the `[data-vt-copy-mask]` chip (skipped under reduced motion). Only when every copy path fails does the `[data-vt-copy-fallback]` row show the code selected in a readonly input. `?copyfail=1` forces that path for testing.

Not in the pipeline cache key, picker-unaware.

### 16.13.2 Discord invite (`discord/`)

Static landing page for the BZ2 Vet Strats server ("Chatzone II's Legacy"). It loads with its own title, description and Open Graph image (`data/og/player-card.png`), and nothing redirects. **Join Discord** is a same-tab link to `https://discord.gg/Zmq8N2x8WQ`, which opens `#matchmaking`. Not in the pipeline cache key, picker-unaware.

### 16.13.3 Join page (`join/`)

WatchBot's Join Game button links to `join/?args=<hex>`, because Discord buttons only take http(s) links and steam:// is not one of them. `<hex>` is the connect string that `BZ2API.buildSteamJoinUrl()` hex-encodes (`N,<name length>,<name>,<mods length>,<mods>,<NAT>,0,`), so the page never looks the lobby up. [`js/join.js`](js/join.js) accepts only even-length hex up to 1,000 characters that decodes to that shape, shows the lobby name and mods, and opens `BZ2API.STEAM_JOIN_BASE + <hex>` 300 ms after load. Phones skip that launch and get a note instead, and the retry hint above **Open in Steam** is hidden. **Open in Steam** repeats the link, because Chrome will not launch Steam a second time without a click, and a copy box holds the command to paste into a browser. Steam then asks to launch the game with `-connect-mp <hex>`. The "See what Steam's prompt looks like" link opens a screenshot of that dialog (`join/img/steam-launch-prompt.png`) in a Bootstrap modal, with a caption that says the long code is this game's join string. Anything else shows "This join link is incomplete" with a link to `gw/`. Both states end with Tools, Game Watch and VSR Home buttons under the card.

The page is `noindex`, has no nav item and sets `data-vt-who-prompt="off"`. The bz2-watchbot webhook bot and the Discord WatchBot both link here.

### 16.14 Topnav canon

Every shell and both pre-gen templates (`PLAYER_TEMPLATE_VERSION` 38, `MAP_TEMPLATE_VERSION` 28) carry the same destination cluster, in this order:

1. **Upload** (`bi-cloud-arrow-up`): a filled `.vt-nav-icon-btn--primary` link to the session upload portal `https://upload.vsr.bz/`, same tab. It comes first everywhere, ahead of the ODF Browser's View ODF Guide button too. From 768 to 1199 px it shows only its icon and the menu gap drops from 8 to 4 px. The ODF Browser hides its count pill and its Guide / Compare labels up to 1399 px.
2. **Matches ▾**: Browse matches, Most recent.
3. **ODF ▾**: ODF Browser, Build Trees, ODF Guide, Weapons.
4. **Models ▾**: Game Models, LEGO, Game Explorer.
5. **Maps**.
6. **Players ▾** (`bi-people`): Players, ELO, Meta, Wrapped (`bi-gift`, `wrapped/`, which forwards to the newest year; §20). The Players, ELO and Meta pages mark the toggle `active`. Wrapped has its own look and carries no topnav. The critique at `elo/analysis/` has no nav item.
7. **Tools ▾** (`bi-controller`), one flat list with no divider: Live Lobby (the `tools/` page, carrying `data-vt-tools-item`), Game Watch (`bi-broadcast-pin`, `gw/`, a plain link), Discord Time, YouTube (`bi-youtube`, `youtube/`), Discord Invite (`bi-discord`, `discord/`), Record Stats (the `record/` how-to), Beta Versions (`bi-steam`, `beta/`) and Port Forwarding (`bi-router`, `ports/`). Every page in this menu marks the Tools toggle `aria-current`. The dashboard's `#vt-active-game` LIVE pill and GameWatch button are separate and stay dashboard-only.
8. The palette icon.
9. The Settings gear: About, the page's own controls, Custom cursor, all left-aligned.

**The Wrapped button** (`.vt-wrapped-slot` > `a.vt-wrapped-btn`, styles under "WRAPPED NAV BUTTON" in `css/vtstats-theme.css`) is not part of that cluster. It sits on the brand side of the bar, after the brand, the identity pill and any page controls and before the burger, so a phone shows it without opening the menu. It links to `wrapped/` and is drawn in Wrapped's look, not the theme's: the year in bone stencil with the three faction inks out of register, the word black on teal with a cut corner, in Big Shoulders Stencil (the one Wrapped font the shell loads). Its colours are fixed inks, the same in every theme and mode. The slot takes the room the bar has left and is a size container: the button shows "2026 WRAPPED" where that fits, "WRAPPED" alone in a tighter bar, and nothing when there is no room (from 768 px to about 990 px on most pages, wider on the pages with their own nav controls); Players > Wrapped is always in the menu. An empty slot leaves the bar as it was, because its negative margin cancels the bar's `gap-2`. Under 576 px the identity pill drops to its icon while the button is in the bar. The ODF Guide and the axis sandbox, which have their own cut-down bars, do not carry it. The year is written in the markup: a new year means changing the two "2026" strings in every shell and both templates and bumping the template versions (§20.6).

**About** opens the shared `#about-modal` (source repositories, then **Docs** last). `js/cursor-settings.js` injects it on any page that lacks one, so Docs is reachable from every shell.

Topnav dropdown menus are solid `--kb-bg-card` with no blur (`.navbar .dropdown-menu`). Below `md` the navbar itself goes solid while its collapse is open, since the menus render inline there. On phones Upload is the first row of the collapsed menu. The ODF Guide shell carries a slimmer cluster (Upload, Matches ▾, ODF ▾, Models ▾) so its search field has room.

### History

- The Lobby Tools rollout deleted the old LIVE pill widget (session picker, Join via Steam, GameWatch chip, click-through modal) from every non-dashboard shell. Pre-gen templates dropped `js/active-game-indicator.js` at `PLAYER_TEMPLATE_VERSION` 11 → 12 and `MAP_TEMPLATE_VERSION` 6 → 7.
- The coinflip and the wheel drew their winners with `Math.random()` until the drand layer shipped. The Map Picker still does, by choice.
- Players ▾ was the ELO ▾ dropdown, renamed when the Players hub became the player landing.
- Record Stats was a standalone primary-tinted `#record-stats-btn` before it moved into the Tools menu.

---

## 17. Models Browser (`models/`)

`/models/` is a standalone three.js viewer for the BZCC 3D model corpus, 718 units, buildings and projectiles in the current index. The directory is a grid of committed thumbnails, and `?model=<stem>` opens one model in the viewer.

### 17.1 Files

- `models/index.html`: the shell, with an importmap that maps `three` to `../vendor/three/`.
- `js/models.js`: the directory, the `?model=<stem>` router, the settings panes, the Loadout overlay and the `vt.obj.*` `localStorage` preferences. Assets load from `../data/models/`.
- `js/models-viewer.js`: the `ObjectViewer` class and `LIGHT_PRESETS`. Its module constants are the tunables, grouped by prefix: `ULTRA_*`, `SHIPLIGHT_*`, `COLLISION_*`, `PATHING_*`, `SPIN_*`, `ART_*`, `RECOIL_*`, `HP_MARKER_*`, `SNIPE_*`, `DRIVE_*`, `CHASE_*`, `FLIGHT_*`, plus `TREAD_SCROLL_RATE`, `HOVER_LIFT_SCALE` and `NORMAL_FLIP_G`.
- `js/model-print.js`: 3MF and STL writers for the 3D Print pane.
- `css/models.css`: `--kb-*` tokens. Under 640 px the control bar scrolls sideways, the settings dock becomes a full-width top sheet with one pane open, and the canvas keeps `touch-action: none`.
- three.js r170 in `vendor/three/`: `three.module.js`, `OrbitControls`, `GLTFLoader`, `DDSLoader`, `BufferGeometryUtils`, `SimplexNoise`, and the postprocessing passes Ultra uses.

### 17.2 Assets + pipeline

The converter in `scripts/object-render/` (`convert_msh.py` orchestrator, `msh_parser.py`, `glb_writer.py`, `dds_decode.py`, `msh_thumbnail.py`) decodes the game's baked `.msh` and `.dds` files into `data/models/`. `process_stats.py` never runs it. Run `python scripts/object-render/convert_msh.py`. `--no-render` reuses the existing thumbnails and shots, `--force` reprocesses cached models, and `--cockpits` bakes the Weapons Lab cockpit meshes ([docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md#cockpits-datamodelscockpits-datamodelsindexjson)).

- `geometry/<stem>.glb`: geometry and UVs, materials named by their lowercased diffuse stem, no embedded textures. Multi-node models keep their node hierarchy, so turret, recoil and tread parts stay movable.
- `textures/perf/` (PNG, longest side 512, `PERF_MAX_DIM`) and `textures/hq/` (the native BC-compressed `.dds`).
- `textures/{teamcolor,emissive,normal,specular,specular_true}/`: maps from the game's `_c` team mask, `_e` glow, BC5 `_n` normal (`NORMAL_MAX_DIM` 1024) and `_s` spec/gloss map (`SPECULAR_MAX_DIM` 512). `specular/` converts RGB luminance (the default, glossier look). `specular_true/` converts the alpha gloss channel the game reads. `SPEC_ROUGHNESS_K` and `SPEC_ROUGHNESS_MIN` tune both.
- `textures/mods/<pack_id>/`: the same maps from three Steam Workshop re-texture packs in `MOD_TEXTURE_PACKS`: Scion Stock-Enhanced Textures (`1554202061`), ISDF Stock-Enhanced Textures (`1581901346`) and ISDF Redux Re-Texture (`3365986032`). The Textures pane credits each author with a link to the pack's Workshop page.
- `thumbnails/<stem>.png` and `shots/<stem>/<angle>.png` (six views plus `hero`).
- `index.json`: `schema_version` (21), the two format versions, per-feature `*_count` totals, `texture_packs`, `texture_report`, `models[]` and `odf_index`. Model entries carry texture lists and ODF-derived blocks (`parts`, `drive`, `loadouts`, `lights`, `motion`, `snipe`, `collisionRadiiByOdf`, `terrainPatch`).

`ANIM_FORMAT_VERSION` (5) and `TEXTURE_FORMAT_VERSION` (5) in `convert_msh.py` force a regen when they differ from the previous `index.json` (a texture bump leaves fresh GLBs alone). Emits skip existing files, so a changed texture conversion needs its old output deleted first (for spec maps, `textures/specular*/` and `textures/mods/*/specular*/`). `_cached_entry()` refreshes the ODF-derived blocks on cached models, so a `--no-render` run rewrites `index.json` without touching GLBs or textures.

`terrainPatch` is the hidden `terrain__h` surface on a 2 m grid (`TERRAIN_PATCH_STEP`) in engine-local metres. `scripts/extract_props.py` and the 3D replay read it for tunnel cuts and for seating a deployed building (`_map-analysis/render/README.md`). The viewer does not.

Reverse-engineering notes are in `_object-render/spike/FORMAT.md`, beside the diagnostic scripts.

History: index `schema_version` 22 orders aim joints by `turretName` number (the first yaws, the rest pitch) and adds `parts.aim` / `parts.aimByOdf` (`convert_msh.py --refresh-parts` re-derives only those from the published GLBs). Schema 21 added `terrainPatch`. Schema 20 added `motion` (`recoilDist`, `rollSteer`, `omegaTurret`, `alphaTurret`) from the ODF.

### 17.3 Viewer features

`ObjectViewer` loads one GLB, assigns textures by material name at runtime, and lights it with a sun fixed in world space (not to the camera).

- **Orbit and spin.** Full 360 `OrbitControls`. Auto-rotate orbits the camera. Free spin locks the camera and lets a drag fling the model with momentum and friction (`SPIN_*`). The two clear each other.
- **Textures.** Performance or HQ per object, HQ unless `vt.obj.quality` is `perf`. A missing `.dds` falls back to the PNG, and a Workshop set falls back to stock per stem.
- **Lighting.** `PCFSoftShadowMap` shadows on an invisible `ShadowMaterial` ground, hemisphere and ambient fill, Noon / Sunset / Overcast presets (`LIGHT_PRESETS`), sliders kept in `vt.obj.light.*`. True lighting switches to `specular_true/`. Ship lights come from the ODF light hardpoints.
- **Ultra rendering** (`vt.obj.ultra`). TAA, GTAO, bloom, `OutputPass` (sRGB) and SMAA, with a 4096 shadow map and a pixel ratio up to 3. TAA accumulates 32 samples only while the scene is still (`_isSceneStill()`). It changes quality only: no tone mapping, no environment lighting. Wireframe bypasses it.
- **Parts and drive.** Turret aim on ODF-declared joints only (an undeclared `turret_y` stays fixed, as in game), in engine order and inside the selected variant's ODF limits (the sliders take that range), Fire recoil, tread scroll, morph Deploy, WASD drive with a chase camera, and Fly for craft with a flight altitude. Drive is hidden on touch-only devices.
- **Loadout, 3D Print, HQ Capture.** The Loadout overlay lists hardpoint slots per ODF variant and links each weapon to the ODF browser. The 3D Print pane gives the in-game size and 3MF or STL downloads. HQ Capture renders the seven `CANONICAL_ANGLES` at supersampled HQ with a fixed sun.

The Scene pane's two collision overlays are off by default, hidden during HQ Capture, and show unrelated quantities:

- **Collision bounds** (`vt.obj.collision`): the engine's collision sphere. Each `.msh` block header stores `Sphere { radius, matrix, width, height, breadth }`, a box around the visible geometry (`__h` and `__c` nodes excluded) whose half diagonal is `radius`, the shipped manifest `radius`. The ODF does not set it (BlackDragon, community discussion, 2026-09-23). The viewer builds the same box and sphere from the displayed GLB under the spin pivot, which matches the header on 615 of 638 parseable models. The rest are multi-node GLBs that apply the header `scale` (`mogarg01c` at 2.0x) or models shown in a different pose (animated buildings such as `ebrecy00`, signs, powerups), and their tooltip names the header value. **Never draw the shipped `radius` around the GLB box.**
- **AI pathing radius** (`vt.obj.pathing`): ODF `GameObjectClass.collisionRadius`, a flat floor circle the AI uses for avoidance and path planning (default `Bounding Sphere * 0.75f`). It is often far smaller than the hull (`ibrecy.odf` declares 4 m on a 64 m footprint), so never size a 3D sphere from it. The circle follows the Loadout variant, draws nothing for a declared `0` and hides in drive mode. A building's circle usually lies under its floor, so a faint copy draws through the model.

Both groups carry `userData.vtOverlay` so the Ultra GTAO prepass skips them (the translucent sphere had replaced the hull's ambient occlusion), and the setters call `_restartStill()` so a converged TAA frame picks up the change.

Engine shading follows the game's compiled `dx11_default_psh` shader. Team colour is `mix(diffuse, teamColor.rgb * mask.rgb, mask.a * mix)` with no gain. Normal maps flip green (shader flag `n`, `NORMAL_FLIP_G`). A ship light's decay follows the dominant term of its LightClass attenuation triple (quadratic gives decay 2). `convert_msh.py` bakes true-lighting roughness from `2^(gloss·specularPower)` and multiplies emissive by its alpha (`emissive.rgb * emissive.a`). Existing files change only on a forced texture re-emit.

### 17.4 Picker filter contract

Not picker-aware: corpus-wide, not in the pipeline cache key, no `getFilteredData` path. A missing `index.json` shows a "Could not load" message. The Models ▾ menu (`bi-box`: Game Models, LEGO, Game Explorer) sits right after ODF ▾ on every shell and both pre-generated templates.

---

## 18. LEGO Models Browser (`lego/`)

`/lego/` shows community modeler **Darkvale's** Battlezone-inspired LEGO builds in 3D. `scripts/build_lego.py` turns his BrickLink Studio `.io` files into self-contained LDraw files that three.js `LDrawLoader` renders. The layout follows `/models` without its BZCC machinery (textures, team colours, loadouts, drive, collision, animation). Files: [lego/index.html](lego/index.html), [js/lego.js](js/lego.js), [js/lego-viewer.js](js/lego-viewer.js), [css/lego.css](css/lego.css), plus the Studio renders gallery `lego/studio/` (`js/lego-studio.js`).

### 18.1 Build pipeline (`scripts/build_lego.py`)

`python scripts/build_lego.py` is the only step to add a model (drop its `.io` in `data/lego/`) or a render (drop PNGs in `data/lego/<slug>/renders/`). It is standalone, like `scripts/object-render/`. For each `data/lego/*.io` (a Stud.io ZIP) it:

1. Extracts `model.ldr` (official LDraw part numbers), `thumbnail.png` and `.info`. Never `model2.ldr`, which uses Stud.io's internal numbering.
2. Fetches the whole part, sub-part and primitive closure from the LDraw library (official `parts`, official `p`, unofficial `parts`, unofficial `p`), throttled with retries and cached in the gitignored `_lego_cache/parts/`.
3. Flattens every path reference to a bare name (`s/3070bs01.dat` → `s__3070bs01.dat`, `48/4-4cyli.dat` → `48__4-4cyli.dat`) in the `0 FILE` names and every type-1 reference, and inlines the closure, so the `.ldr` needs no runtime fetch. This is load-bearing: `LDrawLoader` resolves inlined sub-files only by bare name and silently drops a subfolder-prefixed reference, so a part whose geometry lives in an `s\` sub-part would render nothing.
4. Leaves a file that already has its own `0 FILE` header (Titan) unwrapped. A second wrapper would become an empty main model with 0 geometry.
5. Writes `data/lego/<slug>/model.ldr`, `thumbnail.png` (square-cropped when Pillow is installed) and a `renders/` folder, then refreshes `data/lego/index.json` and `data/lego/LDConfig.ldr`.

Builds are incremental. A model whose `source_hash` (sha256 of the `.io`) and `build_version` match, with `LEGO_BUILD_VERSION` at 2, is skipped if its output exists. `renders/` is rescanned every run. Flags: `--force`, `--model <slug>`, `--no-network`, `--prune`. Bump `LEGO_BUILD_VERSION` to force a full rebuild.

The run exits 1 when a part is missing from the LDraw library (a custom or flexible Stud.io element, listed as `missing=[...]`) rather than ship partial geometry, or when `odf-map.json` fails its check (§18.6). A triangle counter (type-3 = 1, type-4 quad = 2, memoized) stores `triangles`, which matches three.js's `geometry.index.count / 3`.

`data/lego/index.json`: `{build_version, generated, count, models:[{slug, name, faction, faction_code, version, parts, triangles, ldr, thumb, renders[], studio_version, source_file, source_hash, build_version}]}`, paths relative to `data/lego/`. The `.io` sources are committed, like `data/sessions/*.binpb.gz`.

### 18.2 Viewer (`js/lego-viewer.js`)

`LegoViewer` uses a `WebGLRenderer` (ACES filmic tone mapping, `PCFSoftShadowMap`, `preserveDrawingBuffer` for capture), `OrbitControls`, a sun `DirectionalLight` with hemisphere and ambient fill, and an invisible `ShadowMaterial` ground. The load path has three traps:

- `preloadMaterials('../data/lego/LDConfig.ldr')` runs once, then each model is `fetch(...).text()` plus `LDrawLoader.parse()`. **Not `load()`**: it calls `setMaterials([])`, wiping the palette, and every brick renders magenta.
- Conditional-line `LineSegments` arrive with a `null` material and crash `renderer.render`. A sanitize sweep hides them.
- LDraw is -Y up, so the group gets `rotation.x = π` before centring, seating and framing.

Toggles: auto-rotate, wireframe, edges, background, grid, and sun on/off with intensity, azimuth and elevation. **HQ (Ultra)** runs the `/models` `EffectComposer` chain (TAA with idle accumulation gated by `_isSceneStill()`, GTAO, `UnrealBloomPass`, `OutputPass`, SMAA) with subtler bloom, since bricks have no emissives, plus a 4096 shadow map and a pixel ratio up to 3. `_ultraActive()` is false under wireframe. `capture()` renders five angles at supersampled resolution and returns PNG data URLs for download.

### 18.3 Directory + three view modes (`js/lego.js`)

Without `?model=`, the page is a thumbnail grid with search, faction chips, a Has renders chip and sort by name, faction or part count (URL `q`, `faction`, `sort`, `renders=1`). `?model=<slug>` opens the viewer with a three-way **View** control:

- **Standard**: interactive, Ultra off.
- **HQ**: Ultra on, plus Capture HQ. The default, and it writes no `view` param.
- **Photos**: pauses and hides the viewer and shows the model's `renders/*.png`. Disabled for a model with no renders.

`lego/studio/` lists every render: those attached in `data/lego/index.json` plus unmatched shots in `data/lego/studio.json` (files under `data/lego/unmatched/`).

### 18.4 Credit + attribution

Darkvale is credited as sole modeler on the directory hero (`Designed & built by Darkvale`), each card (`by Darkvale`), the viewer's `Modeled by Darkvale` chip and the page footer, each linked to his Steam profile (`steamcommunity.com/profiles/76561198136459671`). The footer also carries the required LDraw Parts Library (CC BY 4.0) and BrickLink Studio attribution. `build_lego.py` rejects an `odf-map.json` whose `credit` does not name Darkvale with that profile.

### 18.5 Picker filter contract

Same as the Models page: not picker-aware, corpus-wide, not in the pipeline cache key, no `getFilteredData` path. LEGO is the second item in the Models ▾ menu (`bi-bricks`).

### 18.6 Replay ODF map

`data/lego/odf-map.json` (`schema_version: 1`, `credit`, `by_odf`) is the hand-maintained join from a stock ODF stem to one Studio `.io`: `source_file`, `unit_name`, `kind` (`unit`, `structure` or `powerup`) and `yaw_deg`. Slug and `model.ldr` come from `data/lego/index.json` at load time. `_vsr` and a trailing `vsr` (`apwrckvsr`) get no separate rows, because the replay strips them as it does for game meshes. `scripts/build_lego.py` fails the run when a mapped file is missing or unindexed, a file is mapped twice, the ODF is absent from `data/odf.min.json`, `unit_name` disagrees with it, or `kind` or `yaw_deg` is invalid. It does not invent links.

The 3D replay's Models menu stores `lego` in `vt.replay.textureSet`, beside Stock, Enhanced and Redux. A mapped ODF then draws the brick model (scaled to the stock mesh's horizontal extent, hull bottom on the ground, `yaw_deg` applied before the nose wrapper), and every other ODF keeps the stock mesh. Bricks are not team-tinted, and a morph deploy pose is not applied.

- **Gun Spire, Gun Tower**: mapped. The replay draws a turret-class structure only when its `BUILD` carried a non-zero `build_handle` (`PIPELINE_VERSION` 62).
- **Day Wrecker** (`apwrck.odf`): mapped, not drawn until the replay instantiates powerups.
- **Extractor** (`ibscav.odf`): drawn on proto v5 matches from `PoolPlanted` (`structures.instances` `kind: "extractor"`). Older matches have no base-pool row, because scavengers deploy without a constructor `BUILD`.
- **Extractor+** (`ibscup.odf`): a constructor build, drawn from its `BUILD` tick, which a v5 upgrade plant reuses.
- **Power**: maps to `ibpgen.odf`, because matches record the plant as `ibpgen_vsr`. `ibpgen01.odf`, the label in Darkvale's list, is the separate Power Generator.

The replay credits Darkvale on the LEGO row.

---

## 19. YouTube VOD Timestamp Sync

This maps dashboard match seconds onto YouTube video seconds, so the kill feed, build log, Storyline rail and 3D replay can open the exact VOD moment. An operator tool proposes each mapping and a human signs it off. Field shapes: [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) §16.

### 19.1 Store + posture

`data/external/match_videos.json` (`schema_version: 1`) is the store, and the only file the frontend reads. The inbox `data/external/match_video_queue.json` is operator-edited (match id → channel key → URL), and `scripts/process_match_videos.py` syncs new pairs into the store. Both are committed, human-editable external data written by standalone tools, like the F9 ledger files.

No pipeline interaction and no schema bumps. Forbidden consumers: `process_stats.py`, `elo.py`, `elo_commander.py`, `all-matches-aggregator.js` (gate `_investigation/check_match_videos.py`). Display-only, 404-safe, picker-unaware, rating-inert by construction. Credit every channel wherever a link renders.

Time base: `match_sec = (tick − tick_range[0]) / tick_rate`. A mapping is a list of rate-1.0 `{video_sec, match_sec, duration_sec}` segments. HUD clock skew is `MISSION_CLOCK_SKEW_SEC = 0.0` in `scripts/map_match_video.py`, measured on the Egypt × `2sLbGfx3rXQ` pair and already folded into stored segments.

### 19.2 Operator runbook: a new VOD appeared

Operator-only dependencies, never needed by the pipeline: `pip install yt-dlp opencv-python easyocr numpy`, plus `ffmpeg` on PATH (or `pip install imageio-ffmpeg`).

**Inbox (default).** Add the YouTube URL to `data/external/match_video_queue.json` under the match id (the dashboard's `?match=`), keyed by channel name. That key becomes `--pov` when it matches the roster. A string value is the URL. An object may add `offset` / `anchor` / `force_identity` / `notes` for a VOD that OCR cannot finish alone. Then:

```
python scripts/process_match_videos.py
python scripts/process_match_videos.py --dry-run
```

The batch skips `(match_id, video_id)` pairs already in `match_videos.json` and runs `map_match_video.py` for new ones (no `--yes`). Answer `y` at the QA prompt to sign off (`verified: true`). One bad row does not stop the queue, and a non-zero exit means at least one new row failed. `--force` reruns stored pairs. Removing a queue row does not delete a store entry. Then run `python _investigation/check_match_videos.py` and commit both JSON files.

**Channel scan (new uploads).** When a configured channel posts a VOD and the match id is unknown:

```
python scripts/process_extvids.py
python scripts/process_extvids.py --dry-run --limit 3
python scripts/process_extvids.py --channel F9bomber
python scripts/process_extvids.py --self-test
```

`scripts/process_extvids.py` lists the channels in `data/external/video_channels.json` (`{key, url, handle, parser, pov}`) except rows with `"scan": false`, which only give the inbox script a POV. It skips video ids already in the store and keeps a title only when that channel's parser recognizes it. For F9bomber (`parser: "f9"`):

- The title must contain ` vs ` and `VSR`. The commanders are the `A vs B` segment wherever it sits (a prefix such as `Adding a Ship Overlay!` is fine), and the map is the last `|` segment. The description date is `Recording date: M.D.YY` (US month/day, local play date).
- Commander spellings resolve through `data/external/f9_name_map.json` (`muerte` → mort, `blue banana` → blue, `x-triage` → Totokomo, `xpi` → Monkey), map titles through `data/external/f9_map_aliases.json`.
- A candidate match has both commanders as `team_leaders`, a matching map title (or alias), a UTC date on the recording date or the next day, and the `pov` player on the roster. Matches before `VOD_MATCH_FLOOR` (2026-05-11) are ignored, and a map-less title stops when more than `MAPLESS_SHORTLIST_CAP` (8) matches fit.

Candidates are confirmed on the last in-game HUD frame. The script seeks backward from the end in 15 s steps (`TAIL_STEP_SEC`) for up to 8 minutes (`TAIL_MAX_SEC`) until `Mission Time` OCRs. That clock must be within 30 s of `duration_sec`, and the frame must pass `identity_gate` (a full-width upper-band crop, because F9 pins the roster on the right). Exactly one survivor writes a mapping through `map_match_video.py --yes --force-identity`: no QA prompt and no second identity check. The notes record the clock and matched names. Anything else becomes a row in the gitignored `_investigation/output/extvids/report.json`, retried next run, with description metadata cached beside it. `--limit N` caps confirmed titles. `--recheck-close` re-tests ledger near-misses whose clock already agreed.

**Ledger-only games.** With an empty match shortlist, the scan tries the non-overlap duels in `data/external/f9_ledger.json` (same commanders and map, F9's date ±1 day, F9bomber on the roster). A hit needs the last HUD clock within 30 s of the sheet's `duration_sec` and at least half of the ledger's commanders and thugs (minimum 3) read on the scoreboard under any known alias. It writes `data/external/f9_video_links.json`, keyed by ledger row: video id, URL, clock, duration delta and matched names. No segments and no `match_videos.json` row: a ledger-only game has no tick stream, so no kill-feed `&t=` link. Overlap rows stay on the telemetry path.

**Add a channel.** Append a row to `video_channels.json` and add a parser to `PARSERS` in `scripts/process_extvids.py`. It receives `(title, description)` and returns `{commanders, map_title, record_date}` or `None`. With an empty description it must return `None` for a title that is not one of the channel's match videos, the cheap skip before any description fetch. Do not fork the HUD OCR or the store writer. Only `f9` exists.

**Single-video CLI (debugging).** A dry run prints the proposed segments and QA links without writing (`--pov <name|steam64>` names the cockpit):

```
python scripts/map_match_video.py --match 2026-09-13T02-32-33 --video https://www.youtube.com/watch?v=2sLbGfx3rXQ --pov F9bomber --dry-run
```

- Uncut VODs take the sparse OCR path (about 1-2 minutes). Edited VODs (`--mode edited`, or automatic when anchor offsets spread past `OFFSET_TOL_SEC`, 2 s) stream the whole file at 1 fps.
- `--debug-frames` dumps annotated stills to the gitignored `_investigation/output/video_sync/<match>/<video_id>/`.
- If OCR cannot run, pass `--offset SEC` (video = match + offset) or repeatable `--anchor MM:SS@VIDEO_SEC`. `--force-identity` bypasses the roster-name gate and is logged in `notes`.
- Open the printed QA `&t=` links and confirm each lands within about 2 s of the named kill, then answer `y` or pass `--yes`.
- A rerun for the same `(match_id, video_id)` replaces the entry and keeps `verified_at` when the segments and `mapping_kind` are unchanged.
- `--input local.mp4` skips yt-dlp. `--self-test` runs the synthetic two-offset assembly (cut at 20 s, ±2 s) and, with ffmpeg and EasyOCR present, an ffmpeg-spliced OCR round trip.

Then run `python _investigation/check_match_videos.py` and commit `data/external/match_videos.json`.

### 19.3 Frontend helper

`js/video-links.js` defines `window.VTVideoLinks`. It loads on `matches/index.html` before `js/storyline.js` and `js/app.js`, on `player/index.html` and `scripts/player_template.html`, and in the 3D replay iframe as a classic script with a relative store URL.

- `ensureLoaded(opts?)`: 404-safe fetch into `window.__vtMatchVideos` (an empty store on 404). `loadMatch()` awaits it beside the match JSON, and the picker calls it for the Has VOD facet.
- `videosFor(matchId)`: verified first, then most coverage, then `uploaded_at`.
- `linkForMatchSec(matchId, sec)` → `{url, channel, title, approx} | null`: the covering segment, else a snap forward of up to 90 s (`GAP_SNAP_MAX_SEC`) with `approx: true`. `linksForMatchSec` returns one link per video.
- `linkForTick(matchId, tick, tickRate, minTick)`: returns `null` without a positive rate. Pass the match's real `tick_rate`, never a default.

Surfaces: the banner's `#info-video-link` Watch VOD button (dropdown `#info-video-dropdown` for several videos), kill-feed and snipe-feed row icons, Storyline rail icons (the row handler ignores `e.target.closest('a')`, so the icon does not also seek the replay), Build Order Log hover icons (`vtVideoAnchorHtml` must stay at or after `buildlogFilterFn` in `js/app.js`), the 3D replay HUD's `#btn-watch-vod`, the picker's Has VOD facet (`pickerState.hasVod`, URL `?vod=`, default `'any'`, no `vt.picker.filters.v2` key bump), and the player match log's VOD column. Deleting the store file hides every surface with zero console errors.

### 19.4 YouTube gallery

`/youtube/` (`youtube/index.html`, `js/youtube.js`, `css/youtube.css`) catalogs the append-only inbox `data/external/youtube_inbox.txt`. It reads `data/external/youtube.json` (`schema_version: 1`, fields in the [Data Dictionary](docs/DATA_DICTIONARY.md#dataexternalyoutubejson)) and calls YouTube only for thumbnails. Same posture as `match_videos.json`: display-only, not in the pipeline cache key, no `PIPELINE_VERSION`, `match.schema_version` or Elo schema bump. Forbidden readers: `scripts/process_stats.py`, `scripts/elo.py`, `scripts/elo_commander.py`, `js/all-matches-aggregator.js` (gate `scripts/check_youtube_catalog.py`).

```
python scripts/process_youtube.py
python scripts/process_youtube.py --dry-run --limit 3
python scripts/process_youtube.py --skip-map
python scripts/process_youtube.py --self-test
```

The script fetches `yt-dlp` metadata for inbox URLs only, caching raw JSON in the gitignored `_investigation/output/youtube/` (`--refresh` re-fetches). Each channel handle has its own title extractor. A parsed field wins over the inbox hint, and an empty one is filled from it. YouTube's upload date is never the play date.

- **Off-topic filter.** F9bomber also posts other games. A row from a handle in `TOPIC_CHECKED_HANDLES` (only `@F9bomber`) whose title and description do not name Battlezone (`battlezone`, `bzcc`, `bzii`, `vsr`) prints `skip off-topic` and is not cataloged. The other inbox channels post only Battlezone.
- **Availability.** After that check, generation omits videos yt-dlp reports as private or unavailable. The probe result is cached for 7 days beside the metadata cache, and `--refresh` probes again. A probe error (network, rate limit, or a bot-check) keeps the previous catalog row. `availability` of `needs_auth` is not treated as unavailable, because a bot wall uses that value too. Off-topic rows are not probed.
- **Disagreements.** A commander or recording-date disagreement with the hint is printed, and the HUD pass waits for `--accept-disagreements`.
- **Match links.** Confirmation calls `confirm_parsed` in `scripts/process_extvids.py` (same date floor and map-less cap as the scan). A single survivor goes into `match_videos.json` through `map_match_video.py --yes`. The gallery shows **View match data** only once that video id is in the store. Ledger-only hits stay in `f9_video_links.json` with no match link.

Name typos not already in `steamid_to_name.txt` or `f9_name_map.json` go in `data/external/youtube_aliases.json`, not the F9 ledger files. F9bomber remains the only scanned channel.

---

## 20. Wrapped (`wrapped/<year>/`)

A year in review: one story for the player this browser follows ("Your 2026"), one for the whole community, and every board behind them. Plan and decisions: `.cursor/plans/wrapped_2026.plan.md`. Look and copy rules: the "Wrapped exception" in `.cursor/rules/styling.mdc`. File fields: `docs/DATA_DICTIONARY.md` §22.

### 20.1 Pages

| Path | What it is |
|---|---|
| `wrapped/index.html` | Forwards to the newest year and keeps any `#card`. Kept by hand. The Players menu and the topnav's Wrapped button (§16.14) link here. |
| `wrapped/<year>/index.html` | The year page, kept by hand. Two decks behind one title card. |
| `wrapped/<year>/<name>/index.html` | One link page per player, written by `scripts/generate_wrapped_pages.py` from the year page. Never edit one by hand. |
| `wrapped/<year>/og.png` | The 1200 x 630 link preview picture, one per year. |

The page loads `css/wrapped.css`, `js/data-root.js` and `js/wrapped/main.js`, and nothing else from the site. The hash is the card id. Community card ids start with `c-`, and `#boards/<board id>` opens a board. Moving card to card replaces the hash; jumping between decks or into board mode adds a history entry, so Back returns.

**The frame** (`js/wrapped/stage.js`) is everything around the card:

- Next and Previous buttons on the screen's edges (bottom corners on a phone), in the card's colour. Taps, swipes, the wheel and the arrow keys still work.
- A card's padding (`--pad-top`, `--pad-bot` in `css/wrapped.css`) keeps it clear of the top bar and the footer buttons. Both include the phone's safe area (`env(safe-area-inset-*)`), because the bar and the buttons move in by it. Leave that term out and the bottom of every card slides under the buttons on a phone with gesture navigation.
- Test phones at the height a browser shows, not the screen's: about 390x664 for an iPhone with Safari's bars, 360x680 for a compact Android, 412x787 for a large one. Below 735px of height the root font size follows the height (`dvh`) down to 88%, so every card still ends above the buttons. At 360x640 the calendar's lowest labels still touch them.
- A pin in the top bar that says whose story is on screen: the player's name and faction logo, or "The whole community".
- A Contents button. Its panel lists the other places to go (the other story, every board, the site) and every card of the current story by chapter. Escape closes it.
- In board mode the pin becomes "Back to <card>", the card the reader left. Opened from a link, it goes to the start of the community story.

The browser does no arithmetic. Every total, median, rank and ratio is in the JSON; `js/wrapped/boards.js` only turns a stat's rows into places (ties share a place).

### 20.2 Numbers

Scope, by Sev's decision: everything counts even 3v3, 4v4 and 5v5 games only, except general totals such as hours and games played, which use every recorded match. The page calls that scope "3v3s and up". The year is 1 January to 31 December UTC. Games, roles and wins come from recorded matches plus the F9bomber sheet; combat numbers come from recorded matches only. Void matches are left out.

| Script | Does |
|---|---|
| `scripts/wrapped_corpus.py` | Reads the processed files into one list of games and player rows. |
| `scripts/wrapped_stats.py` | Per-player stats, boards, minimums and the story picks. |
| `scripts/build_wrapped.py` | Writes `community.json`, `index.json` and `players/<key>.json`. `--year N --all` also runs the next two. |
| `scripts/wrapped_terrain.py` | Contour plates for the maps played, from `data/render/<map>.3d.json`. |
| `scripts/generate_wrapped_pages.py` | The link pages. |
| `scripts/wrapped_hits.py` | Accuracy top-up (below). Manual, about 90 s. |
| `scripts/wrapped_loadouts.py` | The raw-recordings pass: weapon combos proven on one ship (Loadouts, below), seconds each weapon was in use, and building damage split into extractors and the rest. Manual, about 150 s, needs `data/sessions/`. |
| `scripts/wrapped_replays.py` | Gun camera clips (§20.7), cut from the raw recordings for the moments listed in `scripts/wrapped_replay_picks.json`. Manual, about 3 s, needs `data/sessions/`. |
| `scripts/wrapped_replay_scan.py` | Ranks the year's ship losses by how fast they happened, to find a `fast_kill` pick (§20.7). Prints only. Manual, about 3 minutes, needs `data/sessions/`. |
| `scripts/build_wrapped_og.mjs` | Draws `og.png` from `scripts/wrapped_og.html`. Manual, needs Playwright. |

**Accuracy** is shots that hit anything over shots fired. Recordings before 2026-10-17 log only hits on players, so `wrapped_hits.py` learns, on the later recordings that log every hit, how many hits each silent ordnance lands unseen, and tops up the older ones into `hit_topup.json`. It is a calibration, not part of a pipeline run: rerun it by hand if the hit model changes. The top-up is Wrapped-only; the rest of the site still shows the pipeline's own estimate.

**VSR-T** appears as a band and a ladder place only, as everywhere else (§13.8).

**Rates first.** Where a count grows with games played (kills, shots, snipes, steals, pods, awards), the board with the plain id ranks the rate (`grim_reaper` is kills per match) and the total is a second board named "…, all year" (`grim_reaper_total`). Cards lead with the rate and print the total beside it.

**Players or everything.** `kills` and `deaths` on a match row count every target, so The Grim Reaper is kills on players, AI units and buildings together. It has a players-only board (`pkills_pg`) and an AI-only board (`aikills_pg`), and the card prints the player share. Where a board could be read either way, `COUNTS` in `build_wrapped.py` holds one sentence saying what it counts; the page prints it under the board (`board.counts`). Add the sentence with any new board on kills, deaths or damage.

**What the recordings miss.** A weapon with no ordnance leaves no shot and no damage event. The Sonic Wave is one (its other mode, the Sonic Blast, is logged), so a player who uses it does less recorded damage in the Warrior than they did in the game. `SHIP_CAVEATS` in `build_wrapped.py` holds a sentence per affected ship; it is printed on that ship's damage and kill boards, on its ship file and on a player's own card for the ship (`gear.ships[].caveat`).

**Ship boards.** A ship's label always names its faction (`ISDF Tank`, `Scion Warrior`, `Hadean Xares`), on every board, table and card. Damage a minute, deaths an hour and hours need an hour in the ship (`MIN_SHIP_SEC`); kills per death needs two (`MIN_SHIP_KD_SEC`), so one long clean game cannot top it. The two ends of damage a minute are `Ace of the <ship>` and `Peacekeeper of the <ship>` ("The Pacifist" is already a personal card). `SHIP_DAMAGE_UNSEEN` in `wrapped_stats.py` lists players whose damage in a ship the recordings cannot see: they are left out of that ship's damage ranking, the board says so, and the ship is never picked as their "Stay Out of That One" card. It is a ruling per player, not a calculation.

**Kills per death with no deaths.** A ship's kills-per-death stat divides by at least one death, so a player who never died in the ship gets their kill count as the value. Those rows carry `k` and `d`, and the page prints "29 kills, no deaths" instead of a ratio (`tradeOf()` in `boards.js`).

**Accuracy boards** (Sharpshooter, Stormtrooper) need `MIN_ACC_GAMES` (40) games as a thug, twice the usual floor, so a player's first few weeks do not top the year. The Sharpshooter card shows the hit rate in its two parts beside the whole, for the top five: `acc_pvp` (shots that hit a player) and `acc_pve` (shots that hit an AI unit or a building), each a share of every shot fired, so the two add up to `acc`. A hit rate earned on extractors and one earned on players are different years. A miss has no target, so there is no hit rate against players alone.

**Ships stolen a match** (Grand Theft HoverCraft, `steals_pg`) needs `MIN_STEAL_GAMES` (40) games with position data. 137 ships were stolen all year, so at twenty games a handful of steals topped the board.

**Seat tables.** Winner's Circle and Boots on the Ground show the combined number with the same number as commander and as thug beside it (`split()` in `story-all.js`). A seat's cell is blank when the player is under that seat's floor.

**Movemint** ranks the year's average of the match dashboard's activity score (`activity`), the same 0 to 100 number as the Movemint tab. Distance per minute and distance for the year are its side boards (`movemint_dist`, `movemint_total`).

**The calendar and the recorder.** `counters.recording` in `community.json` holds the first and last recorded day, every stretch of `MIN_GAP_DAYS` (14) or more with nothing recorded, and `dark_months`: months where the recorder covered less than half the days. The Calendar card hatches those months and says the dips are gaps in collection. For 2026 that is January to March (no recorder yet), June to August (nothing recorded 7 June to 23 August) and December (nothing after 20 November).

**The Closer** counts last hits on shared kills: kill-feed rows with at least one assist, credited to the killer (`closer_pg`, `closer_total`). The kill that ends a game is a separate board and card, The Last Word (`enders_pg`, `enders_total`).

**The Last Word** is the last enemy kill on a Recycler or Factory (`ENDER_ROLES` in `wrapped_corpus.py`, the same buildings as `RECYCLER_ODFS` and `FACTORY_ODFS`), counted only when the recording ends within `ENDER_WINDOW_SEC` (60 s) of it and the building did not belong to the winner. It is read off `kills.feed`, so every recording with a kill feed counts, not only the ones with a storyline block. A game that ends on a forfeit has none: in 2026, 166 of 303 recorded 3v3s and up had one, 18 of them landed by an AI unit (no player is credited). The rate is over the player's games with a kill feed (`kf_games`). `counters.last_word` carries the year's counts and the board's note prints them. First blood is read off the same feed.

**Pods and crates** are counted apart (`wrapped_corpus.pickup_kind`). Pod Goblin is service pods only. Powerup crates, which hold a weapon or a special, feed Crate Expectations, the `crates` list in `community.json` and one `crate_<name>` board for each crate type picked up `MIN_CRATE_PICKUPS` times. An empty ship boarded off the ground is logged as a pickup and counts as neither.

**The opening.** Nearly every commander opens with scavs, a constructor and an upgrade, so the boards rank small differences: scavs built before anything else (`lead_scavs`), time to the first extractor (`pool1_avg`, First Plant), time to three pools (`pools3_avg`), time to the first upgrade (`upg_avg`) and loose scrap collected in the first four minutes (`open_loose`, the site's `ECON_OPENING_WINDOW_SEC`). Times replaced a count of extractors by 4:00: measured over 2026, that count ran from 2.5 to 3.7 across commanders and a longer window squeezed it further (3.0 to 3.9 by 6:00), while time to the first extractor (1:08 to 1:35) and to three pools (2:56 to 4:52) separate commanders more reliably. Time to four pools is not ranked: only 69% of commander games get there.

**Tech-up and pool holding.** `wrapped_corpus.py` reads each side's first constructor BUILD of a tech building off the match file's `builds.feed` (`TECH_STEMS`), and the first Hedoux off the factory lane. Buildings count only where the side's `structures_completion_source` is `events`, which starts with the September recordings. `wrapped_stats.TECH_STEPS` turns them into per-faction commander stats: ISDF `fcmd:i:armory_avg` and `relay_tech_avg`, Scion `forge_dower_avg` and `overseer_avg`, Hadean `arsenal_avg`, `mega_avg` and `hedoux_avg`. A step with two buildings is timed to the later one. Each is the average over the games that got there, with a floor of `MIN_TECH_GAMES` (3) such games; at the usual 5, three of the seven boards had fewer than five commanders. A row's `n` is the games that got there and `g` the commander's games with build data on the faction. `pools3_held:c` is the average time per commanded game holding three pools or more, summed off the sampled `pool_count` series, and `pools3_share:c` is the same time as a share of the series, which a long game cannot inflate. The community deck shows one table per faction (`techup_i`, `techup_f`, `techup_e`) and the Pool Hog podium.

**Loadouts** are weapon combos read off the raw recordings, never off a game's totals. A match file has damage per weapon per player for the whole game and cannot say which ship a weapon was on, so `scripts/wrapped_loadouts.py` reads `data/sessions/` and writes `loadouts.json`:

- A stint is one unbroken stay in one ship. It ends when the player's ship ODF changes in the update ticks (20 a second), when the player dies, or after a 5 second gap in the samples.
- Inside a stint a weapon is known to be mounted from its first shot to its last (`bullet_init`; first to last damage event for a weapon with no logged shots).
- Two weapons on different hardpoint types whose spans overlap were mounted together for the overlap. The combo's damage is what each did inside it.

`wrapped_stats.weapon_cuts` then keeps a stint only when the hull has both hardpoint types (`can_pair`, from `data/odf.min.json` with the mount rule in `scripts/odf_fit.py`; this drops a shot still in the air after a ship change), and counts a game when each weapon did `COMBO_DAMAGE_FLOOR` (2,000) or more in the overlaps. Cannon, gun, rocket and mortar hardpoints count (`PAIR_SLOTS`); specials and hand weapons do not. A combo gets boards (damage per game, most games) when `MIN_LOADOUT_POOL` players ran it in `MIN_LOADOUT_GAMES` games, the `TOP_PAIRINGS` widest kept. Limits to state rather than paper over: a weapon that never fires is invisible, so mounted time and games are lower bounds, and there is no kills-per-death board because the kill feed does not name the weapon. The scan checks itself by comparing its per-weapon damage totals with the match files (`total_damage_off_by`, 0.2% for 2026).

**Map records** carry three win-loss records per player and map: all games, as commander, as a thug.

**Pool Hitter and Base Hitter.** A match file has one number for damage to enemy buildings, extractors included. The raw pass splits it: a damage event counts as building damage by the pipeline's own rule (victim ODF in the building list, victim on the other faction, every building in a mirror match), and the building is an extractor or it is not (`loadouts.json` `buildings{}`). Pool Hitter ranks enemy extractors destroyed per match (`extractors_pg`, from the kill feed) with damage to them as a side board (`ext_dmg_pg`); Base Hitter ranks damage per match to every other enemy building (`base_dmg_pg`). April 2026 recordings (schema v1) do not name the building hit, so the two damage stats run over `built_games`. All three are thug stats: the commanded-games versions are computed but never listed as a lowlight (`NOT_A_LOWLIGHT` in `build_wrapped.py`), since a commander is not out hitting pools.

**Starting ships.** Every game starts in the faction's scout (`STARTING_SHIPS` in `wrapped_stats.py`), so the most-driven ship is a scout for nearly everyone. The personal card therefore features `ships.choice`, the most-driven ship that is not a starting ship (30 minutes or more, `MIN_CHOICE_SEC`), and prints `ships.starter` beside it; a player with no such ship keeps the plain most-driven card. The community table marks starting ships (`gear.ships[].starter`) and its headline names the most-driven of the rest.

**Weapon damage a minute.** A weapon's year total grows with games played, so weapons are ranked by damage per minute the weapon was in use (`wpn:<w>:dpm`). In use means first shot to last shot in one stay in a ship, summed (`loadouts.json` `use{}`); the damage is the weapon's damage in the games that have such a span. The personal Weapon of Choice card prints the rate and its place beside each weapon's total, and `weapons.hardest` is the weapon the player ranks best with.

**Gun boards.** Both of a weapon's boards rank the players who fired it in `WEAPON_MIN_GAMES` (20) games or more: a few good nights with a gun are not a year with it. Damage a minute also needs an hour in use (`WEAPON_USE_MIN_SEC`), the hit rate enough counted shots (`WEAPON_FLOOR_*`, since hits are only complete from 17 October). The stat's `min` is `{basis: "games_with_weapon", n, sec | shots}` and a row's `n` is games with the weapon. In 2026 twelve guns have a damage board; a rarely used gun (Slicer, Shell Gun, Arc Cannon, Gauss Gun and others) has none because fewer than five players clear the floor. The Armoury card lists the most fired guns with the leader and runner-up on damage a minute, then the best shot.

**Crate drawings.** A card about a weapon or a crate draws the game's powerup crate for it. `crate_models()` in `wrapped_corpus.py` reads each powerup ODF's `geometryName` from `data/odf.min.json` (one model per hardpoint type, `CRATE_MODELS`): `weapons{}.crate` and `weapon_crates{}` name a weapon's crate, `crates[].model` and `crate_models{}` a picked-up crate's. A weapon with no crate of its own (Plasma Stream, the Plasma Cannon's second mode) takes the crate for its hardpoint.

**Stock loadouts.** `weapon_pairs{}.stock` marks a combo that is the pair one hull is built with (`ship_stock` in `wrapped_corpus.py`, from the hull ODF's `weaponName<n>`). FAF Msl + Minigun is the ISDF Scout's, so every ISDF player starts a game on it and it leads on games played. It stays on the Loadouts table, marked "stock loadout", and the headline goes to the most run combo that is not stock.

**Records** carry `unit`, what the number counts (`RECORD_UNITS` in `build_wrapped.py`), printed under the value on each plate. The gate fails a record without one.

**Small print.** Every card says in one plain sentence what its number measures (Sev: "in case anyone ever questions what a highlight or card is depicting"). The sentences live with the copy: `STAT_WHAT` and `CUT_WHAT` in `js/wrapped/copy.js` (one per stat, used by the personal cards and by every board through `whatOf()`), `what` on each `SPECIAL` entry and on each `ALL` and `PAIR_WORDS` entry in `copy-all.js`. A card's note is that sentence, then the minimum to qualify, then any `counts` sentence from the builder. A new stat, card or board needs its sentence: the gate fails without one.

### 20.3 Pipeline, freeze and publishing

`process_stats.py` calls `build_wrapped.run()` near the end of every run. It rebuilds every open year: a year with a `wrapped/<year>/index.html` whose date window, 1 January of that year to 7 January of the next (UTC), holds today. After that the files are left alone. That is the freeze. `community.json` carries `final: true` once the year has ended. To change a frozen year, run `python scripts/build_wrapped.py --year N --all` by hand.

The step is post-processing: it reads processed files only, does not touch the pipeline cache and needs no `PIPELINE_VERSION` bump. It soft-fails with a `WARN` line. It also runs without `data/models/` (the publishing workflow does not check it out): the ship model names then carry over from the file already on disk.

`scripts/ci_uploads.py` lists the Wrapped outputs in `OUTPUT_PATTERNS` and checks every link page against the year page with its own copy of the stub template (`wrapped_stub_template`). The pipeline run never deletes a Wrapped file, and the publish job would refuse the deletion. `hit_topup.json`, the year page, the forwarder and `og.png` are not pipeline outputs.

### 20.4 Gate

`python scripts/check_wrapped.py --year 2026` (about 12 s, needs `data/`). Run it after touching any file in §20.2, the year page, or the Wrapped entries in `ci_uploads.py`. It recounts a few headline numbers straight from the processed files, checks the committed files are what the builder writes today, that every board and link page is whole, that no VSR-T number is written, that every pipeline-written file would pass the publish checks, that every game model a card asks for exists, that the link preview tags and picture are in place, that every loadout on file fits a ship, that the copy keeps to the wording rules (`WORDING` in the script; `.cursor/rules/styling.mdc` has the list), that no card is left without a colour, that every stat, card and board has its sentence of small print (§20.2), and that every gun camera clip says only what its match file holds and is drawn the right way up (§20.7, needs Node).

### 20.5 Look, motion and sound

Fonts: Big Shoulders Stencil, Big Shoulders and Martian Mono. Motion: anime.js, with the timings named in `js/wrapped/kit.js`; `prefers-reduced-motion` cuts every card to its final frame. Game models are plotted as line drawings by `js/wrapped/ship-plate.js` (three.js) from `data/models/geometry/<stem>.glb`.

**Every card has a colour** (`js/wrapped/signal.js`). A lowlight wears a warm ink (Hadean red-orange, amber) and nothing else does. Every other card, highlight or plain, wears one of seven cool inks (ISDF blue, Scion lime, purple, teal, green, violet, mint). `dealer()` hands them out in story order, so a card never repeats its neighbour's colour; a player's story starts the walk at a point picked from their id. The shutter between cards takes the incoming card's ink. The cover and the poster wear the player's faction colour, whichever it is. Inside a chart the three faction inks still mean the factions. In board mode a loserboard is warm and every other board cool (`toneSig()`). In a personal story `ctx.sig` is the ink of the card being built and `ctx.facSig` the player's faction ink. Bone is never a card's colour; the gate fails on one.

**Models and logos.** A card whose subject is a ship shows that ship. A card with nothing of its own to show is dressed from `decorRota()` in `signal.js`, which hands out a different ship or building to each card, the three factions in turn; a player's id picks where each faction's list starts, so two players are not dealt the same models in the same order. The ISDF Scout is left out of the rota because most players drive it most. The cover's model comes from `coverModel()`: one of the `COVER` ships of all three factions, picked by the hash of the player's id, so it differs between players and stays the same on every visit (most players are ISDF, so a pick from the player's own faction would repeat). The rota and the cover name models that nobody may have flown that year (the Hammer, the constructors, the service trucks), so `signal.js` keeps their file stems in `STOCK`; the year's `ship_models` wins where it has one, and `check_wrapped.py` fails on a `STOCK` stem with no file. Cards with no instrument to put a model beside (duo, tug, rail, faction and verdict cards, the last card) get a small one in a corner through `withCorner()` in `prop.js`; bars, grid and ledger cards take theirs in the bay they already have. A few are themed (`THEME` in the two story files: a constructor for a commander's role card, a turret for the bogey). Chart-heavy cards (calendar, turf, rating, scope, plates, bands) stay without one. Faction logos are flat paths in `js/wrapped/logos.js` (`factionMark`, `factionLogo` in `marks.js`).

**Label notes.** A label that uses a word worth explaining gets a "?" beside it that opens a short note (`labelEl()` in `kit.js`, `GLOSSARY` in `copy.js`). The Tardigrade is the only one so far. Add a term there, not a tooltip of your own.

**The title card fits any window.** Its head is a CSS size container, so the year takes the height the footer leaves (`--yr` in `css/wrapped.css`), and short screens drop the tape caption, the extra numbers and then the tape.

**Sound** is on unless the visitor has switched it off with the footer's Sound button (`localStorage` `vt.wrapped.sound`, `0` = off). `js/wrapped/sound.js` synthesizes the interface noises with Web Audio: a card change, a counter's ticks, a menu choice (`CUES`, the "Glass" set Sev picked by ear from three). The stamp is a file, the Prox Mine's drop sound (`data/audio/mmine01.wav`, the `fireSound` of `gproxminvsr.odf` in `data/odf.min.json`), fetched through `window.vsrData` and decoded once; until it loads, or if it cannot, the synthesized stamp plays. The last card of each story (the card `main.js` marks `finale`) plays `data/audio/bombgen02.wav`, a unit's `killedMsg`, when the visitor walks forward onto it (`sound.finale()`, called from `stage.js`); with no file there is no sign-off. No audio context exists while sound and music are both off.

**The first press.** A browser plays nothing before the visitor's first tap or key. On a first visit the page opens on a note (`soundNote()` in `js/wrapped/main.js`, `.wr-hush`): it says the page has sound and that the two small buttons at the bottom turn it off, and its only button, OK, is the press that starts sound and music (`audio.hold()` / `audio.start()`). The note shows once per browser (`vt.wrapped.soundnote`) and never when both switches are off. On later visits the first tap or key starts things (`arm()`, on `pointerup`, `click` and `keydown`, since a touch counts when the finger lifts). Nothing is scheduled before that press, so sounds never pile up and play late.

**Music** has its own footer button (`vt.wrapped.music`, on by default). It plays the game's soundtrack from `data/audio/music/` (11 tracks, OGG with an MP3 copy for browsers without Ogg Vorbis), low-passed and quiet. The stage reports each card's chapter; a new chapter cross-fades to the next track, at most every three cards, and a long chapter changes it after eight. It pauses while the tab is hidden. The audio elements set `crossOrigin` because the files come from the data host (§9.1).

**Save card.** The footer's third button makes a PNG of the card on screen (`js/wrapped/snap.js`) and opens a list of three choices above itself: Copy to clipboard, Save photo, Save and copy (`CHOICES`, `.wr-savemenu` in `css/wrapped.css`). The list closes on a choice, Escape or a press anywhere else, and that press does not also turn the card; while it is open the arrow keys move inside it. The clipboard write starts inside the press with a promise of the picture (`toClipboard()`), because a browser only allows the write as part of a press and Safari takes nothing but a promise. In Save and copy the clipboard goes first and the file second, since a download can take the page's focus; a failed copy still saves the file and the button says "Saved, not copied". A browser without `ClipboardItem` gets no list: one press saves the file. Copying is checked in Chromium only, by reading the picture back off the clipboard. The capture loads html-to-image on the first press, redraws the page frame at twice its size (held under about eight megapixels), leaves out the turn buttons and the footer buttons, and prints the page's address where the buttons were (a player's own page for their story, the year's page otherwise). Four things it depends on: the page colour is passed in; `<noscript>` is filtered out; `ship-plate.js` creates its WebGL renderer with `preserveDrawingBuffer` so the models are still on the canvas when it is read; and `pinSvg()` writes each SVG shape's computed style onto the shape for the length of the capture, because the library copies an `<svg>` whole without the styles its shapes take from `css/wrapped.css`. Checked in Chromium only, by comparing saved pictures with the screen; Safari and Firefox are not checked. The 1.11 line is vendored on purpose: it is 20 KB, has been stable since early 2025 and can be read in one sitting. The 2.x rewrite handles SVG styles itself but is 17 times the size.

**Rates, medians and the two lists.** A commander's counts per game (ships, ship value, cancels) are medians, so one two-hour game cannot decide a board. Loose scrap and scavs are rates over minutes played instead (`loose_pm`, `scavs_p10` in `CMD_SPECS`, `scripts/wrapped_stats.py`): both keep growing for as long as a game lasts, and a per-game count ranked commanders by game length. Best and Worst in the Playerbase list every stat where a player stands alone at one end (`extremes()` in `scripts/build_wrapped.py`). `NOT_A_LOWLIGHT` keeps a stat off the worst list, and `NOT_AN_EXTREME` keeps one off both: `acc_pve` is there because it is one half of the hit rate and repeats `hit_players` from the other side.

### 20.6 A new year

1. Copy `wrapped/<year>/` to the new year without the link pages and change the year in `index.html` (title, description, canonical, `og:` tags, `<body data-year>`, the home link text).
2. Run `python scripts/wrapped_hits.py --year N` if older recordings need the top-up and `python scripts/wrapped_loadouts.py --year N` for the weapon combos. For gun camera clips, write the year's picks (`python scripts/wrapped_replay_scan.py --year N` finds the fastest ship losses) and run `python scripts/wrapped_replays.py --year N` (§20.7). Then run `python scripts/build_wrapped.py --year N --all`.
3. Run `node scripts/build_wrapped_og.mjs --year N`.
4. Point `wrapped/index.html` at the new year (the year appears six times).
5. Run `python scripts/check_wrapped.py --year N`.
6. Change the year on the topnav's Wrapped button (§16.14): the label and the two "2026" strings in every shell and both stub templates, then bump `PLAYER_TEMPLATE_VERSION` and `MAP_TEMPLATE_VERSION` and regenerate the stubs.

The builder needs at least one recorded match in the year. Until there is one, `build_wrapped.py --year N` ends with "nothing to build" and the pipeline skips the year, so a new year's page can be added early without holding up the year before it.

What a new year does not get for free:

- **One copy of the code serves every year.** `js/wrapped/`, `css/wrapped.css` and the builder are shared, and a closed year's JSON is frozen. After changing the builder's output or a card, either keep the old shape readable or rebuild the older years by hand (`build_wrapped.py --year N --all`), then run the gate with `--no-rebuild` and walk the page for each older year. Bump `WRAPPED_SCHEMA_VERSION` when the shape changes.
- **Ratings are today's.** `wrapped_stats.ratings()` takes each player's rating, band and ladder place from the `elo_*_current.json` files as they stand when the builder runs; only the year's journey (start, peak, low, end) comes from the history. A year freezes on 7 January with that day's ladder. Rebuilding a closed year later replaces those with the ladder of the day, which is also why the full gate (the rebuild comparison) fails on a closed year once ratings have moved. To rebuild a closed year without that drift, the ratings would first have to be read from the history as of 31 December.
- **Two inputs are made by hand.** `loadouts.json` (weapon combos, time a weapon was in use, building damage) and `hit_topup.json` are written by `wrapped_loadouts.py` and `wrapped_hits.py` from the raw recordings, not by the pipeline. While a year is open, new recordings join every other number at once but not the combos; rerun `wrapped_loadouts.py --year N` before the year closes. `og.png` is also made by hand.
- **Rulings made for one year live in the code.** Review them for the new year: `SHIP_DAMAGE_UNSEEN` and `SHIP_CAVEATS` (the Sonic Wave is not in the 2026 recordings), the floors at the top of `wrapped_stats.py` (set against 2026's volume: 389 recorded matches), and `GRACE_DAYS`. The calendar's gap notes, the "recorder off" months and the credits need no edit: they are read from the data.

Card copy lives in `js/wrapped/copy.js` and `js/wrapped/copy-all.js`. A line roasts or praises the number on the card and nothing else.

### 20.7 Gun camera clips

A gun camera card replays 35 to 80 seconds of one game: the terrain as a wire grid, every player's ship as its game model, a chase camera behind one player, and captions on the beats. Sev asked for two or three per year and then a fourth. 2026 has four, after The Records in the community story (`c-gc-01` to `c-gc-04`).

**Picking.** A person picks the moments. `scripts/wrapped_replay_picks.json` lists each one: clip id, kind, match id, player, start and end second, and for a streak the number of kills. `scripts/wrapped_replays.py --year N` reads the raw recording for each pick and writes `data/processed/wrapped/<year>/replays/<id>.json` plus `index.json` (DATA_DICTIONARY §22.7). It refuses a pick the recording does not back. `build_wrapped.py` copies the index rows into `community.json` as `replays[]`, and the story adds one card per row. With no index the key is an empty list and the story has no such card.

Three kinds:

- `denied_build`: the player kills an enemy constructor while that side has a building queued and not started. The build feed gives what was queued, when, and whether it was ever built.
- `streak`: the player's kills on enemy players' ships inside the window, each with its range. The builder counts how many fell inside each base (`in_own_base`, `in_enemy_base`), using the radius the base-time stats use round the middle of a side's buildings. When every one fell inside the player's own base the card words the clip as a defence (Sev, 2026-12-23): label "Get Off My Lawn", stamp "Base defended". When every one fell inside the enemy base the end plate says so.
- `fast_kill`: one enemy player's ship taken from a full-hull reading to destroyed by the player, timed between the two. Update ticks are a twentieth of a second apart, so 0.05 s means full hull on one reading and gone on the next. `scripts/wrapped_replay_scan.py --year N` ranks every ship loss of the year this way (and by seconds into the game, and by seconds in the ship); the pick copies its three counts into `scan`, and the card prints them beside the record. The builder adds a `jump` beat when the player's ship moves more than 100 m in one tick and the recording names the device in a hit the ship does to itself (Blink), and a `fired` beat for the shot that landed. The victim's hull is on screen for the whole clip (`watch[]`). 2026: VTrider blinks 365 m and takes F9bomber's Scion Scout from 1,200 to nothing with one MAG hit, the fastest of 8,170.

**What a recording cannot give.** Four limits shape the card:

- No facing. The orientation field is all zeros, so a ship points along its direction of travel. The exception (Sev, 2026-12-23): a ship landing straight shots has its nose on what it is hitting, because those shots leave along the nose. `aim[]` holds those stretches, built from damage events whose ordnance is on file and not self-guided (`SELF_GUIDED` in `wrapped_replays.py`: heat, image, radar and laser missiles, poppers). Splash from an explosion and mines say nothing about the nose. `facing()` in `replay-camera.js` blends from travel to target over 0.35 s and back over 0.6 s.
- No positions for AI units. A constructor is placed where the ranges of the hits on it close (`target.fix` says how, and to within how many metres). The card's small print says so.
- A dead player reads as the map origin until the respawn. The builder drops those samples.
- Hull is recorded for players and not for AI units. The card shows an enemy player's hull while the followed player is firing on them (`hp[]`, with the ship's full hull from its ODF for the bar). The constructor's hull is its ODF `maxHealth` less every point of damage logged against it since the game began, and the builder keeps it only when that damage adds up to the full hull by the kill (97% to 115%, the last hit overshoots). Otherwise `target.hull` is null and the card shows none.
- No loadout. Nothing logs what a ship has mounted, so `loadout` (Sev, 2026-12-23: "show the loadout for the highlights replays") is what the recording shows the followed player's ship doing. A stay in a ship runs until the ship's ODF changes, the player dies or drops out of the update ticks for 5 s. Every shot is logged with its ordnance, so for each hardpoint type (`RIDE_SLOTS`, from `weapon_slot_map`) the loadout names the weapon fired last in the stay that holds the clip's last key moment. A jump device fires no shot and is listed only when the clip has its `jump` beat. A weapon that never fired is not listed, and the card's small print says so. A crate the player picked up in that stay, named for the weapon and picked up before its first shot, is where the weapon came from; the crate's owning side gives its faction.
- No ship ids for players. A ship counts as taken from an enemy (`loadout.taken`) when the followed player sniped that enemy out of the same kind of ship at most 10 s before the stay began and at most 25 m from where it began (`TAKEN_WINDOW_SEC`, `TAKEN_RADIUS_M`). The clip carries both numbers and the small print prints them. 2026: VTrider (ISDF side) sniped F9bomber out of a Scion Warrior at 17:36, was driving one 4.1 s later 8 m away, picked up an ISDF MAG crate in it at 19:45, and at 25:05 destroyed F9bomber's Scout with that MAG (`gc-04`). The card lists the loadout under the label, marks a taken ship and a weapon from another faction's crate in the card's colour, and adds one end-plate fact for them.
- Constructor deaths are in the kill feed only from 2026-11-11, so a `denied_build` clip needs a game from that date on. A streak needs only the kill feed (2026-04-17 on).

**Captions state what the files hold.** A clip says "The Extractor+ was never built. Game over 2:13 later." It never says a kill won a game. `result.won` is the player's side winning, printed as its own fact.

**Page.** Three modules. The scene, and three.js with it, loads when a gun camera card first enters:

| File | Does |
|---|---|
| `js/wrapped/replay-camera.js` | Pure maths, no three.js: tracks, the cut (game seconds to playback seconds), the chase camera path, the radar mapping. |
| `js/wrapped/replay-scene.js` | The three.js scene: terrain, models from `data/models/geometry/`, trails, tracers, kill marks. |
| `js/wrapped/card-replay.js` | The card: captions, labels, radar, scrub bar, end plate, sound. |

Styles are in `css/wrapped-replay.css`, copy in `ALL.gun`, `ALL.gun_denied` and `ALL.gun_streak` (`copy-all.js`).

**Axes.** The game is left-handed (x east, y up, z north) and three.js is right-handed. `toView()` in `replay-camera.js` is the only conversion: `[x, y, -z]`. Everything is placed in game coordinates and passed through it, and the camera is a stock three.js camera with up `+y`. Do not hand-write a view matrix: the first mock-up did, built its up vector as right x forward, and drew the world upside down. The models' noses point at `-z`, so a ship's yaw is `atan2(-dx, dz)` of its game travel direction. Buildings have no recorded facing and face east, as the full 3D replay draws them.

**Camera.** `cameraPath()` samples the chase camera along playback time and smooths it. It then lifts the camera wherever the ground would stand between it and the player, or between it and what the player is after (`sightFloor()`): the lift starts a second early and is averaged, so the camera rises over a ridge and never jumps. The first build had no such step, and in clip 1 the camera ended behind the rim of the pit.

**Playback.** `cut[]` sets the speed per stretch of game time: 4x for the approach, 1.5x near a beat, 0.75x on a beat, 0.5x on the last one and 0.75x after it (`CUT_*` in `wrapped_replays.py`; Sev asked for slower than the first 6x / 2x / 1x). The 2026 clips run 27, 27 and 56 seconds. The scrub bar and the clock show game time. With `prefers-reduced-motion` the card shows one still, 0.4 s before the last beat, and the end plate. The end plate links to the full 3D replay at the clip's start and to the match.

**Gate.** `scripts/wrapped_replay_checks.py` runs inside `check_wrapped.py`. For every clip it re-reads the match file and compares each printed fact: player, side, format, night, every kill and its time, weapons, the winner and whether the host confirmed it, seconds to the end of the game, and per kind the queue entry and never-built flag, the kill count, span and deaths in the window, or for a fast kill the victim's ship, its full hull on the reading the clip names, the damage and the jump distance. A loadout is checked against the player's track (the ship), the match file's per-weapon rows (each weapon fired or dealt damage), the pickup feed (a crate: that second, that ship, that weapon, that owner) and the snipe feed (a taken ship: that sniper, that victim, that kind of ship, within the window). The 8 m between snipe and boarding comes from the raw recording and is only range-checked. That a fast kill is the year's fastest rests on the scan: the gate only checks the pick's `scan` does not contradict the clip. It checks the model files exist. Then it runs `scripts/wrapped_replay_camera_check.mjs` under Node, which builds the real camera for wide and phone frames at the start, the end, every beat and nine times between, and fails if a point above the ground is not drawn higher, if farther ground is not nearer the top, if a point to the right is drawn left, if the camera is under the terrain, or if the player (or the target on its beats) is out of frame. Four times a second of playback it walks the sight lines to the player and to what they are after and fails if the ground crosses either. For every stretch in `aim[]` it turns a model the way the scene does and fails if the nose is more than 3 degrees off the victim. The radar must put north up and east right against the recorded bases.

**Publishing.** The clip files are hand-run outputs, like `hit_topup.json`: `ci_uploads.py` does not list them and a pipeline run never rewrites them. They reach the data host through `data-sync.yml` when committed.
