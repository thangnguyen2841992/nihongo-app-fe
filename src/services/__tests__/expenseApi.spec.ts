import { describe, expect, it, vi } from 'vitest'
import { currentMonth, isMonth, monthLabel, parseMoney, shiftMonth, todayIso } from '../expenseApi'

vi.mock('@/api/authApi', () => ({ gatewayUrl: {} }))

describe('expense helpers', () => {
  it('reads amounts the way people type them', () => {
    expect(parseMoney('45000')).toBe(45000)
    expect(parseMoney('45.000')).toBe(45000)
    expect(parseMoney('1,500,000 ₫')).toBe(1500000)
    expect(parseMoney('120000đ')).toBe(120000)
    expect(parseMoney('0')).toBeNull()
    expect(parseMoney('-5')).toBeNull()
    expect(parseMoney('abc')).toBeNull()
    expect(parseMoney('')).toBeNull()
  })
  it('moves between months across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(currentMonth(new Date(2026, 10, 5))).toBe('2026-11')
    expect(todayIso(new Date(2026, 10, 5))).toBe('2026-11-05')
    expect(monthLabel('2026-11')).toBe('11/2026')
  })
  it('only trusts well-formed months from the URL', () => {
    expect(isMonth('2026-11')).toBe(true)
    expect(isMonth('2026-13')).toBe(false)
    expect(isMonth(['2026-11'])).toBe(false)
    expect(isMonth(undefined)).toBe(false)
  })
})
