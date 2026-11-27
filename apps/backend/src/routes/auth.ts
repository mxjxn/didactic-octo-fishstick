import { Router, Request, Response } from 'express'
import { prisma } from '@farcaster-risk/database'
import {
  AccountUser,
  createGuestAccount,
  createSession,
  normalizeRecoveryCode,
  nextNumId,
  rateLimit,
  SESSION_COOKIE,
  setSessionCookie,
  sha256hex,
  toAccountUser,
  validateDisplayName,
  parseCookies,
  destroySession,
} from '../services/accounts'
import { requireAuth } from '../middleware/auth'

const router = Router()

function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for']
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim()
  return req.socket.remoteAddress || 'unknown'
}

function unauthorized(res: Response): void {
  res.status(401).json({ error: 'Authentication required' })
}

// Create a guest account — the zero-friction web entry point.
// Returns the recovery code ONCE; it is stored only as a hash.
router.post('/guest', async (req, res) => {
  try {
    const rl = rateLimit(`guest:${clientIp(req)}`, 10, 60 * 60 * 1000)
    if (!rl.ok) {
      return res.status(429).json({ error: `Too many accounts from this network — try again in ${Math.ceil(rl.retryInSec / 60)} minutes` })
    }

    // Optional preferred name; fall back to a generated one
    let name: string | undefined
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      const check = validateDisplayName(req.body.name)
      if (!check.ok) return res.status(400).json({ error: check.error })
      name = check.name
      if (await prisma.user.findFirst({ where: { username: name }, select: { id: true } })) {
        name = undefined // taken — fall back to a generated name
      }
    }

    const { user, recoveryCode } = await createGuestAccount()
    if (name) {
      await prisma.user.update({ where: { id: user.id }, data: { username: name } })
      user.username = name
    }
    const token = await createSession(user.id)
    setSessionCookie(res, token)
    res.json({ user, recoveryCode })
  } catch (error) {
    console.error('Error creating guest account:', error)
    res.status(500).json({ error: 'Failed to create account' })
  }
})

// Who am I? (401 when no session — the client then provisions a guest)
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user })
})

// Change display name
router.post('/name', requireAuth, async (req, res) => {
  try {
    const raw = typeof req.body?.name === 'string' ? req.body.name : ''
    const check = validateDisplayName(raw)
    if (!check.ok) return res.status(400).json({ error: check.error })

    const clash = await prisma.user.findFirst({
      where: { username: check.name, id: { not: req.user!.id } },
      select: { id: true },
    })
    if (clash) return res.status(409).json({ error: 'That name is taken — pick another' })

    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: { username: check.name },
    })
    res.json({ user: toAccountUser(updated) })
  } catch (error) {
    console.error('Error renaming account:', error)
    res.status(500).json({ error: 'Failed to rename' })
  }
})

// Exchange a recovery code for a session (lost cookie / new device).
// The code is reusable — for guests it is effectively their password.
router.post('/recover', async (req, res) => {
  try {
    const rl = rateLimit(`recover:${clientIp(req)}`, 5, 60 * 60 * 1000)
    if (!rl.ok) {
      return res.status(429).json({ error: 'Too many recovery attempts — try again later' })
    }
    const code = normalizeRecoveryCode(typeof req.body?.code === 'string' ? req.body.code : '')
    if (code.length !== 12) return res.status(400).json({ error: 'Invalid recovery code' })

    const user = await prisma.user.findUnique({ where: { recoveryCodeHash: sha256hex(code) } })
    if (!user) return res.status(400).json({ error: 'Invalid recovery code' })

    const token = await createSession(user.id)
    setSessionCookie(res, token)
    res.json({ user: toAccountUser(user) })
  } catch (error) {
    console.error('Error recovering account:', error)
    res.status(500).json({ error: 'Recovery failed' })
  }
})

// Identity bridge for the embedded (miniapp) client. Same trust level as the
// old unvalidated body.farcasterFid path it replaces — the signed HS
// handshake will harden this when Hypersnap lands. Creates or reuses the
// account keyed by fid and attaches a session cookie.
router.post('/miniapp', async (req, res) => {
  try {
    const rl = rateLimit(`miniapp:${clientIp(req)}`, 20, 60 * 60 * 1000)
    if (!rl.ok) return res.status(429).json({ error: 'Too many requests' })

    const fid = Number(req.body?.fid)
    if (!Number.isInteger(fid) || fid <= 0) {
      return res.status(400).json({ error: 'Invalid miniapp identity' })
    }
    const rawName = typeof req.body?.username === 'string' ? req.body.username : `Player${fid}`
    const check = validateDisplayName(rawName)
    const username = check.ok ? check.name : `Player${fid}`

    let user = await prisma.user.findUnique({ where: { farcasterFid: fid } })
    if (!user) {
      user = await prisma.user.create({
        data: { farcasterFid: fid, username, numId: await nextNumId() },
      })
    } else if (user.username !== username) {
      user = await prisma.user.update({ where: { id: user.id }, data: { username } })
    }
    const token = await createSession(user.id)
    setSessionCookie(res, token)
    res.json({ user: toAccountUser(user) })
  } catch (error) {
    console.error('Error in miniapp auth:', error)
    res.status(500).json({ error: 'Miniapp auth failed' })
  }
})

// Log out: drop the cookie and delete the session row
router.post('/logout', async (req, res) => {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE]
  if (token) await destroySession(token)
  res.clearCookie(SESSION_COOKIE, { path: '/' })
  res.json({ ok: true })
})

export default router
