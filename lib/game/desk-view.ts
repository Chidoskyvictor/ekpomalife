/* Sitting at a computer, shared between the page (your touches) and the 3D scene (camera, hands), frame by frame,
   without re-rendering React. Only one computer is ever in front of you, so one object is enough. */

/** How far you can turn: right round to the people beside you, a little up, and down as far as your hands (further, and you'd see where your arms end). */
export const LOOK = { yaw: 1.8, down: -0.45, up: 0.45 }
/** Turned less than this, you're facing your own screen. */
export const FACING = 0.04
const PER_PX = 0.0085

export const deskView = {
  /** Where you're looking (radians off your own screen; yaw + = left) and where the camera is easing to. */
  yaw: 0,
  pitch: 0,
  toYaw: 0,
  toPitch: 0,
  /** The exam's element on the monitor; the camera keeps it stuck to the glass. */
  glass: null as HTMLElement | null,
  /** Counts mouse clicks, and where on the glass the last one landed (0..1 from the top left). */
  clicks: 0,
  at: { u: 0.5, v: 0.5 },
  /** Counts keys pressed on the keyboard. */
  keys: 0,
}

export function resetDeskView() {
  deskView.yaw = deskView.pitch = deskView.toYaw = deskView.toPitch = 0
  deskView.at = { u: 0.5, v: 0.5 }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Dragging `dx, dy` px turns your head that way, like the room's first-person view (person-camera.tsx). */
export function dragView(dx: number, dy: number) {
  deskView.toYaw = clamp(deskView.toYaw - dx * PER_PX, -LOOK.yaw, LOOK.yaw)
  deskView.toPitch = clamp(deskView.toPitch - dy * PER_PX * 0.6, LOOK.down, LOOK.up)
}

/** Eyes back on your own screen. */
export function centreView() {
  deskView.toYaw = deskView.toPitch = 0
}

export const lookingAway = () => Math.hypot(deskView.toYaw, deskView.toPitch) > FACING

/**
 * CSS matrix that lays a flat `width × height` px element on a rectangle in the 3D scene, whatever the angle.
 * `clip` turns a corner's position (u, v: 0..1 from the top left) into clip space [x, y, w]. The element sits at
 * `left, top` on a `vw × vh` screen with its transform origin top left. Null when part of it is behind you.
 */
export function stickTo(
  clip: (u: number, v: number) => [number, number, number],
  box: { left: number; top: number; width: number; height: number },
  vw: number,
  vh: number,
): string | null {
  const o = clip(0, 0)
  const r = clip(1, 0)
  const d = clip(0, 1)
  if (Math.min(o[2], r[2], d[2], r[2] + d[2] - o[2]) < 0.05) return null
  // Screen position × w, relative to the element's own corner
  const sx = (c: readonly number[]) => ((c[0]! + c[2]!) / 2) * vw - box.left * c[2]!
  const sy = (c: readonly number[]) => ((c[2]! - c[1]!) / 2) * vh - box.top * c[2]!
  const across = r.map((n, i) => (n - o[i]!) / box.width)
  const downwards = d.map((n, i) => (n - o[i]!) / box.height)
  const k = 1 / o[2]
  const col = (c: readonly number[]) => [sx(c) * k, sy(c) * k, 0, c[2]! * k]
  return `matrix3d(${[...col(across), ...col(downwards), 0, 0, 1, 0, ...col(o)].map((n) => n.toFixed(8)).join(',')})`
}
