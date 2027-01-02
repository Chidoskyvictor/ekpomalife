import { randomBytes } from 'node:crypto'
import type { WebSocket } from 'ws'
import { pool } from '../db.js'
import { applyCash } from './game-state.js'
import { liveSpaceMoneyBlock } from './spaces-money.js'
import { PAIR_POSES } from './bae-rules.js'
import { readExamPaper } from './exam-paper.js'

/*
 * Live crowd in a club. Every player inside is in a crowd group (venue_visits.group_no,
 * up to GROUP_SIZE); each group is one room here. Phones send where they stand and what
 * they're doing a few times a second and the room passes it on to the others, so you see
 * the people in your group walk, dance and sit. Money sprays rain on one room, and every
 * note is claimed on the server so it can only be picked once.
 *
 * Rooms live in this process's memory (one API process). The phone gets a short-lived
 * ticket over the normal logged-in API, then opens the socket with it.
 */

export type LivePose = 'idle' | 'walk' | 'sit' | 'dance' | 'bath' | (typeof PAIR_POSES)[number]
const POSES = new Set<LivePose>(['idle', 'walk', 'sit', 'dance', 'bath', ...PAIR_POSES])

type PlayerInfo = {
  userId: string
  characterId: string
  username: string
  displayName: string
  appearance: unknown
  vip: boolean
  /** Map room only: the car they drive, "model:#colour". */
  car?: string
  /** Hired to work in this home right now: shown as a tag over them. */
  work?: 'decorator' | 'cleaner' | 'cook'
}

type PlayerState = { x: number; y: number; z: number; h: number; pose: LivePose; moving: boolean; horn?: number; hazard?: boolean; paper?: string }

type Member = {
  socket: WebSocket
  info: PlayerInfo
  state: PlayerState | null
  lastState: number
  picks: number[]
  says: number[]
  /** Map room only: the drivers this player can currently see (in range), so they get join/leave as cars come and go. */
  near: Set<string>
}

/**
 * Quick lines players can send each other (tap someone, pick a line). Only these ids are
 * accepted, so there's no free text to moderate. The app holds the wording (lib/game/quick-lines.ts).
 */
export const QUICK_LINES = new Set(['hi', 'how-far', 'food-sweet', 'join-me', 'treat-me', 'later', 'lol', 'thanks'])
/** Reactions everyone in the group sees over your head (sent with to: '*'). */
export const REACTIONS = new Set(['wave', 'laugh', 'dance', 'abeg', 'hiss'])

type Ticket = PlayerInfo & { venueId: string; night: number; group: number; expires: number }

const tickets = new Map<string, Ticket>()
const rooms = new Map<string, Map<string, Member>>()

const roomKey = (venueId: string, night: number, group: number) => `${venueId}:${night}:${group}`

/** One-minute ticket for opening the live socket (checked against venue_visits first). */
export async function createLiveTicket(userId: string, venueId: string, night: number) {
  const found = await pool.query<{
    character_id: string
    username: string
    display_name: string
    appearance: unknown
    group_no: number
    vip: boolean
  }>(
    `SELECT c.id AS character_id, u.username, u.username AS display_name, c.appearance,
            v.group_no, v.vip
     FROM venue_visits v
     JOIN characters c ON c.id = v.character_id
     JOIN users u ON u.id = c.user_id
     LEFT JOIN player_profiles pp ON pp.user_id = u.id
     WHERE u.id = $1 AND v.venue_id = $2 AND v.night_key = $3`,
    [userId, venueId, night],
  )
  const row = found.rows[0]
  if (!row) return null
  const token = randomBytes(24).toString('base64url')
  const now = Date.now()
  for (const [key, t] of tickets) if (t.expires < now) tickets.delete(key)
  tickets.set(token, {
    userId,
    characterId: row.character_id,
    username: row.username,
    displayName: row.display_name,
    appearance: row.appearance,
    vip: row.vip,
    venueId,
    night,
    group: row.group_no,
    expires: now + 60_000,
  })
  return { ticket: token, group: row.group_no }
}

function send(socket: WebSocket, message: unknown) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
}

function broadcast(key: string, message: unknown, except?: string) {
  const room = rooms.get(key)
  if (!room) return
  const text = JSON.stringify(message)
  for (const [userId, member] of room) {
    if (userId !== except && member.socket.readyState === member.socket.OPEN) member.socket.send(text)
  }
}

