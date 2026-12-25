#!/usr/bin/env python3
"""VSR Wrapped: the built numbers as plain-text tables.

Used through `build_wrapped.py --review <file> [--player <steam64>]`.
Every board prints its headline rows, the pool, the median and the
minimum, so a number that looks wrong can be traced to the stat that
made it. With --player the tables also carry that player's row and end
with their full card list.
"""

from __future__ import annotations

from wrapped_corpus import FACTION_NAMES

CHAPTERS = (
    ("leaders", "LEADERBOARDS"), ("losers", "LOSERBOARDS"), ("specialists", "SPECIALISTS"),
    ("commanders", "COMMANDERS"), ("opening", "OPENING BOOK"), ("awards", "AWARDS NIGHT"),
)
ROWS_SHOWN = 5


def hms(sec) -> str:
    sec = int(round(sec or 0))
    return f"{sec // 3600}:{sec % 3600 // 60:02d}:{sec % 60:02d}"


def fmt(v, kind) -> str:
    if v is None:
        return "-"
    if kind == "int":
        return f"{v:,.0f}"
    if kind == "d1":
        return f"{v:,.1f}"
    if kind == "d2":
        return f"{v:,.2f}"
    if kind == "pct":
        return f"{v * 100:.1f}%"
    if kind == "sec":
        return f"{int(v) // 60}:{int(v) % 60:02d}"
    if kind == "hms":
        return hms(v)
    if kind == "hours":
        return hms(v * 3600)
    if kind == "km":
        return f"{v:,.0f} km"
    return str(v)


BASIS = {
    "games": "games", "bh_games": "games with hit data", "pos_games": "games with position data",
    "lock_games": "games with lock data", "lowhp_games": "games", "snipe_games": "games with snipe data",
    "pk_games": "games with pickup data", "res_games": "commanded games with economy data",
    "build_games": "commanded games with build data", "pools3_n": "games reaching three pools",
    "held_games": "commanded games with economy data", "tech_games": "games where it got built",
    "upg_n": "games with an upgrade", "factory_n": "games with a factory", "unit_n": "games with a factory-built ship",
    "decided": "decided games", "ebase_foot_sec": "seconds on foot in enemy bases",
    "sec_in_ship": "seconds in the ship", "games_on_faction": "games on the faction",
    "res_games_on_faction": "commanded games with economy data on the faction",
    "games_with_weapon": "games with the weapon fired", "built_games": "recorded games that name the building hit", "games_with_both": "games with both weapons proven on one ship",
    "decided_together": "decided games together", "games_against": "games against each other",
    "decided_duels": "decided matches",
}


def _min_text(stat) -> str:
    m = stat.get("min")
    if not m:
        return "no minimum"
    text = f"min {m['n']:,} {BASIS.get(m['basis'], m['basis'])}"
    if m.get("shots"):
        text += f" and {m['shots']:,} counted shots"
    if m.get("sec"):
        text += f" and {m['sec'] // 60:,} minutes in use"
    if stat.get("role") == "commander" and stat.get("layer") == "recorded":
        text += ", 20 recorded games commanded"
    return text


