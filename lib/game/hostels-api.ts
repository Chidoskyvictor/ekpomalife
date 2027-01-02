import { apiGet, apiPatch, apiPost, apiPut } from '@/lib/api/client'
import type { ApiFail } from '@/lib/api/errors'
import { apiUrl } from '@/lib/game/api'

/** Hostels + hostel group chat — mirrors backend/src/routes/hostels.ts */

export const CHAT_MESSAGE_MAX = 500

export type HostelSummary = { id: string; name: string; members: number }
export type HostelSearchHit = HostelSummary & { exact: boolean }

export type ChatSender = {
  userId: string
  /** Present on chat messages. */
  username?: string
  displayName: string
  /** look = the player's character appearance (drawn as their face picture) */
  avatar: { color: string; emoji: string | null; look?: unknown; support?: boolean; image?: string }
}

export type ChatMessage = {
  id: string
  chatId: string
  /** sticker: body = sticker id · invite: body = host username · visit: body = visited username · money: body = naira amount · game: body = JSON {matchId, game, stake} */
  kind: 'text' | 'system' | 'sticker' | 'invite' | 'visit' | 'money' | 'game' | 'nudge' | 'bae' | 'voice' | 'photo' | 'deleted'
  body: string
  createdAt: string
  sender: ChatSender | null
  mine: boolean
  /** The quoted message when this is a reply (older servers don't send it). */
  replyTo?: { id: string; name: string; text: string; kind: ChatMessage['kind'] } | null
  /** One reaction per player (older servers don't send it). */
  reactions?: ChatReaction[]
}

export type ChatReaction = { emoji: string; userId: string; username: string }
/** Tick markers for your own messages: id <= delivered → ✓✓ grey, id <= read → ✓✓ blue. */
export type ReceiptMarkers = { delivered: string; read: string }

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const

export type PlayerCard = ChatSender & { username: string }

export type ChatSummary = {
  id: string
  kind: 'hostel' | 'direct'
  /** Hostel name, or the other player's name in a direct chat. */
  title: string
  hostelId: string | null
  peer: PlayerCard | null
  /** When the other player in a direct chat was last active (online = within 5 minutes). */
  peerLastSeen?: string | null
  pinned: boolean
  /** You blocked the other player (direct chats). */
  blocked?: boolean
  unread: number
  lastMessage: ChatMessage | null
}

export type Neighbour = ChatSender & { joinedAt: string; isMe: boolean }

export function searchHostels(q: string) {
  return apiGet<{ ok: true; normalized: string; results: HostelSearchHit[]; exactMatch: boolean }>(
    `/hostels/search?q=${encodeURIComponent(q)}`,
  )
}

export function fetchMyHostel() {
  return apiGet<{ ok: true; hostel: HostelSummary | null; chatId: string | null }>('/hostels/me')
}

/** 409 HOSTEL_EXISTS / SIMILAR_EXISTS carries the hostel(s) to join instead. */
export type HostelExistsFail = ApiFail & { matches?: HostelSummary[] }

export function createHostel(name: string) {
  return apiPost<{ ok: true; hostel: HostelSummary; created: true }>('/hostels', { name }) as Promise<
    { ok: true; hostel: HostelSummary; created: true } | HostelExistsFail
  >
}

export const isHostelExists = (fail: ApiFail): fail is HostelExistsFail =>
  fail.code === 'HOSTEL_EXISTS' || fail.code === 'SIMILAR_EXISTS'

export function joinHostel(id: string) {
  return apiPost<{ ok: true; hostel: HostelSummary; chatId: string }>(`/hostels/${encodeURIComponent(id)}/join`, {})
}

export function leaveHostel() {
  return apiPost<{ ok: true }>('/hostels/leave', {})
}

export function fetchNeighbours(hostelId: string) {
  return apiGet<{ ok: true; neighbours: Neighbour[] }>(`/hostels/${encodeURIComponent(hostelId)}/members`)
}

export function fetchChats() {
  return apiGet<{ ok: true; chats: ChatSummary[]; unread: number }>('/chats')
}

/** "Message someone: @user" */
export function searchPlayers(q: string) {
  return apiGet<{ ok: true; players: PlayerCard[] }>(`/players/search?q=${encodeURIComponent(q)}`)
}

