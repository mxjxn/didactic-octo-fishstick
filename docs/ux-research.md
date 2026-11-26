# NetSiege UX Research & Gap Analysis

**Started:** Nov 26, 2026 · **Method:** competitive research (external) + direct code audit (ours) + player-voice mining
**Status:** Complete — all three research streams merged; backlog prioritized in [`KANBAN.md`](../KANBAN.md).

---

## Part 1 — External findings (competitors & player voices)

*Three research streams running: (a) RISK: Global Domination (SMG), (b) async platforms (Conquer Club / Dominating12 / BGA / Warzone), (c) general player-complaint mining. Findings merged here when they return, with source URLs.*

### Stream A — RISK: Global Domination (SMG; the official, most-successful digital Risk)

**Position:** 79% Mostly Positive on Steam. Its wins: blitz dice, readable board, cross-platform. Its self-inflicted wounds: animation defaults, 60s timers, monetization walls, no async, no spectate, no undo.

| Pattern | Detail | Source |
|---|---|---|
| **Blitz is the killer feature** | One-tap full-battle resolution with win-% readout. Cited in top reviews as why digital beats physical. | [hasbrorisk.com/faq](https://www.hasbrorisk.com/faq), [steamreviews.info/1128810](https://steamreviews.info/game/1128810) |
| **But accidental blitz destroys games** | "Misclicked a blitz and lost everything" — no undo exists. Players demand confirm/guard. | [r/Risk misclick thread](https://www.reddit.com/r/Risk/comments/1dtjbus/sold_game_by_misclick/) |
| **Blitz safety floor** | Conquer Club's Auto-Assault stops when attacker drops to 3 armies and hands control back. | [conquerclub.com](https://www.conquerclub.com/public.php?mode=play-risk-online-6) |
| **Must-move dialog** | Mandatory post-conquest slider: leave 1 behind, move ≥ dice rolled. Players single-roll *deliberately* to dodge the 3-army minimum. (Ours: auto-move dice + stepper = equivalent-plus.) | [tutorial video](https://www.youtube.com/watch?v=V_R5B6kSHUI) |
| **Phase flow: explicit buttons, no undo between phases** | "If I accidentally click to fortify I can't move back to attack" — community begs for it. **We have full-turn Reset Turn; RGD never shipped it.** | [tutorial video](https://www.youtube.com/watch?v=V_R5B6kSHUI) |
| **Cards UI gold standard** | Auto-detects tradable sets (cards "slide into position"), green exclamation badge on hand, Trade Now button, **forced trade at 5 cards**, fixed vs progressive value per game. | [Basic Training video](https://www.youtube.com/watch?v=D3xKTUuGr4E), [Steam discussion](https://steamcommunity.com/app/1128810/discussions/0/600768571255033129) |
| **Colorblind done half-right** | Modes change colors AND territory shapes — but shapes aren't shown on player portraits, so players memorize turn order to map shape→player. Exact request: **tie shapes to the player list.** | [r/Risk x7fdz9](https://www.reddit.com/r/Risk/comments/x7fdz9/color_blind_mode_shapes_related_to_players/), [RGD FB](https://www.facebook.com/riskglobaldomination/posts/968692593318682) |
| **Adjustable UI scale + toggleable names + stats overlays** | Puck size slider, name on/off, per-player troops/territories bar, continent-bonus values on map. | [tutorial video](https://www.youtube.com/watch?v=V_R5B6kSHUI) |
| **Animations = default-on handicap** | Camera zoom per attack eats the turn clock; top advice to newbies: "disable camera animations first." Jarring motion flagged for seizure/migraine. **We have none — keep it that way.** | [Steam thread](https://steamcommunity.com/app/1128810/discussions/0/600769605204488520) |
| **No async, ever** | Multi-year feature request thread unanswered ("put it down... up to 3 days turn lengths"). **Our core model.** | [Steam thread](https://steamcommunity.com/app/1128810/discussions/0/2259060348511840031) |
| **Eliminated players get booted — can't spectate** | 174-helpful review: "WHAT'S THE POINT OF PLAYING FOR HOURS AND THEN BEING BOOTED... CAN'T SEE WHO WON." **We keep eliminated players spectating.** | [Steam reviews](https://steamcommunity.com/app/1128810/reviews/?browsefilter=toprated&filterLanguage=english) |
| **Onboarding** | Guided tutorial + AI advisor; ranked gated behind 3 solo games (confusing). | [r/Risk unlock thread](https://www.reddit.com/r/Risk/comments/11138a9/unlocking_ranked_games) |
| **Quitter "botting out" abuse** | Rejoin window lets quitters return only if their bot is winning; devs shrinking 10min→3min. (Our convert-after-3-misses + no-rejoin is stricter.) | [Google Play](https://play.google.com/store/apps/details?id=com.hasbro.riskbigscreen&hl=en_US) |
| **Monetization drives review bombs** | Token energy limits, ads on start/end/rejoin, features retroactively paywalled — 8,637/41,621 Steam reviews negative, mostly this. **We have zero walls.** | [Steam reviews](https://steamcommunity.com/app/1128810/reviews/?browsefilter=toprated) |

### Stream B — Async platforms (Conquer Club, Dominating12, Warzone, BGA)

**Position:** BGA has no licensed Risk (publisher-license gate), so async Risk belongs to the dedicated sites. Two models: phase-replica (CC, D12) vs order-queue (Warzone).

| Pattern | Detail | Source |
|---|---|---|
| **Fortify range is a first-class game option** | CC offers adjacent / **chained** (one move through owned-connected path — the classic default) / parachute / unlimited, chosen at game creation. **Ours is undefined: unlimited adjacent-hops, no once-per-turn flag = bug, not a design.** | [CC game options](https://conquerclub-boardgames.fandom.com/wiki/Game_Options) |
| **24h rounds are the async norm** | CC 24/48h rounds + 1h to finish a started turn; D12 24h turns, "log in once a day." Pitch: "a few minutes per day." | [CC how-to](https://www.conquerclub.com/public.php?mode=play-risk-online-6), [dominating12.com](https://dominating12.com) |
| **Abandonment handling, three ways** | CC: kick after 3 misses + **deferred-troop compensation** (veterans call it an exploit). D12: 2 misses → auto-resign → **decaying neutrals** (armies halve each round to 3). Warzone: boot timers + optional AI takeover. **Ours: 3 misses → bot conversion. Competitive.** | [CC](https://www.conquerclub.com/public.php?mode=play-risk-online-6), [D12 glossary](https://dominating12.com/tutorial/glossary), [Warzone booting](https://www.warzone.com/wiki/Booting) |
| **Card regimes are the retention dial** | CC escalating 4,6,8,10,12,15,20 / flat by color / weaponized nuclear sets; 5-spoil hand cap forces mid-turn cash-ins. D12 similar. | [CC options](https://conquerclub-boardgames.fandom.com/wiki/Game_Options) |
| **Notification pain: game-start alerts missing** | Warzone players: turn notifications work, but "I don't get notified when a game has begun." | [Warzone forum](https://www.warzone.com/Forum/805349-notifications-working) |
| **Log visualizer for re-entry** | D12: click a log entry → map jumps to that moment; W/S to step. BGA: replay-from-log. Solves "what happened while I was away" in 24h games. | [D12 visualiser](https://dominating12.com/forums/2/general-discussion/3874/new-game-visualiser), [BGA turn-based FAQ](http://en.boardgamearena.com/doc/Turn_based_FAQ) |
| **Map legibility divides** | Warzone minimalist maps: "clean lines put focus on strategy" vs "grey and black, visually dull." On-map **attack/transfer arrows** praised as the adjacency visualization. | [Warzone review thread](https://www.warzone.com/Forum/167-warlight-review-playriskonlinenet) |
| **CC's dated UI is its main complaint** | "Confusing for new user"; colorblind contrast complaints since 2006; no surrender button for years (quitting = 3 deliberate misses). | [Trustpilot](https://www.trustpilot.com/review/www.conquerclub.com), [CC forum](https://www.conquerclub.com/forum/viewtopic.php?t=756), [CC forum](https://www.conquerclub.com/forum/viewtopic.php?t=237557) |
| **Warzone power features (order-queue, luck dial, attack analyzer)** | Luck modifier 0–100% (deterministic↔random), Analyze Attack probability graphs (armies needed for 98% capture). Deep but complex; not phase-replica. | [Luck Modifier](https://www.warzone.com/wiki/Luck_Modifier), [Analyze Graphs](https://www.warzone.com/wiki/Analyze_Graphs) |

### Stream C — Player-voice mining (r/Risk, BGG, Steam/Play/App Store, HN)

**Position:** interaction friction + pacing + monetization are the three fronts. Ranked by volume:

1. **Timer vs animation squeeze** (mobile hit worst): "SECOND-LONG animation after every single attack... no time for planning, missed inputs, or mistakes" — [r/Risk](https://www.reddit.com/r/Risk/comments/1nh49rt/i_love_the_game_but_im_quite_upset/). N/A for us (async, no animations).
2. **Misclicks with no undo** — "Sold game by misclick" pattern; BGA's own undo policy doc prescribes undo when "the zone to click is very small" — [r/Risk](https://www.reddit.com/r/Risk/comments/1dtjbus/sold_game_by_misclick/). **We have Reset Turn; preserve and surface it.**
3. **Dice-rigging perception** — recurring "rigged" threads + counter-threads; players want visible odds, reviewable logs, or gentler RNG — [r/Risk](https://www.reddit.com/r/Risk/comments/15e0v8f/dice_rolls_completely_rigged/). Our banner shows dice; cumulative battle stats would go further.
4. **Open-ended games / no turn limit** — "There needs to be a turn limit option... you could be playing 10 mins or hours" — [r/Risk](https://www.reddit.com/r/Risk/comments/1629m3z/there_needs_to_be_a_turn_limit_option_not_just/). Pairs with our win-condition gap G3.
5. **Queued/planned attacks requested** — "select territories in a row... computer automatically attacks them" — [r/Risk](https://www.reddit.com/r/Risk/comments/1nh49rt/i_love_the_game_but_im_quite_upset/).
6. **Colorblind incompleteness** — shape tokens not tied to portraits (same as Stream A).
7. **Stability** (freezes, clock keeps running) and **offline removal** backlash — quality bar to stay above.
8. **The game itself is long** — BGG: "too long for the diversity of actions... downtime and player elimination have negative impacts" — [BGG critical review](https://boardgamegeek.com/thread/145043/a-critical-review-of-risk); HN: "much improved by goal-oriented or score-based gameplay variants."

### What the field says NetSiege already does right

Async (RGD's #1 unanswered request) · spectating after elimination (RGD boots) · full-turn undo (RGD lacks, players beg) · abandonment → bot conversion (CC/D12 use cruder decaying-neutrals/deadbeat kicks) · zero monetization walls (RGD's review-bomb driver) · no animation overhead (RGD's worst default) · adjacency lines + selection highlight (Warzone's praised arrows; nobody else makes them toggleable) · player dash (partially answers the shape↔portrait request once shapes land).

---

## Part 2 — NetSiege gap audit (from code, Nov 26)

Evidence-backed inventory of where our interface and rules fall short. Line references are live as of `310cc09`.

### Rules / gameplay gaps

| # | Gap | Evidence | Impact |
|---|-----|----------|--------|
| G1 | **No Risk cards / set trading.** Reinforcements are only `max(3, floor(terr/3))` + continent bonus. | `game.ts:358-368` — no card system anywhere | Long games snowball; the standard comeback mechanic is absent. Every competitor has it. (Plan §3.) |
| G2 | **Fortify is unlimited.** No once-per-turn guard — repeat moves chain armies arbitrarily each turn. | `executeFortify` `game.ts:205-248` has no `hasFortified` state; grep confirms none exists | Rules bug + exploit (multi-hop chain per turn). Classic Risk = exactly one fortify move. |
| G3 | **Victory = elimination only.** No objectives, no capitals, no territory-count win. | `game.ts:186-196` | Endgames drag for hours; competitors offer faster win conditions. (Plan §2.1.) |
| G4 | **Hard 4-player cap** (plan wants map-defined up to 8). | plan §2.4 vs current cap | Limits table dynamics. |
| G5 | **No blitz / attack-until-captured.** Every attack = one tap; big battles are tap-tedium. | `App.tsx` attack flow — single `attack()` per tap | Tedium is the #1 complaint pattern on other platforms (pending Part 1 confirmation). |
| G6 | **Defender always rolls max dice** (standard, but worth confirming against RGD). | `game.ts:138` | Probably fine — verify. |

### Interface gaps

| # | Gap | Evidence | Impact |
|---|-----|----------|--------|
| U1 | **Fortify modal trap in attack phase.** Tap your own adjacent territory during attack → ArmyModal opens → confirm → server rejects ("Not in fortify phase") → **silent console error, modal gone, nothing happens.** | `App.tsx:218-226` opens modal; `executeFortify` throws; no toast | Dead-end interaction on one of the most natural taps on the board. |
| U2 | **Map legibility on phone.** Territories are r=18 circles in a 1000×500 viewBox; territory names render at font-size 8 (→ ~3px on a 390px screen). No pan/zoom. | `MapRenderer.tsx:104-145` | The board is unreadable at phone width — this is the core "mobile friendly" gap beyond layout overflow (which we fixed today). |
| U3 | **No onboarding / rules help.** No tooltip, primer, or phase explainer for first-time players. | none exists | Farcaster players arriving cold have to know Risk already. |
| U4 | **Failed actions are silent.** Attack/fortify errors hit `console.error` only; no toast. | `App.tsx:254-256` | Misclicks and rejections give zero feedback. |
| U5 | **5s polling, not realtime.** Two HTTP calls per tick per player. | `App.tsx:54-63` | Laggy board updates; battery/chat noise; plan §5 wants WS/SSE. |
| U6 | **Still branded "Farcaster Risk Game."** Rebrand to NetSiege is plan §1, not done. | `index.html:7` title | Identity; also the site name and repo name disagree. |
| U7 | **Owner identification is color-only on the map.** Player dash (today) fixes the roster side, but the board itself distinguishes owners purely by fill color. | `MapRenderer.tsx:89-113` | Color-blind users can't map territories → players. |
| U8 | **No confirm on End Attack / End Turn / Resign.** Reset Turn mitigates after the fact. | `App.tsx:541,545,560` | Misclick cost is a full turn phase. |
| U9 | **No sound/haptic feedback** on battle outcomes (banner only). | — | Minor. |

### Strengths to keep (vs. field, will re-verify in Part 1)

- **Reset Turn** (full-turn undo) — rare among implementations.
- **One-tap quick-start vs bots + 1h timer**; **abandoned players convert to bots** (no dead games).
- **Post-conquest occupy stepper** (added today).
- **Player dash with color identity** (today); **adjacency lines with selection highlight** (today).
- **Async dashboard, your-turn-first**; invite links; turn notifications via Neynar.
- **Mobile overflow fixed** (today) — wrap, truncation, phone padding.

---

## Part 3 — Prioritized backlog

Lives in [`KANBAN.md`](../KANBAN.md); priorities there are draft until Part 1 merges.
