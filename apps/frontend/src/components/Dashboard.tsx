import { LobbyGame } from '../services/api'

interface DashboardProps {
  games: LobbyGame[]
  fid: number
  onResume: (game: LobbyGame) => void
}

// Hours remaining until a timestamp
function hoursLeft(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ms = new Date(iso).getTime() - Date.now()
  return ms <= 0 ? 0 : ms / 3600000
}

function fmtDuration(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`
  if (h < 48) return `${Math.round(h)}h`
  return `${Math.floor(h / 24)}d ${Math.round(h % 24)}h`
}

// Number of active players' turns between now and yours (0 = your turn)
function turnsUntilMe(game: LobbyGame, fid: number): number | null {
  const me = game.players.find(p => p.farcasterFid === fid)
  if (!me) return null
  const active = game.players.filter(p => p.isActive !== false)
  if (active.length === 0) return null
  const curIdx = active.findIndex(p => p.id === game.currentPlayerId)
  if (curIdx === -1) return null
  const myIdx = active.findIndex(p => p.id === me.id)
  if (myIdx === curIdx) return 0
  return (myIdx - curIdx + active.length) % active.length
}

interface Card {
  game: LobbyGame
  bucket: number // 0 = your turn, 1 = waiting, 2 = others' turns
  label: string
  sub: string
  highlight: boolean
}

function toCard(game: LobbyGame, fid: number): Card {
  const me = game.players.find(p => p.farcasterFid === fid)

  if (game.status === 'waiting') {
    return {
      game, bucket: 1, label: '⏳ Waiting for players', sub: `${game.players.length}/4 joined`,
      highlight: false,
    }
  }

  if (me && me.isActive === false) {
    return { game, bucket: 2, label: '💀 Eliminated — spectating', sub: `${game.turnNumber ?? 0} turns played`, highlight: false }
  }

  const away = turnsUntilMe(game, fid)
  const left = hoursLeft(game.turnExpiresAt)

  if (away === 0) {
    return {
      game, bucket: 0, label: '🎯 Your turn',
      sub: left !== null ? `expires in ${fmtDuration(left)}` : '',
      highlight: true,
    }
  }

  if (away !== null && game.turnTimerHours) {
    // current turn remainder + (away - 1) full turns
    const total = (left ?? game.turnTimerHours) + (away - 1) * game.turnTimerHours
    return {
      game, bucket: 2,
      label: `${away} turn${away === 1 ? '' : 's'} away`,
      sub: `current turn ends in ${left !== null ? fmtDuration(left) : '?'} · ≈${fmtDuration(total)} till yours`,
      highlight: false,
    }
  }

  return { game, bucket: 2, label: 'In progress', sub: `${game.turnNumber ?? 0} turns played`, highlight: false }
}

export default function Dashboard({ games, fid, onResume }: DashboardProps) {
  if (games.length === 0) return null

  const cards = games
    .map(g => toCard(g, fid))
    .sort((a, b) => a.bucket - b.bucket)

  return (
    <div className="dashboard">
      <h3>Your Games</h3>
      <ul className="dashboard-list">
        {cards.map(c => (
          <li key={c.game.id} className={`dash-card ${c.highlight ? 'dash-card--your-turn' : ''}`}>
            <div className="dash-info">
              <div className="dash-top">
                <strong className="dash-code">{c.game.inviteCode}</strong>
                <span className="dash-label">{c.label}</span>
              </div>
              <div className="dash-sub">
                {c.sub}
                {c.sub && ' · '}{c.game.players.length}/4 players{c.game.status === 'active' && ` · turn ${c.game.turnNumber ?? 0}`}
              </div>
            </div>
            <button className="lobby-btn small" onClick={() => onResume(c.game)}>
              Open
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
