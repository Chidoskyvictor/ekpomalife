'use client'

import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, BufferGeometry, CanvasTexture, Float32BufferAttribute, Matrix4, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, SRGBColorSpace, type InstancedMesh } from 'three'
import { ICT_GLASS } from '@/lib/game/ict-desk'
import { ICT_DESKS, ICT_NPCS } from '@/lib/game/ict-hall'
import { preloadDeskHands } from './desk-hands'

const LivePapers = lazy(() => import('./live-papers'))

const COLS = 4
const ROWS = 3
const TILE = [400, 320] as const
const EXAM_TILE = COLS * ROWS - 1
const NAMES = ['Ekpoma Life ICT', 'AAU ICT']
/** Wallpapers: deep colour, bright colour, and the facet across them. */
const WALLPAPERS = [
  ['#1746b8', '#3f8cff', '#7fd0ff'],
  ['#0f7a54', '#2fc98a', '#a6f2c9'],
  ['#c2410c', '#ff8a3d', '#ffd08a'],
  ['#5b2bc4', '#9a6bff', '#d9c2ff'],
  ['#0e6f8f', '#2cc1e0', '#b0f1ff'],
  ['#b3204f', '#ff5f8a', '#ffc2d3'],
  ['#b57a00', '#ffc23a', '#fff0b8'],
  ['#1f3a8a', '#5b7cff', '#ffc23a'],
  ['#14665c', '#35c9b4', '#ffd76a'],
  ['#8a1f8f', '#e05be6', '#ffd0ff'],
  ['#2b3f63', '#5f86c9', '#d5e6ff'],
] as const

/** Every picture the monitors can show, side by side on one canvas: wallpapers, then an exam in progress. */
function paint() {
  const [w, h] = TILE
  const canvas = document.createElement('canvas')
  canvas.width = w * COLS
  canvas.height = h * ROWS
  const g = canvas.getContext('2d')!
  const poly = (color: string, ...p: number[]) => {
    g.fillStyle = color
    g.beginPath()
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]! * w, p[i + 1]! * h)
    g.fill()
  }
  const at = (tile: number, draw: () => void) => {
    g.save()
    g.translate((tile % COLS) * w, Math.floor(tile / COLS) * h)
    g.beginPath()
    g.rect(0, 0, w, h)
    g.clip()
    draw()
    g.restore()
  }
  WALLPAPERS.forEach(([deep, bright, facet], i) =>
    at(i, () => {
      g.fillStyle = bright
      g.fillRect(0, 0, w, h)
      const s = (i % 4) * 0.08
      poly(deep, 0, 0.55 + s, 0.45, 0.25, 1, 0.75 - s, 1, 1, 0, 1)
      g.globalAlpha = 0.5
      poly(facet, 0.45, 0.25, 1, 0.75 - s, 1, 0, 0.7, 0)
      g.globalAlpha = 1
      g.textAlign = 'center'
      g.fillStyle = '#ffffff'
      g.shadowColor = 'rgba(0,0,0,0.45)'
      g.shadowBlur = 10
      g.font = `800 ${i % 2 ? 72 : 47}px system-ui, sans-serif`
      g.fillText(NAMES[i % 2]!, w / 2, h * 0.52)
      g.font = '600 22px system-ui, sans-serif'
      g.fillText('Sit down to start', w / 2, h * 0.64)
      g.shadowBlur = 0
      // taskbar
      g.fillStyle = 'rgba(255,255,255,0.92)'
      g.fillRect(0, h - 30, w, 30)
      ;[deep, bright, facet].forEach((c, k) => {
        g.fillStyle = c
        g.fillRect(12 + k * 28, h - 23, 16, 16)
      })
    }),
  )
  at(EXAM_TILE, () => {
    g.fillStyle = '#edf1f7'
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#1f55c4'
    g.fillRect(0, 0, w, 44)
    g.fillStyle = '#ffffff'
    g.font = '800 22px system-ui, sans-serif'
    g.fillText('GST111', 14, 30)
    g.fillText('12:40', w - 78, 30)
    g.fillRect(14, 58, w - 28, 92)
    g.fillStyle = '#5f6f8c'
    g.fillRect(28, 78, w - 90, 12)
    g.fillRect(28, 104, w - 150, 12)
    for (let k = 0; k < 4; k++) {
      const x = 14 + (k % 2) * (w / 2 - 8)
      const y = 166 + Math.floor(k / 2) * 72
      g.fillStyle = k === 2 ? '#1f55c4' : '#ffffff'
      g.fillRect(x, y, w / 2 - 20, 60)
      g.fillStyle = k === 2 ? '#ffffff' : '#5f6f8c'
      g.fillRect(x + 16, y + 24, w / 2 - 90, 12)
    }
  })
  return canvas
}

/** Keyboard top: five rows of keys and a space bar. */
function paintKeys() {
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 140
  const g = canvas.getContext('2d')!
  g.fillStyle = '#2b3342'
  g.fillRect(0, 0, 360, 140)
  const key = (x: number, y: number, w: number, c = '#e9eef6') => {
    g.fillStyle = '#9aa6b8'
    g.fillRect(x, y, w, 20)
    g.fillStyle = c
    g.fillRect(x, y, w, 16)
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 13; c++) key(12 + c * 26, 10 + r * 25, 22)
  key(12, 110, 48)
  key(64, 110, 48)
  key(116, 110, 152)
  key(272, 110, 74, '#ffc23a')
  return canvas
}

