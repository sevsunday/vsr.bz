---
name: 2026 Wrapped
overview: A /wrapped/2026/ page with a personal story for the followed player and a community story, built on a new pipeline script and its own bespoke front end outside Bootstrap and the theme system. Phases 1 to 3 are built (numbers, look, Your 2026 with a link page per player). Sev approved the look on Dec 23. The community story and the finish are next.
todos:
  - id: numbers
    content: Write scripts/build_wrapped.py and the wrapped JSON files, then give Sev plain tables of every board and his own cards to sanity-check
    status: completed
  - id: look-check
    content: Build the title screen, a ladder rail, a redacted loserboard and a ship schematic in the Debrief style with real numbers for a yes or a redirect
    status: completed
  - id: personal-story
    content: Story engine, instruments, the Wrapped picker, faction skins, Your 2026, per-player link stubs and the service record
    status: completed
  - id: community-story
    content: The community's 2026, all boards, records and awards, board mode and per-card links
    status: completed
  - id: finish
    content: Optional sound, Discord preview image, links from the main site, docs, the gate script, phone and slow-machine pass
    status: completed
  - id: revision-1
    content: Apply Sev's review of the first preview (wording, final stamp, navigation, rates first, colour by meaning, valid pairings, models and logos, new sound and music)
    status: completed
isProject: false
---

# 2026 Wrapped: plan and highlight list

The plan as it stood on 2026-12-22, committed before any code as the checkpoint to restart from, then updated on 2026-12-23 with the phase 1 corrections and findings.

## What we are building

`vsr.bz/wrapped/2026/` is one page with two stories. **Your 2026** is a personal story for the player this browser follows (the existing “who are you?” setting). **The community’s 2026** is the same idea for the whole playerbase: leaderboards, loserboards and who led each part of the game.

Each story is a run of full-screen cards. A card asks one question (“Who does the most damage per match?”), then reveals the answer with an animation, a fun label and the real number. After the last card the story opens into a browsable board of every card, so nothing is locked behind tapping through.

The page has its own look. It does not use Bootstrap, the 44-theme system or the shared top bar. It ships its own stylesheet, fonts, icon set and one vendored animation library. The numbers still come from the Python pipeline, as the repo rules require. The browser only draws them.

Nothing is coded yet. This is the plan for Sev’s approval: what the data supports, the look, the full card list, how it is built, and the decisions made so far.

## What the 2026 data can support

2026 has two sources of data and three match sets. Every card names its source in small print.

| Source | What it holds | Size in 2026 |
| --- | --- | --- |
| Recorded matches | Full telemetry | 389 matches and 142.7 hours, Apr 16 to Nov 20, leaving out the one match marked void. Nov 20 is the last good match of 2026, so this side is complete |
| F9bomber’s community sheet | Date, map, size, length, commanders, thugs and winner | 318 further games with no recording, 125.5 hours, January to Dec 4 so far. All are 3v3, 4v4 or 5v5 |

| Match set | Used for | Size |
| --- | --- | --- |
| Everything: all recorded matches plus sheet games | General activity only: total games and hours, the calendar, game nights, the community counters | 707 games, 268.3 hours |
| Even 3v3, 4v4 and 5v5, recorded plus sheet | Roles, wins, streaks, maps, factions, teammates, opponents and ratings | 629 games, 237.7 hours |
| Even 3v3, 4v4 and 5v5, recorded only | Every combat, movement, sniping, pod, economy and build card, and every ranking built on them | 311 matches (157 5v5, 101 4v4, 53 3v3), 112.2 hours |

“Even” means equal sides of 3, 4 or 5 players, not counting spectators. Uneven games such as 4v3, and all 1v1 and 2v2 games, count toward general activity and nothing else. A player’s own hours and games are general activity too, so they include every recorded match that player was in.

Figures are from the repo as of its Dec 16 commit. The sheet is credited to F9bomber on the page, as it is elsewhere on the site.

Rules the cards follow:

- **Small pool.** 49 players appear in the even recorded set. 26 have 20 or more games in it, and 13 have commanded 20 or more. Ranks read “3rd of 26”, not “top 12%”.
- **Minimums.** A rate-based board needs a minimum (20 games by default, 20 commanded games for commander boards). Each card prints its minimum and pool size. Totals boards need none.
- **Roles.** Commanders and thugs play different games. Combat rates compare thug games with thug games, and economy cards are commander-only.
- **Winners.** Hosts confirm the winner only from Aug 23, but adjudication has since settled most earlier matches: 281 of the 311 even recorded matches have a winner, and every sheet game has one. Win cards use both and leave the 30 undecided matches out.
- **Known holes.** Five matches from Aug 23 and 24, the first batch on the new recorder format, logged 141 snipe events between them: 26, 15, 20, 57 and 23. Every one has a blank shooter and a blank victim. Four of the five run at 0.7 to 1.1 events a minute, against 0.24 a minute for the busiest properly named game, so these are a recording fault, not 141 real snipes. Those five matches count as having no snipe data. The year’s real total is 306 named snipes, 270 of them in the even set.
- **Ratings.** Only the two team ladders appear, VSR-C and VSR-T, read from the site’s rating files as they stand. Nothing is re-rated on the even set, so a rating also reflects the 13 uneven team games. The 1v1 and 2v2 ladders stay out. VSR-C shows as a number. VSR-T shows as a band and a ladder place, never a number, per the site’s copy rule.
- **No “most improved” card.** The December study found no fair top 5 on either ladder. The page shows rating journeys (start, peak, low, finish) without ranking improvement.
- **Updates.** The recorded side is final. Sheet games still arrive until Dec 31, so the page rebuilds with each data publish and freezes on Jan 1.

## The experience

**Getting in.** The page opens on a title screen. If this browser follows a player, “Your 2026” is the main button and the community story is second. If not, the page asks “Who are you?” in its own style, saves the answer to the same setting the rest of the site reads, and offers “Just show me the community”.

**Links.** Every player’s story has its own address, `vsr.bz/wrapped/2026/<player>/`, open to anyone, with a Discord preview that names the player. Opening someone else’s link shows their story and a “See yours” button. It does not change who this browser follows.

**Story mode.** One card fills the screen. Tap, swipe, scroll or use the arrow keys to move. A segmented bar on top shows progress and chapter names, and any chapter can be jumped to. Cards do not advance on a timer.

**Board mode.** The last card opens a grid of every card in the story, filterable by chapter and by highlights or lowlights. Each card has its own link, so “look at this one” works in Discord.

**Share card.** The last personal card is a service record in the same style: name, role, faction mark, five headline numbers, best label and worst label. A button saves it as a PNG for Discord.

### The look: “Debrief”

The year is presented as a mission debrief, in the hard-edged style of a modern mech-game interface, and built out of the game’s own material. Sev gave free rein here, so this is one committed direction, not a menu. Three ideas carry it.

1. **Everything on screen comes from our own data and assets.** Ships appear as live technical line drawings made from the site’s 3D models: edges only, slowly turning, with callout lines to the numbers. Backdrops are contour lines of the real map terrain, with real flight trails plotted over them. There is no stock art and no stock icon set.
2. **Hard edges and loud type.** Flat ink colours on a near-black base, with one signal colour at a time. Oversized stencil-cut numerals. Clipped corners, registration marks, serial numbers and rubber stamps. Layouts are asymmetric and full-bleed, not boxes in a grid.
3. **Your faction skins your story.** The personal story takes its signal colour, ornaments and icon style from the faction that player commanded or flew most, using each faction’s in-game look. The community story moves through all three, one per chapter.

It leaves out the usual generated-page look: frosted glass panels, purple-to-blue gradients, soft glows, rounded card grids, emoji, default chart styling and generic sans-serif type.

### Charts as instruments

No chart library is used. Each kind of number gets its own hand-built instrument, drawn in the same inks and line weights as everything else.

| Instrument | Used for | How it moves |
| --- | --- | --- |
| Odometer | Totals: hours, shots, distance | Mechanical digits roll up and click into place |
| Ladder rail | Every ranking | Each player is a rung on a vertical rail. Yours lights up, the top 3 get plates |
| Redacted rail | Loserboards | The same rail upside down, names under black bars that slide off one at a time |
| Target plate | Accuracy | Shot holes punch into a range target, your grouping against the pool’s |
| Tug of war | Head-to-heads and rivalries | A bar pulled between two names settles on the result |
| Punch tape | The calendar | A strip of the year, one punched hole per game night |
| Clock dial | When you play | A 24-hour dial fills by start hour |
| Map plate | Where you spend your time | Terrain contours draw in, then your trail density inks over them |
| Schematic | Your ship | A turning line drawing with callouts for hours, kills and deaths in it |
| Scope | The ten-axis profile | A radar sweep paints your shape over the pool median |
| Tally marks | Kills and snipes | Stencilled marks stamp on in rows, the way pilots paint them on a hull |
| Scrap gauge | Commander economy | The in-game scrap bar, filling and idling |

### Motion and sound

Motion is mechanical: lines plot themselves, digits roll, stamps slam, bars slide. Nothing bounces or fades in softly. Chapters change with a shutter wipe in the next signal colour. With “reduce motion” set in the OS, cards cut instead of animating. Sound is an optional extra, off until the visitor turns it on: stamps, clicks and a few effects from the site’s game audio set.

The vendored parts follow the same rules. three.js draws only line art in the page’s inks, never its default shaded look. anime.js runs every animation on the same small set of mechanical timings.

### Voice

Few words, said like a friend who watched every game and has no mercy. Winners get congratulated with the same bluntness losers get roasted with. Swearing is allowed and mild (shit, damn, hell, ass). The roast targets the stat and the play, never anything outside the game, and never slurs.

| Card | Sample line |
| --- | --- |
| Stormtrooper (worst accuracy) | These players couldn’t shoot shit in 2026. |
| Sharpshooter | Laser. The rest of you, take notes. |
| Top Loose Donators (most deaths; first drafted as Scrap Metal) | Spent more time exploding than flying. |
| Friendly Fire | With teammates like this, who needs an enemy? |
| Sitting Duck | Sniped 19 times. Maybe move. |
| Homebody | Never left base. Rent’s due. |
| The Hoarder | Scrap is for spending, genius. |
| Late Bloomer | 16:59 to first upgrade. The game ended twice. |
| Barn Door (personal) | You and the Burst Gun need to see other people. |
| Worst in the Playerbase (personal) | Dead last. Somebody had to be, and you volunteered. |
| Best in the Playerbase (personal) | Number one. Nobody else was even close, the bums. |
| The Bully | Hit everyone, apologised to no one. |

