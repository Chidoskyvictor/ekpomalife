import { describe, expect, it } from 'vitest'
import { ordinal, timeTaken, versusText } from './ict-api'

describe('ICT result words', () => {
  it('says the time taken', () => {
    expect([timeTaken(760), timeTaken(900), timeTaken(42), timeTaken(0)]).toEqual(['12 min 40 s', '15 min', '42 s', '0 s'])
  })
  it('says the place', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd', '111th'])
  })
  it('says who won, even against a guest with no name', () => {
    const mine = { score: 15, seconds: 600 }
    expect(versusText(mine, { name: 'Tolu', score: 12, winner: 'me' })).toBe('You beat Tolu by 3!')
    expect(versusText(mine, { name: 'Tolu', score: 15, winner: 'me' })).toBe('Same score, but you were faster than Tolu!')
    expect(versusText(mine, { name: null, score: 17, winner: 'them' })).toBe('Your friend is still ahead by 2.')
    expect(versusText(mine, { name: null, score: 15, winner: 'them' })).toBe('Same score, but your friend was faster.')
  })
})
