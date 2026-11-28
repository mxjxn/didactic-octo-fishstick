import { motion, AnimatePresence } from 'motion/react'
import './CommandStrip.css'

// One fixed-height region below the map that owns ALL per-phase interaction:
// placement, attack staging, and post-conquest occupation. The map is for
// POINTING, the strip is for COMMITTING. Its height never changes, so no
// state transition can ever move the action buttons under a thumb mid-tap.
export type StripMode =
  | { kind: 'hidden' }
  | { kind: 'placement-idle'; armiesToPlace: number }
  | {
      kind: 'placement-source'
      toName: string
      armiesToPlace: number
      count: number
      onCount: (n: number) => void
      onPlace: () => void
    }
  | { kind: 'attack-idle' }
  | { kind: 'attack-source'; fromName: string; fromArmies: number }
  | {
      kind: 'attack-staged'
      fromName: string
      fromArmies: number
      toName: string
      toArmies: number
      maxDice: number
      dice: number | null // null = max dice
      onDice: (d: number | null) => void
      onAttack: () => void
      onCancel: () => void
    }
  | {
      kind: 'attack-occupy'
      toName: string
      max: number
      count: number
      onCount: (n: number) => void
      onMove: () => void
      onStay: () => void
    }
  | { kind: 'fortify'; done: boolean }
  | { kind: 'fortify-source'; fromName: string; fromArmies: number }

const CommandStrip = ({ mode }: { mode: StripMode }) => {
  if (mode.kind === 'hidden') return null

  return (
    <div className="command-strip" role="region" aria-label="Command strip">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={mode.kind}
          className="strip-inner"
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.13, ease: 'easeOut' }}
        >
          {mode.kind === 'placement-idle' && (
            <>
              <div className="strip-line">
                <span className="strip-count">{mode.armiesToPlace}</span>
                <span className="strip-text">armies to place</span>
              </div>
              <div className="strip-line dim">tap one of your territories</div>
            </>
          )}

          {mode.kind === 'placement-source' && (
            <>
              <div className="strip-line">
                <span className="strip-name">{mode.toName}</span>
                <span className="strip-text">· {mode.armiesToPlace} to place</span>
              </div>
              <div className="strip-controls">
                <input
                  type="range"
                  min={1}
                  max={mode.armiesToPlace}
                  value={mode.count}
                  onChange={(e) => mode.onCount(parseInt(e.target.value, 10))}
                  className="strip-slider"
                  aria-label="Armies to place"
                />
                <span className="strip-count">{mode.count}</span>
                <button type="button" className="strip-go" onClick={mode.onPlace}>
                  Place
                </button>
              </div>
            </>
          )}

          {mode.kind === 'attack-idle' && (
            <>
              <div className="strip-line">Attack phase</div>
              <div className="strip-line dim">tap a territory with 2+ armies</div>
            </>
          )}

          {mode.kind === 'attack-source' && (
            <>
              <div className="strip-line">
                <span className="strip-name">{mode.fromName}</span>
                <span className="strip-text">· {mode.fromArmies} armies</span>
              </div>
              <div className="strip-line aim">tap an adjacent enemy — tap again to deselect</div>
            </>
          )}

          {mode.kind === 'attack-staged' && (
            <>
              <div className="strip-line">
                <span className="strip-name">{mode.fromName}</span>
                <span className="strip-text">⚔{mode.fromArmies}</span>
                <span className="strip-arrow">→</span>
                <span className="strip-name">{mode.toName}</span>
                <span className="strip-text">⚔{mode.toArmies}</span>
              </div>
              <div className="strip-controls">
                {mode.maxDice > 1 && (
                  <div className="strip-dice" role="group" aria-label="Attacker dice">
                    {Array.from({ length: mode.maxDice }, (_, i) => i + 1).map((n) => (
                      <button
                        key={n}
                        type="button"
                        className={`strip-dice-btn ${mode.dice === n ? 'active' : ''}`}
                        onClick={() => mode.onDice(n)}
                      >
                        {n}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`strip-dice-btn ${mode.dice === null ? 'active' : ''}`}
                      onClick={() => mode.onDice(null)}
                    >
                      max
                    </button>
                  </div>
                )}
                <button type="button" className="strip-go" onClick={mode.onAttack}>
                  ⚔ Attack
                </button>
                <button
                  type="button"
                  className="strip-cancel"
                  onClick={mode.onCancel}
                  aria-label="Cancel attack"
                >
                  ✕
                </button>
              </div>
            </>
          )}

          {mode.kind === 'attack-occupy' && (
            <>
              <div className="strip-line">
                March into <span className="strip-name">{mode.toName}</span>
              </div>
              <div className="strip-controls">
                <input
                  type="range"
                  min={1}
                  max={mode.max}
                  value={mode.count}
                  onChange={(e) => mode.onCount(parseInt(e.target.value, 10))}
                  className="strip-slider"
                  aria-label="Armies to move into conquered territory"
                />
                <span className="strip-count">{mode.count}</span>
                <button type="button" className="strip-go" onClick={mode.onMove}>
                  Move
                </button>
                <button type="button" className="strip-cancel wide" onClick={mode.onStay}>
                  Stay
                </button>
              </div>
            </>
          )}

          {mode.kind === 'fortify' && (
            <>
              <div className="strip-line">Fortify — one move per turn</div>
              <div className="strip-line dim">
                {mode.done ? '✓ armies moved — end your turn' : 'tap a territory, then a connected one'}
              </div>
            </>
          )}

          {mode.kind === 'fortify-source' && (
            <>
              <div className="strip-line">
                <span className="strip-name">{mode.fromName}</span>
                <span className="strip-text">· {mode.fromArmies} armies</span>
              </div>
              <div className="strip-line aim blue">tap a connected territory to move armies</div>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}

export default CommandStrip
