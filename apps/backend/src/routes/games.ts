import { Router } from 'express'
import { GameService } from '../services/GameService'
import { requireAuth } from '../middleware/auth'

const router = Router()
const gameService = new GameService()

// Helper: find username for a fid from game state
function getUsername(players: { farcasterFid: number; username: string; id: string }[], fid: number, playerId?: string): string {
  if (playerId) {
    return players.find(p => p.id === playerId)?.username || 'Unknown'
  }
  return players.find(p => p.farcasterFid === fid)?.username || `Player ${fid}`
}

// Create a new game (returns lobby game with invite code)
router.post('/', requireAuth, async (req, res) => {
  try {
    const game = await gameService.createGame(req.farcasterFid!, req.body.turnTimerHours, req.body.mapId)
    res.json(game)
  } catch (error) {
    console.error('Error creating game:', error)
    const msg = error instanceof Error ? error.message : 'Failed to create game'
    const status = msg.includes('one game at a time') ? 409 : 500
    res.status(status).json({ error: msg })
  }
})

// Reset turn to its starting state (undo everything done this turn)
router.post('/:gameId/reset-turn', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const fid = req.farcasterFid!
    const result = await gameService.resetTurn(gameId, fid)
    const player = result.players.find(p => p.farcasterFid === fid)
    if (player) {
      await gameService.logMove(gameId, player.id, player.username, 'reset_turn')
    }
    res.json(result)
  } catch (error) {
    console.error('Error resetting turn:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Reset turn failed' })
  }
})

// Resign from a game (player becomes inactive; turn rotates past them)
router.post('/:gameId/resign', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const fid = req.farcasterFid!
    const result = await gameService.resignGame(gameId, fid)
    const player = result.players.find(p => p.farcasterFid === fid)
    if (player) {
      await gameService.logMove(gameId, player.id, player.username, 'resigned')
    }
    res.json(result)
  } catch (error) {
    console.error('Error resigning:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Resign failed' })
  }
})

// List open games (no auth — discoverable)
router.get('/open', async (_req, res) => {
  try {
    const games = await gameService.listOpenGames()
    res.json(games)
  } catch (error) {
    console.error('Error listing games:', error)
    res.status(500).json({ error: 'Failed to list games' })
  }
})

// Get my active/waiting games (requires auth)
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const games = await gameService.getMyGames(req.farcasterFid!)
    res.json(games)
  } catch (error) {
    console.error('Error getting my games:', error)
    res.status(500).json({ error: 'Failed to get your games' })
  }
})

// Join a game or create one if none available (auto-match)
router.post('/join', requireAuth, async (req, res) => {
  try {
    const open = await gameService.listOpenGames()
    if (open.length > 0) {
      const game = await gameService.joinGame(req.farcasterFid!, open[0].id)
      return res.json(game)
    }
    const game = await gameService.createGame(req.farcasterFid!, req.body.turnTimerHours)
    res.json(game)
  } catch (error) {
    console.error('Error joining game:', error)
    const status = error instanceof Error && error.message.includes('already in a game') ? 409 : 400
    res.status(status).json({ error: error instanceof Error ? error.message : 'Failed to join game' })
  }
})

// Quick-start a solo game vs bots (create + fill with bots + start, one call)
router.post('/quick-start', requireAuth, async (req, res) => {
  try {
    const game = await gameService.quickStartBotGame(req.farcasterFid!, req.body.botCount, req.body.turnTimerHours)
    // Log start
    const player = game.players.find(p => p.farcasterFid === req.farcasterFid)
    if (player) {
      await gameService.logMove(game.id, player.id, player.username, 'start_game', {
        detail: `solo vs ${game.players.filter(p => p.isBot).length} bots`,
      })
    }
    res.json(game)
  } catch (error) {
    console.error('Error quick-starting game:', error)
    const msg = error instanceof Error ? error.message : 'Failed to quick-start game'
    const status = msg.includes('one game at a time') ? 409 : 400
    res.status(status).json({ error: msg })
  }
})

// Public game lookup by invite code — share links preview the game without joining
router.get('/by-code/:code', async (req, res) => {
  try {
    const game = await gameService.getGameByCode(req.params.code)
    res.json(game)
  } catch (error) {
    console.error('Error getting game by code:', error)
    res.status(404).json({ error: 'Game not found' })
  }
})

// Get game state (no auth — discoverable)
router.get('/:gameId', async (req, res) => {
  try {
    const { gameId } = req.params
    const game = await gameService.getGame(gameId)
    res.json(game)
  } catch (error) {
    console.error('Error getting game:', error)
    res.status(404).json({ error: 'Game not found' })
  }
})

// Get activity feed for a game
router.get('/:gameId/feed', async (req, res) => {
  try {
    const { gameId } = req.params
    const limit = parseInt(req.query.limit as string) || 50
    const feed = await gameService.getFeed(gameId, limit)
    res.json(feed)
  } catch (error) {
    console.error('Error getting feed:', error)
    res.status(404).json({ error: 'Feed not found' })
  }
})

// Join a specific game by ID or invite code
router.post('/:gameId/join', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const game = await gameService.joinGame(req.farcasterFid!, gameId)
    // Log join
    const player = game.players.find(p => p.farcasterFid === req.farcasterFid)
    if (player) {
      await gameService.logMove(game.id, player.id, player.username, 'join_game')
    }
    res.json(game)
  } catch (error) {
    console.error('Error joining game:', error)
    const status = error instanceof Error && error.message.includes('already in a game') ? 409 : 400
    res.status(status).json({ error: error instanceof Error ? error.message : 'Failed to join game' })
  }
})

