import { apiGet, apiPost } from '@/lib/api/client'
import { SITE_URL } from '@/lib/seo/site'

/* ICT exams, and the challenges made from them. The server hands out the questions and marks the paper
   (backend/src/game/ict-exams.ts). */

export type Exam = { id: string; course: string; questions: number[]; secondsLeft: number }
export type Place = { department: string; points: number; players: number; place: number }
export type Versus = { code: string; name: string | null; score: number; seconds: number; winner: 'me' | 'them' | 'tie' | null }
export type ExamResult = {
  id: string
  course: string
  questions: number[]
  answers: number[]
  right: number[]
  score: number
  seconds: number
  total: number
  /** Handed in on time: it can be shared and counts for your department. */
  counted: boolean
  place: Place | null
  week: boolean
  versus: Versus | null
}
export type Challenge = {
  code: string
  course: string
  name: string | null
  look: unknown
  department: string | null
  score: number
  total: number
  seconds: number
  place: Place | null
  week: boolean
  own: boolean
  guest: boolean
  mine: { id: string; score: number; seconds: number } | null
}
export type LinkStats = { tried: number; joined: number; beat: number; best: { name: string | null; score: number; total: number } | null }
export type Shared = { code: string; name: string | null; stats: LinkStats; reward: number }
export type IctAccount = { email: string | null; confirmed: boolean; waiting: number; username: string; canRename: boolean; needsBirthday: boolean }

const KEY = 'ekpoma-ict-device-v1'
let memory: string | null = null

/** A random id for this browser: it's how a guest's papers stay theirs until they save. */
export function ictDevice(): string {
  if (memory) return memory
  try {
    memory = window.localStorage.getItem(KEY)
  } catch {
    /* storage blocked: lasts until the page closes */
  }
  if (!memory) {
    // randomUUID only exists on https pages
    memory = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    try {
      window.localStorage.setItem(KEY, memory)
    } catch {
      /* same */
    }
  }
  return memory
}

const me = () => `device=${ictDevice()}`

export const startExam = (from: { course: string } | { code: string; ambassador?: string }) => apiPost<{ ok: true; exam: Exam }>('/ict/exams', { device: ictDevice(), ...from })
export const submitExam = (id: string, answers: (number | null)[]) =>
  apiPost<{ ok: true; result: ExamResult }>(`/ict/exams/${id}/submit`, { device: ictDevice(), answers: answers.map((a) => a ?? -1) })
export const fetchResult = (id: string) => apiGet<{ ok: true; result: ExamResult }>(`/ict/exams/${id}?${me()}`)
export const shareExam = (id: string) => apiPost<{ ok: true } & Shared>(`/ict/exams/${id}/share`, { device: ictDevice() })
export const fetchChallenge = (code: string) => apiGet<{ ok: true; challenge: Challenge }>(`/ict/c/${encodeURIComponent(code)}?${me()}`)
export const fetchBoard = () => apiGet<{ ok: true; week: boolean; top: Place[]; mine: Place | null; links: LinkStats }>(`/ict/board?${me()}`)
export const saveScore = (form: { name: string; department: string; email: string; password: string; isAdult: boolean }) =>
  apiPost<{ ok: true; username: string; reward: number; mailed: boolean }>('/ict/save', { device: ictDevice(), ...form })
export const fetchIctAccount = () => apiGet<{ ok: true } & IctAccount>('/ict/account')
export const sendEmailCode = () => apiPost<{ ok: true }>('/ict/email/code', {})
export const confirmEmail = (code: string) => apiPost<{ ok: true; reward: 'paid' | 'soon' | 'checking' | 'none' }>('/ict/email/confirm', { code })
export const finishAccount = (input: { username?: string; dateOfBirth?: string }) => apiPost<{ ok: true }>('/ict/account', input)

/** One line for the owner's numbers; nothing waits for it. */
export function trackIct(name: 'share_tapped' | 'link_opened', code: string, via?: 'share' | 'whatsapp' | 'copy' | 'save') {
  void apiPost('/ict/events', { device: ictDevice(), name, code, via })
}

/** The link to send. On your own computer it points at your own computer. */
export const challengeUrl = (code: string) => `${/^(localhost|127\.|192\.168\.)/.test(window.location.hostname) ? window.location.origin : SITE_URL}/c/${code}`

/** 760 → "12 min 40 s" */
export function timeTaken(seconds: number) {
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return [m ? `${m} min` : '', s || !m ? `${s} s` : ''].filter(Boolean).join(' ')
}

/** 3 → "3rd" */
/** Three pictures of the hall take turns on the cards. A link always keeps the same one. */
const SCENES = ['rows', 'student', 'me'] as const
export const cardScene = (code: string) => SCENES[[...code].reduce((sum, c) => sum + c.charCodeAt(0), 0) % SCENES.length]!

export function ordinal(n: number) {
  const tens = n % 100
  return `${n}${tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
}

export const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`

/** What two scores mean, in words. */
export function versusText(mine: { score: number; seconds: number }, v: Pick<Versus, 'name' | 'score' | 'winner'>) {
  const them = v.name ?? 'your friend'
  if (v.winner === null) return 'Your paper came in late, so this one doesn’t count.'
  if (v.winner === 'tie') return `You and ${them} are dead level.`
  const gap = Math.abs(mine.score - v.score)
  if (v.winner === 'me') return gap ? `You beat ${them} by ${gap}!` : `Same score, but you were faster than ${them}!`
  const Them = them[0]!.toUpperCase() + them.slice(1)
  return gap ? `${Them} is still ahead by ${gap}.` : `Same score, but ${them} was faster.`
}
