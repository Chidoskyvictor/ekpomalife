import { describe, expect, it } from 'vitest'
import { setTyping, typersIn, TYPING_MS } from './chat-typing.js'

describe('typing', () => {
  it('shows the others, never yourself, and only in that chat', () => {
    setTyping('a', 'ada', true, 0)
    setTyping('a', 'me', true, 0)
    expect(typersIn('a', 'me', 1)).toEqual(['ada'])
    expect(typersIn('b', 'me', 1)).toEqual([])
  })
  it('stops by itself, and a new ping keeps it going', () => {
    setTyping('c', 'ada', true, 0)
    setTyping('c', 'ada', true, 3000)
    expect(typersIn('c', 'me', TYPING_MS + 1)).toEqual(['ada'])
    expect(typersIn('c', 'me', TYPING_MS + 3000)).toEqual([])
  })
  it('stops at once when told', () => {
    setTyping('d', 'ada', true, 0)
    setTyping('d', 'ada', false, 1)
    expect(typersIn('d', 'me', 2)).toEqual([])
  })
})
