'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import { PerspectiveCamera, type Vector3 } from 'three'
import type { Rect } from '@/lib/game/room-layouts'
import type { PlayerMove } from './room-player'

export type PersonView = 'third' | 'first'

const EYE = 1.55
const THIRD = { height: 1.5, back: 3.2, pitch: -0.26 }
const FIRST_PITCH = { standing: -0.06, seated: -0.3 }
const PITCH_MIN = -1.1
const PITCH_MAX = 0.7
/** After you look around by hand, the camera leaves your angle alone for this long. */
const HANDS_OFF_MS = 1200

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Third person (behind your shoulder) and first person (through your eyes). Drag to look around;
 * while you walk the camera swings round behind you, so one thumb is enough. Positions are the
 * room model's own plus `offset`, and the camera stays inside `bounds` (the walls).
 */
export function PersonCamera({
  view,
  bounds,
  offset,
  move,
  yaw,
}: {
  view: PersonView
  bounds: Rect
  offset: Vector3
  move: RefObject<PlayerMove | null>
  /** Shared with the player: which way "up" on the stick walks. */
  yaw: RefObject<number | null>
}) {
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const pitch = useRef(THIRD.pitch)
  const touchedAt = useRef(0)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const wasSeated = useRef(false)

  useEffect(() => {
    const m = move.current
    const seated = m?.pose === 'sit'
    // Facing the way you face, whichever view you came from
    if (yaw.current === null || seated) yaw.current = (m?.h ?? Math.PI) + Math.PI
    pitch.current = view === 'third' ? THIRD.pitch : seated ? FIRST_PITCH.seated : FIRST_PITCH.standing
    wasSeated.current = seated
  }, [view, move, yaw])

  // Back to the raised view: its own fixed directions again
  useEffect(
    () => () => {
      yaw.current = null
    },
    [yaw],
  )

  useEffect(() => {
    if (!(camera instanceof PerspectiveCamera)) return
    camera.fov = size.width < size.height ? 72 : 58
    camera.zoom = 1
    camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }, [camera, size.width, size.height])

  useEffect(() => {
    const el = gl.domElement
    const down = (e: PointerEvent) => {
      if (!drag.current) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const look = (e: PointerEvent) => {
      const d = drag.current
      if (!d || d.id !== e.pointerId || yaw.current === null) return
      yaw.current -= (e.clientX - d.x) * 0.006
      pitch.current = clamp(pitch.current - (e.clientY - d.y) * 0.004, PITCH_MIN, PITCH_MAX)
      drag.current = { id: d.id, x: e.clientX, y: e.clientY }
      touchedAt.current = performance.now()
    }
    const up = (e: PointerEvent) => {
      if (drag.current?.id === e.pointerId) drag.current = null
    }
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', look)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', look)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [gl, yaw])

  useFrame((_, delta) => {
    const m = move.current
    if (!m || yaw.current === null) return
    const seated = m.pose === 'sit'
    if (seated !== wasSeated.current) {
      wasSeated.current = seated
      if (seated) yaw.current = m.h + Math.PI
      if (view === 'first') pitch.current = seated ? FIRST_PITCH.seated : FIRST_PITCH.standing
    }
    if (m.moving && performance.now() - touchedAt.current > HANDS_OFF_MS) {
      const off = wrap(m.h + Math.PI - yaw.current)
      // Walking straight back toward the camera doesn't spin it
      if (Math.abs(off) < 2.3) yaw.current += off * Math.min(1, delta * 1.5)
    }

    const y = yaw.current
    const p = pitch.current
    const fx = -Math.sin(y)
    const fz = -Math.cos(y)
    let cx = m.x
    let cy = m.y + EYE
    let cz = m.z
    if (view === 'first') {
      cx += fx * 0.1
      cz += fz * 0.1
    } else {
      const flat = Math.cos(p) * THIRD.back
      cx = clamp(m.x - fx * flat, bounds[0], bounds[2])
      cz = clamp(m.z - fz * flat, bounds[1], bounds[3])
      cy = clamp(m.y + THIRD.height - Math.sin(p) * THIRD.back, 0.35, 3.2)
    }
    camera.position.set(cx + offset.x, cy + offset.y, cz + offset.z)
    camera.rotation.set(p, y, 0, 'YXZ')
  })

  return null
}
