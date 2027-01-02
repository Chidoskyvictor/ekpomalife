/* CBT practice at the ICT: real past questions against a clock. The phone holds the questions; the server picks the
   paper, keeps the time and marks it (backend/src/game/ict-exams.ts), so a shared score is a real one. It never
   touches CGPA (the semester exam is the `write-exam` school action). */

export type CbtQuestion = {
  /** Number in the supplied paper. */
  id: number
  /** `____` marks the gap. */
  prompt: string
  choices: [string, string, string, string]
}

export const CBT_COUNT = 20
export const CBT_SECONDS = 15 * 60

/** "14:05" */
export function clockText(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
