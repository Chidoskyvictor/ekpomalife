'use client'

import { useState, type FormEvent } from 'react'
import { redirectAfterAuth } from '@/components/auth/auth-gate'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { invalidateAuthMeSession } from '@/lib/auth/auth-me-cache'
import { MIN_PASSWORD_LENGTH, rememberProfile, setSession } from '@/lib/game/accounts'
import { AAU_COURSES } from '@/lib/game/aau-courses'
import { writeCreation } from '@/lib/game/creation'
import { finishAccount, naira, saveScore } from '@/lib/game/ict-api'
import { PROFILE_DEPARTMENTS } from '@/lib/game/profile-constants'
import { EmailCode } from './email-code'
import styles from './challenge.module.css'

const REWARD = 100_000
const DEPARTMENTS = PROFILE_DEPARTMENTS.filter((d) => d !== 'Undeclared')

/** Saving a guest's score: the short form, then the email code, then the last two details (they can skip those). */
export function SaveSheet({ score, onClose, onSaved }: { score: string; onClose: () => void; onSaved: () => void }) {
  const [step, setStep] = useState<'form' | 'code' | 'finish'>('form')
  const [form, setForm] = useState({ name: '', department: '', email: '', password: '', isAdult: false })
  const [account, setAccount] = useState('')
  const [username, setUsername] = useState('')
  const [birthday, setBirthday] = useState('')
  const [mailed, setMailed] = useState(true)
  const [good, setGood] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await saveScore(form)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    // Logged in from here on, even if they close the page now
    invalidateAuthMeSession()
    rememberProfile({ name: form.name, username: res.username })
    setSession(res.username)
    setAccount(res.username)
    setUsername(res.username)
    setMailed(res.mailed)
    setStep('code')
    onSaved()
  }
  // On to choosing a look, like any new player
  const enter = (as = account) => {
    // Setup asks students for their course: theirs is already picked
    const course = AAU_COURSES.find((c) => c.name === form.department)
    if (course) writeCreation(as, { courseId: course.id })
    void redirectAfterAuth({ name: form.name, username: as })
  }
  const finish = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await finishAccount({ username: username || undefined, dateOfBirth: birthday || undefined })
    setBusy(false)
    if (res.ok) enter(username || account)
    else setError(res.error)
  }
  const wrong = error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null

  if (step === 'form')
    return (
      <BottomSheet open modal onTop startExpanded desktopCard onClose={onClose} title={`Save your ${score}`} subtitle={`You and your friend both get ${naira(REWARD)}`} className={styles.sheet}>
        <form className={styles.form} onSubmit={(e) => void save(e)}>
          <label className={styles.field}>
            Your name
            <input value={form.name} onChange={(e) => set({ name: e.target.value })} autoComplete="name" required minLength={2} maxLength={40} />
          </label>
          <label className={styles.field}>
            Department
            <select value={form.department} onChange={(e) => set({ department: e.target.value })} required>
              <option value="" disabled>
                Choose yours
              </option>
              {DEPARTMENTS.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            Email
            <input type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} autoComplete="email" inputMode="email" required maxLength={120} />
          </label>
          <label className={styles.field}>
            Password
            <input type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} autoComplete="new-password" required minLength={MIN_PASSWORD_LENGTH} maxLength={72} placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`} />
          </label>
          <label className={styles.tick}>
            <input type="checkbox" checked={form.isAdult} onChange={(e) => set({ isAdult: e.target.checked })} required />
            <span>
              I’m 18 or older and I accept the{' '}
              <a href="/terms" target="_blank" rel="noopener">
                Terms
              </a>
            </span>
          </label>
          {wrong}
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? 'Saving…' : 'Save my score'}
          </button>
          <p className={styles.small}>
            Already have an account? <a href="/login">Log in</a>, then open the link again.
          </p>
        </form>
      </BottomSheet>
    )

  if (step === 'code')
    return (
      <BottomSheet open modal onTop startExpanded desktopCard onClose={() => setStep('finish')} title={`Unlock your ${naira(REWARD)}`} subtitle="Your score is saved" className={styles.sheet}>
        <EmailCode
          email={form.email.trim()}
          amount={REWARD}
          sent={mailed}
          onDone={(message) => {
            setGood(message)
            setStep('finish')
          }}
        />
        <button type="button" className={styles.link} onClick={() => setStep('finish')}>
          Later
        </button>
      </BottomSheet>
    )

  return (
    <BottomSheet open modal onTop startExpanded desktopCard onClose={() => enter()} title="You’re in" subtitle={good ?? `Confirm your email in the game to unlock your ${naira(REWARD)}`} className={styles.sheet}>
      <form className={styles.form} onSubmit={(e) => void finish(e)}>
        <label className={styles.field}>
          Username
          <input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} autoCapitalize="none" minLength={3} maxLength={20} required />
        </label>
        <label className={styles.field}>
          Date of birth (you can skip this)
          <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} max={new Date().toISOString().slice(0, 10)} />
        </label>
        {wrong}
        <button type="submit" className={styles.primary} disabled={busy}>
          Enter Ekpoma Life
        </button>
      </form>
    </BottomSheet>
  )
}
