# NetSiege UX Kanban

Working board for the gameplay/UX improvement process. Cards reference `docs/ux-research.md` (G# = gameplay gap, U# = interface gap). Priorities: P0 = broken/rules-correctness, P1 = player-retention, P2 = polish, P3 = someday. Effort: S/M/L. **Priorities finalized from external research (Nov 26).**

---

## 🔧 Doing

_(nothing in flight — pick from Ready)_

## ▶️ Ready

- **[UX-02] P1 · M · U2 — Map legibility on phone.** Zoom/pan on the SVG + minimum effective label size (RGD ships UI-scale and name toggles for exactly this). Direction needs Max's eye: (a) pinch/zoom, (b) bigger nodes + labels, (c) long-press detail sheet. _Evidence: MapRenderer.tsx:104-145._
- **[UX-03] P1 · L · G1 — Risk cards & set trading.** Research-validated design: territory deck, 3-card sets (3-same / 3-different), earn on conquest, **5-card hand cap with forced trade**, auto-detected tradable sets with badge + one-tap trade, escalating values 4,6,8,10... cap 20 (CC's proven default) or fixed-8 (plan §3). Retention dial on every platform.
- **[UX-04] P1 · M · G3 — Bounded games.** Turn limit option + capitals/territory-objective win conditions (plan §2.1). Research: "There needs to be a turn limit option" + BGG "too long for the diversity of actions." Cuts multi-hour endgame slogs.
- **[UX-05] P1 · S · U4 — Error toasts (remaining surfaces).** Core game actions shipped with UX-01 (place/attack/occupy/fortify/advance/end/reset all toast). Remaining: lobby/join/start failures, feed fetch. Misclick feedback is a top-3 player complaint field-wide.

## 📋 Backlog

- **[UX-06] P2 · M · U3 — Onboarding primer.** First-visit rules card (phases, dice, win condition); phase hints during first game. Phase confusion is a documented new-player pattern.
- **[UX-07] P2 · S · U8 — Confirm guards** on End Attack / End Turn / Resign (3s "tap again" pattern, not modals — RGD's modal-free speed is the lesson).
- **[UX-08] P2 · M · G5 — Blitz attack.** Auto-attack until captured, **safety floor at 3 attackers** (CC's Auto-Assault pattern), explicit confirm guard (accidental blitz = documented game-loser).
- **[UX-09] P2 · M · U7 — Colorblind: per-player shapes.** Distinct node shapes per player, same glyph shown in player dash chips (the exact request r/Risk makes of RGD; our dash already provides the "portrait" side).
- **[UX-10] P2 · S · U6 — NetSiege rebrand.** Title, package names, lobby copy (plan §1).
- **[UX-11] P2 · S — Game-started notification.** Warzone's documented complaint; we only notify on turns. Add start alert for invite games.
- **[UX-12] P2 · L · U5 — Realtime updates (WS/SSE)** replacing 5s polling (plan §5). Polling is fine at current scale.
- **[UX-13] P2 · M · G4 — Map-defined player caps (up to 8).** Plan §2.4.
- **[UX-14] P3 · M — Dice transparency.** Cumulative battle stats / per-game dice log visible to all players (counters "rigged dice" perception — the recurring complaint everywhere).
- **[UX-15] P3 · L — Attack queue.** Plan a sequence of attacks, client auto-executes (explicit r/Risk request; heavy).
- **[UX-16] P3 · M — Log visualizer.** Click feed entry → map state at that moment (D12's praised re-entry aid).

## ✅ Shipped (Nov 26)

- **Outcome-visibility motion (Nov 28, `5937664`).** Rule: animation is decoration on state, never a gate — numbers/fills update instantly, effects replace (key-remount) rather than queue, overlays are pointer-transparent, durations ≤~650ms, `prefers-reduced-motion` collapses everything. Army counts pop green/red on change (bot moves flash too, via poll diffing); conquest fill morphs 350ms + ring pulse; attack/move streak source→target colored by outcome (green/red/blue) + impact ring; banner dice tumble in staggered with result punch (AnimatePresence keyed by battleSeq — new battles replace, no exit wait); breathing halo on the persistent selection; '· your move' pulses once on turn handoff (async play only — instant server-side bots never render the in-between). E2E live on all paths incl. back-to-back attacks.
- **Fortify early-game fix (Nov 28, `e615707`).** The fortify tap guard demanded 2+ armies on every tapped territory *including the destination* — since early-game destinations are almost all 1-army frontiers, the second tap was silently swallowed (no modal, no toast): fortify was dead until territories grew. Now any own connected territory is a valid destination; 2+ armies applies only to the source. Silent dead-ends now toast ("2+ armies needed to attack/move from here"). Strip gained a fortify-source state mirroring attack staging. E2E: 25-army source → 1-army connected destination → modal → Move 5 → API-verified 20/6.
- **Command strip replaces the attack modal (Nov 28, `3e76a6c`).** One fixed-height (92px) region between the battle banner and the action buttons owns ALL per-phase interaction: placement (idle + slider/Place), attack staging (tap source, tap enemy → from ⚔N → to ⚔M + dice + ⚔ Attack + ✕ — nothing fires from map taps), occupy (March-into + slider + Move/Stay), and fortify hints. Map = pointing, strip = committing. Height is a layout contract: states cross-fade via motion (130ms AnimatePresence), the box never moves — End Attack measured at constant y across all states. AttackModal deleted; ArmyModal stays for the once-per-turn fortify. Motivation: the modal occluded the map and charged a modal transition per attack in a 5–10×/turn loop.
- **Attack-phase UX fixes (Nov 27, `3070630`).** Persistent attacker selection (survives dialog open, attack, occupy, Stay — repeat attacks are one tap on the next enemy, not origin+destination re-picks); occupy stepper → slider (ArmyModal fortify too, killing the mobile number keyboard); battle banner moved into a fixed-height slot so its 5s auto-hide can't shift End Attack up into an in-flight tap; occupy row gets its own full-width line; `touch-action: manipulation` on action buttons (no 300ms double-tap-zoom). E2E-verified on a live bot game.
- **Account system (Nov 27, `4c9cd99`).** Identity is now accounts, not fid claims: guests get an anonymous account in one tap (httpOnly session cookie, 30d/15d sliding), a **recovery code shown once** restores the account on any device, and the miniapp handshake (`/api/auth/miniapp`) keys accounts to the embedded Farcaster/Hypersnap identity — providers stay optional and attachable. Game logic only ever sees the account's `numId` (stable numeric key, never a real fid; bots keep negative ids). Closes the fid-claim impersonation hole (old body/query fid path → 401); guest creation IP rate-limited 10/hour. Frontend: session bootstrap, one-time recovery modal, account bar (rename / restore / switch account), `me.userId` checks replace fid checks in lobby, dashboard, waiting room, invite view, deep links. E2E: two isolated browsers joined one `/g/CODE` link as distinct guests, host started the game, recovery code restored the account on the second browser. Passkey upgrade (WebAuthn) deliberately deferred — structure supports it.
- **Shareable game links (Nov 27, `1a58d53`).** Every game has a URL: `netsiege.mxjxn.com/g/CODE`. Visiting shows a preview (host, status, players, timer) with an explicit **Join Game** button — never auto-joins. Already-players get "Go to game"; active games say "in progress"; finished games show the winner. Waiting room has Copy Link + native Share; raw code kept for manual entry. `?code=` links use the same preview; `?game=` notification links still resume directly for players. Public GET `/api/games/by-code/:code` backs it.
- **Attack confirmation dialog (Nov 27, `1105b0f`).** Second tap on an adjacent enemy stages the attack and opens a dialog (attacker name+armies ⚔️ defender name+armies, dice chooser, Attack/Cancel) — nothing fires from the map tap itself. Red dashed rings mark attackable enemies while a source is selected. Dice row removed from the actions area (lives in the dialog now). Fortify modal names its territories too. _Reason: map is hard to navigate on mobile; intermediate step required before any attack commits._
- **[UX-01] P0 — Fortify correctness (Nov 27, autonomous overnight run).** Once-per-turn guard (`hasFortified` on GameState + `Game.hasFortified` DB column, reset on endTurn and reset-turn); **chained fortify** as the rule (one move through owned-connected path, Conquer Club's most popular setting); attack-phase fortify modal trap killed (own-tap retargets the attacker instead); reachable destinations get a dashed blue ring while choosing; "✓ armies moved" state hint; error toasts on every game action; bot fortify now one chained move. E2E-verified live: chained move 27→1/1→27 exact, second fortify 400 "Already fortified this turn", reset-turn restores the allowance, endTurn resets it, 4 bot turns completed under the new rule. Tests 41/41.
- Adjacency connection lines: visible, data-driven, selection highlight, toggle (alaska-kamchatka wrap stubs).
- Player dash: color chips, you-marker, turn ring, live army/territory counts.
- Post-conquest occupy stepper (RGD-equivalent must-move, without the mandatory-slider friction).
- Mobile overflow fixes (wrap, truncation, phone padding).
- One-tap quick-start vs bots (1h timer); abandoned-player → bot conversion (competitive vs CC/D12/Warzone abandonment handling).
- Reset Turn undo (RGD lacks it; players beg for it).
- Async dashboard; spectating after elimination (RGD boots); turn notifications; zero monetization.

---

_Kanban hygiene: cards move only with commits (git is the referee). New cards continue the ID sequence._
