import { useEffect, useState } from 'react'
import { apiClient, LobbyGame } from '../services/api'
import { GameState } from '../types'

interface InviteViewProps {
  code?: string
  gameId?: string
  fid: number
  // waiting game: enter the waiting room (also used after a successful join)
  onEnterWaiting: (game: LobbyGame) => void
  // active game: enter the board
  onEnterGame: (game: GameState) => void
  onBack: () => void
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; game: LobbyGame }

// Landing page for share links (/g/CODE, ?code=, ?game=): previews the game
// and requires an explicit Join tap. Nobody is ever auto-joined by visiting.
export default function InviteView({ code, gameId, fid, onEnterWaiting, onEnterGame, onBack }: InviteViewProps) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setState({ kind: 'loading' })
      try {
        const game = code
          ? await apiClient.getGameByCode(code)
          : await apiClient.getGame(gameId || '')
        if (!cancelled) setState({ kind: 'ready', game: game as LobbyGame })
      } catch {
        if (!cancelled) {
          setState({ kind: 'error', message: 'Game not found — check your invite link.' })
        }
      }
    }
    load()
    return () => { cancelled = true }
  }, [code, gameId])

  const handleJoin = async () => {
    if (state.kind !== 'ready' || joining) return
    const game = state.game
    setJoining(true)
    setJoinError(null)
    try {
      const joined = await apiClient.joinGame(fid, game.inviteCode || game.id)
      if (joined.status === 'waiting') {
        onEnterWaiting(joined as LobbyGame)
      } else {
        onEnterGame(joined)
      }
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } }; message?: string }
      setJoinError(e?.response?.data?.error || e?.message || 'Failed to join')
    } finally {
      setJoining(false)
    }
  }

  const handleEnter = () => {
    if (state.kind !== 'ready') return
    if (state.game.status === 'waiting') {
      onEnterWaiting(state.game)
    } else {
      onEnterGame(state.game)
    }
  }

  return (
    <div className="invite-view">
      <h2>⚔️ You're invited</h2>

      {state.kind === 'loading' && <p className="invite-status">Loading game…</p>}

      {state.kind === 'error' && (
        <div className="invite-card">
          <p className="invite-status error">{state.message}</p>
          <button className="lobby-btn" onClick={onBack}>Back to lobby</button>
        </div>
      )}

      {state.kind === 'ready' && (() => {
        const game = state.game
        const youAreIn = fid > 0 && game.players.some(p => p.farcasterFid === fid)
        const creator = game.players.find(p => p.farcasterFid === game.creatorFid) || game.players[0]
        const winner = game.winner ? game.players.find(p => p.id === game.winner) : null

        return (
          <div className="invite-card">
            <div className="invite-meta">
              {creator && <span className="invite-host">Hosted by {creator.username}</span>}
              {game.status === 'waiting' && (
                <span className="invite-status">
                  Waiting for players · {game.players.length}/4 · {game.turnTimerHours}h turns
                </span>
              )}
              {game.status === 'active' && (
                <span className="invite-status live">🔴 In progress · turn {game.turnNumber ?? 0}</span>
              )}
              {game.status === 'finished' && (
                <span className="invite-status done">🏆 {winner?.username || 'Someone'} won</span>
              )}
            </div>

            <div className="invite-players">
              {game.players.map(p => (
                <span key={p.id} className="invite-player">
                  <span className="pdot" style={{ background: p.color }} />
                  {p.username}
                </span>
              ))}
            </div>

            {joinError && <p className="invite-status error">{joinError}</p>}

            <div className="invite-actions">
              {youAreIn && game.status !== 'finished' && (
                <>
                  <p className="invite-note">You're already in this game.</p>
                  <button className="lobby-btn primary" onClick={handleEnter}>
                    {game.status === 'waiting' ? 'Go to waiting room' : 'Go to game'}
                  </button>
                </>
              )}

              {!youAreIn && game.status === 'waiting' && fid > 0 && (
                <button className="lobby-btn primary" onClick={handleJoin} disabled={joining}>
                  {joining ? 'Joining…' : 'Join Game'}
                </button>
              )}

              {!youAreIn && game.status === 'waiting' && fid <= 0 && (
                <p className="invite-note">Open this link in Farcaster to join.</p>
              )}

              {!youAreIn && game.status === 'active' && (
                <p className="invite-note">Game in progress — it can't be joined mid-game.</p>
              )}

              <button className="lobby-btn" onClick={onBack}>Back to lobby</button>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
