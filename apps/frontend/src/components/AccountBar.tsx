import { useState } from 'react'
import { MeUser } from '../services/api'

interface AccountBarProps {
  me: MeUser
  onNameChange: (name: string) => Promise<boolean>
  onLogout: () => Promise<void>
  onRecover: (code: string) => Promise<boolean>
  recoverInput: string
  setRecoverInput: (v: string) => void
  recoverError: string | null
  setRecoverError: (v: string | null) => void
}

// Slim identity strip above the lobby: who you are, rename, restore-with-code, sign out.
// Guests are anonymous by design — this is the only place identity is surfaced.
export default function AccountBar({ me, onNameChange, onLogout, onRecover, recoverInput, setRecoverInput, recoverError, setRecoverError }: AccountBarProps) {
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState(me.username)
  const [nameBusy, setNameBusy] = useState(false)
  const [showRecover, setShowRecover] = useState(false)
  const [recoverBusy, setRecoverBusy] = useState(false)
  const [recoverDone, setRecoverDone] = useState(false)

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

  const submitRecover = async () => {
    const code = recoverInput.trim()
    if (!code) return
    setRecoverBusy(true)
    setRecoverError(null)
    const ok = await onRecover(code)
    setRecoverBusy(false)
    if (ok) {
      setRecoverDone(true)
      setShowRecover(false)
      setRecoverInput('')
    } else {
      setRecoverError('That code didn\'t work — check it and try again.')
    }
  }

  return (
    <div className="account-bar">
      <span className="account-who" title={me.farcasterFid ? 'Linked Farcaster/Hypersnap identity' : 'Guest account'}>
        <span className="account-dot" /> {me.username}
        {me.farcasterFid ? ' · linked' : ' · guest'}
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

        {showRecover ? (
          <span className="account-edit">
            <input
              autoFocus
              placeholder="XXXX-XXXX-XXXX"
              value={recoverInput}
              onChange={e => setRecoverInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') submitRecover() }}
            />
            <button className="account-link" disabled={recoverBusy} onClick={submitRecover}>
              {recoverBusy ? '…' : 'restore'}
            </button>
            <button className="account-link" onClick={() => { setShowRecover(false); setRecoverError(null) }}>
              ✕
            </button>
          </span>
        ) : (
          <button className="account-link" onClick={() => setShowRecover(true)} title="Sign in with a recovery code">
            have a code?
          </button>
        )}

        <button className="account-link" onClick={onLogout} title="End this session on this device">
          switch account
        </button>
      </div>

      {recoverError && <p className="account-error">{recoverError}</p>}
      {recoverDone && <p className="account-ok">Account restored.</p>}
    </div>
  )
}
