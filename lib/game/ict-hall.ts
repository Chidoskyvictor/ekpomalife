import { look, type FoodNpc } from './food-room'
import { seatKey, type FurnitureSpot, type HallSeat, type Rect, type RoomLayout } from './room-layouts'

/*
 * The ICT centre (scripts/blender/ict-hall.py): a lobby at the front (z 4.75…9) and, behind a glass
 * partition, the CBT hall with 40 numbered computers facing the invigilator's platform (−z).
 * Students wait in the lobby until they're called in; the doorway is a block until then.
 */

/** Hall chairs sit at y 0.51, like the classes' chairs. */
const CHAIR_Y = -0.26
/** Booth rows (desk centres) and columns; seat 1 is front left, 40 is back right. */
const ROWS = [-3.6, -2.0, -0.4, 1.2, 2.8]
const COLS = [-4.65, -3.55, -2.45, -1.35, 1.35, 2.45, 3.55, 4.65]
const CHAIR_DZ = 0.62
/** People at a computer are drawn this much nearer the desk, so their hands land on the keys. */
export const PULLED_IN = 0.17

/** heading 0 = facing the board (−z). `row` is unused here: seats go by their number. */
export const ICT_SEATS: HallSeat[] = ROWS.flatMap((z, r) =>
  COLS.map((x, c) => ({ id: `pc-${r * 8 + c + 1}`, x, z: z + CHAIR_DZ, row: r + 1, heading: 0, front: r === 0, label: `computer ${r * 8 + c + 1}` })),
)

/** Every computer's desk (its centre line), by seat. */
export const ICT_DESKS = ICT_SEATS.map((s) => ({ id: s.id, x: s.x, z: s.z - CHAIR_DZ }))

/** The coral chairs in the lobby: five along the glass, three along the window wall. */
export const LOBBY_SEATS: (HallSeat & { facing: number })[] = [
  ...[-1.9, -2.7, -3.5, -4.3, -5.1].map((x, i) => ({ id: `lobby-${i + 1}`, x, z: 5.15, row: 0, heading: 0, label: 'the lobby', facing: 0 })),
  ...[6.4, 7.2, 8.0].map((z, i) => ({ id: `lobby-${i + 6}`, x: 5.7, z, row: 0, heading: 0, label: 'the lobby', facing: -Math.PI / 2 })),
]

const student = (n: number, id: string, name: string, line: string, appearance: FoodNpc['appearance']): FoodNpc => {
  const s = ICT_SEATS[n - 1]!
  return { id, name, role: 'Student', line, x: s.x, y: CHAIR_Y, z: s.z - PULLED_IN, heading: Math.PI, seated: true, seat: s.id, appearance }
}

export const ICT_NPCS: FoodNpc[] = [
  { id: 'ict-officer', name: 'Mrs. Ehi', role: 'ICT officer', line: 'Hold your ID card where I can see it. Next!', x: 2.3, y: 0, z: 5.25, heading: 0, seated: false, appearance: look('woman', 'bun', 'corporate', '#6b4226', '#1f4580', '#252b36') },
  { id: 'ict-invigilator', name: 'Mr. Osas', role: 'Invigilator', line: 'Eyes on your own screen, please.', x: 1.7, y: 0.2, z: -5.85, heading: 0, seated: false, appearance: look('man', 'lowcut', 'corporate', '#5a3620', '#f5f0e4', '#252b36') },
  student(3, 'ict-st-1', 'Blessing', 'Question four is trying to finish me.', look('woman', 'braids', 'casual', '#7a4b2c', '#f2695c', '#1f4580')),
  student(6, 'ict-st-2', 'Emeka', 'I read everything except what they asked.', look('man', 'lowcut', 'casual', '#4a2c1a', '#3fae63', '#252b36')),
  student(12, 'ict-st-3', 'Osagie', 'Abeg, how much time is left?', look('man', 'afro', 'casual', '#5a3620', '#3d82dc', '#252b36')),
  student(18, 'ict-st-4', 'Amina', 'Shhh. He is looking this way.', look('woman', 'bun', 'casual', '#8a5a36', '#ffb92e', '#1f4580')),
  student(31, 'ict-st-5', 'Efe', 'My network better not fail today.', look('man', 'lowcut', 'casual', '#6b4226', '#f5f0e4', '#1f4580')),
]

const NPC_SEATS = new Set(ICT_NPCS.flatMap((n) => (n.seat ? [n.seat] : [])))
/** Computers players can take. */
export const ICT_FREE_SEATS = ICT_SEATS.filter((s) => !NPC_SEATS.has(s.id))

