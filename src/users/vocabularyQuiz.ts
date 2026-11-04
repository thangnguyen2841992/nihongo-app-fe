/**
 * Builds the multiple-choice vocabulary quiz of one textbook lesson (unit) from the course's deck.
 * Grading happens on the server; the browser only needs the questions and the options.
 */
export interface QuizCard {
  number: number
  unit: number
  word: string
  reading: string
  meaning: string
  sinoVietnamese?: string
}
export type QuizKind = 'MEANING' | 'READING'
export interface QuizQuestion {
  id: string
  number: number
  kind: QuizKind
  word: string
  reading: string
  sinoVietnamese: string
  options: string[]
  answer: string
}

/** Same rule as the server: a reading question needs a kanji word whose kana reading the deck gives. */
export function hasReading(card: QuizCard) {
  const reading = card.reading?.trim() ?? ''
  return reading !== '' && reading !== card.word.trim()
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const copy = items.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
  }
  return copy
}

const textOf = (card: QuizCard, kind: QuizKind) => (kind === 'MEANING' ? card.meaning : card.reading).trim()

/** Up to three wrong options: same lesson first (harder, more relevant), then the rest of the deck. */
function distractors(answer: string, kind: QuizKind, lesson: QuizCard[], deck: QuizCard[], random: () => number) {
  const pool = (cards: QuizCard[]) =>
    shuffle(
      [...new Set(cards.filter((card) => kind === 'MEANING' || hasReading(card)).map((card) => textOf(card, kind)))]
        .filter((text) => text && text !== answer),
      random,
    )
  const picked: string[] = []
  const take = (candidates: string[]) => {
    // For readings, kana of a similar length look alike, which makes the question about the word, not its length.
    const ordered =
      kind === 'READING'
        ? candidates.slice().sort((a, b) => Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length))
        : candidates
    for (const text of ordered) {
      if (picked.length === 3) return
      if (!picked.includes(text)) picked.push(text)
    }
  }
  take(pool(lesson))
  if (picked.length < 3) take(pool(deck))
  return picked
}

export function buildQuiz(
  deck: QuizCard[],
  unit: number,
  kinds: QuizKind[],
  random: () => number = Math.random,
): QuizQuestion[] {
  const lesson = deck.filter((card) => card.unit === unit)
  const questions: QuizQuestion[] = []
  for (const card of lesson) {
    for (const kind of kinds) {
      if (kind === 'READING' && !hasReading(card)) continue
      const answer = textOf(card, kind)
      if (!answer) continue
      const options = shuffle([answer, ...distractors(answer, kind, lesson, deck, random)], random)
      if (options.length < 2) continue
      questions.push({
        id: `${card.number}:${kind}`,
        number: card.number,
        kind,
        word: card.word,
        reading: card.reading?.trim() ?? '',
        sinoVietnamese: card.sinoVietnamese?.trim() ?? '',
        options,
        answer,
      })
    }
  }
  return shuffle(questions, random)
}
