/** Pure rules for chat replies, reactions and read receipts (no database). */

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const
export const isReactionEmoji = (value: string): boolean => (REACTION_EMOJIS as readonly string[]).includes(value)

/** Kinds you can quote or react to: not the slim system / nudge lines. */
export const canInteractWith = (kind: string): boolean => kind !== 'system' && kind !== 'nudge' && kind !== 'bae' && kind !== 'deleted'

/** A short one-line preview used inside a quote box. */
export function quotePreview(kind: string, body: string): string {
  if (kind === 'deleted') return 'Deleted message'
  if (kind === 'sticker') return 'Sticker'
  if (kind === 'money') return `₦${Number(body).toLocaleString('en-NG')}`
  if (kind === 'invite') return 'Invite to a place'
  if (kind === 'visit') return 'Place visit'
  if (kind === 'game') return 'Game challenge'
  if (kind === 'voice') return '🎤 Voice note'
  if (kind === 'photo') return '📷 Photo'
  return (body.split('\n')[0] ?? '').slice(0, 120)
}

/**
 * Validate a reply target. `original` is the quoted message row (or undefined if it doesn't exist).
 * Returns an error message, or null when the reply is fine.
 */
export function replyError(original: { chat_id: string; kind: string } | undefined, chatId: string): string | null {
  if (!original || original.chat_id !== chatId) return 'That message isn’t in this chat.'
  if (!canInteractWith(original.kind)) return 'You can’t reply to that.'
  return null
}

/** You can take a message back for everyone for this long. */
export const DELETE_ALL_MS = 48 * 60 * 60_000
/** Money, invites and game cards are records of something that happened: those only delete for you. */
const DELETE_ALL_KINDS = ['text', 'sticker', 'voice', 'photo']

/** Why this message can't be deleted for everyone, or null when it can. */
export function deleteForAllError(message: { mine: boolean; kind: string; at: number }, now: number): string | null {
  if (!message.mine) return 'You can only delete your own messages for everyone.'
  if (!DELETE_ALL_KINDS.includes(message.kind)) return 'That can only be deleted for you.'
  if (now - message.at > DELETE_ALL_MS) return 'It’s been more than 2 days, so you can only delete it for yourself.'
  return null
}

export type Member = { delivered: number; read: number }
export type ReceiptMarkers = { delivered: string; read: string }

/**
 * Markers for one viewer's own messages: a message with seq <= `delivered` reached everyone else
 * (✓✓ grey), <= `read` was opened by everyone else (✓✓ blue). Read implies delivered. With the
 * viewer's own switch off they never get a read marker, like WhatsApp. `others` excludes the viewer;
 * an empty list means nobody to deliver to, so nothing is ticked beyond "sent".
 */
export function receiptMarkers(others: Member[], viewerReceiptsOn: boolean): ReceiptMarkers {
  if (others.length === 0) return { delivered: '0', read: '0' }
  const read = Math.min(...others.map((m) => m.read))
  const delivered = Math.max(Math.min(...others.map((m) => m.delivered)), read)
  return { delivered: String(delivered), read: viewerReceiptsOn ? String(read) : '0' }
}