// Start a waiting game (creator only)
router.post('/:gameId/start', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const game = await gameService.startGame(gameId, req.farcasterFid!)
    // Log start
    const player = game.players.find(p => p.farcasterFid === req.farcasterFid)
    if (player) {
      await gameService.logMove(game.id, player.id, player.username, 'start_game', {
        detail: `${game.players.length} players`,
      })
    }
    res.json(game)
  } catch (error) {
    console.error('Error starting game:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to start game' })
  }
})

// Attack action
router.post('/:gameId/attack', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const { fromTerritoryId, toTerritoryId, attackerDiceCount } = req.body
    const fid = req.farcasterFid!

    // Get before state to detect conquest
    const before = await gameService.getGame(gameId)
    const result = await gameService.attack(gameId, fromTerritoryId, toTerritoryId, fid, attackerDiceCount)

    // Log attack
    const player = before.players.find(p => p.farcasterFid === fid)
    const beforeTerritory = before.territories.find(t => t.id === toTerritoryId)
    const afterTerritory = result.territories.find(t => t.id === toTerritoryId)
    const conquered = beforeTerritory && afterTerritory && beforeTerritory.ownerId !== afterTerritory.ownerId
    if (player) {
      await gameService.logMove(gameId, player.id, player.username, 'attack', {
        fromTerritory: fromTerritoryId,
        toTerritory: toTerritoryId,
        detail: conquered ? 'conquered' : 'repelled',
        attackerDice: result.lastAttack?.attackerDice,
        defenderDice: result.lastAttack?.defenderDice,
      })
    }
    res.json(result)
  } catch (error) {
    console.error('Error attacking:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Attack failed' })
  }
})

// Fortify action
router.post('/:gameId/fortify', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const { fromTerritoryId, toTerritoryId, armies } = req.body
    const fid = req.farcasterFid!

    const result = await gameService.fortify(gameId, fromTerritoryId, toTerritoryId, armies, fid)

    // Log fortify
    const player = result.players.find(p => p.farcasterFid === fid)
    if (player) {
      await gameService.logMove(gameId, player.id, player.username, 'fortify', {
        fromTerritory: fromTerritoryId,
        toTerritory: toTerritoryId,
        armies,
      })
    }
    res.json(result)
  } catch (error) {
    console.error('Error fortifying:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Fortify failed' })
  }
})

// Post-conquest occupation: move extra armies into a territory conquered this turn
router.post('/:gameId/occupy', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const { fromTerritoryId, toTerritoryId, armies } = req.body
    const fid = req.farcasterFid!

    const result = await gameService.occupy(gameId, fromTerritoryId, toTerritoryId, armies, fid)
    res.json(result)
  } catch (error) {
    console.error('Error occupying:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Occupation failed' })
  }
})

// Place armies
router.post('/:gameId/place-armies', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const { territoryId, armies } = req.body
    const fid = req.farcasterFid!

    const result = await gameService.placeArmies(gameId, territoryId, armies, fid)

    // Log placement
    const player = result.players.find(p => p.farcasterFid === fid)
    if (player) {
      await gameService.logMove(gameId, player.id, player.username, 'place', {
        toTerritory: territoryId,
        armies,
      })
    }
    res.json(result)
  } catch (error) {
    console.error('Error placing armies:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Place armies failed' })
  }
})

// Add bot to waiting game (creator only)
router.post('/:gameId/add-bot', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const game = await gameService.addBot(gameId, req.farcasterFid!)
    // Log bot join
    const bot = game.players.find(p => p.isBot)
    if (bot) {
      await gameService.logMove(game.id, bot.id, bot.username, 'join_game', { detail: 'bot' })
    }
    res.json(game)
  } catch (error) {
    console.error('Error adding bot:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Failed to add bot' })
  }
})

// Trigger bot turn (also called automatically, but exposed for polling)
router.post('/:gameId/bot-turn', async (req, res) => {
  try {
    const { gameId } = req.params
    const before = await gameService.getGame(gameId)
    const result = await gameService.runBotTurn(gameId)
    if (!result) return res.status(400).json({ error: 'No bot turn to execute' })
    // Log bot actions
    const bot = before.players.find(p => p.isBot && p.id === before.currentPlayerId)
    if (bot) {
      await gameService.logBotMoves(gameId, bot.farcasterFid, bot.username, before, result)
      await gameService.logMove(gameId, bot.id, bot.username, 'end_turn')
    }
    res.json(result)
  } catch (error) {
    console.error('Error running bot turn:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Bot turn failed' })
  }
})

// End turn
router.post('/:gameId/advance-phase', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const fid = req.farcasterFid!
    const before = await gameService.getGame(gameId)
    const result = await gameService.advancePhase(gameId, fid)

    // Log phase advance
    const player = before.players.find(p => p.farcasterFid === fid)
    const phaseLabel = before.phase === 'placement' ? 'end_placement' : 'end_attack'
    if (player) {
      await gameService.logMove(gameId, player.id, player.username, phaseLabel)
    }
    res.json(result)
  } catch (error) {
    console.error('Error advancing phase:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'Advance phase failed' })
  }
})

router.post('/:gameId/end-turn', requireAuth, async (req, res) => {
  try {
    const { gameId } = req.params
    const fid = req.farcasterFid!
    const before = await gameService.getGame(gameId)
    const result = await gameService.endTurn(gameId, fid)

    // Log end turn
    const player = before.players.find(p => p.farcasterFid === fid)
    if (player) {
      await gameService.logMove(gameId, player.id, player.username, 'end_turn')
    }
    res.json(result)
  } catch (error) {
    console.error('Error ending turn:', error)
    res.status(400).json({ error: error instanceof Error ? error.message : 'End turn failed' })
  }
})

export default router
