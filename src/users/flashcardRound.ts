/**
 * One flashcard round: every card of the lesson once; a card the learner did not remember goes back to the end of the
 * queue until it is remembered. The score counts only the first answer for each card.
 */
export interface FlashcardRound {
  queue: number[]
  /** First self-assessment of each card: true = remembered. */
  first: Record<number, boolean>
  total: number
}

export function startRound(cards: number[]): FlashcardRound {
  return { queue: [...cards], first: {}, total: cards.length }
}

export function rate(round: FlashcardRound, remembered: boolean): FlashcardRound {
  const [card, ...rest] = round.queue
  if (card === undefined) return round
  const first = card in round.first ? round.first : { ...round.first, [card]: remembered }
  return { ...round, first, queue: remembered ? rest : [...rest, card] }
}

export const finished = (round: FlashcardRound) => round.queue.length === 0

export function outcome(round: FlashcardRound) {
  const entries = Object.entries(round.first).map(([card, ok]) => [Number(card), ok] as const)
  const remembered = entries.filter(([, ok]) => ok).map(([card]) => card)
  const forgotten = entries.filter(([, ok]) => !ok).map(([card]) => card)
  return { remembered, forgotten, percent: round.total ? Math.floor((remembered.length * 100) / round.total) : 0 }
}

/** Cards rated at least once, for "Thẻ x / y". */
export const seen = (round: FlashcardRound) => Object.keys(round.first).length
