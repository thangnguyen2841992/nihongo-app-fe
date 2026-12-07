import { describe, expect, it } from 'vitest'
import { questionSource, unitsFor, type ArcadeCard, type ArcadeGrammarQuestion } from '../arcade/arcadeQuestions'

const cards: ArcadeCard[] = [
  { number: 1, unit: 1, word: '学生', reading: 'がくせい', meaning: 'học sinh', sinoVietnamese: 'HỌC SINH' },
  { number: 2, unit: 1, word: '先生', reading: 'せんせい', meaning: 'giáo viên', sinoVietnamese: 'TIÊN SINH' },
  { number: 3, unit: 1, word: 'りんご', reading: 'りんご', meaning: 'táo' },
  { number: 4, unit: 2, word: '会社', reading: 'かいしゃ', meaning: 'công ty', sinoVietnamese: 'HỘI XÃ' },
  { number: 5, unit: 2, word: '日本', reading: 'にほん', meaning: 'Nhật Bản', sinoVietnamese: 'NHẬT BẢN' },
  { number: 6, unit: 2, word: 'パン', reading: 'パン', meaning: 'bánh mì' },
]
const grammar: ArcadeGrammarQuestion[] = [
  { id: 'g1', unit: 1, grammar: 'は', kind: 'USAGE', prompt: 'Chọn trợ từ', sentence: 'わたし＿＿学生です。', answer: 'は', options: ['は', 'を', 'に', 'で', 'へ'], explanation: 'Chủ đề' },
  { id: 'g2', unit: 3, grammar: 'ghép', kind: 'MATCH', prompt: 'Ghép', sentence: '', answer: '', options: [], explanation: '' },
]

describe('arcade questions', () => {
  it('asks every topic with four distinct options containing the answer', () => {
    for (const mode of ['VOCABULARY', 'KANJI', 'GRAMMAR'] as const) {
      const source = questionSource(mode, cards, grammar, null)!
      for (let i = 0; i < 20; i++) {
        const question = source.next()
        expect(question.options).toContain(question.answer)
        expect(new Set(question.options).size).toBe(question.options.length)
        expect(question.options.length).toBeLessThanOrEqual(4)
      }
    }
  })

  it('asks kanji questions only about words written with kanji', () => {
    const source = questionSource('KANJI', cards, grammar, null)!
    expect(source.size).toBe(8)
    for (let i = 0; i < 16; i++) expect(['りんご', 'パン']).not.toContain(source.next().question)
  })

  it('keeps to the chosen lesson and skips matching grammar', () => {
    expect(unitsFor('GRAMMAR', cards, grammar)).toEqual([1])
    expect(unitsFor('KANJI', cards, grammar)).toEqual([1, 2])
    const source = questionSource('VOCABULARY', cards, grammar, 2)!
    for (let i = 0; i < 10; i++) expect(['会社', '日本', 'パン', 'công ty', 'Nhật Bản', 'bánh mì']).toContain(source.next().question)
    expect(questionSource('GRAMMAR', cards, grammar, 3)).toBeNull()
  })
})
