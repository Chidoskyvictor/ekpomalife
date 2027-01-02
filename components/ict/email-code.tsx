'use client'

import { useState, type FormEvent } from 'react'
import { confirmEmail, naira, sendEmailCode } from '@/lib/game/ict-api'
import styles from './challenge.module.css'

const DONE = {
  paid: (n: string) => `Confirmed. ${n} is in your bank.`,
  soon: (n: string) => `Confirmed. ${n} lands in your bank as soon as you enter the game.`,
  checking: () => 'Confirmed. We’re checking your reward and will send it soon.',
  none: () => 'Your email is confirmed.',
}

/** The 6 numbers we emailed. They unlock the reward for both friends. */
export function EmailCode({ email, amount, sent, onDone }: { email: string; amount: number; /** One is already on its way. */ sent: boolean; onDone: (message: string) => void }) {
  const [code, setCode] = useState('')
  const [asked, setAsked] = useState(sent)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)

  const ask = async () => {
    setBusy(true)
    const res = await sendEmailCode()
    setBusy(false)
    if (res.ok) setAsked(true)
    setNote({ text: res.ok ? 'Sent. Check your spam folder too.' : res.error, bad: !res.ok })
  }
  const confirm = async (e: FormEvent) => {
    e.preventDefault()
    if (!asked) return ask()
    setBusy(true)
    const res = await confirmEmail(code)
    setBusy(false)
    if (res.ok) onDone(DONE[res.reward](naira(amount)))
    else setNote({ text: res.error, bad: true })
  }

  return (
    <form className={styles.form} onSubmit={(e) => void confirm(e)}>
      <p className={styles.text}>
        {asked ? 'We sent 6 numbers to ' : 'We’ll send 6 numbers to '}
        <b>{email}</b>
      </p>
      {asked ? (
        <label className={styles.field}>
          Code
          <input className={styles.code} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" />
        </label>
      ) : null}
      {note ? (
        <p className={note.bad ? styles.error : styles.small} role={note.bad ? 'alert' : 'status'}>
          {note.text}
        </p>
      ) : null}
      <button type="submit" className={styles.primary} disabled={busy || (asked && code.length < 6)}>
        {asked ? `Unlock ${naira(amount)}` : 'Send the code'}
      </button>
      {asked ? (
        <button type="button" className={styles.link} disabled={busy} onClick={() => void ask()}>
          Send it again
        </button>
      ) : null}
    </form>
  )
}
