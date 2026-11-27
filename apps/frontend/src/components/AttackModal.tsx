import './ArmyModal.css'
import '../App.css'

interface AttackModalProps {
  isOpen: boolean
  fromName: string
  fromArmies: number
  toName: string
  toArmies: number
  maxDice: number
  dice: number | null // null = max dice
  onDiceSelect: (dice: number | null) => void
  onConfirm: () => void
  onCancel: () => void
}

// Intermediate step before an attack commits: shows exactly which territory
// attacks which, lets the player pick dice, and requires an explicit Attack
// tap. Nothing fires on the map tap itself.
const AttackModal = ({
  isOpen,
  fromName,
  fromArmies,
  toName,
  toArmies,
  maxDice,
  dice,
  onDiceSelect,
  onConfirm,
  onCancel,
}: AttackModalProps) => {
  if (!isOpen) return null

  const diceOptions = Array.from({ length: maxDice }, (_, i) => i + 1)

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h3>Attack</h3>
        <div className="attack-summary">
          <span className="attack-party">{fromName} · {fromArmies}</span>
          <span className="attack-arrow">⚔️</span>
          <span className="attack-party">{toName} · {toArmies}</span>
        </div>
        {maxDice > 1 && (
          <div className="dice-choice">
            <span className="dice-label">Dice:</span>
            {diceOptions.map(n => (
              <button
                key={n}
                type="button"
                className={`dice-btn ${dice === n ? 'active' : ''}`}
                onClick={() => onDiceSelect(n)}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              className={`dice-btn ${dice === null ? 'active' : ''}`}
              onClick={() => onDiceSelect(null)}
            >
              max
            </button>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="attack-go" onClick={onConfirm}>
            Attack
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

export default AttackModal
