'use client'

import { RefreshCw } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useGame } from '@/hooks/use-game'
import { runTimed } from '@/lib/game/activity'
import { useStreak } from '@/lib/game/daily-api'
import { getPlace } from '@/lib/game/places'
import { playSfx } from '@/lib/audio/sfx'
import { missionAction, refreshMissions, ROLE_TAG, useMissions, type MissionView } from '@/lib/game/missions-api'
import { pushNavigation } from '@/lib/navigation/safe-nav'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import styles from './missions.module.css'

function untilLabel(ms: number) {
  const mins = Math.max(0, Math.round(ms / 60_000))
  const h = Math.floor(mins / 60)
  return h > 0 ? `${h}h ${mins % 60}m` : `${mins}m`
}

/** Today's 3 missions: Go takes you to the place, Start runs it there, ↻ swaps one (once a day). */
export function MissionsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter()
  const { state, isGuest, select, notifyToast, refreshServer } = useGame()
  const view = useMissions(!isGuest)
  const streak = useStreak(!isGuest)
  const [busy, setBusy] = useState<string | null>(null)
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!open) return
    void refreshMissions()
    const id = window.setInterval(() => setTick((n) => n + 1), 30_000)
    return () => window.clearInterval(id)
  }, [open])

  if (!open || isGuest) return null
  const here = state?.locationId ?? ''

  const go = (m: MissionView) => {
    const place = m.places[0]
    if (!place) return
    onClose()
    select(place)
    pushNavigation(router, '/')
  }

  const start = async (m: MissionView) => {
    setBusy(m.id)
    const started = await missionAction('start', m.id)
    if (!started.ok) {
      setBusy(null)
      notifyToast(started.error, false)
      return
    }
    onClose()
    await runTimed({ emoji: m.emoji, title: m.title, seconds: m.seconds }, async () => {
      const done = await missionAction('finish', m.id)
      notifyToast(done.ok ? done.message : done.error, done.ok && !done.message.startsWith('🚨'))
      if (done.ok && !done.message.startsWith('🚨')) playSfx('missionDone')
      void refreshServer()
    })
    setBusy(null)
  }

  const swap = async (m: MissionView) => {
    setBusy(m.id)
    const res = await missionAction('swap', m.id)
    setBusy(null)
    notifyToast(res.ok ? res.message : res.error, res.ok)
  }

  const done = view?.doneCount ?? 0
  const total = view?.missions.length ?? 3

  // Drawn at the page's top level, above every place's own sheet (rooms, halls, clubs…)
  return createPortal(
    <BottomSheet
      open
      onClose={onClose}
      className={styles.onTop}
      title="Today's Missions"
      icon="🎯"
      subtitle={view ? `New missions in ${untilLabel(view.resetsAt - Date.now())}` : 'Loading…'}
    >
      {view ? (
        <div className={styles.body}>
          {view.detty ? (
            <div className={styles.detty}>
              <span aria-hidden="true">🪩</span>
              <p>
                <strong>Detty December is on</strong>
                Festive streak bonus every day, plus a new party mission each day until 31 Dec.
              </p>
            </div>
          ) : null}
          {streak ? (
            <div className={styles.streak}>
              <div className={styles.streakHead}>
                <strong>{streak.streak > 0 ? `${streak.streak}-day streak 🔥` : 'Start your streak 🔥'}</strong>
                <span>best {streak.best}</span>
              </div>
              <div className={styles.segments} aria-hidden="true">
                {streak.rewards.map((r, i) => (
                  <span key={i} className={`${styles.seg} ${i < streak.cycleDay ? styles.segOn : ''}`} title={`₦${r.toLocaleString()}`}>
                    {i === 6 ? '🎁' : i + 1}
                  </span>
                ))}
              </div>
              <p className={styles.streakNote}>
                {streak.checkedInToday
                  ? `Checked in today ✓ — come back tomorrow · best ${streak.best}`
                  : `Check in to earn ₦${streak.nextReward.toLocaleString()}`}
              </p>
            </div>
          ) : null}

          <div className={styles.bonusRow}>
            <strong>
              {done}/{total}
            </strong>
            <span>
              {view.bonusPaid ? 'Daily Bonus collected 🎁' : `Do all ${total} for the Daily Bonus (+₦${view.bonus.toLocaleString()})`}
            </span>
          </div>

          <div className={styles.list}>
            {view.missions.map((m) => {
              const atPlace = m.places.includes(here)
              const running = busy === m.id
              const placeName = getPlace(m.places[0])?.label ?? 'around Ekpoma'
              const tutorialAuto = m.auto === 'eat' || m.auto === 'ride' || m.auto === 'text'
              const where = m.auto === 'bond' || tutorialAuto ? 'Anywhere' : m.places.length > 1 ? `${placeName} or nearby` : placeName
              return (
                <article key={m.id} className={`${styles.card} ${m.done ? styles.cardDone : ''} ${m.role === 'detty' ? styles.cardDetty : ''}`}>
                  <div className={styles.cardTop}>
                    <span className={styles.emoji} aria-hidden="true">
                      {m.emoji}
                    </span>
                    <div className={styles.info}>
                      <div className={styles.tagRow}>
                        <span className={styles.tag}>{ROLE_TAG[m.role]}</span>
                        {m.risky ? <span className={`${styles.tag} ${styles.tagRisk}`}>RISKY</span> : null}
                      </div>
                      <p className={styles.title}>{m.title}</p>
                      <p className={styles.where}>
                        📍 {where}
                        {m.seconds ? ` · ~${m.seconds}s` : ''}
                        {m.hours ? ` · ${m.hours}` : ''}
                      </p>
                    </div>
                    <span className={styles.reward}>+₦{m.reward.toLocaleString()}</span>
                  </div>
                  <p className={styles.how}>
                    <b>How?</b> {m.blurb}
                    {m.progress ? ` (${m.progress.now}/${m.progress.goal} people)` : ''}
                  </p>
                  {m.done ? (
                    <p className={styles.check}>Done ✅</p>
                  ) : (
                    <div className={styles.actions}>
                      {m.auto === 'bond' ? (
                        <span className={styles.auto}>Counts as you chat and wave</span>
                      ) : atPlace && m.auto !== 'lecture' ? (
                        <button type="button" className={styles.go} disabled={Boolean(busy)} onClick={() => void start(m)}>
                          {running ? '…' : 'Start'}
                        </button>
                      ) : (
                        <button type="button" className={styles.go} onClick={() => go(m)}>
                          Go
                        </button>
                      )}
                      {!view.swapped ? (
                        <button
                          type="button"
                          className={styles.swap}
                          aria-label={`Swap ${m.title}`}
                          disabled={Boolean(busy)}
                          onClick={() => void swap(m)}
                        >
                          <RefreshCw size={16} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
          <p className={styles.note}>{view.swapped ? 'Free swap used today' : '1 free swap today: tap ↻ on a mission'}</p>
        </div>
      ) : null}
    </BottomSheet>,
    document.body,
  )
}
