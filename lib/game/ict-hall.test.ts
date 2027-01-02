import { describe, expect, it } from 'vitest'
import { ICT_DOOR_SPOT, ICT_FREE_SEATS, ICT_OPEN, ICT_SEATS, ICT_WAIT_SECONDS, ICT_WAITING, LOBBY_SEATS, queueStatus } from './ict-hall'
import { seatKey, type RoomLayout } from './room-layouts'

const RADIUS = 0.28 // room-player.tsx
const blocked = (l: RoomLayout, x: number, z: number) =>
  !l.floors.some(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d) ||
  l.blocks.some(([a, b, c, d]) => x > a - RADIUS && x < c + RADIUS && z > b - RADIUS && z < d + RADIUS)

/** Every 0.1 m cell you can walk to from `start`. */
function reach(l: RoomLayout) {
  const key = (i: number, j: number) => `${i},${j}`
  const [sx, sz] = l.start
  const seen = new Set([key(0, 0)])
  const todo: [number, number][] = [[0, 0]]
  for (let n = todo.pop(); n; n = todo.pop()) {
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const i = n[0] + di
      const j = n[1] + dj
      if (seen.has(key(i, j)) || blocked(l, sx + i * 0.1, sz + j * 0.1)) continue
      seen.add(key(i, j))
      todo.push([i, j])
    }
  }
  return ([x, z]: [number, number]) => !blocked(l, x, z) && seen.has(key(Math.round((x - sx) / 0.1), Math.round((z - sz) / 0.1)))
}

describe('ICT centre', () => {
  it('has 40 numbered computers', () => {
    expect(ICT_SEATS).toHaveLength(40)
    expect(new Set(ICT_SEATS.map((s) => s.id)).size).toBe(40)
    expect(ICT_SEATS[39]!.label).toBe('computer 40')
  })

  it('every free computer and lobby chair can be walked to once the hall opens', () => {
    const can = reach(ICT_OPEN)
    for (const s of [...ICT_FREE_SEATS, ...LOBBY_SEATS]) expect(can(ICT_OPEN.spots[seatKey(s.id)]!.approach), s.id).toBe(true)
    expect(can(ICT_OPEN.spots[ICT_DOOR_SPOT]!.approach)).toBe(true)
  })

  it('keeps the hall shut while you wait, with the lobby chairs still reachable', () => {
    const can = reach(ICT_WAITING)
    expect(can(ICT_WAITING.spots[ICT_DOOR_SPOT]!.approach)).toBe(false)
    for (const s of LOBBY_SEATS) expect(can(ICT_WAITING.spots[seatKey(s.id)]!.approach), s.id).toBe(true)
    expect(ICT_FREE_SEATS.some((s) => seatKey(s.id) in ICT_WAITING.tapBoxes)).toBe(false)
  })

  it('counts the queue down', () => {
    expect(queueStatus(ICT_WAIT_SECONDS)).toEqual({ ahead: 3, text: '3 people ahead of you' })
    expect(queueStatus(1)).toEqual({ ahead: 1, text: '1 person ahead of you' })
    expect(queueStatus(0).ahead).toBe(0)
  })
})
