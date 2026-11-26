# NetSiege UX Kanban

Working board for the gameplay/UX improvement process. Cards reference `docs/ux-research.md` (G# = gameplay gap, U# = interface gap). Priorities: P0 = broken/rules-correctness, P1 = player-retention, P2 = polish/infrastructure. Effort: S/M/L. **Priorities are draft until external research merges.**

---

## 🔧 Doing

_(nothing in flight — pick from Ready)_

## ▶️ Ready

- **[UX-01] P0 · M · G2+U1 — Fortify correctness pass.** Enforce once-per-turn fortify (state flag + test); make fortify modal appear only in fortify phase (or move fortify intent into fortify phase UI); surface server errors as toasts while in there. _Evidence: game.ts:205-248, App.tsx:218-226._
- **[UX-02] P1 · M · U2 — Map legibility on phone.** Options: (a) larger nodes + label size floor, (b) pinch/drag zoom+pan, (c) long-press territory → detail sheet. Needs Max's eye on direction before build. _Evidence: MapRenderer.tsx:104-145._
- **[UX-03] P1 · L · G1 — Risk cards & set trading.** Plan §3: territory deck, earn on conquest, 3-card sets, fixed-8 or incrementing values; hand UI in placement. The big retention feature every competitor has.
- **[UX-04] P1 · M · G3 — Faster win conditions.** Capitals or 24-territory objective (plan §2.1). Cuts multi-hour endgame slogs.

## 📋 Backlog

- **[UX-05] P1 · S · U4 — Error toasts.** Wrap api calls; small toast system; replace console.error paths in App.tsx.
- **[UX-06] P1 · M · U3 — Onboarding primer.** First-visit rules card (phases, dice, win condition); phase hints during first game.
- **[UX-07] P2 · S · U8 — Confirm dialogs** for End Attack / End Turn / Resign (or a 3s "tap again" pattern instead of modal).
- **[UX-08] P2 · M · G5 — Blitz attack.** "Attack until captured / stop when attacker drops to N."
- **[UX-09] P2 · S · U6 — NetSiege rebrand.** Title, package names, lobby copy (plan §1).
- **[UX-10] P2 · L · U5 — Realtime updates (WS/SSE)** replacing 5s polling (plan §5). Polling is fine at current scale.
- **[UX-11] P2 · M · U7 — Color-blind support.** Player-specific border patterns/dots on territory nodes.
- **[UX-12] P2 · M · G4 — Map-defined player caps (up to 8).** Plan §2.4.

## ✅ Shipped (Nov 26)

- Adjacency connection lines: visible, data-driven, selection highlight, toggle (alaska-kamchatka wrap stubs).
- Player dash: color chips, you-marker, turn ring, live army/territory counts.
- Post-conquest occupy stepper.
- Mobile overflow fixes (wrap, truncation, phone padding).
- One-tap quick-start vs bots (1h timer); abandoned-player → bot conversion.
- Reset Turn undo; async dashboard; turn notifications.

---

_Kanban hygiene: cards move only with commits (git is the referee). New cards from research findings get IDs continuing the sequence._