Each card carries three lines and picks one by a fixed seed, so a card always reads the same for the same player. This voice applies to Wrapped only. The rest of the site keeps its plain style.

## Your 2026: the card list

The personal story has about 60 possible cards and shows 20 to 25 of them. A fixed spine of 12 cards appears for everyone. The rest are picked per player: the cards where that player ranks furthest from the middle of the pool, best and worst, so every story has real highlights and real lowlights. All cards stay available in board mode.

Every ranked card shows the player’s value, their place (“3rd of 26”), the leader and the pool median. Labels in *italics* already exist on the site as match awards and are reused. Kind: H is a highlight, L a lowlight, and H/L depends on where the player lands.

### 1. Showing up (whole year)

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| Clocked In | How much of 2026 did you spend in a cockpit? | Hours and games played, place by hours, a real-world comparison | H |
| The Calendar | When did you play? | A strip of the year lit by nights played, with first and last game | H |
| Regular Hours | What is your game night? | Busiest weekday and hour in the visitor’s local time, most games in one night | H |
| The Streak / Gone Fishing | How long did you go without missing a night? Without playing? | Longest run of consecutive play days and the longest gap | H/L |
| Marathon and Blink | What were your longest and shortest games? | Both games, with map, result and a link | H |
| Home Turf | Which map is yours? | Most-played map, record on it, best and worst map by win rate (5 or more games) | H/L |

### 2. Your role (whole year)

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| Chair or Cockpit | Do you give orders or take them? | Times commanded, times thugged, the split and place on each | H |
| The Record | Did you win more than you lost? | Wins and losses overall, as commander and as thug | H/L |
| *Streak King* / Cold Spell | What was your best run? Your worst? | Longest winning and losing streaks, with dates | H/L |
| Colours (*ISDF, Scion or Hadean Loyalist*, *The Diplomat*) | Which faction do you command? | Faction picks and win rate with each | H |
| Lobby Size | How big do you like your games? | 3v3, 4v4 and 5v5 split, plus 1v1 and 2v2 games played | H |

### 3. Your fight (recorded, thug games compared with thug games)

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| *The Bully* | How hard do you hit other players? | Damage to players per match and place | H/L |
| Net Worth | Do you give more than you take? | Damage dealt minus damage taken, per match | H/L |
| *The Grim Reaper* | How many kills did you rack up? | Total kills, kills per match, most kills in one game | H |
| *The Hustler* | Do your trades pay off? | Player kills against player deaths | H/L |
| *Sharpshooter* / Stormtrooper | Can you hit what you aim at? | Accuracy across all shots, and against players only | H/L |
| *Gunner* | How many rounds did you send? | Shots fired in total and per minute | H |
| *Bullet Sponge* | How much punishment did you take? | Damage taken per match, top tormentor | L |
| Loose Donator | How often did you blow up? | Deaths per match and minutes survived per death | H/L |
| Running on Fumes | How long do you fly on a sliver of health? | Share of time at low health, times you ran out of ammo | L |
| Friendly Fire | Whose side are you on? | Damage dealt to your own team, and the teammate who took most of it | L |
| Own Goal | How often did you hurt yourself? | Self damage and self kills | L |
| Demolition Crew | Do you go for the base? | Damage to enemy buildings per match, extractors hunted | H |
| The Closer | Did you land the blow that ended it? | Game-deciding kills and first bloods | H |
| Best Night, Worst Night | What were your best and worst games? | The two matches furthest above and below the lobby average, linked | H/L |
| Trophy Shelf | Which awards did you take home? | Count of each match award won, the one you win most, the ones you never won | H/L |

### 4. Rides, guns and habits (recorded)

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| Your Ride | What did you fly? | Most-flown ship as a turning line schematic, hours in it, results in it | H |
| *The Polymath* / One-Trick | How many ships do you actually use? | Ship variety per match | H/L |
| Weapon of Choice | What did you do your damage with? | Top weapons by damage, best weapon by accuracy against other users of it | H |
| Barn Door | Which weapon can you not hit with? | Worst accuracy among weapons you fire often, with place among its users | L |
| Reach | Do you brawl or snipe from range? | Typical fighting distance against the pool | H |
| *Roadrunner* / Parked | How much ground did you cover? | Distance travelled all year (with a real-world comparison) and activity score | H/L |
| *The Locksmith* | How welded are you to the target key? | Share of time with a target locked | H/L |
| Homebody / Tourist | Where do you spend your time? | Time in your own base and in the enemy base, on a map plate | H/L |
| Boots on the Ground | How long were you out of a ship? | Time on foot and share of game time | H/L |
| Grand Theft HoverCraft | How many ships did you steal? | Enemy ships stolen and steals per hour on foot in their base | H |
| *Chris Kyle* | How many pilots did you snipe? | Snipes made and favourite victim | H |
| Sitting Duck | How often were you sniped? | Times sniped and who did it most | L |
| *Pod Goblin* | How many pods did you grab? | Pickups, favourite pod, pods destroyed to deny them | H |

Ship, faction and loadout cuts of the personal cards (same floors as the community boards):

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| Ace of the Hangar | Which ship are you actually good in? | Your place among everyone who flies each ship you have 1 hour or more in, best one first | H |
| Stay Out of That One | Which ship should you never touch again? | The ship where you rank lowest among its pilots | L |
| True Colours | Which faction do you fight best in? | Net damage, accuracy and win rate as a thug for ISDF, Scion and Hadean, with your place in each | H/L |
| Signature Loadout | What is your weapon pairing? | The two weapons you deal the most damage with together, and your place among players who run the same pair | H/L |

### 5. Friends and enemies (recorded for damage, whole year for records)

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| Nemesis | Who had your number? | Player who damaged and killed you most, and your record against them | L |
| Favourite Target | Who did you pick on? | Player you damaged and killed most | H |
| *Frenemies* | Who is your best enemy? | The player you traded the most damage with, both ways | H |
| Wingman | Who do you win with? | Teammate with the best shared record (10 or more games together) | H |
| Cursed Duo | Who do you lose with? | Teammate with the worst shared record | L |
| Regulars | Who was always there? | Players you shared the most lobbies with | H |
| Good Boss, Bad Boss | Which commander suits you? | Win rate under each commander you thugged for | H/L |

### 6. The commander’s desk (shown with 5 or more commanded games)

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| The Duel Sheet | How did your year in the chair go? | VSR-C start, peak, low and finish, ladder place, record | H/L |
| Bogey Commander | Who do you beat, and who beats you? | Best and worst head-to-head against other commanders | H/L |
| *Elon Musk* | How fast do you make scrap? | Scrap income per minute and place among commanders | H/L |
| *Loose Collector* | How much loose did you hoover up? | Loose collected in total and per match | H |
| *Conveyor Belt* | How many ships came off your line? | Ships built and their scrap value | H |
| *First Upgrade* / Late Bloomer | How fast do you upgrade? | Fastest, typical and slowest first upgrade | H/L |
| Pool Shark | How quickly do you take pools? | Time to three pools, share of games reaching five | H/L |
| The Hoarder | How much scrap sits unspent? | Average share of the scrap bar left idle | L |
| Second Thoughts | How often do you cancel builds? | Cancelled orders and scrap sunk in them | L |
| *Puppeteer* | How much did your AI units do? | Damage dealt by your units | H |
| Opening Book | How do you start a game? | Your usual first builds, scavs built per game, time to three pools, first factory and first combat ship, each with your place among commanders | H |

### 7. Ratings and verdict

| Label | Question on the card | What it shows | Kind |
| --- | --- | --- | --- |
| The Climb | Where did you start and finish? | VSR-T band and ladder place through the year, Season 1 finish | H/L |
| The Shape of You | What kind of player are you? | The ten-axis performance radar against the pool median, best and worst axis | H/L |
| Best in the Playerbase | Where did nobody beat you? | Every stat where the player ranks 1st, checked the way mort’s list was | H |
| Worst in the Playerbase | Where did everybody beat you? | Every stat where the player ranks last | L |
| Your Title | So who were you in 2026? | One earned label from a rule table (for example “The Homebody”, “Glass Cannon”) | H |
| The Poster | (share card) | Name, role, five headline numbers, best label, worst label | H |

Players with under 5 recorded games get a short story from the whole-year cards only.

## The community’s 2026: the card list

The community story has about 75 cards and shows roughly 30 in story mode, with the rest on the board. Boards show a top 5 on a ladder rail, with plates for the top 3. Loserboards name the bottom 3 among players over the minimum. When a player is followed, their own row is added and lit on every board. Labels in *italics* already exist on the site.

### 1. The year in numbers

| Label | Question on the card | What it shows |
| --- | --- | --- |
| Roll Call | How many of us showed up? | Players, games and hours for the year, new faces and returning ones |
| The Calendar | When did we play? | The year as a strip of game nights, busiest month, busiest single night |
| Prime Time | What time is game time? | Start hours and weekdays in the visitor’s local time |
| The Tally | What did we do to each other? | Counters for kills (22,209 recorded), shots fired (7.79 million), pods grabbed (21,166), snipes, ships built, scrap earned, distance flown |
| Lobby Sizes | How big were the games? | 3v3, 4v4, 5v5, 1v1 and 2v2 counts |

### 2. Leaderboards

| Label | Question on the card | Ranked by |
| --- | --- | --- |
| *The Veteran* | Who played the most? | Games and hours, whole year |
| *The Bully* | Who does the most damage to players per match? | Damage to players per match |
| Net Worth | Who gives far more than they take? | Damage dealt minus taken, per match |
| *The Grim Reaper* | Who topped the kill feed? | Kills, total and per match |
| *The Hustler* | Who wins their trades? | Player kills per player death |
| *Sharpshooter* | Who is the best shot? | Accuracy, pooled over the year |
| *Gunner* | Who never lets go of the trigger? | Shots fired, total and per minute |
| Demolition Crew | Who wrecks the most buildings? | Damage to enemy buildings per match |
| The Closer | Who lands the blow that ends games? | Game-deciding kills |
| *Roadrunner* | Who never sits still? | Activity score and distance per match |
| *The Locksmith* | Who lives on the target key? | Share of time locked on |
| *Pod Goblin* | Who grabs every pod? | Pickups plus pods denied |
| *The Carry*, *The Anchor*, *The Workhorse* | (existing career cards, kept with their current definitions) | As on the Players hub, limited to 2026 |
| Winner’s Circle | Who won the most? | Win rate and total wins, with a games minimum |

### 3. Loserboards