def render(result: dict, focus: str | None = None) -> str:
    com, players = result["community"], result["players"]
    stats, names = com["stats"], {pid: p["name"] for pid, p in com["players"].items()}
    L: list[str] = []
    out = L.append

    def name(p):
        return " & ".join(names.get(x, x) for x in p) if isinstance(p, list) else names.get(p, p)

    def head(title):
        out("")
        out("=" * 78)
        out(title)
        out("=" * 78)

    def board(b, rows_shown=ROWS_SHOWN):
        stat = stats[b["stat"]]
        rows = stat["rows"] if b["end"] == "top" else stat["rows"][::-1]
        scope = {"activity": "all games", "year": "whole year, even games", "recorded": "recorded even games"}[stat["layer"]]
        out("")
        out(f"{b['label']}  |  {b['q']}")
        out(f"  [{b['stat']}] {scope}, {stat['role']}; {_min_text(stat)}; pool {stat['pool']}; median {fmt(stat['median'], stat['fmt'])}")
        shown = rows[:rows_shown]
        for i, r in enumerate(shown, 1):
            mark = " <" if focus and r["p"] == focus else ""
            span = f"  ({r['from']} to {r['to']})" if r.get("from") else ""
            out(f"  {i:>2}. {name(r['p']):<24} {fmt(r['v'], stat['fmt']):>12}   n={r.get('n', ''):,}{span}{mark}")
        if focus and all(r["p"] != focus for r in shown):
            for i, r in enumerate(rows, 1):
                if r["p"] == focus:
                    out(f"  {i:>2}. {name(r['p']):<24} {fmt(r['v'], stat['fmt']):>12}   n={r.get('n', ''):,} <")

    c = com["counters"]
    head(f"VSR WRAPPED {com['year']}: NUMBERS REVIEW")
    out(f"Games through {com['corpus_latest']} (recorded through {com['recorded_latest']}).")
    out("Three sets: ALL = every recorded match plus every sheet-only game (activity only);")
    out("EVEN = exactly even 3v3, 4v4, 5v5 (records, roles, pairs); RECORDED EVEN = the even")
    out("games that have a recording (combat, movement, economy). Rows flagged as spectator,")
    out("low activity or zero damage never count toward a performance stat.")
    out("")
    out("Reading a board: [stat id] set, seat; minimum; pool = players ranked; then the rows,")
    out("with n = the games (or other basis) behind each value. Thug boards use thug games")
    out("only and commander boards commanded games only. Accuracy is shots that hit")
    out("anything over shots fired. Recordings before 2026-10-17 logged hits on players only,")
    out("so hits on everything else are rebuilt from damage events and topped up for the few")
    out("weapons whose hits deal no damage (scripts/wrapped_hits.py).")
    out("Commander counts per game (scavs, ships, cancels, loose) are medians, so one")
    out("two-hour game does not set the board.")

    head("1. THE YEAR IN NUMBERS")
    out(f"Players {c['players']} ({len(c['new_players'])} new in {com['year']}, {c['returning_players']} returning)")
    out(f"Games {c['games']:,} ({c['recorded_games']} recorded, {c['sheet_games']} sheet only), {hms(c['hours'] * 3600)} of play")
    out(f"Even 3v3-5v5 games {c['even_games']}, of which recorded {c['recorded_even_games']}")
    out(f"Game nights {c['nights']}; busiest {c['busiest_night']['night']} with {c['busiest_night']['games']} games")
    out("Sizes (even games): " + ", ".join(f"{k}v{k} {v}" for k, v in com["sizes"].items()))
    out("All formats: " + ", ".join(f"{k} {v}" for k, v in sorted(c["formats"].items(), key=lambda kv: -kv[1])))
    out("By month: " + ", ".join(f"{k[5:]} {v['games']}" for k, v in c["months"].items()))
    out("")
    out("Tally over all recorded matches:")
    out(f"  kills {c['kills']:,} (players killing players {c['player_kills']:,}), shots {c['shots']:,}, service pods grabbed {c['pickups']:,}, crates {c['crates']:,}")
    out(f"  named snipes {c['snipes']:,}, ships stolen (even games) {c['steals']:,}, ships built {c['ships_built']:,}, scrap earned {c['scrap']:,}")
    out(f"  distance {c['km']:,.0f} km, time on foot {hms(c['foot_hours'] * 3600)}")

    n = 2
    for chapter, title in CHAPTERS:
        head(f"{n}. {title}")
        n += 1
        for b in com["boards"]:
            if b["chapter"] == chapter:
                board(b)
        if chapter == "opening":
            out("")
            out("The Playbook  |  What does each commander open with? (scavs built before anything else, then the next two builds; service pods skipped)")
            for pid, pb in sorted(com["playbook"].items(), key=lambda kv: -kv[1]["games"]):
                out(f"  {name(pid):<20} {pb['used']:>2} of {pb['games']:>2} games, {pb['distinct']:>2} distinct openers: {pb['opener']}")
        if chapter == "commanders":
            out("")
            out("The Ladder  |  How did the VSR-C ladder finish? (listed commanders)")
            for i, r in enumerate(com["ratings"]["vsr_c"], 1):
                out(f"  {i:>2}. {name(r['p']):<24} {r['rating']:>6.0f}   {com['year']} matches {r['w']}-{r['l']}, start {r['start']:.0f}, peak {r['peak']:.0f}, low {r['low']:.0f}")

    head(f"{n}. RIVALRIES AND DUOS")
    n += 1
    for pb in com["pair_boards"]:
        stat = com["pairs"][pb["pairs"]]
        rows = stat["rows"] if pb["end"] == "top" else stat["rows"][::-1]
        out("")
        out(f"{pb['label']}  |  {pb['q']}")
        out(f"  [{pb['pairs']}] {_min_text(stat)}; pool {stat['pool']}")
        for i, r in enumerate(rows[:ROWS_SHOWN], 1):
            if pb["pairs"] in ("frenemies", "lunch_money"):
                extra = f"damage {r['ab']:,.0f} vs {r['ba']:,.0f}, kills {r['kab']} vs {r['kba']}, {r['n']} games"
            else:
                extra = f"{r['w']}-{r['l']} in {r['g']} games"
            out(f"  {i:>2}. {name(r['p']):<34} {fmt(r['v'], stat['fmt']):>10}   {extra}")

    head(f"{n}. MAPS, FACTIONS AND GEAR")
    n += 1
    out("Most-played maps (even games), typical length, best and worst record with 5+ decided games:")
    for m in com["maps"][:12]:
        ma, dm = m.get("master"), m.get("doormat")
        own = f"best {name(ma['p'])} {ma['w']}-{ma['l']}" if ma else ""
        own += f", worst {name(dm['p'])} {dm['w']}-{dm['l']}" if dm else ""
        out(f"  {m['title']:<22} {m['games']:>3} games  median {fmt(m['median_sec'], 'sec'):>6}   {own}")
    timed = sorted((m for m in com["maps"] if m["games"] >= 8 and m["median_sec"]), key=lambda m: -m["median_sec"])
    if timed:
        out(f"  Longest map (8+ games): {timed[0]['title']} {fmt(timed[0]['median_sec'], 'sec')}; shortest: {timed[-1]['title']} {fmt(timed[-1]['median_sec'], 'sec')}")
    out("")
    out("Faction Wars (commander picks, even games):")
    for f, v in com["factions"]["picks"].items():
        out(f"  {v['name']:<7} picked {v['n']:>4} ({fmt(v['share'], 'pct')}), won {v['wins']} of {v['decided']} decided ({fmt(v['win'], 'pct')})")
    for m in com["factions"]["matchups"]:
        out(f"  {FACTION_NAMES[m['a']]} vs {FACTION_NAMES[m['b']]}: {m['a_wins']}-{m['b_wins']}")
    out("")
    out("Guns (recorded even games), by damage:")
    out(f"  {'weapon':<18} {'damage':>12} {'shots':>10} {'accuracy':>9} {'users':>6}")
    for w in com["gear"]["weapons"][:20]:
        out(f"  {w['name']:<18} {w['dealt']:>12,.0f} {w['shots']:>10,} {fmt(w['acc'], 'pct'):>9} {w['users']:>6}")
    out("")
    out("Rides (recorded even games), by hours:")
    out(f"  {'ship':<18} {'hours':>9} {'pilots':>7} {'kills':>7} {'deaths':>7} {'deaths/h':>9}")
    for s in com["gear"]["ships"][:16]:
        out(f"  {s['label']:<18} {hms(s['hours'] * 3600):>9} {s['pilots']:>7} {s['kills']:>7,} {s['deaths']:>7,} {s['deaths_ph']:>9}")

    head(f"{n}. BY SHIP, FACTION, WEAPON AND PAIRING")
    n += 1
    out("Each cut shows only when 5 or more players clear its floor. Top 3 and the last place.")
    group = None
    for b in com["cut_boards"]:
        stat = stats[b["stat"]]
        if b["group"] != group:
            group = b["group"]
            out("")
            out(f"-- {group} --")
        rows = stat["rows"] if b["end"] == "top" else stat["rows"][::-1]
        cells = [f"{name(r['p'])} {fmt(r['v'], stat['fmt'])}" for r in rows[:3]]
        tail = f" ... last {name(rows[-1]['p'])} {fmt(rows[-1]['v'], stat['fmt'])}" if len(rows) > 3 else ""
        mine = ""
        if focus:
            for i, r in enumerate(rows, 1):
                if r["p"] == focus:
                    mine = f"  [you {i} of {len(rows)}: {fmt(r['v'], stat['fmt'])}]"
        out(f"  {b['label']:<34} pool {stat['pool']:>2}: " + "; ".join(cells) + tail + mine)

    head(f"{n}. RECORDS OF THE YEAR (single games)")
    n += 1
    for r in sorted(com["records"], key=lambda r: r["label"]):
        who = name(r["p"]) if r.get("p") else ""
        out(f"  {r['label']:<26} {fmt(r['v'], r['fmt']):>10}  {who:<20} {r['map_title']:<18} {r['night']}  {r['game']}")

    head(f"{n}. FINAL LADDERS")
    n += 1
    out("VSR-T (band and order only, never a number):")
    for i, r in enumerate(com["ratings"]["vsr_t"], 1):
        out(f"  {i:>2}. {name(r['p']):<24} {r['band']}")
    s = com["ratings"]["season"]
    if s:
        out("")
        out(f"{s['name']} ({s['label']}), VSR-C placed commanders:")
        for i, r in enumerate(s["vsr_c"][:10], 1):
            out(f"  {i:>2}. {name(r['p']):<24} {r['rating']:>6.0f}   {r['w']}-{r['l']}")
        out(f"{s['name']}, VSR-T placed players (top 10): " + ", ".join(name(r["p"]) for r in s["vsr_t"][:10]))

    head(f"{n}. DRAFT TITLES")
    n += 1
    out("One label per player: a board they stand alone on the podium of, else a role label.")
    for row in sorted(result["index"]["players"], key=lambda r: -r["games"]):
        out(f"  {row['name']:<24} {row['games']:>4} games   {row['title']}")

    if focus and focus in players:
        _player(players[focus], com, L, name, n)
    out("")
    return "\n".join(L)


