import { describe, expect, it } from 'vitest'
import { kindLabel, MODES, rankBadge, seconds, weekLabel } from '../wordGame'

describe('wordGame', () => {
  it('formats times, weeks and ranks for the round and the leaderboard', () => {
    expect(seconds(2400)).toBe('2,4')
    expect(seconds(-5)).toBe('0,0')
    expect(weekLabel('2026-11-30', '2026-12-06')).toBe('30/11 – 06/12')
    expect([1, 2, 3, 4].map(rankBadge)).toEqual(['🥇', '🥈', '🥉', '4'])
    expect(kindLabel('HAN_VIET')).toBe('Hán Việt')
  })

  it('gives grammar more time than vocabulary and kanji, like the server', () => {
    expect(Object.fromEntries(MODES.map((mode) => [mode.value, mode.seconds]))).toEqual({ VOCABULARY: 5, KANJI: 5, GRAMMAR: 10 })
  })
})
