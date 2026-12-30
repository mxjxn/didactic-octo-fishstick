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
import { getUserData, issueNonce, verifyQuickAuth } from '../services/hypersnap'
import { validateInitData, ensureTelegramUser } from '../services/telegram'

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
//
// Two ways in:
//  1. Quick Auth (real security): the miniapp client's signIn action returns a
//     custody-signed SIWF message + signature. We verify the EIP-191 recovery
//     against the fid's on-chain custody/auth addresses via the node's public
//     user read, with a server-issued single-use nonce. Nothing is trusted
//     from the client except the signature itself.
//  2. Dev/test gate (DEV TRUST — raw client-sent FID, impersonation by design):
//     plain-browser playtesting until consumer Hypersnap clients are the norm.
//     Remove before treating accounts as real.
router.get('/nonce', (req, res) => {
  const rl = rateLimit(`nonce:${clientIp(req)}`, 60, 60 * 60 * 1000)
  if (!rl.ok) return res.status(429).json({ error: 'Too many requests' })
  res.json({ nonce: issueNonce() })
})

router.post('/miniapp', async (req, res) => {
  try {
    const rl = rateLimit(`miniapp:${clientIp(req)}`, 20, 60 * 60 * 1000)
    if (!rl.ok) return res.status(429).json({ error: 'Too many requests' })

    let fid: number
    let username: string

    const message = typeof req.body?.message === 'string' ? req.body.message : null
    const signature = typeof req.body?.signature === 'string' ? req.body.signature : null

    if (message && signature) {
      // Quick Auth — verified sign-in
      const verdict = await verifyQuickAuth(message, signature)
      if (!verdict.ok) {
        return res.status(401).json({ error: verdict.error })
      }
      fid = verdict.fid
      const profile = await getUserData(fid)
      username = profile.username || profile.displayName || `Player${fid}`
    } else {
      // Dev/test path — raw FID, dev trust only
      fid = Number(req.body?.fid)
      if (!Number.isInteger(fid) || fid <= 0) {
        return res.status(400).json({ error: 'Invalid miniapp identity' })
      }
      const rawName = typeof req.body?.username === 'string' ? req.body.username : `Player${fid}`
      username = rawName
    }

    const check = validateDisplayName(username)
    const safeName = check.ok ? check.name : `Player${fid}`

    let user = await prisma.user.findUnique({ where: { farcasterFid: fid } })
    if (!user) {
      user = await prisma.user.create({
        data: { farcasterFid: fid, username: safeName, numId: await nextNumId() },
      })
    } else if (user.username !== safeName) {
      user = await prisma.user.update({ where: { id: user.id }, data: { username: safeName } })
    }
    const token = await createSession(user.id)
    setSessionCookie(res, token)
    res.json({ user: toAccountUser(user) })
  } catch (error) {
    console.error('Error in miniapp auth:', error)
    res.status(500).json({ error: 'Miniapp auth failed' })
  }
})

// Telegram mini app sign-in — initData validated server-side (HMAC-SHA256
// with the bot token as secret, auth_date freshness checked). The WebApp only
// carries real initData inside Telegram, so this is the verified path; there
// is no dev-trust fallback here on purpose.
router.post('/telegram', async (req, res) => {
  try {
    const rl = rateLimit(`tgauth:${clientIp(req)}`, 20, 60 * 60 * 1000)
    if (!rl.ok) return res.status(429).json({ error: 'Too many requests' })

    const initData = typeof req.body?.initData === 'string' ? req.body.initData : ''
    const token = process.env.TELEGRAM_BOT_TOKEN || ''
    if (!token) return res.status(503).json({ error: 'Telegram sign-in not configured' })

    const tgUser = validateInitData(initData, token)
    if (!tgUser) return res.status(401).json({ error: 'Invalid Telegram identity' })

    const user = await ensureTelegramUser(tgUser)
    const t = await createSession(user.id)
    setSessionCookie(res, t)
    res.json({ user: toAccountUser(user) })
  } catch (error) {
    console.error('Error in telegram auth:', error)
    res.status(500).json({ error: 'Telegram auth failed' })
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
