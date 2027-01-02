<script setup lang="ts">
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from "vue"
import {useRoute, useRouter} from "vue-router"
import {gatewayUrl} from "@/api/authApi.ts";
import { apiErrorResponse } from '@/services/apiError'
import { findSeaCourse, seaCourseRoute } from '@/services/seaCourse'

import BookExerciseHeading from '@/components/BookExerciseHeading.vue'
import ContentReport from '@/components/operations/ContentReport.vue'
import BookAiSolution from '@/components/BookAiSolution.vue'
import type { AiAnswer } from '@/services/bookAiAnswers'
import BookListeningPreview from '@/components/BookListeningPreview.vue'
import { importedAudioUrl } from '@/services/bookImport'
import BookAudioPlayer from '@/components/BookAudioPlayer.vue'
import { vFitChoiceColumns } from '@/directives/fitChoiceColumns'
import { correctReadings, vJapaneseReadings } from '@/services/japaneseReadings'
import { BOOK_READINGS, kanjiWriter } from '@/services/kanjiWriting'
import JapaneseText from '@/components/common/JapaneseText.vue'
import JapaneseReadingToggle from '@/components/common/JapaneseReadingToggle.vue'
import { checkExercises, checkLesson } from '@/services/milestones'
import { clearExerciseDraft, readExerciseDraft, saveExerciseDraft } from '@/services/exerciseDraft'
import { useLessonStudy } from '@/services/lessonStudy'
import LessonStudyBar from './LessonStudyBar.vue'
import LessonNextStep from './LessonNextStep.vue'
import { exerciseBookLayout, exerciseGroups, bookChoiceColumns, bookAudioTrack, bookListeningItem, bookAnswersPending, tryN3Listening, audioBlocks, partNames } from '@/services/exerciseBookLayout'

const route = useRoute()
const router = useRouter()
const started = ref(false)
const submitted = ref(false)
const submitting = ref(false)
const submitFailed = ref(false)
let pendingSubmission: { submissionId: string; lessonId: number; answers: Record<number, string> } | null = null
const createSubmissionId = () => {
  // getRandomValues also works when studying over a local HTTP network on a phone.
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
const remainSeconds = ref(0)
let timer: number | null = null
// The countdown is computed from an absolute deadline: browsers slow down timers in background tabs, so counting
// ticks would give a learner who switched tabs extra time.
let deadline: number | null = null
const timed = ref(true)
const confirmingSubmit = ref(false)
const draftNotice = ref('')
const answeredCount = computed(() => exercises.value.filter(e => selectedAnswers.value[e.exerciseKeywordId]).length)
const unansweredNow = computed(() => exercises.value.length - answeredCount.value)
// An attempt in progress survives a reload and closing the page: see exerciseDraft.
const saveDraft = () => {
  if (!started.value || submitted.value) return
  saveExerciseDraft(lessonId.value, { answers: selectedAnswers.value, deadline, timed: timed.value, part: currentPart.value })
}
const tick = () => {
  if (deadline === null) return
  remainSeconds.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  if (remainSeconds.value <= 0) void submitExercise(true)
}
const startTimer = () => {
  if (timer !== null) clearInterval(timer)
  timer = null
  if (deadline === null) return
  tick()
  if (!submitted.value && !submitting.value) timer = window.setInterval(tick, 500)
}
const showResult = ref(false)
const timeUp = ref(false)
const unansweredCount = ref(0)
const score = ref<ScoreResult>({
  total: 0,
  correct: 0,
  wrong: 0
})

interface ExerciseGroup {
  exerciseTypeId: number
  exerciseTypeName: string
  exercises: ExerciseKeyword[]
}
const goToHistory = () => {

  router.push({
    name: "user-exercise-history",
    params: {
      lessonId: lessonId.value
    }
  })

}
interface Lesson {
  lessonId: number
  name: string
  description: string
  reading: string
  bookId: number
}

interface ScoreResult {
  total: number
  correct: number
  wrong: number
}

interface ExerciseKeyword {
  aiSolution?: AiAnswer | null
  audioUrl?: string | null
  audioLabel?: string | null
  exerciseKeywordId: number

  contentNihongo: string

  answerA: string
  answerB: string
  answerC: string
  answerD: string

  correctAnswer: string

  lessonId: number
  exerciseTypeId: number
  exerciseTypeName: string
}

interface ExerciseType {
  exerciseTypeId: number
  name: string
}

const comment = computed(() => {

  if (percent.value >= 95)
    return "Hoàn hảo! Bạn đã nắm rất chắc bài học.";

  if (percent.value >= 80)
    return "Rất tốt! Chỉ còn vài lỗi nhỏ.";

  if (percent.value >= 60)
    return "Khá ổn. Hãy luyện thêm để đạt điểm cao hơn.";

  return "Đừng nản! Làm lại một lần nữa nhé.";

})


const exercises =
  ref<ExerciseKeyword[]>([])

const loadingExercises =
  ref(true)
const exerciseLoadError = ref(false)

const lesson =
  ref<Lesson | null>(null)

const lessonId = computed(
  () =>
    Number(
      route.params.lessonId
    )
)

const formattedTime = computed(() => {

  const minute = Math.floor(remainSeconds.value / 60)
  const second = remainSeconds.value % 60

  return `${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}`

})
const startExercise = (withTimer = true) => {

  if (answersPending.value || started.value || submitted.value || submitting.value || submitFailed.value || !exercises.value.length) {
    return
  }

  started.value = true
  timed.value = withTimer
  draftNotice.value = ''
  deadline = withTimer ? Date.now() + exercises.value.length * 30_000 : null
  remainSeconds.value = withTimer ? exercises.value.length * 30 : 0
  startTimer()
  saveDraft()

}
const percent = computed(() => {

  if (score.value.total === 0) {
    return 0
  }

  return Math.round(
    score.value.correct * 100 / score.value.total
  )

})
const restartExercise = () => {

  started.value = false
  submitted.value = false
  submitFailed.value = false
  confirmingSubmit.value = false
  draftNotice.value = ''
  deadline = null
  clearExerciseDraft(lessonId.value)
  wrongOnly.value = false

  pendingSubmission = null
  unansweredCount.value = 0

  showResult.value = false
  timeUp.value = false
  currentPart.value = parts.value[0]?.id ?? null

  remainSeconds.value = 0

  selectedAnswers.value = {}

  score.value = {
    total: 0,
    correct: 0,
    wrong: 0
  }

  if (timer != null) {
    clearInterval(timer)
    timer = null
  }

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  })
}
const submitExercise = async (isTimeUp = false, confirmed = false) => {

  if (answersPending.value || submitted.value || submitting.value) {
    return
  }
  draftNotice.value = ''
  // Unanswered questions count as wrong: ask once on the page before submitting (never when time is up).
  if (!isTimeUp && !confirmed && !submitFailed.value && unansweredNow.value > 0) {
    confirmingSubmit.value = true
    return
  }
  confirmingSubmit.value = false

  submitting.value = true
  started.value = false

  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }

  try {
    pendingSubmission ??= {
      submissionId: createSubmissionId(), lessonId: lessonId.value, answers: { ...selectedAnswers.value }
    }
    const { data } = await gatewayUrl.post("/api/nihongo-user/userExerciseAttempt", pendingSubmission)
    score.value = { total: data.totalQuestion, correct: data.correctCount, wrong: data.wrongCount }
    unansweredCount.value = data.unansweredCount ?? 0
    exercises.value.forEach(e => { e.correctAnswer = data.correctAnswers[e.exerciseKeywordId]; e.aiSolution = data.aiSolutions?.[e.exerciseKeywordId] })
    submitted.value = true
    submitFailed.value = false
    deadline = null
    clearExerciseDraft(lessonId.value)
    if (courseId.value) void checkExercises({ lessonId: lessonId.value, courseId: courseId.value })
    void study.refresh()
  } catch {
    submitFailed.value = true
    return
  } finally {
    submitting.value = false
  }

  timeUp.value = isTimeUp
  showResult.value = true

}
const exerciseTypes =
  ref<ExerciseType[]>([])

