'use client'

import { ChevronDown } from 'lucide-react'
import { usePlayerStats } from '@/hooks/use-player-stats'
import { compactCount } from '@/lib/game/needs'
import styles from './top-bar.module.css'

/** From this many people on, a phone shows "online"; below it, visits say more. Both are always the real counts. */
const BUSY_FROM = 20

/**
 * The middle of the top bar: live "online" and "visits" from GET /stats.
 * A phone shows one of them and, in the game, a tap drops down the panel (top-panel.tsx). Desktop shows both.
 */
export function SiteStats({ panel }: { panel?: { open: boolean; fresh: boolean; onToggle: () => void } }) {
  const { online, visits } = usePlayerStats()
  const known = online != null && visits != null
  if (!known && !panel) return null
  const counts = known ? `${online.toLocaleString()} online, ${visits.toLocaleString()} visits` : null
  const body = (
    <>
      {known ? (
        <>
          <span className={`${styles.count} ${styles.online}`}>
            <span className={styles.live} />
            <strong>{compactCount(online)}</strong>
            <span className={styles.word}>online</span>
          </span>
          <span className={`${styles.count} ${styles.visits}`}>
            <strong>{compactCount(visits)}</strong>
            <span className={styles.word}>visits</span>
          </span>
        </>
      ) : (
        <strong className={styles.phone}>Today</strong>
      )}
    </>
  )
  const show = known && online >= BUSY_FROM ? 'online' : 'visits'
  if (!panel) {
    return (
      <span className={`${styles.pill} ${styles.people}`} data-show={show}>
        {body}
      </span>
    )
  }
  return (
    <button
      type="button"
      className={`${styles.pill} ${styles.people}`}
      data-show={show}
      aria-haspopup="dialog"
      data-panel-arrow=""
      aria-expanded={panel.open}
      aria-label={[counts, panel.fresh ? 'New missions' : null, 'Open missions and controls'].filter(Boolean).join('. ')}
      onClick={panel.onToggle}
    >
      {body}
      <ChevronDown className={`${styles.phone} ${styles.arrow}`} size={14} strokeWidth={3} aria-hidden="true" />
      {panel.fresh ? <span className={`${styles.phone} ${styles.dot}`} /> : null}
    </button>
  )
}
