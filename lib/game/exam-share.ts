import type { CbtQuestion } from './cbt'
import { CBT_COURSES } from './cbt-courses'

/* What's on your exam screen, as a few numbers other players' phones can redraw: course, question, your pick and
   how far along you are. Never any text (the server checks the shape: backend/src/game/exam-paper.ts). */

/** At the computer, but not on a question. */
export const NO_PAPER = 'home'

export type SharedPaper = { course: string; question: CbtQuestion; choice: number | null; number: number; total: number }

export const writePaper = (p: SharedPaper) => `${p.course}:${p.question.id}:${p.choice ?? '-'}:${p.number}:${p.total}`

/** The paper behind the numbers; null when there isn't one (or this phone doesn't have that question). */
export function readPaper(shared: string | undefined): SharedPaper | null {
  const [course, id, choice, number, total] = (shared ?? '').split(':')
  const question = CBT_COURSES.find((c) => c.code === course)?.bank.find((q) => q.id === Number(id))
  if (!course || !question) return null
  return { course, question, choice: choice === '-' ? null : Number(choice), number: Number(number), total: Number(total) }
}

/** The paper a student of the town is on, `seconds` into the sitting: reads a question, picks, moves on. */
export function townPaper(who: number, seconds: number): string {
  const { code, bank } = CBT_COURSES[0]!
  const at = seconds + who * 7
  const turn = Math.floor(at / 30)
  return writePaper({
    course: code,
    question: bank[(who * 17 + turn) % bank.length]!,
    choice: at % 30 < 16 ? null : (turn * 3 + who) % 4,
    number: ((who * 4 + turn) % 20) + 1,
    total: 20,
  })
}