const selectedAnswers = ref<Record<number, string>>({})
/** Kanji readings on hover, as in the lesson; hidden until submitted when the question asks how a word is read. */
const READING_QUESTION = /cách đọc|読み方|よみかた|の読み|ふりがな/i
const readingsShown = (content: string | null | undefined) => submitted.value || !READING_QUESTION.test(content ?? '')

const selectAnswer = (
  exerciseId: number,
  answer: string
) => {

  if ((!started.value && !answersPending.value) || submitted.value) {
    return
  }

  selectedAnswers.value[exerciseId] = answer
  confirmingSubmit.value = false
  draftNotice.value = ''
  saveDraft()

}
const fetchExerciseTypes =
  async () => {

    const res =
      await gatewayUrl.get(
        "/api/staff/exerciseTypes"
      )

    exerciseTypes.value =
      res.data
  }

const fetchExercises =
  async () => {

    try {

      loadingExercises.value =
        true
      exerciseLoadError.value = false

      const res =
        await gatewayUrl.get(
          `/api/staff/getAllExcercisesKeywordOfLesson/${lessonId.value}`
        )

      exercises.value =
        res.data

    } catch (e) {

      console.error(e)
      if (apiErrorResponse(e)?.status === 403 && courseId.value && await findSeaCourse(courseId.value))
        return void router.replace(seaCourseRoute(courseId.value))
      exercises.value = []
      exerciseLoadError.value = true

    } finally {

      loadingExercises.value =
        false
    }
  }

const fetchLesson =
  async () => {

    try {

      const res =
        await gatewayUrl.get(
          `/api/staff/lessons/${lessonId.value}`
        )

      lesson.value =
        res.data

    } catch (e) {

      console.error(e)
    }
  }
