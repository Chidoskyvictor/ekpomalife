/* Sitting at an ICT computer: where the monitor lands on your phone, and the camera that puts it there.
   The camera looks at the glass dead straight (never slanted), so the picture on it is a plain rectangle and the
   exam can be laid exactly over it. All sizes of the glass match scripts/blender/ict-hall.py. */

/** The glass: width, height and centre height in metres, and how far it stands from the desk's centre line. */
export const ICT_GLASS = { w: 0.62, h: 0.496, y: 1.148, dz: -0.147 }
/** Your eyes: a touch below the middle of the glass, this far back from it. */
const EYE_Y = 1.12
const BACK = 0.9
/** Room kept for the buttons above and below the monitor (px). */
const ABOVE = 76
const BELOW = 92
const MAX_WIDTH = 760
/** On a wide screen: a shorter monitor, higher up between the corner buttons, so the desk and your hands show. */
const TALLEST = 0.55
const WIDE_ABOVE = 18
const CORNER_BUTTONS = 150
/** A glass this tall has room for the big buttons on it, keeping your hands clear. */
export const BUTTONS_ON_GLASS = 380

export type DeskFraming = {
  /** The glass on screen (px). */
  left: number
  top: number
  width: number
  height: number
  /** There's room beside the glass. */
  side: boolean
  /** Camera: degrees, metres, and px to slide the picture up. */
  fov: number
  eyeY: number
  back: number
  lift: number
}

/** The biggest monitor that fits a `vw × vh` screen with its buttons, and the camera for it. */
export function deskFraming(vw: number, vh: number): DeskFraming {
  const ratio = ICT_GLASS.w / ICT_GLASS.h
  const fit = (above: number, tallest: number) => Math.round(Math.min(vw - 16, MAX_WIDTH, Math.min(Math.max(120, vh - above - BELOW), tallest) * ratio))
  const wideWidth = fit(WIDE_ABOVE, vh < 500 ? vh : vh * TALLEST)
  const wide = (vw - wideWidth) / 2 >= CORNER_BUTTONS
  const above = wide ? WIDE_ABOVE : ABOVE
  const width = wide ? wideWidth : fit(ABOVE, vh * 0.6)
  const height = Math.round(width / ratio)
  // Spare height goes mostly under the monitor, where the desk and keyboard are
  const top = wide ? above : Math.round(ABOVE + Math.max(0, vh - ABOVE - BELOW - height) * 0.18)
  const pxPerMetre = width / ICT_GLASS.w
  const fov = (Math.atan(vh / pxPerMetre / 2 / BACK) * 360) / Math.PI
  const horizon = top + height / 2 + (ICT_GLASS.y - EYE_Y) * pxPerMetre
  return { left: Math.round((vw - width) / 2), top, width, height, side: wide, fov, eyeY: EYE_Y, back: BACK, lift: vh / 2 - horizon }
}
