/** Who is typing right now, per chat. Kept in memory only: it is worthless a few seconds later. */

/** A ping counts for this long; the app repeats it every 3 s while the player keeps typing. */
export const TYPING_MS = 6000

const chats = new Map<string, Map<string, number>>()

export function setTyping(chatId: string, userId: string, on: boolean, now = Date.now()) {
  const people = chats.get(chatId)
  if (on) {
    if (people) people.set(userId, now + TYPING_MS)
    else {
      if (chats.size >= 500) for (const id of chats.keys()) typersIn(id, '', now) // drops the chats nobody reads any more
      chats.set(chatId, new Map([[userId, now + TYPING_MS]]))
    }
  } else if (people?.delete(userId) && people.size === 0) chats.delete(chatId)
}

/** Everyone else typing in this chat, longest first. */
export function typersIn(chatId: string, viewerId: string, now = Date.now()): string[] {
  const people = chats.get(chatId)
  if (!people) return []
  for (const [userId, until] of people) if (until <= now) people.delete(userId)
  if (people.size === 0) chats.delete(chatId)
  return [...people.keys()].filter((id) => id !== viewerId)
}
