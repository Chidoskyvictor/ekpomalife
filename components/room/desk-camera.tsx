'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { PerspectiveCamera, Vector4, type Vector3 } from 'three'
import { deskView, FACING, resetDeskView, stickTo } from '@/lib/game/desk-view'
import { deskFraming, ICT_GLASS } from '@/lib/game/ict-desk'

/** Seconds to lean in; the exam lights up on the glass as it ends. */
export const LEAN_IN_SECONDS = 0.7
/** Upright phones are narrow: looking aside, the view opens up this many degrees so a neighbour fits. */
const OPEN_UP = 16

/**
 * Seated at a computer: leans in from over your shoulder until the monitor is square in front of you. Then the
 * camera is your head: it turns where you drag (lib/game/desk-view.ts) and the exam stays stuck to the glass.
 */
export function DeskCamera({ desk, offset }: { desk: { x: number; z: number }; offset: Vector3 }) {
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const frame = useMemo(() => deskFraming(size.width, size.height), [size.width, size.height])
  const t = useRef(0)
  const point = useRef(new Vector4())

  useEffect(() => {
    resetDeskView()
    t.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0
  }, [desk])
  useEffect(
    () => () => {
      if (!(camera instanceof PerspectiveCamera)) return
      camera.clearViewOffset()
      camera.updateProjectionMatrix()
    },
    [camera],
  )

  useFrame((_, delta) => {
    if (!(camera instanceof PerspectiveCamera)) return
    t.current = Math.min(1, t.current + Math.min(delta, 0.05) / LEAN_IN_SECONDS)
    const far = (1 - t.current) ** 3
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 14)
    deskView.yaw += (deskView.toYaw - deskView.yaw) * ease
    deskView.pitch += (deskView.toPitch - deskView.pitch) * ease
    // Settle exactly on your screen, so its text goes back to being razor sharp
    if (!deskView.toYaw && !deskView.toPitch && Math.hypot(deskView.yaw, deskView.pitch) < 0.002) deskView.yaw = deskView.pitch = 0
    const { yaw, pitch } = deskView
    const away = Math.min(1, Math.hypot(yaw, pitch) / 0.9)

    camera.position.set(desk.x + offset.x, frame.eyeY + far * 0.45 + offset.y, desk.z + ICT_GLASS.dz + frame.back + far * 0.5 + offset.z)
    camera.rotation.set(-0.3 * far + pitch, yaw, 0, 'YXZ')
    camera.zoom = 1
    camera.fov = frame.fov + (size.width < size.height ? OPEN_UP * away : 0)
    camera.setViewOffset(size.width, size.height, 0, frame.lift * (1 - far) * (1 - away), size.width, size.height)

    const glass = deskView.glass
    if (!glass) return
    if (Math.hypot(yaw, pitch) < FACING / 20) {
      glass.style.transform = ''
      glass.style.opacity = ''
      return
    }
    camera.updateMatrixWorld()
    const css = stickTo(
      (u, v) => {
        const p = point.current.set(
          desk.x + offset.x + (u - 0.5) * ICT_GLASS.w,
          ICT_GLASS.y + offset.y + (0.5 - v) * ICT_GLASS.h,
          desk.z + ICT_GLASS.dz + offset.z,
          1,
        )
        p.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
        return [p.x, p.y, p.w]
      },
      frame,
      size.width,
      size.height,
    )
    glass.style.transform = css ?? 'translateX(-300vw)'
  })
  return null
}
