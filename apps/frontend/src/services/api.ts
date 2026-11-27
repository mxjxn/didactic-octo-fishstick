import axios from 'axios'
import { GameState, ActivityEntry } from '../types'

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

// In Farcaster frames, auth middleware extracts fid from trustedData.
// In standalone dev mode, we pass farcasterFid as fallback.
let devFid = 0
export function setDevFid(fid: number) { devFid = fid }

export interface LobbyGame extends GameState {
  inviteCode: string
  creatorFid: number
}

export const apiClient = {
  async createGame(farcasterFid: number): Promise<LobbyGame> {
    const response = await axios.post(`${API_BASE_URL}/games`, { farcasterFid })
    return response.data
  },

  // One-tap solo game: create + fill with bots + start (short timer)
  async quickStartBotGame(farcasterFid: number, botCount = 2): Promise<LobbyGame> {
    const response = await axios.post(`${API_BASE_URL}/games/quick-start`, { farcasterFid, botCount })
    return response.data
  },

  async listOpenGames(): Promise<LobbyGame[]> {
    const response = await axios.get(`${API_BASE_URL}/games/open`)
    return response.data
  },

  async joinGame(farcasterFid: number, gameIdOrCode: string): Promise<LobbyGame> {
    const response = await axios.post(`${API_BASE_URL}/games/${gameIdOrCode}/join`, { farcasterFid })
    return response.data
  },

  async startGame(gameId: string, farcasterFid: number): Promise<GameState> {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/start`, { farcasterFid })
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
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // Reset current turn to its starting snapshot (undo this turn's actions)
  async resetTurn(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/reset-turn`, {
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // Resign from the game (you become inactive; turn rotates past you)
  async resign(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/resign`, {
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // Fortify: move armies between owned connected territories
  async fortify(gameId: string, fromTerritoryId: string, toTerritoryId: string, armies: number) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/fortify`, {
      fromTerritoryId,
      toTerritoryId,
      armies,
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // Occupy: after conquering, move extra armies from the attacker into the won territory
  async occupy(gameId: string, fromTerritoryId: string, toTerritoryId: string, armies: number) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/occupy`, {
      fromTerritoryId,
      toTerritoryId,
      armies,
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // End turn — auth determines player
  async endTurn(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/end-turn`, {
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // Advance phase within a turn (placement→attack, attack→fortify)
  async advancePhase(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/advance-phase`, {
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // Place armies during placement/reinforcement phase
  async placeArmies(gameId: string, territoryId: string, armies: number) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/place-armies`, {
      territoryId,
      armies,
      ...(devFid ? { farcasterFid: devFid } : {})
    })
    return response.data
  },

  // Add bot to waiting game (creator only)
  async addBot(gameId: string) {
    const response = await axios.post(`${API_BASE_URL}/games/${gameId}/add-bot`, {
      ...(devFid ? { farcasterFid: devFid } : {})
    })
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
  async getMyGames(farcasterFid: number): Promise<LobbyGame[]> {
    const response = await axios.get(`${API_BASE_URL}/games/mine`, {
      params: { farcasterFid }
    })
    return response.data
  }
}
