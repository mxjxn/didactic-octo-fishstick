import { GameState, Player, Territory } from '@farcaster-risk/game-logic'
import { prisma } from '@farcaster-risk/database'
import {
  initializeGame,
  executeAttack,
  executeEndTurn,
  executePlaceArmies,
  executeFortify,
  redistributeTerritories,
  executeBotTurn,
  isBotFid,
  generateBotFid,
  generateBotUsername,
  executeAdvancePhase,
  executeResign,
  executeOccupy,
  AttackOutcome,
} from '@farcaster-risk/game-logic'
import { getMap, mapHas } from '@farcaster-risk/maps'
import { nextNumId } from './accounts'
import { getUserData, sendNotification } from './hypersnap'
import { sendTelegramMessage, telegramInviteLink } from './telegram'

const DEFAULT_TURN_HOURS = 24
const MAX_TURN_HOURS = 48
const ABANDON_SKIP_LIMIT = 3 // consecutive expired turns before the seat goes to a bot

const COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00']

// Neighbor lookup per map (custom maps supported; adjacency comes from the map package)
function neighborsFor(mapId?: string): Record<string, string[]> {
  const map = getMap(mapId)
  const out: Record<string, string[]> = {}
  for (const t of map.territories) out[t.id] = t.neighbors
  return out
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return code
}

// --- DB ↔ GameState mappers ---

type DbGame = {
  id: string
  status: string
  currentPlayerId: string | null
  phase: string
  winner: string | null
  inviteCode: string | null
  turnExpiresAt: Date | null
  turnTimerHours: number
  mapId: string
  turnNumber?: number
  turnStartState?: string | null
  players: { id: string; userId: string; color: string; armiesToPlace: number; isActive: boolean; skippedTurns: number; convertedToBot: boolean; user: { farcasterFid: number | null; numId: number | null; username: string } }[]
  territories: { id: string; name: string; continent: string; ownerId: string; armies: number }[]
}

function dbToGameState(game: DbGame): GameState {
  const neighbors = neighborsFor(game.mapId)
  return {
    id: game.id,
    status: game.status as GameState['status'],
    currentPlayerId: game.currentPlayerId || '',
    phase: game.phase as GameState['phase'],
    hasFortified: (game as { hasFortified?: boolean }).hasFortified === true,
    winner: game.winner || undefined,
    mapId: game.mapId || 'classic',
    players: game.players.map(p => ({
      id: p.id,
      userId: p.userId,
      // game-logic identifies players numerically — numId is the account's
      // stable key (never a real farcaster fid, which is nullable now)
      farcasterFid: p.user.numId ?? 0,
      username: p.user.username,
      color: p.color,
      armiesToPlace: p.armiesToPlace,
      isActive: p.isActive,
      isBot: p.convertedToBot === true || (p.user.farcasterFid ?? 0) < 0,
    })),
    territories: game.territories.map(t => ({
      id: t.name,          // game-logic uses name as id
      name: t.name,
      ownerId: t.ownerId,
      armies: t.armies,
      neighbors: neighbors[t.name] || [],
      continent: t.continent,
    })),
  }
}

export type ServerGame = GameState & { inviteCode?: string; turnExpiresAt?: string | null; turnTimerHours?: number; creatorUserId?: string; turnNumber?: number; canResetTurn?: boolean; lastAttack?: AttackOutcome }

export type ActivityEntry = {
  id: string
  playerId: string
  username: string
  moveType: string
  fromTerritory?: string
  toTerritory?: string
  armies?: number
  detail?: string
  createdAt: string
}

function gameStateToServerGame(gs: GameState, game: DbGame, creatorUserId?: string): ServerGame {
  return {
    ...gs,
    inviteCode: game.inviteCode || undefined,
    turnExpiresAt: game.turnExpiresAt?.toISOString() || null,
    turnTimerHours: game.turnTimerHours,
    turnNumber: game.turnNumber ?? 0,
    canResetTurn: game.status === 'active' && !!game.turnStartState,
    creatorUserId: creatorUserId ?? game.players[0]?.userId,
  }
}

