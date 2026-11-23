// Deterministic small-map factories for tests. Fresh state per call — never share.
function mkPlayer(id, fid, name) {
  return { id, farcasterFid: fid, username: name, color: '#f00', armiesToPlace: 0, isActive: true }
}

function mkTerritory(id, ownerId, armies, neighbors, continent) {
  return { id, name: id.toUpperCase(), ownerId, armies, neighbors, continent: continent || 'Alpha' }
}

// a1 <-> a2 <-> b1 triangle, b1 <-> b2 chain
function twoPlayerState(overrides = {}) {
  const p1 = mkPlayer('p1', 100, 'Alice')
  const p2 = mkPlayer('p2', 200, 'Bob')
  const territories = [
    mkTerritory('a1', 'p1', 6, ['a2', 'b1'], 'Alpha'),
    mkTerritory('a2', 'p1', 3, ['a1', 'b1'], 'Alpha'),
    mkTerritory('b1', 'p2', 2, ['a1', 'a2', 'b2'], 'Beta'),
    mkTerritory('b2', 'p2', 1, ['b1'], 'Beta'),
  ]
  return {
    id: 'g1',
    status: 'active',
    currentPlayerId: 'p1',
    players: [p1, p2],
    territories,
    phase: 'attack',
    ...overrides,
  }
}

// Dice stubbing: queue of Math.random return values. rollDice maps v -> floor(v*6)+1.
// e.g. 0.99 -> 6 (max die), 0.0 -> 1 (min die).
function stubRandom(values) {
  const orig = Math.random
  let i = 0
  Math.random = () => {
    if (i >= values.length) return orig()
    const v = values[i++]
    return v
  }
  return () => { Math.random = orig }
}

module.exports = { mkPlayer, mkTerritory, twoPlayerState, stubRandom }
