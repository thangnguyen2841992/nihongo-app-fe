import { describe, expect, it } from 'vitest'
import { finished, outcome, rate, seen, startRound } from '../flashcardRound'

describe('flashcardRound', () => {
  it('repeats forgotten cards at the end and scores only the first answer', () => {
    let round = startRound([1, 2, 3])
    round = rate(round, false) // 1 forgotten → back at the end
    expect(round.queue).toEqual([2, 3, 1])
    round = rate(round, true)
    round = rate(round, false) // 3 forgotten
    round = rate(round, true)  // 1 remembered the second time: still counts as forgotten
    expect(round.queue).toEqual([3])
    expect(seen(round)).toBe(3)
    round = rate(round, true)
    expect(finished(round)).toBe(true)
    expect(outcome(round)).toEqual({ remembered: [2], forgotten: [1, 3], percent: 33 })
  })

  it('does nothing once the round is over', () => {
    const round = rate(startRound([5]), true)
    expect(rate(round, false)).toBe(round)
  })
})
