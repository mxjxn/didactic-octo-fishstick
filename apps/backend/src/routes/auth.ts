import { Router, Request, Response } from 'express'
import { prisma } from '@farcaster-risk/database'
import {
  AccountUser,
  createSession,
  nextNumId,
  rateLimit,
  SESSION_COOKIE,
  setSessionCookie,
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

// Who am I? (401 when no session — the signed-out web client shows the gate)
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

// Identity bridge — THE sign-in path, Hypersnap-only.
// Embedded (miniapp context): the client supplies its FID via SDK context and
// this keys/creates the account. Plain browser: the dev/test gate posts an
// FID here until consumer Hypersnap clients ship. DEV TRUST LEVEL: a raw
// client-sent FID is impersonation by design — harden with the signed HS
// handshake (protobuf + ed25519 + signer check over HTTPS) before treating
// it as real security.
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
