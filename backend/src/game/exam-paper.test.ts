import { describe, expect, it } from 'vitest'
import { readExamPaper } from './exam-paper.js'

describe('readExamPaper', () => {
  it('passes on a paper', () => {
    for (const ok of ['home', 'GST111:12:2:5:20', 'GST111:116:-:20:20']) expect(readExamPaper(ok)).toBe(ok)
  })
  it('drops anything else', () => {
    for (const bad of [undefined, 5, '', 'hello there', 'GST111:12:7:5:20', 'GST111:12:2:5:20 hi', '<b>', 'GST111:12:2:5:20\n']) expect(readExamPaper(bad)).toBeUndefined()
  })
})
