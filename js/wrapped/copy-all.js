/* Wrapped copy for the community story: one label, one question and one
 * line per card. Board cards take their label and question from the
 * builder's board list and only their line from here.
 *
 * Same voice as copy.js: few words, blunt, mild swearing. A line roasts or
 * praises the number on the card and nothing else. It never judges a ship,
 * a faction, a weapon or a way of playing.
 *
 * Words: people are "players"; they "command" or "thug" and "drive" ships.
 * A board's number is a rate (per match, per minute, a share) wherever the
 * builder ranks one, so the line reads as a rate too.
 *
 * `what` is the card's small print: one plain sentence on what it shows.
 * A board card takes that sentence from the stat instead (copy.js STAT_WHAT).
 *
 * Tokens: {name} the player the card is about, {v} their number, {n} the
 * count behind it, {year}; each card adds its own. */

export const ALL_CHAPTERS = {
  year: 'The year', leaders: 'Leaders', losers: 'Losers', specialists: 'Specialists', hangar: 'The hangar',
  cmd: 'Commanding', rivals: 'Rivals', records: 'Records', honours: 'Honours', boards: 'Every board',
};

export const ALL = {
  roll: { what: 'Everyone who played a game this year, of any size, recorded or from the game sheet.',
    label: 'Roll Call', q: 'How many of us showed up?',
    line: '{players} players. {fresh} of them new. Fresh meat.' },
  calendar: { what: 'Games played on each night of the year, of any size.',
    label: 'The Calendar', q: 'When did we play?',
    line: '{nights} game nights on file. The dips are mostly the recorder’s, not ours.',
    plain: '{nights} game nights on file. {quiet} was the quiet one, with {quietGames} games.' },
  tally: { what: 'What everyone did in recorded matches, added up.',
    label: 'The Tally', q: 'What did we do to each other?',
    line: '{perKill} shots for every kill. Nobody is short of ammunition.' },

  veteran: { line: '{name}: {v} games. Model citizen.' },
  bully: { line: 'Hands rated E for everyone.' },
  grim_reaper: { line: '{v} kills a match, {players} of them players. Somebody call a priest.', plain: '{v} kills a match, players and AI together. Somebody call a priest.' },
  hustler: { line: '{v} player kills for every death. Nobody trades better.' },
  sharpshooter: { line: '{v} of {name}’s shots hit something: {pvp} hit a player.', plain: '{v} of {name}’s shots hit something. Take notes.' },
  last_word: { line: '{name} landed the game-ending kill in {v} of their games, {total} on the year.', plain: '{name} landed the game-ending kill in {v} of their games.' },
  movemint: { line: '{name} averages a Movemint score of {v}. {dist} metres a minute, {total} km on the year.', plain: '{name} averages a Movemint score of {v}.' },
  winners_circle: { what: 'Wins as a share of decided games, among 3v3s and up, recorded or from the game sheet.',
    label: 'Winner’s Circle', q: 'Who won the most often, commanding or thugging?',
    line: '{name} won {v} of {n} decided games. First pick.' },

  stormtrooper: { line: 'Shooting the sky: the lowest hit rates of {year}.' },
  bullet_sponge: { line: 'Everybody shot {name}. {v} damage a match.' },
  loose_donators: { line: 'Blew up {v} times a match. Top loose donators = tax write-offs.' },
  friendly_fire: { line: '{v} damage a match, into their own team.' },
  cold_spell: { line: '{v} losses in a row. In a row.', tied: '{v} losses in a row. {tied} players managed it.' },

  chris_kyle: { line: '{v} snipes a match, {total} all year. Keep your head down.', plain: '{v} snipes a match. Keep your head down.' },
  boots: { what: 'The share of game time spent out of a ship, from recorded games with position data.',
    label: 'Boots on the Ground', q: 'Who is out of a ship the largest share of the game?',
    line: '{name}: {v} of every game on foot. {total}, all year.', plain: '{name}: {v} of every game on foot.' },
  crates: { what: 'Powerup crates picked up in recorded matches: what was inside, and who took the most of each.',
    label: 'Crate Expectations', q: 'What was in the crates, and who took them?',
    line: '{total} crates picked up. {n} of them were {top}.' },
  gth: { line: '{total} ships stolen, {v} a match. Lock your doors.', plain: '{v} ships stolen a match. Lock your doors.' },

  rides: { what: 'Hours driven in each ship in recorded matches, added up across everyone. Every game starts in a scout, so the starting ships lead on hours. The ship of choice is the most driven of the rest.',
    label: 'Ride of the Year', q: 'What did we drive?',
    line: '{hours} hours in the {ship}. Nothing else comes close.', close: '{hours} hours in the {ship}. The most driven ship of {year}.',
    starter: '{hours} hours in the {ship}. Nothing comes close, obviously.',
    chosen: 'Every game starts in a scout. The ships people chose: {ships}.' },
  ship: { q: 'Who owns the {ship}?',
    line: '{ace} does {v} damage a minute in it. {peace} does {low}.' },
  factions: { what: 'How often each faction won, over decided 3v3s and up.',
    label: 'Faction Wars', q: 'Which faction won {year}?',
    line: '{top} won {win} of its games. {bottom} won {low}.' },
  colours: { what: 'For each faction, the thug with the highest and the lowest net damage per match: damage dealt to enemies minus damage taken, averaged over that thug’s matches on the faction.',
    label: 'Hero and Passenger', q: 'Who carries each faction, and who gets carried?',
    line: 'One hero and one passenger per faction.' },
  armoury: { what: 'For each gun, who does the most damage per minute with it in use, and who hits with it most often. In use runs from the first shot to the last in each stay in a ship.',
    label: 'The Armoury', q: 'Who does the most damage with each gun?',
    line: '{gun}: {dealt} damage, the most of any gun.' },
  loadouts: { what: 'A combo is two weapons on different hardpoints of one ship. Games are counted once per player. A stock loadout is the pair a hull is built with, so it is not a choice.',
    label: 'Loadouts', q: 'Which weapon combos get run the most, and who hits hardest with them?',
    line: '{pair}: {games} games. The combo of choice.', plain: '{pair}: {games} games. The most run combo of the year.' },

  most_commanded: { line: '{name} commanded {v} of the year’s {games} team games.' },
  vsr_c: { what: 'VSR-C is the commander ELO rating. It moves with every decided game between two commanders.',
    label: 'The Commander Ladder', q: 'How did the VSR-C ladder finish?',
    line: '{name} finished on top. {w} wins, {l} losses.' },
  who_owns_whom: { line: '{a} beat {b} {w} times in {g}. That is not a rivalry.' },
  elon: { line: '{v} scrap a minute. Nobody gets rich faster.' },
  opening: { what: 'How each commander opens: the scavs built before anything else, and the average time from the start of the game to the first extractor and to three pools.',
    label: 'The Playbook', q: 'How does each commander open?',
    line: 'On average {most} opens with {hi} scavs and {least} with {lo}.' },
  pool_hog: { line: '{v} a match on three or more pools. That is {share} of the game.', plain: '{v} a match on three or more pools.' },
  techup: { what: 'How fast each commander climbs the tech tree on this faction: the average time from the start of a game to each step standing. A step with two buildings is timed to the later one.',
    q: 'How fast does each {fac} commander tech up?',
    line: '{name}: {step} at {v} on average. Nobody commanding {fac} gets there sooner.' },
  hoarder: { line: '{name}’s scrap bank sat {v} full on average. The middle commander: {median}.' },

  frenemies: { line: '{total} damage traded between two people. Get a room, or a referee.' },
  duos: { label: 'Dynamic Duo, Cursed Duo', q: 'Which pair wins the most together? Which should stop teaming up?',
    line: 'One pair won {hi} together. One pair won {lo}.' },

  maps: { what: 'Games played on each map, among 3v3s and up, and how long a typical game there runs.',
    label: 'Map of the Year', q: 'Where did we fight?',
    line: '{games} games on {map}. More than anywhere else.' },
  /* Gun camera: single moments replayed (card-replay.js). Every caption is
   * filled from the clip file. A line says what the recording shows and
   * never that a kill won or lost a game. */
  gun_denied: { what: 'One recorded game: a constructor killed by an enemy player while a building was still queued and not yet started.',
    label: 'Denied', q: 'Who caught a constructor with a job still on its list?' },
  gun_streak: { what: 'One recorded game: enemy player ships killed by one player, back to back.',
    label: { 3: 'Triple Kill', 4: 'Quad Kill', 5: 'Penta Kill', 6: 'Hexa Kill', cmd: 'Hands-On Management', home: 'Get Off My Lawn', any: 'On a Roll' },
    q: 'What do {kills} kills in {span} seconds look like?',
    qHome: 'Who shot down {kills} ships inside their own base in {span} seconds?' },
  gun_fast: { what: 'One recorded game: an enemy player’s ship taken from a full-hull reading to destroyed. The recorder reads every hull 20 times a second.',
    label: 'Deleted', q: 'What is the fastest anyone lost a full-hull ship all year?' },
  gun: {
    what: 'Replayed from the recording: every player’s position, logged 20 times a second, sped up between the moments that matter. Ships and buildings are the game’s own models.',
    fixNote: 'The recorder logs no position for AI units, so the {target} is placed from the range of {hits} recorded hits, to within {within} m.',
    hullNote: 'A player’s hull is recorded. The {target}’s is its full hull less the damage logged against it.',
    baseNote: 'Inside a base means within {radius} m of the middle of its buildings.',
    loadNote: 'The loadout is what the recording shows the {ride} firing: for each hardpoint, the weapon fired last. A weapon that never fired is not listed.',
    takenNote: 'The recording does not say which ship a player boards. The {ride} counts as {owner}’s because {name} was driving one {takenAfter} seconds after the snipe, {takenWithin} m from where it stood.',
    load: { title: 'Loadout', taken: 'Sniped from {owner} at {takenAt}', crate: '{fac} crate at {at}', crateAny: 'Crate at {at}' },
    kind: 'Gun camera', loading: 'Loading the recording', failed: 'Clip unavailable',
    realTime: 'Real time', fast: 'Playback ×{x}', slow: 'Slow ×{x}', paused: 'Paused', done: 'End of clip',
    play: 'Play the clip', pause: 'Pause the clip', scrub: 'Clip position',
    tgt: 'TGT', queuedTag: 'Queued', range: 'RNG', destroyed: 'Destroyed', hull: 'Hull',
    allies: 'Same team', enemies: 'Other team', targetKey: 'Target',
    again: 'Replay', full: 'Full 3D replay', match: 'Open the match',
    beats: {
      any: { startTaken: ['{name}', '{ride}, sniped from {owner} at {takenAt}'] },
      denied_build: {
        start: ['{name}', '{ship}'],
        queued: ['{cmd} queues {build}', 'A job for the {targetFac} {target}'],
        left_base: ['{name} leaves base', '{ship}'],
        first_hit: ['First hit at {range} m', '{weapon}'],
        kill: ['{target} destroyed', '{wait} seconds after the order'],
      },
      streak: {
        start: ['{name}', '{ship}'],
        kill: ['Kill {n}: {victim}', '{ship} at {range} m, {weapon}'],
      },
      fast_kill: {
        start: ['{name}', '{ship}'],
        jump: ['{device}: {dist} m', '{name} lands {lead} seconds before the kill'],
        fired: ['{weapon} fired at {range} m', '{foe}: hull {full} of {full}'],
        kill: ['{foe} destroyed', '{ship}, {full} hull, {blows}'],
      },
    },
    end: {
      any: {
        takenOdd: '{ride}, {crateFac} {gun}: {name} sniped {owner} out of the hull at {takenAt} and picked up the {gun} crate at {crateAt}.',
        taken: '{name} sniped {owner} out of the {ride} at {takenAt}.',
        odd: '{ride}, {crateFac} {gun}: {name} picked up the crate at {crateAt}.',
      },
      denied_build: {
        stamp: { never: 'Denied', late: 'Delayed' },
        line: { never: 'The {build} was never built.', late: 'The {build} had to wait.' },
        facts: {
          never: ['{cmd} queued it at {queued}.', '{name} killed the {target} at {killed}.'],
          late: ['{cmd} queued it at {queued}.', '{name} killed the {target} at {killed}.'],
          result: ['Game over {after} later. {winner} won.'],
        },
      },
      fast_kill: {
        stamp: { any: '{sec} s' },
        line: { tick: 'Full hull on one reading. Gone on the next.', any: 'Full hull to destroyed in {sec} seconds.' },
        facts: {
          tick: ['The readings are {sec} seconds apart.'],
          blow: ['Damage from the {weapon}: {damage} in {blows}, on a hull of {full}.'],
          scan: ['The fastest of {deaths} ship losses to enemy players across {games} recorded 3v3s and up. Next fastest: {next} seconds.'],
          result: ['Game over {after} later. {winner} won.'],
        },
      },
      streak: {
        stamp: { any: '{kills} in {span} s', home: 'Base defended' },
        line: { lost: '{kills} ships in {span} seconds. Lost anyway.', won: '{kills} ships in {span} seconds.',
          open: '{kills} ships in {span} seconds.', cmd: '{kills} ships in {span} seconds. As commander.',
          home: '{kills} enemy ships shot down inside {name}’s own base in {span} seconds.',
          homeCmd: '{kills} enemy ships shot down inside {name}’s own base in {span} seconds. As commander.' },
        facts: {
          away: ['All {kills} fell inside the enemy base.'],
          result: ['Game over {after} later. {winner} won.'],
          clean: ['{name} did not die once while doing it.'],
        },
      },
    },
  },
  records: { what: 'The biggest single-game numbers of the year, among 3v3s and up.',
    label: 'Records of the Year', q: 'What were the single biggest games anyone had?',
    line: 'One game each. Nobody has beaten these.' },

  awards: { what: 'For each match award, the player who won it the most times. These are the awards shown on each match page.',
    label: 'Awards Night', q: 'Who won each match award most often?',
    line: '{given} awards handed out. {name} takes the most: {v} a match.' },
  vsr_t: { what: 'VSR-T is the thug rating. It is shown as a band, never as a number.',
    label: 'The Thug Ladder', q: 'How did VSR-T finish?',
    line: 'Bands only. The number stays in the vault.' },

  end: { line: 'That is the file. Same time next year.' },
};

/* How a pair board reads: the word between the two names, what the number
 * is, and the small print for a row. */
export const PAIR_WORDS = {
  frenemies: { join: ' vs ', unit: 'damage traded between the two', what: 'Damage two players did to each other, both ways, in recorded matches.', sub: (r) => `${r.kab} kills to ${r.kba}` },
  lunch_money: { join: ' over ', unit: 'kills on each other, the difference', what: 'Kills one player has on another, minus the kills coming back.', sub: (r) => `${r.kab} kills to ${r.kba}` },
  duo_win: { join: ' + ', unit: 'win rate on the same team', what: 'Wins as a share of decided games for two players on the same team.', sub: (r) => `${r.w} wins, ${r.l} losses` },
  duo_games: { join: ' + ', unit: 'games on the same team', what: 'Games two players spent on the same team.', sub: (r) => `${r.w} wins, ${r.l} losses` },
  cmd_h2h: { join: ' over ', unit: 'wins minus losses, commander against commander', what: 'Wins minus losses for one commander against another.', sub: (r) => `${r.w} wins, ${r.l} losses` },
};
