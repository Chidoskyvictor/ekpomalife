import { cardScene, ordinal, timeTaken, type Place } from './ict-api'

/* The score card people share, drawn on the phone (a light JPEG). The picture is the inside of the hall, and never shows the player's own questions or answers. */

export type CardShape = 'square' | 'story'
const SIZES: Record<CardShape, readonly [number, number]> = { square: [1080, 1080], story: [1080, 1920] }

export type CardFacts = {
  name: string | null
  course: string
  score: number
  total: number
  seconds: number
  place: Place | null
  week: boolean
  /** What people can type: "ekpomalife.app/c/abcdefg" */
  address: string
  code: string
}

const INK = '#14213a'
const MUTED = '#4d5b75'
const BLUE = '#1f55c4'
const YELLOW = '#ffc23a'

function load(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/** The biggest size that fits `width`. */
function fitText(g: CanvasRenderingContext2D, text: string, width: number, size: number, weight: number, font: string) {
  let px = size
  do g.font = `${weight} ${px}px ${font}`
  while (g.measureText(text).width > width && (px -= 2) > 20)
}

/** One top corner cut, like the low-poly world. */
function panel(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cut: number) {
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x + w - cut, y)
  g.lineTo(x + w, y + cut)
  g.lineTo(x + w, y + h)
  g.lineTo(x, y + h)
  g.closePath()
  g.fill()
}

export async function drawScoreCard(shape: CardShape, f: CardFacts): Promise<Blob> {
  const [W, H] = SIZES[shape]
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) throw new Error('Could not draw the card.')
  const font = `${getComputedStyle(document.documentElement).getPropertyValue('--font-jakarta') || 'system-ui'}, system-ui, sans-serif`
  const [hall, logo] = await Promise.all([load(`/ict/card-${cardScene(f.code)}-${shape === 'square' ? 'wide' : 'tall'}.jpg`), load('/icon-192.png'), document.fonts.load(`800 60px ${font}`).catch(() => null)])

  const M = 72
  const panelTop = shape === 'square' ? 470 : 1010
  // Inside the hall
  g.fillStyle = '#dfe8f5'
  g.fillRect(0, 0, W, H)
  if (hall) {
    const k = Math.max(W / hall.width, (panelTop + 60) / hall.height)
    g.drawImage(hall, (W - hall.width * k) / 2, (panelTop + 60 - hall.height * k) / 2, hall.width * k, hall.height * k)
  }

  g.textBaseline = 'middle'
  if (f.week) {
    fitText(g, 'Challenge week', 400, 40, 800, font)
    g.fillStyle = YELLOW
    panel(g, M, shape === 'square' ? 56 : 150, g.measureText('Challenge week').width + 56, 76, 22)
    g.fillStyle = INK
    g.fillText('Challenge week', M + 28, (shape === 'square' ? 56 : 150) + 40)
  }

  // The paper
  g.fillStyle = '#ffffff'
  panel(g, 0, panelTop, W, H - panelTop, 90)
  g.fillStyle = BLUE
  g.fillRect(0, panelTop, W - 90, 10)
  const wide = W - M * 2
  const big = shape === 'story'
  const line = (text: string, y: number, size_: number, weight: number, color: string) => {
    g.fillStyle = color
    fitText(g, text, wide, size_, weight, font)
    g.fillText(text, M, y)
  }
  line(f.name ? `${f.name} scored` : 'I scored', panelTop + (big ? 90 : 68), big ? 52 : 42, 700, MUTED)
  // The score is the picture; the course sits on its line
  const score = `${f.score}/${f.total}`
  const scoreY = panelTop + (big ? 240 : 186)
  g.fillStyle = BLUE
  g.font = `800 ${big ? 230 : 180}px ${font}`
  g.fillText(score, M - 6, scoreY)
  const after = g.measureText(score).width + M + 28
  g.fillStyle = INK
  fitText(g, `in ${f.course}`, W - after - M, big ? 84 : 72, 800, font)
  g.fillText(`in ${f.course}`, after, scoreY + (big ? 46 : 36))
  line(`Finished in ${timeTaken(f.seconds)}`, panelTop + (big ? 400 : 312), big ? 46 : 38, 600, INK)
  // The game's name, across from the time, so nothing covers the picture
  const nameY = panelTop + (big ? 400 : 312)
  g.font = `800 ${big ? 46 : 38}px ${font}`
  const nameX = W - M - g.measureText('Ekpoma Life').width
  g.fillText('Ekpoma Life', nameX, nameY)
  if (logo) g.drawImage(logo, nameX - 66, nameY - 29, 54, 54)
  if (f.place) line(`${f.place.department} is ${ordinal(f.place.place)} this week`, panelTop + (big ? 466 : 370), big ? 46 : 38, 700, '#0b6e3d')

  // The dare, and the address people can type
  const bar = big ? 220 : 168
  const barY = H - bar - (big ? 150 : 0)
  g.fillStyle = YELLOW
  if (shape === 'square') g.fillRect(0, barY, W, bar)
  else panel(g, M, barY, wide, bar, 50)
  g.fillStyle = INK
  const inset = shape === 'square' ? M : M + 48
  fitText(g, 'Think you can beat me? Tap to try', W - inset * 2, 48, 800, font)
  g.fillText('Think you can beat me? Tap to try', inset, barY + bar * 0.34)
  fitText(g, f.address, W - inset * 2, 40, 600, font)
  g.fillText(f.address, inset, barY + bar * 0.7)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the card.'))), 'image/jpeg', 0.86))
}
