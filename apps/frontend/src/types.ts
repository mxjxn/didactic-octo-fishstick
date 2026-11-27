export interface Territory {
  id: string
  name: string
  ownerId: string
  armies: number
  neighbors: string[]
  continent: string
}

export interface Player {
  id: string
  farcasterFid: number
  /** backend account id — identity checks use this (farcasterFid is an internal numeric key) */
  userId?: string
  username: string
  color: string
  armiesToPlace: number
  isActive?: boolean
  isBot?: boolean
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

export interface GameState {
  id: string
  status: 'waiting' | 'active' | 'finished'
  currentPlayerId: string
  players: Player[]
  territories: Territory[]
  phase: 'placement' | 'attack' | 'fortify'
  /** True once the player has used their single fortify move this turn. */
  hasFortified?: boolean
  winner?: string
  mapId?: string
  turnExpiresAt?: string | null
  turnTimerHours?: number
  turnNumber?: number
  canResetTurn?: boolean
  lastAttack?: AttackOutcome
}

export interface ActivityEntry {
  id: string
  playerId: string
  username: string
  moveType: string
  fromTerritory?: string
  toTerritory?: string
  armies?: number
  detail?: string
  createdAt: string
}
