/** Types and helpers of the composition practice page (Luyện viết). */

export interface TopicView { id: string; title: string; icon: string; description: string }
export interface WritingUnit { unit: number; name: string; patterns: string[] }
export interface WritingItem { id: string; topicTitle: string; unitName: string | null; score: number; excerpt: string; createdAt: string }
export interface WritingOptions {
  level: string; topics: TopicView[]; units: WritingUnit[]; dailyLimit: number; usedToday: number
  minLength: number; maxLength: number; maxPatterns: number; recent: WritingItem[]
}
export interface Sentence { original: string; corrected: string; correct: boolean; explanation: string }
export interface Scores { grammar: number; vocabulary: number; naturalness: number; task: number }
export interface PatternUse { pattern: string; used: boolean; comment: string }
export interface WritingReview {
  sentences: Sentence[]; scores: Scores; patternUse: PatternUse[]; overall: string; strengths: string[]
  improvedVersion: string; modelAnswer: string; modelTranslation: string
  newWords: { word: string; reading: string; meaning: string }[]
}
export interface WritingSubmission {
  id: string; topic: string; topicTitle: string; unit: number | null; unitName: string | null; level: string
  patterns: string[]; text: string; score: number; review: WritingReview | null; createdAt: string
  dailyLimit: number; usedToday: number
}

export const CUSTOM_TOPIC = 'CUSTOM'

export const CRITERIA: { key: keyof Scores; label: string; hint: string }[] = [
  { key: 'grammar', label: 'Ngữ pháp', hint: 'Chia động từ, trợ từ, cấu trúc câu' },
  { key: 'vocabulary', label: 'Từ vựng', hint: 'Dùng đúng từ, kanji và vốn từ theo trình độ' },
  { key: 'naturalness', label: 'Tự nhiên', hint: 'Người Nhật đọc thấy tự nhiên' },
  { key: 'task', label: 'Đáp ứng đề', hint: 'Đúng chủ đề, dùng đúng mẫu ngữ pháp đã chọn' },
]

/** Words for a score out of 100. */
export function scoreLabel(score: number) {
  if (score >= 85) return { text: 'Rất tốt', tone: 'great' as const }
  if (score >= 70) return { text: 'Khá', tone: 'good' as const }
  if (score >= 50) return { text: 'Trung bình', tone: 'fair' as const }
  return { text: 'Cần luyện thêm', tone: 'weak' as const }
}

export type DiffPart = { kind: 'same' | 'removed' | 'added'; text: string }

/**
 * Character diff between the learner's sentence and its correction (longest common subsequence), so the page can
 * strike out what was removed and highlight what was added. Neighbouring parts of the same kind are merged.
 */
export function diffChars(before: string, after: string): DiffPart[] {
  const a = Array.from(before)
  const b = Array.from(after)
  if (a.length * b.length > 250_000) return [{ kind: 'removed', text: before }, { kind: 'added', text: after }]
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
  const parts: DiffPart[] = []
  const push = (kind: DiffPart['kind'], text: string) => {
    const last = parts[parts.length - 1]
    if (last && last.kind === kind) last.text += text
    else parts.push({ kind, text })
  }
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('same', a[i]!); i++; j++ }
    else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) push('removed', a[i++]!)
    else push('added', b[j++]!)
  }
  while (i < a.length) push('removed', a[i++]!)
  while (j < b.length) push('added', b[j++]!)
  return parts
}

/** Characters counted the way the server counts them (trimmed). */
export function textLength(text: string) {
  return text.normalize('NFC').trim().length
}
