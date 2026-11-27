const test = require('node:test')
const assert = require('node:assert')
const {
  initializeGame,
  executeAttack,
  executeFortify,
  executePlaceArmies,
  executeAdvancePhase,
  executeEndTurn,
  INITIAL_TERRITORIES,
  CONTINENT_BONUSES,
} = require('../dist')
const { mkPlayer, mkTerritory, twoPlayerState, stubRandom } = require('./helpers')

const P1_FID = 100
const P2_FID = 200

test('initializeGame deals all territories with 1 army each', () => {
  const players = [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B'), mkPlayer('p3', 300, 'C')]
  const game = initializeGame('g', players)
  assert.equal(game.territories.length, INITIAL_TERRITORIES.length)
  assert.ok(game.territories.every(t => t.armies === 1))
  assert.ok(game.territories.every(t => players.some(p => p.id === t.ownerId)))
  assert.equal(game.status, 'active')
  assert.equal(game.phase, 'placement')
  assert.equal(game.currentPlayerId, 'p1')
  // 3 players -> 35 initial armies each, minus 1 per owned territory (already on board)
  const totalToPlace = game.players.reduce((s, p) => s + p.armiesToPlace, 0)
  assert.equal(totalToPlace, 105 - INITIAL_TERRITORIES.length)
})

test('executePlaceArmies adds armies and decrements armiesToPlace', () => {
  const game = twoPlayerState({ phase: 'placement' })
  game.players[0].armiesToPlace = 5
  const next = executePlaceArmies(game, 'a1', 2, P1_FID)
  assert.equal(next.territories.find(t => t.id === 'a1').armies, 8)
  assert.equal(next.players.find(p => p.id === 'p1').armiesToPlace, 3)
  assert.equal(next.phase, 'placement')
})

test('executePlaceArmies auto-advances to attack when armiesToPlace hits 0', () => {
  const game = twoPlayerState({ phase: 'placement' })
  game.players[0].armiesToPlace = 2
  const next = executePlaceArmies(game, 'a1', 2, P1_FID)
  assert.equal(next.players.find(p => p.id === 'p1').armiesToPlace, 0)
  assert.equal(next.phase, 'attack')
})

test('executePlaceArmies rejects invalid placements', () => {
  const game = twoPlayerState({ phase: 'placement' })
  game.players[0].armiesToPlace = 5
  assert.throws(() => executePlaceArmies(game, 'a1', 1, P2_FID), /Not your turn/)
  assert.throws(() => executePlaceArmies(game, 'b1', 1, P1_FID), /do not own/)
  assert.throws(() => executePlaceArmies(game, 'a1', 6, P1_FID), /Not enough armies/)
  assert.throws(() => executePlaceArmies(game, 'nope', 1, P1_FID), /Territory not found/)
  const inFortify = twoPlayerState({ phase: 'fortify' })
  assert.throws(() => executePlaceArmies(inFortify, 'a1', 1, P1_FID), /Not in placement phase/)
})

test('executeAdvancePhase walks placement->attack->fortify and throws from fortify', () => {
  let game = twoPlayerState({ phase: 'placement' })
  game = executeAdvancePhase(game, P1_FID)
  assert.equal(game.phase, 'attack')
  game = executeAdvancePhase(game, P1_FID)
  assert.equal(game.phase, 'fortify')
  assert.throws(() => executeAdvancePhase(game, P1_FID), /endTurn/)
  assert.throws(() => executeAdvancePhase(twoPlayerState(), P2_FID), /Not your turn/)
})

test('executeAttack rejects invalid attacks', () => {
  const game = twoPlayerState()
  assert.throws(() => executeAttack(game, 'a1', 'b1', P2_FID), /Not your turn/)
  assert.throws(() => executeAttack(twoPlayerState({ phase: 'placement' }), 'a1', 'b1', P1_FID), /Not in attack phase/)
  assert.throws(() => executeAttack(game, 'a1', 'a2', P1_FID), /your own territory/)
  assert.throws(() => executeAttack(game, 'a1', 'b2', P1_FID), /not adjacent/)
  assert.throws(() => executeAttack(game, 'nope', 'b1', P1_FID), /Territory not found/)
  const weak = twoPlayerState()
  weak.territories.find(t => t.id === 'a1').armies = 1
  assert.throws(() => executeAttack(weak, 'a1', 'b1', P1_FID), /at least 2 armies/)
})

test('executeAttack: overwhelming attack conquers and moves dice-count armies', () => {
  const game = twoPlayerState()
  game.territories.find(t => t.id === 'a1').armies = 6
  game.territories.find(t => t.id === 'b1').armies = 2
  // 3 attacker dice (all 6s), then 2 defender dice (all 1s) -> defender loses both comparisons
  const restore = stubRandom([0.99, 0.99, 0.99, 0.0, 0.0])
  const next = executeAttack(game, 'a1', 'b1', P1_FID)
  restore()
  const b1 = next.territories.find(t => t.id === 'b1')
  const a1 = next.territories.find(t => t.id === 'a1')
  assert.equal(b1.ownerId, 'p1')
  assert.equal(b1.armies, 3) // attackerDiceCount moved in
  assert.equal(a1.armies, 3) // 6 - 3 dice moved out
})

test('executeAttack: losing attack only costs attacker armies', () => {
  const game = twoPlayerState()
  game.territories.find(t => t.id === 'a1').armies = 6
  game.territories.find(t => t.id === 'b1').armies = 2
  // attacker 1s, defender 6s -> attacker loses both comparisons
  const restore = stubRandom([0.0, 0.0, 0.0, 0.99, 0.99])
  const next = executeAttack(game, 'a1', 'b1', P1_FID)
  restore()
  const b1 = next.territories.find(t => t.id === 'b1')
  const a1 = next.territories.find(t => t.id === 'a1')
  assert.equal(b1.ownerId, 'p2')
  assert.equal(b1.armies, 2)
  assert.equal(a1.armies, 4)
})

test('executeAttack: always rolls max dice (min(3, armies-1) attacker, min(2, armies) defender)', () => {
  const game = twoPlayerState()
  game.territories.find(t => t.id === 'a1').armies = 9
  game.territories.find(t => t.id === 'b1').armies = 7
  const rolls = []
  const orig = Math.random
  Math.random = () => {
    rolls.push(0.5)
    return 0.5
  }
  try {
    executeAttack(game, 'a1', 'b1', P1_FID)
  } finally {
    Math.random = orig
  }
  // rollDice(attacker) is called first: 3 attacker rolls then 2 defender rolls
  assert.equal(rolls.length, 5)
})

test('executeAttack: randomized invariants hold over many trials', () => {
  for (let i = 0; i < 200; i++) {
    const game = twoPlayerState()
    const a1 = game.territories.find(t => t.id === 'a1')
    const b1 = game.territories.find(t => t.id === 'b1')
    a1.armies = 2 + Math.floor(Math.random() * 20)
    b1.armies = 1 + Math.floor(Math.random() * 10)
    const snap = JSON.parse(JSON.stringify(game))
    let next
    try {
      next = executeAttack(game, 'a1', 'b1', P1_FID)
    } catch (err) {
      assert.fail(`attack threw unexpectedly: ${err.message}`)
    }
    const nA1 = next.territories.find(t => t.id === 'a1')
    const nB1 = next.territories.find(t => t.id === 'b1')
    const expectedDice = Math.min(3, snap.territories.find(t => t.id === 'a1').armies - 1)
    if (nB1.ownerId === 'p1') {
      // conquered: attacker moved exactly expectedDice armies in
      assert.equal(nB1.armies, expectedDice)
      assert.equal(nA1.armies, snap.territories.find(t => t.id === 'a1').armies - expectedDice)
    } else {
      assert.ok(nB1.armies >= 1 && nB1.armies <= snap.territories.find(t => t.id === 'b1').armies)
      const preA = snap.territories.find(t => t.id === 'a1').armies
      // non-conquest: at least someone must have lost armies
      assert.ok(nA1.armies >= 1 && nA1.armies <= preA && (nA1.armies < preA || nB1.armies < snap.territories.find(t => t.id === 'b1').armies))
    }
    // input state untouched
    assert.deepEqual(game, snap)
  }
})

test('executeAttack: conquering the last enemy territory finishes the game', () => {
  const p1 = mkPlayer('p1', P1_FID, 'A')
  const p2 = mkPlayer('p2', P2_FID, 'B')
  const game = {
    id: 'g', status: 'active', currentPlayerId: 'p1', players: [p1, p2],
    phase: 'attack',
    territories: [
      mkTerritory('a1', 'p1', 10, ['b1']),
      mkTerritory('b1', 'p2', 1, ['a1']),
    ],
  }
  const restore = stubRandom([0.99, 0.99, 0.99, 0.0])
  const next = executeAttack(game, 'a1', 'b1', P1_FID)
  restore()
  assert.equal(next.status, 'finished')
  assert.equal(next.winner, 'p1')
})

test('executeFortify moves armies and validates ownership/adjacency/count', () => {
  let game = twoPlayerState({ phase: 'fortify' })
  game = executeFortify(game, 'a1', 'a2', 2, P1_FID)
  assert.equal(game.territories.find(t => t.id === 'a1').armies, 4)
  assert.equal(game.territories.find(t => t.id === 'a2').armies, 5)
  assert.equal(game.hasFortified, true)
  assert.throws(() => executeFortify(twoPlayerState({ phase: 'fortify' }), 'a1', 'b2', 1, P1_FID), /not adjacent|must own both/)
  assert.throws(() => executeFortify(twoPlayerState({ phase: 'fortify' }), 'b1', 'b2', 1, P2_FID), /Not your turn/)
  assert.throws(() => executeFortify(twoPlayerState({ phase: 'fortify' }), 'a1', 'a2', 6, P1_FID), /Not enough armies/)
  assert.throws(() => executeFortify(twoPlayerState({ phase: 'attack' }), 'a1', 'a2', 1, P1_FID), /Not in fortify phase/)
  // One fortify move per turn
  assert.throws(() => executeFortify(game, 'a2', 'a1', 1, P1_FID), /Already fortified/)
  assert.throws(() => executeFortify(game, 'a1', 'a2', 1, P1_FID), /Already fortified/)
  // Same-territory move is rejected
  assert.throws(() => executeFortify(twoPlayerState({ phase: 'fortify' }), 'a1', 'a1', 1, P1_FID), /same territory/)
})

test('executeFortify allows a chained move through connected owned territories', () => {
  // t1-t2-t3 owned chain (t1 not adjacent to t3); enemy b1 adjacent only to t1.
  const chained = {
    id: 'g2',
    status: 'active',
    currentPlayerId: 'p1',
    players: [mkPlayer('p1', 100, 'Alice'), mkPlayer('p2', 200, 'Bob')],
    phase: 'fortify',
    territories: [
      mkTerritory('t1', 'p1', 5, ['t2', 'b1']),
      mkTerritory('t2', 'p1', 2, ['t1', 't3']),
      mkTerritory('t3', 'p1', 2, ['t2']),
      mkTerritory('b1', 'p2', 3, ['t1']),
    ],
  }
  const game = executeFortify(chained, 't1', 't3', 4, P1_FID)
  assert.equal(game.territories.find(t => t.id === 't1').armies, 1)
  assert.equal(game.territories.find(t => t.id === 't3').armies, 6)
  assert.equal(game.hasFortified, true)
  // Enemy territory is never a valid destination even though it is adjacent
  assert.throws(() => executeFortify(chained, 't1', 'b1', 1, P1_FID), /must own both/)
  // Reverse direction through the chain works too
  const reversed = executeFortify(chained, 't3', 't1', 1, P1_FID)
  assert.equal(reversed.territories.find(t => t.id === 't1').armies, 6)
})

test('executeFortify resets its one-move allowance on the next turn', () => {
  // p1 fortifies, ends turn; p2 (who owns the b1+b2 chain) can then fortify
  let game = twoPlayerState({ phase: 'fortify' })
  game = executeFortify(game, 'a1', 'a2', 2, P1_FID)
  assert.equal(game.hasFortified, true)
  game = executeEndTurn(game, P1_FID)
  assert.equal(game.phase, 'placement')
  assert.equal(game.hasFortified, false)
  assert.equal(game.currentPlayerId, 'p2')
  game = executePlaceArmies(game, 'b1', 1, P2_FID)
  game = executeAdvancePhase(game, P2_FID) // placement -> attack
  game = executeAdvancePhase(game, P2_FID) // attack -> fortify
  game = executeFortify(game, 'b1', 'b2', 1, P2_FID)
  assert.equal(game.territories.find(t => t.id === 'b2').armies, 2)
  assert.equal(game.hasFortified, true)
})

test('executeFortify on a legacy state without hasFortified works (undefined = allowed)', () => {
  const legacy = { ...twoPlayerState({ phase: 'fortify' }) }
  delete legacy.hasFortified
  const moved = executeFortify(legacy, 'a1', 'a2', 1, P1_FID)
  assert.equal(moved.hasFortified, true)
})

test('executeEndTurn rotates players, resets phase, grants reinforcements', () => {
  let game = twoPlayerState({ phase: 'fortify' })
  // each player owns 2 territories -> floor(2/3)=0 -> base max(3,0)=3, no continent complete
  game.players[1].armiesToPlace = 0
  game = executeEndTurn(game, P1_FID)
  assert.equal(game.currentPlayerId, 'p2')
  assert.equal(game.phase, 'placement')
  assert.equal(game.players.find(p => p.id === 'p2').armiesToPlace, 3)
  assert.equal(game.players.find(p => p.id === 'p1').armiesToPlace, 0)
  // wrap-around
  game = executeEndTurn(game, P2_FID)
  assert.equal(game.currentPlayerId, 'p1')
})

test('executeEndTurn grants continent bonus for owning all of a continent', () => {
  // Real North America (9 territories) + filler owned by p2
  const na = INITIAL_TERRITORIES.filter(t => t.continent === 'North America')
  assert.equal(na.length, 9)
  const territories = [
    ...na.map(t => mkTerritory(t.id, 'p1', 1, t.neighbors, t.continent)),
    mkTerritory('zz1', 'p2', 1, [], 'Asia'),
    mkTerritory('zz2', 'p2', 1, [], 'Asia'),
  ]
  // p2 is next in rotation
  const game = {
    id: 'g', status: 'active', currentPlayerId: 'p2', phase: 'fortify',
    players: [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B')],
    territories,
  }
  const next = executeEndTurn(game, P2_FID)
  const expected = Math.max(3, 3) + CONTINENT_BONUSES['North America'] // 3 + 5
  assert.equal(next.players.find(p => p.id === 'p1').armiesToPlace, expected)
})

test('pure functions never mutate their input', () => {
  const game = twoPlayerState()
  const snap = JSON.parse(JSON.stringify(game))
  executeAdvancePhase(game, P1_FID)
  const mid = JSON.parse(JSON.stringify(game))
  assert.deepEqual(mid, snap)
  const restored = stubRandom([0.99, 0.99, 0.99, 0.0, 0.0])
  executeAttack(game, 'a1', 'b1', P1_FID)
  restored()
  assert.deepEqual(JSON.parse(JSON.stringify(game)), snap)
})

// --- Dice choice & attack outcome (Phase 3) ---

test('executeAttack accepts attackerDiceCount and fills outcome', () => {
  const game = twoPlayerState()
  const outcome = {}
  // attacker 1 die (rolls 6), defender 2 dice (rolls 6,6): tie favors defender
  const restore = stubRandom([0.99, 0.99, 0.99])
  const next = executeAttack(game, 'a1', 'b1', P1_FID, { attackerDiceCount: 1, outcome })
  restore()
  assert.equal(outcome.attackerDice.length, 1)
  assert.equal(outcome.defenderDice.length, 2)
  assert.equal(outcome.attackerDice[0], 6)
  assert.equal(outcome.defenderDice[0], 6)
  assert.equal(outcome.attackerLosses, 1)
  assert.equal(outcome.defenderLosses, 0)
  assert.equal(outcome.conquered, false)
  assert.equal(outcome.attackerDiceCount, 1)
  assert.equal(outcome.defenderDiceCount, 2)
  assert.equal(next.territories.find(t => t.id === 'a1').armies, 5)
})

test('executeAttack defaults to max dice when attackerDiceCount omitted', () => {
  const game = twoPlayerState()
  const outcome = {}
  const restore = stubRandom([0.99, 0.99, 0.99, 0.99, 0.99])
  executeAttack(game, 'a1', 'b1', P1_FID, { outcome })
  restore()
  assert.equal(outcome.attackerDiceCount, 3) // min(3, 6 armies - 1)
  assert.equal(outcome.defenderDiceCount, 2)
})

test('executeAttack rejects invalid attackerDiceCount', () => {
  const game = twoPlayerState()
  assert.throws(() => executeAttack(game, 'a1', 'b1', P1_FID, { attackerDiceCount: 0 }), /Invalid attacker dice count/)
  assert.throws(() => executeAttack(game, 'a1', 'b1', P1_FID, { attackerDiceCount: 9 }), /Invalid attacker dice count/)
  assert.throws(() => executeAttack(game, 'a1', 'b1', P1_FID, { attackerDiceCount: 1.5 }), /Invalid attacker dice count/)
})

// --- Elimination ---

test('attack eliminating defenders last territory ends game', () => {
  const game = twoPlayerState({ currentPlayerId: 'p2' })
  // p2 owns everything except a1 (p1's last territory, 2 armies)
  game.territories = game.territories.map(t =>
    t.id === 'a1' ? { ...t, ownerId: 'p1', armies: 2 } : { ...t, ownerId: 'p2', armies: 10 }
  )
  // attacker 3x6, defender 2x1 -> defender loses 2, conquered
  const restore = stubRandom([0.99, 0.99, 0.99, 0.0, 0.0])
  const next = executeAttack(game, 'b1', 'a1', P2_FID)
  restore()
  assert.equal(next.status, 'finished')
  assert.equal(next.winner, 'p2')
  assert.equal(next.players.find(p => p.id === 'p1').isActive, false)
})

test('attack eliminating a player in 3p game marks them inactive but game continues', () => {
  const p3 = mkPlayer('p3', 300, 'Cara')
  const game = twoPlayerState({
    currentPlayerId: 'p2',
    players: [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B'), p3],
  })
  game.territories = [
    mkTerritory('a1', 'p1', 6, ['a2', 'b1'], 'Alpha'),
    mkTerritory('a2', 'p1', 3, ['a1', 'b1'], 'Alpha'),
    mkTerritory('b1', 'p2', 8, ['a1', 'a2', 'b2', 'c1'], 'Beta'),
    mkTerritory('b2', 'p2', 4, ['b1'], 'Beta'),
    mkTerritory('c1', 'p3', 2, ['b1'], 'Gamma'),
  ]
  // attacker 3x6 vs defender 2x1 -> c1 conquered, p3 eliminated
  const restore = stubRandom([0.99, 0.99, 0.99, 0.0, 0.0])
  const next = executeAttack(game, 'b1', 'c1', P2_FID)
  restore()
  assert.notEqual(next.status, 'finished')
  assert.equal(next.players.find(p => p.id === 'p3').isActive, false)
})

test('executeEndTurn skips eliminated players', () => {
  const p3 = mkPlayer('p3', 300, 'Cara')
  p3.isActive = false
  const game = twoPlayerState({ players: [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B'), p3], currentPlayerId: 'p1' })
  const next = executeEndTurn(game, P1_FID)
  assert.equal(next.currentPlayerId, 'p2')
})

test('executeEndTurn finishes game when all other players are eliminated', () => {
  const p3 = mkPlayer('p3', 300, 'Cara')
  p3.isActive = false
  const game = twoPlayerState({ currentPlayerId: 'p2' })
  game.players = [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B'), p3]
  game.players[0].isActive = false
  const next = executeEndTurn(game, P2_FID)
  assert.equal(next.status, 'finished')
  assert.equal(next.winner, 'p2')
})

// --- Resign ---

const { executeResign } = require('../dist')

test('executeResign marks player inactive; 3p game continues', () => {
  const game = twoPlayerState({ players: [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B'), mkPlayer('p3', 300, 'Cara')] })
  const next = executeResign(game, P2_FID)
  assert.equal(next.status, 'active')
  assert.equal(next.players.find(p => p.id === 'p2').isActive, false)
})

test('executeResign by current player hands off turn to next active', () => {
  const game = twoPlayerState({ currentPlayerId: 'p2', players: [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B'), mkPlayer('p3', 300, 'Cara')] })
  const next = executeResign(game, P2_FID)
  assert.equal(next.currentPlayerId, 'p3')
  assert.equal(next.phase, 'placement')
})

test('executeResign when only one active player remains finishes game', () => {
  const p3 = mkPlayer('p3', 300, 'Cara')
  p3.isActive = false
  const game = twoPlayerState({ players: [mkPlayer('p1', P1_FID, 'A'), mkPlayer('p2', P2_FID, 'B'), p3] })
  const next = executeResign(game, P1_FID)
  assert.equal(next.status, 'finished')
  assert.equal(next.winner, 'p2')
})

// --- Occupation (post-conquest advance) ---

const { executeOccupy } = require('../dist')

// Conquer b1 with max dice (stubbed 6,6,6 vs 1) — conquest auto-moves attackerDiceCount armies.
// b1 must hold exactly 1 army so the defender rolls one die and the stub covers every roll.
function conqueredState() {
  const game = twoPlayerState()
  game.territories.find(t => t.id === 'b1').armies = 1
  const restore = stubRandom([0.99, 0.99, 0.99, 0.0])
  const after = executeAttack(game, 'a1', 'b1', P1_FID)
  restore()
  return after // a1: 3 armies, b1: p1-owned with 3
}

test('conquest moves exactly attackerDiceCount armies into the won territory', () => {
  const after = conqueredState()
  assert.equal(after.territories.find(t => t.id === 'a1').armies, 3)
  const b1 = after.territories.find(t => t.id === 'b1')
  assert.equal(b1.ownerId, 'p1')
  assert.equal(b1.armies, 3)
})

test('executeOccupy moves chosen armies from attacker into conquered territory', () => {
  const after = conqueredState()
  const next = executeOccupy(after, 'a1', 'b1', 2, P1_FID)
  assert.equal(next.territories.find(t => t.id === 'a1').armies, 1)
  assert.equal(next.territories.find(t => t.id === 'b1').armies, 5)
})

test('executeOccupy caps armies at from-1', () => {
  const after = conqueredState() // a1 has 3 -> max move 2
  assert.throws(() => executeOccupy(after, 'a1', 'b1', 3, P1_FID), /at most 2/)
})

test('executeOccupy rejects zero, negatives, and non-integers', () => {
  const after = conqueredState()
  assert.throws(() => executeOccupy(after, 'a1', 'b1', 0, P1_FID))
  assert.throws(() => executeOccupy(after, 'a1', 'b1', -1, P1_FID))
  assert.throws(() => executeOccupy(after, 'a1', 'b1', 1.5, P1_FID))
})

test('executeOccupy requires both territories owned by the mover', () => {
  const game = twoPlayerState() // b1 still p2-owned
  assert.throws(() => executeOccupy(game, 'a1', 'b1', 1, P1_FID), /must own both/i)
})

test('executeOccupy requires adjacency (no teleport-fortify)', () => {
  const game = twoPlayerState()
  game.territories.find(t => t.id === 'b2').ownerId = 'p1' // b2 not adjacent to a1
  assert.throws(() => executeOccupy(game, 'a1', 'b2', 1, P1_FID), /not adjacent/i)
})

test('executeOccupy is attack-phase only and current-player only', () => {
  const after = conqueredState()
  assert.throws(() => executeOccupy({ ...after, phase: 'fortify' }, 'a1', 'b1', 1, P1_FID), /attack phase/i)
  assert.throws(() => executeOccupy(after, 'a1', 'b1', 1, P2_FID), /Not your turn/)
})
