import { Request, Response, NextFunction } from 'express'
import { SESSION_COOKIE, parseCookies, getSessionUser, AccountUser } from '../services/accounts'

declare global {
  namespace Express {
    interface Request {
      user?: AccountUser
    }
  }
}

/**
 * Session-cookie auth.
 *
 * 1. Read the httpOnly `netsiege_session` cookie → sha256 → Session row → user.
 * 2. No cookie / expired → 401.
 *
 * Account creation happens at POST /api/auth/guest (web) or
 * POST /api/auth/miniapp (embedded-app identity bridge). The old
 * body/query `farcasterFid` fallback is gone — it let anyone claim any
 * fid, and every standalone visitor collapsed into the same dev user.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE]
    if (token) {
      const user = await getSessionUser(token)
      if (user) {
        req.user = user
        return next()
      }
    }
    return res.status(401).json({ error: 'Authentication required' })
  } catch (error) {
    console.error('[auth] Session lookup failed:', error)
    return res.status(401).json({ error: 'Authentication failed' })
  }
}
