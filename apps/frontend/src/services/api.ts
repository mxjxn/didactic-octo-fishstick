import axios from 'axios'
import { GameState, ActivityEntry } from '../types'

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

// Sessions ride an httpOnly cookie (same-origin), so no tokens are handled
// client-side — every request just carries the cookie automatically.

export interface MeUser {
  id: string
  username: string
  farcasterFid: number | null
  telegramId?: string | null
}

export interface LobbyGame extends GameState {
  inviteCode: string
  creatorUserId?: string
}

// --- Auth / account (Hypersnap-only) ---

export const authClient = {
  // Current session's user (401 when none — the signed-out web client shows the gate)
  async getMe(): Promise<MeUser> {
    const response = await axios.get(`${API_BASE_URL}/auth/me`)
    return response.data.user
  },

  // Change display name
  async setName(name: string): Promise<MeUser> {
    const response = await axios.post(`${API_BASE_URL}/auth/name`, { name })
    return response.data.user
  },

  // Identity bridge — THE sign-in path, Hypersnap-only.
  // Embedded (Quick Auth): the client's signIn action returns a custody-signed
  // SIWF message + signature; the backend verifies the signature against the
  // fid's on-chain custody/auth addresses. Plain browser: the dev/test gate
  // posts an FID here (dev trust) until consumer Hypersnap clients are the norm.
  async quickAuth(message: string, signature: string): Promise<MeUser> {
    const response = await axios.post(`${API_BASE_URL}/auth/miniapp`, { message, signature })
    return response.data.user
  },

  // Dev/test identity (raw FID — dev trust only, plain-browser playtesting)
  async miniapp(fid: number, username?: string): Promise<MeUser> {
    const response = await axios.post(`${API_BASE_URL}/auth/miniapp`, { fid, username })
    return response.data.user
  },

  // Telegram mini app sign-in: initData straight from Telegram.WebApp, HMAC-
  // validated server-side with the bot token. Only non-empty inside Telegram.
  async telegram(initData: string): Promise<MeUser> {
    const response = await axios.post(`${API_BASE_URL}/auth/telegram`, { initData })
    return response.data.user
  },

  // Server-issued sign-in nonce (Quick Auth): single-use, 10-minute TTL
  async nonce(): Promise<string> {
    const response = await axios.get(`${API_BASE_URL}/auth/nonce`)
    return response.data.nonce
  },

  async logout(): Promise<void> {
    await axios.post(`${API_BASE_URL}/auth/logout`)
  },
}

// --- Games (auth via cookie) ---

export const apiClient = {
  async createGame(): Promise<LobbyGame> {
    const response = await axios.post(`${API_BASE_URL}/games`, {})
    return response.data
  },

  // One-tap solo game: create + fill with bots + start (short timer)
  async quickStartBotGame(botCount = 2): Promise<LobbyGame> {
    const response = await axios.post(`${API_BASE_URL}/games/quick-start`, { botCount })
    return response.data
  },

  async listOpenGames(): Promise<LobbyGame[]> {
    const response = await axios.get(`${API_BASE_URL}/games/open`)
    return response.data
  },

  async joinGame(gameIdOrCode: string): Promise<LobbyGame> {
    const response = await axios.post(`${API_BASE_URL}/games/${gameIdOrCode}/join`, {})
    return response.data
  },

  async startGame(gameId: string): Promise<GameState> {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/start`, {})
    return response.data
  },

  async getGame(gameId: string): Promise<GameState> {
    const response = await axios.get(`${API_BASE_URL}/games/${gameId}`)
    return response.data
  },

  // Public lookup by invite code — share-link previews (no join, no auth)
  async getGameByCode(code: string): Promise<LobbyGame> {
    const response = await axios.get(`${API_BASE_URL}/games/by-code/${encodeURIComponent(code)}`)
    return response.data
  },

  // Attack: fromTerritoryId, toTerritoryId, optional attackerDiceCount — auth determines player
  async attack(gameId: string, fromTerritoryId: string, toTerritoryId: string, attackerDiceCount?: number) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/attack`, {
      fromTerritoryId,
      toTerritoryId,
      ...(attackerDiceCount !== undefined ? { attackerDiceCount } : {}),
    })
    return response.data
  },

  // Reset current turn to its starting snapshot (undo this turn's actions)
  async resetTurn(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/reset-turn`, {})
    return response.data
  },

  // Resign from the game (you become inactive; turn rotates past you)
  async resign(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/resign`, {})
    return response.data
  },

  // Fortify: move armies between owned connected territories
  async fortify(gameId: string, fromTerritoryId: string, toTerritoryId: string, armies: number) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/fortify`, {
      fromTerritoryId,
      toTerritoryId,
      armies,
    })
    return response.data
  },

  // Occupy: after conquering, move extra armies from the attacker into the won territory
  async occupy(gameId: string, fromTerritoryId: string, toTerritoryId: string, armies: number) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/occupy`, {
      fromTerritoryId,
      toTerritoryId,
      armies,
    })
    return response.data
  },

  // End turn — auth determines player
  async endTurn(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/end-turn`, {})
    return response.data
  },

  // Advance phase within a turn (placement→attack, attack→fortify)
  async advancePhase(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/advance-phase`, {})
    return response.data
  },

  // Place armies during placement/reinforcement phase
  async placeArmies(gameId: string, territoryId: string, armies: number) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/place-armies`, {
      territoryId,
      armies,
    })
    return response.data
  },

  // Add bot to waiting game (creator only)
  async addBot(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/add-bot`, {})
    return response.data
  },

  // Trigger bot turn manually (also happens automatically server-side)
  async triggerBotTurn(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/bot-turn`)
    return response.data
  },

  // Get activity feed
  async getFeed(gameId: string): Promise<ActivityEntry[]> {
    const response = await axios.get(`${API_BASE_URL}/games/${gameId}/feed`)
    return response.data
  },

  // Get my active/waiting games
  async getMyGames(): Promise<LobbyGame[]> {
    const response = await axios.get(`${API_BASE_URL}/games/mine`)
    return response.data
  }
}