const publicInfo = (m: Member) => ({
  userId: m.info.userId,
  username: m.info.username,
  displayName: m.info.displayName,
  appearance: m.info.appearance,
  vip: m.info.vip,
  car: m.info.car,
  work: m.info.work,
  state: m.state,
})

function readState(raw: Record<string, unknown>, reach = 30): PlayerState | null {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  const x = num(raw.x)
  const z = num(raw.z)
  const h = num(raw.h)
  const pose = typeof raw.pose === 'string' && POSES.has(raw.pose as LivePose) ? (raw.pose as LivePose) : null
  if (x == null || z == null || h == null || !pose) return null
  const clamp = (v: number) => Math.max(-reach, Math.min(reach, v))
  const y = Math.max(-1, Math.min(3, num(raw.y) ?? 0))
  const horn = num(raw.horn)
  const paper = readExamPaper(raw.paper)
  return { x: clamp(x), y, z: clamp(z), h, pose, moving: raw.moving === true, ...(horn != null ? { horn: Math.max(0, Math.min(1_000_000, Math.floor(horn))) } : {}), ...(raw.hazard === true ? { hazard: true } : {}), ...(paper ? { paper } : {}) }
}

/** The one room for the town map: drivers' cars. */
const MAP_ROOM = 'map-drive'
/**
 * Town map: a car's position only goes to drivers within this distance (world units), instead of
 * to everyone in town. This was most of the backend's bandwidth: every update went to every driver.
 */
const MAP_SIGHT = 300

/** Map room: send one driver's update only to the drivers near them; announce/remove cars as they come in and out of range. */
function forwardMapState(key: string, me: Member, state: PlayerState) {
  const room = rooms.get(key)
  if (!room) return
  const text = JSON.stringify({ t: 'state', userId: me.info.userId, ...state })
  for (const [userId, other] of room) {
    if (userId === me.info.userId || other.socket.readyState !== other.socket.OPEN) continue
    const seen = other.near.has(me.info.userId)
    const inRange = !other.state || Math.hypot(other.state.x - state.x, other.state.z - state.z) <= MAP_SIGHT
    if (inRange) {
      if (!seen) {
        other.near.add(me.info.userId)
        other.socket.send(JSON.stringify({ t: 'join', player: publicInfo(me) }))
      }
      other.socket.send(text)
    } else if (seen) {
      other.near.delete(me.info.userId)
      other.socket.send(JSON.stringify({ t: 'leave', userId: me.info.userId }))
    }
  }
}

/** A phone opened the live socket. */
export function joinLive(socket: WebSocket, token: string | undefined) {
  const ticket = token ? tickets.get(token) : undefined
  if (!ticket || ticket.expires < Date.now()) {
    send(socket, { t: 'error', error: 'Ticket expired. Reconnecting…' })
    socket.close(4001, 'bad ticket')
    return
  }
  tickets.delete(token!)
  const key = roomKey(ticket.venueId, ticket.night, ticket.group)
  let room = rooms.get(key)
  if (!room) rooms.set(key, (room = new Map()))
  // Same player on a second tab/phone: the newer connection wins
  room.get(ticket.userId)?.socket.close(4002, 'replaced')
  const { venueId: _v, night: _n, group: _g, expires: _e, ...info } = ticket
  const me: Member = { socket, info, state: null, lastState: 0, picks: [], says: [], near: new Set() }
  room.set(ticket.userId, me)
  const isMap = ticket.venueId === MAP_ROOM

  // On the map, nearby cars arrive one by one (join) with their next update instead of the whole town at once
  send(socket, {
    t: 'snapshot',
    group: ticket.group,
    players: isMap ? [] : [...room.values()].filter((m) => m !== me).map(publicInfo),
  })
  if (!isMap) broadcast(key, { t: 'join', player: publicInfo(me) }, ticket.userId)

  socket.on('message', (data) => {
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(String(data)) as Record<string, unknown>
    } catch {
      return
    }
    if (msg.t === 'state') {
      const now = Date.now()
      if (now - me.lastState < 80) return // at most ~12 updates a second
      // Rooms are a few metres across; the map room spans the whole town
      const state = readState(msg, ticket.venueId === MAP_ROOM ? 1000 : 30)
      if (!state) return
      me.lastState = now
      me.state = state
      if (isMap) forwardMapState(key, me, state)
      else broadcast(key, { t: 'state', userId: me.info.userId, ...state }, me.info.userId)
    } else if (msg.t === 'say') {
      const line = typeof msg.line === 'string' ? msg.line : ''
      const to = typeof msg.to === 'string' ? msg.to : ''
      const toAll = to === '*'
      if (toAll ? !REACTIONS.has(line) : !QUICK_LINES.has(line) || !rooms.get(key)?.has(to) || to === me.info.userId) return
      // At most 3 lines every 5 seconds
      const now = Date.now()
      me.says = me.says.filter((t) => now - t < 5000)
      if (me.says.length >= 3) return
      me.says.push(now)
      broadcast(key, { t: 'say', from: me.info.userId, to, line })
    } else if (msg.t === 'pick') {
      void pickNote(key, me, msg)
    }
  })

  socket.on('close', () => {
    const current = rooms.get(key)
    if (current?.get(me.info.userId) !== me) return
    current.delete(me.info.userId)
    if (!current.size) rooms.delete(key)
    if (isMap) {
      for (const other of current.values()) {
        if (other.near.delete(me.info.userId)) send(other.socket, { t: 'leave', userId: me.info.userId })
      }
    } else broadcast(key, { t: 'leave', userId: me.info.userId })
  })
}

