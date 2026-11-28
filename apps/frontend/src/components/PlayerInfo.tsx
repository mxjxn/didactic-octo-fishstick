import { useEffect, useRef, useState } from 'react'
import { Player, GameState } from '../types'

interface PlayerInfoProps {
  player?: Player
  gameState: GameState
  isYourTurn: boolean
  turnExpiresAt?: string | null
  yourPlayerId?: string
}

function formatRemaining(expiresAt: string | null | undefined): string | null {
  if (!expiresAt) return null
  const ms = new Date(expiresAt).getTime() - Date.now()
  if (ms <= 0) return 'expired'
  const minutes = Math.floor(ms / 60000)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${minutes % 60}m`
}

const PlayerInfo = ({ player, gameState, isYourTurn, turnExpiresAt, yourPlayerId }: PlayerInfoProps) => {
  // Turn-handoff flash: when the poll flips it to your move, pulse the flag
  // once so an async player notices it's on them.
  const [justGotTurn, setJustGotTurn] = useState(false)
  const prevYourTurn = useRef(false)
  useEffect(() => {
    if (isYourTurn && !prevYourTurn.current) {
      setJustGotTurn(true)
      prevYourTurn.current = true
      // No cleanup on purpose: clearing the timer on a fast turn flip
      // (server-side instant bots) would cancel the flash reset and
      // stick the class on forever. The timer fires exactly once.
      const t = setTimeout(() => setJustGotTurn(false), 1600)
      void t
    } else {
      prevYourTurn.current = isYourTurn
    }
  }, [isYourTurn])

  if (!player) return null

  const remaining = formatRemaining(turnExpiresAt)
  const winner = gameState.winner ? gameState.players.find(p => p.id === gameState.winner) : null
  const activePlayer = gameState.players.find(p => p.id === gameState.currentPlayerId)

  return (
    <div className="player-info">
      <div className="player-info-top">
        <span className="turn-owner">
          <span className="pdot" style={{ background: activePlayer?.color || '#555' }} />
          {activePlayer && (
            <>Turn: <strong>{yourPlayerId === activePlayer.id ? 'You' : activePlayer.username}</strong></>
          )}
          {isYourTurn && <span className={`your-turn-flag ${justGotTurn ? 'flash' : ''}`}>· your move</span>}
        </span>
        {remaining && gameState.status === 'active' && (
          <span className={`turn-timer ${remaining === 'expired' ? 'expired' : ''}`}>
            ⏰ {remaining} left
          </span>
        )}
      </div>
      <p className="phase-line">Phase: {gameState.phase}</p>
      {gameState.status === 'finished' && winner && (
        <p style={{ color: '#fbbf24', fontWeight: 'bold' }}>🏆 {winner.username} wins!</p>
      )}

      {/* Player dash — color, armies, territories; your chip outlined, active chip ringed */}
      <div className="player-dash">
        {gameState.players.map(p => {
          const owned = gameState.territories.filter(t => t.ownerId === p.id)
          const armies = owned.reduce((s, t) => s + t.armies, 0)
          const isYou = p.id === yourPlayerId
          const isActive = p.id === gameState.currentPlayerId
          const eliminated = p.isActive === false && gameState.status === 'active'
          return (
            <div
              key={p.id}
              className={`dash-chip ${isYou ? 'you' : ''} ${isActive ? 'active' : ''} ${eliminated ? 'out' : ''}`}
              style={{ ['--pc' as string]: p.color }}
            >
              <span className="pdot" style={{ background: p.color }} />
              <span className="pname">{isYou ? 'You' : p.username}</span>
              {p.isBot && <span className="pbadge">🤖</span>}
              {eliminated && <span className="pbadge">💀</span>}
              <span className="pstats">
                {armies}⚔ · {owned.length}⬢
                {isActive && gameState.phase === 'placement' && p.armiesToPlace > 0 && (
                  <span className="to-place"> +{p.armiesToPlace}</span>
                )}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default PlayerInfo
