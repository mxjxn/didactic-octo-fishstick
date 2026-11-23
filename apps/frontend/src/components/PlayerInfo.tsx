import { Player, GameState } from '../types'

interface PlayerInfoProps {
  player?: Player
  gameState: GameState
  isYourTurn: boolean
  turnExpiresAt?: string | null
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

const PlayerInfo = ({ player, gameState, isYourTurn, turnExpiresAt }: PlayerInfoProps) => {
  if (!player) return null

  const remaining = formatRemaining(turnExpiresAt)
  const winner = gameState.winner ? gameState.players.find(p => p.id === gameState.winner) : null

  return (
    <div className="player-info">
      <div className="player-info-top">
        <h2>Player: {player.username}</h2>
        {remaining && gameState.status === 'active' && (
          <span className={`turn-timer ${remaining === 'expired' ? 'expired' : ''}`}>
            ⏰ {remaining} left
          </span>
        )}
      </div>
      <p>Phase: {gameState.phase}</p>
      {gameState.status === 'finished' && winner && (
        <p style={{ color: '#fbbf24', fontWeight: 'bold' }}>🏆 {winner.username} wins!</p>
      )}
      {isYourTurn ? (
        <p style={{ color: '#4ade80', fontWeight: 'bold' }}>It's your turn!</p>
      ) : (
        <p>Waiting for other players...</p>
      )}

      <div className="all-players">
        <h3>All Players:</h3>
        {gameState.players.map(p => {
          const territories = gameState.territories.filter(t => t.ownerId === p.id).length
          const eliminated = p.isActive === false && gameState.status === 'active'
          return (
            <div key={p.id} style={{
              color: p.id === gameState.currentPlayerId ? '#4ade80' : 'inherit',
              padding: '0.5rem',
              margin: '0.25rem 0',
              opacity: eliminated ? 0.5 : 1
            }}>
              {p.username} {p.id === gameState.currentPlayerId && '(Current)'}
              {eliminated && ' 💀'}
              {p.isBot && ' 🤖'}
              <span className="player-stats"> · {territories} territories</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default PlayerInfo
