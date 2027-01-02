'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MissionRing } from '@/components/missions/mission-ring'
import { missionStep, missionWhere, untilLabel, useMissionActions } from '@/components/missions/use-mission-actions'
import { useGame } from '@/hooks/use-game'
import { usePlayerStats } from '@/hooks/use-player-stats'
import { playSfx } from '@/lib/audio/sfx'
import { checkInToday, useStreak } from '@/lib/game/daily-api'
import { refreshMissions, useMissions } from '@/lib/game/missions-api'
import { calendarForDay, compactCount } from '@/lib/game/needs'
import { QuickControls } from './settings-menu'
import styles from './top-panel.module.css'

const DAY_NAME: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
}

/**
 * Phones: unrolls down from under the middle of the top bar, which stays in view. The day and who is on, today's missions and streak,
 * and the quick controls that used to sit behind a button on the map.
 */
export function TopPanel({
  open,
  root,
  onClose,
  onMissions,
}: {
  open: boolean
  /** The HUD's root: drawn in there so the top bar stays lit above the scrim, with the panel hanging under it. */
  root: HTMLElement | null
  onClose: () => void
  onMissions: () => void
}) {
  const { state, isGuest, refreshServer, notifyToast } = useGame()
  const view = useMissions(!isGuest && Boolean(state))
  const streak = useStreak(!isGuest && Boolean(state))
  const { online, visits } = usePlayerStats()
  const { busy, go, start } = useMissionActions(onClose)
  const [collecting, setCollecting] = useState(false)
  const cal = calendarForDay(state?.day ?? 1)

  useEffect(() => {
    if (open) void refreshMissions()
  }, [open])

  // The daily check-in runs by itself on entry; this is for when that did not get through
  const collect = async () => {
    setCollecting(true)
    const res = await checkInToday()
    setCollecting(false)
    if (!res) {
      notifyToast('Could not check in. Try again.', false)
      return
    }
    if (res.firstToday) {
      playSfx('checkin')
      notifyToast(`+₦${res.granted.toLocaleString()} for showing up`, true)
    }
    void refreshServer()
  }

  const all = () => {
    onClose()
    onMissions()
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Dialog.Portal container={root}>
        <Dialog.Overlay className={styles.scrim} />
        <Dialog.Content
          className={styles.panel}
          aria-describedby={undefined}
          onPointerDownOutside={(event) => {
            // The arrow itself closes it on click; closing here too would open it again
            if ((event.target as HTMLElement).closest('[data-panel-arrow]')) event.preventDefault()
          }}
        >
          <Dialog.Title className={styles.date}>
            {DAY_NAME[cal.weekday]} {cal.date}
            {cal.rentDay ? <span>Rent day</span> : null}
          </Dialog.Title>

          <div className={styles.scroll}>
            {online != null && visits != null ? (
              <div className={styles.stats}>
                <p>
                  <strong>
                    <span className={styles.live} />
                    {online.toLocaleString()}
                  </strong>
                  online now
                </p>
                <p>
                  <strong>{visits >= 100_000 ? compactCount(visits) : visits.toLocaleString()}</strong>
                  visits
                </p>
              </div>
            ) : null}

            {view ? (
              <section>
                <div className={styles.label}>
                  <h3>Today</h3>
                  <span>New in {untilLabel(view.resetsAt - Date.now())}</span>
                </div>
                <ul className={styles.list}>
                  {view.missions.map((m) => {
                    const step = missionStep(m, state?.locationId ?? '')
                    return (
                      <li key={m.id} className={m.done ? styles.done : undefined}>
                        <button type="button" className={styles.what} onClick={all}>
                          <span className={styles.tile} aria-hidden="true">
                            {m.emoji}
                          </span>
                          <span className={styles.words}>
                            <b>{m.title}</b>
                            <span>
                              <em>+₦{m.reward.toLocaleString()}</em> · {missionWhere(m)}
                            </span>
                          </span>
                        </button>
                        {m.done ? (
                          <Check className={styles.tick} size={20} strokeWidth={3} aria-label="Done" />
                        ) : step ? (
                          <button
                            type="button"
                            className={styles.act}
                            aria-label={`${step === 'start' ? 'Start' : 'Go to'} ${m.title}`}
                            disabled={Boolean(busy)}
                            onClick={() => (step === 'start' ? void start(m) : go(m))}
                          >
                            {step === 'start' ? 'Start' : 'Go'}
                          </button>
                        ) : null}
                      </li>
                    )
                  })}
                  <li>
                    <button type="button" className={styles.what} onClick={all}>
                      <MissionRing done={view.doneCount} total={view.missions.length}>
                        🎁
                      </MissionRing>
                      <span className={styles.words}>
                        <b>{view.bonusPaid ? 'Daily bonus collected' : `Finish all ${view.missions.length}`}</b>
                        <span>
                          <em>+₦{view.bonus.toLocaleString()}</em> · {view.doneCount} of {view.missions.length} done
                        </span>
                      </span>
                    </button>
                  </li>
                  {streak ? (
                    <li>
                      <span className={styles.what}>
                        <span className={styles.tile} aria-hidden="true">
                          🔥
                        </span>
                        <span className={styles.words}>
                          <b>{streak.streak > 0 ? `${streak.streak}-day streak` : 'Start your streak'}</b>
                          <span>
                            <em>+₦{streak.nextReward.toLocaleString()}</em> {streak.checkedInToday ? 'if you come back tomorrow' : 'for showing up today'}
                          </span>
                        </span>
                      </span>
                      {streak.checkedInToday ? null : (
                        <button type="button" className={styles.act} disabled={collecting} onClick={() => void collect()}>
                          Collect
                        </button>
                      )}
                    </li>
                  ) : null}
                </ul>
              </section>
            ) : null}

            <section>
              <div className={styles.label}>
                <h3>Controls</h3>
              </div>
              <QuickControls />
            </section>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
