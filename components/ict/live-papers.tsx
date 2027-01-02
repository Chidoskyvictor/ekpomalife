'use client'

import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { CanvasTexture, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { NO_PAPER, readPaper, townPaper } from '@/lib/game/exam-share'
import { ICT_GLASS } from '@/lib/game/ict-desk'
import { ICT_DESKS, ICT_NPCS } from '@/lib/game/ict-hall'

/* The papers on other people's screens: the real question each one is on, with what they picked. */

const W = 640
const H = 512
const LETTERS = 'ABCD'
const GLASS = new PlaneGeometry(ICT_GLASS.w, ICT_GLASS.h)

function wrap(g: CanvasRenderingContext2D, text: string, width: number, most: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const longer = line ? `${line} ${word}` : word
    if (line && g.measureText(longer).width > width) {
      lines.push(line)
      line = word
    } else line = longer
  }
  lines.push(line)
  if (lines.length > most) {
    lines.length = most
    lines[most - 1] += '…'
  }
  return lines
}

function paint(g: CanvasRenderingContext2D, shared: string) {
  const family = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif'
  const font = (weight: number, size: number) => (g.font = `${weight} ${size}px ${family}`)
  const box = (x: number, y: number, w: number, h: number, fill: string, line?: string) => {
    g.beginPath()
    g.roundRect(x, y, w, h, 12)
    g.fillStyle = fill
    g.fill()
    if (!line) return
    g.strokeStyle = line
    g.lineWidth = 3
    g.stroke()
  }
  const paper = readPaper(shared)
  g.textBaseline = 'middle'
  g.fillStyle = '#edf1f7'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#1f55c4'
  g.fillRect(0, 0, W, 56)
  g.fillStyle = '#ffffff'
  font(800, 26)
  g.fillText(paper?.course ?? 'Ekpoma Life ICT', 20, 30)
  g.fillStyle = paper ? '#ffffff' : '#14213a'
  if (!paper) {
    font(800, 38)
    g.fillText('Find my course', 24, 112)
    box(24, 150, W - 48, 84, '#ffffff', '#c5d0e0')
    g.fillStyle = '#14213a'
    font(700, 28)
    g.fillText('GST111', 44, 193)
    return
  }
  g.textAlign = 'right'
  font(700, 24)
  g.fillText(`${paper.number} of ${paper.total}`, W - 20, 30)
  g.textAlign = 'left'
  g.fillStyle = '#14213a'
  font(700, 32)
  wrap(g, paper.question.prompt, W - 48, 5).forEach((line, i) => g.fillText(line, 24, 92 + i * 41))
  paper.question.choices.forEach((choice, c) => {
    const x = 20 + (c % 2) * 304
    const y = 308 + Math.floor(c / 2) * 98
    const picked = paper.choice === c
    box(x, y, 296, 88, picked ? '#e8effc' : '#ffffff', picked ? '#1f55c4' : '#c5d0e0')
    box(x + 12, y + 24, 40, 40, picked ? '#1f55c4' : '#e3eaf5')
    g.fillStyle = picked ? '#ffffff' : '#14213a'
    font(800, 24)
    g.textAlign = 'center'
    g.fillText(LETTERS[c]!, x + 32, y + 45)
    g.textAlign = 'left'
    g.fillStyle = '#14213a'
    font(picked ? 700 : 500, 23)
    const lines = wrap(g, choice, 222, 2)
    lines.forEach((line, i) => g.fillText(line, x + 62, y + 45 + (i - (lines.length - 1) / 2) * 27))
  })
}

function Paper({ desk, shared }: { desk: { x: number; z: number }; shared: string }) {
  const made = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    map.anisotropy = 8
    return { g: canvas.getContext('2d')!, map, paint: new MeshBasicMaterial({ map, toneMapped: false }) }
  }, [])
  useLayoutEffect(() => {
    paint(made.g, shared)
    made.map.needsUpdate = true
  }, [made, shared])
  useEffect(
    () => () => {
      made.map.dispose()
      made.paint.dispose()
    },
    [made],
  )
  return <mesh geometry={GLASS} material={made.paint} position={[desk.x, ICT_GLASS.y, desk.z + ICT_GLASS.dz + 0.002]} raycast={() => null} dispose={null} />
}

const TOWN = ICT_NPCS.filter((n) => n.seat)

/** `papers`: "seat=paper" for every player at a computer, comma separated. `near`: you're sitting among them, so the town's students turn their pages too. */
export default function LivePapers({ papers, near }: { papers: string; near: boolean }) {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    if (!near) return
    const id = window.setInterval(() => setSeconds((s) => s + 2), 2000)
    return () => window.clearInterval(id)
  }, [near])
  const shown = [
    ...TOWN.map((n, i) => [n.seat!, townPaper(i, seconds)] as const),
    ...papers.split(',').filter(Boolean).map((p) => p.split('=') as [string, string]),
  ]
  return (
    <>
      {shown.map(([seat, shared]) => {
        const desk = ICT_DESKS.find((d) => d.id === seat)
        return desk ? <Paper key={seat} desk={desk} shared={shared || NO_PAPER} /> : null
      })}
    </>
  )
}
