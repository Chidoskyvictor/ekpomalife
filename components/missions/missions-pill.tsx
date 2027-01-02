'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useGame } from '@/hooks/use-game'
import type { MissionsView } from '@/lib/game/missions-api'
import { pushNavigation } from '@/lib/navigation/safe-nav'
import { MissionRing } from './mission-ring'
import { missionWhere, untilLabel } from './use-mission-actions'
import styles from './missions.module.css'

const KEY = 'ekpoma-missions-pill-collapsed'

/**
 * Your next mission, on the map: a ring that fills as you finish today's missions, what to do, where,
 * and Go. Tap the words for all of them; tap the ring to fold it away to just the ring.
 */
export function MissionsPill({ view, onOpen }: { view: MissionsView; onOpen: () => void }) {
  const router = useRouter()
  const { select } = useGame()
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(KEY) === '1')
    } catch {
      /* storage blocked: stay expanded */
    }
  }, [])

  const toggle = () => {
    setCollapsed(!collapsed)
    try {
      window.localStorage.setItem(KEY, collapsed ? '0' : '1')
    } catch {
      /* ignore */
    }
  }

  const next = view.missions.find((m) => !m.done)
  const total = view.missions.length
  const count = `${view.doneCount} of ${total} done`

  const go = () => {
    const place = next?.places[0]
    // Auto missions (lecture / bond) and ones with no place open the sheet instead
    if (!next || !place || next.auto) {
      onOpen()
      return
    }
    select(place)
    pushNavigation(router, '/')
  }

  return (
    <div className={`${styles.field} ${collapsed ? styles.fieldFolded : ''}`}>
      <button
        type="button"
        className={styles.fieldRing}
        aria-label={`Today's missions: ${count}. ${collapsed ? 'Show' : 'Fold away'}`}
        aria-expanded={!collapsed}
        onClick={toggle}
      >
        <MissionRing done={view.doneCount} total={total}>
          {next ? next.emoji : '🎁'}
        </MissionRing>
      </button>
      {collapsed ? null : (
        <>
          <button type="button" className={styles.fieldText} data-coach="missions" aria-label={`${next ? next.title : 'All missions done'}. Open today's missions`} onClick={onOpen}>
            <span className={styles.fieldTitle}>{next ? next.title : 'All done today'}</span>
            <span className={styles.fieldSub}>
              {next ? (
                <>
                  <b>+₦{next.reward.toLocaleString()}</b> · {missionWhere(next)}
                </>
              ) : (
                `New ones in ${untilLabel(view.resetsAt - Date.now())}`
              )}
            </span>
          </button>
          {next ? (
            <button type="button" className={styles.fieldGo} onClick={go}>
              Go
            </button>
          ) : null}
        </>
      )}
    </div>
  )
}
