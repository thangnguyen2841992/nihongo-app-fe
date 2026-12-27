<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import { finished, outcome, rate, seen, startRound, type FlashcardRound } from './flashcardRound'
import './studyPages.css'

interface VocabularyCard {
  number: number
  unit: number
  word: string
  reading: string
  meaning: string
  sinoVietnamese: string
  exampleJapanese: string
  exampleVietnamese: string
}
interface VocabularyDeck { id: string; title: string; level: string; totalCards: number; cards: VocabularyCard[] }
interface UnitScore { unit: number; attempts: number; bestPercent: number }
interface Result { attemptId: number; unit: number; total: number; remembered: number; percent: number; bestPercent: number; newBest: boolean }

const route = useRoute()
const base = computed(() => `/api/nihongo-user/courses/${route.params.courseId}/vocabulary-flashcards`)
const deck = ref<VocabularyDeck | null>(null)
const unit = ref(1)
const flipped = ref(false)
const loading = ref(true)
const error = ref('')
const scores = ref(new Map<number, UnitScore>())
/** score: a full round of the lesson, saved; practice: only the cards not remembered last time, not saved. */
const mode = ref<'score' | 'practice'>('score')
const round = ref<FlashcardRound>(startRound([]))
const lastForgotten = ref<number[]>([])
const result = ref<Result | null>(null)
const done = ref(false)
const submitting = ref(false)
const submitError = ref('')

const cards = computed(() => deck.value?.cards.filter(card => card.unit === unit.value) ?? [])
const byNumber = computed(() => new Map((deck.value?.cards ?? []).map(card => [card.number, card])))
const current = computed(() => byNumber.value.get(round.value.queue[0] ?? -1))
const units = computed(() => [...new Set(deck.value?.cards.map(card => card.unit) ?? [])])
const rememberedCount = computed(() => outcome(round.value).remembered.length)
const repeating = computed(() => Math.max(0, round.value.queue.length - (round.value.total - seen(round.value))))
const position = computed(() => Math.min(seen(round.value) + 1, round.value.total))
const forgottenCards = computed(() => lastForgotten.value.map(n => byNumber.value.get(n)).filter((c): c is VocabularyCard => !!c))
// Mimi Kara N3 is split into units; Minna no Nihongo into its lessons (第26課 … 第50課).
const unitLabel = (value: number) => (deck.value?.level === 'N3' ? `Unit ${value}` : `Bài ${value}`)
const unitOption = (value: number) => {
  const best = scores.value.get(value)
  return best ? `${unitLabel(value)} · cao nhất ${best.bestPercent}%` : unitLabel(value)
}

function begin(kind: 'score' | 'practice' = 'score') {
  mode.value = kind
  const numbers = kind === 'practice' ? lastForgotten.value : cards.value.map(card => card.number)
  round.value = startRound(numbers)
  flipped.value = false
  done.value = false
  if (kind === 'score') result.value = null
  submitError.value = ''
}

async function answer(remembered: boolean) {
  if (!flipped.value || !current.value || done.value) return
  round.value = rate(round.value, remembered)
  flipped.value = false
  if (finished(round.value)) await finish()
}

async function finish() {
  done.value = true
  const { remembered, forgotten } = outcome(round.value)
  lastForgotten.value = forgotten
  if (mode.value === 'score') await submit(remembered, forgotten)
}

async function submit(remembered = outcome(round.value).remembered, forgotten = outcome(round.value).forgotten) {
  submitting.value = true
  submitError.value = ''
  try {
    result.value = (await gatewayUrl.post<Result>(`${base.value}/attempts`, { unit: unit.value, remembered, forgotten })).data
    void loadScores()
  } catch {
    submitError.value = 'Chưa lưu được điểm lượt này. Bấm "Lưu lại" để thử lại.'
  } finally {
    submitting.value = false
  }
}

function onKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
  if (done.value) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    flipped.value = !flipped.value
  } else if (event.key === '1') void answer(true)
  else if (event.key === '2') void answer(false)
}

async function loadScores() {
  try {
    const response = await gatewayUrl.get<{ units: UnitScore[] }>(`${base.value}/summary`)
    scores.value = new Map((response.data?.units ?? []).map(score => [score.unit, score]))
  } catch {
    // Scores are only shown for reference: the cards still work without them.
  }
}