/** Someone in the group said hello / gisted / cracked a joke at another player. */
export function announceSocial(
  venueId: string,
  night: number,
  group: number,
  social: { from: string; to: string; kind: string; landed: boolean },
) {
  broadcast(roomKey(venueId, night, group), { t: 'social', ...social })
}

/* —— Money spray —— */

export type SprayNote = { note: number; value: number }

/** Tell a group a spray started (called after the payment has committed). */
export function announceSpray(
  venueId: string,
  night: number,
  group: number,
  spray: { id: string; by: string; byUsername: string; amount: number; notes: SprayNote[]; endsAt: number },
) {
  broadcast(roomKey(venueId, night, group), { t: 'spray', ...spray })
}

/** Tell every crowd group in a club night about a hype / big moment (late joiners don't replay it). */
export function announceHype(venueId: string, night: number, event: Record<string, unknown>) {
  const prefix = `${venueId}:${night}:`
  for (const key of rooms.keys()) if (key.startsWith(prefix)) broadcast(key, { t: 'hype', ...event })
}

async function pickNote(key: string, me: Member, msg: Record<string, unknown>) {
  const sprayId = typeof msg.sprayId === 'string' ? msg.sprayId : null
  const note = typeof msg.note === 'number' && Number.isInteger(msg.note) ? msg.note : null
  if (!sprayId || note == null) return
  // A human can't tap more than ~8 notes a second
  const now = Date.now()
  me.picks = me.picks.filter((t) => now - t < 1000)
  if (me.picks.length >= 8) return
  me.picks.push(now)

  // No picking up money while you're in a live Space
  if (await liveSpaceMoneyBlock([me.info.userId]).catch(() => null)) {
    send(me.socket, { t: 'missed', sprayId, note, reason: 'IN_LIVE_SPACE' })
    return
  }

  const [venueId, night, group] = key.split(':')
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const claimed = await client.query<{ value: string }>(
      `UPDATE venue_spray_notes n SET picked_by = $3, picked_at = NOW()
       FROM venue_sprays s
       WHERE n.spray_id = $1 AND n.note_no = $2 AND n.picked_by IS NULL
         AND s.id = n.spray_id AND s.ends_at > NOW() AND s.sprayer_id <> $3
         AND s.venue_id = $4 AND s.night_key = $5 AND s.group_no = $6
       RETURNING n.value::text AS value`,
      [sprayId, note, me.info.characterId, venueId, Number(night), Number(group)],
    )
    const value = Number(claimed.rows[0]?.value ?? 0)
    if (!value) {
      await client.query('ROLLBACK')
      send(me.socket, { t: 'missed', sprayId, note })
      return
    }
    const credited = await applyCash(client, me.info.characterId, value, 'Picked sprayed money', 'spray_pick')
    if (!credited.ok) {
      await client.query('ROLLBACK')
      send(me.socket, { t: 'missed', sprayId, note })
      return
    }
    await client.query('COMMIT')
    send(me.socket, { t: 'got', sprayId, note, value, cash: credited.cash })
    broadcast(key, { t: 'picked', sprayId, note, by: me.info.displayName }, me.info.userId)
  } catch {
    await client.query('ROLLBACK').catch(() => undefined)
  } finally {
    client.release()
  }
}

