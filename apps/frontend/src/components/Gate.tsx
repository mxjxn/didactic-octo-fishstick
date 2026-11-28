import { useState } from 'react'
import { authClient, MeUser } from '../services/api'

// The signed-out front door — Hypersnap-native branding and the only
// non-embedded way in: a dev/test FID entry (until consumer Hypersnap
// clients ship, the embedded handshake handles every real player).
// Guests and recovery codes are dead: no writing down characters to play.

export function Gate({
  onSignedIn,
  onClientSignIn,
}: {
  onSignedIn: (user: MeUser) => void
  /** Embedded mode: retry the client's Quick Auth sign-in (wallet-verified). */
  onClientSignIn?: () => void
}) {
  const [fid, setFid] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const invited = /^\/g\//.test(window.location.pathname)

  async function handleDevSignIn(e: React.FormEvent) {
    e.preventDefault()
    const parsed = Number(fid.trim())
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setError('FID must be a positive number')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const user = await authClient.miniapp(parsed, name.trim() || undefined)
      onSignedIn(user)
    } catch {
      setError('Sign-in failed — try again')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gate">
      <div className="gate-hero">
        <h1 className="gate-wordmark">NETSIEGE</h1>
        <p className="gate-tagline">
          The net was seized. We&rsquo;re taking it back, territory&nbsp;by&nbsp;territory.
        </p>
        <p className="gate-sub">
          A game of conquest on <strong>Hypersnap</strong> — the decentralized
          network sieging the net back.
        </p>
        {invited && (
          <p className="gate-invite-note">You&rsquo;ve been invited to a game — sign in to join.</p>
        )}
      </div>

      <div className="gate-main">
        <div className="gate-how">
          <h2>Play</h2>
          <p>
            Open NetSiege inside your Hypersnap client — your identity rides
            in with you, no sign-up, nothing to write down.
          </p>
          {onClientSignIn && (
            <button type="button" className="gate-client-signin" onClick={onClientSignIn}>
              Sign in with your client account
            </button>
          )}
        </div>

        <form className="gate-dev" onSubmit={handleDevSignIn}>
          <label htmlFor="gate-fid">Testing? Sign in with an FID</label>
          <input
            id="gate-fid"
            inputMode="numeric"
            placeholder="FID"
            value={fid}
            onChange={(e) => setFid(e.target.value)}
            autoComplete="off"
          />
          <input
            id="gate-name"
            placeholder="Display name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            maxLength={20}
          />
          <button type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          {error && <p className="gate-error">{error}</p>}
        </form>
      </div>
    </div>
  )
}
