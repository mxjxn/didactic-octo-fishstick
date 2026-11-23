export * from './schema'
export * from './classic'

import { CLASSIC_MAP } from './classic'
import { MapDef } from './schema'

const REGISTRY: Record<string, MapDef> = {
  [CLASSIC_MAP.id]: CLASSIC_MAP,
}

export function registerMap(map: MapDef): void {
  REGISTRY[map.id] = map
}

export function getMap(id?: string): MapDef {
  return REGISTRY[id || 'classic'] || CLASSIC_MAP
}

export function listMaps(): MapDef[] {
  return Object.values(REGISTRY)
}

export function mapHas(id?: string): boolean {
  return !!REGISTRY[id || 'classic']
}