/** The way back to the lesson and what it still needs, when its course and book are known. */
const study = useLessonStudy('exercises')
/** The course the learner came from, when known. */
const courseId = computed(() => Number(route.query.courseId) || 0)
onMounted(async () => {
  // Remembers a lesson that is not finished yet, to celebrate it once these exercises finish it.
  if (courseId.value) void checkLesson({ lessonId: lessonId.value, courseId: courseId.value })
  await Promise.all([
    fetchLesson(),
    fetchExercises(),
    fetchExerciseTypes()
  ])
  restoreDraft()
})
function restoreDraft() {
  const draft = readExerciseDraft(lessonId.value)
  if (!draft || !exercises.value.length || answersPending.value) return
  const known = new Set(exercises.value.map(e => e.exerciseKeywordId))
  selectedAnswers.value = Object.fromEntries(Object.entries(draft.answers).filter(([id]) => known.has(Number(id))))
  if (parts.value.some(part => part.id === draft.part)) currentPart.value = draft.part!
  // A draft can be days old: when its time ran out meanwhile, the answers are kept and the rest is done without a timer.
  const late = draft.timed && draft.deadline !== null && draft.deadline <= Date.now()
  started.value = true
  timed.value = draft.timed && !late
  deadline = timed.value ? draft.deadline : null
  draftNotice.value = late
    ? 'Đã hết giờ trong lúc bạn rời trang. Bài làm vẫn còn, bạn làm tiếp không tính giờ.'
    : `Đã khôi phục bài làm dở (${answeredCount.value}/${exercises.value.length} câu).`
  startTimer()
  saveDraft()
  void nextTick(showCurrentTab)
}
onUnmounted(() => {
  if (timer !== null) clearInterval(timer)
})

// Opened from Review or a bookmark there may be no in-app history: go to the lesson itself instead of leaving the app.
const goBack = () => {
  const bookId = Number(route.query.bookId || lesson.value?.bookId)
  if (window.history.state?.back) { router.back(); return }
  if (Number.isInteger(bookId) && bookId > 0) {
    void router.push({ name: 'CourseBookDetail', params: { bookId }, query: { ...(route.query.courseId ? { courseId: String(route.query.courseId) } : {}), lessonId: String(lessonId.value) } })
    return
  }
  void router.push('/user/my-courses')
}

