// Hypersnap integration — the ONLY network NetSiege touches for identity and
// notifications. Replaces Neynar entirely (Max, Nov 2026: "no more neynar").
//
// Surfaces used, all on the public node (haatz):
//   - Reads: free, unauthenticated  (GET /v2/farcaster/user, /signer)
//   - Quick Auth sign-in verification: parse the SIWF message the client's
//     wallet signed, EIP-191-recover the address, and require that address to
//     be the fid's custody (or an auth address) per the node's user read.
//     No registration, no keys — pure public-data verification.
//   - Notifications: POST /v2/farcaster/frame/notifications/{app_id} with the
//     send_secret from miniapp registration (one custody-signed app.create —
//     see apps/frontend/public/register.html). Inert until those env vars are
//     set, exactly like the old no-API-key behavior.

import crypto from 'crypto'
import { ethers } from 'ethers'

const NODE = process.env.HYPERSNAP_NODE || 'https://haatz.quilibrium.com'
const APP_ID = process.env.HYPERSNAP_APP_ID || ''
const SEND_SECRET = process.env.HYPERSNAP_SEND_SECRET || ''

// The canonical public origin — Quick Auth domain checks and notification
// target URLs are held to this domain (the node rejects cross-domain targets).
export const APP_URL = process.env.MINIAPP_URL || 'https://netsiege.mxjxn.com'

// --- Reads ---

interface FarcasterUser {
  fid: number
  username?: string
  display_name?: string
  custody_address?: string
  auth_addresses?: string[]
}

