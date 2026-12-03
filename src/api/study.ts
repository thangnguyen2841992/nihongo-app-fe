import { gatewayUrl } from '@/api/authApi'

export interface MyCourse {
  courseId: number
  courseName: string
  packageName: string
  progress: number
  startedAt: string | null
  lastBookId: number | null
  lastLessonId: number | null
  lastStudiedAt: string | null
  enrolledAt: string
  expiredAt: string
}

export interface LessonResult {
  lessonId: number
  lessonName: string
  score: number
  submittedAt: string
  totalQuestion: number
  wrongCount: number
}

export interface StudyCard {
  id: number
  sourceKey: string
  kind: 'EXAMPLE' | 'GRAMMAR' | 'VOCAB'
  courseId: number | null
  bookId: number | null
  lessonId: number | null
  grammarId: number | null
  exampleId: number | null
  front: string
  back: string | null
  note: string | null
  dueAt: string
  repetitions: number
  createdAt: string
}

export type CardInput = Pick<StudyCard, 'sourceKey' | 'kind' | 'courseId' | 'bookId' | 'lessonId' | 'grammarId' | 'exampleId' | 'front' | 'back' | 'note'>
export interface WrongAnswer { id: number; lessonId: number; exerciseId: number; chosenAnswer: string | null; correctAnswer: string; updatedAt: string }

const base = '/api/nihongo-user/study'
export const getMyCourses = async (signal?: AbortSignal) => (await gatewayUrl.get<MyCourse[]>('/api/nihongo-user/my-courses-dto', { signal })).data
export const getCards = async (lessonId: number) => (await gatewayUrl.get<StudyCard[]>(`${base}/cards`, { params: { lessonId } })).data
export const saveCard = async (input: CardInput) => (await gatewayUrl.put<StudyCard>(`${base}/cards`, input)).data
export const deleteCard = async (id: number) => gatewayUrl.delete(`${base}/cards/${id}`)

export interface StudyPage<T> { content: T[]; totalElements: number; number: number; totalPages: number }
export interface StudyGoal { dailyCards: number; dailyAttempts: number; remindersEnabled: boolean }
export interface StudyDashboard {
  dueCards: number; weakLessons: number; attempts: number; lessons: number; averageScore: number
  cardsToday: number; attemptsToday: number; practiceToday: number; goalCompleted: boolean
  streak: number; longestStreak: number; today: string; timeZone: string; goal: StudyGoal
  trend: Array<{ day: string; attempts: number; averageScore: number }>
  reminders: Array<{ key: string; message: string; courseId: number | null; expiresAt: string | null }>
}
export type ReviewRating = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY'
export interface WeakLesson { lessonId: number; score: number; submittedAt: string }
export const getDashboard = async () => (await gatewayUrl.get<StudyDashboard>(`${base}/dashboard`)).data
export const saveStudyGoal = async (goal: StudyGoal) => (await gatewayUrl.put<StudyGoal>(`${base}/goal`, goal)).data
export const getCardPage = async (page = 0, kind?: StudyCard['kind']) => (await gatewayUrl.get<StudyPage<StudyCard>>(`${base}/cards/page`, { params: { page, size: 20, kind } })).data
export const getDueBatch = async () => (await gatewayUrl.get<StudyCard[]>(`${base}/cards/due/batch`)).data
export const rateCard = async (id: number, rating: ReviewRating) => (await gatewayUrl.post<StudyCard>(`${base}/cards/${id}/rating`, { rating })).data
export const getWrongPage = async (page = 0) => (await gatewayUrl.get<StudyPage<WrongAnswer>>(`${base}/wrong-answers/page`, { params: { page, size: 20 } })).data
export const getWeakPage = async (page = 0) => (await gatewayUrl.get<StudyPage<WeakLesson>>(`${base}/weak-lessons/page`, { params: { page, size: 20 } })).data
export const practiceWrong = async (id: number, answer: string) => (await gatewayUrl.post<{ correct: boolean; correctAnswer: string }>(`${base}/wrong-answers/${id}/practice`, { answer })).data
export const masterWrong = async (id: number) => gatewayUrl.delete(`${base}/wrong-answers/${id}`)

export function latestResults(results: LessonResult[]) {
  const latest = new Map<number, LessonResult>()
  for (const result of [...results].sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))) {
    if (!latest.has(result.lessonId)) latest.set(result.lessonId, result)
  }
  return [...latest.values()]
}

/** "Mục tiêu hôm nay": lessons to finish today and the finish-by time (Vietnam time). */
export interface PlanLesson {
  lessonId: number
  courseId: number
  bookId: number | null
  name: string
  marked: boolean
  exercises: number | null
  exercisesDone: boolean
  finished: boolean
}
export interface StudyPlan {
  date: string
  deadline: string
  deadlineAt: number
  remindAt: number
  remindMinutes: number
  status: 'ACTIVE' | 'DONE' | 'MISSED'
  finished: number
  total: number
  lessons: PlanLesson[]
}
export interface StudyPlanInput { lessons: { courseId: number; lessonId: number }[]; deadline: string; remindMinutes: number }
const planUrl = '/api/nihongo-user/study/plan/today'
/** null when no plan was set today. */
export const getTodayPlan = async () => {
  const response = await gatewayUrl.get<StudyPlan | ''>(planUrl)
  return response.status === 204 || !response.data ? null : response.data
}
export const saveTodayPlan = async (input: StudyPlanInput) => (await gatewayUrl.put<StudyPlan>(planUrl, input)).data
export const deleteTodayPlan = async () => { await gatewayUrl.delete(planUrl) }
