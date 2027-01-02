/**
 * Builds the vocabulary quiz of one textbook lesson (unit) from the course's deck: every word once, a few words to match
 * at a time, so a long lesson is asked in full without being long.
 * Grading happens on the server; the browser only needs the words and the options.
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
export interface QuizItem {
  id: string
  number: number
  kind: QuizKind
  word: string
  reading: string
  sinoVietnamese: string
  answer: string
}
/** Words shown together with the meanings (or readings) to match, among them at least one that fits none. */
export interface QuizRound { kind: QuizKind; items: QuizItem[]; options: string[] }
export const ROUND_SIZE = 5
const MIN_OPTIONS = 4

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

/** Options that fit no word of the round: same lesson first (harder, more relevant), then the rest of the deck. */
function decoys(count: number, kind: QuizKind, answers: string[], lesson: QuizCard[], deck: QuizCard[], random: () => number) {
  const picked: string[] = []
  for (const cards of [lesson, deck]) {
    for (const card of shuffle(cards, random)) {
      if (picked.length === count) return picked
      const text = kind === 'READING' && !hasReading(card) ? '' : textOf(card, kind)
      if (text && !answers.includes(text) && !picked.includes(text)) picked.push(text)
    }
  }
  return picked
}

/** Even rounds of at most ROUND_SIZE words, none with two words of the same answer. */
function split(items: QuizItem[]): QuizItem[][] {
  const count = Math.ceil(items.length / ROUND_SIZE)
  const rounds: QuizItem[][] = Array.from({ length: count }, () => [])
  const size = (index: number) => Math.floor(items.length / count) + (index < items.length % count ? 1 : 0)
  for (const item of items) {
    const fits = (round: QuizItem[]) => round.every((other) => other.answer !== item.answer)
    const round = rounds.find((candidate, index) => candidate.length < size(index) && fits(candidate))
      ?? rounds.find((candidate) => candidate.length < ROUND_SIZE && fits(candidate))
    if (round) round.push(item)
    else rounds.push([item])
  }
  return rounds.filter((round) => round.length)
}

/** Each word is asked once: kanji words by meaning or by reading, half and half when both are chosen. */
export function buildQuiz(deck: QuizCard[], unit: number, kinds: QuizKind[], random: () => number = Math.random): QuizRound[] {
  const lesson = deck.filter((card) => card.unit === unit)
  const mixed = shuffle(lesson, random)
  const readable = kinds.includes('READING') ? mixed.filter(hasReading) : []
  const byReading = new Set(kinds.includes('MEANING') ? readable.slice(0, Math.floor(readable.length / 2)) : readable)
  const item = (card: QuizCard, kind: QuizKind): QuizItem => ({
    id: `${card.number}:${kind}`,
    number: card.number,
    kind,
    word: card.word,
    reading: card.reading?.trim() ?? '',
    sinoVietnamese: card.sinoVietnamese?.trim() ?? '',
    answer: textOf(card, kind),
  })
  // Words with the same ending (verbs with verbs) are matched together: otherwise the ending gives the reading away.
  const ending = (card: QuizCard) => card.reading.trim().slice(-2)
  const readings = [...byReading].sort((a, b) => ending(a).localeCompare(ending(b), 'ja')).map((card) => item(card, 'READING'))
  const meanings = kinds.includes('MEANING') ? mixed.filter((card) => !byReading.has(card)).map((card) => item(card, 'MEANING')) : []
  const rounds = [meanings, readings].flatMap((items) => split(items.filter((entry) => entry.answer)))
    .map((items): QuizRound => {
      const kind = items[0]!.kind
      const answers = items.map((entry) => entry.answer)
      const extra = decoys(Math.max(1, MIN_OPTIONS - items.length), kind, answers, lesson, deck, random)
      return { kind, items: shuffle(items, random), options: shuffle([...answers, ...extra], random) }
    })
  return shuffle(rounds, random)
}
