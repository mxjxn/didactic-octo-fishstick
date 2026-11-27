import { GameState, Player, Territory } from './types'
import { getMap, MapDef, CLASSIC_MAP } from '@farcaster-risk/maps'

// Game constants
const MAX_ATTACKER_DICE = 3
const MAX_DEFENDER_DICE = 2

export function initializeGame(gameId: string, players: Player[], map: MapDef = CLASSIC_MAP): GameState {
  // Distribute territories randomly among players
  const shuffled = [...map.territories].sort(() => Math.random() - 0.5)
  const territories: Territory[] = shuffled.map((t, index) => ({
    id: t.id,
    name: t.name,
    ownerId: players[index % players.length].id,
    armies: 1,
    neighbors: t.neighbors,
    continent: t.continent,
  }))

  // Calculate initial armies to place
  const initialArmies = players.length === 2 ? 40 : players.length === 3 ? 35 : 30
  const playersWithArmies = players.map(p => ({
    ...p,
    armiesToPlace: initialArmies - territories.filter(t => t.ownerId === p.id).length,
  }))

  return {
    id: gameId,
    status: 'active',
    currentPlayerId: players[0].id,
    players: playersWithArmies,
    territories,
    phase: 'placement',
    mapId: map.id,
  }
}

export function redistributeTerritories(game: GameState): GameState {
  const map = getMap(game.mapId)
  const shuffled = [...map.territories].sort(() => Math.random() - 0.5)
  const territories: Territory[] = shuffled.map((t, index) => ({
    id: t.id,
    name: t.name,
    ownerId: game.players[index % game.players.length].id,
    armies: 1,
    neighbors: t.neighbors,
    continent: t.continent,
  }))

  const initialArmies = game.players.length === 2 ? 40 : game.players.length === 3 ? 35 : 30
  const playersWithArmies = game.players.map(p => ({
    ...p,
    armiesToPlace: initialArmies - territories.filter(t => t.ownerId === p.id).length,
  }))

  return {
    ...game,
    territories,
    players: playersWithArmies,
    currentPlayerId: playersWithArmies[0].id,
    phase: 'placement',
  }
}

function rollDice(count: number): number[] {
  return Array.from({ length: count }, () => Math.floor(Math.random() * 6) + 1).sort((a, b) => b - a)
}

function calculateAttackResult(attackerDice: number[], defenderDice: number[]): { attackerLosses: number; defenderLosses: number } {
  let attackerLosses = 0
  let defenderLosses = 0

  const comparisons = Math.min(attackerDice.length, defenderDice.length)
  
  for (let i = 0; i < comparisons; i++) {
    if (attackerDice[i] > defenderDice[i]) {
      defenderLosses++
    } else {
      attackerLosses++
    }
  }

  return { attackerLosses, defenderLosses }
}

export interface AttackOutcome {
  attackerDice: number[]
  defenderDice: number[]
  attackerLosses: number
  defenderLosses: number
  conquered: boolean
  attackerDiceCount: number
  defenderDiceCount: number
}

