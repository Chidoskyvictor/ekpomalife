import { randomInt } from 'node:crypto'
import { ICT_ANSWERS } from './ict-answers.js'

/* The ICT exam's rules: what a paper is, how it's marked, who beat whom, and when a reward needs the owner's eye. */

export const ICT_COUNT = 20
export const ICT_SECONDS = 15 * 60
/** Handed in later than this after the bell (bad network): still marked, but it no longer counts. */
export const ICT_GRACE_SECONDS = 5 * 60

/** ₦ for the friend and for whoever shared. */
export const ICT_REWARD = 100_000
/** Friends one player can be paid for in a Lagos day. */
export const ICT_FRIENDS_A_DAY = 5
/** More new accounts than this on one network in a day go to the owner. Generous: a whole hostel shares one Wi-Fi. */
const NETWORK_A_DAY = 10

export const isIctCourse = (code: string) => Object.hasOwn(ICT_ANSWERS, code)

export function shuffle<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

/** A paper's question numbers. Ones in `avoid` (your last paper) come back only if the bank runs out. */
export function pickPaper(course: string, avoid: readonly number[] = [], random: () => number = Math.random): number[] {
  const bank = Object.keys(ICT_ANSWERS[course] ?? {}).map(Number)
  const seen = new Set(avoid)
  return [...shuffle(bank.filter((id) => !seen.has(id)), random), ...shuffle(bank.filter((id) => seen.has(id)), random)].slice(0, ICT_COUNT)
}

/** The right choices, in the paper's order. */
export const rightAnswers = (course: string, ids: readonly number[]) => ids.map((id) => ICT_ANSWERS[course]?.[id] ?? -1)

/** Right answers only; blanks (-1) count as wrong. */
export function markAnswers(course: string, ids: readonly number[], answers: readonly number[]) {
  return rightAnswers(course, ids).filter((right, i) => right >= 0 && answers[i] === right).length
}

export type Sitting = { score: number; seconds: number }

/** Higher score wins; the same score goes to the faster one. */
export function whoWon(me: Sitting, them: Sitting): 'me' | 'them' | 'tie' {
  const gap = me.score - them.score || them.seconds - me.seconds
  return gap > 0 ? 'me' : gap < 0 ? 'them' : 'tie'
}

const LETTERS = 'abcdefghjkmnpqrstuvwxyz'
/** 7 random letters. No i, l or o: people type it from a TikTok picture. */
export const newChallengeCode = () => Array.from({ length: 7 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
export const isChallengeCode = (code: unknown): code is string => typeof code === 'string' && /^[a-z]{7}$/.test(code)

/** "Tolu Adé" → "tolu_ade"; always room left for a number. */
export function usernameFrom(name: string) {
  const plain = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 15)
    .replace(/_+$/, '')
  return plain.length >= 3 ? plain : `student${plain ? `_${plain}` : ''}`
}

/** Why a payout should wait for the owner, or null when it's fine. */
export function holdReason(seen: { accountsOnDevice: number; accountsOnNetwork: number; sharerDevice: boolean }): string | null {
  if (seen.sharerDevice) return 'Same phone as the person who shared'
  if (seen.accountsOnDevice > 1) return `${seen.accountsOnDevice} new accounts on one phone`
  if (seen.accountsOnNetwork > NETWORK_A_DAY) return `${seen.accountsOnNetwork} new accounts on one network in a day`
  return null
}