| Label | Question on the card | Ranked by |
| --- | --- | --- |
| Stormtrooper | Who could not hit a barn? | Lowest accuracy |
| *Bullet Sponge* | Who soaked up the most damage? | Damage taken per match |
| Top Loose Donators | Who blew up the most? | Deaths per match |
| Friendly Fire | Who shot their own team the most? | Damage to teammates per match |
| Own Goal | Who is their own worst enemy? | Self kills and self damage |
| Sitting Duck | Who got sniped the most? | Times sniped |
| Running on Fumes | Who is always one hit from death? | Share of time at low health |
| Parked | Who moved the least? | Lowest activity among thugs |
| Homebody | Which thug never leaves base? | Time in own base, thugs only |
| Cold Spell | Who had the longest losing run? | Longest losing streak |
| The Hoarder | Which commander sits on the most scrap? | Share of the scrap bar left unspent |
| Second Thoughts | Which commander cancels the most? | Cancelled orders per match |
| Late Bloomer | Who took the longest to upgrade? | Slowest first upgrades on record |

### 4. Specialists

| Label | Question on the card | Ranked by |
| --- | --- | --- |
| *Chris Kyle* | Who is the sniper of the year? | Snipes made, total and per hour, leaving out the five August matches with no snipe data |
| Boots on the Ground | Who spends the most time on foot? | Time on foot, shown as hr:mm:ss |
| Tourist | Who lives in the enemy base? | Time inside the enemy base |
| Grand Theft HoverCraft | Who steals the most ships? | Ships stolen, and steals per hour on foot in the enemy base |
| *The Polymath* | Who flies everything? | Ship variety |

### 4b. By ship, faction and weapon

An overall board hides specialists, so every board that gains from it is also cut by ship, by faction and by weapon. A cut appears only when at least 5 players clear its floor. Each cut has a top board and a loserboard.

| Cut | Covers | Floor | Boards |
| --- | --- | --- | --- |
| Per ship | The most-flown ships: ISDF Scout (32 players qualify), Xypos (23), Scion Scout (21), ISDF Tank (18), Warrior (15), Xares (11), Hedoux (10), Sentry (6). Loadout variants of one hull count as one ship | 1 hour in the ship | Damage per minute, kills per death, hits on players, deaths per hour, most hours in it |
| Per faction, as a thug | ISDF, Scion, Hadean | 10 games on that faction | Net damage per match, accuracy, win rate, most games |
| Per faction, as commander | ISDF, Scion, Hadean | 10 commanded games | Win rate, VSR-C duel record, scrap income, first upgrade, plus each faction matchup |
| Per weapon | Every gun that 5 players clear the floor on (30 in 2026), from Chain Gun and Minigun down to Sniper | 2,000 shots, lower for slow-firing weapons | Accuracy, total damage |
| Weapon pairings | The most-used pairs, such as Chain Gun with Minigun, Burst Gun with Particle Gun, Arc Cannon with Plasma Stream, and Dragon Blast with Shell Gun | 5 games dealing 5,000 or more damage with each, and 3 players clearing that | Damage per game and kills per death in games on the pair, most games on it |

Labels follow one pattern so the list stays short: “Ace of the Tank” and “Menace to the Tank” for ships, “Best of ISDF” and “ISDF’s Burden” for factions, “Master of the Chain Gun” and “Danger to Nobody” for weapons.

Ship and weapon numbers already exist per player per match. A pairing is two weapons used by the same player in the same game. Tying each shot to the ship it was fired from needs an addition to the main pipeline, which phase 1 checks against the raw recordings.

### 5. Commanders

| Label | Question on the card | Ranked by |
| --- | --- | --- |
| The Chair | Who commanded the most? | Games commanded, whole year |
| The Ladder | How did the VSR-C ladder finish? | Final VSR-C standings and best duel records |
| Who Owns Whom | Which commander has whose number? | Head-to-head grid, most one-sided pairs called out |
| *Elon Musk* | Who makes scrap fastest? | Scrap income per minute |
| *Loose Collector* | Who hoovers up the most loose? | Loose collected per match |
| *Conveyor Belt* | Whose factory never stops? | Ships built and their value per match |
| *First Upgrade* | Who upgrades first? | Typical time to first upgrade, plus the fastest of the year |
| Pool Shark | Who grabs pools fastest? | Time to three pools |
| *Puppeteer* | Whose AI units do the most work? | Damage by commander units per minute |
| *Loyalists* and *The Diplomat* | Who commands what? | Faction picks per commander |

### 5b. Opening book

How each commander starts a game, from the build feed. Commander boards use games with build data and the 20 commanded games minimum.

| Label | Question on the card | Ranked by |
| --- | --- | --- |
| Scav Farmer | Who builds the most scavs? | Scavs built in a typical game (median) |
| Scavs Are Optional | Who builds the fewest? | Fewest scavs in a typical game |
| Greedy Start / Lean Start | Who builds the most scavs before anything else? The fewest? | Scavs built before the first other build |
| Fast Hands / Late Bloomer | Who upgrades fastest on average? Slowest? | Average time to first upgrade, both ends |
| Pool Shark | Who takes three pools first? | Average time to three pools |
| Open for Business | Who gets a factory up first? | Average time to first factory |
| First Off the Line | Who fields a combat ship first? | Average time to first combat ship |
| Early Bird | Who cleans up the opening loose? | Loose collected in the opening minutes |
| By the Book / Jazz | Who opens the same way every time? Who improvises? | How often a commander’s opener repeats |
| The Playbook | What does each commander open with? | Each commander’s most common opener: scavs built first, then the next two builds, service pods skipped |

### 6. Rivalries and duos

| Label | Question on the card | What it shows |
| --- | --- | --- |
| *Frenemies* of the Year | Which two players fought each other the most? | The pair with the most damage traded |
| Lunch Money | Which rivalry was the most one-sided? | The pair with the biggest damage and kill imbalance |
| Dynamic Duo | Which pair wins the most together? | Best shared win rate, with a games minimum |
| Cursed Duo | Which pair should stop teaming up? | Worst shared win rate |
| Joined at the Hip | Who is always in the same lobby? | Most games together |

### 7. Maps, factions and gear

| Label | Question on the card | What it shows |
| --- | --- | --- |
| *Map Master* and Map of the Year | Where did we fight? | Most-played maps, and who owns each of the top ones |
| The Long One | Which map drags on? | Longest and shortest maps by typical game length |
| Faction Wars | Which faction won 2026? | Pick share and win rate per faction, and each matchup |
| Gun of the Year | What did we shoot each other with? | Most-used, most damaging, most accurate and least accurate weapons |
| Ride of the Year | What did we fly? | Most-flown ships and the ones lost most often |

### 8. Records of the year (single games, each linked to its match page)

| Label | What it records |
| --- | --- |
| Marathon and Blink | Longest and shortest game |
| Massacre | Most kills by one player in a game |
| One-Man Army | Most damage by one player in a game |
| Dead Eye | Best accuracy in a game, with a shots floor |
| Bad Day at the Office | Most deaths in a game, worst net damage in a game |
| Speed Run and Slow Burn | Fastest and slowest first upgrade |
| Factory Record | Most ships built and most scrap earned in a game |

### 9. Awards night

| Label | Question on the card | What it shows |
| --- | --- | --- |
| The 16 Awards | Who won each match award most often? | One board per award, by count and by share of games |
| Trophy Hoarder | Who took home the most awards? | Total awards per player |
| The Final Ladder | How did the ratings finish? | VSR-C standings, VSR-T order by band, Season 1 podium |

## How it is built

**The numbers come from a new pipeline script.** `scripts/build_wrapped.py --year 2026` reads the processed match files, F9bomber’s sheet games and the rating files, and writes three kinds of file under `data/processed/wrapped/2026/`:

- `community.json`, every stat with its ranked rows, the board list, pair boards, records, maps, factions, gear, awards and final ratings
- `players/<steam64>.json`, one small file per player, so a visitor downloads only their own. A sheet-only name with no Steam id gets `n-<name>.json`
- `index.json`, the player list for the “Who are you?” picker

A stat holds every qualifying player’s value, sorted, with its unit, layer, seat, minimum, pool size and median. A board is one end of a stat with a label and a question. A personal card is one player’s row in a stat. The browser never adds anything up. The work is split across `scripts/wrapped_corpus.py` (loads the match sets), `scripts/wrapped_stats.py` (every number), `scripts/build_wrapped.py` (boards, per-player files, the CLI) and `scripts/wrapped_review.py` (the same numbers as plain-text tables, through `--review`). The script gets its own `WRAPPED_SCHEMA_VERSION`, runs after the main pipeline in the publish workflow, and marks the year final on Jan 1 so 2026 stops changing.

Three stats exist today only in the December ad hoc scripts: time in the enemy base, ship steals and the best/worst-of-the-playerbase scan. The builder takes them over with the definitions already agreed (stolen ship kept 5 seconds or more, swaps count, mirror games judged by location).

**The page is a new, separate front end.**

| Piece | Path |
| --- | --- |
| Year page | `wrapped/2026/index.html` |
| Forwarder to the newest year | `wrapped/index.html` |
| Styles | `css/wrapped.css` |
| Story engine, card layouts, picker, poster | `js/wrapped/*.js` |
| Labels, questions and joke lines (three variants each, chosen by a fixed seed) | `js/wrapped/copy.js` |
| Custom icon set, one per label | `wrapped/icons/*.svg` |

A 2027 page later needs only a new folder and a pipeline run.

**Per-player links.** `scripts/generate_wrapped_pages.py` writes one small stub per player at `wrapped/2026/<slug>/index.html`, the same way player profile pages are generated. Each stub carries its own preview title (“Sev’s 2026 Wrapped”) for Discord and loads the same page code. Slugs are the ones player pages already use.

**What it keeps from the main site:** the data location helper (`js/data-root.js`), the followed-player setting (`vt.who.v1` and its change event, so picking yourself here also sets it everywhere else), links to player and match pages, and the credits for VTrider’s statsgate and F9bomber’s ledger.

**What it drops:** Bootstrap, the theme system, the shared top bar and Chart.js. Charts are hand-drawn SVG and canvas so every one can animate. The styling rule (Bootstrap first, theme tokens only) gets a written exception for `wrapped/`, next to the existing one for `elo/analysis/`. The no-CDN rule stays: everything is vendored.

**Vendored additions:**

| What | Why | Licence |
| --- | --- | --- |
| anime.js 4.5.0 | Timelines, staggered reveals, count-ups, SVG line drawing | MIT |
| three.js r170 (already in `vendor/`), plus its fat-line addon | Ship schematics, drawn as line art | MIT |
| Big Shoulders Stencil, Big Shoulders, Martian Mono | Stencil-cut numerals, poster labels and a data face | SIL Open Font Licence |
| Hand-drawn SVG icons | One per label, no icon font | Ours |