/** The computer seat at this spot, if it is one. */
export const ictSeatAt = (x: number, z: number) => ICT_SEATS.find((s) => Math.hypot(s.x - x, s.z - z) < 0.3)?.id ?? null
/** Seats with nobody between them (the same row, same side of the aisle). */
export const besideEachOther = (a: string, b: string) => {
  const [p, q] = [a, b].map((id) => ICT_SEATS.find((s) => s.id === id))
  return Boolean(p && q && p.z === q.z && Math.abs(Math.abs(p.x - q.x) - 1.1) < 0.01)
}

/** Just inside the hall's door. */
export const ICT_DOOR_SPOT = 'seat:ict-door' as const

const DOORWAY: Rect = [-0.85, 4.5, 0.85, 4.85]

const BLOCKS: Rect[] = [
  ...ROWS.flatMap((z): Rect[] => [
    [-5.2, z - 0.34, -0.8, z + 0.3],
    [0.8, z - 0.34, 5.2, z + 0.3],
  ]),
  [-4.6, -7, 4.6, -5.28], // invigilator's platform
  [-6.1, 4.5, -0.8, 4.85], // glass partition
  [0.8, 4.5, 6.1, 4.85],
  [1.5, 5.2, 3.3, 6.1], // ID desk and the officer behind it
  [-0.8, 5.45, -0.7, 7.75], // queue ropes
  [0.7, 5.45, 0.8, 7.75],
  [5.4, 4.9, 5.9, 5.4], // water dispenser
  [-5.8, 8.3, -5.4, 8.7], // plants
  [5.4, 8.4, 5.8, 8.8],
  [-5.7, -6.6, -5.3, -6.2],
  [5.3, -6.6, 5.7, -6.2],
]

const spot = (approach: [number, number], x: number, z: number, heading: number): FurnitureSpot => ({ approach, at: [x, CHAIR_Y, z], heading })

const LOBBY_TAPS = LOBBY_SEATS.map((s) => [seatKey(s.id), [s.x - 0.26, 0, s.z - 0.26, s.x + 0.26, 1.0, s.z + 0.26]] as const)
const PC_TAPS = ICT_FREE_SEATS.map((s) => [seatKey(s.id), [s.x - 0.48, 0, s.z - 0.9, s.x + 0.48, 1.45, s.z + 0.26]] as const)

const HALL: RoomLayout = {
  id: 'ict',
  label: 'ICT',
  glb: '/models/ict-hall.glb?v=3',
  floors: [[-5.8, -6.7, 5.8, 8.75]],
  blocks: BLOCKS,
  start: [0, 8.15],
  startHeading: Math.PI, // facing the queue and the hall
  spots: {
    [ICT_DOOR_SPOT]: { approach: [0, 3.9], at: [0, 0, 3.9], heading: Math.PI },
    // Step in from the gap beside the chair
    ...Object.fromEntries(ICT_SEATS.map((s) => [seatKey(s.id), spot([s.x - 0.5, s.z + 0.1], s.x, s.z, Math.PI)])),
    ...Object.fromEntries(
      LOBBY_SEATS.map((s) => [seatKey(s.id), spot(s.facing ? [s.x - 0.6, s.z] : [s.x, s.z + 0.6], s.x, s.z, s.facing)]),
    ),
  },
  tapBoxes: Object.fromEntries([...PC_TAPS, ...LOBBY_TAPS].map(([k, box]) => [k, [...box]])),
  host: { position: [0, 0, 0], rotation: 0 },
  view: 'corner',
  cameraScale: 1.9,
  phoneFit: 0.335,
  speed: 2.6,
}

/** Called in: the whole centre is open. */
export const ICT_OPEN: RoomLayout = HALL
/** Waiting: the doorway is shut and the computers can't be tapped. */
export const ICT_WAITING: RoomLayout = {
  ...HALL,
  blocks: [...BLOCKS, DOORWAY],
  tapBoxes: Object.fromEntries(LOBBY_TAPS.map(([k, box]) => [k, [...box]])),
}

/** Where the camera may go in third person (kept inside the walls). */
export const ICT_CAMERA_BOUNDS: Rect = [-5.9, -6.8, 5.9, 8.85]

/** Students ahead of you in the queue, and how long each one takes at the ID desk. */
export const ICT_QUEUE = { ahead: 3, secondsEach: 7 }
export const ICT_WAIT_SECONDS = ICT_QUEUE.ahead * ICT_QUEUE.secondsEach

/** What the waiting card says with `left` seconds to go. */
export function queueStatus(left: number): { ahead: number; text: string } {
  const ahead = Math.min(ICT_QUEUE.ahead, Math.max(0, Math.ceil(left / ICT_QUEUE.secondsEach)))
  return { ahead, text: ahead === 0 ? 'Your turn' : `${ahead} ${ahead === 1 ? 'person' : 'people'} ahead of you` }
}
