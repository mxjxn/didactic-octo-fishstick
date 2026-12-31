import { useState } from 'react'
import { MeUser } from '../services/api'

interface AccountBarProps {
  me: MeUser
  onNameChange: (name: string) => Promise<boolean>
  onLogout: () => Promise<void>
}

// Slim identity strip above the lobby: who you are, rename, sign out.
// Identity is Hypersnap (the account is keyed to the FID) — this is the
// only place identity is surfaced.
export default function AccountBar({ me, onNameChange, onLogout }: AccountBarProps) {
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState(me.username)
  const [nameBusy, setNameBusy] = useState(false)

  const saveName = async () => {
    const trimmed = nameDraft.trim()
    if (!trimmed || trimmed === me.username) {
      setEditing(false)
      return
    }
    setNameBusy(true)
    const ok = await onNameChange(trimmed)
    setNameBusy(false)
    if (ok) setEditing(false)
  }

  return (
    <div className="account-bar">
      <span className="account-who" title={me.telegramId ? `Telegram identity · id ${me.telegramId}` : `Hypersnap identity · FID ${me.farcasterFid ?? '—'}`}>
        <span className="account-dot" /> {me.username}
        {me.farcasterFid ? ' · hypersnap' : me.telegramId ? ' · telegram' : ''}
      </span>

      <div className="account-actions">
        {editing ? (
          <span className="account-edit">
            <input
              autoFocus
              value={nameDraft}
              maxLength={20}
              onChange={e => setNameDraft(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') setEditing(false) }}
            />
            <button className="account-link" disabled={nameBusy} onClick={saveName}>
              {nameBusy ? '…' : 'save'}
            </button>
          </span>
        ) : (
          <button className="account-link" onClick={() => { setNameDraft(me.username); setEditing(true) }}>
            rename
          </button>
        )}

        <button className="account-link" onClick={onLogout} title="End this session on this device">
          sign out
        </button>
      </div>
    </div>
  )
}
