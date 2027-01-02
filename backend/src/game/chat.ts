import type { PoolClient } from 'pg'
import { pool } from '../db.js'
import { createId } from '../ids.js'
import { applyCash } from './game-state.js'
import { liveSpaceMoneyBlock } from './spaces-money.js'
import { isStickerId } from './stickers.js'
import { cleanPeaks, parseVoiceBody, voiceContentType, voiceExt, VOICE_MAX_BYTES, VOICE_MAX_MS, VOICE_MIN_MS } from './voice-rules.js'
import { getVoice, putVoice, signedVoiceUrl, VOICE_LINK_SECONDS, voiceEnabled } from './voice-store.js'
import { deletePhoto, getPhoto, photosEnabled, putPhoto } from './photo-store.js'
import { randomBytes } from 'node:crypto'
import { setTyping, typersIn } from './chat-typing.js'
import {
  isoDaysAgo,
  PHOTO_HOLD_MS,
  PHOTO_MAX_BYTES,
  PHOTO_REPORT_DAYS,
  PHOTO_TOKEN_MS,
  PHOTO_UNOPENED_DAYS,
  photoBody,
  photoContentType,
  publicPhotoState,
  sniffPhoto,
  type PhotoStatus,
} from './photo-rules.js'
import {
  canInteractWith,
  isReactionEmoji,
  quotePreview,
  receiptMarkers,
  replyError,
  type ReceiptMarkers,
} from './chat-rules.js'

/** Group chat (hostel chats today). Message ids are the `seq` column, sent as strings. */

export const CHAT_MESSAGE_MAX = 500
export const CHAT_PAGE_SIZE = 50
/** Messages per user per minute, across all chats. */
export const CHAT_RATE_PER_MIN = 10

export type ChatSender = {
  userId: string
  /** Set on chat messages (invites link to this player's place). */
  username?: string
  displayName: string
  /** look = the player's character appearance (for their face picture) */
  avatar: { color: string; emoji: string | null; look?: unknown; support?: boolean; image?: string }
}

/** text · system ("X joined") · sticker (body = sticker id) · invite (body = host username) · visit (body = visited username) · money (body = naira amount) */
export type MessageKind = 'text' | 'system' | 'sticker' | 'invite' | 'visit' | 'money' | 'game' | 'nudge' | 'bae' | 'voice' | 'photo' | 'deleted'

/** Naira you can send in one go from a direct chat: at least ₦100, no upper limit (only your balance). */
export const TRANSFER_MIN = 100
export const TRANSFER_MAX = Number.MAX_SAFE_INTEGER
/** Money sends per user per minute (on top of the general chat rate). */
export const TRANSFER_RATE_PER_MIN = 5

export type ChatMessage = {
  id: string
  chatId: string
  kind: MessageKind
  body: string
  createdAt: string
  /** Null for system messages. */
  sender: ChatSender | null
  mine: boolean
  /** The message this one quotes (name + one line), if it is a reply. */
  replyTo: { id: string; name: string; text: string; kind: MessageKind } | null
  /** One reaction per player; the app groups them into chips. */
  reactions: ChatReaction[]
}

export type ChatReaction = { emoji: string; userId: string; username: string }

export type PlayerCard = ChatSender & { username: string }

export type ChatSummary = {
  id: string
  kind: 'hostel' | 'direct'
  /** Hostel name, or the other player's display name for direct chats. */
  title: string
  hostelId: string | null
  /** The other player in a direct chat. */
  peer: PlayerCard | null
  /** When the other player in a direct chat was last active (online = within 5 minutes). */
  peerLastSeen?: string | null
  /** Hostel chats are always pinned to the top of Messages; players can pin people too. */
  pinned: boolean
  /** You blocked the other player (direct chats). */
  blocked?: boolean
  unread: number
  lastMessage: ChatMessage | null
}

type Fail = { ok: false; status: number; code: string; error: string }
const fail = (status: number, code: string, error: string): Fail => ({ ok: false, status, code, error })

type MessageRow = {
  seq: string
  chat_id: string
  kind: MessageKind
  body: string
  created_at: Date
  sender_id: string | null
  username: string | null
  display_name: string | null
  avatar_color: string | null
  avatar_emoji: string | null
  appearance?: unknown
  is_support?: boolean | null
  reply_id?: string | null
  reply_kind?: MessageKind | null
  reply_body?: string | null
  reply_name?: string | null
  photo_status?: PhotoStatus | null
}

const MESSAGE_SELECT = `
  SELECT m.seq::text AS seq, m.chat_id,
         CASE WHEN m.deleted_at IS NOT NULL THEN 'deleted' ELSE m.kind END AS kind,
         CASE WHEN m.deleted_at IS NOT NULL THEN '' ELSE m.body END AS body, m.created_at, m.sender_id, u.username,
         u.username AS display_name, u.is_support,
         pp.avatar_color, pp.avatar_emoji,
         (SELECT c.appearance FROM characters c WHERE c.user_id = m.sender_id LIMIT 1) AS appearance,
         q.seq::text AS reply_id,
         CASE WHEN q.deleted_at IS NOT NULL THEN 'deleted' ELSE q.kind END AS reply_kind,
         CASE WHEN q.deleted_at IS NOT NULL THEN '' ELSE q.body END AS reply_body, qu.username AS reply_name,
         (SELECT p.status FROM chat_photos p WHERE p.message_seq = m.seq) AS photo_status
  FROM chat_messages m
  LEFT JOIN users u ON u.id = m.sender_id
  LEFT JOIN player_profiles pp ON pp.user_id = m.sender_id
  LEFT JOIN chat_messages q ON q.seq = m.reply_to
  LEFT JOIN users qu ON qu.id = q.sender_id`

/** What one player sees: not the messages they reported or deleted for themselves, nor a chat's history before they deleted it. */
const VISIBLE_TO = (param: string) =>
  `NOT EXISTS (SELECT 1 FROM chat_reports r WHERE r.message_seq = m.seq AND r.reporter_id = ${param})
   AND NOT EXISTS (SELECT 1 FROM chat_hidden h WHERE h.message_seq = m.seq AND h.user_id = ${param})
   AND m.seq > COALESCE((SELECT v.cleared_seq FROM chat_members v WHERE v.chat_id = m.chat_id AND v.user_id = ${param}), 0)`

/** A photo message's body (size) plus its public state: sent / opened / expired. Never the object key. */
function photoBodyWithState(body: string, status: PhotoStatus): string {
  let v: { w?: number; h?: number } = {}
  try {
    v = JSON.parse(body) as { w?: number; h?: number }
  } catch {
    // keep defaults
  }
  return JSON.stringify({ w: v.w ?? 100, h: v.h ?? 100, state: publicPhotoState(status) })
}