/** Find or start the direct chat with another player. */
export function openDirectChat(userId: string) {
  return apiPost<{ ok: true; chat: ChatSummary }>('/chats/direct', { userId })
}

export function fetchChatUnread() {
  return apiGet<{ ok: true; unread: number }>('/chats/unread')
}

export function fetchMessages(chatId: string, cursor: { before?: string; after?: string } = {}) {
  const query = new URLSearchParams()
  if (cursor.before) query.set('before', cursor.before)
  if (cursor.after) query.set('after', cursor.after)
  const qs = query.toString()
  return apiGet<{ ok: true; messages: ChatMessage[]; hasMore: boolean; receipts?: ReceiptMarkers; typing?: PlayerCard[] }>(
    `/chats/${encodeURIComponent(chatId)}/messages${qs ? `?${qs}` : ''}`,
  )
}

/** For you only, or for everyone (your own messages, within 2 days). */
export function deleteChatMessage(messageId: string, scope: 'me' | 'everyone') {
  return apiPost<{ ok: true }>(`/chats/messages/${encodeURIComponent(messageId)}/delete`, { scope })
}

/** Delete a whole chat from your side; the other player keeps theirs. */
export function clearChat(chatId: string) {
  return apiPost<{ ok: true }>(`/chats/${encodeURIComponent(chatId)}/clear`, {})
}

export function pinChat(chatId: string, on: boolean) {
  return apiPost<{ ok: true }>(`/chats/${encodeURIComponent(chatId)}/pin`, { on })
}

/** Tell the others in the chat you are (or are no longer) typing. */
export function sendTyping(chatId: string, on: boolean) {
  return apiPost<{ ok: true }>(`/chats/${encodeURIComponent(chatId)}/typing`, { on })
}

export function sendChatMessage(
  chatId: string,
  body: string,
  kind: 'text' | 'sticker' | 'invite' | 'visit' = 'text',
  replyTo?: string | null,
) {
  return apiPost<{ ok: true; message: ChatMessage }>(`/chats/${encodeURIComponent(chatId)}/messages`, {
    body,
    kind,
    ...(replyTo ? { replyTo: Number(replyTo) } : {}),
  })
}

/** Reactions on messages from `from` on, plus the tick markers (polled while a chat is open). */
export function fetchChatSync(chatId: string, from: string) {
  return apiGet<{ ok: true; reactions: Record<string, ChatReaction[]>; receipts: ReceiptMarkers; photos?: Record<string, string>; deleted?: string[] }>(
    `/chats/${encodeURIComponent(chatId)}/sync?from=${encodeURIComponent(from)}`,
  )
}

export function reactToMessage(messageId: string, emoji: string) {
  return apiPut<{ ok: true; reactions: ChatReaction[] }>(`/chats/messages/${encodeURIComponent(messageId)}/reaction`, { emoji })
}

export function clearMessageReaction(messageId: string) {
  return apiPost<{ ok: true; reactions: ChatReaction[] }>(`/chats/messages/${encodeURIComponent(messageId)}/reaction/clear`, {})
}

export function fetchChatSettings() {
  return apiGet<{ ok: true; readReceipts: boolean }>('/chats/settings')
}

export function saveChatSettings(readReceipts: boolean) {
  return apiPatch<{ ok: true; readReceipts: boolean }>('/chats/settings', { readReceipts })
}

/** Send naira to the other player in a direct chat (₦100 – ₦500,000). */
export const TRANSFER_MIN = 100
/** No upper limit: you can send up to your whole balance. */
export const TRANSFER_MAX = Number.MAX_SAFE_INTEGER

export function sendChatMoney(chatId: string, amount: number) {
  return apiPost<{ ok: true; message: ChatMessage; cash: number; version: number }>(
    `/chats/${encodeURIComponent(chatId)}/money`,
    { amount },
  )
}

export type HostCard = {
  userId: string
  username: string
  displayName: string
  appearance: unknown
  lodgingId: string | null
}

/** Name + look of the player whose place you are visiting. */
export function fetchHostCard(username: string) {
  return apiGet<{ ok: true; host: HostCard }>(`/players/by-username/${encodeURIComponent(username)}/home`)
}

export function markChatRead(chatId: string, seq: string) {
  return apiPost<{ ok: true }>(`/chats/${encodeURIComponent(chatId)}/read`, { seq: Number(seq) })
}

