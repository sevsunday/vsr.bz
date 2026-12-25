/* Wrapped copy: every label, question and line on the personal cards.
 *
 * Voice: few words, blunt, mild swearing. A line roasts or praises the
 * number on the card and nothing else. It never judges a ship, a faction, a
 * weapon or a way of playing, because that is where a joke can be wrong.
 *
 * Words: people are "players" ("pilot" is only the unit on foot). A player
 * "commands" or "thugs", as "commander" or "a thug". Ships are "driven".
 * A card about skill or habit leads with the per-match number and keeps
 * the year's total as a supporting line.
 *
 * Lines are templates. {You} {you} {Your} {your} {are} {were} {have} {do}
 * {s} {es} switch between "you" on your own story and the player's name on
 * someone else's. {v} is the card's value, {total} the year's count behind
 * a per-match number, {place} "3rd", {pool} the number ranked. Each card carries three lines per mood and one is picked by a
 * fixed seed, so a card always reads the same for the same player. */

export function words(name, mine) {
  return mine
    ? { you: 'you', You: 'You', your: 'your', Your: 'Your', are: 'are', were: 'were', have: 'have', do: 'do', s: '', es: '', name }
    : { you: name, You: name, your: `${name}’s`, Your: `${name}’s`, are: 'is', were: 'was', have: 'has', do: 'does', s: 's', es: 'es', name };
}

/* Tokens filled in, nothing else changed: for units and other small print. */
export function fill(tpl, tokens) {
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (tokens[k] != null ? tokens[k] : m));
}

