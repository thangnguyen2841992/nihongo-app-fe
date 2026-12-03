/**
 * Timed word game ("Phản xạ nhanh"). The server (WordGameService in nihongo-user) builds each round, sends one
 * question at a time without its answer, times and grades each answer: the browser only shows the round.
 */
export type GameMode = 'VOCABULARY' | 'KANJI' | 'GRAMMAR'
export type GameKind = 'MEANING' | 'WORD' | 'READING' | 'HAN_VIET' | 'GRAMMAR'

export const MODES: { value: GameMode; label: string; icon: string; detail: string; seconds: number }[] = [
  { value: 'VOCABULARY', label: 'Từ vựng', icon: 'bi-translate', detail: 'Nhật → nghĩa và nghĩa → từ Nhật', seconds: 5 },
  { value: 'KANJI', label: 'Kanji', icon: 'bi-pencil', detail: 'Cách đọc và âm Hán Việt của chữ Hán', seconds: 5 },
  { value: 'GRAMMAR', label: 'Ngữ pháp', icon: 'bi-diagram-3', detail: 'Chọn cách dùng, dạng đúng của mẫu câu', seconds: 10 },
]
export const QUESTIONS_PER_GAME = 20
export const COMBO_START = 3

export interface Round { sessionId: string; mode: GameMode; total: number; timeLimitMs: number }
export interface QuestionView {
  index: number
  total: number
  prompt: string
  question: string
  promptLang: 'ja' | 'vi'
  optionLang: 'ja' | 'vi'
  options: string[]
  timeLimitMs: number
  /** Time left on the server's clock when the question was sent (less than the limit after a reload). */
  remainingMs: number
}
export interface Graded {
  ref: string
  kind: GameKind
  prompt: string
  choice: string
  expected: string
  note: string
  correct: boolean
  timedOut: boolean
  ms: number
  points: number
}
export interface GameResult {
  attemptId: number
  mode: GameMode
  total: number
  correct: number
  score: number
  maxCombo: number
  averageMs: number
  bestScore: number
  newBest: boolean
  weeklyRank: number | null
  answers: Graded[]
}
export interface AnswerResult {
  index: number
  correct: boolean
  timedOut: boolean
  expected: string
  note: string
  points: number
  ms: number
  score: number
  streak: number
  finished: boolean
  result: GameResult | null
}
export interface LeaderboardEntry { rank: number; displayName: string; score: number; rounds: number; me: boolean }
export interface Leaderboard { mode: GameMode; weekStart: string; weekEnd: string; entries: LeaderboardEntry[]; me: LeaderboardEntry | null }

/** "2,4" (seconds, Vietnamese decimal comma). */
export function seconds(ms: number) {
  return (Math.max(0, ms) / 1000).toFixed(1).replace('.', ',')
}

/** "30/11 – 06/12" from ISO dates. */
export function weekLabel(start: string, end: string) {
  const short = (iso: string) => {
    const [, month, day] = iso.split('-')
    return `${day}/${month}`
  }
  return `${short(start)} – ${short(end)}`
}

/** Medal for the top three, otherwise the rank number. */
export function rankBadge(rank: number) {
  return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank)
}

export const kindLabel = (kind: GameKind) =>
  ({ MEANING: 'Nghĩa', WORD: 'Từ Nhật', READING: 'Cách đọc', HAN_VIET: 'Hán Việt', GRAMMAR: 'Ngữ pháp' })[kind]
