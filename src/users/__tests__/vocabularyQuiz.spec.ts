import { expect, it } from 'vitest'
import { buildQuiz, hasReading, type QuizCard } from '../vocabularyQuiz'

const deck: QuizCard[] = [
  { number: 1, unit: 26, word: '運動会', reading: 'うんどうかい', meaning: 'hội thao', sinoVietnamese: 'VẬN ĐỘNG HỘI' },
  { number: 2, unit: 26, word: 'いつでも', reading: '', meaning: 'bất cứ lúc nào' },
  { number: 3, unit: 26, word: '置き場', reading: 'おきば', meaning: 'chỗ để' },
  { number: 4, unit: 26, word: '見えます', reading: 'みえます', meaning: 'nhìn thấy' },
  { number: 5, unit: 27, word: '飼います', reading: 'かいます', meaning: 'nuôi' },
  { number: 6, unit: 27, word: '建てます', reading: 'たてます', meaning: 'xây' },
]
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

it('asks a reading question only for kanji words that carry a reading', () => {
  expect(hasReading(deck[0]!)).toBe(true)
  expect(hasReading(deck[1]!)).toBe(false)
  const quiz = buildQuiz(deck, 26, ['MEANING', 'READING'], seeded())
  expect(quiz.filter((q) => q.kind === 'MEANING')).toHaveLength(4)
  expect(quiz.filter((q) => q.kind === 'READING').map((q) => q.number).sort()).toEqual([1, 3, 4])
  expect(new Set(quiz.map((q) => q.id)).size).toBe(quiz.length)
})

it('builds four distinct options that always contain the answer', () => {
  for (const question of buildQuiz(deck, 26, ['MEANING', 'READING'], seeded(7))) {
    expect(question.options).toHaveLength(4)
    expect(new Set(question.options).size).toBe(4)
    expect(question.options).toContain(question.answer)
  }
})

it('borrows options from other lessons when a lesson is too small, and keeps to the chosen kinds', () => {
  const quiz = buildQuiz(deck, 27, ['READING'], seeded(3))
  expect(quiz).toHaveLength(2)
  expect(quiz.every((q) => q.kind === 'READING' && q.options.length === 4)).toBe(true)
  expect(buildQuiz(deck, 99, ['MEANING'])).toEqual([])
})
