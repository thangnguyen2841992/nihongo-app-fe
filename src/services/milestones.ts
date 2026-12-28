import { ref } from 'vue'
import type { StudyPlan } from '@/api/study'
import { readFeature } from '@/services/additionalFeatures'
import { refreshPlan } from '@/services/studyPlan'

/**
 * Celebrations of a finished lesson and of today's goal. Something is celebrated once, and only when this browser saw
 * it unfinished before: lessons finished long ago stay quiet when they are opened again.
 */
export interface Milestone { id: number; kind: 'lesson' | 'goal'; title: string; text: string }
/** Waiting to be shown, first one first (see MilestoneCelebration). */
export const milestones = ref<Milestone[]>([])

export interface LessonRef { lessonId: number; courseId: number; unit?: number | null; name?: string }
type Pending = Record<string, LessonRef | { finished: number }>
export interface LessonState { completed: boolean; unit?: number | null }
export interface ExerciseState { exercises: number | null; answered: number; done: boolean }

const MAX_PENDING = 300
let owner = ''
let nextId = 1

export function setMilestoneOwner(email: string) {
  if (email === owner) return
  owner = email
  milestones.value = []
}
const storage = () => `milestones:${owner}`
function read(): Pending {
  try { return JSON.parse(localStorage.getItem(storage()) ?? '{}') as Pending } catch { return {} }
}
function write(pending: Pending) {
  try { localStorage.setItem(storage(), JSON.stringify(Object.fromEntries(Object.entries(pending).slice(-MAX_PENDING)))) } catch { /* private mode: nothing to celebrate */ }
}
function celebrate(kind: Milestone['kind'], title: string, text: string) {
  milestones.value = [...milestones.value, { id: nextId++, kind, title, text }]
}
export function closeMilestone() {
  milestones.value = milestones.value.slice(1)
}

/** Ticked by its quizzes and practices, and its exercises are done: the same rule as the course progress. */
export function lessonFinished(state: LessonState, exercises: ExerciseState | null) {
  return state.completed && !(exercises && !exercises.done && (exercises.exercises ?? 1) > 0)
}

export function noteLesson(lesson: LessonRef, finished: boolean) {
  if (!owner) return
  const pending = read()
  const key = `lesson:${lesson.lessonId}`
  const known = pending[key] as LessonRef | undefined
  if (!finished) {
    pending[key] = { lessonId: lesson.lessonId, courseId: lesson.courseId, unit: lesson.unit ?? known?.unit ?? null, name: lesson.name ?? known?.name }
    write(pending)
  } else if (known) {
    delete pending[key]
    write(pending)
    celebrate('lesson', 'Hoàn thành bài học', lesson.name ?? known.name ?? 'Bạn đã làm đủ mọi phần của bài này.')
  }
}

/** A goal of one day; `finished` counts what is done, so removing the lessons left over is no reason to celebrate. */
function noteGoal(key: string, done: boolean, finished: number, text: string) {
  if (!owner) return
  const pending = read()
  const before = pending[key] as { finished: number } | undefined
  if (!done) {
    // Goals of earlier days can no longer be reached.
    const kind = key.slice(0, key.indexOf(':') + 1)
    for (const old of Object.keys(pending)) if (old.startsWith(kind) && old !== key) delete pending[old]
    pending[key] = { finished }
    write(pending)
  } else if (before) {
    delete pending[key]
    write(pending)
    if (finished > before.finished) celebrate('goal', 'Hoàn thành mục tiêu', text)
  }
}

export function notePlan(plan: StudyPlan | null) {
  if (!plan) return
  for (const { lessonId, courseId, name, finished } of plan.lessons) noteLesson({ lessonId, courseId, name }, finished)
  if (plan.status !== 'MISSED') noteGoal(`plan:${plan.date}`, plan.status === 'DONE', plan.finished, `Bạn đã học xong ${plan.finished}/${plan.total} bài của hôm nay.`)
}

/** The daily number of cards and exercises on the study dashboard. */
export function noteDailyGoal(day: string, done: boolean, count: number) {
  noteGoal(`daily:${day}`, done, count, 'Bạn đã ôn đủ thẻ và làm đủ bài của hôm nay.')
}

/** Reads a lesson again. A state that cannot be read is neither finished nor unfinished. */
export async function checkLesson(lesson: LessonRef) {
  if (!owner) return
  const requestOwner = owner
  const params = { courseId: lesson.courseId }
  const base = `/api/nihongo-user/study/lessons/${lesson.lessonId}`
  try {
    const [state, exercises] = await Promise.all([
      readFeature<LessonState>(`${base}/completion`, params), readFeature<ExerciseState>(`${base}/exercise-progress`, params),
    ])
    if (requestOwner === owner) noteLesson({ ...lesson, unit: state.unit ?? lesson.unit }, lessonFinished(state, exercises))
  } catch { /* the lesson page will notice it */ }
}

/** After a quiz, conversation or composition about a lesson unit: is one of the course's unfinished lessons done now? */
export async function checkUnit(courseId: number, unit: number | null) {
  if (!owner || unit === null) return
  const lessons = Object.entries(read()).filter(([key]) => key.startsWith('lesson:')).map(([, value]) => value as LessonRef)
    .filter(lesson => lesson.courseId === courseId && (lesson.unit ?? unit) === unit)
  await Promise.all(lessons.map(checkLesson))
  await refreshPlan(true)
}
/** After the exercises of a lesson were handed in. */
export async function checkExercises(lesson: LessonRef) {
  await checkLesson(lesson)
  await refreshPlan(true)
}
