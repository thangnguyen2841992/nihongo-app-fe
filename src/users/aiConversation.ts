/** Types and small helpers of the AI conversation practice page (Luyện hội thoại với AI). */

export const MAX_TEXT = 200

export interface ScenarioView { id: string; title: string; icon: string; aiRole: string; learnerRole: string; mission: string; quest?: boolean }
export interface FocusUnit { unit: number; name: string }
export interface SessionItem {
  id: string; scenario: string; title: string; unit: number | null; unitName: string | null
  status: 'ACTIVE' | 'FINISHED'; learnerTurns: number; goalReached: boolean; updatedAt: string
}
export interface Options {
  level: string; scenarios: ScenarioView[]; units: FocusUnit[]; dailyLimit: number; usedToday: number
  maxTurns: number; recent: SessionItem[]
}
export interface Feedback { correct: boolean; corrected: string; explanation: string; natural: string }
export interface Turn { seq: number; role: 'AI' | 'LEARNER'; text: string; translation: string | null; feedback: Feedback | null }
export interface Mistake { wrong: string; right: string; note: string }
export interface NewWord { word: string; reading: string; meaning: string }
export interface Summary { goalReached: boolean; overall: string; strengths: string[]; mistakes: Mistake[]; newWords: NewWord[] }
/** The conversation with the beast of an N3 island: correct lines, and patterns of its chapter used in them. */
export interface Duel { beast: number; correct: number; needCorrect: number; used: number; needUsed: number; patterns: { pattern: string; meaning: string; used: boolean }[] }
export interface Session {
  id: string; scenario: string; title: string; icon: string; aiRole: string; learnerRole: string; mission: string
  unit: number | null; unitName: string | null; level: string; status: 'ACTIVE' | 'FINISHED'; goalReached: boolean
  learnerTurns: number; maxTurns: number; hintsLeft: number; dailyLimit: number; usedToday: number
  turns: Turn[]; summary: Summary | null
  /** A mystery quest: the AI hides an answer the learner must find out. */
  quest?: boolean
  duel?: Duel | null
}
export interface Hint { japanese: string; vietnamese: string }
export interface Hints { hints: Hint[]; hintsLeft: number }

/** Lines the learner can still send today (never negative). */
export function leftToday(state: { dailyLimit: number; usedToday: number }) {
  return Math.max(0, state.dailyLimit - state.usedToday)
}

/** Why the learner cannot send a line now, or '' when they can. */
export function sendBlocker(session: Session) {
  if (session.status !== 'ACTIVE') return 'Buổi hội thoại đã kết thúc.'
  if (session.learnerTurns >= session.maxTurns) return `Đã đủ ${session.maxTurns} câu — bấm "Kết thúc & tổng kết" để xem nhận xét.`
  if (leftToday(session) === 0) return 'Bạn đã dùng hết lượt hội thoại hôm nay. Hãy quay lại vào ngày mai nhé.'
  return ''
}

/** Short status of a past conversation for the history list. */
export function statusLabel(item: Pick<SessionItem, 'status' | 'learnerTurns' | 'goalReached'>) {
  if (item.status === 'ACTIVE') return item.learnerTurns ? `Đang dở · ${item.learnerTurns} câu` : 'Mới bắt đầu'
  return item.goalReached ? `Đạt nhiệm vụ · ${item.learnerTurns} câu` : `Đã kết thúc · ${item.learnerTurns} câu`
}

/** FNV-1a hash as 8 hex digits. */
function hash(text: string) {
  let value = 0x811c9dc5
  for (const char of text) {
    value ^= char.codePointAt(0) ?? 0
    value = Math.imul(value, 0x01000193) >>> 0
  }
  return value.toString(16).padStart(8, '0')
}

/** Notebook source key of a word: the same word saved twice updates one card instead of adding another. */
export function notebookKey(word: string) {
  return `vocab:ai-${hash(word.normalize('NFC').trim())}`
}

/** The notebook card (study card) of a new word from a conversation review. */
export function notebookCard(word: NewWord, courseId: number | null) {
  const reading = word.reading.trim()
  const front = word.word.trim()
  return {
    sourceKey: notebookKey(front),
    kind: 'VOCAB' as const,
    courseId, bookId: null, lessonId: null, grammarId: null, exampleId: null,
    front,
    back: reading && reading !== front ? `${reading} — ${word.meaning.trim()}` : word.meaning.trim(),
    note: 'Từ mới từ luyện hội thoại AI',
  }
}

/** XP of a mystery quest solved (as rewarded by the server). */
export const QUEST_XP = 40

/** Stars for a solved mystery quest: fewer lines are better (3 stars within 4 lines, 2 within 8). */
export function questStars(learnerTurns: number) {
  if (learnerTurns <= 4) return 3
  if (learnerTurns <= 8) return 2
  return 1
}