// Shared listening players stick just below the sticky toolbar, whose height changes with the screen width.
const tabsBar = ref<HTMLElement | null>(null)
const audioStickyTop = ref(170)
let tabsObserver: ResizeObserver | null = null
const measureTabs = () => {
  const bar = tabsBar.value
  if (!bar) return
  audioStickyTop.value = Math.round((parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight)
}
watch(tabsBar, bar => {
  tabsObserver?.disconnect()
  tabsObserver = null
  if (!bar) return
  measureTabs()
  if (typeof ResizeObserver !== 'undefined') { tabsObserver = new ResizeObserver(measureTabs); tabsObserver.observe(bar) }
})
onUnmounted(() => tabsObserver?.disconnect())

const groupedExercises = computed<ExerciseGroup[]>(() => exerciseGroups(exercises.value, exerciseTypes.value))
const isBookReview = computed(() => exercises.value.some(e => exerciseBookLayout(e.exerciseTypeName)))
const answersPending = computed(() => exercises.value.some(e => bookAnswersPending(e.exerciseTypeName)))
const hasListeningExercises = computed(() => exercises.value.some(e => exerciseBookLayout(e.exerciseTypeName)?.title === '聴解'))

/** Only one part is on the page at a time: a lesson can have more than 60 questions. */
const LISTENING_PREVIEW = -4
interface Part { id: number; name: string; total: number; answered: number; correct: number }
const currentPart = ref<number | null>(null)
const isRight = (e: ExerciseKeyword) => !!e.correctAnswer && selectedAnswers.value[e.exerciseKeywordId] === e.correctAnswer
const parts = computed<Part[]>(() => {
  const names = partNames(groupedExercises.value.map(group => group.exerciseTypeName))
  const list = groupedExercises.value.map((group, index) => ({
    id: Number(group.exerciseTypeId),
    name: names[index]!,
    total: group.exercises.length,
    answered: group.exercises.filter(e => selectedAnswers.value[e.exerciseKeywordId]).length,
    correct: submitted.value ? group.exercises.filter(isRight).length : 0
  }))
  if (isBookReview.value && !hasListeningExercises.value) list.push({ id: LISTENING_PREVIEW, name: '問題4', total: 0, answered: 0, correct: 0 })
  return list
})
const partIndex = computed(() => Math.max(0, parts.value.findIndex(part => part.id === currentPart.value)))
const part = computed(() => parts.value[partIndex.value])
const currentGroup = computed(() => groupedExercises.value.find(group => Number(group.exerciseTypeId) === part.value?.id))
const missingParts = computed(() => parts.value.filter(p => p.answered < p.total).map(p => `${p.name}: ${p.total - p.answered}`).join(', '))

/** After submitting, the learner can go through only what was wrong or left empty. */
const wrongOnly = ref(false)
const blocks = computed(() => audioBlocks(currentGroup.value?.exercises ?? [])
  .map(block => ({
    ...block,
    grouped: block.items.length > 1,
    items: submitted.value && wrongOnly.value ? block.items.filter(item => !isRight(item.exercise)) : block.items
  }))
  .filter(block => block.items.length))

correctReadings(BOOK_READINGS)
onUnmounted(() => correctReadings())
/** How each question of the open part is written: in kanji where the book prints hiragana. */
const writers = computed(() => new Map((currentGroup.value?.exercises ?? []).map(exercise =>
  [exercise.exerciseKeywordId, kanjiWriter(currentGroup.value!.exerciseTypeName, exercise)])))
const inKanji = (exercise: ExerciseKeyword | undefined, text: string) =>
  (exercise && writers.value.get(exercise.exerciseKeywordId)?.(text)) ?? text

const LETTERS = ['A', 'B', 'C', 'D'] as const
/** The choices of a question (○/× questions have only A and B) with the mark printed before each. */
const optionsOf = (typeName: string, exercise: ExerciseKeyword) => {
  const track = bookAudioTrack(typeName, exercise.contentNihongo)
  return LETTERS.map((letter, index) => {
    const text = exercise[`answer${letter}`] || ''
    const spoken = track === '06' || (track && text === String(index + 1))
    return { letter, text: inKanji(exercise, text), mark: spoken ? '' : exerciseBookLayout(typeName) ? String(index + 1) : `${letter}.` }
  }).filter((option, index) => index < 2 || option.text)
}

const content = ref<HTMLElement | null>(null)
/** The row of parts scrolls sideways on a phone. */
const showCurrentTab = () => tabsBar.value?.querySelector('.exercise-tab.active')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
const openPart = async (id: number) => {
  currentPart.value = id
  saveDraft()
  await nextTick()
  showCurrentTab()
  // Start the part at its first question, unless the top of the page is still in view.
  const top = content.value?.getBoundingClientRect().top ?? 0
  if (top < audioStickyTop.value) window.scrollTo({ top: top + window.scrollY - audioStickyTop.value })
}
const openMissing = async () => {
  confirmingSubmit.value = false
  const group = groupedExercises.value.find(g => g.exercises.some(e => !selectedAnswers.value[e.exerciseKeywordId]))
  if (!group) return
  await openPart(Number(group.exerciseTypeId))
  const shown = blocks.value.flatMap(block => block.items).find(item => !selectedAnswers.value[item.exercise.exerciseKeywordId])
  document.getElementById(`exercise-${shown?.exercise.exerciseKeywordId}`)?.scrollIntoView?.({ block: 'start' })
}
const reviewAnswers = (id?: number) => {
  showResult.value = false
  void openPart(id ?? parts.value.find(p => p.correct < p.total)?.id ?? parts.value[0]!.id)
}
/** An attempt is under way, being sent, or waiting to be sent again. */
const working = computed(() => !submitted.value && (started.value || submitting.value || submitFailed.value))
const submitLabel = computed(() => submitting.value ? 'Đang nộp...' : submitFailed.value ? 'Nộp lại' : 'Nộp bài')
</script>

<template>
  <div class="container-fluid py-4 exercise-page" :class="{ 'book-review': isBookReview }" :style="{ '--audio-sticky-top': `${audioStickyTop}px` }">
    <div class="page-header">
      <h2 class="page-title"><i class="bi bi-journal-text" aria-hidden="true"></i> Bài tập: {{ lesson?.name || "Đang tải..." }}</h2>
      <div class="header-actions">
        <JapaneseReadingToggle class="exercise-reading-toggle" :meaning="false" />
        <button type="button" class="history-btn" @click="goToHistory"><i class="bi bi-bar-chart-line" aria-hidden="true"></i> Lịch sử làm bài</button>
        <button v-if="!study.lesson.value" type="button" class="back-btn" @click="goBack">← Quay lại</button>
      </div>
    </div>

    <LessonStudyBar :study="study" />

    <!-- Stays on screen: the parts, the state of the attempt and what needs an answer now. -->
    <div v-if="!loadingExercises && exercises.length" ref="tabsBar" class="exercise-tabs">
      <div class="tabs-left" role="group" aria-label="Các phần bài tập">
        <button
          v-for="p in parts"
          :key="p.id"
          type="button"
          class="exercise-tab"
          :class="{ active: p.id === part?.id, complete: p.total > 0 && (submitted ? p.correct : p.answered) === p.total }"
          :aria-current="p.id === part?.id ? 'true' : undefined"
          @click="openPart(p.id)"
        >
          <span>{{ p.name }}</span>
          <small v-if="p.total">{{ submitted ? `đúng ${p.correct}/${p.total}` : working ? `${p.answered}/${p.total}` : `${p.total} câu` }}</small>
        </button>
      </div>

      <div class="exercise-tools">
        <div v-if="working" class="timer" :class="{ warning: timed && remainSeconds <= 60 }" role="timer">
          <template v-if="timed"><i class="bi bi-alarm" aria-hidden="true"></i> {{ formattedTime }} · </template><span class="timer-label">Đã làm </span>{{ answeredCount }}/{{ exercises.length }}
        </div>
        <strong v-if="submitted" class="score-line">Đúng {{ score.correct }}/{{ score.total }}</strong>
        <template v-if="submitted">
          <button v-if="score.correct < score.total" type="button" class="practice-btn wrong-only-btn" :aria-pressed="wrongOnly" @click="wrongOnly = !wrongOnly">{{ wrongOnly ? 'Xem tất cả' : 'Chỉ xem câu sai' }}</button>
          <button type="button" class="restart-btn" @click="restartExercise"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> Làm lại</button>
        </template>
        <button v-else-if="working" type="button" class="submit-btn" :disabled="submitting" @click="submitExercise()">{{ submitLabel }}</button>
        <template v-else>
          <button type="button" class="practice-btn" title="Làm bài không giới hạn thời gian; kết quả vẫn được lưu" :disabled="answersPending" @click="startExercise(false)">Luyện không tính giờ</button>
          <button type="button" class="start-btn" :disabled="answersPending" @click="startExercise(true)">Bắt đầu (tính giờ)</button>
        </template>
      </div>

      <div v-if="confirmingSubmit" class="exercise-notice warning" role="alert">
        <span>Còn {{ unansweredNow }} câu chưa trả lời ({{ missingParts }}); câu bỏ trống được tính là sai.</span>
        <span class="notice-actions">
          <button type="button" class="keep-working-btn" @click="openMissing">Làm câu còn thiếu</button>
          <button type="button" class="confirm-submit-btn" @click="submitExercise(false, true)">Vẫn nộp bài</button>
        </span>
      </div>
      <p v-if="submitFailed && !submitting" class="exercise-notice error" role="alert">Chưa lưu được bài làm. Đáp án vẫn được giữ, hãy bấm “Nộp lại”.</p>
      <p v-if="draftNotice" class="exercise-notice" role="status"><span>{{ draftNotice }}</span><button type="button" class="notice-close" aria-label="Ẩn thông báo" @click="draftNotice = ''"><i class="bi bi-x-lg" aria-hidden="true"></i></button></p>
    </div>

    <div ref="content" class="exercise-content">
      <div v-if="loadingExercises" class="empty-state">Đang tải...</div>

      <div v-else-if="exerciseLoadError" class="empty-state" role="alert">
        <div class="empty-state-title">Không tải được danh sách bài tập</div>
        <button type="button" class="empty-retry-btn" @click="fetchExercises">Thử lại</button>
      </div>

      <div v-else-if="!exercises.length" class="empty-state" role="status">
        <div class="empty-state-icon" aria-hidden="true"><i class="bi bi-journal-check" aria-hidden="true"></i></div>
        <div class="empty-state-title">Không có bài tập</div>
        <p>Bài học này hiện chưa có bài tập. Bạn có thể quay lại nội dung bài học.</p>
        <button type="button" class="back-btn" @click="goBack">← Quay lại bài học</button>
      </div>

      <div v-else class="exercise-list">
        <h2 v-if="isBookReview" class="book-review-title" lang="ja">まとめの問題 <small>Bài ôn tập</small></h2>

        <div v-if="currentGroup" :id="`group-${currentGroup.exerciseTypeId}`" :key="currentGroup.exerciseTypeId" class="exercise-group">
          <BookExerciseHeading :type-name="currentGroup.exerciseTypeName" />
          <p v-if="!blocks.length" class="part-clear" role="status">Phần này bạn làm đúng hết.</p>
          <!-- Questions that play the same listening file are shown together under one player. -->
          <div v-for="block in blocks" :key="block.key" :class="{ 'audio-block': importedAudioUrl(block.audioUrl) }">
            <!-- The player stays in view below the toolbar while the questions of its file are answered. -->
            <div v-if="importedAudioUrl(block.audioUrl)" class="audio-block-player">
              <BookAudioPlayer compact :source="importedAudioUrl(block.audioUrl)" :label="block.label || undefined" />
            </div>
            <div v-if="block.shared" class="audio-block-intro">
              <div class="audio-block-shared" v-html="inKanji(block.items[0]?.exercise, block.shared)" />
            </div>
            <div
              v-for="{ exercise, index, content: question } in block.items"
              :id="`exercise-${exercise.exerciseKeywordId}`"
              :key="exercise.exerciseKeywordId"
              class="exercise-card"
              :class="{ compact: block.grouped }"
            >
              <p v-if="bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo) === '06'" class="listening-instruction" lang="ja">2. {{ tryN3Listening.instruction2 }}</p>
              <p v-if="bookListeningItem(bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo))?.item === 1 && bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo) !== '06'" class="listening-instruction" lang="ja">聴解 {{ bookListeningItem(bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo))?.part }}</p>
              <div class="exercise-title-wrapper">
                <div class="question-number">
                  {{ exerciseBookLayout(currentGroup.exerciseTypeName) ? (bookListeningItem(bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo))?.item ?? index + 1) : (block.grouped ? '' : 'Câu ') + (index + 1) }}
                </div>
                <div
                  v-if="question && !bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo) && readingsShown(question)"
                  :key="`read-${exercise.exerciseKeywordId}`"
                  v-japanese-readings
                  class="exercise-title"
                  v-html="inKanji(exercise, question)"/>
                <div
                  v-else-if="question && !bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo)"
                  :key="`plain-${exercise.exerciseKeywordId}`"
                  class="exercise-title"
                  v-html="inKanji(exercise, question)"/>
                <span v-if="submitted && !selectedAnswers[exercise.exerciseKeywordId]" class="unanswered">Chưa trả lời</span>
              </div>

              <BookAudioPlayer v-if="!importedAudioUrl(exercise.audioUrl) && bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo)" :track="bookAudioTrack(currentGroup.exerciseTypeName, exercise.contentNihongo)!" />
              <div
                v-fit-choice-columns="exerciseBookLayout(currentGroup.exerciseTypeName) ? bookChoiceColumns(currentGroup.exerciseTypeName, index, exercise.answerD ? 4 : 3) : (exercise.answerD ? 4 : 3)"
                class="answer-grid fit-choices"
                :class="{ locked: submitted }"
              >
                <div
                  v-for="option in optionsOf(currentGroup.exerciseTypeName, exercise)"
                  :key="option.letter"
                  class="answer-item"
                  :class="{
                    selected: selectedAnswers[exercise.exerciseKeywordId] === option.letter,
                    correct: submitted && exercise.correctAnswer === option.letter,
                    wrong: submitted && selectedAnswers[exercise.exerciseKeywordId] === option.letter && exercise.correctAnswer !== option.letter
                  }"
                  @click="selectAnswer(exercise.exerciseKeywordId, option.letter)"
                >
                  <i v-if="submitted && exercise.correctAnswer === option.letter" class="bi bi-check-lg" role="img" aria-label="Đáp án đúng"></i>
                  <i v-else-if="submitted && selectedAnswers[exercise.exerciseKeywordId] === option.letter" class="bi bi-x-lg" role="img" aria-label="Bạn chọn sai"></i>
                  {{ option.mark }} <JapaneseText :text="option.text" :readings="readingsShown(question)" />
                </div>
              </div>
              <BookAiSolution :exercise="exercise" :visible="submitted || answersPending" :answer-key-hidden="!submitted" />
            </div>
          </div>
        </div>
        <BookListeningPreview v-else-if="part?.id === LISTENING_PREVIEW" />

        <nav class="part-foot" aria-label="Chuyển phần">
          <button v-if="partIndex > 0" type="button" class="practice-btn" @click="openPart(parts[partIndex - 1]!.id)">← {{ parts[partIndex - 1]!.name }}</button>
          <button v-if="partIndex < parts.length - 1" type="button" class="next-part-btn" @click="openPart(parts[partIndex + 1]!.id)">Phần tiếp: {{ parts[partIndex + 1]!.name }} →</button>
          <button v-else-if="working" type="button" class="next-part-btn" :disabled="submitting" @click="submitExercise()">{{ submitLabel }}</button>
        </nav>
      </div>
    </div>

    <ContentReport :lesson-id="lessonId" class="exercise-report" />
  </div>

  <div v-if="showResult" class="result-mask">
    <div class="result-dialog" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <h2 id="result-title">{{ timeUp ? 'Hết giờ, bài đã được nộp' : 'Hoàn thành bài tập' }}</h2>
      <p class="result-score"><strong>{{ percent }}</strong> điểm</p>
      <p>Đúng {{ score.correct }}/{{ score.total }} câu, sai {{ score.wrong }}<template v-if="unansweredCount">, chưa trả lời {{ unansweredCount }}</template>.</p>
      <p class="result-comment">{{ comment }}</p>

      <LessonNextStep :study="study" />

      <ul v-if="parts.length > 1" class="result-parts" aria-label="Kết quả từng phần">
        <template v-for="p in parts" :key="p.id">
          <li v-if="p.total"><button type="button" :class="{ complete: p.correct === p.total }" @click="reviewAnswers(p.id)"><span>{{ p.name }}</span><strong>{{ p.correct }}/{{ p.total }}</strong></button></li>
        </template>
      </ul>

      <div class="dialog-actions">
        <button type="button" class="restart-btn" @click="restartExercise"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> Làm lại</button>
        <button type="button" class="answer-btn" @click="reviewAnswers()"><i class="bi bi-book-half" aria-hidden="true"></i> Xem đáp án</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page-header { display: flex; align-items: center; justify-content: space-between; gap: 12px 16px; margin-bottom: 16px; }