function setTurnExpiry(game: DbGame): Date {
  const hours = game.turnTimerHours || DEFAULT_TURN_HOURS
  return new Date(Date.now() + hours * 60 * 60 * 1000)
}

export class GameService {
  private timerInterval: NodeJS.Timeout | null = null

  constructor() {
    // Hypersnap integration is stateless (public node reads + the miniapp
    // frame pipeline) — no client to construct. All network calls live in
    // services/hypersnap.ts; notifications are inert until
    // HYPERSNAP_APP_ID/SEND_SECRET are set (see public/register.html).
    this.startTurnTimer()
  }

  // Hypersnap profile lookup (free public node read). Falls back to a neutral
  // placeholder if the node is unreachable — the game never hard-depends on it.
  async getUserData(farcasterFid: number) {
    return getUserData(farcasterFid)
  }

  async findGameByUser(userId: string) {
    const activePlayers = await prisma.player.findMany({
      where: { userId, isActive: true },
      include: { game: true },
      orderBy: { game: { createdAt: 'desc' } },
    })
    if (activePlayers.length === 0) return null
    for (const p of activePlayers) {
      if (p.game.status === 'waiting' || p.game.status === 'active') return p.game
    }
    return null
  }

  async loadGameState(gameId: string): Promise<{ game: DbGame; state: GameState }> {
    const game = await prisma.game.findUnique({
      where: { id: gameId },
      include: {
        players: { include: { user: true }, where: { isActive: true } },
        territories: true,
      },
    })
    if (!game) throw new Error('Game not found')
    return { game: game as unknown as DbGame, state: dbToGameState(game as unknown as DbGame) }
  }

  async saveGameState(gameId: string, state: GameState, turnExpiresAt?: Date | null) {
    // Upsert territories
    for (const t of state.territories) {
      await prisma.territory.upsert({
        where: { gameId_name: { gameId, name: t.id } },
        update: { ownerId: t.ownerId, armies: t.armies },
        create: { gameId, name: t.id, continent: t.continent, ownerId: t.ownerId, armies: t.armies },
      })
    }

    // Update players' armiesToPlace and active flag
    for (const p of state.players) {
      await prisma.player.update({
        where: { id: p.id },
        data: { armiesToPlace: p.armiesToPlace, isActive: p.isActive !== false },
      })
    }

    // Update game-level fields
    await prisma.game.update({
      where: { id: gameId },
      data: {
        status: state.status,
        currentPlayerId: state.currentPlayerId,
        phase: state.phase,
        hasFortified: state.hasFortified === true,
        winner: state.winner || null,
        turnExpiresAt: turnExpiresAt ?? undefined,
      },
    })
  }

  // Store the turn-start snapshot (server-side "reset turn" / undo support)
  private async snapshotTurn(gameId: string, state: GameState, turnNumber: number) {
    await prisma.game.update({
      where: { id: gameId },
      data: {
        turnNumber,
        turnStartState: JSON.stringify(state),
      },
    })
  }

  // --- Public API ---

  async createGame(userId: string, turnTimerHours?: number, mapId?: string, telegramChatId?: bigint | null): Promise<ServerGame> {
    const timerHours = Math.min(Math.max(turnTimerHours || DEFAULT_TURN_HOURS, 1), MAX_TURN_HOURS)
    const resolvedMapId = mapId && mapHas(mapId) ? mapId : 'classic'

    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) throw new Error('Account not found — reload the app')

    // Check for existing waiting game THEY created (idempotent re-entry).
    // Games they merely joined do NOT count — fall through to the host cap + fresh create.
    const existing = await this.findGameByUser(userId)
    if (existing && existing.status === 'waiting') {
      const full = await prisma.game.findUnique({
        where: { id: existing.id },
        include: { players: { orderBy: { createdAt: 'asc' }, include: { user: true } } },
      })
      if (full && full.players[0]?.userId === userId) {
        const { game, state } = await this.loadGameState(existing.id)
        return gameStateToServerGame(state, game, userId)
      }
    }