export function executeAttack(game: GameState, fromTerritoryId: string, toTerritoryId: string, playerId: number, opts?: { attackerDiceCount?: number; outcome?: AttackOutcome }): GameState {
  const player = game.players.find(p => p.farcasterFid === playerId)
  if (!player || player.id !== game.currentPlayerId) {
    throw new Error('Not your turn')
  }

  if (game.phase !== 'attack') {
    throw new Error('Not in attack phase')
  }

  const fromTerritory = game.territories.find(t => t.id === fromTerritoryId)
  const toTerritory = game.territories.find(t => t.id === toTerritoryId)

  if (!fromTerritory || !toTerritory) {
    throw new Error('Territory not found')
  }

  if (fromTerritory.ownerId !== player.id) {
    throw new Error('You do not own the attacking territory')
  }

  if (toTerritory.ownerId === player.id) {
    throw new Error('Cannot attack your own territory')
  }

  if (!fromTerritory.neighbors.includes(toTerritoryId)) {
    throw new Error('Territories are not adjacent')
  }

  if (fromTerritory.armies < 2) {
    throw new Error('Need at least 2 armies to attack')
  }

  // Execute attack
  const maxAttackerDice = Math.min(MAX_ATTACKER_DICE, fromTerritory.armies - 1)
  let attackerDiceCount = maxAttackerDice
  if (opts?.attackerDiceCount !== undefined) {
    if (!Number.isInteger(opts.attackerDiceCount) || opts.attackerDiceCount < 1 || opts.attackerDiceCount > maxAttackerDice) {
      throw new Error(`Invalid attacker dice count: must be 1-${maxAttackerDice}`)
    }
    attackerDiceCount = opts.attackerDiceCount
  }
  const defenderDiceCount = Math.min(MAX_DEFENDER_DICE, toTerritory.armies)

  const attackerDice = rollDice(attackerDiceCount)
  const defenderDice = rollDice(defenderDiceCount)

  const { attackerLosses, defenderLosses } = calculateAttackResult(attackerDice, defenderDice)

  if (opts?.outcome) {
    opts.outcome.attackerDice = attackerDice
    opts.outcome.defenderDice = defenderDice
    opts.outcome.attackerLosses = attackerLosses
    opts.outcome.defenderLosses = defenderLosses
    opts.outcome.attackerDiceCount = attackerDiceCount
    opts.outcome.defenderDiceCount = defenderDiceCount
  }

  const defenderArmiesLeft = toTerritory.armies - defenderLosses
  const conquered = defenderArmiesLeft <= 0
  if (opts?.outcome) opts.outcome.conquered = conquered

  const newTerritories = game.territories.map(t => {
    if (t.id === fromTerritoryId) {
      // If conquered, move attackerDiceCount armies out; otherwise just take losses
      return { ...t, armies: conquered
        ? fromTerritory.armies - attackerDiceCount
        : t.armies - attackerLosses
      }
    }
    if (t.id === toTerritoryId) {
      if (conquered) {
        return { ...t, ownerId: player.id, armies: attackerDiceCount }
      }
      return { ...t, armies: defenderArmiesLeft }
    }
    return t
  })

  // Mark players eliminated when they lose their last territory
  const newPlayers = game.players.map(p => {
    if (p.isActive !== false && p.id !== player.id && !newTerritories.some(t => t.ownerId === p.id)) {
      return { ...p, isActive: false }
    }
    return p
  })

  // Check for game over: one owner of everything, or one active player left standing
  const territoryOwners = new Set(newTerritories.map(t => t.ownerId))
  const activePlayers = newPlayers.filter(p => p.isActive !== false)
  if (territoryOwners.size === 1 || activePlayers.length === 1) {
    return {
      ...game,
      players: newPlayers,
      territories: newTerritories,
      status: 'finished',
      winner: territoryOwners.size === 1
        ? player.id
        : activePlayers[0].id,
    }
  }

  return {
    ...game,
    players: newPlayers,
    territories: newTerritories,
  }
}

export function executeFortify(game: GameState, fromTerritoryId: string, toTerritoryId: string, armies: number, playerId: number): GameState {
  const player = game.players.find(p => p.farcasterFid === playerId)
  if (!player || player.id !== game.currentPlayerId) {
    throw new Error('Not your turn')
  }

  if (game.phase !== 'fortify') {
    throw new Error('Not in fortify phase')
  }

  // One fortify move per turn (classic rule; enforced everywhere in the field)
  if (game.hasFortified) {
    throw new Error('Already fortified this turn — one move per turn')
  }

  const fromTerritory = game.territories.find(t => t.id === fromTerritoryId)
  const toTerritory = game.territories.find(t => t.id === toTerritoryId)

  if (!fromTerritory || !toTerritory) {
    throw new Error('Territory not found')
  }

  if (fromTerritory.ownerId !== player.id || toTerritory.ownerId !== player.id) {
    throw new Error('You must own both territories')
  }

  if (fromTerritoryId === toTerritoryId) {
    throw new Error('Cannot fortify to the same territory')
  }

  // Chained fortify: the destination must be reachable through an unbroken
  // chain of your own territories (adjacent-only is the degenerate case).
  if (!isOwnedConnected(game, player.id, fromTerritoryId, toTerritoryId)) {
    throw new Error('No connected path of your territories between them')
  }

  if (fromTerritory.armies <= armies) {
    throw new Error('Not enough armies to move')
  }

  const newTerritories = game.territories.map(t => {
    if (t.id === fromTerritoryId) {
      return { ...t, armies: t.armies - armies }
    }
    if (t.id === toTerritoryId) {
      return { ...t, armies: t.armies + armies }
    }
    return t
  })

  return {
    ...game,
    territories: newTerritories,
    hasFortified: true,
  }
}

