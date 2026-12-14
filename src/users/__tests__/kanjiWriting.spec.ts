import { describe, expect, it } from 'vitest'
import { kanjiOf, matchStroke, resample, strokeUrl, type Point } from '../kanjiWriting'

const line = (from: Point, to: Point, n = 10): Point[] =>
  Array.from({ length: n }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / (n - 1), y: from.y + ((to.y - from.y) * i) / (n - 1) }))

describe('kanji handwriting', () => {
  it('finds the kanji of words once, in order', () => {
    expect(kanjiOf(['日本語', '日曜日', 'たべます', '人々'])).toEqual(['日', '本', '語', '曜', '人'])
  })

  it('names stroke files by code point', () => {
    expect(strokeUrl('漢')).toBe('/kanji-strokes/06f22.json')
  })

  it('resamples evenly along a polyline', () => {
    const points = resample([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], 5)
    expect(points).toHaveLength(5)
    expect(points[2]).toEqual({ x: 10, y: 0 })
    expect(points[4]).toEqual({ x: 10, y: 10 })
  })

  it('accepts a stroke close to the model and catches wrong direction and wrong strokes', () => {
    const model = line({ x: 20, y: 30 }, { x: 90, y: 30 })
    expect(matchStroke(line({ x: 24, y: 34 }, { x: 86, y: 27 }), model)).toBe('ok')
    expect(matchStroke(line({ x: 88, y: 31 }, { x: 22, y: 31 }), model)).toBe('reversed')
    expect(matchStroke(line({ x: 50, y: 10 }, { x: 50, y: 100 }), model)).toBe('wrong')
    expect(matchStroke([{ x: 20, y: 30 }], model)).toBe('wrong')
  })
})
