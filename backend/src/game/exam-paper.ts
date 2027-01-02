/* What a player at an ICT computer has on screen, passed to the people near them: course, question number, pick,
   place in the paper. Numbers only: the phones hold the questions, so no free text goes through here. */
const PAPER = /^(?:home|[A-Z]{2,4}\d{3}:\d{1,5}:[0-3-]:\d{1,3}:\d{1,3})$/

export const readExamPaper = (raw: unknown): string | undefined => (typeof raw === 'string' && PAPER.test(raw) ? raw : undefined)
