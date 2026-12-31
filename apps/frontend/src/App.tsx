import { useState, useEffect, useRef } from 'react'
import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import './App.css'
import MapRenderer, { AttackArc } from './components/MapRenderer'
import PlayerInfo from './components/PlayerInfo'
import ActivityFeed from './components/ActivityFeed'
import Lobby from './components/Lobby'
import WaitingRoom from './components/WaitingRoom'
import ArmyModal from './components/ArmyModal'
import CommandStrip, { StripMode } from './components/CommandStrip'
import InviteView from './components/InviteView'
import { GameState, ActivityEntry, AttackOutcome } from './types'
import { apiClient, authClient, LobbyGame, MeUser } from './services/api'
import AccountBar from './components/AccountBar'
import { Gate } from './components/Gate'
import { CLASSIC_RISK_MAP } from './data/maps'

interface FarcasterContext {
  user?: {
    fid: number
    username?: string
  }
}

// The slice of @farcaster/miniapp-sdk we use. Quick Auth sign-in returns a
// custody-signed SIWF message + signature; the backend verifies it against
// the fid's on-chain custody/auth addresses before issuing a session.
type MiniappSdk = {
  actions: {
    ready: () => Promise<void>
    signIn: (options: { nonce: string }) => Promise<{ message: string; signature: string }>
  }
  context: Promise<unknown>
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
  // The account identity: keyed to the Hypersnap FID, held by an httpOnly
  // session cookie (embedded handshake or the dev/test gate sign-in)
  const [me, setMe] = useState<MeUser | null>(null)
  const [view, setView] = useState<AppView>('landing')
  const [lobbyGame, setLobbyGame] = useState<LobbyGame | null>(null)
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [selectedTerritory, setSelectedTerritory] = useState<string | null>(null)
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [fortifyModal, setFortifyModal] = useState<{ open: boolean; fromId: string; toId: string; maxArmies: number }>({
    open: false, fromId: '', toId: '', maxArmies: 0
  })
  // Attack staging without a modal: the enemy tapped while a source is
  // selected. The command strip shows the staged attack; its ATTACK button
  // is the only thing that fires it.
  const [attackTarget, setAttackTarget] = useState<string | null>(null)
  const [feedEntries, setFeedEntries] = useState<ActivityEntry[]>([])
  const [placementArmies, setPlacementArmies] = useState(1)
  const [attackDice, setAttackDice] = useState<number | null>(null) // null = max dice
  const [lastBattle, setLastBattle] = useState<AttackOutcome | null>(null)
  // Increments per battle so the banner remounts (enter/exit animation replays;
  // rapid attacks replace the previous banner, they never queue)
  const [battleSeq, setBattleSeq] = useState(0)
  // Transient map streak: from → to, colored by outcome. Decoration on state —
  // set after the API round-trip so the color reflects the real result.
  const [arc, setArc] = useState<AttackArc | null>(null)
  const arcSeq = useRef(0)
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

  // Identity bootstrap. Hypersnap-only:
  //  - Embedded (Hypersnap/Farcaster miniapp): Quick Auth — the client's
  //    wallet signs a SIWF message, the backend verifies the signature against
  //    the fid's on-chain custody before keying the account. A raw client-sent
  //    FID is never trusted.
  //  - Standalone web: session cookie, or the signed-out Gate (dev/test FID
  //    entry) until consumer Hypersnap clients ship. No guests, ever —
  //    nobody writes down characters to play.
  const sdkRef = useRef<MiniappSdk | null>(null)
  const [clientSignIn, setClientSignIn] = useState<null | (() => void)>(null)

  const attemptClientSignIn = async (): Promise<boolean> => {
    const sdk = sdkRef.current
    if (!sdk) return false
    try {
      const nonce = await authClient.nonce()
      const result = await sdk.actions.signIn({ nonce })
      const user = await authClient.quickAuth(result.message, result.signature)
      setMe(user)
      setClientSignIn(null)
      return true
    } catch (err) {
      // User declined the sign-in sheet (fine — Gate offers a retry), or the
      // backend rejected the signature (surface it, never stay silent).
      const detail = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      if (detail) showToast(`Sign-in failed: ${detail}`)
      return false
    }
  }

  useEffect(() => {
    const load = async () => {
      // Telegram mini app — initData sign-in. The WebApp object is injected by
      // Telegram clients (telegram-web-app.js is the polyfill); initData is
      // only non-empty inside Telegram and is HMAC-validated server-side, so
      // this branch is the verified Telegram path. Must run BEFORE the
      // Farcaster iframe check — Telegram webviews aren't iframes.
      const tgWebApp = (window as unknown as {
        Telegram?: { WebApp?: {
          initData?: string
          initDataUnsafe?: { start_param?: string }
          ready?: () => void
          expand?: () => void
          themeParams?: Record<string, string>
          colorScheme?: string
        } }
      }).Telegram?.WebApp
      if (tgWebApp?.initData) {
        try {
          tgWebApp.ready?.()
          tgWebApp.expand?.()
          const bg = tgWebApp.themeParams?.bg_color
          if (bg) {
            document.body.style.backgroundColor = bg
            document.body.style.colorScheme = tgWebApp.colorScheme === 'light' ? 'light' : 'dark'
          }
          const user = await authClient.telegram(tgWebApp.initData)
          setMe(user)
        } catch (err) {
          const detail = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
          showToast(`Telegram sign-in failed: ${detail || 'invalid identity'}`)
        }
        setIsReady(true)
        return
      }

      const inMiniapp = window.parent !== window && typeof window.parent.postMessage === 'function'

      if (inMiniapp) {
        try {
          const mod = await import('@farcaster/miniapp-sdk')
          const sdkModule = (mod as { sdk: MiniappSdk }).sdk
          if (!sdkModule) throw new Error('SDK module has no sdk export')
          sdkRef.current = sdkModule
          await sdkModule.actions.ready()
          setIsReady(true)

          let fid: number | undefined
          try {
            const ctx = (await sdkModule.context) as FarcasterContext
            fid = ctx.user?.fid
          } catch {
            // context unavailable — fall through to the cookie path
          }

          if (fid && fid > 0) {
            // Quick Auth — verified sign-in (one prompt per load; a decline
            // leaves the Gate with a retry button)
            const ok = await attemptClientSignIn()
            if (!ok) setClientSignIn(() => () => { void attemptClientSignIn() })
          } else {
            // Embedded but not signed into the client — same gate as web
            const user = await authClient.getMe().catch(() => null)
            if (user) setMe(user)
            else setClientSignIn(() => () => { void attemptClientSignIn() })
          }
        } catch (error) {
          console.error('SDK load failed:', error)
          // Fall back to web behavior — embedded shell but no SDK
          try {
            const user = await authClient.getMe()
            setMe(user)
          } catch {
            // stay signed out — the Gate shows
          }
          setIsReady(true)
        }
        return
      }

      // Standalone web — session cookie or the signed-out Gate
      console.log('Standalone mode — session auth')
      setIsReady(true)
      try {
        const user = await authClient.getMe()
        setMe(user)
      } catch {
        // Signed out: render the Gate (dev/test sign-in until HS clients ship)
      }
    }

    load()
  }, [])

  // Check URL for invite code or direct game ID on load
  useEffect(() => {
    if (!isReady || !me) return
    const params = new URLSearchParams(window.location.search)
    // Share links: /g/CODE path (primary), ?code= (legacy), ?game= (notifications)
    // Telegram deep link: startapp=<code> surfaces as initDataUnsafe.start_param —
    // same invite-preview rule: NEVER auto-join.
    const tgStartParam = (window as unknown as {
      Telegram?: { WebApp?: { initDataUnsafe?: { start_param?: string } } }
    }).Telegram?.WebApp?.initDataUnsafe?.start_param
    const pathMatch = window.location.pathname.match(/^\/g\/([A-Za-z0-9]+)/)
    const code = pathMatch?.[1] || params.get('code') || tgStartParam
    const gameId = params.get('game')
    if (!code && !gameId) return

    if (gameId && !code) {
      // Notification link: resume straight into the game if you're a player;
      // otherwise fall through to the invite preview
      apiClient.getGame(gameId).then(game => {
        if (game.players.some(p => p.userId === me.id)) {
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
  }, [isReady, me])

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

  // Find current player (by account id — the session decides who we are)
  const getCurrentPlayer = () => {
    if (!gameState || !me) return null
    return gameState.players.find(p => p.userId === me.id) || null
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

    // Attack phase — source select, then stage an enemy in the command strip
    if (gameState.phase === 'attack') {
      if (!selectedTerritory) {
        if (territory.ownerId === currentPlayer.id && territory.armies > 1) {
          setSelectedTerritory(territoryId)
        } else if (territory.ownerId === currentPlayer.id) {
          showToast('2+ armies needed to attack from here')
        }
        return
      }

      if (territoryId === selectedTerritory) {
        // Tap the source again: deselect — also drops any staged attack
        setSelectedTerritory(null)
        setAttackTarget(null)
        return
      }

      const fromTerritory = gameState.territories.find(t => t.id === selectedTerritory)
      if (!fromTerritory) return

      if (territory.ownerId === currentPlayer.id) {
        // Switch the attacker selection to this territory (fortifying is a
        // fortify-phase action — never offer it here)
        if (territory.armies > 1) {
          setSelectedTerritory(territoryId)
        } else {
          setSelectedTerritory(null)
          showToast('2+ armies needed to attack from here')
        }
        setAttackTarget(null)
      } else if (fromTerritory.neighbors.includes(territoryId)) {
        // Adjacent enemy: STAGE the attack in the command strip. Nothing
        // fires from the map tap — the strip's ATTACK button commits.
        // The attacker STAYS selected, so repeat attacks are one tap on
        // the next enemy instead of origin + destination again.
        setAttackTarget(territoryId)
      } else {
        setAttackTarget(null)
        showToast('Not adjacent — pick a connected territory')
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
      // Enemy taps are just ignored
      if (territory.ownerId !== currentPlayer.id) {
        if (territoryId === selectedTerritory) setSelectedTerritory(null)
        return
      }
      if (!selectedTerritory) {
        // SOURCE rule: 2+ armies (can't move the last army away). Any OWN
        // territory is a valid DESTINATION — 1-army frontiers are often
        // exactly where you want to fortify INTO, so they must not be
        // rejected here (that silently killed the whole early-game flow).
        if (territory.armies > 1) {
          setSelectedTerritory(territoryId)
        } else {
          showToast('2+ armies needed to move from here')
        }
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

  // Keep `id` selected only while it can still attack (mine, >1 army, attack
  // phase) — otherwise deselect. Called after every action that changes the
  // board so the attacker selection survives repeat attacks.
  const refreshSelection = (state: GameState, id: string | null) => {
    if (!id || state.status !== 'active' || state.phase !== 'attack') {
      setSelectedTerritory(null)
      return
    }
    const myId = state.players.find(p => p.userId === me?.id)?.id
    const t = state.territories.find(x => x.id === id)
    setSelectedTerritory(t && myId && t.ownerId === myId && t.armies > 1 ? id : null)
  }

  const handleAttackConfirm = async () => {
    if (!gameState || !selectedTerritory || !attackTarget) return
    const fromId = selectedTerritory
    const toId = attackTarget
    setAttackTarget(null)
    try {
      const updated = await apiClient.attack(gameState.id, fromId, toId, attackDice ?? undefined)
      setGameState(updated)
      if (updated.lastAttack) {
        setLastBattle(updated.lastAttack)
        setBattleSeq(s => s + 1)
        setArc({ fromId, toId, kind: 'attack', conquered: updated.lastAttack.conquered, seq: ++arcSeq.current })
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
      // Attacker stays selected while it can still attack — next attack
      // is one tap on an enemy, not origin + destination again
      refreshSelection(updated, fromId)
      fetchFeed(gameState.id)
    } catch (err) {
      console.error('Attack failed:', err)
      showToast(errMsg(err))
    }
    setAttackDice(null)
  }

  // ✕ in the strip: drop the staged target, keep the source selected
  const handleAttackCancel = () => {
    setAttackTarget(null)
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
      setArc({ fromId: fortifyModal.fromId, toId: fortifyModal.toId, kind: 'move', seq: ++arcSeq.current })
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
    const fromId = occupyMove.fromId
    try {
      const updated = await apiClient.occupy(gameState.id, occupyMove.fromId, occupyMove.toId, occupyMove.count)
      setGameState(updated)
      // Keep the (now thinner) attacker selected if it can still attack
      refreshSelection(updated, fromId)
      fetchFeed(gameState.id)
    } catch (err) {
      console.error('Occupation failed:', err)
      showToast(errMsg(err))
    }
    setOccupyMove(null)
  }

  const handleOccupyStay = () => {
    const fromId = occupyMove?.fromId ?? null
    setOccupyMove(null)
    if (gameState && fromId) refreshSelection(gameState, fromId)
  }

  const handleAdvancePhase = async () => {
    if (!gameState) return
    setOccupyMove(null)
    setAttackTarget(null)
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
    setAttackTarget(null)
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
      setAttackTarget(null)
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

  // Signed out — the Hypersnap gate. Embedded: primary button is the client's
  // Quick Auth sign-in (wallet-verified); the dev FID form stays for plain
  // browsers and the no-context edge case.
  if (view === 'landing' && !me) {
    return <Gate onSignedIn={setMe} onClientSignIn={clientSignIn ?? undefined} />
  }

  // Landing page (me present ⇒ session is live)
  if (view === 'landing' && me) {
    return (
      <>
        <AccountBar
          me={me}
          onNameChange={async (name: string) => {
            try {
              const updated = await authClient.setName(name)
              setMe(updated)
              return true
            } catch {
              return false
            }
          }}
          onLogout={async () => {
            await authClient.logout()
            window.location.href = '/'
          }}
        />
        <Lobby
          me={me}
          onGameJoined={handleGameJoined}
        />
      </>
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
        meId={me?.id}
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
        meId={me?.id || ''}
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

    // Command strip mode: the ONE region below the map that owns per-phase
    // interaction (placement / attack staging / occupy). Its fixed height is
    // the layout contract — only the content swaps.
    const myTurnActive = isYourTurn && !youAreEliminated && gameState.status === 'active'
    let stripMode: StripMode = { kind: 'hidden' }
    if (myTurnActive && currentPlayer) {
      if (gameState.phase === 'placement') {
        stripMode = selectedTerritory
          ? {
              kind: 'placement-source',
              toName: gameState.territories.find(t => t.id === selectedTerritory)?.name || '',
              armiesToPlace: currentPlayer.armiesToPlace,
              count: Math.min(placementArmies, Math.max(1, currentPlayer.armiesToPlace)),
              onCount: setPlacementArmies,
              onPlace: handlePlacementConfirm,
            }
          : { kind: 'placement-idle', armiesToPlace: currentPlayer.armiesToPlace }
      } else if (gameState.phase === 'attack') {
        if (occupyMove) {
          stripMode = {
            kind: 'attack-occupy',
            toName: occupyMove.toName,
            max: occupyMove.max,
            count: occupyMove.count,
            onCount: (n) => setOccupyMove({ ...occupyMove, count: n }),
            onMove: handleOccupyConfirm,
            onStay: handleOccupyStay,
          }
        } else {
          const from = selectedTerritory ? gameState.territories.find(t => t.id === selectedTerritory) : null
          const to = attackTarget ? gameState.territories.find(t => t.id === attackTarget) : null
          if (from && to) {
            stripMode = {
              kind: 'attack-staged',
              fromName: from.name,
              fromArmies: from.armies,
              toName: to.name,
              toArmies: to.armies,
              maxDice: Math.min(3, from.armies - 1),
              dice: attackDice,
              onDice: setAttackDice,
              onAttack: handleAttackConfirm,
              onCancel: handleAttackCancel,
            }
          } else if (from) {
            stripMode = { kind: 'attack-source', fromName: from.name, fromArmies: from.armies }
          } else {
            stripMode = { kind: 'attack-idle' }
          }
        }
      } else if (gameState.phase === 'fortify') {
        if (gameState.hasFortified) {
          stripMode = { kind: 'fortify', done: true }
        } else if (selectedTerritory) {
          const from = gameState.territories.find(t => t.id === selectedTerritory)
          stripMode = from
            ? { kind: 'fortify-source', fromName: from.name, fromArmies: from.armies }
            : { kind: 'fortify', done: false }
        } else {
          stripMode = { kind: 'fortify', done: false }
        }
      }
    }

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
            arc={arc}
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

        {/* Fixed-height slot for the battle banner: it auto-hides after 5s,
            and without reserved space that disappearance used to shift the
            action bar up mid-interaction (mis-taps landing on End Attack) */}
        {(isYourTurn || lastBattle) && gameState.status === 'active' && (
          <div className="battle-slot">
            <MotionConfig reducedMotion="user">
              <AnimatePresence>
                {lastBattle && (
                  <motion.div
                    key={battleSeq}
                    className={`battle-banner ${lastBattle.conquered ? 'conquered' : 'repelled'}`}
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.18 }}
                  >
                    <span className="battle-dice">
                      {lastBattle.attackerDice.map((d, i) => (
                        <span className="die atk" key={`a${i}`} style={{ animationDelay: `${i * 60}ms` }}>{d}</span>
                      ))}
                      <span className="die-vs">vs</span>
                      {lastBattle.defenderDice.map((d, i) => (
                        <span className="die def" key={`d${i}`} style={{ animationDelay: `${(lastBattle.attackerDice.length + i) * 60}ms` }}>{d}</span>
                      ))}
                    </span>
                    <span className="battle-losses">
                      −{lastBattle.attackerLosses} / −{lastBattle.defenderLosses}
                    </span>
                    <span className="battle-result">{lastBattle.conquered ? 'CONQUERED' : 'repelled'}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </MotionConfig>
          </div>
        )}

        {myTurnActive && <CommandStrip mode={stripMode} />}

        {isYourTurn && !youAreEliminated && (
        <div className="actions">
          {gameState.phase === 'placement' && (
            <button onClick={handleAdvancePhase}>End Placement</button>
          )}
          {gameState.phase === 'attack' && (
            <button onClick={handleAdvancePhase}>End Attack</button>
          )}
          {gameState.phase === 'fortify' && (
            <button onClick={handleEndTurn}>End Turn</button>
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
