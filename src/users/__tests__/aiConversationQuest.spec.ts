import { describe, expect, it } from 'vitest'
import { questStars } from '../aiConversation'

describe('mystery quest stars', () => {
  it('rewards solving with fewer lines', () => {
    expect(questStars(3)).toBe(3)
    expect(questStars(4)).toBe(3)
    expect(questStars(8)).toBe(2)
    expect(questStars(12)).toBe(1)
  })
})
