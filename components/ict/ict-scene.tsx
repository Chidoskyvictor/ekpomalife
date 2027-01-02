'use client'

import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace, type Group, type Material, type Mesh, type Object3D } from 'three'
import { CharacterFigure } from '@/components/look/character-figure'
import { ICT_QUEUE } from '@/lib/game/ict-hall'
import { look } from '@/lib/game/food-room'

/** Paints campus time (and the exam hours) on the wall clock's blank face. */
export function IctClock({ root, clock }: { root: Object3D; clock: () => number }) {
  useLayoutEffect(() => {
    const mesh = root.getObjectByName('ClockFace') as Mesh | undefined
    if (!mesh?.isMesh) return
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 174
    const g = canvas.getContext('2d')!
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    map.flipY = false // glTF UVs run top-down
    const draw = () => {
      const m = clock()
      const h = Math.floor(m / 60)
      g.fillStyle = '#13203a'
      g.fillRect(0, 0, 512, 174)
      g.textAlign = 'center'
      g.fillStyle = '#ffc23a'
      g.font = '800 104px system-ui, sans-serif'
      g.fillText(`${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`, 256, 104)
      g.fillStyle = '#f5f1e8'
      g.font = '600 30px system-ui, sans-serif'
      g.fillText('CBT exams 9 AM – 1 PM', 256, 152)
      map.needsUpdate = true
    }
    draw()
    const id = window.setInterval(draw, 5000)
    const original = mesh.material as Material
    const face = new MeshBasicMaterial({ map, toneMapped: false })
    mesh.material = face
    return () => {
      window.clearInterval(id)
      mesh.material = original
      face.dispose()
      map.dispose()
    }
  }, [root, clock])
  return null
}

const QUEUE_LOOKS = [
  look('man', 'afro', 'casual', '#5a3620', '#3fae63', '#1f4580'),
  look('woman', 'braids', 'casual', '#7a4b2c', '#ffb92e', '#252b36'),
  look('man', 'lowcut', 'hoodie', '#4a2c1a', '#f2695c', '#252b36'),
]
const FRONT_Z = 5.9
const GAP = 0.75
/** Past the door they head for the back aisle and are gone. */
const GONE_Z = 3.95

/** The students ahead of you: they shuffle forward as each one is called into the hall. */
export function IctQueue({ ahead }: { ahead: number }) {
  return (
    <>
      {QUEUE_LOOKS.slice(0, ICT_QUEUE.ahead).map((appearance, i) => (
        <Queuer key={i} place={i} called={ICT_QUEUE.ahead - ahead} appearance={appearance} />
      ))}
    </>
  )
}

function Queuer({ place, called, appearance }: { place: number; called: number; appearance: (typeof QUEUE_LOOKS)[number] }) {
  const body = useRef<Group>(null)
  const moving = useRef(false)
  const target = useRef(FRONT_Z + place * GAP)
  useEffect(() => {
    const slot = place - called
    target.current = slot < 0 ? GONE_Z : FRONT_Z + slot * GAP
  }, [place, called])
  useFrame((_, delta) => {
    const g = body.current
    if (!g || !g.visible) return
    const left = g.position.z - target.current
    moving.current = left > 0.02
    if (moving.current) g.position.z -= Math.min(left, 1.3 * Math.min(delta, 0.05))
    else if (target.current === GONE_Z) g.visible = false
  })
  return (
    <group ref={body} position={[0, 0, FRONT_Z + place * GAP]} rotation={[0, Math.PI, 0]}>
      <CharacterFigure appearance={appearance} moving={moving} />
    </group>
  )
}
