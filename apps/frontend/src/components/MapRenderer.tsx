import { Territory, Player } from '../types'
import { MapDef } from '../data/maps'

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
}: MapRendererProps) => {
  const { viewBox } = mapDef
  const padding = 30
  const reachableSet = new Set(reachableIds || [])
  const attackableSet = new Set(attackableIds || [])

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
              {/* Territory shape — circle placeholder */}
              <circle
                cx={x}
                cy={y}
                r={18}
                fill={territory?.ownerId ? ownerColor : (mapDef.continentColors[def.continent] || '#555')}
                stroke={isSelected ? '#fff' : '#333'}
                strokeWidth={isSelected ? 3 : 1.5}
                opacity={territory?.ownerId ? 0.85 : 0.4}
              />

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

              {/* Army count */}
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
    </svg>
  )
}

export default MapRenderer