function toMessage(row: MessageRow, viewerId: string, reactions: ChatReaction[] = []): ChatMessage {
  return {
    id: row.seq,
    chatId: row.chat_id,
    kind: row.kind,
    body: row.kind === 'photo' ? photoBodyWithState(row.body, row.photo_status ?? 'sent') : row.body,
    createdAt: row.created_at.toISOString(),
    sender:
      row.kind === 'system' || !row.sender_id
        ? null
        : {
            userId: row.sender_id,
            username: row.username ?? undefined,
            displayName: row.display_name ?? 'Player',
            avatar: { color: row.avatar_color ?? '#3d9ad6', emoji: row.avatar_emoji, look: row.appearance ?? null, ...supportAvatar(row.is_support) },
          },
    mine: row.sender_id === viewerId,
    replyTo: row.reply_id
      ? {
          id: row.reply_id,
          name: row.reply_name ?? 'Player',
          text: quotePreview(row.reply_kind ?? 'text', row.reply_body ?? ''),
          kind: row.reply_kind ?? 'text',
        }
      : null,
    reactions,
  }
}

/** Reactions for a set of messages, grouped by message id (oldest reaction first). */
async function loadReactions(seqs: string[]): Promise<Map<string, ChatReaction[]>> {
  const out = new Map<string, ChatReaction[]>()
  if (seqs.length === 0) return out
  const rows = await pool.query<{ message_id: string; emoji: string; user_id: string; username: string }>(
    `SELECT r.message_id::text AS message_id, r.emoji, r.user_id, u.username
     FROM chat_reactions r JOIN users u ON u.id = r.user_id
     WHERE r.message_id = ANY($1::bigint[]) ORDER BY r.created_at`,
    [seqs],
  )
  for (const row of rows.rows) {
    const list = out.get(row.message_id) ?? []
    list.push({ emoji: row.emoji, userId: row.user_id, username: row.username })
    out.set(row.message_id, list)
  }
  return out
}

async function toMessages(rows: MessageRow[], viewerId: string): Promise<ChatMessage[]> {
  const reactions = await loadReactions(rows.map((row) => row.seq))
  return rows.map((row) => toMessage(row, viewerId, reactions.get(row.seq) ?? []))
}

// —— Used by hostels.ts inside its transactions ——

export async function createHostelChat(client: PoolClient, hostelId: string, title: string): Promise<string> {
  const id = createId()
  await client.query(`INSERT INTO chats (id, kind, hostel_id, title) VALUES ($1, 'hostel', $2, $3)`, [
    id,
    hostelId,
    title.slice(0, 80),
  ])
  return id
}

export async function chatIdForHostel(client: PoolClient | typeof pool, hostelId: string): Promise<string | null> {
  const found = await client.query<{ id: string }>(`SELECT id FROM chats WHERE hostel_id = $1`, [hostelId])
  return found.rows[0]?.id ?? null
}

/** Join starts at the newest message, so a new member isn't buried in old unread. */
export async function addChatMember(client: PoolClient, chatId: string, userId: string) {
  await client.query(
    `INSERT INTO chat_members (chat_id, user_id, last_read_seq, last_delivered_seq, shared_read_seq)
     VALUES ($1, $2, COALESCE((SELECT MAX(seq) FROM chat_messages WHERE chat_id = $1), 0),
             COALESCE((SELECT MAX(seq) FROM chat_messages WHERE chat_id = $1), 0),
             COALESCE((SELECT MAX(seq) FROM chat_messages WHERE chat_id = $1), 0))
     ON CONFLICT (chat_id, user_id) DO NOTHING`,
    [chatId, userId],
  )
}

export async function removeChatMember(client: PoolClient, chatId: string, userId: string) {
  await client.query(`DELETE FROM chat_members WHERE chat_id = $1 AND user_id = $2`, [chatId, userId])
}

export async function postSystemMessage(client: PoolClient, chatId: string, body: string) {
  await client.query(`INSERT INTO chat_messages (chat_id, sender_id, kind, body) VALUES ($1, NULL, 'system', $2)`, [
    chatId,
    body.slice(0, CHAT_MESSAGE_MAX),
  ])
}

// —— Player-facing ——

export async function isMember(chatId: string, userId: string) {
  const found = await pool.query(`SELECT 1 FROM chat_members WHERE chat_id = $1 AND user_id = $2`, [chatId, userId])
  return (found.rowCount ?? 0) > 0
}

const UNREAD_SQL = `
  SELECT COUNT(*)::int FROM chat_messages m
  WHERE m.chat_id = cm.chat_id AND m.seq > cm.last_read_seq AND m.deleted_at IS NULL
    AND (m.sender_id IS NULL OR m.sender_id <> cm.user_id)
    AND ${VISIBLE_TO('cm.user_id')}`

type PlayerRow = {
  user_id: string
  username: string
  display_name: string
  avatar_color: string | null
  avatar_emoji: string | null
  appearance?: unknown
  is_support?: boolean | null
}

/** True when the other person in this direct chat is the Support account. */
async function peerIsSupport(chatId: string, userId: string): Promise<boolean> {
  const found = await pool.query(
    `SELECT 1 FROM chat_members cm JOIN users u ON u.id = cm.user_id
     WHERE cm.chat_id = $1 AND cm.user_id <> $2 AND u.is_support`,
    [chatId, userId],
  )
  return found.rows.length > 0
}
const SUPPORT_NO = 'Support is for messages only — it can’t be visited, invited or paid.'

/** The Support account: a real picture (not a character face) and a verified tick. */
const SUPPORT_IMAGE = '/support-avatar.png'
const supportAvatar = (isSupport: boolean | null | undefined) => (isSupport ? { support: true, image: SUPPORT_IMAGE } : {})

const toPlayerCard = (row: PlayerRow): PlayerCard => ({
  userId: row.user_id,
  username: row.username,
  displayName: row.display_name,
  avatar: { color: row.avatar_color ?? '#3d9ad6', emoji: row.avatar_emoji, look: row.appearance ?? null, ...supportAvatar(row.is_support) },
})

/**
 * Hostel chat pinned first, then conversations by newest message. Direct chats only show
 * once someone has said something (opening a chat and leaving doesn't clutter their list).
 */