GSAP is the other animation candidate. It is free to use but ships under its own licence instead of an open-source one, so anime.js is the default.

**Checks.** A gate script recomputes a sample of cards straight from the processed files and fails on any mismatch. The page is checked in a real browser at phone and desktop sizes, with motion on and off.

**Docs.** The agreed plan is saved as `.cursor/plans/wrapped_2026.plan.md`. The developer guide, data dictionary and project overview each get a Wrapped entry.

## Build phases

Each phase ends with something Sev can look at, and each is its own pull request.

1. **Numbers first.** Write the builder and the JSON files. Sev gets plain tables of every community board and of his own cards to sanity-check before any design work. Cards whose numbers look wrong or dull are cut here. This phase also checks whether the raw recordings can tie each shot to the ship that fired it, for exact weapon pairings.
2. **Look check.** Three real cards in the Debrief style with real numbers: the title screen, a ladder rail and a redacted loserboard, plus one ship schematic. Sev says yes or redirects before the rest is built.
3. **Story engine and Your 2026.** Navigation, the instruments, the “Who are you?” picker, the faction skins, the personal story, per-player links and the service record.
4. **The community’s 2026 and board mode.** All boards, records and awards, plus the browsable grid and per-card links.
5. **Finish.** Optional sound, the Discord preview image, links from the main site, docs, the gate script, and a pass on phones and on slow machines.

## Revision 1: Sev’s review of the first preview

Written 2026-12-23, after Sev walked the preview: the first screens and Your 2026. His notes on the community story come later. Sev approved the build the same day with one change (section 2: sheet games still count until 31 December), and it is built; “Revision 1: what was built” below says what landed and what still waits on him. Where a note names one card, the same rule is applied to every card and board it fits, as he asked.

### 1. Wording rules

| Never | Say instead | Where it shows today |
|---|---|---|
| pilots, for people | players | Title count, roll call, the picker, “of 24 pilots”, board questions, the poster |
| the chair, in the chair | command, commanding, as commander | The chapter “The chair”, Chair or Cockpit, The Record, Duel Sheet, the board “The Chair”, the board-mode filter, about 50 lines |
| cockpit, taking orders | thug, thugging, as a thug | The role card, Clocked In |
| giving orders | commanding | The role card |
| hours in the fight | hours played | Title |
| Recorded 3v3 to 5v5 | 3v3s and up | The scope tag, in 36 places |
| fly, flew | drive, drove | Ride cards, The Polymath, ship boards |
| rounds | shots | Gunner, the accuracy loserboard |
| parole | a visa line | Clocked In |

“Pilot” stays only for the unit on foot (No Witnesses, sniping).

New names and lines:

- Chair or Cockpit becomes **Command or Thug**: “Do you command or thug more?”, “You thugged in 70% of your games.”
- “Record in the chair” becomes “Record as commander”, beside “Record as a thug”.
- The chapter “The chair” becomes “Commanding”. The board “The Chair” becomes “Most Commanded”.
- “Who spent the most hours in a cockpit?” becomes “Who played the most hours?” “How much of 2026 did you spend in a cockpit?” becomes “How much did you play in 2026?”
- “X games. Here is what you did with them.” becomes “X games. Here’s how they went.”
- “How many rounds did you send?” becomes “How many shots did you fire?” “What did you fly?” becomes “What did you drive most?”
- Very active players: “Your visa is stamped and certified.” Rarely seen players: “Your visa is about to expire.”
- Your own cards speak to you: “This is also the ship you rank best in.” On a link page someone else opens, the line uses the name.

Every line gets re-read against its stat so it is true of the number. Sitting Duck’s “that is a lot of walking” becomes “Watch your head.”

Kept unless Sev says otherwise: the board names “Desk Job” and “Front-Line Boss”. They are labels, not words for the role.

### 2. Final, not preliminary

Sev’s choice (2026-12-23): build it, and keep counting community-sheet games until 31 December. So the year is not frozen early.

- The PRELIMINARY stamp and “Freezes 01 Jan 2027” go. Until the year ends the title card, the end card and the saved poster say “On file through 4 Dec 2026”, the date of the newest game counted, with no stamp.
- From 1 January the builder marks the year `final` and the same places carry a FINAL stamp. The page reads `final` and `corpus_latest` from `community.json`, not the browser’s clock.
- The pipeline keeps rebuilding 2026 until 7 January as before, so sheet games entered late still land. Recorded games stopped on 20 November.

### 3. Finding your way

- **Next and Previous buttons** on the right and left edges, in the card’s colour: an arrow with the word on a desktop, the arrow alone on a phone. Keys, taps and swipes keep working. The “← → or tap” hint goes.
- **Contents.** A Contents button in the top bar opens the current story as a list by chapter, every card a link, with the other story and “Every board” at the bottom.
- **The way back from boards.** Board mode gets a pinned “← Back to” button naming the card it was opened from. Opened from a direct link, it leads to the start of the community story.
- **The player’s name, pinned.** On Your 2026 and on every link page the top bar carries the player’s name and faction logo beside “VSR // 2026 DEBRIEF”. The community story shows “The whole community” there.

### 4. Card by card, Your 2026

| Card | Change |
|---|---|
| Title | No Preliminary stamp. “Players”. “Hours played”. |
| Cover | “X games. Here’s how they went.” |
| Clocked In | New question, visa lines. |
| Home Turf | Map names in full: the name column is sized to the longest name and wraps to a second line, never an ellipsis. A “W/L” header. Three records per map: overall, as commander, as thug, with a dash where there are no games. The builder adds the per-role map records. |
| Command or Thug | Renamed and reworded (section 1). |
| The Record | Three rows: as commander, as a thug, combined, each with its win rate. |
| The Grim Reaper, Gunner, Chris Kyle | Lead with the rate (section 5). |
| Sitting Duck | “Watch your head.” Warm colour. Per match first. |
| Your ride | “What did you drive most?” The top three ships with hours. Time on foot never counts as a ship, here or on the ride-of-the-year card, The Polymath and the ship boards. |
| Weapon pairing | Only pairings a ship can carry (section 7). |
| Big Spender / The Hoarder | Redrawn and reworded, below. |
| Every card | Scope tag reads “3v3s and up”. |

**What “idle” meant on Big Spender.** The number is the share of your scrap capacity that sat unspent, averaged over each game you commanded (scrap in the bank divided by the most the bank could hold). “Idle” meant unspent. The bar lit F9bomber’s share, about a quarter, and marked the median commander at 36%, so he banks less than most, which is the good end. The end labels “Spent” and “Bar full” made it read like a progress bar. New version: “How much scrap do you leave unspent?”, the unit “of your scrap capacity sat unspent, on average”, a bank bar with two named markers, YOU and MEDIAN COMMANDER, ends marked EMPTY and FULL, and a note that lower is better.

### 5. Rates before totals

Where a card is about skill or habit it leads with the per-match or per-minute number and shows the total beneath, so a player with 200 games does not win on volume. Cards about showing up keep their totals.

| Card | Leads with | Also shows | Number |
|---|---|---|---|
| The Grim Reaper | Kills per match | Total kills | On file |
| Gunner | Shots per minute | Shots per match, total shots | Per match is new |
| Chris Kyle | Snipes per match | Total, per hour | New |
| Sitting Duck | Times sniped per match | Total | New |
| Grand Theft HoverCraft | Steals per match | Total | New |
| The Closer, First Blood | Per match | Total | New |
| Pod Goblin | Pickups per match | Total | On file |
| Roadrunner | Distance per minute | Total distance | On file |
| Trophy Hoarder | Awards per game | Total | On file |

Totals stay the point on Clocked In, The Veteran, Most Commanded, the streaks and Iron Man.

The community story’s podium cards follow the same rule. The total boards stay in board mode. Rate boards keep their 20-game minimum, so three good games cannot top one.

### 6. Colour by meaning

- **Lowlights are warm:** the red-orange already in use, plus a new amber. **Highlights are cool:** the blue already in use, plus a new green and a new violet. Neutral cards (title, calendar, contents, the board list) stay bone.
- The shutter between cards takes the incoming card’s colour, so a lowlight arrives in orange or red.
- This replaces the faction skin, which drew every personal card in the player’s faction colour. That is why F9bomber’s Sitting Duck was blue. A player’s faction is shown by its logo and name instead.
- One exception: charts that set the three factions against each other keep the three faction inks, because there the colour is the faction.
- Cards that are neither (The Record, Command or Thug) stay bone.

### 7. Weapon pairings that can exist

- Today a pairing is two weapons the same player used in the same game. That gives 13 pairings, and 4 of them cannot be carried together because both weapons take the same hardpoint type: Chain Gun + Minigun (the most common one, 464 games), Burst Gun + Particle Gun, Particle Gun + Slicer, Arc Cannon + Plasma Stream.
- New rule, the Weapons Lab’s weapon switch: two weapons on different hardpoint types that one ship the player drove in that game can carry together. Hardpoints come from the ship’s ODF, with the mount rule the Lab uses. Combat and assault versions of one weapon count as that weapon, not as a pairing.
- Mortars stay out of pairings, as in the Lab’s switch planner. Say so if Blast + MDM Mortar should count.
- Sev’s examples are the test cases: Chain Gun + TAG Cannon, Dragon Blast + Burst Gun, Blast + Chain Gun.
- The loadout boards and the personal pairing card read the same list. This supersedes the earlier “keep same player, same game” choice.

### 8. Models and faction logos

- A card about a ship shows that ship. A card where the model is decoration takes the next one from a rota for the player’s faction (Assault Tank, Rocket Tank, Mortar Bike, Missile Scout, Walker; Warrior, Lancer, Titan, Mauler, Sentry; Xares, Hedoux, Zeus, Locust, Krahanos; plus buildings), and no model repeats in a story until the rota is used up. The ISDF Scout appears only where it is the subject.
- Sparse cards such as Gunner get a decorative model.
- **Faction logos:** the three SVGs Sev pointed to on bz2stats.us, cleaned, reduced to one ink and vendored. Used beside the pinned name, on the cover, the faction cards, the ride cards and the poster. The build session cannot reach bz2stats.us until it is allowed; a card asks for that.

### 9. Sound and music

