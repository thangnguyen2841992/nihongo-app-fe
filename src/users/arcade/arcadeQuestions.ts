/**
 * Questions of the arcade games (bắn zombie, đua xe, leo núi), built in the browser from the course's
 * vocabulary deck and grammar bank — the same three topics as the "Game phản xạ": từ vựng, Kanji, ngữ pháp.
 * The games are for practice only: nothing is graded or recorded on the server.
 */
import type { GameKind, GameMode } from '../wordGame'

export interface ArcadeCard {
  number: number
  unit: number
  word: string
  reading: string
  meaning: string
  sinoVietnamese?: string
}
export interface ArcadeGrammarQuestion {
  id: string
  unit: number
  grammar: string
  kind: string
  prompt: string
  sentence: string
  answer: string
  options: string[]
  explanation: string
}
export interface ArcadeQuestion {
  id: string
  kind: GameKind
  /** Instruction, in Vietnamese ("Nghĩa của từ này là?"). */
  prompt: string
  /** The word / meaning being asked; empty for grammar (see sentence). */
  question: string
  questionLang: 'ja' | 'vi'
  /** Grammar sentence with the blank written as BLANK. */
  sentence: string
  options: string[]
  optionLang: 'ja' | 'vi'
  answer: string
  /** Shown after answering: reading + meaning, or the grammar explanation. */
  note: string
}

export const BLANK = '＿＿'
const KANJI = /[㐀-鿿]/

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const copy = items.slice()
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
  }
  return copy
}

const clean = (text: string | undefined) => (text ?? '').trim()
/** A card can ask its reading when it is written with kanji and the deck gives a different kana reading. */
export const hasKanjiReading = (card: ArcadeCard) =>
  KANJI.test(card.word) && clean(card.reading) !== '' && clean(card.reading) !== clean(card.word)

type CardKind = Exclude<GameKind, 'GRAMMAR'>
const CARD_KINDS: Record<Exclude<GameMode, 'GRAMMAR'>, CardKind[]> = {
  VOCABULARY: ['MEANING', 'WORD'],
  KANJI: ['READING', 'HAN_VIET'],
}

function cardAnswer(card: ArcadeCard, kind: CardKind) {
  if (kind === 'MEANING') return clean(card.meaning)
  if (kind === 'WORD') return clean(card.word)
  if (kind === 'READING') return hasKanjiReading(card) ? clean(card.reading) : ''
  return KANJI.test(card.word) ? clean(card.sinoVietnamese) : ''
}

/** Three wrong options: from the same lesson first (more relevant), then from the rest of the deck. */
function distractors(answer: string, kind: CardKind, card: ArcadeCard, deck: ArcadeCard[], random: () => number) {
  const texts = (cards: ArcadeCard[]) =>
    shuffle([...new Set(cards.map((c) => cardAnswer(c, kind)))].filter((t) => t && t !== answer), random)
  const lesson = texts(deck.filter((c) => c.unit === card.unit))
  const rest = texts(deck.filter((c) => c.unit !== card.unit))
  const ordered = kind === 'READING'
    // Kana of a similar length look alike: the question is then about the word, not its length.
    ? [...lesson.sort((a, b) => Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length)), ...rest]
    : [...lesson, ...rest]
  return [...new Set(ordered)].slice(0, 3)
}