export async function listChats(userId: string): Promise<ChatSummary[]> {
  await markAllDelivered(userId)
  const rows = await pool.query<
    {
      id: string
      kind: 'hostel' | 'direct'
      title: string
      hostel_id: string | null
      unread: number
      last_seq: string | null
      last_seen_at: Date | null
      pinned: boolean
      blocked: boolean
    } & Partial<PlayerRow>
  >(
    `SELECT c.id, c.kind, c.title, c.hostel_id, cm.pinned_at IS NOT NULL AS pinned,
            EXISTS (SELECT 1 FROM player_blocks pb WHERE pb.blocker_id = cm.user_id AND pb.blocked_id = peer.user_id) AS blocked, (${UNREAD_SQL}) AS unread, last.seq AS last_seq,
            peer.user_id, peer.username, peer.display_name, peer.avatar_color, peer.avatar_emoji, peer.appearance, peer.is_support, peer.last_seen_at
     FROM chat_members cm
     JOIN chats c ON c.id = cm.chat_id
     LEFT JOIN LATERAL (SELECT MAX(seq)::text AS seq FROM chat_messages WHERE chat_id = c.id) last ON true
     LEFT JOIN LATERAL (
       SELECT u.id AS user_id, u.username, u.username AS display_name, u.is_support,
              pp.avatar_color, pp.avatar_emoji,
              (SELECT c.appearance FROM characters c WHERE c.user_id = u.id LIMIT 1) AS appearance,
              (SELECT MAX(s.last_seen_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen_at
       FROM chat_members other
       JOIN users u ON u.id = other.user_id
       LEFT JOIN player_profiles pp ON pp.user_id = u.id
       WHERE c.kind = 'direct' AND other.chat_id = c.id AND other.user_id <> cm.user_id
       LIMIT 1
     ) peer ON true
     WHERE cm.user_id = $1 AND (c.kind = 'hostel' OR last.seq::bigint > cm.cleared_seq)
     ORDER BY (c.kind = 'hostel') DESC, (cm.pinned_at IS NOT NULL) DESC, last.seq::bigint DESC NULLS LAST, c.created_at DESC
     LIMIT 100`,
    [userId],
  )
  const chats: ChatSummary[] = []
  for (const row of rows.rows) {
    const last = await pool.query<MessageRow>(
      `${MESSAGE_SELECT} WHERE m.chat_id = $1 AND ${VISIBLE_TO('$2')} ORDER BY m.seq DESC LIMIT 1`,
      [row.id, userId],
    )
    const peer = row.kind === 'direct' && row.user_id ? toPlayerCard(row as PlayerRow) : null
    chats.push({
      id: row.id,
      kind: row.kind,
      title: peer ? peer.displayName : row.title,
      hostelId: row.hostel_id,
      peer,
      peerLastSeen: peer && row.last_seen_at ? new Date(row.last_seen_at).toISOString() : null,
      pinned: row.kind === 'hostel' || row.pinned,
      blocked: row.blocked,
      unread: row.unread,
      lastMessage: last.rows[0] ? toMessage(last.rows[0], userId) : null,
    })
  }
  return chats
}

export const PLAYER_SEARCH_LIMIT = 10

