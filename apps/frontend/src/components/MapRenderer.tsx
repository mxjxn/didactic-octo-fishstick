import { useEffect, useRef, useState } from 'react'
import { Territory, Player } from '../types'
import { MapDef } from '../data/maps'

export interface AttackArc {
  fromId: string
  toId: string
  kind: 'attack' | 'move'
  conquered?: boolean
  /** increments per event so a new attack remounts the overlay (replace, not queue) */
  seq: number
}

interface MapRendererProps {
  mapDef: MapDef
  territories: Territory[]
  players: Player[]
  currentPlayerId: string
  selectedTerritory: string | null
  onTerritoryClick: (territoryId: string) => void
  phase: 'placement' | 'attack' | 'fortify'
  yourPlayerId?: string // player ID for placement highlighting
  showLinks?: boolean // adjacency connection lines (toggleable)
  reachableIds?: string[] // chained-fortify destinations to outline during fortify phase
  attackableIds?: string[] // enemy neighbors of the selection to outline during attack phase
  arc?: AttackArc | null // transient attack/move streak + impact ring
}

const PLAYER_COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#f39c12', '#9b59b6', '#1abc9c']

function getPlayerColor(playerId: string | null, players: Player[]): string {
  if (!playerId) return '#555'
  const player = players.find(p => p.id === playerId)
  if (player) return player.color
  return PLAYER_COLORS[0] // fallback
}

function scaleCoord(val: number, mapMax: number, viewMax: number, padding: number): number {
  return (val / mapMax) * (viewMax - 2 * padding) + padding
}

