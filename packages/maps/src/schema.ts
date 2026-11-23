// Map definition schema — single source of truth for territories, adjacency,
// continents, bonuses and connection types. Shared by game-logic (validation,
// reinforcements), backend (persistence) and frontend (rendering).

export type ConnectionType = 'land' | 'air' | 'portal'

export interface MapContinent {
  /** Continent name — used as the key on territory defs and in the DB. */
  name: string
  /** Reinforcement bonus for owning every territory in this continent. */
  bonus: number
  /** Fill color while unowned. */
  color: string
}

export interface MapTerritoryDef {
  id: string
  /** Display name shown on the map. */
  name: string
  /** Center position in map coordinate space (scaled to viewBox). */
  x: number
  y: number
  /** Continent name (key into MapDef.continents). */
  continent: string
  /** SVG path for the territory shape (null = render as circle). */
  svgPath?: string
  /** Adjacent territory ids — attack/fortify adjacency, including across links. */
  neighbors: string[]
  /**
   * Connection type per neighbor id. Anything absent defaults to 'land'.
   * 'air' renders dashed, 'portal' renders as a glowing link. All types are
   * logically identical for movement — this is presentation + map flavor.
   */
  links?: Record<string, ConnectionType>
}

export interface MapDef {
  id: string
  name: string
  viewBox: { width: number; height: number }
  continents: MapContinent[]
  territories: MapTerritoryDef[]
  minPlayers?: number
  maxPlayers?: number
}
