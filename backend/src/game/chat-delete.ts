import { pool } from '../db.js'
import { deleteForAllError } from './chat-rules.js'
import { isMember } from './chat.js'
import { deletePhoto } from './photo-store.js'
import { parseVoiceBody } from './voice-rules.js'
import { deleteVoice } from './voice-store.js'

type Result = { ok: true } | { ok: false; status: number; code: string; error: string }
const fail = (status: number, code: string, error: string): Result => ({ ok: false, status, code, error })

/** Delete for me: gone from this player's side only. */
export async function hideMessage(userId: string, seq: number): Promise<Result> {
  const found = await pool.query<{ chat_id: string }>(`SELECT chat_id FROM chat_messages WHERE seq = $1`, [seq])
  const message = found.rows[0]
  if (!message || !(await isMember(message.chat_id, userId))) return fail(404, 'NOT_FOUND', 'Message not found.')
  await pool.query(`INSERT INTO chat_hidden (message_seq, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [seq, userId])
  return { ok: true }
}

/**
 * Delete for everyone: your own message becomes "message deleted" on both sides, and its words, voice note
 * or photo are wiped. If someone had already reported it, the original is kept (hidden) for moderators.
 */
export async function deleteForEveryone(userId: string, seq: number): Promise<Result> {
  const files: (() => Promise<void>)[] = []
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const found = await client.query<{ chat_id: string; sender_id: string | null; kind: string; body: string; created_at: Date; deleted: boolean }>(
      `SELECT chat_id, sender_id, kind, body, created_at, deleted_at IS NOT NULL AS deleted FROM chat_messages WHERE seq = $1 FOR UPDATE`,
      [seq],
    )
    const message = found.rows[0]
    const problem =
      !message || !(await isMember(message.chat_id, userId))
        ? fail(404, 'NOT_FOUND', 'Message not found.')
        : message.deleted
          ? { ok: true as const }
          : null
    const no = message && !problem ? deleteForAllError({ mine: message.sender_id === userId, kind: message.kind, at: message.created_at.getTime() }, Date.now()) : null
    if (problem || no || !message) {
      await client.query('ROLLBACK')
      return problem ?? fail(403, 'NO_DELETE', no ?? 'Message not found.')
    }
    const reported = ((await client.query(`SELECT 1 FROM chat_reports WHERE message_seq = $1 LIMIT 1`, [seq])).rowCount ?? 0) > 0
    await client.query(`UPDATE chat_messages SET deleted_at = NOW(), body = CASE WHEN $2::boolean THEN body ELSE '' END WHERE seq = $1`, [seq, reported])
    await client.query(`DELETE FROM chat_reactions WHERE message_id = $1`, [seq])
    if (message.kind === 'voice' && !reported) {
      const voice = parseVoiceBody(message.body)
      if (voice) files.push(() => deleteVoice(voice.key))
    }
    if (message.kind === 'photo') {
      // An unopened photo can't be opened any more; a reported one is already kept apart (status 'reported')
      const photo = await client.query<{ object_key: string | null }>(
        `SELECT object_key FROM chat_photos WHERE message_seq = $1 AND status IN ('sent', 'opened') FOR UPDATE`,
        [seq],
      )
      const key = photo.rows[0]?.object_key
      await client.query(`UPDATE chat_photos SET status = 'purged', object_key = NULL WHERE message_seq = $1 AND status IN ('sent', 'opened')`, [seq])
      if (key) files.push(() => deletePhoto(key))
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
  // The message is already gone for both; a storage hiccup only leaves an unreachable file behind
  for (const remove of files) await remove().catch((error) => console.error('Chat file not deleted:', error instanceof Error ? error.message : error))
  return { ok: true }
}

/** Delete a whole chat from this player's side. The other player keeps theirs; a new message starts it fresh. */
export async function clearChat(userId: string, chatId: string): Promise<Result> {
  const done = await pool.query(
    `UPDATE chat_members cm
     SET cleared_seq = last.seq, last_read_seq = GREATEST(cm.last_read_seq, last.seq), pinned_at = NULL
     FROM (SELECT COALESCE(MAX(seq), 0) AS seq FROM chat_messages WHERE chat_id = $1) last
     WHERE cm.chat_id = $1 AND cm.user_id = $2`,
    [chatId, userId],
  )
  return done.rowCount ? { ok: true } : fail(404, 'NOT_FOUND', 'Chat not found.')
}

export async function pinChat(userId: string, chatId: string, on: boolean): Promise<Result> {
  const done = await pool.query(`UPDATE chat_members SET pinned_at = CASE WHEN $3::boolean THEN NOW() END WHERE chat_id = $1 AND user_id = $2`, [
    chatId,
    userId,
    on,
  ])
  return done.rowCount ? { ok: true } : fail(404, 'NOT_FOUND', 'Chat not found.')
}