/** How many players are connected in a room (for tests / debugging). */
export function liveCount(venueId: string, night: number, group: number) {
  return rooms.get(roomKey(venueId, night, group))?.size ?? 0
}

/**
 * Live room inside a player's home: the owner and anyone visiting see each other move.
 * Anyone signed in can join a home's room (the visit page is already open to them).
 */
export async function createHomeTicket(userId: string, ownerUsername: string) {
  const owner = await pool.query<{ id: string }>(`SELECT id FROM users WHERE LOWER(username) = LOWER($1)`, [ownerUsername])
  const ownerId = owner.rows[0]?.id
  if (!ownerId) return null
  const me = await pool.query<{ character_id: string; username: string; appearance: unknown }>(
    `SELECT c.id AS character_id, u.username, c.appearance
     FROM characters c JOIN users u ON u.id = c.user_id WHERE u.id = $1`,
    [userId],
  )
  const row = me.rows[0]
  if (!row) return null
  // A hired decorator / cleaner with an open job key for this home gets a "at work" tag
  const job = await pool.query<{ category: 'decorator' | 'cleaner' | 'cook' }>(
    `SELECT category FROM gigs WHERE worker_id = $1 AND owner_id = $2 AND status IN ('hired','working')
       AND category IN ('decorator','cleaner','cook') AND start_at <= NOW() AND expires_at >= NOW() LIMIT 1`,
    [userId, ownerId],
  )
  const token = randomBytes(24).toString('base64url')
  const now = Date.now()
  for (const [key, t] of tickets) if (t.expires < now) tickets.delete(key)
  tickets.set(token, {
    userId,
    characterId: row.character_id,
    username: row.username,
    displayName: row.username,
    appearance: row.appearance,
    vip: false,
    work: job.rows[0]?.category,
    // No ':' in the id (room keys are split on it)
    venueId: `home-${ownerId}`,
    night: 0,
    group: 1,
    expires: now + 60_000,
  })
  return { ticket: token, group: 1 }
}

/* —— Player-to-player interactions at home (interactions.ts) —— */

const homeKey = (ownerId: string) => roomKey(`home-${ownerId}`, 0, 1)

/** Is this player connected to that home's live room right now? */
export function homeHas(ownerId: string, userId: string): boolean {
  return rooms.get(homeKey(ownerId))?.has(userId) ?? false
}

/** Tell everyone in a home an interaction played. */
export function announceHome(ownerId: string, message: unknown) {
  broadcast(homeKey(ownerId), message)
}

/** Tell just one person in a home (e.g. "X wants to hug you: accept?"). */
export function tellHomeUser(ownerId: string, userId: string, message: unknown) {
  const member = rooms.get(homeKey(ownerId))?.get(userId)
  if (member) send(member.socket, message)
}

/** Where a player stands in a home right now (null if unknown), for placing paired animations. */
export function homePosition(ownerId: string, userId: string): { x: number; z: number } | null {
  const s = rooms.get(homeKey(ownerId))?.get(userId)?.state
  return s ? { x: s.x, z: s.z } : null
}

/**
 * Live room for the town map. Everyone looking at the map joins; players who are driving send
 * their car's position (pose 'sit' while at the wheel, 'idle' once parked) and the rest see it.
 */
export async function createMapTicket(userId: string) {
  const me = await pool.query<{ character_id: string; username: string; appearance: unknown; car: string | null }>(
    `SELECT c.id AS character_id, u.username, c.appearance,
            (SELECT k.model || ':' || k.color FROM car_holdings k WHERE k.character_id = c.id AND k.active LIMIT 1) AS car
     FROM characters c JOIN users u ON u.id = c.user_id WHERE u.id = $1`,
    [userId],
  )
  const row = me.rows[0]
  if (!row) return null
  const token = randomBytes(24).toString('base64url')
  const now = Date.now()
  for (const [key, t] of tickets) if (t.expires < now) tickets.delete(key)
  tickets.set(token, {
    userId,
    characterId: row.character_id,
    username: row.username,
    displayName: row.username,
    appearance: row.appearance,
    vip: false,
    car: row.car ?? undefined,
    venueId: MAP_ROOM,
    night: 0,
    group: 1,
    expires: now + 60_000,
  })
  return { ticket: token, group: 1 }
}
