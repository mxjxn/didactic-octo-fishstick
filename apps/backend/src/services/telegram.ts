import crypto from 'crypto'
import { prisma } from '@farcaster-risk/database'
import { nextNumId, validateDisplayName } from './accounts'

// Telegram identity layer (Phase 0 of the Telegram port — see the graph page
// "NetSiege Telegram Port"). Two jobs:
//
//  1. validateInitData — HMAC-SHA256 verification of Telegram WebApp initData
//     per the official spec, with the bot token as the secret. The ONLY
//     trustworthy field is the `user` JSON; everything else is client input.
//     auth_date freshness is enforced (24h) — Telegram regenerates initData on
//     every app launch, so a stale blob is suspicious.
//
//  2. ensureTelegramUser — map a validated Telegram user to a User row keyed
//     by telegramId (BigInt: TG ids exceed signed 32-bit). numId stays the
//     stable player key the game logic sees; farcasterFid stays null for
//     Telegram-born accounts.
//
// Group feed (Phase 3) shares this file: sendTelegramMessage posts the thin
// turn-handoff feed into the chat a game was created from. Fire-and-forget,
// inert + logged when TELEGRAM_BOT_TOKEN is unset.

export type TelegramInitUser = {
  id: number
  first_name?: string
  last_name?: string
  username?: string
  photo_url?: string
}

const INIT_DATA_MAX_AGE_MS = 24 * 60 * 60 * 1000

export function validateInitData(
  initData: string,
  botToken: string,
): TelegramInitUser | null {
  if (!initData || !botToken) return null

  let params: URLSearchParams
  try {
    params = new URLSearchParams(initData)
  } catch {
    return null
  }

  const hash = params.get('hash')
  if (!hash) return null

  // data_check_string: every field except hash, sorted by key, k=v joined by \n
  const pairs: string[] = []
  for (const [key, value] of params.entries()) {
    if (key === 'hash') continue
    pairs.push(`${key}=${value}`)
  }
  pairs.sort()
  const dataCheckString = pairs.join('\n')

  // secret_key = HMAC_SHA256(key="WebAppData", data=bot_token)
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest()
  const computed = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex')

  const a = Buffer.from(computed, 'utf8')
  const b = Buffer.from(hash.toLowerCase(), 'utf8')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null

  // Freshness — auth_date is unix seconds
  const authDate = Number(params.get('auth_date'))
  if (!Number.isFinite(authDate) || authDate <= 0) return null
  if (Date.now() - authDate * 1000 > INIT_DATA_MAX_AGE_MS) return null

  // The user blob is the identity payload
  const rawUser = params.get('user')
  if (!rawUser) return null
  try {
    const user = JSON.parse(rawUser) as TelegramInitUser
    if (!user || typeof user.id !== 'number' || !Number.isInteger(user.id) || user.id <= 0) {
      return null
    }
    return user
  } catch {
    return null
  }
}

// Find-or-create the User row for a validated Telegram identity.
export async function ensureTelegramUser(tg: TelegramInitUser) {
  const telegramId = BigInt(tg.id)
  const existing = await prisma.user.findUnique({ where: { telegramId } })

  const rawName =
    (typeof tg.username === 'string' && tg.username.trim()) ||
    [tg.first_name, tg.last_name].filter(Boolean).join(' ').trim() ||
    `Player${tg.id}`
  const check = validateDisplayName(rawName)
  const safeName = check.ok ? check.name : `Player${tg.id}`

  if (!existing) {
    return prisma.user.create({
      data: { telegramId, username: safeName, numId: await nextNumId() },
    })
  }
  if (existing.username !== safeName) {
    return prisma.user.update({ where: { id: existing.id }, data: { username: safeName } })
  }
  return existing
}

// --- Thin group feed (Phase 3) ---

// Invite deep link: opens the registered BotFather mini app straight into the
// invite preview (startapp carries the invite code; the app routes it through
// the same preview flow as /g/CODE — never auto-join). Null when
// TELEGRAM_APP_URL is unset so callers fall back to their web invite links.
export function telegramInviteLink(inviteCode: string): string | null {
  const base = process.env.TELEGRAM_APP_URL
  if (!base) return null
  return `${base.replace(/\/+$/, '')}?startapp=${encodeURIComponent(inviteCode)}`
}

let feedTokenMissingLogged = false

export async function sendTelegramMessage(chatId: bigint | string, text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) {
    if (!feedTokenMissingLogged) {
      console.log('[tgfeed] TELEGRAM_BOT_TOKEN unset — group feed inert')
      feedTokenMissingLogged = true
    }
    return
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId.toString(), text }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      console.error(`[tgfeed] sendMessage ${res.status}: ${body.slice(0, 200)}`)
    }
  } catch (err) {
    console.error('[tgfeed] sendMessage failed:', err)
  }
}