/** "Message someone: @user" — players whose username (or display name) starts with q. */
export async function searchPlayers(userId: string, rawQuery: string): Promise<PlayerCard[]> {
  const q = rawQuery.trim().replace(/^@+/, '').toLowerCase()
  if (q.length < 2 || !/^[a-z0-9_ .'-]+$/.test(q)) return []
  const prefix = `${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`
  const rows = await pool.query<PlayerRow>(
    `SELECT u.id AS user_id, u.username, u.username AS display_name, u.is_support,
            pp.avatar_color, pp.avatar_emoji,
            (SELECT c.appearance FROM characters c WHERE c.user_id = u.id LIMIT 1) AS appearance
     FROM users u
     LEFT JOIN player_profiles pp ON pp.user_id = u.id
     WHERE u.id <> $1
       AND (u.is_support OR EXISTS (SELECT 1 FROM characters c WHERE c.user_id = u.id))
       AND LOWER(u.username) LIKE $2
     ORDER BY (LOWER(u.username) = $3) DESC, LENGTH(u.username), u.username
     LIMIT $4`,
    [userId, prefix, q, PLAYER_SEARCH_LIMIT],
  )
  return rows.rows.map(toPlayerCard)
}

/** Find or start the one direct chat between two players. */
export async function openDirectChat(
  userId: string,
  otherUserId: string,
): Promise<{ ok: true; chat: ChatSummary } | Fail> {
  if (otherUserId === userId) return fail(400, 'SELF', 'That’s you — pick someone else to message.')
  const other = await pool.query<PlayerRow>(
    `SELECT u.id AS user_id, u.username, u.username AS display_name, u.is_support,
            pp.avatar_color, pp.avatar_emoji,
            (SELECT c.appearance FROM characters c WHERE c.user_id = u.id LIMIT 1) AS appearance
     FROM users u LEFT JOIN player_profiles pp ON pp.user_id = u.id WHERE u.id = $1`,
    [otherUserId],
  )
  const peerRow = other.rows[0]
  if (!peerRow) return fail(404, 'NOT_FOUND', 'That player isn’t around any more.')

  const key = [userId, otherUserId].sort().join(':')
  const client = await pool.connect()
  let chatId: string
  try {
    await client.query('BEGIN')
    await client.query(
      `INSERT INTO chats (id, kind, title, direct_key) VALUES ($1, 'direct', '', $2)
       ON CONFLICT (direct_key) DO NOTHING`,
      [createId(), key],
    )
    const found = await client.query<{ id: string }>(`SELECT id FROM chats WHERE direct_key = $1`, [key])
    chatId = found.rows[0]!.id
    for (const member of [userId, otherUserId]) {
      await client.query(
        `INSERT INTO chat_members (chat_id, user_id) VALUES ($1, $2) ON CONFLICT (chat_id, user_id) DO NOTHING`,
        [chatId, member],
      )
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }

  const peer = toPlayerCard(peerRow)
  return {
    ok: true,
    chat: { id: chatId, kind: 'direct', title: peer.displayName, hostelId: null, peer, pinned: false, unread: 0, lastMessage: null },
  }
}

/** The chat list / unread poll means this player's app has the newest messages (grey double tick for senders). */
async function markAllDelivered(userId: string) {
  await pool.query(
    `UPDATE chat_members cm
     SET last_delivered_seq = (SELECT MAX(seq) FROM chat_messages WHERE chat_id = cm.chat_id)
     WHERE cm.user_id = $1
       AND cm.last_delivered_seq < COALESCE((SELECT MAX(seq) FROM chat_messages WHERE chat_id = cm.chat_id), 0)`,
    [userId],
  )
}

export async function unreadTotal(userId: string): Promise<number> {
  await markAllDelivered(userId)
  const result = await pool.query<{ total: number }>(
    `SELECT COALESCE(SUM((${UNREAD_SQL})), 0)::int AS total FROM chat_members cm WHERE cm.user_id = $1`,
    [userId],
  )
  return result.rows[0]?.total ?? 0
}

/**
 * Page of messages, oldest first. No cursor → latest page. `before` → older page (scroll up).
 * `after` → anything newer (polling while the chat is open).
 */
export async function getMessages(
  userId: string,
  chatId: string,
  cursor: { before?: number; after?: number; limit?: number },
): Promise<{ ok: true; messages: ChatMessage[]; hasMore: boolean; receipts: ReceiptMarkers; typing: PlayerCard[] } | Fail> {
  if (!(await isMember(chatId, userId))) return fail(403, 'NOT_MEMBER', 'Join this hostel to see its chat.')
  const limit = Math.min(Math.max(cursor.limit ?? CHAT_PAGE_SIZE, 1), CHAT_PAGE_SIZE)

  if (cursor.after != null) {
    const rows = await pool.query<MessageRow>(
      `${MESSAGE_SELECT} WHERE m.chat_id = $1 AND m.seq > $2 AND ${VISIBLE_TO('$3')}
       ORDER BY m.seq ASC LIMIT 100`,
      [chatId, cursor.after, userId],
    )
    const messages = await toMessages(rows.rows, userId)
    await markDelivered(userId, chatId, messages.at(-1)?.id)
    return { ok: true, messages, hasMore: false, receipts: await getReceipts(userId, chatId), typing: await typingIn(userId, chatId) }
  }

  const params: unknown[] = [chatId, userId, limit + 1]
  let older = ''
  if (cursor.before != null) {
    params.push(cursor.before)
    older = `AND m.seq < $4`
  }
  const rows = await pool.query<MessageRow>(
    `${MESSAGE_SELECT} WHERE m.chat_id = $1 ${older} AND ${VISIBLE_TO('$2')}
     ORDER BY m.seq DESC LIMIT $3`,
    params,
  )
  const hasMore = rows.rows.length > limit
  const page = rows.rows.slice(0, limit).reverse()
  const messages = await toMessages(page, userId)
  await markDelivered(userId, chatId, messages.at(-1)?.id)
  return { ok: true, messages, hasMore, receipts: await getReceipts(userId, chatId), typing: await typingIn(userId, chatId) }
}

/** The other players typing in this chat (at most 3). Only asks the database when someone is. */
async function typingIn(userId: string, chatId: string): Promise<PlayerCard[]> {
  const ids = typersIn(chatId, userId).slice(0, 3)
  if (ids.length === 0) return []
  const rows = await pool.query<PlayerRow>(
    `SELECT u.id AS user_id, u.username, u.username AS display_name, u.is_support,
            pp.avatar_color, pp.avatar_emoji,
            (SELECT c.appearance FROM characters c WHERE c.user_id = u.id LIMIT 1) AS appearance
     FROM users u LEFT JOIN player_profiles pp ON pp.user_id = u.id WHERE u.id = ANY($1)`,
    [ids],
  )
  return rows.rows.map(toPlayerCard)
}

export async function noteTyping(userId: string, chatId: string, on: boolean): Promise<{ ok: true } | Fail> {
  if (!(await isMember(chatId, userId))) return fail(403, 'NOT_MEMBER', 'You are not in this chat.')
  setTyping(chatId, userId, on)
  return { ok: true }
}

/** The viewer's app has fetched messages up to `seq` (the grey double tick for their senders). */
async function markDelivered(userId: string, chatId: string, seq: string | undefined) {
  if (!seq) return
  await pool.query(
    `UPDATE chat_members SET last_delivered_seq = GREATEST(last_delivered_seq, $3) WHERE chat_id = $1 AND user_id = $2`,
    [chatId, userId, seq],
  )
}

export async function getReadReceiptsPref(userId: string): Promise<boolean> {
  const found = await pool.query<{ read_receipts: boolean }>(`SELECT read_receipts FROM chat_prefs WHERE user_id = $1`, [userId])
  return found.rows[0]?.read_receipts ?? true
}

export async function setReadReceiptsPref(userId: string, on: boolean): Promise<void> {
  await pool.query(
    `INSERT INTO chat_prefs (user_id, read_receipts) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET read_receipts = EXCLUDED.read_receipts, updated_at = NOW()`,
    [userId, on],
  )
}

/** Tick markers for the viewer's own messages in this chat (everyone else in it, see receiptMarkers). */
export async function getReceipts(userId: string, chatId: string): Promise<ReceiptMarkers> {
  const others = await pool.query<{ delivered: string; read: string }>(
    `SELECT last_delivered_seq::text AS delivered, shared_read_seq::text AS read
     FROM chat_members WHERE chat_id = $1 AND user_id <> $2`,
    [chatId, userId],
  )
  return receiptMarkers(
    others.rows.map((row) => ({ delivered: Number(row.delivered), read: Number(row.read) })),
    await getReadReceiptsPref(userId),
  )
}

/** Live bits for the open chat: reactions on messages from `from` on, plus the tick markers. */
export async function getChatSync(
  userId: string,
  chatId: string,
  from: number,
): Promise<{ ok: true; reactions: Record<string, ChatReaction[]>; receipts: ReceiptMarkers; photos: Record<string, string>; deleted: string[] } | Fail> {
  if (!(await isMember(chatId, userId))) return fail(403, 'NOT_MEMBER', 'You are not in this chat.')
  const seqs = await pool.query<{ seq: string }>(
    `SELECT seq::text AS seq FROM chat_messages WHERE chat_id = $1 AND seq >= $2 ORDER BY seq LIMIT 200`,
    [chatId, from],
  )
  const reactions = await loadReactions(seqs.rows.map((row) => row.seq))
  const photoRows = await pool.query<{ seq: string; status: PhotoStatus }>(
    `SELECT message_seq::text AS seq, status FROM chat_photos WHERE chat_id = $1 AND message_seq >= $2`,
    [chatId, from],
  )
  const photos = Object.fromEntries(photoRows.rows.map((r) => [r.seq, publicPhotoState(r.status)]))
  const gone = await pool.query<{ seq: string }>(
    `SELECT seq::text AS seq FROM chat_messages WHERE chat_id = $1 AND seq >= $2 AND deleted_at IS NOT NULL ORDER BY seq DESC LIMIT 200`,
    [chatId, from],
  )
  return { ok: true, reactions: Object.fromEntries(reactions), receipts: await getReceipts(userId, chatId), photos, deleted: gone.rows.map((r) => r.seq) }
}

/** Set (or replace) your one reaction on a message. Members only; not on system / nudge lines. */
export async function setReaction(userId: string, seq: number, emoji: string): Promise<{ ok: true; reactions: ChatReaction[] } | Fail> {
  if (!isReactionEmoji(emoji)) return fail(400, 'BAD_EMOJI', 'Pick one of the reactions.')
  const found = await pool.query<{ chat_id: string; kind: string }>(`SELECT chat_id, CASE WHEN deleted_at IS NOT NULL THEN 'deleted' ELSE kind END AS kind FROM chat_messages WHERE seq = $1`, [seq])
  const message = found.rows[0]
  if (!message || !(await isMember(message.chat_id, userId))) return fail(404, 'NOT_FOUND', 'Message not found.')
  if (!canInteractWith(message.kind)) return fail(400, 'NOT_REACTABLE', 'You can’t react to that.')
  await pool.query(
    `INSERT INTO chat_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3)
     ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = NOW()`,
    [seq, userId, emoji],
  )
  return { ok: true, reactions: (await loadReactions([String(seq)])).get(String(seq)) ?? [] }
}

/** Remove your reaction (no-op if you have none). */
export async function clearReaction(userId: string, seq: number): Promise<{ ok: true; reactions: ChatReaction[] } | Fail> {
  const found = await pool.query<{ chat_id: string }>(`SELECT chat_id FROM chat_messages WHERE seq = $1`, [seq])
  const message = found.rows[0]
  if (!message || !(await isMember(message.chat_id, userId))) return fail(404, 'NOT_FOUND', 'Message not found.')
  await pool.query(`DELETE FROM chat_reactions WHERE message_id = $1 AND user_id = $2`, [seq, userId])
  return { ok: true, reactions: (await loadReactions([String(seq)])).get(String(seq)) ?? [] }
}

/** Blocking works both ways: neither player can message the other in their direct chat. */
async function blockedFail(userId: string, chatId: string): Promise<Fail | null> {
  const found = await pool.query<{ mine: boolean }>(
    `SELECT b.blocker_id = $2 AS mine FROM chats c
     JOIN chat_members other ON other.chat_id = c.id AND other.user_id <> $2
     JOIN player_blocks b ON (b.blocker_id = $2 AND b.blocked_id = other.user_id) OR (b.blocker_id = other.user_id AND b.blocked_id = $2)
     WHERE c.id = $1 AND c.kind = 'direct' ORDER BY mine DESC LIMIT 1`,
    [chatId, userId],
  )
  const row = found.rows[0]
  if (!row) return null
  return fail(403, 'BLOCKED', row.mine ? 'You blocked this player. Unblock them to send a message.' : 'You can’t message this player.')
}

async function chatKindOf(chatId: string) {
  const found = await pool.query<{ kind: 'hostel' | 'direct' }>(`SELECT kind FROM chats WHERE id = $1`, [chatId])
  return found.rows[0]?.kind ?? null
}

async function insertMessage(
  client: PoolClient | typeof pool,
  userId: string,
  chatId: string,
  kind: MessageKind,
  body: string,
  replyTo: number | null = null,
) {
  const inserted = await client.query<{ seq: string }>(
    `INSERT INTO chat_messages (chat_id, sender_id, kind, body, reply_to) VALUES ($1, $2, $3, $4, $5) RETURNING seq::text AS seq`,
    [chatId, userId, kind, body, replyTo],
  )
  const seq = inserted.rows[0]!.seq
  setTyping(chatId, userId, false)
  await client.query(
    `UPDATE chat_members SET last_read_seq = GREATEST(last_read_seq, $3), last_delivered_seq = GREATEST(last_delivered_seq, $3)
     WHERE chat_id = $1 AND user_id = $2`,
    [chatId, userId, seq],
  )
  return seq
}

/**
 * Send a text, a sticker (`rawBody` = sticker id) or a "come over" invite (direct chats only;
 * the body is filled with the sender's username so the other player can visit).
 */
export async function sendMessage(
  userId: string,
  chatId: string,
  rawBody: string,
  kind: 'text' | 'sticker' | 'invite' | 'visit' = 'text',
  replyTo?: number | null,
): Promise<{ ok: true; message: ChatMessage } | Fail> {
  let body = rawBody.replace(/\r\n/g, '\n').trim()
  if (kind === 'sticker' && !isStickerId(body)) return fail(400, 'BAD_STICKER', 'Pick a sticker from the list.')
  if (kind === 'text') {
    if (!body) return fail(400, 'EMPTY', 'Type a message first.')
    if (body.length > CHAT_MESSAGE_MAX) {
      return fail(400, 'TOO_LONG', `Keep it under ${CHAT_MESSAGE_MAX} characters.`)
    }
  }
  if (!(await isMember(chatId, userId))) return fail(403, 'NOT_MEMBER', 'Join this hostel to chat.')
  const blocked = await blockedFail(userId, chatId)
  if (blocked) return blocked
  if (replyTo != null) {
    const original = await pool.query<{ chat_id: string; kind: string }>(`SELECT chat_id, CASE WHEN deleted_at IS NOT NULL THEN 'deleted' ELSE kind END AS kind FROM chat_messages WHERE seq = $1`, [replyTo])
    const problem = replyError(original.rows[0], chatId)
    if (problem) return fail(400, 'BAD_REPLY', problem)
  }
  if (kind === 'invite') {
    if ((await chatKindOf(chatId)) !== 'direct') return fail(400, 'DIRECT_ONLY', 'Invites work in one-to-one chats.')
    if (await peerIsSupport(chatId, userId)) return fail(403, 'SUPPORT_NO', SUPPORT_NO)
    const me = await pool.query<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [userId])
    body = me.rows[0]?.username ?? ''
  }
  if (kind === 'visit') {
    // "You visited @x" / "@you visited your place" — the body is the visited player's username
    if ((await chatKindOf(chatId)) !== 'direct') return fail(400, 'DIRECT_ONLY', 'Visits work in one-to-one chats.')
    if (await peerIsSupport(chatId, userId)) return fail(403, 'SUPPORT_NO', SUPPORT_NO)
    const peer = await pool.query<{ username: string }>(
      `SELECT u.username FROM chat_members cm JOIN users u ON u.id = cm.user_id WHERE cm.chat_id = $1 AND cm.user_id <> $2`,
      [chatId, userId],
    )
    body = peer.rows[0]?.username ?? ''
  }

  const recent = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM chat_messages
     WHERE sender_id = $1 AND created_at > NOW() - INTERVAL '1 minute'`,
    [userId],
  )
  if ((recent.rows[0]?.n ?? 0) >= CHAT_RATE_PER_MIN) {
    return fail(429, 'SLOW_DOWN', 'You’re sending messages quickly — wait a moment and try again.')
  }

  const seq = await insertMessage(pool, userId, chatId, kind, body, replyTo ?? null)
  const row = await pool.query<MessageRow>(`${MESSAGE_SELECT} WHERE m.seq = $1`, [seq])
  return { ok: true, message: toMessage(row.rows[0]!, userId) }
}

/** A recorded voice note: the audio goes to storage, the message holds its key, length and waveform. */
export async function sendVoice(
  userId: string,
  chatId: string,
  audio: Buffer,
  contentType: string | undefined,
  ms: number,
  peaks: unknown,
  replyTo?: number | null,
): Promise<{ ok: true; message: ChatMessage } | Fail> {
  if (!voiceEnabled()) return fail(503, 'VOICE_OFF', 'Voice notes are not available yet.')
  const ext = voiceExt(contentType)
  if (!ext) return fail(400, 'BAD_AUDIO', 'That recording format is not supported.')
  if (!audio.length || audio.length > VOICE_MAX_BYTES) return fail(400, 'BAD_AUDIO', 'That voice note is too long.')
  if (!Number.isFinite(ms) || ms < VOICE_MIN_MS) return fail(400, 'TOO_SHORT', 'Hold the mic a little longer.')
  if (!(await isMember(chatId, userId))) return fail(403, 'NOT_MEMBER', 'Join this hostel to chat.')
  const blocked = await blockedFail(userId, chatId)
  if (blocked) return blocked
  if (replyTo != null) {
    const original = await pool.query<{ chat_id: string; kind: string }>(`SELECT chat_id, CASE WHEN deleted_at IS NOT NULL THEN 'deleted' ELSE kind END AS kind FROM chat_messages WHERE seq = $1`, [replyTo])
    const problem = replyError(original.rows[0], chatId)
    if (problem) return fail(400, 'BAD_REPLY', problem)
  }
  const recent = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM chat_messages
     WHERE sender_id = $1 AND created_at > NOW() - INTERVAL '1 minute'`,
    [userId],
  )
  if ((recent.rows[0]?.n ?? 0) >= CHAT_RATE_PER_MIN) {
    return fail(429, 'SLOW_DOWN', 'You’re sending messages quickly — wait a moment and try again.')
  }
  const key = `voice/${chatId}/${createId()}.${ext}`
  try {
    await putVoice(key, audio, (contentType ?? '').split(';')[0]!.trim())
  } catch {
    return fail(502, 'UPLOAD_FAILED', 'Couldn’t send the voice note. Try again.')
  }
  const body = JSON.stringify({ key, ms: Math.min(Math.round(ms), VOICE_MAX_MS), peaks: cleanPeaks(peaks) })
  const seq = await insertMessage(pool, userId, chatId, 'voice', body, replyTo ?? null)
  const row = await pool.query<MessageRow>(`${MESSAGE_SELECT} WHERE m.seq = $1`, [seq])
  return { ok: true, message: toMessage(row.rows[0]!, userId) }
}

/** The audio of a voice note, for a member of its chat only. */
export async function voiceAudioFor(
  userId: string,
  seq: string,
): Promise<{ ok: true; audio: Buffer; contentType: string } | Fail> {
  if (!/^\d{1,18}$/.test(seq)) return fail(404, 'NOT_FOUND', 'Voice note not found.')
  const row = await pool.query<{ chat_id: string; kind: string; body: string }>(
    `SELECT chat_id, kind, body FROM chat_messages WHERE seq = $1 AND deleted_at IS NULL`,
    [seq],
  )
  const msg = row.rows[0]
  if (!msg || msg.kind !== 'voice') return fail(404, 'NOT_FOUND', 'Voice note not found.')
  if (!(await isMember(msg.chat_id, userId))) return fail(403, 'NOT_MEMBER', 'You’re not in this chat.')
  const voice = parseVoiceBody(msg.body)
  const audio = voice ? await getVoice(voice.key) : null
  if (!voice || !audio) return fail(404, 'NOT_FOUND', 'Voice note not found.')
  return { ok: true, audio, contentType: voiceContentType(voice.key) }
}

/**
 * A signed R2 link to a voice note, for a member of its chat only: the phone plays it straight from
 * R2 so the audio never passes through this server. `url: null` (no R2, development) means use the
 * audio route instead.
 */
export async function voiceLinkFor(userId: string, seq: string): Promise<{ ok: true; url: string | null; expiresIn: number } | Fail> {
  if (!/^\d{1,18}$/.test(seq)) return fail(404, 'NOT_FOUND', 'Voice note not found.')
  const row = await pool.query<{ chat_id: string; kind: string; body: string }>(
    `SELECT chat_id, kind, body FROM chat_messages WHERE seq = $1 AND deleted_at IS NULL`,
    [seq],
  )
  const msg = row.rows[0]
  if (!msg || msg.kind !== 'voice') return fail(404, 'NOT_FOUND', 'Voice note not found.')
  if (!(await isMember(msg.chat_id, userId))) return fail(403, 'NOT_MEMBER', 'You’re not in this chat.')
  const voice = parseVoiceBody(msg.body)
  if (!voice) return fail(404, 'NOT_FOUND', 'Voice note not found.')
  return { ok: true, url: await signedVoiceUrl(voice.key), expiresIn: VOICE_LINK_SECONDS }
}

/** Quick actions players do to each other in person (Say Hello, Gist, Joke, Compliment). */
export const NUDGE_KINDS = ['hello', 'gist', 'joke', 'compliment', 'date'] as const

/**
 * A slim "@x said Hello" notice in the direct chat (no editing, swiping or replying), so a quick action
 * done in person still reaches the other player if they missed it. Starts the chat if needed.
 */
export async function postNudge(fromUserId: string, toUserId: string, kind: string) {
  if (!(NUDGE_KINDS as readonly string[]).includes(kind) || fromUserId === toUserId) return
  const opened = await openDirectChat(fromUserId, toUserId)
  if (!opened.ok) return
  await insertMessage(pool, fromUserId, opened.chat.id, 'nudge', kind)
}

/**
 * A small "challenged you to a game" note in the direct chat between two players
 * (body = JSON: { matchId, game, stake }). Starts the chat if they've never talked.
 */
export async function postGameNotice(fromUserId: string, toUserId: string, body: string) {
  const opened = await openDirectChat(fromUserId, toUserId)
  if (!opened.ok) return
  await insertMessage(pool, fromUserId, opened.chat.id, 'game', body)
}

/**
 * Send naira to the other player in a direct chat. Both wallets move in one transaction
 * (rows locked in a fixed order), each gets a ledger line, and a "money" message lands in the chat.
 */
export async function sendMoney(
  userId: string,
  chatId: string,
  amount: number,
): Promise<{ ok: true; message: ChatMessage; cash: number; version: number } | Fail> {
  if (!Number.isInteger(amount) || amount < TRANSFER_MIN || amount > TRANSFER_MAX) {
    return fail(400, 'BAD_AMOUNT', `Send at least ₦${TRANSFER_MIN.toLocaleString()}.`)
  }
  if ((await chatKindOf(chatId)) !== 'direct') return fail(400, 'DIRECT_ONLY', 'You can only send money in a one-to-one chat.')
  if (!(await isMember(chatId, userId))) return fail(403, 'NOT_MEMBER', 'You are not in this chat.')
  const blocked = await blockedFail(userId, chatId)
  if (blocked) return blocked
  if (await peerIsSupport(chatId, userId)) return fail(403, 'SUPPORT_NO', SUPPORT_NO)

  const senderIsSupport = (await pool.query(`SELECT 1 FROM users WHERE id = $1 AND is_support`, [userId])).rows.length > 0
  if (senderIsSupport) return sendSupportMoney(userId, chatId, amount)

  const recent = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM chat_messages
     WHERE sender_id = $1 AND kind = 'money' AND created_at > NOW() - INTERVAL '1 minute'`,
    [userId],
  )
  if ((recent.rows[0]?.n ?? 0) >= TRANSFER_RATE_PER_MIN) {
    return fail(429, 'SLOW_DOWN', 'Easy — wait a minute before sending more money.')
  }

  const people = await pool.query<{ user_id: string; character_id: string; username: string }>(
    `SELECT cm.user_id, c.id AS character_id, u.username
     FROM chat_members cm
     JOIN users u ON u.id = cm.user_id
     JOIN characters c ON c.user_id = cm.user_id
     JOIN game_state g ON g.character_id = c.id
     WHERE cm.chat_id = $1`,
    [chatId],
  )
  const me = people.rows.find((row) => row.user_id === userId)
  const peer = people.rows.find((row) => row.user_id !== userId)
  if (!me) return fail(409, 'NO_WALLET', 'Finish setting up your character first.')
  if (!peer) return fail(409, 'PEER_NO_WALLET', 'They can’t receive money yet.')
  const inSpace = await liveSpaceMoneyBlock([userId, peer.user_id])
  if (inSpace) return fail(409, 'IN_LIVE_SPACE', inSpace)

  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    // Lock both wallets in id order so two people paying each other at once can't deadlock
    await client.query(
      `SELECT character_id FROM game_state WHERE character_id = ANY($1::text[]) ORDER BY character_id FOR UPDATE`,
      [[me.character_id, peer.character_id]],
    )
    const out = await applyCash(client, me.character_id, -amount, `Sent to @${peer.username}`, 'transfer_out')
    if (!out.ok) {
      await client.query('ROLLBACK')
      return out.error === 'INSUFFICIENT_FUNDS'
        ? fail(400, 'INSUFFICIENT_FUNDS', 'You don’t have that much cash.')
        : fail(409, 'NO_WALLET', 'Finish setting up your character first.')
    }
    const received = await applyCash(client, peer.character_id, amount, `From @${me.username}`, 'transfer_in')
    if (!received.ok) {
      await client.query('ROLLBACK')
      return fail(409, 'PEER_NO_WALLET', 'They can’t receive money yet.')
    }
    const seq = await insertMessage(client, userId, chatId, 'money', String(amount))
    await client.query('COMMIT')
    const row = await pool.query<MessageRow>(`${MESSAGE_SELECT} WHERE m.seq = $1`, [seq])
    return { ok: true, message: toMessage(row.rows[0]!, userId), cash: out.cash, version: out.version }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

/**
 * The Support account pays from an unlimited purse: nothing is taken from it (it has no wallet),
 * the player is credited and gets a ledger line "From @support" plus a money message.
 */
async function sendSupportMoney(
  userId: string,
  chatId: string,
  amount: number,
): Promise<{ ok: true; message: ChatMessage; cash: number; version: number } | Fail> {
  const found = await pool.query<{ character_id: string }>(
    `SELECT c.id AS character_id
     FROM chat_members cm
     JOIN characters c ON c.user_id = cm.user_id
     JOIN game_state g ON g.character_id = c.id
     WHERE cm.chat_id = $1 AND cm.user_id <> $2`,
    [chatId, userId],
  )
  const peer = found.rows[0]
  if (!peer) return fail(409, 'PEER_NO_WALLET', 'They can’t receive money yet.')
  const me = await pool.query<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [userId])
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query(`SELECT character_id FROM game_state WHERE character_id = $1 FOR UPDATE`, [peer.character_id])
    const received = await applyCash(client, peer.character_id, amount, `From @${me.rows[0]?.username ?? 'support'}`, 'transfer_in')
    if (!received.ok) {
      await client.query('ROLLBACK')
      return fail(409, 'PEER_NO_WALLET', 'They can’t receive money yet.')
    }
    const seq = await insertMessage(client, userId, chatId, 'money', String(amount))
    await client.query('COMMIT')
    const row = await pool.query<MessageRow>(`${MESSAGE_SELECT} WHERE m.seq = $1`, [seq])
    return { ok: true, message: toMessage(row.rows[0]!, userId), cash: 0, version: 0 }
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

/** Who you'd be visiting: name and look for the room screen. */
export async function getHostCard(username: string) {
  const found = await pool.query<{
    user_id: string
    username: string
    display_name: string
    appearance: unknown
    lodging_id: string | null
  }>(
    `SELECT u.id AS user_id, u.username, u.username AS display_name, c.appearance, c.lodging_id
     FROM users u
     JOIN characters c ON c.user_id = u.id
     LEFT JOIN player_profiles pp ON pp.user_id = u.id
     WHERE LOWER(u.username) = LOWER($1)`,
    [username],
  )
  const row = found.rows[0]
  if (!row) return null
  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    appearance: row.appearance,
    lodgingId: row.lodging_id,
  }
}

/** Opening the chat: unread clears; with read receipts on, your senders see blue ticks too. */
export async function markRead(userId: string, chatId: string, seq: number) {
  const share = await getReadReceiptsPref(userId)
  await pool.query(
    `UPDATE chat_members SET last_read_seq = GREATEST(last_read_seq, $3),
            last_delivered_seq = GREATEST(last_delivered_seq, $3),
            shared_read_seq = CASE WHEN $4::boolean THEN GREATEST(shared_read_seq, $3) ELSE shared_read_seq END
     WHERE chat_id = $1 AND user_id = $2`,
    [chatId, userId, seq, share],
  )
}

export async function reportMessage(
  userId: string,
  seq: number,
  reason: string | undefined,
): Promise<{ ok: true } | Fail> {
  const found = await pool.query<{ chat_id: string; sender_id: string | null; kind: string }>(
    `SELECT chat_id, sender_id, kind FROM chat_messages WHERE seq = $1`,
    [seq],
  )
  const message = found.rows[0]
  if (!message || !(await isMember(message.chat_id, userId))) return fail(404, 'NOT_FOUND', 'Message not found.')
  if (message.kind === 'system') return fail(400, 'SYSTEM', 'That’s a system message.')
  if (message.sender_id === userId) return fail(400, 'OWN_MESSAGE', 'You can’t report your own message.')
  await pool.query(
    `INSERT INTO chat_reports (message_seq, reporter_id, reason) VALUES ($1, $2, $3)
     ON CONFLICT (message_seq, reporter_id) DO NOTHING`,
    [seq, userId, reason?.slice(0, 200) ?? null],
  )
  return { ok: true }
}


// —— View-once photos (direct chats) ——

/**
 * Send a photo: the bytes go to storage under a random key; the message and `chat_photos` hold metadata only.
 * The other player can open it once; see openPhoto.
 */
export async function sendPhoto(
  userId: string,
  chatId: string,
  data: Buffer,
  w: number,
  h: number,
): Promise<{ ok: true; message: ChatMessage } | Fail> {
  if (!photosEnabled()) return fail(503, 'PHOTO_OFF', 'Photos are not available yet.')
  const kind = sniffPhoto(data)
  if (!kind || !data.length || data.length > PHOTO_MAX_BYTES) return fail(400, 'BAD_PHOTO', 'That photo can’t be sent.')
  if ((await chatKindOf(chatId)) !== 'direct') return fail(400, 'DIRECT_ONLY', 'Photos can only be sent in a one-to-one chat.')
  if (!(await isMember(chatId, userId))) return fail(403, 'NOT_MEMBER', 'You are not in this chat.')
  const blocked = await blockedFail(userId, chatId)
  if (blocked) return blocked
  if (await peerIsSupport(chatId, userId)) return fail(403, 'SUPPORT_NO', SUPPORT_NO)
  const recent = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM chat_messages WHERE sender_id = $1 AND created_at > NOW() - INTERVAL '1 minute'`,
    [userId],
  )
  if ((recent.rows[0]?.n ?? 0) >= CHAT_RATE_PER_MIN) return fail(429, 'SLOW_DOWN', 'You’re sending messages quickly — wait a moment and try again.')
  const key = `photo/${randomBytes(18).toString('base64url')}.${kind.ext}`
  try {
    await putPhoto(key, data, kind.type)
  } catch {
    return fail(502, 'UPLOAD_FAILED', 'Couldn’t send the photo. Try again.')
  }
  const seq = await insertMessage(pool, userId, chatId, 'photo', photoBody(w, h))
  await pool.query(`INSERT INTO chat_photos (message_seq, chat_id, sender_id, object_key, bytes) VALUES ($1, $2, $3, $4, $5)`, [
    seq,
    chatId,
    userId,
    key,
    data.length,
  ])
  const row = await pool.query<MessageRow>(`${MESSAGE_SELECT} WHERE m.seq = $1`, [seq])
  return { ok: true, message: toMessage(row.rows[0]!, userId) }
}