// BFS over the player's owned territories: is `toId` reachable from `fromId`
// through an unbroken owned chain?
function isOwnedConnected(game: GameState, ownerId: string, fromId: string, toId: string): boolean {
  if (fromId === toId) return true
  const byId = new Map(game.territories.map(t => [t.id, t]))
  const visited = new Set<string>([fromId])
  const queue: string[] = [fromId]
  while (queue.length > 0) {
    const cur = queue.shift()!
    const t = byId.get(cur)
    if (!t) continue
    for (const nId of t.neighbors) {
      if (visited.has(nId)) continue
      const n = byId.get(nId)
      if (n && n.ownerId === ownerId) {
        if (nId === toId) return true
        visited.add(nId)
        queue.push(nId)
      }
    }
  }
  return false
}

// Post-conquest occupation: move extra armies from the attacking territory
// into a territory conquered earlier this turn (classic Risk "advance" step).
export function executeOccupy(game: GameState, fromTerritoryId: string, toTerritoryId: string, armies: number, playerId: number): GameState {
  const player = game.players.find(p => p.farcasterFid === playerId)
  if (!player || player.id !== game.currentPlayerId) {
    throw new Error('Not your turn')
  }

  if (game.phase !== 'attack') {
    throw new Error('Occupation only happens during the attack phase')
  }

  const fromTerritory = game.territories.find(t => t.id === fromTerritoryId)
  const toTerritory = game.territories.find(t => t.id === toTerritoryId)

  if (!fromTerritory || !toTerritory) {
    throw new Error('Territory not found')
  }

  if (fromTerritory.ownerId !== player.id || toTerritory.ownerId !== player.id) {
    throw new Error('You must own both territories')
  }

  if (!fromTerritory.neighbors.includes(toTerritoryId)) {
    throw new Error('Territories are not adjacent')
  }

  if (!Number.isInteger(armies) || armies < 1) {
    throw new Error('Must move at least 1 army')
  }

  if (fromTerritory.armies <= armies) {
    throw new Error(`Can move at most ${fromTerritory.armies - 1} armies`)
  }

  const newTerritories = game.territories.map(t => {
    if (t.id === fromTerritoryId) {
      return { ...t, armies: t.armies - armies }
    }
    if (t.id === toTerritoryId) {
      return { ...t, armies: t.armies + armies }
    }
    return t
  })

  return {
    ...game,
    territories: newTerritories,
  }
}

export function executePlaceArmies(game: GameState, territoryId: string, armies: number, playerId: number): GameState {
  const player = game.players.find(p => p.farcasterFid === playerId)
  if (!player || player.id !== game.currentPlayerId) {
    throw new Error('Not your turn')
  }

  if (game.phase !== 'placement') {
    throw new Error('Not in placement phase')
  }

  if (player.armiesToPlace < armies) {
    throw new Error('Not enough armies to place')
  }

  const territory = game.territories.find(t => t.id === territoryId)
  if (!territory) {
    throw new Error('Territory not found')
  }

  if (territory.ownerId !== player.id) {
    throw new Error('You do not own this territory')
  }

  const newTerritories = game.territories.map(t => {
    if (t.id === territoryId) {
      return { ...t, armies: t.armies + armies }
    }
    return t
  })

  const newPlayers = game.players.map(p => {
    if (p.id === player.id) {
      const newToPlace = p.armiesToPlace - armies
      return { ...p, armiesToPlace: newToPlace }
    }
    return p
  })

  // Auto-advance phase when all armies placed
  const updatedPlayer = newPlayers.find(p => p.id === player.id)!
  const nextPhase = updatedPlayer.armiesToPlace === 0 ? 'attack' : 'placement'

  return {
    ...game,
    phase: nextPhase,
    territories: newTerritories,
    players: newPlayers,
  }
}

