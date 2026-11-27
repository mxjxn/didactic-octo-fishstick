import crypto from 'crypto'
import type { Response } from 'express'
import { prisma } from '@farcaster-risk/database'

// Account/session primitives shared by the auth routes and the auth middleware.
// Identity model: an internal Account (User row) with optional attachable
// identities (farcasterFid for FC/HS links — passkeys later). Game logic never
// sees anything but the account's numId, so providers can come and go.

export const SESSION_COOKIE = 'netsiege_session'
export const SESSION_DAYS = 30
const SESSION_SLIDE_DAYS = 15 // renew when less than this remains

export type AccountUser = {
  id: string
  username: string
  farcasterFid: number | null
  numId: number
}

export function sha256hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex')
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const key = part.slice(0, idx).trim()
    const val = part.slice(idx + 1).trim()
    if (key) out[key] = decodeURIComponent(val)
  }
  return out
}

// --- Guest names: rank + animal, with a numeric suffix on collision ---

const RANKS = [
  'Admiral', 'Captain', 'Commander', 'Colonel', 'General', 'Sergeant',
  'Major', 'Commodore', 'Lieutenant', 'Warrant', 'Marshal', 'Captain',
]
const ANIMALS = [
  'Walrus', 'Axolotl', 'Penguin', 'Mongoose', 'Lemur', 'Otter', 'Heron',
  'Ibex', 'Narwhal', 'Puffin', 'Badger', 'Falcon', 'Marmot', 'Toucan',
  'Wolverine', 'Pelican', 'Pangolin', 'Osprey', 'Sable', 'Gharial',
]

export function randomGuestName(): string {
  const rank = RANKS[Math.floor(Math.random() * RANKS.length)]
  const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)]
  return `${rank} ${animal}`
}

const BAD_NAMES = ['admin', 'administrator', 'netsiege', 'moderator', 'system', 'null', 'undefined']

// Display-name rules: 1-20 chars after trimming, no control chars, no angle
// brackets (we render it as text, but belt-and-suspenders), nothing impersonating staff.
export function validateDisplayName(raw: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = (raw || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/[<>]/g, '').trim()
  if (name.length < 1) return { ok: false, error: 'Name must be at least 1 character' }
  if (name.length > 20) return { ok: false, error: 'Name must be 20 characters or fewer' }
  if (BAD_NAMES.includes(name.toLowerCase())) return { ok: false, error: 'That name is reserved — pick another' }
  return { ok: true, name }
}

async function uniqueGuestName(): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt < 10
      ? randomGuestName()
      : `${randomGuestName()} ${Math.floor(Math.random() * 900) + 100}`
    const existing = await prisma.user.findFirst({ where: { username: candidate }, select: { id: true } })
    if (!existing) return candidate
  }
  // astronomically unlikely fallback
  return `Player ${Date.now() % 100000}`
}

// --- Recovery codes: XXXX-XXXX-XXXX, stored hashed, shown once at creation ---

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I

export function generateRecoveryCode(): string {
  const chars: string[] = []
  for (let i = 0; i < 12; i++) {
    chars.push(CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)])
  }
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}`
}

export function normalizeRecoveryCode(raw: string): string {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

// --- Numeric player keys (game-logic identifies players by number) ---

export async function nextNumId(): Promise<number> {
  const max = await prisma.user.aggregate({ _max: { numId: true } })
  return (max._max.numId ?? 0) + 1
}

// --- Sessions: opaque token in an httpOnly cookie, sha256 at rest ---

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url')
}

export async function createSession(userId: string): Promise<string> {
  const token = generateSessionToken()
  await prisma.session.create({
    data: {
      userId,
      tokenHash: sha256hex(token),
      expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000),
    },
  })
  return token
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' || true, // served over https
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  })
}

export async function getSessionUser(token: string): Promise<AccountUser | null> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256hex(token) },
    include: { user: true },
  })
  if (!session) return null
  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {})
    return null
  }
  // Sliding renewal: extend when less than SESSION_SLIDE_DAYS remain
  const msLeft = session.expiresAt.getTime() - Date.now()
  if (msLeft < SESSION_SLIDE_DAYS * 24 * 60 * 60 * 1000) {
    await prisma.session.update({
      where: { id: session.id },
      data: { expiresAt: new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000) },
    }).catch(() => {})
  }
  return toAccountUser(session.user)
}

export async function destroySession(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash: sha256hex(token) } }).catch(() => {})
}

export function toAccountUser(u: { id: string; username: string; farcasterFid: number | null; numId: number | null }): AccountUser {
  return { id: u.id, username: u.username, farcasterFid: u.farcasterFid, numId: u.numId ?? 0 }
}

// Create a fresh guest account: auto name, numId, recovery code (returned once).
export async function createGuestAccount(): Promise<{ user: AccountUser; recoveryCode: string }> {
  const username = await uniqueGuestName()
  const numId = await nextNumId()
  const recoveryCode = generateRecoveryCode()
  const user = await prisma.user.create({
    data: {
      username,
      numId,
      recoveryCodeHash: sha256hex(normalizeRecoveryCode(recoveryCode)),
    },
  })
  return { user: toAccountUser(user), recoveryCode }
}

// --- Tiny in-memory IP rate limiter (per-process; fine pre-launch) ---

const buckets = new Map<string, { count: number; resetAt: number }>()

export function rateLimit(key: string, max: number, windowMs: number): { ok: boolean; retryInSec: number } {
  const now = Date.now()
  const bucket = buckets.get(key)
  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return { ok: true, retryInSec: 0 }
  }
  if (bucket.count >= max) {
    return { ok: false, retryInSec: Math.ceil((bucket.resetAt - now) / 1000) }
  }
  bucket.count += 1
  return { ok: true, retryInSec: 0 }
}

// Periodic cleanup so the limiter map doesn't grow forever
setInterval(() => {
  const now = Date.now()
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt < now) buckets.delete(key)
  }
}, 60 * 60 * 1000).unref?.()
