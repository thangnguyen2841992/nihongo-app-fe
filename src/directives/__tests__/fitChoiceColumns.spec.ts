import { describe, expect, it } from 'vitest'
import { columnCandidates, fit } from '../fitChoiceColumns'

/** A grid whose items need `need` px each and get (gridWidth / columns) px. */
function grid(need: number[], gridWidth: number) {
  const el = document.createElement('div')
  for (const width of need) {
    const item = document.createElement('div')
    Object.defineProperty(item, 'scrollWidth', { get: () => width })
    Object.defineProperty(item, 'clientWidth', { get: () => gridWidth / Number(el.style.getPropertyValue('--fit-columns') || 1) })
    el.appendChild(item)
  }
  return el
}

describe('fitChoiceColumns', () => {
  it('tries the most columns first, then 2, then 1', () => {
    expect(columnCandidates(4)).toEqual([4, 2, 1])
    expect(columnCandidates(3)).toEqual([3, 2, 1])
    expect(columnCandidates(2)).toEqual([2, 1])
  })

  it('keeps short answers 4 per row, long ones 2 per row, longer 1 per row, and wraps only as a last resort', () => {
    const cases: [number[], number, string, string][] = [
      [[100, 120, 90, 80], 800, '4', 'line'],
      [[100, 350, 90, 80], 800, '2', 'line'],
      [[100, 500, 90, 80], 800, '1', 'line'],
      [[100, 900, 90, 80], 800, '1', 'wrap'],
    ]
    for (const [need, width, columns, mode] of cases) {
      const el = grid(need, width) as HTMLElement & { __fitMax?: number }
      el.__fitMax = 4
      fit(el)
      expect(el.style.getPropertyValue('--fit-columns')).toBe(columns)
      expect(el.dataset.fit).toBe(mode)
    }
  })
})
