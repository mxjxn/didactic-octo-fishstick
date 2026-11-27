import { useEffect, useState } from 'react'
import { apiClient, LobbyGame } from '../services/api'
import { GameState } from '../types'

interface WaitingRoomProps {
  game: LobbyGame
  meId: string
  onGameStarted: (game: GameState) => void
  onGameUpdated?: (game: LobbyGame) => void
  onLeave: () => void
  onAddBot: (game: GameState) => void
}

export default function WaitingRoom({ game, meId, onGameStarted, onGameUpdated, onLeave, onAddBot }: WaitingRoomProps) {
  const isCreator = (game.creatorUserId || game.players[0]?.userId) === meId
  const canStart = isCreator && game.players.length >= 2
  const botCount = game.players.filter(p => p.isBot).length
  const [copied, setCopied] = useState(false)

  // Poll while waiting: show joins live, jump into the game when the host starts it
  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const fresh = await apiClient.getGame(game.id)
        if (fresh.status !== 'waiting') {
          onGameStarted(fresh)
        } else if (onGameUpdated) {
          onGameUpdated(fresh as LobbyGame)
        }
      } catch {
        // retry next tick
      }
    }, 3000)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id])

  const handleStart = async () => {
    try {
      const started = await apiClient.startGame(game.id)
      onGameStarted(started)
    } catch (err: unknown) {
      console.error('Failed to start game:', err)
    }
  }

  const handleAddBot = async () => {
    try {
      const updated = await apiClient.addBot(game.id)
      onAddBot(updated)
    } catch (err: unknown) {
      console.error('Failed to add bot:', err)
    }
  }

  const handleCopyCode = () => {
    navigator.clipboard.writeText(game.inviteCode)
  }

  const shareUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/g/${game.inviteCode}`
    : ''

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const handleCopyLink = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard denied — the URL is still shown on screen to copy manually
    }
  }

  const handleShare = async () => {
    if (!shareUrl) return
    try {
      await navigator.share({ title: 'NetSiege', text: 'Join my Risk game', url: shareUrl })
    } catch {
      // user dismissed the share sheet
    }
  }

  return (
    <div className="waiting-room">
      <h2>Waiting Room</h2>

      <div className="waiting-code">
        <p>Invite friends:</p>
        <div className="waiting-code-display">
          <span className="code-text url">{shareUrl}</span>
          <button className="lobby-btn small" onClick={handleCopyLink}>
            {copied ? 'Copied ✓' : 'Copy Link'}
          </button>
        </div>
        {canNativeShare && (
          <button className="lobby-btn small share-btn" onClick={handleShare}>
            📤 Share
          </button>
        )}
        <p className="waiting-code-raw">
          Code: <span className="code-text">{game.inviteCode}</span>
          <button className="lobby-btn small" onClick={handleCopyCode}>Copy</button>
        </p>
      </div>

      <div className="waiting-players">
        <h3>Players ({game.players.length}/4)</h3>
        <ul>
          {game.players.map(p => (
            <li key={p.id} className="waiting-player">
              <span
                className="player-dot"
                style={{ backgroundColor: p.color }}
              />
              <span>{p.username}</span>
              {p.isBot && <span className="bot-badge">🤖 Bot</span>}
              {p.userId === (game.creatorUserId || game.players[0]?.userId) && !p.isBot && (
                <span className="creator-badge">Host</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {game.players.length < 2 && (
        <p className="waiting-message">Waiting for at least one more player...</p>
      )}

      <div className="waiting-actions">
        {isCreator && game.players.length < 4 && botCount < 3 && (
          <button className="lobby-btn bot-btn" onClick={handleAddBot}>
            🤖 Add Bot
          </button>
        )}
        {isCreator && canStart && (
          <button className="lobby-btn primary" onClick={handleStart}>
            Start Game
          </button>
        )}
        {isCreator && !canStart && (
          <button className="lobby-btn" disabled>
            Need at least 2 players
          </button>
        )}
        {!isCreator && (
          <p className="waiting-message">Waiting for the host to start the game...</p>
        )}
      </div>

      <button className="lobby-btn link leave" onClick={onLeave}>
        Leave
      </button>
    </div>
  )
}
