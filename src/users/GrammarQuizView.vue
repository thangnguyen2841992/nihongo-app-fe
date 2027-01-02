<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { checkUnit } from '@/services/milestones'
import { useLessonStudy } from '@/services/lessonStudy'
import LessonStudyBar from './LessonStudyBar.vue'
import LessonNextStep from './LessonNextStep.vue'
import { gatewayUrl } from '@/api/authApi'
import { shuffle } from './vocabularyQuiz'
import JapaneseText from '@/components/common/JapaneseText.vue'
import JapaneseReadingToggle from '@/components/common/JapaneseReadingToggle.vue'
import './studyPages.css'

type Kind = 'USAGE' | 'FORM' | 'MATCH'
interface Pair { pattern: string; meaning: string }
interface Question { id: string; unit: number; grammar: string; kind: Kind; prompt: string; sentence: string; answer: string; options: string[]; explanation: string; pairs?: Pair[] }
interface Lesson { unit: number; name: string }
interface Bank { id: string; title: string; level: string; totalQuestions: number; lessons?: Lesson[]; questions: Question[] }
interface UnitScore { unit: number; attempts: number; bestPercent: number; lastSubmittedAt: string | null }
interface Graded { id: string; grammar: string; kind: Kind; prompt: string; sentence: string; choice: string; expected: string; explanation: string; correct: boolean }
interface Result { attemptId: number; unit: number; total: number; correct: number; percent: number; bestPercent: number; newBest: boolean; answers: Graded[] }

/** Thời gian xem kết quả trước khi tự sang câu tiếp khi trả lời đúng. Trả lời sai thì dừng để đọc giải thích. */
const AUTO_ADVANCE_MS = 1000
const BLANK = '＿＿'
const JAPANESE = /[぀-ヿ㐀-鿿]/