async function readUser(fid: number): Promise<FarcasterUser | null> {
  try {
    const res = await fetch(`${NODE}/v2/farcaster/user?fid=${fid}`, {
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { user?: FarcasterUser }
    return data.user ?? null
  } catch {
    return null
  }
}

/** Public user record (incl. custody_address) — used by the registration
 *  page to check that the connected wallet is the fid's custody key. */
export async function getUserRecord(fid: number): Promise<FarcasterUser | null> {
  return readUser(fid)
}

/** Profile lookup for display purposes. Falls back to Player{fid} when the
 *  node can't answer — the game must not hard-depend on the network. */
export async function getUserData(fid: number) {
  const user = await readUser(fid)
  if (!user) {
    return { fid, username: `Player${fid}`, displayName: `Player ${fid}` }
  }
  return {
    fid,
    username: user.username || `Player${fid}`,
    displayName: user.display_name || user.username || `Player ${fid}`,
  }
}

// --- Notifications (miniapp frame pipeline) ---

export function notificationsConfigured(): boolean {
  return Boolean(APP_ID && SEND_SECRET)
}

/** Push one notification to one fid through the node's frame pipeline.
 *  Response fields we log: success/failure counts + retryable fids
 *  (client rate-limited — retry later, don't treat as failure). */
export async function sendNotification(
  fid: number,
  title: string,
  body: string,
  targetUrl = APP_URL,
): Promise<void> {
  if (!notificationsConfigured()) {
    console.warn('[notify] HYPERSNAP_APP_ID/SEND_SECRET not set — skipping notification')
    return
  }

  const payload = {
    notification: {
      title,
      body,
      target_url: targetUrl,
      uuid: crypto.randomUUID(),
    },
    target_fids: [fid],
  }

  try {
    const res = await fetch(`${NODE}/v2/farcaster/frame/notifications/${APP_ID}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': SEND_SECRET,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    })

    if (!res.ok) {
      const text = await res.text()
      console.error(`[notify] Hypersnap API error ${res.status}: ${text}`)
      return
    }

    const result = (await res.json()) as {
      campaign_id?: string
      success_count?: number
      failure_count?: number
      retryable_fids?: number[]
    }
    console.log(
      `[notify] Sent to fid=${fid} — campaign=${result.campaign_id} success=${result.success_count ?? 0} fail=${result.failure_count ?? 0}`,
    )
  } catch (err) {
    console.error('[notify] Network error:', err)
  }
}

// --- Quick Auth (miniapp sign-in verification) ---
//
// Wire format produced by Hypersnap/Farcaster clients (see Quilcast src/guard.ts
// siwf()): an EIP-191 personal message, signed by the account's custody wallet:
//
//   {host} wants you to sign in with your Ethereum account:
//   {checksummed custody address}
//
//   Farcaster Auth
//
//   URI: {origin}
//   Version: 1
//   Chain ID: 10
//   Nonce: {nonce}
//   Issued At: {iso}
//   [Expiration Time: {iso}]
//   [Not Before: {iso}]
//   Resources:
//   - farcaster://fid/{fid}
//
// We verify: domain, nonce (issued by us, single-use), freshness, EIP-191
// recovery, and that the signer controls the fid (custody or auth address).
// This is the hardened replacement for trusting a raw client-sent FID.

const NONCE_TTL_MS = 10 * 60 * 1000
const CLOCK_SKEW_MS = 5 * 60 * 1000
const nonces = new Map<string, number>()

export function issueNonce(): string {
  const nonce = crypto.randomBytes(16).toString('hex') // 32 chars, [a-zA-Z0-9]{8,96}
  nonces.set(nonce, Date.now())
  if (nonces.size > 1000) {
    const now = Date.now()
    for (const [n, t] of nonces) {
      if (now - t > NONCE_TTL_MS) nonces.delete(n)
    }
  }
  return nonce
}

interface ParsedSignIn {
  host: string
  address: string
  uri: string
  version: string
  chainId: number
  nonce: string
  issuedAt: string
  expirationTime?: string
  notBefore?: string
  fid: number
}

export function parseSignInMessage(message: string): ParsedSignIn | null {
  const lines = message.split('\n')
  const line = (prefix: string) =>
    lines.find((l) => l.startsWith(prefix))?.slice(prefix.length).trim()

  const header = lines[0] || ''
  const headerMatch = header.match(/^(.+) wants you to sign in with your Ethereum account:$/)
  const address = (lines[1] || '').trim()
  if (!headerMatch || !/^0x[0-9a-fA-F]{40}$/.test(address)) return null

  const uri = line('URI: ')
  const version = line('Version: ')
  const chainId = Number(line('Chain ID: '))
  const nonce = line('Nonce: ')
  const issuedAt = line('Issued At: ')
  const expirationTime = line('Expiration Time: ')
  const notBefore = line('Not Before: ')
  const fidLine = lines.find((l) => /^- farcaster:\/\/fid\/\d+$/.test(l.trim()))
  const fid = fidLine ? Number(fidLine.trim().slice('- farcaster://fid/'.length)) : NaN

  if (!uri || version !== '1' || chainId !== 10 || !nonce || !issuedAt) return null
  if (!Number.isInteger(fid) || fid <= 0) return null

  return { host: headerMatch[1], address, uri, version, chainId, nonce, issuedAt, expirationTime, notBefore, fid }
}

export type QuickAuthResult =
  | { ok: true; fid: number; address: string }
  | { ok: false; error: string }

export async function verifyQuickAuth(message: string, signature: string): Promise<QuickAuthResult> {
  const parsed = parseSignInMessage(message)
  if (!parsed) return { ok: false, error: 'Malformed sign-in message' }

  // The message must be addressed to THIS app's domain, not somebody else's.
  const expectedHost = new URL(APP_URL).host
  if (parsed.host !== expectedHost || parsed.uri !== APP_URL) {
    return { ok: false, error: 'Sign-in message is for a different domain' }
  }

  // Freshness (Issued At) + optional Not Before / Expiration Time
  const issuedAtMs = Date.parse(parsed.issuedAt)
  if (Number.isNaN(issuedAtMs)) return { ok: false, error: 'Invalid issued-at' }
  const age = Date.now() - issuedAtMs
  if (age > NONCE_TTL_MS + CLOCK_SKEW_MS || age < -CLOCK_SKEW_MS) {
    return { ok: false, error: 'Sign-in message is stale' }
  }
  if (parsed.notBefore && Date.parse(parsed.notBefore) > Date.now() + CLOCK_SKEW_MS) {
    return { ok: false, error: 'Sign-in message not yet valid' }
  }
  if (parsed.expirationTime && Date.parse(parsed.expirationTime) < Date.now() - CLOCK_SKEW_MS) {
    return { ok: false, error: 'Sign-in message expired' }
  }

  // Nonce: issued by us, unused, fresh. Consumed on success path below.
  const issued = nonces.get(parsed.nonce)
  if (issued === undefined) return { ok: false, error: 'Unknown or already-used nonce' }
  if (Date.now() - issued > NONCE_TTL_MS) {
    nonces.delete(parsed.nonce)
    return { ok: false, error: 'Nonce expired' }
  }

  // EIP-191 personal-sign recovery. The nonce burns here — any attempt with
  // a real signature consumes it, so a captured signature can't race the
  // legitimate submit and retry afterwards.
  let recovered: string
  try {
    recovered = ethers.verifyMessage(message, signature)
  } catch {
    return { ok: false, error: 'Invalid signature' }
  }
  nonces.delete(parsed.nonce)

  // The signer must control the fid on-chain: custody or auth address.
  const user = await readUser(parsed.fid)
  if (!user) return { ok: false, error: `FID ${parsed.fid} not found on Hypersnap` }
  const authorized = new Set<string>()
  if (user.custody_address) authorized.add(user.custody_address.toLowerCase())
  for (const a of user.auth_addresses || []) authorized.add(a.toLowerCase())
  if (!authorized.has(recovered.toLowerCase())) {
    return { ok: false, error: `Signer does not control fid ${parsed.fid}` }
  }

  return { ok: true, fid: parsed.fid, address: recovered }
}

// --- app.create relay helpers (register.html flow) ---
//
// The browser can't be assumed to reach haatz directly (CORS is unverified),
// and keccak for requestHash lives server-side. register.html serializes the
// app.create body ONCE, asks us for its hash, has the custody wallet sign the
// EIP-712 typed data, then relays the signed call through us. We hold no
// secrets — every byte of the signature is produced by the signer's wallet.

export function hashBody(body: string): string {
  return ethers.keccak256(ethers.toUtf8Bytes(body))
}

export function hypersnapNode(): string {
  return NODE
}
