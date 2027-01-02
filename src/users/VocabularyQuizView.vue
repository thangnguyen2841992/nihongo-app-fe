<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { checkUnit } from '@/services/milestones'
import { useLessonStudy } from '@/services/lessonStudy'
import LessonStudyBar from './LessonStudyBar.vue'
import LessonNextStep from './LessonNextStep.vue'
import { gatewayUrl } from '@/api/authApi'
import { buildQuiz, hasReading, ROUND_SIZE, type QuizCard, type QuizItem, type QuizKind, type QuizRound } from './vocabularyQuiz'
import './studyPages.css'
import JapaneseText from '@/components/common/JapaneseText.vue'
import JapaneseReadingToggle from '@/components/common/JapaneseReadingToggle.vue'

interface Deck { id: string; title: string; level: string; totalCards: number; cards: QuizCard[] }
interface UnitScore { unit: number; attempts: number; bestPercent: number; lastSubmittedAt: string | null }
interface Graded { number: number; kind: QuizKind; word: string; choice: string; expected: string; correct: boolean }
interface Result { attemptId: number; unit: number; total: number; correct: number; percent: number; bestPercent: number; newBest: boolean; answers: Graded[] }

const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}`)

const deck = ref<Deck | null>(null)
const scores = ref(new Map<number, UnitScore>())
/** Set when opened from a lesson: the quiz of that lesson starts at once. */
const study = useLessonStudy('vocabulary')
const loading = ref(true)
const loadError = ref('')

const stage = ref<'pick' | 'quiz' | 'result'>('pick')
const unit = ref<number | null>(null)
const kinds = ref<QuizKind[]>(['MEANING', 'READING'])
const rounds = ref<QuizRound[]>([])
const position = ref(0)
/** Word → the answer picked for it. The first pick counts; the right one is shown at once. */
const chosen = ref(new Map<string, string>())
/** The word being matched, when the learner does not follow the order. */
const picked = ref<string | null>(null)
const result = ref<Result | null>(null)
const submitting = ref(false)
const submitError = ref('')
const questionHeading = ref<HTMLElement>()
/** Thời gian xem lại trước khi tự sang lượt tiếp khi ghép đúng hết. Có từ sai thì dừng để xem đáp án. */
const AUTO_ADVANCE_MS = 1000
let advanceTimer: ReturnType<typeof setTimeout> | undefined
function cancelAdvance() {
  clearTimeout(advanceTimer)
  advanceTimer = undefined
}

const units = computed(() => {
  const counts = new Map<number, { words: number; readings: number }>()
  for (const card of deck.value?.cards ?? []) {
    const entry = counts.get(card.unit) ?? { words: 0, readings: 0 }
    entry.words++
    if (hasReading(card)) entry.readings++
    counts.set(card.unit, entry)
  }
  return [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([value, count]) => ({ value, ...count }))
})
const unitLabel = (value: number) => (deck.value?.level === 'N3' ? `Unit ${value}` : `Bài ${value}`)
const selectedUnit = computed(() => units.value.find((entry) => entry.value === unit.value))
const plannedWords = computed(() => {
  const entry = selectedUnit.value
  if (!entry) return 0
  return kinds.value.includes('MEANING') ? entry.words : kinds.value.includes('READING') ? entry.readings : 0
})
const current = computed(() => rounds.value[position.value])
const words = computed(() => rounds.value.flatMap((round) => round.items))
const choiceOf = (item: QuizItem) => chosen.value.get(item.id)
const isRight = (item: QuizItem) => choiceOf(item) === item.answer
const open = computed(() => current.value?.items.filter((item) => choiceOf(item) === undefined) ?? [])
const active = computed(() => open.value.find((item) => item.id === picked.value) ?? open.value[0])
const roundDone = computed(() => !!current.value && !open.value.length)
/** Options already matched to their word in this round. */
const used = computed(() => new Set(current.value?.items.filter((item) => choiceOf(item) !== undefined).map((item) => item.answer)))
const missed = computed(() => current.value?.items.filter((item) => choiceOf(item) !== undefined && !isRight(item)) ?? [])
const answeredCount = computed(() => chosen.value.size)
const correctSoFar = computed(() => words.value.filter(isRight).length)
const isLast = computed(() => position.value === rounds.value.length - 1)
const wrongAnswers = computed(() => result.value?.answers.filter((answer) => !answer.correct) ?? [])
const scoreTone = (percent: number) => (percent === 100 ? 'highlight' : percent >= 80 ? 'success' : percent >= 50 ? 'warning' : 'danger')

async function load() {
  loading.value = true
  loadError.value = ''
  let direct = false
  try {
    const response = await gatewayUrl.get<Deck>(`${base.value}/vocabulary-deck`)
    deck.value = response.data
    const asked = await study.askedUnit()
    direct = unit.value === null && response.data.cards.some((card) => card.unit === asked)
    unit.value ??= direct ? asked : response.data.cards[0]?.unit ?? null
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status
    loadError.value =
      status === 403
        ? 'Bạn cần khóa học còn hạn để làm bài kiểm tra từ vựng.'
        : status === 404
          ? 'Khóa học này chưa có bộ từ vựng để kiểm tra.'
          : 'Không tải được bộ từ vựng. Kiểm tra kết nối rồi thử lại.'
  } finally {
    loading.value = false
  }
  if (direct) void start()
  if (deck.value) void loadScores()
}
async function loadScores() {
  try {
    const response = await gatewayUrl.get<{ units: UnitScore[] }>(`${base.value}/vocabulary-quiz/summary`)
    scores.value = new Map((response.data.units ?? []).map((score) => [score.unit, score]))
  } catch {
    // Điểm cũ chỉ để tham khảo: không tải được thì vẫn cho làm bài.
  }
}

function toggleKind(kind: QuizKind) {
  kinds.value = kinds.value.includes(kind) ? kinds.value.filter((k) => k !== kind) : [...kinds.value, kind]
}
async function start() {
  cancelAdvance()
  if (!deck.value || unit.value === null || !plannedWords.value) return
  rounds.value = buildQuiz(deck.value.cards, unit.value, kinds.value)
  position.value = 0
  picked.value = null
  chosen.value = new Map()
  result.value = null
  submitError.value = ''
  stage.value = 'quiz'
  await nextTick()
  questionHeading.value?.focus()
}
function choose(option: string) {
  const item = active.value
  if (!current.value || !item || used.value.has(option)) return
  chosen.value = new Map(chosen.value).set(item.id, option)
  picked.value = null
  cancelAdvance()
  if (!roundDone.value || missed.value.length) return
  advanceTimer = setTimeout(() => {
    advanceTimer = undefined
    if (stage.value === 'quiz') void next()
  }, AUTO_ADVANCE_MS)
}
async function next() {
  cancelAdvance()
  if (!roundDone.value || submitting.value) return
  if (isLast.value) return submit()
  position.value++
  await nextTick()
  questionHeading.value?.focus()
}
async function submit() {
  if (!unit.value || submitting.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const answers = words.value.map((item) => ({ number: item.number, kind: item.kind, choice: choiceOf(item) }))
    const response = await gatewayUrl.post<Result>(`${base.value}/vocabulary-quiz/attempts`, { unit: unit.value, answers })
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
  rounds.value = []
  result.value = null
}
function onKey(event: KeyboardEvent) {
  if (stage.value !== 'quiz' || !current.value) return
  const target = event.target as HTMLElement | null
  if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
  const index = Number(event.key) - 1
  if (index >= 0 && index < current.value.options.length) {
    event.preventDefault()
    choose(current.value.options[index]!)
  } else if (event.key === 'Enter' && roundDone.value && target?.tagName !== 'BUTTON') {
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
  <main class="study-page quiz-page" :class="{ playing: stage === 'quiz' }">
    <header class="study-hero character-art art-nam-cung-uyen art-compact">
      <p class="study-eyebrow">{{ deck ? `Khóa học ${deck.level} · Từ vựng` : 'Từ vựng' }}</p>
      <h1>Kiểm tra từ vựng theo bài</h1>
      <p v-if="!study.lesson.value">Chọn một bài, ghép mỗi từ với nghĩa hoặc cách đọc của nó, mỗi từ một lần. Ghép xong, rê chuột hoặc chạm vào chữ Hán để xem hiragana và âm Hán Việt. Điểm được lưu lại để bạn theo dõi tiến bộ của từng bài.</p>
      <JapaneseReadingToggle v-if="deck" class="reading-toggle" :meaning="false" />
    </header>
    <LessonStudyBar :study="study" />

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải bộ từ vựng…</section>
    <section v-else-if="loadError" class="study-panel quiz-section">
      <p class="study-error" role="alert">{{ loadError }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="load">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <template v-else-if="deck">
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
              <strong>{{ unitLabel(entry.value) }}</strong>
              <span class="lesson-words">{{ entry.words }} từ</span>
              <span v-if="scores.get(entry.value)" class="study-badge" :class="scoreTone(scores.get(entry.value)!.bestPercent)">
                Cao nhất {{ scores.get(entry.value)!.bestPercent }}%
              </span>
              <span v-else class="lesson-new">Chưa làm</span>
            </button>
          </li>
        </ul>

        <div class="start-bar" role="group" aria-label="Thiết lập bài kiểm tra">
          <div class="start-row">
            <button class="study-button" type="button" :disabled="!plannedWords" @click="start">Bắt đầu kiểm tra</button>
            <p v-if="!kinds.length" class="hint" role="alert">Chọn ít nhất một dạng ghép.</p>
            <p v-else-if="selectedUnit" class="hint">
              {{ unitLabel(selectedUnit.value) }} · {{ plannedWords }} từ, ghép khoảng {{ Math.ceil(plannedWords / ROUND_SIZE) }} lượt
              <template v-if="scores.get(selectedUnit.value)"> · đã làm {{ scores.get(selectedUnit.value)!.attempts }} lần</template>
            </p>
          </div>
          <fieldset class="kind-picker">
            <legend>Dạng ghép</legend>
            <label><input type="checkbox" :checked="kinds.includes('MEANING')" @change="toggleKind('MEANING')" /> Nhật → nghĩa Việt</label>
            <label><input type="checkbox" :checked="kinds.includes('READING')" @change="toggleKind('READING')" /> Kanji → cách đọc</label>
          </fieldset>
        </div>
      </section>

      <!-- Làm bài -->
      <section v-else-if="stage === 'quiz' && current" class="study-panel quiz-section" aria-labelledby="question-title">
        <div class="quiz-meta">
          <span>{{ unitLabel(unit!) }}</span>
          <span>Lượt {{ position + 1 }} / {{ rounds.length }}</span>
          <span>Đúng {{ correctSoFar }} / {{ answeredCount }} từ</span>
        </div>
        <div class="study-progress" role="progressbar" :aria-valuenow="answeredCount" aria-valuemin="0" :aria-valuemax="words.length" aria-label="Tiến độ bài kiểm tra">
          <span :style="{ width: `${(answeredCount / words.length) * 100}%` }"></span>
        </div>

        <p id="question-title" ref="questionHeading" class="round-title" tabindex="-1">
          {{ current.kind === 'MEANING' ? 'Ghép từ với nghĩa' : 'Ghép từ với cách đọc' }}
          <span class="hint">Chọn từ bên trái rồi chọn {{ current.kind === 'MEANING' ? 'nghĩa' : 'cách đọc' }} bên phải. Có ô thừa.</span>
        </p>
        <div class="match">
          <ol class="match-words" aria-label="Từ cần ghép">
            <li v-for="item in current.items" :key="item.id">
              <button v-if="choiceOf(item) === undefined" type="button" class="match-word" :class="{ active: active?.id === item.id }" :aria-pressed="active?.id === item.id" @click="picked = item.id">
                <span lang="ja">{{ item.word }}</span>
              </button>
              <!-- Cách đọc chỉ hiện sau khi ghép: trước đó hiragana / Hán Việt sẽ lộ đáp án. -->
              <div v-else class="match-word done" :class="isRight(item) ? 'correct' : 'wrong'">
                <JapaneseText :text="item.word" />
                <small :lang="item.kind === 'READING' ? 'ja' : undefined"><i class="bi" :class="isRight(item) ? 'bi-check-lg' : 'bi-x-lg'" :aria-label="isRight(item) ? 'Đúng' : 'Sai, đáp án là'"></i> {{ item.answer }}</small>
                <small v-if="roundDone && item.kind === 'MEANING' && item.reading" lang="ja">{{ item.reading }}</small>
                <small v-if="roundDone && item.sinoVietnamese">{{ item.sinoVietnamese }}</small>
              </div>
            </li>
          </ol>
          <ol class="match-options" :aria-label="current.kind === 'MEANING' ? 'Nghĩa' : 'Cách đọc'">
            <li v-for="(option, i) in current.options" :key="option">
              <button type="button" class="option" :disabled="used.has(option) || roundDone" :lang="current.kind === 'READING' ? 'ja' : undefined" @click="choose(option)">
                <kbd aria-hidden="true">{{ i + 1 }}</kbd><span>{{ option }}</span>
              </button>
            </li>
          </ol>
        </div>

        <p v-if="roundDone" class="feedback" :class="missed.length ? 'is-wrong' : 'is-correct'" role="status">
          {{ missed.length ? `Sai ${missed.length} từ. Xem lại đáp án rồi bấm tiếp.` : 'Đúng hết.' }}
        </p>
        <p v-if="submitError" class="study-error" role="alert">{{ submitError }}</p>

        <div class="study-actions quiz-actions">
          <RouterLink v-if="study.back.value" class="study-button ghost" :to="study.back.value">Thoát về bài học</RouterLink>
          <button v-else class="study-button ghost" type="button" @click="backToLessons">Thoát bài</button>
          <button
            v-if="roundDone"
            class="study-button"
            type="button"
            :disabled="submitting"
            @click="submitError ? submit() : next()"
          >
            {{ submitting ? 'Đang chấm…' : submitError ? 'Nộp lại' : isLast ? 'Nộp bài' : 'Lượt tiếp' }}
          </button>
          <span v-else class="hint key-hint">Bấm phím 1–{{ current.options.length }} để chọn nhanh</span>
        </div>
      </section>

      <!-- Kết quả -->
      <section v-else-if="stage === 'result' && result" class="study-panel quiz-section" aria-labelledby="result-title">
        <h2 id="result-title">Kết quả {{ unitLabel(result.unit) }}</h2>
        <div class="score">
          <strong class="score-number">{{ result.percent }}%</strong>
          <div>
            <p>Đúng {{ result.correct }} / {{ result.total }} từ</p>
            <p v-if="result.newBest" class="study-badge highlight">Điểm cao nhất mới</p>
            <p v-else class="hint">Điểm cao nhất của bài: {{ result.bestPercent }}%</p>
          </div>
        </div>

        <LessonNextStep :study="study" />

        <template v-if="wrongAnswers.length">
          <h3>Các từ cần ôn lại</h3>
          <div class="table-scroll">
            <table class="study-table wrong-table">
              <thead><tr><th scope="col">Từ</th><th scope="col">Dạng</th><th scope="col">Bạn chọn</th><th scope="col">Đáp án đúng</th></tr></thead>
              <tbody>
                <tr v-for="answer in wrongAnswers" :key="`${answer.number}:${answer.kind}`">
                  <td class="jp"><JapaneseText :text="answer.word" /></td>
                  <td>{{ answer.kind === 'MEANING' ? 'Nghĩa' : 'Cách đọc' }}</td>
                  <td class="chosen" :lang="answer.kind === 'READING' ? 'ja' : undefined">{{ answer.choice || '—' }}</td>
                  <td class="expected" :lang="answer.kind === 'READING' ? 'ja' : undefined">{{ answer.expected }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
        <p v-else class="hint">Bạn ghép đúng tất cả các từ.</p>

        <div class="study-actions">
          <button class="study-button" :class="{ secondary: study.lesson.value }" type="button" @click="start">Làm lại bài này</button>
          <button class="study-button secondary" type="button" @click="backToLessons">Chọn bài khác</button>
          <RouterLink class="study-button ghost" :to="`/course/${courseId}/vocabulary-flashcards`">Ôn bằng flashcard</RouterLink>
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
.reading-toggle { margin-top: 12px; }
.pick-section { padding-bottom: 0; }
.pick-heading { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; margin-bottom: 14px; }
.pick-heading h2 { margin: 0 !important; }
.lesson-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 8px; margin: 0; padding: 0; list-style: none; }
.lesson-tile { display: grid; gap: 2px; justify-items: start; align-content: start; width: 100%; min-height: 74px; padding: 9px 11px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); color: var(--text-body); text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.lesson-tile:hover { border-color: var(--jade); background: var(--surface-2); }
.lesson-tile.selected { border-color: var(--jade); background: var(--jade-wash); box-shadow: inset 0 0 0 1px var(--jade); }
.lesson-tile strong { font-size: 15px; color: var(--text-strong); }
.lesson-words { font-size: 12px; color: var(--text-soft); }
.lesson-tile .study-badge { margin-top: 2px; padding: 2px 8px; font-size: 11px; }
.lesson-new { margin-top: 2px; font-size: 12px; color: var(--text-soft); }
/* Thanh thiết lập luôn nằm trong tầm mắt: dính đáy màn hình khi lưới bài dài hơn khung nhìn. */
.start-bar { position: sticky; bottom: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 20px; margin: 16px -22px 0; padding: 12px 84px calc(12px + env(safe-area-inset-bottom)) 22px; border-top: 1px solid var(--line); border-radius: 0 0 12px 12px; background: rgb(var(--surface-rgb) / 97%); box-shadow: 0 -6px 18px rgb(0 0 0 / 18%); }
.kind-picker { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin: 0; padding: 0; border: 0; min-width: 0; }
.kind-picker legend { float: left; margin: 0 4px 0 0; padding: 0; width: auto; font-size: 13px; font-weight: 600; color: var(--text-body); }
.kind-picker label { display: inline-flex; align-items: center; gap: 7px; font-size: 14px; cursor: pointer; }
.kind-picker input { width: 18px; height: 18px; accent-color: var(--jade); }
.start-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 0; }
.hint { margin: 0; color: var(--text-soft); font-size: 13px; }
.quiz-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-bottom: 8px; color: var(--text-soft); font-size: 13px; font-variant-numeric: tabular-nums; }
.round-title { margin: 20px 0 12px; color: var(--text-strong); font-size: 17px; font-weight: 650; outline: none; }
.round-title .hint { display: block; margin-top: 4px; font-weight: 400; }
.match { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 16px; align-items: start; }
.match ol { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.match-word { display: grid; align-content: center; gap: 2px; width: 100%; min-height: 56px; padding: 8px 14px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--learn-jp-ink); font-family: var(--learn-jp-font); font-size: 22px; line-height: 1.35; text-align: left; overflow-wrap: anywhere; }
button.match-word { cursor: pointer; }
button.match-word:hover { border-color: var(--jade); }
.match-word.active { border-color: var(--jade); background: var(--jade-wash); box-shadow: inset 0 0 0 1px var(--jade); }
.match-word small { font-size: 14px; line-height: 1.4; color: var(--text-soft); }
.match-word.correct { border-color: var(--moss); }
.match-word.wrong { border-color: var(--crimson); }
.match-word.correct small:first-of-type { color: var(--moss); }
.match-word.wrong small:first-of-type { color: var(--crimson); }
.option { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--text-strong); font-size: 15px; text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.option[lang='ja'] { font-family: var(--learn-jp-font); font-size: 18px; }
.option:hover:not(:disabled) { border-color: var(--jade); background: var(--surface-2); }
.option:disabled { cursor: default; opacity: .4; }
.option span { flex: 1; overflow-wrap: anywhere; }
.option kbd { display: grid; place-items: center; flex-shrink: 0; width: 26px; height: 26px; border-radius: 6px; background: var(--jade-wash); color: var(--jade); font: 600 12px var(--font-ui, inherit); box-shadow: none; }
.feedback { margin: 14px 0 0; font-weight: 600; }
.feedback.is-correct { color: var(--moss); }
.feedback.is-wrong { color: var(--crimson); }
.quiz-actions { justify-content: space-between; align-items: center; margin-top: 18px; }
.score { display: flex; align-items: center; gap: 20px; padding: 6px 0 4px; }
.score p { margin: 0 0 6px; font-size: 15px; }
.score-number { font-size: 56px; font-weight: 700; line-height: 1; letter-spacing: -.03em; color: var(--jade); font-variant-numeric: tabular-nums; }
.table-scroll { overflow-x: auto; }
.wrong-table td { vertical-align: top; }
.wrong-table .jp { font-family: var(--learn-jp-font); font-size: 18px; color: var(--learn-jp-ink); }
.wrong-table .chosen { color: var(--crimson); }
.wrong-table .expected { color: var(--moss); font-weight: 600; }
.back-link { display: inline-flex; margin-top: 18px; color: var(--jade); font-size: 14px; font-weight: 600; }
@media (max-width: 600px) {
  /* The words to match come first on a small screen. */
  .playing .study-hero { display: none; }
  .match { gap: 8px; }
  .match-word, .option { min-height: 52px; padding: 8px 10px; }
  .match-word { font-size: 19px; }
  .option { gap: 0; font-size: 14px; line-height: 1.4; }
  .option[lang='ja'] { font-size: 16px; }
  .option kbd, .key-hint { display: none; }
  .lesson-grid { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }
  /* Chừa chỗ cho nút chat hỗ trợ cố định ở góc phải dưới. */
  .start-bar { margin: 16px -18px 0; padding: 10px 76px calc(10px + env(safe-area-inset-bottom)) 18px; }
  .start-row { width: 100%; }
  .start-row .study-button { flex: 1 0 auto; }
  .score-number { font-size: 44px; }
}
@media (prefers-reduced-motion: reduce) { .lesson-tile, .option { transition: none; } }
</style>