type Quad = { x: number; y: number; z: number; w: number; h: number; uv: [number, number, number, number]; flat?: boolean }

/** Many flat pictures as one mesh, so 40 screens cost one draw. */
function quads(list: Quad[]) {
  const pos: number[] = []
  const uv: number[] = []
  for (const { x, y, z, w, h, uv: [u0, v0, u1, v1], flat } of list) {
    const p = (sx: number, sy: number) => pos.push(x + (sx * w) / 2, flat ? y : y + (sy * h) / 2, flat ? z - (sy * h) / 2 : z)
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
      p(sx, sy)
      uv.push(sx < 0 ? u0 : u1, sy < 0 ? v0 : v1)
    }
  }
  const geometry = new BufferGeometry()
  const up = list.flatMap((q) => Array.from({ length: 6 }, () => (q.flat ? [0, 1, 0] : [0, 0, 1])).flat())
  geometry.setAttribute('normal', new Float32BufferAttribute(up, 3))
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return geometry
}

const MOUSE_SHAPE = new SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)
const MOUSE_PAINT = new MeshLambertMaterial({ color: '#c3cad3' })

/** A mouse on every desk but yours (that one is in your hand: desk-hands.tsx). */
function Mice({ skip }: { skip?: string }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const at = new Matrix4()
    ICT_DESKS.forEach((d, i) => {
      const s = d.id === skip ? 0 : 1
      ref.current?.setMatrixAt(i, at.makeScale(0.031 * s, 0.036 * s, 0.055 * s).setPosition(d.x + 0.145, 0.76, d.z + 0.088))
    })
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true
  }, [skip])
  return <instancedMesh ref={ref} args={[MOUSE_SHAPE, MOUSE_PAINT, ICT_DESKS.length]} frustumCulled={false} raycast={() => null} dispose={null} />
}

/** `taken`: seat ids with a player on them, comma separated (their screens show a paper: `papers`). The 40 monitors, switched on: self-lit pictures (never dimmed by the room) with a glow around each. */
export function IctScreens({ taken, papers, mine }: { taken: string; papers: string; mine?: string }) {
  useEffect(preloadDeskHands, [])
  const screens = useMemo(() => {
    const busy = new Set([...ICT_NPCS.map((n) => n.seat), ...taken.split(',')])
    const { w, h, y, dz } = ICT_GLASS
    return quads(
      ICT_DESKS.map((d, i) => {
        // 7 and 11 share no factor, so neighbours in a row or column never match
        const tile = busy.has(d.id) ? EXAM_TILE : (i * 7 + Math.floor(i / 8) * 2) % WALLPAPERS.length
        const u = (tile % COLS) / COLS
        const v = 1 - (Math.floor(tile / COLS) + 1) / ROWS
        return { x: d.x, y, z: d.z + dz, w, h, uv: [u, v, u + 1 / COLS, v + 1 / ROWS] }
      }),
    )
  }, [taken])
  useEffect(() => () => screens.dispose(), [screens])
  const made = useMemo(() => {
    const { w, h, y, dz } = ICT_GLASS
    const glow = quads(
      ICT_DESKS.flatMap((d): Quad[] => [
        { x: d.x, y, z: d.z + dz - 0.001, w: w * 1.5, h: h * 1.6, uv: [0, 0, 1, 1] },
        { x: d.x, y: 0.764, z: d.z - 0.04, w: w * 1.1, h: 0.16, uv: [0, 0, 1, 1], flat: true },
      ]),
    )
    const keys = quads(ICT_DESKS.map((d) => ({ x: d.x - 0.07, y: 0.782, z: d.z + 0.085, w: 0.28, h: 0.13, uv: [0, 0, 1, 1], flat: true })))
    const keyTop = new CanvasTexture(paintKeys())
    keyTop.colorSpace = SRGBColorSpace
    keyTop.anisotropy = 4
    const picture = new CanvasTexture(paint())
    picture.colorSpace = SRGBColorSpace
    picture.anisotropy = 4
    const soft = document.createElement('canvas')
    soft.width = soft.height = 64
    const g = soft.getContext('2d')!
    const fade = g.createRadialGradient(32, 32, 6, 32, 32, 32)
    fade.addColorStop(0, '#9cc8ff')
    fade.addColorStop(0.6, '#2b4a75')
    fade.addColorStop(1, '#000000')
    g.fillStyle = fade
    g.fillRect(0, 0, 64, 64)
    const light = new CanvasTexture(soft)
    light.colorSpace = SRGBColorSpace
    return {
      glow,
      keys,
      keyTop: new MeshLambertMaterial({ map: keyTop }),
      picture: new MeshBasicMaterial({ map: picture, toneMapped: false }),
      light: new MeshBasicMaterial({ map: light, toneMapped: false, transparent: true, opacity: 0.55, blending: AdditiveBlending, depthWrite: false }),
    }
  }, [])
  useEffect(
    () => () => {
      made.glow.dispose()
      made.keys.dispose()
      for (const m of [made.picture, made.light, made.keyTop]) {
        m.map?.dispose()
        m.dispose()
      }
    },
    [made],
  )
  return (
    <>
      <mesh geometry={screens} material={made.picture} raycast={() => null} />
      <mesh geometry={made.keys} material={made.keyTop} raycast={() => null} />
      <mesh geometry={made.glow} material={made.light} raycast={() => null} />
      <Mice skip={mine} />
      <Suspense fallback={null}>
        <LivePapers papers={papers} near={Boolean(mine)} />
      </Suspense>
    </>
  )
}
