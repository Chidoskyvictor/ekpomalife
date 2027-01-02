'use client'

import { Check, ChevronRight, Clock, LayoutGrid, LogOut, Maximize2, Minimize2, Monitor, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { hapticTap } from '@/components/hud/haptic'
import { LEAN_IN_SECONDS } from '@/components/room/desk-camera'
import { BodyPortal } from '@/components/ui/body-portal'
import { CBT_COUNT, CBT_SECONDS, clockText, type CbtQuestion } from '@/lib/game/cbt'
import { CBT_COURSES, type CbtCourse } from '@/lib/game/cbt-courses'
import { NO_PAPER, writePaper } from '@/lib/game/exam-share'
import { fetchBoard, naira, ordinal, startExam, submitExam, timeTaken, type ExamResult, type LinkStats, type Place } from '@/lib/game/ict-api'
import { setExamOpenFlag } from '@/lib/game/exam-open'
import { centreView, deskView, dragView, lookingAway } from '@/lib/game/desk-view'
import { BUTTONS_ON_GLASS, deskFraming, type DeskFraming } from '@/lib/game/ict-desk'
import './campus-tokens.css'
import styles from './cbt-exam.module.css'
import { ShareSheet, linkStatsText } from './share-sheet'
import { VersusScores } from './versus'

const LETTERS = ['A', 'B', 'C', 'D'] as const
type Step = 'courses' | 'start' | 'starting' | 'questions' | 'check' | 'leave' | 'marking' | 'result'
/** Sitting someone's challenge: no course list, the paper opens by itself. */
export type SatChallenge = { code: string; course: string; guest: boolean; ambassador?: string; onDone: (result: ExamResult) => void; onSave: () => void; onPlay: () => void }

/**
 * The computer you're sitting at. Its picture is laid exactly over the 3D monitor (the camera looks at it dead
 * straight: lib/game/ict-desk.ts), with the big buttons on the desk below. `full` opens the same paper as a page:
 * same answers, same clock.
 */
export function CbtExam({ full, challenge, onFull, onLook, onPaper, voice, onClose }: {
  full: boolean
  onFull: (full: boolean) => void
  /** You turned away from your screen (or back to it). */
  onLook: (away: boolean) => void
  /** What's on your screen, for the people beside you (lib/game/exam-share.ts). */
  onPaper: (shared: string) => void
  /** The mic and hearing buttons. */
  voice?: ReactNode
  challenge?: SatChallenge
  onClose: () => void
}) {
  const [step, setStep] = useState<Step>(challenge ? 'starting' : 'courses')
  const [course, setCourse] = useState<CbtCourse>(CBT_COURSES.find((c) => c.code === challenge?.course) ?? CBT_COURSES[0]!)
  const [examId, setExamId] = useState('')
  const [result, setResult] = useState<ExamResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [board, setBoard] = useState<{ top: Place[]; mine: Place | null; links: LinkStats } | null>(null)
  const [paper, setPaper] = useState<CbtQuestion[]>([])
  const [answers, setAnswers] = useState<(number | null)[]>([])
  const [at, setAt] = useState(0)
  const [left, setLeft] = useState(CBT_SECONDS)
  const [timeUp, setTimeUp] = useState(false)
  const endsAt = useRef(0)
  const body = useRef<HTMLDivElement>(null)
  const running = step === 'questions' || step === 'check' || step === 'leave'

  // The monitor's place on screen, from the same sums as the camera
  const seat = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState<DeskFraming | null>(null)
  // Waits for the camera the first time only, not when you come back from full view
  const [awake, setAwake] = useState(false)
  useLayoutEffect(() => {
    const el = seat.current
    if (!el) return
    const measure = () => setFrame(deskFraming(el.clientWidth, el.clientHeight))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [full])

  // —— Your head: drag anywhere to look around, tap to face your screen again ——
  const [away, setAway] = useState(false)
  const turn = useCallback(
    (next: boolean) => {
      setAway(next)
      onLook(next)
    },
    [onLook],
  )
  const drag = useRef<{ id: number; x: number; y: number; turning: boolean } | null>(null)
  const dragged = useRef(false)
  const faceScreen = useCallback(() => {
    centreView()
    turn(false)
  }, [turn])
  const pointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragged.current = false
    // A second finger down just carries on with the first
    if (!drag.current) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, turning: false }
  }
  const pointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.turning) {
      if (Math.hypot(dx, dy) < 10) return
      d.turning = true
      dragged.current = true
      // From here the finger turns your head; it no longer presses what it started on
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    dragView(dx, dy)
    d.x = e.clientX
    d.y = e.clientY
    if (lookingAway() !== away) turn(!away)
  }
  const pointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    // Barely turned: settle back square on your screen
    if (!lookingAway()) centreView()
  }
  const clickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragged.current) return
    dragged.current = false
    e.stopPropagation()
    e.preventDefault()
  }

  /** What you tap on the glass, your hand clicks with the mouse; the buttons on the desk are keys. */
  const pointer = useRef<HTMLSpanElement>(null)
  const glass = useRef<HTMLDivElement>(null)
  const work = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = glass.current
    if (!(e.target as HTMLElement).closest('button')) return
    if (!el?.contains(e.target as Node)) {
      deskView.keys += 1
      return
    }
    // Keyboard presses have no place on the glass: point at the button itself
    const r = (e.target as HTMLElement).closest('button')!.getBoundingClientRect()
    const g = el.getBoundingClientRect()
    const px = e.clientX || r.left + r.width / 2
    const py = e.clientY || r.top + r.height / 2
    deskView.at = { u: (px - g.left) / g.width, v: (py - g.top) / g.height }
    deskView.clicks += 1
    if (pointer.current) pointer.current.style.translate = `${(deskView.at.u - 0.62) * el.clientWidth}px ${(deskView.at.v - 0.55) * el.clientHeight}px`
  }
  const pinned = useCallback((el: HTMLDivElement | null) => {
    deskView.glass = el
  }, [])
  // The full page is straight ahead
  useEffect(() => {
    if (full) faceScreen()
  }, [full, faceScreen])

  useEffect(() => {
    setExamOpenFlag(true)
    return () => setExamOpenFlag(false)
  }, [])

  // The server picks the questions and keeps the time
  const start = async () => {
    setStep('starting')
    setError(null)
    const res = await startExam(challenge ? { code: challenge.code, ambassador: challenge.ambassador } : { course: course.code })
    if (!res.ok) return setError(res.error)
    const next = res.exam.questions.flatMap((id) => course.bank.find((q) => q.id === id) ?? [])
    // This page is older than the questions on the server
    if (next.length !== res.exam.questions.length) return setError('New questions just came in. Refresh the page to get them.')
    setExamId(res.exam.id)
    setPaper(next)
    setAnswers(next.map(() => null))
    setAt(0)
    setLeft(res.exam.secondsLeft)
    setTimeUp(false)
    setResult(null)
    endsAt.current = Date.now() + res.exam.secondsLeft * 1000
    setStep('questions')
  }
  // A friend's challenge starts as you sit down (once, even when React mounts twice in development)
  const opened = useRef(false)
  useEffect(() => {
    if (!challenge || opened.current) return
    opened.current = true
    void start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submit = async () => {
    setStep('marking')
    setError(null)
    const res = await submitExam(examId, answers)
    if (!res.ok) return setError(res.error)
    setResult(res.result)
    setStep('result')
    challenge?.onDone(res.result)
  }

  // Departments this week and how your links are doing
  useEffect(() => {
    if (step !== 'courses') return
    let stale = false
    void fetchBoard().then((res) => (res.ok && !stale ? setBoard(res) : undefined))
    return () => {
      stale = true
    }
  }, [step])

  // Counts from the real end time, so a phone that slept doesn't gain minutes
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      const seconds = (endsAt.current - Date.now()) / 1000
      setLeft(Math.max(0, seconds))
      if (seconds > 0) return
      window.clearInterval(id)
      setTimeUp(true)
      timeIsUp.current()
    }, 250)
    return () => window.clearInterval(id)
  }, [running])
  const timeIsUp = useRef(() => {})
  useEffect(() => {
    timeIsUp.current = () => void submit()
  })

  // Each new page starts at the top, and screen readers land on it
  useEffect(() => {
    body.current?.scrollTo(0, 0)
    body.current?.focus({ preventScroll: true })
  }, [step, at, full])

  const tap = (run: () => void) => () => {
    hapticTap()
    run()
  }
  const standUp = useCallback(() => (running ? setStep('leave') : onClose()), [running, onClose])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (full) onFull(false)
      else if (lookingAway()) faceScreen()
      else standUp()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [full, onFull, standUp, faceScreen])

  const question = paper[at]
  const shared = step === 'questions' && question ? writePaper({ course: course.code, question, choice: answers[at] ?? null, number: at + 1, total: paper.length }) : NO_PAPER
  useEffect(() => onPaper(shared), [shared, onPaper])
  const blank = answers.filter((a) => a === null).length
  const last = at === paper.length - 1
  const score = result?.score ?? 0

  const button = (kind: string | undefined, label: string, run: () => void, disabled = false) => (
    <button type="button" className={kind} disabled={disabled} onClick={tap(run)}>
      {label}
    </button>
  )

  /** A main button that says what's in it for you. */
  const reward = (label: string, kind: string | undefined, run: () => void) => (
    <button type="button" className={kind} onClick={tap(run)}>
      {label}
      <small>You both get {naira(100_000)}</small>
    </button>
  )

  const clock = running ? (
    <span className={styles.clock} data-low={left <= 60} role="timer" aria-label={`${clockText(left)} left`}>
      <Clock size={16} aria-hidden="true" /> {clockText(left)}
    </span>
  ) : null

  const content = (
    <>
      {step === 'courses' ? (
        <>
          <h2>Find my course</h2>
          <div className={styles.courses}>
            {CBT_COURSES.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={tap(() => {
                  setCourse(c)
                  setStep('start')
                })}
              >
                <span>
                  <strong>{c.code}</strong>
                  {c.title} · {c.bank.length} past questions
                </span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className={styles.note}>More courses are on the way.</p>
          {board?.top.length ? (
            <div className={styles.board}>
              <h3>Departments this week</h3>
              <ol>
                {[...board.top.slice(0, 3), ...(board.mine && board.mine.place > 3 ? [board.mine] : [])].map((d) => (
                  <li key={d.department} data-mine={d.department === board.mine?.department}>
                    <b>{ordinal(d.place)}</b>
                    <span>{d.department}</span>
                    {d.points} pts
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {board && linkStatsText(board.links) ? <p className={styles.note}>Your challenges: {linkStatsText(board.links)}.</p> : null}
        </>
      ) : null}

      {step === 'start' ? (
        <>
          <h2>{course.code} practice</h2>
          <ul className={styles.facts}>
            <li>{CBT_COUNT} past questions, {CBT_SECONDS / 60} minutes</li>
            <li>Change any answer before you submit</li>
            <li>See every right answer at the end</li>
            <li>Just practice: your CGPA doesn’t change</li>
          </ul>
        </>
      ) : null}

      {step === 'questions' && question ? (
        <div className={styles.paper}>
          <p className={styles.count}>Question {at + 1} of {paper.length}</p>
          <h2 id="cbt-question">{question.prompt}</h2>
        </div>
      ) : null}

      {step === 'check' ? (
        <>
          <h2>{blank ? `${blank} not answered yet` : 'All questions answered'}</h2>
          <p className={styles.note}>Tap a number to go back to it.</p>
          <div className={styles.grid}>
            {answers.map((a, i) => (
              <button
                key={paper[i]!.id}
                type="button"
                data-done={a !== null}
                aria-label={`Question ${i + 1}, ${a === null ? 'not answered' : 'answered'}`}
                onClick={tap(() => {
                  setAt(i)
                  setStep('questions')
                })}
              >
                {i + 1}
                {a === null ? null : <Check size={12} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </>
      ) : null}

      {step === 'leave' ? (
        <>
          <h2>Leave this paper?</h2>
          <p className={styles.note}>Your answers won’t be saved. The clock is still running.</p>
        </>
      ) : null}

      {step === 'starting' || step === 'marking' ? (
        <>
          <h2>{step === 'starting' ? 'Getting your questions…' : timeUp ? 'Time’s up. Marking your paper…' : 'Marking your paper…'}</h2>
          <p className={error ? styles.wrong : styles.note} role={error ? 'alert' : undefined}>
            {error ?? (step === 'starting' ? `${CBT_COUNT} questions, ${CBT_SECONDS / 60} minutes.` : 'One moment.')}
          </p>
          {error && step === 'marking' ? <p className={styles.note}>Your answers are safe here. Don’t close this page.</p> : null}
        </>
      ) : null}

      {step === 'result' && result ? (
        <>
          {result.versus ? <VersusScores mine={result} versus={result.versus} total={result.total} /> : null}
          <div className={styles.score} hidden={Boolean(result.versus)}>
            <strong>
              {score}
              <small> / {paper.length}</small>
            </strong>
            <span>
              {timeUp ? 'Time’s up. ' : ''}
              {score >= paper.length * 0.7 ? 'Strong paper. You know this one.' : score >= paper.length * 0.5 ? 'Good going. Check the ones you missed.' : 'Now you’ve seen the answers, go again.'}
            </span>
            <span className={styles.note}>
              Finished in {timeTaken(result.seconds)}
              {result.counted ? '' : ', after time, so it doesn’t count for your department'}
            </span>
          </div>
          {result.place ? (
            <p className={styles.place}>
              {result.place.department} is <b>{ordinal(result.place.place)}</b> this week
            </p>
          ) : null}
          <ol className={styles.review}>
            {paper.map((q, i) => {
              const mine = answers[i] ?? null
              const answer = result.right[i]!
              const right = mine === answer
              return (
                <li key={q.id}>
                  <p>
                    {i + 1}. {q.prompt}
                  </p>
                  {right ? null : (
                    <p className={styles.wrong}>
                      <X size={16} aria-hidden="true" /> {mine === null ? 'Not answered' : `You chose ${LETTERS[mine]}. ${q.choices[mine]}`}
                    </p>
                  )}
                  <p className={styles.right}>
                    <Check size={16} aria-hidden="true" /> {right ? 'Correct:' : 'Answer:'} {LETTERS[answer]}. {q.choices[answer]}
                  </p>
                </li>
              )
            })}
          </ol>
        </>
      ) : null}
    </>
  )

  const choices =
    step === 'questions' && question ? (
      <div className={styles.choices} role="radiogroup" aria-labelledby="cbt-question">
        {question.choices.map((choice, c) => (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={answers[at] === c}
            onClick={tap(() => setAnswers((all) => all.map((a, i) => (i === at ? c : a))))}
          >
            <b aria-hidden="true">{LETTERS[c]}</b>
            {choice}
          </button>
        ))}
      </div>
    ) : null

  // The big buttons: on the desk under the monitor, or at the bottom of the full page
  const actions = (
    <div className={styles.row}>
      {step === 'start' ? (
        <>
          {button(styles.second, 'Courses', () => setStep('courses'))}
          {button(styles.primary, 'Start', () => void start())}
        </>
      ) : null}
      {step === 'questions' ? (
        <>
          <button type="button" className={styles.icon} aria-label="All questions" onClick={tap(() => setStep('check'))}>
            <LayoutGrid size={22} aria-hidden="true" />
          </button>
          {button(styles.second, 'Back', () => setAt(at - 1), at === 0)}
          {button(styles.primary, last ? 'Finish' : 'Next', () => (last ? setStep('check') : setAt(at + 1)))}
        </>
      ) : null}
      {step === 'check' ? (
        <>
          {button(styles.second, 'Keep going', () => setStep('questions'))}
          {button(styles.primary, 'Submit', () => void submit())}
        </>
      ) : null}
      {step === 'leave' ? (
        <>
          {button(styles.second, 'Leave', onClose)}
          {button(styles.primary, 'Keep writing', () => setStep('questions'))}
        </>
      ) : null}
      {error && (step === 'starting' || step === 'marking') ? (
        <>
          {step === 'starting' ? button(styles.second, challenge ? 'Go back' : 'Courses', () => (challenge ? onClose() : setStep('courses'))) : null}
          {button(styles.primary, 'Try again', () => void (step === 'starting' ? start() : submit()))}
        </>
      ) : null}
      {step === 'result' && result ? (
        challenge ? (
          challenge.guest ? (
            <>
              {result.counted ? button(styles.second, 'Share', () => setSharing(true)) : null}
              {reward('Save my score', styles.primary, challenge.onSave)}
            </>
          ) : (
            <>
              {button(styles.second, 'Enter the game', challenge.onPlay)}
              {result.counted ? reward('Share my score', styles.primary, () => setSharing(true)) : null}
            </>
          )
        ) : (
          <>
            {button(styles.second, 'New questions', () => void start())}
            {result.counted ? reward('Share my score', styles.primary, () => setSharing(true)) : null}
          </>
        )
      ) : null}
    </div>
  )

  const hasActions = step !== 'courses' && (Boolean(error) || (step !== 'starting' && step !== 'marking'))
  const shareSheet = sharing && result ? <ShareSheet result={result} onClose={() => setSharing(false)} /> : null
  const onGlass = (frame?.height ?? 0) >= BUTTONS_ON_GLASS

  if (full) {
    return (
      <BodyPortal>
        <div className={`${styles.paperLight} ${styles.screen}`} data-ui="campus" role="dialog" aria-modal="true" aria-label="Computer, full view">
          <div className={styles.column}>
            <header className={styles.top}>
              <div className={styles.title}>
                <strong>{step === 'courses' ? 'ICT' : course.code}</strong>
                <span>{step === 'courses' ? 'CBT practice' : course.title}</span>
              </div>
              {clock}
              {voice}
              <button type="button" className={styles.icon} aria-label="Back to the computer" onClick={tap(() => onFull(false))}>
                <Minimize2 size={22} aria-hidden="true" />
              </button>
            </header>
            {step === 'questions' ? (
              <div className={styles.track} role="progressbar" aria-label="Answered" aria-valuemin={0} aria-valuemax={paper.length} aria-valuenow={paper.length - blank}>
                <span style={{ transform: `scaleX(${(paper.length - blank) / paper.length})` }} />
              </div>
            ) : null}
            <div ref={body} className={styles.body} tabIndex={-1}>
              {content}
            </div>
            <footer className={styles.foot}>
              {choices}
              {actions}
            </footer>
          </div>
        </div>
        {shareSheet}
      </BodyPortal>
    )
  }

  return (
    <div
      ref={seat}
      className={`${styles.paperLight} ${styles.seat}`}
      data-ui="campus"
      role="dialog"
      aria-label="Your computer"
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onPointerCancel={pointerUp}
      onClickCapture={clickCapture}
      onClick={(e) => {
        if (away && !(e.target as HTMLElement).closest('button')) faceScreen()
        else work(e)
      }}
    >
      {frame ? (
        <div ref={pinned} className={styles.pinned} style={{ left: frame.left, top: frame.top, width: frame.width, height: frame.height }}>
          <div className={styles.corners} data-away={away} style={{ top: -frame.top, left: -frame.left, right: -frame.left }}>
            <button type="button" className={styles.chip} onClick={tap(standUp)}>
              <LogOut size={18} aria-hidden="true" /> Stand up
            </button>
            <button type="button" className={styles.chip} onClick={tap(() => onFull(true))}>
              <Maximize2 size={18} aria-hidden="true" /> Full view
            </button>
          </div>
          <div
            ref={glass}
            className={styles.glass}
            style={{ animationDelay: awake ? '0s' : `${LEAN_IN_SECONDS}s` }}
            onAnimationEnd={() => setAwake(true)}
          >
            <header className={styles.bar}>
              <strong>{step === 'courses' ? 'Ekpoma Life ICT' : course.code}</strong>
              {step === 'questions' ? (
                <span>
                  {at + 1} of {paper.length}
                </span>
              ) : null}
              {clock}
            </header>
            <div ref={body} className={styles.glassBody} tabIndex={-1}>
              {content}
            </div>
            {choices}
            {onGlass && hasActions ? <div className={styles.glassKeys}>{actions}</div> : null}
            <span ref={pointer} className={styles.pointer} style={{ left: frame.width * 0.62, top: frame.height * 0.55 }} aria-hidden="true">
              <svg width="18" height="22" viewBox="0 0 18 22">
                <path d="M2 1.5v16l4.2-3.8 2.7 6.3 3-1.3-2.7-6.1 5.8-.4z" fill="#fff" stroke="#14213a" strokeWidth="1.6" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
        </div>
      ) : null}
      {frame && voice ? (
        <div className={styles.voice} data-low={away} data-beside={frame.side && !away} style={away ? undefined : { top: frame.side ? frame.top + 64 : frame.top + frame.height + 16 }}>
          {voice}
        </div>
      ) : null}
      {away ? (
        <div className={styles.keys}>
          <button type="button" className={`${styles.chip} ${styles.centre}`} onClick={tap(faceScreen)}>
            <Monitor size={18} aria-hidden="true" /> My screen
          </button>
        </div>
      ) : onGlass ? null : (
        <div className={styles.keys}>{actions}</div>
      )}
      {shareSheet}
    </div>
  )
}
