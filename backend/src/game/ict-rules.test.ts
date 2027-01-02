import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { USERNAME_PATTERN } from '../auth/schema.js'
import { ICT_ANSWERS } from './ict-answers.js'
import { ICT_COUNT, holdReason, isChallengeCode, markAnswers, newChallengeCode, pickPaper, rightAnswers, usernameFrom, whoWon } from './ict-rules.js'

describe('ICT exam rules', () => {
  it('has one answer for every question the phones hold, and no others', () => {
    const phone = readFileSync(new URL('../../../lib/game/cbt-gst111.ts', import.meta.url), 'utf8')
    const ids = [...phone.matchAll(/\{ id: (\d+),/g)].map((m) => Number(m[1])).sort((a, b) => a - b)
    expect(ids.length).toBeGreaterThan(ICT_COUNT)
    expect(Object.keys(ICT_ANSWERS.GST111!).map(Number)).toEqual(ids)
    expect(Object.values(ICT_ANSWERS.GST111!).every((a) => a >= 0 && a <= 3)).toBe(true)
    // The phones must never be sent the answers ahead of time
    expect(phone).not.toMatch(/answer: \d/)
  })

  it('picks 20 different questions and a fresh set the next time', () => {
    const first = pickPaper('GST111')
    expect(new Set(first).size).toBe(ICT_COUNT)
    expect(pickPaper('GST111', first).some((id) => first.includes(id))).toBe(false)
    expect(pickPaper('NOPE101')).toEqual([])
  })

  it('marks right answers only; blanks and missing answers are wrong', () => {
    const ids = pickPaper('GST111')
    const right = rightAnswers('GST111', ids)
    expect(markAnswers('GST111', ids, right)).toBe(20)
    expect(markAnswers('GST111', ids, right.map((a, i) => (i < 5 ? -1 : a)))).toBe(15)
    expect(markAnswers('GST111', ids, [right[0]!])).toBe(1)
    expect(markAnswers('GST111', [99999], [-1])).toBe(0)
  })

  it('ties on score go to the faster one', () => {
    expect(whoWon({ score: 15, seconds: 800 }, { score: 14, seconds: 100 })).toBe('me')
    expect(whoWon({ score: 14, seconds: 800 }, { score: 14, seconds: 100 })).toBe('them')
    expect(whoWon({ score: 14, seconds: 100 }, { score: 14, seconds: 100 })).toBe('tie')
  })

  it('makes codes and usernames that fit the rules', () => {
    for (let i = 0; i < 50; i++) expect(isChallengeCode(newChallengeCode())).toBe(true)
    expect([isChallengeCode('ABCDEFG'), isChallengeCode('abc'), isChallengeCode(null)]).toEqual([false, false, false])
    for (const name of ['Tolu Adé', 'Jo', '李', 'Oluwaseun Adebayo-Ogunlesi The Third', '___']) {
      expect(usernameFrom(name), name).toMatch(USERNAME_PATTERN)
      expect(usernameFrom(name).length).toBeLessThanOrEqual(15)
    }
    expect(usernameFrom('Tolu Adé')).toBe('tolu_ade')
  })

  it('holds odd payouts, but not a hostel on one Wi-Fi', () => {
    expect(holdReason({ accountsOnDevice: 1, accountsOnNetwork: 8, sharerDevice: false })).toBeNull()
    expect(holdReason({ accountsOnDevice: 2, accountsOnNetwork: 2, sharerDevice: false })).toMatch(/one phone/)
    expect(holdReason({ accountsOnDevice: 1, accountsOnNetwork: 11, sharerDevice: false })).toMatch(/one network/)
    expect(holdReason({ accountsOnDevice: 1, accountsOnNetwork: 1, sharerDevice: true })).toMatch(/Same phone/)
  })
})
