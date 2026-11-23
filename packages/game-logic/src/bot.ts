import { GameState, Territory } from './types'
import {
  executePlaceArmies,
  executeAttack,
  executeFortify,
  executeAdvancePhase,
  executeEndTurn,
} from './game'

// Bot strategy: aggressive but not stupid
// - Placement: cluster on border territories (adjacent to enemies)
// - Attack: attack adjacent enemies when we have >=2x armies
// - Fortify: move armies toward borders
// - Never attack when outmatched

const BOT_FID_PREFIX = -1000 // Bots get FIDs like -1000, -1001, etc.

export function isBotFid(fid: number): boolean {
  return fid <= BOT_FID_PREFIX
}

export function generateBotFid(index: number): number {
  return BOT_FID_PREFIX - index
}

export function generateBotUsername(index: number): string {
  const names = ['General Bot', 'Commander AI', 'Strategist', 'Warlord', 'Tactician', 'Marshal']
  return names[index % names.length]
}

// Execute a full bot turn. Returns the final game state after all bot actions.
// The bot will place all armies, attack until no good targets, fortify, and end turn.
export function executeBotTurn(game: GameState, botFid: number): GameState {
  let state = game
  const player = state.players.find(p => p.farcasterFid === botFid)
  if (!player || player.id !== state.currentPlayerId) {
    return state // Not the bot's turn
  }

  if (!player.isActive) {
    // Skip eliminated/inactive players
    state = executeEndTurn(state, botFid)
    return state
  }

  // Phase 1: Place all armies
  if (state.phase === 'placement') {
    state = botPlaceArmies(state, botFid)
  }

  // Phase 2: Attack phase — make attacks while we have good opportunities
  if (state.phase === 'attack') {
    state = botAttackPhase(state, botFid)
    // executeAttack never auto-advances; move to fortify so the fortify phase can run
    if (state.phase === 'attack') {
      state = executeAdvancePhase(state, botFid)
    }
  }

  // Phase 3: Fortify — move armies toward borders
  if (state.phase === 'fortify') {
    state = botFortifyPhase(state, botFid)
  }

  // End turn
  state = executeEndTurn(state, botFid)
  return state
}

// Place armies on border territories (adjacent to enemies), prefer weakest borders
function botPlaceArmies(state: GameState, botFid: number): GameState {
  let current = state
  const player = current.players.find(p => p.farcasterFid === botFid)!
  const enemyIds = new Set(
    current.players.filter(p => p.id !== player.id).map(p => p.id)
  )

  while (player.armiesToPlace > 0) {
    // Recalculate each iteration since state mutates
    const currentPlayer = current.players.find(p => p.farcasterFid === botFid)!
    if (currentPlayer.armiesToPlace <= 0) break

    const myTerritories = current.territories.filter(t => t.ownerId === player.id)

    // Find border territories (adjacent to enemies)
    const borderTerritories = myTerritories
      .map(t => {
        const enemyNeighborCount = t.neighbors.filter(nId => {
          const neighbor = current.territories.find(nt => nt.id === nId)
          return neighbor && enemyIds.has(neighbor.ownerId)
        }).length
        return { territory: t, enemyNeighborCount, armies: t.armies }
      })
      .filter(b => b.enemyNeighborCount > 0)
      .sort((a, b) => {
        // Prefer territories with fewer armies and more enemy neighbors
        if (b.enemyNeighborCount !== a.enemyNeighborCount) return b.enemyNeighborCount - a.enemyNeighborCount
        return a.armies - b.armies
      })

    if (borderTerritories.length === 0) {
      // No borders — shouldn't happen but fallback to random territory
      const randomTerritory = myTerritories[Math.floor(Math.random() * myTerritories.length)]
      if (!randomTerritory) break
      current = executePlaceArmies(current, randomTerritory.id, 1, botFid)
    } else {
      // Place 1 at a time so we can re-prioritize each placement
      current = executePlaceArmies(current, borderTerritories[0].territory.id, 1, botFid)
    }
  }

  return current
}

