import { Request, Response, NextFunction } from 'express'
import { NeynarAPIClient } from '@neynar/nodejs-sdk'

const NEYNAR_API_KEY = process.env.NEYNAR_API_KEY || ''
const neynarClient = NEYNAR_API_KEY ? new NeynarAPIClient(NEYNAR_API_KEY) : null

declare global {
  namespace Express {
    interface Request {
      farcasterFid?: number
    }
  }
}

/**
 * Auth middleware for Farcaster miniapp.
 *
 * Flow:
 * 1. If `trustedData.messageBytes` is in the body → validate via Neynar API → extract fid
 * 2. If no trustedData (dev/guest mode) → fall back to `body.farcasterFid` with console warning
 * 3. Attach `req.farcasterFid` for downstream handlers
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const trustedData = req.body?.trustedData
    const messageBytes = trustedData?.messageBytes

    if (messageBytes && neynarClient) {
      // Validate frame action via Neynar
      const validated = await neynarClient.validateFrameAction(messageBytes)
      if (!validated || !validated.valid || !validated.action?.interactor) {
        return res.status(401).json({ error: 'Invalid frame action' })
      }
      req.farcasterFid = validated.action.interactor.fid
    } else if (req.body?.farcasterFid !== undefined) {
      // Dev/guest fallback — no frame signature
      console.warn(`[auth] No trustedData, using body.farcasterFid=${req.body.farcasterFid}`)
      req.farcasterFid = Number(req.body.farcasterFid)
    } else if (req.query?.farcasterFid !== undefined) {
      // GET requests pass fid as query param (dev mode)
      console.warn(`[auth] No trustedData, using query.farcasterFid=${req.query.farcasterFid}`)
      req.farcasterFid = Number(req.query.farcasterFid)
    } else {
      return res.status(401).json({ error: 'Authentication required: provide trustedData.messageBytes or farcasterFid' })
    }

    next()
  } catch (error) {
    console.error('[auth] Validation error:', error)
    return res.status(401).json({ error: 'Frame validation failed' })
  }
}