/* A full line: tokens filled in and the first letter raised. */
export function say(tpl, tokens) {
  const out = fill(tpl, tokens);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export const CHAPTERS = {
  up: 'Showing up', role: 'The role', fight: 'The fight', rides: 'Rides and guns',
  people: 'Friends and enemies', cmd: 'Commanding', verdict: 'The verdict',
};

/* Lines for a card that lands in the middle of its pool. */
export const MID_LINES = [
  '{place} of {pool}. Dead centre of the pack.',
  'Not the best, not the worst. {place} of {pool}.',
  '{place} of {pool}. Nothing to brag about, nothing to hide.',
];

/* Ranked cards. `stat` is the builder's stat id; `seat: true` means the card
 * uses the thug number (":t") when the player has one, else the commander
 * one. `label` is [name when it is good or neutral, name when it is bad].
 * `flip` marks a stat with no good end where the high end is the story.
 * `only` keeps the card for one mood. `total` names the stat whose count
 * fills {total} and the tally marks. */
export const RANKED = [
  // ---- Showing up
  { id: 'clocked', ch: 'up', stat: 'hours_all', label: ['Clocked In'], unit: 'hours played, every game of the year', suffix: 'h',
    q: 'How much did {you} play in {year}?',
    hi: ['{v} hours. That is {days} full days of this.', '{v} hours played. {Your} visa is stamped and certified.', '{place} of {pool} for hours played. {Your} visa is stamped and certified.'],
    lo: ['{v} hours. A cameo.', 'Showed up for {v} hours, then vanished.', '{place} of {pool} for hours played. {Your} visa is about to expire.'],
    mid: ['{v} hours. A healthy amount, which is rare here.', '{v} hours. Enough to know better.', '{place} of {pool} for hours played.'] },

  // ---- The fight
  { id: 'bully', ch: 'fight', stat: 'pvp_dmg_pg', seat: true, label: ['The Bully', 'The Pacifist'], unit: 'damage to other players, per match',
    q: 'How hard {do} {you} hit other players?',
    hi: ['Hit everyone. Apologised to no one.', '{v} a match into other people. Bully.', '{place} of {pool}. The lobby felt that.'],
    lo: ['{v} a match. They barely noticed.', '{place} of {pool}. A light breeze hits harder.', 'Somebody has to do the least damage. Hello.'] },
  { id: 'networth', ch: 'fight', stat: 'net_pg', seat: true, label: ['Net Worth', 'In the Red'], unit: 'damage dealt minus damage taken, per match', signed: true,
    q: '{Do} {you} give more than {you} take?',
    hi: ['Gave more than {you} got. Every damn match.', '{v} a match to the good. Profitable.', '{place} of {pool} at coming out ahead.'],
    lo: ['Took more than {you} gave. A lot more.', '{v} a match. That is a loss-making business.', '{place} of {pool}. The books do not balance.'] },
  { id: 'reaper', ch: 'fight', stat: 'kills_pg', seat: true, label: ['The Grim Reaper', 'Mostly Harmless'], unit: 'kills per match · players and AI together',
    q: 'How many kills {do} {you} get in a match?',
    hi: ['{v} kills a match. Somebody call a priest.', '{v} bodies a match. {place} of {pool}.', 'Death took the year off. {You} covered.'],
    lo: ['{v} kills a match. Harmless.', '{place} of {pool}. The Reaper sent an intern.', '{v} kills a match. The enemy sends its thanks.'] },
  { id: 'hustler', ch: 'fight', stat: 'kd_pvp', seat: true, label: ['The Hustler', 'Free Kill'], unit: 'player kills per death to a player',
    q: '{Do} {your} trades pay off?',
    hi: ['{v} kills for every death. Good trades.', 'Killed more than {you} died. By a lot.', '{place} of {pool} at winning the exchange.'],
    lo: ['{v} kills per death. That is a donation.', 'Died more than {you} killed. Much more.', '{place} of {pool}. Free kill, come and get it.'] },
  { id: 'aim', ch: 'fight', stat: 'acc', seat: true, label: ['Sharpshooter', 'Stormtrooper'], unit: 'share of shots that hit anything', viz: 'target',
    q: 'Can {you} hit what {you} aim at?',
    hi: ['Laser. The rest can take notes.', '{v} of shots landed. Show-off.', '{place} of {pool}. Rarely misses.'],
    lo: ['Shooting the sky in {year}.', '{v} hit something. The sky took the rest.', '{place} of {pool} for hits. The sky is a big target.'] },
  { id: 'gunner', ch: 'fight', stat: 'shots_pm', seat: true, flip: true, label: ['Gunner', 'Quiet Guns'], unit: 'shots fired per minute', prop: 'decor',
    q: 'How many shots did {you} fire?',
    hi: ['{v} shots a minute. Somebody pays for those.', 'Held the trigger all year. {v} shots a minute.', '{place} of {pool} at pulling the trigger.'],
    lo: ['{v} shots a minute. Shy.', '{place} of {pool} for shots fired per minute.', '{v} shots a minute. The guns barely warmed up.'] },
  { id: 'sponge', ch: 'fight', stat: 'taken_pg', seat: true, label: ['Hard Target', 'Bullet Sponge'], unit: 'damage taken, per match',
    q: 'How much punishment did {you} take?',
    hi: ['{v} a match. Barely a scratch.', '{place} of {pool} at not getting hit.', 'The lobby aimed elsewhere. Or missed.'],
    lo: ['{v} damage a match, absorbed. Sponge.', 'Everyone shot {you}. Everyone.', '{place} of {pool}. A magnet for bad news.'] },
  { id: 'donator', ch: 'fight', stat: 'deaths_pg', seat: true, label: ['The Tardigrade', 'Loose Donator'], unit: 'deaths per match · to anything',
    q: 'How often did {you} blow up?',
    hi: ['{v} deaths a match. Hard to kill.', '{place} of {pool} at staying alive.', 'Refused to die. Rude.'],
    lo: ['Blew up {v} times a match. A top loose donator.', '{v} deaths a match. Each one leaves loose for the other side.', '{place} of {pool} at staying alive. A killfeed regular.'] },
  { id: 'fumes', ch: 'fight', stat: 'lowhp_pct', seat: true, label: ['Clean Living', 'Running on Fumes'], unit: 'share of time at low health',
    q: 'How much of a match {do} {you} spend on a sliver of health?',
    hi: ['{v} of the time near death. Almost never.', '{place} of {pool} at staying out of the red.', 'Rarely one hit from dead. Careful.'],
    lo: ['One hit from dead, {v} of the time.', '{place} of {pool}. Lives on a sliver.', '{v} of the year in the red. Thrilling, probably.'] },
  { id: 'ff', ch: 'fight', stat: 'ff_pg', seat: true, label: ['Team Player', 'Friendly Fire'], unit: 'damage to own team, per match',
    q: 'Whose side {are} {you} on?',
    hi: ['{v} a match into friends. That is clean.', '{place} of {pool} at not shooting the home team.', 'Barely touched a teammate. Saint.'],
    lo: ['With teammates like this, who needs an enemy?', '{v} a match into {your} own team.', '{place} of {pool}. The team has questions.'] },
  { id: 'owngoal', ch: 'fight', stat: 'self_dmg_pg', seat: true, label: ['Self Control', 'Own Goal'], unit: 'damage to self, per match',
    q: 'How often did {you} get hurt by {your} own shots?',
    hi: ['{v} a match. Almost none.', '{place} of {pool} at not shooting the mirror.', 'Self damage: barely any. Tidy.'],
    lo: ['{v} a match, self-inflicted.', 'The enemy says thanks for the help.', '{place} of {pool}. Shot by an expert.'] },
  { id: 'poolhitter', ch: 'fight', stat: 'extractors_pg', seat: true, total: 'extractors_total', label: ['Pool Hitter', 'Pools Left Alone'], unit: 'enemy extractors destroyed, per match', prop: 'extractor',
    q: 'How many enemy extractors {do} {you} destroy?',
    hi: ['{v} extractors a match. {total} on the year.', '{place} of {pool} at knocking out their pools.', '{total} extractors gone. Their economy noticed.'],
    lo: ['{v} extractors a match.', '{place} of {pool} for extractors destroyed.', '{total} extractors all year. Their pools were safe.'] },
  { id: 'basehitter', ch: 'fight', stat: 'base_dmg_pg', seat: true, label: ['Base Hitter', 'Building Inspector'], unit: 'damage to enemy buildings other than extractors, per match', prop: 'tower',
    q: 'How hard {do} {you} hit their base?',
    hi: ['{v} a match into their base. Wrecker.', '{place} of {pool}. Buildings hate to see it.', 'Left their base worse than {you} found it.'],
    lo: ['{v} a match. Their base says hi.', '{place} of {pool}. The buildings were safe.', 'Looked at their base. Did not touch it.'] },
  { id: 'closer', ch: 'fight', stat: 'closer_pg', total: 'closer_total', label: ['The Closer'], unit: 'shared kills finished, per match', viz: 'tally', only: 'hi',
    q: 'How often {do} {you} land the last hit?',
    hi: ['{total} kills had help. The last hit was {yours}.', 'Somebody else started it, {total} times. {You} finished it.', '{place} of {pool} at landing the last hit.'] },
  { id: 'lastword', ch: 'fight', stat: 'enders_pg', total: 'enders_total', label: ['The Last Word'], unit: 'of matches, ended by {your} kill on a Recycler or Factory', prop: 'recycler', only: 'hi',
    q: 'How often {do} {you} land the kill that ends the game?',
    hi: ['{total} games ended on {your} kill.', 'Recycler or Factory down, game over. {total} times.', '{place} of {pool} at having the last word.'] },

  // ---- Rides and guns
  { id: 'polymath', ch: 'rides', stat: 'variety', seat: true, label: ['The Polymath', 'One-Trick'], unit: 'different ships driven, per match',
    q: 'How many ships {do} {you} actually use?',
    hi: ['{v} ships a match. Can’t sit still.', 'Drove everything. {place} of {pool}.', 'Kept the hangar busy. {v} a match.'],
    lo: ['{v} ships a match. Found one and stayed.', '{place} of {pool} for variety.', '{v} ships a match. Loyal.'] },
  { id: 'reach', ch: 'rides', stat: 'reach', seat: true, flip: true, label: ['Long Arm', 'Close Quarters'], unit: 'share of damage dealt from long range',
    q: '{Do} {you} fight from range or up close?',
    hi: ['{v} of the damage from long range.', '{place} of {pool} for fighting from far away.', 'Does it from across the map.'],
    lo: ['{v} from long range. The rest up close.', '{place} of {pool} for range. Prefers it personal.', 'Close enough to read the paint.'] },
  { id: 'movemint', ch: 'rides', stat: 'activity', seat: true, total: 'km_total', label: ['Movemint', 'Parked'], unit: 'Movemint score, out of 100, average per match',
    q: 'How mobile {are} {you} in a match?',
    hi: ['Movemint score {v}. {total} km on the year.', '{total} km on the year. That is {marathons} marathons, sitting down.', '{place} of {pool} for staying on the move.'],
    lo: ['Movemint score {v}. Parked.', '{place} of {pool} for staying on the move.', 'Movemint score {v}. The odometer is bored.'] },
  { id: 'locksmith', ch: 'rides', stat: 'lock_pct', seat: true, flip: true, label: ['The Locksmith', 'Freehand'], unit: 'share of time with a target locked',
    q: 'How welded {are} {you} to the target key?',
    hi: ['Locked on {v} of the time.', '{place} of {pool} at holding a lock.', 'Always locked on to somebody.'],
    lo: ['Locked on {v} of the time. Freehand.', '{place} of {pool}. The target key is lonely.', 'A lock {v} of the time. Who needs one.'] },
  { id: 'homebody', ch: 'rides', stat: 'home_pct', seat: true, label: ['Away Team', 'Homebody'], unit: 'share of time inside own base', prop: 'recycler',
    q: 'How much time {do} {you} spend at home?',
    hi: ['{v} of the game at home. Always out.', '{place} of {pool}. Barely saw the base.', 'Home {v} of the time. Somebody has to leave.'],
    lo: ['{v} of the game at home. Rent’s due.', 'Home more than almost anyone. {v}.', '{place} of {pool} at staying in.'] },
  { id: 'tourist', ch: 'rides', stat: 'ebase_share', label: ['Tourist', 'Polite Distance'], unit: 'share of time inside the enemy base',
    q: 'How much time {do} {you} spend in their base?',
    hi: ['{v} of the game in their base. Uninvited.', 'Lived in the enemy base. {place} of {pool}.', 'Should be paying them rent.'],
    lo: ['{v} in their base. Kept a polite distance.', '{place} of {pool}. Never dropped by.', 'Their base stayed a rumour.'] },
  { id: 'boots', ch: 'rides', stat: 'foot_share', flip: true, label: ['Boots on the Ground', 'Seat Belt On'], unit: 'share of game time on foot', prop: 'pilot',
    q: 'How long {were} {you} out of a ship?',
    hi: ['{v} of the year on foot.', 'On foot {v} of the time. {place} of {pool}.', 'Walked more than almost anyone.'],
    lo: ['{v} on foot. Stays in the ship.', '{place} of {pool} for time on foot.', 'Barely touched the ground.'] },
  { id: 'gth', ch: 'rides', stat: 'steals_pg', total: 'steals_total', label: ['Grand Theft HoverCraft'], unit: 'enemy ships stolen, per match', viz: 'tally', prop: 'pilot', only: 'hi',
    q: 'How many ships {do} {you} steal?',
    hi: ['{total} ships taken. None returned.', 'Walked in, drove out. {total} times.', '{place} of {pool}. Lock the doors.'] },
  { id: 'kyle', ch: 'rides', stat: 'snipes_pg', total: 'snipes_total', label: ['Chris Kyle'], unit: 'snipes per match', viz: 'tally', only: 'hi',
    q: 'How many players {do} {you} snipe?',
    hi: ['{total} players sniped. One shot each.', '{total} snipes. {place} of {pool} per match.', 'One shot, one empty ship. {total} times.'] },
  { id: 'duck', ch: 'rides', stat: 'sniped_pg', total: 'sniped_total', label: ['Sitting Duck', 'Sitting Duck'], unit: 'times sniped out of a ship, per match', viz: 'tally', only: 'lo',
    q: 'How often {do} {you} get sniped?',
    lo: ['Sniped {total} times. Watch {your} head.', 'Out of the ship {total} times, uninvited. Watch {your} head.', '{place} of {pool} at keeping {your} head down.'] },
  { id: 'goblin', ch: 'rides', stat: 'pods_pg', total: 'pods_total', label: ['Pod Goblin', 'Pod Sceptic'], unit: 'service pods picked up, per match', prop: 'pod',
    q: 'How many service pods {do} {you} grab?',
    hi: ['{v} service pods a match. Left none for anyone.', 'If it was on the ground, it was {your} pod.', '{place} of {pool} at grabbing service pods.'],
    lo: ['{v} service pods a match.', '{place} of {pool}. Left them for the others.', '{v} service pods a match. Generous, or blind.'] },
  { id: 'crates', ch: 'rides', stat: 'crates_pg', total: 'crates_total', label: ['Crate Expectations', 'Travelling Light'], unit: 'powerup crates picked up, per match', prop: 'crate',
    q: 'How many powerup crates {do} {you} pick up?',
    hi: ['{total} crates opened. Finders keepers.', '{v} crates a match. {place} of {pool}.', 'If it came in a crate, {you} took it. {total} times.'],
    lo: ['{v} crates a match.', '{place} of {pool} at picking up crates.', '{total} crates all year. Left the rest in the box.'] },

  // ---- Commanding
  { id: 'musk', ch: 'cmd', stat: 'income_pm', cmd: true, label: ['Elon Musk', 'Tight Budget'], unit: 'scrap income per minute', prop: 'extractor',
    q: 'How fast {do} {you} make scrap?',
    hi: ['{v} scrap a minute. Printing money.', '{place} of {pool} at getting paid.', 'The economy is fine. For {you}.'],
    lo: ['{v} a minute. Broke.', '{place} of {pool} for income.', 'The scrap came slowly, when it came.'] },
  { id: 'loose', ch: 'cmd', stat: 'loose_pm', cmd: true, label: ['Loose Collector', 'Left It Lying'], unit: 'loose scrap {your} team collected per minute, as commander', prop: 'scrap',
    q: 'How much loose scrap does {your} team collect when {you} command{s}?',
    hi: ['{v} loose scrap a minute. Nothing left lying.', '{place} of {pool} at collecting loose scrap.', 'Not a scrap left on the floor.'],
    lo: ['{v} loose scrap a minute. The rest stayed there.', '{place} of {pool} for loose scrap collected.', 'Free scrap, left on the ground.'] },
  { id: 'conveyor', ch: 'cmd', stat: 'ships_pg', cmd: true, label: ['Conveyor Belt', 'Short Run'], unit: 'ships built, per match', prop: 'factory',
    q: 'How many ships came off {your} line?',
    hi: ['{v} ships a match off the line.', '{place} of {pool}. The factory never slept.', 'Built an army. Every match.'],
    lo: ['{v} ships a match.', '{place} of {pool}. The factory got bored.', 'A short production run.'] },
  { id: 'upgrade', ch: 'cmd', stat: 'upg_avg', cmd: true, label: ['First Upgrade', 'Late Bloomer'], unit: 'average time to the first upgrade', prop: 'extractor',
    q: 'How fast {do} {you} upgrade?',
    hi: ['First upgrade at {v}. Fast upgrade.', '{place} of {pool} to the first upgrade.', 'Upgraded before most had started.'],
    lo: ['{v} to the first upgrade. No rush.', '{place} of {pool}. Upgrades, eventually.', 'First upgrade at {v}. Fashionably late.'] },
  { id: 'firstplant', ch: 'cmd', stat: 'pool1_avg', cmd: true, label: ['First Plant', 'Late Plant'], unit: 'average time to the first extractor',
    q: 'How fast {do} {you} get the first extractor down?',
    hi: ['First extractor down at {v}.', '{place} of {pool} to the first extractor.', 'First pool taken at {v}. Quick.'],
    lo: ['{v} to the first extractor.', '{place} of {pool} to the first extractor. No rush.', 'First extractor at {v}. The pool was not going anywhere.'] },
  { id: 'poolshark', ch: 'cmd', stat: 'pools3_avg', cmd: true, label: ['Pool Shark', 'Slow Starter'], unit: 'average time to three pools', prop: 'scav',
    q: 'How quickly {do} {you} take pools?',
    hi: ['Three pools by {v}.', '{place} of {pool} to three pools. Shark.', 'On three pools while others had one.'],
    lo: ['Three pools at {v}.', '{place} of {pool} to three pools.', 'The pools waited. And waited.'] },
  { id: 'poolhog', ch: 'cmd', stat: 'pools3_held', cmd: true, label: ['Pool Hog', 'Short Lease'], unit: 'on three or more pools, per match', prop: 'extractor',
    q: 'How long {do} {you} hold three pools or more?',
    hi: ['{v} a match on three or more pools.', '{place} of {pool} for time on three pools. Hog.', 'Three pools or more, {v} a match. Comfortable.'],
    lo: ['{v} a match on three or more pools.', '{place} of {pool} for time on three pools.', 'Three pools, briefly. {v} a match.'] },
  { id: 'hoarder', ch: 'cmd', stat: 'float_avg', cmd: true, label: ['Big Spender', 'The Hoarder'], unit: 'of {your} scrap capacity sat unspent, on average', viz: 'gauge',
    q: 'How much scrap {do} {you} leave unspent?',
    hi: ['{v} unspent. Spent it as it came.', '{place} of {pool} at spending it.', 'Scrap never sat still.'],
    lo: ['{v} of the bank sat unspent. Just sitting there.', '{place} of {pool}. A dragon on a pile of scrap.', 'Saving up for what, exactly?'] },
  { id: 'second', ch: 'cmd', stat: 'cancels_pg', cmd: true, label: ['Decisive', 'Second Thoughts'], unit: 'cancelled builds, per match',
    q: 'How often {do} {you} cancel builds?',
    hi: ['{v} cancels a match. Decisive.', '{place} of {pool} at sticking with it.', 'Ordered it, built it, done.'],
    lo: ['{v} cancels a match.', '{place} of {pool}. Changed the order again.', 'Order, cancel, repeat. {v} times a match.'] },
  { id: 'puppeteer', ch: 'cmd', stat: 'puppet_pm', cmd: true, label: ['Puppeteer', 'Loose Strings'], unit: 'damage by own AI units, per minute', prop: 'turret',
    q: 'How much did {your} AI units do?',
    hi: ['{v} a minute from the AI. Good puppets.', '{place} of {pool}. The units earned their keep.', 'The AI did the dirty work.'],
    lo: ['{v} a minute from the AI.', '{place} of {pool}. The units mostly watched.', 'The puppets took the year off.'] },
];

/* Cards that are not a single ranked number. */
export const SPECIAL = {
  cover: { ch: 'up', label: '{name}' },
  calendar: { ch: 'up', label: 'The Calendar', q: 'When did {you} play?',
    what: 'Every night {you} played a game, of any size, recorded or from the game sheet.',
    lines: ['{nights} nights. First on {first}, last on {last}.', '{nights} game nights this year.', 'On the tape: {nights} nights.'] },
  streak: { ch: 'up', label: 'The Streak', q: 'How long did {you} go without missing a day? Without playing?',
    what: 'The most days in a row with a game, and the most days in a row without one.',
    lines: ['{run} days straight. Then {gap} days of nothing.', 'Best run {run} days. Longest holiday {gap}.', '{run} days on, {gap} days off.'] },
  marathon: { ch: 'up', label: 'Marathon and Blink', q: 'What were {your} longest and shortest games?',
    what: 'The longest and the shortest game {you} played, among 3v3s and up.',
    lines: ['One took {long}. One took {short}.', 'From {short} to {long}.', '{long} at one end, {short} at the other.'] },
  turf: { ch: 'up', label: 'Home Turf', q: 'Which map is {yours}?',
    what: 'The maps {you} played most, among 3v3s and up, with {your} win-loss record on each.',
    lines: ['{games} games on {map}. More than anywhere else.', '{map}, {games} times.', '{games} trips to {map}.'] },
  role: { ch: 'role', label: 'Command or Thug', q: '{Do} {you} command or thug more?',
    what: 'How many 3v3s and up {you} played as commander and as a thug, with the win-loss record in each role.',
    cmd: ['{You} commanded in {share} of {your} games.', '{cmd} games as commander. Bossy.', 'Commanding more often than not.'],
    thug: ['{You} thugged in {share} of {your} games.', '{thug} games as a thug. Point and shoot.', 'Somebody else did the commanding.'],
    even: ['Half commander, half thug.', 'Could not pick a role.', '{cmd} games commanding, {thug} thugging.'] },
  record: { ch: 'role', label: 'The Record', q: 'Did {you} win more than {you} lost?',
    what: 'Wins and losses in decided 3v3s and up. A game with no winner on file is left out.',
    hi: ['{w} wins, {l} losses. Winner.', 'Won {pct} of them.', '{w} and {l}. Hard to argue with.'],
    lo: ['{w} wins, {l} losses. Character building.', 'Won {pct} of them. Lost the rest.', '{w} and {l}. It is the taking part.'],
    mid: ['{w} wins, {l} losses. Call it even.', '{w} and {l}. {You} win{s} about half the time.', 'Won {pct}. Perfectly balanced.'] },
  streaks: { ch: 'role', label: 'Hot and Cold', q: 'What was {your} best run? {Your} worst?',
    what: 'The most decided games {you} won in a row, and the most {you} lost in a row.',
    lines: ['{win} straight wins. Also {loss} straight losses.', 'Up {win}, down {loss}.', 'Best run {win}. Worst run {loss}.'] },
  colours: { ch: 'role', label: 'Colours', q: 'Which faction {do} {you} command?',
    what: 'Games {you} commanded with each faction, and the win-loss record with it.',
    lines: ['{top}, {share} of the time.', '{games} games for {top}.', 'Mostly {top}.'] },
  lobby: { ch: 'role', label: 'Lobby Size', q: 'How big {do} {you} like {your} games?',
    what: 'Every game {you} played in the year, by lobby size.',
    lines: ['{top}, {n} times.', 'Mostly {top}.', '{n} games of {top}.'] },
  nights: { ch: 'fight', label: 'Best Night, Worst Night', q: 'What were {your} best and worst games?',
    what: 'The recorded games where {your} damage dealt stood furthest above and furthest below the other thugs in the same game.',
    lines: ['One to frame. One to burn.', 'The same player, somehow.', 'Peak and pit.'] },
  trophies: { ch: 'fight', label: 'Trophy Shelf', q: 'Which awards did {you} take home?',
    what: 'Match awards {you} won, by award. These are the awards shown on each match page.',
    lines: ['{total} match awards. Most of them {top}.', '{top}, {n} times.', '{total} trophies on the shelf.'] },
  ride: { ch: 'rides', label: '{ship}', q: 'What did {you} drive most?', qChoice: 'What did {you} drive when {you} had the choice?',
    what: 'Time driven in recorded matches. The {starter} is a starting ship: every game begins in one. The ship of choice is the most driven of the others.',
    whatPlain: 'The ship {you} drove for the most time in recorded matches.',
    lines: ['{hours} hours in one ship.', '{hours} hours, {kills} kills, one ship.', 'Spent {hours} hours in this.'],
    choice: ['{hours} hours in the {ship}. {Your} ship of choice.', 'Out of the starting ship and into the {ship}: {hours} hours.', '{hours} hours, {kills} kills in the {ship}.'] },
  ace: { ch: 'rides', label: 'Ace of the Hangar', q: 'Which ship {are} {you} actually good in?',
    what: 'The ship {you} rank{s} highest in, averaged over damage a minute, kills per death and deaths an hour.',
    lines: ['{ship}: {place} of {pool} for {what}.', 'Put {you} in the {ship} and stand back.', 'Best work of the year, in the {ship}.'] },
  avoid: { ch: 'rides', label: 'Stay Out of That One', q: 'Which ship went worst for {you}?',
    what: 'The ship {you} rank{s} lowest in, averaged over damage a minute, kills per death and deaths an hour.',
    lines: ['{ship}: {place} of {pool} for {what}.', 'The {ship} did {you} no favours.', 'Lowest standing of the year, in the {ship}.'] },
  weapon: { ch: 'rides', label: 'Weapon of Choice', q: 'What did {you} do {your} damage with?',
    what: 'Bars are total damage with each weapon. Damage a minute counts the minutes a weapon was in use: from its first shot to its last in each stay in a ship.',
    lines: ['{top} did the talking.', '{dmg} damage with the {top}.', 'Mostly the {top}.'],
    rate: ['{best}: {dpm} damage a minute. {place} of {pool} who use it.', '{top} did the talking.', '{dmg} damage with the {top}.'] },
  barndoor: { ch: 'rides', label: 'Barn Door', q: 'Which weapon can {you} not hit with?',
    what: 'The weapon {you} hit{s} with least often, measured against the other players who fire it.',
    lines: ['{You} and the {wpn} need to see other people.', '{v} with the {wpn}. {place} of {pool} who fire it.', 'The {wpn} deserves better.'] },
  loadout: { ch: 'rides', label: 'Signature Loadout', q: 'What is {your} weapon combo?',
    what: 'The two weapons {you} ran together on one ship in the most games.',
    lines: ['{pair}. {games} games together.', '{games} games with {pair}.', 'Same two guns, {games} times.'] },
  truecolours: { ch: 'rides', label: 'True Colours', q: 'Which faction {do} {you} fight best in?',
    what: 'How {you} rank{s} as a thug on each faction, by damage dealt minus damage taken per match, accuracy and win rate.',
    lines: ['Best as {top}.', 'The numbers say {top}.', '{top} suits {you}.'] },
  nemesis: { ch: 'people', label: 'Nemesis', q: 'Who had {your} number?',
    what: 'The opponent who killed {you} the most in recorded matches.',
    lines: ['{them} did {taken} damage to {you}. Personal.', 'Killed by {them} {deaths} times.', '{them}. Every damn time.'] },
  target: { ch: 'people', label: 'Favourite Target', q: 'Who did {you} pick on?',
    what: 'The opponent {you} killed the most in recorded matches.',
    lines: ['{dealt} damage into {them}.', '{them} died to {you} {kills} times.', 'Poor {them}.'] },
  frenemy: { ch: 'people', label: 'Frenemies', q: 'Who is {your} best enemy?',
    what: 'The opponent {you} traded the most damage with, both ways, in recorded matches.',
    lines: ['{total} damage traded with {them}.', '{you} and {them}, all year.', 'Get a room, or a referee.'] },
  wingman: { ch: 'people', label: 'Wingman', q: 'Who {do} {you} win with?',
    what: 'The teammate {you} won the largest share of decided games with.',
    lines: ['{w} wins in {g} games with {them}.', 'With {them}: {w} and {l}.', 'Keep {them} close.'] },
  cursed: { ch: 'people', label: 'Cursed Duo', q: 'Who {do} {you} lose with?',
    what: 'The teammate {you} won the smallest share of decided games with.',
    lines: ['{l} losses in {g} games with {them}.', 'With {them}: {w} and {l}.', 'Maybe stop queueing together.'] },
  regulars: { ch: 'people', label: 'Regulars', q: 'Who was always there?',
    what: 'The players who shared the most games with {you}, on either side, in any game of the year.',
    lines: ['{g} lobbies shared with {them}.', '{them}, {g} times.', 'Could not get rid of {them}.'] },
  bosses: { ch: 'people', label: 'Good Boss, Bad Boss', q: 'Which commander suits {you}?',
    what: 'The commanders {you} won the largest and the smallest share of decided games under, as a thug.',
    lines: ['Won {gw} of {gg} under {good}. {bw} of {bg} under {bad}.', '{good} gets results. {bad} does not.', 'Pick {good}. Dodge {bad}.'] },
  duelsheet: { ch: 'cmd', label: 'Command ELO', q: 'Where did {your} commander rating start and finish?',
    what: 'VSR-C is the commander ELO rating: it moves with every decided game {you} command{s}, by more against a higher-rated commander. Wins, losses and the ladder place count {year}’s commander games.',
    up: ['Up {delta} on the year. {w} and {l}.', 'Finished {place} of {ladder}. Climbing.', 'Started {start}, finished {end}.'],
    down: ['Down {delta} on the year. {w} and {l}.', 'Finished {place} of {ladder}. Sliding.', 'Started {start}, finished {end}. Ouch.'] },
  bogey: { ch: 'cmd', label: 'Bogey Commander', q: 'Who {do} {you} beat, and who beats {you}?',
    what: 'The commanders {you} {have} the best and the worst win-loss record against, commander against commander.',
    lines: ['{bw} and {bl} against {best}. {ww} and {wl} against {worst}.', 'Owns {best}. Owned by {worst}.', '{best} is free. {worst} is a problem.'] },
  opening: { ch: 'cmd', label: 'Opening Book', q: 'How {do} {you} start a game?',
    what: 'How {you} open{s} a game as commander: the scavs built before anything else, then the average time to each first step. Each number is averaged over the games that got that far.',
    lines: ['{lead} scavs before anything else, on average.', '{lead} scavs first, over {games} games.', 'Opens with {lo} to {hi} scavs.'] },
  climb: { ch: 'verdict', label: 'The Climb', q: 'Where did {you} start and finish?',
    what: 'VSR-T is the thug rating. This is the band {you} started and finished {year} in, and {your} place on the thug ladder.',
    up: ['Started in {start}. Finished in {end}.', '{place} of {ladder} on the thug ladder.', 'Up the ladder.'],
    down: ['Started in {start}. Finished in {end}.', '{place} of {ladder} on the thug ladder.', 'Down a rung or two.'],
    flat: ['{end} all year.', '{place} of {ladder} on the thug ladder.', 'Held the line in {end}.'] },
  shape: { ch: 'verdict', label: 'The Shape of {You}', q: 'What kind of player {are} {you}?',
    what: '{Your} average on each performance axis, against the middle of the pool.',
    lines: ['Strongest on {best}. Weakest on {worst}.', 'All {best}, no {worst}.', '{best} carries it. {worst} does not.'] },
  best: { ch: 'verdict', label: 'Best in the Playerbase', q: 'Where did nobody beat {you}?',
    what: 'Every stat where {you} finished alone in first place among the players ranked on it.',
    lines: ['Number one, {n} times over. The rest are bums.', '{n} boards with nobody above {you}.', 'First. {n} times.'] },
  worst: { ch: 'verdict', label: 'Worst in the Playerbase', q: 'Where did everybody beat {you}?',
    what: 'Every stat where {you} finished alone in last place among the players ranked on it.',
    lines: ['Dead last. Somebody had to be, and {you} volunteered.', '{n} boards with nobody below {you}.', 'Last. {n} times. Consistent.'] },
  verdict: { ch: 'verdict', label: '{title}', q: 'So who {were} {you} in {year}?',
    what: 'The title is the name of a board where {you} finished alone in the top three: the best finish wins.',
    whatPlain: 'A title comes from a board where a player finishes alone in the top three. With no such finish, it comes from {your} games and role.' },
  poster: { ch: 'verdict', label: 'Service Record' },
};

/* Plain names for stats, used where a list names many of them at once
 * (Best and Worst in the Playerbase, board mode). A name says what is
 * counted and whose it is, so nobody has to guess: "enemy extractors
 * destroyed", never "extractors killed". */
const STAT_WORDS = {
  acc: 'share of shots that hit something', acc_pvp: 'share of shots that hit a player', acc_pve: 'share of shots that hit an AI unit or a building', activity: 'Movemint score, average per match',
  aikills_pg: 'AI units and buildings killed per match', ammo_out_pg: 'times out of ammo per match',
  awards_pg: 'match awards won per match', awards_total: 'match awards won',
  base_dmg_pg: 'damage to enemy buildings other than extractors, per match', brawl: 'share of damage to players dealt from close range',
  cancels_pg: 'builds cancelled per match', closer_pg: 'shared player kills finished per match', closer_total: 'shared player kills finished',
  commanded: 'games commanded', crates_pg: 'powerup crates picked up per match', crates_total: 'powerup crates picked up',
  deaths_pg: 'deaths per match', deaths_total: 'deaths', dmg_pg: 'damage dealt to all enemies per match',
  ebase_foot_sec_total: 'time on foot inside the enemy base', ebase_sec_total: 'time inside the enemy base',
  ebase_share: 'share of game time inside the enemy base',
  enders_pg: 'share of matches ended by their kill on a Recycler or Factory', enders_total: 'game-ending kills on a Recycler or Factory',
  ext_dmg_pg: 'damage to enemy extractors per match', extractors_pg: 'enemy extractors destroyed per match', extractors_total: 'enemy extractors destroyed',
  factory_avg: 'average time to the first factory', ff_pg: 'damage dealt to teammates per match',
  first_bloods_pg: 'share of matches with the first player kill', first_bloods_total: 'first player kills of a match',
  first_unit_avg: 'average time to the first factory-built ship', float_avg: 'share of scrap capacity left unspent',
  foot_sec_total: 'time on foot', foot_share: 'share of game time on foot', games_all: 'games played',
  hit_players: 'of shots that hit, how many hit a player', home_pct: 'share of game time inside own base', hours_all: 'hours played',
  income_pm: 'scrap income per minute', kd_pvp: 'player kills per death to a player',
  kills_pg: 'kills per match, players and AI together', kills_total: 'kills, players and AI together', km_total: 'distance covered',
  lead_scavs: 'scavs built before anything else', lock_pct: 'share of game time with a target locked', longest_gap: 'longest break between games, in days',
  loose_pm: 'loose scrap collected by the team per minute', loss_streak: 'longest losing streak', lowhp_pct: 'share of game time at low health',
  min_per_death: 'minutes of play per death', net_pg: 'damage dealt minus damage taken, per match', night_streak: 'most days played in a row',
  nights_all: 'game nights', open_loose: 'loose scrap collected in the first four minutes', path_pm: 'metres covered per minute',
  pilot_kills_pg: 'players killed on foot per match', pilot_kills_total: 'players killed on foot', pkills_pg: 'player kills per match',
  pods_denied_pg: 'service pods shot per match', pods_denied_total: 'service pods shot',
  pods_pg: 'service pods picked up per match', pods_total: 'service pods picked up',
  pool1_avg: 'average time to the first extractor', pools3_avg: 'average time to three pools', pools5_share: 'share of games reaching five pools',
  pools3_held: 'time on three or more pools per match', pools3_share: 'share of the game on three or more pools',
  puppet_pm: 'damage done by their AI units per minute', pvp_dmg_pg: 'damage dealt to players per match', pvp_kills_total: 'player kills',
  reach: 'share of damage to players dealt from long range', scavs_p10: 'scavs built per ten minutes',
  self_dmg_pg: 'damage to self per match', self_kills_pg: 'self kills per match', self_kills_total: 'self kills',
  ship_value_pg: 'scrap value of combat ships built per match', ships_pg: 'ships built per match',
  shots_pg: 'shots fired per match', shots_pm: 'shots fired per minute', shots_total: 'shots fired',
  sniped_pg: 'times sniped out of a ship per match', sniped_ph: 'times sniped out of a ship per hour', sniped_total: 'times sniped out of a ship',
  snipes_pg: 'snipes per match', snipes_ph: 'snipes per hour', snipes_total: 'snipes',
  steals_pg: 'enemy ships stolen per match', steals_ph: 'enemy ships stolen per hour on foot in the enemy base', steals_total: 'enemy ships stolen',
  sunk_pg: 'scrap lost to cancelled builds, per match', taken_pg: 'damage taken from players per match', thugged: 'games as a thug',
  upg_avg: 'average time to the first upgrade', variety: 'different ships driven per match',
  win_pct: 'win rate', win_pct_cmd: 'win rate as commander', win_pct_thug: 'win rate as a thug', win_streak: 'longest winning streak', wins: 'wins',
};

/* What each stat measures, in one plain sentence. Printed in the small
 * print of every board and every ranked card, ahead of who it is ranked
 * against. {you} {your} {s} {yourself} become "the player" on a board and
 * "you" or the name on a personal card. "An average match" is a mean; "a typical match" is the middle
 * match of the year (a median), used where one long game would skew a
 * mean. scripts/check_wrapped.py fails the build when a stat in the data
 * has no entry here or in STAT_WORDS. */
const STAT_WHAT = {
  acc: 'The share of shots fired that hit anything: a player, an AI unit or a building.',
  acc_pvp: 'The share of shots fired that hit a player. A miss has no target, so this is a share of every shot, not a hit rate against players alone.',
  acc_pve: 'The share of shots fired that hit an AI unit or a building. With the share that hit a player it adds up to the hit rate.',
  activity: 'The 0 to 100 activity score from each match’s Movemint tab, averaged over the year.',
  aikills_pg: 'Kills on anything that is not a player (scavs, extractors, turrets, AI ships, buildings) in an average match.',
  ammo_out_pg: 'How many times the ammo ran dry in an average match.',
  awards_pg: 'Match awards won in an average match. These are the awards shown on each match page.',
  awards_total: 'Match awards won over the year. These are the awards shown on each match page.',
  base_dmg_pg: 'Damage {your} own shots did to enemy buildings other than extractors, in an average match.',
  brawl: 'Of the damage dealt to players, the share dealt from close range.',
  cancels_pg: 'Builds cancelled in a typical match as commander.',
  closer_pg: 'Player kills where a teammate also did damage and {you} landed the last hit, in an average match.',
  closer_total: 'Player kills where a teammate also did damage and {you} landed the last hit, over the year.',
  commanded: 'Games played as commander, among 3v3s and up.',
  crates_pg: 'Powerup crates (a weapon or a special) picked up in an average match.',
  crates_total: 'Powerup crates (a weapon or a special) picked up over the year.',
  deaths_pg: 'Deaths in an average match, whoever or whatever fired.',
  deaths_total: 'Deaths in recorded matches, whoever or whatever fired.',
  dmg_pg: 'Damage dealt to every enemy (players, AI units and buildings) in an average match.',
  ebase_foot_sec_total: 'Time spent on foot inside the enemy base, added up over the year.',
  ebase_sec_total: 'Time spent inside the enemy base, in a ship or on foot, added up over the year.',
  ebase_share: 'The share of game time spent inside the enemy base, in a ship or on foot.',
  enders_pg: 'The share of matches that ended within a minute of {your} kill on an enemy Recycler or Factory.',
  enders_total: 'Matches that ended within a minute of {your} kill on an enemy Recycler or Factory.',
  ext_dmg_pg: 'Damage {your} own shots did to enemy extractors in an average match.',
  extractors_pg: 'Enemy extractors {you} destroyed in an average match.',
  extractors_total: 'Enemy extractors {you} destroyed over the year.',
  factory_avg: 'The average time from the start of a game to the first factory.',
  ff_pg: 'Damage dealt to teammates (not to their AI units) in an average match.',
  first_bloods_pg: 'The share of matches where {you} got the first kill on an enemy player.',
  first_bloods_total: 'Matches where {you} got the first kill on an enemy player.',
  first_unit_avg: 'The average time from the start of a game to the first ship out of the factory.',
  float_avg: 'How full the scrap bank sat on average while commanding: scrap held as a share of the most the bank could hold, averaged over the year’s games. A lower number means the scrap got spent.',
  foot_sec_total: 'Time spent out of a ship, added up over the year.',
  foot_share: 'The share of game time spent out of a ship.',
  games_all: 'Every game played in the year, of any size, recorded or from the game sheet.',
  hit_players: 'Of the shots that hit something, the share that hit a player.',
  home_pct: 'The share of game time spent inside {your} own base.',
  hours_all: 'Hours played in the year, in games of any size.',
  income_pm: 'Scrap {your} team took in per minute as commander, from every source.',
  kd_pvp: 'Kills on players divided by deaths to players. AI units count for neither.',
  kills_pg: 'Kills in an average match: players, AI units and buildings together.',
  kills_total: 'Kills over the year: players, AI units and buildings together.',
  km_total: 'Distance covered in recorded matches, added up over the year.',
  lead_scavs: 'How many scavs {you} build{s} as commander before building anything else, on average.',
  lock_pct: 'The share of game time with a target locked.',
  longest_gap: 'The most days in a row without a game.',
  loose_pm: 'Loose scrap {your} team collected per minute of play as commander, over every game with economy data. A rate, so long games and short ones count alike.',
  loss_streak: 'The most decided games lost in a row.',
  lowhp_pct: 'The share of game time spent below a quarter health.',
  min_per_death: 'Minutes of play for each death, whoever or whatever fired.',
  net_pg: 'Damage dealt to every enemy (players, AI units and buildings) minus damage taken from them, in an average match.',
  night_streak: 'The most days in a row with a game.',
  nights_all: 'Nights with one game or more.',
  open_loose: 'Loose scrap {your} team collected in the first four minutes as commander, on average.',
  path_pm: 'Metres covered per minute of play.',
  pilot_kills_pg: 'Enemy players killed while they were on foot, in an average match.',
  pilot_kills_total: 'Enemy players killed while they were on foot, over the year.',
  pkills_pg: 'Kills on other players, in a ship or on foot, in an average match.',
  pods_denied_pg: 'Service pods shot and destroyed in an average match.',
  pods_denied_total: 'Service pods shot and destroyed over the year.',
  pods_pg: 'Service pods (repair and ammo) picked up in an average match.',
  pods_total: 'Service pods (repair and ammo) picked up over the year.',
  pool1_avg: 'The average time from the start of a game to the first extractor on a pool.',
  pools3_avg: 'The average time from the start of a game to three pools held at once. Games that never got there are left out.',
  pools5_share: 'The share of commanded games that reached five pools.',
  pools3_held: 'The average time per commanded game spent holding three pools or more at once. A game that never got to three counts as zero.',
  pools3_share: 'The share of a commanded game spent holding three pools or more at once.',
  puppet_pm: 'Damage done by {your} AI units as commander, per minute of play.',
  pvp_dmg_pg: 'Damage dealt to other players in an average match.',
  pvp_kills_total: 'Kills on other players over the year.',
  reach: 'Of the damage dealt to players, the share dealt from long range.',
  scavs_p10: 'Scavs {your} side finished building per ten minutes of play as commander, replacements included. A rate, so long games and short ones count alike.',
  self_dmg_pg: 'Damage {your} own shots did to {yourself} in an average match.',
  self_kills_pg: 'Times {you} killed {yourself} in an average match.',
  self_kills_total: 'Times {you} killed {yourself} over the year.',
  ship_value_pg: 'The scrap cost of the combat ships built in a typical match as commander.',
  ships_pg: 'Ships built in a typical match as commander.',
  shots_pg: 'Shots fired in an average match.',
  shots_pm: 'Shots fired per minute of play.',
  shots_total: 'Shots fired in recorded matches over the year.',
  sniped_pg: 'Times sniped out of a ship in an average match.',
  sniped_ph: 'Times sniped out of a ship per hour of play.',
  sniped_total: 'Times sniped out of a ship over the year.',
  snipes_pg: 'Enemy players sniped out of their ship in an average match.',
  snipes_ph: 'Enemy players sniped out of their ship per hour of play.',
  snipes_total: 'Enemy players sniped out of their ship over the year.',
  steals_pg: 'Enemy ships stolen in an average match: boarded on foot inside the enemy base and kept.',
  steals_ph: 'Enemy ships stolen per hour spent on foot inside the enemy base.',
  steals_total: 'Enemy ships stolen over the year: boarded on foot inside the enemy base and kept.',
  sunk_pg: 'Scrap lost by cancelling builds already under way (their cost minus the refund), in a typical match as commander.',
  taken_pg: 'Damage taken from other players in an average match.',
  thugged: 'Games played as a thug, among 3v3s and up.',
  upg_avg: 'The average time from the start of a game to the first upgrade.',
  variety: 'Different ships driven for half a minute or more in an average match.',
  win_pct: 'Wins as a share of decided games, commanding and thugging together.',
  win_pct_cmd: 'Wins as a share of decided games as commander.',
  win_pct_thug: 'Wins as a share of decided games as a thug.',
  win_streak: 'The most decided games won in a row.',
  wins: 'Games won, commanding and thugging together.',
};
/* The same, for the cuts: one sentence per kind of cut. {x} is the ship,
 * weapon, combo, faction or crate the stat is cut by. */
const CUT_WHAT = {
  'ship:kd': 'Kills in the {x} divided by deaths in it, on players and AI units alike.',
  'ship:dpm': 'Damage dealt from the {x}, per minute driving it.',
  'ship:dph': 'Deaths in the {x}, per hour driving it.',
  'ship:hours': 'Hours driving the {x} in recorded matches.',
  'wpn:acc': 'The share of {x} shots that hit anything.',
  'wpn:dpm': 'Damage with the {x} per minute it was in use: from its first shot to its last in each stay in a ship.',
  'pair:games': 'Games on the {x} combo.',
  'pair:dmg_pg': 'Damage {x} did together, per game on the combo.',
  'fac:net_pg': 'Damage dealt minus damage taken, per match as a thug on {x}.',
  'fac:acc': 'The share of shots that hit anything, as a thug on {x}.',
  'fac:win': 'Wins as a share of decided games as a thug on {x}.',
  'fac:games': 'Games as a thug on {x}.',
  'fcmd:games': 'Games commanding {x}.',
  'fcmd:win': 'Wins as a share of decided games commanding {x}.',
  'fcmd:income_pm': 'Scrap taken in per minute, commanding {x}.',
  'fcmd:upg_avg': 'The average time to the first upgrade, commanding {x}.',
  'fcmd:armory_avg': 'The average time from the start of a game to an Armory standing, commanding {x}.',
  'fcmd:relay_tech_avg': 'The average time from the start of a game to both a Relay Bunker and a Tech Center standing, commanding {x}.',
  'fcmd:forge_dower_avg': 'The average time from the start of a game to both a Forge and a Dower standing, commanding {x}.',
  'fcmd:overseer_avg': 'The average time from the start of a game to an Overseer Array standing, commanding {x}.',
  'fcmd:arsenal_avg': 'The average time from the start of a game to an Arsenal standing, commanding {x}.',
  'fcmd:mega_avg': 'The average time from the start of a game to a Mega Xenomator standing, commanding {x}.',
  'fcmd:hedoux_avg': 'The average time from the start of a game to the first Hedoux built, commanding {x}.',
  crate: 'Crates of this kind picked up over the year.',
  award: 'Times this match award was won over the year.',
};
const CUT_WORDS = {
  kd: 'kills per death', dpm: 'damage per minute', dph: 'deaths per hour', hours: 'hours', acc: 'share of shots that hit something',
  net_pg: 'net damage', win: 'win rate', games: 'games', income_pm: 'income', upg_avg: 'time to first upgrade', dmg_pg: 'damage per match',
  armory_avg: 'time to an Armory', relay_tech_avg: 'time to a Relay Bunker and Tech Center', forge_dower_avg: 'time to a Forge and Dower',
  overseer_avg: 'time to an Overseer Array', arsenal_avg: 'time to an Arsenal', mega_avg: 'time to a Mega Xenomator', hedoux_avg: 'time to the first Hedoux',
};
const FACTIONS = { i: 'ISDF', f: 'Scion', e: 'Hadean' };
export const factionName = (f) => FACTIONS[f] || f;

/* Words a label can use that deserve a line of explanation. A label that
 * matches gets a "?" beside it (kit.js labelEl). */
const GLOSSARY = [
  { match: /tardigrade/i, term: 'Tardigrade',
    text: 'Also called a water bear. A microscopic animal that survives cold near absolute zero, heat over 300°F, crushing ocean pressure and the vacuum of space. When things get bad it dries out into a dormant state called a tun and waits. Very hard to kill.' },
];
export const glossOf = (label) => GLOSSARY.find((g) => g.match.test(label || '')) || null;

/* "ship:i:Tank:kd" -> "ISDF Tank, kills per death". */
export function statWords(id, data, withSeat) {
  const parts = id.split(':');
  const tail = CUT_WORDS[parts[parts.length - 1]] || parts[parts.length - 1];
  if (parts[0] === 'ship') {
    const key = `${parts[1]}:${parts[2]}`;
    return `${(data.ships[key] || {}).label || parts[2]}, ${tail}`;
  }
  if (parts[0] === 'wpn') return `${parts[1]}, ${tail}`;
  if (parts[0] === 'pair') return `${parts[1]}, ${tail}`;
  if (parts[0] === 'fac') return `As ${factionName(parts[1])}, ${tail}`;
  if (parts[0] === 'fcmd') return `Commanding ${factionName(parts[1])}, ${tail}`;
  if (parts[0] === 'crate') return `${((data.crates || []).find((c) => c.key === parts[1]) || {}).name || parts[1]} crates picked up`;
  if (parts[0] === 'award') return `${(data.awards.labels || {})[parts[1]] || parts[1]} awards`;
  // The seat is said only where nothing else on the card says it (a list of mixed stats).
  const seat = !withSeat ? '' : parts[1] === 'c' ? ' (while commanding)' : parts[1] === 't' ? ' (while thugging)' : '';
  return (STAT_WORDS[parts[0]] || parts[0].replace(/_/g, ' ')) + seat;
}

/* What a stat measures, as one sentence. "ship:i:Tank:kd" reads off the
 * cut's pattern; "loose_pm:c" off the stat's own entry. */
export function whatOf(id, data, w) {
  // A board speaks of "the player"; a personal card of "you" or the name.
  const who = w ? { you: w.you, your: w.your, s: w.s, yourself: w.you === 'you' ? 'yourself' : 'themselves' }
    : { you: 'the player', your: 'the player’s', s: 's', yourself: 'themselves' };
  const parts = id.split(':');
  const kind = parts[0];
  if (kind === 'crate' || kind === 'award') return CUT_WHAT[kind];
  if (['ship', 'wpn', 'pair', 'fac', 'fcmd'].includes(kind)) {
    const tpl = CUT_WHAT[`${kind}:${parts[parts.length - 1]}`];
    const x = kind === 'ship' ? ((data.ships || {})[`${parts[1]}:${parts[2]}`] || {}).label || parts[2]
      : kind === 'fac' || kind === 'fcmd' ? factionName(parts[1]) : parts[1];
    return tpl ? fill(tpl, { x }) : '';
  }
  return fill(STAT_WHAT[kind] || '', who);
}
