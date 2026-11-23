# Design options — deliberately NOT built yet

These were scoped out of the first playable release on purpose (design decisions, not implementation gaps). Options below for when we pick them up.

## Cards (territory sets)

Classic Risk escalation. Decisions to make:

| Option | Mechanic | Feel |
|---|---|---|
| Fixed sets | Every set = 8 armies | Predictable, more strategic |
| Increasing (classic) | 4, 6, 8, 10... (+2 per set) | Escalating pressure, long games end faster |
| Increasing (+5 escalation) | 4, 6, 8, 10, 15, 20... | Aggressive, standard in modern Risk apps |

Secondary decisions: card for conquering ≥1 territory in a turn (classic), elimination card-transfer rule, forced turn-in at ≥5/6 cards.

Implementation shape: `Card` in game-logic state, `executeTurnInCards(game, playerId, cardIds)`, deck = one card per territory + 2 wilds. Server-side only — clients never see other hands.

## Victory conditions beyond last-man-standing

| Variant | Win condition | Notes |
|---|---|---|
| Capital (D12) | Each player has a capital territory; capture it and you take ALL their territories | Faster, dramatic, needs capital assignment in map schema (`isCapital?: boolean` on MapTerritoryDef) |
| Domination | First to X% of territories wins | Good for 4p, simple threshold check in executeAttack |
| Mission-style | Hidden objectives | High implementation + balancing cost, skip for now |

## Fortify variants (D12 offers all three)

- **Adjacent** (current): one move, one hop.
- **Chained**: move armies multiple hops along owned territories — we already have the BFS pathfinder from the bot fortify work; exposing it as a player option is moderate work.
- **Unlimited**: fortify everywhere — trivial to implement, changes balance.

Recommend chained as the default upgrade; it pairs well with 24h turns.

## Other D12 features we skipped (for reference)

Fog of War, team play, tournaments, ELO/ratings, spectating, in-game chat, 5-min realtime mode, auto-deploy.

## Current status (what IS live)

24h turn timers (auto-skip expired turns), dice choice (1–3/max), battle dice display, elimination + resign, reset-turn undo (snapshot per turn), activity feed with dice in attack log, bots, invite links, notifications, polling. Maps: single classic map via shared `packages/maps` (schema already has `connectionType` for future bridges/portals). Map editor is the next big piece.
