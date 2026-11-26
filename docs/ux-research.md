# NetSiege UX Research & Gap Analysis

**Started:** Nov 26, 2026 · **Method:** competitive research (external) + direct code audit (ours) + player-voice mining
**Status:** Part 1 in progress (three research agents running); Part 2 complete from code evidence.

---

## Part 1 — External findings (competitors & player voices)

*Three research streams running: (a) RISK: Global Domination (SMG), (b) async platforms (Conquer Club / Dominating12 / BGA / Warzone), (c) general player-complaint mining. Findings merged here when they return, with source URLs.*

<!-- RESEARCH-MERGE-POINT -->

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
