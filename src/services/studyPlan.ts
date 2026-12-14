import { ref } from 'vue'
import { getTodayPlan, type PlanLesson, type StudyPlan } from '@/api/study'

/** Today's goal lessons, shared by the sidebar panel, the dashboard and the reminder ticker. */
export const todayPlan = ref<StudyPlan | null>(null)
export const planLoaded = ref(false)
/** The ticker is hidden until this time (ms) after the learner closes it. */
export const snoozedUntil = ref(readSnooze())
export const SNOOZE_MS = 10 * 60 * 1000
const POLL_MS = 60 * 1000

let owner = ''
let timer: ReturnType<typeof setInterval> | undefined
let lastFetch = 0
let inflight: Promise<void> | null = null

function readSnooze() {
  try { return Number(sessionStorage.getItem('study-plan-snooze')) || 0 } catch { return 0 }
}
export function snooze(now = Date.now()) {
  snoozedUntil.value = now + SNOOZE_MS
  try { sessionStorage.setItem('study-plan-snooze', String(snoozedUntil.value)) } catch { /* per-tab only */ }
}

export function setPlan(plan: StudyPlan | null) {
  todayPlan.value = plan
  planLoaded.value = true
}

/** Reloads the plan (lesson states change as the learner studies). Calls closer than 5 s apart are merged. */
export function refreshPlan(force = false): Promise<void> {
  if (!owner) return Promise.resolve()
  if (inflight) return inflight
  if (!force && Date.now() - lastFetch < 5000) return Promise.resolve()
  const requestOwner = owner
  lastFetch = Date.now()
  inflight = getTodayPlan()
    .then((plan) => { if (requestOwner === owner) setPlan(plan) })
    .catch(() => { /* keep the last known plan; the next poll retries */ })
    .finally(() => { inflight = null })
  return inflight
}

const onFocus = () => void refreshPlan()

/** Starts loading the plan for a signed-in learner (owner = who is signed in) and keeps it fresh. */
export function startPlanPolling(ownerKey: string) {
  if (ownerKey === owner) return
  stopPlanPolling()
  owner = ownerKey
  void refreshPlan(true)
  // A hidden tab skips the poll; focusing the tab again reloads the plan.
  timer = setInterval(() => { if (!document.hidden) void refreshPlan() }, POLL_MS)
  window.addEventListener('focus', onFocus)
}
export function stopPlanPolling() {
  clearInterval(timer)
  timer = undefined
  window.removeEventListener('focus', onFocus)
  owner = ''
  todayPlan.value = null
  planLoaded.value = false
}

/** "42 phút", "1 giờ 5 phút". */
export function timeLeft(plan: StudyPlan, now: number) {
  const minutes = Math.max(0, Math.ceil((plan.deadlineAt - now) / 60000))
  if (minutes < 60) return `${minutes} phút`
  const hours = Math.floor(minutes / 60), rest = minutes % 60
  return rest ? `${hours} giờ ${rest} phút` : `${hours} giờ`
}

/** What is still missing for a lesson, or '' when it is finished. */
export function missing(lesson: PlanLesson) {
  if (lesson.finished) return ''
  if (!lesson.marked && !lesson.exercisesDone) return 'chưa học'
  if (!lesson.marked) return 'chưa làm đủ kiểm tra từ vựng/ngữ pháp'
  return 'chưa làm hết bài tập'
}

/** The ticker runs from the reminder time until the deadline, while lessons are left and it is not snoozed. */
export function reminderVisible(plan: StudyPlan | null, now: number, snoozed = 0) {
  return !!plan && plan.status === 'ACTIVE' && plan.finished < plan.total
    && now >= plan.remindAt && now < plan.deadlineAt && now >= snoozed
}

export function tickerText(plan: StudyPlan, now: number) {
  const left = plan.lessons.filter((lesson) => !lesson.finished).map((lesson) => `${lesson.name} (${missing(lesson)})`)
  return `⏰ Còn ${timeLeft(plan, now)} đến ${plan.deadline} để hoàn thành mục tiêu hôm nay — còn lại: ${left.join(', ')}`
}

export function firstUnfinished(plan: StudyPlan | null) {
  return plan?.lessons.find((lesson) => !lesson.finished) ?? null
}

/** Where to study a lesson: its book page, opened at the lesson. */
export function lessonLink(lesson: PlanLesson) {
  return lesson.bookId
    ? { name: 'CourseBookDetail', params: { bookId: lesson.bookId }, query: { courseId: String(lesson.courseId), lessonId: String(lesson.lessonId) } }
    : { name: 'CourseBooks', params: { courseId: lesson.courseId } }
}