.page-title { margin: 0; font-size: 28px; font-weight: 700; line-height: 1.4; color: var(--learn-text); overflow-wrap: anywhere; }
.header-actions { display: flex; flex-shrink: 0; gap: 10px; }
.history-btn, .back-btn { padding: 9px 16px; border: 0; border-radius: 10px; background: var(--learn-primary-soft); color: var(--learn-primary); font-weight: 600; cursor: pointer; }
.back-btn { background: var(--surface); color: var(--learn-heading); }

.exercise-reading-toggle { align-self: center; }

/* Toolbar */
.exercise-tabs { position: sticky; top: 64px; z-index: 1000; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; margin-bottom: 18px; padding: 10px 14px; border: 1px solid rgb(var(--jade-rgb) / 22%); border-radius: 14px; background: var(--surface); box-shadow: 0 8px 24px rgb(0 0 0 / 30%); }
.tabs-left { display: flex; flex: 1 1 auto; gap: 6px; min-width: 0; overflow-x: auto; scrollbar-width: thin; }
.exercise-tab { display: grid; flex: 0 0 auto; align-content: center; min-height: 46px; padding: 4px 12px; border: 0; border-radius: 10px; background: transparent; color: var(--text-strong); font-size: 15px; font-weight: 600; line-height: 1.3; white-space: nowrap; cursor: pointer; }
.exercise-tab small { font-size: 12px; font-weight: 500; color: var(--learn-muted); font-variant-numeric: tabular-nums; }
.exercise-tab:hover { background: var(--learn-primary-soft); }
.exercise-tab.complete small { color: var(--moss); }
.exercise-tab.active { background: var(--learn-primary); color: var(--on-jade); }
.exercise-tab.active small { color: inherit; }
.exercise-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 10px; margin-left: auto; }
.timer, .score-line { font-size: 15px; font-weight: 700; color: var(--text-strong); font-variant-numeric: tabular-nums; white-space: nowrap; }
.timer.warning { color: var(--crimson); }
.start-btn, .submit-btn, .next-part-btn, .answer-btn { padding: 9px 16px; border: 0; border-radius: 10px; background: var(--learn-primary); color: var(--on-jade); font-size: 15px; font-weight: 600; cursor: pointer; }
.practice-btn, .notice-actions button { padding: 8px 14px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--jade); font-size: 15px; font-weight: 600; cursor: pointer; }
.restart-btn { padding: 9px 16px; border: 0; border-radius: 10px; background: var(--gold-fill); color: var(--on-gold); font-size: 15px; font-weight: 700; cursor: pointer; }
.start-btn:disabled, .submit-btn:disabled, .practice-btn:disabled, .next-part-btn:disabled { opacity: .5; cursor: not-allowed; }
.exercise-notice { display: flex; flex: 1 1 100%; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin: 0; padding: 8px 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--learn-primary-softer); color: var(--learn-heading); font-size: 14px; }
.exercise-notice > span:first-child { flex: 1 1 200px; }
.exercise-notice.warning { border-color: var(--gold-line); background: var(--gold-wash); color: var(--gold); }
.exercise-notice.error { border-color: var(--crimson-line); background: var(--crimson-wash); color: var(--crimson); }
.exercise-notice:has(.notice-close) { flex-wrap: nowrap; }
.notice-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.notice-actions .confirm-submit-btn { border-color: var(--jade); background: var(--jade-fill-hover); color: var(--on-jade); }
.notice-close { padding: 4px 8px; border: 0; background: none; color: inherit; cursor: pointer; }

