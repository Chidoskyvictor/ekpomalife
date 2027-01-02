import type { ReactNode } from 'react'
import styles from './missions.module.css'

/** A ring in one piece per mission (green when done), like the needs ring round your avatar. */
export function MissionRing({ done, total, children }: { done: number; total: number; children: ReactNode }) {
  const step = 360 / Math.max(1, total)
  const arc = step - (total > 1 ? 16 : 0)
  return (
    <span className={styles.ring}>
      <svg viewBox="0 0 44 44" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <circle
            key={i}
            className={i < done ? styles.ringDone : undefined}
            cx="22"
            cy="22"
            r="19"
            pathLength={360}
            strokeDasharray={`${arc} 360`}
            transform={`rotate(${i * step - 90 + 8} 22 22)`}
          />
        ))}
      </svg>
      <span className={styles.ringFace} aria-hidden="true">
        {children}
      </span>
    </span>
  )
}
