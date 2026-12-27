<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'
import JapaneseText from '@/components/common/JapaneseText.vue'
import JapaneseReadingToggle from '@/components/common/JapaneseReadingToggle.vue'
import {
  COMBO_START, kindLabel, MODES, QUESTIONS_PER_GAME, rankBadge, seconds, weekLabel,
  type AnswerResult, type GameMode, type GameResult, type Leaderboard, type QuestionView, type Round,
} from './wordGame'

interface Deck { id: string; level: string; cards: { unit: number }[] }
interface Bank { id: string; level: string; questions: { unit: number; kind: string }[] }
interface ModeScore { mode: GameMode; attempts: number; bestScore: number }

/** Time to see the right answer before the next question. */
const FEEDBACK_MS = { correct: 700, wrong: 1500 }

const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}`)

const deck = ref<Deck | null>(null)
const bank = ref<Bank | null>(null)
const grammarError = ref('')
const loading = ref(true)
const loadError = ref('')
const best = ref(new Map<GameMode, ModeScore>())
const board = ref<Leaderboard | null>(null)
const boardLoading = ref(false)
const boardError = ref('')

const stage = ref<'pick' | 'countdown' | 'play' | 'result'>('pick')
const mode = ref<GameMode>('VOCABULARY')
const unit = ref<number | null>(null)
const countdown = ref(3)
const round = ref<Round | null>(null)
const current = ref<QuestionView | null>(null)
const chosen = ref<string | null | undefined>(undefined)
const feedback = ref<AnswerResult | null>(null)
const remainingMs = ref(0)
const score = ref(0)
const streak = ref(0)
const result = ref<GameResult | null>(null)
const busy = ref(false)
const startError = ref('')
/** A request of the round failed: the button retries it (answers are safe to send again). */
const playError = ref('')
let retry: (() => void) | null = null
const canRetry = ref(false)
const questionHeading = ref<HTMLElement>()

let deadline = 0
let frame = 0
let timer: ReturnType<typeof setTimeout> | undefined

const limit = computed(() => current.value?.timeLimitMs ?? round.value?.timeLimitMs ?? 5000)
const answered = computed(() => chosen.value !== undefined)
const levelUnit = computed(() => (deck.value?.level === 'N3' ? 'Unit' : 'Bài'))
const units = computed(() => {
  const source = mode.value === 'GRAMMAR'
    ? (bank.value?.questions ?? []).filter((q) => q.kind === 'USAGE' || q.kind === 'FORM')
    : deck.value?.cards ?? []
  return [...new Set(source.map((item) => item.unit))].sort((a, b) => a - b)
})
const modeAvailable = (value: GameMode) => (value === 'GRAMMAR' ? !!bank.value : !!deck.value)
const modeLabel = computed(() => MODES.find((m) => m.value === mode.value)?.label ?? '')
const wrongAnswers = computed(() => (result.value?.answers ?? []).filter((answer) => !answer.correct))
/**
 * Kanji readings on hover, as in the lessons. Vocabulary and kanji questions ask exactly the reading / Hán Việt (or the
 * meaning, which Hán Việt gives away), so there they appear only once the question is answered; grammar always.
 */
const readingsShown = computed(() => mode.value === 'GRAMMAR' || answered.value)
const meOutsideTop = computed(() => board.value?.me && !board.value.entries.some((entry) => entry.me))

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    deck.value = (await gatewayUrl.get<Deck>(`${base.value}/vocabulary-deck`)).data
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status
    loadError.value = status === 403 ? 'Bạn cần khóa học còn hạn để chơi game ôn tập.'
      : status === 404 ? 'Khóa học này chưa có bộ từ vựng để chơi.'
        : 'Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại.'
  } finally {
    loading.value = false
  }
  if (!deck.value) return
  void loadBest()
  void loadBoard()
  try {
    bank.value = (await gatewayUrl.get<Bank>(`${base.value}/grammar-quiz`)).data
  } catch {
    grammarError.value = 'Khóa học này chưa có câu hỏi ngữ pháp.'
  }
}
async function loadBest() {
  try {
    const response = await gatewayUrl.get<{ modes: ModeScore[] }>(`${base.value}/word-game/summary`)
    best.value = new Map((response.data.modes ?? []).map((entry) => [entry.mode, entry]))
  } catch {
    // Kỷ lục chỉ để tham khảo: không tải được thì vẫn cho chơi.
  }
}
async function loadBoard() {
  const wanted = mode.value
  boardLoading.value = true
  boardError.value = ''
  try {
    const response = await gatewayUrl.get<Leaderboard>(`${base.value}/word-game/leaderboard`, { params: { mode: wanted } })
    if (wanted === mode.value) board.value = response.data
  } catch {
    if (wanted === mode.value) boardError.value = 'Chưa tải được bảng xếp hạng.'
  } finally {
    if (wanted === mode.value) boardLoading.value = false
  }
}
watch(mode, () => {
  board.value = null
  void loadBoard()
})

function pickMode(value: GameMode) {
  if (!modeAvailable(value)) return
  mode.value = value
  if (unit.value !== null && !units.value.includes(unit.value)) unit.value = null
}

function stopClock() {
  cancelAnimationFrame(frame)
  frame = 0
  clearTimeout(timer)
  timer = undefined
}

async function start() {
  if (busy.value) return
  stopClock()
  busy.value = true
  startError.value = ''
  try {
    round.value = (await gatewayUrl.post<Round>(`${base.value}/word-game/sessions`, { mode: mode.value, unit: unit.value })).data
  } catch (e) {
    startError.value = apiErrorMessage(e, 'Chưa bắt đầu được ván chơi. Thử lại nhé.')
    return
  } finally {
    busy.value = false
  }
  current.value = null
  result.value = null
  score.value = 0
  streak.value = 0
  playError.value = ''
  countdown.value = 3
  stage.value = 'countdown'
  const tick = () => {
    if (stage.value !== 'countdown') return
    if (countdown.value <= 1) return void loadQuestion()
    countdown.value--
    timer = setTimeout(tick, 700)
  }
  timer = setTimeout(tick, 700)
}

/** Asks the server for the current question: its clock starts when the server sends it. */
async function loadQuestion() {
  if (!round.value) return
  stage.value = 'play'
  playError.value = ''
  busy.value = true
  try {
    const question = (await gatewayUrl.post<QuestionView>(`${base.value}/word-game/sessions/${round.value.sessionId}/next`)).data
    current.value = question
    chosen.value = undefined
    feedback.value = null
    remainingMs.value = question.remainingMs
    deadline = performance.now() + question.remainingMs
  } catch (e) {
    return fail(e, loadQuestion)
  } finally {
    busy.value = false
  }
  await nextTick()
  questionHeading.value?.focus()
  const loop = () => {
    if (stage.value !== 'play' || answered.value) return
    const left = deadline - performance.now()
    remainingMs.value = Math.max(0, left)
    if (left <= 0) return void answer(null)
    frame = requestAnimationFrame(loop)
  }
  frame = requestAnimationFrame(loop)
}

async function answer(option: string | null) {
  const question = current.value
  if (stage.value !== 'play' || !question || answered.value || !round.value) return
  cancelAnimationFrame(frame)
  chosen.value = option
  await sendAnswer(question.index, option)
}

async function sendAnswer(index: number, option: string | null) {
  if (!round.value) return
  playError.value = ''
  busy.value = true
  try {
    const response = (await gatewayUrl.post<AnswerResult>(`${base.value}/word-game/sessions/${round.value.sessionId}/answers`,
      { index, choice: option })).data
    feedback.value = response
    score.value = response.score
    streak.value = response.streak
    timer = setTimeout(() => {
      if (response.finished && response.result) showResult(response.result)
      else void loadQuestion()
    }, response.correct ? FEEDBACK_MS.correct : FEEDBACK_MS.wrong)
  } catch (e) {
    fail(e, () => void sendAnswer(index, option))
  } finally {
    busy.value = false
  }
}

function fail(error: unknown, again: () => void) {
  const status = (error as { response?: { status?: number } }).response?.status
  if (status === 404 || status === 409 || status === 410) {
    retry = null
    canRetry.value = false
    playError.value = apiErrorMessage(error, 'Ván chơi không còn hiệu lực. Hãy bắt đầu ván mới.')
  } else {
    retry = again
    canRetry.value = true
    playError.value = 'Mất kết nối với máy chủ. Bấm "Thử lại" để tiếp tục ván.'
  }
}
function retryRequest() {
  const again = retry
  retry = null
  canRetry.value = false
  again?.()
}

function showResult(value: GameResult) {
  result.value = value
  stage.value = 'result'
  void loadBest()
  void loadBoard()
}

function backToMenu() {
  stopClock()
  stage.value = 'pick'
  round.value = null
  current.value = null
  result.value = null
  playError.value = ''
  void loadBoard()
}

function onKey(event: KeyboardEvent) {
  if (stage.value !== 'play' || !current.value || answered.value) return
  const index = Number(event.key) - 1
  if (index >= 0 && index < current.value.options.length) {
    event.preventDefault()
    void answer(current.value.options[index]!)
  }
}

onMounted(() => {
  void load()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  stopClock()
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page game-page">
    <header class="study-hero character-art art-nguyen-dao art-compact">
      <p class="study-eyebrow">{{ deck ? `Khóa học ${deck.level} · Game ôn tập` : 'Game ôn tập' }}</p>
      <h1>Phản xạ nhanh</h1>
      <JapaneseReadingToggle class="game-reading-toggle" :meaning="false" />
      <p>{{ QUESTIONS_PER_GAME }} câu, mỗi câu chỉ có vài giây. Trả lời đúng càng nhanh càng nhiều điểm, đúng liên tiếp từ {{ COMBO_START }} câu được thưởng thêm 20%. Điểm cao nhất tuần được vinh danh trên bảng xếp hạng.</p>
    </header>

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải dữ liệu…</section>
    <section v-else-if="loadError" class="study-panel game-section">
      <p class="study-error" role="alert">{{ loadError }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="load">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <template v-else-if="deck">
      <div class="game-layout" :class="{ playing: stage === 'play' || stage === 'countdown' }">
        <div class="game-main">
          <!-- Chọn chế độ -->
          <section v-if="stage === 'pick'" class="study-panel game-section" aria-labelledby="pick-title">
            <h2 id="pick-title">Chọn chế độ</h2>
            <ul class="mode-grid">
              <li v-for="item in MODES" :key="item.value">
                <button
                  type="button"
                  class="mode-tile"
                  :class="{ selected: mode === item.value }"
                  :aria-pressed="mode === item.value"
                  :disabled="!modeAvailable(item.value)"
                  @click="pickMode(item.value)"
                >
                  <i class="bi" :class="item.icon" aria-hidden="true"></i>
                  <strong>{{ item.label }}</strong>
                  <span class="mode-detail">{{ item.detail }}</span>
                  <span class="mode-meta">
                    {{ item.seconds }} giây/câu
                    <template v-if="best.get(item.value)"> · Kỷ lục {{ best.get(item.value)!.bestScore }}</template>
                  </span>
                  <span v-if="item.value === 'GRAMMAR' && grammarError" class="mode-meta">{{ grammarError }}</span>
                </button>
              </li>
            </ul>

            <div class="start-row">
              <label class="unit-picker">
                <span>Phạm vi</span>
                <select v-model="unit">
                  <option :value="null">Tất cả các bài</option>
                  <option v-for="value in units" :key="value" :value="value">{{ levelUnit }} {{ value }}</option>
                </select>
              </label>
              <button class="study-button" type="button" :disabled="!modeAvailable(mode) || busy" @click="start">
                <i class="bi bi-play-fill" aria-hidden="true"></i> {{ busy ? 'Đang chuẩn bị…' : 'Bắt đầu' }}
              </button>
            </div>
            <p v-if="startError" class="study-error" role="alert">{{ startError }}</p>
          </section>

          <!-- Đếm ngược -->
          <section v-else-if="stage === 'countdown'" class="study-panel game-section countdown" aria-live="assertive">
            <p>Sẵn sàng…</p>
            <strong :key="countdown">{{ countdown }}</strong>
          </section>

          <!-- Chơi -->
          <section v-else-if="stage === 'play'" class="study-panel game-section" aria-labelledby="question-title">
            <template v-if="current">
              <div class="game-meta">
                <span>Câu {{ current.index + 1 }} / {{ current.total }}</span>
                <span class="combo" :class="{ hot: streak >= COMBO_START }">
                  <i class="bi bi-fire" aria-hidden="true"></i> Combo {{ streak }}<template v-if="streak >= COMBO_START"> · +20%</template>
                </span>
                <span class="game-score">{{ score }} điểm</span>
              </div>
              <div class="timer" :class="{ low: remainingMs < limit * 0.3 }" role="timer" :aria-label="`Còn ${seconds(remainingMs)} giây`">
                <span :style="{ width: `${(remainingMs / limit) * 100}%` }"></span>
              </div>

              <div class="prompt">
                <p id="question-title" ref="questionHeading" class="prompt-question" tabindex="-1">{{ current.question }}</p>
                <p class="prompt-text" :class="[current.promptLang === 'vi' ? 'is-vi' : '', current.prompt.length > 12 ? 'is-sentence' : '']" :lang="current.promptLang">
                  <JapaneseText v-if="current.promptLang === 'ja'" :key="`${current.index}:${readingsShown}`" :text="current.prompt" :readings="readingsShown" />
                  <template v-else>{{ current.prompt }}</template>
                </p>
              </div>

              <ol class="options">
                <li v-for="(option, i) in current.options" :key="option">
                  <button
                    type="button"
                    class="option"
                    :class="{
                      pending: answered && !feedback && chosen === option,
                      correct: feedback && option === feedback.expected,
                      wrong: feedback && chosen === option && option !== feedback.expected,
                    }"
                    :disabled="answered"
                    :lang="current.optionLang"
                    @click="answer(option)"
                  >
                    <kbd aria-hidden="true">{{ i + 1 }}</kbd><span><JapaneseText v-if="current.optionLang === 'ja'" :key="`${current.index}:${option}:${readingsShown}`" :text="option" :readings="readingsShown" /><template v-else>{{ option }}</template></span>
                  </button>
                </li>
              </ol>

              <p v-if="feedback" class="feedback" :class="feedback.correct ? 'is-correct' : 'is-wrong'" role="status">
                <template v-if="feedback.correct">+{{ feedback.points }} điểm · {{ seconds(feedback.ms) }} giây</template>
                <template v-else-if="feedback.timedOut">Hết giờ! Đáp án: {{ feedback.expected }}</template>
                <template v-else>Chưa đúng. Đáp án: {{ feedback.expected }}</template>
                <small v-if="!feedback.correct && feedback.note" class="feedback-note">{{ feedback.note }}</small>
              </p>
              <p v-else class="hint">Bấm phím 1–4 để chọn nhanh. Đồng hồ do máy chủ tính, vẫn chạy khi bạn rời tab.</p>
            </template>
            <p v-else-if="busy" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải câu hỏi…</p>

            <p v-if="playError" class="study-error" role="alert">{{ playError }}</p>
            <div class="study-actions game-actions">
              <button v-if="playError && canRetry" class="study-button" type="button" :disabled="busy" @click="retryRequest">Thử lại</button>
              <button class="study-button ghost" type="button" @click="backToMenu">Thoát ván</button>
            </div>
          </section>

          <!-- Kết quả -->
          <section v-else-if="stage === 'result' && result" class="study-panel game-section" aria-labelledby="result-title">
            <h2 id="result-title">Kết thúc ván {{ modeLabel.toLowerCase() }}</h2>
            <div class="score">
              <strong class="score-number">{{ result.score }}</strong>
              <div>
                <p v-if="result.newBest" class="study-badge highlight"><i class="bi bi-trophy-fill" aria-hidden="true"></i> Kỷ lục mới!</p>
                <p v-else class="hint">Kỷ lục của bạn: {{ result.bestScore }} điểm</p>
                <p v-if="result.weeklyRank" class="weekly-rank">Hạng {{ result.weeklyRank }} tuần này</p>
              </div>
            </div>
            <ul class="stats">
              <li><strong>{{ result.correct }}/{{ result.total }}</strong><span>câu đúng</span></li>
              <li><strong>{{ seconds(result.averageMs) }}s</strong><span>trung bình mỗi câu</span></li>
              <li><strong>{{ result.maxCombo }}</strong><span>combo dài nhất</span></li>
            </ul>

            <template v-if="wrongAnswers.length">
              <h3>Cần ôn lại</h3>
              <div class="table-scroll">
                <table class="study-table wrong-table">
                  <thead><tr><th scope="col">Câu hỏi</th><th scope="col">Bạn chọn</th><th scope="col">Đáp án đúng</th></tr></thead>
                  <tbody>
                    <tr v-for="(item, i) in wrongAnswers" :key="`${item.ref}:${item.kind}:${i}`">
                      <td>
                        <span class="wrong-prompt" :lang="item.kind === 'WORD' ? 'vi' : 'ja'"><JapaneseText v-if="item.kind !== 'WORD'" :text="item.prompt" /><template v-else>{{ item.prompt }}</template></span>
                        <small>{{ kindLabel(item.kind) }}<template v-if="item.note"> · {{ item.note }}</template></small>
                      </td>
                      <td class="chosen"><template v-if="item.timedOut || !item.choice">{{ item.timedOut ? 'Hết giờ' : '—' }}</template><JapaneseText v-else-if="item.kind === 'WORD' || item.kind === 'READING'" :text="item.choice" /><template v-else>{{ item.choice }}</template></td>
                      <td class="expected"><JapaneseText v-if="item.kind === 'WORD' || item.kind === 'READING'" :text="item.expected" /><template v-else>{{ item.expected }}</template></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </template>
            <p v-else class="hint">Không sai câu nào. Xuất sắc!</p>

            <div class="study-actions">
              <button class="study-button" type="button" :disabled="busy" @click="start"><i class="bi bi-arrow-repeat" aria-hidden="true"></i> Chơi lại</button>
              <button class="study-button secondary" type="button" @click="backToMenu">Đổi chế độ</button>
              <RouterLink v-if="mode === 'GRAMMAR'" class="study-button ghost" :to="`/course/${courseId}/grammar-quiz`">Kiểm tra ngữ pháp</RouterLink>
              <RouterLink v-else class="study-button ghost" :to="`/course/${courseId}/vocabulary-flashcards`">Ôn bằng flashcard</RouterLink>
            </div>
          </section>
        </div>

        <!-- Bảng xếp hạng tuần -->
        <aside v-if="stage === 'pick' || stage === 'result'" class="study-panel leaderboard" aria-labelledby="board-title">
          <div class="board-heading">
            <h2 id="board-title"><i class="bi bi-trophy" aria-hidden="true"></i> Bảng vàng tuần</h2>
            <span class="hint">{{ modeLabel }}<template v-if="board"> · {{ weekLabel(board.weekStart, board.weekEnd) }}</template></span>
          </div>
          <p v-if="boardLoading && !board" class="hint" role="status">Đang tải…</p>
          <p v-else-if="boardError" class="hint" role="alert">{{ boardError }} <button type="button" class="link-button" @click="loadBoard">Thử lại</button></p>
          <template v-else-if="board">
            <ol v-if="board.entries.length" class="board-list">
              <li v-for="entry in board.entries" :key="`${entry.rank}:${entry.displayName}:${entry.score}`" :class="{ me: entry.me, podium: entry.rank <= 3 }">
                <span class="board-rank" :aria-label="`Hạng ${entry.rank}`">{{ rankBadge(entry.rank) }}</span>
                <span class="board-name">{{ entry.displayName }}<small v-if="entry.me"> (bạn)</small></span>
                <span class="board-score">{{ entry.score }}</span>
              </li>
            </ol>
            <p v-else class="hint">Tuần này chưa ai chơi chế độ này. Hãy là người đầu tiên!</p>
            <p v-if="meOutsideTop" class="board-me">Bạn đang ở hạng <strong>{{ board.me!.rank }}</strong> với {{ board.me!.score }} điểm.</p>
            <p v-else-if="!board.me" class="hint">Chơi một ván để có tên trên bảng.</p>
            <p class="hint board-note">Bảng làm mới vào 0 giờ thứ Hai hằng tuần. Mỗi người tính ván điểm cao nhất.</p>
          </template>
        </aside>
      </div>

      <RouterLink class="back-link" :to="`/course/${courseId}/books`">← Quay lại khóa học</RouterLink>
    </template>
  </main>
</template>

<style scoped>
.game-page .study-hero { padding: 20px 24px; }
.game-page .study-hero h1 { font-size: clamp(22px, 2.6vw, 28px); }
.game-section { margin-top: 20px; }
.game-section h2 { margin: 0 0 16px; }
.game-section h3 { margin: 22px 0 10px; font-size: 16px; font-weight: 650; color: var(--text-strong); }
.hint { margin: 14px 0 0; color: var(--text-soft); font-size: 13px; }

.mode-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.mode-tile { display: grid; gap: 4px; justify-items: start; width: 100%; height: 100%; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--text-body); text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.mode-tile > i { font-size: 22px; color: var(--jade); }
.mode-tile strong { font-size: 17px; color: var(--text-strong); }
.mode-detail { font-size: 13px; color: var(--text-soft); }
.mode-meta { margin-top: 4px; font-size: 12px; font-weight: 600; color: var(--jade); }
.mode-tile:hover:not(:disabled) { border-color: var(--jade); background: var(--surface-2); }
.mode-tile.selected { border-color: var(--jade); background: var(--jade-wash); box-shadow: inset 0 0 0 1px var(--jade); }
.mode-tile:disabled { cursor: not-allowed; opacity: .55; }
.start-row { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: 18px; }
.unit-picker { display: grid; gap: 4px; font-size: 13px; font-weight: 600; color: var(--text-body); }
.unit-picker select { min-width: 200px; height: 42px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--text-strong); font-size: 14px; }

.countdown { display: grid; place-items: center; min-height: 280px; text-align: center; }
.countdown p { margin: 0; color: var(--text-soft); font-size: 16px; }
.countdown strong { font-size: 96px; line-height: 1; color: var(--jade); animation: pop .7s ease-out; }
@keyframes pop { from { transform: scale(1.6); opacity: 0; } to { transform: scale(1); opacity: 1; } }

.game-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; color: var(--text-soft); font-size: 14px; font-variant-numeric: tabular-nums; }
.combo { font-weight: 600; }
.combo.hot { color: var(--crimson); }
.game-score { font-size: 18px; font-weight: 700; color: var(--jade); }
.timer { height: 10px; overflow: hidden; border-radius: 999px; background: var(--surface-3); }
.timer span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--jade-fill), var(--jade-fill)); }
.timer.low span { background: linear-gradient(90deg, var(--gold-fill), var(--crimson-fill)); }

.prompt { padding: 26px 8px 22px; text-align: center; }
.prompt-question { margin: 0 0 10px; color: var(--text-soft); font-size: 14px; outline: none; }
.prompt-text { margin: 0; font-family: var(--learn-jp-font); font-size: clamp(34px, 7vw, 54px); font-weight: 500; line-height: 1.3; color: var(--learn-jp-ink); overflow-wrap: anywhere; }
.prompt-text.is-vi { font-family: inherit; font-size: clamp(24px, 4.5vw, 34px); font-weight: 650; color: var(--text-strong); }
.prompt-text.is-sentence { font-size: clamp(20px, 3.4vw, 28px); }
.options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.option { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 58px; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--text-strong); font-size: 15px; text-align: left; cursor: pointer; transition: border-color .12s, background .12s, transform .08s; }
.option[lang='ja'] { font-family: var(--learn-jp-font); font-size: 19px; }
.option:hover:not(:disabled) { border-color: var(--jade); background: var(--surface-2); }
.option:active:not(:disabled) { transform: scale(.98); }
.option:disabled { cursor: default; }
.option span { flex: 1; overflow-wrap: anywhere; }
.option kbd { display: grid; place-items: center; flex-shrink: 0; width: 26px; height: 26px; border-radius: 6px; background: var(--jade-wash); color: var(--jade); font: 600 12px var(--font-ui, inherit); box-shadow: none; }
.option.correct { border-color: var(--moss); background: var(--moss-wash); color: var(--moss); }
.option.correct kbd { background: var(--moss-fill); color: var(--text-strong); }
.option.wrong { border-color: var(--crimson); background: var(--crimson-wash); color: var(--crimson); }
.option.wrong kbd { background: var(--crimson-fill); color: var(--text-strong); }
.feedback { margin: 14px 0 0; font-weight: 600; }
.feedback.is-correct { color: var(--moss); }
.feedback.is-wrong { color: var(--crimson); }
.game-actions { margin-top: 18px; }

.score { display: flex; align-items: center; gap: 20px; padding: 6px 0 4px; }
.score p { margin: 0 0 6px; }
.score-number { font-size: 60px; font-weight: 750; line-height: 1; letter-spacing: -.03em; color: var(--jade); font-variant-numeric: tabular-nums; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 16px 0 0; padding: 0; list-style: none; }
.stats li { display: grid; gap: 2px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface-2); }
.stats strong { font-size: 22px; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.stats span { font-size: 12px; color: var(--text-soft); }
.table-scroll { overflow-x: auto; }
.wrong-table td { vertical-align: top; }
.wrong-prompt { display: block; font-size: 16px; color: var(--learn-jp-ink); }
.wrong-prompt[lang='ja'] { font-family: var(--learn-jp-font); font-size: 18px; }
.wrong-table small { display: block; margin-top: 2px; color: var(--text-soft); }
.wrong-table .chosen { color: var(--crimson); }
.wrong-table .expected { color: var(--moss); font-weight: 600; }
.back-link { display: inline-flex; margin-top: 18px; color: var(--jade); font-size: 14px; font-weight: 600; }
.game-layout { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 20px; align-items: start; }
.game-layout.playing { grid-template-columns: minmax(0, 1fr); }
.leaderboard { margin-top: 20px; }
.board-heading { display: grid; gap: 2px; margin-bottom: 12px; }
.board-heading h2 { margin: 0; font-size: 18px; color: var(--text-strong); }
.board-heading h2 i { color: var(--gold); }
.board-heading .hint { margin: 0; }
.board-list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.board-list li { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--surface); }
.board-list li.podium { background: var(--gold-wash); border-color: var(--gold-line); }
.board-list li.me { border-color: var(--jade); box-shadow: inset 0 0 0 1px var(--jade); background: var(--jade-wash); }
.board-rank { font-size: 18px; text-align: center; font-weight: 700; color: var(--text-soft); font-variant-numeric: tabular-nums; }
.board-name { overflow: hidden; color: var(--text-strong); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.board-name small { color: var(--jade); font-weight: 500; }
.board-score { font-weight: 750; color: var(--jade); font-variant-numeric: tabular-nums; }
.board-me { margin: 12px 0 0; padding: 8px 10px; border-radius: 10px; background: var(--jade-wash); color: var(--jade-bright); font-size: 14px; }
.board-note { font-size: 12px; }
.link-button { padding: 0; border: 0; background: none; color: var(--jade); text-decoration: underline; font: inherit; }
.weekly-rank { margin: 0; font-weight: 650; color: var(--gold); }
.option.pending { border-color: var(--jade); background: var(--surface-2); }
.feedback-note { display: block; margin-top: 4px; color: var(--text-soft); font-weight: 500; font-size: 13px; }
@media (max-width: 960px) { .game-layout { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) {
  .options { grid-template-columns: minmax(0, 1fr); }
  .start-row .study-button { flex: 1 0 auto; }
  .score-number { font-size: 46px; }
  .stats strong { font-size: 18px; }
}
@media (prefers-reduced-motion: reduce) { .countdown strong { animation: none; } .option, .mode-tile { transition: none; } }
.game-reading-toggle { margin: 10px 0 4px; }
</style>
