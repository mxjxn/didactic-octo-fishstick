import { useState, useEffect, useRef } from 'react'
import './App.css'
import MapRenderer from './components/MapRenderer'
import PlayerInfo from './components/PlayerInfo'
import ActivityFeed from './components/ActivityFeed'
import Lobby from './components/Lobby'
import WaitingRoom from './components/WaitingRoom'
import ArmyModal from './components/ArmyModal'
import AttackModal from './components/AttackModal'
import InviteView from './components/InviteView'
import { GameState, ActivityEntry, AttackOutcome } from './types'
import { apiClient, LobbyGame, setDevFid } from './services/api'
import { CLASSIC_RISK_MAP } from './data/maps'

interface FarcasterContext {
  user?: {
    fid: number
    username?: string
  }
}

type AppView = 'landing' | 'waiting' | 'playing' | 'invite'

// Territories reachable from `fromId` through an unbroken chain of the given
// player's own territories — the chained-fortify target set.
function computeFortifyReachable(gameState: GameState, ownerId: string, fromId: string): string[] {
  const byId = new Map(gameState.territories.map(t => [t.id, t]))
  const visited = new Set<string>([fromId])
  const reachable: string[] = []
  const queue: string[] = [fromId]
  while (queue.length > 0) {
    const cur = queue.shift()!
    const t = byId.get(cur)
    if (!t) continue
    for (const nId of t.neighbors) {
      if (visited.has(nId)) continue
      const n = byId.get(nId)
      if (n && n.ownerId === ownerId) {
        visited.add(nId)
        reachable.push(nId)
        queue.push(nId)
      }
    }
  }
  return reachable
}

