import { Territory } from './types'
import { CLASSIC_MAP } from '@farcaster-risk/maps'

// Derived from the shared classic map (single source of truth in packages/maps).
// Kept as exports for backward compatibility with existing consumers.
export const INITIAL_TERRITORIES: Omit<Territory, 'ownerId' | 'armies'>[] = CLASSIC_MAP.territories.map(t => ({
  id: t.id,
  name: t.name,
  neighbors: t.neighbors,
  continent: t.continent,
}))

export const CONTINENT_BONUSES: Record<string, number> = Object.fromEntries(
  CLASSIC_MAP.continents.map(c => [c.name, c.bonus])
)
