import { useState } from 'react'
import './ArmyModal.css'

interface ArmyModalProps {
  isOpen: boolean
  maxArmies: number
  fromName?: string
  toName?: string
  onConfirm: (armies: number) => void
  onCancel: () => void
}

const ArmyModal = ({ isOpen, maxArmies, fromName, toName, onConfirm, onCancel }: ArmyModalProps) => {
  const [armies, setArmies] = useState(1)
  // Reset to max whenever the modal (re)opens for a new move — moving most
  // armies forward is the common case; the slider adjusts from there.
  const [wasOpen, setWasOpen] = useState(false)
  if (isOpen && !wasOpen) {
    setWasOpen(true)
    setArmies(Math.max(1, maxArmies))
  }
  if (!isOpen && wasOpen) {
    setWasOpen(false)
  }

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (armies > 0 && armies <= maxArmies) {
      onConfirm(armies)
    }
  }

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()}>
        <h3>Move Armies</h3>
        {fromName && toName && (
          <div className="attack-summary">
            <span className="attack-party">{fromName}</span>
            <span className="attack-arrow">→</span>
            <span className="attack-party">{toName}</span>
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <div className="army-slider-row">
            <input
              type="range"
              min={1}
              max={Math.max(1, maxArmies)}
              value={armies}
              onChange={(e) => setArmies(parseInt(e.target.value) || 1)}
              className="army-slider"
              aria-label="Armies to move"
            />
            <span className="army-slider-count">{armies}</span>
          </div>
          <div className="modal-actions">
            <button type="submit" disabled={armies < 1 || armies > maxArmies}>
              Move
            </button>
            <button type="button" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ArmyModal
