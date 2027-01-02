import { expect, it } from 'vitest'
import { buildQuiz, hasReading, ROUND_SIZE, type QuizCard } from '../vocabularyQuiz'

const deck: QuizCard[] = [
  { number: 1, unit: 26, word: '運動会', reading: 'うんどうかい', meaning: 'hội thao', sinoVietnamese: 'VẬN ĐỘNG HỘI' },
  { number: 2, unit: 26, word: 'いつでも', reading: '', meaning: 'bất cứ lúc nào' },
  { number: 3, unit: 26, word: '置き場', reading: 'おきば', meaning: 'chỗ để' },
  { number: 4, unit: 26, word: '見えます', reading: 'みえます', meaning: 'nhìn thấy' },
  { number: 5, unit: 27, word: '飼います', reading: 'かいます', meaning: 'nuôi' },
  { number: 6, unit: 27, word: '建てます', reading: 'たてます', meaning: 'xây' },
]
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646

const both = ['MEANING', 'READING'] as const
const long: QuizCard[] = Array.from({ length: 47 }, (_, i) => ({ number: i + 1, unit: 28, word: `語${i}`, reading: i % 4 ? `ご${i}ます` : '', meaning: i < 2 ? 'giống nhau' : `nghĩa ${i}` }))

it('asks for the reading only of kanji words that carry one', () => {
  expect(hasReading(deck[0]!)).toBe(true)
  expect(hasReading(deck[1]!)).toBe(false)
  const numbers = buildQuiz(deck, 26, ['READING'], seeded()).flatMap((round) => round.items.map((item) => item.number))
  expect(numbers.sort()).toEqual([1, 3, 4])
})

it('asks every word of a long lesson exactly once, a few at a time', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rounds = buildQuiz(long, 28, [...both], seeded(seed))
    expect(rounds.flatMap((round) => round.items.map((item) => item.number)).sort((a, b) => a - b)).toEqual(long.map((card) => card.number))
    expect(rounds.length).toBeLessThanOrEqual(11)
    expect(new Set(rounds.map((round) => round.kind)).size).toBe(2)
    for (const round of rounds) {
      expect(round.items.length).toBeLessThanOrEqual(ROUND_SIZE)
      expect(round.items.every((item) => item.kind === round.kind)).toBe(true)
    }
  }
})

it('gives each word one fitting option, and always an option that fits none', () => {
  for (let seed = 1; seed <= 30; seed++) for (const cards of [deck, long]) for (const unit of [26, 27, 28]) {
    for (const round of buildQuiz(cards, unit, [...both], seeded(seed))) {
      const answers = round.items.map((item) => item.answer)
      expect(new Set(answers).size).toBe(answers.length)
      expect(new Set(round.options).size).toBe(round.options.length)
      expect(answers.every((answer) => round.options.includes(answer))).toBe(true)
      expect(round.options.length).toBeGreaterThan(answers.length)
      expect(round.options.length).toBeGreaterThanOrEqual(4)
    }
  }
})

it('has nothing to ask for a lesson without words', () => {
  expect(buildQuiz(deck, 99, ['MEANING'])).toEqual([])
})
