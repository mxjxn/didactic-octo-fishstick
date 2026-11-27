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
  // numeric player key (backend feeds the account's numId; NOT a real farcaster fid)
  farcasterFid: number
  /** backend account id — used by routes/serialization, ignored by game logic */
  userId?: string
  username: string
  color: string
  armiesToPlace: number
  isActive?: boolean
  isBot?: boolean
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
  /** Which map package definition this game is played on (defaults to 'classic'). */
  mapId?: string
  winner?: string
}

export interface AttackResult {
  success: boolean
  attackerLosses: number
  defenderLosses: number
  conquered: boolean
}