function calculateReinforcements(game: GameState, playerId: string): number {
  const player = game.players.find(p => p.id === playerId)
  if (!player) return 0

  const playerTerritories = game.territories.filter(t => t.ownerId === playerId)

  // Base reinforcements (minimum 3)
  let reinforcements = Math.max(3, Math.floor(playerTerritories.length / 3))

  // Continent bonuses from the game's map
  const map = getMap(game.mapId)
  for (const continent of map.continents) {
    const continentTerritoryIds = new Set(
      map.territories.filter(t => t.continent === continent.name).map(t => t.id)
    )
    const ownedInContinent = playerTerritories.filter(pt => continentTerritoryIds.has(pt.id))
    if (ownedInContinent.length === continentTerritoryIds.size && continentTerritoryIds.size > 0) {
      reinforcements += continent.bonus
    }
  }

  return reinforcements
}

export function executeResign(game: GameState, playerId: number): GameState {
  const player = game.players.find(p => p.farcasterFid === playerId)
  if (!player) throw new Error('Player not found')
  if (game.status !== 'active') throw new Error('Game is not active')

  const newPlayers = game.players.map(p =>
    p.id === player.id ? { ...p, isActive: false } : p
  )
  const activePlayers = newPlayers.filter(p => p.isActive !== false)

  if (activePlayers.length <= 1) {
    return {
      ...game,
      players: newPlayers,
      status: 'finished',
      winner: activePlayers[0]?.id,
    }
  }

  // If it was the resigning player's turn, hand off to the next active player
  if (player.id === game.currentPlayerId) {
    const currentIndex = newPlayers.findIndex(p => p.id === player.id)
    let nextIndex = (currentIndex + 1) % newPlayers.length
    let attempts = 0
    while (newPlayers[nextIndex].isActive === false && attempts < newPlayers.length) {
      nextIndex = (nextIndex + 1) % newPlayers.length
      attempts++
    }
    return {
      ...game,
      players: newPlayers,
      currentPlayerId: newPlayers[nextIndex].id,
      phase: 'placement',
    }
  }

  return { ...game, players: newPlayers }
}

export function executeAdvancePhase(game: GameState, playerId: number): GameState {
  const player = game.players.find(p => p.farcasterFid === playerId)
  if (!player || player.id !== game.currentPlayerId) {
    throw new Error('Not your turn')
  }

  if (game.phase === 'placement') {
    return { ...game, phase: 'attack' }
  } else if (game.phase === 'attack') {
    return { ...game, phase: 'fortify' }
  } else {
    throw new Error('No phase to advance from fortify — use endTurn')
  }
}

export function executeEndTurn(game: GameState, playerId: number): GameState {
  const player = game.players.find(p => p.farcasterFid === playerId)
  if (!player || player.id !== game.currentPlayerId) {
    throw new Error('Not your turn')
  }

  // Move to next ACTIVE player (eliminated players are skipped)
  const currentPlayerIndex = game.players.findIndex(p => p.id === game.currentPlayerId)
  let nextPlayerIndex = (currentPlayerIndex + 1) % game.players.length
  let attempts = 0
  while (game.players[nextPlayerIndex].isActive === false && attempts < game.players.length) {
    nextPlayerIndex = (nextPlayerIndex + 1) % game.players.length
    attempts++
  }
  const nextPlayer = game.players[nextPlayerIndex]

  // Nobody else is active — current player is the last one standing
  if (nextPlayer.isActive === false || nextPlayer.id === player.id) {
    return {
      ...game,
      status: 'finished',
      winner: player.id,
    }
  }

  // Calculate reinforcements for next player
  const reinforcements = calculateReinforcements(game, nextPlayer.id)

  const newPlayers = game.players.map(p => {
    if (p.id === nextPlayer.id) {
      return { ...p, armiesToPlace: p.armiesToPlace + reinforcements }
    }
    return p
  })

  // Each new turn always starts at placement phase
  // (phase only advances within a turn: placement → attack → fortify)

  return {
    ...game,
    currentPlayerId: nextPlayer.id,
    players: newPlayers,
    phase: 'placement',
    hasFortified: false, // fresh turn: fortify allowance resets
  }
}
