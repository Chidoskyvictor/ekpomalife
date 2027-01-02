/* CBT practice at the ICT: real past questions, a timer and instant answers. It pays nothing and never touches
   CGPA (the semester exam is the `write-exam` school action on the server), so it can be marked on the phone. */

export type CbtQuestion = {
  /** Number in the supplied paper. */
  id: number
  /** `____` marks the gap. */
  prompt: string
  choices: [string, string, string, string]
  /** Index 0–3 of the right choice. */
  answer: number
}

export const CBT_COUNT = 20
export const CBT_SECONDS = 15 * 60

/** `count` different questions in random order. Ones in `avoid` (the last paper) come back only if the bank runs out. */
export function pickQuestions(bank: CbtQuestion[], count = CBT_COUNT, avoid: ReadonlySet<number> = new Set(), random: () => number = Math.random) {
  const shuffle = (list: CbtQuestion[]) => {
    const a = [...list]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[a[i], a[j]] = [a[j]!, a[i]!]
    }
    return a
  }
  return [...shuffle(bank.filter((q) => !avoid.has(q.id))), ...shuffle(bank.filter((q) => avoid.has(q.id)))].slice(0, count)
}

export function markPaper(paper: CbtQuestion[], answers: (number | null)[]) {
  return paper.filter((q, i) => answers[i] === q.answer).length
}

/** "14:05" */
export function clockText(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
