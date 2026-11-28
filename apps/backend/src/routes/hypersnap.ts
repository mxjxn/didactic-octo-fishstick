// Miniapp registration relay (register.html flow). No secrets live here — the
// browser serializes the app.create body once, we hash it (keccak), the
// custody wallet signs the EIP-712 typed data, and we relay the signed call
// to the node. Only the FID's custody key can produce a signature the node
// accepts, so these routes can't register anything on anyone else's behalf.

import { Router, Request, Response } from 'express'
import { rateLimit } from '../services/accounts'
import { getUserRecord, hashBody, hypersnapNode } from '../services/hypersnap'

const router = Router()

function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for']
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim()
  return req.socket.remoteAddress || 'unknown'
}

// Public user read (same-origin proxy for the registration page's custody
// check — keeps the page off cross-origin haatz calls).
router.get('/user', async (req, res) => {
  const rl = rateLimit(`appuser:${clientIp(req)}`, 60, 60 * 60 * 1000)
  if (!rl.ok) return res.status(429).json({ error: 'Too many requests' })

  const fid = Number(req.query.fid)
  if (!Number.isInteger(fid) || fid <= 0) return res.status(400).json({ error: 'Invalid fid' })

  const user = await getUserRecord(fid)
  if (!user) return res.status(404).json({ error: 'FID not found on Hypersnap' })
  res.json({ user })
})

// keccak256 of the exact serialized app.create body — the wallet signs this
// hash inside the EIP-712 typed data. The page must send the SAME string it
// hashed when it relays the final call.
router.post('/hash', (req, res) => {
  const rl = rateLimit(`apphash:${clientIp(req)}`, 30, 60 * 60 * 1000)
  if (!rl.ok) return res.status(429).json({ error: 'Too many requests' })

  const body = typeof req.body?.body === 'string' ? req.body.body : null
  if (!body || body.length > 32 * 1024) {
    return res.status(400).json({ error: 'Invalid body' })
  }
  res.json({ requestHash: hashBody(body) })
})

// Relay a fully-signed app management op to the node. The page supplies the
// EIP-712 headers + the exact body string; we forward verbatim.
router.post('/relay', async (req, res) => {
  const rl = rateLimit(`apprelay:${clientIp(req)}`, 30, 60 * 60 * 1000)
  if (!rl.ok) return res.status(429).json({ error: 'Too many requests' })

  const { fid, op, signedAt, nonce, signature, body } = req.body as Record<string, unknown>
  const fidNum = Number(fid)
  const isHeader = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length < 300

  if (!Number.isInteger(fidNum) || fidNum <= 0) return res.status(400).json({ error: 'Invalid fid' })
  if (!isHeader(op) || !isHeader(signedAt) || !isHeader(nonce) || !isHeader(signature)) {
    return res.status(400).json({ error: 'Invalid signed headers' })
  }
  if (typeof body !== 'string' || body.length === 0 || body.length > 32 * 1024) {
    return res.status(400).json({ error: 'Invalid body' })
  }

  try {
    const upstream = await fetch(`${hypersnapNode()}/v2/farcaster/frame/app/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Hypersnap-Fid': String(fidNum),
        'X-Hypersnap-Op': op,
        'X-Hypersnap-Signed-At': signedAt,
        'X-Hypersnap-Nonce': nonce,
        'X-Hypersnap-Signature': signature,
      },
      body,
      signal: AbortSignal.timeout(10000),
    })
    const text = await upstream.text()
    res.status(upstream.status).type('json').send(text)
  } catch {
    res.status(502).json({ error: 'Node unreachable' })
  }
})

export default router