/** One-time view links: token -> the bytes, good for one fetch by one player within a minute. */
const viewLinks = new Map<string, { userId: string; data: Buffer; type: string; expires: number }>()
/** Opened photos' bytes, kept in memory only for a few minutes so a report can preserve them (never on disk). */
const heldBytes = new Map<string, { data: Buffer; ext: string; expires: number }>()

function pruneMemory(now = Date.now()) {
  for (const [k, v] of viewLinks) if (v.expires < now) viewLinks.delete(k)
  for (const [k, v] of heldBytes) if (v.expires < now) heldBytes.delete(k)
}

/**
 * The recipient opens a photo: the first call claims it (status -> opened, once), deletes the stored object
 * right away and returns a one-time link. A second call, the sender, or anyone outside the chat gets nothing.
 */
export async function openPhoto(userId: string, seq: string): Promise<{ ok: true; url: string; username: string } | Fail> {
  if (!/^\d{1,18}$/.test(seq)) return fail(404, 'NOT_FOUND', 'Photo not found.')
  const found = await pool.query<{ chat_id: string; sender_id: string; status: PhotoStatus; object_key: string | null }>(
    `SELECT chat_id, sender_id, status, object_key FROM chat_photos WHERE message_seq = $1`,
    [seq],
  )
  const photo = found.rows[0]
  if (!photo || !(await isMember(photo.chat_id, userId))) return fail(404, 'NOT_FOUND', 'Photo not found.')
  if (photo.sender_id === userId) return fail(403, 'OWN_PHOTO', 'You sent this photo — only they can open it.')
  if (photo.status !== 'sent' || !photo.object_key) return fail(410, 'GONE', 'This photo was already opened.')
  const claimed = await pool.query(
    `UPDATE chat_photos SET status = 'opened', opened_at = NOW(), opened_by = $2 WHERE message_seq = $1 AND status = 'sent' RETURNING 1`,
    [seq, userId],
  )
  if (!claimed.rows.length) return fail(410, 'GONE', 'This photo was already opened.')
  let data: Buffer | null = null
  try {
    data = await getPhoto(photo.object_key)
    await deletePhoto(photo.object_key)
  } catch {
    // Storage hiccup before we had the bytes: give the photo back so it can be opened again.
    if (!data) await pool.query(`UPDATE chat_photos SET status = 'sent', opened_at = NULL, opened_by = NULL WHERE message_seq = $1`, [seq])
    return fail(502, 'FETCH_FAILED', 'Couldn’t load the photo. Try again.')
  }
  if (!data) return fail(410, 'GONE', 'This photo is gone.')
  await pool.query(`UPDATE chat_photos SET object_key = NULL WHERE message_seq = $1`, [seq])
  pruneMemory()
  const token = randomBytes(24).toString('base64url')
  const type = photoContentType(photo.object_key)
  viewLinks.set(token, { userId, data, type, expires: Date.now() + PHOTO_TOKEN_MS })
  heldBytes.set(seq, { data, ext: photo.object_key.endsWith('.webp') ? 'webp' : 'jpg', expires: Date.now() + PHOTO_HOLD_MS })
  const who = await pool.query<{ username: string }>(`SELECT username FROM users WHERE id = $1`, [userId])
  return { ok: true, url: `/chats/photos/view/${token}`, username: who.rows[0]?.username ?? '' }
}