function cardQuestion(card: ArcadeCard, kind: CardKind, deck: ArcadeCard[], random: () => number): ArcadeQuestion | null {
  const answer = cardAnswer(card, kind)
  if (!answer) return null
  const wrong = distractors(answer, kind, card, deck, random)
  if (wrong.length < 3) return null
  const reading = clean(card.reading) && clean(card.reading) !== clean(card.word) ? `（${clean(card.reading)}）` : ''
  const note = `${clean(card.word)}${reading}: ${clean(card.meaning)}${card.sinoVietnamese ? ` · ${clean(card.sinoVietnamese)}` : ''}`
  const asksWord = kind === 'WORD'
  return {
    id: `${card.number}-${kind}`,
    kind,
    prompt: {
      MEANING: 'Nghĩa của từ này là?',
      WORD: 'Từ tiếng Nhật nào có nghĩa này?',
      READING: 'Chữ Hán này đọc là?',
      HAN_VIET: 'Âm Hán Việt của chữ này là?',
    }[kind],
    question: asksWord ? clean(card.meaning) : clean(card.word),
    questionLang: asksWord ? 'vi' : 'ja',
    sentence: '',
    options: shuffle([answer, ...wrong], random),
    optionLang: kind === 'MEANING' || kind === 'HAN_VIET' ? 'vi' : 'ja',
    answer,
    note,
  }
}

function grammarQuestion(q: ArcadeGrammarQuestion, random: () => number): ArcadeQuestion | null {
  const options = [...new Set(q.options.map(clean))].filter(Boolean)
  if (!options.includes(clean(q.answer)) || options.length < 2) return null
  return {
    id: q.id,
    kind: 'GRAMMAR',
    prompt: clean(q.prompt) || 'Chọn đáp án đúng',
    question: '',
    questionLang: 'ja',
    sentence: clean(q.sentence),
    // At most four options (keys 1–4): the answer and three of the others.
    options: shuffle([clean(q.answer), ...shuffle(options.filter((o) => o !== clean(q.answer)), random).slice(0, 3)], random),
    optionLang: 'ja',
    answer: clean(q.answer),
    note: [clean(q.grammar), clean(q.explanation)].filter(Boolean).join(': '),
  }
}

/** Grammar questions the games can show: one choice among options (not the matching kind). */
export const isChoiceGrammar = (q: ArcadeGrammarQuestion) => q.kind === 'USAGE' || q.kind === 'FORM'

/** Lessons (units) that have questions for the topic. */
export function unitsFor(mode: GameMode, cards: ArcadeCard[], grammar: ArcadeGrammarQuestion[]) {
  const source = mode === 'GRAMMAR'
    ? grammar.filter(isChoiceGrammar).map((q) => q.unit)
    : cards.filter((c) => mode === 'VOCABULARY' || hasKanjiReading(c)).map((c) => c.unit)
  return [...new Set(source)].sort((a, b) => a - b)
}

export interface QuestionSource {
  readonly size: number
  next(): ArcadeQuestion
}

/**
 * An endless stream of questions of one topic (and lesson, if given): every question once in random order,
 * then again in a new order. Returns null when the topic has nothing to ask.
 */
export function questionSource(
  mode: GameMode,
  cards: ArcadeCard[],
  grammar: ArcadeGrammarQuestion[],
  unit: number | null,
  random: () => number = Math.random,
): QuestionSource | null {
  const inUnit = <T extends { unit: number }>(items: T[]) => (unit === null ? items : items.filter((i) => i.unit === unit))
  const makers: (() => ArcadeQuestion | null)[] = mode === 'GRAMMAR'
    ? inUnit(grammar.filter(isChoiceGrammar)).map((q) => () => grammarQuestion(q, random))
    : inUnit(cards).flatMap((card) => CARD_KINDS[mode].map((kind) => () => cardQuestion(card, kind, cards, random)))
  const usable = makers.filter((make) => make() !== null)
  if (usable.length === 0) return null
  let queue: (() => ArcadeQuestion | null)[] = []
  let lastId = ''
  return {
    size: usable.length,
    next() {
      for (;;) {
        if (queue.length === 0) queue = shuffle(usable, random)
        const question = queue.pop()!()
        if (question && (question.id !== lastId || usable.length === 1)) {
          lastId = question.id
          return question
        }
      }
    },
  }
}

/** Seconds to answer: grammar sentences need longer reading than a single word. */
export const answerSeconds = (mode: GameMode) => (mode === 'GRAMMAR' ? 14 : 7)
