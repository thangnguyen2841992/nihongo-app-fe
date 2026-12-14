/**
 * Kanji handwriting: stroke data (KanjiVG, built by scripts/build-kanji-strokes.mjs into public/kanji-strokes) and a
 * small stroke matcher. Coordinates are in KanjiVG's 109 × 109 box.
 */
export interface Point { x: number; y: number }
export interface KanjiStrokes { c: string; s: string[] }

export const BOX = 109
/** Average distance (in the 109 box) a drawn stroke may stray from the model stroke. */
export const TOLERANCE = 15
/** How far the start and the end of a drawn stroke may be from the model's. */
export const END_TOLERANCE = 26
const SAMPLES = 16

export function strokeUrl(character: string) {
  return `/kanji-strokes/${character.codePointAt(0)!.toString(16).padStart(5, '0')}.json`
}

export async function loadStrokes(character: string): Promise<KanjiStrokes | null> {
  try {
    const response = await fetch(strokeUrl(character))
    if (!response.ok) return null
    return (await response.json()) as KanjiStrokes
  } catch {
    return null
  }
}

/** The distinct kanji of some words, in order of first appearance. */
export function kanjiOf(words: string[]) {
  const seen = new Set<string>()
  for (const word of words) for (const ch of word) if (/\p{Script=Han}/u.test(ch) && ch !== '々') seen.add(ch)
  return [...seen]
}

function length(points: Point[]) {
  let total = 0
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y)
  return total
}

/** {@code n} points evenly spaced along a polyline. */
export function resample(points: Point[], n = SAMPLES): Point[] {
  if (points.length === 0) return []
  if (points.length === 1) return Array.from({ length: n }, () => ({ ...points[0]! }))
  const total = length(points)
  if (total === 0) return Array.from({ length: n }, () => ({ ...points[0]! }))
  const step = total / (n - 1)
  const out: Point[] = [{ ...points[0]! }]
  let carried = 0
  for (let i = 1; i < points.length && out.length < n; i++) {
    let a = points[i - 1]!
    const b = points[i]!
    let segment = Math.hypot(b.x - a.x, b.y - a.y)
    while (carried + segment >= step && out.length < n) {
      const t = (step - carried) / segment
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      out.push(p)
      a = p
      segment = Math.hypot(b.x - a.x, b.y - a.y)
      carried = 0
    }
    carried += segment
  }
  while (out.length < n) out.push({ ...points[points.length - 1]! })
  return out
}

function averageDistance(a: Point[], b: Point[]) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.hypot(a[i]!.x - b[i]!.x, a[i]!.y - b[i]!.y)
  return sum / a.length
}

export type StrokeVerdict = 'ok' | 'reversed' | 'wrong'

/**
 * Whether a drawn stroke matches the model stroke: close to it on average, starting near its start and ending near
 * its end. A stroke drawn the right shape but backwards is 'reversed' (a stroke-direction mistake).
 */
export function matchStroke(drawn: Point[], model: Point[]): StrokeVerdict {
  if (drawn.length < 2 || model.length < 2) return 'wrong'
  const a = resample(drawn), b = resample(model)
  const close = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) <= END_TOLERANCE
  if (averageDistance(a, b) <= TOLERANCE && close(a[0]!, b[0]!) && close(a[a.length - 1]!, b[b.length - 1]!)) return 'ok'
  const reversed = [...a].reverse()
  if (averageDistance(reversed, b) <= TOLERANCE) return 'reversed'
  return 'wrong'
}

/** Points along an SVG path, using the browser's geometry (needs a DOM with SVG support). */
export function pathPoints(d: string, n = 32): Point[] {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  svg.appendChild(path)
  svg.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden')
  document.body.appendChild(svg)
  try {
    const total = path.getTotalLength()
    return Array.from({ length: n }, (_, i) => {
      const p = path.getPointAtLength((total * i) / (n - 1))
      return { x: p.x, y: p.y }
    })
  } finally {
    svg.remove()
  }
}