async function load() {
  loading.value = true; error.value = ''
  try {
    const response = await gatewayUrl.get<VocabularyDeck>(`/api/nihongo-user/courses/${route.params.courseId}/vocabulary-deck`)
    deck.value = response.data
    unit.value = response.data.cards[0]?.unit ?? 1
    begin()
    void loadScores()
  } catch (e) {
    const status = (e as { response?: { status?: number } }).response?.status
    error.value = status === 403
      ? 'Bạn cần khóa học còn hạn để học bộ flashcard này.'
      : status === 404 ? 'Khóa học này chưa có bộ flashcard từ vựng.' : 'Không thể tải bộ flashcard. Vui lòng thử lại.'
  } finally { loading.value = false }
}
watch(unit, () => { lastForgotten.value = []; begin() })
onMounted(() => { load(); window.addEventListener('keydown', onKey) })
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="study-page flashcard-page">
    <header class="study-hero character-art art-nam-cung-uyen art-compact">
      <p class="eyebrow">{{ deck ? `Khóa học ${deck.level} · Từ vựng` : 'Từ vựng' }}</p>
      <h1>{{ deck?.title || 'Flashcard từ vựng' }}</h1>
      <p>Lật thẻ (chạm hoặc phím cách), rồi tự đánh giá: <b>Đã nhớ</b> (phím 1) hay <b>Chưa nhớ</b> (phím 2). Thẻ chưa nhớ sẽ quay lại cuối lượt. Điểm là số thẻ bạn nhớ ngay lần đầu.</p>
    </header>

    <section v-if="loading" class="study-panel" role="status">Đang tải bộ flashcard...</section>
    <section v-else-if="error" class="study-panel">
      <p class="study-error" role="alert">{{ error }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="load">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <template v-else-if="deck && cards.length">
      <section class="deck-toolbar" aria-label="Chọn phần học">
        <label for="flashcard-unit">Phần học</label>
        <select id="flashcard-unit" v-model.number="unit">
          <option v-for="value in units" :key="value" :value="value">{{ unitOption(value) }}</option>
        </select>
        <span>{{ cards.length }} từ · {{ deck.totalCards }} từ toàn bộ sách</span>
      </section>

      <section v-if="!done && current" class="card-stage" aria-live="polite">
        <button class="flip-card" :class="{ flipped }" type="button" :aria-label="flipped ? 'Ẩn đáp án' : 'Lật thẻ để xem đáp án'" @click="flipped = !flipped">
          <span class="flip-card-inner">
            <span class="card-face card-front">
              <span class="card-number">{{ current.number }} · {{ unitLabel(current.unit) }}</span>
              <strong lang="ja">{{ current.word }}</strong>
              <span class="flip-hint">Chạm để xem đáp án</span>
            </span>
            <span class="card-face card-back">
              <span class="card-number">{{ current.number }} · Đáp án</span>
              <strong class="answer-reading" lang="ja">{{ current.reading || current.word }}</strong>
              <span v-if="current.sinoVietnamese" class="sino-vietnamese">
                <span>Hán Việt</span>
                {{ current.sinoVietnamese }}
              </span>
              <span class="meaning">{{ current.meaning }}</span>
              <span v-if="current.exampleJapanese" class="example-block">
                <span class="example-label">Ví dụ</span>
                <span class="example-japanese" lang="ja">{{ current.exampleJapanese }}</span>
                <span class="example-vietnamese">{{ current.exampleVietnamese }}</span>
              </span>
              <span class="flip-hint">Chạm để quay lại từ vựng</span>
            </span>
          </span>
        </button>
      </section>

      <template v-if="!done && current">
        <nav class="card-controls rating" aria-label="Tự đánh giá thẻ">
          <button class="study-button forgot" type="button" :disabled="!flipped" @click="answer(false)">✗ Chưa nhớ <kbd>2</kbd></button>
          <span class="round-meta" role="status">
            {{ mode === 'practice' ? 'Ôn lại' : 'Thẻ' }} {{ position }} / {{ round.total }} · Nhớ {{ rememberedCount }}<template v-if="repeating"> · Lặp lại {{ repeating }}</template>
          </span>
          <button class="study-button remembered" type="button" :disabled="!flipped" @click="answer(true)">✓ Đã nhớ <kbd>1</kbd></button>
        </nav>
        <p v-if="!flipped" class="rate-hint">Lật thẻ để xem đáp án rồi tự đánh giá.</p>
        <div class="progress-track" role="progressbar" :aria-valuenow="seen(round)" aria-valuemin="0" :aria-valuemax="round.total">
          <span :style="{ width: `${(seen(round) / Math.max(1, round.total)) * 100}%` }"></span>
        </div>
      </template>

      <!-- Kết quả lượt -->
      <section v-else-if="done" class="study-panel round-result" aria-labelledby="round-result-title">
        <h2 id="round-result-title">{{ mode === 'practice' ? 'Xong phần ôn lại' : `Kết quả ${unitLabel(unit)}` }}</h2>
        <template v-if="mode === 'score'">
          <p v-if="submitting" role="status">Đang lưu điểm…</p>
          <div v-else class="round-score">
            <strong>{{ result?.percent ?? outcome(round).percent }}%</strong>
            <div>
              <p>Nhớ ngay {{ result?.remembered ?? outcome(round).remembered.length }} / {{ round.total }} thẻ</p>
              <p v-if="result?.newBest" class="study-badge highlight">Điểm cao nhất mới</p>
              <p v-else-if="result" class="round-best">Cao nhất của bài: {{ result.bestPercent }}%</p>
            </div>
          </div>
          <p v-if="submitError" class="study-error" role="alert">{{ submitError }}</p>
        </template>
        <p v-else>Bạn đã ôn lại {{ round.total }} từ. Học lại cả bài để cập nhật điểm.</p>

        <template v-if="forgottenCards.length">
          <h3>Từ chưa nhớ ngay</h3>
          <ul class="forgotten-list">
            <li v-for="card in forgottenCards" :key="card.number">
              <strong lang="ja">{{ card.word }}</strong>
              <span v-if="card.reading" lang="ja">{{ card.reading }}</span>
              <span>{{ card.meaning }}</span>
            </li>
          </ul>
        </template>
        <p v-else-if="mode === 'score' && !submitting" class="round-best">Bạn nhớ tất cả các thẻ ngay lần đầu. Tuyệt vời!</p>

        <div class="study-actions">
          <button v-if="submitError" class="study-button" type="button" :disabled="submitting" @click="submit()">Lưu lại</button>
          <button v-if="forgottenCards.length" class="study-button" type="button" @click="begin('practice')">Ôn lại {{ forgottenCards.length }} từ chưa nhớ</button>
          <button class="study-button secondary" type="button" @click="begin('score')">Học lại cả bài</button>
        </div>
      </section>
      <RouterLink class="back-link" :to="`/course/${route.params.courseId}/books`">← Quay lại khóa học</RouterLink>
    </template>
  </main>
</template>

<style scoped>
.flashcard-page { max-width: 900px; margin: 0 auto; }
.eyebrow { margin: 0 0 6px; color: var(--jade); font-size: 13px; font-weight: 750; }
.deck-toolbar { display: flex; align-items: center; gap: 12px; margin: 22px 0 16px; padding: 14px 16px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); }
.deck-toolbar label { font-weight: 700; color: var(--text-body); }
.deck-toolbar select { min-width: 120px; padding: 9px 12px; border: 1px solid var(--jade-line); border-radius: 10px; background: var(--surface); color: var(--text-strong); }
.deck-toolbar span { margin-left: auto; color: var(--text-soft); font-size: 14px; }
.card-stage { perspective: 1200px; }
.flip-card { display: block; width: 100%; height: 500px; padding: 0; border: 0; border-radius: 26px; background: transparent; cursor: pointer; text-align: inherit; }
.flip-card:focus-visible { outline: 4px solid var(--jade); outline-offset: 5px; }
.flip-card-inner { position: relative; display: block; width: 100%; height: 100%; transform-style: preserve-3d; transition: transform .45s cubic-bezier(.2,.7,.2,1); }
.flip-card.flipped .flip-card-inner { transform: rotateY(180deg); }
.card-face { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 36px; border: 1px solid var(--line); border-radius: 26px; box-shadow: 0 18px 55px rgb(0 0 0 / 39%); backface-visibility: hidden; }
.card-front { background: radial-gradient(circle at top right, var(--jade-wash) 0, transparent 36%), linear-gradient(145deg,var(--surface),var(--surface-2)); }
.card-back { overflow-y: auto; transform: rotateY(180deg); background: radial-gradient(circle at bottom left, var(--moss-wash) 0, transparent 38%), linear-gradient(145deg,var(--surface),var(--surface-2)); }
.card-face strong { color: var(--jade-bright); font-family: 'Noto Sans JP', sans-serif; font-size: clamp(42px, 8vw, 72px); font-weight: 750; line-height: 1.25; text-align: center; overflow-wrap: anywhere; }
.card-back .answer-reading { font-size: clamp(28px, 5vw, 42px); }
.card-number { position: absolute; top: 24px; left: 26px; color: var(--text-soft); font-size: 14px; font-weight: 650; }
.sino-vietnamese { margin-top: 12px; color: var(--jade); font-size: 17px; font-weight: 750; letter-spacing: .035em; text-align: center; }
.sino-vietnamese > span { margin-right: 8px; color: var(--text-soft); font-size: 12px; }
.meaning { margin-top: 12px; color: var(--moss); font-size: clamp(20px, 4vw, 27px); font-weight: 650; text-align: center; }
.example-block { width: min(100%, 650px); margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--moss-line); text-align: center; }
.example-label { display: block; margin-bottom: 8px; color: var(--text-soft); font-size: 12px; font-weight: 750; }
.example-japanese { display: block; color: var(--text-strong); font-family: 'Noto Sans JP', sans-serif; font-size: clamp(18px, 3vw, 23px); font-weight: 650; line-height: 1.55; }
.example-vietnamese { display: block; margin-top: 7px; color: var(--text-soft); font-size: 16px; line-height: 1.5; }
.flip-hint { position: absolute; bottom: 24px; color: var(--text-soft); font-size: 13px; }
.card-controls { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 18px; margin-top: 22px; }
.card-controls button:last-child { justify-self: end; }
.card-controls span { color: var(--text-soft); font-weight: 700; }
.progress-track { height: 7px; margin: 18px 0; overflow: hidden; border-radius: 999px; background: var(--surface-3); }
.progress-track span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg,var(--jade-fill),var(--moss-fill)); transition: width .2s ease; }
.back-link { display: inline-block; margin-top: 4px; color: var(--jade); font-weight: 650; text-decoration: none; }
@media (max-width: 600px) {
  .deck-toolbar { align-items: flex-start; flex-wrap: wrap; }
  .deck-toolbar span { width: 100%; margin-left: 0; }
  .flip-card { height: 500px; }
  .card-face { padding: 54px 20px 52px; }
  .card-controls { grid-template-columns: 1fr 1fr; gap: 10px; }
  .card-controls span { grid-column: 1 / -1; grid-row: 1; text-align: center; }
  .card-controls button { width: 100%; }
}
@media (prefers-reduced-motion: reduce) { .flip-card-inner { transition: none; } }
.card-controls.rating button:first-child { justify-self: start; }
.card-controls.rating button { min-width: 150px; }
.card-controls.rating button:disabled { opacity: .45; cursor: not-allowed; }
.card-controls kbd { margin-left: 6px; padding: 1px 6px; border-radius: 5px; background: rgb(0 0 0 / 35%); color: inherit; font-size: 12px; box-shadow: none; }
.study-button.forgot { border-color: var(--crimson); background: var(--surface); color: var(--crimson); }
.study-button.forgot:hover:not(:disabled) { background: var(--crimson-wash); }
.study-button.remembered { border-color: var(--moss); background: var(--moss-fill); color: var(--text-strong); }
.study-button.remembered:hover:not(:disabled) { background: var(--moss-fill); }
.round-meta { text-align: center; }
.rate-hint { margin: 10px 0 0; color: var(--text-soft); font-size: 13px; text-align: center; }
.round-result { margin-top: 22px; }
.round-result h2 { margin: 0 0 14px; }
.round-result h3 { margin: 20px 0 10px; font-size: 16px; color: var(--text-strong); }
.round-score { display: flex; align-items: center; gap: 20px; }
.round-score > strong { font-size: 56px; font-weight: 750; line-height: 1; color: var(--jade); font-variant-numeric: tabular-nums; }
.round-score p { margin: 0 0 6px; }
.round-best { margin: 0; color: var(--text-soft); }
.forgotten-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; margin: 0; padding: 0; list-style: none; }
.forgotten-list li { display: grid; gap: 2px; padding: 10px 12px; border: 1px solid var(--crimson-line); border-radius: 10px; background: var(--surface-2); }
.forgotten-list strong { font-family: 'Noto Sans JP', sans-serif; font-size: 20px; color: var(--jade-bright); }
.forgotten-list span { color: var(--text-soft); font-size: 14px; }
@media (max-width: 600px) { .card-controls.rating button { min-width: 0; } }
</style>
