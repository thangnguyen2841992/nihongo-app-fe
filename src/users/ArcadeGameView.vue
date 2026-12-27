<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import './studyPages.css'
import JapaneseText from '@/components/common/JapaneseText.vue'
import { MODES, type GameMode } from './wordGame'
import {
  BLANK, answerSeconds, questionSource, unitsFor,
  type ArcadeCard, type ArcadeGrammarQuestion, type ArcadeQuestion, type QuestionSource,
} from './arcade/arcadeQuestions'
import type { ArcadeGame, GameSummary } from './arcade/engine'
import { ARCADE_GAMES, type ArcadeGameId } from './arcade/games'

/**
 * Practice games (bắn zombie, đua xe, leo núi) on the course's vocabulary, kanji and grammar.
 * The game runs on a canvas without pausing; questions follow one another below it, and each answer
 * powers the player up or sets them back. Practice only: scores are kept in this browser.
 */
const props = defineProps<{ game: ArcadeGameId }>()

interface Deck { id: string; level: string; cards: ArcadeCard[] }
interface Bank { id: string; level: string; questions: ArcadeGrammarQuestion[] }
interface Answered { question: ArcadeQuestion; choice: string | null }

const FEEDBACK_MS = { correct: 800, wrong: 1600 }

const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}`)
const info = computed(() => ARCADE_GAMES[props.game])

const deck = ref<Deck | null>(null)
const bank = ref<Bank | null>(null)
const loading = ref(true)
const loadError = ref('')

const stage = ref<'pick' | 'play' | 'result'>('pick')
const mode = ref<GameMode>('VOCABULARY')
const unit = ref<number | null>(null)
const current = ref<ArcadeQuestion | null>(null)
const chosen = ref<string | null | undefined>(undefined)
const message = ref('')
const remaining = ref(1)
const streak = ref(0)
const history = ref<Answered[]>([])
const summary = ref<GameSummary | null>(null)
const best = ref(0)
const newBest = ref(false)
const canvas = ref<HTMLCanvasElement>()
const questionHeading = ref<HTMLElement>()

let engine: ArcadeGame | null = null
let source: QuestionSource | null = null
let deadline = 0
let frame = 0
let timer: ReturnType<typeof setTimeout> | undefined

const cards = computed(() => deck.value?.cards ?? [])
const grammar = computed(() => bank.value?.questions ?? [])
const unitWord = computed(() => (deck.value?.level === 'N3' ? 'Unit' : 'Bài'))
const units = computed(() => unitsFor(mode.value, cards.value, grammar.value))
const modeAvailable = (value: GameMode) => unitsFor(value, cards.value, grammar.value).length > 0
const answered = computed(() => chosen.value !== undefined)
const correctCount = computed(() => history.value.filter((a) => a.choice === a.question.answer).length)
const wrongAnswers = computed(() => history.value.filter((a) => a.choice !== a.question.answer))
const accuracy = computed(() => (history.value.length ? Math.round((correctCount.value / history.value.length) * 100) : 0))
const sentenceParts = computed(() => (current.value?.sentence ?? '').split(BLANK))
/** Readings on hover would give away vocabulary / kanji answers: only once answered (grammar: always). */
const readingsShown = computed(() => mode.value === 'GRAMMAR' || answered.value)
const bestKey = computed(() => `arcade:${props.game}:${courseId.value}:${mode.value}`)

function readBest() {
  try {
    best.value = Number(localStorage.getItem(bestKey.value)) || 0
  } catch {
    best.value = 0
  }
}
watch([bestKey], readBest, { immediate: true })

async function load() {
  loading.value = true
  loadError.value = ''
  const [deckResult, bankResult] = await Promise.allSettled([
    gatewayUrl.get<Deck>(`${base.value}/vocabulary-deck`),
    gatewayUrl.get<Bank>(`${base.value}/grammar-quiz`),
  ])
  deck.value = deckResult.status === 'fulfilled' ? deckResult.value.data : null
  bank.value = bankResult.status === 'fulfilled' ? bankResult.value.data : null
  if (!deck.value && !bank.value) {
    const status = deckResult.status === 'rejected'
      ? (deckResult.reason as { response?: { status?: number } }).response?.status
      : undefined
    loadError.value = status === 403 ? 'Bạn cần khóa học còn hạn để chơi game ôn tập.'
      : status === 404 ? 'Khóa học này chưa có dữ liệu để chơi.'
        : 'Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại.'
  } else if (!modeAvailable(mode.value)) {
    mode.value = MODES.find((m) => modeAvailable(m.value))?.value ?? 'VOCABULARY'
  }
  loading.value = false
}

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

function stopGame() {
  stopClock()
  engine?.destroy()
  engine = null
}

async function start() {
  source = questionSource(mode.value, cards.value, grammar.value, unit.value)
  if (!source) return
  stopGame()
  history.value = []
  streak.value = 0
  summary.value = null
  newBest.value = false
  message.value = ''
  stage.value = 'play'
  await nextTick()
  if (!canvas.value) return
  engine = info.value.create(canvas.value, { end: onEnd })
  engine.start()
  nextQuestion()
}

function nextQuestion() {
  if (!source || stage.value !== 'play') return
  current.value = source.next()
  chosen.value = undefined
  message.value = ''
  remaining.value = 1
  const total = answerSeconds(mode.value) * 1000
  deadline = performance.now() + total
  const tick = () => {
    remaining.value = Math.max(0, (deadline - performance.now()) / total)
    if (remaining.value <= 0) answer(null)
    else frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  void nextTick(() => questionHeading.value?.focus({ preventScroll: true }))
}

function answer(choice: string | null) {
  const question = current.value
  if (!question || answered.value || !engine || stage.value !== 'play') return
  stopClock()
  chosen.value = choice
  history.value.push({ question, choice })
  const correct = choice === question.answer
  if (correct) {
    streak.value++
    message.value = engine.reward(streak.value)
  } else {
    streak.value = 0
    message.value = engine.penalty(choice === null)
  }
  timer = setTimeout(nextQuestion, correct ? FEEDBACK_MS.correct : FEEDBACK_MS.wrong)
}

function onEnd(result: GameSummary) {
  stopClock()
  current.value = null
  summary.value = result
  if (result.score > best.value) {
    newBest.value = best.value > 0
    best.value = result.score
    try {
      localStorage.setItem(bestKey.value, String(result.score))
    } catch {
      // Không lưu được kỷ lục (chế độ riêng tư…): vẫn hiện kết quả.
    }
  }
  // Leave a moment to see how the game ended before the result panel.
  timer = setTimeout(() => { stage.value = 'result' }, 900)
}

function backToMenu() {
  stopGame()
  stage.value = 'pick'
  current.value = null
}

function onKey(event: KeyboardEvent) {
  if (stage.value !== 'play' || !current.value || answered.value) return
  const index = Number(event.key) - 1
  if (index >= 0 && index < current.value.options.length) {
    event.preventDefault()
    answer(current.value.options[index]!)
  }
}

watch(() => props.game, backToMenu)
watch(courseId, () => {
  backToMenu()
  void load()
})
onMounted(() => {
  void load()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  stopGame()
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page arcade-page">
    <header class="study-hero character-art art-nguyen-dao art-compact">
      <p class="study-eyebrow">{{ deck ? `Khóa học ${deck.level} · Game ôn tập` : 'Game ôn tập' }}</p>
      <h1><i class="bi" :class="info.icon" aria-hidden="true"></i> {{ info.title }}</h1>
      <p>{{ info.intro }}</p>
    </header>

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải dữ liệu…</section>
    <section v-else-if="loadError" class="study-panel arcade-section">
      <p class="study-error" role="alert">{{ loadError }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="load">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <!-- Chọn chủ đề -->
    <section v-else-if="stage === 'pick'" class="study-panel arcade-section" aria-labelledby="arcade-pick">
      <h2 id="arcade-pick">Chọn chủ đề câu hỏi</h2>
      <ul class="arcade-modes">
        <li v-for="item in MODES" :key="item.value">
          <button
            type="button"
            class="arcade-mode"
            :class="{ active: mode === item.value }"
            :disabled="!modeAvailable(item.value)"
            :aria-pressed="mode === item.value"
            @click="pickMode(item.value)"
          >
            <i class="bi" :class="item.icon" aria-hidden="true"></i>
            <strong>{{ item.label }}</strong>
            <span>{{ modeAvailable(item.value) ? item.detail : 'Khóa học chưa có câu hỏi' }}</span>
          </button>
        </li>
      </ul>
      <label class="arcade-unit">
        <span>Phạm vi</span>
        <select v-model="unit">
          <option :value="null">Tất cả các bài</option>
          <option v-for="u in units" :key="u" :value="u">{{ unitWord }} {{ u }}</option>
        </select>
      </label>
      <h3>Cách chơi</h3>
      <ul class="arcade-rules">
        <li v-for="rule in info.rules" :key="rule">{{ rule }}</li>
        <li>Trả lời bằng phím <kbd>1</kbd>–<kbd>4</kbd> hoặc bấm vào đáp án, mỗi câu có {{ answerSeconds(mode) }} giây.</li>
        <li v-if="info.controls">{{ info.controls }}</li>
      </ul>
      <p v-if="best" class="arcade-best"><i class="bi bi-trophy" aria-hidden="true"></i> Kỷ lục của bạn ({{ MODES.find((m) => m.value === mode)?.label }}): <strong>{{ best }}</strong> điểm</p>
      <div class="study-actions">
        <button class="study-button" type="button" :disabled="!modeAvailable(mode)" @click="start">
          <i class="bi bi-play-fill" aria-hidden="true"></i> Bắt đầu chơi
        </button>
      </div>
    </section>

    <template v-else>
      <div class="arcade-stage">
        <canvas ref="canvas" class="arcade-canvas" :aria-label="`Màn chơi ${info.title}`" role="img"></canvas>
      </div>

      <section v-if="stage === 'play' && current" class="study-panel arcade-question" aria-live="polite">
        <div class="arcade-meta">
          <span>Câu {{ history.length + (answered ? 0 : 1) }} · Đúng {{ correctCount }}</span>
          <span v-if="streak >= 2" class="arcade-streak">🔥 Chuỗi {{ streak }}</span>
          <button class="arcade-quit" type="button" @click="backToMenu">Dừng chơi</button>
        </div>
        <div class="arcade-timer" role="progressbar" aria-label="Thời gian còn lại" :aria-valuenow="Math.round(remaining * 100)" aria-valuemin="0" aria-valuemax="100">
          <span :style="{ width: `${remaining * 100}%` }" :class="{ low: remaining < 0.3 }"></span>
        </div>
        <p ref="questionHeading" class="arcade-prompt" tabindex="-1">{{ current.prompt }}</p>
        <p v-if="current.question" class="arcade-word" :lang="current.questionLang">
          <JapaneseText v-if="current.questionLang === 'ja'" :key="current.id + String(answered)" :text="current.question" :readings="readingsShown" />
          <template v-else>{{ current.question }}</template>
        </p>
        <p v-if="current.sentence" class="arcade-sentence" lang="ja">
          <template v-for="(part, i) in sentenceParts" :key="i">
            <JapaneseText :text="part" />
            <span v-if="i < sentenceParts.length - 1" class="arcade-blank">{{ answered ? current.answer : '' }}</span>
          </template>
        </p>
        <ol class="arcade-options">
          <li v-for="(option, i) in current.options" :key="option">
            <button
              type="button"
              :lang="current.optionLang"
              :disabled="answered"
              :class="{ correct: answered && option === current.answer, wrong: answered && chosen === option && option !== current.answer }"
              @click="answer(option)"
            >
              <span class="arcade-key" aria-hidden="true">{{ i + 1 }}</span>{{ option }}
            </button>
          </li>
        </ol>
        <p v-if="answered" class="arcade-feedback" :class="chosen === current.answer ? 'good' : 'bad'" role="status">
          <strong>{{ message }}</strong>
          <span v-if="chosen !== current.answer"> Đáp án: <span lang="ja">{{ current.answer }}</span>.</span>
          <span v-if="current.note" class="arcade-note">{{ current.note }}</span>
        </p>
      </section>

      <section v-if="stage === 'result' && summary" class="study-panel arcade-result" aria-labelledby="arcade-result-title">
        <h2 id="arcade-result-title">{{ summary.title }}</h2>
        <p class="arcade-score">{{ summary.score }} điểm <span v-if="newBest" class="arcade-new">🎉 Kỷ lục mới!</span></p>
        <ul class="arcade-facts">
          <li v-for="line in summary.lines" :key="line">{{ line }}</li>
          <li>Trả lời đúng {{ correctCount }}/{{ history.length }} câu ({{ accuracy }}%)</li>
          <li v-if="best">Kỷ lục: {{ best }} điểm</li>
        </ul>
        <template v-if="wrongAnswers.length">
          <h3>Ôn lại câu sai</h3>
          <ul class="arcade-review">
            <li v-for="(item, i) in wrongAnswers.slice(0, 12)" :key="i">
              <span class="arcade-review-q">{{ item.question.question || item.question.sentence.split(BLANK).join(`［${item.question.answer}］`) }}</span>
              <span>Đáp án: <strong :lang="item.question.optionLang">{{ item.question.answer }}</strong><template v-if="item.choice"> · Bạn chọn: {{ item.choice }}</template><template v-else> · Hết giờ</template></span>
              <small v-if="item.question.note">{{ item.question.note }}</small>
            </li>
          </ul>
        </template>
        <div class="study-actions">
          <button class="study-button" type="button" @click="start"><i class="bi bi-arrow-repeat" aria-hidden="true"></i> Chơi lại</button>
          <button class="study-button secondary" type="button" @click="backToMenu">Đổi chủ đề</button>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.arcade-section, .arcade-question, .arcade-result { margin-top: 18px; }
.arcade-page h1 .bi { color: var(--study-accent); }
.arcade-modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 0 0 16px; padding: 0; list-style: none; }
.arcade-mode { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; height: 100%; padding: 14px 16px; border: 2px solid var(--study-border); border-radius: 12px; background: var(--surface); color: var(--text-body); text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.arcade-mode .bi { font-size: 22px; color: var(--study-accent); }
.arcade-mode span { color: var(--text-soft); font-size: 14px; }
.arcade-mode:hover:not(:disabled) { border-color: var(--jade-line); }
.arcade-mode.active { border-color: var(--study-accent); background: var(--surface-2); }
.arcade-mode:disabled { opacity: .5; cursor: not-allowed; }
.arcade-unit { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 14px; font-weight: 600; }
.arcade-unit select { padding: 6px 10px; border: 1px solid var(--study-border); border-radius: 8px; }
.arcade-section h3, .arcade-result h3 { margin: 6px 0 8px; font-size: 16px; font-weight: 650; color: var(--text-strong); }
.arcade-rules { margin: 0 0 14px; padding-left: 20px; color: var(--text-soft); line-height: 1.7; }
kbd { color: var(--text-strong); padding: 1px 6px; border: 1px solid var(--line-strong); border-radius: 4px; background: var(--surface-2); font-size: 13px; }
.arcade-best { color: var(--study-accent-strong) !important; font-weight: 600; }

.arcade-stage { margin-top: 18px; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 24px rgb(0 0 0 / 54%); background: var(--azure-wash); }
.arcade-canvas { display: block; width: 100%; aspect-ratio: 960 / 440; touch-action: manipulation; }

.arcade-meta { display: flex; align-items: center; gap: 14px; color: var(--text-soft); font-size: 14px; }
.arcade-streak { color: var(--gold); font-weight: 700; }
.arcade-quit { margin-left: auto; border: none; background: none; color: var(--text-soft); text-decoration: underline; cursor: pointer; }
.arcade-timer { height: 8px; margin: 8px 0 12px; border-radius: 4px; background: var(--surface-3); overflow: hidden; }
.arcade-timer span { display: block; height: 100%; background: var(--jade-fill); }
.arcade-timer span.low { background: var(--crimson-fill); }
.arcade-prompt { margin: 0 0 4px !important; color: var(--text-soft); font-weight: 600; outline: none; }
.arcade-word { margin: 0 0 12px !important; color: var(--text-strong) !important; font-size: 30px; font-weight: 700; line-height: 1.3 !important; }
.arcade-sentence { margin: 0 0 12px !important; color: var(--text-strong) !important; font-size: 21px; line-height: 1.8 !important; }
.arcade-blank { display: inline-block; min-width: 4.5em; margin: 0 .2em; padding: 0 .35em; border-bottom: 2px solid var(--jade); text-align: center; }
.arcade-options { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin: 0; padding: 0; list-style: none; }
.arcade-options button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 10px 14px; border: 2px solid var(--study-border); border-radius: 10px; background: var(--surface); color: var(--text-strong); font-size: 17px; text-align: left; cursor: pointer; transition: border-color .12s, transform .08s; }
.arcade-options button:hover:not(:disabled) { border-color: var(--jade); transform: translateY(-1px); }
.arcade-options button:disabled { cursor: default; }
.arcade-options button.correct { border-color: var(--moss); background: var(--moss-wash); }
.arcade-options button.wrong { border-color: var(--crimson); background: var(--crimson-wash); }
.arcade-key { flex: none; display: inline-grid; place-items: center; width: 26px; height: 26px; border-radius: 6px; background: var(--jade-fill); color: var(--on-jade); font-size: 13px; font-weight: 700; }
.arcade-feedback { margin: 12px 0 0 !important; padding: 10px 14px; border-radius: 10px; }
.arcade-feedback.good { background: var(--moss-wash); color: var(--moss) !important; }
.arcade-feedback.bad { background: var(--crimson-wash); color: var(--crimson) !important; }
.arcade-note { display: block; margin-top: 4px; color: var(--text-soft); font-size: 14px; }

.arcade-result h2 { font-size: 22px; }
.arcade-score { font-size: 28px; font-weight: 800; color: var(--text-strong) !important; margin-bottom: 8px !important; }
.arcade-new { margin-left: 8px; font-size: 16px; color: var(--gold); }
.arcade-facts { margin: 0 0 14px; padding-left: 20px; color: var(--text-soft); line-height: 1.8; }
.arcade-review { display: grid; gap: 8px; margin: 0 0 16px; padding: 0; list-style: none; }
.arcade-review li { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--study-border); border-radius: 10px; }
.arcade-review-q { color: var(--text-strong); font-weight: 600; }
.arcade-review small { color: var(--text-soft); }

@media (max-width: 720px) {
  .arcade-modes, .arcade-options { grid-template-columns: 1fr; }
  .arcade-word { font-size: 24px; }
}
</style>