    // Multiple simultaneous games are allowed — but only one as CREATOR.
    // Creator = first player (createdAt order). Waiting games already returned above,
    // so reaching here means they host an active game.
    const hosting = await prisma.game.findMany({
      where: { status: { not: 'finished' } },
      include: { players: { orderBy: { createdAt: 'asc' }, where: { isActive: true } } },
    })
    const mineCreated = hosting.find(g => g.players[0]?.userId === userId)
    if (mineCreated) {
      throw new Error(`You can only host one game at a time — ${mineCreated.inviteCode} is still running. Join other games with an invite code.`)
    }

    let inviteCode = generateInviteCode()
    while (await prisma.game.findUnique({ where: { inviteCode } })) {
      inviteCode = generateInviteCode()
    }

    const game = await prisma.game.create({
      data: {
        status: 'waiting',
        phase: 'placement',
        inviteCode,
        turnTimerHours: timerHours,
        mapId: resolvedMapId,
        telegramChatId: telegramChatId ?? null,
        players: {
          create: {
            userId: user.id,
            color: COLORS[0],
          },
        },
      },
      include: { players: { include: { user: true } }, territories: true },
    })

    const state = dbToGameState(game as unknown as DbGame)
    return gameStateToServerGame(state, game as unknown as DbGame, userId)
  }

  async joinGame(userId: string, gameIdOrCode: string): Promise<ServerGame> {
    // Resolve gameId from invite code if needed
    let gameId = gameIdOrCode
    if (!gameId.startsWith('game-') && !gameId.startsWith('c')) {
      const resolved = await prisma.game.findUnique({ where: { inviteCode: gameIdOrCode } })
      if (resolved) gameId = resolved.id
    }

    const { game, state } = await this.loadGameState(gameId)
    if (state.status !== 'waiting') throw new Error('Game is already in progress')
    if (state.players.length >= 4) throw new Error('Game is full')
    if (state.players.some(p => p.userId === userId)) {
      return gameStateToServerGame(state, game)
    }

    // Multiple simultaneous games per player are allowed (host cap lives in createGame)
    const user = await prisma.user.findUnique({ where: { id: userId } })
    if (!user) throw new Error('Account not found — reload the app')

    const usedColors = state.players.map(p => p.color)
    const color = COLORS.find(c => !usedColors.includes(c)) || '#ffffff'

    await prisma.player.create({
      data: { gameId, userId: user.id, color },
    })

    const { state: updated, game: updatedGame } = await this.loadGameState(gameId)
    return gameStateToServerGame(updated, updatedGame)
  }

  async addBot(gameId: string, creatorUserId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    if (state.status !== 'waiting') throw new Error('Game is already in progress')
    if (state.players.length >= 4) throw new Error('Game is full')

    // Verify creator
    const creatorPlayer = game.players.find(p => p.userId === creatorUserId)
    if (!creatorPlayer) throw new Error('Only the creator can add bots')

    // Count existing bots to generate unique FID + name
    const botCount = state.players.filter(p => p.isBot).length
    const botFid = generateBotFid(botCount)
    const botUsername = generateBotUsername(botCount)

    // Create user record for bot (negative fid marks it a bot; numId keys it in game-logic)
    const user = await prisma.user.upsert({
      where: { farcasterFid: botFid },
      update: { username: botUsername, displayName: botUsername },
      create: { farcasterFid: botFid, username: botUsername, displayName: botUsername, numId: await nextNumId() },
    })

    const usedColors = state.players.map(p => p.color)
    const color = COLORS.find(c => !usedColors.includes(c)) || '#ffffff'

    await prisma.player.create({
      data: { gameId, userId: user.id, color },
    })

    const { state: updated, game: updatedGame } = await this.loadGameState(gameId)
    return gameStateToServerGame(updated, updatedGame)
  }

  async runBotTurn(gameId: string): Promise<ServerGame | null> {
    const { game, state } = await this.loadGameState(gameId)
    if (state.status !== 'active') return null

    const currentPlayer = state.players.find(p => p.id === state.currentPlayerId)
    if (!currentPlayer || !currentPlayer.isBot) return null

    // Save before state for feed logging
    const beforeState = JSON.parse(JSON.stringify(state)) as GameState

    // Execute the full bot turn
    const updated = executeBotTurn(state, currentPlayer.farcasterFid)
    const expiresAt = setTurnExpiry(game)
    await this.saveGameState(gameId, updated, expiresAt)
    await this.snapshotTurn(gameId, updated, (game.turnNumber || 0) + 1)

    // Log bot actions to activity feed
    await this.logBotMoves(gameId, currentPlayer.farcasterFid, currentPlayer.username, beforeState, updated)
    await this.logMove(gameId, currentPlayer.id, currentPlayer.username, 'end_turn')

    // If next player is also a bot, chain their turn immediately (converted bots included)
    const nextPlayer = updated.players.find(p => p.id === updated.currentPlayerId)
    if (nextPlayer?.isBot && updated.status === 'active') {
      setTimeout(() => this.runBotTurn(gameId).catch(err =>
        console.error(`[bot] Chained bot turn failed for ${gameId}:`, err)), 500)
    }

    const { state: fresh, game: freshGame } = await this.loadGameState(gameId)
    return gameStateToServerGame(fresh, freshGame)
  }

  // Check if current turn belongs to a bot and auto-advance
  async tryAdvanceBotTurn(gameId: string): Promise<boolean> {
    const { state } = await this.loadGameState(gameId)
    if (state.status !== 'active') return false

    const currentPlayer = state.players.find(p => p.id === state.currentPlayerId)
    if (!currentPlayer || !currentPlayer.isBot) return false

    await this.runBotTurn(gameId)
    return true
  }

  async startGame(gameId: string, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)

    // Verify creator (first player)
    const creatorPlayer = game.players.find(p => p.userId === userId)
    if (!creatorPlayer) throw new Error('Game not found')
    if (state.status !== 'waiting') throw new Error('Game is already in progress')
    if (state.players.length < 2) throw new Error('Need at least 2 players to start')

    // Initialize territory distribution via pure game logic
    const activeState = redistributeTerritories(state)
    activeState.status = 'active'
    const initialExpiry = setTurnExpiry(game)

    await this.saveGameState(gameId, activeState, initialExpiry)
    await this.snapshotTurn(gameId, activeState, 1)

    // Reload to get fresh turnExpiresAt from DB
    const { game: fresh, state: freshState } = await this.loadGameState(gameId)
    const result = gameStateToServerGame(freshState, fresh, userId)

    // If first player is a bot, auto-advance
    if (freshState.currentPlayerId) {
      const firstPlayer = freshState.players.find(p => p.id === freshState.currentPlayerId)
      if (firstPlayer?.isBot) {
        setTimeout(() => this.runBotTurn(gameId).catch(err =>
          console.error(`[bot] Startup bot turn failed for ${gameId}:`, err)), 1000)
      }
    }

    return result
  }

  // Quick-start a solo game: create (or reuse the waiting game they host),
  // fill with bots, and start — one tap, short timer.
  async quickStartBotGame(userId: string, botCount = 2, turnTimerHours = 1): Promise<ServerGame> {
    const bots = Math.max(1, Math.min(botCount || 2, 3))
    const hours = Math.min(Math.max(turnTimerHours || 1, 1), MAX_TURN_HOURS)
    // createGame re-enters a waiting game they host (idempotent) or throws
    // the host-cap error if they host an active game — both surfacing to the UI.
    let game = await this.createGame(userId, hours)
    let botsPresent = game.players.filter(p => p.isBot).length
    while (botsPresent < bots) {
      game = await this.addBot(game.id, userId)
      const next = game.players.filter(p => p.isBot).length
      if (next === botsPresent) break // addBot made no progress (full lobby?) — don't loop
      botsPresent = next
    }
    return this.startGame(game.id, userId)
  }

  // Player took a real action — clear their consecutive-miss counter
  private async clearSkips(gameId: string, userId: string): Promise<void> {
    try {
      await prisma.player.updateMany({
        where: { gameId, userId },
        data: { skippedTurns: 0 },
      })
    } catch (err) {
      console.error(`[skips] Failed to clear skips for user=${userId} in game ${gameId}:`, err)
    }
  }

  async listOpenGames(): Promise<ServerGame[]> {
    const games = await prisma.game.findMany({
      where: { status: 'waiting' },
      include: {
        players: { include: { user: true }, where: { isActive: true } },
        territories: true,
      },
    })
    return games.map(g => gameStateToServerGame(dbToGameState(g as unknown as DbGame), g as unknown as DbGame))
  }

  async getGame(gameId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    return gameStateToServerGame(state, game)
  }

  // Public lookup by invite code — powers share links (/g/CODE) without joining
  async getGameByCode(inviteCode: string): Promise<ServerGame> {
    const resolved = await prisma.game.findUnique({
      where: { inviteCode: inviteCode.toUpperCase() },
    })
    if (!resolved) throw new Error('Game not found')
    return this.getGame(resolved.id)
  }

  async getMyGames(userId: string): Promise<ServerGame[]> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    })
    if (!user) return []

    const players = await prisma.player.findMany({
      where: { userId: user.id, isActive: true },
      include: { game: { include: { territories: true, players: { include: { user: true } } } } },
    })

    const games = players
      .map(p => p.game)
      .filter(g => g.status !== 'finished')

    return games.map(g => gameStateToServerGame(dbToGameState(g as unknown as DbGame), g as unknown as DbGame))
  }

  // Resolve the caller's numeric game-logic key (numId) for an in-game action.
  // 0 matches no player — game-logic then throws its own "not your turn"-style error.
  private playerKeyFor(game: DbGame, userId: string): number {
    return game.players.find(p => p.userId === userId)?.user.numId ?? 0
  }

  async attack(gameId: string, fromTerritoryId: string, toTerritoryId: string, userId: string, attackerDiceCount?: number): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    const playerId = this.playerKeyFor(game, userId)
    const outcome: AttackOutcome = { attackerDice: [], defenderDice: [], attackerLosses: 0, defenderLosses: 0, conquered: false, attackerDiceCount: 0, defenderDiceCount: 0 }
    const updated = executeAttack(state, fromTerritoryId, toTerritoryId, playerId, { attackerDiceCount, outcome })
    await this.saveGameState(gameId, updated)
    await this.clearSkips(gameId, userId)
    return { ...gameStateToServerGame(updated, game), lastAttack: outcome }
  }

  // Post-conquest occupation: move extra armies from the attacker into the just-conquered territory
  async occupy(gameId: string, fromTerritoryId: string, toTerritoryId: string, armies: number, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    const playerId = this.playerKeyFor(game, userId)
    const updated = executeOccupy(state, fromTerritoryId, toTerritoryId, armies, playerId)
    await this.saveGameState(gameId, updated)
    await this.clearSkips(gameId, userId)
    const mover = updated.players.find(p => p.farcasterFid === playerId)
    if (mover) {
      await this.logMove(gameId, mover.id, mover.username, 'occupy', {
        fromTerritory: fromTerritoryId,
        toTerritory: toTerritoryId,
        armies,
        detail: 'occupied',
      })
    }
    return gameStateToServerGame(updated, game)
  }

  async resignGame(gameId: string, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    const playerId = this.playerKeyFor(game, userId)
    const updated = executeResign(state, playerId)
    await this.saveGameState(gameId, updated)
    return gameStateToServerGame(updated, game)
  }

  async fortify(gameId: string, fromTerritoryId: string, toTerritoryId: string, armies: number, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    const playerId = this.playerKeyFor(game, userId)
    const updated = executeFortify(state, fromTerritoryId, toTerritoryId, armies, playerId)
    await this.saveGameState(gameId, updated)
    await this.clearSkips(gameId, userId)
    return gameStateToServerGame(updated, game)
  }

  async placeArmies(gameId: string, territoryId: string, armies: number, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    const playerId = this.playerKeyFor(game, userId)
    const updated = executePlaceArmies(state, territoryId, armies, playerId)
    await this.saveGameState(gameId, updated)
    await this.clearSkips(gameId, userId)
    return gameStateToServerGame(updated, game)
  }

  async advancePhase(gameId: string, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    const playerId = this.playerKeyFor(game, userId)
    const updated = executeAdvancePhase(state, playerId)
    await this.saveGameState(gameId, updated, game.turnExpiresAt || null)
    await this.clearSkips(gameId, userId)
    return gameStateToServerGame(updated, game)
  }

  async endTurn(gameId: string, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    const playerId = this.playerKeyFor(game, userId)
    const updated = executeEndTurn(state, playerId)
    const expiresAt = setTurnExpiry(game)
    await this.saveGameState(gameId, updated, expiresAt)
    await this.snapshotTurn(gameId, updated, (game.turnNumber || 0) + 1)
    await this.clearSkips(gameId, userId)

    // Notify next player it's their turn (only accounts with a linked fid;
    // guests get no push channel — they see it on their next visit)
    const nextPlayer = updated.players.find(p => p.id === updated.currentPlayerId)
    if (nextPlayer && updated.status === 'active') {
      // Group feed — thin handoff ping into the chat the game came from
      this.sendGroupHandoff(gameId, updated).catch(err =>
        console.error(`[tgfeed] Handoff feed failed for game ${gameId}:`, err)
      )
      // Auto-advance bot turns immediately (real or converted bots)
      if (nextPlayer.isBot) {
        setTimeout(() => this.runBotTurn(gameId).catch(err =>
          console.error(`[bot] Chained bot turn failed for ${gameId}:`, err)), 500) // Small delay for UX
      } else if (nextPlayer.userId) {
        const nextUser = await prisma.user.findUnique({ where: { id: nextPlayer.userId } })
        if (nextUser?.farcasterFid) {
          this.sendTurnNotification(nextUser.farcasterFid).catch(err =>
            console.error(`[notify] Failed to send notification for game ${gameId}:`, err)
          )
        }
      }
    }

    return gameStateToServerGame(updated, game)
  }

  // Restore the turn-start snapshot (undo everything done so far this turn)
  async resetTurn(gameId: string, userId: string): Promise<ServerGame> {
    const { game, state } = await this.loadGameState(gameId)
    if (state.status !== 'active') throw new Error('Game is not active')

    const player = state.players.find(p => p.userId === userId)
    if (!player || player.id !== state.currentPlayerId) throw new Error('Not your turn')
    if (!game.turnStartState) throw new Error('No turn snapshot available for this game')

    const snap = JSON.parse(game.turnStartState) as GameState
    if (snap.currentPlayerId !== state.currentPlayerId) throw new Error('Snapshot does not belong to the current player')

    await this.saveGameState(gameId, snap)
    await this.clearSkips(gameId, userId)
    const { state: fresh, game: freshGame } = await this.loadGameState(gameId)
    return gameStateToServerGame(fresh, freshGame)
  }

  // --- Notifications ---

  private getNextPlayerFid(state: GameState): number | null {
    const nextPlayer = state.players.find(p => p.id === state.currentPlayerId)
    return nextPlayer?.farcasterFid ?? null
  }

  private async sendTurnNotification(targetFid: number): Promise<void> {
    // Through the Hypersnap miniapp frame pipeline (x-api-key auth, app_id
    // from app.create). Inert + logged until HYPERSNAP_APP_ID/SEND_SECRET are
    // set in .env — then push goes to every user who added the app.
    await sendNotification(
      targetFid,
      '⚔️ Your turn!',
      "It's your turn in NetSiege. Don't let your timer run out!",
    )
  }

  // Thin Telegram group feed (Phase 3): one handoff ping per turn into the
  // chat the game was created from — @mention the next player, never per-move
  // spam (decided 2026-12-28). Inert for games with no telegramChatId, and
  // sendTelegramMessage itself is inert without TELEGRAM_BOT_TOKEN.
  private async sendGroupHandoff(gameId: string, state: GameState): Promise<void> {
    const game = await prisma.game.findUnique({
      where: { id: gameId },
      select: { telegramChatId: true, inviteCode: true, turnNumber: true, winner: true },
    })
    if (!game?.telegramChatId || !game.inviteCode) return
    const link =
      telegramInviteLink(game.inviteCode) ??
      `${process.env.MINIAPP_URL || 'https://netsiege.mxjxn.com'}/g/${game.inviteCode}`
    if (state.status === 'finished') {
      await sendTelegramMessage(game.telegramChatId, `🏆 NetSiege ${game.inviteCode} finished${game.winner ? ` — winner: ${game.winner}` : ''}. ${link}`)
      return
    }
    const next = state.players.find(p => p.id === state.currentPlayerId)
    if (!next) return
    const name = next.username ? `@${next.username.replace(/^@/, '')}` : 'Next player'
    await sendTelegramMessage(
      game.telegramChatId,
      `⚔️ NetSiege ${game.inviteCode} — ${name}, it's your turn (turn ${(game.turnNumber || 0) + 1}). ${link}`,
    )
  }

  // --- Activity Feed ---

  async logMove(gameId: string, playerId: string, username: string, moveType: string, opts?: {
    fromTerritory?: string
    toTerritory?: string
    armies?: number
    detail?: string
    attackerDice?: number[]
    defenderDice?: number[]
  }) {
    await prisma.move.create({
      data: {
        gameId,
        playerId,
        username,
        moveType,
        fromTerritory: opts?.fromTerritory || null,
        toTerritory: opts?.toTerritory || null,
        armies: opts?.armies ?? null,
        detail: opts?.detail || null,
      },
    })
  }

  async logBotMoves(gameId: string, botFid: number, username: string, beforeState: GameState, afterState: GameState) {
    // Detect what the bot did by comparing before/after states
    // Placement: territories that gained armies
    for (const after of afterState.territories) {
      const before = beforeState.territories.find(t => t.id === after.id)
      if (!before) continue
      if (after.armies > before.armies && after.ownerId === beforeState.players.find(p => p.farcasterFid === botFid)?.id) {
        const gained = after.armies - before.armies
        if (gained > 0) {
          await this.logMove(gameId, beforeState.players.find(p => p.farcasterFid === botFid)!.id, username, 'place', {
            toTerritory: after.id,
            armies: gained,
          })
        }
      }
    }

    // Attacks: territories that changed ownership (not from placement)
    for (const after of afterState.territories) {
      const before = beforeState.territories.find(t => t.id === after.id)
      if (!before) continue
      if (after.ownerId !== before.ownerId) {
        const newOwner = afterState.players.find(p => p.id === after.ownerId)
        await this.logMove(gameId, beforeState.players.find(p => p.farcasterFid === botFid)!.id, username, 'attack', {
          toTerritory: after.id,
          detail: newOwner ? `conquered by ${newOwner.username}` : 'conquered',
        })
      }
    }
  }

  async getFeed(gameId: string, limit = 50): Promise<ActivityEntry[]> {
    const moves = await prisma.move.findMany({
      where: { gameId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })
    return moves.map(m => ({
      id: m.id,
      playerId: m.playerId,
      username: m.username,
      moveType: m.moveType,
      fromTerritory: m.fromTerritory || undefined,
      toTerritory: m.toTerritory || undefined,
      armies: m.armies ?? undefined,
      detail: m.detail || undefined,
      createdAt: m.createdAt.toISOString(),
    }))
  }

  // --- Turn timer ---

  private startTurnTimer() {
    // Check every 30 seconds for expired turns
    this.timerInterval = setInterval(() => this.autoSkipExpiredTurns(), 30_000)
    // Don't prevent process exit
    if (this.timerInterval.unref) this.timerInterval.unref()
    // Recover bot-turn chains lost to a restart: any active game sitting on a bot's
    // turn gets advanced (runBotTurn no-ops if the turn already moved on).
    void this.recoverStuckBotTurns()
  }

  private async recoverStuckBotTurns() {
    try {
      const active = await prisma.game.findMany({
        where: { status: 'active' },
        select: { id: true, currentPlayerId: true, players: { include: { user: true }, where: { isActive: true } } },
      })
      for (const g of active) {
        const cur = g.players.find(p => p.id === g.currentPlayerId)
        const isBot = cur && (cur.convertedToBot || isBotFid(cur.user.farcasterFid ?? 0))
        if (isBot) {
          try {
            await this.runBotTurn(g.id)
            console.log(`[recover] Advanced bot turn in game ${g.id} after restart`)
          } catch (err) {
            console.error(`[recover] Failed to advance bot in game ${g.id}:`, err)
          }
        }
      }
    } catch (err) {
      console.error('[recover] Failed to scan for stuck bot turns:', err)
    }
  }

  stopTurnTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval)
      this.timerInterval = null
    }
  }

  private async autoSkipExpiredTurns() {
    try {
      const now = new Date()
      const expired = await prisma.game.findMany({
        where: {
          status: 'active',
          turnExpiresAt: { not: null, lte: now },
        },
      })

      for (const game of expired) {
        try {
          const { state } = await this.loadGameState(game.id)
          if (!state.currentPlayerId) continue

          const currentPlayer = state.players.find(p => p.id === state.currentPlayerId)
          if (!currentPlayer) continue
          const currentKey = currentPlayer.farcasterFid // numId — the numeric player key

          // Bots (real or converted) shouldn't expire — just advance them
          if (currentPlayer.isBot) {
            await this.runBotTurn(game.id)
            console.log(`[timer] Auto-advanced bot key=${currentKey} in game ${game.id}`)
            continue
          }

          // Track consecutive missed turns; after N, hand the seat to a bot general
          const dbPlayer = await prisma.player.findFirst({
            where: { gameId: game.id, user: { numId: currentKey } },
          })
          if (dbPlayer) {
            const skips = dbPlayer.skippedTurns + 1
            if (skips >= ABANDON_SKIP_LIMIT) {
              await prisma.player.update({
                where: { id: dbPlayer.id },
                data: { skippedTurns: skips, convertedToBot: true },
              })
              await this.logMove(game.id, dbPlayer.id, currentPlayer.username, 'bot_converted', {
                detail: `missed ${skips} turns — a bot general is taking over`,
              })
              console.log(`[timer] key=${currentKey} missed ${skips} turns in game ${game.id} — converting to bot`)
              await this.runBotTurn(game.id)
              continue
            }
            await prisma.player.update({
              where: { id: dbPlayer.id },
              data: { skippedTurns: skips },
            })
            console.log(`[timer] Auto-skipped turn for key=${currentKey} in game ${game.id} (miss ${skips}/${ABANDON_SKIP_LIMIT})`)
          }

          // Auto-skip: end the turn for the expired player
          const updated = executeEndTurn(state, currentKey)
          const expiresAt = new Date(Date.now() + (game.turnTimerHours || DEFAULT_TURN_HOURS) * 60 * 60 * 1000)
          await this.saveGameState(game.id, updated, expiresAt)
          await this.snapshotTurn(game.id, updated, (game.turnNumber || 0) + 1)

          // Notify next player (bots auto-advance instead; guests have no push channel)
          const nextPlayer = updated.players.find(p => p.id === updated.currentPlayerId)
          if (nextPlayer && updated.status === 'active') {
            // Group feed — thin handoff ping into the chat the game came from
            this.sendGroupHandoff(game.id, updated).catch(err =>
              console.error(`[tgfeed] Handoff feed failed after auto-skip in game ${game.id}:`, err)
            )
            if (nextPlayer.isBot) {
              setTimeout(() => this.runBotTurn(game.id).catch(err =>
                console.error(`[bot] Post-skip bot turn failed for ${game.id}:`, err)), 500)
            } else if (nextPlayer.userId) {
              const nextUser = await prisma.user.findUnique({ where: { id: nextPlayer.userId } })
              if (nextUser?.farcasterFid) {
                this.sendTurnNotification(nextUser.farcasterFid).catch(err =>
                  console.error(`[notify] Failed after auto-skip in game ${game.id}:`, err)
                )
              }
            }
          }
        } catch (err) {
          console.error(`[timer] Error auto-skipping game ${game.id}:`, err)
        }
      }
    } catch (err) {
      console.error('[timer] Error checking expired turns:', err)
    }
  }
}
