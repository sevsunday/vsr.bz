# VSR Data Dictionary

## 1. Overview

VSR is a static-site dashboard for Battlezone: Combat Commander match statistics. Until November 2026 it was VT Stats, and its ratings were VTSR-T / VTSR-C / VTSR-1v1 / VTSR-2v2. The JSON keeps those names (`vtsr`, `peak_vtsr`, `vtsr_c`, ...), so a `vtsr` field holds the VSR-T rating.

The system has three stages:

1. **Raw data.** VTrider's [statsgate](https://github.com/VTrider/statsgate) collector records each match as a gzip-compressed Protocol Buffer (protobuf) file.
2. **Processing pipeline.** `scripts/process_stats.py` reads the raw files, aggregates every statistic and writes pre-computed JSON to `data/processed/`. The rating scripts (`scripts/elo.py` and its siblings) run in the same pass.
3. **Browser pages.** Static HTML and JS load that JSON and render it:
   - `index.html`: the home landing dashboard (KPI tiles, a live lobby, the newest matches, the fastest climbers).
   - `matches/index.html`: the match dashboard. A bare `/matches/` is the match gallery, and `?match=<id>` opens one match.
   - `player/index.html`: the Players hub (`/player/`), player profiles and Compare.
   - `meta/index.html`: corpus-wide faction, map and play-time charts (`/meta/`).
   - `elo/index.html`: the rating ladders and their explainers (`/elo/`).
   - `raw/index.html`: the Raw Data Browser, which decodes one match's binpb in the browser and shows it beside the processed JSON.

```
data/sessions/<username>/*.binpb.gz   Raw session files (protobuf, gzip-compressed)
        │
        ▼
scripts/process_stats.py              Python pipeline
        │  ├── data/odf.min.json                    Weapon / unit / powerup name DB
        │  ├── scripts/build_map_registry.py        Map metadata + images, before the manifest
        │  │     ├── data/vsrmaplist.json           Primary: vendored BZCC-Website index
        │  │     │                                  (refresh: scripts/refresh_vsrmaplist.py)
        │  │     ├── iondriver gamelistassets       Per-map netVars (svar1/svar2 ...)
        │  │     └── js/bz2api.js                   Legacy fallback: VSR_MAP_DATA
        │  │           → data/map-registry.json + data/maps/*
        │  ├── scripts/elo*.py                      Rating ladders
        │  └── scripts/extract_proto_docs.py        Proto comments → data/proto-docs.json (near the end)
        │
        ▼
data/processed/                       Pre-computed JSON consumed by the browser
        ├── matches.json                    Match manifest (gallery and picker)
        ├── <match_id>.json                 Per-match aggregates + positioning + odf_map
        ├── match_contributions.json        Slim per-match rows for the client-side
        │                                   aggregator (+ per-row perf_axes,
        │                                   per-match highlight_awards)
        ├── elo_*.json                      Ratings and rating history
        └── ship_names.json                 {odf_stem: unitName} labels for the raw
                                            loadout stems (display only)
        │
        ▼
index.html                            Home landing dashboard
matches/index.html + js/app.js        Match gallery and match dashboard
player/ · meta/ · elo/                Players hub, Meta page, ELO page. Only these
  + js/all-matches-aggregator.js      three load the aggregator.
raw/index.html + js/raw-browser.js    Raw Data Browser: binpb, decoded protobuf,
                                      processed JSON
```

The Python pipeline owns aggregation: leaderboards, weapon meta, rivalry matrices, positioning, `odf_map` and sentinel telemetry are never computed in browser JavaScript. The one documented exception is `js/all-matches-aggregator.js`, a pure summation over `match_contributions.json` for career and corpus totals (Step 8). It lets the Players hub's filter bar rescope those totals without fetching every per-match file. The match dashboard does not load it.

**Match-global.** A per-match field or block is match-global when the match dashboard's player filter never narrows it. Renderers read it from the unfiltered match (`currentData`) whichever player or team is selected. `match.winner`, `match.team_factions`, `highlights` and `economy` are examples. Entries for fields the filter does narrow, such as `leaderboard[]` rows, say so.

---

## 2. Source Data: Protobuf Schema

`scripts/statsgate.proto` is the current schema (proto v5). Every match recording is one `ClientStatSession` message: a header and an ordered stream of events. Field numbers in the tables below come from that file.

The pipeline decodes five schema eras with three descriptors and stamps the detected era on `match.proto_schema_version`:

| Era | Wire layout | Descriptor |
|---|---|---|
| v1 | Separate `DamageDealt` and `DamageReceived` events in adjacent pairs. No race, shutdown or `distance_to_target` fields. | `scripts/statsgate_v1.proto` (frozen) |
| v2 | Unified `DamageDealt` (`StatEvent` field 4 reserved). Adds the race and shutdown header fields and `distance_to_target`. Identity from header maps 6, 7, 9, 10. | `scripts/statsgate_v2.proto` (frozen) |
| v3 | Header maps reserved, replaced by the `players` roster (22). Adds `game_outcome` (21). | current |
| v4 | Adds `ResourceState` on `UpdateTick` and the `BuildEvent` arm (9). | current |
| v5 | Adds the `PoolPlanted` arm (10). A file with no plant events stamps v4. | current |

Detection runs in `load_session()` and `fetchAndDecodeBinpb()` (`js/raw-browser.js`). The Developer Guide owns the decode order.

### ClientStatSession

The top-level container for one match recording.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `header` | `StatHeader` | Match metadata and player roster |
| 2 | `event_stream` | `repeated StatEvent` | Every recorded event, in order |

### StatHeader

Match metadata. Most fields are written at match start. From v3 the `players` roster accumulates over the whole match, and `game_outcome` and `author_*` are written at the final tick.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `map` | `string` | Map filename (e.g. `havenvsr.bzn`) |
| 2 | `start_time` | `Timestamp` | Match start time (UTC) |
| 3 | `author_nickname` | `string` | Recording player's nickname. Reads `'Unknown'` on v3+, so submitter identity comes from the sessions folder name. |
| 4 | `author_steam64` | `uint64` | Steam64 of the recording player (the statsgate client). There is no separate host field. When this player's `PlayerInfo.nickname` is the placeholder `'Unknown'` (a collector bug when the host also records), `in_game_nick_for` drops it so the UI shows the Steam name. `match.roster[].nickname` keeps the wire value. |
| 5 | `tick_rate` | `uint32` | Simulation ticks per second (typically 20) |
| 6 | `s64_to_nick` | `map<uint64, string>` | v1/v2 only, reserved from v3. Steam64 → nickname |
| 7 | `teamnum_to_s64` | `map<int32, uint64>` | v1/v2 only. Slot (1-10) → Steam64 |
| 8 | `active_config_mod` | `string` | Server configuration mod identifier |
| 9 | `s64_to_teamnum` | `map<uint64, int32>` | v1/v2 only. Steam64 → slot (reverse of field 7) |
| 10 | `player_count` | `uint32` | v1/v2 only. Number of players in the match |
| 11 | `last_tick` | `uint32` | Final game tick (0 when the collector did not fill it) |
| 12, 13 | `terrain_min_x`, `terrain_max_x` | `float` | West and east world edges. Axes: +X east, +Y up, +Z north |
| 14, 15 | `terrain_min_y`, `terrain_max_y` | `float` | Lowest and highest elevation |
| 16, 17 | `terrain_min_z`, `terrain_max_z` | `float` | South and north world edges |
| 18 | `shutdown_requested` | `bool` | v2+. The stat session was cancelled mid-game by mission script or console command |
| 19 | `team1_race` | `Race` | v2+. Team 1 faction (`1` ISDF, `2` Scion, `3` Hadean). Overrides the ODF-vote inference when non-zero. |
| 20 | `team2_race` | `Race` | v2+. Team 2 faction |
| 21 | `game_outcome` | `Outcome` | v3+. Host-attested result from the end-of-game dialog: `0` UNSPECIFIED, `1000` TEAM1_WIN, `1001` TEAM2_WIN, `1002` DRAW, `1003` GAME_CANCELLED. The 1000-series values double as Win32 TaskDialog button IDs, so `IDCANCEL = 2` (host pressed Esc) can appear. The pipeline treats any out-of-enum value as unattested. See [§10 Match Winner Resolution](#10-match-winner-resolution). |
| 22 | `players` | `repeated PlayerInfo` | v3+. Roster accumulated every tick: `{steam64, teamnum, nickname}` with the first-recorded nickname and first-seen slot, hash-ordered on the wire. A hint only (see Player Identity below). Empty slots can add garbage Steam64s, kept on `match.roster` as `valid: false`. |
| 23 | `recorder_type` | `RecorderType` | `1` FREESTANDING (injected DLL), `2` HOSTED_DLL (the map's DLL mission), `3` HOSTED_LUA (the map's Lua mission). Not read by the pipeline. |

All six `terrain_*` fields are 0.0 on recordings from collectors that did not fill them. The pipeline treats all-zero as unset and falls back to observed player extents for `positioning.map_bounds`, recording the choice in `positioning.map_bounds_source` (`"terrain"` or `"observed"`).

### StatEvent

A wrapper that holds exactly one event in the `event_type` oneof:

| Field # | Event Type | Description |
|---|---|---|
| 1 | `BulletInit` | A player fires a projectile |
| 2 | `BulletHit` | A projectile hits a target |
| 3 | `DamageDealt` | One damage instance, both sides on v2+ |
| 4 | reserved | v1's `DamageReceived` |
| 5 | `UpdateTick` | Per-tick snapshot of every player, plus per-team `ResourceState` from v4 |
| 6 | `UnitDestroyed` | A unit was destroyed |
| 7 | `UnitSniped` | A pilot was sniped |
| 8 | `PickupPowerup` | A crate or pod was picked up |
| 9 | `BuildEvent` | v4+. A producer order changed state (QUEUE / CANCEL / BUILD) |
| 10 | `PoolPlanted` | v5. An extractor appeared on a scrap pool |
| 11 | `MagnetForce` | Declared but not recorded (the collector callback is commented out) |

Two shared types: `Vec3 {x, y, z}` and `Quat {x, y, z, w}`, all `float`. A field named `*_handle` is the engine's id for one game object, unique within that session.

### ResourceState (v4)

Carried on every `UpdateTick` as `team1_resources` / `team2_resources` (fields 3 and 4). The collector samples both team banks every tick, and the pipeline builds the `economy` block from them.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `current_scrap` | `uint32` | Team scrap bank at this tick |
| 2 | `max_scrap` | `uint32` | Storage cap: `(recycler alive ? 40 : 0) + 20 × pool_count` (verified on live data) |
| 3 | `scrap_status` | `ScrapStatus` | `1` GREEN, `2` YELLOW, `3` RED, `4` PARALLEL (unused). A derived display enum: the storage segment the bank sits in, which is also the team's regen rate (red 2/s, yellow 1/s, green ⅓/s). Never a rating input. |
| 4 | `pool_count` | `uint32` | Live extractor census (net control, upgraded extractors included) |
| 5 | `upgrade_count` | `uint32` | Upgraded extractors only (`scrapDelay == 0.5` heuristic, reliable on stock and VSR) |

### BuildEvent (v4)

One event per change in a producer's order. The pipeline builds the `builds` block from these, and constructor BUILD rows place buildings in `structures`.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick |
| 2 | `type` | `BuildEventType` | `1` QUEUE (order placed), `2` CANCEL, `3` BUILD (completed). The engine charges scrap when a unit starts building, not at QUEUE. A stack cancel sends one CANCEL per queued unit, capped at 10 by the collector. Only the unit in production was charged, and it refunds half its cost, rounded down (armory: nothing). |
| 3 | `producer` | `ProducerType` | `1` FACTORY, `2` CONSTRUCTOR, `3` ARMORY. Recycler builds also arrive as FACTORY. The pipeline's producer reverse-map (from the `odf.min.json` build menus) tells them apart. Constructor BUILD rows exist from EXU2 1.6.3. Before that the pipeline infers completions (`structures_completion_source`). |
| 4 | `teamnum` | `uint32` | Producer's team slot (observed values 1 and 6) |
| 5 | `build_odf` | `string` | Ordered item's ODF. Armory items are inconsistently `.odf`-suffixed on the wire, so the pipeline normalizes with `_norm_build_odf()` before any matching or counting. |
| 6 | `build_position` | `Vec3` | BUILD rows only. Placement point, copied to `builds.feed[].position` |
| 7 | `build_handle` | `uint32` | BUILD rows only. The new object's handle. A non-zero gun-tower handle lets the replay remove that tower when `UnitDestroyed.victim_handle` matches. |
| 8 | `build_orientation` | `Quat` | BUILD rows. Placement orientation, copied to `builds.feed[].orientation`. Absent on older recordings. |

### PoolPlanted (v5)

Recorded when an extractor object appears on a scrap pool (`CLASS_EXTRACTOR` only). An upgrade replaces the extractor object, so it fires a second plant at the same spot. The event carries no ODF and no handle. The pipeline turns plants into extractor instances in `structures` and sets `match.has_pool_plant_data`.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick |
| 2 | `teamnum` | `uint32` | Team slot (1-10). The pipeline drops team 0. |
| 3 | `position` | `Vec3` | Pool position |
| 4 | `orientation` | `Quat` | The same right/up/front quat as `BuildEvent.build_orientation`. Absent on recordings from before this field. The pipeline drops a zero-length quat. |

### BulletInit

Recorded when a recognized player fires a projectile. The collector does not record AI or structure shots.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick when the shot was fired |
| 2 | `shooter` | `uint64` | Steam64 ID of the player who fired |
| 3 | `ordnance_odf` | `string` | Ordnance ODF identifier (e.g. `chain_c.odf`, the Chain Gun round) |

### BulletHit

Recorded when a projectile fired by a player hits something. Collector builds before 2026-10-17 (statsgate commit `572d010`) wrote the event only when the victim was a player too, so older recordings hold hits on humans only. Newer builds write every hit and leave `victim` at 0 for a non-player target. When non-player hits appear on the wire, the pipeline counts them directly (`event_calibration.hits_est_source: "wire"`) instead of reconstructing them from damage events.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick of the hit |
| 2 | `shooter` | `uint64` | Shooter's Steam64 (0 if not a player) |
| 3 | `ordnance_odf` | `string` | Weapon ODF identifier |
| 4 | `victim` | `uint64` | Victim's Steam64 (0 if not a player) |
| 5 | `victim_odf` | `string` | ODF of the entity hit |
| 6 | `shooter_odf` | `string` | Shooter's vehicle ODF. Empty on early recordings. |
| 7 | `distance_to_target` | `float` | v2+. Engagement range at impact, in meters (0.0 on v1) |

The pipeline counts hits per player per weapon from `shooter` and `ordnance_odf`, splits out PvP hits with `victim > 0`, and reads `distance_to_target` for weapon engagement range. `shooter_odf` and `victim_odf` feed the faction votes (§9) and `odf_map`.

### DamageDealt (and v1 DamageReceived)

From v2, one `DamageDealt` event carries both sides of a damage instance.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick |
| 2 | `shooter` | `uint64` | Steam64 of the damage source player. **0 if the source is not a player** (AI unit, structure, laid mine). |
| 3 | `shooter_team` | `int32` | Slot (1-10) of the player who owns the source entity. 0 = world prop. |
| 4 | `shooter_odf` | `string` | Source entity's ODF at event time |
| 5 | `victim` | `uint64` | Steam64 of the target player. **0 if the target is not a player.** |
| 6 | `victim_team` | `int32` | Slot of the player who owns the target entity. 0 = world prop. |
| 7 | `victim_odf` | `string` | Target entity's ODF at event time |
| 8 | `ordnance_odf` | `string` | Weapon ODF. Empty for environmental damage (water, unknown sources). |
| 9 | `amount` | `float` | Damage amount |
| 10 | `shooter_handle` | `uint32` | Source object's handle. Not read by the pipeline. |
| 11 | `victim_handle` | `uint32` | Target object's handle. Keeps two gun towers of the same type apart in `engagements.structure_pairs`. |

**v1 pair.** v1 wrote each damage instance as two adjacent events: `DamageDealt {tick = 1, shooter = 2, team = 3, ordnance_odf = 4, amount = 5}`, then `DamageReceived {tick = 1, victim = 2, team = 3, ordnance_odf = 4, amount = 5}` on `StatEvent` field 4. `team` is the shooter's slot on the first and the victim's slot on the second, and the two amounts are equal. A `DamageDealt` with no `DamageReceived` after it (crush, mine, environmental damage) has no victim side. The damage loop in `process_match()` reads both layouts into one set of `de_*` values, so nothing downstream branches on schema.

#### The `team` Field

This is the most often misread field. Every `team`, `*_team` and `teamnum` value is a **player slot number (1-10)**, not a faction or team ID. Slots 1-5 are Team 1 and slots 6-10 are Team 2. AI units and structures carry their owner's slot. The engine stamps the slot on each event, which is why identity resolution trusts it over the header roster.

#### Attribution Logic

How the pipeline assigns credit from the `shooter` / `victim` values:

| shooter | victim | Dealt Credit | Received Credit | Rivalry? |
|---|---|---|---|---|
| > 0 (player) | > 0 (player) | Personal dealt to shooter | Personal received to victim | Yes |
| > 0 (player) | = 0 (non-player) | Personal dealt to shooter | Asset received to victim's owning slot | No |
| = 0 (non-player) | > 0 (player) | Asset dealt to shooter's owning slot | Personal received to victim | No |
| = 0 (non-player) | = 0 (non-player) | Asset dealt to owning slot | Asset received to owning slot | No |

Skip and exception rules:
- `shooter_team == 0` or `amount == 0.0` skips the shooter side only. The victim side still counts.
- `victim_team == 0` skips the victim side (world prop target).
- A player-laid mine reports `shooter` 0. The pipeline credits that damage to the slot's player when that player had flown a ship that carries the mine (`match.schema_version` 35). Otherwise it stays asset damage.

### UpdateTick

A snapshot of every player each tick, plus both team scrap banks from v4. The pipeline downsamples player states to 1 Hz (`POSITIONING_SAMPLE_RATE_HZ`) for the `positioning` block (§5: spawn detection, heatmaps, movement bands, T-key lock ratio) and keeps every non-placeholder tick for the 3D replay track (`data/processed/replay/<id>.bin.gz`).

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick |
| 2 | `players` | `repeated PlayerState` | State of each player |
| 3 | `team1_resources` | `ResourceState` | v4+. Team 1 scrap bank |
| 4 | `team2_resources` | `ResourceState` | v4+. Team 2 scrap bank |

**PlayerState fields:**

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `player` | `uint64` | Steam64 ID |
| 2 | `position` | `Vec3` | World position (x, y, z) |
| 3 | `speed` | `float` | Current speed |
| 4 | `health` | `float` | Current health (actual HP, not a ratio) |
| 5 | `ammo` | `float` | Current ammo (actual value, not a ratio) |
| 6 | `odf` | `string` | Current vehicle ODF |
| 7 | `has_target` | `bool` | `true` while the player's T-key target mode is on (tap to toggle, a small aim and tracking aid). `false` on collectors that predate the field. |
| 9 | `orientation` | `Quat` | Vehicle orientation, added for replay mode. Not read by the pipeline. |

### UnitDestroyed

Recorded when a unit is destroyed: a player vehicle, AI unit, structure or deployable. The engine also reports every crate or pod pickup as a destruction with `killer_team` 0.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick |
| 2 | `killer` | `uint64` | Steam64 of killer (0 if not a player) |
| 3 | `killer_team` | `uint32` | Killer's team slot. **`0` means the destruction had no real attacker.** The four-way classification (§8) uses it to spot powerup pickups disguised as destructions. |
| 4 | `killer_odf` | `string` | Killer's vehicle ODF |
| 5 | `victim` | `uint64` | Steam64 of victim (0 if not a player) |
| 6 | `victim_team` | `uint32` | Victim's team slot |
| 7 | `victim_odf` | `string` | Destroyed unit's ODF |
| 8 | `killer_handle` | `uint32` | Killer object's handle. Not read by the pipeline. |
| 9 | `victim_handle` | `uint32` | Destroyed object's handle. Copied to `kills.feed[].victim_handle` when non-zero. |

Every `UnitDestroyed` event passes through the four-way classification (real vehicle, powerup pickup, powerup or crate destruction, deployable destruction) before any kill aggregator touches it. Only real-vehicle destructions reach `kills.*`. See [§8 UnitDestroyed Classification & Powerup Economy](#8-unitdestroyed-classification-powerup-economy).

### UnitSniped

Recorded when a pilot is sniped.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick |
| 2 | `shooter` | `uint64` | Sniper's Steam64. Unreliable through about 2026-05-04 (see the erratum). |
| 3 | `shooter_team` | `uint32` | Sniper's team slot. **The pipeline takes sniper identity from this.** |
| 4 | `shooter_odf` | `string` | Sniper's vehicle ODF, usually a pilot ODF (`isuser*.odf`, `ispilo*.odf`, `fsuser*.odf`) |
| 5 | `victim` | `uint64` | Steam64 of the pilot victim. Always 0 through about 2026-05-04. |
| 6 | `victim_team` | `uint32` | Victim's team slot. **The pipeline takes victim identity from this.** |
| 7 | `victim_odf` | `string` | The vehicle the victim was piloting when sniped |

The April 2026 collector update added the shooter, victim and ODF fields. Older recordings carry only `tick`, and the other six fields read as protobuf defaults (zeros and empty strings).

**Collector-bug erratum (April 2026 to about 2026-05-04).** A copy-paste typo at `statsgate/statsgate/src/stat_client.cpp:273` called `set_shooter()` twice in `record_snipe()`:
- `shooter` was overwritten with the victim's Steam64 in nearly every event. It kept the real shooter only when the victim was not a tracked player, so neither value is reliable.
- `victim` was never written and stayed at the protobuf default `0`.
- The four slot and ODF fields (`shooter_team`, `shooter_odf`, `victim_team`, `victim_odf`) were always correct.

The pipeline ignores both wire Steam64s and derives identity from the slots in the `unit_sniped` branch of [`process_stats.py`](../scripts/process_stats.py): sniper = `slot_to_s64[shooter_team]`, victim = `slot_to_s64[victim_team]`, using the identity shim's slot map (on v1/v2, `header.teamnum_to_s64`). Fixed-collector recordings give the same output with no code change. A one-line warning prints during reprocess if a `shooter` Steam64 maps to a slot that is neither `shooter_team` nor `victim_team`.

### PickupPowerup

Recorded when a crate or pod is picked up. Collector builds from April 2026 emit it, and older recordings lack it.

| Field # | Field | Type | Description |
|---|---|---|---|
| 1 | `tick` | `uint32` | Game tick |
| 2 | `picker` | `uint64` | Steam64 of picker (0 if AI) |
| 3 | `picker_team` | `uint32` | Picker's team slot |
| 4 | `picker_odf` | `string` | Picker's vehicle ODF |
| 5 | `powerup_team` | `uint32` | Team that owned the powerup |
| 6 | `powerup_odf` | `string` | The collectible ODF (e.g. `apsnipvsr.odf`) |

Collector builds before 2026-04-30 also wrote a synthetic `UnitDestroyed` (with `killer_team == 0`) for each consumed powerup. Later builds skip it. Where it exists, the four-way classification (§8) suppresses it. `pickups.feed` comes from the `PickupPowerup` event, which carries the picker context, after a dedup gate for contact spam (§8). The match-global `match.has_pickup_data` flag is `true` when at least one `PickupPowerup` was seen.

### Player Identity

Players are identified by `uint64` Steam64 IDs. Where identity comes from depends on the schema era. `_build_identity_maps(header, schema, events)` in `scripts/process_stats.py` turns either source into the same three working dicts (`slot_to_s64`, `s64_to_slot`, `s64_to_nick`), so nothing downstream branches on schema.

**v1/v2: header maps.**

| Map | Type | Description |
|---|---|---|
| `s64_to_nick` | `map<uint64, string>` | Steam64 → display name |
| `teamnum_to_s64` | `map<int32, uint64>` | Slot (1-10) → Steam64 |
| `s64_to_teamnum` | `map<uint64, int32>` | Steam64 → Slot (reverse) |

**v3 and later: the tick-union roster.** The header maps are `reserved`, and the shim builds identity this way:

- **Participants** are the valid Steam64s on at least one `UpdateTick`. `header.players` is a nickname and first-seen-slot hint that the shim always compares with the tick union (never gating on header length), recording the result in `match.roster_qa` (`agreed` when the sets match).
- **Validity gate.** `_valid_steam64()` keeps IDs where `(s64 >> 32) == 0x01100001` (universe 1, individual account). The v3 collector also scans empty slots, whose garbage IDs fail this gate.
- **Ghosts and tick-only IDs.** A header name with 0 ticks is a ghost and is dropped (`roster_conflicts.reason: "no_tick_presence"`). A tick-only ID (empty header, or a late joiner the header missed) is added.
- **Slot placement is evidence-first.** Each active player sits at the majority-vote slot from the `team` field the engine stamps on every `DamageDealt`, `UnitDestroyed`, `UnitSniped` and `PickupPowerup`. `PlayerInfo.teamnum` records only the first slot seen, and pre-game lobby shuffles corrupt it, loudly (two full-match players contest one slot) or silently (a player lands on the wrong side and no conflict fires).
- **No-evidence players** (campod spectators) keep their roster-hint slot when it is free. When it is taken, `presence_share >= 0.25` (`ROSTER_OVERFLOW_MIN_SHARE`) moves them to the lowest free same-side slot, and lower presence drops. A tick-only ID with no slot hint drops as `tick_only_no_slot`.

Every resolution lands on `match.roster_conflicts` (`resolution`, `reason`, `assigned_slot`, `presence_share`, `evidence_events`). The raw roster survives verbatim on `match.roster` (`[{steam64, slot, nickname, valid}]`, before `ACCOUNT_REROUTES`, invalid entries included).

### Faction Resolution

Teams are set by slot convention: slots 1-5 are Team 1, slots 6-10 are Team 2. The faction a team plays (ISDF, Hadean or Scion) comes from the header race fields when they are set, otherwise from ODF votes ([§9](#9-team-faction-detection)).

### Source-Level Filters

The statsgate collector applies these before data reaches the pipeline:

- **Collision damage** (`DAMAGE_TYPE_COLLISION`) is never recorded.
- **Bullet events** are recorded only for recognized players: on v1/v2 those in the first-tick `s64_to_nick`, on v3+ any non-zero Steam64, so late joiners' shots record.
- **Header snapshot timing (v1/v2 only).** The identity maps were captured at the first tick. Players who joined or left later are not reflected, and players the host's first-tick scan missed are absent for good. v3's per-tick roster scan fixed this.
- **v3 collector data gaps (first batch, an upstream exu2 hook regression).** Zero `BulletHit` events, so `match.has_bullet_hit_data` is `false` and accuracy and range surfaces show an em dash. Zero `PickupPowerup` events (`has_pickup_data: false`). `UnitSniped` events blank except `tick`, which become tick-only snipe rows. The flags clear on their own once fixed collector builds ship.

---

## 3. Processing Pipeline

`scripts/process_stats.py` turns raw protobuf sessions into pre-computed JSON. The steps below follow one session from disk to output. The Developer Guide covers run order, flags and caching.

### Step 1: Session Discovery

`discover_sessions()` scans `data/sessions/` for submitter folders and collects every `.binpb.gz` file in each, paired with its submitter (the folder name). Folders sort case-insensitively and files by name. Unless `--no-sync` is passed, `sync_upstream()` first pulls the `statsgate/` clone and copies new recordings in. It never deletes or overwrites a file.

After every session is processed, `collapse_duplicate_recordings()` keeps one published match per game. Two recordings cluster when the map stem matches, the Steam64 rosters overlap by at least 0.8 Jaccard (`DUP_ROSTER_JACCARD`), and the shorter span shares at least 60% of itself with the longer (`DUP_OVERLAP_FRACTION`). The keeper is the latest wall-clock end (ends within 2 seconds tie, `DUP_END_TIE_SEC`), then the longer tick span, then the larger source file, then the earlier match id. The others are not published or rated.

- A discarded span that sits inside the keeper's, with 120 seconds of slack (`DUP_CONTAIN_SLACK_SEC`), is deleted: its file in `data/sessions/`, its per-match JSON and its replay.
- A discarded span that sticks out past the keeper keeps its raw file and is printed as a review line.

Either way the receipt `data/duplicate_recordings.json` is written first. Later runs rebuild the keeper's `also_recorded_by` from it, including after the raw file is gone, and `sync_upstream()` will not copy a removed raw file back.

### Step 2: Protobuf Parsing

`load_session()` decompresses each `.binpb.gz` file with `gzip.open()`, parses it into a `ClientStatSession`, and returns the session with its detected schema era. A file whose cached per-match JSON has the same `source_size_bytes` and `PIPELINE_VERSION` is reused without parsing (`load_cache_index()`). `--force` turns that cache off.

### Step 3: Weapon Name Resolution (ODF)

`build_weapon_name_resolver()` maps raw ordnance ODF strings to display names from `data/odf.min.json`. It strips `.odf` and tries these lookups in order. The first match wins:

| Priority | Lookup | Example |
|---|---|---|
| 1 | `WeaponClass.ordName` → `wpnName` | `chain_c` → `Chain Gun` (via `gchain_c`) |
| 2 | `DispenserClass.objectClass` → `wpnName` | Dispensed object → parent weapon |
| 3 | `TargetingGunClass.leaderName` → `wpnName` | Targeting-gun leader → parent weapon |
| 4 | Explosion mapping: a dispensed vehicle's `TorpedoClass.xplBlast` or `GameObjectClass.explosionName` → parent weapon | Explosion ODF → source weapon |
| 5 | Child-ODF reverse map (`build_child_odf_reverse_map()`, case-insensitive): mine blasts, impact explosions, charge levels → parent weapon | Child ODF → parent weapon |
| 6 | Fallback: raw ODF string minus `.odf` | `unknown_wpn.odf` → `unknown_wpn` |
| 7 | Empty ordnance: `"Unknown"` | (empty) → `Unknown` |

Within one match, ODFs that resolve to the same display name get the raw stem appended (`disambiguate_names()`), for example `Pulse (epulse)` and `Pulse (fpulse)`. Unit names follow the same rule.

### Step 4: Header / Roster Setup

`_build_identity_maps(header, schema, events)` produces `slot_to_s64`, `s64_to_slot` and `s64_to_nick` (rules under Player Identity in §2):
- **v1/v2:** copied from `header.teamnum_to_s64`, `header.s64_to_teamnum` and `header.s64_to_nick`.
- **v3 and later:** built from the valid-Steam64 union of `UpdateTick.players`, with evidence-first slot placement and every correction logged to `match.roster_conflicts`.

`nick_map` (slot → nickname) joins `slot_to_s64` with `s64_to_nick`. Slots 1-5 are Team 1 and 6-10 are Team 2.

### Step 5: Single-Pass Event Processing

The main loop in `process_match()` walks the event stream once. Before it, `_calibrate_damage_events()` measures PvP damage events per PvP bullet hit. Recordings before 2026-08-30 wrote each damage event once per game world (about 2.15 per hit), so when the ratio is at least 1.5 (`DAMAGE_DUP_MIN_R`) the loop multiplies every amount by `match.event_calibration.damage_scale` (1 / ratio) after the sentinel filter. Later recordings measure 1.0.

| Event | What It Contributes |
|---|---|
| `BulletInit` | Shot count per player×weapon, faction shot totals, global weapon shot totals, tick range |
| `BulletHit` | Hit count per player×weapon (PvP hits split out), faction and global hit totals, engagement range, tick range |
| `DamageDealt` (+ v1 `DamageReceived`) | Personal dealt/received, asset dealt/received, faction totals, rivalry matrix, weapon damage, `engagements`, ODF collection. The sentinel filter drops `amount > 1e6` events first ([§7](#7-sentinel-damage-filter)). |
| `UpdateTick` | 1 Hz samples for `positioning`, the full-rate replay track, and the `ResourceState` series for `economy` |
| `UnitDestroyed` | Four-way classification first ([§8](#8-unitdestroyed-classification-powerup-economy)). Real-vehicle destructions feed `kills.*`, the rest feed `pickups`, `powerup_destructions` and `deployable_destructions`. |
| `UnitSniped` | `snipes.feed`, `snipes.by_player`, `snipes.totals` and `match.snipe_count`, with slot-derived identity ([UnitSniped](#unitsniped)) |
| `PickupPowerup` | `pickups.feed` with picker context, `pickups.by_player`, `pickups.by_odf`, `pickups.totals` |
| `BuildEvent` | The `builds` feed and per-team production summaries, and constructor BUILD positions for `structures` |
| `PoolPlanted` | Extractor instances for `structures`, and `match.has_pool_plant_data` |

The loop reads one normalized damage event per damage instance (a v1 adjacent pair counts as one). The [attribution logic](#attribution-logic) in §2 decides where each value is credited.

### Step 6: Timeline Recomputation

After the main pass, a second loop over the damage events rebuilds the timeline from scratch, because `min_tick` is only known once every event has been seen.

- Buckets are `TIMELINE_BUCKET_SECONDS` (10) seconds wide.
- Each bucket sums the damage dealt in that window, in two parallel timelines: by player and by faction.
- Asset damage (shooter = 0) goes to the faction timeline only. A reattributed player-laid mine counts for the player who laid it.
- The sentinel filter ([§7](#7-sentinel-damage-filter)) and `damage_scale` apply here too, so the timeline drops exactly the same events as the per-match aggregates.

### Step 6b: Combat Engagements

The top-level `engagements` block merges damage between players into per-pair intervals for the 3D replay's attack lines (a red beam from shooter to victim and a red reticle on any player under attack). The damage loop builds it from the normalized `de_*` values, so it covers every schema era. Match-global, display-only and rating-inert: not in `match_contributions`, any rating or any career rollup. Present from `match.schema_version` 27. Older matches lack it, and the replay synthesizes lead-in intervals from the kill feed (`buildEngagementIndex()` in `_map-analysis/render/js/replay-data.js`).

- **Gate:** `shooter` and `victim` are both players, `shooter != victim`, and the amount is non-zero. The sentinel filter runs first, so `> 1e6` force-kills never enter.
- **Coalescing:** hits from the same `(shooter, victim)` within `ENGAGE_WINDOW_SEC` (2.0 s) extend one interval. A longer gap closes it, kept only if its total is at least `ENGAGE_MIN_DAMAGE` (40). Open intervals flush at match end.
- **Shape:** `engagements = {window_sec, min_damage, pairs: [{s, v, t0, t1, dmg}, ...], structure_pairs: [{s, vteam, vodf, vname, t0, t1, dmg, vhandle?}, ...]}`. `s` / `v` are canonical nicks (`nick_for_s64`, matching the leaderboard, kill feed and replay actors), `t0` / `t1` are seconds, `dmg` is the interval total. Both lists sort by `t0`.
- **`structure_pairs`** apply the same rules to a player hitting a building, or a gun tower with a non-zero `victim_handle`. They need the event-time `victim_odf`, so v1 matches have none. `vhandle` (gun towers only) keeps two towers of one type apart.

### Step 7: Derived Outputs

After event processing, the pipeline computes:

- **Match metadata:** ID (from `start_time`), map, date, duration, tick range, tick rate, player count, config mod, submitter, snipe count, team rosters, schema version, the `has_*_data` availability flags, terrain bounds, base-to-base distance, sentinel-damage telemetry
- **Leaderboard:** sorted by personal damage dealt (descending). Each entry includes personal stats (with PvP/PvE split), kills/deaths, asset stats, weapon breakdown and hit-target distribution
- **Faction totals:** aggregate dealt/received (with PvP/PvE split), shots/hits/accuracy per team
- **Rivalry matrix:** player-on-player damage grid (shooter name → victim name → damage)
- **Top rivalries:** top 5 bidirectional pairs by total mutual damage
- **Weapon meta:** per-weapon totals (damage, shots, hits, accuracy, user count)
- **Pickups, powerup destructions, deployable destructions:** per-match blocks from the four-way classification ([§8](#8-unitdestroyed-classification-powerup-economy))
- **Snipes:** feed, per-player and totals
- **Positioning:** the `positioning` block (heatmaps, distance metrics, activity score, T-key lock ratio, trail segments). See §5.
- **odf_map:** per-match raw-ODF → display-name lookup from every `*_odf` field in the event stream. See §5.
- **Sentinel damage telemetry:** `match.sentinel_damage = { count, total_amount, first_tick, last_tick }` ([§7](#7-sentinel-damage-filter))
- **Timeline:** labels (M:SS format) with damage arrays per player and per faction
- **Asset damage:** AI and structure damage by player and by faction
- **Kills:** kill leaderboard and kill feed (from `UnitDestroyed` events)
- **v4 and v5 blocks:** `economy`, `builds` and `structures`, plus `storyline` when a match has both economy and build data. See §5.
- **Other blocks:** `highlights`, `thug_supply`, `match.team_factions` (§9) and `match.winner` (§10)

### Step 8: Slim Per-Match Contributions

`_extract_contribution()` in `scripts/process_stats.py` cuts each match down to the fields that career and corpus totals need. All of them go into one `data/processed/match_contributions.json` dict keyed by `<match_id>.json`.

No cross-match aggregate is written to disk. The browser builds it with `VTAggregate.build(contributions, fileIds, elo, opts)` in [js/all-matches-aggregator.js](../js/all-matches-aggregator.js), the one JS aggregation exception. The Players hub picks `fileIds` from its period and format filters and passes faction, ship, weapon and role as `opts.rowFilter`. The Meta and ELO pages sum every contribution.

The result has the `{meta, career_stats, global_weapon_meta, global_rivalries}` shape of the retired `all_matches.json` (field tables in §5 "`match_contributions.json` + In-Memory Aggregate"). The aggregator prunes any `career_stats[]` row with `matches_played < MIN_CAREER_MATCHES` (`5`, overridable with `opts.minMatchesThreshold`) and filters `global_rivalries[]` to the kept names. Each contribution carries:

- **Match fields:** `id`, `map`, `date`, `duration_sec`, `submitter`, `player_count`, `match_format`, the `has_*_data` flags, `sentinel_damage_count`, `team_leaders`, `team_factions`, `winner` (`team`, `decided_by`), `commander_economy`, `perf_axes_version`, `highlight_awards`, `void`
- **Per-player rows (`leaderboard`):** `name`, `steam64`, `slot`, `team`, `is_commander`, the exclusion flags (`is_campod`, `is_low_activity`, `is_zero_damage`), `dealt`, `received` and their PvP / PvE / self splits, `asset_dealt`, `structure_dealt`, `shots_fired`, `shots_hit`, `kills`, `deaths`, `pickups`, `weapon_breakdown`, `loadout`, `per_ship_combat`, `activity_score`, `movement_band`, `path_length`, `target_lock_pct`, `perf_axes`
- **Match-level rollups:** `weapon_meta[]`, `rivalry_matrix`, `snipes_by_player`, `powerup_destructions_by_player`

---

## 4. Source → Display Mapping

Each datapoint on the per-match dashboard (`matches/index.html`) reads one field of `data/processed/<match_id>.json`, and each field comes from a raw source. The tables below trace both steps. The per-match player filter (`getFilteredData()` in `js/app.js`) narrows some surfaces and not others.

The tabs are For you (only when this browser follows a player in the match), Overview, Economy, Elo, Combat, Rivalries, Weapons & Accuracy, Movemint, Storyline and 3D Replay. Economy and Storyline render the `economy`, `builds`, `thug_supply` and `storyline` blocks (§5). The Elo tab joins `elo_history.json` and `elo_commander_history.json` (§11). The old All Matches career tables now live on the Players hub.

### Match Info Banner

`renderBanner()` and `renderMapBannerFields()` in `js/app.js` fill the card above the tabs from the unfiltered match. The match name and date sit on the picker trigger (`updateMatchPickerTriggers()`), and map details in the Map Info Modal. A void match (`match.void`) adds a banner saying it is excluded from ratings and career stats.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Match name (picker trigger) | manifest `name` | `resolve_match_name()`: the registry `title` with `XYZ: ` prefixes stripped, else the map file minus `.bzn` |
| Map and date (trigger sub-line) | `match.map`, `match.date` | `StatHeader.map` (shown only when it differs from the name) and `StatHeader.start_time` as an ISO datetime |
| Duration | `match.duration_sec` | `(max_tick - min_tick) / tick_rate` across all events, shown as `Nm Ns` |
| Players | `match.player_count` | `StatHeader.player_count`, else `len(nick_map)` |
| Submitted by | `match.submitter`, `match.also_recorded_by` | Parent folder name of the session file, plus `also <names>` for other submitters of the same game |
| Map thumbnail | `data/map-registry.json[key].image_path` → `data/maps/<map_file>.png` | 70×70 `<img>` in `#info-map-thumb-btn` with a `bi-zoom-in` overlay. Click opens the Map Info Modal. Hidden, like View Map Page, when the map is not in the registry |
| View Raw Data, View Map Page | links to `raw/?match=<id>` and `map/<key>/` | Raw Data Browser and per-map page |
| F9 Match Log | manifest `f9_row` | Link to [F9bomber's VSR game log](https://bz2stats.us/pages/vsr.html) when F9bomber also logged this game |
| Watch VOD | `data/external/match_videos.json` | One link, or a dropdown for several videos (§16) |

### Map Info Modal

The banner thumbnail opens it. `renderMapInfoModal()` in `js/app.js` rebuilds it on every banner render, so it always shows the current map. `getMapMeta()` merges three sources field by field: `match.terrain_bounds` for this match's terrain, `data/map-registry.json` for catalog fields (from the vendored `data/vsrmaplist.json` plus iondriver `getdata.php`), and `BZ2API.VSR_MAP_DATA` as the fallback. Rows with no value are left out. The title and a footer button open `map/<key>/` in a new tab.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Title | `data/map-registry.json[key].title`, else `match.name` | Registry title (iondriver first, vsrmaplist `Name` fallback), then the manifest name, then the bare map key |
| Description | `data/map-registry.json[key].description` | BOM stripped, run through `esc()`, line breaks as `<br>`. Shown in the left column under the image. iondriver `data.description` first, vsrmaplist `Description` fallback |
| Author | `data/map-registry.json[key].author`, else `BZ2API.VSR_MAP_DATA[key].author` | vsrmaplist `Author` |
| Canonical size | `data/map-registry.json[key].formatted_size`, else `data/map-registry.json[key].canonical_size`, else `BZ2API.VSR_MAP_DATA[key].size × 2` | `formatted_size` (vsrmaplist `Size.formattedSize`, e.g. `"1024x1024"`) as-is, otherwise `~Nm` |
| Canonical base-to-base | `data/map-registry.json[key].canonical_b2b`, else `BZ2API.VSR_MAP_DATA[key].baseToBase` | vsrmaplist `Size.baseToBase`, shown as `Nm` |
| Pools | `data/map-registry.json[key].pools` | Scrap-pool count (vsrmaplist `Pools`) |
| Loose scrap | `data/map-registry.json[key].loose` | vsrmaplist `Loose`. A value below 0 is the upstream sentinel and shows as `Unlimited` |
| Tags | `data/map-registry.json[key].tags` | vsrmaplist `Tags` split on commas (seen: `"popular"`, `"played"`), drawn as `.vt-map-info-tag` chips |
| Map file | `data/map-registry.json[key].map_file` | `<key>.bzn` in `<code>` |
| Mod | `data/map-registry.json[key].mod_resolved` | Linked to `https://steamcommunity.com/sharedfiles/filedetails/?id=<id>` when numeric |
| Team 1 / Team 2 name | `data/map-registry.json[key].net_vars.svar1` / `svar2` | iondriver only. vsrmaplist has no team names |
| Terrain size | `match.terrain_bounds` | `(max.x − min.x) × (max.z − min.z)` as `N × Nm`. "This match" section |
| Elevation | `match.terrain_bounds.max.y − min.y` | `min → max m`. "This match" section |
| Empirical base-to-base | `match.base_to_base_distance` | Spawn-centroid distance in this match. "This match" section |
| Source | `data/map-registry.json[key].attribution.source` | Contributing upstreams, e.g. `"iondriver.com / gamelistassets + battlezonescrapfield.github.io (vsrmaplist)"`. "Attribution" section |

### Outcome Card

The first Overview card (`#section-faction`) holds one panel per team, drawn by `renderFactionScoreboard()` in `js/app.js`. A closed Balonce & Elo fold under the panels holds the pre-match prediction and how it played out (`js/balonce-meter.js`). A single-player filter swaps the panels for the profile card. A multi-player filter narrows the combat totals only for a team with a selected player.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Roster chips | `match.teams[n]` | Commander (slot 1 or 6) first. Campod and idle rows (`is_campod`, `is_zero_damage`) are left out |
| Rating chips | `elo_history.json`, `elo_commander_history.json` | Pre-match VSR-T band on thugs (never a number), numeric VSR-C on the commander, via `VTBalonce.rosterRatings()`. Match-global |
| Faction badge | `match.team_factions[n]` | §9 |
| Winner trophy | `match.winner` | `decided_by` is `adjudicated`, `attested`, `clean_win` or `contested`, and the match is not void |
| Dealt | `faction_totals[n].total_dealt` | `faction_dealt` running total. Tooltip: `player_dealt` (`pvp_dealt` = the team's rivalry rows, `pve_dealt` = `player_dealt − pvp_dealt`) and `asset_dealt` (the team's AI units) |
| Rec | `faction_totals[n].total_received` | `faction_received` running total |
| Acc | `faction_totals[n].accuracy_est`, else `faction_totals[n].accuracy` | `~` marks the estimate. `accuracy` is `hits / shots` from `BulletInit` / `BulletHit` |
| Scrap / Spent / Loose | `economy.teams[n].scrap_income` / `scrap_outflow_gross` / `income_loose` | Only when `match.has_resource_data` is true. Match-global |

The received split (`player_received`, `pvp_received`, `pve_received`, `asset_received`) and the `shots` / `hits` counts are emitted (§5) but not drawn.

History: this card was the Faction Scoreboard, a grid of every `faction_totals` field.

### Player Leaderboard

`renderLeaderboard()` in `js/app.js` draws the Overview table. The player filter narrows the rows. Badges after the name explain rows left out of ratings (`Campod`, `Partial`, `Idle`, `Benched`), and a chip marks an account reroute (§10.3).

| Column | JSON Path | Computed From |
|---|---|---|
| Player | `leaderboard[].name` | `s64_to_nick[steam64]`, with the in-game nick under it when it differs |
| Team | `leaderboard[].faction` | `slot_to_faction(slot)`: slots 1-5 are Team 1, 6-10 are Team 2 |
| PvP | `leaderboard[].personal.pvp_dealt` | Sum of `rivalry_matrix[name]`: shooter and victim both players and not the same player. Includes friendly fire between humans |
| PvE | `leaderboard[].personal.pve_dealt` | `dealt − pvp_dealt − self_dealt`: damage to AI units and world props |
| Dealt | `leaderboard[].personal.dealt` | Sum of `DamageDealt.amount` where `shooter` is this player's Steam64. Equals `pvp_dealt + pve_dealt + self_dealt` within ±0.1 |
| PvP In | `leaderboard[].personal.pvp_received` | Column sum of `rivalry_matrix` for this victim. Excludes self-damage |
| PvE In | `leaderboard[].personal.pve_received` | `received − pvp_received − self_received` |
| Received | `leaderboard[].personal.received` | Sum of `DamageReceived.amount` where `victim` is this player's Steam64. Equals `pvp_received + pve_received + self_received` within ±0.1 |
| Net | `leaderboard[].personal.net` | `dealt - received` |
| Ratio | `leaderboard[].personal.ratio` | `dealt / received`. `null` (shown as ∞) when received is 0 and dealt is above 0 |
| Accuracy | `leaderboard[].personal.accuracy_est`, else `leaderboard[].personal.accuracy` | `~` marks the estimate. `accuracy` is `shots_hit / shots_fired` from bullet events. Em dash when `match.has_bullet_hit_data` is false and no estimate exists |
| Kills | `leaderboard[].kills` | Real-vehicle `UnitDestroyed` events with this player as killer (§8). Shown as `total (PvP/PvE)`, with `effective_pvp_kills` and `pvp_assists` in the tooltip |
| Deaths | `leaderboard[].deaths` | The same events with this player as victim, shown as `total (PvP/PvE)` |
| VSR-T | this match's `elo_history.json` delta | Verdict chip (Beat expectation, On par, Below expectation), never a number. Em dash when the match was not rated |
| Unit Dmg | `leaderboard[].assets.dealt` | Sum of `DamageDealt.amount` where `shooter = 0` and `team` is this player's slot |
| Movemint | `positioning.players[name].metrics.activity_score` | Score bar and movement band |
| Fav Weapon | `leaderboard[].personal.fav_weapon` | Weapon with the most dealt damage |
| # Wpns | `leaderboard[].personal.weapons_used` | Distinct ODFs with dealt damage |

`personal.self_dealt` / `self_received` (self-inflicted damage, such as Blink splash on the firing ship) have no column. They are the gap between Dealt and PvP plus PvE, and read 0 before `match.schema_version` 8.

The Assets tab is gone. Owned-unit damage shows as Unit Dmg here and in the Outcome card's Dealt tooltip. `asset_damage.by_player` and `asset_damage.by_faction` are still emitted (§5), but no card draws them.

### Combat Tab: Timeline Chart

The Combat Timeline card plots damage over time with a Players / Teams toggle. Drag zooms to a time range, Shift+drag pans, and a reset button restores the full match.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Time labels | `timeline.labels` | `TIMELINE_BUCKET_SECONDS` (10, also `timeline.bucket_seconds`) buckets: `bucket_index * 10` as `M:SS` |
| Player series | `timeline.by_player[name]` | Damage dealt per bucket by each player. The player filter narrows it |
| Team series | `timeline.by_faction[n]` | Damage dealt per bucket by team, asset damage included. Not narrowed |

### Combat Tab: Weapon Meta Chart

The top 15 weapons by `total_damage`, with share and accuracy in the tooltip. Under any player filter, `js/app.js` rebuilds `weapon_meta` from the filtered rows' `weapon_breakdown`.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Weapon name | `weapon_meta[].weapon` | ODF → display name via the resolution chain |
| Bar length | `weapon_meta[].total_damage` | Sum of `DamageDealt.amount` per ODF (all players) |
| Tooltip accuracy | `weapon_meta[].accuracy_est`, else `weapon_meta[].accuracy` | `accuracy` is `total_hits / total_shots`, from `BulletHit` and `BulletInit` counts per ODF |

### Combat Tab: Kill Feed

The player filter narrows the feed, and a search box filters it by text. The win marker reads `currentData.match.winner`, so no filter moves it.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Kill entries | `kills.feed[]` | `UnitDestroyed` events: `{ tick, killer, killer_odf, victim, victim_odf }` plus in-game nicks. ODF chips resolve through `odf_map` and link to the ODF Browser |
| Timestamp | derived from `tick` | `(tick - min_tick) / tick_rate` as `M:SS` |
| Assists | `kills.feed[].assists` | Non-finisher contributors and damage share (`match.schema_version` 13) |
| `pilot` and `mine` badges | `kills.feed[].is_pilot_victim`, `kills.feed[].killer_via_mine` | `pilot`: on-foot pilot kill, not counted (§8.1). `mine`: kill moved from a laid mine to the player who flew its carrier |
| Win marker | `match.winner.decided_at_tick` | Divider at that tick when a team won |

### Combat Tab: Vehicle Destruction Breakdown

Match-global.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Vehicle names | `kills.by_vehicle[].name` | `prettify_odf`: weapon ODFs through the `Weapon.*` chain, everything else through `GameObjectClass.unitName` in any ODF DB category (`Vehicle`, `Building`, `Powerup`, `Pilot`, `Ordnance`), a title-cased stem as last resort. Same-name collisions (including `_vsr` siblings) show as `Name (raw_stem)` |
| Destruction count | `kills.by_vehicle[].count` | Count of `UnitDestroyed` events per `victim_odf`, minus `VEHICLE_DESTRUCTION_IGNORE_ODFS` |

### Combat Tab: Snipe Feed

The card hides when `snipes.feed` is empty. The player filter narrows it on sniper or victim.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Snipe entries | `snipes.feed[]` | `UnitSniped` events: `{ tick, sniper, sniper_in_game_nick, sniper_odf, victim, victim_in_game_nick, victim_odf }`. Names come from the `shooter_team` / `victim_team` slots, which works around the collector's `shooter` / `victim` Steam64 bug (see [`§ UnitSniped`](#unitsniped)). Older sessions carry only `tick`, so their rows show no ODFs |

`snipes.by_player` (`{ name, count }`) and `snipes.totals` (`{ total, team_1, team_2 }`) are emitted but not drawn.

### Powerup Destructions

No card draws `powerup_destructions` (real `UnitDestroyed` events on a known powerup with `killer_team != 0`, §8). Its `by_player` counts feed the Pod Goblin card in Match Highlights, and the contribution field `powerup_destructions_by_player` feeds the career `career_pod_goblin` card.

History: the Combat tab had a Powerup Destruction Breakdown card for this block.

### Player Performance Radar (spiderweb)

`renderPlayerRadar()` in `js/charts-radar.js` draws an eight-axis chart in single, compare and team modes (homes below). Every axis is scaled to 0-100, and higher is always better. Each card's info icon (`<i class="bi bi-info-circle">` with `data-vt-radar-info="per-match"`) shows the same axis copy, built by `buildRadarInfoTooltipHtml(mode, careerScale)`.

| Axis | Source field | Normalizer | Tooltip content |
|---|---|---|---|
| Damage Dealt | `leaderboard[].personal.dealt` | Highest `dealt` in view | Raw damage |
| Accuracy | `leaderboard[].personal.accuracy_est`, else `leaderboard[].personal.accuracy` | Already 0-1 | Percentage |
| Kills | `leaderboard[].kills` | Highest `kills` in view (floor 1) | Raw count and K/D |
| Survivability | `dealt / received` (damage trade) and `kills / deaths` (K/D) | `0.6 × clip(ratio, ratioP95) + 0.4 × clip(kd, kdP95)`, each ratio clipped at the 95th percentile of engaged players. A zero denominator clips that part to 1.0 | Damage trade and K/D |
| Mobility | `positioning.players[name].metrics.activity_score` | `/ 100` | Score and movement band. "Mobility: no position data" when `positioning.has_position_data === false` |
| Weapon Diversity | `leaderboard[].personal.weapons_used` | Highest `weapons_used` in view (floor 1) | Count and `fav_weapon` |
| PvP Share | `personal.pvp_dealt / personal.dealt` | Already 0-1 | PvP dealt and PvE dealt |
| T-Key Usage | `positioning.players[name].metrics.target_lock_pct` | Already 0-1 (absolute, no normalizer) | `T-Key NN.N%` when `positioning.has_target_lock_data === true`, otherwise "T-Key: no data" |

Survivability measures how efficiently a player trades, not how little damage they took. Damage trade gets 60% because it is continuous, while K/D is an integer count with less information per match. The p95 clip stops one outlier (a player who took almost no damage) from squashing everyone else.

Code: `_safeRatio`, `_percentile`, `_finiteMean`, `_clipNorm`, `_compositeSurvivability`, and the norm builders `_computeRadarAxes` (single, compare), `_computeFactionNorms` (team) and `_computeCareerNorms` (career).

| Mode | Home | Data source | Pair selection |
|---|---|---|---|
| single | Overview profile card, shown when the player filter selects one player | Unfiltered `currentData`, so the ghost median reflects the whole roster | The selected player |
| compare | Rivalries tab (`#section-rivalry-radar`) | Client-filtered `data` | A Top Rivalries card (default `top_rivalries[0]`) or **Pick players**. On a filter change the pair falls back to the first visible `top_rivalries[]` entry |
| team | Combat tab, Team Performance (`#section-faction-radar`) | Client-filtered `data` | `faction_totals` plus each team's rows. Accuracy is `faction_totals[n].accuracy`, Weapon Diversity the mean `weapons_used`. Mobility and T-Key Usage average members with positioning data. The p95 is the larger team's ratio |
| career | Not drawn | `career_stats[]` | The `mode: 'career'` branch (Survivability shrunk toward the league mean with a 10-match prior) still runs, but no page calls it. Players hub radars use the **10 descriptive lobby-z axes** (`career_stats[].perf_axes`, `js/perf-ui.js::renderRadar`) |

**Empty states:** "No player data for current selection." with no players in view, "Pick two different players to compare." when compare gets one name twice (one polygon is drawn), and "No faction data for current filter." in team mode with neither team in view.

History: Survivability used to be `1 − received/max(received)`, which at career scope mostly measured how few matches a player had. The All Matches Career Radar card (Totals | Per match toggle) retired with that view.

### 3D Replay Tab

`renderReplayTab()` in `js/app.js` embeds `_map-analysis/render/replay.html?match=<id>` in an iframe. The viewer fetches `data/processed/<match_id>.json` itself, so the player filter never reaches it. It needs `positioning.has_position_data` and the map's stem in `data/render/_manifest.json`, otherwise the tab says "3D replay not available" and why. Coming back to the tab keeps the playhead. A `?t=<tick>` link, or a Storyline beat through `window.vtOpenReplayAtTick(tick)`, reloads it at `?t=<sec>`.

| Displayed | JSON Path | Notes |
|---|---|---|
| Terrain, sky, props | `data/render/<stem>.3d.json`, `.sky.json`, `.props.json` | Map extracts, not match data |
| Player movement | `positioning.players[name].trail` | Replaced by the native-rate sidecar `data/processed/replay/<match_id>.bin.gz` when it exists (§5) |
| Ship each player flies | `positioning.players[name].ship_timeline` | Matches before `match.schema_version` 25 fall back to kill, pickup and snipe events |
| Attack lines | `engagements.pairs[]` | Matches before `match.schema_version` 27 fall back to kill-feed lead-ins |
| Buildings and pools | `structures.instances[]`, `builds.feed[]` | |
| Event feed and scrap meters | `kills.feed`, `snipes.feed`, `pickups.feed`, `builds.feed`, `storyline.beats`, `economy` | |
| Names and teams | `odf_map`, `match.team_factions`, `leaderboard[]` | |

History: this tab was a 2D player that animated `timeline.by_player` / `timeline.by_faction` with a running leaderboard and kill markers. The 3D replay replaced it.

### Rivalries Tab: Damage Heatmap

The player filter narrows it to the selected players' rows and columns.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Cell values | `rivalry_matrix[shooter][victim]` | Sum of `DamageDealt.amount` where both `shooter > 0` and `victim > 0` |

### Rivalries Tab: Top Rivalry Cards

The top 5 pairs by total mutual damage, ties broken by name. Clicking a card loads the pair into the Rivalry Comparison radar.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Player A / B | `top_rivalries[].a` / `.b` | Alphabetically sorted pair |
| A → B damage | `top_rivalries[].a_to_b` | Directional damage from A to B |
| B → A damage | `top_rivalries[].b_to_a` | Directional damage from B to A |
| Total | `top_rivalries[].total` | `a_to_b + b_to_a` |

### Rivalries Tab: Kill Rivalry Heatmap

| Displayed | JSON Path | Computed From |
|---|---|---|
| Cell values | `kills.kill_rivalry_matrix[killer][victim]` | Count of `UnitDestroyed` events where both `killer > 0` and `victim > 0` |

### Weapons & Accuracy Tab

Every card reads the filtered leaderboard. One PvP / PvE / Both toggle drives the Range column and the Weapon Engagement Range card.

| Displayed | JSON Path | Computed From |
|---|---|---|
| Per-Player Weapon Breakdown | `leaderboard[].weapon_breakdown` | Dealt damage per player, stacked for the top 8 `weapon_meta` weapons. The rest fold into a gray Other segment |
| Accuracy & Range: Fired, Hit | `leaderboard[].personal.shots_fired/shots_hit` | `BulletInit` / `BulletHit` counts. Hit is an em dash when `match.has_bullet_hit_data` is false |
| Accuracy & Range: Accuracy | `leaderboard[].personal.accuracy_est`, else `leaderboard[].personal.accuracy` | `~` marks the estimate |
| Accuracy & Range: Range | `leaderboard[].personal.distance_buckets` | Close / mid / long / extreme fingerprint for the channel |
| Accuracy & Range: Envelope | `weapon_breakdown[w].range_pct_hist`, `match.distance_pct_bin_edges` | `weaponEnvelopePct()` in `js/charts.js`: weapon-weighted mean % of max range. Rows sort by it |
| Accuracy & Range: T-Key | `positioning.players[name].metrics.target_lock_pct` | From the unfiltered positioning block. Em dash when `match.has_target_lock_data` is false |
| Weapon Engagement Range | `weapon_breakdown[w].range_hist` / `range_pct_hist`, `match.distance_bin_edges`, `match.weapon_ranges` | `renderWeaponRange()`, meters or % of max. Hidden unless `match.bullet_hit_distance.with_distance > 0` |
| Weapon Accuracy Ranking | `weapon_meta[].accuracy_est`, else `weapon_meta[].accuracy` | Top 12 weapons with at least 10 `total_shots`. Empty state without BulletHit data |

`leaderboard[].hit_targets` (victim name → `{ hits, damage }`) has no card of its own. The Overview profile card lists the top 3 as Most Hit.

### Players Hub: Career Leaderboard

The Players hub (`/player/`, `js/players-hub.js`) shows it on the Leaderboards tab. It reads `career_stats[]` from `VTAggregate.build()` over `match_contributions.json`, scoped by the hub filter bar, and lists players with `meta.min_career_matches` (5) or more matches in scope. Column pills switch between Per match (default, sorted by dealt per match), Totals and All. Per-match columns divide by `matches_played`.

| Column | JSON Path | Computed From |
|---|---|---|
| Player | `career_stats[].name` | Player nickname |
| Matches | `career_stats[].matches_played` | Matches in scope containing this player |
| PvP, PvE | `career_stats[].total_pvp_dealt`, `career_stats[].total_pve_dealt` | Summed `personal.pvp_dealt` / `personal.pve_dealt` |
| Dealt | `career_stats[].total_dealt` | Sum of `personal.dealt` |
| Received | `career_stats[].total_received` | Sum of `personal.received` |
| Net, Ratio | derived | `total_dealt − total_received`, `total_dealt / total_received` |
| Accuracy | `career_stats[].overall_accuracy_est`, else `career_stats[].overall_accuracy` | `total_shots_hit / total_shots_fired` across matches |
| Kills, Deaths | `career_stats[].total_kills`, `career_stats[].total_deaths` | Summed `kills` / `deaths`, with the PvP / PvE split |
| Unit Dmg | `career_stats[].total_asset_dealt` | Sum of `assets.dealt` |
| Movemint | `career_stats[].mean_movement_score` | Mean of match-relative scores, so approximate |
| Fav weapon | `career_stats[].fav_weapon` | Highest total dealt |
| # Wpns | `career_stats[].weapon_breakdown` | Distinct weapons |

### Players Hub: Global Rivalries

| Displayed | JSON Path | Computed From |
|---|---|---|
| Global rivalries table (Highlights tab) | `global_rivalries[]` | Top 10 bidirectional pairs by total damage in scope, from the summed `rivalry_matrix` |

The aggregator still builds `global_weapon_meta[]`, but no page draws it.

History: both tables, and a global weapon chart, sat on the removed All Matches view of the match dashboard. The weapon chart was dropped.

### Movemint Tab

The pill reads Movemint, while the pane and slug stay `positioning` (`#tab-positioning`, `?tab=positioning`). `renderPositioningTab()` in `js/app.js` shows `#section-positioning-empty` instead of the cards when `positioning.has_position_data` is false. Otherwise `js/positioning-charts.js` draws the cards from the `positioning` block (§5).

| Displayed | JSON Path | Computed From |
|---|---|---|
| Movemint Leaderboard | `positioning.players[name].metrics.{activity_score, movement_band, mean_dist, max_dist, path_length, time_in_base_pct}` | Sortable rows. Hover shows Area covered (`convex_hull_area`), First leave (`time_to_first_leave_sec`), Returns to base (`return_to_base_count`), P95 distance (`p95_dist`) |
| All Players Heatmap (combined) | Sum of `positioning.players[*].heatmap_grid_xz` | Grid-native canvas, no map image. One spawn marker per team at `team_base[n].centroid` (blue = Team 1, red = Team 2). Cell hover shows visits and the top 3 contributors. Compass rose and `~Nm per cell` scale |
| Per-Player Movemint Heatmaps grid | `positioning.players[name].heatmap_grid_xz` | Small multiples on a shared p95 intensity scale, so brightness means the same on every card. Team-colored cells, enemy spawn muted |
| Time by Distance Band ring histogram | `positioning.players[name].trail` + `base_separation` | Share of 1 Hz samples within 5% (Inner Base), 15% (Outer Base) and 35% (Front Line) of `base_separation` from spawn, else Deep Push |

All heatmaps share one crop (the squared bounding box of every visited and spawn cell), so they fill their cards and stay comparable. The player filter narrows `positioning.players` for every card except the combined heatmap, which keeps both teams' spawn markers.

History: the tab used to carry a Distance from Spawn chart (team median and p25-p75 band, plus all-players, focused and smoothed modes) and trail polylines broken at `trail.segments`.

### Match Picker and Gallery

A bare `/matches/` visit shows the picker inline as the match gallery (`mountPickerIn()`). With a match open, the same nodes move into `#match-picker-modal` in `matches/index.html`, opened from the banner trigger. State lives in `pickerState` in `js/app.js` and persists in `sessionStorage` under `vt.picker.filters.v2` (one-shot v1 migration on first read). `applyPickerFilters()` only hides and sorts match cards. It never re-aggregates career stats.

| Facet | UI control | Source |
|---|---|---|
| Free-text search | Search input | `buildEntrySearchBlob()`: `name`, `map`, submitters, date, `team_leaders` (commander names), the full `players[]` roster, and "F9bomber" on F9 entries |
| Sort | Dropdown | Newest (default) / Oldest / Longest / Shortest / Most players / Fewest players / Map A-Z |
| Duration | Single-select chips | Any · `<10m` · `10–20m` · `20m+` |
| Has VOD | Single-select chips | Any / Has VOD / No VOD, joined against `data/external/match_videos.json` |
| Source | Single-select chips | Any / Recorded / F9bomber. F9bomber entries are rated games [F9bomber](https://f9bomber.com) logged that we never recorded (`data/processed/f9_games.json`) |
| Faction | Two selects | Unordered pair, Any vs Any, codes `i` / `f` / `e` |
| Format | Multi-select chips | `1v1` / `2v2` / `3+v3+` / `Other` from manifest `match_format`, with counts |
| Player count | Multi-select dropdown | Distinct manifest `active_player_count` values (falls back to `player_count`) |
| Submitter | Multi-select chips | Distinct values from `manifest[i].submitter` |
| Players (full roster) | Multi-select chips with own search, collapsed by default | Union of every match's `manifest[i].players[]`. Two toggles modify the predicate: |
| Match-mode | Segmented toggle | `Any of these` (default) · `All of these` |
| Role | Segmented toggle | `Any role` (default) · `Commander` (in the match's `team_leaders`) · `Thug` (in `players[]` but not `team_leaders`) |

Facets AND-combine with each other and with the search.

History: the picker used to re-aggregate the All Matches view (`scheduleAllMatchesReaggregate()`) and pin an All Matches card above the grid. Both went with that view.

### URL Parameters & Live Sync

Match, filter and tab state is shareable as query parameters. `syncUrl()` writes them only while Live Sync (`bi-broadcast`) is on: on by default, off only when `localStorage` `vt-url-sync` is `'false'` (a one-time `vt-url-sync-default-on-v1` migration switched everyone on). Share (`bi-link-45deg`) copies `buildShareUrl()` either way. Both sit in the Settings gear. `syncPickerUrl()` writes picker keys on every picker change, gate or not. The filter bar's Persist across matches checkbox is a separate preference (`vt-filter-persist`).

| Param | Values | Notes |
|---|---|---|
| `match` | match ID (e.g. `2026-04-16T01-27-48`), `latest`, `f9-<row>`, or `all` | Omitted: the gallery, or the newest non-void match when another per-match key is present. `latest`: the newest non-void match. `f9-<row>`: an F9bomber game we never recorded, forwarded to its recording if one superseded it. `all` (retired aggregate): the gallery, picker keys kept. Unknown ID: the not-found panel |
| `filter` | `all` \| `team` \| `player` | Omitted or `all` means no filter |
| `team` | `1` \| `2` | Only valid when `filter=team` |
| `players` | comma-separated names or Steam64 IDs | Only valid when `filter=player`. Tokens matching `/^\d{16,}$/` resolve against `leaderboard[].steam64`, others case-insensitively against `leaderboard[].name`. Unresolved tokens are dropped silently |
| `tab` | `you`, `overview`, `economy`, `elo`, `combat`, `rivalries`, `weapons`, `positioning`, `storyline`, `replay` | Omitted on Overview. A slug whose pill is hidden (e.g. `economy` on a pre-v4 match) falls back to Overview. With `match=all`, `tab=commanders` / `players` / `meta` redirect to `player/?tab=commanders`, `player/?tab=trends` and `meta/` |
| `t` | raw tick (uint32) | One-shot 3D Replay seek from the Raw Data Browser's events-table row click. Forces `tab=replay` when no `tab` is given. Consumed once on load: the tick becomes seconds and the replay iframe boots at `?t=<sec>` |
| Picker keys | `q`, `dur`, `cnt`, `fmt`, `sub`, `roster`, `mode`, `role`, `sort`, `vod`, `fac`, `vs`, `src` | Hydrate `pickerState`. Written only when not default |

Edge cases (Share fallback on insecure pages, Live Sync turned on mid-session, an unknown match ID) are in [DEVELOPER_GUIDE.md §6](../DEVELOPER_GUIDE.md).

---

## 5. Output JSON Reference

The pipeline writes these files to `data/processed/`. Numbers are pre-rounded: 1 decimal place for damage amounts, 3 for ratios and accuracy, 2 for the damage ratio.

### matches.json (Manifest)

An array with one summary per published match, sorted by date. The `/matches/` gallery and the match picker are built from it.

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Match ID from the start time (`YYYY-MM-DDTHH-MM-SS`) |
| `name` | `string` | `data/map-registry.json[<key>].title` with each leading `XYZ: ` prefix stripped (`"ST: VSR: TVD: Ebola"` → `"Ebola"`), else the raw filename minus `.bzn`, case kept. `resolve_match_name()` in `scripts/process_stats.py` |
| `file` | `string` | Per-match JSON filename |
| `map` | `string` | Raw map name from the header |
| `date` | `string` | ISO datetime from `start_time` |
| `duration_sec` | `number` | Match duration in seconds |
| `player_count` | `number` | Raw occupied-slot count (`StatHeader.player_count`, or `len(nick_map)` after the identity shim), campod and partial players included. The per-match banner shows it. The rating gate does not read it: `scripts/elo.py` counts non-campod leaderboard rows |
| `active_player_count` | `number` | Named `leaderboard[]` rows with `is_campod`, `is_low_activity` and `is_zero_damage` all false. Drives the picker's player badge, count filter and player sort. Not a rating input |
| `match_format` | `string` | `1v1` / `2v2` / `team` / `other` from `scripts/match_format.py` (§19). Drives the picker's Format facet. Not a rating flag |
| `submitter` | `string` | Submitter of the recording we kept |
| `also_recorded_by` | `string[]` | Other clients that recorded the same game, in credit order. Absent with one recording. The picker's submitter chips match it too |
| `team_leaders` | `object` | `{ "1": { name, s64 }, "2": { name, s64 } }`, the slot 1 and slot 6 occupants. The picker's Role facet counts a name here as the commander and anyone else as a thug |
| `team_factions` | `object` | Copy of `match.team_factions` (`{}` when missing) |
| `winner_decided_by` | `string` | `match.winner.decided_by`, or `"unclear"` when the match has no winner block |
| `winner_adjudicated` | `boolean` | `true` once a human signed off on the outcome (from v16) |
| `winner_team` | `number \| null` | `1` or `2` when `match.winner.team` is a team, `null` for draw, cancelled and unclear. The picker draws a `--kb-warning` ring on that commander's dot |
| `players` | `string[]` | Unique display names from the match's `leaderboard[]`, sorted case-insensitively. Feeds the picker's free-text search (`buildEntrySearchBlob` in `js/app.js`) |
| `has_position_data` / `has_target_lock_data` / `has_pickup_data` / `has_bullet_hit_data` / `has_resource_data` / `has_build_data` / `has_pool_plant_data` | `boolean` | Copies of the `match` flags of the same name. `has_position_data` drives the picker thumbnail and Positioning-tab gating |
| `void` | `boolean` | `true` when the operator voided the match (`v` on the outcome prompt). It stays in the picker. Ratings, career totals and map counts skip it |
| `f9_row` | `number` | Row id when [F9bomber](https://f9bomber.com) also logged this game (§15). Absent otherwise. Display only |

### Per-Match JSON

`data/processed/<match_id>.json` holds one match. Each top-level key has its own heading below.

#### `match`

Identity, timing, availability flags and roster audit for the match. Match-global.

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Unique match ID |
| `source_file` | `string` | Source `.binpb.gz` filename |
| `source_size_bytes` | `number` | Size of that file when processed. With `submitter` and `source_file` it is the incremental cache key (`load_cache_index()`) |
| `pipeline_version` | `number` | `PIPELINE_VERSION` that wrote the file. A cached file with a different value is reprocessed from raw |
| `submitter` | `string` | Submitter of the recording we kept |
| `also_recorded_by` | `object[]` | One `{submitter, source_file, duration_sec}` row per other client that recorded this game. Absent with one recording. Rebuilt every run from `data/duplicate_recordings.json`, so the credit outlives the deleted raw file. The manifest copies the names |
| `map` | `string` | Raw map name |
| `date` | `string` | ISO datetime |
| `duration_sec` | `number` | Duration in seconds |
| `tick_range` | `[number, number]` | `[min_tick, max_tick]` across all events |
| `tick_rate` | `number` | Simulation ticks per second |
| `player_count` | `number` | Raw occupied-slot count, same as the manifest |
| `config_mod` | `string` | Server configuration mod (`StatHeader.active_config_mod`) |
| `snipe_count` | `number` | Number of `UnitSniped` events |
| `teams` | `object` | `"1"` and `"2"`, each an array of roster entries (shape below the table) |
| `team_leaders` | `object` | Same as the manifest |
| `team_factions` | `object` | `{ "1": { code, name } \| null, "2": { code, name } \| null }`. `code` is `"i"` (ISDF), `"e"` (Hadean) or `"f"` (Scion). `null` for a team with no signal (sandbox, pure AI, corrupt match). From v3. Algorithm: [Team Faction Detection](#9-team-faction-detection) |
| `has_position_data` | `boolean` | `true` when the session contained `UpdateTick` events. Mirrors `positioning.has_position_data`. Gates the Positioning tab |
| `has_target_lock_data` | `boolean` | `true` when any `PlayerState.has_target=true` sample was seen. Mirrors `positioning.has_target_lock_data`. Tooltips use it to tell "no T-key data" from "0% lock" |
| `has_pickup_data` | `boolean` | `true` when the match has at least one `PickupPowerup` event. `false` on sessions recorded before the collector added the event |
| `has_bullet_hit_data` | `boolean` | `true` when any `BulletHit` was recorded. `false` on the first v3-collector batch, which recorded none, so accuracy surfaces show an em dash instead of 0%. From v15. Absent means `true` |
| `has_resource_data` | `boolean` | `true` when the session carried per-tick `ResourceState` (proto v4). Gates `economy` and every economy surface. From v17. Absent means `false`, unlike `has_bullet_hit_data`, because legacy files lack the data. Mirrored on the manifest and contributions |
| `has_build_data` | `boolean` | `true` when the session carried `BuildEvent` telemetry. Gates `builds`. From v17. Absent means `false`. Mirrored on the manifest and contributions |
| `has_pool_plant_data` | `boolean` | `true` when the recording emitted `PoolPlanted` (proto v5). From v34. Absent means `false`. Mirrored on the manifest, not in contributions |
| `void` / `void_reason` | `boolean` / `string` | Only on a match the operator voided (`v` on the outcome prompt): `true` and `"operator void"`. The winner is kept. Ratings, career totals, commander records and map counts skip the match |
| `schema_version` | `number` | Per-match output contract, currently `37`. Bumped only when an output-shape change ships. Absent means legacy data. Each field notes the version that added it, and the comment above `"schema_version"` in `scripts/process_stats.py` lists every version |
| `event_calibration` | `object` | From v32. `{r_by_weapon, r_lobby, ref_hits, source, damage_scale, dup_era, hits_est_source}`. `r` is damage events per human `BulletHit` (per weapon, and the lobby median). `damage_scale` is `1/r` when `r >= DAMAGE_DUP_MIN_R` (1.5, `dup_era`), undoing the per-world damage duplication in recordings before 2026-08-30. `hits_est_source` (`wire` / `damage_events` / `fallback`) says where reconstructed hits come from. Method: Developer Guide §13.7.7 |
| `terrain_bounds` | `object \| null` | 3D `{min:{x,y,z}, max:{x,y,z}}` from `StatHeader.terrain_*` (+X East, +Y Up, +Z North). Mirrors `positioning.terrain_bounds`. `null` on sessions recorded before the header carried it |
| `base_to_base_distance` | `number \| null` | Raw horizontal distance between the Team 1 and Team 2 spawn centroids, unlike the floored `positioning.base_separation`. `null` when either team has no players. Mirrors `positioning.base_to_base_distance` |
| `sentinel_damage` | `object` | `{ count, total_amount, first_tick, last_tick }` for engine sentinels dropped by the `> 1e6` filter. `count` is logical damage records (a v1 DamageDealt + DamageReceived pair counts once), `total_amount` sums the dealt-side amounts. Zeros and `null` ticks on a clean match. See [§7](#7-sentinel-damage-filter) |
| `roster` | `array \| null` | From v15. Raw v3 `PlayerInfo` passthrough `[{steam64, slot, nickname, valid}]`, invalid empty-slot entries included (`valid: false`), before `ACCOUNT_REROUTES`. `null` on v1/v2. `nickname` is the wire value, so a collector-host GetName bug can leave `'Unknown'` here while `in_game_nick` is `null` |
| `roster_conflicts` | `array` | Identity-shim audit, `[]` when header and ticks agree and no slot correction fired. Each entry has a `reason` (from v23): `no_tick_presence` / `tick_only_no_slot` / `roster_hint_mismatch` / `evidence_collision` / `slot_occupied` / `low_presence` / `no_free_team_slot` |
| `roster_qa` | `object \| null` | From v23. Header-vs-tick-union check on every match: `{header_valid, tick_union, ghosts_dropped, tick_only_added, max_tick_players, agreed}`. `agreed` is true when the valid header Steam64 set equals the `UpdateTick` union, and the console stays quiet then. `null` before v3. Gate: `_investigation/check_roster_tick_union.py` |

Each `teams` roster entry is `{ slot, player_id, name, steam64, in_game_nick }`. `in_game_nick` is `null` when it matches the canonical name (case-insensitive) or is the collector-host placeholder `'Unknown'` (`PIPELINE_VERSION` 43+).

Other `match` keys are documented with their feature: `winner` and `game_outcome` (§10), `proto_schema_version` and `shutdown_requested` (§10.1), `bench` (§10.2, present only when a terminal bench fires), `account_reroutes` (§10.3), and `bullet_hit_distance`, `distance_bin_edges`, `distance_pct_bin_edges`, `weapon_ranges` and `mine_attribution` (the notes under `match_contributions.json` below).

History: v28 dropped death-tick `(0,0,0)` position placeholders. v27 added the top-level `engagements` block, v26 `trail.target[]` and `trail.speed[]`, v25 `positioning.players[name].ship_timeline`, v3 `match.team_factions` and `match.winner`, and v2 the top-level `highlights` block. Bumps that changed a block below are in that block's History.

#### `economy`

Team scrap telemetry from proto v4 `ResourceState`: 1 Hz series for the charts, plus summary scalars computed at the full tick rate before downsampling. Present from `match.schema_version` 17, and only when `has_resource_data` is true. Match-global.

| Field | Type | Description |
|---|---|---|
| `has_resource_data` | `boolean` | Always `true` when the block exists |
| `sample_rate_hz` | `number` | Stored-series rate, `ECON_SAMPLE_RATE_HZ` (1). Summary scalars use every tick |
| `ticks[]` | `number[]` | Shared tick axis for the per-team series |
| `loose_bucket_sec` | `number` | Grain of `teams{n}.loose_buckets`, `ECON_LOOSE_BUCKET_SEC` (60 s). The Economy tab sums adjacent buckets into longer windows. From v36 |
| `teams{1,2}.scrap[]` / `max_scrap[]` / `pool_count[]` / `upgrade_count[]` | `(number\|null)[]` | 1 Hz series on `ticks[]` (chart source). `null` where that team had no `ResourceState` on the sampled tick |
| `teams{n}.commander` | `object` | `{name, s64}` from `team_leaders` |
| `teams{n}.scrap_income` | `number` | Sum of positive full-rate bank deltas: the flow-complete income measure and the basis of the Elon Musk card (`the_tycoon`). Rebuilding income from spend plus bank change undercounts by up to 33% |
| `teams{n}.income_regen` / `income_loose` / `income_refund` / `income_unclassified` | `number` | The income classifier's buckets (order below). **They partition `scrap_income` exactly** (gated) |
| `teams{n}.loose_collections` | `number` | Count of loose pickups, for tooltips only. A cap-clamped pickup counts once, when its first part lands. The later flush adds scrap to `income_loose` without bumping this |
| `teams{n}.income_loose_opening` / `scrap_income_opening` | `number` | Full-rate loose amount and total income over the first 240 s (`ECON_OPENING_WINDOW_SEC`). Not part of the partition. The unscored VSR-C `loose_share` axis uses whole-match `income_loose / scrap_income` instead. From v29 |
| `teams{n}.loose_buckets` | `number[]` | Scrap of loose collected in each `loose_bucket_sec` window from match start to end. Quiet windows are `0`, and both teams have the same length. **`sum(loose_buckets) == income_loose`** (gated). A withheld-overflow flush books in the window the bank receives it. Display only, not in contributions. From v36 |
| `teams{n}.scrap_outflow_gross` | `number` | Sum of negative full-rate deltas |
| `teams{n}.outflow_built_cost` / `outflow_cancelled_cost` / `outflow_pending_at_end_cost` / `outflow_structure_orders` / `outflow_clamped_cost` | `number` | Outflow ledger. Scrap is charged when a unit starts building, so `outflow_cancelled_cost` books one unit per bulk cancel and `outflow_pending_at_end_cost` one in-progress unit per producer. `outflow_clamped_cost` is scrap destroyed when a dying pool drops `max_scrap` below the bank. **These five plus `scrap_outflow_unaccounted` sum to `scrap_outflow_gross` exactly** (gated in `run_all_gates.py`) |
| `teams{n}.scrap_outflow_unaccounted` | `number` | Residual. Expected near 0 (repairs and clamps only), so a large value flags an engine anomaly |
| `teams{n}.final_scrap` / `peak_scrap` / `mean_scrap` | `number` | Bank summary. The Economy card hides `final_scrap`, which only reflects when the game stopped |
| `teams{n}.peak_max_scrap` | `number` | Largest storage cap seen (`40·recycler + 20·pools`), the denominator for `peak_scrap`. From v18 |
| `teams{n}.mean_float_ratio` | `number` | Mean bank / `max_scrap`. Low means the commander spends while the bank sits in the fast-regen bands |
| `teams{n}.green_share` / `yellow_share` / `red_share` | `number` | Share of resource ticks in each regen band, from the wire's `scrap_status` enum |
| `teams{n}.green_sec` / `yellow_sec` / `red_sec` | `number` | The same tallies in seconds (`status_ticks / tick_rate`), emitted because `share × duration_sec` stretches when resource ticks do not span the game. Read `red_sec` / `red_share` directly: `100 − green − yellow` absorbs the other bands' rounding. From v18 |
| `teams{n}.peak_pools` / `final_pools` / `pools_lost` / `upgrades_final` | `number` | Extractor summary |
| `teams{n}.upgrades_built` | `number` | Cumulative upgrades built (sum of positive `upgrade_count` deltas). At least `upgrades_final`, a final snapshot that misses upgraded pools that died. From v18 |
| `teams{n}.time_to_3_pools_sec` / `time_to_5_pools_sec` / `time_to_7_pools_sec` / `time_to_first_upgrade_sec` | `number\|null` | Tempo markers |
| `teams{n}.scrap_advantage_integral` / `pool_advantage_integral` | `number` | Signed sum of (own − opponent) over full-rate ticks, divided by `tick_rate` (scrap·sec, pool·sec). Team 2's value is team 1's negated |

**Income classifier.** Each positive full-rate delta is split in this order:

1. Refund: a cancel's expected refund within `ECON_REFUND_WINDOW_TICKS` (40), claimed only when it is at least `ECON_REFUND_MIN_MATCH` (5).
2. Cap clamp: when the delta lands the bank at `max_scrap` and the remainder is neither 1 nor a multiple of 5, it is a loose delivery cut short by the cap. All of it books to loose, and `5 - rem % 5` is carried as withheld overflow.
3. Each remaining multiple of 5 is loose collected by scavengers.
4. A sub-cap remainder of 2, 3 or 4 draws down withheld overflow into loose (the tail of a pickup already counted).
5. A leftover +1 is regen.
6. Anything still left is unclassified.

**Loose wording.** Players say "collected", never "salvaged", and count loose by scrap amount: "I got 25 loose" means 25 scrap. So `income_loose` is the headline number on every display surface and `loose_collections` stays in tooltips.

##### Withheld loose overflow

A loose pickup is worth `ECON_LOOSE_SIZE` (5) scrap. With less than 5 free, the engine credits what fits and holds the rest, then credits it on the first later tick with headroom. Measured on the wire (probes `_investigation/probe_income_unclassified*.py`, dumps under `_investigation/output/`):

- The clamped delta is visible directly: bank `77 → 80` at cap 80 is +3.
- The withheld part usually lands one tick (0.05 s) after a purchase frees room, too fast for a scavenger round trip. 14 of 16 such deltas on the first v4 match landed exactly one tick after the spend.
- Headroom triggers the release, not planting a scav. 61 of 62 pool plants moved the bank by 0 or +1. The exception raised the cap 60 → 80 while the bank sat at 60.
- Loose collected while the bank stays at cap is invisible (delta 0) and never counts as income, and anything still withheld at match end is never seen.

##### Scrap is charged at build start, and a bulk cancel clears the queue

Each producer (recycler, factory, armory) is one per team, and a faction factory upgrade replaces its predecessor. A producer holds one order at a time, and that order may stack several units of the same ODF. The engine charges each unit when it starts building, not when the order is queued. For an idle producer the two coincide, which is why the original audit (isolated queues, 92-96% charged at the queue tick) could not tell them apart.

Measured on the first v4 match:

- A bulk cancel clears the whole queue and fires one CANCEL per queued unit, but only the unit in production was paid for. Burst size equals tracked depth in every clean case, and a 3-Harvester stack cancel returned about 10 scrap, not 30.
- Production is strictly sequential: 5 Harvesters queued at `t=117781..117800` were built exactly 200 ticks apart from `t=118005`, then 7 Service Pods exactly 71 ticks apart.
- Only 205 of 784 Service Pod QUEUE ticks (26%) show the charge at the queue tick, where charge-at-queue predicts about 100%.
- **The collector caps a bulk cancel at 10 CANCEL events.** Every case where depth exceeds the burst has a burst of exactly 10, all pure Service Pod queues. Pods are the only orders deeper than the engine's 10-slot queue (depth reached 39, and no other queue in the corpus passes 7). So `orders_trimmed` comes from tracked depth, never burst size, and `cancel_events_truncated` counts the gap.
- The pipeline resets its tracked queue on every burst. That matches the engine and resyncs the bookkeeping against the missing events, which would otherwise pile up into a false standing backlog (54 units over that match).

The rest of `scrap_outflow_unaccounted` is the inferred-mode constructor lane (structure orders with no BUILD events), which this model leaves alone.

##### History

- v36 (`PIPELINE_VERSION` 61): `loose_bucket_sec` and `teams{n}.loose_buckets`.
- v29: `income_loose_opening` and `scrap_income_opening`.
- v20 (`PIPELINE_VERSION` 35): scrap charged at build start, which moved `outflow_cancelled_cost` and `outflow_pending_at_end_cost` on existing matches and added `outflow_clamped_cost`. On the first v4 match `scrap_outflow_unaccounted` went from -552 to +24 on one side.
- v19 (`PIPELINE_VERSION` 34): refund floor and cap-clamp rule. Before it, both halves of a split pickup fell into `income_unclassified` (127 of that bucket's 151 scrap on the first v4 match).
- v18: `peak_max_scrap`, `green_sec` / `yellow_sec` / `red_sec` and `upgrades_built`. The Economy card switched from finals to peaks, averages and cumulatives.
- v17 (`PIPELINE_VERSION` 30): block added.

#### `builds`

The build-event feed and per-team production summaries from proto v4 `BuildEvent`. Present from `match.schema_version` 17, and only when `has_build_data` is true. Match-global.

| Field | Type | Description |
|---|---|---|
| `has_build_data` | `boolean` | Always `true` when the block exists |
| `feed[]` | `object[]` | One row per BuildEvent: `{tick, type, producer, producer_resolved, team, teamnum, odf, name, scrap_cost, scrap_status_at_queue, scrap_status_at_build, scrap_at_event, max_scrap_at_event, pool_count_at_event, position, orientation}`. `type` is `queue` / `cancel` / `build`. `odf` is the normalized stem. `name` is the unit display name via `prettify_odf()`. A BUILD with a non-zero `build_handle` adds `handle`, and a folded duplicate QUEUE adds `dedup_folded: true` |
| `feed[].producer_resolved` | `string\|null` | FACTORY-producer events resolve to `"recycler"` or `"factory"` through a reverse map over the `odf.min.json` producer menus (`cpu` / `insane` and `virtual_class_*` excluded, so the menus are disjoint), or `null` when unresolved. Constructor and armory events keep their producer |
| `feed[].scrap_status_at_queue` / `scrap_status_at_build` | `string\|null` | Scrap-status band at the QUEUE tick and at the BUILD tick. BUILD and CANCEL rows also carry their matched QUEUE's band |
| `feed[].scrap_at_event` / `max_scrap_at_event` / `pool_count_at_event` | `number\|null` | Team bank, storage cap and pool count at the latest resource tick at or before the event. A QUEUE row reports the pre-purchase bank (the engine debits on the next tick: `t=3515` QUEUE, `t=3516` bank 80 → 60). A matched BUILD copies its QUEUE's triad, so the Build Order Log's `Cst` / `Bnk` / `Cap` / `Pls` columns show what the commander had to spend. An orphan BUILD keeps its completion-time values and a CANCEL its own tick. `null` without resource data and before the first resource tick. Verified by `_investigation/probe_feed_context.py` |
| `feed[].position` | `object\|null` | `{x,y,z}` at 2 dp from `BuildEvent.build_position` on BUILD rows. `null` on QUEUE / CANCEL and on sessions recorded before field 6. From v26 |
| `feed[].orientation` | `object\|null` | `{x,y,z,w}` at 5 dp from `BuildEvent.build_orientation` on BUILD rows, a zero-length quat dropped. `null` on QUEUE / CANCEL and on sessions recorded before field 8. From v37 |
| `teams{n}.commander` | `object` | `{name, s64}` from `team_leaders` |
| `teams{n}.units_queued` / `units_cancelled` / `units_built` | `number` | Unit-lane counts (factory, recycler, armory). `units_cancelled` is the raw CANCEL event count, kept for tier-2 reconcile. Display the `orders_backed_out` / `orders_trimmed` split instead, because a bulk cancel fires one event per queued unit |
| `teams{n}.orders_backed_out` | `number` | Bulk cancels that hit a live order, so the commander cancelled something already building. The real sunk cost, and the count behind `cancel_sunk_cost`. From v20 |
| `teams{n}.orders_trimmed` | `number` | Units queued behind the one in production and cancelled before they started. Free, since the engine never charged them. Derived from tracked queue depth, never burst size. From v20 |
| `teams{n}.cancels_unmatched` | `number` | Bulk cancels with no tracked open order, meaning the QUEUE event was dropped. Each still charges one unit. All 5 in the first v4 corpus were armory-lane. From v20 |
| `teams{n}.cancel_events_truncated` | `number` | Collector gap: sum of `max(0, tracked_depth − cancel_events)`. A bulk cancel of a queue deeper than 10 emits only 10 CANCEL events. From v20 |
| `teams{n}.orders_open_at_end` | `number` | Orders still queued when the stream stopped (for example voided by the producer dying). Only the in-progress head unit is costed. From v20 |
| `teams{n}.ships_built` | `number` | Combat-ship BUILD completions on the unit lanes: the ODF's `inheritanceChain` terminal is in `COMBAT_SHIP_TERMINALS` (the stem set in `data/combat_ship_odfs.json`). Never the ODF DB top-level category, because service pods land in `Effect` |
| `teams{n}.scavs_built` | `number` | Mobile scavenger BUILD completions (Scavenger, Collector, Harvester: chain terminals `scavenger` / `scavengerh`). Queues, cancels and deployed extractors do not count. Display only, not in `_extract_contribution` or career stats. From v24 |
| `teams{n}.combat_ship_value` | `number` | Sum of `scrapCost` over combat-ship BUILDs, the basis of the Conveyor Belt card (`war_machine`) |
| `teams{n}.scrap_spent_units` | `number` | Sum of `scrapCost` over unit BUILDs ("value fielded") |
| `teams{n}.structures_queued` / `structures_cancelled` / `structures_built_events` | `number` | Constructor-lane raw counts |
| `teams{n}.structures_completion_source` | `string` | `"events"` when the team has real CONSTRUCTOR BUILDs (EXU2 ≥ 1.6.3), else `"inferred"` |
| `teams{n}.structures_built` | `number` | Real completions in events mode. In inferred mode, the developer-endorsed inference `queued − cancelled` |
| `teams{n}.scrap_spent_structures` | `number\|null` | Sum of structure costs in events mode, `null` in inferred mode |
| `teams{n}.builds_per_min` | `number\|null` | `units_built / minutes` |
| `teams{n}.dedup_folded_queues` | `number` | Duplicate QUEUE rows with the same tick, team slot, producer and ODF. The row stays in the feed with `dedup_folded: true`, and every count and ledger skips it |
| `teams{n}.producer_unresolved_count` | `number` | FACTORY-producer events the reverse map could not resolve |
| `teams{n}.cancel_sunk_cost` | `number` | Charged cost of cancelled units minus the expected refund (half on factory, recycler and constructor orders, none on the armory) |
| `teams{n}.by_producer` | `object` | Per-lane `{queued, cancelled, built}` counts |
| `teams{n}.orders_by_status` | `object` | QUEUE count and scrap value per scrap-status band at the queue tick: `{band: {count, scrap}}` |
| `teams{n}.cancel_counts[]` | `object[]` | Per-unit cancel tallies `{odf, name, count}`, most first. A stack cancel fires one event per unit |
| `teams{n}.first_builds[]` | `object[]` | First 10 BUILD events, units and structures, as `{tick, odf, name}` (opening telemetry) |
| `teams{n}.median_rebuild_latency_sec` | `number\|null` | Median delay from each combat-ship loss (kill feed, pilot victims excluded) to the same side's next combat-ship QUEUE. The per-match Economy card no longer shows it: the next order is not attributable to the thug who died, a re-ship from built stock queues nothing, and a cluster of deaths resolves to one order. `thug_supply.reship_median_sec` measures the outcome instead. The Players hub Economy leaders card and the player page still read its career average |

The feed is rating-inert: `_investigation/golden_builds_inert.py` blanks the whole feed and requires byte-identical VSR-T and VSR-C.

##### History

- v37: `feed[].orientation`.
- v26: `feed[].position`.
- v24 (`PIPELINE_VERSION` 42): matched BUILD rows copy the QUEUE-time triad, and `scavs_built`.
- v21 (`PIPELINE_VERSION` 36): the feed's scrap triad, stamped at each row's own tick.
- v20 (`PIPELINE_VERSION` 35): charge-at-start ledger and the five order fields. `units_cancelled` became a reconcile-only count.
- v18: `median_rebuild_latency_sec` left the per-match Economy card.
- v17: block added.

#### `thug_supply`

How hard the commander's thugs were to keep in ships: ships they lost and time they spent on foot. Present on every match from `match.schema_version` 18, because it needs only the per-player combat rows, the ODF cost DB and positioning, not proto v4. Match-global.

Thugs are the non-commander leaderboard rows (slots 2-5 / 7-10). We apply no campod or low-activity exclusion, because this is display telemetry about what the commander had to cope with, and a thug who sat in a camera pod is part of that story. No rating ladder reads it: `_investigation/golden_v18_no_drift.py` strips every v18 field, `_investigation/golden_income_thug_inert.py` perturbs every income and `thug_supply` value and deletes `commander_row`, and both require byte-identical VSR-T and VSR-C.

The loss half needs only the per-player combat rows and the time half needs positioning. Each is `null` on its own when its input is missing, so the UI shows an em dash rather than a fake zero. Losses count human-piloted ships only: they come from each player's own `leaderboard[].per_ship_combat[]` rows, which exclude AI craft by construction and already drop pilot victims (v2.9).

| Field | Type | Description |
|---|---|---|
| `{n}.commander` | `object\|null` | `{name, s64}` mirror of `team_leaders` |
| `{n}.thug_count` | `number` | Non-commander rows on this side |
| `{n}.thug_ships_lost` | `number` | Human-piloted combat vehicles the thugs lost: sum of `per_ship_combat[].deaths` over ODFs in the `combat_ship_odfs` terminal set (the set `ships_built` uses) |
| `{n}.thug_ship_value_lost` | `number` | Sum of `deaths × GameObjectClass.scrapCost` over those losses. An ODF with no cost still counts toward `thug_ships_lost` but adds 0 here, so the count is the reliable half |
| `{n}.thug_pilot_sec` | `number\|null` | Sum of per-player `pilot_sec` over thugs: all time out of a ship, at base and walking back. `null` without positioning |
| `{n}.thug_at_base_pilot_sec` | `number\|null` | Sum of per-player `at_base_pilot_sec`: the ship-denied subset, on foot inside their own base radius. The "commander hasn't re-shipped me" signal |
| `{n}.reship_median_sec` | `number\|null` | Median shipless-spell length, pooled across the side's thugs (a median of per-player medians is not a median). `null` when no spell qualified. Not reconstructable from `thugs[]` |
| `{n}.reship_spells` | `number\|null` | Qualifying spells in that pool |
| `{n}.thugs[]` | `object[]` | One entry per thug, sorted by `ships_lost` descending, then `pilot_sec` descending, then name. The Economy card renders its sub-rows in this order. From v19 |
| `{n}.thugs[].name` / `.steam64` / `.slot` | `string` / `string` / `number` | Identity. `steam64` powers the card's `player/<slug>/` link |
| `{n}.thugs[].ships_lost` / `.ship_value_lost` | `number` | This thug's share. The sum over `thugs[]` equals the team total exactly (gated in `run_all_gates.py`) |
| `{n}.thugs[].pilot_sec` / `.at_base_pilot_sec` | `number\|null` | This thug's own positioning metrics. The sum equals the team total. `null` without positioning |
| `{n}.thugs[].reship_median_sec` / `.reship_spells` | `number\|null` | This thug's own re-ship profile (mirror of `positioning.players[name].metrics`). The team value is a pooled median, not an aggregate of these |
| `{n}.commander_row` | `object\|null` | Same shape as a `thugs[]` entry, built from the side's `is_commander` leaderboard row, `null` when there is none. Not in the team totals or the pooled median, so `Σ thugs[] == thug_ships_lost` stays thug-only. The Economy card always shows the row, even at 0, with a muted `cmdr` chip. Display only, not in contributions. From v24 |

The Economy card's per-player ship list is not a stored field. Under each player who lost ships, the card joins `leaderboard[].per_ship_combat` from the full match (never the player-filtered view), keeps deaths whose stem is in `data/combat_ship_odfs.json` and skips pilot ODFs (`user_m`). That is the `ships_lost` filter, so the line adds up to the row's count, and scavengers, tugs, service pods and camera pods stay off it. Names come from `odf_map`. Each player gets one ellipsized continuation row (`thug-lost-ships-${i}` / `cmdr-lost-ships`) with the full list in its tooltip.

**Spell definition** (`_reship_spells()` in [scripts/process_stats.py](../scripts/process_stats.py)): a maximal run of consecutive on-foot samples in the 1 Hz pilot series, excluding:

- a run still open at the last sample, whose observed prefix would fake a fast re-ship,
- the run starting at index 0, since every match opens with players on foot at the recycler,
- runs shorter than `RESHIP_MIN_SPELL_SEC = 10` (powerup grabs, ground snipes, ship swaps at base).

Reading the pilot series catches deaths, snipes and ejects alike, and re-shipping from stock cannot fool it. `RESHIP_MIN_SPELL_SEC` can change without a schema bump.

##### History

- v24 (`PIPELINE_VERSION` 42): `commander_row`.
- v19 (`PIPELINE_VERSION` 34): `thugs[]`, and losses became human-piloted only. The old kill-feed scan also counted AI craft owned by a thug slot, usually an empty ship left after an eject (victim Steam64 0, shown as `"Team 1"` / `"Team 2"`), so `thug_ships_lost` and `thug_ship_value_lost` moved on existing matches (team 1 on the first v4 match: 54 → 29).
- v18 (`PIPELINE_VERSION` 33): block added. It replaced `median_rebuild_latency_sec` on the Economy card.

#### `storyline`

Lanes, scrap-status bands, beats and facts for the per-match Storyline tab (`js/storyline.js`): verdict cards, a synced multi-lane timeline and the key-moments rail. Present from `match.schema_version` 22, and only when the match has both v4 halves (`has_resource_data` and `has_build_data`): the momentum lane needs build costs and the bands need resource ticks. Match-global. Rating-inert: `_investigation/golden_storyline_inert.py` strips and perturbs the whole block and requires byte-identical VSR-T and VSR-C.

`compute_storyline()` in [scripts/process_stats.py](../scripts/process_stats.py) builds it from the assembled match dict plus two processing-time extras that only winner-independent outputs use (the wire `scrap_status` series and the ODF classification sets). When the adjudication pass rewrites a winner, `restamp_storyline_outcome()` rebuilds `facts.winner`, `facts.archetype` and the `result` beat, cached matches included.

| Field | Type | Description |
|---|---|---|
| `schema_version` | `number` | Block contract version (`1`) |
| `bucket_sec` | `number` | Lane bucket width (`STORYLINE_BUCKET_SEC = 30`) |
| `duration_sec` | `number` | Lane x-domain (match duration) |
| `lanes.net_combat_value_diff[]` | `number[]` | Cumulative combat-ship scrap (fielded − lost), team 1 minus team 2, per bucket. Fielded from `builds.feed` BUILDs in the `combat_ship_odfs` set, lost from kill-feed victims in that set at `GameObjectClass.scrapCost`. Counts every hull, AI-owned included: this lane totals destroyed materiel, while `thug_supply` attributes losses to humans |
| `lanes.fielded_cum{1,2}[]` / `lanes.lost_cum{1,2}[]` | `number[]` | The four cumulative curves behind it. `fielded_cum[side][-1]` equals `builds.teams[side].combat_ship_value` |
| `lanes.pool_diff[]` | `number[]` | `pool_count` difference (t1 − t2) sampled at bucket starts |
| `lanes.intensity[]` | `number[]` | Total damage per bucket, both teams (re-bucketed `timeline.by_faction`) |
| `lanes.front{1,2}[]` | `number[]\|null` | Mean projection of each team's players onto the base-to-base axis per bucket (`0` = team 1 base, `1` = team 2 base), from 1 Hz trails. `null` without positioning |
| `lanes.base_intruders{1,2}[]` | `number[]\|null` | Mean count of enemy players inside side *n*'s base perimeter per bucket, the rush detector. Perimeter `clip(0.15 × base_separation, 100, 400)` m (the positioning pass's R_base) |
| `bands{1,2}` | `[[startSec, endSec, band]]` | Segments of the wire's per-tick `scrap_status` enum (`green` / `yellow` / `red` / `parallel`), sampled at 1 Hz, unknown samples carried forward. A regen-segment-model fallback exists but does not run in practice |
| `beats[]` | `object[]` | Curated beats `{sec, tick, kind, team, weight, args{}}`, sorted by `sec`, then `result` last among ties, then weight (high first). `args` are structured, with no English. Titles render client-side from `BEAT_COPY` in `js/storyline.js`. Kinds below |
| `facts.archetype` | `string` | Story shape: `divergence` (the economy leader lost) / `comeback` / `stomp` / `attrition_grind` / `even` / `unclear`, from `_storyline_archetype()` |
| `facts.income{1,2}` | `number` | Mirror of `economy.teams[n].scrap_income` |
| `facts.extractor_war{1,2}` | `number` | Enemy extractor-class structures killed by each team: ODF DB `inheritanceChain` terminal `extractor`, which covers deployed scavs and pool upgrades. The Dower (terminal `supplydepot`) is not a pool upgrade |
| `facts.materiel_fielded{1,2}` / `facts.materiel_lost{1,2}` | `number` | Final values of the war-machine cumulatives |
| `facts.structure_spend{1,2}` | `number` | Mirror of `economy.teams[n].outflow_structure_orders` |
| `facts.front_mean{1,2}` | `number\|null` | Match-mean front-line position |
| `facts.opening{1,2}` | `object` | `{first_builds: [{odf, name, count}], time_to_3_pools_sec, time_to_first_upgrade_sec}`, with the first `STORY_OPENING_BUILDS` (3) distinct builds |
| `facts.cast[]` | `object[]` | Up to 4 standout players `{role, name, steam64, team, ...role fields}`. Roles in priority order: `decisive_killer`, `extractor_hunter`, `heaviest_attrition`, `top_damage`. Each takes its best candidate not already cast |
| `facts.base_radius_m` | `number\|null` | The intruder-lane perimeter radius |
| `facts.decisive` | `object\|null` | The last weight-5 structure kill: `{sec, tick, killer, victim_team, structure, structure_odf, role, killer_ship, intruders_peak}`. `role` is membership in `RECYCLER_ODFS` / `FACTORY_ODFS` (the winner inference's sets). The name is `odf_map` verbatim (`fbrecy_vsr` is "Matriarch", never "Recycler") |
| `facts.winner` | `object` | `{team, decided_by}` mirror, restamped on adjudication changes |
| `facts.base_defense` | `null` | Reserved for structure-location telemetry: defensive-structure value inside the base perimeter (chain terminal `turret` plus gun-tower classes) against field spend. Filling it is a `storyline.schema_version` 1 → 2 additive bump |

The verdict cards read `facts.income`, `extractor_war`, `front_mean`, `materiel_lost`, `structure_spend` and `winner`. The tab does not render `archetype`, `opening`, `cast`, `decisive` or `base_radius_m`.

Beat kinds:

- `first_blood`: the first human-vs-human ship kill.
- `pool_tempo`: the first time a team reaches 3, 5 and 7 pools.
- `upgrade`: the first upgrade and each new high in the live upgrade count.
- `structure_kill`: cross-team, extractor class excluded. Recycler and factory kills are weight 5 with `killer_ship` and `intruders_peak` (rush context), shown title-only in Key Moments.
- `demolition`: a same-team structure kill, weight 1, neutral copy (intent unknowable).
- `kill_burst`: at least `STORY_BURST_MIN_KILLS` kills inside `STORY_BURST_WINDOW_SEC`, keeping the top `STORY_BURST_TOP_N` plus any burst near a decisive kill. `args.events[]` carries up to 20 constituent kills.
- `snipe`: fully resolved snipe rows, at most 5.
- `tide_turn`: the largest `net_combat_value_diff` swing per sign over `STORY_TIDE_WINDOW_SEC`, floor `STORY_TIDE_MIN_SCRAP`.
- `result`: the outcome.

Tunables are module constants in `scripts/process_stats.py`, changeable without a schema bump: `STORYLINE_BUCKET_SEC`, `STORY_BURST_*`, `STORY_TIDE_*`, `STORY_SNIPE_BEAT_CAP`, `STORY_RUSH_CONTEXT_SEC`, `STORY_OPENING_BUILDS`, `STORY_BASE_RADIUS_*`, `STORY_ARCH_*`. `_investigation/check_story_templates.mjs` renders every beat title and detail, decided-by tip and lane title against fixture args and fails on unfilled slots.

History: v22 (`PIPELINE_VERSION` 39) added the block. The tab's auto-generated narrative ("The Story") and its cast chips were later removed, while `facts.archetype`, `opening` and `cast` are still emitted.

#### `structures`

Buildings for the 3D replay: starting recyclers, constructor builds and extractor pools, with spawn and death ticks. Emitted on every match from `match.schema_version` 26, with an empty `instances` list when there is no constructor BUILD xyz and no team-base centroid. Match-global. Display only, not in `_extract_contribution`. Rating-inert: `_investigation/golden_replay_v26_inert.py` strips and replaces the block and flips `match.has_pool_plant_data`, and VSR-T and VSR-C stay byte-identical. The pool rules are gated by `_investigation/check_pool_structures.py`.

`compute_structures()` builds it after the economy, builds and positioning blocks attach. Pool plants are a private list, not a JSON field.

| Field | Type | Description |
|---|---|---|
| `schema_version` | `number` | Block contract: `3` since match schema 37 (adds `orientation` on constructor instances), `2` for the pool contract at match schema 34 |
| `turret_deaths_reliable` | `boolean` | Mirror of `TURRET_DEATHS_RELIABLE` in `process_stats.py`, `false` until the collector emits `UnitDestroyed` for gun-tower and turret-class vehicles. Then flip the constant and bump `PIPELINE_VERSION`. **Do not infer deaths from HP.** The collector commit that added `PoolPlanted` also calls `WantBotKillMessages()`, and `_investigation/probe_pool_planted.py` measures whether towers, constructors, service trucks and barracks now get death rows (old baseline 3/436, 0/839, 0/495, 0/21) before the flag flips |
| `instances[]` | `object[]` | One starting recycler per team (faction ODF at the median recycler-lane BUILD pad, else `team_base.centroid`), one row per constructor BUILD with xyz, and one row per kept `PoolPlanted` that did not join an upgrade BUILD. Factory, armory and recycler lane pads are units, not buildings |
| `pool_plant_count` | `number` | Kept plants (team slot 1-10, with a position). Omitted when there were none. The raw-browser reconcile row compares it to `count(poolPlanted with teamnum 1-10)` |
| `pool_census` | `object` | Only with `pool_plant_count`. `{checked_sec, agree_share, retired_by_census, surplus_sec}`: the economy tick span, the share of per-team 1 Hz samples where living planted pools equal `economy.teams[n].pool_count`, pools retired by census, and team-seconds where the census exceeded the plants we saw |

Each instance:

| Field | Type | Description |
|---|---|---|
| `id` | `string` | Stable within the match: `recycler-{side}` / `b-{side}-{stem}-{n}` / `pool-{side}-{n}` |
| `team` | `number` | 1 or 2 |
| `odf` | `string\|null` | Normalized stem. `null` when the team's faction is unknown (display name `Pool`) |
| `name` | `string` | `odf_map` display name |
| `cls` | `string` | `"building"` or `"turret"` (inheritanceChain terminal `turret`, via `build_turret_odfs()`) |
| `kind` | `string` | `"recycler"` on the opening recycler, `"extractor"` on a base pool, `"extractor_upgrade"` on a constructor `*bscup` BUILD (a plant never creates an upgrade row). Other buildings omit it |
| `site` | `string` | Pool pad id (`site-N`). Plants and `*bscup` builds within `POOL_SITE_M` (8 m) share one. Omitted on recyclers and other buildings |
| `x`/`y`/`z` | `number` | World meters, 2 dp |
| `orientation` | `object\|null` | `{x,y,z,w}` at 5 dp. Constructor instances copy the BUILD row's `orientation`, `null` when the recording has no quat. A base pool copies `PoolPlanted.orientation` when present and omits the key otherwise. On a paired upgrade a plant quat replaces the BUILD quat. Opening recyclers omit the key. The 3D replay applies it once, and a missing quat keeps the east-facing default. From v37 |
| `handle` | `number` | Turret-class constructor rows only, when the BUILD carried a non-zero `build_handle` (unsigned 32-bit) |
| `spawn_tick` | `number` | 0 for starting recyclers, else the BUILD tick, or the plant tick for a pool. A joined upgrade's spawn moves to the plant tick so the swap is one frame |
| `max_hp` | `number\|null` | `GameObjectClass.maxHealth` via `ship_caps` |
| `death_tick` | `number\|null` | Kill-feed tick, upgrade plant or BUILD tick, census tick, or `null` if standing or untracked |
| `death_reason` | `string\|null` | `"destroyed"` (matched UnitDestroyed, enemy or team kill), `"upgraded"` (replaced by an upgrade plant, or by a `*bscup` BUILD with no plant), `"census"` (pool count dropped with no matching kill row, so a demolish or a missed death, or a base plant found a pool still standing), `"untracked"` (turrets while the collector flag is false), or `null` (alive) |

**Death matching:**

- A kill row matches the living `(side, odf)` instance nearest the killer's trail at `(tick − min_tick) / tick_rate`, or the oldest spawn if the killer has no trail. Only instances already spawned (`spawn_tick <= tick`) and without a `death_tick` qualify.
- Turret-class rows with no handle stay `death_reason: "untracked"` while `TURRET_DEATHS_RELIABLE` is false, and the 3D replay does not render them. A row with a `handle` is drawn and removed only when `kills.feed[].victim_handle` equals it, and the nearest-killer pass skips it.
- On a match with plants, the pool pass below owns pool-stem kills.

**Pool lifecycle** (proto v5):

- A plant is an upgrade only when an unpaired constructor `*bscup` BUILD for the same team is within `UPGRADE_OBJECT_SEC` (2 s) and `POOL_SITE_M` (8 m). That BUILD becomes the upgrade mesh, its spawn moves to the plant tick, and the pool on the site dies `upgraded`.
- Every other plant is the faction base pool (`ibscav_vsr` / `ebscav_vsr` / `fbscav_vsr`), a replant after a killed upgrade included. A `*bscup` BUILD with no plant still retires the living pool on its site at the BUILD tick.
- Plants and pool-stem kills run as one pass in tick order, kills first on a tie, so a replant sees the death. A pool kill's candidates share its team and stem and are spawned and alive. They rank by the site's next plant (a later base plant means the site was emptied, a later upgrade means the pool still stood, no later plant ranks between), then distance to the killer's trail, then age.
- Census retirement waits `CENSUS_GRACE_SEC` (3 s), then picks the pool nearest an enemy trail, else the oldest.

##### History

- v37 (`PIPELINE_VERSION` 63): `orientation`, block contract 3.
- `PIPELINE_VERSION` 62: handled turrets (`handle`, removed on a matching `victim_handle`).
- `PIPELINE_VERSION` 59: a plant is an upgrade only when it pairs with a constructor `*bscup` BUILD, so a replant after a kill is a base pool.
- v34 (`PIPELINE_VERSION` 58): `PoolPlanted` extractors, upgrade swaps, census deaths and `pool_census`, block contract 2. Constructor `*bscup` rows gained `site` and `kind` on every match.
- v26: block added.

#### `leaderboard[]`

One row per roster slot, sorted by `personal.dealt` descending (ties by name). The player filter narrows it to the selected rows. A `vN+` tag in the tables below means the field arrived at `match.schema_version` N, and older matches lack it.

| Field | Type | Description |
|---|---|---|
| `player_id` | `string` | Display name (same value as `name`) |
| `name` | `string` | Display name |
| `in_game_nick` | `string\|null` | In-game nick when it differs from `name` (case-insensitive, trimmed). `null` when they match or when the nick is the collector-host placeholder `Unknown`. |
| `slot` | `number` | Team slot (1-10) |
| `is_commander` | `bool` | `true` for slots 1 and 6 |
| `steam64` | `string\|null` | Steam64 ID as a string |
| `faction` | `number` | Team number (1 or 2), from the slot |
| `rerouted_from` | `object\|null` | `{ steam64, name, raw_nick, label }` when an account reroute rewrote this slot's Steam64 ([§10.3](#103-account-reroutes)). v7+. |
| `is_campod`, `is_low_activity`, `is_zero_damage` | `bool` | Exclusion flags. A true flag keeps the row out of VSR-T and career totals. Rules in [§10.2](#102-spectator-style-exclusion-flags). v6+ (`is_zero_damage` v30+). |
| `campod_share` | `number` | Share of match time spent in a camera pod (0-1). `is_campod` fires above 0.25. |
| `presence_window_sec` | `number` | Seconds from the player's first to last event. `is_low_activity` fires below 75% of the match. |
| `kills` | `number` | `UnitDestroyed` events with this player as killer. Includes self-kills and laid-mine kills (v35+). An on-foot pilot victim earns no kill ([§8.1](#81-pilot-victim-exclusion-v29)), but a ship killed by a player on foot still counts. |
| `deaths` | `number` | `UnitDestroyed` events with this player as victim, from any killer. Dying as an on-foot pilot (for example to artillery) is not a death. |
| `kd_ratio` | `number\|null` | `kills / deaths`, 2 dp. `null` when deaths = 0. |
| `personal` | `object` | Personal combat stats (below) |
| `assets` | `object` | `{ dealt, received }`: damage dealt and taken by AI units and buildings on this slot. Mines the player laid count in `personal` instead (v35+). |
| `weapon_breakdown` | `object` | Weapon display name → `{ dealt, received, shots, hits, pvp_hits, self_hits, accuracy, pve_hits_est, hits_est, accuracy_est }`. `pvp_hits_est` appears only when the match recorded no `BulletHit`. Optional `range_hist` (v11+) and `range_pct_hist` (v12+): see the engagement-range fields in the contributions section. |
| `loadout` | `object\|null` | Time per ship: `ships` (`{odf: {name, share, seconds}}`), `primary_ship` and `secondary_ship` (`{odf, name, share}`, secondary may be `null`), `ship_diversity`, `active_seconds`. `name` is the raw ODF stem. `null` when the player has no ticks. Display only. v4+. |
| `per_ship_combat` | `array` | One row per ship flown, longest first: `{ ship, ship_name, time_seconds, kills, deaths, pvp_kills, pvp_deaths, pve_kills, pve_deaths, dealt, shots, hits, pvp_hits, accuracy, pvp_accuracy, dpm, kd }`. `ship_name` is the raw stem. `kd` is PvP kills over PvP deaths (`null` without PvP deaths). Mine damage and kills file under the laying ship. `thug_supply` reads its deaths. v4+. |
| `hit_targets` | `object` | Victim name → `{ hits, damage }`: this player's `BulletHit` count on that player (self excluded) and the `rivalry_matrix` damage. The dashboard divides them for damage per hit. |
| `bench_prefix` | `object` | On every row, only when `match.bench` fires: this row's combat stats, snipes and movement metrics cut at the time the benched player went quiet. Only VSR-T reads it. See [Terminal bench](#terminal-bench). v31+. |

**`personal` object:**

| Field | Type | Description |
|---|---|---|
| `dealt` | `number` | Total personal damage dealt. Equals `pvp_dealt + pve_dealt + self_dealt` within ±0.1. |
| `received` | `number` | Total personal damage taken. Equals `pvp_received + pve_received + self_received` within ±0.1. |
| `pvp_dealt` | `number` | Damage to other human players: the row sum of `rivalry_matrix[name]` (`shooter > 0 ∧ victim > 0 ∧ shooter != victim`). Includes friendly fire between humans, excludes self-damage. |
| `pve_dealt` | `number` | `dealt − pvp_dealt − self_dealt`: damage to AI units, buildings, loose scrap and props in one bucket. |
| `self_dealt` | `number` | Self-inflicted damage (shooter == victim), for example Blink splash on the firing ship. v8+. |
| `pvp_received` | `number` | Damage taken from other humans: the column sum of `rivalry_matrix` for this player. Self-damage excluded. |
| `pve_received` | `number` | `received − pvp_received − self_received`: damage taken from AI units and the world. |
| `self_received` | `number` | Always equal to `self_dealt` (the same event, victim side). v8+. |
| `structure_dealt` | `number` | Damage to buildings of another faction. Credits every building hit when the shooter's faction is unknown or the match is a mirror. |
| `enemy_dealt` | `number` | `enemy_pvp_dealt + enemy_pve_dealt`. Leaves out friendly units, loose scrap and props, which `dealt` and `pve_dealt` include. VSR-T's `enemy_damage_share` axis reads it. v33+. |
| `enemy_pvp_dealt` | `number` | Damage to enemy players (shooter side ≠ victim side): `pvp_dealt` minus friendly human fire. v33+. |
| `enemy_pve_dealt` | `number` | Damage to enemy AI units and structures (scavengers, extractors, turrets, empty hulls, buildings). v33+. |
| `enemy_received` | `number` | Damage taken from enemy players and their AI. Excludes self and friendly fire. v33+. |
| `enemy_structure_dealt_late` | `number` | The part of `enemy_pve_dealt` that hit enemy buildings in the last `STRUCTURE_LATE_SEC` (180 s) of the recording: the end-of-game base demolition. v33+. |
| `friendly_pvp_dealt` | `number` | Damage to own-team players (self excluded). v33+. |
| `friendly_ai_dealt` | `number` | Damage to own-team AI units and structures. v33+. |
| `noteam_scrap_dealt` | `number` | Damage to loose scrap (`npscr*`). The owner is not recorded. v33+. |
| `noteam_other_dealt` | `number` | Damage to objects with no team (pools, props, powerup spawns), plus v1 `DamageDealt` events with no paired victim. The six `*_dealt` categories above plus `self_dealt` sum to `dealt` within ±0.5. v33+. |
| `net` | `number` | `dealt − received` |
| `ratio` | `number\|null` | `dealt / received`, 2 dp. `null` when received = 0 and dealt > 0, `0` when both are 0. |
| `shots_fired` | `number` | `BulletInit` count |
| `shots_hit` | `number` | `BulletHit` count. On collector builds before 2026-10-17 the wire held hits on humans only, so this counts hits on humans for those matches (see [BulletHit](#bullethit)). |
| `pvp_shots_hit` | `number` | Hits on other players (self excluded). v4+. |
| `self_shots_hit` | `number` | `BulletHit` events where shooter == victim == this player. Not part of `pvp_shots_hit`. v8+. |
| `accuracy` | `number` | `shots_hit / shots_fired`, 3 dp |
| `pvp_accuracy` | `number` | `pvp_shots_hit / shots_fired`, 3 dp. v4+. |
| `shots_hit_est` | `number` | Human hits plus non-human hits reconstructed from damage events ([§6](#6-datapoint-glossary), "Accuracy (estimated)"). v32+. |
| `pve_shots_hit_est` | `number` | The reconstructed non-human part of `shots_hit_est`. v32+. |
| `pvp_shots_hit_est` | `number` | Present only when the match recorded no `BulletHit` at all: PvP hits reconstructed from damage events. v32+. |
| `accuracy_est` | `number` | `shots_hit_est / shots_fired`, 3 dp. The UI marks it `~`. v32+. |
| `hits_est_source` | `string` | `wire` (non-human hits are on the wire), `damage_events` (reconstructed with this match's damage-per-hit ratio) or `fallback` (no in-match ratio). Mirrors `match.event_calibration.hits_est_source`. v32+. |
| `pvp_kills` | `number` | Kills of other players (`kill_rivalry_matrix` row sum). v4+. |
| `pve_kills` | `number` | `kills − pvp_kills − self_kills`, floored at 0. v4+. |
| `pvp_deaths` | `number` | Deaths to other players. v4+. |
| `pve_deaths` | `number` | `deaths − pvp_deaths − self_deaths`, floored at 0. v4+. |
| `self_kills` | `number` | Rare. `UnitDestroyed` events with killer == victim == this player. Not part of `pvp_kills`. v8+. |
| `self_deaths` | `number` | Always equal to `self_kills`. v8+. |
| `effective_pvp_kills` | `number` | Assist-aware PvP kill credit, 2 dp. Shooters who damaged the victim in the `EFFECTIVE_KILL_WINDOW_SEC` (10 s) before the kill split `1 − EFFECTIVE_KILL_FINISHER_FLOOR` by damage share, and the finisher adds `EFFECTIVE_KILL_FINISHER_FLOOR` (0.30). With no damage in the window the finisher gets 1.0. Credit per kill sums to 1, so **`Σ effective_pvp_kills` across the lobby equals `Σ pvp_kills`**. Read by the `thug_kill_rate` builder in `scripts/elo.py` (falling back to `pvp_kills` before v13), which feeds `perf_axes`. VSR-T has not scored that axis since v2.14. v13+. |
| `pvp_assists` | `number` | PvP kills where this player got non-finisher credit above `EFFECTIVE_KILL_ASSIST_EPS` (1e-3). Display only. v13+. |
| `fav_weapon` | `string` | Weapon with the most damage dealt, `"—"` when none |
| `weapons_used` | `number` | Distinct weapons that dealt damage |
| `distance_buckets` | `object\|null` | `{ pvp, pve }`, each `{ close, mid, long, extreme }`: hit counts by range (0-50 / 50-150 / 150-400 / >400 m). `null` without range data. v11+. |
| `time_low_health_pct` | `number\|null` | Share of ticks with a known hull ratio spent below `LOW_HEALTH_RATIO` (0.25). `null` without health data. v10+. |
| `ammo_out_episodes` | `number` | Times ammo ran from above 0 to 0 (debounced). v10+. |
| `hp_efficiency` | `number\|null` | `dealt` per point of hull lost. `null` when no hull was lost. v10+. |

##### History

- v35 (`PIPELINE_VERSION` 60): damage and kills from a laid mine moved from `assets.dealt` to the player who laid it, when that player had flown a carrier of the mine. Ratings moved, and `match.mine_attribution` audits the move.
- v14 (v2.9): on-foot pilot victims stopped counting as kills or deaths. Those rows stay in `kills.feed` flagged `is_pilot_victim`.
- v8: self-damage moved out of `pvp_dealt` into the `self_*` fields. Before v8, `pvp_dealt` includes self-damage and the `self_*` fields are absent (read them as 0).

#### `faction_totals`

Keyed by `"1"` and `"2"` (team number as a string). The player filter recomputes it from the narrowed leaderboard: `total_dealt` becomes `player_dealt + asset_dealt`, and the estimate fields drop out.

| Field | Type | Description |
|---|---|---|
| `player_dealt` | `number` | Sum of `personal.dealt` for the team's players |
| `pvp_dealt` | `number` | Sum of the team's `rivalry_matrix` rows |
| `pve_dealt` | `number` | `player_dealt − pvp_dealt`, floored at 0. Self-damage lands here, unlike `personal.pve_dealt`. |
| `asset_dealt` | `number` | Sum of `assets.dealt` for the team's slots |
| `total_dealt` | `number` | All damage dealt from the team's slots, players and AI |
| `player_received` | `number` | Sum of `personal.received` for the team's players |
| `pvp_received` | `number` | Sum of the team's `rivalry_matrix` columns |
| `pve_received` | `number` | `player_received − pvp_received`, floored at 0 |
| `asset_received` | `number` | Sum of `assets.received` for the team's slots |
| `total_received` | `number` | All damage taken by the team's slots |
| `shots` | `number` | Shots fired by the team's players |
| `hits` | `number` | `BulletHit` count for the team's players |
| `accuracy` | `number` | `hits / shots` |
| `hits_est` | `number` | Sum of `personal.shots_hit_est`. v32+. |
| `accuracy_est` | `number` | `hits_est / shots`. v32+. |

#### `rivalry_matrix`

A nested object: `{ "ShooterName": { "VictimName": damageAmount } }`, 1 dp. Only player-on-player damage, friendly fire included, self-damage excluded (v8+). With one player selected the filter keeps that player's row. With several, it keeps selected shooters against selected victims.

#### `top_rivalries[]`

Top 5 player pairs by total damage in both directions, ties broken by name. The filter keeps pairs that include the selected player, or pairs where both players are selected.

| Field | Type | Description |
|---|---|---|
| `a` | `string` | First player (alphabetical) |
| `b` | `string` | Second player |
| `a_to_b` | `number` | Damage dealt from A to B |
| `b_to_a` | `number` | Damage dealt from B to A |
| `total` | `number` | `a_to_b + b_to_a` |

#### `odf_map`

Maps every raw ODF string in the match to a display name. It is the pipeline's single answer for ODF names, so the Raw Data Browser and other consumers read it instead of re-running the resolvers. Match-global.

| Property | Notes |
|---|---|
| Keys | Raw ODF strings exactly as on the wire, `.odf` suffix included. |
| Values | `prettify_odf()` tries, in order: (1) the weapon resolver `build_weapon_name_resolver` (ordnance `ordName`, dispenser `objectClass`, `leaderName`, dispensed-vehicle explosions, then the **child-ODF reverse map** below), (2) `GameObjectClass.unitName` through `build_unit_name_resolver`, across every ODF DB category, (3) the title-cased raw stem. A weapon that only weapon mines carry reads as the player weapon that lays the mine (`build_mine_weapon_owners()`). |
| Child-ODF reverse map | Mines, dispensed payloads, charge levels and impact explosions deal damage under their own ODF, so the wire reports `xseekvsrxpl` where the player fired a `gseekervsr`. `build_child_odf_reverse_map()` walks each named weapon's references (`CHILD_REF_FIELDS`: the `xpl*` family, `explosionName`, `payloadName`, `launchOrd`, `ordName<N>`, `altName`, plus a nested `Expl*.ExplosionClass.classLabel`) up to `CHILD_MAP_MAX_HOPS` (3) and claims the stems it reaches. It skips stems with their own `unitName` and stems that are named weapons. A shared asset goes to the claimant with the fewest hops, then the closest stem prefix, then the majority, then alphabetical order. The seven generic wreck explosions in `GENERIC_EXPLOSION_NAMES` (`xvehxpl`, `xcarxpl`, their `_e` variants, `xsgnxpl`, `xpwrxpl`, `kamixpl`) get curated names, checked first. Display only: explosion stems carry no shots or hits, so no rating moves. Derivation: `DEVELOPER_GUIDE.md` §4. |
| Disambiguation | `disambiguate_names` renders a same-name collision inside one match as `Name (raw_stem)`, for example two "Pulse" weapons or stock and `_vsr` "Scavenger". The reverse map renames but never merges, so a child sharing its parent's name gets the suffix on both rows (`FAF Msl (fafmsl_c)` and `FAF Msl (xfafmsl)`). |
| Population | `BulletInit.ordnance_odf` and `BulletHit.ordnance_odf` (player shooters), `BulletHit.{victim_odf, shooter_odf}`, `DamageDealt.ordnance_odf`, `UnitDestroyed.{killer_odf, victim_odf}`, `UnitSniped.{shooter_odf, victim_odf}`, `PickupPowerup.{powerup_odf, picker_odf}`, `PlayerState.odf`, `BuildEvent.build_odf` (normalized to the `.odf` form), and any `structures` instance ODF the event stream never named. |
| Consumers | Mainly [js/raw-browser.js](../js/raw-browser.js), for inline names in the Decoded tier. `kills.by_vehicle[].name` uses the same `prettify_odf` chain, so the two always agree. |

```json
{
  "chain_c.odf": "Chain Gun",
  "ivscav_vsr.odf": "Scavenger (ivscav_vsr)",
  "apsnipvsr.odf": "ISDF Pulse Rifle Powerup"
}
```

History: `PIPELINE_VERSION` 55 named mine-only weapons after the weapon that lays the mine. `PIPELINE_VERSION` 49 added the child-ODF reverse map. Before it, 88 child stems carrying about 15% of corpus weapon damage showed as raw text.

#### `weapon_meta[]`

Per-weapon totals for player-fired weapons, sorted by total damage (descending, ties by name). A weapon appears when it dealt damage or fired a shot. Under the player filter the dashboard recomputes it from the narrowed `weapon_breakdown`, keyed by display name, without `odf` or the estimate fields.

| Field | Type | Description |
|---|---|---|
| `weapon` | `string` | Display name |
| `odf` | `string` | Raw ODF identifier |
| `total_damage` | `number` | Damage dealt with this weapon |
| `total_shots` | `number` | Times fired |
| `total_hits` | `number` | `BulletHit` count |
| `accuracy` | `number` | `total_hits / total_shots` |
| `total_hits_est` | `number` | Hits including reconstructed non-human hits. v32+. |
| `accuracy_est` | `number` | `total_hits_est / total_shots`. v32+. |
| `users` | `number` | Distinct players who dealt damage with it |

#### `timeline`

Damage dealt over time in 10-second buckets from the first event. The player filter narrows `by_player` and leaves `by_faction` whole.

| Field | Type | Description |
|---|---|---|
| `bucket_seconds` | `number` | `TIMELINE_BUCKET_SECONDS` (10) |
| `labels` | `string[]` | Bucket start times as `M:SS` |
| `by_player` | `object` | Player name → damage per bucket, laid-mine damage included |
| `by_faction` | `object` | `"1"` / `"2"` → damage per bucket from the team's slots, players and AI |

#### `asset_damage`

Damage dealt and taken by AI units and buildings, grouped by the slot that owns them. The player filter narrows `by_player`, and the dashboard re-sums `by_faction` from the narrowed rows.

| Field | Type | Description |
|---|---|---|
| `by_player` | `object` | Slot owner's name → `{ dealt, received }`. Slots with no asset damage are left out. |
| `by_faction` | `object` | `"1"` / `"2"` → `{ dealt, received }` |

#### `kills`

Kill and death data for real vehicles, structures and soldiers from `UnitDestroyed`. The four-way classification in [§8 UnitDestroyed Classification & Powerup Economy](#8-unitdestroyed-classification-powerup-economy) sends deployables, powerup pickups and powerup destructions to their own blocks first. Rows with every attribution field zero or empty are dropped. The player filter narrows `feed` (rows where the player killed or died), `leaderboard` and `kill_rivalry_matrix`. `by_vehicle` is match-global.

| Field | Type | Description |
|---|---|---|
| `leaderboard` | `array` | Players with at least one kill or death, sorted by kills descending. Each: `{ player_id, name, kills, deaths, kd_ratio }` |
| `feed` | `array` | Chronological kill events (fields below) |
| `by_vehicle` | `array` | Destroyed object types by count, descending. Each: `{ odf, name, count }`, with `name` from the same `prettify_odf` chain as `odf_map`. Pilot victims are not counted. Capped at the top 15 after dropping `VEHICLE_DESTRUCTION_IGNORE_ODFS` (`apserv_vsr.odf`). |
| `kill_rivalry_matrix` | `object` | `{ "KillerName": { "VictimName": killCount } }`. Player-on-player kills only, no self-kills or pilot victims. |

**`kills.feed[]` entry.**

| Field | Type | Description |
|---|---|---|
| `tick` | `number` | Game tick |
| `killer`, `victim` | `string` | Display name. Without a Steam64, the slot gives `"Team 1"` / `"Team 2"`. A killer with no slot is `"Self"` when the victim is an on-foot pilot and `"World"` otherwise. A victim with no slot is `"World"`. |
| `killer_team`, `victim_team` | `number` | Raw slot (1-10, 0 when unattributed), so winner inference and faction badges can place a kill without parsing the display string. |
| `killer_in_game_nick`, `victim_in_game_nick` | `string\|null` | Same rule as `leaderboard[].in_game_nick`. `null` for non-players. |
| `killer_odf`, `victim_odf` | `string` | Raw ODFs |
| `is_pilot_victim` | `bool` | `true` when the destroyed unit was an on-foot pilot. The row stays in the feed with a muted `pilot` badge and counts toward no kill or death ([§8.1 Pilot-victim exclusion](#81-pilot-victim-exclusion-v29)). v14+, read a missing field as `false`. |
| `assists` | `array` | `[{ name, steam64, share }]`: non-finisher contributors to a PvP kill, by descending `share` (their [`personal.effective_pvp_kills`](#leaderboard) credit for this kill, 4 dp). Empty for PvE and unattributed kills. v13+. |
| `killer_via_mine` | `bool` | Present, and `true`, only when the kill moved from a mine entity to the player who laid it. The dashboard draws a `mine` chip. v35+. |
| `victim_handle` | `number` | Engine handle of the destroyed object, present only when non-zero. The `structures` pass matches it against gun-tower build handles (`PIPELINE_VERSION` 62+). |

#### `pickups`

Crate and pod pickups from `PickupPowerup` events. Always emitted. Sessions recorded before the collector added the event (April 2026) have an empty block. The engine fires repeated events while a unit sits on a powerup, so the pipeline keeps one per `(picker, powerup_odf, powerup_team)` within `PICKUP_DEDUP_GAP_TICKS` (60 ticks, 3 s). Details in §8. The player filter narrows `feed` (on `picker`) and `by_player`. The rest is match-global.

| Field | Type | Description |
|---|---|---|
| `has_pickup_data` | `bool` | `true` when the match has at least one `PickupPowerup` event, kept or deduplicated |
| `feed` | `array` | Chronological pickups. Each: `{ tick, picker, picker_in_game_nick, picker_odf, powerup_odf, powerup_name, powerup_team }`. An AI picker reads `"Team <picker_team>"`, using the raw slot. |
| `feed[].powerup_name` | `string` | `powerup_display_name()`: the DB Powerup `unitName`, then the same for the stem without its VSR suffix, then the weapon name (plain, then suffix-stripped), then the title-cased stem. Adds `" Powerup"` unless already there, so `"Chain Gun Powerup"` differs from the Chain Gun weapon. Empty for an empty `powerup_odf`. |
| `by_player` | `array` | Pickups per human picker, descending. Each: `{ name, count }` |
| `by_odf` | `array` | Pickups per powerup, descending. Each: `{ odf, name, count }`, `odf` lowercased, `name` from `powerup_display_name()`. |
| `totals` | `object` | `{ total, team_1, team_2, ai }`. Team counts are human pickups; `ai` counts pickups with no Steam64. |

#### `powerup_destructions`

Powerups and crates a unit shot before anyone picked them up: `UnitDestroyed` events whose `victim_odf` is in the powerup set (`_load_known_powerup_odfs()`, see §8) with `killer_team != 0`. The block fills the same way on every schema. The player filter narrows `feed` (on `killer`) and `by_player`.

| Field | Type | Description |
|---|---|---|
| `feed` | `array` | Chronological destructions. Each: `{ tick, killer, killer_in_game_nick, killer_odf, powerup_odf, powerup_name, powerup_team }`. A killer without a Steam64 reads `"Team <killer_team>"`. |
| `feed[].powerup_name` | `string` | Same display name as `pickups.feed[].powerup_name` |
| `by_player` | `array` | Destructions per human killer. Each: `{ name, count }` |
| `by_odf` | `array` | Destructions per powerup. Each: `{ odf, name, count }`, `name` from `powerup_display_name()`. |
| `totals` | `object` | `{ total, team_1, team_2 }`. `total` counts every row, team counts only human killers. |

#### `deployable_destructions`

Destroyed deployables listed in `KNOWN_DEPLOYABLE_ODFS` (today only the flame mine `fball2c.odf`). There is no `feed`, because the engine reports many self-detonations. The block fills the same way on every schema. The player filter narrows `by_player`.

| Field | Type | Description |
|---|---|---|
| `by_player` | `array` | Destructions per human killer. Each: `{ name, count }` |
| `by_odf` | `array` | Destructions per deployable. Each: `{ odf, name, count }`, `name` from `prettify_odf`. |
| `totals` | `object` | `{ total }`, every killer included |

#### `snipes`

Pilot snipes from `UnitSniped` events. Sessions recorded before the collector added the shooter and victim fields (April 2026) carry only `tick`, so their rows read `"Team 0"` with empty `sniper_odf` / `victim_odf`. The player filter narrows `feed` (rows where the player sniped or was sniped) and `by_player`. `totals` is match-global.

| Field | Type | Description |
|---|---|---|
| `feed` | `array` | Chronological snipes. Each: `{ tick, sniper, sniper_in_game_nick, sniper_odf, victim, victim_in_game_nick, victim_odf }` |
| `by_player` | `array` | Snipes per human sniper. Each: `{ name, count }` |
| `totals` | `object` | `{ total, team_1, team_2 }` |

**Identity comes from slots.** `sniper` and `victim` (and `by_player[].name`) resolve `shooter_team` and `victim_team` through the match's slot-to-Steam64 map, then to the display name. The pipeline ignores the wire `UnitSniped.shooter` and `UnitSniped.victim` Steam64s. In the statsgate collector through about 2026-05-04, a copy-paste bug at `stat_client.cpp:273` wrote the victim's Steam64 into `shooter` and never wrote `victim` (left at `0`). The slot fields are correct under both collectors, so fixed-collector sessions need no code change. A slot with no player reads `"Team <slot>"`. Full erratum in [`§ UnitSniped`](#unitsniped).

#### `positioning`

Player movement analytics from `UpdateTick` events, built by `_compute_positioning()` in `scripts/process_stats.py`. Positions are downsampled to 1 Hz per player whatever the source `tick_rate`. A session with no `UpdateTick` events still gets the block, with `has_position_data: false` and empty `players`.

The block passes through the per-match player filter unchanged. The Positioning tab (`renderPositioningTab()` in `js/app.js`) narrows `players` at render time and keeps the full block for heatmap backdrops and spawn markers.

The 3D replay also reads a native-rate sidecar, `data/processed/replay/<match_id>.bin.gz`: every non-placeholder `UpdateTick` at the recording's own `tick_rate` (20 Hz on current sessions, 30 Hz on Power Struggle). The 1 Hz trail stays the input for ratings, heatmaps and the dashboard, and the replay falls back to it when the sidecar is missing. The file is gzip-wrapped little-endian `VTR1`: `uint16` version and player count, then per player a `uint16` name length, a utf-8 name, a `uint32` sample count and 23-byte samples (`float32` t/x/y/z/speed, `uint8` hp/ammo/target). hp/ammo `255` means no ship cap, speed is NaN when the sample had none, and `t` is `(tick − min_tick) / tick_rate`. The sidecar is not in the match JSON or contributions and is not a rating input.

##### Axis Convention

- **+X = East, −X = West**
- **+Y = Up, −Y = Down**
- **+Z = North, −Z = South** (developer-confirmed)
- Left-handed, Y-up. All distance, path and hull math is horizontal: `dist = sqrt(dx² + dz²)`.
- Rendering: screen-X = world-X (east right), screen-Y = `−world-Z` (north up).

##### Top-level fields

| Field | Type | Description |
|---|---|---|
| `has_position_data` | `boolean` | `true` when the session contained `UpdateTick` events |
| `has_target_lock_data` | `boolean` | `true` when any sample had `PlayerState.has_target=true`. `false` for pre-schema matches and for matches where nobody used target lock, so the UI can tell "no data" from "0%" (see T-Key Usage) |
| `sample_rate_hz` | `number` | Always 1 |
| `match_sample_count` | `number` | Latest `last_seen_sec` across players, plus one. Drives animation length |
| `map_bounds` | `object` | `{ min: {x, z}, max: {x, z} }`, the 2D frame for `heatmap_grid_xz` and every canvas projection. From `terrain_bounds` when the header has them, else observed player extents. `null` when `has_position_data: false` |
| `map_bounds_source` | `string \| null` | `"terrain"` or `"observed"`, naming the source of `map_bounds`. `null` when `has_position_data: false`. Lets renderers label axes as absolute-map or match-relative |
| `terrain_bounds` | `object \| null` | 3D `{ min: {x, y, z}, max: {x, y, z} }` from `StatHeader.terrain_*`. `null` for pre-schema sessions. Mirrored on the `match` object |
| `map_diagonal` | `number` | Horizontal distance between the `map_bounds` corners. No page reads it today |
| `base_separation` | `number` | Internal scale value, `max(computed_centroid_dist, 500, observed_max_range × 0.3)`. No positioning metric reads it (see `base_separation` derivation). The base gap to show users is `base_to_base_distance` |
| `base_to_base_distance` | `number \| null` | Horizontal distance between the Team 1 and Team 2 spawn centroids, no floor. `null` when either team has no players. Mirrored on the `match` object |
| `observed_max_range` | `number` | Farthest horizontal distance any player reached from their own spawn |
| `p99_speed` | `number` | 99th percentile of per-step speeds at or below 300 u/s. Diagnostic |
| `teleport_threshold` | `number` | `max(300, p99_speed × 2)` u/s |
| `team_base` | `object` | `"1"` / `"2"` → `{ centroid: {x, z}, radius }`, or `null` for an empty team. `radius` is the RMS distance of the team's spawns from the centroid, 150 with fewer than two spawns |
| `players` | `object` | Player name → per-player block |

##### Per-player block

| Field | Type | Description |
|---|---|---|
| `spawn` | `{x, y, z}` | Component-wise median of the first 3 **kept** samples, taken after the leading teleport prefix is dropped (pipeline step 1b) |
| `personal_base_radius` | `number` | `team_radius × 1.1` clipped to `[100, 400]`. `team_radius` falls back to 150 (so 165 here) when the team has fewer than two spawns or the player's slot is unknown |
| `sample_count` | `number` | Kept samples for this player. Lower than `match_sample_count` for late joiners and early leavers |
| `first_seen_sec` | `number` | First `trail.t[]` value |
| `last_seen_sec` | `number` | Last `trail.t[]` value |
| `metrics` | `object` | Derived metrics (see below) |
| `trail` | `object` | 1 Hz position arrays and segment breaks (see below) |
| `ship_timeline` | `object` | `{ t: number[], odf: string[] }`, every **full-rate** change of `UpdateTick.PlayerState.odf` (not 1 Hz). `t[i]` is seconds from `min_tick` at 0.1 s precision, `odf[i]` the verbatim wire ODF (an `odf_map` key). The first entry is the first non-empty ODF, then one row per change. Empty arrays when the player never had a non-empty ODF. Read only by `_map-analysis/render/js/replay-ship-tracker.js`, so the 3D replay labels the ship the player is in. Present from `match.schema_version` 25. Older matches lack it and the tracker rebuilds ships from kill, pickup and snipe events. Not in contributions, no career aggregate |
| `heatmap_grid_xz` | `number[][]` | 64×64 bin counts over `map_bounds`. `[row][col]` with row = x-index (0 = west) and col = z-index (0 = south). The size is `POSITIONING_HEATMAP_GRID_SIZE`, and the renderer reads the array length, so a change needs no JS edit |
| `heatmap_polar` | `number[][]` | 16 angular × 8 radial bin counts around the personal spawn. Angular bin 0 = due East (+X), counter-clockwise. Radial bins span `0 .. p95_dist`, and farther samples land in the outer bin |

##### Pipeline overview

`_compute_positioning()` runs raw `UpdateTick` samples through six stages. The score at the end depends on every earlier step.

```mermaid
flowchart TD
  Raw["Raw UpdateTick PlayerStates"] --> Down["1. Downsample to 1 Hz per player"]
  Down --> Prefix["1b. Drop leading teleport-prefix samples"]
  Prefix --> Spawn["2. Spawn ref = median of first 3 kept samples"]
  Spawn --> Teleport["3. Self-calibrated teleport threshold"]
  Teleport --> Scale["4. Team-scale constants (base_separation, radii)"]
  Scale --> Metrics["5. Per-player metrics (dist, path, hull, returns, time_in_base)"]
  Metrics --> Score["6. Match-relative p95 normalize -> activity_score -> band"]
```

1. **Downsample to 1 Hz per player.** In the `process_match()` UpdateTick loop, a sample is kept when at least `tick_stride` (`tick_rate // POSITIONING_SAMPLE_RATE_HZ`, with `POSITIONING_SAMPLE_RATE_HZ = 1`) ticks have passed since that player's last kept tick (`position_last_kept_tick`). Each player keeps an independent cadence, so absences do not shift it. Death-tick placeholders are skipped before this gate. The engine parks a dying unit at `(0,0,0)` with negative `health` for one tick, and the loop drops any sample with negative `health` or a position of exactly `(0,0,0)`. Skipping ahead of the gate keeps `position_last_kept_tick` from advancing, so the next real sample is still kept. The replay sidecar uses the same skip.
1b. **Drop leading teleport-prefix samples.** `_drop_leading_teleport_prefix()` pops sample 0 while the step to sample 1 is faster than `POSITIONING_TELEPORT_MIN_SPEED` (300 u/s). The collector's tick-0 position is often unset (world origin). Only the prefix goes. Later death and respawn jumps stay in the trail as segments. The 3D replay also skips a leftover singleton prefix in JSON processed before this rule, so a paused t=0 shows the real base.
2. **Spawn reference.** Component-wise median of the first `POSITIONING_SPAWN_SAMPLES = 3` kept samples, which absorbs tick-0 jitter.
3. **Teleport threshold.** `max(POSITIONING_TELEPORT_MIN_SPEED, p99_speed × POSITIONING_TELEPORT_P99_MULT)`, that is `max(300 u/s, p99_speed × 2)` (see Teleport detection).
4. **Team scale.** Team spawn centroids and RMS radii, `base_separation`, and each player's `personal_base_radius`.
5. **Per-player metrics (first pass).** Distances, teleport-aware path length (`_compute_segments_and_path()`), convex hull, hysteresis returns (`_compute_return_count()`), time in base, target lock, on-foot time and heatmaps.
6. **Score and band (second pass).** Match p95 normalizers, then `activity_score`, then `_band_for_score()`.

The second pass exists because the `activity_score` normalizers (`p95_max_dist`, `p95_path_per_sec`) span every player in the match. One player's score depends on the whole roster.

##### Per-player `metrics`

Distances are horizontal `(x, z)` from the player's personal spawn.

| Metric | Type | Description |
|---|---|---|
| `mean_dist` | `number` | Mean per-sample distance from spawn |
| `max_dist` | `number` | Farthest distance from spawn |
| `p50_dist`, `p90_dist`, `p95_dist` | `number` | Percentile distances |
| `time_in_base_pct` | `number` | Share of this player's samples with `dist < personal_base_radius`. The denominator is the player's own `sample_count`, not the match total |
| `time_to_first_leave_sec` | `number \| null` | First `t` with `dist > personal_base_radius`. `null` if the player never left |
| `path_length` | `number` | Sum of steps, excluding teleport jumps (see Teleport detection) |
| `path_length_per_sec` | `number` | `path_length / max(1, last_seen − first_seen)`, so observed presence, not match length |
| `convex_hull_area` | `number` | Convex hull area of all positions. 0 with fewer than 3 distinct points |
| `bounding_box_area` | `number` | Axis-aligned bounding box area. 0 when `sample_count < 2` |
| `return_to_base_count` | `number` | Hysteresis returns: go out past `personal_base_radius × 1.2`, stay out at least `POSITIONING_RETURN_MIN_OUT_SEC` (5 s), come back inside `personal_base_radius × 0.8`. The 5 s gate filters edge oscillation. The first sample of each post-teleport segment resets the state without counting, so respawns are not returns |
| `activity_score` | `number` | 0–100. Higher means more time away from base and more of the map covered. `round(100 × (0.5 × (1 − time_in_base_pct) + 0.3 × normalized_max_dist + 0.2 × normalized_path_per_sec))`, clamped to 0–100, with `normalized_max_dist = min(max_dist / p95_max_dist_in_match, 1.0)` and `normalized_path_per_sec = min(path_length_per_sec / p95_path_per_sec_in_match, 1.0)`. The p95s span every player in this match, so the score is match-relative (see Worked example) |
| `movement_band` | `string` | `activity_score` bucket from `POSITIONING_BANDS`: 0-20 Garden Gnome, 21-40 Territorial, 41-60 Balanced, 61-80 Mobile, 81-100 Aggressive |
| `target_lock_pct` | `number` | Share (0–1, 3 dp) of this player's kept samples with `PlayerState.has_target=true` (T-key lock active). Absolute, so comparable across matches. 0.0 when `has_target_lock_data=false` (see T-Key Usage) |
| `at_base_pilot_sec` | `number` | Seconds on foot (pilot ODF, `is_pilot_odf()`) and inside `personal_base_radius`: ship-denied time. Walking back from a death in the field does not count. `count(samples where is_pilot AND dist < personal_base_radius) / POSITIONING_SAMPLE_RATE_HZ`. Input to the low-tier at-base lift in [scripts/elo.py](../scripts/elo.py) (§13.7.3), off since `ELO_SCHEMA_VERSION` 22 (`LOWTIER_LIFT_ENABLED = False`). 0.0 without positioning |
| `at_base_pilot_share` | `number` | `at_base_pilot_sec` as a share (0–1) of this player's kept samples. Tooltip companion |
| `pilot_sec` | `number` | Total seconds on foot anywhere, a superset of `at_base_pilot_sec`. Thug rows sum per team into `thug_supply.thug_pilot_sec` |
| `reship_median_sec` | `number\|null` | Median length of this player's qualifying shipless spells (`_reship_spells()`, the `thug_supply` definition: the opening run, a run still open at match end and runs under `RESHIP_MIN_SPELL_SEC` = 10 s do not count). `null` when none qualified. The team figure pools raw spells rather than averaging these |
| `reship_spells` | `number` | Spells behind that median. `0` is normal for a player who never lost a ship |

`at_base_pilot_sec` and `at_base_pilot_share` are present from `match.schema_version` 9, and `pilot_sec`, `reship_median_sec` and `reship_spells` from 18.

##### Per-player `trail`

| Field | Type | Description |
|---|---|---|
| `t` | `number[]` | Seconds from match start per kept sample. Sparse: gaps where the player was absent from `UpdateTick` (dead, disconnected, out of scope) |
| `x` | `number[]` | World X (east/west) |
| `z` | `number[]` | World Z (north/south) |
| `y` | `number[]` | World Y (up/down). No metric reads it |
| `segments` | `[number, number][]` | Inclusive index ranges `[start, end]`, split at teleports. The frontend draws one polyline per segment |
| `hp` / `ammo` | `(number\|null)[]` | 0–1 ratios against the current ship's `maxHealth` / `maxAmmo`. `null` when the ship had no resolvable cap. Present from `match.schema_version` 10 |
| `target` | `number[]` | 0/1 per sample from `PlayerState.has_target`. The 3D replay does not read it. Present from `match.schema_version` 26 |
| `speed` | `(number\|null)[]` | Authored `PlayerState.speed` at 1 dp. Present from `match.schema_version` 26 |

##### Teleport detection

A player who dies and respawns can jump hundreds of units between samples. Uncorrected, those jumps inflate `path_length` and draw lines across the map.

The threshold is set per match. The pipeline takes every per-step speed at or below the 300 u/s floor across all players, finds the 99th percentile, and sets `teleport_threshold = max(300, p99 × 2)`. A step above the threshold:

- is left out of `path_length`,
- starts a new range in `trail.segments`,
- resets return tracking, so the new segment's first re-entry does not count toward `return_to_base_count`.

Teleport samples still count toward `time_in_base_pct`, because the player really was at base during the respawn.

##### `base_separation` derivation

`base_separation` is an internal scale value that no positioning metric reads. `time_in_base_pct` and `return_to_base_count` use `personal_base_radius`, and `POSITIONING_BASE_RADIUS_FRACTION` (0.15) is defined but unused. The storyline intruder lane sets its base perimeter at `0.15 × base_separation` (`STORY_BASE_RADIUS_FACTOR`), clipped to `[100, 400]`.

1. Each team's spawn centroid is the mean of its players' personal spawns.
2. `computed_separation = horizontal_dist(team1_centroid, team2_centroid)`.
3. `base_separation = max(computed_separation, 500, observed_max_range × 0.3)` (`POSITIONING_MIN_BASE_SEPARATION`, `POSITIONING_BASE_SEP_MAXRANGE_FRAC`). The floor covers maps where both teams spawn close together (FFA and mod variants).

If either team has no placed spawns, `team_base[n] = null` and the separation falls back to the floor.

##### Movement band thresholds

| `activity_score` | Band | Interpretation |
|---|---|---|
| 0–20 | Garden Gnome | Stays at or near spawn almost the entire match |
| 21–40 | Territorial | Orbits the base, short pushes |
| 41–60 | Balanced | Mix of defense and offense |
| 61–80 | Mobile | Regular rotations, meaningful time out of base |
| 81–100 | Aggressive | Pushes deep, rarely returns, high path length |

Bands are fixed thresholds on `activity_score` (`POSITIONING_BANDS`). No single term reaches Aggressive. Time away from base is worth at most 50 points, reach 30 and path rate 20, so a score of 81 or more needs all three.

##### Known limitations

- **Pilot ejects read as less active.** `activity_score` keeps on-foot samples, and foot speed (~5 u/s) is far below vehicle speed.
- **`trail.t[]` is sparse.** Renderers must use `t[i]` as the time, not the array index.
- **The score has no unit, the constants do.** Two terms are ratios to this match's p95 and the third is a time share. The 300 u/s teleport floor, the `[100, 400]` radius clip and the 500 separation floor are fixed world units.
- **Scores are match-relative.** A 90 in a slow match and a 90 in a busy one are not the same thing. Compare across matches through the `career_stats` aggregates (`mean_movement_score`, `movement_band_dominant`), which average the per-match relative scores.

##### T-Key Usage (Target Lock)

The T key toggles target mode against the nearest enemy, a small tracking and aim-assist advantage. One press acquires the lock, which holds until the target dies or the player presses T again. The collector records whether a lock is active as `PlayerState.has_target` on every tick, and the pipeline turns that into a per-player time share.

- **Per-player metric.** `metrics.target_lock_pct = sum(has_target) / sample_count` over the kept 1 Hz samples of `UpdateTick.players[]`, 3 dp. Expect about 0.05–0.40 for active pilots and near 0 for FPS-style ground players.
- **Availability flag.** `positioning.has_target_lock_data` (mirrored on `match.has_target_lock_data` and manifest entries) is `true` when any sample had `has_target=true`. It gates the UI so a pre-schema match shows "no data" instead of a 0% bar.
- **Field present, nobody used T.** That match also gets `has_target_lock_data=false`. Protobuf implicit presence cannot tell "never set" from "false", and neither case carries a T-key signal, so both read "no data".
- **Absolute, unlike `activity_score`.** A 0.25 means a lock was active for a quarter of the player's samples, whatever anyone else did. So `career_stats[].mean_target_lock_pct` is a valid direct average, while `mean_movement_score` is an average of relative scores (the career Mobility tooltip says so).
- **Career aggregation.** `career_stats[].mean_target_lock_pct`, `career_stats[].matches_with_target_lock_data` and `meta.matches_with_target_lock_data`, built by `VTAggregate.build()` from `match_contributions.json`. Only matches with `has_target_lock_data=true` count, so pre-schema zeros do not dilute the average.
- **UI.** Per match: the 8th axis (T-Key Usage) of the Player Performance Radar (`js/charts-radar.js`, not the VSR-T composite) and a T-Key column on the Weapons & Accuracy table, joined from the unfiltered `positioning` block. Across matches: the T-Key Usage axis in `js/perf-axes.js` on the Players hub and profile pages, and the profile Compare grid's T-Key row (`mean_target_lock_pct`). Missing data shows "T-Key: no data" or an em dash. Not a VSR-T axis (v2.11).

##### Worked example

VTrider's score on match `2026-04-16T01-27-48.json` (the published sample match). The numbers come from the processed JSON, checked 2026-11-28.

Match-level normalizers across all 10 players:

```
p95_max_dist        = 1051.8
p95_path_per_sec    = 22.80
```

VTrider's first-pass metrics:

```
time_in_base_pct    = 0.256     (25.6% of kept samples were inside personal base radius)
max_dist            = 1024.0    (farthest point from spawn, in world units)
path_length_per_sec = 20.25     (non-teleport path / observed presence duration)
```

Score derivation:

```
term_a = 0.50 × (1 − 0.256)                        = 0.3720
term_b = 0.30 × min(1024.0 / 1051.8, 1.0)
       = 0.30 × 0.9736                             = 0.2921
term_c = 0.20 × min(20.25 / 22.80, 1.0)
       = 0.20 × 0.8883                             = 0.1777

activity_score = round(100 × (0.3720 + 0.2921 + 0.1777))
               = round(84.18)
               = 84

movement_band  = _band_for_score(84) = "Aggressive"    (since 84 >= 81)
```

VTrider spent about 74% of the match outside base, reached about 97% of the match's p95 distance and covered about 89% of its p95 path rate. All three terms sit near their ceilings, which puts the score over the Aggressive line.

F9bomber on the same match scores 72 (**Mobile**): `time_in_base_pct = 0.471` gives `term_a = 0.2645`, `max_dist = 1006.1` gives `term_b = 0.2870`, and `path_length_per_sec = 18.68` gives `term_c = 0.1639`. The normalizers are the same, and time in base accounts for about 11 of the 12 points between them.

##### History

- `PIPELINE_VERSION` 54: native-rate replay sidecar `data/processed/replay/<match_id>.bin.gz`. No `match.schema_version` bump.
- `match.schema_version` 28 (`PIPELINE_VERSION` 50): death-tick placeholders skipped before the 1 Hz gate. 729 such samples across 134 matches had survived as phantom points at map centre.
- `match.schema_version` 26 (`PIPELINE_VERSION` 46): `trail.target` and `trail.speed` added.
- `match.schema_version` 25 (`PIPELINE_VERSION` 45): `ship_timeline` added.
- `PIPELINE_VERSION` 44: leading teleport-prefix samples dropped from the trail. No `match.schema_version` bump.
- `match.schema_version` 18: `pilot_sec`, `reship_median_sec` and `reship_spells` added.
- `match.schema_version` 10: `trail.hp` and `trail.ammo` added.
- `match.schema_version` 9 (v2.8): `at_base_pilot_sec` and `at_base_pilot_share` added for the low-tier at-base lift.
- The 0–20 movement band was named Defensive before it became Garden Gnome.

#### `highlights`

Per-match award catalog: 12 cards that work on any match with the right data, plus four commander-economy cards on proto v4 matches. `compute_highlights()` in `scripts/process_stats.py` builds them from blocks the match already has (`leaderboard`, `top_rivalries`, `pickups`, `powerup_destructions`, `snipes`, `positioning`, `economy`, `builds`). A card whose data gate fails is omitted: no positioning, pickup or T-key data, no snipes, no resource or build telemetry. Match-global. The dashboard reads `currentData.highlights` and never narrows it under `filterState`. Present from `match.schema_version` 2. Older matches have no block and the UI hides the section.

The JSON keeps stable category keys. Two economy cards carry display labels unlike their keys: `the_tycoon` is "Elon Musk" and `war_machine` is "Conveyor Belt". The UI can rename a tile without rewriting stored JSON through `HIGHLIGHT_LABEL_OVERRIDES` in `js/highlights-render.js`, which shows `gunner` as "Trigger Happy".

Top-level shape:

| Field | Type | Description |
|---|---|---|
| `schema_version` | `number` | Inner highlights schema, independent of `match.schema_version`. Currently `2`: every card carries `value_breakdown`, and `the_bully.value` is `personal.pvp_dealt`. `bullet_sponge.value` still ranks on total `personal.received` (humans + PvE), and that asymmetry is intentional. Bumped when card definitions, payload shape or narrative bucketing change in a way that breaks the renderer |
| `cards` | `array` | Cards in render order (`HIGHLIGHTS_RENDER_ORDER`, see Catalog). At most 12, or 16 on v4 matches. Failed gates drop entries. An empty array is valid and hides the section |

Each entry in `cards[]`:

| Field | Type | Description |
|---|---|---|
| `category` | `string` | Stable snake_case id: `the_bully`, `the_grim_reaper`, `bullet_sponge`, `the_hustler`, `sharpshooter`, `gunner`, `puppeteer`, `frenemies`, `roadrunner`, `crate_pod_goblin`, `chris_kyle`, `the_locksmith`, plus v4 `the_tycoon`, `loose_collector`, `war_machine`, `first_upgrade` |
| `label` | `string` | Pipeline label from `HIGHLIGHTS_LABELS` (e.g. `"The Bully"`), as in the Catalog. The UI may override it (see above) |
| `icon` | `string` | Bootstrap Icons class (`bi-emoji-angry`, `bi-trophy-fill`, etc.) |
| `winner` | `object` | `{ type: "player", name, steam64 }`, or `{ type: "pair", a, b }` for `frenemies`. `steam64` is the leaderboard Steam64 string, else `null`. The four economy cards add `team` (1 or 2) and name that team's commander, falling back to `"Team N"` |
| `value` | `number` | Card metric, rounded by the pipeline. Format depends on `value_format` |
| `value_format` | `string` | Renderer hint for [`formatHighlightValue()`](../js/highlights-render.js). `"damage"`, `"count"`, `"score"`, `"distance"` and `"scrap"` print as integers with US thousands separators. `"ratio"` and `"kd"` print two decimals. `"percent"` and `"accuracy"` print `(value * 100).toFixed(1) + '%'`. `"duration"` prints `Nm:Ss` (e.g. `1m:30s`). `kd` formats like `ratio` but tells the breakdown line to show `{kills}K / {deaths}D`, with `(perfect)` when `deaths == 0` |
| `value_breakdown` | `object` | Present on every card. Context for the headline, shown as a sub-line and used by some copy tokens. Keys per category below |
| `runner_up` | `object \| null` | `{ name, value }`, rounded like the winner. For `frenemies` the name is `"A vs B"` with no Steam64. `null` when only one player passed the gate |
| `delta_pct` | `number \| null` | `(winner_value − runner_up_value) / runner_up_value`, or `(runner_up_value − winner_value) / runner_up_value` for lower-is-better `first_upgrade`, 3 dp. `null` with no runner-up or a runner-up value at or below 0 |
| `narrative` | `string` | Bucket from `delta_pct`: `"dominant"` (`delta_pct >= 0.50`), `"clear"` (`delta_pct >= 0.15`), else `"close"`. A `null` `delta_pct` (solo standout) reads as `"clear"`. Picks the copy bucket (see Renderer contract) |

##### Catalog (canonical render order, gates, tiebreakers)

| # | Category / Label | Icon | Source / formula | Floor / gate | Tiebreak |
|---|---|---|---|---|---|
| 1 | `the_bully` — The Bully | `bi-emoji-angry` | `max leaderboard[].personal.pvp_dealt` (player-on-player only, PvE excluded) | — | higher `personal.dealt` total, then `kills` |
| 2 | `the_grim_reaper` — The Grim Reaper | `bi-person-x-fill` | `max leaderboard[].kills` | `kills > 0` | higher `kd_ratio`, then higher `dealt` |
| 3 | `bullet_sponge` — Bullet Sponge | `bi-shield-fill` | `max leaderboard[].personal.received`: all damage absorbed, from humans **and** AI, turrets, scavs, mines and the world. The sponge soaks everything, while bullying counts humans only | — | higher `pvp_received`, so a true tie goes to whoever took more from real opponents |
| 4 | `the_hustler` — The Hustler | `bi-graph-up-arrow` | `max kd_ratio` (kills/deaths trade) | `kills >= 3` | higher `kills`. A 0-death run sorts as its kill count, and the renderer shows "(perfect)" instead of a K/D |
| 5 | `sharpshooter` — Sharpshooter | `bi-bullseye` | `max leaderboard[].personal.accuracy_est` (human hits exact, non-human hits reconstructed), else `personal.accuracy` | `shots_fired >= 100` | higher `shots_hit_est`, else `shots_hit` |
| 6 | `gunner` — Gunner | `bi-lightning-charge` | `max leaderboard[].personal.shots_fired` | — | higher `accuracy_est`, else `accuracy` |
| 7 | `puppeteer` — Puppeteer | `bi-diagram-3` | `max leaderboard[].assets.dealt` (turrets, scavs and deployables the player owns) | `assets.dealt > 0` | higher `personal.dealt` |
| 8 | `frenemies` — Frenemies *(pair card)* | `bi-people-fill` | `top_rivalries[0]`, both names. Value is the `total` mutual damage | `top_rivalries.length > 0 && total > 0` | — |
| 9 | `roadrunner` — Roadrunner | `bi-rocket-takeoff` | `max positioning.players[].metrics.activity_score` | `match.has_position_data && players[*].metrics.activity_score != null` | higher `path_length` |
| 10 | `crate_pod_goblin` — Pod Goblin | `bi-box-seam` | `max(pickups.by_player[name].count + powerup_destructions.by_player[name].count)` | combined total `> 0` | higher pickups count |
| 11 | `chris_kyle` — Chris Kyle | `bi-crosshair` | `max snipes.by_player[].count` | `snipes.totals.total > 0` | higher `kills` |
| 12 | `the_locksmith` — The Locksmith | `bi-lock-fill` | `max positioning.players[].metrics.target_lock_pct` | `match.has_target_lock_data && target_lock_pct >= 0.10` | longer presence (`sample_count`) |
| 13 | `the_tycoon` — Elon Musk | `bi-cash-stack` | `max economy.teams{n}.scrap_income`, scrap generated (winner = that team's commander) | `match.has_resource_data` | team slot (1 before 2) |
| 14 | `loose_collector` — Loose Collector | `bi-box-arrow-in-down` | `max economy.teams{n}.income_loose`, loose collected (winner = that team's commander) | `match.has_resource_data` and at least one side collected loose | team slot (1 before 2) |
| 15 | `war_machine` — Conveyor Belt | `bi-gear-wide-connected` | `max builds.teams{n}.combat_ship_value`, combat-ship value fielded (winner = that team's commander) | `match.has_build_data` | team slot (1 before 2) |
| 16 | `first_upgrade` — First Upgrade | `bi-arrow-up-circle` | `min economy.teams{n}.time_to_first_upgrade_sec` (first tick where `upgrade_count >= 1`, lower is better) | `match.has_resource_data` and at least one side upgraded | team slot (1 before 2) |

##### `value_breakdown` keys per category

| Category | Keys | Source / meaning |
|---|---|---|
| `the_bully` | `top_victim` (string \| null), `top_victim_damage` (number) | Argmax over `leaderboard[winner].hit_targets[*].damage`. `null` victim when the winner has no recorded `hit_targets` (legacy or damage-less match) |
| `the_grim_reaper` | `top_victim` (string \| null), `top_victim_count` (int) | Argmax over `kills.kill_rivalry_matrix[winner][*]` |
| `bullet_sponge` | `top_tormentor` (string \| null), `top_tormentor_damage` (number) | Column scan: argmax shooter over `rivalry_matrix[*][winner]` |
| `the_hustler` | `kills` (int), `deaths` (int) | From the leaderboard row. The renderer shows `(perfect)` instead of a ratio when `deaths == 0` |
| `sharpshooter` | `shots_hit` (int), `shots_fired` (int), `estimated` (bool) | From `leaderboard[winner].personal`. `shots_hit` is `shots_hit_est` when present. `estimated` is true when the card ranked on `accuracy_est`, and the renderer then appends "(est.)" |
| `gunner` | `accuracy` (number, 0-1, 3 dp), `estimated` (bool) | `leaderboard[winner].personal.accuracy_est`, else `personal.accuracy`. Empty `{}` when there is no estimate and the match has `has_bullet_hit_data: false` |
| `puppeteer` | `personal_dealt` (number) | `leaderboard[winner].personal.dealt`, for contrast against `assets.dealt` |
| `frenemies` | `a_to_b` (number), `b_to_a` (number) | Directional split from `top_rivalries[0]` |
| `roadrunner` | `movement_band` (string), `path_length` (int) | From `positioning.players[winner].metrics`. `path_length` rounded to whole units |
| `crate_pod_goblin` | `pickups` (int), `destructions` (int) | The two halves of the combined total |
| `chris_kyle` | `top_victim` (string \| null), `top_victim_count` (int) | Counter over `snipes.feed[]` where `sniper == winner.name`. Names are slot-derived (see [`snipes` block](#snipes)), so a victim is a real nickname for any slot in `slot_to_s64`, and `Team {N}` only when the slot has no Steam64 (recycled slot, AI victim) |
| `the_locksmith` | `seconds_locked` (int), `total_seconds` (int) | `target_lock_pct * sample_count` and `sample_count` |
| `the_tycoon` | `income_regen`, `income_loose`, `loose_collections`, `loose_share` | Income split of the winning commander's team (`loose_share` = `income_loose / scrap_income`). Renderer shows `{income_regen} scrap · {income_loose} loose` |
| `loose_collector` | *(empty)* | The headline is the loose amount. No sub-line, and the piece count stays out of display (loose terminology contract) |
| `war_machine` | `ships_built`, `units_built`, `builds_per_min` | Combat-ship count and production rate of the winning commander's team |
| `first_upgrade` | `upgrade_name` (string \| null) | Display name of the winner's first `*scup*` build-feed order (`Extractor+` / `Refinery+`) when build data exists |

##### Renderer contract

- `js/highlights-render.js` (`window.VTHighlights`) renders the grid for the match dashboard and, in career mode, for the Players hub. The dashboard passes `currentData.highlights`, never the narrowed `data` view from `getFilteredData()`. Same passthrough as `kills.by_vehicle` and the `*.totals` blocks.
- A match without a `highlights` key (before `match.schema_version` 2), or with an empty `cards` array, hides the section. No crash, no placeholder tiles.
- The grid is Bootstrap `row-cols-1 row-cols-sm-2 row-cols-md-3 row-cols-lg-4 row-cols-xl-6 g-3`. Twelve cards lay out 6×2 on xl, 4×3 on lg, 3×4 on md, 2×6 on sm and one column on xs.
- Copy lives in `HIGHLIGHT_COPY[category][narrative] = string[]` in [`js/highlights-render.js`](../js/highlights-render.js), three lines per bucket. A small FNV-1a-style hash of `match.id` and the category picks the line, so re-renders are byte-identical and two matches do not echo each other. A line whose `{token}` would be empty (a `{top_victim}` line on a match with no kill data) is skipped for the next one in the bucket. A missing narrative bucket falls back to `clear`.

**Headline unit suffixes** are presentation only, not part of the JSON. `HIGHLIGHT_UNITS` in `js/highlights-render.js` adds a small muted unit after the headline and runner-up values:

| Unit | Categories |
|---|---|
| `"dmg"` | `the_bully`, `bullet_sponge`, `puppeteer`, `frenemies` |
| `"kills"` | `the_grim_reaper` |
| `"K/D"` | `the_hustler` |
| `"shots"` | `gunner` |
| `"mvnt"` | `roadrunner` (project shorthand for "Movemint", the activity index) |
| `"snipes"` | `chris_kyle` |
| `"scrap"` | `the_tycoon`, `war_machine` |
| `"loose"` | `loose_collector` |
| `"upgrade"` | `first_upgrade` |
| none | `sharpshooter` and `the_locksmith` (their `accuracy` / `percent` formats already print `%`), `crate_pod_goblin` (its breakdown reads "X grabbed · Y denied") |

##### History

- `match.schema_version` 32: Sharpshooter ranks on `accuracy_est`, and the Sharpshooter and Gunner breakdowns gained `estimated`.
- `match.schema_version` 17 (proto v4): the four commander-economy cards added (12 → 16 cards).
- v15: on matches with `has_bullet_hit_data: false`, Gunner drops its accuracy breakdown.
- Highlights `schema_version` 2: `value_breakdown` on every card, and `the_bully.value` moved from `personal.dealt` to `personal.pvp_dealt`. Version 1 was the bare-scalar shape.
- `match.schema_version` 2: `highlights` block added.

### `match_contributions.json` + In-Memory Aggregate

The pipeline writes `data/processed/match_contributions.json`, a dict keyed by `<match_id>.json` whose values are slim per-match contributions from `_extract_contribution()` in `scripts/process_stats.py`. The browser sums a chosen subset of them with `VTAggregate.build(contributions, fileIds, elo, opts)` in [js/all-matches-aggregator.js](../js/all-matches-aggregator.js). The match dashboard (`matches/index.html`) does not load the aggregator, and the match picker never scopes it. Three pages call it:

- **Players hub and player profiles** (`player/`, `js/players-hub.js`, `js/player.js`): every id for the all-time rows. The hub's filter bar picks `fileIds` by period and format and turns its faction, ship, weapon and role facets into `opts.rowFilter`. The hub also exposes the file as `window.__vtContributions` for `js/players-tab.js`.
- **Meta page** (`js/meta.js`): every id, for `meta_charts` and `faction_stats`.
- **ELO page** (`js/elo.js`): every id, to join `career_stats` onto the ladder.

The pipeline no longer writes `all_matches.json`, and `build_all_matches_aggregate()` in `scripts/process_stats.py` is unwired reference code. `build()` returns eight in-memory keys. The tables below cover `meta`, `career_stats`, `global_weapon_meta` and `global_rivalries`. §12 covers `commander_stats`, `faction_stats`, `meta_charts` and `career_highlights`.

#### Contribution shape (per match in `match_contributions.json`)

```json
{
  "2026-04-16T01-27-48.json": {
    "id": "2026-04-16T01-27-48",
    "map": "havenvsr.bzn",
    "date": "2026-04-16T01:27:48.447651+00:00",
    "duration_sec": 847.8,
    "submitter": "VTrider",
    "player_count": 10,
    "match_format": "team",
    "has_position_data": true,
    "has_target_lock_data": false,
    "has_pickup_data": false,
    "has_bullet_hit_data": true,
    "has_resource_data": false, "has_build_data": false,
    "commander_economy": null,
    "sentinel_damage_count": 0,
    "team_leaders": { "1": { "name": "VTrider", "s64": "7656..." }, "2": { "name": "Domakus", "s64": "7656..." } },
    "team_factions": { "1": { "code": "i", "name": "ISDF" }, "2": { "code": "f", "name": "Scion" } },
    "winner": { "team": 1, "decided_by": "clean_win" },
    "leaderboard": [
      {
        "player_id": "VTrider", "name": "VTrider", "steam64": "7656...",
        "slot": 1, "team": 1, "is_commander": true,
        "is_campod": false, "is_low_activity": false, "is_zero_damage": false,
        "dealt": 75489.3, "received": 33462.1,
        "pvp_dealt": 35058.7, "pve_dealt": 40430.6,
        "pvp_received": 31936.1, "pve_received": 1526.0,
        "asset_dealt": 0.0, "structure_dealt": 4218.7,
        "shots_fired": 3700, "shots_hit": 3116, "shots_hit_est": 3116, "pve_shots_hit_est": 0, "pvp_shots_hit": 2800,
        "kills": 12, "deaths": 4, "pvp_kills": 9, "pve_kills": 3, "pvp_deaths": 3, "pve_deaths": 1,
        "effective_pvp_kills": 7.4, "pvp_assists": 5,
        "self_dealt": 0.0, "self_received": 0.0, "self_kills": 0, "self_deaths": 0, "self_shots_hit": 0,
        "pickups": 17,
        "weapon_breakdown": { "Minigun": { "dealt": 20576.0, "shots": 958, "hits": 651,
          "pvp_hits": 600, "self_hits": 0, "pve_hits_est": 0, "hits_est": 651 } },
        "loadout": { "ships": { "ivscout_vsr.odf": { "name": "ivscout_vsr", "share": 0.62, "seconds": 525.1 } },
                     "primary_ship": { "odf": "ivscout_vsr.odf", "name": "ivscout_vsr", "share": 0.62 },
                     "secondary_ship": null, "ship_diversity": 1, "active_seconds": 847.8 },
        "per_ship_combat": [ { "ship": "ivscout_vsr.odf", "ship_name": "ivscout_vsr", "time_seconds": 525.1,
                               "kills": 12, "deaths": 4, "pvp_kills": 9, "pvp_deaths": 3, "dealt": 75489.3,
                               "shots": 3700, "hits": 3116, "pvp_hits": 2800 } ],
        "activity_score": 84, "movement_band": "Aggressive",
        "path_length": 17154.2,
        "target_lock_pct": null,
        "perf_axes": { "enemy_damage_share": { "raw": 0.1843, "z": 0.607 },
                       "net_damage_share":   { "raw": 0.1103, "z": 0.592 },
                       "thug_kill_rate":     { "raw": 0.85,   "z": 0.023 } }
      }
    ],
    "weapon_meta": [
      { "weapon": "Minigun", "total_damage": 20576.0, "total_shots": 958, "total_hits": 651, "total_hits_est": 651 }
    ],
    "rivalry_matrix": { "VTrider": { "Domakus": 18900.1 } },
    "snipes_by_player": { "VTrider": 2 },
    "powerup_destructions_by_player": {},
    "perf_axes_version": 1,
    "highlight_awards": [
      { "category": "the_bully", "winner_steam64": "7656...", "winner_name": "VTrider", "runner_up_name": "Domakus", "value": 35058.7 }
    ],
    "void": false
  }
}
```

Notes on the slice:

- Leaderboard rows flatten `personal.*` to top-level keys (`personal.dealt` becomes `dealt`). For a merged account, every name field carries the target name (`scripts/identity_aliases.py`, §10.4).
- `team` is the team number (1 or 2), so the row's faction is `team_factions[String(row.team)].code`. `is_commander` is true for slots 1 and 6.
- `loadout.ships[*].name`, `primary_ship.name` and `per_ship_combat[].ship_name` are raw ODF stems, as on the per-match leaderboard. `data/processed/ship_names.json` (`{schema_version, names: {stem: name}}`) labels them, resolved from the ODF `unitName`, then `odf_map`, then the stem.
- `commander_economy` is `null` unless the match has v4 resource or build data. Otherwise keys `"1"` and `"2"` each hold that side's commander `steam64` plus `scrap_income`, `income_loose`, `loose_collections`, `scrap_spent_units`, `ships_built`, `combat_ship_value`, `builds_total`, `cancels`, `mean_float_ratio`, `peak_pool_count`, `pool_advantage_integral`, `upgrades_final` and `median_rebuild_latency_sec`. Fields from a half the session lacks are `null`.
- When the match lacks a flag, `has_bullet_hit_data` defaults to `true` and `has_resource_data` / `has_build_data` to `false`.
- `void: true` (an operator void) makes the aggregator skip the whole match.
- Not in the slice: `range_hist`, `range_pct_hist`, `distance_buckets` and the `enemy_*` damage split from match schema 33.

**Descriptive performance axes (`perf_axes`).** `scripts/perf_axes.py` gives every rated row `{axis: {raw, z}}`. Campod, low-activity and zero-damage rows carry `null`. The catalog has ten axes:

- `enemy_damage_share`, the current VSR-T axis.
- The retired VSR-T axes `net_damage_share`, `thug_kill_rate`, `thug_efficiency`, `pve_share` and `mobility`, plus `thug_accuracy` (omitted when `has_bullet_hit_data` is false), `target_lock_pct` (omitted without `has_target_lock_data`) and `snipe_bonus` (`min(snipes / 5, 1)`, omitted when nobody sniped).
- `survivability`, a descriptive 60/40 blend of damage-trade ratio and K/D, each clipped at the lobby p95.

`z = clip(zscore_lobby(raw), -2, +2) / 2 ∈ [-1, +1]` follows the `elo_history` `axis_contributions` convention, with no commander shift and no low-tier lift. `raw` has 4 decimals and `z` has 3. An axis the builder reports unavailable for the whole lobby is left out of every row of that match. The block is display-only: the player pages and Players hub read it, and `scripts/elo*.py` never does (gate `_investigation/check_perf_axes.py`). The lobby mean of `z` is 0 by construction, so the hub's trend charts use the absolute per-row stats instead. `perf_axes_version` on the entry names the catalog version (1).

**Awards slice (`highlight_awards`).** One entry per `highlights.cards[]` card with a winner: `{category, winner_steam64 (null for pair cards), winner_name, runner_up_name, value}`. A pair card (Frenemies) names both players in `winner_name`. The aggregator folds the slice into `career_stats[].award_counts` (`{category: {wins, runner_ups, last_win_id, last_win_date}}`) for the profile's Awards cabinet. Display-only.

#### Per-match range and mine fields

These four field groups live on the per-match `<match_id>.json`, not in the contribution slice.

**Engagement range.** Present from `match.schema_version` 11 on proto v2 and later (v1 has no `BulletHit.distance_to_target`).

| Field | Type | Description |
|---|---|---|
| `match.distance_bin_edges` | `number[]` \| `null` | Shared bin layout in meters for every `range_hist` array and `distance_buckets`. `null` on v1 and no-distance matches. Bin `i` = `[edges[i-1], edges[i])`. The last bin is the overflow `[edges[-1], inf)`, so a histogram has `len(edges)+1` bins. |
| `weapon_breakdown[w].range_hist` | `{pvp?: number[], pve?: number[]}` | Per-weapon hit-distance histogram per channel. `pvp` = player-vs-player hits, self-hits excluded. `pve` = player shooter, non-player victim. A channel with no hits is omitted, and `range_hist` is absent when neither channel recorded distance. |
| `personal.distance_buckets` | `{pvp:{close,mid,long,extreme}, pve:{...}}` \| `null` | Per-player range fingerprint (hit counts) with boundaries `0-50 / 50-150 / 150-400 / >400` m. `null` when the player had no range data. |

Weapon and ship access drive range more than skill does, so these fields are playstyle data, never a skill signal or a VSR-T axis. The dashboard sums the histograms over the player-filtered roster and across channels (`Both` = `pvp`+`pve`) for the Weapon Engagement Range card. The Accuracy & Range table (`#accuracy-table`) draws `distance_buckets` in its Range column. Both need `match.bullet_hit_distance.with_distance > 0`.

**Weapon-fair `%` of max range.** Present from `match.schema_version` 12 on proto v2 and later.

| Field | Type | Description |
|---|---|---|
| `match.distance_pct_bin_edges` | `number[]` \| `null` | Shared `%`-bin layout for `range_pct_hist`: `[10,20,...,100,120]`, last bin `>120%` (past book range). `null` on v1 and on matches with no usable max range. |
| `match.weapon_ranges` | `{display: number}` \| `null` | Hit-weighted theoretical max range in meters per weapon display name, from ODF `shotSpeed * lifeSpan`. Drives the meters view's max-range marker and tooltips. |
| `weapon_breakdown[w].range_pct_hist` | `{pvp?: number[], pve?: number[]}` | Per-weapon histogram of `100 * distance / ordnance_max_range`, per channel. Only hits whose ordnance has a usable (non-lobbed) max range. |
| `match.bullet_hit_distance.with_max_range` | `number` | Distance-bearing hits that also had a usable max range (they fed the `%` histograms). Coverage figure next to `with_distance`. |

Dividing by each round's own max range removes the weapon-choice effect that raw meters carry. The view drives the card's `Meters | % of max` toggle and the table's Envelope column (mean `%` of max over the player's hits, median in the tooltip). `MAX_REASONABLE_RANGE = 2000` excludes lobbed and timed ordnance (`lifeSpan ~ 1e30`), which still counts in meters.

**Death-tick placeholder guard.** Present from `match.schema_version` 28. On the tick a unit dies, the engine writes its `PlayerState` at `position == (0,0,0)` with negative `health`. A `BulletHit` landing on that tick measures `distance_to_target` to the world origin, which reads 300-800 m on VSR maps. Two guards drop that range sample. The hit still counts, so `hits`, `shots_hit` and every accuracy figure are unchanged.

| Field | Type | Description |
|---|---|---|
| `match.bullet_hit_distance.rejected_implausible` | `number` | Range samples the guards dropped. Not subtracted from `count`, because the hit happened. Expect a fraction of a percent of distance-bearing hits. A spike means a guard is misfiring or the collector regressed. |

- **Guard A** drops `distance > book_max * DIST_SANITY_BOOK_FACTOR` (1.5). `shotSpeed * lifeSpan` is a hard ceiling. Real overshoot tops out near +33%, while artifacts run 3-8x.
- **Guard B** drops a distance that matches `dist(shooter, origin)` within `DIST_ORIGIN_REL_TOL` / `DIST_ORIGIN_ABS_TOL` (0.02 / 5 m) and is already outside the book envelope. The second condition rules out false positives for ordnance with a book range.

The evidence chain and the same fix for positioning and `hp_efficiency` are in `.cursor/rules/data-schema.mdc`, "Death-tick (0,0,0) position placeholder".

**Player-laid mine attribution.** Present from `match.schema_version` 35. A laid mine detonates as its own entity, so its `DamageDealt` carries `shooter = 0` and names the layer only through `shooter_team`. The pipeline credits that damage to the slot's human when they had piloted a carrier of the mine: on v2+ the `shooter_odf` is a `Mine`-bucket stem, and v1 (no `shooter_odf`) uses the mine-only ordnance stems from `build_mine_ordnance_odfs_v1`. A `UnitDestroyed` whose `killer_odf` is a Mine entity is credited the same way. Uncredited mine damage stays in `assets.dealt`, which `enemy_damage_share` does not read.

| Field | Type | Description |
|---|---|---|
| `match.mine_attribution.events` | `number` | Damage events moved from the asset pool to the layer. |
| `match.mine_attribution.damage` | `number` | Damage moved. Invariant: `Σ personal.dealt + Σ assets.dealt` per match is unchanged. |
| `match.mine_attribution.kills` | `number` | Kills credited to layers. Sums `by_player[].kills`, including a mine that killed the layer's own ship. Pilot victims are not counted. |
| `match.mine_attribution.odfs` | `string[]` | Sorted mine stems seen in this match (the entity on v2+, the ordnance stem on v1). |
| `match.mine_attribution.by_player` | `object` | Steam64 → `{dealt, pvp_dealt, self_dealt, kills}`, plus `self_kills` when non-zero. Sums to `damage` and `kills` within rounding. The raw-browser Reconcile view adds these because the wire shooter is still 0. |
| `match.mine_attribution.guard_rejected` | `object` | `{events, damage, kills}` left as assets: a mine whose slot had no human, or whose human had not flown a carrier. A jump means AI is laying mines or the carrier set is too narrow. |
| `kills.feed[].killer_via_mine` | `bool` | Present and true only when this kill was reattributed from a mine entity. The dashboard draws a `mine` chip. Omitted otherwise. |

Direct-fire weapons, turrets and wreck explosions stay in `asset_dealt`. Full derivation: `.cursor/rules/data-schema.mdc` "Player-laid mine damage and kills".

History: v35 (`match.schema_version` 35) moved laid-mine damage and kills off `asset_dealt` onto the layer, 346,964.5 damage and 20 kills on the 312-match reprocess. v28 added the death-tick guards, which rejected 1,976 range samples (0.40% of distance-bearing hits) on the corpus at the time.

#### Aggregate shape (built in-memory by `VTAggregate.build()`)

`build()` sums the contributions named in `fileIds`, skipping voided matches and unknown ids. A row flagged `is_campod`, `is_low_activity` or `is_zero_damage` adds nothing to any per-player tally (§10.2). Match-level rollups (`meta`, `global_weapon_meta`, the `global_rivalries` sums, `faction_stats`, `meta_charts`) count every non-void match.

**Career-roster threshold.** After summing, `build()` drops every `career_stats[]` row whose `matches_played` in this scope is below the threshold, so a player with 30 career matches who appears in 3 of the passed `fileIds` is dropped. The kept names then filter `global_rivalries[]`, `commander_stats` and the player-rooted `career_highlights` cards. The threshold is `MIN_CAREER_MATCHES` (5) unless the caller passes `opts.minMatchesThreshold`. The Players hub, player profiles and the ELO page pass `0` and apply their own 5-match floors in page code. The Meta page uses the default. `global_weapon_meta`, the `meta` totals and per-match views ignore the threshold.

**Row filter.** `opts.rowFilter(row, entry)` is an optional predicate. A row it rejects is omitted from every per-player tally (career rows, commander economy, awards), the same way the exclusion flags omit rows. Match-level rollups ignore it. `js/perf-axes.js::rowFilter(filters)` builds it from the Players hub and Performance tab facets: faction via `team_factions[row.team].code`, ship via `loadout.primary_ship`, weapon when it carried `PERF_WEAPON_MIN_SHARE` (20%) of the row's damage, role via `is_commander`. Period and format select `fileIds` instead (`fileIdsFor()`).

**Commander economy averages.** §12 documents `commander_stats`. Each row in `commander_stats.rows[]` also carries per-match averages beside the `total_*` / `peak_pools` fields: `avg_scrap_income`, `avg_income_loose` and `avg_peak_pools` over `econ_matches` (matches with resource data), and `avg_ships_built`, `avg_combat_ship_value` and `avg_scrap_spent` over `build_matches` (matches with build data). Each is `null` when its denominator is 0. A commander's slice counts only when their own leaderboard row counted in that match.

#### `meta`

| Field | Type | Description |
|---|---|---|
| `match_count` | `number` | Number of `fileIds` passed in, void matches included |
| `total_duration_sec` | `number` | Sum of match durations, 1 decimal |
| `maps_played` | `string[]` | Sorted unique map files (`map` on the contribution) |
| `date_range` | `[string, string]` | Earliest and latest match day (`YYYY-MM-DD`). `[]` when no match counted |
| `submitters` | `string[]` | Sorted unique submitter usernames |
| `matches_with_positioning` | `number` | Matches whose `has_position_data` is `true` |
| `matches_with_target_lock_data` | `number` | Matches whose `has_target_lock_data` is `true` (someone used target mode at least once) |
| `matches_with_resource_data` | `number` | Matches whose `has_resource_data` is `true` (proto v4 economy) |
| `matches_with_bullet_hit_data` | `number` | Matches carrying BulletHit data (`has_bullet_hit_data` not `false`) |
| `total_sentinel_damage_dropped` | `number` | Sum of `sentinel_damage_count`, in logical damage records (one v1 DamageDealt + DamageReceived pair, or one v2+ DamageDealt). See [§7](#7-sentinel-damage-filter) |
| `matches_with_sentinel_damage` | `string[]` | Match ids whose `sentinel_damage_count > 0` |
| `min_career_matches` | `number` | Threshold this build used: 5 by default, 0 on the Players hub, player profiles and ELO page |
| `players_dropped_by_min_matches` | `number` | `career_stats[]` rows the threshold pruned from this build (0 when nobody was below it) |

#### `career_stats[]`

One row per player in scope, keyed by Steam64 (the name on legacy rows), sorted by `total_dealt` descending, then name. Each row carries the last name seen in `fileIds` order.

| Field | Type | Description |
|---|---|---|
| `player_id` | `string` | Player id from the contribution (the display name) |
| `name` | `string` | Player display name |
| `steam64` | `string \| null` | First Steam64 seen. `null` only on legacy rows |
| `matches_played` | `number` | Matches this player counted in (excluded rows skipped) |
| `total_dealt` / `total_received` | `number` | Personal damage dealt / received |
| `total_pvp_dealt` / `total_pve_dealt` | `number` | Sums of per-match `personal.pvp_dealt` / `personal.pve_dealt` |
| `total_pvp_received` / `total_pve_received` | `number` | Damage received from other humans / from AI units and the world |
| `total_self_dealt`, `total_self_received`, `total_self_kills`, `total_self_deaths`, `total_self_shots_hit` | `number` | Self-inflicted totals (match schema 8). Audit fields that no page reads |
| `total_asset_dealt` | `number` | Asset damage dealt |
| `total_shots_fired`, `total_shots_hit`, `total_pvp_shots_hit` | `number` | Shot sums over matches with BulletHit data |
| `matches_with_bullet_hit_data` | `number` | Denominator for the shot sums |
| `overall_accuracy` / `pvp_accuracy` | `number` | `total_shots_hit / total_shots_fired` and `total_pvp_shots_hit / total_shots_fired`, 3 decimals |
| `total_shots_hit_est`, `total_pve_shots_hit_est`, `overall_accuracy_est` | `number` | Reconstructed hits (match schema 32). Matches without BulletHit data still count when they carry `shots_hit_est` |
| `total_kills` / `total_deaths` | `number` | Real-vehicle kills and deaths. Powerup pickups, powerup and crate destructions, deployables and on-foot pilot victims never count (§8) |
| `total_pvp_kills`, `total_pve_kills`, `total_pvp_deaths`, `total_pve_deaths` | `number` | PvP / PvE split of kills and deaths |
| `total_effective_pvp_kills` / `total_pvp_assists` | `number` | Assist-aware PvP kill credit (1 decimal) and assist count (match schema 13). Pre-v13 rows fall back to raw `pvp_kills` |
| `total_pickups` | `number` | Sum of `pickups.by_player[name].count`. Matches without pickup data add 0 |
| `total_snipes` / `total_destructions` | `number` | Sums of `snipes_by_player` / `powerup_destructions_by_player` |
| `matches_as_commander` / `matches_as_thug` | `number` | Role split by `is_commander` |
| `faction_match_count` | `object` | `{i, e, f}` matches played per faction |
| `teammates_seen_count` | `number` | Distinct teammates across the scope |
| `fav_weapon` | `string` | Weapon with the most damage dealt, `"—"` when no weapon dealt damage |
| `best_match` | `object` | `{ id, map, dealt }` for the match with the highest personal dealt |
| `weapon_breakdown` | `object` | Weapon name → `{ dealt, shots, hits, hits_est, pve_hits_est, pvp_hits, accuracy, accuracy_est, pvp_accuracy }`, sorted by name. Matches without BulletHit data add only `dealt` |
| `career_loadout` | `object \| null` | Summed `loadout`: `ships`, `primary_ship` and `secondary_ship` rederived from summed seconds, `ship_diversity`, `active_seconds`. `null` with no ship time |
| `career_per_ship_combat` | `object[]` | One row per ship with time: summed `per_ship_combat` fields plus `matches`, `pve_kills`, `pve_deaths`, `accuracy`, `pvp_accuracy`, `dpm`, `kd`. Longest time first |
| `mean_weapons_used` | `number` | Mean distinct weapons per match (`len(weapon_breakdown)`), 1 decimal like `build_all_matches_aggregate()`. A valid direct average (the per-match count is absolute). `0` with no matches. Only the career mode of `js/charts-radar.js` reads it, and no page draws that today |
| `mean_movement_score` | `number \| null` | Mean `activity_score` over matches with positioning data, `null` when `matches_with_positioning = 0`. An average of match-relative scores, so an approximation (see Positioning Block Known limitations) |
| `movement_score_stddev` | `number \| null` | Population stddev of per-match `activity_score`. 0 for one match, `null` for none |
| `movement_band_dominant` | `string \| null` | Most common `movement_band` |
| `movement_band_distribution` | `object` | Band name → count of matches in that band |
| `total_path_length` | `number` | Sum of `metrics.path_length` across those matches |
| `matches_with_positioning` | `number` | Matches where this player had a positioning entry. Denominator for `mean_movement_score` / `total_path_length` |
| `mean_target_lock_pct` | `number \| null` | Mean `target_lock_pct` across matches with `has_target_lock_data=true` and a positioning entry. A valid direct average (the value is absolute). `null` when `matches_with_target_lock_data = 0` |
| `matches_with_target_lock_data` | `number` | Denominator for `mean_target_lock_pct`. Always `<= matches_with_positioning`. The gap is matches with positioning but no T-key signal |
| `perf_axes` | `object` | axis → `{ mean_z, mean_raw, n }` over this player's rated rows in scope (`mean_z` 3 dp, `mean_raw` 4 dp), axes with `n > 0` only. Means of per-match lobby z, so they compare players against the lobbies they were in. Never a rating input. Feeds the Performance tab, compare radar and hub percentiles (`VTPerfAxes.percentileOf`) |
| `award_counts` | `object` | Awards cabinet: per-match Highlights category → `{ wins, runner_ups, last_win_id, last_win_date }`, credited only when the player's row counted in that match (exclusion flags and `rowFilter` apply) |
| `format_counts` | `object` | `{ "1v1", "2v2", team, other }` appearance counts from the contribution `match_format`. A missing format counts as `other` |
| `wins` / `losses` | `object` | `{ total, as_commander, as_thug }` on determined-winner matches (`winner.team` 1 / 2, `decided_by` not `unclear`) |
| `matches_with_determined_winner` | `number` | Denominator for the W–L split |

#### `global_weapon_meta[]`

Per-weapon totals summed from every non-void contribution's `weapon_meta`, keyed by display name: `{weapon, total_damage, total_shots, total_hits, total_hits_est, accuracy, accuracy_est}`. Same structure as per-match `weapon_meta`, without its `odf` and `users` fields. Sorted by `total_damage` descending, then name. Exclusion flags, `rowFilter` and the career threshold do not touch it.

#### `global_rivalries[]`

Damage pairs summed from every non-void contribution's `rivalry_matrix`: `{a, b, a_steam64, b_steam64, a_to_b, b_to_a, total}`, with `a` and `b` in sorted order. Same structure as per-match `top_rivalries` plus the two Steam64 fields, joined from the kept career rows. Pairs touching a player below the career threshold are dropped, then the list keeps the top 10 by `total`.

---

## 6. Datapoint Glossary

Short definitions of the terms on the dashboard and in the processed JSON, A to Z. Each row names the source and the computation, and the owning section in §2-§5 holds the detail. The Match Highlights cards follow that row in render order.

| Datapoint | Definition | Source | Computation |
|---|---|---|---|
| **Accuracy (Player)** | Share of a player's shots that hit another player. The collector writes `BulletHit` only when shooter and victim are both players, so rounds into extractors, AI units and buildings are not hits. | `BulletInit`, `BulletHit` | `personal.accuracy = shots_hit / shots_fired`, 3 dp. Accuracy surfaces show Accuracy (estimated) instead when it exists. |
| **Accuracy (estimated)** | Human hits plus non-human hits rebuilt from damage events. Marked `~` in the UI. | `BulletInit`, `BulletHit`, `DamageDealt` | `personal.accuracy_est = shots_hit_est / shots_fired`. Per weapon, `pve_hits_est = min(DD_nonhuman / r, shots − pvp_hits − self_hits)`, where `DD_nonhuman` counts the player's damage events on non-players and `r = DD_pvp / BH_pvp` is that weapon's damage events per PvP hit in this match (else the match's hit-weighted median across weapons). `hits_est_source` names the method (§5 `leaderboard[]`). |
| **Accuracy (Weapon)** | One weapon's hit rate across every player who fired it. | `BulletInit`, `BulletHit` per ODF | `weapon_meta[].accuracy = total_hits / total_shots`. The dashboard shows `accuracy_est` (`total_hits_est / total_shots`) when present. |
| **Asset Damage Dealt** | Damage dealt by a player's AI units and buildings. | `DamageDealt` where `shooter = 0` | Sum of `amount` by owning slot (`shooter_team`, `team` on v1) into `leaderboard[].assets.dealt` and `asset_damage`. A mine the player laid counts as personal damage when they had flown its carrier (§2 Attribution Logic). |
| **Asset Damage Received** | Damage taken by a player's AI units and buildings. | `DamageDealt` where `victim = 0` (v1: `DamageReceived`) | Sum of `amount` by owning slot (`victim_team`) into `assets.received` and `asset_damage`. |
| **Base-to-Base Distance** | How far apart the two teams spawned in this match. | `UpdateTick.players[].position` | Each spawn is the median of a player's first 3 kept 1 Hz samples. Team centroids in (x, z), then `sqrt(dx² + dz²)`, with no floor (unlike `base_separation`). `null` when a team has no spawns. `positioning.base_to_base_distance`, mirrored on `match`, shown as Empirical base-to-base in the Map Info Modal. |
| **Base-to-Base Distance (Canonical)** | The designed recycler-to-recycler distance from the map catalog. | `data/map-registry.json[<mapKey>].canonical_b2b` (vsrmaplist `Size.baseToBase`), else `BZ2API.VSR_MAP_DATA[<mapKey>].baseToBase` | Shown as Canonical base-to-base in the Map Info Modal, in the same modal as the empirical value. The two differ by a few units because players drift in their first samples. |
| **Best Match** | The match where a player dealt the most personal damage. | `leaderboard[].personal.dealt` across contributions | `career_stats[].best_match = { id, map, dealt }`, built by `VTAggregate.build()`. No page draws it today. |
| **Canonical Map Size** | Map edge length from the catalog. | `data/map-registry.json[<mapKey>].formatted_size`, else `canonical_size`, else `BZ2API.VSR_MAP_DATA[<mapKey>].size * 2` (the library stores half the edge) | The Map Info Modal's Canonical size row prints `formatted_size` as-is (e.g. `"1024x1024"`), otherwise `~Nm`. vsrmaplist `Size.size` is already the full edge. The same fields sit on `data/maps/<mapFile>.json`. |
| **Config Mod** | Server configuration mod. | `StatHeader.active_config_mod` | `match.config_mod`, copied from the header. |
| **Date** | When the match started. | `StatHeader.start_time` | Protobuf Timestamp to ISO datetime in `match.date`. The match ID comes from the same timestamp. |
| **Deaths** | Times a player's unit was destroyed. | `UnitDestroyed` where `victim` = player Steam64 | Count per player (`leaderboard[].deaths`). Only real-vehicle destructions count: the four-way classification ([§8](#8-unitdestroyed-classification-powerup-economy)) removes pickups, powerup destructions and deployables first, and dying on foot as a pilot is not a death. |
| **Deployable Destruction** | A mine or deployable utility that self-detonated, expired or was shot. | `UnitDestroyed` where `victim_odf` is in `KNOWN_DEPLOYABLE_ODFS` (only the flame mine `fball2c.odf`) | Counted in `deployable_destructions.{by_player, by_odf, totals}`, with no feed. Kept out of `kills.*`. See [§8](#8-unitdestroyed-classification-powerup-economy). |
| **Duration** | How long the match lasted. | Every event with a `tick` | `match.duration_sec = (max_tick - min_tick) / tick_rate`. |
| **Faction Accuracy** | A team's hit rate. | `BulletInit`, `BulletHit` by team | `faction_totals[n].accuracy = hits / shots`. The Outcome card shows `accuracy_est` (`hits_est / shots`) when present. |
| **Faction Total Dealt** | All damage a team dealt, players and AI units. | `DamageDealt` by shooter slot | `faction_totals[n].total_dealt`, summed during the event pass. |
| **Faction Total Received** | All damage a team took, players and AI units. | `DamageDealt` by victim slot (v1: `DamageReceived`) | `faction_totals[n].total_received`, summed during the event pass. |
| **Favorite Weapon** | The weapon a player dealt the most damage with. | `DamageDealt` per player per ODF | `personal.fav_weapon`: the display name with the largest dealt total, `"—"` when nothing dealt damage. |
| **Formatted Map Size** | The catalog map size as a display string, e.g. `"1024x1024"`. | `data/map-registry.json[<mapKey>].formatted_size` from vsrmaplist `Size.formattedSize` | First choice for the Map Info Modal's Canonical size row. Absent when the map has no vsrmaplist entry, and the row then falls back to `~Nm`. Match-global. |
| **Hit Distribution** | Which players a shooter hit most, with the damage behind it. | `BulletHit` (hits), `rivalry_matrix` (damage) | `leaderboard[].hit_targets[victim] = { hits, damage }`, self excluded. Damage per hit = `damage / hits`. The Overview profile card lists the top 3 as Most Hit. |
| **Image Calibration** | Optional hand-tuned rectangle saying which world area a map image covers. | `data/maps/<mapFile>.json` → `image_calibration.image_bounds_world = { min:{x,z}, max:{x,z} }` | `null` by default. `getMapMeta()` in `js/app.js` resolves `imageBounds` from it, else from `match.terrain_bounds` (2D xz). `scripts/build_map_registry.py` keeps it across reruns. Tuning workflow in `DEVELOPER_GUIDE.md` §10. |
| **Kill Rivalry** | How many times one player killed another. | `UnitDestroyed` where both `killer > 0` and `victim > 0` | `kills.kill_rivalry_matrix[killer][victim]`. Self-kills and on-foot pilot victims are left out. |
| **Kills** | Times a player destroyed a unit. | `UnitDestroyed` where `killer` = player Steam64 | Count per player (`leaderboard[].kills`), real-vehicle destructions only ([§8](#8-unitdestroyed-classification-powerup-economy)). Includes self-kills and, from `match.schema_version` 35, kills by a mine the player laid. Killing an on-foot pilot earns nothing. |
| **Map** | The BZCC map played. | `StatHeader.map` | `match.map`, copied from the header. The match name comes from the registry title (§4 Match Info Banner). |
| **Map Image** | The map's top-down picture. | iondriver `getdata.php` `data.image`, else `data/vsrmaplist.json[].Image` (the same content-addressed `assets/<sha>.png` on the iondriver host). Saved as `data/maps/<mapFile>.<ext>` | Downloaded by `scripts/build_map_registry.py`. Shown as the 70×70 banner thumbnail (opens the Map Info Modal), the modal's full image, match-picker card thumbnails and the map pages. `luma_band` brightens dark images. |
| **Map Loose Scrap** | The map's designed loose-scrap budget outside the pools. | `data/map-registry.json[<mapKey>].loose` ← `data/vsrmaplist.json[].Loose` | Integer. A value below 0 is the upstream "unlimited" sentinel, kept in the JSON and shown as `Unlimited`. The Map Info Modal's Loose scrap row, left out when absent. |
| **Map Pools** | Number of scrap pools the map was designed with. | `data/map-registry.json[<mapKey>].pools` ← `data/vsrmaplist.json[].Pools` | Integer, shown as the Map Info Modal's Pools row (left out when absent). |
| **Map Registry** | One metadata entry per map. | `data/map-registry.json` | `{ <mapFile>: { map_file, title, description, image_path, image_hash_origin, image_calibration, mean_luminance, luma_band, net_vars, author, canonical_size, canonical_b2b, formatted_size, pools, loose, tags, mod_resolved, attribution: { source, map_author }, fetched_at } }`, keyed by the lowercased map file without `.bzn`. `scripts/build_map_registry.py` builds it from the vendored `data/vsrmaplist.json`, iondriver `getdata.php` (`net_vars`, and title and description when it has them) and `BZ2API.VSR_MAP_DATA` (fallback). Read by the banner, the Map Info Modal, the picker thumbnails and the map pages. Match-global. |
| **Map Tags** | Curator tags from the BZCC-Website map index. | `data/map-registry.json[<mapKey>].tags` ← `data/vsrmaplist.json[].Tags` (comma-separated, split, trimmed, empties dropped) | String array. Seen values: `"popular"`, `"played"`. Drawn as `.vt-map-info-tag` chips in the Map Info Modal's Tags row, left out when empty. |
| **Match Highlights** | The per-match award cards under the Outcome card: 12 cards for any match with the data, plus four commander-economy cards on proto v4 matches (Elon Musk, Loose Collector, Conveyor Belt, First Upgrade). A card whose data gate fails is left out. | Per-match `highlights.cards[]` from `compute_highlights()` in `scripts/process_stats.py` | Built from blocks the match already has (`leaderboard`, `top_rivalries`, `pickups`, `powerup_destructions`, `snipes`, `positioning`, `economy`, `builds`). Match-global: the dashboard reads `currentData.highlights`. Present from `match.schema_version` 2. Tiebreaks and `value_breakdown` keys: §5 `highlights`. |
| **The Bully (Highlight)** | Most damage dealt to other players. PvE does not count, unlike Bullet Sponge. | `leaderboard[].personal.pvp_dealt` | Highest value, no floor. |
| **Grim Reaper (Highlight)** | Most kills. | `leaderboard[].kills` | Highest value, floor `kills > 0`. |
| **Bullet Sponge (Highlight)** | Most damage absorbed from everything: players, AI units, turrets, mines and the world. | `leaderboard[].personal.received` | Highest value, no floor. The breakdown names the single human who dealt the most. |
| **The Hustler (Highlight)** | Best kill/death trade. | `leaderboard[].kd_ratio` | Highest value, floor `kills >= 3`. A death-free run sorts by its kill count and shows "(perfect)". |
| **Sharpshooter (Highlight)** | Best accuracy over a real sample. | `leaderboard[].personal.accuracy_est`, else `leaderboard[].personal.accuracy` | Highest value, floor `shots_fired >= 100`. |
| **Gunner (Highlight)** | Most shots fired. The UI labels it Trigger Happy. | `leaderboard[].personal.shots_fired` | Highest value, no floor. |
| **Puppeteer (Highlight)** | Most damage dealt by the player's own turrets, scavengers and deployables. | `leaderboard[].assets.dealt` | Highest value, floor `assets.dealt > 0`. |
| **Frenemies (Highlight)** | The pair that traded the most damage both ways. A pair card with no Steam64. | `top_rivalries[0]` | Value is its `total`, gate `total > 0`. |
| **Roadrunner (Highlight)** | Most active player on the map. | `positioning.players[].metrics.activity_score` | Highest score. Needs `match.has_position_data`. |
| **Pod Goblin (Highlight)** | Most powerups grabbed plus denied. | `pickups.by_player[name].count + powerup_destructions.by_player[name].count` | Highest combined count, gate `> 0`. |
| **Chris Kyle (Highlight)** | Most pilot snipes. | `snipes.by_player[].count` | Highest count, gate `snipes.totals.total > 0`. |
| **The Locksmith (Highlight)** | Largest share of time with a T-key target lock. | `positioning.players[].metrics.target_lock_pct` | Highest value, gate `match.has_target_lock_data && target_lock_pct >= 0.10`. |
| **Highlight Narrative Bucket** | Which copy bucket a card uses, from the winner's margin over the runner-up. | `highlights.cards[].narrative` | `"dominant"` if `delta_pct >= 0.50` (winner at least 1.5× the runner-up), `"clear"` if `delta_pct >= 0.15`, `"close"` otherwise. A `null` `delta_pct` (no runner-up) reads as `"clear"`. A hash of `match.id` and the category picks one of three lines from `HIGHLIGHT_COPY` in `js/highlights-render.js`, so re-renders are identical. |
| **Highlight Breakdown** | The sub-line under a card's headline that gives the number its units or a comparison. | `highlights.cards[].value_breakdown` | `formatHighlightBreakdown()` in `js/highlights-render.js`, per category: Hustler "12K / 3D (4.00)", Bully "most on Viv: 38,420 dmg", Locksmith "~373s of 1,126s". It shows at every breakpoint. The flavor copy is hidden on xl and stays in the tile's tooltip. |
| **Matches Played** | Matches a player counted in. | `match_contributions.json` rows | `career_stats[].matches_played`. Rows flagged `is_campod`, `is_low_activity` or `is_zero_damage` do not count, and the number depends on the scope passed to `VTAggregate.build()` (§5 `career_stats[]`). |
| **Movement Profile / Activity Score** | A 0-100 score for how active a player was on the map: 0 stayed at base, 100 covered most of it. | `UpdateTick.players[].position` (downsampled to 1 Hz) | `round(100 × (0.5 × (1 − time_in_base_pct) + 0.3 × normalized_max_dist + 0.2 × normalized_path_per_sec))`. Both normalizers are this match's p95, so the score is match-relative. Bands (`POSITIONING_BANDS`): 0-20 Garden Gnome, 21-40 Territorial, 41-60 Balanced, 61-80 Mobile, 81-100 Aggressive. `career_stats[].mean_movement_score` averages relative scores, so it is approximate. Derivation and worked example: §5 `positioning`. |
| **Net Damage** | Damage dealt minus damage taken. | `DamageDealt` | `personal.net = dealt − received`. |
| **Overlay Projection** | The pixel-to-world rule for drawing data over a map image. | `imageBounds` (from calibration or terrain_bounds) | `px = (worldX − min.x) / (max.x − min.x) × canvasW`, `py = (max.z − worldZ) / (max.z − min.z) × canvasH`. +X East, +Z North, image top = north. `getMapMeta()` still resolves `imageBounds`, but no dashboard card draws on the map image today: the Movemint heatmaps are grid-native. |
| **Picker Filter** | The match picker's facets, which choose the matches the `/matches/` gallery and the in-match picker list. Separate from the per-match player filter. | `pickerState` in `js/app.js`, persisted in `sessionStorage` under `vt.picker.filters.v2` | `applyPickerFilters()` hides and sorts match cards and writes picker keys to the URL. It never recomputes a career aggregate or a rating. Facets: Match Picker and Gallery in §4. |
| **Pickup** | A crate or pod picked up. Recorded from April 2026. | `PickupPowerup` events: `{ tick, picker, picker_team, picker_odf, powerup_team, powerup_odf }` | `pickups.{feed, by_player, by_odf, totals}`, keeping one event per picker and powerup within `PICKUP_DEDUP_GAP_TICKS` (60 ticks). On recordings older than 2026-04-30 the four-way classification drops the collector's companion `UnitDestroyed` ([§8](#8-unitdestroyed-classification-powerup-economy)). `match.has_pickup_data` is `true` when at least one `PickupPowerup` was seen. |
| **Player Count** | Occupied slots in the match. | `StatHeader.player_count` (v1/v2), else the identity shim's roster | `match.player_count`: the header value, or `len(nick_map)` when it is absent (always on v3+, where the field is reserved). Campod and partial players count. The rating gates count non-campod leaderboard rows instead. |
| **Powerup Destruction** | A powerup or crate a player shot before anyone picked it up, denying the enemy economy. | `UnitDestroyed` where `victim_odf` is in the powerup set from `_load_known_powerup_odfs()` and `killer_team != 0` | `powerup_destructions.{feed, by_player, by_odf, totals}`. Kept out of `kills.*`. No card draws the block, and its `by_player` counts feed Pod Goblin. See [§8](#8-unitdestroyed-classification-powerup-economy). |
| **Ratio** | Damage dealt per point of damage taken. | `DamageDealt` | `personal.ratio = dealt / received`, 2 dp. `null` (shown as ∞) when received is 0 and dealt is above 0, `0` when both are 0. |
| **Rivalry** | Damage traded between two players, in both directions. | `DamageDealt` where both `shooter > 0` and `victim > 0` | `rivalry_matrix[shooter][victim]`, self-damage excluded. `top_rivalries[].total = a_to_b + b_to_a`. |
| **Sentinel Damage (match)** | Per-match count of dropped sentinel events. | `match.sentinel_damage = { count, total_amount, first_tick, last_tick }` | `count` is logical damage records: a v1 DamageDealt + DamageReceived pair counts once, as does one v2+ DamageDealt. `total_amount` sums the dealt side. `first_tick`/`last_tick` are `null` and the rest 0 on a clean match. Match-global. |
| **Sentinel Damage (meta)** | Corpus sentinel rollup, so a regression shows if sentinels come back. | `match_contributions.json`, summed by `VTAggregate.build()` | `meta.total_sentinel_damage_dropped` (sum of per-match counts) and `meta.matches_with_sentinel_damage` (affected match IDs). |
| **Sentinel Event** | A fake damage event from BZCC's `DAMAGE_TYPE_UNKNOWN` force-kill path via `misnexport2 + 0x1c`. The observed value is exactly `268,435,456.0` (2^28, float bits `0x4d800000`). Not real combat damage. | `DamageDealt` / `DamageReceived` where `amount > 1e6` | Dropped before any accumulator, in the main pass and the timeline rebuild. A v1 pair is dropped together. Evidence chain, struct layout and decompile: [§7 Sentinel Damage Filter](#7-sentinel-damage-filter). |
| **Shots Fired** | Rounds a player launched. | `BulletInit` | `personal.shots_fired`, count per player. |
| **Shots Hit** | Rounds that hit another player. | `BulletHit` | `personal.shots_hit`, count per player. Hits on AI units and buildings exist only as estimates (`shots_hit_est`). |
| **Snipe Count** | Pilot snipes in a match. | `UnitSniped` | `match.snipe_count`, every event counted. |
| **Snipe Feed** | One row per snipe, with sniper and victim. | `UnitSniped` (`shooter_team`, `shooter_odf`, `victim_team`, `victim_odf`) | `snipes.{feed, by_player, totals}`. Names come from the slots: sniper = `slot_to_s64[shooter_team]`, victim = `slot_to_s64[victim_team]`. The pipeline ignores the wire Steam64s, which a collector bug corrupted through about 2026-05-04 (see [`§ UnitSniped`](#unitsniped)). Recordings before April 2026 carry only `tick`, so their ODFs are empty. |
| **Submitter** | Who submitted the recording. | Filesystem | `match.submitter`, the parent folder name of the `.binpb.gz` file. Other clients that recorded the same game are in `match.also_recorded_by`. |
| **T-Key Usage / Target Lock** | Share of a player's time with a T-key target lock on (a tap-to-toggle lock on the nearest enemy, a small aim aid). An absolute 0-1 ratio, so it compares across matches. | `UpdateTick.players[].has_target` (downsampled to 1 Hz) | `metrics.target_lock_pct = sum(has_target) / sample_count`, 3 dp. `has_target_lock_data` (on `positioning`, `match` and manifest entries) separates "no data" from 0%. Shown per match on the Player Performance Radar and the Weapons & Accuracy table, and across matches as a Players hub perf axis and `career_stats[].mean_target_lock_pct`. Not a VSR-T input. Details: §5 `positioning`. |
| **Terrain Bounds** | The map's full 3D extents. | `StatHeader.terrain_min_*` / `terrain_max_*` (fields 12-17) | `{min:{x,y,z}, max:{x,y,z}}`, +X East, +Y Up, +Z North. `null` on sessions recorded before the header carried it (all-zero fields). On `positioning.terrain_bounds`, mirrored to `match.terrain_bounds`. Sets `positioning.map_bounds` when present (`map_bounds_source = "terrain"`), otherwise observed player extents do. |
| **Timeline** | Damage dealt over time in 10-second buckets. | `DamageDealt` | Bucket index = `(tick - min_tick) // (bucket_seconds * tick_rate)`. `timeline.by_player` per player, and `timeline.by_faction` per team with AI damage included. |
| **Total Dealt (Career)** | Lifetime personal damage dealt. | `leaderboard[].personal.dealt` | `career_stats[].total_dealt`: sum over the matches in scope where the row counted. |
| **Total Received (Career)** | Lifetime personal damage taken. | `leaderboard[].personal.received` | `career_stats[].total_received`: sum over the matches in scope where the row counted. |
| **Vehicle Kills** | How often each unit type was destroyed. | `UnitDestroyed` grouped by `victim_odf` | `kills.by_vehicle[] = { odf, name, count }`, top 15 after dropping `VEHICLE_DESTRUCTION_IGNORE_ODFS`. Pilot victims are not counted. Match-global. |
| **Weapon Breakdown** | A player's stats for each weapon. | `DamageDealt`, `BulletInit`, `BulletHit` per player per ODF | `leaderboard[].weapon_breakdown[weapon] = { dealt, received, shots, hits, pvp_hits, self_hits, accuracy, pve_hits_est, hits_est, accuracy_est }` (§5 `leaderboard[]`). |
| **Weapons Used** | Distinct weapons a player dealt damage with. | `DamageDealt` per player | `personal.weapons_used`, count of distinct ODFs. |

### History

- The 2D Replay tab's datapoints (Playhead, Replay Speed, Momentum, Tug-of-War, Bucket Spotlight) went with that tab when the 3D replay replaced it.
- The match picker used to rescope the All Matches career aggregate. That view is gone, and the picker only filters match cards.
- The Movemint heatmaps used to draw the map image under the grid (`_drawMapImageLayer()` in `js/positioning-charts.js`).

---

## 7. Sentinel Damage Filter

The pipeline drops every damage event whose `amount` is above `SENTINEL_DAMAGE_THRESHOLD = 1e6`. The BZCC engine's force-kill path writes these with `amount = 268,435,456` (`2^28`, float bits `0x4d800000`). They are not combat damage. `scripts/process_stats.py` skips them before any accumulator, and the Raw Browser's Reconcile view in `js/raw-browser.js` applies the same rule.

### Rule and counters

One in-game damage event is one logical record, and the filter drops it whole:
- **v1:** the `DamageDealt` + adjacent `DamageReceived` pair. Either amount above the threshold drops both.
- **v2 and later:** the unified `DamageDealt`, which carries both sides.

The wire shape differs but the number of in-game events does not, so `match.sentinel_damage.count` compares across schemas. Older tooling called these "sentinel pairs". It is the same number.

Counters and diagnostics:

- `match.sentinel_damage = { count, total_amount, first_tick, last_tick }`. `count` is logical records, `total_amount` sums the `DamageDealt` side only, and both ticks are `null` on a clean match. Always present. Match-global.
- `sentinel_damage_count` on each `match_contributions.json` entry. `VTAggregate.build()` sums it into `meta.total_sentinel_damage_dropped` and lists the affected ids in `meta.matches_with_sentinel_damage` (voided matches are skipped).
- One console line per sentinel, deduped by `(tick, shooter_team, amount)`, plus a per-match summary line.
- The Raw Browser Reconcile badge.
- The audit script's `total_sentinel_logical_records` (see "Re-running the audit").

The 1e6 threshold is the one VTrider's collector used for its short-lived `unusual_damage.txt` log (`dmg.value > 1e6`, statsgate commit `25bbfa3`, 2026-04-22, removed the same day). Real BZCC combat events top out in the low tens of thousands, so the guard sits about 100x above any legitimate event. A threshold instead of the exact value also catches a future variant.

### Evidence chain

#### 1. The raw events share one wire signature

At the time of the investigation, 13 matches held 1,960,518 events. Exactly 10 of them (5 `DamageDealt` + `DamageReceived` pairs) carried `amount == 268435456`, all with the same profile:

```
damageDealt    | no_shooter | no_victim | no_ordnance | team=9    -> 5
damageReceived | no_shooter | no_victim | no_ordnance | team=9    -> 5
```

Wire format, verbatim (protobufjs `defaults: false`, so absent fields are absent on the wire):

```json
{ "damageDealt":   { "tick": 70099, "team": 9, "amount": 268435456 } }
{ "damageReceived":{ "tick": 70099, "team": 9, "amount": 268435456 } }
```

No `shooter`, no `victim`, no `ordnanceOdf`. These are neither a projectile hit nor an ODF-driven explosion.

#### 2. Only one match in the corpus was affected

Twelve of the 13 matches had none. Only `2026-04-22T01-58-26` (Vegan) held the 5-pair cluster. If the sentinel fired on every unit death, it would appear hundreds of times per match.

#### 3. The events cluster into two short bursts tied to a single player's deaths

All 5 sentinels fall in a 63-tick window (about 3.15 s at 20 Hz):

| Tick | Context |
|---|---|
| 70099 | During enemy Arc Blast hit on Danya + Danya's vehicle death-explosion (`xcarxpl_e.odf`) |
| 70100 | Same tick as `UnitDestroyed{ victim=Danya, victimOdf=evscoutm_vsr.odf, killerTeam=6, killerOdf=fbspir_vsr.odf }` |
| 70105 | 5 ticks later, no other event at this tick |
| 70160 | 15 ticks after `UnitDestroyed{ victim=Danya, victimOdf=esuser_m.odf (pilot), killerTeam=7 }` at tick 70145 |
| 70162 | 2 ticks after 70160 |

The cluster brackets Danya's vehicle death and her pilot death. No other `UnitDestroyed` falls between 70099 and 70162, and nearby deaths of other players raise no sentinel, so a death is necessary but not sufficient. Danya (slot 3) saw the same pattern: "interesting how these freak events revolve around me dying lol" and "this only happened in that one game lol".

#### 4. `team=9` is the owning slot of the force-killed object

All 10 sentinels carry `team=9`. The decompile below reads the target handle from `piVar1[0xb8]` on the object being force-killed, which favors "owner of that object" over "fallback to the local player's slot". Either reading has the same effect downstream: one slot's `assets.dealt` / `assets.received` grows by `N × 2^28`.

#### 5. Decompile and struct layout confirm an engine constant

The engine's `DAMAGE` struct and the decompiled call site line up exactly.

**DAMAGE struct** (engine source, with what the decompiled path writes at each offset):

| Offset | Type | Field | Written by the decompiled path |
|---|---|---|---|
| 0  | int   | `owner` | target handle (`piVar1[0xb8]`) |
| 4  | int   | `source` | copy of target handle |
| 8  | float | `base` | 0 |
| 12 | float | `armor` | 0 |
| 16 | float | `shield` | 0 |
| 20 | float | `value` | `0x4d800000` = 2^28 |
| 24 | byte + 2 bools (bitpacked) | `type` + `friendly_fire` + `self_damage` | type = `DAMAGE_TYPE_UNKNOWN` (0); both flags cleared |

**`DAMAGE_TYPE` enum** (engine source):

```cpp
enum DAMAGE_TYPE : byte {
    DAMAGE_TYPE_UNKNOWN,    // 0  <-- what our sentinel events carry
    DAMAGE_TYPE_ORDNANCE,   // 1
    DAMAGE_TYPE_EXPLOSION,  // 2
    DAMAGE_TYPE_COLLISION,  // 3
    DAMAGE_TYPE_WATER,      // 4
    DAMAGE_TYPE_UNDERWATER, // 5
    DAMAGE_TYPE_SCRIPT,     // 6
    DAMAGE_TYPE_LAST
};
```

The engine files the force-kill path under `DAMAGE_TYPE_UNKNOWN`. Script-invoked `SelfDamage` is a different path (`DAMAGE_TYPE_ORDNANCE` plus the `self_damage` flag). That matches the wire: sentinel events carry no `ordnance_odf`.

**Decompiled call site**:

```c
piVar1[0xba] |= 0x600;       // flag bits on target object
piVar1[0x3f] |= 5;
piVar1[0x20] = 0; piVar1[0x22] = 0;
piVar1[0x30] = 0; piVar1[0x32] = 0;
piVar1[0xd4] = 0; piVar1[0xd6] = 0;
FUN_006cec40();

local_20 = 0; local_1c = 0; local_18 = 0;
local_28 = piVar1[0xb8];     // target handle
local_f  = 0;
local_14 = 0x4d800000;       // <-- 2^28 as IEEE-754 float bits
local_10 = 1;
local_24 = local_28;

// Call mission DLL's damage callback at misnexport2 + 0x1c
if ((DAT_008a30e0 != 0) && (*(code **)(DAT_008a30e0 + 0x1c) != 0)) {
    (**(code **)(DAT_008a30e0 + 0x1c))(DAT_0087c750, local_28, 0, &local_28);
}

local_10 = 1;
(**(code **)(*piVar1 + 0xb0))(&local_28);  // vtable method on target (Kill?)
```

Bit check: IEEE-754 `0x4d800000` has sign 0, exponent `0x9B - 127 = 28` and mantissa 0, so it is `1.0 × 2^28 = 268,435,456.0f` exactly.

The compiler zeroes the three 1-byte flag slots at offset 24 with one dword-wide MOV, which is why `local_10 = 1` looks like a whole-dword write. The engine builds a `DAMAGE_TYPE_UNKNOWN` event with `value = 2^28`, passes it to the mission DLL's damage callback at `misnexport2 + 0x1c`, then calls the target's vtable method at `+0xb0` (almost certainly its `Kill` / `Destroy` handler). Statsgate hooks that callback, so the sentinel lands verbatim in the binpb stream.

#### 6. How the sentinels inflated the output

Before the filter, `scripts/process_stats.py` summed `dd.amount` into `asset_dealt[dd.team]` whenever `shooter == 0`, and `dr.amount` into `asset_received[dr.team]` whenever `victim == 0`. Five pairs at `2^28` with `team == 9` give:

- `asset_dealt[9]  += 5 × 268,435,456 = 1,342,177,280`
- `asset_received[9] += 5 × 268,435,456 = 1,342,177,280`

The Vegan match's processed JSON showed `asset_dealt = 1,342,614,569` and `asset_received = 1,342,783,249`. The remainders, about 437k and 606k, are ordinary asset damage that survives the filter. The spike in `timeline.by_faction["2"]` at bucket 350 (~58:20) was `1,342,184,712.2`: the same `5 × 2^28` plus 7,432 of real combat in that bucket.

### Implementation

#### Python pipeline

[scripts/process_stats.py](../scripts/process_stats.py):

```python
SENTINEL_DAMAGE_THRESHOLD = 1e6

def _is_sentinel_damage(amount):
    return amount is not None and amount > SENTINEL_DAMAGE_THRESHOLD
```

The check runs in three places:

- **`damage_dealt` branch of `process_match()`.** It runs after the v1 and v2 layouts are normalized into one `de_*` event, and before damage scaling, engagement capture and every damage accumulator. A hit bumps `match.sentinel_damage`, prints the deduped log line and moves on, with the v1 pair already consumed.
- **Timeline recompute loop.** `timeline` drops the same events.
- **`_calibrate_damage_events()`.** The `DamageDealt`-to-`BulletHit` ratio behind `match.event_calibration` ignores them too.

#### Raw Browser Reconcile

[js/raw-browser.js](../js/raw-browser.js) keeps its own `SENTINEL_DAMAGE_THRESHOLD = 1e6` and `isSentinelDamage(amount)`, applied in `computePersonalDealt`, `computePersonalReceived`, `computePersonalPvpDealt` and `computePersonalSelfDealt`. `computeSentinelSummary()` counts logical records for the `#reconcile-sentinel-badge` badge, which shows the count (labelled "sentinel pairs") and the literal dropped total. The raw events table still shows sentinel values verbatim, because the raw tier shows what is on the wire.

### Upstream (VTrider's collector)

VTrider's collector now drops these events at the source. Since statsgate commit `8453b9b` ("ignore unknown damage", 2026-04-22), `record_damage()` in `statsgate/statsrecorder/stat_client.cpp` returns early on `DAMAGE_TYPE_UNKNOWN`, beside its existing `DAMAGE_TYPE_COLLISION` drop. Recordings from collector builds with that change should carry no sentinels. The pipeline filter stays for the archived `.binpb.gz` files recorded before it, and as a guard.

### Future schema enhancement (proposed upstream)

Still unshipped: `scripts/statsgate.proto` has no damage-type field. Putting `DAMAGE_TYPE` on the wire would let the pipeline filter on the type instead of the amount, and would allow breakdowns by source (script, ordnance, collision, water and so on). Rough shape, appended after the current `DamageDealt` fields:

```proto
enum DamageType {
  DAMAGE_TYPE_UNKNOWN    = 0;
  DAMAGE_TYPE_ORDNANCE   = 1;
  DAMAGE_TYPE_EXPLOSION  = 2;
  DAMAGE_TYPE_COLLISION  = 3;
  DAMAGE_TYPE_WATER      = 4;
  DAMAGE_TYPE_UNDERWATER = 5;
  DAMAGE_TYPE_SCRIPT     = 6;
}

message DamageDealt {
  // existing fields 1-11 unchanged
  DamageType damage_type = 12;  // new, default 0
}
```

Backwards-compatible: older files read as 0 (`UNKNOWN`). The current filter does not need it. It is recorded here for the next time the upstream proto changes.

### Re-running the audit

`scripts/audit_sentinel_events.mjs` scans every `data/sessions/**/*.binpb.gz` (current descriptor first, the v1 descriptor on a wire-type error) and writes a histogram to `_investigation/output/sentinel_histogram.{json,txt}`. The `_investigation/` folder is gitignored, so repeated runs leave the tree clean. It needs `npm install --no-save protobufjs@7` once.

```bash
node scripts/audit_sentinel_events.mjs
```

The primary metric is `total_sentinel_logical_records`, with `total_sentinel_dd` / `total_sentinel_dr` as breakdowns (`sentinel_dr` is always 0 on v2). After each pipeline run it should equal `meta.total_sentinel_damage_dropped`, which [js/all-matches-aggregator.js](../js/all-matches-aggregator.js) builds from `data/processed/match_contributions.json`.

`scripts/dump_events_window.mjs` dumps any tick window of any match, for anomalies beyond sentinels.

---

## 8. UnitDestroyed Classification & Powerup Economy

`scripts/process_stats.py` sorts every `UnitDestroyed` event into one of four buckets before any kill or vehicle-destruction accumulator sees it: deployable destruction, powerup pickup, powerup destruction, or real vehicle. Only real vehicles reach `kills.*`, and on-foot pilot victims are then dropped from kill and death counts ([§8.1](#81-pilot-victim-exclusion-v29)). Pickups themselves are counted from `PickupPowerup` events, with repeats inside 3 s collapsed into one.

### Background

Two collector signals mark a pickup:

- A synthetic `UnitDestroyed` with `killer_team == 0`, `killer == 0` and `victim_odf` set to the powerup's ODF. Before April 2026 this was the only pickup signal.
- A `PickupPowerup` event with picker and powerup context, added to `statsgate.proto` in April 2026.

Which of the two a recording carries depends on the collector build (see the era table under "Pickup events and the dedup gate"). The classification handles every era the same way.

### The four buckets

The classification runs at the top of the `unit_destroyed` branch in `process_match()`:

```mermaid
flowchart TD
  Start[unit_destroyed event] --> InDep{victim_odf in<br/>KNOWN_DEPLOYABLE_ODFS?}
  InDep -- yes --> Dep[deployable_destructions block<br/>SKIP all kill aggregations]
  InDep -- no --> InPow{victim_odf in<br/>known_powerup_odfs?}
  InPow -- no --> IsPilot{"is_pilot_odf(victim_odf)?"}
  InPow -- yes --> KT{killer_team == 0?}
  KT -- yes --> Pickup[Powerup pickup<br/>SKIP. Pickups come from<br/>PickupPowerup events]
  KT -- no --> Destruction[powerup_destructions block<br/>SKIP all kill aggregations]
  IsPilot -- yes --> PilotVic["Pilot victim<br/>SKIP kill/death aggregation;<br/>KEEP flagged kill_feed row"]
  IsPilot -- no --> Vehicle[Real vehicle<br/>FLOW THROUGH to<br/>kills accumulators]
```

Effect on per-match output:

| Bucket | `kills.*` | JSON block | Notes |
|---|---|---|---|
| Real vehicle | full passthrough | none | Kill credit can move from a mine entity to the player who laid it (`match.schema_version` 35) |
| Pilot victim | suppressed for kills and deaths; kept in `kills.feed[]` with `is_pilot_victim: true` | none | On-foot pilot ODF (`is_pilot_odf`). Victim-only gate: a pilot who destroys a ship still scores. See [§8.1](#81-pilot-victim-exclusion-v29) |
| Powerup pickup | suppressed | `pickups.feed[]`, filled from `PickupPowerup` events | The synthetic `unit_destroyed` is dropped |
| Powerup/crate destruction | suppressed | `powerup_destructions.{feed,by_player,by_odf,totals}` | A player shot the powerup before anyone picked it up, denying it to the other side |
| Deployable destruction | suppressed | `deployable_destructions.{by_player,by_odf,totals}` | No `feed` (too noisy). Counted whatever the `killer_team` |

Inside the real-vehicle bucket, three steps run in order:

1. A row with every attribution field empty (both Steam64s 0, both teams 0, both ODFs empty) is dropped as noise.
2. **Laid-mine kills.** A `UnitDestroyed` with `killer == 0` whose `killer_odf` is a Mine entity is credited to the slot's human when they had piloted a carrier of that mine. The feed row sets `killer_via_mine: true` (omitted otherwise). Damage from the same mine is the `match.mine_attribution` block.
3. The pilot-victim gate ([§8.1](#81-pilot-victim-exclusion-v29)).

Three sets drive the routing:

- **Powerups** come from `_load_known_powerup_odfs(odf_db)`: every key in the `Powerup` bucket of `data/odf.min.json`, plus a `<stem>vsr.odf` and a `<stem>_vsr.odf` variant of each. VSR-mod ODFs inherit from stock parents through `baseName`, and the flattened DB does not record that. `main()` builds the frozenset once per run and passes it to `process_match()` as `known_powerup_odfs`. There is no `KNOWN_POWERUP_ODFS` module constant. `scripts/audit_pickup_powerup.mjs` mirrors the set under that name. On 2026-11-28 the bucket held 243 entries (681 with variants). Without a `Powerup` bucket the set is empty and nothing is suppressed.
- **`KNOWN_DEPLOYABLE_ODFS`** is a hand-curated module frozenset with one entry, `fball2c.odf` (flame mine). See "Deployables need domain knowledge".
- **`VEHICLE_DESTRUCTION_IGNORE_ODFS`** (`apserv_vsr.odf`) hides an ODF from `kills.by_vehicle` only. `apserv_vsr.odf` already sits in the powerup set through `apserv.odf`, so it never reaches the vehicle bucket and the list filters nothing today. It stays as a guard for the Vehicle Destruction Breakdown chart.

### 8.1 Pilot-victim exclusion (v2.9)

Inside the real-vehicle bucket, one more **victim-only** gate runs before any kill or death accumulator. When `is_pilot_odf(victim_odf)` is true (substring `user_m`, which catches `isuser_m` / `esuser_m` / `fsuser_m` and VSR-mod pilot variants), the event is a pure omission:

- No `player_kills` for the killer, no `player_deaths` for the victim.
- No `kill_rivalry`, no `per_ship_combat` kill, death or PvP credit.
- No `pvp_kill_log` entry, so it never enters `effective_pvp_kills`.
- No `vehicle_destruction_count`, so the pilot ODF never appears in `kills.by_vehicle`.

Ejected pilots are near-harmless. Farming them earned small but real kill credit, and dying on foot (to artillery spam, for example) cost an unearned death. Dropping the event from both sides fixes both.

**The gate inspects only the victim.** A pilot who destroys a ship (a pulse rifle or low-damage sniper finish during the ejection window) produces a `UnitDestroyed` whose `victim_odf` is a vehicle. It flows through normally, and the on-foot killer keeps full credit, filed under the pilot ODF in `per_ship_combat` (their Loadout). Pilot-vs-pilot kills are excluded, since the victim is a pilot.

The event still goes into `kills.feed[]` with `is_pilot_victim: true`, and the dashboard draws a muted `pilot` badge (`.vt-pilot-badge`). `odf_map` registration and faction-detection votes still run. Snipes (`UnitSniped` is a separate event with a vehicle `victim_odf`) and every damage bucket are unaffected. `scripts/elo.py` needed no change: the corrected `personal.*` kill and death values flow into K/D displays and career totals. VSR-T has read only `enemy_damage_share` since `ELO_SCHEMA_VERSION` 18, so the gate no longer moves VSR-T.

History: v2.9 (`match.schema_version` 14, `PIPELINE_VERSION` 26, `ELO_SCHEMA_VERSION` 9) added the gate. `thug_kill_rate` was a VSR-T axis then, so the corpus was re-rated. Pre-v9 `peak_vtsr` is not comparable.

### Powerup names

Every `Powerup` bucket entry has a `GameObjectClass.unitName` (`apserv.odf` is "Service Pod"). The `powerup_display_name(odf)` closure in `process_match()` takes the first name it finds:

1. `unit_name(odf)`
2. `unit_name` of `_strip_vsr_suffix(odf)`
3. `wpn_name(odf)`, when it is not the raw stem
4. `wpn_name` of the stripped ODF, under the same condition
5. the title-cased stem

It then appends " Powerup" unless the name already ends in it. The result labels `pickups.feed[].powerup_name`, `pickups.by_odf[].name`, `powerup_destructions.feed[].powerup_name` and `powerup_destructions.by_odf[].name`. The suffix keeps the pod apart from the weapon it grants: `apchainvsr.odf` reads "Chain Gun Powerup", while the Chain Gun weapon keeps "Chain Gun" through `prettify_odf` in the kill feed and weapon tables. `deployable_destructions.by_odf[].name` uses `prettify_odf`.

`_strip_vsr_suffix(odf)` maps `apserv_vsr.odf` to `apserv.odf` and `apchainvsr.odf` to `apchain.odf`, standing in for runtime `baseName` inheritance. The Service Pod `apserv_vsr.odf`, by far the most common pickup ODF, is not in the bucket under its own name, so it resolves through this fallback to "Service Pod Powerup".

### Deployables need domain knowledge

`fball2c.odf` (a flame mine) showed 78.7% team-zero over 705 events in the audit. By that signal alone it looks like a powerup. It is a ground-deployed utility that detonates, expires or gets shot, and it is absent from the DB's `Powerup` bucket, so it lives in `KNOWN_DEPLOYABLE_ODFS`.

Do not promote an ODF on the team-zero signal alone. Decide by what the object is:

- **Collectible item** (gives the picker a powerup or weapon): belongs in the `Powerup` bucket of `data/odf.min.json`. If a real powerup is missing, extend the DB upstream. `_load_known_powerup_odfs` picks it up on the next run.
- **Deployable utility** (mine, decoy, smoke pot): add it to `KNOWN_DEPLOYABLE_ODFS` in [scripts/process_stats.py](../scripts/process_stats.py), and to the literal set of the same name in `scripts/audit_pickup_powerup.mjs`. Search [data/odf.min.json](../data/odf.min.json) for a `wpnName` containing "Mine", "Bait" or "Decoy".
- **Real combat unit** (vehicle, structure, soldier): leave it out of both sets. It flows through the kill accumulators.

### Pickup events and the dedup gate

The collector (`record_pickup_powerup` in `statsgate/statsrecorder/stat_client.cpp`) hooks the engine's pickup-volume callback, which fires on contact with a pod, not on consumption. A ship at full health, ammo and shield sitting on a Service Pod pad produces a `PickupPowerup` each time the engine re-checks the volume, and the pod stays on the map. In match `2026-05-05T02-23-38`, one player logged 8,304 "pickups" of `apserv_vsr.odf`. That ODF made up 98.2% of the match's pickup events, against 16 real Service Pod destructions.

The `pickup_powerup` branch of `process_match()` collapses events that share `(picker, powerup_odf lowercased, powerup_team)`. An event within `PICKUP_DEDUP_GAP_TICKS = 60` ticks (3 s at 20 Hz) of the last kept event with that key is dropped. Service Pod spam arrives 0-10 ticks apart, while separate visits are usually 100+ ticks apart. The gap runs from the last kept event, so unbroken contact longer than 3 s counts again.

The gate gives the same result on every collector era:

| Era | Recorded | `pickup_powerup` events | Synthetic `unit_destroyed` (`killer_team=0`, powerup `victim_odf`) |
|---|---|---|---|
| 1 | Through ~2026-04-26 | None (the event did not exist) | Many (the only pickup signal) |
| 2 | ~2026-04-26 to ~2026-04-30 | Many, with contact spam | Many (one per real consume) |
| 3 | ~2026-05-01 onward | Many, with contact spam | None |

Era 3 matches statsgate commit `b089bad` (2026-04-30), after which `record_unit_destroyed` skips any destruction whose `killer_team` is 0 and `killer_odf` is empty. Era 1 has nothing to dedup. On eras 1 and 2 the synthetic companion lands in the pickup bucket and is suppressed. Nothing pairs it with a `PickupPowerup`.

`has_pickup_data` (on `match`, on `pickups` and on the manifest entry) turns true on the first `PickupPowerup` event, kept or dropped. It means "recorded by a collector that writes `PickupPowerup`" and drives the "no pickup data" badge. ODF registration also runs for dropped events, so the Raw Data Browser can still resolve their ODFs. On era-1 recordings `pickups.feed` is empty and `pickups.has_pickup_data` is false, while `powerup_destructions` still fills from destructions with a real killer.

If the collector ever fires `PickupPowerup` only on consumption, the gate becomes a near no-op for single-use crates and can stay. Neither change needs a proto, schema or frontend edit.

### Audit and maintenance

[scripts/audit_pickup_powerup.mjs](../scripts/audit_pickup_powerup.mjs) decodes every `data/sessions/**/*.binpb.gz` and histograms `unit_destroyed` events by `(victim_odf, killer_team == 0)`. It counts a match as new-schema when it holds any `PickupPowerup` event.

```sh
npm install --no-save protobufjs@7   # one-off, gitignored
node scripts/audit_pickup_powerup.mjs
```

It writes `_investigation/output/pickup_powerup_histogram.json` (machine-readable) and `_investigation/output/pickup_powerup_histogram.txt` (human-readable).

The first audit (47 sessions, 24 new-schema and 23 old) set the rule:

- `killer_team == 0` separates pickups almost perfectly. 18 ODFs showed at least 80% team-zero (mostly 87-100%), all following the BZCC powerup naming convention (`ap*` American, `ep*` Erstwhile, `fp*` Furie).
- Combat ODFs (`*scout*`, `*tank*`, `*scav*`, structures) sat at 0-5% team-zero, the noise floor.
- About 10-15% of powerup `unit_destroyed` events had a non-zero `killer_team`. Those feed `powerup_destructions`.

Era-3 recordings carry no team-zero pickup rows, so only older sessions feed that signal.

Re-run the audit when a new map or mod ships and unfamiliar ODFs show up in `kills.by_vehicle` or the K/D rankings, or when a reprocess shows large unexplained `kills.by_vehicle` totals. Then:

1. Run the script. It lists **promotion candidates**: ODFs with team-zero ≥ 80% and total ≥ 5 (`TEAM_ZERO_PROMOTE_THRESHOLD`, `TEAM_ZERO_PROMOTE_MIN_TOTAL`) that are in neither set.
2. Sort each candidate with the three rules in "Deployables need domain knowledge". Leave a combat unit alone: the threshold is a heuristic, and some edge cases are real combat.
3. Run `python scripts/process_stats.py` to reprocess.

### History

- `PIPELINE_VERSION` 2 (May 2026): the 60-tick pickup dedup. Before it every `PickupPowerup` counted, which inflated `pickups.by_player` and the Pod Goblin card by orders of magnitude (one player's ~8,300 Service Pod events in the 2026-05-05 match became 23 visits). Every era-2 and era-3 match was corrected on the next reprocess.
- An earlier fix paired each `PickupPowerup` with a same-tick synthetic `UnitDestroyed`, on the belief that the engine still double-emitted. On era-3 recordings, which have no companion, it dropped every pickup. The audit's "89% team-zero in new-schema matches" behind that belief was an average dominated by era-1 and era-2 matches.
- The first powerup set was 18 ODFs picked from the audit (`total >= 5`, team-zero ≥ 80%). It missed low-volume powerups the engine did emit pickups for, such as `apdefl.odf`, `apmdmgvsr.odf` and `apfafmvsr.odf`, so the set now comes from the DB.

---

## 9. Team Faction Detection

BZCC has three asymmetric factions: ISDF, Hadean and Scion. `match.team_factions` labels each team with one. From proto v2 on, the header carries each team's race and the pipeline uses it. Otherwise (v1, or a race left at `RACE_UNSPECIFIED`) `detect_team_factions()` infers it from the first letter of the unit ODFs each slot used:

- `i*` (`ivtank.odf`, `ibrecy_vsr.odf`, `isuser_m.odf`) → ISDF
- `e*` (`evtank.odf`, `ebrecym_vsr.odf`, `esuser_m.odf`) → Hadean
- `f*` (`fvscav_vsr.odf`, `fbrecy_vsr.odf`, `fsuser_m.odf`) → Scion

Two vote sources feed the inference, so a brief hijack, a pilot-only stretch or an AI-only slot does not flip the result.

### Header override (proto v2 and later)

`process_match()` runs the inference, then overrides each team whose header race is set. v1 sessions have no race fields and skip this step.

| `StatHeader.team{1,2}_race` enum | Faction code | Faction name |
|---|---|---|
| `RACE_UNSPECIFIED` (0) | inference unchanged | inference unchanged |
| `RACE_ISDF` (1) | `"i"` | ISDF |
| `RACE_SCION` (2) | `"f"` | Scion |
| `RACE_HADEAN` (3) | `"e"` | Hadean |

The mapping is `RACE_TO_FACTION_CODE` in `scripts/process_stats.py`. When the inference disagrees, the pipeline prints `faction header/algo mismatch teamN: header=X algo=Y (using header)` and keeps the header, which the engine wrote. It never blocks.

### Output: `match.team_factions`

```json
"match": {
  "team_leaders": { "1": {...}, "2": {...} },
  "team_factions": {
    "1": { "code": "i", "name": "ISDF" },
    "2": { "code": "e", "name": "Hadean" }
  }
}
```

A team is `null` when none of its slots produced a faction signal (sandbox, pure-AI or corrupt match), and the UI hides its badge. Match-global.

### Algorithm A: Starting Ship

For each slot, `slot_first_odf` holds the first non-empty `PlayerState.odf` seen in `UpdateTick` events. The proto has no match-start event, so this is the closest thing to a starting-roster check. It adds one vote on top of Algorithm B.

Limitations:
- AI-only slots have no Steam64, and the `UpdateTick` loop skips players not in `s64_to_nick`. Their signal comes from Algorithm B only.
- A player who hijacked an enemy vehicle on tick 0 casts a wrong vote here. Algorithm B's match-long votes outweigh it.

### Algorithm B: Event-Stream Votes

Every team-attributed vehicle, structure or pilot ODF in the event stream adds a first-letter vote to its owning slot:

| Event | Slot source | ODF source | Notes |
|---|---|---|---|
| `BulletHit` | `s64_to_slot[shooter]` | `shooter_odf` | Their own vehicle |
| `BulletHit` | `s64_to_slot[victim]` | `victim_odf` | Their own vehicle |
| `UnitDestroyed` (Cat 4) | `killer_team` | `killer_odf` | Their own vehicle (the killing unit) |
| `UnitDestroyed` (Cat 4) | `victim_team` | `victim_odf` | Their own vehicle/structure |
| `UpdateTick` `players[]` | `s64_to_slot[player]` | `odf` | Continuous-time vehicle/pilot signal |
| `PickupPowerup` | `picker_team` | `picker_odf` | Their own vehicle/pilot |
| `UnitSniped` | `shooter_team` | `shooter_odf` | Sniper's vehicle. Slot fields are correct under both the buggy and the fixed collector (UnitSniped notes in §2) |
| `UnitSniped` | `victim_team` | `victim_odf` | Victim's vehicle/pilot |

Weapon ordnance ODFs (`BulletInit`, `BulletHit.ordnance_odf`, `DamageDealt.ordnance_odf`) and powerup ODFs (`PickupPowerup.powerup_odf`) never vote. Ordnance carries its faction in the suffix, not the first letter (`gauss_a.odf`, `cphcg_c.odf`, `pulsei.odf`). Powerups use their own `ap*` / `ep*` / `fp*` prefixes, which match unit prefixes only by coincidence.

Votes accumulate in `slot_faction_votes[slot]`, a `Counter` of the codes `'i'` / `'e'` / `'f'`.

### Combining + Winning

A slot's faction is the mode of its `slot_faction_votes` Counter plus one vote for `faction_from_odf(slot_first_odf[slot])` (the Algorithm A weight). A team's faction (team 1 is slots 1-5, team 2 is slots 6-10) is the mode over the slots that produced any signal, or `null` when none did.

### Edge cases

- **Mirror matchups** (ISDF vs ISDF): both teams get the same `code` and badge colour. That is a real game setup, not a detection error.
- **AI-only teams**: votes come only from sources with a slot field (`UnitDestroyed`, `PickupPowerup`, `UnitSniped`), since `BulletHit` and `UpdateTick` need a Steam64. One team-attributed event is enough.
- **Corrupt or sandbox matches**: no signal, so the team is `null` and the badge hides.
- **Brief hijacks**: a few opposite-faction votes lose to the player's own match-long vehicle and pilot votes.

### Source files

- `scripts/process_stats.py`: `RECYCLER_ODFS`, `FACTORY_ODFS`, `FACTION_BY_PREFIX`, `PILOT_ODFS`, `RACE_TO_FACTION_CODE`, `faction_from_odf()`, `detect_team_factions()`, and the vote lines in each event branch.
- `js/app.js`: `renderFactionScoreboard()` draws the badge from `currentData.match.team_factions`. `renderKillFeed()` resolves ODFs through `currentData.odf_map`.
- `css/vtstats-theme.css`: `.vt-faction-badge[data-faction-code]` colours come from `--kb-faction-i` / `-e` / `-f`, which default to `--kb-primary` (ISDF), `--kb-warning` (Hadean) and `--kb-accent` (Scion).

History: `match.team_factions` arrived at `match.schema_version` 3.

---

## 10. Match Winner Resolution

`match.winner` says who won and on what evidence. Three sources feed it, weakest first:

1. **Kill-feed inference** (every schema). With no match-end event in the proto, `compute_match_winner()` runs a toggle model over recycler and factory destructions in the cleaned `kill_feed[]`. It always runs, because it supplies `evidence` and the milestone tick.
2. **Host attestation** (proto v3+). The collector asks the host "Team 1 Win / Team 2 Win / Draw / Game Cancelled" at game end and records the click as `StatHeader.game_outcome`.
3. **Human adjudication** by the pipeline operator, which outranks both.

`resolve_match_outcome()` combines the first two through an evidence-first trust ladder. Attestation is human input: in the first real v3 batch, 1 of 3 outcomes contradicted the evidence, a mis-clicked "Team 2 Win" in a match Team 1 won 115–59 on kills while razing Team 2's entire base.

| Inference | Attestation | Result |
|---|---|---|
| any | `GAME_CANCELLED` | `decided_by: "cancelled"`, team null. A validity statement, so it always wins. Not rated (`matches_excluded_cancelled`) |
| `clean_win` T=x | team win T=x | `decided_by: "attested"`, `agreement: true` |
| `clean_win` T=x | team win T=y / draw | **Inference wins**: `decided_by: "clean_win"`, `disputed: true`, `agreement: false`, console WARN |
| `clean_win` T=x | absent / `UNSPECIFIED` / out-of-enum | `decided_by: "clean_win"` |
| `contested` / `unclear` | team win T=y | `decided_by: "attested"`, team = y (borrows the inference tick only when the contested guess agrees) |
| `contested` / `unclear` | `DRAW` | `decided_by: "draw"`, team null |
| `contested` / `unclear` | absent / `UNSPECIFIED` / out-of-enum | inference unchanged |

Out-of-enum values are real: Esc on the dialog records `IDCANCEL = 2`, which the pipeline warns about and treats as no attestation. Python reads the field with `getattr(header, "game_outcome", 0)` because the v1/v2 descriptor classes lack it.

**Which outcomes rate.** Every ladder rates a match only when `decided_by` is `attested`, `clean_win`, `contested` or `adjudicated` and `winner.team` is 1 or 2 (`WINS_DETERMINED_DECIDED_BY` in `scripts/elo.py`). `scripts/elo.py` excludes the others with reason `cancelled`, `draw` or `no_winner` (an operator void is `void`), each counted in a `matches_excluded_*` key on `elo_current.json`. Match length is not a gate.

### Human adjudication

During `python scripts/process_stats.py`, every proto v3+ match without a stored answer prompts once. The console shows both teams (canonical Steam names, `[aka "nick"]` hints, leaders marked), the host's choice, the kill-feed evidence, an [F9bomber](https://f9bomber.com) ledger hint when one exists, the current resolution, and duration and top-kills memory joggers. Keys `1` / `2` / `3` / `4` answer Team 1 / Team 2 / Draw / Cancelled like the collector dialog. `Enter` confirms the current resolution, `v` voids the game, `u` signs it off as permanently unclear, and `d` defers it to the next run.

Answers live in `data/match_outcome_adjudications.json` (committed, `{schema_version: 1, adjudications: {<match_id>: entry}}`, keys sorted), written after every answer so Ctrl+C keeps progress. An entry holds `outcome` (`team1` / `team2` / `draw` / `cancelled` / `unknown`), `confirmed_existing`, `prior`, `map`, `date`, `adjudicated_at`, `note`, and `void: true` when voided. Two clients who recorded one game do not share a match id (the id is the start time to the second). `collapse_duplicate_recordings()` publishes one recording and drops the other's key before the store applies.

`scripts/adjudication.py::apply_outcome` rewrites only the resolution fields:

- **Confirmed** current team result: `decided_by` stays (`attested` / `clean_win` / `contested` stay meaningful for the source-accuracy funnel) and `adjudicated: true` is added.
- **Overrode or supplied** a team win: `decided_by: "adjudicated"`. `decided_at_tick` survives only when the inference picked the same team.
- **Draw / Cancelled**: the existing `"draw"` / `"cancelled"` values plus the flag, so rating exclusions need no special case.
- **Unknown**: flag only. The block stays `unclear`, and the badge can tell reviewed-unknown from not reviewed.
- `attested`, `disputed`, `agreement`, `inferred` and `evidence` are never rewritten.

A void keeps the recorded winner and stamps `match.void: true` with `void_reason: "operator void"`. The match then drops out of ratings, career totals, commander records and map counts. Removing the key puts it back.

Every run re-applies every entry (idempotent), restamps the winner-dependent storyline fields when a block changes, and rewrites that per-match JSON. A hand-edited answer, or a deleted entry that forces a re-prompt, takes effect on the next run without `--force`. Flags:

- `--no-prompt`: never prompt (automation). Unreviewed matches publish with their interim resolution and prompt on the next interactive run. A stdin that is not a TTY behaves the same.
- `--force-prompt`: prompt from piped stdin, where EOF defers (testing). Exclusive with `--no-prompt`.
- `--adjudicate-all`: also review the pre-v3 corpus, for optional winner backfill.
- `--adjudicate-f9`: also review v1/v2 matches that carry an F9bomber ledger hint. The hint is display-only.

The manifest mirrors the sign-off as `winner_adjudicated`. `match.winner` is match-global: the renderer reads `currentData.match.winner`, never the possibly narrowed `data.kills.feed`, so a player filter cannot change the result.

### Output: `match.winner`

```json
"match": {
  "winner": {
    "team": 2,
    "loser": 1,
    "decided_at_tick": 47823,
    "decided_by": "attested",
    "attested": true,
    "disputed": false,
    "agreement": true,
    "adjudicated": false,
    "inferred": { "team": 2, "loser": 1, "decided_by": "clean_win", "decided_at_tick": 47823 },
    "evidence": {
      "rec_dest_count": {"1": 1, "2": 0},
      "fac_dest_count": {"1": 1, "2": 0},
      "loser_rec_destroyed_tick": 47100,
      "loser_fac_destroyed_tick": 47823,
      "loser_rec_odf": "ibrecy_vsr.odf",
      "loser_fac_odf": "ibfact_vsr.odf"
    }
  }
}
```

Always emitted with every key, so renderers need no absence checks. `team` and `loser` are `null` for `unclear`, `draw` and `cancelled`, which keeps them out of every win-rate denominator (the aggregator counts a match as determined only when `team` is 1 or 2). `evidence` always comes from the inference. `inferred` holds the raw inference whenever an attestation was present and is `null` otherwise.

### Toggle model

Per team, count the `kill_feed` entries whose `victim_odf` is in `RECYCLER_ODFS` or `FACTORY_ODFS` and whose `victim_team` maps to that team through `slot_to_faction()`:

- `rec_dest_count[team]` and `fac_dest_count[team]` are the destruction totals.
- An odd count means that building is **dead at match end**. Both odd means the team is **fully dead**.
- An even count means the team rebuilt after its last loss, or never lost it. The toggle handles "destroyed, rebuilt, destroyed, rebuilt, alive at the end."

### Classification (`decided_by`)

The inference tiers. The final block can also carry `attested`, `draw`, `cancelled` or `adjudicated`.

| State | `decided_by` | Notes |
|---|---|---|
| Exactly one team fully dead AND the other has zero rec/fac destructions | `clean_win` | Highest confidence. Nothing to interpret about rebuilds or commander demos. |
| Both teams fully dead | `contested` | Loser = the team whose last rec/fac destruction (max of `last_rec_tick`, `last_fac_tick`) came first. |
| Anything else | `unclear` | Rebuild ambiguity (one team fully dead, the other with non-zero destructions), zero-destruction matches (premature quit, timeout), and commander self-demolitions that did not register in the kill feed. |

### Why "Unclear" exists

The kill feed alone cannot settle these end states:

1. **Rebuild ambiguity.** A team loses its factory, rebuilds it, then loses its recycler. The toggle reads "recycler dead, factory alive", so the team is not fully dead, and the match is `unclear` if the other team lost any recycler or factory. We do not guess which destruction was the final one.
2. **Commander self-demolition.** A commander can `Demo` their own recycler or factory, which may arrive as a `UnitDestroyed` with `killer_team == victim_team`. The toggle counts it like any loss, which is usually right. When a self-demo was the only recycler/factory destruction in the match, the result is `unclear`.
3. **Premature or host quit.** The recording ends before either base falls.
4. **Timeout.** The clock ran out with no base loss.

Attestation and adjudication settle most of these. A collector `MatchEnded` event with an `end_reason` (`rec_fac_loss` / `commander_quit` / `commander_demo` / `timeout`) would settle the rest from the data.

### Renderer integration

All in `js/app.js`, reading `currentData.match.winner` and `currentData.match.void`:

- **Faction panels** (`renderFactionScoreboard()`): for `adjudicated`, `attested`, `clean_win` or `contested`, the winning `.vt-faction-panel` gets `.vt-faction-panel--winner` (gold accent) and a `bi-trophy-fill` icon. Not on a voided match.
- **Outcome badge** (`#faction-outcome-badge` in the Outcome card header, `applyWinnerBadge()`): a `.vt-winner-badge[data-decided-by]` shown only when no panel gets a trophy: `unclear` (question-circle, "Outcome unclear", a tooltip naming the likely causes), `draw`, `cancelled` or `void`. `winner.adjudicated` adds a `bi-check2-circle` reviewer mark.
- **In-feed milestone** (`renderKillFeed()`): for the same four values with a numeric `decided_at_tick`, a `.vt-killfeed-milestone` divider goes before the first kill after that tick. If the player filter or feed search hides the loser's destructions, the divider falls to the end of the list.

### History

- v16 (`match.schema_version` 16): human adjudication, `adjudicated`, `decided_by: "adjudicated"`, manifest `winner_adjudicated`.
- v15 (`match.schema_version` 15): host attestation and the trust ladder, adding `attested`, `disputed`, `agreement`, `inferred` and the `attested` / `draw` / `cancelled` values. Older output lacked those keys and consumers defaulted them off.
- `ELO_SCHEMA_VERSION` 21: only matches with a recorded team winner rate (draws `draw`, the rest `no_winner`). Pre-v21 `peak_vtsr` is not comparable. `ELO_SCHEMA_VERSION` 20 had already dropped the minimum match length.
- v3 (`match.schema_version` 3): `match.winner` from kill-feed inference.

---

## 10.1 Proto v2 Capture Fields

Every match carries three capture fields, whichever proto version decoded its session:

```json
"match": {
  "proto_schema_version": "v2",          // "v1" through "v5"
  "shutdown_requested": false,            // v1 always false (field absent)
  "bullet_hit_distance": {
    "count": 4252,        // total BulletHit events seen
    "with_distance": 4252,// subset where distance_to_target > 0
    "mean": 67.74,        // null on v1 / no distance data
    "max": 597.014        // null on v1 / no distance data
  }
}
```

- **`proto_schema_version`**: debugging telemetry from `load_session()`. The UI never reads it, since every schema normalizes to one output shape. `scripts/adjudication.py` reads it to keep v1/v2 matches out of outcome review, and `scripts/verify_proto_decode.mjs` / `scripts/audit_sentinel_events.mjs` print their own detected schema for cross-checks.
- **`shutdown_requested`**: `true` when a mission script or console command cancelled the stat session mid-game. v1 lacks the field and reports `false`. Nothing reads it yet.
- **`bullet_hit_distance`**: a per-match summary of `BulletHit.distance_to_target` (world units, shooter to victim at impact). v1 reports `count=N, with_distance=0, mean=null, max=null`. Two more keys: `with_max_range` counts distance-bearing hits whose ordnance has a usable max range, and `rejected_implausible` counts samples the death-tick guard dropped. A dying unit sits at the world origin for one tick, so a hit then measured the shooter's distance to map centre, and `mean` / `max` / `with_distance` exclude those samples. The Weapon Engagement Range card shows only when `with_distance > 0`.

History: the three fields arrived at `match.schema_version` 5, `with_max_range` at 12, and `rejected_implausible` with the death-tick exclusion at 28.

---

## 10.2 Spectator-Style Exclusion Flags

Three boolean flags plus two supporting metrics on every per-match `leaderboard[]` row. A row with any flag true is omitted from VSR-T in [scripts/elo.py](../scripts/elo.py) (`_rated_lobby()`) and from per-player career tallies in [js/all-matches-aggregator.js](../js/all-matches-aggregator.js). Omission is not a penalty: no `delta` in `elo_history`, no `matches_played` increment, no wins-ladder update.

Match-level gates are separate. The six-player gate counts leaderboard rows with `is_campod` false, so an idle or partial thug does not unrate a real 6-player game. `player_count` stays the raw slot count.

```json
"leaderboard": [{
  "is_campod":           false,   // > CAMPOD_MAX_SHARE of match wall-clock in a camera-pod ship
  "is_low_activity":     false,   // event-stream presence covered < LOW_ACTIVITY_MIN_PRESENCE of duration
  "is_zero_damage":      false,   // thug with personal.dealt == 0; commanders never flagged
  "campod_share":        0.0,     // 0.0-1.0 share of match.duration_sec spent in a campod
  "presence_window_sec": 1203.4   // (last_event_tick - first_event_tick) / tick_rate
}]
```

### `is_campod` (Rule 1)

Set when the player's camera-pod time in `loadout.ships` divided by `match.duration_sec` exceeds `CAMPOD_MAX_SHARE` (`0.25`, [scripts/process_stats.py](../scripts/process_stats.py)). The denominator is wall-clock duration, not `loadout.active_seconds`: 6 minutes in a campod in a 20-minute match is 30% and flagged, no matter how often the player died otherwise.

`CAMPOD_ODFS` is every player-flyable camera pod in `data/odf.min.json`:

- `evcamr_vsr.odf` (Hadean campod)
- `fvcamr_vsr.odf` (Scion campod)
- `ivcamr_vsr.odf` (ISDF campod)
- `camerapod_vsr.odf` (generic campod)

`gcamr.odf` (a grapple-cam weapon) and `apcamr.odf` (a deployable artifact) are not flyable spectator vehicles and stay out.

### `is_low_activity` (Rule 2)

Set when the presence window covers less than `LOW_ACTIVITY_MIN_PRESENCE` (`0.75`) of match duration. The window is `(last_event_tick - first_event_tick) / tick_rate` over every event branch that names the player's Steam64:

- `UpdateTick` (every `ps.player` in `ut.players`)
- `DamageDealt` (shooter + victim)
- `BulletHit` (shooter)
- `UnitDestroyed` (killer + victim)
- `PickupPowerup` (picker)
- `UnitSniped` (slot-derived sniper + victim)

One check catches late joiners (large `first_event_tick`) and mid-match disconnects (small `last_event_tick`). A player who died often but stayed to the end has a full window and is not flagged. A row with no events at all (a header-only ghost) gets `(True, 0.0)` from `_is_low_activity_row`, so it is omitted rather than treated as present all match.

### `is_zero_damage` (Rule 3)

`_stamp_zero_damage_flags()` sets it after the leaderboard is built when all three hold:

- Some row in the match has `personal.dealt > 0`. A recording with no damage at all is not a lobby of spectators, so nobody is flagged.
- The row is not a commander (`is_commander` false, slots 1 and 6). A commander who never fires still rates on VSR-T and still counts as having commanded.
- The row's rounded `personal.dealt` is exactly 0. Asset damage does not count. A thug who fired and missed, or died before shooting, is flagged.

It is independent of the other two flags. The leaderboard shows Campod and Partial badges together when both apply, and Idle only when neither does.

### Pool-level counters

[`elo_current.json`](#dataprocessedelo_currentjson) carries three independent corpus-wide counters: `rows_excluded_campod`, `rows_excluded_low_activity` and `rows_excluded_zero_damage`. A row with two flags counts in both but leaves the rated lobby once.

### Cross-references

- The career aggregator skips a flagged row in every per-player tally (`career_stats[]`, the `commander_stats` rows, award counts, the commander economy rollup). Match-level sums keep it: `global_weapon_meta` (from `weapon_meta`), `global_rivalries` (from `rivalry_matrix`) and the commander head-to-head (slots 1 and 6). Commanders are never `is_zero_damage`, so Rule 3 does not change command counts.
- The per-match Player Leaderboard keeps flagged rows visible, with `Campod` / `Partial` / `Idle` badges at 55% opacity (`.vt-row-campod` / `.vt-row-partial` / `.vt-row-idle`).
- Rows without the flags (pre-v6 campod fields, pre-v30 `is_zero_damage`) default them to `False` and count as a normal thug.

### Terminal bench

Optional `match.bench` and `leaderboard[].bench_prefix`, absent when the pattern does not fire. Not an exclusion flag: the player stays rated, and career rollups use the full match.

`match.bench` is `{name, steam64, effective_end_sec, active_share, leaver_name}`. `detect_terminal_bench()` fires when all of these hold (`BENCH_*` constants in `scripts/process_stats.py`):

- Someone's presence window covers under 75% of the match (`is_low_activity`). That is the leaver.
- Exactly one connected player (presence at least 98%, not campod or partial) goes quiet: after time T they dealt at most 1,500 damage, with at least 10 minutes of match left and at least 5,000 dealt before T.
- T is no more than 3 minutes before that leave and no more than 15 minutes after it.
- At the leave, the quiet player's team has strictly more people still present than the other team.
- `active_share` (`T / duration_sec`) is at least 0.60. A shorter quiet stretch is logged and not applied.

`bench_prefix` on each row holds the combat personal, weapon shots/hits, snipe count and movement metrics cut at T. `scripts/elo.py` scores the benched player on that prefix lobby and leaves everyone else's full-match performance in place, so the commander handicap does not move.

A player who disconnects and comes back is not a leaver. A player who goes quiet and then deals damage again has no quiet stretch through the end. Neither emits `match.bench`. The dashboard shows a `Benched` badge, separate from Partial. `match.bench` is match-global, and `bench_prefix` narrows with its row.

#### History

- `ELO_SCHEMA_VERSION` 14: the six-player gate counts non-campod rows instead of raw slot occupancy. Pre-v14 `peak_vtsr` is not comparable for players whose peak was a newly excluded match.
- v31 (`match.schema_version` 31, `PIPELINE_VERSION` 53, `ELO_SCHEMA_VERSION` 13): terminal bench. Pre-v13 `peak_vtsr` is not comparable where the bench match was the peak.
- v30 (`match.schema_version` 30, `ELO_SCHEMA_VERSION` 12): `is_zero_damage`. Pre-v12 `peak_vtsr` is not comparable.
- v6 (`match.schema_version` 6): `is_campod`, `is_low_activity`, `campod_share`, `presence_window_sec` and the first two counters.

---

## 10.3 Account Reroutes

A shared-PC fix. When someone plays on another person's Steam account, the in-game nick often gives them away. `ACCOUNT_REROUTES` matches that nick and moves the slot to the real player's Steam64 before any aggregator runs. Everything downstream (leaderboard, ratings, positioning, highlights, kill feed, faction badges, contributions, career rollup) keys on Steam64, so one rewrite reaches all of it.

### Mechanism

`ACCOUNT_REROUTES` in [scripts/process_stats.py](../scripts/process_stats.py) is keyed by the owner Steam64 (the borrowed account). Each value is a list of rules:

```python
ACCOUNT_REROUTES = {
    76561198088036138: [  # dd
        {
            "pattern":    _ACCOUNT_REROUTE_MAX_NICK,  # compiled re.Pattern
            "reroute_to": 76561198877763773,           # MAX (dd's son)
            "label":      "via dd",                    # shown on the leaderboard chip
        },
    ],
}
```

Right after the identity shim (`_build_identity_maps()`), `_resolve_account_reroutes()` tests each owner slot's raw in-game nick (`header.s64_to_nick` on v1/v2, `PlayerInfo.nickname` on v3+) against its rules. The first match that passes the collision guard applies, one per owner per match:

1. The working dicts (`slot_to_s64`, `s64_to_slot`, `s64_to_nick`) map the slot to the target Steam64.
2. `_apply_account_reroutes_to_events()` rewrites every player-id field in the event stream (`shooter`, `victim`, `killer`, `picker`, `update_tick.players[].player`, etc.). It handles every schema. v1's `DamageDealt` has no `victim` (it lives on `DamageReceived`), which the walker checks with `hasattr`.

### Collision guard

If the `reroute_to` target is already in the match's `slot_to_s64` (the target played from their own account), the pipeline skips the reroute with a warning rather than collapsing two slots onto one `player_id`. The v7 audit found no collisions. The guard stays as defensive code.

### Nick pattern semantics

The MAX rule uses:

```python
re.compile(r'(?<![A-Za-z0-9])max(?![A-Za-z0-9])', re.IGNORECASE)
```

Only letters and digits block a match, so punctuation, underscores, brackets, dots and spaces all separate words:

| Raw nick                | Verdict       | Why                                  |
|-------------------------|---------------|--------------------------------------|
| `max`                   | match         | start/end boundaries                 |
| `Max`, `MAX`            | match         | case-insensitive                     |
| `_max_`                 | match         | `_` is not a letter/digit            |
| `[MAX]`                 | match         | brackets are separators              |
| `max.dd`                | match         | dot is separator                     |
| `MAX on dd's pc`        | match         | space boundary                       |
| `Maxwell`, `_maxwell`   | **no match**  | `w` blocks right side                |
| `maxim`                 | **no match**  | `i` blocks right side                |
| `climax`                | **no match**  | `a` blocks left side                 |
| `3max`, `3max `         | **no match**  | digit `3` blocks left side           |

### Per-row provenance: `leaderboard[].rerouted_from`

Non-null only on rewritten rows. [js/app.js](../js/app.js) shows a `via dd` chip (`.vt-reroute-badge`) with a tooltip naming the owner and raw nick:

```json
"leaderboard": [{
  "rerouted_from": {
    "steam64":  "76561198088036138",
    "name":     "dd",
    "raw_nick": "MAX",
    "label":    "via dd"
  }
}]
```

`name` comes from the known-players map, else `acct <steam64>`. Pre-v7 rows lack the field, and consumers default it to `null` via `.get("rerouted_from")`.

### Per-match audit log: `match.account_reroutes`

Always emitted, as an empty list when nothing was rerouted, so the JS check is `length > 0`:

```json
"match": {
  "account_reroutes": [
    {
      "slot":         1,
      "from_steam64": "76561198088036138",
      "from_name":    "dd",
      "to_steam64":   "76561198877763773",
      "raw_nick":     "MAX",
      "label":        "via dd"
    }
  ]
}
```

It drives the Raw Data Browser's processed-tier provenance banner ([js/raw-browser.js](../js/raw-browser.js)).

### Provenance contract across the three raw-browser tiers

| Tier               | Identity shown for affected slots          |
|--------------------|--------------------------------------------|
| 1 (binpb download) | **Source-accurate**: DD's Steam64 + raw `'MAX'` nick |
| 2 (decoded JSON)   | **Source-accurate**: DD's Steam64 + raw `'MAX'` nick |
| 3 (processed JSON) | **Rewritten**: MAX's Steam64 + matched `rerouted_from` block |

A banner above the processed-tier tree explains why the IDs differ between tiers 2 and 3.

### Cache invalidation

Adding, removing or editing an `ACCOUNT_REROUTES` entry requires a `PIPELINE_VERSION` bump. Otherwise cached matches keep their old attribution.

### Worked example: DD → MAX

At the v7 audit, DD (`76561198088036138`) appeared in 27 of 98 corpus matches, and in 6 of them DD's slot had the nick exactly `'MAX'`. All 6 moved to MAX (`76561198877763773`). 3 were commander slots, so the commander adjustment applies to MAX's rating, not DD's. MAX went from zero corpus presence (`matches_played = 0`) to clearing `MIN_CAREER_MATCHES = 5`, and appeared in `career_stats[]` and on the VSR-T ladder for the first time.

History: added at `match.schema_version` 7 (`PIPELINE_VERSION` 16 → 17).

---

## 10.4 Silent Steam64 identity aliases

A silent alias merges two Steam accounts that belong to one person, with no per-match UI trace. It is not an [`ACCOUNT_REROUTES`](#103-account-reroutes) rule (nick pattern, `via dd` chip, canonical-name takeover). The table lives in [`scripts/identity_aliases.py`](../scripts/identity_aliases.py): `STEAM64_ALIASES` (source → target) and `ALIAS_TARGET_NAMES` (the target's pinned name).

Current table entry: `76561199317457354` → `76561199066952713`. Both lines stay in `data/steamid_to_name.txt`, and per-match display uses the source's known name.

### What stays visible vs what merges

Per-match surfaces (leaderboard, kill feed, picker roster, highlights, storyline cast) keep the source account's display name. There is no `via` chip, no raw-browser banner, no "also known as", and no `rerouted_from` or `match.account_reroutes` entry.

Underneath, `process_match()` rewrites the source Steam64 to the target at ingest, after `ACCOUNT_REROUTES` and before `nick_for_s64`. So:

- VSR-T, VSR-C, career, the player profile and Tools VSR links belong to the target.
- The source account has no rating row and no profile while the alias exists.
- The source display name in a match links to `/player/<target-slug>/`.
- The per-match VSR-T verdict cell (`lookupEloDelta` in `js/app.js`) joins `elo_history.history[].deltas` by Steam64 first, then name. The source-named row already carries the target's Steam64, so the cell shows the target's result with no extra JS. Do not add a name-based alias fallback to `lookupEloDelta`: it would leak the pairing on a dual-presence match that skipped the alias.

Career and rating names are pinned to `ALIAS_TARGET_NAMES` (contribution `name`, rivalry-matrix keys, the snipe and powerup-destruction name maps, contribution `team_leaders[].name`, `elo.py` / `elo_commander.py` `display_name`, map `top_commanders[].name`), so the aggregator's last-seen-name rule cannot retitle the career row.

### Dual-presence hard stop

If both Steam64s appear in one lobby, the merge premise is broken. `resolve_silent_aliases()`:

- Interactive: a banner and `accept match? (y/n)`. **y** processes that match with the identities kept separate and skips every alias rewrite in it. **n** runs `sys.exit(1)`.
- `--no-prompt` or a non-TTY stdin: always aborts with a clear error, stricter than outcome adjudication's defer-and-continue.

`process_match` takes `no_prompt` so the checkpoint can see `--no-prompt`. Adjudication's `--no-prompt` is unchanged.

### Additive ELO field

`elo_current.json` and `elo_history.json` (and the forensic variants built by `compute_elo`) carry:

```json
"steam64_aliases": { "<source>": "<target>" }
```

### Player pages + Tools

- The source's sticky slug is kept. `player_slugs.json` stamps `alias_of` on the source entry (including the stale-preserve path), and `load_slug_map` round-trips it.
- `/player/<source-slug>/` becomes a silent trampoline to `/player/<target-slug>/` (`location.replace`, meta refresh, `noindex`, title "VSR"). The directory is ratings-driven, so the source card disappears.
- `?p=<source>`, `?slug=<source>` and `?compare=<source>,...` resolve to the target, and `history.replaceState` rewrites the URL. No "this account is linked" copy.
- Tools aliases a live-lobby Steam64 only for its rating, VSR URL and slug. The display stays the lobby nick and the Steam community URL stays the live account. Alias sources are dropped from the Add-player directory snapshot.

### Undo

1. Delete the entry from `STEAM64_ALIASES` (and the `ALIAS_TARGET_NAMES` row if the target has no other aliases).
2. Bump `PIPELINE_VERSION`.
3. Re-run `python scripts/process_stats.py`. The source sticky slug was never deleted, so `/player/<source-slug>/` becomes a real profile again on the next generator pass.

History: added at `PIPELINE_VERSION` 40 → 41, with no `match.schema_version` bump (no new per-match fields) and no `ELO_SCHEMA_VERSION` bump (`steam64_aliases` is additive).

---

## 11. VSR-T and VSR-C Outputs

[scripts/elo.py](../scripts/elo.py) writes `data/processed/elo_current.json` and `elo_history.json` at the end of every `process_stats.py` run, and [scripts/elo_commander.py](../scripts/elo_commander.py) then writes the VSR-C pair. All four files are corpus-wide: the match picker and the Players hub filters never recompute them, and `load_cache_index()` skips them, so they are not in the pipeline cache key. The method and its constants live in [§13 of DEVELOPER_GUIDE.md](../DEVELOPER_GUIDE.md#vtsr-methodology). These files hold raw rating values. The UI never shows VSR-T as a number: it draws bands, a position bar and verdicts.

**VSR-T** (VSR Rating, Thug) is the thug performance rating, `ELO_SCHEMA_VERSION` 22. The JSON field `vtsr` is the published value, $\mathrm{VSR\text{-}T} = \alpha R^W + (1-\alpha) R^T$. With `ALPHA = 0.0` it equals `thug_elo` exactly. The rules today:

- One scored axis, `enemy_damage_share`: the player's `personal.enemy_dealt` over the lobby total.
- The expected score is set against the other team's rated rows only (`EXPECTED_REFERENCE_POOL = "opponents"`).
- Building damage in the last 180 s (`personal.enemy_structure_dealt_late`) is left out of the axis (`ENEMY_DAMAGE_TRIM_LATE_STRUCTURE = True`).
- The low-tier at-base lift is off (`LOWTIER_LIFT_ENABLED = False`). Its code stays for `scripts/study_vtsr_t_fairness.py`.
- A match rates only with a recorded team winner. Match length is not a gate.
- Rows flagged `is_campod`, `is_low_activity` or `is_zero_damage` are omitted from the rated lobby: no delta, no `matches_played` bump, no wins-ladder update.
- The wins ladder $R^W$ is real and updates on every rated match. It carries 0% of `vtsr` while `ALPHA` is 0.

The pipeline also writes forensic variants with the same shape for `scripts/validate_elo.py --elo-mode`: `elo_current_{unlocked,max,softmax,ranks,alpha10,alpha25,alpha50,alpha100}.json` plus matching `elo_history_*.json`. No page reads them, and the validator has no mode for the `alpha100` pair. The sentinel fields below tell a variant from the canonical file.

### `data/processed/elo_current.json`

One row per rated player plus the constants and counters of the run. The match dashboard, the `/elo/` ladder, the Players hub and profiles, the home page and Tools read it.

```json
{
  "schema_version": 22,
  "excludes_locked_priors": false,
  "expected_performance_mode": "median",
  "expected_performance_softmax_tau": 200.0,
  "lobby_score_mode": "zclip",
  "alpha": 0.0,
  "alpha_overridden": false,
  "alpha_pve": 0.5,
  "wins_k_base": 24.0, "wins_k_floor": 12.0, "wins_provisional_prior": 10.0, "wins_logistic_scale": 400.0,
  "wins_matches_rated": 292, "wins_matches_skipped_undetermined": 0, "wins_matches_skipped_one_sided": 0,
  "anchor": 1500.0,
  "rating_scale": 2.5,
  "expected_score_logistic_scale": 800.0,
  "k_loss_aversion": 0.85,
  "rating_floor": 1000.0,
  "floor_taper_window": 150.0,
  "k_base": 40.0, "k_floor": 12.0,
  "k_inactivity_boost_rate": 0.05, "k_inactivity_boost_max": 20.0,
  "provisional_prior": 10.0,
  "provisional_threshold": 10,
  "leaderboard_min_matches": 25,
  "inactivity_window_days": 90,
  "comeback_games_required": 3,
  "corpus_latest_date": "2026-11-20",
  "band_config": { "edges": [1150, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2100, 2200],
                   "tier_lines": [1300, 1500, 1700, 1900, 2100], "splits": [1150, 1400, 1600, 1800, 2000, 2200],
                   "tier_width": 200, "floor": 1000, "buffer_pts": 20.0, "on_par_delta_pts": 3.0 },
  "min_player_count": 6, "min_per_side": 3, "min_duration_sec": 0,
  "expected_reference_pool": "opponents",
  "trim_late_structure_damage": true,
  "computed_at": "2026-11-29T04:21:13Z",
  "match_count": 292,
  "matches_excluded_low_player_count": 65,
  "matches_excluded_short_side": 0,
  "matches_excluded_short_duration": 0,
  "matches_excluded_no_winner": 28,
  "matches_excluded_cancelled": 3,
  "matches_excluded_draw": 1,
  "matches_excluded_void": 1,
  "rows_excluded_campod": 74,
  "rows_excluded_low_activity": 39,
  "rows_excluded_zero_damage": 100,
  "weights": { "enemy_damage_share": 1.0 },
  "lowtier_lift": { "enabled": false, "cutoff": 1460.0, "taper": 60.0, "axis": "enemy_damage_share",
                    "min_ship_minutes": 2.0, "eligible_count": 0 },
  "commander_axis_prior": { "enemy_damage_share": -0.171 },
  "commander_baseline_shrinkage": 30.0,
  "commander_baseline_locked_axes": [],
  "commander_baseline_locked_axes_module_default": [],
  "commander_baseline_observed": {
    "enemy_damage_share": { "n": 584, "running_mean": -0.1911, "shrunk_baseline_at_corpus_end": -0.1902, "locked": false }
  },
  "ratings": [{
    "name": "VTrider",
    "steam64": "76561197974548434",
    "vtsr": 2205.9,
    "thug_elo": 2205.9,
    "wins_elo": 1634.3,
    "matches_played": 187,
    "matches_as_commander": 32,
    "matches_as_thug": 155,
    "matches_provisional": false,
    "leaderboard_eligible": true,
    "inactive_status": "active",
    "days_since_last_match": 0,
    "last_seen_date": "2026-11-27",
    "comeback_games_played": 0,
    "comeback_games_remaining": 0,
    "wins_games": 187,
    "wins_record": { "w": 110, "l": 77, "d": 0 },
    "last_match_id": "2026-11-18T05-43-51",
    "last_delta": 10.63,
    "peak_vtsr": 2210.5,
    "peak_at": "2026-11-11T04-02-17",
    "win_history": [8.49, 12.81, -7.85, 11.25, 16.37, 2.84, -19.4, 11.43, 10.48, 10.63],
    "axis_means": { "enemy_damage_share": 0.6235 },
    "lowtier_lift_factor": 0.0,
    "band_index": 10,
    "band_tier": 0,
    "band_half": "lower",
    "band_label": "Tier 0 · Lower"
  }],
  "steam64_aliases": { "76561199317457354": "76561199066952713" }
}
```

**Version and variant sentinels**

| Field | Type | Description |
|---|---|---|
| `schema_version` | int | `ELO_SCHEMA_VERSION` (22). A re-rate and comparability signal. The JS reader never branches on it. |
| `excludes_locked_priors` | bool | `true` only on the `_unlocked` pair, where every commander prior rides the shrunk rolling baseline. |
| `expected_performance_mode` | string | How opponent ratings combine into the reference: `"median"` (canonical), `"hard_max"` (`_max` pair) or `"softmax_max"` (`_softmax` pair). |
| `expected_performance_softmax_tau` | float | Temperature for `"softmax_max"` (200.0). Unused on the canonical file. |
| `lobby_score_mode` | string | `"zclip"` (canonical: lobby z-score, clip to ±2, halve) or `"rank"` (`_ranks` pair). |
| `alpha` | float | The blend weight this file was computed with, `vtsr = alpha·wins_elo + (1−alpha)·thug_elo`. Canonical: `ALPHA` (0.0). |
| `alpha_overridden` | bool | `true` only on the `elo_current_alpha{10,25,50,100}.json` pairs from `compute_elo(alpha_override=…)`. There `vtsr` is the real blend and `peak_vtsr` tracks the blended value. The 10 / 25 / 50 pairs are scored against the promote rule in `critique/decisions/phase-5-wins-blend.md`. |

**Rating constants**

| Field | Type | Description |
|---|---|---|
| `anchor` | float | Where every new player starts (1500.0). |
| `rating_scale` | float | Outcome scale $S_O$ in $\Delta R = K \cdot S_O \cdot (P_i - E_i)$ (2.5). |
| `expected_score_logistic_scale` | float | $S_R$ in $E_i = 2/(1 + 10^{(\bar{R}_i - R_i)/S_R}) - 1$ (800.0). |
| `k_loss_aversion` | float | Multiplier on a negative $\Delta R$ (0.85). |
| `rating_floor` | float | Losses reach zero at this rating (1000.0). |
| `floor_taper_window` | float | Width of the linear loss taper above the floor (150.0), so full losses resume at 1150. |
| `k_base`, `k_floor`, `provisional_prior` | float | K curve `k_base · (1 − n/(n + provisional_prior)) + k_floor` (40 / 12 / 10): about 52 for a new player, 32 at 10 matches. |
| `k_inactivity_boost_rate`, `k_inactivity_boost_max` | float | K added for a returning player: 0.05 per day since their last rated match, capped at 20. |
| `provisional_threshold` | int | `matches_played` below this (10) sets `matches_provisional`. Independent of `leaderboard_min_matches`. |
| `alpha_pve` | float | Legacy (0.5). PvE-kill credit on the retired `thug_kill_rate` axis, which only `scripts/vtsr_t_variants.py` replays. No scored axis reads it. |

**Wins ladder ($R^W$)**

| Field | Type | Description |
|---|---|---|
| `wins_k_base`, `wins_k_floor`, `wins_provisional_prior` | float | Symmetric K that decays 24 → 12 over the first 10 wins-rated games. No loss aversion, no floor, no inactivity boost. |
| `wins_logistic_scale` | float | 400.0. The side's expected score comes from the difference in team-mean $R^W$. |
| `wins_matches_rated` | int | Rated matches that moved the wins ladder. Equals `match_count` when every rated match has rows on both sides. |
| `wins_matches_skipped_undetermined` | int | Guard counter. Reads 0, because a match without a recorded winner is excluded as `no_winner` before the ladder runs. |
| `wins_matches_skipped_one_sided` | int | Rated matches whose rated rows all sat on one side. |

**Display gates**

| Field | Type | Description |
|---|---|---|
| `leaderboard_min_matches` | int | A player holds a ranked `#` with at least this many rated matches (25) and `inactive_status == "active"`. The UI reads it. Memo: `critique/decisions/vtsr-t-ladder-eligibility.md`. |
| `inactivity_window_days` | int | Days without any appearance, measured to `corpus_latest_date`, before a player drops to Unranked (90). Memo: `critique/decisions/vtsr-inactivity-threshold.md`. |
| `comeback_games_required` | int | Games after a gap before a player rejoins the ranked table (3). |
| `corpus_latest_date` | ISO date | Date of the newest corpus match. The clocks measure against it, not wall-clock time. |
| `band_config` | object | VSR-T band rules from `scripts/vtsr_bands.py`, read by `js/vtsr-display.js` (do not hardcode): `edges` (the eleven band edges: tier lines 1300 / 1500 / 1700 / 1900 / 2100 plus half splits 1150 / 1400 / 1600 / 1800 / 2000 / 2200), `tier_lines`, `splits`, `tier_width` (200; Tier 0 is open-ended and drawn this wide), `floor` (1000), `buffer_pts` (20, points past an edge before the sticky band moves), `on_par_delta_pts` (3, a per-game change smaller than this reads On par). Canonical file only. |

**Match gates and counters**

| Field | Type | Description |
|---|---|---|
| `min_player_count` | int | A match needs at least 6 leaderboard rows with `is_campod` false. Idle thugs and partial rows count toward it. |
| `min_per_side` | int | Each side needs at least 3 such rows (`ELO_MIN_PER_SIDE`, from `scripts/match_format.py`), or the match is excluded as `short_side`. |
| `min_duration_sec` | int | 0. Match length is not a gate. |
| `expected_reference_pool` | string | Who the expected score is set against: `"opponents"` (median of the other team's rated rows, falling back to every other rated row when the other team has none) or `"lobby"` (every other rated row, teammates included). |
| `trim_late_structure_damage` | bool | `true` when building damage in the last 180 s of the recording is left out of `enemy_damage_share`. |
| `computed_at` | ISO 8601 | Wall-clock time of the run. Not part of the deterministic output. |
| `match_count` | int | Rated matches. |
| `matches_excluded_*` | int | One counter per match-level reason: `void` (the operator voided it during adjudication), `low_player_count`, `short_side`, `short_duration` (always 0), `cancelled` (host-attested `GAME_CANCELLED`), `draw`, `no_winner` (`winner.decided_by` not `attested` / `clean_win` / `contested` / `adjudicated`, or no `winner.team`). `match_count` plus these counters equals `len(history)` in `elo_history.json`, except for `empty_lobby` entries, which have no counter. |
| `rows_excluded_campod`, `rows_excluded_low_activity`, `rows_excluded_zero_damage` | int | Leaderboard rows omitted from rated lobbies. A row with two flags counts under both. Flag definitions: [§10.2](#102-spectator-style-exclusion-flags). `is_zero_damage` dates from `match.schema_version` 30. |
| `weights` | object | Snapshot of `THUG_WEIGHTS`: `{"enemy_damage_share": 1.0}`. Every enemy target (player, scavenger, extractor, AI, building) pays the same per point. `axis_means` and `axis_contributions` carry the same key. Weights are renormalized over the axes available in a lobby. Snipes, T-key usage, kills and accuracy are display stats, never rating inputs. Memo: `critique/decisions/vtsr-t-enemy-damage.md`. |
| `lowtier_lift` | object | Legacy metadata for the retired low-tier at-base lift ([DEVELOPER_GUIDE.md §13.7.3](../DEVELOPER_GUIDE.md)), which rescored low-rated thugs' axis over the time they were not on foot at base (`at_base_pilot_sec`). Keys: `enabled` (`false`), `cutoff` (1460), `taper` (60), `axis` (`"enemy_damage_share"`), `min_ship_minutes` (2.0), `eligible_count` (0). |
| `steam64_aliases` | object | Silent identity aliases, source Steam64 → target Steam64 (§10.4). |

**Commander role adjustment.** Each commander row is shifted by `−baseline` on each listed axis, in post-clip space (the units of `clip(z, -2, +2) / 2`), then re-clipped to $[-1, +1]$.

| Field | Type | Description |
|---|---|---|
| `commander_axis_prior` | object | Snapshot of `COMMANDER_AXIS_PRIOR`: `enemy_damage_share` −0.171, the observed commander mean when that axis shipped. |
| `commander_baseline_shrinkage` | float | Pseudo-observations behind the prior (30.0). `commander_shrunk_baseline()` returns `(n · running_mean + 30 · prior) / (n + 30)` for unlocked axes. |
| `commander_baseline_locked_axes` | array\<string\> | Axes pinned to the prior in this run. Empty. |
| `commander_baseline_locked_axes_module_default` | array\<string\> | The module constant `COMMANDER_BASELINE_LOCKED_AXES` (empty). It differs from the field above only on the `_unlocked` pair. |
| `commander_baseline_observed` | object | Per axis at the end of the walk: `n` (commander rows seen), `running_mean` (mean pre-shift post-clip z of those rows), `shrunk_baseline_at_corpus_end` (what `commander_shrunk_baseline()` returns now, equal to the prior when locked) and `locked`. |

**Per-player rows (`ratings[]`)**, sorted by `vtsr` descending, then name.

| Field | Type | Description |
|---|---|---|
| `name` | string | Most recent name on a rated row. An alias target keeps its pinned name from `ALIAS_TARGET_NAMES`. |
| `steam64` | string \| null | Stable identity. Null on legacy rows without one. |
| `vtsr` | float | Published VSR-T, 1 decimal. Equals `thug_elo` while `alpha` is 0. |
| `thug_elo` | float | The performance ladder $R^T$. |
| `wins_elo` | float | The wins ladder $R^W$, updated on every rated match. 1500 for a player with no wins-rated game. Only the Tools resolver reads it. No page displays it. |
| `wins_games` | int | Wins-rated rows. At most `matches_played`. |
| `wins_record` | object | `{w, l, d}` over those rows. `d` stays 0 because draws are not rated. The `/elo/` ladder sorts its win-rate column on it. |
| `matches_played` | int | Rated matches. Excluded matches and omitted rows do not count. |
| `matches_as_commander` | int | Rated rows flagged `is_commander` (slot 1 or 6). |
| `matches_as_thug` | int | `matches_played − matches_as_commander`. |
| `matches_provisional` | bool | `matches_played < provisional_threshold`. |
| `leaderboard_eligible` | bool | `matches_played >= leaderboard_min_matches` and `inactive_status == "active"`. Display-only: it decides who holds a ranked `#` and never changes the rating. Everyone else is Unranked (visible, no `#`). |
| `inactive_status` | string | `"active"` \| `"inactive"` \| `"returning"` on the 90-day any-appearance clock from `scripts/inactivity.py` (a corpus `leaderboard[]` row or an F9bomber duel). A player missing from the lookup is `"inactive"`. |
| `days_since_last_match` | int | Whole days from the last appearance to `corpus_latest_date`. |
| `last_seen_date` | ISO date | Date of the last appearance, recorded or F9bomber. Empty string when never seen. |
| `comeback_games_played`, `comeback_games_remaining` | int | Meaningful when `inactive_status == "returning"`. |
| `band_index` | int | Sticky VSR-T band, 0 (Tier 5 Lower) to 11 (Tier 0 Upper). It replays the player's post-match ratings and moves only after clearing an edge by `band_config.buffer_pts`, so near a line it can differ from the raw tier of `vtsr`. Pages show this band, never the number (DEVELOPER_GUIDE §13.8). Canonical file only. |
| `band_tier`, `band_half`, `band_label` | int, string, string | The same band decoded: tier 0–5 (0 is the top), `"upper"` \| `"lower"`, and a label such as `"Tier 2 · Upper"`. The UI applies the provisional gate on top. |
| `last_match_id` | string | The player's most recent rated match. |
| `last_delta` | float | $\Delta R$ at `last_match_id` (negative is a loss). |
| `peak_vtsr` | float | Highest `vtsr` the player has held. Pre-v22 values are not comparable. |
| `peak_at` | string | Match id where `peak_vtsr` was set. |
| `win_history` | array\<float\> | The last 10 deltas, oldest first. The home page form cards and the player profile read it. |
| `axis_means` | object | Per-axis career mean of the player's post-clip z ($[-1, +1]$), over rated matches where the axis was available. Key `enemy_damage_share` today. The `/elo/` ladder detail panel and the player profile read it. |
| `lowtier_lift_factor` | float | Legacy. The lift's eligibility factor `clip((cutoff − canonical_vtsr) / taper, 0, 1)`. 0.0 on every row while the lift is off. |

### `data/processed/elo_history.json`

Per-match rating deltas in chronological order. The per-match Elo tab, the match leaderboard's VSR-T Δ column, the `/elo/` last-match axis panel, the player profile, the Balonce Meter and the determinism checks read it. `scripts/elo_commander.py` reads the deltas' `before` values for its thug handicap.

```json
{
  "schema_version": 22,
  "excludes_locked_priors": false,
  "expected_performance_mode": "median",
  "lobby_score_mode": "zclip",
  "alpha": 0.0,
  "alpha_overridden": false,
  "history": [{
    "match_id": "2026-11-18T05-43-51",
    "match_date": "2026-11-18T05:43:51.000000+00:00",
    "match_excluded": false,
    "deltas": [
      { "name": "VTrider", "steam64": "76561197974548434", "before": 2195.3, "after": 2205.94,
        "delta": 10.63, "performance": 0.9586, "expected": 0.6557,
        "axis_contributions": { "enemy_damage_share": 0.9586 },
        "wins": { "before": 1628.55, "after": 1634.29, "delta": 5.74, "s": 1.0, "e": 0.5215 } },
      { "name": "mort", "steam64": "76561198005099553", "before": 1660.6, "after": 1652.88,
        "delta": -7.72, "performance": -0.3096, "expected": -0.05,
        "axis_contributions": { "enemy_damage_share": -0.3096 },
        "axis_contributions_meta": {
          "enemy_damage_share": { "z_pre_shift": -0.4987, "shift": 0.1891, "z_post_shift": -0.3096 }
        },
        "wins": { "before": 1590.12, "after": 1584.38, "delta": -5.74, "s": 0.0, "e": 0.4785 } }
    ]
  }],
  "steam64_aliases": { "76561199317457354": "76561199066952713" }
}
```

The top-level `schema_version`, sentinels, `alpha`, `alpha_overridden` and `steam64_aliases` mirror `elo_current.json`.

| Field | Type | Description |
|---|---|---|
| `history[].match_id`, `match_date` | string | Match id and ISO start time. |
| `history[].match_excluded` | bool | `true` when the match did not rate. |
| `history[].exclusion_reason` | string \| absent | Present on excluded entries (see below). |
| `history[].deltas[].name`, `.steam64` | string, string \| null | Identity of the rated row. |
| `history[].deltas[].before` / `after` / `delta` | float | Pre-match rating, post-match rating and the applied $\Delta R$ (negative is a loss). |
| `history[].deltas[].performance` | float | The composite $P_i$ from `compute_performance_index()`, in $[-1, +1]$. With one axis it equals that axis's value. For commander rows it is the post-shift value. |
| `history[].deltas[].expected` | float | Expected performance $E_i$ in $[-1, +1]$: the logistic of the player's rating against the median of the other team's pre-match ratings, $S_R = 800$. |
| `history[].deltas[].axis_contributions` | object | Per-axis post-clip z ($[-1, +1]$). Commander rows carry the post-shift value, the one that fed `performance`. An axis unavailable for the lobby is omitted and its weight goes to the rest. Audit invariant: $\sum_a z_a \cdot w'_a \approx \text{performance}$, with $w'_a$ the redistributed weight. |
| `history[].deltas[].axis_contributions_meta` | object \| absent | Commander rows only, for each axis in `commander_axis_prior` that was available: `{z_pre_shift, shift, z_post_shift}`. `shift` is `−baseline` from `commander_shrunk_baseline()` at the start of the match. `axis_contributions[a] == z_post_shift` exactly. The per-match Elo tab shows a commander-cushion note from it and the player profile shows the arithmetic on its axis bars. |
| `history[].deltas[].wins` | object \| absent | Wins-ladder audit: `{before, after, delta, s, e}`, where `s` is the outcome score (1 or 0) and `e` the side's expected score from team-mean $R^W$. Absent when the match did not move the wins ladder (one-sided). |

Excluded matches stay in `history[]` with `match_excluded: true`, an empty `deltas[]` and an `exclusion_reason`. `elo.py` tests the reasons in this order: `"void"`, `"low_player_count"`, `"short_side"`, `"short_duration"` (in the code, cannot fire because `min_duration_sec` is 0), `"cancelled"`, `"draw"`, `"no_winner"`. A lobby left empty after the row flags gives `"empty_lobby"`. A cancelled match is one where the host attested `GAME_CANCELLED` (`match.winner.decided_by == "cancelled"`), for example after a crash or a restart. Real combat may have happened, so the dashboard shows it in full, but it never rates.

#### `history[].shadow`: never-applied scoring for cancelled and drawn matches

A cancelled or drawn game cleared the player-count gates and was really played. Only its result does not rate, so `elo.py` still scores it and publishes the result, marked as never applied. The Outcome card's what-if (`js/balonce-meter.js`), the per-match Elo tab preview and the leaderboard VSR-T Δ column read it.

| Field | Type | Meaning |
|---|---|---|
| `history[].shadow` | object \| absent | Present only when `exclusion_reason` is `"cancelled"` or `"draw"` (`SHADOW_EXCLUSION_REASONS` in [scripts/elo.py](../scripts/elo.py)) and the would-be lobby is not empty. Absent on every other exclusion and on every rated match. |
| `shadow.applied` | bool | Always `false`, so a consumer can assert on it. |
| `shadow.reason` | string | Echoes `exclusion_reason`. |
| `shadow.deltas[]` | array | One row per would-be-rated player, with the same row flags as the rated path. |
| `shadow.deltas[].name` / `.steam64` / `.is_commander` | string, string \| null, bool | Identity, from the leaderboard row. |
| `shadow.deltas[].before` | float | The rating the player carried into the match. Walking prior `deltas[].after` gives the same number, because VSR-T moves only on rated appearances. |
| `shadow.deltas[].performance` / `.expected` | float | $P_i$ and $E_i$ from the same `compute_performance_index()` call and opponent reference as the rated path. |
| `shadow.deltas[].would_delta` | float | What `delta` would have been, loss aversion and floor taper included. It is not named `delta` so no consumer mistakes it for a real move. |
| `shadow.deltas[].axis_contributions` | object | Same shape as on a rated delta, so the dashboard's team helpers read shadow rows unchanged. |

**Rating-inert.** The scorer receives rating state as plain-dict snapshots, so it cannot advance `thug_elo`, bump `matches_played`, stamp `last_match_dt`, or add to the axis and `win_history` running state. `_investigation/golden_shadow_inert.py` checks presence, strip and perturb (see `DEVELOPER_GUIDE.md` §13.9.1).

### VSR-T history

Comparability warnings refer to `peak_vtsr`. Full write-ups: [DEVELOPER_GUIDE.md §13](../DEVELOPER_GUIDE.md#vtsr-methodology).

- v22 (`ELO_SCHEMA_VERSION` 22): interim revision ([critique/decisions/vtsr-t-interim-revision.md](../critique/decisions/vtsr-t-interim-revision.md), [DEVELOPER_GUIDE.md §13.7.10](../DEVELOPER_GUIDE.md)). Expected score against the other team only, late building damage out, low-tier lift retired, plus `expected_reference_pool` and `trim_late_structure_damage`. Pre-v22 `peak_vtsr` is not comparable.
- v21: a match rates only with a recorded team winner, counted in `matches_excluded_no_winner` / `matches_excluded_draw`. Draws get a `shadow` block like cancellations. Pre-v21 `peak_vtsr` is not comparable.
- v20: the 240 s minimum match length is gone (`min_duration_sec` 240 → 0). Pre-v20 `peak_vtsr` is not comparable.
- v19: player-laid mine damage counts in `enemy_dealt`. Pre-v19 `peak_vtsr` is not comparable.
- v2.14 (`ELO_SCHEMA_VERSION` 18): `enemy_damage_share` replaces `net_damage_share` 0.20, `thug_kill_rate` 0.20, `pve_share` 0.12 and `mobility` 0.08. The commander prior became −0.171 and the locked `pve_share` prior left. Pre-v18 `peak_vtsr` is not comparable.
- v2.13 (`ELO_SCHEMA_VERSION` 17): `thug_efficiency` leaves the composite. Pre-v17 `peak_vtsr` is not comparable.
- v2.12 (`ELO_SCHEMA_VERSION` 16): `thug_accuracy` leaves. Pre-v16 `peak_vtsr` is not comparable.
- v2.11 (`ELO_SCHEMA_VERSION` 15): `snipe_bonus` and `target_lock_pct` leave. Pre-v15 `peak_vtsr` is not comparable.
- v12 (`match.schema_version` 30): idle thugs (`is_zero_damage`) are omitted, counted in `rows_excluded_zero_damage`. Pre-v12 `peak_vtsr` is not comparable.
- `match.schema_version` 15: host-attested cancellations are excluded as `cancelled`.
- v2.10 (`ELO_SCHEMA_VERSION` 10): `snipe_bonus` / `target_lock_pct` weights cut to 0.005 each. Pre-v10 `peak_vtsr` is not comparable.
- v2.9 (`ELO_SCHEMA_VERSION` 9): pilot-victim kills and deaths stop counting. Pre-v9 `peak_vtsr` is not comparable.
- v2.8 (`ELO_SCHEMA_VERSION` 8): low-tier at-base lift with `lowtier_lift` and `lowtier_lift_factor` (`PIPELINE_VERSION` 20 → 21). Pre-v8 `peak_vtsr` is not comparable.
- v2.7 (no bump): the thug-only `elo_*_thugs_only.json` pair was retired. `excludes_commanders` and `rows_excluded_commander_mode` are gone, and boot clears the orphaned `vt.elo_mode` key.
- v2.5 (`ELO_SCHEMA_VERSION` 6): `is_campod` / `is_low_activity` rows omitted in [compute_performance_index](../scripts/elo.py), with `rows_excluded_campod` / `rows_excluded_low_activity`.
- v2.4 (`ELO_SCHEMA_VERSION` 5): commander role adjustment with the `commander_*` block, `matches_as_commander` / `matches_as_thug` and `axis_contributions_meta`. v2.3 peaks are not comparable with v2.4.
- v2.3 (`ELO_SCHEMA_VERSION` 4): `combat_elo` renamed `thug_elo` (Combat ELO became Thug ELO). Adds `alpha_pve`, `axis_means` and `axis_contributions`.
- v2 (`ELO_SCHEMA_VERSION` 2): the comparison switched from $P_{\text{med}}$ to $E_i$, adding `expected_score_logistic_scale` and per-delta `expected`. v2.1 widened $S_R$ from 400 to 800.
- Wins ladder (no bump): `wins_elo` became real, with the `wins_*` fields and per-delta `wins`. Earlier files carried a flat 1500.0.
- 2026-10-24: six 200-point tiers (`band_index` 0–11) replaced five 150-point tiers (0–9).

### `data/processed/elo_commander_current.json` + `elo_commander_history.json` (VSR-C)

`scripts/elo_commander.py` writes this pair after the canonical VSR-T pair, with its own `schema_version` (`CMDR_ELO_SCHEMA_VERSION` 15). VSR-C is an experimental, outcome-pure win/loss rating between the two commanders of every rated match, with a team-strength handicap from the thugs' VSR-T. The derivation is in [DEVELOPER_GUIDE.md §13.12](../DEVELOPER_GUIDE.md). Every UI consumer is 404-safe.

- **Recorded duels** come from rated matches in `elo_history.json` with `decided_by` in `adjudicated` / `attested` / `clean_win` / `contested` and `winner.team` 1 or 2.
- **Community duels** come from [F9bomber](https://f9bomber.com)'s match ledger (`data/external/f9_ledger.json`, §15). They score at full K (`k_external_scale` 1.0) and count in the W/L record. A recording of the same game supersedes the ledger row.
- **Expected score** is $E_A = 1/(1+10^{-((R_A-R_B)+\lambda(T_A-T_B))/400})$, where $T$ is each team's mean pre-match VSR-T over non-commander rated rows and $\lambda$ = `lambda_team_handicap` (1.0). For a community duel, $T$ comes from a running VSR-T snapshot of the resolved thugs.
- **The economy composite is recorded, not scored.** Telemetry duels (`has_resource_data` and `has_build_data`) record a per-duel `performance` block, but `alpha_c` is 1.0 and the code skips the blend unless `CMDR_ALPHA_C < 1.0`. The formulas, normalization and promote rule are frozen in [critique/decisions/vtsr-c-v2-composite.md](../critique/decisions/vtsr-c-v2-composite.md) and summarized in DEVELOPER_GUIDE §13.12. Only duels dated after `econ_semantics_amended_on` (2026-10-23) count toward a promotion.

`elo_commander_current.json`:

```json
{
  "schema_version": 15,
  "anchor": 1500.0,
  "k_base": 40.0, "k_floor": 20.0,
  "logistic_scale": 400.0,
  "lambda_team_handicap": 1.0,
  "provisional_prior": 5.0,
  "provisional_threshold": 5,
  "leaderboard_min_v4": 8, "leaderboard_min_non_v4": 25,
  "inactivity_window_days": 90, "comeback_games_required": 3, "command_stale_window_days": 90,
  "corpus_latest_date": "2026-11-20",
  "computed_at": "2026-11-29T04:21:14Z",
  "rated_match_count": 292,
  "matches_skipped_undetermined": 0,
  "matches_skipped_draw": 0,
  "matches_skipped_missing_commander": 0,
  "matches_skipped_duplicate_recording": 0,
  "k_external_scale": 1.0,
  "external_duels_rated": 543,
  "external_skipped_overlap_runtime": 1,
  "external_provider": { "name": "F9bomber", "url": "https://f9bomber.com" },
  "alpha_c": 1.0,
  "econ_weights": { "pool_lead": 0.25, "non_green_share": 0.25, "combat_conversion": 0.25, "upgrade_time": 0.25,
                    "replacement_ratio": 0.0, "replacement_ratio_real": 0.0, "loose_share": 0.0 },
  "econ_std_prior": { "pool_lead": 1.3, "non_green_share": 0.24 },
  "econ_std_shrinkage": 10.0,
  "econ_prefix_secs": [240.0, 480.0, 720.0],
  "starter_ship_stems": ["evscout_m", "evscoutm_vsr", "fvscout_m", "fvscoutm_vsr", "ivscout_m", "ivscoutm_12xvsr", "ivscoutm_vsr"],
  "econ_semantics_amended_on": "2026-10-23",
  "thug_supply_cap": 3.0,
  "econ_std_observed": { "pool_lead": { "count": 205, "std": 1.2304 } },
  "ratings": [
    { "name": "Domakus", "steam64": "76561198006115793", "vtsr_c": 1671.15,
      "matches_commanded_rated": 51, "wins": 38, "losses": 13, "draws": 0, "win_pct": 0.745,
      "peak_vtsr_c": 1684.48, "peak_at": "2026-10-18T03-42-48", "peak_date": "2026-10-18T03:42:48.971143+00:00",
      "last_match_id": "2026-10-25T02-13-31", "last_delta": 8.72,
      "win_history": [6.46, 5.27, 2.46, 2.17, -11.26, -14.47, -13.18, 9.05, 7.8, 8.72],
      "provisional": false,
      "duels_with_telemetry": 19, "duels_external": 27, "duels_non_v4": 32,
      "leaderboard_eligible": true,
      "inactive_status": "active", "days_since_last_match": 25, "last_seen_date": "2026-10-26",
      "comeback_games_played": 0, "comeback_games_remaining": 0,
      "command_status": "active", "days_since_last_command": 25, "last_command_date": "2026-10-26",
      "command_comeback_games_played": 0, "command_comeback_remaining": 0 }
  ]
}
```

`econ_std_prior` and `econ_std_observed` carry one entry per axis in `econ_weights`. The example shortens them.

**Header fields** (both files carry them)

| Field | Type | Description |
|---|---|---|
| `anchor`, `k_base`, `k_floor`, `provisional_prior` | float | Every commander debuts at 1500. K decays linearly from 40 to 20 over the first 5 rated duels. No floor, no loss aversion. |
| `logistic_scale` | float | 400.0, classic chess. |
| `lambda_team_handicap` | float | $\lambda$ on the thug-mean difference (1.0). |
| `provisional_threshold` | int | Fewer rated duels than this (5) sets `provisional`. |
| `leaderboard_min_v4`, `leaderboard_min_non_v4` | int | Ranked-ladder duel counts: 8 telemetry duels or 25 older duels. Display-only. Memo: `critique/decisions/vtsr-c-ladder-eligibility.md`. |
| `inactivity_window_days`, `comeback_games_required` | int | The global 90-day clock shared with VSR-T, and 3 games to come back. |
| `command_stale_window_days` | int | Days since the last command game before `command_status` turns `"stale"` (90). |
| `corpus_latest_date`, `computed_at` | string | As on `elo_current.json`. |
| `rated_match_count` | int | Recorded duels rated. Community duels are counted in `external_duels_rated`. |
| `matches_skipped_undetermined`, `matches_skipped_draw` | int | Rated VSR-T entries with no team winner, or a draw. Both read 0, because VSR-T excludes those matches first. |
| `matches_skipped_missing_commander` | int | Rated matches where a commander could not be identified (leaderboard `is_commander`, then `match.team_leaders`), or the history entry did not join back to a match. |
| `matches_skipped_duplicate_recording` | int | History entries whose match id already rated a duel (a dual recording), so one game rates once. |
| `k_external_scale` | float | K multiplier on community duels (1.0). |
| `external_duels_rated` | int | F9bomber ledger duels rated. |
| `external_skipped_overlap_runtime` | int | Ledger duels the runtime overlap guard skipped because a recording of that game rated. |
| `external_provider` | object \| null | `{name: "F9bomber", url: "https://f9bomber.com"}` for UI credit lines. `null` when no community duel rated. |
| `alpha_c` | float | Score blend weight $S' = \alpha_c S + (1-\alpha_c)(P+1)/2$. 1.0, so ratings are outcome-pure. |
| `econ_weights` | object | Axis weights: four scored axes at 0.25, three audit axes at 0. Weight-0 axes never enter `p`. |
| `econ_std_prior`, `econ_std_shrinkage` | object, float | Seed std per axis and its weight in pseudo-duels (10) for the rolling differential std. |
| `econ_std_observed` | object | Per axis: `count` (telemetry duels folded in) and `std` (the shrunk std at the end of the walk). |
| `econ_prefix_secs` | array\<float\> | Diagnostic prefixes `[240, 480, 720]`. |
| `starter_ship_stems` | array\<string\> | Empty starter craft left out of `combat_conversion` and `replacement_ratio_real`. |
| `econ_semantics_amended_on` | string | `"2026-10-23"`, the whole-game amendment. Confirmation duels are dated after it. |
| `thug_supply_cap` | float | Cap on the two replacement-ratio axes (3.0). |

**`ratings[]`**, sorted by `vtsr_c` descending, then name.

| Field | Type | Description |
|---|---|---|
| `name`, `steam64` | string, string \| null | Identity. A recording's name wins over a ledger name. |
| `vtsr_c` | float | Commander rating, 2 decimals. Shown as a number in the UI. |
| `matches_commanded_rated` | int | Rated duels, recorded and community. `wins + losses + draws` equals it. |
| `wins`, `losses`, `draws` | int | Raw outcomes, never the blended score. `draws` stays 0. |
| `win_pct` | float | `wins / matches_commanded_rated`, 3 decimals. |
| `peak_vtsr_c` | float | Highest `vtsr_c` held. Pre-v15 values are not comparable. |
| `peak_at`, `peak_date` | string | Match id and date of the peak. A community duel uses the sentinel `f9:<row>` and the ledger date. |
| `last_match_id`, `last_delta` | string, float | The last rated duel (`f9:<row>` for a community duel) and its change. |
| `win_history` | array\<float\> | The last 10 VSR-C changes, oldest first, both sources. Draws the `C` sparkline on `/player/` cards. Empty with no rated duel. |
| `provisional` | bool | `matches_commanded_rated < provisional_threshold`. Independent of `leaderboard_eligible`. |
| `duels_with_telemetry` | int | Duels with a recorded economy composite. |
| `duels_external` | int | F9bomber ledger duels. |
| `duels_non_v4` | int | `matches_commanded_rated − duels_with_telemetry`: community duels and recordings without telemetry. |
| `leaderboard_eligible` | bool | Display-only. (`duels_with_telemetry >= leaderboard_min_v4` or `duels_non_v4 >= leaderboard_min_non_v4`) and globally active and command-active. |
| `inactive_status`, `days_since_last_match`, `last_seen_date`, `comeback_games_played`, `comeback_games_remaining` | string, int, ISO date, int, int | The global clock, as on `elo_current.json`. |
| `command_status` | string | `"active"` \| `"stale"` \| `"returning"` on the 90-day command clock (last command game, not last appearance). |
| `days_since_last_command`, `last_command_date` | int, ISO date | Command clock. |
| `command_comeback_games_played`, `command_comeback_remaining` | int | Meaningful when `command_status == "returning"`. |

`elo_commander_history.json` carries the same header plus `duels[]`, one entry per rated duel in walk order:

```json
{
  "duels": [{
    "match_id": "2026-08-23T03-25-36",
    "source": "telemetry",
    "date": "2026-08-23T03:25:36.018223+00:00",
    "decided_by": "attested", "adjudicated": true,
    "outcome": "team2",
    "commanders": {
      "1": { "steam64": "...", "name": "F9bomber", "before": 1457.60, "after": 1447.02,
             "delta": -10.58, "expected": 0.5292, "k": 20.0, "score": 0.0,
             "score_blend": { "alpha_c": 1.0, "s_raw": 0.0, "s_blended": 0.0 } },
      "2": { "steam64": "...", "name": "muerte.", "before": 1510.99, "after": 1525.81,
             "delta": 14.82, "expected": 0.4708, "k": 28.0, "score": 1.0,
             "score_blend": { "alpha_c": 1.0, "s_raw": 1.0, "s_blended": 1.0 } }
    },
    "team_handicap": { "t1_thug_mean": 1565.0, "t2_thug_mean": 1491.32, "diff": 73.68, "lambda": 1.0 },
    "performance": { "available": false }
  }]
}
```

| Field | Type | Description |
|---|---|---|
| `duels[].source` | string | `"telemetry"` (a recording) or `"f9"` (the ledger). |
| `duels[].match_id` | string | The recording's match id. Empty on a community duel. |
| `duels[].external_row` | int \| absent | Ledger row on a community duel. |
| `duels[].date` | string | Match start time, or the ledger date (`YYYY-MM-DD`). |
| `duels[].map` | string \| absent | Map title on a community duel. |
| `duels[].decided_by`, `adjudicated` | string, bool | The match winner's provenance. Community duels read `"external"` and `false`. |
| `duels[].outcome` | string | `"team1"` or `"team2"`. |
| `duels[].commanders.{1,2}` | object | `steam64`, `name`, `before`, `after`, `delta`, `expected`, `k`, `score` and `score_blend`. |
| `duels[].commanders.{1,2}.expected` | float | Handicap-aware expected score. The two values sum to 1. |
| `duels[].commanders.{1,2}.k` | float | K after provisional decay, times `k_external_scale` on a community duel. |
| `duels[].commanders.{1,2}.score_blend` | object | `{alpha_c, s_raw, s_blended}`. Equal scores while `alpha_c` is 1. |
| `duels[].team_handicap.t{1,2}_thug_mean` | float \| null | Mean pre-match VSR-T of the side's non-commander rated rows, from the `before` values in `elo_history.json`, so the duel's own result never leaks in. `null` when the side has no joinable thug row, which zeroes the handicap. |
| `duels[].team_handicap.diff`, `lambda` | float | `t1_thug_mean − t2_thug_mean` (0.0 when either is null) and $\lambda$. |
| `duels[].performance` | object | Economy composite from team 1's view (side 2 is the negation). `{available: false}` on community duels and recordings without telemetry. |

When `performance.available` is true it adds `p` (team 1's composite, the weighted mean of scored `z`), `axes` and `prefix_diffs`:

| `performance` field | Type | Meaning |
|---|---|---|
| `axes.{axis}.values` | `{"1": number, "2": number}` | Each side's raw whole-game value. |
| `axes.{axis}.diff` / `std` / `z` / `weight` | number | Team 1 minus team 2, the shrunk std it was scaled by, `clip(diff / std, −2, 2) / 2`, and the axis weight. |
| `prefix_diffs.{"240"\|"480"\|"720"}.{axis}` | number | The same diff from 0 to that second, for every axis except `loose_share`. Present only when the match runs past it. Diagnostic, never in `p`. |

| Axis | Weight | Per-side value |
|---|---|---|
| `pool_lead` | 0.25 | Mean `pool_count`. |
| `non_green_share` | 0.25 | Share of live-recycler samples with `scrap < 20 × pool_count`. Green, the cap included, counts against. |
| `combat_conversion` | 0.25 | Combat-ship BUILD scrap, starter ships excluded, over positive 1 Hz income. |
| `upgrade_time` | 0.25 | Mean `upgrade_count`. |
| `replacement_ratio` | 0 | Combat ships built over human vehicle deaths, capped at `thug_supply_cap`. |
| `replacement_ratio_real` | 0 | The same without starter ships. |
| `loose_share` | 0 | `income_loose / max(scrap_income, 1)`. |

#### History

- v15 (`CMDR_ELO_SCHEMA_VERSION` 15): the thug-mean handicap reads VSR-T v22. Pre-v15 `peak_vtsr_c` is not comparable.
- v14: draws are not rated (`matches_skipped_draw`). Files before it can hold `outcome: "draw"` with 0.5 scores.
- v13: the 240 s minimum match length is gone. Pre-v13 `peak_vtsr_c` is not comparable.
- v11: whole-game economy axes under the 2026-10-23 amendment, which reset the promote clock. Ratings comparable with schema 10.
- v5: display inactivity. `leaderboard_eligible` also needs global and command activity.
- v4: `duels_non_v4` and the duel-count ladder gate.
- v3: F9bomber ledger duels (`duels_external`, `source: "f9"`). v3 ratings are not comparable with schema 2.
- v2: economy composite added, inert at `alpha_c` 1.0. `_investigation/golden_vtsrc_v2.py` proved every duel byte-identical to v1.

### `validation_summary.json`: rating accuracy fields

`scripts/validate_elo.py` writes the committed `data/processed/validation_summary.json` (summary `schema_version` 1) at the end of every pipeline run. New keys are additive and optional: the ELO page's Does-it-work and Upcoming tabs draw a section when its block is present and hide it otherwise. The VSR-C blocks read `{available: false, skipped_reason}` when the commander history is missing.

- `latest.vtsr_c_n` / `vtsr_c_accuracy` / `vtsr_c_log_loss`: VSR-C headline trend.
- `latest_detail.vtsr_c`: `{available, n_duels, n_scored, n_draws, lambda_canonical, accuracy, accuracy_ci, log_loss, replay_max_abs_diff, per_lambda, drivers}`. `per_lambda` rows: `{lambda, canonical, n, n_draws, accuracy, accuracy_ci, log_loss, replay_max_abs_diff}`.
- `latest_detail.vtsr_c.drivers`: why the favorite was favored and how often that held. `duel_drivers()` takes every non-draw duel with both commanders' `before` and both thug means, and splits the logit into `cmdr_term = before₁ − before₂` and `thug_term = λ·(t1_thug_mean − t2_thug_mean)`. Classes: `even` (both terms under `even_pts`, 25), `both` (same sign), `stacked` (they oppose, the thug term is larger and the commander gap is at least `gap_min`, 50), and otherwise `commander_edge` or `thug_edge` by the larger term (`commander_edge` on a tie). Shape: `{even_pts, gap_min, lambda, classes: {<class>: {n, favored_wins, favored_win_rate, favored_win_ci}}}`, and `classes.commander_edge.vs_stronger_thugs` repeats the four keys for commander edges that faced a thug term of at least 25. `report.json` carries the same block at `vtsr_c.drivers`. `VTBalonce.mainReason()` quotes it in the main-reason tooltip (Outcome card, Tools, per-match Elo tab), and the Does-it-work tab tables it. `js/balonce-meter.js` reads `even_pts` / `gap_min` and falls back to `DRIVER_EVEN_PTS_FALLBACK` / `DRIVER_GAP_MIN_FALLBACK`: keep those equal to `DRIVER_EVEN_PTS` / `DRIVER_STACK_GAP_MIN` in `scripts/validate_elo.py`.
- `latest_detail.axis_outcome`: `{available, n_matches_determined, axes: [{axis, n, sign_agreement, sign_agreement_ci, mean_winner_minus_loser}]}`, the per-axis winner-minus-loser check on `THUG_WEIGHTS`.
- `latest_detail.vtsr_c_perf`: the economy composite's evidence. `econ_axes` (`{available, n_telemetry_duels, n_scored, axes, sample}`, axes as in `axis_outcome` plus `weight` and `scored`) is the discovery sample. `promote` holds the promote-rule verdict on the confirmation sample. `alpha_ablation` (`{available, n_duels, n_telemetry_duels, n_telemetry_scored, replay_max_abs_diff, per_alpha: [{alpha_c, canonical, n_telemetry_scored, accuracy, accuracy_ci, log_loss}], score_date_after}`) walks every duel but scores only telemetry duels, and its `alpha_c = 1.0` row doubles as a replay check. `prefixes` and `legacy_early_full` are descriptive.
- `latest.clean_win_accuracy_recent`: the last 30 determined matches, `{window_n, n, since_date, n_correct, accuracy, accuracy_ci, aggregations.{mean, hard_max, softmax_max}}`, with hard max as the headline.
- `latest.mean_vtsr` / `latest.rating_spread_std`: pool drift. No UI.
- `latest_detail.accuracy_timeline`: `[{date, correct_hard_max}]` in match order. The page draws the cumulative and rolling-30 lines itself.
- `latest_detail.winner_funnel.recent`: `{window_n, rated, determined, since_date}` over the last 30 rated matches.
- `latest_detail.joint_model`: the joint model's switch test (§20.3), plus `agreement`.
- `latest_detail.faction_term`: the Phase 6 Hadean term's promote status from validator §19, for the Upcoming tab's faction section. `{available, verdict, reasons, since, n_confirmation, min_confirmation, frozen_points, accuracy_delta, log_loss_delta, memo}`. `verdict` is `HOLD`, `HOLD (sample too small)`, `PROMOTE-CANDIDATE`, `DISCARD` or `NOT YET TESTABLE`. `n_confirmation` counts non-mirror duels dated after `since` (the discovery cutoff, `2026-10-04`). `accuracy_delta` and `log_loss_delta` compare the frozen term with the canonical prediction on those duels; positive means the term did better. The fits stay in `report.json`.

History: validator v1.2 (`report.json` schema 3) added the VSR-C headline, `vtsr_c` and `axis_outcome`. v1.3 (schema 4) added `vtsr_c_perf`, and v1.5 (schema 6) the recent-accuracy, drift, timeline and funnel keys. `drivers` came without a schema bump. v1.13 (schema 15) added `joint_model`, and v1.14 (schema 16) `joint_model.agreement`, `joint_model.running.accuracy_live`, `joint_model.withdraw_se` and `faction_term`.

---

## 12. Aggregator output keys

`window.VTAggregate.build(contributions, fileIds, elo, opts)` in [js/all-matches-aggregator.js](../js/all-matches-aggregator.js) sums `match_contributions.json` (§13) over the given match ids. The Players hub, the Meta page and the ELO page load it. The match dashboard does not. Besides `meta`, `career_stats`, `global_weapon_meta` and `global_rivalries`, it returns the four blocks below. Voided matches are skipped, and no block is a rating input.

### `commander_stats`

```json
{
  "rows": [{
    "name": "VTrider", "steam64": "...",
    "matches_as_commander": 17, "matches_as_thug": 25,
    "wins_as_commander": 0, "losses_as_commander": 4,
    "contested_as_commander": 0,
    "determined_as_commander": 4, "determined_as_thug": 8,
    "win_pct_as_commander": null, "win_pct_as_thug": 0.625,
    "avg_dealt_as_commander": 35491.0, "avg_dealt_as_thug": 51938.9,
    "avg_kills_as_commander": 3.88, "avg_kills_as_thug": 5.04,
    "faction_distribution": { "i": 15, "e": 3, "f": 24 },
    "favored_faction": "f"
    /* plus commander-economy fields */
  }, ...],
  "head_to_head": [{ "a": "Domakus", "b": "VTrider",
                     "a_steam64": "...", "b_steam64": "...", "matches": 12,
                     "a_wins": 4, "b_wins": 7, "contested": 1 }, ...],
  "most_commanded_against": [/* same shape as head_to_head, full list, no top-10 cap */]
}
```

`rows[]` holds one row per player above the career floor (`meta.min_career_matches`, default 5), sorted by `matches_as_commander`, then name. The slot 1 or 6 row (`is_commander`) is the commander. Campod, low-activity and zero-damage rows do not count, as in `career_stats[]`.

- `determined_*` counts games with `winner.team` 1 or 2 and `decided_by` other than `unclear`, so a contested game with a team winner counts. `win_pct_*` is `null` below 5 determined games in the role, and the UI shows `—`.
- `avg_dealt_*` / `avg_kills_*` are per-match means in the role. `contested_as_commander` is reserved and always 0.
- `favored_faction` is the largest `faction_distribution` count (ties go to `i`, `e`, `f` in that order).
- Commander-economy fields from proto v4 telemetry: `total_*` and `avg_*` scrap, loose and ship figures, `loose_share`, `peak_pools`, over the denominators `econ_matches` (`has_resource_data`) and `build_matches` (`has_build_data`). Each is `null` when its denominator is 0.

`head_to_head` pairs the slot 1 and slot 6 players of each match (different names, both above the career floor). `a` sorts before `b` by name, `a_wins` / `b_wins` count determined wins, and `contested` counts `decided_by: "contested"`. It keeps the top 10 pairs by `matches`. `most_commanded_against` is the full sorted list.

### `faction_stats`

```json
{
  "win_counts":   { "i": { "wins": 10, "losses": 10, "determined": 20 },
                    "e": { "wins": 2,  "losses": 1,  "determined": 3 },
                    "f": { "wins": 5,  "losses": 6,  "determined": 11 } },
  "matchups":     { "i": { "i": { "wins": 0, "games": 4 },
                           "e": { "wins": 18, "games": 29 },
                           "f": { "wins": 7, "games": 12 } },
                    "e": { "i": { "wins": 11, "games": 29 }, "e": { "wins": 0, "games": 2 }, "f": { "wins": 0, "games": 0 } },
                    "f": { "i": { "wins": 5, "games": 12 }, "e": { "wins": 0, "games": 0 }, "f": { "wins": 0, "games": 1 } } }
}
```

Faction codes are lowercase (`i`/`e`/`f` = ISDF/Hadean/Scion), as on `match.team_factions`. Both keys count only games with a team winner (`winner.team` 1 or 2, `decided_by` not `unclear`). Draws, cancellations and unclear games stay out, and a contested game with a team winner counts.

`win_counts` books the win or loss to each side whose faction is known. `matchups[row][col]` is the row faction's record against the column faction and needs both factions known. Off the diagonal, the opposite cell shares `games` and the two `wins` add up to `games`. The diagonal is mirror games: `wins` stays 0 and the Meta page shows the count, never a percent. A game with one unknown faction moves `win_counts` but not `matchups`, so the matchup table and the Faction Win Rate bar do not add up. The Meta page builds it from every contribution, so the match picker does not scope it, and the page hides a percent under 5 games (`MATCHUP_MIN_GAMES`).

### `meta_charts`

```json
{
  "maps":           [{ "map": "stredslopevsr.bzn", "count": 5, "avg_duration_sec": 894.5,
                       "factions": { "i": { "wins": 2, "games": 3 },
                                     "e": { "wins": 1, "games": 3 },
                                     "f": { "wins": 0, "games": 0 } } }, ...],
  "duration_bands": { "under5": 6, "5to10": 9, "10to15": 17, "15to20": 11,
                      "20to30": 8, "30to45": 7, "45to60": 4, "60plus": 2 },
  "player_counts":  { "10": 45, "8": 8, "6": 3, ... },
  "submitters":     [{ "submitter": "VTrider", "count": 64 }, ...],
  "matches_over_time": [{ "week_iso": "2026-W16", "count": 8 }, ...],
  "start_times":    ["2026-04-16T01:27:48.447651+00:00", ...]
}
```

The Meta page builds this block from every contribution. Void matches are skipped.

- `maps[]` is sorted by `count` (every game on the map). `factions[code]` is `{wins, games}` for that faction against a different known faction on the map, with the `faction_stats` winner rule. Mirror games and unknown factions stay out, so the three rates need not sum to 100% and the faction `games` do not add up to `count`. The Meta page shows the top 15 and hides a percent under 5 games. The per-map page's faction card also counts F9 and mirror games, so the numbers can differ.
- `duration_bands`: each band's upper edge is exclusive, so exactly 15 minutes is `15to20` and exactly 60 is `60plus`. The Meta Playtime pill draws one bar per key, next to a chart of `player_counts` (matches per player count).
- `submitters[]` and `matches_over_time[]` have no reader today. `week_iso` follows `strftime("%G-W%V")` (the ISO week-numbering year).
- `start_times` is each match's ISO start instant (`date` on the contribution), in walk order.

The Meta **Start hour**, **Day of week**, **Month** and weekly charts bucket `start_times` in the viewer's timezone or a picked one (`localStorage` `vt.playtime.tz`: Pacific, Mountain, Central, Eastern, London, Germany, Sydney, UTC). F9bomber's `play_dates` (§15) join every chart except the hour chart. They carry no clock time, so they stay on their calendar day in any timezone. Games in both corpora are already absent from `play_dates`, so a stacked bar counts each game once.

### `career_highlights`

```json
{
  "schema_version": 1,
  "cards": [{ /* same shape as match Highlights cards in §5 */ }]
}
```

`buildCareerHighlightsInline()` returns up to 26 cards for the Players hub Highlights tab, with two differences from the §5 shape: `narrative` is `dominant` from `delta_pct >= 0.40` and `clear` from `0.10`, and the Frenemies runner-up is named `"A & B"`. Only players above the career floor can win, and a card whose gate fails is omitted.

- **15 career siblings of the per-match catalog** (`career_*`): `career_the_bully`, `career_the_grim_reaper`, `career_bullet_sponge`, `career_the_hustler`, `career_sharpshooter`, `career_trigger_happy`, `career_puppeteer`, `career_frenemies`, `career_roadrunner`, `career_pod_goblin`, `career_chris_kyle`, `career_the_locksmith`, and the economy cards `career_tycoon` (Elon Musk), `career_loose_collector` (Loose Collector), `career_war_machine` (Conveyor Belt).
- **11 cross-match cards:** `the_veteran`, `the_workhorse`, `the_carry`, `the_anchor`, `isdf_loyalist`, `hadean_loyalist`, `scion_loyalist`, `the_diplomat`, `map_master`, `streak_king`, `the_polymath`.

Gates: Hustler needs `total_kills >= 25` and ranks on K/D shrunk toward the league K/D by 10 deaths. Sharpshooter needs `total_shots_fired >= 1000`. Roadrunner and Locksmith need 5 matches with positioning or target-lock data. The economy cards need 3 matches with telemetry as commander. Workhorse needs 3 commanded matches, Carry and Anchor 5 determined games in the role, the faction loyalists 5 matches on the faction, Map Master 3 determined games (`wins + losses`) and 3 matches on one map, and Streak King a current 3-win run.

History: the four blocks arrived with the contribution reshape at `PIPELINE_VERSION` 7. Proto v4 (`match.schema_version` 17) added the economy fields and cards. The VSR-T `the_champion` card is retired because VSR-T is never shown as a ranked number.

---

## 13. Contribution Shape Extensions

`_extract_contribution()` in [scripts/process_stats.py](../scripts/process_stats.py) builds one slim `match_contributions.json` entry per match (full shape: `DEVELOPER_GUIDE.md` §5). These fields feed the §12 blocks:

| Field | Type | Source | Consumer |
|---|---|---|---|
| `team_leaders` | object | `match.team_leaders`, alias names pinned | Not read by the aggregator, which pairs commanders by slot |
| `team_factions` | object | `match.team_factions` (passthrough) | Faction stats, map faction cells, per-player faction counts |
| `winner.team` | int \| null | `match.winner.team` | Win/loss attribution |
| `winner.decided_by` | string | `match.winner.decided_by` (`adjudicated` / `attested` / `clean_win` / `contested` / `unclear` / `draw` / `cancelled`), `"unclear"` when absent | `unclear` voids the winner, `contested` feeds head-to-head |
| `snipes_by_player` | `{ name: count }` | `match.snipes.by_player` flattened | Career Chris Kyle card |
| `powerup_destructions_by_player` | `{ name: count }` | `match.powerup_destructions.by_player` flattened | Career Pod Goblin card |

Each contribution `leaderboard[]` row adds:

| Field | Type | Source | Consumer |
|---|---|---|---|
| `steam64` | string | leaderboard `steam64` | Career identity, ELO joins |
| `slot` | int (1-10) | leaderboard `slot` | Head-to-head pairing |
| `team` | int (1\|2) | leaderboard `faction` (team number, not faction code) | Team-attributed rolls |
| `is_commander` | bool | `slot in {1, 6}` | Role split |

Manifest entries (`data/processed/matches.json`) also carry `team_factions` and `winner_decided_by`. The picker's faction facet reads `team_factions` there.

History: added at `PIPELINE_VERSION` 7 (6 → 7), a full reprocess.

---

## 14. Map Browser Outputs (`map_stats.json`)

`scripts/generate_map_pages.py::compute_map_stats()` writes a per-map roll-up that `js/maps.js` reads. The Tools Popular reel reads `popular`, and each map stub's OG description reads `match_count`. Corpus-wide and not picker-aware, like VSR-T. Keyed by the lowercased `map_file` stem (the `data/map-registry.json` keys). Voided matches are skipped. Architecture: `DEVELOPER_GUIDE.md` §15.

### File: `data/processed/map_stats.json`

```json
{
  "schema_version": 2,
  "template_version": 26,
  "generated_at": "2026-05-19T16:49:33Z",
  "site_url": "https://vsr.bz",
  "min_recent_matches_shown": 10,
  "max_top_commanders": 10,
  "maps": {
    "havenvsr": {
      "map_file": "havenvsr",
      "match_count": 4,
      "community_games": 9,
      "play_count": 13,
      "popular": true,
      "total_duration_sec": 5128,
      "avg_duration_sec": 1282,
      "first_played": "2026-04-16T01:27:48.447651+00:00",
      "last_played":  "2026-04-29T04:07:14.337730+00:00",
      "top_commanders": [
        { "steam64": "76561198045727092", "name": "Snake", "matches_commanded": 1,
          "wins": 0, "losses": 0, "win_rate": null }
      ],
      "recent_matches": [
        {
          "id":           "2026-04-29T04-07-14",
          "date":         "2026-04-29T04:07:14.337730+00:00",
          "duration_sec": 384,
          "player_count": 6,
          "commanders":   {
            "1": { "name": "Snake",   "s64": "76561198045727092" },
            "2": { "name": "Cloaket", "s64": "76561198025032941" }
          },
          "winner_decided_by": "unclear",
          "winner_team":       null
        }
      ],
      "insights": {
        "wins": { "t1": 1, "t2": 1, "contested": 0, "unclear": 2 },
        "factions": {
          "by_side": { "1": { "i": 2, "e": 1, "f": 1 }, "2": { "i": 1, "e": 2, "f": 1 } },
          "win_rate": { "i": { "wins": 1, "decided": 2 }, "e": { "wins": 1, "decided": 2 }, "f": { "wins": 0, "decided": 0 } }
        },
        "best_players": [
          { "steam64": "76561198045727092", "name": "Snake", "delta_sum": 12.4, "matches": 2, "beat": 1 }
        ],
        "best_commanders": [],
        "records": {
          "longest": { "id": "2026-04-29T04-07-14", "date": "2026-04-29T04:07:14.337730+00:00", "value": 384 },
          "highest_scoring": { "id": "2026-04-29T04-07-14", "date": "2026-04-29T04:07:14.337730+00:00", "value": 40 },
          "biggest_blowout": null,
          "closest_call": null
        },
        "player_counts": [ { "players": 6, "matches": 1 } ]
      }
    }
  }
}
```

### Top-level fields

| Field | Type | Notes |
|---|---|---|
| `schema_version` | int | `MAP_STATS_SCHEMA_VERSION`, currently 2. |
| `template_version` | int | Mirrors `MAP_TEMPLATE_VERSION` in `scripts/generate_map_pages.py`. Bumped when the stub HTML changes, independent of `schema_version`. |
| `generated_at` | string (ISO 8601) | UTC time of the last run. The `_stable_equals` write check ignores it, so a new timestamp alone never rewrites the file. |
| `site_url` | string | Echoes `SITE_URL`. Consumers read their own `SITE_URL`. |
| `min_recent_matches_shown` | int | The cap on `recent_matches` (`MAX_RECENT_MATCHES`, 10), despite the name. |
| `max_top_commanders` | int | The cap on `top_commanders` (10). |
| `maps` | object | `{ map_file_stem: per_map_entry }`. **Catalog completeness:** every `data/map-registry.json` key gets an entry, even unplayed, plus any played or F9-logged map the registry lacks. The directory's "with match data" counter and `Unplayed` chip depend on it. |

History: `schema_version` 2 added `community_games`, `play_count`, `popular` and `insights`. `match_count` kept its meaning.

### Per-map entry fields

| Field | Type | Aggregation rule |
|---|---|---|
| `map_file` | string | The parent key, repeated so `Object.values()` consumers keep the slug. |
| `match_count` | int | Every non-void recorded session on this map. No other exclusion gate. Excludes F9 games. |
| `community_games` | int | F9bomber games for this registry key from `data/external/f9_community.json`. Display only, `0` when none joined. |
| `play_count` | int | `match_count + community_games`. The number the directory and the Matches stat show. Not a rating input. |
| `popular` | bool | `true` for the top 15 maps by `play_count` (ties at the cutoff included) when `play_count >= 3` (`POPULAR_TOP_N` / `POPULAR_MIN_PLAYS`). The directory Tags filter and the Tools Popular reel read it. |
| `total_duration_sec` | float | Sum of recorded `match.duration_sec`, 1 decimal. |
| `avg_duration_sec` | float | `total_duration_sec / match_count` (0 when unplayed), 1 decimal. |
| `first_played` / `last_played` | string \| null | Earliest / latest recorded `match.date`. `null` with no recorded match. |
| `top_commanders[]` | array | Top 10 commanders: recorded slot 1 / slot 6 rows (campod and low-activity skipped) plus one commanded game per F9 ledger duel. Sort: wins, win rate, matches commanded, name. |
| `recent_matches[]` | array | The 10 newest games by `date`, recorded and F9 mixed. |
| `insights` | object | The per-map cards, below. |

### `insights` fields

A team win here means `decided_by` `clean_win`, `attested` or `adjudicated` with `winner.team` 1 or 2.

| Field | Rule |
|---|---|
| `wins` | `{t1, t2, contested, unclear}` over recorded matches. Draws and cancellations fold into `unclear`, so the four sum to `match_count`. |
| `factions.by_side` | Faction picks per side, recorded plus F9. |
| `factions.win_rate[code]` | `{wins, decided}` over recorded team wins plus F9 duels. Mirror games count for both sides. |
| `best_players[]` | Up to 5 recorded thugs (commanders left out) with 2+ rated games here, ordered by summed VSR-T `delta` (`delta_sum`, never displayed). `beat` counts games whose change reached `ON_PAR_DELTA`, and the card reads "Beat expectation in `beat` of `matches` games". |
| `best_commanders[]` | Up to 5 commanders with 3+ decided games, `{steam64, name, wins, decided, win_rate}`, by `win_rate` then `decided`. Same wins as `top_commanders`. |
| `records` | `longest` (duration), `highest_scoring` (total kills), `biggest_blowout` / `closest_call` (kill margin of team-win matches, plus `winner_team`). Each `{id, date, value}` or `null`. A tie goes to the newer match. Recorded only. |
| `player_counts[]` | `{players, matches}` over recorded `player_count` plus F9 sizes (`3v3`/`4v4`/`5v5` as 6/8/10). |

### `top_commanders[]` row shape

| Field | Type | Notes |
|---|---|---|
| `steam64` | string | Identity for the `/player/<slug>/` cross-link. |
| `name` | string | Name from the commander's most recent match, so renames follow. Alias targets keep their pinned name. |
| `matches_commanded` | int | Recorded commanded games (campod and low-activity skipped) plus F9 ledger duels. |
| `wins` | int | Recorded team wins plus F9 duel wins while commanding. |
| `losses` | int | The matching losses. Contested games, draws and cancellations are in neither. |
| `win_rate` | float \| null | `wins / (wins + losses)`, 3 decimals. `null` with no decided games. |

### `recent_matches[]` row shape

| Field | Type | Notes |
|---|---|---|
| `id` | string | Match id of a recorded session, empty on an F9 row. |
| `date` | string \| null | `match.date`, or the F9 game's day as `YYYY-MM-DDT00:00:00+00:00`. |
| `source` | string | `"f9"` on F9 rows, absent on recorded rows. |
| `f9_row` | int | F9 rows only: the ledger row. The map page links the date to `matches/?match=f9-<row>`. |
| `winner_decided_by` | string | Recorded provenance, or `"f9"` on an F9 row. |
| `duration_sec` | int \| float | Recorded `match.duration_sec`, or the F9 game's duration. |
| `player_count` | int | Recorded `match.player_count`, or 6 / 8 / 10 for a `3v3` / `4v4` / `5v5` F9 game. |
| `commanders["1"]` / `["2"]` | object \| null | `{name, s64}` per team commander, `null` with no leader entry. `s64` may be empty on an F9 row. |
| `winner_team` | int \| null | `1` or `2` when a team won (F9 rows included). `null` for unclear, draw or cancelled. |

### Pre-gen stub (`map/<slug>/index.html`) OG block

Each per-map stub's `<head>` carries an Open Graph block for Discord, Slack and Twitter unfurls:

| Meta tag | Source |
|---|---|
| `<title>` / `og:title` / `twitter:title` | `"<map title with stripped XYZ: prefixes> — VSR"` |
| `og:description` / `twitter:description` / `<meta name="description">` | `"<author> · <pools>p / <loose> loose · <formatted_size> · <match_count> matches recorded"`, ending `"no matches recorded yet"` when `match_count` is 0, cut at 220 characters. Under 140, the registry blurb is prepended and the whole is cut at 280. |
| `og:url` / `<link rel="canonical">` | `"https://vsr.bz/map/<slug>/"` |
| `og:image` / `twitter:image` | `"https://vsr.bz/data/maps/<slug>.png"` when that screenshot exists at render time, else `"https://vsr.bz/data/og/map-card.png"`. |
| `og:image:width` / `og:image:height` | `1200` / `630`. Registry images are usually square, and Discord and Twitter rescale them. |
| `og:type` / `og:site_name` | `"article"` / `"VSR"` |
| `twitter:card` | `"summary_large_image"` |
| Inline `<script>window.__vtMapBoot = {...}</script>` | `{ map_file: "<slug>", template_version: <int> }`. `js/maps.js` `dispatch()` reads it to open single-map mode without a query string. |

---

## 15. External Community Ledger (F9bomber)

[F9bomber](https://f9bomber.com) logs VSR games, and VSR-C rates the duels we never recorded. Two sources merge on every pipeline run:

- **The September spreadsheet, frozen.** The standalone `scripts/import_f9_ledger.py` (openpyxl, not part of the pipeline) imported `f9stats/f9stats-20260913.xlsx` once into `data/external/f9_sheet_ledger.json`. It refuses to overwrite that file without `--force`, and the pipeline never writes it.
- **The live feed.** `scripts/f9_feed.py` reads F9bomber's [game log](https://bz2stats.us/pages/vsr.html) from `https://bz2stats.us/data/data.json` each run. `--no-f9-fetch` uses the committed snapshot, and `python scripts/f9_feed.py --check` reports without writing. Only the game records under the top-level `vsr` key are read, hashed or stored. New feed games pass the same gates, pair against our recordings by duration as well as map, and rate on the first run that sees them. A recording that arrives later moves its F9 game to `overlaps[]`.

Every consumer reads the merged `data/external/f9_ledger.json`. Decision memo (frozen parameters, sign-offs, the 2026-11-28 continuous-feed amendment): `critique/decisions/f9-external-duels.md`.

**The ledger is not telemetry.** It never becomes a `<match_id>.json`, a manifest entry or a `match_contributions` row, and never enters `VTAggregate`, `map_stats.match_count` or `faction_stats`. The match list shows rated F9 games we never recorded from `data/processed/f9_games.json`, and `matches.json` stays recordings-only. `map_stats.play_count` adds the ledger's per-map games for display only. Two consumers sit next to ratings: the VSR-C external-duel walk (`DEVELOPER_GUIDE.md` §13.12, "Community duels") and the adjudication jogger. `scripts/elo.py` and `js/all-matches-aggregator.js` must not read it (gate `_investigation/check_f9_ledger.py`). VSR-T is provably untouched: `elo_history.json`, which has no timestamp, hashes byte-identical across the import.

### Inputs (committed, human-editable)

- `data/external/f9_name_map.json`: `{schema_version, map: {<norm F9 name>: <steam64 str>}, exclude_names: [<norm name>]}`. Names go through `norm()` (lowercase alphanumeric only), and every Steam64 must exist in `data/steamid_to_name.txt`. `exclude_names` drops a duel when any participant matches. The operator declined to resolve Lone, Mr.Scout, Croatian Knight, General BlackDragon, Systeme, RollyPolly, Jabbapop and Devastator. Matching is exact, never substring. An ambiguous name stays unresolved and keys the ladder as `name:<name>`, which merges once an alias lands because VSR-C recomputes from scratch.
- `data/external/f9_map_aliases.json`: `{schema_version, map: {<norm F9 title>: <registry key>}}`. Joins proven by a 1.00 roster-identity collision with a recorded match: `quarry` → `vsrquarry2`, `aliendunes` → `st_dunes`, `mortswasteland` → `vsrmortwasteland`, `xmasgiza` → `stgizavsrxmas`. Targets must exist in `data/map-registry.json`. An unmapped title gets `map_key: null` and no map-page chip.

### Eligibility funnel

The gates run in order, and their counters partition `rows_total`:

1. Both rosters present (`x_no_rosters`).
2. Commanders parse as `A vs B` (`x_bad_cmdr_parse`). Names are de-duplicated per side, and a commander in their own thug list is dropped from it.
3. Even teams with 2-4 thugs a side, so 3v3 / 4v4 / 5v5 (`x_uneven`, `x_size`).
4. No participant is also a straggler (`x_straggler`).
5. Feed only: no late joiners (`x_late_joiner`).
6. The winner is a commander (`x_winner`).
7. A duration of any length (`x_nodur`). `MIN_DURATION_SEC` is 0, so `x_short` never fires.
8. Exact duplicates dropped (`x_exact_dup`).
9. Overlap pairing, ours supersedes (`g7_overlap`). A paired row always becomes an `overlaps[]` entry, excluded names or not.
10. Excluded names (`x_excluded_name`).

Pairing takes our matches within ±1 day (F9 dates are US-local, our ids UTC) with the same commander pair by Steam64 set (keyname set as fallback), then pairs greedily one to one at participant-name Jaccard ≥ 0.4. Sheet rows also need a matching map: equal title stems, or the alias-resolved registry key equal to our map-file stem. Feed games accept the same map or a duration within 30 s at Jaccard ≥ 0.6, closest duration first.

### `data/external/f9_ledger.json` (merged, schema 2)

`{schema_version: 2, provenance: {<the sheet's provenance>, feed: {url, page, section: "vsr", sha256, game_count}}, funnel: {<sheet counters>}, duels: [...], overlaps: [...], excluded: {by_name}, feed_funnel: {...}, feed_excluded: {by_name}, held: [...]}`

Written every run with no wall-clock stamps. With no feed games, `duels` / `overlaps` / `funnel` / `excluded` equal `f9_sheet_ledger.json` exactly (the freeze gate). Feed entries carry `source: "feed"` and `key` (the feed's `<date key>/<map key>`). Sheet entries carry no `source`. `held[]` lists feed games whose commander has no Steam64 (`reason: "unresolved_commander"`, `unresolved: [names]`), unrated until an alias lands in `f9_name_map.json`. `feed_funnel` partitions the feed-era games with the sheet's buckets plus `x_late_joiner`, `x_sheet_duplicate` (a spreadsheet game under a new key) and `held`.

| Field | Meaning |
|---|---|
| `duels[].row` | Stable id: the spreadsheet row (2-1310) or a feed row (1311 and up, from `f9_row_ids.json`). The `f9:<row>` ladder sentinel and the `matches/?match=f9-<row>` link derive from it. |
| `duels[].date` | `YYYY-MM-DD`. The ledger has no timestamps. |
| `duels[].map_title` / `map_key` | F9's title verbatim and the resolved registry key (`null` when unknown). |
| `duels[].size` / `duration_sec` | `"3v3" \| "4v4" \| "5v5"`, and seconds (always present, any length). |
| `duels[].commanders.{1,2}` | `{name (F9 spelling), steam64 (str \| null)}`. |
| `duels[].thugs.{1,2}[]` | Same shape. Even lengths guaranteed. |
| `duels[].winner_side` | `1 \| 2`, always set. |
| `duels[].factions.{1,2}` | `"ISDF" \| "Hadean" \| "Scion" \| null`, normalized from spellings like `I.S.D.F`. |
| `overlaps[]` | `{f9_row, match_id, jaccard, f9_winner_name, our_team (1\|2\|null), our_decided_by_at_import}`: dual-recorded games, kept out of the duel feed. They supply the adjudication jogger hint, and `--adjudicate-f9` widens candidacy to these ids even in the v1/v2 proto era. Display-only: the operator stays the final authority, and host-cancelled matches keep Cancelled. Feed overlaps add `duration_gap_sec` (F9 time minus our `duration_sec`), `source: "feed"` and `key`. |

**Batch adjudication (2026-09-17).** The one-shot `scripts/apply_f9_adjudications.py` applied the 50 unclear hints that passed a pre-registered six-gate rule (Jaccard 1.0, duration gap ≤ 120 s, two-sided pairing uniqueness) under a rule-level operator ratification. Their entries in `data/match_outcome_adjudications.json` carry `note: "auto-applied from F9bomber ledger row <N> (…)"` as the undo handle. The 6 hints that failed stay unclear permanently. Same-id dual recordings rate one VSR-C duel (`matches_skipped_duplicate_recording`). Details: the memo's batch-adjudication addendum.

### Live-feed files

- `data/external/f9_feed.json`: `{schema_version, source: {url, page, section: "vsr"}, sha256, game_count, games: [...]}`, the normalized `vsr` games in feed order (`key, date, map, commanders, factions, winner, winning_faction, time, team_one, team_two, team_one_straggler, team_two_straggler, late_joiners, cameras, comment`). Rewritten only when those games' sha changes. A failed fetch keeps it. A fetch with no `vsr` games, or one dropping more than 10 feed-era games or 2% of all games, is refused.
- `data/external/f9_row_ids.json`: `{schema_version, sheet_last_row: 1310, rows: {<key>: <row>}}`, sticky like `player_slugs.json`. Seeded once by matching the 1,309 spreadsheet rows to feed keys on content. New games get 1311 and up, and a renamed key keeps its row when date, map, commanders and duration match.
- `data/external/f9_sheet_audit.json`: frozen, written once by `import_f9_ledger.py --audit`. One row per spreadsheet row with its fate (`rated`, `matched` + `match_id`, or `excluded` + `reason`), the funnel, and the 50 outcomes applied on 2026-09-17. Not on the CI output list.
- `data/external/f9_pull_log.json`: `{schema_version, pulls: [...]}`, append-only. A run that changed something adds `{id, at, kind: "pull", sha256, first, added, removed, edited, rated, unrated, matched, held, released}`. A refused fetch adds `{kind: "refused", reason, sha256}` once per sha.
- `data/processed/f9_audit.json`: rebuilt every run for `/f9/`. Feed counts, the feed funnel, each feed-era game's fate, ignored F9 edits to spreadsheet rows, F9 winners that disagree with our decided matches, and how many sheet duels VSR-C rates now. No timestamps.
- `data/processed/f9_games.json`: `{schema_version, source: {name, url, page}, games: [...], matched: {<row>: <match_id>}}`. `games[]` is every F9 duel VSR-C rated, by date: `{id: "f9-<row>", row, date, map_title, map_key, size, duration_sec, commanders: {1,2: {name, steam64, faction}}, thugs, winner_side, source}` with `source` `"sheet"` or `"feed"`. `matched` forwards a superseded `?match=f9-<row>` link to its recording. Read by the match list and the F9 game view (`js/app.js`, `js/community-match.js`).
- `data/processed/f9_latest.json`: `{schema_version, source, games: [...]}`, the newest four games, newest first. The home page's Latest matches card (`js/landing.js`) reads it while its F9 toggle is on.
- `matches.json` `f9_row`: on recordings F9 also logged (rating overlaps plus a display-only pairing pass over rows that failed the gates). Drives the picker's "F9" tag and the banner's "F9 Match Log" link to [F9bomber's log](https://bz2stats.us/pages/vsr.html). Display only.

### `data/external/f9_community.json` (display-only rollups)

Rebuilt every run from the merged duels. `generated_at` is null and `sources` carries the sheet and feed shas.

`{schema_version: 1, provider: {name, url}, generated_at, duel_count, date_range, play_dates: ["YYYY-MM-DD", ...], thug_records: [{steam64|null, name, team_wins, team_losses, games}], commander_records: [{…, wins, losses, games}], faction_stats: {i/e/f: {picks, wins}}, maps: [{map_key|null, title, games}]}`

`play_dates` is one sorted calendar day per rated duel (the sheet's `Time` column is match length, not a clock time). Overlap rows are already absent. Every consumer is 404-safe and credits F9bomber with a link to `https://f9bomber.com`:

- the player page's Overview community-record strip (`js/player.js`), whose copy says **team outcomes, not a skill rating**. Never a VSR-T input.
- the Meta page's **F9 stats** pill (card "F9bomber's stats", `renderF9Card()` in `js/meta.js`), kept apart from recorded `faction_stats`. `play_dates` also feed the Meta weekday, month and weekly charts, not the hour chart.
- the per-map Matches figure (`js/maps.js`): `play_count` adds these games to recorded `match_count`, and the stat's tooltip carries the split and the credit.

### VSR-C fields for external duels

`elo_commander_current.json` carries `k_external_scale`, `external_duels_rated`, `external_skipped_overlap_runtime`, `external_provider {name, url} | null` and per-rating `duels_external`. `elo_commander_history.json` duels carry `source: "f9" | "telemetry"`, and externals add `external_row` and `map`. Headline W-L-D and `matches_commanded_rated` include external duels, so rating and record tell the same story. The top-level `rated_match_count` stays telemetry-only. Mechanics: `DEVELOPER_GUIDE.md` §13.12 v3.

History: VSR-C schema 3 added these fields.

### VSR-C ladder eligibility

Display-only. Ratings, K and duel history are unchanged. `leaderboard_eligible` (a ranked `#`) needs `duels_with_telemetry >= leaderboard_min_v4` (8) **or** `duels_non_v4 >= leaderboard_min_non_v4` (25), and the commander must be globally active and command-recent. `duels_non_v4` = `matches_commanded_rated − duels_with_telemetry` (F9 ledger plus the pre-v4 corpus). Everyone else is Unranked (visible, no `#`). Memo: `critique/decisions/vtsr-c-ladder-eligibility.md`.

| Field | Type | Description |
|---|---|---|
| `leaderboard_min_v4` | int | Proto-v4 telemetry-duel bar. The UI reads it, so do not hard-code it. |
| `leaderboard_min_non_v4` | int | Older-game bar (F9 plus pre-v4 corpus). |
| `ratings[].duels_non_v4` | int | Rated duels that are not v4 telemetry. Partition of `matches_commanded_rated`. |
| `ratings[].leaderboard_eligible` | bool | May hold a ranked `#`. Does not change the rating. |

History: VSR-C schema 4 added the duel bars and schema 5 the activity conditions. `vtsr_c` stays comparable across both.

### Inactivity clocks

Display-only. Ratings and history are unchanged (`elo_history.json` byte-identical, commander `duels[]` unchanged). Helper: `scripts/inactivity.py`. Memo: `critique/decisions/vtsr-inactivity-threshold.md`. An appearance is a corpus `leaderboard[]` row or a rated F9 `duels[]` entry (commanders and thugs). A player the lookup misses is `inactive` with command `stale` (empty `last_seen_date`). One seen only as a thug is `command_status: "active"`. `elo_current.json` and `elo_commander_current.json` both carry the global fields.

| Field | Type | Description |
|---|---|---|
| `inactivity_window_days` | int | Shared 90-day any-appearance window back from `corpus_latest_date`. |
| `comeback_games_required` | int | 3 games (global), or 3 command games (VSR-C stale comeback). |
| `corpus_latest_date` | ISO date | Newest corpus match. The clocks never use wall-clock time. |
| `command_stale_window_days` | int | VSR-C only. 90-day commander grace while the player still thugs. |
| `ratings[].inactive_status` | `"active"` \| `"inactive"` \| `"returning"` | Global clock. |
| `ratings[].command_status` | `"active"` \| `"stale"` \| `"returning"` | VSR-C only. |

History: VSR-C schema 5. VSR-T had no schema bump.

### History

- 2026-11-28 (ledger schema 2): continuous feed via `scripts/f9_feed.py`. The September import was frozen as `f9_sheet_ledger.json`, and `f9_ledger.json` became the merged result.
- 2026-11-08: the 240 s duration floor was dropped, so `x_short` reads 0.
- 2026-09-13 (ledger schema 1): one-time spreadsheet import by `scripts/import_f9_ledger.py`.

---

## 16. Match Video Links (YouTube VOD Sync)

`data/external/match_videos.json` maps dashboard **match seconds** onto YouTube **video seconds**, so any timestamped surface can link `https://www.youtube.com/watch?v=<id>&t=<sec>s`. Videos arrive days or weeks after a match and come from several channels, so an operator maps each one with a tool. Nothing is discovered automatically.

- **No pipeline interaction.** No `PIPELINE_VERSION` / `match.schema_version` / `ELO_SCHEMA_VERSION` bump. The mapping lives in its own committed file, never in per-match JSON.
- **The operator is the final authority.** `scripts/map_match_video.py` proposes, and a human checks the spot-check links and signs off (`verified: true`).
- **Display-only**, picker-unaware and 404-safe everywhere. Rating-inert by construction.
- **Forbidden consumers:** `scripts/process_stats.py`, `scripts/elo.py`, `scripts/elo_commander.py`, `js/all-matches-aggregator.js` (gate `_investigation/check_match_videos.py`).
- **Credit every channel** wherever a link renders.

### Time-base contract

- Ticks run at `match.tick_rate` Hz (never hard-coded). `match_sec = (tick − match.tick_range[0]) / match.tick_rate` is the displayed match clock (kill feed, `fmtMatchClock`, `positioning.trail.t`).
- A mapping is ordered rate-1.0 segments `{video_sec, match_sec, duration_sec}`. For `T` inside `[match_sec, match_sec + duration_sec)`: `video_t = video_sec + (T − match_sec)`, linked as `&t=${Math.floor(video_t)}s` (YouTube takes integer seconds). An uncut video is one segment.
- HUD Mission Time may differ from the tick base by `MISSION_CLOCK_SKEW_SEC` (in `scripts/map_match_video.py`, currently **0.0**, measured on the Egypt × `2sLbGfx3rXQ` reference pair). Anchors convert as `anchor_match_sec = ocr_mission_sec − MISSION_CLOCK_SKEW_SEC`, and stored segments already include it.
- The mission clock parses as `(\d{1,3})[:.](\d{2})`: matches past 99 minutes exist, and OCR often reads the colon as a period.

### `data/external/match_videos.json`

`{schema_version: 1, matches: {<match_id>: [entry, ...]}}`, an array per match so several POVs and channels coexist. `scripts/map_match_video.py` writes it (atomic temp-file rename, `sort_keys=True`), and it is safe to hand-edit. The operator inbox `data/external/match_video_queue.json` (`schema_version: 1`, match id → channel key → URL or `{url, offset?, anchor?, force_identity?, notes?}`) feeds `scripts/process_match_videos.py`, which syncs new pairs into the store. The frontend reads only `match_videos.json`.

| Field | Meaning |
|---|---|
| `video_id` / `url` | YouTube id, embedded in `url`. Unique within a match's array. |
| `title` | yt-dlp title. |
| `channel.{name,url}` | yt-dlp `channel` + `channel_url` (CLI-overridable). `name` is never empty. |
| `pov_steam64` | Whose cockpit this is (`--pov` resolved against the roster), `null` when unknown. |
| `uploaded_at` | `YYYY-MM-DD` from yt-dlp `upload_date`. |
| `video_duration_sec` | yt-dlp duration. |
| `mapping_kind` | `"uncut"` (single OCR-fit segment) \| `"edited"` (several segments) \| `"manual"` (operator `--anchor` / `--offset`). |
| `segments[]` | `{video_sec, match_sec, duration_sec}` sorted by `match_sec`. No overlap in match or video space, `duration_sec > 0`, `0 ≤ match_sec`, and `match_sec + duration_sec ≤` manifest `duration_sec + 30` (`ENDSCREEN_SLACK_SEC`). The union of segment match ranges is the video's **coverage**. |
| `anchors[]` | Audit trail of the (video_sec, mission_time, match_sec, offset_sec) readings behind the segments. |
| `identity_check` | Roster-name OCR (or visual) evidence. A hard gate at map time. `--force-identity` overrides it and logs a note. |
| `kill_check` | Advisory HUD vs pipeline kill-count comparison (`status`: `ok` / `warn` / `missing`). Never blocks a write: the in-game scoreboard can count kills the pipeline drops, such as pilot victims. |
| `verified` / `verified_at` | The operator clicked the QA `&t=` links and signed off. The frontend prefers verified entries. |
| `tool_version` | Writer version (currently `1`). |
| `notes` | Free text (force-identity, visual calibration). |

**Gaps and coverage.** `js/video-links.js` `linkForMatchSec(matchId, sec)` walks the videos (verified first, then coverage, then `uploaded_at`) and returns the first covering segment. When `sec` falls in a trimmed gap of a covering video, it snaps forward to the next segment start within `GAP_SNAP_MAX_SEC = 90` and marks `approx: true` (tooltip: "moment trimmed in VOD — nearest kept footage"). Otherwise it returns `null`.

**Reference pair:** match `2026-09-13T02-32-33` (Egypt, 1503 s, tick_rate 20) × F9bomber `2sLbGfx3rXQ` (1577 s, uploaded 2026-09-14). Visual Mission Time tracks video time 1:1 from `0:05@5` through `18:48@1128`, so `MISSION_CLOCK_SKEW_SEC = 0.0`. POV Steam64 `76561198026325621` (F9bomber).

### Operator tool

Standalone, not pipeline-invoked. Operator-only dependencies: `yt-dlp`, `opencv-python`, `easyocr`, `numpy`, and an `ffmpeg` binary on PATH (`imageio-ffmpeg` is an accepted bundled fallback). Typical:

```
python scripts/process_match_videos.py
python scripts/map_match_video.py --match 2026-09-13T02-32-33 --video https://www.youtube.com/watch?v=2sLbGfx3rXQ --pov F9bomber
python scripts/map_match_video.py --match … --video … --offset 0 --force-identity --yes
python scripts/map_match_video.py --self-test
```

`--dry-run` prints the would-be JSON. `--yes` signs off without a TTY. `--debug-frames` dumps annotated frames to the gitignored `_investigation/output/video_sync/<match>/<video_id>/`.

### Frontend

`js/video-links.js` exposes `window.VTVideoLinks` (`ensureLoaded` / `videosFor` / `linkForMatchSec` / `linkForTick`) and the 404-safe sentinel `window.__vtMatchVideos`. Surfaces: match-banner Watch VOD (a dropdown for several videos), kill-feed and snipe-feed row icons, the Storyline key-moments rail, Build Order Log hover icons, the 3D replay HUD Watch button, the picker **Has VOD** facet (`hasVod` on `pickerState`, URL `?vod=`, no storage-key bump), and the player-page match-log VOD column. CSS: `.vt-video-link` / `.vt-video-chip` in `css/vtstats-theme.css`.

### `data/external/youtube.json`

Gallery catalog written by `scripts/process_youtube.py` from `data/external/youtube_inbox.txt`. `schema_version: 1`. Display-only: not telemetry, not in per-match JSON or contributions, not a rating input (gate `scripts/check_youtube_catalog.py`). The `/youtube/` page reads this file and calls YouTube only for hotlinked thumbnails. A match link is `videos[].match.id`, present only when that `video_id` is already in `match_videos.json`.

| Field | Description |
|---|---|
| `videos[]` | Newest upload date first, then recording date. |
| `video_id` / `url` | YouTube id and watch URL. |
| `channel.{name,url,handle}` | Name and URL from yt-dlp. `handle` is the inbox channel (`@F9bomber`). |
| `title` / `description` | yt-dlp. Description is capped for search. |
| `upload_date` | `YYYY-MM-DD` from yt-dlp. Never used as the day the game was played. |
| `duration_sec` | yt-dlp duration, or null. |
| `recording_date` | Play date from that channel's extractor, else the inbox hint. |
| `commanders[]` | `{name, steam64, slug, faction, winner?}`. Faction is ISDF, Hadean, Scion or null. A linked match replaces the hint with `team_factions`. `winner` is true only for the commander on `match.winner.team` when that team is 1 or 2. |
| `map.{raw,title,slug}` | `slug` is a map-registry key when the title resolves. |
| `match.id` | Present only after the HUD check wrote this video into `match_videos.json`. |
| `inbox_hint` | The CSV fields that last built the row, so a rerun can see a changed hint. |

---

## 17. Weapons Lab shooting range (display-only)

Two asset indexes for the Weapons Lab Shooting range (the page's default tab, `?tab=range`). Standalone scripts build them. They are not telemetry and not in the pipeline cache key. The Game Explorer (`js/explorer/combat.js`) also reads the textures and geometry in `data/fx/index.json`.

### `data/fx/index.json`

Built by `python scripts/build_fx_assets.py` (`--force` rewrites existing outputs). `schema_version: 1`. Paths in `file` are relative to `data/`.

| Field | Description |
|---|---|
| `weapons` | Weapon stems the extract walked: the VSR scope (about 123) plus every other named weapon the VSR armories do not sell. The walk also follows each weapon's separate ODFs (mines, payloads, leader rounds, charge ordnances, popper stages, non-inlined `xpl*` explosions) and `file.section` render references, matching `profileAssets` in `js/fx/weapon-profile.js`. |
| `textures` | stem → `{file, source, credit}`. `file` is `fx/textures/<stem>.png`, longest side ≤ 256. `credit` is the Workshop pack id, or `null` for base-game art. |
| `geometry` | stem → `{file, kind}`. `kind: "model"` points at an existing `models/geometry/<stem>.glb`. `kind: "fx"` is a mesh written to `fx/geometry/<stem>.glb` and also carries `source` and `credit`. |
| `sounds` | stem → `{file, vendored}` under `audio/`. `vendored: true` means the clip was already in `data/audio/` and was not rewritten. A copied clip adds `source`. |
| `credits` | Workshop packs that supplied art (`id`, `name`, `url`). The Shooting range credits every one, the Forgotten Enemies: Remastered packs among them. |
| `missing` | `{textures, geometry, sounds}`: stems referenced but not found. `missing.geometry` is unbaked meshes. Missing textures and sounds all belong to non-VSR weapons. |

### Cockpits (`data/models/cockpits/` + `data/models/index.json`)

`python scripts/object-render/convert_msh.py --cockpits` bakes each model's ODF `cockpitName` mesh and adds `models[].cockpit` to the models index (present from index `schema_version` 19). Models with no cockpit mesh omit it.

| Field | Description |
|---|---|
| `stem` | Cockpit mesh stem (`ivtank_cockpit`). |
| `file` | `<stem>.glb`, relative to `data/models/cockpits/`. |
| `center` | Bbox center in the GLB, meters, informational. The mesh origin is the pilot's eye, so the range parents it to the camera without subtracting this. `ivtank_cockpit` measures about `[0, 0.03, -1.14]` because the frame extends forward of the eye. |
| `scale` | ODF `cockpitScale`, else 1. |
| `bankClips` | `forward` / `neutral` / `reverse` when the ODF declares them (`animNameCockpit*`). The baked meshes rarely carry those clips, and the range does not play them. |

`data/models/cockpits/index.json` holds the same entries under `models`, keyed by model geometry stem, which is what the range fetches.

---

## 18. VSR-1v1 Outputs

[scripts/elo_1v1.py](../scripts/elo_1v1.py) writes `elo_1v1_current.json` and `elo_1v1_history.json` after VSR-C on every `process_stats.py` run. It is a separate plain-Elo ladder over recorded 1v1s: exactly one non-campod leaderboard row per side, any length, and a recorded team winner. It reads nothing from `elo_history.json` or `data/external/`, and VSR-T, VSR-C, the aggregator and the Balonce Meter never read it (gate `_investigation/check_1v1_separation.py`). Corpus-wide and picker-unaware, not in the cache key. Algorithm: [DEVELOPER_GUIDE.md §13.15](../DEVELOPER_GUIDE.md). Memo: `critique/decisions/vtsr-1v1-ladder.md`.

Consumers, all 404-safe: the ELO page `1v1` pill, the player page, the per-match Elo tab's `#section-match-elo-1v1` and the For you tab (`js/match-you.js`). The site hides VSR-1v1 and VSR-2v2 while `SMALL_FORMAT_RATINGS_VISIBLE` in `js/vtsr-display.js` is false, so no page fetches them. The pipeline still writes all four files.

Both files share a header:

| Field | Description |
|---|---|
| `schema_version` | `ELO_1V1_SCHEMA_VERSION` (2). |
| `computed_at` | UTC stamp of the run. |
| `source` | Always `"recorded"`. |
| `anchor` / `k_base` / `k_floor` / `provisional_prior` / `provisional_threshold` / `logistic_scale` | Elo constants (1500 / 40 / 20 / 5 / 5 / 400). Each game uses one K, the mean of both players' scheduled values (40 falling to 20 over their first 5 games), so every game is zero-sum. |
| `min_duration_sec` | Length gate. 0, so off. |
| `leaderboard_min_games` | Display-only: rated 1v1s needed for a ranked `#` (5). |
| `inactivity_window_days` / `comeback_games_required` / `corpus_latest_date` | Shared global activity clock (90 / 3), recorded corpus only. |
| `one_v_one_matches_seen` | Matches with exactly one non-campod player per side. |
| `duels_rated` | Games rated. |
| `skipped_void` / `skipped_short` / `skipped_cancelled` / `skipped_draw` / `skipped_undetermined` / `skipped_duplicate_recording` | Why the other 1v1s were not rated. They partition `one_v_one_matches_seen − duels_rated`. `skipped_undetermined` also counts a game whose two sides resolve to the same player. |

`elo_1v1_current.json` adds `ratings[]`, sorted by `rating` descending:

| Field | Description |
|---|---|
| `name` / `steam64` | Identity, keyed by Steam64 (alias-pinned names). |
| `rating` | Current 1v1 rating. |
| `games` / `wins` / `losses` / `draws` / `win_pct` | Rated 1v1 record. `draws` is always 0 because draws are not rated. |
| `peak` / `peak_at` / `peak_date` | Highest rating, the match id where it was set, and that match's date. |
| `last_match_id` / `last_1v1_date` / `last_delta` | Most recent rated 1v1 (date as `YYYY-MM-DD`) and its change. |
| `win_history` | Last 10 rating changes (sparkline). |
| `provisional` | Fewer than 5 rated 1v1s. |
| `leaderboard_eligible` | Display-only: `games >= 5` and globally active. |
| `inactive_status` / `days_since_last_match` / `last_seen_date` / `comeback_games_remaining` | Activity clock fields from `scripts/inactivity.py`. |

`elo_1v1_history.json` adds `duels[]` in chronological order:

| Field | Description |
|---|---|
| `match_id` / `date` | The recorded match. |
| `map` / `map_file` | Registry-resolved title and raw `.bzn`. |
| `duration_sec` | Match length. |
| `factions` | `{"1": name, "2": name}` from `match.team_factions`. Display only, no faction term. |
| `decided_by` / `adjudicated` / `outcome` | Winner provenance. `outcome` is `team1` or `team2`. |
| `players` | `{"1": {...}, "2": {...}}`, each `{steam64, name, before, after, delta, expected, k, score}`. The two `expected` values sum to 1, both sides carry the same `k`, and the two `delta` values sum to 0. |

History: v2 (`ELO_1V1_SCHEMA_VERSION` 2) stopped rating draws, which had scored 0.5 each. No draw had been rated, so no rating moved, and only schema-1 files carry `outcome: "draw"`. On 2026-11-08 the 240 s minimum length was removed with no schema bump.

---

## 19. VSR-2v2 Outputs and `match_format`

[scripts/elo_2v2.py](../scripts/elo_2v2.py) writes `elo_2v2_current.json` and `elo_2v2_history.json` after VSR-1v1 on every `process_stats.py` run. It walks three separate ladders over recorded strict 2v2s (two commanders, each with one thug, all four active):

- **VSR-2v2C** (`commander`): the commanders, rated on win/loss.
- **VSR-2v2T win/loss** (`thug_wl`): the thugs, rated on win/loss in the same walk as 2v2C.
- **VSR-2v2T performance** (`thug_perf`): thug against thug, scored on each thug's share of the two thugs' `personal.enemy_dealt`.

All three use recorded games only. The module reads neither `elo_history.json` nor `data/external/`, and VSR-T, VSR-C, VSR-1v1, the aggregator and the Players hub Trends pane (`js/players-tab.js`) never read these files. Consumers (hidden with VSR-1v1, §18): the ELO page `2v2c` / `2v2t` pills, the player page's `#vt-player-2v2`, `#section-match-elo-2v2`, the Outcome card's 2v2 branch (`js/balonce-meter.js`) and Tools Balonce 2v2 mode. Corpus-wide and picker-unaware, not in the cache key. Algorithm: [DEVELOPER_GUIDE.md §13.16](../DEVELOPER_GUIDE.md). Memo: `critique/decisions/vtsr-2v2-ladders.md`.

### 19.1 `match_format` (manifest + contributions)

`scripts/match_format.py::classify_format()` stamps every `matches.json` entry and every `match_contributions.json` entry. It counts non-campod leaderboard rows per side (slots 1-5 / 6-10).

| Value | Meaning |
|---|---|
| `1v1` | One player per side (VSR-1v1). |
| `2v2` | Two per side, one commander (`is_commander`) and one thug on each, all four active: no `is_low_activity` row and no `is_zero_damage` thug (VSR-2v2). |
| `team` | At least 3 per side and at least 6 total (VSR-T, VSR-C). |
| `other` | Every other shape (2v1, 3v1, 3v2, 4v2, 1v0, an inactive 2v2). Rated by no ladder. |

Display and filtering only, never a rating input: the match picker's Format facet and the Players hub format filter (both `?fmt=`), `career_stats[].format_counts`, and the Trends pane, which counts a game only when it is `team`. A missing stamp reads as `other`. Each ladder still applies its own void and outcome gates. Every ladder needs a recorded team winner, and match length is not a gate. The main ladder's side-size rule is `elo_current.json` `min_per_side` (3) / `matches_excluded_short_side` (exclusion reason `short_side`).

### 19.2 Shared header

Both files carry this header:

| Field | Description |
|---|---|
| `schema_version` | `ELO_2V2_SCHEMA_VERSION` (4). Ratings from different versions are not comparable. |
| `computed_at` | UTC stamp of the run. |
| `anchor` / `k_base` / `k_floor` / `provisional_prior` / `provisional_threshold` / `logistic_scale` | Elo constants (1500 / 40 / 20 / 5 / 5 / 400), shared by all three ladders. Each role uses one K per game, the mean of both players' scheduled values (40 falling to 20 over their first 5 games in that ladder). |
| `lambda` | Thug-gap weight in the win/loss walk (1.0). |
| `min_duration_sec` | Length gate. 0, so off. |
| `leaderboard_min_games` | Display-only: games in that ladder needed for a ranked `#` (5). |
| `inactivity_window_days` / `comeback_games_required` / `corpus_latest_date` | Shared global activity clock (90 / 3), recorded corpus only. |
| `two_v_two_shape_seen` | Recorded matches with the 2v2 shape (two non-campod rows per side, one commander and one thug each), counted before the activity check. An inactive 2v2 counts here and in `skipped_inactive_player`, though its `match_format` is `other`. |
| `games_rated` | Games in `games[]`. Each has a recorded winner, so the win/loss walk rates every one. The performance duel rates it unless both thugs dealt 0. |
| `wl_games_rated` | Win/loss walk games (equal to `games_rated`). |
| `perf_games_rated` | Performance duels rated. |
| `skipped_void` / `skipped_inactive_player` / `skipped_short` / `skipped_cancelled` / `skipped_draw` / `skipped_undetermined` / `skipped_duplicate_recording` / `skipped_identity_collision` | Why a 2v2-shaped match was not rated, checked in that order. Draws and games with no recorded winner rate on none of the three ladders. `identity_collision` means the four seats did not resolve to four distinct players. |
| `perf_skipped_no_damage` | Rated games where both thugs dealt 0, so no performance duel. |

### 19.3 `elo_2v2_current.json`: `ladders`

`ladders.commander`, `ladders.thug_wl` and `ladders.thug_perf` each hold `{games_rated, ratings[]}`, with `ratings[]` sorted by `rating` descending:

| Field | Description |
|---|---|
| `name` / `steam64` | Identity, keyed by Steam64 (alias-pinned names). |
| `rating` | Current rating in that ladder. |
| `games` | Games rated in that ladder. |
| `wins` / `losses` / `draws` / `win_pct` | The player's team record in that ladder's games. `win_pct` is `null` with no decided games, and `draws` is always 0. On `thug_perf` the record is context only and does not drive the rating. |
| `peak` / `peak_at` / `peak_date` | Highest rating, the game id where it was set, and its date. |
| `last_game_id` / `last_2v2_date` / `last_delta` | Most recent game in that ladder (date as `YYYY-MM-DD`) and its change. |
| `win_history` | Last 10 rating changes (sparkline). |
| `provisional` | Fewer than 5 games in that ladder. |
| `leaderboard_eligible` | Display-only: `games >= 5` and globally active. |
| `inactive_status` / `days_since_last_match` / `last_seen_date` / `comeback_games_remaining` | Activity clock fields from `scripts/inactivity.py`. |
| `beat_expected` / `mean_score` | `thug_perf` only: duels where the damage share beat the expected score, and the mean share. |

### 19.4 `elo_2v2_history.json`: `games[]`

Chronological (by day, then start time, then match id).

| Field | Description |
|---|---|
| `game_id` / `match_id` | The match id (both fields carry it). |
| `source` | Always `"recorded"`. |
| `date` | ISO timestamp of the match. |
| `decided_by` / `outcome` / `adjudicated` | Winner provenance. `outcome` is `team1` or `team2`. |
| `wl` | Win/loss walk: `{expected {"1","2"}, score {"1","2"}, k_commander, k_thug, lambda}`. Present on every game. |
| `perf` | Performance duel: `{expected {"1","2"}, score {"1","2"}, k}`, where `score` is each thug's `enemy_dealt` share. `null` when both thugs dealt 0. |
| `map` / `map_file` / `duration_sec` / `factions` | Display context (no faction term). |
| `sides` | `{"1": {commander, thug}, "2": {...}}`. Each `commander` is `{steam64, name, wl {before, after, delta}, enemy_dealt, combat_share}`. Each `thug` is `{steam64, name, wl {...}, enemy_dealt, perf {before, after, delta}}`, and `perf` is absent when the game had no performance duel. `combat_share` is the commander's share of the side's enemy damage, recorded but not scored, and `null` when the side dealt none. Within each role the two sides' deltas sum to 0. |

### History

- v4 (`ELO_2V2_SCHEMA_VERSION` 4, 2026-11-08): a game rates only with a recorded team winner. Draws no longer score 0.5, the performance duel skips undecided games, and `skipped_undetermined` replaced `wl_skipped_undetermined`. Pre-v4 performance peaks are not comparable, and older files carry `outcome` `draw` or `null`.
- 2026-11-08 (no schema bump): the 240 s minimum length was removed.
- v3 (`ELO_2V2_SCHEMA_VERSION` 3): the performance duel reads `enemy_dealt` with laid-mine damage (`match.schema_version` 35). Pre-v3 peaks are not comparable where that game was the peak (max |Δ| 0.05).
- v2 (`ELO_2V2_SCHEMA_VERSION` 2, 2026-10-27): F9bomber's 2v2 rows were removed by operator decision (memo amendment), along with their per-row and header F9 fields. Ratings are not comparable with schema 1.

---

## 20. Joint Model Outputs and the test ledger

[scripts/elo_joint.py](../scripts/elo_joint.py) `compute_joint()` writes `elo_joint_current.json` and `elo_joint_history.json` in its own soft-fail block after VSR-2v2 (needs numpy, skipped with a warning without it). The joint commanding-and-fighting model is forensic: it fits every rated team game and every [F9bomber](https://f9bomber.com) ledger duel, feeds no published rating, and is on test against today's win formula under [critique/decisions/joint-skill-model.md](../critique/decisions/joint-skill-model.md). Full derivation: [DEVELOPER_GUIDE.md §13.17](../DEVELOPER_GUIDE.md).

Corpus-wide and picker-unaware, not in the pipeline cache key (both filenames are in the `load_cache_index()` skip set). `js/balonce-meter.js` reads both, 404-safe, for the `New model (in testing)` preview line, whose "What is this?" link opens the ELO page's Upcoming tab (`js/elo-upcoming.js`). That tab reads only `validation_summary.json` (`latest_detail.joint_model`, §11), never these two files, and shows no per-player skill. Forbidden consumers (gate `_investigation/check_joint_separation.py`): `scripts/elo.py`, `scripts/elo_commander.py`, `scripts/elo_1v1.py`, `scripts/elo_2v2.py`, `js/all-matches-aggregator.js`.

Each player has a commanding skill `C` and a fighting skill `F` per calendar quarter, in logit units rather than rating points. The quarters are the fit's time step, not seasons. The season ratings in §21 use calendar halves, and each half is exactly two quarters (`block_months` 3, `origin_year` 2025). `P(team 1 wins) = logistic(C1 − C2 + mean F of team 1's fighters − mean F of team 2's fighters)`, where a side's fighters are its thugs plus its commander.

### 20.1 `elo_joint_current.json`

| Field | Description |
|---|---|
| `schema_version` | `1`. |
| `status` | Always `"forensic"`. |
| `config_hash` | 16-character hash of the frozen settings (`6b38185d5538c351`). Equals the hash in the memo (gate `_investigation/check_joint_config.py`). Changing any setting restarts the test. |
| `config` | The frozen `DEFAULT_CONFIG`: `beta` (damage loading), `tau_c` / `tau_f` (prior spreads), `step_c_year` / `step_f_year` (random-walk steps), `sigma_offset`, `block_months` (3), `origin_year` (2025), `epsilon`, `min_damage_sec`, `length_bands_min`, and the `noise` table. |
| `computed_at` | UTC stamp of the run. |
| `games` / `recorded_games` / `damage_rows` / `parameters` / `blocks` | Size of the fit: all duels, recorded duels, damage rows, fitted parameters, calendar blocks. |
| `current_block` | Label of the newest block (for example `2026Q4`). `ratings[]` are that block's skills. |
| `elo_points_per_unit` | 173.7178 (`400 / ln 10`). A display helper for commanding skill. Fighting skill gets its display scale only if the model is switched in. |
| `commander_offset_mean` | Group mean of the commander damage offset (how much less a commander's damage row reads than a thug's at the same fighting skill). |
| `duels_refit` | Duels refitted this run. 0 when nothing new was played. `process_stats.py --force` discards the previous history and refits every duel. |
| `test` | The switch test's state, stamped from the ledger: `{status, freeze_date, duels, looks_at, next_look}`. `status` is `not_started`, `running`, `passed`, `withdrawn` or `ended` (§20.3). The preview line shows only on `running` and `passed`. |
| `ratings[]` | One row per player, sorted by `f` descending. |
| `ratings[].steam64` / `name` | Identity. `steam64` is `null` for F9 ledger players with no resolved Steam64. |
| `ratings[].f` / `f_sd` | Fighting skill and its uncertainty (from the curvature of the fit). |
| `ratings[].c` / `c_sd` | Commanding skill and its uncertainty. `null` for a player who has never commanded. |
| `ratings[].commander_offset` | This player's commander damage offset. Present only for players with a commander damage row. |
| `ratings[].games` / `games_recorded` / `duels_commanded` / `last_date` | Games as a fighter (all, then recorded only), duels commanded, and the date of the player's newest game in the fit. |

### 20.2 `elo_joint_history.json`

Walk-forward. One row per duel from the first recorded match on. Earlier F9 duels are in the fit and get no row.

| Field | Description |
|---|---|
| `schema_version` / `status` / `config_hash` | As above. |
| `first_row_index` | Index, in the commander history's duel order, of the first row. |
| `duels[].match_id` / `source` / `external_row` / `date` / `block` | Identity. `source` is `telemetry` or `f9`, `external_row` is the F9 sheet row, `date` is `YYYY-MM-DD` and `block` the quarter label. |
| `duels[].outcome` | `team1` or `team2`. |
| `duels[].expected` | The model's win chance for team 1, from the fit on all earlier games. |
| `duels[].damage_rows` | Damage rows this duel contributed. |
| `duels[].teams{"1","2"}.commander` | `{steam64, name, c_before, c_after, f_before, f_after}`. `*_before` is read from the fit on all earlier games, `*_after` from the fit that includes this duel. |
| `duels[].teams{"1","2"}.thugs[]` | `{steam64, name, f_before, f_after}`. |
| `duels[].chain` | Digest of the settings and every input up to and including this duel. A row is reused on the next run only while its digest is unchanged. |
| `duels[].complete` | `true` once `*_after` is filled. |

`expected` equals `logistic` of the row's own `*_before` skills (gate `_investigation/check_joint_parity.mjs`). A refit moves players who did not play by a fraction of a point, so a player's `f_after` on one row and `f_before` on their next row can differ slightly. Read per-match changes as that row's own `after − before`.

### 20.3 `data/joint_test_ledger.json`

Committed and append-only. Written by `scripts/joint_test.py::append_ledger` from the pipeline. A duel is logged once, on the first run that has both its frozen-baseline and live win chances.

| Field | Description |
|---|---|
| `schema_version` | `1`. |
| `freeze_date` | `FREEZE_DATE` in `scripts/joint_test.py`: the memo's sign-off date, `2026-11-26` (UTC). Only recorded duels dated strictly after it are logged. `null` in a ledger written before sign-off. Changing it restarts the test. |
| `config_hash` | The joint settings the entries were logged under. A different hash aborts the append, and the test has to be restarted. |
| `entries[]` | `{match_id, date, outcome, p_joint, p_baseline, p_live, logged_at}`. Team 1's win chance as first computed by the joint model, by the frozen baseline (today's VSR-C formula on the VSR-T rules live at signing, `BASELINE_RULES`, replayed in memory) and by the live formula. Never rewritten. |

`scripts/joint_test.py::score_ledger` applies the memo's rule at 200, 300 and 400 entries. `scripts/validate_elo.py` §24 reports the result as `report.json` `joint_model`, mirrored at `validation_summary.json` `latest_detail.joint_model`: `status`, `duels`, `next_look`, `looks_at`, `pass_se`, `guard_se`, `withdraw_se`, `running`, `looks[]`, plus `memo`, `model` (the fit's size) and `agreement`. `running` is `{n, gain, gain_se, z, gain_over_live, log_loss_joint, log_loss_baseline, log_loss_live, accuracy_joint, accuracy_baseline, accuracy_live, calibration_slope, calibration_slope_se}`; `accuracy_live` is display only, the rule reads log-loss. Each `looks[]` entry has the same figures on the first 200 / 300 / 400 entries, plus `look`, `over_confident`, `ahead_of_live`, `passed` and `withdraw`. `agreement` (`{available, n, gap_points, gap_share, flip_share}`) covers recorded duels present in both `elo_joint_history.json` and `elo_commander_history.json`: the share where the joint model's win chance and today's VSR-C win chance differ by `gap_points` (10) points or more, and the share where they name different favorites. Descriptive; the test never reads it.

## 21. Season Outputs

[scripts/seasons.py](../scripts/seasons.py) `build()` writes `elo_seasons.json` and `elo_seasons_history.json` in its own soft-fail block after the joint model. Each ladder, VSR-T and VSR-C, keeps a season rating for every calendar half-year in UTC (H1 is January to June, H2 July to December). Each half starts every player halfway between 1500 and their stored lifetime rating, then replays the half's games with the lifetime rules. The walk reads only `elo_history.json` and `elo_commander_history.json` and changes neither. Memo: [critique/decisions/elo-seasons.md](../critique/decisions/elo-seasons.md). Full derivation: [DEVELOPER_GUIDE.md §13.18](../DEVELOPER_GUIDE.md).

Corpus-wide and picker-unaware, not in the pipeline cache key (both filenames are in the `load_cache_index()` skip set). Both files carry no wall-clock stamp, so the same histories give the same bytes. When the step fails (for example, its self-check finds a stored lifetime update it cannot rebuild), the pipeline prints a warning and writes neither file. The ELO page (`js/elo.js`) and the profile (`js/player.js`) read `elo_seasons.json`, 404-safe. No page reads `elo_seasons_history.json`, which is for gates.

The VSR-T season rating is stored as a number but never shown as one: pages show its band, the position pin and season best as a raw band.

### 21.1 `elo_seasons.json`

| Field | Description |
|---|---|
| `season_schema_version` | `SEASON_SCHEMA_VERSION`, `1`. Bumped when the calendar, compression, seed rule, place lines or either update rule changes. Season values compare only within one version. |
| `season_compression` | `0.5`. `seed = 1500 + season_compression * (R - 1500)`, with R the stored lifetime `before` on the player's first rated row of the half. |
| `season_place_games` / `season_place_duels` | `10` and `5`: season games to place on VSR-T, season duels (any source) to place on VSR-C. |
| `open_season` | Id of the half holding the newest entry in either lifetime history, excluded recordings and F9bomber duels included. |
| `season_one` | `SEASON_ONE`, `2026-H2`: the half named Season 1. Frozen. |
| `external_provider` | `{name, url}`, copied from `elo_commander_history.json`, for the F9bomber credit. |
| `seasons[]` | One block per half, oldest first, from the first half with a game in either history up to the open season. |
| `seasons[].id` / `label` | `2026-H2` and `Jul–Dec 2026` (en dash). |
| `seasons[].number` / `name` | Display only. `1` and `Season 1` for `season_one`, counting up one per half after it. `null` and `Preseason` for every earlier half. |
| `seasons[].start` / `end` | ISO 8601 UTC bounds, end exclusive: `2026-07-01T00:00:00Z` and `2027-01-01T00:00:00Z`. |
| `seasons[].open` | `true` on the open season only. Closed seasons are final. |
| `seasons[].vsr_t.matches` / `players` | Rated recorded matches in the half and players who played in it. A half with only F9bomber duels has `0` and no rows. |
| `seasons[].vsr_t.rows[]` | One row per player who played that half, sorted by rating (descending), then name, then `steam64`. |
| `rows[].name` / `steam64` | Identity. The name is the player's newest name in the lifetime history. |
| `rows[].placed` | `true` from the player's 10th season game. |
| `rows[].games` / `record` | Season games and `{w, l, d}`, read from each row's `wins.s` block. `w + l + d = games`. |
| `rows[].rating` / `peak` / `peak_at` | Season rating and season best (1 dp), and the match id of the best. The seed does not count toward the best. |
| `rows[].seed` | The player's seed for the half (2 dp). |
| `rows[].band_index` / `band_tier` / `band_half` / `band_label` | The season band from `vtsr_bands.walk_bands` over the seed and every season `after`, with the lifetime hysteresis. `null` until placed. |
| `rows[].win_history` | Last 10 season deltas, oldest first, 2 dp. |
| `seasons[].vsr_c.duels` / `duels_external` | Duels in the half, and how many came from the F9bomber ledger. |
| `seasons[].vsr_c.rows[]` | One row per commander who played that half, sorted by rating (descending), then name, then key. |
| `rows[].key` / `name` / `steam64` | `key` is the `steam64`, else `name:` plus the name. `steam64` is `null` for an F9bomber ledger player with no resolved Steam64. |
| `rows[].placed` | `true` from the commander's 5th season duel. |
| `rows[].duels` / `duels_external` / `record` | Season duels, the F9bomber share of them, and `{w, l}` from `outcome`. `w + l = duels`. |
| `rows[].rating` / `peak` | Season rating and season best (2 dp). |
| `rows[].peak_at` / `peak_date` | Match id of the best, or `f9:<row>` for an F9bomber duel, and its `YYYY-MM-DD` date. |
| `rows[].seed` / `win_history` | As for VSR-T. |

### 21.2 `elo_seasons_history.json`

The season walk, one entry per rated match and per duel, in the lifetime histories' order. About 0.9 MB.

| Field | Description |
|---|---|
| `season_schema_version` / `season_compression` | As above. |
| `vsr_t[]` | One entry per rated (not `match_excluded`) entry of `elo_history.json`: `{match_id, season_id, rows[]}`. |
| `vsr_t[].rows[]` | One per lifetime delta row, same order: `{steam64, before, after, delta, expected}`, plus `seed` on the player's first game of the half. `before`, `after`, `delta` and `seed` are 2 dp, `expected` 4 dp. |
| `vsr_c[]` | One entry per duel of `elo_commander_history.json`: `{source, match_id, external_row, season_id, sides}`. `source` is `telemetry` or `f9`. F9bomber duels have an empty `match_id` and their sheet row in `external_row`. |
| `vsr_c[].sides{"1","2"}` | `{key, before, after, delta, expected}`, plus `seed` on the commander's first duel of the half. `expected` is that side's expected score. |

In each ladder's first half every seed is 1500, so the season walk equals the lifetime walk there within rounding (gate `_investigation/check_seasons.py`).

## 22. Wrapped Outputs

`data/processed/wrapped/`, written by `scripts/build_wrapped.py` and `scripts/wrapped_terrain.py` and read only by the Wrapped pages (`wrapped/<year>/`, DEVELOPER_GUIDE §20). Post-processing: built from the processed files above, never from raw sessions, and outside the pipeline cache. The pipeline rewrites a year's files until 7 January of the next year (UTC) and then leaves them alone. Each file carries its own `schema_version` (2: board ids for rates and totals, per-role map records; 7: extractor and base damage, weapon damage a minute, starting ships; 8: gun boards floored by games with the weapon, the hit rate in two parts, crate models, stock loadouts, record units).

Scope: boards and ratings count even 3v3, 4v4 and 5v5 games; general totals (games, hours, the calendar) count every non-void recorded match plus every F9bomber sheet game without a recording. Players are keyed by Steam64, or by `name:<name>` for a player known only from the sheet (file name `n-<name>.json`).

### 22.1 `wrapped/<year>/community.json`

| Field | Meaning |
|---|---|
| `year`, `final` | The year; `final` is true once the build date is past 31 December of it. |
| `corpus_latest`, `recorded_latest` | Date of the newest game counted, and of the newest recorded match. |
| `counters` | The year's totals: `games`, `hours`, `players`, `nights`, `recorded_games`, `sheet_games`, `even_games`, `formats{}`, `months{}`, `busiest_night`, and recorded-match sums such as `shots`, `kills`, `km`, `ships_built`. |
| `calendar.nights{}` | Games per night (`YYYY-MM-DD`). `calendar.starts[]` holds recorded start times (Unix seconds). |
| `players{}` | Per player key: `name`, `page` (link page folder), `slug` (profile slug, may be empty), `fac` (main faction `i`/`f`/`e`), `games`, `ride` (most-driven ship key), `new`. |
| `minimums{}` | The game counts a player needs before a rate board lists them (`games`, `commanded`, `data_games`, `ship_sec`, …). `ship_kd_sec` is the longer time in a ship that its kills-per-death board needs, `weapon_games` the games a weapon must have been fired in for either of its boards and `weapon_use_sec` the time it must also have been in use for its damage-a-minute board, `steal_games` the games with position data behind ships stolen a match, `choice_sec` the time in a ship before it can be a player's ship of choice. |
| `stats{}` | One entry per measured thing, keyed `<name>` or `<name>:<role>` (`t` thug games, `c` commanded games). `rows[]` is every qualifying player `{p, v, n}` sorted best first by `better` (`high` or `low`); `pool`, `median`, `min{basis, n}`, `fmt` (how the page prints `v`), `layer` (`recorded` or `year`), `role`. A ship's kills-per-death rows (`ship:<key>:kd`) also carry `k` and `d`, the kills and deaths behind `v`; with no deaths `v` is the kill count. Thug stats added in schema 7: `ext_dmg_pg` (damage to enemy extractors per match) and `base_dmg_pg` (damage per match to every other enemy building), both over `built_games` (recordings that name the building hit); `wpn:<weapon>:dpm` (damage per minute the weapon was in use) replaces `wpn:<weapon>:dmg`; `struct_pg` is gone. Schema 8: both `wpn:<weapon>:*` stats have `min` `{basis: "games_with_weapon", n, shots}` (hit rate) or `{…, sec}` (damage a minute), a second requirement beside the game count, and row `n` is games with the weapon fired; `acc_pvp` and `acc_pve` are the hit rate's two parts, shots that hit a player and shots that hit an AI unit or a building, each over all shots fired. |
| `boards[]`, `cut_boards[]` | A board is one end of a stat: `{id, label, q, stat, end, chapter}` with `end` `top` or `bottom`. Where a count grows with games played, the plain id is the per-match rate and `<id>_total` is the year's total (`grim_reaper`, `grim_reaper_total`); some also have `<id>_hour`. `cut_boards` are the per-ship, per-faction, per-weapon and loadout cuts and add `group`. `counts`, where present, is a sentence on what the board counts or what the recordings miss (a ship's entry in `SHIP_CAVEATS`); the same sentence is on `gear.ships[].caveat`. |
| `pairs{}`, `pair_boards[]` | Stats whose rows name two players (`p` is a pair), and the boards over them (`pairs` names the stat). |
| `records[]` | Single-game records: `{id, label, unit, v, fmt, game, night, map, map_title, src}`. `unit` says what `v` counts ("kills, any target"). |
| `ratings` | `vsr_c[]` rows carry numbers (`rating`, `start`, `end`, `peak`, `low`, `w`, `l`, `duels`, `place`). `vsr_t[]` rows carry a band only (`band`, `band_index`), in ladder order: no VSR-T number is written anywhere in these files. `season` holds the same for the current season. |
| `maps[]`, `factions`, `ships{}`, `gear`, `weapons{}`, `weapon_pairs{}` | Community tables for the map, faction, ship and weapon cards. A weapon pair is a combo the raw recordings prove (§22.6): `{games, players, users, ship, minutes}`, where `games` and `players` count every player-game with the combo, `users` is the board's pool, `ship` is the hull it was run in most and `minutes` the time both were provably mounted. `stock: true` marks the pair a hull is built with. `weapons{}.crate` is the model stem of the crate the weapon comes in; `weapon_crates{}` holds the same for every weapon fired, and `crate_models{}` the model of each picked-up crate by name (`crates[].model` on the listed ones). |
| `playbook{}`, `playbook_top` | Commanders' most-used opening build order and how often they repeat it. |
| `awards` | Match highlight awards given in the year (`given{}`, `labels{}`, `total`). |
| `axes_median{}` | Median of each performance axis, by role, for the personal radar. |
| `ship_models{}` | Ship key to model stem under `data/models/geometry/`. |
| `starting_ships[]` | Ship keys every game starts in (the faction scouts). `gear.ships[]` rows for them carry `starter: true`. |
| `replays[]` | The gun camera clips on file, copied from `replays/index.json` (§22.7): `{id, kind, game, night, map, format, p, kills, span_sec, as_commander, where}`. Empty when the year has none. Optional and additive, so `schema_version` did not change for it. |

### 22.2 `wrapped/<year>/index.json`

`players[]`, one per player with a Wrapped: `{id, key, name, page, slug, title, games, hours, recorded_games}`. `key` is the player file name without `.json`; `title` is the player's one-line title for the year. The picker and the link-page generator read it.

### 22.3 `wrapped/<year>/players/<key>.json`

One player's year. `cards{}` holds the player's row in every stat they qualify for: `{v, n, place, pool, tied, hi, lo}`, where `place` counts from the best end, and `hi` / `lo` are the place from the top and from the bottom. `cuts{}` is the same for the cut boards. `best_in_playerbase[]` and `worst_in_playerbase[]` list the boards where the player is first or last. The rest feeds single cards: `activity`, `roles`, `record`, `recorded`, `ships` (`flown[]` the eight most-driven, `count` all ships driven a minute or more, `ride` the most-driven, `starter` the most-driven starting ship, `choice` the most-driven ship that is not a starting ship, absent under `minimums.choice_sec`), `weapons` (each record adds `use_min`, `dpm`, `dpm_place`, `dpm_pool`; `hardest` is the weapon with the player's best damage-a-minute standing), `factions`, `maps` (each map row has `w`, `l` and the same split as `cmd{w,l}` and `thug{w,l}`), `people` (teammates and opponents), `axes`, `records_held[]`, `title` (`{board, label, place, pool}`, the board the title comes from), and `ratings` (VSR-C with numbers, VSR-T as `band`, `peak_band`, `low_band` and a place).

### 22.4 `wrapped/<year>/hit_topup.json`

Written by hand with `scripts/wrapped_hits.py`, not by the pipeline. Recordings before 2026-10-17 log a hit only when the target is a player, and the pipeline's rebuild from damage events misses hits that deal no damage. This file holds the per-ordnance rates learned on later recordings (`rates{}`), the extra hits per match and player (`matches{}`), and the check on held-out recordings (`held_out_check`). `scripts/wrapped_corpus.py` adds them so accuracy means shots that hit anything over shots fired for the whole year.

### 22.5 `wrapped/terrain/<map>.json`

Contour lines of a map's heightmap as SVG path data, for card backdrops: `{map, title, view, min_m, max_m, levels[]}`, each level `{d, h}` (path data and the level's height in metres) drawn in a `view` x `view` box. Written for every map with a map card or that is some player's most-played map.

### 22.6 `wrapped/<year>/loadouts.json`

Written by hand with `scripts/wrapped_loadouts.py`, not by the pipeline, and not published (the page never reads it). `matches{<match id>: {<steam64>: [{ship, a, b, sec, dmg: [a, b], stints}]}}`: for one player in one recording, two weapons the raw events show on one ship at once. `ship` is the ODF stem, `sec` the seconds between the later first shot and the earlier last shot summed over `stints` stays in that ship, and `dmg` each weapon's damage inside those spans (scaled by the match's `event_calibration.damage_scale`). Top level: `rule`, `slots` (the hardpoint types read), `recordings`, `recordings_without_raw[]`, and `total_damage_off_by` (the scan's per-weapon damage against the match files, as a share). `wrapped_stats.weapon_cuts` applies the hull check and the per-game damage floor.

Schema 2 adds two tables from the same pass. `use{<match id>: {<steam64>: {<weapon family>: seconds}}}` is the time a weapon was in use: first shot to last shot in each stay in a ship, summed (`use_rule`). `buildings{<match id>: {<steam64>: [extractor damage, other building damage]}}` splits damage to enemy buildings by the pipeline's own rule for what an enemy building is (`buildings_rule`); a schema v1 recording, which does not name the building hit, has no entry. `building_damage_off_by` is the split's total against the match files. The keys are the recording's Steam64s, so `wrapped_corpus.raw_block()` also looks a player up under the ids folded into them (`STEAM64_ALIASES`).

### 22.7 `wrapped/<year>/replays/<id>.json` and `replays/index.json`

Written by hand with `scripts/wrapped_replays.py` from the raw recordings, for the moments listed in `scripts/wrapped_replay_picks.json` (DEVELOPER_GUIDE §20.7). Not a pipeline output. Unlike `loadouts.json` the page reads these, one file per gun camera card.

`index.json` is `{schema_version, year, clips[]}`, one row per clip: `{id, kind, game, night, map, format, p, kills, span_sec, as_commander, where}`. `kills`, `span_sec` are null for a `denied_build` clip. `where` is `own_base` or `enemy_base` when every kill of a streak fell inside that base, else null.

A clip file:

| Field | Meaning |
|---|---|
| `schema_version`, `id`, `kind`, `year` | Clip schema (1), the id (`gc-01`), and `denied_build`, `streak` or `fast_kill`. |
| `game`, `night`, `map{key, title}`, `format` | The match id, the night it was played (US evening, so often the day before the UTC date in the id), the map and the format (`5v5`). |
| `t0`, `t1`, `hz`, `duration_sec` | The window in seconds from the start of the recording, samples per second (10), and the length of the whole game. |
| `focus`, `focus_side` | Index into `players[]` of the player the camera follows, and their side (1 or 2). |
| `terrain{x0, z0, step, nx, nz, h[]}` | Heights around the action on a square grid, row by row from the south-west corner, in decimetres. `step` is metres per cell. |
| `bases{1, 2}` | Each side's base `{x, z}`, for the radar. |
| `players[]` | Everyone in the game: `{i, p, name, side, fac, cmd, x[], y[], z[], hp[], ship[]}`. `x`, `y`, `z` hold one sample per tick in decimetres, game axes (x east, y up, z north), `null` while the player is dead. `hp` is the recorded hull, one value per sample. `ship[]` rows are `[first sample, ship key, label, model stem, full hull]`, one per ship the player was in; the stem and the full hull (the ODF's `maxHealth`) are null on foot. |
| `structs[]` | Buildings standing in the window: `{side, name, odf, main, model, x, y, z, t0, t1}`. `main` marks a Recycler. `t1` is null if it outlived the clip. |
| `kills[]` | Kills in the window: `{t, k, v, foot, x, y, z}`. `k` and `v` index `players[]`; `v` is -1 for the clip's target. |
| `fire[]` | `[shooter, victim, from, to]`: stretches where one player was hitting another, for the tracers. |
| `aim[]` | `[shooter, victim, from, to]`: stretches where a ship's straight shots were landing on one victim, so its nose was on that victim. `victim` is -1 for the target. Guided missiles, mines and explosion splash are left out. One stretch at a time per shooter; `from` leads the first hit by up to 0.3 s for the shot's flight. |
| `watch[]` | Indexes into `players[]` whose hull the card keeps on screen for the whole clip: the victim of a `fast_kill`, else empty. |
| `loadout` | The focus player's ship at the clip's last key moment and what the recording shows on it, or null on foot: `{ship, fac, since_sec, weapons[], taken}`. `since_sec` is when the player's unbroken stay in the ship began. `weapons[]` holds one row per hardpoint type, the weapon fired last in the stay: `{name, slot, first_sec, last_sec, crate}`, with `slot` one of `CANN`, `GUN`, `ROCK`, `MORT`, `SPEC`, `SHIE` and `crate{sec, fac}` when the player picked up that weapon's crate in the stay before first firing it (`fac` is the faction of the side that owned the crate, null for a map crate). A weapon that never fired is absent. `taken{how, from, sec, after_sec, within_m}` is set when the player sniped the enemy player `from` out of the same kind of ship `after_sec` seconds (at most 10) before the stay began, `within_m` metres (at most 25) from where it began; else null. |
| `target` | `denied_build` only, else null: the constructor. `{name, fac, model, x, y, z, kill_sec}`, `fix{method, within_m, hits}` (how the position was fixed and how far off it can be), `queued{name, odf, sec, by}` (the building on its list, when it was queued and the commander who queued it), `range[]` (`[second, metres]` for each hit on it) and `hull{max, left[]}`: its full hull and `[second, hull left]` after each logged hit from any shooter, ending at 0 on the kill. `hull` is null when the logged damage does not add up to the full hull. |
| `beats[]` | The captioned moments, in order: `{t, key}` plus what the caption prints. Keys: `queued`, `left_base` (`travel_sec`), `first_hit` (`range_m`, `weapon`), `kill` (for a streak or a fast kill: `n`, `v`, `ship`, `range_m`, `weapon`), `jump` (`dist_m`, `device`, `to_kill_sec`: the player's ship moved that far in one tick) and `fired` (`weapon`, `range_m`: the shot that landed). `weapon` is set only when one weapon did most of the damage. |
| `result` | What the match file says happened: `won` (the focus player's side), `confirmed` (the host recorded the winner), `winner_fac`, `over_after_sec` (seconds from the last beat to the end of the game). `denied_build` adds `never_built`, `queue_to_kill_sec`, `rebuilt_after_sec`, `next_constructor_build_after_sec`. `streak` adds `kills`, `span_sec`, `own_deaths` (inside the window), `as_commander`, `hull[first, last]`, and `in_own_base`, `in_enemy_base` (kills that fell within `base_radius_m` of that side's base centre). `fast_kill` adds `victim` (index into `players[]`), `ship`, `full_hull`, `full_to_dead_sec` (last full-hull reading to destruction), `tick_sec` (the gap between two readings), `damage` and `hits` (the player's, in that span), `weapon`, `own_deaths`, `as_commander`, and `scan{games, deaths, next_sec}`: what `wrapped_replay_scan.py` counted for the year (recordings read, ship losses with a full-hull reading, the runner-up's time), copied from the pick. |
| `cut[]` | `[second, speed]`: playback speed from that game second on. |

## Map contour plates (`data/maps/contours/<map>.json`)

One file a map that has a 3D extract (`data/render/<map>.3d.json`), written by `scripts/build_map_contours.py` with the contour tracer in `scripts/wrapped_terrain.py`. Same plate shape as the Wrapped terrain plates. Read by the match page header (`paintMatchContours` in `js/app.js`), which asks `data/render/_manifest.json` first so a map without a plate costs no request. Rebuild after new maps are extracted: `python scripts/build_map_contours.py`.