.empty-state { padding: 64px 24px; text-align: center; color: var(--learn-muted); }
.empty-state-icon { margin-bottom: 12px; font-size: 36px; }
.empty-state-title { color: var(--learn-heading); font-size: 20px; font-weight: 700; }
.empty-state p { margin: 10px 0 20px; }
.empty-retry-btn { margin-top: 16px; padding: 10px 18px; border: 0; border-radius: 10px; background: var(--surface-3); color: var(--learn-primary); font-weight: 600; cursor: pointer; }

/* Questions */
/* Scrolled to, a question stops below the toolbar and the player. */
.exercise-card { scroll-margin-top: calc(var(--audio-sticky-top, 150px) + 100px); min-width: 0; margin-bottom: 14px; padding: 18px; border: 1px solid var(--learn-border); border-radius: 14px; background: var(--surface); }
.exercise-title-wrapper { display: flex; align-items: flex-start; gap: 12px; min-width: 0; margin-bottom: 14px; }
.question-number { flex-shrink: 0; min-width: 64px; padding: 5px 10px; border-radius: 999px; background: var(--learn-primary-soft); color: var(--learn-primary); font-size: 14px; font-weight: 700; text-align: center; }
.exercise-title { flex: 1; min-width: 0; font-family: "Noto Sans JP", sans-serif; font-size: 18px; font-weight: 600; line-height: 1.8; color: var(--learn-text); overflow-wrap: anywhere; }
.exercise-title :deep(img) { max-width: 100%; height: auto; }
.unanswered { flex-shrink: 0; margin-left: auto; color: var(--gold); font-size: 13px; font-weight: 600; line-height: 1.8; }
.listening-instruction { margin: 0 0 24px; font-size: 17px; line-height: 1.9; color: var(--learn-text); }
.part-clear { padding: 24px; text-align: center; color: var(--moss); font-weight: 600; }