- The three synthesized noises go.
- **New effects, space-menu style:** soft tonal blips for next and previous, a rising two-note for a highlight card and a falling one for a lowlight, a low confirm under a stamp, light ticks under a rolling counter, an airy sweep at a chapter change. Quiet, with a short tail.
- **Audition first.** Claude cannot hear its own output, and the first set missed. So two or three candidate sets go on a private audition page with a play button per sound, Sev picks one by ear, and only that set ships. The game’s own menu sounds can be one candidate if Sev opens `bz2r_res\audio` the way he opened the music folder.
- **Music.** The folder holds 11 tracks of 1:56 to 2:56, 22.6 MB in all (`cdaudiotrack2` to `13`; track 11 is a one-second stub). They go to `data/audio/music/`, beside the 847 game sounds the site already serves. Music has its own switch next to Sound and stays off until the visitor turns it on; nothing downloads before that. It plays low, changes track at each chapter (every five to seven cards) with a two-second crossfade, runs in a fixed order per story, and pauses when the tab is hidden.
- Two notes. The soundtrack belongs to the game’s publisher; the site already serves the game’s models and sounds, so this is the same kind of use, and it is Sev’s call. Browsers without Ogg Vorbis get an MP3 copy of each track.

### 10. Order of work and open points

1. Wording, the Final stamp and the copy pass (no data change).
2. Builder: the new per-match numbers, map records by role, top three ships without time on foot, the pairing rule, closing the year. Rebuild the files and run the gate.
3. Colour by meaning and the matching shutter.
4. Next and Previous, Contents, the way back from boards, the pinned name.
5. Model rota and faction logos.
6. The sound audition page, then the chosen effects and the music.
7. Both stories walked on desktop and phone, all 64 link pages, all 291 boards, the preview refreshed. Everything lands on PR 59, which is still unmerged.

Open points, each with the default that will be built unless Sev says otherwise:

| Point | Default |
|---|---|
| Does the freeze cover community-sheet games too? | Answered by Sev: no. Sheet games count until 31 December, then FINAL. |
| Mortar pairings | Left out. |
| Meaning colours replace the faction skin | Yes, faction shown by logo. Sev then asked for colour on every card; see Revision 2. |
| Game soundtrack on the public site | Yes, off until switched on. |
| “Desk Job” and “Front-Line Boss” | Kept. |

Sev’s notes on the community story are applied when they arrive. The rules above are applied there now.

## Revision 1: what was built

Built 2026-12-23 on PR 59, all ten sections.

- **Wording.** Both stories, board mode, the picker, the poster, the link preview picture and the docs. `scripts/check_wrapped.py` now fails on the banned phrases.
- **Dates.** “On file through …” until the builder marks the year final, then FINAL (section 2 as amended).
- **Frame.** Next and Previous on the edges, a Contents panel, the player’s name and faction logo pinned in the top bar, “Back to <card>” in board mode.
- **Cards.** Home Turf is a table with W/L overall, as commander and as a thug, and no cut-off names. The Record shows both roles and the two together. The ride card lists the second and third most-driven ships. Big Spender is a scrap bank with two named markers and “lower is better”.
- **Rates first.** Per-match boards hold the plain ids, totals are “…, all year”. 301 boards in all (321 after Revision 3, 327 after Revision 4).
- **Colour.** Three new inks (mint, violet, amber). Highlights cool, lowlights warm, the shutter matches.
- **Loadouts.** Thirteen pairings, each one a ship can carry. The gate checks every pairing against the hardpoint data.
- **Models and logos.** The bz2stats.us faction logos as flat paths. Bare cards and the cover take a model from a rota; the ISDF Scout only appears where it is the subject.
- **Sound.** Three synthesized sets (Glass, Holo, Console) went on an audition page. Sev picked Glass; the other two are deleted.
- **Music.** The 11 tracks in `data/audio/music/` (OGG plus MP3), its own switch, off by default, next track at a new chapter.

Waiting on Sev: whether the music level is right, and his notes on the community story. The open defaults in section 10 stand until he says otherwise. Not checked by ear, on a real phone, in Safari or in Firefox.

## Revision 2: colour on every card

Sev, 2026-12-23, after the Revision 1 preview: the warm and cool change had "removed a lot of color". About half the cards had gone bone (12 of 25 in his story, 15 of 39 in the community story). His rule: no card is colourless, a mix of cool colours on every neutral card, warm only on lowlights, and more cool colours than the first few are welcome.

Built the same day:

- Seven cool inks: ISDF blue, Scion lime, purple, teal, green, violet, mint. Teal, green and purple are new. Two warm inks: red-orange and amber.
- A lowlight is warm. Every other card is cool, highlight or not; a highlight is marked by its tag and stamp.
- Colours are dealt in story order, so no card repeats its neighbour's. 1,200 cards across the 64 link pages and the community story were checked for that.
- The Xares file and Faction Wars are no longer red. Inside charts the factions keep their own colours.
- The cover and the saved poster keep the player's faction colour (Sev's choice on the card). That is the one place a Hadean player sees red on a neutral card.
- The title, the picker, board mode and the end card have a colour. In board mode loserboards are warm and the rest cool.
- The gate fails if any card is given bone as its colour.

## Revision 3: Sev's content notes

Sev, 2026-12-23, in the project chat. Built the same day (`WRAPPED_SCHEMA_VERSION` 3, 321 boards).

| Sev asked | Built |
|---|---|
| "Welcome to the playedathon" in place of "Zero excuses", on its own line, in another colour | Title card and `og.png`: the count line in teal, the welcome in lime. The title head is now a size container so the card fits any window. |
| What does a visitor with no player set see, and a way to test it | Nothing changed on the page (the title button reads "Your 2026" and opens the picker). The preview got a "see it as a new visitor" switch; it is not in the repo. |
| "Tardigrade" for "hard to kill", not Cockroach, with a tooltip | The Tardigrade on the card and the board (`tardigrade`), with a "?" that opens a note on water bears. |
| The Closer should count actual kills, the last hit on a kill others assisted, not only match-ending kills | The Closer is last hits on shared kills, per match, with the year's total. Game-ending kills moved to a new board pair, The Last Word, and stay on the card as a row. |
| Split Pod Goblin: service pods on their own, powerup crates on their own with what was picked up | Pod Goblin is service pods only. Crate Expectations is the crates card and board pair, with the player's favourite crates. A community card lists each crate type with who took the most, and 15 crate types have a board each. |
| Opening Book: nearly everyone opens the same way, so show the amounts: opening scavs, early extractors, early loose | The card leads with scavs built before anything else (average, fewest to most), then extractors by 4:00, loose scrap by 4:00, three pools, first factory, first combat ship. New boards Land Grab, Slow Roll and Sleeping In; By the Book and Jazz are gone. The community Playbook is a table of the same numbers per commander. |
| "Grand Theft HoverCraft", not HoverTank | Renamed everywhere. |

Claude's readings, to confirm with Sev: the Closer counts a kill only when somebody else has an assist on it, so it does not repeat The Grim Reaper; "early" means the first four minutes, the site's own opening window; the site's per-match Pod Goblin highlight (`process_stats.py`) is unchanged, because splitting it there is a pipeline change with a `PIPELINE_VERSION` bump.

## Revision 4: Sev's second batch of content notes

Sev, 2026-12-23 17:15 UTC, in the project chat. Built the same day (`WRAPPED_SCHEMA_VERSION` 4, 327 boards).