const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}/grammar-quiz`)

const bank = ref<Bank | null>(null)
const scores = ref(new Map<number, UnitScore>())
/** Set when opened from a lesson: the quiz of that lesson starts at once. */
const study = useLessonStudy('grammar')
const loading = ref(true)
const loadError = ref('')

const stage = ref<'pick' | 'quiz' | 'result'>('pick')
const unit = ref<number | null>(null)
const kinds = ref<Kind[]>(['USAGE', 'FORM', 'MATCH'])
const KIND_LABELS: Record<Kind, string> = { USAGE: 'Cách dùng', FORM: 'Chia dạng', MATCH: 'Tổng hợp' }
/** Câu Tổng hợp: ý nghĩa đã chọn cho từng mẫu (theo thứ tự pairs). */
const matchPicks = ref<string[]>([])
const questions = ref<Question[]>([])
const position = ref(0)
const chosen = ref(new Map<string, string>())
const result = ref<Result | null>(null)
const submitting = ref(false)
const submitError = ref('')
const questionHeading = ref<HTMLElement>()
let advanceTimer: ReturnType<typeof setTimeout> | undefined

const units = computed(() => {
  const map = new Map<number, { usage: number; form: number; match: number; grammars: Set<string> }>()
  for (const q of bank.value?.questions ?? []) {
    const entry = map.get(q.unit) ?? { usage: 0, form: 0, match: 0, grammars: new Set<string>() }
    if (q.kind === 'USAGE') entry.usage++
    else if (q.kind === 'FORM') entry.form++
    else entry.match++
    if (q.kind !== 'MATCH') entry.grammars.add(q.grammar)
    map.set(q.unit, entry)
  }
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([value, e]) => ({ value, usage: e.usage, form: e.form, match: e.match, grammars: e.grammars.size }))
})
const selectedUnit = computed(() => units.value.find((entry) => entry.value === unit.value))
const lessonNames = computed(() => new Map((bank.value?.lessons ?? []).map((lesson) => [lesson.unit, lesson.name])))
const bookName = computed(() => (bank.value?.level === 'N3' ? 'TRY! N3' : 'Minna no Nihongo bài 26–50'))
const plannedQuestions = computed(() => {
  const entry = selectedUnit.value
  if (!entry) return 0
  return (
    (kinds.value.includes('USAGE') ? entry.usage : 0) +
    (kinds.value.includes('FORM') ? entry.form : 0) +
    (kinds.value.includes('MATCH') ? entry.match : 0)
  )
})
const current = computed(() => questions.value[position.value])
const currentChoice = computed(() => (current.value ? chosen.value.get(current.value.id) : undefined))
const answered = computed(() => currentChoice.value !== undefined)
const answeredCount = computed(() => chosen.value.size)
const correctSoFar = computed(() => questions.value.filter((q) => chosen.value.get(q.id) === q.answer).length)
const isLast = computed(() => position.value === questions.value.length - 1)
const stacked = computed(() => (current.value?.options ?? []).some((option) => option.length > 14))
const wrongAnswers = computed(() => result.value?.answers.filter((answer) => !answer.correct) ?? [])
const sentenceParts = computed(() => (current.value?.sentence ?? '').split(BLANK))
const isJapanese = (text: string) => JAPANESE.test(text)
const scoreTone = (percent: number) => (percent === 100 ? 'highlight' : percent >= 80 ? 'success' : percent >= 50 ? 'warning' : 'danger')
const fill = (sentence: string, text: string) => sentence.split(BLANK).join(`［${text}］`)
const isMatch = computed(() => current.value?.kind === 'MATCH')
const matchReady = computed(() => !!current.value?.pairs && matchPicks.value.length === current.value.pairs.length && matchPicks.value.every(Boolean))
/** Từng cặp của câu Tổng hợp: nghĩa đã chọn so với nghĩa đúng. */
function matchRows(question: Question | undefined, choice: string | undefined) {
  const picked = choice?.split('\n') ?? []
  return (question?.pairs ?? []).map((pair, i) => ({ ...pair, picked: picked[i] ?? '', right: picked[i] === pair.meaning }))
}
const currentRows = computed(() => matchRows(current.value, currentChoice.value))
const questionById = computed(() => new Map(questions.value.map((q) => [q.id, q])))
function resetMatch() {
  matchPicks.value = (current.value?.pairs ?? []).map(() => '')
}
function checkMatch() {
  if (!current.value || answered.value || !matchReady.value) return
  // Câu Tổng hợp không tự chuyển: người học cần xem lại từng cặp.
  chosen.value = new Map(chosen.value).set(current.value.id, matchPicks.value.join('\n'))
}

function cancelAdvance() {
  clearTimeout(advanceTimer)
  advanceTimer = undefined
}
async function load() {
  loading.value = true
  loadError.value = ''
  let direct = false
  try {
    const response = await gatewayUrl.get<Bank>(base.value)
    bank.value = response.data
    const asked = await study.askedUnit()
    direct = unit.value === null && response.data.questions.some((question) => question.unit === asked)
    unit.value ??= direct ? asked : response.data.questions[0]?.unit ?? null
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status
    loadError.value =
      status === 403
        ? 'Bạn cần khóa học còn hạn để làm bài kiểm tra ngữ pháp.'
        : status === 404
          ? 'Bài kiểm tra ngữ pháp hiện có cho khóa N4 (Minna no Nihongo) và N3 (TRY! N3).'
          : 'Không tải được bài kiểm tra. Kiểm tra kết nối rồi thử lại.'
  } finally {
    loading.value = false
  }
  if (direct) void start()
  if (bank.value) void loadScores()
}
async function loadScores() {
  try {
    const response = await gatewayUrl.get<{ units: UnitScore[] }>(`${base.value}/summary`)
    scores.value = new Map((response.data.units ?? []).map((score) => [score.unit, score]))
  } catch {
    // Điểm cũ chỉ để tham khảo: không tải được thì vẫn cho làm bài.
  }
}
function toggleKind(kind: Kind) {
  kinds.value = kinds.value.includes(kind) ? kinds.value.filter((k) => k !== kind) : [...kinds.value, kind]
}
async function start() {
  cancelAdvance()
  if (!bank.value || unit.value === null || !plannedQuestions.value) return
  const picked = bank.value.questions
    .filter((q) => q.unit === unit.value && kinds.value.includes(q.kind))
    .map((q) => ({ ...q, options: shuffle(q.options) }))
  // Câu Tổng hợp luôn ở cuối bài, sau khi đã ôn từng mẫu.
  questions.value = [...shuffle(picked.filter((q) => q.kind !== 'MATCH')), ...picked.filter((q) => q.kind === 'MATCH')]
  position.value = 0
  resetMatch()
  chosen.value = new Map()
  result.value = null
  submitError.value = ''
  stage.value = 'quiz'
  await nextTick()
  questionHeading.value?.focus()
}
function choose(option: string) {
  if (!current.value || answered.value || isMatch.value) return
  chosen.value = new Map(chosen.value).set(current.value.id, option)
  cancelAdvance()
  if (option === current.value.answer) {
    advanceTimer = setTimeout(() => {
      advanceTimer = undefined
      if (stage.value === 'quiz') void next()
    }, AUTO_ADVANCE_MS)
  }
}
async function next() {
  cancelAdvance()
  if (!answered.value || submitting.value) return
  if (isLast.value) return submit()
  position.value++
  resetMatch()
  await nextTick()
  questionHeading.value?.focus()
}
async function submit() {
  if (!unit.value || submitting.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const answers = questions.value.filter((q) => chosen.value.has(q.id)).map((q) => ({ id: q.id, choice: chosen.value.get(q.id) }))
    const response = await gatewayUrl.post<Result>(`${base.value}/attempts`, { unit: unit.value, answers })
    result.value = response.data
    stage.value = 'result'
    void loadScores()
    void checkUnit(Number(courseId.value), unit.value)
    void study.refresh()
  } catch {
    submitError.value = 'Chưa lưu được kết quả. Bài làm vẫn còn đây, bấm "Nộp lại" để thử lại.'
  } finally {
    submitting.value = false
  }
}
function backToLessons() {
  cancelAdvance()
  stage.value = 'pick'
  questions.value = []
  result.value = null
}
function onKey(event: KeyboardEvent) {
  if (stage.value !== 'quiz' || !current.value) return
  const target = event.target as HTMLElement | null
  if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
  const index = Number(event.key) - 1
  if (isMatch.value) {
    if (event.key === 'Enter' && answered.value && target?.tagName !== 'BUTTON') {
      event.preventDefault()
      void next()
    }
    return
  }
  if (index >= 0 && index < current.value.options.length) {
    event.preventDefault()
    choose(current.value.options[index]!)
  } else if (event.key === 'Enter' && answered.value && target?.tagName !== 'BUTTON') {
    event.preventDefault()
    void next()
  }
}
onMounted(() => {
  void load()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  cancelAdvance()
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page quiz-page">
    <header class="study-hero character-art art-nam-cung-uyen art-compact">
      <p class="study-eyebrow">{{ bank ? `Khóa học ${bank.level} · Ngữ pháp ${bookName}` : 'Ngữ pháp' }}</p>
      <h1>Kiểm tra ngữ pháp theo bài</h1>
      <p v-if="!study.lesson.value">Mẫu ngữ pháp dùng để làm gì và chia thế nào cho đúng. Rê chuột hoặc chạm vào chữ Hán để xem hiragana và âm Hán Việt. Điểm được lưu lại cho từng bài.</p>
      <JapaneseReadingToggle v-if="bank" class="reading-toggle" :meaning="false" />
    </header>
    <LessonStudyBar :study="study" />

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải bài kiểm tra…</section>
    <section v-else-if="loadError" class="study-panel quiz-section">
      <p class="study-error" role="alert">{{ loadError }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="load">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <template v-else-if="bank">
      <!-- Chọn bài -->
      <section v-if="stage === 'pick'" class="study-panel quiz-section pick-section" aria-labelledby="pick-title">
        <div class="pick-heading">
          <h2 id="pick-title">Chọn bài kiểm tra</h2>
          <span class="hint">{{ units.length }} bài · chọn một bài rồi bấm Bắt đầu</span>
        </div>
        <ul class="lesson-grid">
          <li v-for="entry in units" :key="entry.value">
            <button
              type="button"
              class="lesson-tile"
              :class="{ selected: unit === entry.value }"
              :aria-pressed="unit === entry.value"
              @click="unit = entry.value"
            >
              <strong>Bài {{ entry.value }}</strong>
              <span v-if="lessonNames.get(entry.value)" class="lesson-name" :title="lessonNames.get(entry.value)">{{ lessonNames.get(entry.value) }}</span>
              <span class="lesson-words">{{ entry.grammars }} mẫu · {{ entry.usage + entry.form + entry.match }} câu</span>
              <span v-if="scores.get(entry.value)" class="study-badge" :class="scoreTone(scores.get(entry.value)!.bestPercent)">
                Cao nhất {{ scores.get(entry.value)!.bestPercent }}%
              </span>
              <span v-else class="lesson-new">Chưa làm</span>
            </button>
          </li>
        </ul>

        <div class="start-bar" role="group" aria-label="Thiết lập bài kiểm tra">
          <div class="start-row">
            <button class="study-button" type="button" :disabled="!plannedQuestions" @click="start">Bắt đầu kiểm tra</button>
            <p v-if="!kinds.length" class="hint" role="alert">Chọn ít nhất một dạng câu hỏi.</p>
            <p v-else-if="selectedUnit" class="hint">
              Bài {{ selectedUnit.value }}<template v-if="lessonNames.get(selectedUnit.value)"> · {{ lessonNames.get(selectedUnit.value) }}</template> · {{ plannedQuestions }} câu
              <template v-if="scores.get(selectedUnit.value)"> · đã làm {{ scores.get(selectedUnit.value)!.attempts }} lần</template>
            </p>
          </div>
          <fieldset class="kind-picker">
            <legend>Dạng câu</legend>
            <label><input type="checkbox" :checked="kinds.includes('USAGE')" @change="toggleKind('USAGE')" /> Cách dùng</label>
            <label><input type="checkbox" :checked="kinds.includes('FORM')" @change="toggleKind('FORM')" /> Chia dạng</label>
            <label><input type="checkbox" :checked="kinds.includes('MATCH')" @change="toggleKind('MATCH')" /> Tổng hợp</label>
          </fieldset>
        </div>
      </section>

      <!-- Làm bài -->
      <section v-else-if="stage === 'quiz' && current" class="study-panel quiz-section" aria-labelledby="question-title">
        <div class="quiz-meta">
          <span>Bài {{ unit }} · {{ KIND_LABELS[current.kind] }}</span>
          <span>Câu {{ position + 1 }} / {{ questions.length }}</span>
          <span>Đúng {{ correctSoFar }} / {{ answeredCount }}</span>
        </div>
        <div class="study-progress" role="progressbar" :aria-valuenow="answeredCount" aria-valuemin="0" :aria-valuemax="questions.length" aria-label="Tiến độ bài kiểm tra">
          <span :style="{ width: `${(answeredCount / questions.length) * 100}%` }"></span>
        </div>

        <div class="grammar-prompt">
          <p id="question-title" ref="questionHeading" class="grammar-question" tabindex="-1">{{ current.prompt }}</p>
          <p v-if="current.sentence" class="grammar-sentence" lang="ja">
            <template v-for="(part, i) in sentenceParts" :key="i">
              <JapaneseText :text="part" />
              <span
                v-if="i < sentenceParts.length - 1"
                class="blank"
                :class="{ filled: answered, right: answered && currentChoice === current.answer, missed: answered && currentChoice !== current.answer }"
                :aria-label="answered ? `Đáp án: ${current.answer}` : 'Chỗ trống'"
              ><JapaneseText v-if="answered" :text="current.answer" /></span>
            </template>
          </p>
        </div>

        <ol v-if="isMatch" class="match-list">
          <li v-for="(row, i) in currentRows" :key="row.pattern" class="match-row" :class="{ right: answered && row.right, missed: answered && !row.right }">
            <span class="match-pattern"><JapaneseText :text="row.pattern" /></span>
            <select
              v-if="!answered"
              v-model="matchPicks[i]"
              class="match-select"
              :aria-label="`Ý nghĩa của ${row.pattern}`"
            >
              <option value="" disabled>Chọn ý nghĩa…</option>
              <option v-for="meaning in current.options" :key="meaning" :value="meaning">{{ meaning }}</option>
            </select>
            <span v-else class="match-result">
              <i class="bi" :class="row.right ? 'bi-check-circle-fill' : 'bi-x-circle-fill'" aria-hidden="true"></i>
              <span>{{ row.right ? row.meaning : row.picked }}</span>
              <span v-if="!row.right" class="match-expected">Đúng: {{ row.meaning }}</span>
            </span>
          </li>
        </ol>
        <ol v-else class="options" :class="{ stacked }">
          <li v-for="(option, i) in current.options" :key="option">
            <button
              type="button"
              class="option"
              :class="{ correct: answered && option === current.answer, wrong: currentChoice === option && option !== current.answer }"
              :disabled="answered"
              :lang="isJapanese(option) ? 'ja' : undefined"
              @click="choose(option)"
            >
              <kbd aria-hidden="true">{{ i + 1 }}</kbd><span class="option-text"><JapaneseText v-if="isJapanese(option)" :text="option" /><template v-else>{{ option }}</template></span>
              <i v-if="answered && option === current.answer" class="bi bi-check-circle-fill" aria-hidden="true"></i>
              <i v-else-if="currentChoice === option" class="bi bi-x-circle-fill" aria-hidden="true"></i>
            </button>
          </li>
        </ol>

        <div v-if="answered" class="explanation" :class="currentChoice === current.answer ? 'is-correct' : 'is-wrong'" role="status">
          <p class="verdict">
            {{ currentChoice === current.answer ? 'Chính xác.' : isMatch ? `Đúng ${currentRows.filter((r) => r.right).length} / ${currentRows.length} cặp.` : 'Chưa đúng.' }}
          </p>
          <p v-if="!isMatch" class="grammar-name"><JapaneseText :text="current.grammar" /></p>
          <p v-if="!isMatch">{{ current.explanation }}</p>
          <p v-else>Câu Tổng hợp chỉ tính đúng khi ghép đúng tất cả các cặp.</p>
        </div>
        <p v-if="submitError" class="study-error" role="alert">{{ submitError }}</p>

        <div class="study-actions quiz-actions">
          <RouterLink v-if="study.back.value" class="study-button ghost" :to="study.back.value">Thoát về bài học</RouterLink>
          <button v-else class="study-button ghost" type="button" @click="backToLessons">Thoát bài</button>
          <button v-if="isMatch && !answered" class="study-button" type="button" :disabled="!matchReady" @click="checkMatch">Kiểm tra</button>
          <button v-if="answered" class="study-button" type="button" :disabled="submitting" @click="submitError ? submit() : next()">
            {{ submitting ? 'Đang chấm…' : submitError ? 'Nộp lại' : isLast ? 'Nộp bài' : 'Câu tiếp' }}
          </button>
          <span v-else-if="!isMatch" class="hint">Bấm phím 1–4 để chọn nhanh</span>
        </div>
      </section>

      <!-- Kết quả -->
      <section v-else-if="stage === 'result' && result" class="study-panel quiz-section" aria-labelledby="result-title">
        <h2 id="result-title">Kết quả Bài {{ result.unit }}</h2>
        <div class="score">
          <strong class="score-number">{{ result.percent }}%</strong>
          <div>
            <p>Đúng {{ result.correct }} / {{ result.total }} câu</p>
            <p v-if="result.newBest" class="study-badge highlight">Điểm cao nhất mới</p>
            <p v-else class="hint">Điểm cao nhất của bài: {{ result.bestPercent }}%</p>
          </div>
        </div>

        <LessonNextStep :study="study" />

        <template v-if="wrongAnswers.length">
          <h3>Các câu cần xem lại</h3>
          <ul class="review-list">
            <li v-for="answer in wrongAnswers" :key="answer.id" class="review-item">
              <p class="grammar-name"><JapaneseText :text="answer.grammar" /></p>
              <p class="review-prompt">{{ answer.prompt }}</p>
              <p v-if="answer.sentence" class="review-sentence"><JapaneseText :text="fill(answer.sentence, answer.expected)" /></p>
              <ul v-if="answer.kind === 'MATCH'" class="match-review">
                <li v-for="row in matchRows(questionById.get(answer.id), answer.choice)" :key="row.pattern" :class="row.right ? 'right' : 'missed'">
                  <span class="match-pattern"><JapaneseText :text="row.pattern" /></span>
                  <span>{{ row.meaning }}</span>
                  <span v-if="!row.right" class="chosen">Bạn chọn: {{ row.picked || '—' }}</span>
                </li>
              </ul>
              <dl v-else>
                <dt>Bạn chọn</dt><dd class="chosen" :lang="isJapanese(answer.choice) ? 'ja' : undefined"><JapaneseText v-if="isJapanese(answer.choice)" :text="answer.choice" /><template v-else>{{ answer.choice || '—' }}</template></dd>
                <dt>Đáp án đúng</dt><dd class="expected" :lang="isJapanese(answer.expected) ? 'ja' : undefined"><JapaneseText v-if="isJapanese(answer.expected)" :text="answer.expected" /><template v-else>{{ answer.expected }}</template></dd>
              </dl>
              <p v-if="answer.kind !== 'MATCH'" class="review-why">{{ answer.explanation }}</p>
            </li>
          </ul>
        </template>
        <p v-else class="hint">Bạn trả lời đúng tất cả các câu.</p>

        <div class="study-actions">
          <button class="study-button" :class="{ secondary: study.lesson.value }" type="button" @click="start">Làm lại bài này</button>
          <button class="study-button secondary" type="button" @click="backToLessons">Chọn bài khác</button>
          <RouterLink class="study-button ghost" :to="`/course/${courseId}/books`">Xem lại giáo trình</RouterLink>
        </div>
      </section>

      <RouterLink v-if="!study.lesson.value" class="back-link" :to="`/course/${courseId}/books`">← Quay lại khóa học</RouterLink>
    </template>
  </main>
</template>

<style scoped>
.quiz-section { margin-top: 20px; }
.quiz-section h2 { margin-bottom: 16px; }
.quiz-section h3 { margin: 22px 0 10px; font-size: 16px; font-weight: 650; color: var(--text-strong); }
.quiz-page .study-hero { padding: 20px 24px; }
.quiz-page .study-hero h1 { font-size: clamp(22px, 2.6vw, 28px); }
.pick-section { padding-bottom: 0; }
.pick-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; margin-bottom: 14px; }
.pick-heading h2 { margin: 0 !important; }
.lesson-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; margin: 0; padding: 0; list-style: none; }
.lesson-tile { display: grid; gap: 2px; justify-items: start; align-content: start; width: 100%; min-height: 74px; padding: 9px 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--text-body); text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.lesson-tile:hover { border-color: var(--jade); background: var(--surface-2); }
.lesson-tile.selected { border-color: var(--jade); background: var(--jade-wash); box-shadow: inset 0 0 0 1px var(--jade); }
.lesson-tile strong { font-size: 15px; color: var(--text-strong); }
.lesson-words { font-size: 12px; color: var(--text-soft); }
.lesson-name { display: -webkit-box; max-width: 100%; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 12px; line-height: 1.4; color: var(--text-body); }
.reading-toggle { margin-top: 12px; }
.lesson-tile .study-badge { margin-top: 2px; padding: 2px 8px; font-size: 11px; }
.lesson-new { margin-top: 2px; font-size: 12px; color: var(--text-soft); }
.start-bar { position: sticky; bottom: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; margin: 16px -22px 0; padding: 12px 84px calc(12px + env(safe-area-inset-bottom)) 22px; border-top: 1px solid var(--line); border-radius: 0 0 12px 12px; background: rgb(var(--surface-rgb) / 97%); box-shadow: 0 -6px 18px rgb(0 0 0 / 18%); }
.kind-picker { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 0; padding: 0; border: 0; min-width: 0; }
.kind-picker legend { float: left; margin: 0 4px 0 0; padding: 0; width: auto; font-size: 13px; font-weight: 600; color: var(--text-body); }
.kind-picker label { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; cursor: pointer; }
.kind-picker input { width: 18px; height: 18px; accent-color: var(--jade); }
.start-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0; }
.hint { margin: 0; color: var(--text-soft); font-size: 13px; }
.quiz-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-bottom: 8px; color: var(--text-soft); font-size: 13px; font-variant-numeric: tabular-nums; }
.grammar-prompt { padding: 24px 4px 20px; }
.grammar-question { margin: 0 0 14px; color: var(--text-strong); font-size: 16px; font-weight: 600; line-height: 1.55; outline: none; }
.grammar-sentence { margin: 0; padding: 16px 18px; border-radius: 10px; background: var(--surface-2); font-family: var(--learn-jp-font); font-size: clamp(19px, 2.6vw, 24px); font-weight: 500; line-height: 1.9; color: var(--learn-jp-ink); overflow-wrap: anywhere; }
.blank { display: inline-block; min-width: 4.5em; margin: 0 .2em; padding: 0 .35em; border-bottom: 2px solid var(--jade); text-align: center; line-height: 1.5; vertical-align: baseline; }
.blank.right { border-color: var(--moss); background: var(--moss-wash); color: var(--moss); border-radius: 4px 4px 0 0; }
.blank.missed { border-color: var(--crimson); background: var(--gold-wash); color: var(--text-strong); border-radius: 4px 4px 0 0; }
.options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.options.stacked { grid-template-columns: minmax(0, 1fr); }
.option { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 54px; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--text-strong); font-size: 15px; line-height: 1.5; text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.option[lang='ja'] { font-family: var(--learn-jp-font); font-size: 17px; }
.option:hover:not(:disabled) { border-color: var(--jade); background: var(--surface-2); }
.option:disabled { cursor: default; opacity: 1; }
.option .option-text { flex: 1; overflow-wrap: anywhere; }
.option kbd { display: grid; place-items: center; flex-shrink: 0; width: 26px; height: 26px; border-radius: 6px; background: var(--jade-wash); color: var(--jade); font: 600 12px var(--font-ui, inherit); box-shadow: none; }
.option.correct { border-color: var(--moss); background: var(--moss-wash); color: var(--moss); }
.option.correct kbd { background: var(--moss-fill); color: var(--text-strong); }
.option.wrong { border-color: var(--crimson); background: var(--crimson-wash); color: var(--crimson); }
.option.wrong kbd { background: var(--crimson-fill); color: var(--text-strong); }
.option i { font-size: 18px; }
.match-list, .match-review { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.match-row { display: grid; grid-template-columns: minmax(140px, 2fr) minmax(0, 3fr); align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.match-row.right { border-color: var(--moss-line); background: var(--moss-wash); }
.match-row.missed { border-color: var(--crimson-line); background: var(--surface-2); }
.match-pattern { font-family: var(--learn-jp-font); font-size: 17px; font-weight: 500; color: var(--learn-jp-ink); overflow-wrap: anywhere; }
.match-select { width: 100%; min-height: 42px; padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); color: var(--text-strong); font: inherit; font-size: 14px; }
.match-select:focus { outline: none; border-color: var(--jade); box-shadow: 0 0 0 3px rgb(var(--jade-rgb) / 28%); }
.match-result { display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; align-items: center; font-size: 14px; }
.match-row.right .match-result { color: var(--moss); }
.match-row.missed .match-result { color: var(--crimson); }
.match-expected { grid-column: 2; color: var(--moss); font-weight: 600; }
.match-review li { display: grid; gap: 2px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); font-size: 14px; }
.match-review li.missed { background: var(--surface-2); }
.match-review .chosen { color: var(--crimson); font-size: 13px; }
.explanation { margin: 16px 0 0; padding: 14px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.explanation p { margin: 0; line-height: 1.6; }
.explanation .verdict { margin-bottom: 4px; font-weight: 650; }
.explanation.is-correct { border-color: var(--moss-line); background: var(--moss-wash); }
.explanation.is-correct .verdict { color: var(--moss); }
.explanation.is-wrong { border-color: var(--crimson-line); background: var(--surface-2); }
.explanation.is-wrong .verdict { color: var(--crimson); }
.grammar-name { margin: 0 0 4px; font-family: var(--learn-jp-font); font-size: 14px; font-weight: 500; color: var(--jade); }
.quiz-actions { justify-content: space-between; align-items: center; margin-top: 18px; }
.score { display: flex; align-items: center; gap: 20px; padding: 6px 0 4px; }
.score p { margin: 0 0 6px; font-size: 15px; }
.score-number { font-size: 56px; font-weight: 700; line-height: 1; letter-spacing: -.03em; color: var(--jade); font-variant-numeric: tabular-nums; }
.review-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.review-item { padding: 14px 16px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.review-item p { margin: 0; }
.review-prompt { color: var(--text-body); font-size: 14px; }
.review-sentence { margin-top: 6px !important; font-family: var(--learn-jp-font); font-size: 18px; color: var(--learn-jp-ink); }
.review-item dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; margin: 10px 0 8px; font-size: 14px; }
.review-item dt { color: var(--text-soft); font-weight: 500; }
.review-item dd { margin: 0; overflow-wrap: anywhere; }
.review-item dd[lang='ja'] { font-family: var(--learn-jp-font); font-size: 16px; }
.review-item .chosen { color: var(--crimson); }
.review-item .expected { color: var(--moss); font-weight: 600; }
.review-why { color: var(--text-soft); font-size: 14px; line-height: 1.6; }
.back-link { display: inline-flex; margin-top: 18px; color: var(--jade); font-size: 14px; font-weight: 600; }
@media (max-width: 600px) {
  .options { grid-template-columns: minmax(0, 1fr); }
  .match-row { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .lesson-grid { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  .start-bar { margin: 16px -18px 0; padding: 10px 76px calc(10px + env(safe-area-inset-bottom)) 18px; }
  .start-row { width: 100%; }
  .start-row .study-button { flex: 1 0 auto; }
  .score-number { font-size: 44px; }
}
@media (prefers-reduced-motion: reduce) { .lesson-tile, .option { transition: none; } }
</style>