/** Redeem a one-time link (deleted on first use, only for the player it was made for). */
export function redeemPhotoLink(userId: string, token: string): { data: Buffer; type: string } | null {
  pruneMemory()
  const link = viewLinks.get(token)
  viewLinks.delete(token)
  if (!link || link.userId !== userId) return null
  return { data: link.data, type: link.type }
}

/**
 * The viewer reports an opened photo. Everything else about a photo is deleted on open, but a reported one is
 * kept hidden for 30 days (if the server still had the bytes) so support can look at it.
 */
export async function reportPhoto(userId: string, seq: string, reason: string | undefined): Promise<{ ok: true; kept: boolean } | Fail> {
  const r = await reportMessage(userId, Number(seq), reason)
  if (!r.ok) return r
  const row = await pool.query<{ status: PhotoStatus }>(`SELECT status FROM chat_photos WHERE message_seq = $1 AND opened_by = $2`, [seq, userId])
  if (!row.rows[0]) return { ok: true, kept: false }
  const held = heldBytes.get(seq)
  heldBytes.delete(seq)
  if (!held || row.rows[0].status !== 'opened') return { ok: true, kept: false }
  const key = `held/${randomBytes(18).toString('base64url')}.${held.ext}`
  try {
    await putPhoto(key, held.data, held.ext === 'webp' ? 'image/webp' : 'image/jpeg')
  } catch {
    return { ok: true, kept: false }
  }
  await pool.query(`UPDATE chat_photos SET status = 'reported', held_key = $2, held_until = NOW() + ($3 || ' days')::interval WHERE message_seq = $1`, [
    seq,
    key,
    String(PHOTO_REPORT_DAYS),
  ])
  return { ok: true, kept: true }
}

