'use client'

import dynamic from 'next/dynamic'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import type { Object3D } from 'three'
import { FoodNpcs } from '@/components/food/food-npcs'
import { PlayerFace } from '@/components/look/player-face'
import type { RoomPlayerControl } from '@/components/room/room-player'
import { CBT_COUNT, CBT_SECONDS } from '@/lib/game/cbt'
import { CBT_COURSES } from '@/lib/game/cbt-courses'
import { fetchChallenge, fetchResult, naira, timeTaken, trackIct, type Challenge, type ExamResult } from '@/lib/game/ict-api'
import { ICT_DESKS, ICT_FREE_SEATS, ICT_NPCS, ICT_OPEN } from '@/lib/game/ict-hall'
import { DEFAULT_APPEARANCE } from '@/lib/game/look'
import { watMinuteOfDay } from '@/lib/game/wat-clock'
import { DeskHands } from './desk-hands'
import { IctClock } from './ict-scene'
import { IctScreens } from './ict-screens'
import { SaveSheet } from './save-sheet'
import { ShareSheet } from './share-sheet'
import { VersusScores } from './versus'
import styles from './challenge.module.css'

const HomeCanvas = dynamic(() => import('@/components/room/home-canvas').then((m) => m.HomeCanvas), { ssr: false, loading: () => null })
const CbtExam = dynamic(() => import('./cbt-exam').then((m) => m.CbtExam), { ssr: false })

/** The seat a challenger gets: a free computer in the middle of the hall, students around it. */
const DESK = ICT_DESKS.find((d) => d.id === ICT_FREE_SEATS[Math.floor(ICT_FREE_SEATS.length / 2)]!.id)!
const nothing = () => {}

/**
 * /c/<code>: a friend's challenge. No sign-up: who dared you, one button, and you're at a computer in the ICT hall on
 * that course. The 3D hall loads behind the card, and never holds the exam up. The hall here is only for you (no live
 * players), so it works for guests and at any hour.
 */
export function ChallengeScreen({ code, ambassador }: { code: string; ambassador?: string }) {
  const [challenge, setChallenge] = useState<Challenge | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sitting, setSitting] = useState(false)
  const [full, setFull] = useState(false)
  const [result, setResult] = useState<ExamResult | null>(null)
  const [sheet, setSheet] = useState<'share' | 'save' | null>(null)
  const control = useMemo<RoomPlayerControl>(() => ({}), [])

  const load = useCallback(() => {
    setError(null)
    void fetchChallenge(code).then(async (res) => {
      if (!res.ok) return setError(res.error)
      // You already sat it: straight to both scores
      const mine = res.challenge.mine ? await fetchResult(res.challenge.mine.id) : null
      if (mine?.ok) setResult(mine.result)
      setChallenge(res.challenge)
    })
  }, [code])
  useEffect(() => {
    load()
    trackIct('link_opened', code)
  }, [load, code])

  const effects = useCallback(
    (root: Object3D) => (
      <>
        <IctClock root={root} clock={watMinuteOfDay} />
        <IctScreens taken="" papers="" mine={sitting ? DESK.id : undefined} />
        {sitting ? (
          <Suspense fallback={null}>
            <DeskHands desk={DESK} look={DEFAULT_APPEARANCE} />
          </Suspense>
        ) : null}
        <FoodNpcs npcs={ICT_NPCS} atComputer names={false} />
      </>
    ),
    [sitting],
  )

  const c = challenge
  const name = c?.name ?? 'A friend'
  const title = CBT_COURSES.find((x) => x.code === c?.course)?.title
  const play = () => window.location.assign('/')

  return (
    <main className={styles.hall} data-ui="campus">
      <div className={styles.stage} aria-hidden="true">
        <HomeCanvas layout={ICT_OPEN} spawn={ICT_OPEN.start} desk={sitting ? DESK : null} covered={full} control={control} clock={watMinuteOfDay} effects={effects} />
      </div>

      {c && sitting ? (
        <CbtExam
          full={full}
          onFull={setFull}
          onLook={nothing}
          onPaper={nothing}
          onClose={() => {
            setSitting(false)
            setFull(false)
          }}
          challenge={{ code, course: c.course, guest: c.guest, ambassador, onDone: setResult, onSave: () => setSheet('save'), onPlay: play }}
        />
      ) : (
        <section className={styles.start} aria-busy={!c && !error}>
          {error ? (
            <>
              <h1 className={styles.text}>{error}</h1>
              <button type="button" className={styles.primary} onClick={load}>
                Try again
              </button>
              <p className={styles.fine}>
                <a href="/">Open Ekpoma Life</a>
              </p>
            </>
          ) : !c ? (
            <p className={styles.text}>Opening the ICT hall…</p>
          ) : (
            <>
              {c.week ? <span className={styles.week}>Challenge week</span> : null}
              <div className={styles.who}>
                <PlayerFace look={c.look ?? undefined} color="#1f55c4" label={name} size={48} />
                <div>
                  <h1>{c.own ? 'This is your challenge' : result ? 'You took this challenge' : `${name} challenged you`}</h1>
                  <p>{[c.department, `${c.course}${title ? `, ${title}` : ''}`].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              {result?.versus ? (
                <VersusScores mine={result} versus={result.versus} total={result.total} />
              ) : (
                <div className={styles.beat}>
                  <span>{c.own ? 'You scored' : 'Beat'}</span>
                  <strong>
                    {c.score}/{c.total}
                  </strong>
                  <span>{timeTaken(c.seconds)}</span>
                </div>
              )}
              {c.own ? (
                <>
                  <p className={styles.fine}>Send the link to a friend and see if they can beat it.</p>
                  <button type="button" className={styles.primary} onClick={play}>
                    Enter Ekpoma Life
                  </button>
                </>
              ) : result ? (
                <>
                  <button type="button" className={styles.primary} onClick={() => (c.guest ? setSheet('save') : play())}>
                    {c.guest ? `Save and get ${naira(100_000)}` : 'Enter Ekpoma Life'}
                  </button>
                  {result.counted ? (
                    <button type="button" className={`${styles.primary} ${styles.second}`} onClick={() => setSheet('share')}>
                      Share my score
                    </button>
                  ) : null}
                </>
              ) : (
                <>
                  <button type="button" className={styles.primary} onClick={() => setSitting(true)}>
                    Take the exam
                  </button>
                  <p className={styles.fine}>
                    {CBT_COUNT} questions, {CBT_SECONDS / 60} minutes. {c.guest ? `No sign-up. Save after and you both get ${naira(100_000)}.` : ''}
                  </p>
                </>
              )}
            </>
          )}
        </section>
      )}
      {sheet === 'save' && result ? <SaveSheet score={`${result.score}/${result.total}`} onClose={() => setSheet(null)} onSaved={() => setChallenge((old) => old && { ...old, guest: false })} /> : null}
      {sheet === 'share' && result ? <ShareSheet result={result} onClose={() => setSheet(null)} /> : null}
    </main>
  )
}
