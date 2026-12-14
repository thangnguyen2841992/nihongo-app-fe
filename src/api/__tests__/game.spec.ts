import { describe, expect, it } from 'vitest'
import { countdownMs, kanaDiff, levelPercent, litCharacters, normalizeCode, outcomeMessage, routePath, shadowVerdict, streakLabel } from '../game'

describe('game helpers', () => {
  it('shows level progress within bounds', () => {
    expect(levelPercent({ levelXp: 0, nextLevelXp: 75 })).toBe(0)
    expect(levelPercent({ levelXp: 30, nextLevelXp: 75 })).toBe(40)
    expect(levelPercent({ levelXp: 90, nextLevelXp: 75 })).toBe(100)
    expect(levelPercent({ levelXp: 5, nextLevelXp: 0 })).toBe(100)
  })

  it('labels streaks', () => {
    expect(streakLabel(0)).toBe('Chưa có chuỗi')
    expect(streakLabel(12)).toBe('12 ngày')
  })

  it('cleans join codes', () => {
    expect(normalizeCode(' k7p-2qx ')).toBe('K7P2QX')
    expect(normalizeCode('abcdefghijk')).toHaveLength(8)
  })

  it('counts down by the server clock', () => {
    const duel = { startsAt: 10_000, serverNow: 8_000 }
    expect(countdownMs(duel, 1_000, 1_000)).toBe(2_000)
    expect(countdownMs(duel, 1_000, 2_500)).toBe(500)
    expect(countdownMs(duel, 1_000, 9_000)).toBe(0)
    expect(countdownMs({ startsAt: null, serverNow: 0 }, 0, 0)).toBe(0)
  })

  it('lights karaoke characters in step with the audio, skipping punctuation', () => {
    const text = 'あめ、です。'
    expect(litCharacters(text, 0, 1000)).toBe(0)
    expect(litCharacters(text, 500, 1000)).toBe(3) // 2 of 4 spoken chars: あ, め, then the comma is skipped
    expect(litCharacters(text, 1000, 1000)).toBe(text.length)
    expect(litCharacters(text, 300, 0)).toBe(text.length)
  })

  it('marks the kana the learner missed', () => {
    expect(kanaDiff('あめがふる', 'あめふる')).toEqual([
      { text: 'あめ', ok: true }, { text: 'が', ok: false }, { text: 'ふる', ok: true },
    ])
    expect(kanaDiff('あめ', '')).toEqual([{ text: 'あめ', ok: false }])
  })

  it('draws a smooth route through the cities', () => {
    expect(routePath([])).toBe('')
    expect(routePath([{ x: 1, y: 2 }])).toBe('M 1 2')
    const path = routePath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 10 }])
    expect(path.startsWith('M 0 0 C')).toBe(true)
    expect(path.endsWith('20 10')).toBe(true)
    expect(path.match(/C/g)).toHaveLength(2)
  })

  it('explains league results and shadowing scores', () => {
    expect(outcomeMessage({ previousOutcome: 'PROMOTED', tierName: 'Bạc' })).toContain('thăng lên hạng Bạc')
    expect(outcomeMessage({ previousOutcome: 'NEW', tierName: 'Đồng' })).toContain('Chào mừng')
    expect(shadowVerdict(95)).toContain('Tuyệt vời')
    expect(shadowVerdict(10)).toContain('Chưa nhận ra')
  })
})

describe('new game helpers', () => {
  it('formats event dates and countdowns', async () => {
    const { dateRange, daysUntil, frameClass, lastActiveLabel } = await import('../game')
    expect(dateRange('2027-03-25', '2027-04-10')).toBe('25/03 – 10/04')
    expect(daysUntil('2026-12-11', '2026-12-29')).toBe(18)
    expect(daysUntil('2026-12-30', '2026-12-29')).toBe(0)
    expect(frameClass('FRAME_SAKURA')).toBe('frame-sakura')
    expect(frameClass(null)).toBe('')
    expect(frameClass('bad class')).toBe('')
    expect(lastActiveLabel('2026-12-11', '2026-12-11')).toBe('Hôm nay')
    expect(lastActiveLabel('2026-12-11', '2026-12-10')).toBe('Hôm qua')
    expect(lastActiveLabel('2026-12-11', '2026-12-08')).toBe('3 ngày trước')
    expect(lastActiveLabel('2026-12-11', null)).toBe('Chưa học')
  })
})
