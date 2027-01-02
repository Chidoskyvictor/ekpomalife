import { describe, expect, it } from 'vitest'
import { deskFraming, ICT_GLASS } from './ict-desk'

const SCREENS = [[360, 640], [360, 740], [375, 812], [412, 915], [768, 1024], [1024, 768], [1280, 800], [812, 375]] as const

describe('the monitor in front of you', () => {
  it.each(SCREENS)('fits a %i×%i screen with room for its buttons', (vw, vh) => {
    const f = deskFraming(vw, vh)
    expect(f.left).toBeGreaterThanOrEqual(8)
    expect(f.left + f.width).toBeLessThanOrEqual(vw - 7)
    // Below the corner buttons, or between them
    if (f.left < 150) expect(f.top).toBeGreaterThanOrEqual(72)
    else expect(f.top).toBeGreaterThanOrEqual(16)
    expect(f.top + f.height).toBeLessThanOrEqual(vh - 84)
  })

  it('nearly fills the width of a phone', () => {
    for (const [vw, vh] of SCREENS.slice(0, 4)) expect(deskFraming(vw, vh).width).toBe(vw - 16)
  })

  // Project the glass's corners the way the camera does and compare with the rectangle the exam uses
  it.each(SCREENS)('puts the 3D glass exactly under the exam at %i×%i', (vw, vh) => {
    const f = deskFraming(vw, vh)
    const px = vh / 2 / Math.tan((f.fov * Math.PI) / 360)
    const y = (m: number) => vh / 2 - f.lift - ((m - f.eyeY) / f.back) * px
    const x = (m: number) => vw / 2 + (m / f.back) * px
    expect(Math.abs(x(-ICT_GLASS.w / 2) - f.left)).toBeLessThan(1)
    expect(Math.abs(x(ICT_GLASS.w / 2) - f.left - f.width)).toBeLessThan(1)
    expect(Math.abs(y(ICT_GLASS.y + ICT_GLASS.h / 2) - f.top)).toBeLessThan(1)
    expect(Math.abs(y(ICT_GLASS.y - ICT_GLASS.h / 2) - f.top - f.height)).toBeLessThan(1)
  })
})
