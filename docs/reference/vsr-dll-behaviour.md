# VSR mission DLL: what it changes in play, and what the Explorer models

VSR runs its own mission DLL (`Strategy02.dll` for team strat) on top of the BZCC
engine. Its source has been reconstructed and checked against the shipped
binary. This page maps what that DLL does to what the Game Explorer
(`explorer/`) emulates, so engine-faithfulness work can cite the mod as well as
the engine.

## The source and how to cite it

- Repository: `sevsunday/src` ("VSR_DLL_Source"), checked out locally at
  `C:\github\src`. Not vendored here; read it in place.
- `source/missions/{strategy02,shared,vsrcore,luamission}/` is the reconstruction.
  `Strategy02.dll` passed a two-machine lockstep A/B against the shipped binary on
  BZCC 2.0.206.10 (no CRC / resync through game over; `STATUS.md` task 16), so for
  team strat it is behaviour-true. The other three DLLs are gate-clean, not lockstep-tested.
- `docs/BEHAVIOUR.md` (function by function, every helper's ODF keys and defaults)
  and `docs/NETVARS.md` (every lobby variable, which pages bind it) are the entry points.
- Cite as `VSR:<path under source/missions>:<line>`, e.g. `VSR:vsrcore/bz1helper.cpp:1466`,
  or `VSR-doc:NETVARS.md:<line>`. Trust tiers are the repo's (`PROVENANCE.md`): the
  ported source is tier B, GBD's own documents tier A.

**Scope.** The DLL is mission logic. It does not touch turret aim, joint control,
hover physics, weapon flight or damage math; those are the engine (read from the
BZCC binary, cited by address elsewhere in these docs) plus the VSR ODFs, which the
pipeline already reads into `data/odf.min.json`. What the DLL adds is game rules:
spawning, respawn, invulnerability windows, AI dispatch, scrap and scoring.

## Confirmed: the Explorer already matches VSR team strat

| Rule | DLL | Why the Explorer's value holds |
|---|---|---|
| Gravity 12.5 | `SetGravity(mapInfo.Gravity)` from `.trn [World] Gravity` (default 12.5), `VSR:vsrcore/bz1helper.cpp:285`; network override `ivar31 x 0.5` when > 0, `:1466` | None of the 157 map `.trn` files in the VSR Workshop item (1325933293) sets `Gravity`, and `ivar31` is bound only on the deathmatch lobby pages (`VSR-doc:NETVARS.md:90`), so team strat runs at 12.5 (`js/explorer/physics.js` `GRAVITY`). |
| No damage scaling | `PreOrdnanceHit` adds `damage x (mult - 1)` when `m_GameType == 2 && mult > 1`, `bz1helper.cpp:1247-1310` | `ivar26` (the multiplier) is bound only on deathmatch pages (`NETVARS.md:86`): 1.0 in team strat. |
| No scavenger scrap bonus | `UtilityShipHelper` pays `(prev - cur) x m_ScrapMultiplier` per scavenger drop, `vsrcore/utilityshiphelper.cpp:236-244` | `m_ScrapMultiplier` is `ivar81`, never bound on a team-strat page, so it is 0 there (`NETVARS.md:40-50`). |
| Unit groups | The recycler goes to group 0, `SetGroup(h, 0)`, `VSR:strategy02/strategy02.cpp:955`; spawned, built and undeployed vehicles go through `SetBestGroup`, `vsrcore/bz1helper.cpp:2021, 2552`, `vsrcore/undeployhelper.cpp:224` | `js/explorer/groups.js` puts a recycler vehicle in F1 and every other player-team vehicle in its best group (first non-full group of its ODF, else the first empty). |
| Unused helper keys | cloak energy (`MaxCloakEnergy` / `CloakEnergyCost` / `AddCloakEnergy`), `HeightOffset`, `AlignToTerrain`, `AttachedObject1..8`, `CanRemoteControl`, `SwitchODF`, `powerRadius` | No ODF in `data/odf.min.json` sets any of them, so these helpers do nothing in VSR. |

## Gaps: DLL behaviour the Explorer does not model yet

Ranked by how often a player meets it in a team-strat game.

| # | Behaviour | DLL | Explorer today |
|---|---|---|---|
| 1 | **Pilot respawn.** Respawn as a pilot at the team's anchor (`m_TeamPos`, re-noted every 256 ticks) or the safest spawn point. Drop height 200 by default; near the death point (< 100 m) 35 m, else `clamp(30 + sqrt(d) x 1.25, 40, 70 + 15 x allied players)`; +/- 32 m jitter in X / Z, at least floor + 2.5 m, + 0..8 m. Pilot ODF from the recycler's `PilotRespawnWithSniper` / `PilotRespawnWithOutSniper` by `ivar16` (49 recycler ODFs set both). Spawn invulnerability for `m_PilotInvunerability` turns; a kill within 15 s of a respawn is a spawn kill, -500 score. | `strategy02/strategy02.cpp` RespawnPilot `P:2520-2617`, DeadObject `P:2717-2730`; `BEHAVIOUR.md` "RespawnPilot" | Respawns the last driven ship at its last spawn point (`js/explorer/main.js` `respawn()`). |
| 2 | **Recycler invulnerability.** For `ivar25` minutes (`RecyProtect` on every strat page) every recycler's health is pinned to max each tick; "recyclers vulnerable in ..." messages every 60 s, every 15 s in the last minute. | `strategy02.cpp` ExecuteRecyInvulnerability `P:1733-1789` | Not modelled. |
| 3 | **AI turret dispatch.** A dispatched turret that is shot while moving stops, deploys (`Defend`) and stays idle for 30 s before moving again; minelayers lay mines when shot. | `vsrcore/dispatchhelper.cpp:1243-1275` | Explorer turrets deploy only on command. |
| 4 | **Morph-tank auto-deploy.** `ivar121` 1..3 (`MorphTankLock*` on the `VSRst2` pages) gives every `CLASS_MORPHTANK` `SetCommand(h, CMD_CLOSE + type)` at creation and keeps it there. | `strategy02.cpp` AddObject `P:494`, Execute `P:2256-2271` | Morph only on command. |
| 5 | **Empty-ship invulnerability and re-teaming.** Factory `buildEmptyItem` ships are invulnerable while empty; an allied AI pilot entering an empty craft takes the craft's team. | `strategy02.cpp` `P:2232-2252`, PreGetIn `P:2818-2848` | Not modelled. |
| 6 | **Teleportals.** `[TeleportalClass]` channels, enter range 10, team filters, exit velocity and effects (15 portal ODFs, e.g. `fbport_vsr`, `hbport_vsr`). | `vsrcore/portalhelper.cpp:131-291` | Portals are placed as buildings only. |
| 7 | **Scrap cap.** Loose scrap is capped at 1024 pieces (or 2048 map objects): the oldest is deleted. `[ScrapClass] RestrictHeight` / `RestrictSlope` delete scrap out of bounds. | `vsrcore/scraphelper.cpp:96-135` | No cap. |
| 8 | **Carriers and drones** (`[CarrierClass]` ranges, `maxDrones`; only the four `cvdcar*` ODFs). | `vsrcore/carrierhelper.cpp:160-214` | Not modelled. |

Each row is its own follow-up: cite the `VSR:` lines in the code comments, and
label anything the DLL leaves to the engine as engine-read or calibrated, as
elsewhere in these docs.