// Attack phase: find good attack opportunities, execute them
function botAttackPhase(state: GameState, botFid: number): GameState {
  let current = state
  const player = current.players.find(p => p.farcasterFid === botFid)!
  const enemyIds = new Set(
    current.players.filter(p => p.id !== player.id).map(p => p.id)
  )
  const MAX_ATTACKS_PER_TURN = 5
  let attacks = 0

  while (current.phase === 'attack' && attacks < MAX_ATTACKS_PER_TURN) {
    const currentPlayer = current.players.find(p => p.farcasterFid === botFid)!
    const myTerritories = current.territories.filter(t => t.ownerId === player.id && t.armies > 1)

    // Find all viable attacks, scored by desirability
    type AttackOpportunity = { from: Territory; to: Territory; score: number }
    const opportunities: AttackOpportunity[] = []

    for (const territory of myTerritories) {
      for (const neighborId of territory.neighbors) {
        const neighbor = current.territories.find(t => t.id === neighborId)
        if (!neighbor || !enemyIds.has(neighbor.ownerId)) continue

        // Score: higher = better attack
        // Prefer overwhelming advantage, avoid even fights
        const ratio = territory.armies / Math.max(1, neighbor.armies)
        if (ratio < 1.3) continue // Don't attack unless we have clear advantage

        const score = ratio * 10
          + (territory.armies > 4 ? 5 : 0) // Bonus for having reserves
          - (neighbor.armies > 3 ? 3 : 0) // Penalty for heavily defended

        opportunities.push({ from: territory, to: neighbor, score })
      }
    }

    if (opportunities.length === 0) break

    // Pick the best attack
    opportunities.sort((a, b) => b.score - a.score)
    const best = opportunities[0]

    try {
      current = executeAttack(current, best.from.id, best.to.id, botFid)
      attacks++
    } catch {
      break // Attack failed, stop attacking
    }
  }

  return current
}

// Fortify phase: move armies from interior to border territories
function botFortifyPhase(state: GameState, botFid: number): GameState {
  let current = state
  const player = current.players.find(p => p.farcasterFid === botFid)!
  const enemyIds = new Set(
    current.players.filter(p => p.id !== player.id).map(p => p.id)
  )

  const myTerritories = current.territories.filter(t => t.ownerId === player.id)

  // Find interior territories (no enemy neighbors) with armies > 1
  const interior = myTerritories.filter(t =>
    t.armies > 1 && t.neighbors.every(nId => {
      const neighbor = current.territories.find(nt => nt.id === nId)
      return neighbor && !enemyIds.has(neighbor.ownerId)
    })
  )

  // Find border territories that could use reinforcement
  const borders = myTerritories.filter(t =>
    t.neighbors.some(nId => {
      const neighbor = current.territories.find(nt => nt.id === nId)
      return neighbor && enemyIds.has(neighbor.ownerId)
    })
  )

  if (interior.length === 0 || borders.length === 0) return current

  // Move armies from one interior territory toward the nearest border
  for (const source of interior) {
    const path = findPathToBorder(current, source.id, borders)
    if (!path || path.length < 2) continue

    // Hop armies along the owned path (executeFortify is adjacent-only).
    // Each hop moves all surplus armies; each waypoint keeps 1 behind.
    const moveCount = source.armies - 1
    if (moveCount <= 0) continue

    let moved = moveCount
    for (let i = 0; i < path.length - 1; i++) {
      const from = path[i]
      const to = path[i + 1]
      try {
        current = executeFortify(current, from, to, moved, botFid)
      } catch {
        break // Can't move (not owned/adjacent) — stop this chain
      }
    }
    break // Only one fortify move per turn
  }

  return current
}

// Find the shortest path from source to any border territory, through owned territories.
// Returns the full path including source and border, or null if unreachable.
function findPathToBorder(state: GameState, sourceId: string, borders: Territory[]): string[] | null {
  const visited = new Set<string>()
  const parent = new Map<string, string>()
  const queue: string[] = [sourceId]
  visited.add(sourceId)

  while (queue.length > 0) {
    const current = queue.shift()!
    if (borders.some(b => b.id === current) && current !== sourceId) {
      // Reconstruct path from parent chain
      const path = [current]
      let node = current
      while (parent.has(node)) {
        node = parent.get(node)!
        path.unshift(node)
      }
      return path
    }

    const territory = state.territories.find(t => t.id === current)
    if (!territory) continue

    for (const neighborId of territory.neighbors) {
      if (visited.has(neighborId)) continue
      const neighbor = state.territories.find(t => t.id === neighborId)
      if (!neighbor || neighbor.ownerId !== territory.ownerId) continue
      visited.add(neighborId)
      parent.set(neighborId, current)
      queue.push(neighborId)
    }
  }

  return null
}
