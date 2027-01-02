'use client'

import { Trophy } from 'lucide-react'
import { timeTaken, versusText, type Versus } from '@/lib/game/ict-api'
import styles from './challenge.module.css'

/** Both scores side by side; the winner has the cup. */
export function VersusScores({ mine, versus, total }: { mine: { score: number; seconds: number }; versus: Versus; total: number }) {
  const side = (who: string, s: { score: number; seconds: number }, won: boolean) => (
    <div data-won={won}>
      <span>
        {won ? <Trophy size={14} aria-label="Winner" /> : null}
        {who}
      </span>
      <strong>
        {s.score}
        <small>/{total}</small>
      </strong>
      <span>{timeTaken(s.seconds)}</span>
    </div>
  )
  return (
    <div className={styles.versus}>
      <p>{versusText(mine, versus)}</p>
      <div>
        {side('You', mine, versus.winner === 'me')}
        {side(versus.name ?? 'Your friend', versus, versus.winner === 'them')}
      </div>
    </div>
  )
}
