'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, MeshStandardMaterial, type Group, type Mesh } from 'three'
import { deskView } from '@/lib/game/desk-view'
import type { Appearance } from '@/lib/game/look'

const GLB = '/models/desk-hands.glb?v=2'
const DESK_TOP = 0.76
/**
 * Turning to someone beside you (radians), your arms slide back off the desk, then sink out of view (metres), so you
 * never see them from the side or where they end.
 */
const DROP = { from: 0.18, off: 0.4, to: 0.58, back: 0.36, down: 0.55 }
/** How far the mouse slides on the desk as the pointer crosses the whole glass (metres). */
const SLIDE = { x: 0.034, z: 0.026 }
/** One click: slide there, press, let go (seconds). */
const REACH = 0.13
const CLICK = 0.17
const KEY = 0.2
const FINGERS = ['Index', 'Middle', 'Ring'] as const

const ease = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const bump = (t: number, length: number) => (t <= 0 || t >= length ? 0 : Math.sin((t / length) * Math.PI))

/**
 * Your own arms at the desk (scripts/blender/desk-hands.py), in your own skin and your top's colour: left on the keys, right on the
 * mouse. The right hand slides and clicks when you tap something on the screen; the left presses a key for the
 * buttons on the desk. Between answers both rest.
 */
export function DeskHands({ desk, look }: { desk: { x: number; z: number }; look: Appearance }) {
  const { skin, topColor } = look
  const { scene } = useGLTF(GLB)
  const mouseHand = useRef<Group>(null)
  const keyHand = useRef<Group>(null)
  const mouse = useRef<Group>(null)
  const made = useMemo(() => {
    const root = scene.clone(true)
    const skinPaint = new MeshStandardMaterial({ color: skin, roughness: 0.62, metalness: 0.02 })
    const nailPaint = new MeshStandardMaterial({ color: new Color(skin).lerp(new Color('#ffd9c7'), 0.5), roughness: 0.4 })
    const sleevePaint = new MeshStandardMaterial({ color: topColor, roughness: 0.88 })
    const own: Record<string, MeshStandardMaterial> = { Skin: skinPaint, Nail: nailPaint, Sleeve: sleevePaint }
    root.traverse((o) => {
      const mesh = o as Mesh
      if (!mesh.isMesh) return
      mesh.material = own[(mesh.material as MeshStandardMaterial).name] ?? mesh.material
      mesh.castShadow = true
      mesh.frustumCulled = false
      mesh.raycast = () => null
      if (mesh.morphTargetInfluences) mesh.morphTargetInfluences = mesh.morphTargetInfluences.map(() => 0)
    })
    return { left: root.getObjectByName('HandL')!, right: root.getObjectByName('HandR')!, mouse: root.getObjectByName('Mouse')!, paints: [skinPaint, nailPaint, sleevePaint] }
  }, [scene, skin, topColor])
  useEffect(() => () => made.paints.forEach((p) => p.dispose()), [made])

  const anim = useRef({ clicks: deskView.clicks, keys: deskView.keys, click: 9, key: 9, finger: 0, x: 0, z: 0 })
  useFrame((_, delta) => {
    const a = anim.current
    const dt = Math.min(delta, 0.05)
    if (deskView.clicks !== a.clicks) {
      a.clicks = deskView.clicks
      a.click = 0
    }
    if (deskView.keys !== a.keys) {
      a.keys = deskView.keys
      a.key = 0
      a.finger = (a.finger + 1) % 3
    }
    a.click += dt
    a.key += dt
    const k = 1 - Math.exp(-dt * 22)
    a.x += ((deskView.at.u - 0.5) * SLIDE.x - a.x) * k
    a.z += ((deskView.at.v - 0.5) * SLIDE.z - a.z) * k
    const press = bump(a.click - REACH, CLICK)
    const tap = bump(a.key, KEY)
    const turned = Math.abs(deskView.yaw)
    const back = ease(turned, DROP.from, DROP.off) * DROP.back
    const down = ease(turned, DROP.off - 0.08, DROP.to) * DROP.down
    mouse.current?.position.set(a.x, 0, a.z)
    mouseHand.current?.position.set(a.x, -press * 0.0015 - down, a.z + back)
    keyHand.current?.position.set(0, -tap * 0.002 - down, back)
    const bend = (root: typeof made.left, name: string, w: number) =>
      root.traverse((o) => {
        const mesh = o as Mesh
        const i = mesh.morphTargetDictionary?.[name]
        if (i !== undefined && mesh.morphTargetInfluences) mesh.morphTargetInfluences[i] = w
      })
    bend(made.right, 'Click', press)
    FINGERS.forEach((f, i) => bend(made.left, f, i === a.finger ? tap : 0))
  })

  return (
    <group position={[desk.x, DESK_TOP, desk.z]}>
      <group ref={mouseHand}>
        <primitive object={made.right} />
      </group>
      <group ref={mouse}>
        <primitive object={made.mouse} />
      </group>
      <group ref={keyHand}>
        <primitive object={made.left} />
      </group>
    </group>
  )
}

/** Fetched on walking into the ICT, so your hands are there when you sit. */
export const preloadDeskHands = () => useGLTF.preload(GLB)