/** Scheduled clean-up: unopened photos older than 7 days and reports older than 30 days lose their objects. */
export async function sweepPhotos(now = new Date()): Promise<{ expired: number; purged: number }> {
  let expired = 0
  let purged = 0
  const old = await pool.query<{ message_seq: string; object_key: string | null }>(
    `SELECT message_seq::text, object_key FROM chat_photos WHERE status = 'sent' AND created_at < $1 LIMIT 200`,
    [isoDaysAgo(now, PHOTO_UNOPENED_DAYS)],
  )
  for (const p of old.rows) {
    if (p.object_key) await deletePhoto(p.object_key)
    await pool.query(`UPDATE chat_photos SET status = 'expired', object_key = NULL WHERE message_seq = $1`, [p.message_seq])
    expired++
  }
  const held = await pool.query<{ message_seq: string; held_key: string | null }>(
    `SELECT message_seq::text, held_key FROM chat_photos WHERE status = 'reported' AND held_until < $1 LIMIT 200`,
    [now],
  )
  for (const p of held.rows) {
    if (p.held_key) await deletePhoto(p.held_key)
    await pool.query(`UPDATE chat_photos SET status = 'purged', held_key = NULL WHERE message_seq = $1`, [p.message_seq])
    purged++
  }
  return { expired, purged }
}