/* Each answer on one line: the grid picks how many per row fit (v-fit-choice-columns); 2 per row for long answers,
   1 per row only when 2 do not fit, and the text wraps only when one answer is longer than the whole row. */
.answer-grid { display: grid; grid-template-columns: repeat(var(--fit-columns, 2), minmax(0, 1fr)); gap: 10px; }
.answer-grid[data-fit='line'] > .answer-item { overflow: hidden; white-space: nowrap; }
.answer-item { padding: 10px 14px; border: 1px solid var(--learn-border); border-radius: 10px; background: var(--learn-surface-muted); font-size: 16px; line-height: 1.6; overflow-wrap: anywhere; cursor: pointer; transition: border-color .15s, background .15s; }
.answer-grid:not(.locked) .answer-item:hover { border-color: var(--learn-primary); background: var(--learn-primary-soft); }
.locked .answer-item { cursor: default; }
.answer-item.selected { border-color: var(--learn-primary); background: var(--learn-primary-soft); color: var(--learn-primary); font-weight: 700; }
.answer-item.correct { border-color: var(--moss); background: var(--moss-wash); color: var(--moss); font-weight: 700; }
.answer-item.wrong { border-color: var(--crimson); background: var(--crimson-wash); color: var(--crimson); }

/* One listening file shared by several questions: one player, the instruction once, compact questions. */
.audio-block { margin: 0 0 16px; padding-bottom: 6px; border: 1px solid var(--learn-border); border-left: 4px solid var(--learn-primary); border-radius: 14px; background: var(--surface); }
.audio-block-player { position: sticky; top: var(--audio-sticky-top, 150px); z-index: 20; padding: 4px 14px; border-bottom: 1px solid var(--learn-border); border-radius: 10px 10px 0 0; background: var(--learn-primary-softer); }
.audio-block > .exercise-card { margin: 0; border: 0; }
.audio-block-intro { padding: 10px 16px 4px; }
.audio-block-shared { font-size: 15px; line-height: 1.6; color: var(--learn-text); }
.audio-block-shared :deep(p) { margin: 0 0 2px; }
.exercise-card.compact { margin: 0; padding: 12px 16px; border: 0; border-radius: 0; }
.exercise-card.compact + .exercise-card.compact { border-top: 1px dashed var(--learn-border); }
.exercise-card.compact .exercise-title-wrapper { align-items: baseline; gap: 10px; margin-bottom: 8px; }
.exercise-card.compact .question-number { min-width: 30px; padding: 2px 8px; font-size: 13px; }
.exercise-card.compact .exercise-title { font-size: 16px; }
.exercise-card.compact .exercise-title :deep(p) { margin: 0; }
.exercise-card.compact .answer-grid { gap: 8px; margin-left: 40px; }
.exercise-card.compact .answer-item { padding: 7px 12px; font-size: 15px; line-height: 1.5; }