function App() {
  const [isReady, setIsReady] = useState(false)
  const [context, setContext] = useState<FarcasterContext | null>(null)
  const [view, setView] = useState<AppView>('landing')
  const [lobbyGame, setLobbyGame] = useState<LobbyGame | null>(null)
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [selectedTerritory, setSelectedTerritory] = useState<string | null>(null)
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [fortifyModal, setFortifyModal] = useState<{ open: boolean; fromId: string; toId: string; maxArmies: number }>({
    open: false, fromId: '', toId: '', maxArmies: 0
  })
  const [attackModal, setAttackModal] = useState<{ open: boolean; fromId: string; toId: string }>({
    open: false, fromId: '', toId: ''
  })
  const [feedEntries, setFeedEntries] = useState<ActivityEntry[]>([])
  const [placementArmies, setPlacementArmies] = useState(1)
  const [attackDice, setAttackDice] = useState<number | null>(null) // null = max dice
  const [lastBattle, setLastBattle] = useState<AttackOutcome | null>(null)
  const [occupyMove, setOccupyMove] = useState<{ fromId: string; toId: string; toName: string; max: number; count: number } | null>(null)
  const [showLinks, setShowLinks] = useState(() => localStorage.getItem('netsiege_showLinks') !== '0')
  const [inviteTarget, setInviteTarget] = useState<{ code?: string; gameId?: string } | null>(null)

  const toggleLinks = () => {
    setShowLinks(prev => {
      const next = !prev
      localStorage.setItem('netsiege_showLinks', next ? '1' : '0')
      return next
    })
  }
  const battleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }

  // Pull the human-readable message out of an axios/API error
  const errMsg = (err: unknown): string => {
    const e = err as { response?: { data?: { error?: string } }; message?: string }
    return e?.response?.data?.error || e?.message || 'Something went wrong'
  }

  // Poll game state while playing — keeps the board fresh when others take their turns
  useEffect(() => {
    if (view !== 'playing' || !gameState || gameState.status === 'finished') return
    const gameId = gameState.id
    const id = setInterval(async () => {
      try {
        const fresh = await apiClient.getGame(gameId)
        setGameState(prev => (prev && JSON.stringify(prev) === JSON.stringify(fresh) ? prev : fresh))
        const feed = await apiClient.getFeed(gameId)
        setFeedEntries(prev => (JSON.stringify(prev) === JSON.stringify(feed) ? prev : feed))
      } catch {
        // transient network errors are fine; next tick retries
      }
    }, 5000)
    return () => clearInterval(id)
  }, [view, gameState?.id, gameState?.status])

  // Fetch activity feed for current game
  const fetchFeed = async (gameId: string) => {
    try {
      const feed = await apiClient.getFeed(gameId)
      setFeedEntries(feed)
    } catch (err) {
      console.error('Failed to fetch feed:', err)
    }
  }

  // Load SDK with timeout fallback
  useEffect(() => {
    const load = async () => {
      const inFarcaster = window.parent !== window && typeof window.parent.postMessage === 'function'

      if (!inFarcaster) {
        console.warn('Not in Farcaster context — running in standalone mode')
        // Use a local FID for dev testing
        setDevFid(1001)
        setIsReady(true)
        setContext({ user: { fid: 1001, username: 'dev-user' } })
        return
      }

      try {
        const mod = await import('@farcaster/miniapp-sdk')
        const sdkModule = (mod as { sdk: { actions: { ready: () => Promise<void> }; context: Promise<unknown> } }).sdk
        if (!sdkModule) throw new Error('SDK module has no sdk export')

        await sdkModule.actions.ready()

        setIsReady(true)

        try {
          const ctx = await sdkModule.context
          setContext(ctx as FarcasterContext)
        } catch {
          setContext({ user: { fid: 0, username: 'Guest' } })
        }
      } catch (error) {
        console.error('SDK load failed:', error)
        setIsReady(true)
        setContext({ user: { fid: 0, username: 'Guest' } })
      }
    }

    load()
  }, [])

  // Check URL for invite code or direct game ID on load
  useEffect(() => {
    if (!isReady || !context) return
    const params = new URLSearchParams(window.location.search)
    // Share links: /g/CODE path (primary), ?code= (legacy), ?game= (notifications)
    const pathMatch = window.location.pathname.match(/^\/g\/([A-Za-z0-9]+)/)
    const code = pathMatch?.[1] || params.get('code')
    const gameId = params.get('game')
    if (!code && !gameId) return

    if (gameId && !code && context.user?.fid && context.user.fid > 0) {
      // Notification link: resume straight into the game if you're a player;
      // otherwise fall through to the invite preview
      apiClient.getGame(gameId).then(game => {
        if (game.players.some(p => p.farcasterFid === context.user?.fid)) {
          setGameState(game)
          setView('playing')
          fetchFeed(gameId)
        } else {
          setInviteTarget({ gameId })
          setView('invite')
        }
      }).catch(() => {})
    } else {
      // Invite-code links NEVER auto-join: preview the game, join requires a tap
      setInviteTarget({ code: code || undefined })
      setView('invite')
    }
    // No auto-resume from localStorage — the lobby stays put and the
    // Dashboard lists running games with explicit Resume buttons.
  }, [isReady, context])

  const handleGameJoined = (game: LobbyGame) => {
    if (game.status === 'waiting') {
      setLobbyGame(game)
      setView('waiting')
    } else {
      setGameState(game)
      setView('playing')
      fetchFeed(game.id)
    }
  }

  const handleGameStarted = (game: GameState) => {
    setGameState(game)
    setView('playing')
    fetchFeed(game.id)
  }

  const handleLeave = () => {
    setLobbyGame(null)
    setGameState(null)
    setFeedEntries([])
    setView('landing')
    window.history.replaceState({}, '', window.location.pathname)
  }

  // Find current player
  const getCurrentPlayer = () => {
    if (!gameState || !context?.user?.fid) return null
    return gameState.players.find(p => p.farcasterFid === context!.user!.fid) || null
  }

  // Map territory click handler — routes to placement, attack, or fortify logic
  const handleMapTerritoryClick = async (territoryId: string) => {
    if (!gameState) return
    const currentPlayer = getCurrentPlayer()
    if (!currentPlayer) return
    const isYourTurn = currentPlayer.id === gameState.currentPlayerId
    if (!isYourTurn) return

    const territory = gameState.territories.find(t => t.id === territoryId)
    if (!territory) return

    if (gameState.phase === 'placement') {
      // Placement: select owned territory (slider-based placement)
      if (territory.ownerId === currentPlayer.id && currentPlayer.armiesToPlace > 0) {
        setSelectedTerritory(prev => prev === territoryId ? null : territoryId)
        setPlacementArmies(1)
      } else {
        setSelectedTerritory(null)
      }
      return
    }

    // Attack phase — two-click select
    if (gameState.phase === 'attack') {
      if (!selectedTerritory) {
        if (territory.ownerId === currentPlayer.id && territory.armies > 1) {
          setSelectedTerritory(territoryId)
        }
      } else {
        if (territoryId === selectedTerritory) {
          setSelectedTerritory(null)
          return
        }

        const fromTerritory = gameState.territories.find(t => t.id === selectedTerritory)
        if (!fromTerritory) return

        if (territory.ownerId === currentPlayer.id) {
          // Switch the attacker selection to this territory (fortifying is a
          // fortify-phase action — never offer it here)
          setSelectedTerritory(territory.armies > 1 ? territoryId : null)
        } else if (fromTerritory.neighbors.includes(territoryId)) {
          // Enemy adjacent territory: open the attack confirmation — the
          // attack itself only fires from the dialog's Attack button
          setAttackModal({ open: true, fromId: fromTerritory.id, toId: territoryId })
          setSelectedTerritory(null)
        } else {
          showToast('Not adjacent — pick a connected territory')
        }
      }
      return
    }

    // Fortify phase — one chained move per turn
    if (gameState.phase === 'fortify') {
      if (gameState.hasFortified) {
        if (territoryId === selectedTerritory) setSelectedTerritory(null)
        else if (territory.ownerId === currentPlayer.id) showToast('Already fortified this turn — end your turn')
        return
      }
      if (territory.ownerId !== currentPlayer.id || territory.armies <= 1) {
        if (territoryId === selectedTerritory) setSelectedTerritory(null)
        return
      }
      if (!selectedTerritory) {
        setSelectedTerritory(territoryId)
        return
      }
      if (territoryId === selectedTerritory) {
        setSelectedTerritory(null)
        return
      }
      const fromTerritory = gameState.territories.find(t => t.id === selectedTerritory)
      if (!fromTerritory) return
      const reachable = computeFortifyReachable(gameState, currentPlayer.id, selectedTerritory)
      if (reachable.includes(territoryId)) {
        // Chained fortify: through any connected owned territories
        setFortifyModal({
          open: true,
          fromId: fromTerritory.id,
          toId: territory.id,
          maxArmies: fromTerritory.armies - 1
        })
        setSelectedTerritory(null)
      } else {
        showToast('Not connected through your territories')
      }
      return
    }
  }

  const handleAttackConfirm = async () => {
    if (!gameState || !attackModal.open) return
    const { fromId, toId } = attackModal
    try {
      const updated = await apiClient.attack(gameState.id, fromId, toId, attackDice ?? undefined)
      setGameState(updated)
      if (updated.lastAttack) {
        setLastBattle(updated.lastAttack)
        if (battleTimer.current) clearTimeout(battleTimer.current)
        battleTimer.current = setTimeout(() => setLastBattle(null), 5000)
      }
      // Conquered: offer to march extra armies in (unless nothing left to move)
      if (updated.lastAttack?.conquered) {
        const fromAfter = updated.territories.find((t: { id: string; armies: number }) => t.id === fromId)
        const toAfter = updated.territories.find((t: { id: string; armies: number }) => t.id === toId)
        if (fromAfter && toAfter && fromAfter.armies > 1) {
          setOccupyMove({
            fromId: fromAfter.id,
            toId: toAfter.id,
            toName: toAfter.name,
            max: fromAfter.armies - 1,
            count: fromAfter.armies - 1,
          })
        }
      }
      fetchFeed(gameState.id)
    } catch (err) {
      console.error('Attack failed:', err)
      showToast(errMsg(err))
    }
    setAttackModal({ open: false, fromId: '', toId: '' })
    setAttackDice(null)
  }

  const handleAttackCancel = () => {
    setAttackModal({ open: false, fromId: '', toId: '' })
    setAttackDice(null)
  }

  const handleFortifyConfirm = async (armies: number) => {
    if (!gameState) return
    try {
      const updated = await apiClient.fortify(
        gameState.id,
        fortifyModal.fromId,
        fortifyModal.toId,
        armies
      )
      setGameState(updated)
      fetchFeed(gameState.id)
    } catch (err) {
      console.error('Fortify failed:', err)
      showToast(errMsg(err))
    }
    setFortifyModal({ open: false, fromId: '', toId: '', maxArmies: 0 })
  }

  const handlePlacementConfirm = async () => {
    if (!gameState || !selectedTerritory || placementArmies < 1) return
    const currentPlayer = getCurrentPlayer()
    if (!currentPlayer) return
    try {
      const count = Math.min(placementArmies, currentPlayer.armiesToPlace)
      const updated = await apiClient.placeArmies(gameState.id, selectedTerritory, count)
      setGameState(updated)
      fetchFeed(gameState.id)
      // Keep territory selected, reset slider if armies exhausted
      const remaining = currentPlayer.armiesToPlace - count
      if (remaining <= 0) {
        setSelectedTerritory(null)
        setPlacementArmies(1)
      } else {
        setPlacementArmies(Math.min(1, remaining))
      }
    } catch (err) {
      console.error('Place armies failed:', err)
      showToast(errMsg(err))
    }
  }

  const handleOccupyConfirm = async () => {
    if (!gameState || !occupyMove) return
    try {
      const updated = await apiClient.occupy(gameState.id, occupyMove.fromId, occupyMove.toId, occupyMove.count)
      setGameState(updated)
      fetchFeed(gameState.id)
    } catch (err) {
      console.error('Occupation failed:', err)
      showToast(errMsg(err))
    }
    setOccupyMove(null)
  }

  const handleOccupyStay = () => setOccupyMove(null)

  const handleAdvancePhase = async () => {
    if (!gameState) return
    setOccupyMove(null)
    try {
      const updated = await apiClient.advancePhase(gameState.id)
      setGameState(updated)
      setSelectedTerritory(null)
      fetchFeed(gameState.id)
    } catch (error) {
      console.error('Advance phase failed:', error)
      showToast(errMsg(error))
    }
  }

  const handleEndTurn = async () => {
    if (!gameState) return
    setOccupyMove(null)
    try {
      const updated = await apiClient.endTurn(gameState.id)
      setGameState(updated)
      setSelectedTerritory(null)
      fetchFeed(gameState.id)
    } catch (error) {
      console.error('End turn failed:', error)
      showToast(errMsg(error))
    }
  }

  const handleResetTurn = async () => {
    if (!gameState) return
    if (!window.confirm('Reset turn? This undoes everything you did this turn.')) return
    try {
      const updated = await apiClient.resetTurn(gameState.id)
      setGameState(updated)
      setSelectedTerritory(null)
      setAttackDice(null)
      setLastBattle(null)
      setOccupyMove(null)
      fetchFeed(gameState.id)
    } catch (error) {
      console.error('Reset turn failed:', error)
      showToast(errMsg(error))
    }
  }

  const handleResign = async () => {
    if (!gameState) return
    if (!window.confirm('Resign from this game? Your territories stay but turns skip you.')) return
    try {
      const updated = await apiClient.resign(gameState.id)
      setGameState(updated)
      setSelectedTerritory(null)
      fetchFeed(gameState.id)
    } catch (error) {
      console.error('Resign failed:', error)
    }
  }

  const handleEnableNotifications = async () => {
    try {
      const mod = await import('@farcaster/miniapp-sdk')
      const sdk = (mod as any).sdk
      if (sdk?.actions?.addMiniApp) {
        const result = await sdk.actions.addMiniApp()
        if (result) {
          setNotificationsEnabled(true)
        }
      }
    } catch (error) {
      console.error('Failed to enable notifications:', error)
    }
  }

  if (!isReady) {
    return <div className="loading">Loading...</div>
  }

  // Landing page
  if (view === 'landing' && context?.user?.fid !== undefined) {
    return (
      <Lobby
        fid={context.user.fid}
        username={context.user.username}
        onGameJoined={handleGameJoined}
      />
    )
  }

  const handleAddBot = (game: GameState) => {
    setLobbyGame({ ...lobbyGame!, ...game } as LobbyGame)
  }

  const handleGameUpdated = (game: LobbyGame) => {
    setLobbyGame(prev => (prev ? { ...prev, ...game } : game))
  }

  // Invite / share-link preview (never auto-joins)
  if (view === 'invite' && inviteTarget) {
    return (
      <InviteView
        code={inviteTarget.code}
        gameId={inviteTarget.gameId}
        fid={context?.user?.fid || 0}
        onEnterWaiting={handleGameJoined}
        onEnterGame={(game) => {
          setGameState(game)
          setView('playing')
          fetchFeed(game.id)
        }}
        onBack={() => {
          setInviteTarget(null)
          setView('landing')
        }}
      />
    )
  }

  // Waiting room / lobby
  if (view === 'waiting' && lobbyGame) {
    return (
      <WaitingRoom
        game={lobbyGame}
        fid={context?.user?.fid || 0}
        onGameStarted={handleGameStarted}
        onGameUpdated={handleGameUpdated}
        onLeave={handleLeave}
        onAddBot={handleAddBot}
      />
    )
  }

  // Game board with SVG map
  if (view === 'playing' && gameState) {
    const currentPlayer = getCurrentPlayer()
    const isYourTurn = currentPlayer?.id === gameState.currentPlayerId
    const activePlayer = gameState.players.find(p => p.id === gameState.currentPlayerId)
    const winner = gameState.winner ? gameState.players.find(p => p.id === gameState.winner) : null
    const youAreEliminated = currentPlayer && currentPlayer.isActive === false && gameState.status === 'active'

    // Game over screen
    if (gameState.status === 'finished') {
      return (
        <div className="game-over">
          <h1>🏆 {winner?.username || 'Nobody'} wins!</h1>
          <p className="game-over-sub">{gameState.players.length} players · {gameState.turnNumber ?? 0} turns</p>
          <button className="lobby-btn primary" onClick={handleLeave}>Back to lobby</button>
        </div>
      )
    }

    // Attack confirmation dialog data (dice chooser lives in the dialog)
    const atkFrom = attackModal.open ? gameState.territories.find(t => t.id === attackModal.fromId) : null
    const atkTo = attackModal.open ? gameState.territories.find(t => t.id === attackModal.toId) : null
    const atkMaxDice = atkFrom ? Math.min(3, atkFrom.armies - 1) : 0

    // Attackable enemies of the selection: red rings while aiming
    const attackableIds = gameState.phase === 'attack' && selectedTerritory && currentPlayer
      ? (gameState.territories.find(t => t.id === selectedTerritory)?.neighbors.filter(nId => {
          const n = gameState.territories.find(t => t.id === nId)
          return n && n.ownerId !== currentPlayer.id
        }) ?? [])
      : []

    // Chained-fortify target set: outline while picking a destination
    const fortifyReachableIds = gameState.phase === 'fortify' && selectedTerritory && !gameState.hasFortified && currentPlayer
      ? computeFortifyReachable(gameState, currentPlayer.id, selectedTerritory)
      : []

    return (
      <div className="app">
        <PlayerInfo
          player={activePlayer}
          gameState={gameState}
          isYourTurn={!!isYourTurn}
          turnExpiresAt={gameState.turnExpiresAt || null}
          yourPlayerId={currentPlayer?.id}
        />

        {youAreEliminated && (
          <div className="eliminated-banner">💀 You were eliminated — spectating</div>
        )}

        <div className="map-wrap">
          <MapRenderer
            mapDef={CLASSIC_RISK_MAP}
            territories={gameState.territories}
            players={gameState.players}
            currentPlayerId={gameState.currentPlayerId}
            selectedTerritory={selectedTerritory}
            onTerritoryClick={handleMapTerritoryClick}
            phase={gameState.phase}
            yourPlayerId={currentPlayer?.id}
            showLinks={showLinks}
            reachableIds={fortifyReachableIds}
            attackableIds={attackableIds}
          />
          <button
            className={`links-toggle ${showLinks ? '' : 'off'}`}
            onClick={toggleLinks}
            title={showLinks ? 'Hide connection lines' : 'Show connection lines'}
            aria-label={showLinks ? 'Hide connection lines' : 'Show connection lines'}
          >
            🔗
          </button>
        </div>

        {lastBattle && (
          <div className={`battle-banner ${lastBattle.conquered ? 'conquered' : 'repelled'}`}>
            <span className="battle-dice">
              ⚔️ [{lastBattle.attackerDice.join(',')}] vs [{lastBattle.defenderDice.join(',')}]
            </span>
            <span className="battle-losses">
              −{lastBattle.attackerLosses} / −{lastBattle.defenderLosses}
            </span>
            <span className="battle-result">{lastBattle.conquered ? 'CONQUERED' : 'repelled'}</span>
          </div>
        )}

        {isYourTurn && !youAreEliminated && (
        <div className="actions">
        {/* Placement: slider + Place button */}
        {gameState.phase === 'placement' && currentPlayer && (
          <>
            <span className="armies-remaining">
              {currentPlayer.armiesToPlace} to place
            </span>
            {selectedTerritory && (
              <div className="placement-slider-row">
                <input
                  type="range"
                  min={1}
                  max={currentPlayer.armiesToPlace}
                  value={placementArmies}
                  onChange={(e) => setPlacementArmies(parseInt(e.target.value))}
                  className="placement-slider"
                />
                <button
                  className="place-btn"
                  onClick={handlePlacementConfirm}
                  disabled={placementArmies < 1}
                >
                  Place {placementArmies}
                </button>
              </div>
            )}
            {!selectedTerritory && <span className="placement-hint">Tap a territory to place</span>}
            <button onClick={handleAdvancePhase}>End Placement</button>
          </>
        )}
            {gameState.phase === 'attack' && (
              <>
                {occupyMove && (
                  <div className="occupy-row">
                    <span className="occupy-label">Into {occupyMove.toName}:</span>
                    <button
                      className="dice-btn"
                      onClick={() => setOccupyMove({ ...occupyMove, count: Math.max(1, occupyMove.count - 1) })}
                    >−</button>
                    <span className="occupy-count">{occupyMove.count}</span>
                    <button
                      className="dice-btn"
                      onClick={() => setOccupyMove({ ...occupyMove, count: Math.min(occupyMove.max, occupyMove.count + 1) })}
                    >+</button>
                    <button className="occupy-go" onClick={handleOccupyConfirm}>Move</button>
                    <button className="occupy-stay" onClick={handleOccupyStay}>Stay</button>
                  </div>
                )}
                <button onClick={handleAdvancePhase}>End Attack</button>
              </>
            )}
            {gameState.phase === 'fortify' && (
              <>
                {gameState.hasFortified ? (
                  <span className="fortified-hint">✓ armies moved</span>
                ) : (
                  <span className="placement-hint">Tap a territory, then a connected one — one move</span>
                )}
                <button onClick={handleEndTurn}>End Turn</button>
              </>
            )}
            {gameState.canResetTurn && (
              <button className="reset-btn" onClick={handleResetTurn}>↩️ Reset Turn</button>
            )}
            {!notificationsEnabled && (
              <button className="notify-btn" onClick={handleEnableNotifications}>
                🔔
              </button>
            )}
          </div>
        )}

        {currentPlayer && gameState.status === 'active' && (
          <div className="secondary-actions">
            <button className="resign-btn" onClick={handleResign}>🏳️ Resign</button>
          </div>
        )}

        <ArmyModal
          isOpen={fortifyModal.open}
          maxArmies={fortifyModal.maxArmies}
          fromName={gameState.territories.find(t => t.id === fortifyModal.fromId)?.name}
          toName={gameState.territories.find(t => t.id === fortifyModal.toId)?.name}
          onConfirm={handleFortifyConfirm}
          onCancel={() => setFortifyModal({ open: false, fromId: '', toId: '', maxArmies: 0 })}
        />

        <AttackModal
          isOpen={attackModal.open}
          fromName={atkFrom?.name || ''}
          fromArmies={atkFrom?.armies || 0}
          toName={atkTo?.name || ''}
          toArmies={atkTo?.armies || 0}
          maxDice={atkMaxDice}
          dice={attackDice}
          onDiceSelect={setAttackDice}
          onConfirm={handleAttackConfirm}
          onCancel={handleAttackCancel}
        />

        {toast && <div className="toast" role="status">{toast}</div>}

        <ActivityFeed
          entries={feedEntries}
          territoryNames={Object.fromEntries(gameState.territories.map(t => [t.id, t.name]))}
        />
      </div>
    )
  }

  return <div className="loading">Loading...</div>
}

export default App
