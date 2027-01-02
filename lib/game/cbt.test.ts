import { describe, expect, it } from 'vitest'
import { CBT_COUNT, clockText, markPaper, pickQuestions } from './cbt'
import { GST111_ECONOMY } from './cbt-gst111'

describe('CBT practice', () => {
  it('has a clean GST111 bank: unique ids and prompts, four different choices, a real answer', () => {
    expect(new Set(GST111_ECONOMY.map((q) => q.id)).size).toBe(GST111_ECONOMY.length)
    expect(new Set(GST111_ECONOMY.map((q) => q.prompt)).size).toBe(GST111_ECONOMY.length)
    for (const q of GST111_ECONOMY) {
      expect(new Set(q.choices.map((c) => c.toLowerCase())).size, q.prompt).toBe(4)
      expect(q.choices[q.answer], q.prompt).toBeTruthy()
      expect(`${q.prompt}${q.choices.join('')}`, q.prompt).not.toMatch(/�|viber|-{3}/i)
    }
  })

  it('keeps questions with unconfirmed answers out', () => {
    const held = [47, 54, 15, 89, 22, 77, 51, 58, 61, 80, 99, 101, 116]
    expect(GST111_ECONOMY.filter((q) => held.includes(q.id))).toEqual([])
  })

  it('picks 20 different questions and a fresh set the next time', () => {
    const first = pickQuestions(GST111_ECONOMY)
    expect(new Set(first.map((q) => q.id)).size).toBe(CBT_COUNT)
    const seen = new Set(first.map((q) => q.id))
    expect(pickQuestions(GST111_ECONOMY, CBT_COUNT, seen).some((q) => seen.has(q.id))).toBe(false)
  })

  it('marks right answers only; unanswered counts as wrong', () => {
    const paper = GST111_ECONOMY.slice(0, 3)
    expect(markPaper(paper, [paper[0]!.answer, null, (paper[2]!.answer + 1) % 4])).toBe(1)
  })

  it('shows the clock', () => {
    expect([clockText(900), clockText(65), clockText(-2)]).toEqual(['15:00', '1:05', '0:00'])
  })
})