.part-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 20px; }
.exercise-report { margin-top: 24px; }

/* Review pages of the TRY! books follow the printed page. */
.book-review .exercise-list { padding: 24px; border: 1px solid var(--learn-border); border-radius: 12px; background: var(--surface); }
.book-review .exercise-card:not(.compact) { margin: 0; padding: 20px 0; border: 0; border-bottom: 1px solid var(--line); border-radius: 0; }
.book-review .audio-block > .exercise-card:not(.compact) { padding: 16px; border: 0; }
.book-review .question-number { display: grid; place-items: center; width: 34px; min-width: 34px; height: 28px; padding: 0; border: 1px solid var(--learn-subtle); border-radius: 0; background: var(--surface); color: var(--learn-text); font-size: 16px; }
.book-review .exercise-title { font-size: 18px; font-weight: 400; line-height: 1.9; }
.book-review-title { margin: 0 0 24px; font-size: 24px; font-weight: 700; color: var(--learn-text); }
.book-review-title small { margin-left: 12px; font-size: 16px; font-weight: 400; color: var(--learn-muted); }

/* Result. The mask lies below the top bar, which stays above it. */
.result-mask { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 76px 12px 12px; background: rgb(0 0 0 / 55%); }
.result-dialog { box-sizing: border-box; width: 100%; max-width: 560px; max-height: 100%; overflow-y: auto; padding: 26px 30px; border-radius: 18px; background: var(--surface); box-shadow: 0 25px 70px rgb(0 0 0 / 55%); }
.result-dialog h2 { margin: 0 0 8px; font-size: 24px; font-weight: 700; color: var(--learn-text); }
.result-dialog p { margin: 0 0 8px; color: var(--learn-heading); }
.result-dialog .result-score { color: var(--jade); font-size: 18px; }
.result-score strong { font-size: 52px; line-height: 1.1; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.result-dialog .result-comment { color: var(--learn-muted); }
.result-parts { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
.result-parts button { display: flex; justify-content: space-between; gap: 8px; width: 100%; padding: 9px 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--learn-surface-muted); color: var(--learn-heading); font-size: 14px; text-align: left; cursor: pointer; }
.result-parts button:hover { border-color: var(--jade); }
.result-parts strong { color: var(--crimson); font-variant-numeric: tabular-nums; }
.result-parts .complete strong { color: var(--moss); }
.dialog-actions { display: flex; gap: 10px; margin-top: 18px; }
.dialog-actions button { flex: 1; min-height: 44px; }

@media (max-width: 768px) {
  /* The help and AI buttons float over the bottom right corner. */
  .exercise-page { padding-right: 0; padding-bottom: 110px !important; padding-left: 0; }
  .page-header { align-items: flex-start; flex-direction: column; gap: 8px; }
  .page-title { font-size: 20px; }
  .history-btn, .back-btn { min-height: 40px; padding: 8px 12px; font-size: 13px; }
  .exercise-tabs { gap: 6px; padding: 6px 8px; }
  .tabs-left { flex-basis: 100%; scrollbar-width: none; }
  .exercise-tab { min-height: 44px; padding: 3px 10px; font-size: 14px; }
  .exercise-tools { flex: 1 1 100%; justify-content: space-between; gap: 6px; margin: 0; }
  .timer, .score-line { font-size: 14px; }
  .timer-label { display: none; }
  .exercise-tools button { min-height: 40px; padding: 6px 12px; font-size: 14px; }
  .exercise-card { padding: 14px; }
  .exercise-title { font-size: 16px; }
  .question-number { min-width: 54px; font-size: 13px; }
  .answer-item, .exercise-card.compact .answer-item { min-height: 44px; padding: 9px 12px; }
  .audio-block-player { padding: 4px 10px; }
  .audio-block-intro { padding: 8px 12px 2px; }
  .exercise-card.compact { padding: 12px; }
  .exercise-card.compact .answer-grid { margin-left: 0; }
  .book-review .exercise-list { padding: 14px; }
  .book-review .exercise-title { font-size: 16px; }
  .book-review-title { margin-bottom: 16px; font-size: 20px; }
  .part-foot { padding-right: 64px; }
  .part-foot button { min-height: 44px; }
  .result-dialog { padding: 20px 16px; }
  .result-dialog h2 { font-size: 20px; }
  .result-score strong { font-size: 44px; }
}
@media (prefers-reduced-motion: reduce) { .answer-item { transition: none; } }
</style>