| Note | Built |
|---|---|
| A card on "Movemint": who is the most mobile on average | Community card and board `movemint` on the average Movemint score (the match dashboard's activity score, 0 to 100), in the mint ink. Distance per minute and distance for the year sit beside it (`movemint_dist`, `movemint_total`). The personal card is renamed Movemint and ranks the same score. The old Roadrunner board is this board. |
| The Calendar: most monthly dips are collection gaps | The builder marks months where the recorder covered under half the days. The card hatches them, says so in the headline and prints the dates in the note. |
| Say whether kills are all kills or player kills | The Grim Reaper says "players and AI together" and prints the player share. New boards for players only and AI only. Fourteen boards carry a sentence on what they count (`COUNTS`). Personal Grim Reaper and Sharpshooter cards show the split. |
| The counter sound falls while the number rises | The tick now climbs from 1,000 Hz to about 1,500 Hz. |
| Sharpshooter: a higher games minimum | 40 games as a thug (`MIN_ACC_GAMES`) for both accuracy boards. The card prints the share of each player's hits that were on players. |
| Winner's Circle: combined, commanding, thugging; drop "annoying" | A table with all three. The line ends "First pick." |
| "Couldn't shoot shit" is too harsh | "Shooting the sky: the lowest hit rates of 2026." Stamp "Warning shots". The gate bans the old line. |
| "Top loose donators", never "Scrap Metal" | The deaths loserboard is Top Loose Donators, the personal lowlight is Loose Donator, stamp "Donated". The gate bans "scrap metal". |
| Losing streak stamp | "Adopted". |
| Boots on the Ground: thug, commander, combined | A table with all three, plus two new boards. |

Claude's readings, not confirmed by Sev: Movemint means the site's own Movemint score, not raw distance. The 40-game floor is Claude's number. January to March are hatched too, since no recorder existed yet.

## Revision 5: The Last Word and the opening measures

Sev, 2026-12-23 18:02 UTC: game-ending kills get their own card, defined as kills on a Factory or Recycler that end a game, and not every game has one because many end on a forfeit. The opening should rank small differences (starting scavs, fastest plant, time to upgrade, how quickly to three pools) and the four-minute window can move if it gives repetitive data.

| Note | What was built |
|---|---|
| The Last Word | Before: the killer of the storyline block's last Recycler or Factory kill, in any game with a winner, however long before the end that kill happened (125 games, storyline recordings only). Now: the last enemy kill on a Recycler or Factory, only when the recording ends within 60 seconds of it, read off the kill feed of every recording. 166 of 303 recorded 3v3s and up have one; 18 were landed by an AI unit and credit nobody. A community card after Movemint, a personal card when it is a highlight, and the note on the card and boards says what counts and how many games had one. |
| Opening | The count of extractors by 4:00 is gone (2.5 to 3.7 across commanders; longer windows were flatter). In its place: First Plant and Late Plant (average time to the first extractor), Pool Shark and Slow Roll (average time to three pools). The Playbook table reads scavs first, first extractor, three pools, first upgrade, loose by 4:00. Loose scrap keeps the four-minute window because it separates commanders well (and comes from the main pipeline). |

`WRAPPED_SCHEMA_VERSION` 5. Claude's choices, to confirm with Sev: the 60 second window; a kill by an AI unit ends the game but credits no player; the Last Word ranks by share of games, with the year's count beside it.

## Revision 6: weapon combos from the recordings only

Sev, 2026-12-23 18:38 UTC: "lets make the definitions/rules stricter. we want to focus on weapon combos used by players based only on real data. never assume. a blast+minigun mention means someone likely had an isdf tank with blast and minigun equipped and the data shows them using both together to do damage." He named the combos he expects (Dragon Blast + Burst Gun on the Xares, Dragon Blast + Shell Gun, Chain Gun + MDM on the Tank, Arc + Gauss on the Warrior, Laser + Shadower on the ISDF Scout) and asked that the data show which combos are most common and who does the most damage with each.

Before: a pair counted when one player did 5,000 damage with each weapon anywhere in the same game and had driven a hull with both hardpoint types for 30 seconds. That put a Scout's Minigun and a Tank's Blast on one ship that never existed.

Now (`scripts/wrapped_loadouts.py`, a one-shot over the raw recordings like `wrapped_hits.py`): the recorder samples every player's ship 20 times a second and stamps every shot and damage event with a tick. A weapon is known to be on a ship from its first shot to its last in one unbroken stay in that ship. Two weapons on different hardpoint types whose spans overlap were mounted together, and the combo's damage is what each did inside the overlap. A game counts when each did 2,000 or more there. Mortars now count as a hardpoint, so Chain Gun + MDM can show.

| Combo | Ship | Player-games | Players |
|---|---|---|---|
| FAF Msl + Minigun (the stock Scout) | ISDF Scout | 205 | 28 |
| Blast + Chain Gun | ISDF Tank | 202 | 30 |
| Blast + MDM Mortar | ISDF Tank | 120 | 25 |
| Chain Gun + MDM Mortar | ISDF Tank | 113 | 27 |
| Laser + Shadower Msl | ISDF Scout | 113 | 21 |
| Arc Cannon + Gauss Gun | Warrior | 92 | 23 |
| Burst Gun + Dragon Blast | Xares | 88 | 17 |
| Dragon Beam + Shell Gun | Hedoux | 58 | 19 |
| Chain Gun + Shadower Msl | ISDF Scout | 39 | 14 |
| Combat Laser + Particle Gun | Xares | 35 | 10 |
| Dragon Blast + Shell Gun | Xares | 34 | 7 |

The three pairs Sev questioned: Minigun + Shadower went from 232 player-games to 6, Blast + Minigun from 145 to 0, Gauss + Plasma Stream from 60 to 0. None has a board now.

What the recordings cannot show: nothing logs what is mounted, so a weapon that never fires is invisible and the counts are lower bounds. The kill feed does not name a weapon, so the kills-per-death board per combo is gone rather than guessed from whole-game kills. Each combo keeps two boards, damage per game and most games. 311 boards, `WRAPPED_SCHEMA_VERSION` 6. The scan's per-weapon damage totals match the match files within 0.2%.

Claude's choices, to confirm with Sev: the 2,000 damage floor; stock combos such as FAF Msl + Minigun are listed like any other; a combo names two weapons even when the Tank carried three.

## Revision 7: sound on by default, the mine stamp, the first-visit note

Sev, 2026-12-23 19:47 UTC: "can we have sounds and music on by default. For our STAMP sound can we use the mine drop/fire sound for the Prox Mine." Then, 19:51 UTC: "add a prompt on first load that simply states the page has sound and that it can be turned off with the small buttons at the bottom. The prompt should only have an OK button to acknowledge which consequently will also allow us to start the sound".

- Sound and music are on unless the visitor has switched them off. The switches still remember their setting.
- The stamp is `mmine01.wav`, the `fireSound` of the Prox Mine (`gproxminvsr.odf`) in `data/odf.min.json`. The synthesized stamp stays as the fallback while the file loads or if it cannot.
- A first visit opens on a note: "This page has sound. Sound and music play as you go. The two small buttons at the bottom of the page turn them off." One button, OK, which is also the press the browser needs before it plays anything. Keys, the wheel and swipes do nothing behind the note.

Claude's choices, to confirm with Sev: the note shows once per browser, not on every visit (later visits start sound on the first tap or key); it does not show when both switches were already off; Escape closes it too.

## Revision 8: the Scion Warrior's ship file

Sev, 2026-12-23 20:49 UTC: the hangar has a card for the ISDF Tank and the Xares "but nothing for the Scion Warrior", add it "with all the same stats", put "Hadean" before Xares, and change "blows it up the most" to wording that says deaths.

The two ship files were the two ships Sev named as examples in the first review; nothing in the data kept the Warrior out. The hangar now has one per faction's tank, in order ISDF Tank, Scion Warrior, Hadean Xares, each named with its faction. The deaths line reads "Dies in it most".

## Revision 9: the Sonic Wave caveat, and kills per death with no deaths

Sev, 2026-12-23 22:04 UTC: Domakus is probably last on Warrior damage because he uses the Sonic Wave, "a weapon that does zero damage" and "isn't even trackable in the stats yet". Add a disclaimer to the Warrior that missing data on weapons like it hurts the rankings. Also: "does mort really have 29 kills per death in the warrior? Verify".

- **What the recordings show.** All 390 recordings were scanned. No shot and no damage event names the Sonic Wave: the weapon has no ordnance, so the recorder has nothing to log. The same cannon's other mode, the Sonic Blast, is logged (1,383 shots all year). Domakus fired it in each of his six long Warrior games, 447 shots, the most of anyone, so the recordings do show he had the Sonic Cannon mounted. How much he used the Wave cannot be read.
- **The caveat.** `SHIP_CAVEATS` in `build_wrapped.py` holds one sentence per ship. The Warrior's goes on its damage and kill boards (`counts`), its ship file, and any player's own Warrior card (`gear.ships[].caveat`).
- **mort's 29.00.** Real, and it is 29 kills against no deaths: three games, 1 hour 35 minutes in a Warrior, 11 of the kills on players. The stat divides kills by at least one death, so no deaths printed as "29.00 kills per death". Ship kills-per-death rows now carry both counts (`k`, `d`); a row with no deaths reads "29 kills, no deaths" on the ship file and the player's card, and every row on the board lists its kills and deaths. The ranking is unchanged. It is the only such row in any ship board.

## Revision 10: ship board minimum, faction names, the Domakus exception, Peacekeeper

Sev, 2026-12-23 22:20 to 22:33 UTC, five short notes.

- **Kills per death needs two hours in the ship** (it was one), on every ship. Sev agreed a run as short as mort's hour and a half should not top the board. Leaders now: Scion Warrior Vivify 18.67 (112 kills, 6 deaths, pool 8), Hadean Hedoux Darkvale 14.56 (it was Vivify, 34.00 on 1.8 hours), ISDF Scout Muffin 3.37, Scion Scout Vivify 1.65; ISDF Tank, Hadean Xares and Hadean Xypos keep their leaders. The Scion Sentry has two players at two hours, so its kills-per-death board is gone (310 boards). Damage a minute, deaths an hour and hours still need one hour.
- **Faction names everywhere.** Every ship label names its faction, on the ship table, the boards and players' own cards.
- **The stock Scout combo stays.** Sev first agreed to take FAF Msl + Minigun off the combo board, then said it "can stay in actually. It's the starting combo and worth seeing data for it". Nothing changed.
- **Domakus and the Warrior.** Sev: omit the Warrior from his "Stay Out of That One" card, and "ignore domakus for the least damage in warrior for community board. Use whoever is next". He is left out of the Warrior's damage-a-minute ranking (both ends, the board says so) and the Warrior can no longer be his worst ship. The lowest spot is now HappyOtter, 1,076 a minute. His next ship down is the ISDF Tank, where he is 4th of 18 on damage, so no ship fits the card and it drops out of his story.
- **Menace is renamed.** Ace and Menace are the two ends of one ranking, damage a minute in the ship. Sev asked for "Pacifist or something like that"; "The Pacifist" already names a personal card (least damage to players per match), so the board is "Peacekeeper of the <ship>" and asks "Who does the least damage per minute in the <ship>?".

## Revision 11: Sev's notes on the personal cards (built 2026-12-24)

Sev's 23:45 UTC notes (2026-12-23) on a player's own cards, approved with "Yes, build all of it".

| Note | Built |
|---|---|
| Loose Donator: "a killfeed regular" | The low-end line reads "{place} of {pool} at staying alive. A killfeed regular." |
| The Record: "you win about half the time" | The middle line reads "{w} and {l}. You win about half the time." |
| Split Demolition Crew | Two cards and three boards. **Pool Hitter**: enemy extractors destroyed per match, with damage to extractors as a side board. **Base Hitter**: damage per match to every enemy building that is not an extractor. The split comes from the raw recordings, since a match file has one number for all building damage. April's recordings do not name the building hit and are left out of the two damage boards. Demolition Crew and Repo Man are gone. |
| Scouts always top the most-driven card | Every game starts in a scout, so the card now features the **ship of choice**: the most-driven ship that is not a starting ship (30 minutes or more). The starting ship and the next most-driven are printed beside it. The community table marks the three starting ships and its headline names the most-driven of the rest. |
| Weapon of Choice: totals follow games played | Each weapon shows **damage a minute** and the player's place on it, beside the total. A minute counts while the weapon is in use: first shot to last shot in one stay in a ship. The weapon boards rank the same number (30 minutes in use to qualify) in place of total damage. |
| "Hoover" is unclear | Left It Lying / the loose scrap card says "loose scrap your team collected, in a typical match as commander". |
| Every card's subtext must say what it measures | One plain sentence per stat, card and board, kept with the copy and printed first in the card's note. `check_wrapped.py` fails when one is missing. Before: 15 of 84 card types printed no note. After: none. |
| The Duel Sheet | Renamed **Command ELO**. |
| Worst in the Playerbase names | Every stat has a full name ("enemy extractors destroyed per match", "scrap lost to cancelled builds, per match"), the seat is spelled out ("while commanding"), and long names wrap instead of being cut. Extractor kills and building damage are no longer listed as a commander's lowlight. |
| Apply to highlights too | The same names and sentences feed Best in the Playerbase, every ranked card and every board. |
| All "Who were you in 2026?" labels | The verdict takes the label of the board the player places best on, so the list is the board labels (both ends). Pool Hitter and Base Hitter replace Demolition Crew and Repo Man in it. |
| A small button to save a card as a PNG | **Save card**, beside Sound and Music. It saves the card on screen at twice its size, without the buttons, with the page's address in their place. Uses html-to-image 1.11.13, vendored (20 KB). Checked in Chromium at desktop and phone sizes; Safari and Firefox are not checked. |

Claude's choices, for Sev to overrule: the low-end labels "Pools Left Alone" and "Building Inspector"; the 30-minute floors for ship of choice and weapon damage a minute; "(starting ship)" on the community table; leaving the extractor and building stats off a commander's Worst list.

`WRAPPED_SCHEMA_VERSION` 7. 303 boards.

## Revision 12: Sev's notes on the community leaderboards (built 2026-12-24)

Sev's 00:24 UTC notes (2026-12-24) on the community deck, approved with "Yes, build all of it".

| Note | Built |
|---|---|
| The Veteran: "model citizen" | "{name}: {v} games. Model citizen." |
| The Bully: "hands rated E for everyone" | "Hands rated E for everyone." |
| Sharpshooter: PvE and PvP, then combined | The top five show three numbers each: shots that hit a player, shots that hit an AI unit or a building, and the two together. Each is a share of every shot fired (`acc_pvp`, `acc_pve`), because a miss has no target. judgeguns: 11.6%, 63.0%, 74.5%. A player's own Sharpshooter card shows the same two parts. |
| "Top loose donators = tax write-offs" | "Blew up {v} times a match. Top loose donators = tax write-offs." |
| Grand Theft HoverCraft: raise the minimum | 40 games with position data (`MIN_STEAL_GAMES`), the same bar as the accuracy boards. Lamper (31 games), dd, Cyber, sponge, blue, The Wanderer and Totokomo leave; pool 19; Sev leads at 0.11 a match. |
| Crate Expectations: "X of them were chain gun" | "{total} crates picked up. {n} of them were {top}." |
| Ride of the Year: scouts always top | "{hours} hours in the {ship}. Nothing comes close, obviously." Under the table: "Every game starts in a scout. The ships people chose: ISDF Tank (71 hours), Hadean Xares (44 hours) and Scion Warrior (42 hours)." |
| Hero and Passenger: averages or totals? | Averages per match. The cells read "net a match" and the note says so. |
| The Armoury: low match counts | A gun's boards rank the players who fired it in 20 games or more (`WEAPON_MIN_GAMES`); damage a minute also needs an hour in use. tom, The Wanderer, Lamper, appel, Zack and Infinity leave. Twelve guns keep a damage board; nine rarely used guns have none. |
| The Armoury: prefer damage a minute | Columns are Gun, Shots, Most damage a minute, Runner-up, Best shot. Worst shot is gone from the card. |
| The Armoury: powerup crate wireframes | The card draws the crate of the gun that did the most damage. Crate Expectations draws the crate of the most picked-up type, and a player's Weapon of Choice, Barn Door and Crate Expectations cards draw theirs. Models come from the powerup ODFs. |
| Loadouts: skip the stock combo | The headline goes to the most run combo that is not a hull's stock pair: "Blast + Chain Gun: 204 games. The combo of choice." FAF Msl + Minigun stays on the table, marked "stock loadout". |
| "Matches", never "duels" | Everywhere a visitor reads: the ladder, Command ELO, Bogey Commander, board notes. The gate's wording check now fails on "duels". |
| The Playbook: "fast upgrade" | The board is Fast Upgrade and the personal line ends "Fast upgrade." |
| What is the scrap card? | "Which commander leaves the most scrap unspent?" It ranks how full the scrap bank sat on average. The headline names the leader and the middle commander's number, and the card lists three, not five. |
| Records: "85 what?" | Every plate prints its unit under the number ("kills, any target", "damage dealt minus taken"). The gate fails a record without one. |
| bombgen02.wav at the end of both slideshows | Plays when the visitor walks forward onto the last card of either story, under the Sound switch. |

Claude's choices, for Sev to overrule: "On players" / "On AI and buildings" as the column names (PvP / PvE on a phone); the Armoury's crate is the gun with the most total damage, which is the Chain Gun, the same crate as on Crate Expectations; "The combo of choice"; Xares and Hedoux stock pairs are also marked stock; the sign-off sound replays each time the last card is reached.

`WRAPPED_SCHEMA_VERSION` 8. 264 boards.

## Phase 5: what the finish built

Written 2026-12-23.

- **The stats pipeline keeps Wrapped current.** `process_stats.py` calls `build_wrapped.run()` at the end of every run. It rebuilds the numbers, the terrain plates and the link pages for every open year, and never deletes a file. A year is open from 1 January to 7 January of the next year (UTC); after that its files are frozen and `community.json` says `final`. The seven days of grace are Claude’s choice, so games played on 31 December still land. The end card’s note follows `final`.
- **Publishing knows the Wrapped files.** `scripts/ci_uploads.py` lists them as pipeline outputs and checks every link page against the year page. The step also runs without the models folder, which the workflow does not check out. Tested with a real local pipeline run; the GitHub workflow itself could not be run from the build session.
- **`wrapped_hits.py` stays manual.** The accuracy top-up takes about 90 seconds and is a calibration, so the pipeline does not run it. Its file is committed.
- **Gate.** `python scripts/check_wrapped.py --year 2026` recounts headline numbers straight from the processed files, compares the committed files with a fresh build, and checks boards, link pages, the VSR-T rule, the publish rules, the game models and the link preview.
- **Link previews.** The year page and every link page carry their own address, title and description. One picture per year, `wrapped/2026/og.png`: the stencil year, the terrain plate and a tank of each faction as line drawings, with no count that could go stale. `scripts/build_wrapped_og.mjs` draws it from `scripts/wrapped_og.html`.
- **On the site.** Players > Wrapped on every page and both stub templates (`PLAYER_TEMPLATE_VERSION` 37, `MAP_TEMPLATE_VERSION` 27), going to `wrapped/`, which forwards to the newest year. `noindex` is gone. The home page has no banner; that is a design choice left to Sev.
- **Sound.** A Sound button in the footer, off by default and remembered. Three synthesized noises, no files: a shutter on a card change, slowing ticks under a rolling counter, a thud under a stamp. The effects from the site’s game audio set that this plan mentioned were left out. Levels were measured (peaks near -14 dBFS); nobody has listened to it yet.
- **Docs.** `DEVELOPER_GUIDE.md` §20, `docs/DATA_DICTIONARY.md` §22, `project-overview.mdc`, `styling.mdc`, `AGENTS.md`.
- **Checked.** Both stories at 1440 by 900 and 390 by 844, all 64 link pages, all 291 boards and the Back button again after the changes; the menu link from nine kinds of page; the forwarder with and without a card; sound off, on, after a reload and off again.
- **Still unchecked:** a real phone, Safari and Firefox, the saved PNG, the sound by ear, a link pasted into Discord (it needs the live site), and the publishing workflow on GitHub.

## Phase 4: what the community story and board mode built

Written 2026-12-23.

- **Two stories on the year page.** The title card offers “Your 2026” and “The whole community”. Each is its own deck, so neither is buried behind the other. The card on screen is still the URL hash; community cards start `c-`. A jump between the two stories, or from a card into board mode, gets its own history entry, so the browser’s Back button returns to the card the jump was made from. Link pages keep one player’s story only.
- **The community story** (`js/wrapped/story-all.js`, 38 cards): roll call (all 64 names, sized by games, new pilots underlined, each a link to that pilot’s file), the calendar, the tally; six leaderboards; five loserboards; three specialists; the hangar (ride of the year, the ISDF Tank and Xares files Sev named, faction wars, hero and passenger per faction, the armoury, loadouts); the chair (most commanded, the VSR-C ladder, who owns whom, scrap income, the playbook, the hoarder); rivals (frenemies, duos); map of the year; 21 single-game records; 15 match awards; the VSR-T ladder as bands; board mode; the end card.
- **Board mode** (`js/wrapped/card-boards.js`): all 291 boards in one list, filtered by family (leaders, losers, specialists, the chair, opening book, ships, factions, weapons, loadouts, pairs, awards), by “Mine” (boards the followed player is on) or by name. Every board has its own link, `#boards/<board id>`. On a phone the list and the open board take turns.
- **One reading of a board everywhere.** `js/wrapped/boards.js` turns a board from `community.json` into rows from its end (top or bottom), with competition ranks. Tied values share a place and say so (“Joint last”, “=4th worst”): three pilots share the longest losing run.
- **Three totals moved into the builder** so the page does no arithmetic: shots per kill, awards given, the most common opening and how many commanders share it, the VSR-C median. Each player’s main faction and ride are in `community.json` so any board can draw them.
- **Card layouts** (`js/wrapped/cards-all.js`): the podium (first place large, the next four, the pool on a rail, a game model or instrument beside it), the ledger (one grid, rows as subgrids, used for rides, guns, loadouts, openings and maps), plates (records and awards), faction panes and band shelves. Loserboards reuse the redacted card from the look check with a model, target, gauge or pips beside the list.
- **Game models on community cards**: the leader’s own ship on the damage boards, the pilot on the sniper and friendly-fire cards, scrap, the recycler and extractor on commander cards, the ammo crate on the tally, full schematics for the two ship files.
- **VSR-T stays a band and a place.** The thug ladder card shows shelves of names by band in ladder order and no rating number. The commander ladder shows VSR-C numbers.
- **Copy** (`js/wrapped/copy-all.js`): every line is about the number on its card, per Sev’s rule. Lines that guessed at causes were cut in review.
- **Checked.** All 39 community cards at 1440 by 900 and 390 by 844, reduced motion and full motion, no script errors; all 291 boards opened; filters, name search, direct board links, an unknown board id, the phone list and board views; the title, end-card, service-record and picker buttons between the stories; Back after each jump; Your 2026 and all 64 link pages re-walked after the shared changes. CSS subgrid needs Safari 16, Chrome 117 or Firefox 71.
- **Left for phase 5:** sound, the preview image, site links, docs, the gate script, pipeline and CI wiring, removing `noindex`. Still unchecked: a real phone, Safari and Firefox, the saved PNG.

## Phase 3: what Your 2026 built

Written 2026-12-23. Sev approved the Debrief look (“Yes, build the rest like this”) and kept weapon pairings as “same player, same game”.

- **Pages.** `wrapped/2026/` is the year: the title, then the followed player’s story or the community’s (see phase 4). `wrapped/2026/<name>/` is one player’s story, open to anyone; `scripts/generate_wrapped_pages.py` writes the 64 of them from the year page. The card on screen is the URL hash, so any card can be linked. Opening someone else’s link never changes who the browser follows.
- **Story engine.** `js/wrapped/story-you.js` resolves about sixty possible cards against a player’s file. A fixed spine always shows (cover, hours, calendar, home turf, chair or cockpit, record, ride, weapons, nemesis or regulars, the climb, the shape, verdict, service record; the duel sheet from 20 commanded games; the opening book for commander-main players). The rest compete on how far from the middle of the pool the player lands, with at least four highs and four lows where the data has them, up to 24 cards. Players with fewer than five recorded games get a short whole-year story (9 to 14 cards).
- **Commanders are not judged against thug pools.** A commander-main player only gets an any-role board (time on foot, time in the enemy base, kills) when it is a high.
- **Instruments** (`js/wrapped/instruments.js`): bench rail (the whole pool on one true-scale line), tug of war, clock dial and weekday columns in the visitor’s time zone, tally marks, scrap gauge, the scope, contour plates, win and loss pips. No chart library.
- **Game models everywhere they fit.** Sev asked for more of them after the look check. `js/wrapped/prop.js` plots any model beside a card: the pilot, scavenger, recycler, factory, extractor, gun tower, turret, pod and scrap for the matching faction, plus the ride, the ace and the worst ship as full schematics, the most-flown ship on the cover and on the service record.
- **Faction skins.** A story takes the signal colour and mark of the faction the player commands most (or thugs most as, for thugs). The three marks in `js/wrapped/marks.js` are drawn for this page; they are not the game’s logos.
- **Picker.** `js/wrapped/card-picker.js` is Wrapped’s own “Who are you?” card. It writes the same `vt.who.v1` record as `js/who.js`. Sheet-only players have no Steam id to follow, so picking one opens their link page.
- **Service record.** `js/wrapped/card-poster.js` draws the year on a 1080 by 1350 canvas and saves it as a PNG.
- **Copy rule from Sev (Dec 23).** A line roasts or praises the number on the card and nothing else. It never judges a ship, a faction, a weapon or a way of playing. The first draft’s “starter ship” joke on the Scout was removed for this. All lines live in `js/wrapped/copy.js`.
- **Credit wording from Sev.** “Includes games by F9bomber”, never “game log kept by”: the site’s own recordings are the definitive data and the sheet adds games it missed.
- **Accuracy means shots that hit anything, all year.** Sev asked for this to be checked. Recordings from Oct 17 log every hit; older ones log hits on players only and the pipeline rebuilds the rest from damage events. On the 111 full recordings the rebuild is exact for most weapons and low for six that register hits without damage (the Pulse family, TAG Cannon, EMP Stream, MDM Mortar). `scripts/wrapped_hits.py` learns those rates and tops up the older recordings (`hit_topup.json`, held-out error about half a point per player). Headhunter and Warning Shots are gone, as are per-ship hit rates and per-weapon accuracy boards for those four weapon families. The top-up is Wrapped-only; the site’s own accuracy is unchanged.
- **Terrain plates** now also cover every player’s most-played map (45 maps).
- **Checked.** Every card of all 64 link pages opened in headless Chromium at 1440 by 900 and 390 by 844 with no script errors and nothing outside the frame; the picker, “Not you?”, link pages and card links clicked through; motion on and reduced motion.
- **Left for later phases:** the community story and board mode (phase 4); sound, the preview image, site links, docs, the gate script, calling `wrapped_hits.py`, the builder, the terrain script and the page generator from the pipeline and CI, and removing `noindex` (phase 5).

## Phase 2: what the look check built

Written 2026-12-23. `wrapped/2026/index.html` holds four cards for Sev to judge: the title, The Bully as a ladder rail, Stormtrooper as a redacted loserboard, and Your Ride as a schematic. It is not linked from the site and carries `noindex`.

- **Type.** Big Shoulders Stencil for numerals, Big Shoulders for labels and lines, Martian Mono for data. All three are OFL and vendored as Latin variable fonts.
- **Inks.** Near-black base, bone for text, and three signal colours taken from the factions: ISDF blue, Scion yellow-green, Hadean red-orange. These are Wrapped’s own and differ from the faction chip colours on the rest of the site.
- **anime.js 4.5.0** is vendored, the last release of the v4 line the plan named. Version 5 came out on 2026-12-01 and was passed over as too new.
- **Terrain plates** are pre-computed by `scripts/wrapped_terrain.py`: nine contour levels per map from the heightmaps in `data/render/`, written as SVG path data to `data/processed/wrapped/terrain/` for the 40 maps with five or more games. The title card uses the year’s most-played map.
- **The schematic** bakes a model’s triangles into one mesh and draws its hard edges with pen hatching on the faces turned from the light. Callouts are pinned to the model’s own hardpoints (eyepoint, gun, engine). The builder now writes `ship_models`, the model for each ship family.
- **Two instruments beyond the three asked for** came along because the cards needed them: the punched tape of game nights on the title, and the target plate on the loserboard.
- **Not built yet:** the story engine beyond next and back, the Wrapped picker (the page only reads the site’s “who are you?” setting), sound, and every other card.

## Phase 1 findings

Written 2026-12-23, after the builder ran on the full year.

- **Exact weapon pairings are possible but not built.** Every hit and damage event in the raw recordings names the ship that fired it, and the pipeline already knows which ship a player is in for each shot. A per-ship, per-weapon table would be a new field in the main pipeline, a match schema bump and a reprocess of every session. Pairings stay “same player, same game” unless Sev wants the exact version.
- **Two accuracy boards.** Sharpshooter uses the site’s figure, hits on anything over shots fired (pool range 58% to 74%). Headhunter counts only shots that hit a player (8% to 30%). They rank people very differently: the top Sharpshooter is last on Headhunter. *Superseded in phase 3: one accuracy board, see above.*
- **Ship hit rates count hits on players only.** The per-ship hit count changed meaning on Oct 17, when recorders began logging hits on buildings and AI units too. Hits on players mean the same thing all year. *Superseded in phase 3: per-ship hit rates are dropped.*
- **Commander counts per game are medians.** A handful of two-hour games build ten games’ worth of scavs and ships. One of them in twenty commanded games would decide a board by mean. *Changed on 25 Dec for loose scrap and scavs: both are now rates (loose scrap per minute, scavs per ten minutes), because a per-game count ranked commanders by how long their games ran. Ships, ship value, cancels and sunk scrap stay medians.*
- **Per-match combat stats are means.** Players whose games run long gain a little (average game length runs from 15 to 25 minutes across the pool). Per-minute versions would change the middle of the boards, not the ends.
- **Cut for being dull or wrong:** Nail-Biter (no game has more than two tide turns), damage per shot per weapon, and the first six builds as an opener (six scavs for nearly everyone).
- **The void match** (2026-09-25) is left out everywhere. It held one of the 138 steals the December study counted, so the year shows 137.

## Decisions and assumptions

Sev decided these on Dec 22:

| Topic | Decision |
| --- | --- |
| Year coverage | January to December. The sheet supplies games, roles and wins. Combat cards come from recorded matches, Apr 16 on |
| Player links | Every player’s Wrapped has its own link, open to anyone |
| Loserboards | Public, naming the bottom players |
| Match sets | Even 3v3, 4v4 and 5v5 only, for every stat, ranking and rating. General activity such as total hours uses all recorded matches |
| End of data | Nov 20 is the last good recorded match of 2026. The page updates until Dec 31, then freezes |
| Look | Free rein. Modern, gaming, bespoke, away from common generated-page styling. Charts and vendored parts are styled to match |
| Ship, faction and weapon cuts | Boards and ratings are also cut per ship, per faction and per weapon or weapon pairing wherever that adds something |
| Opening book | Covers who builds the most and fewest scavs, who upgrades fastest on average, and similar opening habits |
| Voice | Humorous. Few words, quips, tasteful expletives, and a proper roast for the lowlights |
| Checkpoint | This plan is committed to main before any code, as the point to restart from |

The plan also assumes the following. Each one stands unless Sev says otherwise.

| # | Assumption |
| --- | --- |
| 1 | VSR-C shows as a number. VSR-T shows as a band and ladder place, never a number |
| 2 | A player’s own hours and games count as general activity, so they include uneven, 1v1 and 2v2 matches. Everything else about a player uses the even sets |
| 3 | Sheet games count toward general activity and toward roles, wins, maps and teammates, since all of them are 3v3, 4v4 or 5v5 |
| 4 | Ship steals and enemy-base time move into the pipeline with the December rules, footnoted as inferred |
| 5 | Minimum for rate boards is 20 games (26 players qualify), and 20 commanded games for commander boards (13 qualify) |
| 6 | Player links take the form `/wrapped/2026/<slug>/`, and opening one never changes who the browser follows |
| 7 | anime.js (MIT) is the animation library |
| 8 | Sound is optional, off by default, and built in the last phase |
| 9 | The main site links to Wrapped from a home-page banner and a Players menu item, added in the last phase. This touches every page shell and the generated player and map stubs |
| 10 | The card lists above are the starting set. Phase 1 cuts any card whose numbers turn out wrong or dull |

## Gun camera clips (added Dec 24)

Sev asked on Dec 24 for two or three sped-up, Ace Combat style replay excerpts: a kill streak, and a kill that denied a queued building. Sev approved three clips the same day and caught the proof clip's upside-down camera.

Built as one card per clip after The Records (the fourth was added the same evening):

| Clip | Player | Game | What the files show |
| --- | --- | --- | --- |
| `gc-01` | judgeguns | Excavation 5v5, Nov 13 | Kills the Scion Builder 36.9 s after an Extractor+ was queued. It was never built. Game over 2:13 later, that side won |
| `gc-02` | HappyOtter | Strategy Arena 5v5, Nov 17 | Four ISDF Scouts in 8.2 s, all inside the enemy base. That side lost |
| `gc-03` | M.S | Terron 4v4, Nov 13 | Six ships in 62.4 s while commanding, all inside M.S's own base: worded as a defence. Game over 27 s later, that side won |
| `gc-04` | VTrider | Oasis 5v5, Nov 6 | Blinks 365 m, then one MAG hit takes F9bomber's Scion Scout from a full 1,200 hull to nothing between two readings 0.05 s apart. The fastest of 8,170 ship losses in 312 recordings. Sev asked for this one as a "fastest death" |

Rules that came out of it: a caption states what the match file holds and never that a kill won a game; the camera is a stock three.js camera behind one axis conversion, and the gate tests that the picture is the right way up. Reference: DEVELOPER_GUIDE §20.7, DATA_DICTIONARY §22.7.

Sev's notes on the preview (Dec 23, evening): a ship firing straight shots faces its target; the camera must not let terrain hide the action; slower playback; the M.S clip is a base defence and is worded as one; enemy targets under fire show their hull.

Sev, later the same evening: "Let's show the loadout for the highlights replays", and if VTrider's Warrior carried a MAG, "highlight as that's a scion warrior with a critical ISDF weapon implying it was sniped or stolen". The recording shows it: VTrider, on the ISDF side, sniped F9bomber out of a Scion Warrior at 17:36, was driving one 4.1 s later 8 m away, picked up an ISDF MAG crate in it at 19:45 and destroyed F9bomber's Scout with it at 25:05. Every clip now lists the followed ship's loadout (per hardpoint type, the weapon it fired last), and a taken ship or another faction's weapon is called out.

Not yet confirmed by Sev: the card labels ("Denied", "Quad Kill", "Get Off My Lawn"), the inks (mint, violet, green, with teal allies, amber enemies and a red target), and the stamp sound playing only on the end plate.
