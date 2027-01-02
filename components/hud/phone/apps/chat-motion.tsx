'use client'

import { useEffect, useState, type PointerEvent, type ReactNode } from 'react'
import styles from './chat-motion.module.css'

/* The life in Messages: pages slide the way you're going, and each icon moves like the thing it is when touched. */

type Way = 'in' | 'back' | ''
let way: Way = ''

/** Say which way the next page goes, just before changing it. */
export function goingTo(next: Way) {
  way = next
}

const SPRING = 'cubic-bezier(0.3, 1.5, 0.5, 1)'
const MOVES: Record<string, { frames: Keyframe[]; ms: number; easing?: string }> = {
  // A bell swings from its top
  ring: { frames: [0, 20, -16, 11, -7, 3, 0].map((d) => ({ transform: `rotate(${d}deg)`, transformOrigin: '50% 10%' })), ms: 620 },
  // A phone buzzes
  shake: { frames: [0, -14, 12, -12, 9, -5, 0].map((d) => ({ transform: `rotate(${d}deg)` })), ms: 460 },
  // A coin turns over
  flip: { frames: [{ transform: 'rotateY(0) scale(1)' }, { transform: 'rotateY(180deg) scale(1.25)' }, { transform: 'rotateY(360deg) scale(1)' }], ms: 560, easing: 'cubic-bezier(0.3, 0.8, 0.3, 1)' },
  spin: { frames: [{ transform: 'rotate(0)' }, { transform: 'rotate(180deg)' }], ms: 480, easing: SPRING },
  hop: { frames: [0, -5, 1.5, -1.5, 0].map((y) => ({ transform: `translateY(${y}px)` })), ms: 440 },
  nudge: { frames: [0, -5, 1.5, 0].map((x) => ({ transform: `translateX(${x}px)` })), ms: 320 },
}

/** Runs on touch-down, so it has started before the page changes. */
function play(e: PointerEvent) {
  const button = (e.target as Element).closest<HTMLElement>('button')
  if (!button || (button as HTMLButtonElement).disabled) return
  const move = MOVES[button.dataset.move ?? (button.getAttribute('aria-label')?.startsWith('Back') ? 'nudge' : '')]
  const icon = button.querySelector('svg, [data-icon]')
  if (!move || !icon || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  icon.animate(move.frames, { duration: move.ms, easing: move.easing ?? 'ease-out' })
}

/** One page of Messages. */
export function Screen({ className, children }: { className: string; children: ReactNode }) {
  // Kept from the moment it opened: the way in never changes under a page that's already there
  const [from] = useState(way)
  useEffect(
    () => () => {
      way = ''
    },
    [],
  )
  return (
    <div className={`${className} ${styles.page}`} data-way={from} onPointerDown={play}>
      {children}
    </div>
  )
}
