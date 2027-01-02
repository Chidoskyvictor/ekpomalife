import { describe, expect, it } from 'vitest'
import { CBT_COURSES } from './cbt-courses'
import { NO_PAPER, readPaper, townPaper, writePaper } from './exam-share'
import { voiceVolume } from './voice-range'

describe('the question on your neighbour’s screen', () => {
  const question = CBT_COURSES[0]!.bank[3]!
  it('arrives as it was sent, with or without a pick', () => {
    for (const choice of [null, 0, 3]) {
      const paper = { course: 'GST111', question, choice, number: 4, total: 20 }
      expect(readPaper(writePaper(paper))).toEqual(paper)
    }
  })
  it('is nothing when there is no paper, or one this phone does not know', () => {
    for (const s of [undefined, '', NO_PAPER, 'GST111:99999:1:1:20', 'XYZ999:1:1:1:20']) expect(readPaper(s)).toBeNull()
  })
  it('the town’s students always have a real one', () => {
    for (let who = 0; who < 9; who++) for (let t = 0; t < 4000; t += 13) expect(readPaper(townPaper(who, t))).not.toBeNull()
  })
})

describe('who hears you', () => {
  it('your neighbour clearly, the far side not at all', () => {
    expect(voiceVolume(1.1)).toBe(1)
    expect(voiceVolume(4)).toBeGreaterThan(0)
    expect(voiceVolume(4)).toBeLessThan(1)
    expect(voiceVolume(9)).toBe(0)
  })
})
