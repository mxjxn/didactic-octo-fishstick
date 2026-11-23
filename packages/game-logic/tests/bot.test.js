const test = require('node:test')
const assert = require('node:assert')
const { initializeGame, executeBotTurn, isBotFid, generateBotFid, generateBotUsername } = require('../dist')
const { mkPlayer, twoPlayerState } = require('./helpers')

const BOT_FID = -1000
const P1_FID = 100

test('bot fid helpers', () => {
  assert.ok(isBotFid(-1000))
  assert.ok(isBotFid(-1005))
  assert.ok(!isBotFid(100))
  assert.ok(!isBotFid(0))
  assert.equal(generateBotFid(0), -1000)
  assert.equal(generateBotFid(3), -1003)
  assert.equal(typeof generateBotUsername(0), 'string')
})

test('executeBotTurn returns state unchanged when it is not the bot\'s turn', () => {
  const game = twoPlayerState({ currentPlayerId: 'p1' })
  const snap = JSON.parse(JSON.stringify(game))
  const next = executeBotTurn(game, BOT_FID)
  assert.deepEqual(JSON.parse(JSON.stringify(next)), snap)
})

test('executeBotTurn completes a full legal turn on a small map', () => {
  const game = twoPlayerState({ currentPlayerId: 'p2', phase: 'placement' })
  game.players.find(p => p.id === 'p2').farcasterFid = BOT_FID
  game.players.find(p => p.id === 'p2').armiesToPlace = 10
  game.players.find(p => p.id === 'p2').isBot = true

  const next = executeBotTurn(game, BOT_FID)
  const bot = next.players.find(p => p.farcasterFid === BOT_FID)
  assert.equal(bot.armiesToPlace, 0, 'bot must place all armies')
  assert.equal(next.currentPlayerId, 'p1', 'turn must pass to p1')
  assert.equal(next.phase, 'placement', 'next turn starts in placement')
  // Bot must still own every territory it started with or more (never loses territory on its own turn)
  const ownedBefore = game.territories.filter(t => t.ownerId === 'p2').length
  const ownedAfter = next.territories.filter(t => t.ownerId === 'p2').length
  assert.ok(ownedAfter >= ownedBefore - 0)
})

test('executeBotTurn never attacks without >= 1.3x ratio (statistical)', () => {
  // Give bot a weak border vs a strong enemy: it should NOT attack
  const game = twoPlayerState({ currentPlayerId: 'p2', phase: 'placement' })
  game.players.find(p => p.id === 'p2').farcasterFid = BOT_FID
  game.players.find(p => p.id === 'p2').armiesToPlace = 0
  game.players.find(p => p.id === 'p2').isBot = true
  // bot's b1 has 2 armies vs a1 with 6 -> ratio 0.33; skip attack phase by starting in attack
  const attackState = { ...game, phase: 'attack' }
  const next = executeBotTurn(attackState, BOT_FID)
  const b1 = next.territories.find(t => t.id === 'b1')
  const a1 = next.territories.find(t => t.id === 'a1')
  assert.equal(b1.ownerId, 'p2', 'bot must not suicide-attack')
  assert.equal(b1.armies, 2)
  assert.equal(a1.armies, 6)
  assert.equal(a1.ownerId, 'p1')
})

test('executeBotTurn plays a full turn on the real 42-territory map', () => {
  let game = initializeGame('g', [
    mkPlayer('p1', P1_FID, 'A'),
    mkPlayer('p2', BOT_FID, 'Bot'),
  ])
  game.players.find(p => p.id === 'p2').isBot = true
  game.currentPlayerId = 'p2' // make it the bot's turn
  const before = game.territories.filter(t => t.ownerId === 'p2').length
  const next = executeBotTurn(game, BOT_FID)
  assert.equal(next.currentPlayerId, 'p1')
  assert.equal(next.phase, 'placement')
  assert.equal(next.territories.length, 42)
  const after = next.territories.filter(t => t.ownerId === 'p2').length
  assert.ok(after >= before, 'bot never loses territory count on its own turn')
})

test('executeBotTurn fortifies armies from interior to border along owned paths', () => {
  const p1 = mkPlayer('p1', P1_FID, 'A')
  const p2 = mkPlayer('p2', BOT_FID, 'Bot')
  p2.isBot = true
  const { mkTerritory } = require('./helpers')
  const game = {
    id: 'g', status: 'active', currentPlayerId: 'p2', phase: 'attack', players: [p1, p2],
    territories: [
      mkTerritory('a1', 'p1', 3, ['b1']),
      mkTerritory('b1', 'p2', 2, ['a1', 'c2']),
      mkTerritory('c2', 'p2', 1, ['b1', 'c1']),
      mkTerritory('c1', 'p2', 5, ['c2']),
    ],
  }
  const next = executeBotTurn(game, BOT_FID)
  // No viable attacks (2 vs 3 ratio < 1.3) -> bot advances to fortify and moves
  // c1's surplus 4 armies along c1 -> c2 -> b1 (each waypoint keeps 1 behind)
  assert.equal(next.territories.find(t => t.id === 'c1').armies, 1)
  assert.equal(next.territories.find(t => t.id === 'c2').armies, 1)
  assert.equal(next.territories.find(t => t.id === 'b1').armies, 6)
  assert.equal(next.currentPlayerId, 'p1')
  assert.equal(next.phase, 'placement')
})
