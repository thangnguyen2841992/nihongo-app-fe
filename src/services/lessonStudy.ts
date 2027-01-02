import { computed, ref, watch } from 'vue'
import { useRoute, type RouteLocationNormalizedLoaded } from 'vue-router'
import { readFeature } from '@/services/additionalFeatures'
import { useLatestRequest } from '@/services/latestRequest'

/**
 * What a lesson needs to be finished, and the way between the lesson and the pages where that is done. Those pages are
 * opened with ?lesson=…&book=… : they start on that lesson, show what is done, and lead back to it.
 */
export type StepId = 'vocabulary' | 'grammar' | 'conversation' | 'writing' | 'exercises'
export interface ExerciseProgress { exercises: number | null; answered: number; done: boolean }
export interface LessonStudyState {
  completed: boolean
  automatic?: boolean
  unit?: number | null
  vocabularyRequired?: boolean
  vocabularyDone?: boolean
  grammarRequired?: boolean
  grammarDone?: boolean
  conversationRequired?: boolean
  conversationDone?: boolean
  writingRequired?: boolean
  writingDone?: boolean
}
export interface LessonStep { id: StepId; label: string; short: string; done: boolean; /** What makes it count. */ need: string }
export interface LessonPlace { courseId: number; lessonId: number; bookId: number }

const PAGES = { vocabulary: 'vocabulary-quiz', grammar: 'grammar-quiz', conversation: 'ai-conversation', writing: 'writing' } as const

/** The steps a lesson asks for, in the order they are best done. */
export function lessonSteps(state: LessonStudyState, exercises: ExerciseProgress | null): LessonStep[] {
  const about = state.unit ? ` bài ${state.unit}` : ''
  const steps: LessonStep[] = []
  if (state.vocabularyRequired) steps.push({ id: 'vocabulary', label: `Kiểm tra từ vựng${about}`, short: 'Từ vựng', done: !!state.vocabularyDone, need: 'Cần trả lời hết các câu và đạt từ 50%.' })
  if (state.grammarRequired) steps.push({ id: 'grammar', label: `Kiểm tra ngữ pháp${about}`, short: 'Ngữ pháp', done: !!state.grammarDone, need: 'Cần trả lời hết các câu và đạt từ 50%.' })
  if (state.conversationRequired) steps.push({ id: 'conversation', label: `Hội thoại AI về${about || ' bài này'}`, short: 'Hội thoại AI', done: !!state.conversationDone, need: 'Cần nói từ 4 câu trong một buổi.' })
  if (state.writingRequired) steps.push({ id: 'writing', label: `Luyện viết dùng ngữ pháp${about}`, short: 'Luyện viết', done: !!state.writingDone, need: 'Bài viết cần đạt từ 50 điểm.' })
  if (exercises && (exercises.exercises ?? 1) > 0) steps.push({ id: 'exercises', label: 'Bài tập của bài', short: 'Bài tập', done: exercises.done, need: 'Cần trả lời hết các câu trong một lần nộp.' })
  return steps
}

export function stepRoute(step: StepId, place: { courseId?: number; lessonId: number; bookId?: number }, unit?: number | null) {
  const { courseId, lessonId, bookId } = place
  if (step === 'exercises') return {
    name: 'course-lesson-exercises',
    params: { lessonId },
    query: courseId ? { courseId: String(courseId), ...(bookId ? { bookId: String(bookId) } : {}) } : {},
  }
  return {
    path: `/course/${courseId}/${PAGES[step]}`,
    query: { ...(unit ? { unit: String(unit) } : {}), lesson: String(lessonId), ...(bookId ? { book: String(bookId) } : {}) },
  }
}

/** The lesson a page is about: the lesson itself, its exercises, or a practice opened from it. */
export function lessonOfRoute(route: Pick<RouteLocationNormalizedLoaded, 'params' | 'query'>): LessonPlace | null {
  const { params, query } = route
  const [courseId, lessonId, bookId] = (params.bookId ? [query.courseId, query.lessonId, params.bookId]
    : params.lessonId ? [query.courseId, params.lessonId, query.bookId]
      : [params.courseId, query.lesson, query.book]).map(Number) as [number, number, number]
  return [courseId, lessonId, bookId].every(id => Number.isInteger(id) && id > 0) ? { courseId, lessonId, bookId } : null
}

/** For the page of one step. Without a lesson in the address (opened from the menu) `lesson` is null. */
export function useLessonStudy(current: StepId) {
  const route = useRoute()
  const lesson = computed(() => lessonOfRoute(route))
  const state = ref<LessonStudyState | null>(null)
  const exercises = ref<ExerciseProgress | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  const request = useLatestRequest()

  async function refresh() {
    const place = lesson.value
    if (!place) return
    const pending = request.begin()
    loading.value = true
    failed.value = false
    const base = `/api/nihongo-user/study/lessons/${place.lessonId}`
    const params = { courseId: place.courseId }
    try {
      const [next, progress] = await Promise.all([
        readFeature<LessonStudyState>(`${base}/completion`, params, pending.signal),
        readFeature<ExerciseProgress>(`${base}/exercise-progress`, params, pending.signal).catch(() => null),
      ])
      if (!pending.isCurrent()) return
      state.value = next
      exercises.value = progress
    } catch {
      if (pending.isCurrent()) failed.value = true
    } finally {
      if (pending.isCurrent()) loading.value = false
    }
  }
  let first = refresh()
  watch(() => `${lesson.value?.courseId}:${lesson.value?.lessonId}`, () => {
    state.value = null
    exercises.value = null
    first = refresh()
  })

  const steps = computed(() => (state.value ? lessonSteps(state.value, exercises.value) : []))
  const step = computed(() => steps.value.find(item => item.id === current) ?? null)
  const next = computed(() => steps.value.find(item => !item.done && item.id !== current) ?? null)
  const unit = computed(() => state.value?.unit ?? null)
  const back = computed(() => lesson.value && {
    name: 'CourseBookDetail',
    params: { bookId: String(lesson.value.bookId) },
    query: { courseId: String(lesson.value.courseId), lessonId: String(lesson.value.lessonId) },
  })
  const linkTo = (id: StepId) => stepRoute(id, lesson.value!, unit.value)

  /** The lesson number to open this page on, or null to let the learner choose (the lesson has no such step). */
  async function askedUnit(): Promise<number | null> {
    await first
    if (lesson.value && state.value) return step.value ? unit.value : null
    return Number(route.query.unit) || null
  }
  return { current, lesson, unit, steps, step, next, back, loading, failed, refresh, linkTo, askedUnit }
}
export type LessonStudy = ReturnType<typeof useLessonStudy>
