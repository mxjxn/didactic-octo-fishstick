import { Router, Request, Response } from 'express'
import crypto from 'crypto'
import { prisma } from '@farcaster-risk/database'
import { GameService } from '../services/GameService'
import { ensureTelegramUser, telegramInviteLink, TelegramInitUser } from '../services/telegram'

// Service-key internal API — the machine surface for Hermes gateway slash
// commands (/newgame /join /mygames /gamestatus). NOT for browsers or mini
// apps. Trust chain: the gateway already authenticated the Telegram update
// (its webhook secret), and it identifies the acting user by their Telegram
// id; this service authenticates the GATEWAY via the shared
// NETSIEGE_SERVICE_KEY, then maps the Telegram identity to a User row exactly
// like miniapp initData sign-in does.
//
// Responses are COMPACT — the gateway pastes these into chat, so no full
// ServerGame payloads.

const router = Router()
const gameService = new GameService()

function serviceKeyConfigured(): boolean {
  return !!process.env.NETSIEGE_SERVICE_KEY
}

function requireServiceKey(req: Request, res: Response): boolean {
  const expected = process.env.NETSIEGE_SERVICE_KEY
  if (!expected) {
    res.status(503).json({ error: 'Service API not configured' })
    return false
  }
  const provided = req.header('x-service-key') || ''
  const a = Buffer.from(expected)
  const b = Buffer.from(provided)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Bad service key' })
    return false
  }
  return true
}

function tgFromIdentity(body: { telegramUserId?: number; username?: string; firstName?: string }): TelegramInitUser | null {
  const id = Number(body?.telegramUserId)
  if (!Number.isInteger(id) || id <= 0) return null
  return {
    id,
    username: typeof body?.username === 'string' ? body.username : undefined,
    first_name: typeof body?.firstName === 'string' ? body.firstName : undefined,
  }
}

// Compact chat-safe projection of a ServerGame. myTurn compares the current
// player's numId (GameState farcasterFid IS numId — see GameService.dbToGameState)
function compactWithMyTurn(g: Awaited<ReturnType<GameService['createGame']>>, numId: number | null) {
  const currentPlayer = g.players.find(p => p.id === g.currentPlayerId)
  return {
    gameId: g.id,
    code: g.inviteCode,
    status: g.status,
    phase: g.phase,
    players: g.players.map(p => ({ name: p.username, bot: p.isBot === true, active: p.isActive !== false })),
    currentPlayer: currentPlayer?.username || null,
    myTurn: !!(numId && currentPlayer && currentPlayer.farcasterFid === numId),
    winner: g.winner || null,
  }
}

async function parseTgUser(req: Request): Promise<{ user: Awaited<ReturnType<typeof ensureTelegramUser>>; numId: number | null } | null> {
  const tg = tgFromIdentity(req.body || {})
  if (!tg) return null
  const user = await ensureTelegramUser(tg)
  return { user, numId: user.numId ?? null }
}

// Create a game, optionally bound to the Telegram group chat it came from
router.post('/telegram/games', async (req, res) => {
  if (!requireServiceKey(req, res)) return
  try {
    const parsed = await parseTgUser(req)
    if (!parsed) return res.status(400).json({ error: 'telegramUserId required' })

    const chatRaw = req.body?.chatId
    let chatId: bigint | null = null
    if (chatRaw !== undefined && chatRaw !== null && chatRaw !== '') {
      try {
        chatId = BigInt(String(chatRaw))
      } catch {
        return res.status(400).json({ error: 'chatId must be an integer chat id' })
      }
    }
    const hours = Number(req.body?.turnTimerHours) || undefined

    const game = await gameService.createGame(parsed.user.id, hours, undefined, chatId)
    res.json({
      ...compactWithMyTurn(game, parsed.numId),
      url: game.inviteCode
        ? telegramInviteLink(game.inviteCode) ??
          `${process.env.MINIAPP_URL || 'https://netsiege.mxjxn.com'}/g/${game.inviteCode}`
        : undefined,
    })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create game' })
  }
})

// Join a waiting game by invite code
router.post('/telegram/games/join', async (req, res) => {
  if (!requireServiceKey(req, res)) return
  try {
    const parsed = await parseTgUser(req)
    if (!parsed) return res.status(400).json({ error: 'telegramUserId required' })
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : ''
    if (!code) return res.status(400).json({ error: 'code required' })

    const game = await gameService.joinGame(parsed.user.id, code)
    res.json({
      ...compactWithMyTurn(game, parsed.numId),
      url: game.inviteCode
        ? telegramInviteLink(game.inviteCode) ??
          `${process.env.MINIAPP_URL || 'https://netsiege.mxjxn.com'}/g/${game.inviteCode}`
        : undefined,
    })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not join game' })
  }
})

// My games (compact list)
router.get('/telegram/games', async (req, res) => {
  if (!requireServiceKey(req, res)) return
  try {
    const tgId = Number(req.query.telegramUserId)
    if (!Number.isInteger(tgId) || tgId <= 0) return res.status(400).json({ error: 'telegramUserId required' })
    const user = await ensureTelegramUser({ id: tgId })
    const games = await gameService.getMyGames(user.id)
    const numId = user.numId ?? null
    res.json({
      games: games.map(g => {
        const currentPlayer = g.players.find(p => p.id === g.currentPlayerId)
        return {
          code: g.inviteCode,
          status: g.status,
          phase: g.phase,
          players: g.players.length,
          currentPlayer: currentPlayer?.username || null,
          myTurn: !!(numId && currentPlayer && currentPlayer.farcasterFid === numId),
        }
      }),
    })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Lookup failed' })
  }
})

// Game status by invite code
router.get('/telegram/games/status/:code', async (req, res) => {
  if (!requireServiceKey(req, res)) return
  try {
    const code = String(req.params.code || '').toUpperCase()
    const row = await prisma.game.findUnique({ where: { inviteCode: code } })
    if (!row) return res.status(404).json({ error: `No game with code ${code}` })
    const game = await gameService.getGame(row.id)
    const currentPlayer = game.players.find(p => p.id === game.currentPlayerId)
    res.json({
      code: game.inviteCode,
      status: game.status,
      phase: game.phase,
      players: game.players.map(p => ({ name: p.username, bot: p.isBot === true, active: p.isActive !== false })),
      currentPlayer: currentPlayer?.username || null,
      winner: game.winner || null,
    })
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Lookup failed' })
  }
})

export default router
