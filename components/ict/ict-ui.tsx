'use client'

import { Box, Eye, PersonStanding } from 'lucide-react'
import { useEffect, useState, type RefObject } from 'react'
import { hapticTap } from '@/components/hud/haptic'
import type { PersonView } from '@/components/room/person-camera'
import { ICT_WAIT_SECONDS, queueStatus } from '@/lib/game/ict-hall'
import './campus-tokens.css'
import styles from './ict.module.css'

export type RoomViewMode = 'iso' | PersonView

const VIEWS: Record<RoomViewMode, { label: string; name: string; next: RoomViewMode; Icon: typeof Eye }> = {
  iso: { label: 'Room', name: 'room view', next: 'third', Icon: Box },
  third: { label: '3rd', name: 'third person', next: 'first', Icon: PersonStanding },
  first: { label: '1st', name: 'first person', next: 'iso', Icon: Eye },
}

/** One button, three views: room → third person → first person → room. Shows the view you're in. */
export function ViewButton({ view, onChange, bottom }: { view: RoomViewMode; onChange: (view: RoomViewMode) => void; bottom: number }) {
  const { label, name, next, Icon } = VIEWS[view]
  return (
    <button
      type="button"
      data-ui="campus"
      className={styles.view}
      style={{ bottom }}
      aria-label={`Camera: ${name}. Tap for ${VIEWS[next].name}`}
      onClick={() => {
        hapticTap()
        onChange(next)
      }}
    >
      <Icon size={22} aria-hidden="true" />
      {label}
    </button>
  )
}

/** Seconds left in the lobby queue; `admitted` when your turn comes or you skip. Runs only while `active`. */
export function useLobbyQueue(active: boolean) {
  const [left, setLeft] = useState(ICT_WAIT_SECONDS)
  const [skipped, setSkipped] = useState(false)
  const waiting = active && !skipped && left > 0
  useEffect(() => {
    if (!waiting) return
    const id = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => window.clearInterval(id)
  }, [waiting])
  return { left, admitted: skipped || left === 0, skip: () => setSkipped(true) }
}

/** The waiting card: who's ahead, how long, and Skip. `closed` names the opening time instead. */
export function LobbyCard({ left, closed, onSkip }: { left: number; closed: string | null; onSkip: () => void }) {
  if (closed) {
    return (
      <div className={styles.card} data-ui="campus">
        <div className={styles.row}>
          <strong>The CBT hall is locked</strong>
        </div>
        <p className={styles.note}>You can look around the lobby until then.</p>
        <button type="button" className={styles.primary} disabled>
          {closed}
        </button>
      </div>
    )
  }
  return (
    <div className={styles.card} data-ui="campus">
      <div className={styles.row}>
        <strong aria-live="polite">{queueStatus(left).text}</strong>
        <span className={styles.time}>{left} s</span>
      </div>
      <span className={styles.track} aria-hidden="true">
        <span className={styles.fill} style={{ transform: `scaleX(${1 - left / ICT_WAIT_SECONDS})` }} />
      </span>
      <button
        type="button"
        className={styles.primary}
        onClick={() => {
          hapticTap()
          onSkip()
        }}
      >
        Skip the wait
      </button>
    </div>
  )
}

/** Distance (px) from the bottom of `root` to just above its place sheet, for controls that sit on top of it. */
export function useAboveSheet(root: RefObject<HTMLElement | null>, key: unknown) {
  const [space, setSpace] = useState({ bottom: 160, height: 740 })
  useEffect(() => {
    const el = root.current
    const sheet = el?.querySelector<HTMLElement>('[data-place-sheet]')
    if (!el || !sheet) return
    const place = () => {
      const r = el.getBoundingClientRect()
      setSpace({ bottom: Math.round(r.bottom - sheet.getBoundingClientRect().top + 12), height: r.height })
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(sheet)
    ro.observe(el)
    return () => ro.disconnect()
  }, [root, key])
  return space
}