def _player(p, com, L, name, n) -> None:
    out = L.append
    stats = com["stats"]
    a, ro, rec = p["activity"], p["roles"], p["record"]
    out("")
    out("=" * 78)
    out(f"{n}. YOUR {com['year']}: {p['name'].upper()}")
    out("=" * 78)
    t = p["title"]
    out(f"Draft title: {t['label']}" + (f" (place {t['place']} of {t['pool']} on that board)" if t.get("board") else ""))
    out(f"Showing up: {a['games']} games ({a['recorded_games']} recorded, {a['sheet_games']} sheet), {hms(a['hours'] * 3600)}, {a['nights']} nights, {a['first']} to {a['last']}")
    out(f"  busiest night {a['busiest_night']['night']} ({a['busiest_night']['games']} games); longest run of nights {a['night_streak']['n']} ({a['night_streak']['from']} to {a['night_streak']['to']}); longest gap {a['longest_gap']['days'] if a['longest_gap'] else 0} days")
    out("  formats: " + ", ".join(f"{k} {v}" for k, v in sorted(a["formats"].items(), key=lambda kv: -kv[1])))
    out(f"Role (even games): {ro['even_games']} games, commanded {ro['commanded']}, thugged {ro['thugged']}; sizes " + ", ".join(f"{k}v{k} {v}" for k, v in ro["sizes"].items()))
    out(f"Record: {rec['w']}-{rec['l']} overall, {rec['cmd']['w']}-{rec['cmd']['l']} commanding, {rec['thug']['w']}-{rec['thug']['l']} thugging")
    out(f"  best run {rec['win_streak']['n']} wins ({rec['win_streak']['from']} to {rec['win_streak']['to']}); worst run {rec['loss_streak']['n']} losses ({rec['loss_streak']['from']} to {rec['loss_streak']['to']})")
    for k in ("longest", "shortest"):
        g = rec[k]
        if g:
            out(f"  {k} game {hms(g['dur'])} on {g['map_title']} ({g['night']}, {'won' if g['won'] else 'lost' if g['won'] is False else 'no result'})")
    m = p["maps"]
    out(f"Maps: {m['distinct']} played; most played " + ", ".join(f"{x['title']} {x['g']} ({x['w']}-{x['l']})" for x in m["played"][:5]))
    if m["best"]:
        out(f"  best {m['best']['title']} {m['best']['w']}-{m['best']['l']}; worst {m['worst']['title']} {m['worst']['w']}-{m['worst']['l']}" if m["worst"] else f"  best {m['best']['title']} {m['best']['w']}-{m['best']['l']}")
    out("Factions commanded: " + ", ".join(f"{FACTION_NAMES[f]} {v['g']} ({v['w']}-{v['l']})" for f, v in p["factions"].items()))

    pe = p["people"]
    out("")
    out("Friends and enemies:")
    out("  regulars: " + ", ".join(f"{name(x['p'])} {x['g']}" for x in pe["regulars"]))
    for key, label in (("wingman", "wingman"), ("cursed", "cursed duo"), ("good_boss", "good boss"), ("bad_boss", "bad boss"),
                       ("duel_best", "best commander matchup"), ("duel_worst", "worst commander matchup")):
        x = pe.get(key)
        if x:
            out(f"  {label}: {name(x['p'])} {x['w']}-{x['l']} in {x['g']} games")
    for key, label in (("nemesis", "nemesis"), ("tormentor", "most damage taken from"), ("favourite_target", "favourite target"), ("frenemy", "frenemy")):
        x = pe.get(key)
        if x:
            out(f"  {label}: {name(x['p'])}: you killed them {x['kills']}, they killed you {x['deaths']}; damage {x['dealt']:,.0f} dealt, {x['taken']:,.0f} taken; record against {x['w']}-{x['l']}")

    r = p.get("recorded")
    if r:
        out("")
        out(f"Recorded even games: {r['games']} ({r['thug_games']} thug, {r['cmd_games']} commander), {hms(r['hours'] * 3600)}")
        for key, label in (("snipe_victim", "favourite snipe victim"), ("sniped_by", "sniped most by"), ("ff_victim", "teammate shot most")):
            if r[key]:
                out(f"  {label}: {name(r[key][0]['p'])} ({r[key][0]['v']:,.0f})")
        out("  crates: " + ", ".join(f"{k} {v}" for k, v in r["crates"].items()))
        out("  awards: " + ", ".join(f"{com['awards']['labels'][k]} {v}" for k, v in sorted(r["awards"].items(), key=lambda kv: -kv[1])))
        for key, label in (("best_game", "best game"), ("worst_game", "worst game")):
            g = r.get(key)
            if g:
                out(f"  {label} (thug, vs lobby): {g['night']} {g['map']} {g['dealt']:,.0f} damage, {g['kills']} kills, {g['deaths']} deaths, {g['z']:+.2f} sd  {g['game']}")
        if r.get("upgrade"):
            u = r["upgrade"]
            out(f"  first upgrade: fastest {fmt(u['fastest']['sec'], 'sec')} ({u['fastest']['night']}), median {fmt(u['median'], 'sec')}, slowest {fmt(u['slowest']['sec'], 'sec')} ({u['slowest']['night']}) over {u['games']} games")
        if r.get("opener"):
            o = r["opener"]
            out(f"  usual opener ({o['used']} of {o['games']} games): {o['opener']}; {o['lead_scavs']} scavs first on average")
        s = p["ships"]
        out("  ships: " + "; ".join(f"{x['label']} {hms(x['sec'])} ({x['kills']}-{x['deaths']})" for x in s["flown"][:6]))
        if s["ace"]:
            out(f"  ace in: {s['ace']['label']}; stay out of: {s['avoid']['label'] if s['avoid'] else '-'}")
        w = p["weapons"]
        out("  weapons by damage: " + "; ".join(f"{x['name']} {x['dealt']:,.0f} ({fmt(x['acc'], 'pct')})" for x in w["used"][:6]))
        if w["best"]:
            out(f"  best weapon by place: {w['best']['name']} ({w['best']['acc_place']} of {w['best']['acc_pool']}); barn door: {w['barn_door']['name']} ({w['barn_door']['acc_place']} of {w['barn_door']['acc_pool']})" if w["barn_door"] else f"  best weapon: {w['best']['name']}")
        if w["signature"]:
            out(f"  signature pairing: {w['signature']['pair']} in {w['signature']['games']} games")

    rt = p["ratings"]
    out("")
    if rt.get("vsr_c"):
        c = rt["vsr_c"]
        out(f"VSR-C: {c['rating']:.0f}, place {c['place']} of {c['ladder']}; {com['year']} start {c['start']:.0f}, peak {c['peak']:.0f}, low {c['low']:.0f}; matches {c['w']}-{c['l']}")
    if rt.get("vsr_t"):
        v = rt["vsr_t"]
        out(f"VSR-T: {v['band']}, place {v['place']} of {v['ladder']}; started the year's games in {v['start_band']}, peaked in {v['peak_band']}")
    for lad in ("season_vsr_c", "season_vsr_t"):
        if rt.get(lad):
            out(f"Season 1 {lad[7:].upper().replace('_', '-')}: place {rt[lad]['place']} of {rt[lad]['pool']}")

    def line(sid, card):
        stat = stats[sid]
        if card.get("unranked"):
            return f"  {sid:<24} {fmt(card['v'], stat['fmt']):>12}   under the minimum (n={card['n']:,}), not ranked"
        lead = stat["rows"][0] if stat["better"] != "low" else stat["rows"][-1]
        tie = " (tied)" if card["tied"] else ""
        return (f"  {sid:<24} {fmt(card['v'], stat['fmt']):>12}   {card['place']:>2} of {card['pool']:<2}{tie:<8}"
                f" best {name(lead['p'])} {fmt(lead['v'], stat['fmt'])}; median {fmt(stat['median'], stat['fmt'])}")

    out("")
    out("Every card (place counts from the good end; from the high end when neither end is better):")
    for sid, card in sorted(p["cards"].items()):
        out(line(sid, card))
    for title, key in (("Best in the playerbase (alone at the good or high end)", "best_in_playerbase"),
                       ("Worst in the playerbase (alone at the bad end)", "worst_in_playerbase")):
        out("")
        out(title + ":")
        for e in p[key]:
            stat = stats[e["stat"]]
            keep = "" if e["holds"] else "  [falls if players under the minimum are let in]"
            out(f"  {e['stat']:<30} {fmt(e['v'], stat['fmt']):>12}  {e['end']} of {e['pool']}{keep}")
        if not p[key]:
            out("  none")
