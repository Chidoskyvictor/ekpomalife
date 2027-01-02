import { Matrix4, PerspectiveCamera, Vector4 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { centreView, deskView, dragView, lookingAway, LOOK, resetDeskView, stickTo } from './desk-view'
import { deskFraming, ICT_GLASS } from './ict-desk'
import { besideEachOther, ICT_SEATS, ictSeatAt } from './ict-hall'

beforeEach(resetDeskView)

describe('looking around from your seat', () => {
  it('turns the way you drag, as far as the person beside you', () => {
    dragView(50, 0)
    expect(deskView.toYaw).toBeLessThan(0) // dragged right: looking right
    dragView(-220, 0)
    expect(deskView.toYaw).toBeGreaterThan(1.3)
    dragView(-5000, -5000)
    expect(deskView.toYaw).toBe(LOOK.yaw)
    expect(deskView.toPitch).toBe(LOOK.up)
    dragView(10000, 0)
    expect(deskView.toYaw).toBe(-LOOK.yaw)
  })

  it('centres again in one go', () => {
    dragView(100, 20)
    expect(lookingAway()).toBe(true)
    centreView()
    expect(lookingAway()).toBe(false)
  })

  it.each([[0, 0], [0.5, 0.1], [-0.6, -0.2]])('keeps the exam stuck to the glass, turned %f, %f', (yaw, pitch) => {
    const [vw, vh] = [375, 812]
    const f = deskFraming(vw, vh)
    const camera = new PerspectiveCamera(f.fov + 10, vw / vh, 0.05, 50)
    camera.position.set(0, f.eyeY, f.back)
    camera.rotation.set(pitch, yaw, 0, 'YXZ')
    camera.updateMatrixWorld()
    const clip = (u: number, v: number): [number, number, number] => {
      const p = new Vector4((u - 0.5) * ICT_GLASS.w, ICT_GLASS.y + (0.5 - v) * ICT_GLASS.h, 0, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
      return [p.x, p.y, p.w]
    }
    const css = new Matrix4().fromArray(stickTo(clip, f, vw, vh)!.slice(9, -1).split(',').map(Number))
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.4, 0.7]] as const) {
      const p = new Vector4(u * f.width, v * f.height, 0, 1).applyMatrix4(css)
      const [x, y, w] = clip(u, v)
      expect(f.left + p.x / p.w).toBeCloseTo(((x / w + 1) / 2) * vw, 1)
      expect(f.top + p.y / p.w).toBeCloseTo(((1 - y / w) / 2) * vh, 1)
    }
  })

  it('hides the screen once it is behind you', () => {
    expect(stickTo((u) => [0, 0, u - 0.5], deskFraming(375, 812), 375, 812)).toBeNull()
  })
})

describe('who is beside you', () => {
  it('knows which computer someone is at', () => {
    expect(ictSeatAt(ICT_SEATS[8]!.x + 0.1, ICT_SEATS[8]!.z)).toBe('pc-9')
    expect(ictSeatAt(0, 3.9)).toBeNull()
  })
  it('never counts across the aisle or from another row', () => {
    expect(besideEachOther('pc-1', 'pc-2')).toBe(true)
    expect(besideEachOther('pc-4', 'pc-5')).toBe(false)
    expect(besideEachOther('pc-8', 'pc-9')).toBe(false)
  })
})