export function reportChatMessage(messageId: string, reason?: string) {
  return apiPost<{ ok: true }>(`/chats/messages/${encodeURIComponent(messageId)}/report`, reason ? { reason } : {})
}

export type HostelApiFail = ApiFail

/** Send a recorded voice note: the raw audio is the body, its length and waveform ride in the query. */
export async function sendChatVoice(
  chatId: string,
  audio: Blob,
  ms: number,
  peaks: number[],
  replyTo?: string | null,
): Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string }> {
  const query = new URLSearchParams({ ms: String(Math.round(ms)), peaks: peaks.map((p) => p.toFixed(2)).join(',') })
  if (replyTo) query.set('replyTo', replyTo)
  try {
    const res = await fetch(`${apiUrl()}/chats/${encodeURIComponent(chatId)}/voice?${query}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      body: audio,
      signal: AbortSignal.timeout(30_000),
    })
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: ChatMessage; error?: string }
    if (res.ok && data.ok && data.message) return { ok: true, message: data.message }
    return { ok: false, error: data.error ?? 'Couldn’t send the voice note.' }
  } catch {
    return { ok: false, error: 'No connection. The voice note wasn’t sent.' }
  }
}

/** Send a view-once photo (already shrunk): the raw image is the body, its size rides in the query. */
export async function sendChatPhoto(
  chatId: string,
  photo: Blob,
  w: number,
  h: number,
): Promise<{ ok: true; message: ChatMessage } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${apiUrl()}/chats/${encodeURIComponent(chatId)}/photo?w=${w}&h=${h}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': photo.type || 'image/webp' },
      body: photo,
      signal: AbortSignal.timeout(45_000),
    })
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: ChatMessage; error?: string }
    if (res.ok && data.ok && data.message) return { ok: true, message: data.message }
    return { ok: false, error: data.error ?? 'Couldn’t send the photo.' }
  } catch {
    return { ok: false, error: 'No connection. The photo wasn’t sent.' }
  }
}

/** Open a photo (once): returns a one-time link to fetch it from. */
export async function openChatPhoto(
  messageId: string,
): Promise<{ ok: true; url: string; username: string } | { ok: false; error: string; code?: string }> {
  try {
    const res = await fetch(`${apiUrl()}/chats/photos/${encodeURIComponent(messageId)}/open`, { method: 'POST', credentials: 'include' })
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; username?: string; error?: string; code?: string }
    if (res.ok && data.ok && data.url) return { ok: true, url: data.url, username: data.username ?? '' }
    return { ok: false, error: data.error ?? 'Couldn’t open the photo.', code: data.code }
  } catch {
    return { ok: false, error: 'No connection. Try again.' }
  }
}

export function reportChatPhoto(messageId: string) {
  return apiPost<{ ok: true }>(`/chats/photos/${encodeURIComponent(messageId)}/report`, {})
}

const voiceUrls = new Map<string, { at: number; url: Promise<string | null> }>()
/** Signed R2 links last 10 minutes on the server; refresh a little before that. */
const VOICE_LINK_REUSE_MS = 8 * 60 * 1000

/** Old way (and development without R2): download through the API once, play from a blob: URL. */
const viaApi = (messageId: string) =>
  fetch(`${apiUrl()}/chats/voice/${encodeURIComponent(messageId)}`, { credentials: 'include' })
    .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : null))
    .catch(() => null)

/**
 * A playable URL for a voice note: a short-lived signed link straight to R2 storage, so the audio
 * never goes through our server (saves its bandwidth). Falls back to the API download.
 */
export function voiceNoteUrl(messageId: string): Promise<string | null> {
  const cached = voiceUrls.get(messageId)
  if (cached && Date.now() - cached.at < VOICE_LINK_REUSE_MS) return cached.url
  const url = fetch(`${apiUrl()}/chats/voice/${encodeURIComponent(messageId)}/link`, { credentials: 'include' })
    .then(async (res) => {
      if (!res.ok) return viaApi(messageId)
      const data = (await res.json()) as { ok?: boolean; url?: string | null }
      return data.ok && data.url ? data.url : viaApi(messageId)
    })
    .catch(() => viaApi(messageId))
  url.then((u) => {
    if (!u) voiceUrls.delete(messageId)
  })
  voiceUrls.set(messageId, { at: Date.now(), url })
  return url
}