const MapRenderer = ({
  mapDef,
  territories,
  players,
  currentPlayerId,
  selectedTerritory,
  onTerritoryClick,
  phase,
  yourPlayerId,
  showLinks = true,
  reachableIds,
  attackableIds,
  arc,
}: MapRendererProps) => {
  const { viewBox } = mapDef
  const padding = 30
  const reachableSet = new Set(reachableIds || [])
  const attackableSet = new Set(attackableIds || [])

  // State-change flashes: the numbers/fills update instantly on every render —
  // these classes are pure decoration layered on top, replaced (never queued)
  // whenever the next change lands.
  const [flashes, setFlashes] = useState<Record<string, 'gain' | 'loss' | 'flip'>>({})
  const prevArmies = useRef<Record<string, number>>({})
  const prevOwners = useRef<Record<string, string | null>>({})
  useEffect(() => {
    const next: Record<string, 'gain' | 'loss' | 'flip'> = {}
    for (const t of territories) {
      const prevA = prevArmies.current[t.id]
      const prevO = prevOwners.current[t.id]
      if (prevA !== undefined && prevA !== t.armies) next[t.id] = t.armies > prevA ? 'gain' : 'loss'
      if (prevO !== undefined && prevO !== t.ownerId) next[t.id] = 'flip'
      prevArmies.current[t.id] = t.armies
      prevOwners.current[t.id] = t.ownerId ?? null
    }
    if (Object.keys(next).length) {
      setFlashes(next)
      const timer = setTimeout(() => setFlashes({}), 700)
      return () => clearTimeout(timer)
    }
  }, [territories])

  const territoryMap = new Map(territories.map(t => [t.id, t]))
  const territoryDefMap = new Map(mapDef.territories.map(t => [t.id, t]))

  return (
    <svg
      viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}
      className="map-renderer"
      style={{ width: '100%', height: '100%', maxHeight: '70vh' }}
    >
      {/* Continent background fills (subtle) */}
      {Object.entries(mapDef.continentColors).map(([continent, color]) => (
        <rect
          key={`bg-${continent}`}
          fill={color}
          opacity={0.05}
          width={viewBox.width}
          height={viewBox.height}
        />
      ))}

      {/* Connection lines — drawn from mapDef.neighbors so they always match game adjacency.
          Alaska↔Kamchatka wraps the board edge (a straight line would cross the whole map). */}
      {showLinks && (
        <g className="connections">
          {mapDef.territories.map(def => {
            const def2 = territoryDefMap.get(def.id)
            if (!def2) return null
            const x1 = scaleCoord(def2.x, 1000, viewBox.width, padding)
            const y1 = scaleCoord(def2.y, 500, viewBox.height, padding)
            return def.neighbors.map(neighborId => {
              const nDef = territoryDefMap.get(neighborId)
              if (!nDef) return null
              // Only draw each connection once (avoid duplicates)
              if (neighborId < def.id) return null
              const x2 = scaleCoord(nDef.x, 1000, viewBox.width, padding)
              const y2 = scaleCoord(nDef.y, 500, viewBox.height, padding)
              const touchesSelection = selectedTerritory === def.id || selectedTerritory === neighborId
              if (def.id === 'alaska' && neighborId === 'kamchatka') {
                // Wrap link: two dashed stubs running off the left and right edges
                const edgeL = 4
                const edgeR = viewBox.width - 4
                return (
                  <g key={`${def.id}-${neighborId}`} className="connection-wrap">
                    <line x1={x1} y1={y1} x2={edgeL} y2={y1} className={touchesSelection ? 'link-selected' : 'link'} strokeDasharray="5 4" />
                    <line x1={x2} y1={y2} x2={edgeR} y2={y2} className={touchesSelection ? 'link-selected' : 'link'} strokeDasharray="5 4" />
                  </g>
                )
              }
              return (
                <line
                  key={`${def.id}-${neighborId}`}
                  x1={x1} y1={y1} x2={x2} y2={y2}
                  className={touchesSelection ? 'link-selected' : 'link'}
                />
              )
            })
          })}
        </g>
      )}

      {/* Territory nodes */}
      <g className="territories">
        {mapDef.territories.map(def => {
          const territory = territoryMap.get(def.id)
          const x = scaleCoord(def.x, 1000, viewBox.width, padding)
          const y = scaleCoord(def.y, 500, viewBox.height, padding)

          const ownerColor = territory ? getPlayerColor(territory.ownerId, players) : '#555'
          const isSelected = selectedTerritory === def.id
          const isSelectable = territory && (
            phase === 'placement'
              ? !territory.ownerId || territory.ownerId === yourPlayerId
              : territory.ownerId === currentPlayerId
          )

          return (
            <g
              key={def.id}
              className={`territory-node ${isSelected ? 'selected' : ''} ${isSelectable ? 'selectable' : ''}`}
              onClick={() => onTerritoryClick(def.id)}
              style={{ cursor: isSelectable ? 'pointer' : 'default' }}
            >
              {/* Territory shape — circle placeholder.
                  fill goes through style (not the attribute) so the CSS
                  transition on fill animates conquests; opacity ride along. */}
              <circle
                cx={x}
                cy={y}
                r={18}
                style={{
                  fill: territory?.ownerId ? ownerColor : (mapDef.continentColors[def.continent] || '#555'),
                  opacity: territory?.ownerId ? 0.85 : 0.4,
                }}
                stroke={isSelected ? '#fff' : '#333'}
                strokeWidth={isSelected ? 3 : 1.5}
                className={flashes[def.id] === 'flip' ? 'conquer-pulse' : undefined}
              />

              {/* Breathing halo on the persistent selection so the attacker stays obvious */}
              {isSelected && (
                <circle
                  cx={x}
                  cy={y}
                  r={23}
                  fill="none"
                  stroke="#fff"
                  strokeWidth={1.2}
                  opacity={0.5}
                  pointerEvents="none"
                  className="selected-pulse"
                />
              )}

              {/* Chained-fortify destination ring (fortify phase, while selecting) */}
              {reachableSet.has(def.id) && (
                <circle
                  cx={x}
                  cy={y}
                  r={23}
                  fill="none"
                  stroke="#60a5fa"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  opacity={0.85}
                  pointerEvents="none"
                  className="reachable-ring"
                />
              )}

              {/* Attackable target ring (attack phase, while aiming) */}
              {attackableSet.has(def.id) && (
                <circle
                  cx={x}
                  cy={y}
                  r={23}
                  fill="none"
                  stroke="#f87171"
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  opacity={0.9}
                  pointerEvents="none"
                  className="attackable-ring"
                />
              )}

              {/* Army count — flashes on change: green gain, red loss */}
              {territory && territory.armies > 0 && (
                <text
                  x={x}
                  y={y + 1}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={11}
                  fontWeight="bold"
                  fill="#fff"
                  stroke="#000"
                  strokeWidth={2}
                  paintOrder="stroke"
                  className={
                    flashes[def.id] === 'gain' ? 'army-flash-gain'
                    : flashes[def.id] === 'loss' ? 'army-flash-loss'
                    : undefined
                  }
                >
                  {territory.armies}
                </text>
              )}

              {/* Territory name */}
              <text
                x={x}
                y={y - 26}
                textAnchor="middle"
                fontSize={8}
                fill="#ccc"
                stroke="#000"
                strokeWidth={2.5}
                paintOrder="stroke"
              >
                {def.name}
              </text>
            </g>
          )
        })}
      </g>

      {/* Transient attack/move streak — from → to, colored by outcome.
          pointer-events: none, keyed by seq so each new attack REMOUNTS it
          (rapid attacks replace the animation, they never queue), and it
          never intercepts map taps. */}
      {arc && (() => {
        const fromDef = territoryDefMap.get(arc.fromId)
        const toDef = territoryDefMap.get(arc.toId)
        if (!fromDef || !toDef) return null
        const x1 = scaleCoord(fromDef.x, 1000, viewBox.width, padding)
        const y1 = scaleCoord(fromDef.y, 500, viewBox.height, padding)
        const x2 = scaleCoord(toDef.x, 1000, viewBox.width, padding)
        const y2 = scaleCoord(toDef.y, 500, viewBox.height, padding)
        // Slight bow perpendicular to the line so the arc reads as a path, not a link
        const dx = x2 - x1, dy = y2 - y1
        const len = Math.hypot(dx, dy) || 1
        const bow = Math.min(24, len * 0.15)
        const cx = (x1 + x2) / 2 - (dy / len) * bow
        const cy = (y1 + y2) / 2 + (dx / len) * bow
        const color = arc.kind === 'move' ? '#60a5fa' : arc.conquered ? '#4ade80' : '#f87171'
        return (
          <g key={arc.seq} className="arc-overlay" pointerEvents="none">
            <path
              d={`M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`}
              className="arc-line"
              stroke={color}
              pathLength={100}
            />
            <circle cx={x2} cy={y2} r={18} fill="none" stroke={color} strokeWidth={2} className="impact-ring" />
          </g>
        )
      })()}
    </svg>
  )
}

export default MapRenderer
