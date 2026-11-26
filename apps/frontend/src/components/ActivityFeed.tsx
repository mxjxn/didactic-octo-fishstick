import { ActivityEntry } from '../types'

interface Props {
  entries: ActivityEntry[]
  territoryNames: Record<string, string>
}

const MOVE_ICONS: Record<string, string> = {
  place: '📦',
  attack: '⚔️',
  fortify: '🛡️',
  end_turn: '⏭️',
  start_game: '🚀',
  join_game: '👋',
  eliminated: '💀',
  reset_turn: '↩️',
  resigned: '🏳️',
  bot_converted: '🤖',
  occupy: '🚩',
}

function formatMove(entry: ActivityEntry, territoryNames: Record<string, string>): string {
  const from = entry.fromTerritory ? territoryNames[entry.fromTerritory] || entry.fromTerritory : null
  const to = entry.toTerritory ? territoryNames[entry.toTerritory] || entry.toTerritory : null

  switch (entry.moveType) {
    case 'place':
      return `placed ${entry.armies} on ${to}`
    case 'attack': {
      const base = `${from} → ${to}`
      return entry.detail === 'conquered' ? `${base} (conquered!)` : `${base} (repelled)`
    }
    case 'fortify':
      return `moved ${entry.armies} from ${from} to ${to}`
    case 'occupy':
      return `marched ${entry.armies} into ${to}`
    case 'reset_turn':
      return 'reset their turn'
    case 'resigned':
      return 'resigned'
    case 'end_turn':
      return 'ended their turn'
    case 'start_game':
      return `started the game (${entry.detail})`
    case 'join_game':
      return `joined${entry.detail === 'bot' ? ' (bot)' : ''}`
    case 'eliminated':
      return `was eliminated`
    case 'bot_converted':
      return entry.detail || 'was replaced by a bot'
    default:
      return entry.moveType
  }
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const seconds = Math.floor(diff / 1000)
  if (seconds < 5) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ago`
}

export default function ActivityFeed({ entries, territoryNames }: Props) {
  if (entries.length === 0) {
    return (
      <div className="activity-feed">
        <h3>📋 Activity</h3>
        <p className="feed-empty">No actions yet. Start playing!</p>
      </div>
    )
  }

  return (
    <div className="activity-feed">
      <h3>📋 Activity</h3>
      <ul className="feed-list">
        {entries.map(entry => (
          <li key={entry.id} className={`feed-item feed-${entry.moveType}`}>
            <span className="feed-icon">{MOVE_ICONS[entry.moveType] || '•'}</span>
            <span className="feed-username">{entry.username}</span>
            <span className="feed-action">{formatMove(entry, territoryNames)}</span>
            <span className="feed-time">{timeAgo(entry.createdAt)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
