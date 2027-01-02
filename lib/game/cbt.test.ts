import { describe, expect, it } from 'vitest'
import { clockText } from './cbt'
import { GST111_ECONOMY } from './cbt-gst111'

describe('CBT practice', () => {
  it('has a clean GST111 bank: unique ids and prompts, four different choices', () => {
    expect(new Set(GST111_ECONOMY.map((q) => q.id)).size).toBe(GST111_ECONOMY.length)
    expect(new Set(GST111_ECONOMY.map((q) => q.prompt)).size).toBe(GST111_ECONOMY.length)
    for (const q of GST111_ECONOMY) {
      expect(new Set(q.choices.map((c) => c.toLowerCase())).size, q.prompt).toBe(4)
      expect(`${q.prompt}${q.choices.join('')}`, q.prompt).not.toMatch(/�|viber|-{3}/i)
    }
  })

  it('keeps questions with unconfirmed answers out', () => {
    const held = [47, 54, 15, 89, 22, 77, 51, 58, 61, 80, 99, 101, 116]
    expect(GST111_ECONOMY.filter((q) => held.includes(q.id))).toEqual([])
  })

  it('shows the clock', () => {
    expect([clockText(900), clockText(65), clockText(-2)]).toEqual(['15:00', '1:05', '0:00'])
  })
})
