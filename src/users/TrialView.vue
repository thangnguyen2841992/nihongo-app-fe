<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  answerTrial, nextTrialQuestion, startTrial, type TrialAnswer, type TrialQuestion, type TrialResult, type TrialView,
} from '@/api/cultivation'
import { refreshToday } from '@/api/game'
import { apiErrorMessage, apiErrorResponse } from '@/services/apiError'
import JapaneseText from '@/components/common/JapaneseText.vue'
import './studyPages.css'

/**
 * One cultivation test: a tribulation ("thiên kiếp") or the placement test ("trắc linh căn"). The server asks, times
 * and grades; this page only shows a question at a time. Placement answers are not judged until the end.
 */
const MAX_WRONG = 2
/** Questions of the first placement round. */
const ROUND = 15
/** A new question takes no answer at first: the second half of a double click would answer it unread. */
const SETTLE_MS = 300

const route = useRoute()
const router = useRouter()
const tribulation = computed(() => route.params.type !== 'placement')

const trial = ref<TrialView | null>(null)
const question = ref<TrialQuestion | null>(null)
const chosen = ref<string | null>(null)
const feedback = ref<TrialAnswer | null>(null)
const wrong = ref(0)
const betweenRounds = ref(false)
const result = ref<TrialResult | null>(null)
const remainingMs = ref(0)
const busy = ref(false)
const error = ref('')
/** What to do again after a network error. */
const retry = ref<(() => void) | null>(null)

let deadline = 0
let shownAt = 0
let frame = 0
let pause: ReturnType<typeof setTimeout> | undefined
let left = false

const shield = computed(() => Math.max(0, MAX_WRONG - wrong.value))
const seconds = computed(() => Math.ceil(remainingMs.value / 1000))

function stopClock() {
  cancelAnimationFrame(frame)
  frame = 0
}
function tick() {
  remainingMs.value = Math.max(0, deadline - performance.now())
  if (remainingMs.value <= 0) {
    stopClock()
    void answer('')
    return
  }
  frame = requestAnimationFrame(tick)
}

async function begin() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const started = await startTrial(tribulation.value ? 'TRIBULATION' : 'PLACEMENT')
    if (left) return
    trial.value = started
    wrong.value = started.wrong
  } catch (e) {
    if (left || (apiErrorResponse(e)?.status === 410 && over(e))) return
    error.value = apiErrorMessage(e, 'Chưa bắt đầu được bài thi. Hãy thử lại.')
    return
  } finally {
    busy.value = false
  }
  await loadQuestion()
}

async function loadQuestion() {
  if (!trial.value || busy.value) return
  busy.value = true
  error.value = ''
  retry.value = null
  try {
    const next = await nextTrialQuestion(trial.value.id)
    if (left) return
    question.value = next
    feedback.value = null
    chosen.value = null
    betweenRounds.value = false
    remainingMs.value = next.remainingMs
    shownAt = performance.now()
    deadline = shownAt + next.remainingMs
    stopClock()
    frame = requestAnimationFrame(tick)
  } catch (e) {
    if (left || over(e)) return
    error.value = apiErrorMessage(e, 'Chưa tải được câu hỏi.')
    retry.value = () => void loadQuestion()
  } finally {
    busy.value = false
  }
}

/** The learner's own choice, by click or key. */
function choose(option: string) {
  if (performance.now() - shownAt >= SETTLE_MS) void answer(option)
}

async function answer(option: string) {
  if (!question.value || chosen.value !== null) return
  chosen.value = option
  stopClock()
  await send()
}

/** Sends the chosen answer; the server grades it once, so sending it again after a network error is safe. */
async function send() {
  if (!trial.value || !question.value || chosen.value === null || busy.value) return
  busy.value = true
  error.value = ''
  retry.value = null
  try {
    const graded = await answerTrial(trial.value.id, question.value.index, chosen.value)
    if (left) return
    wrong.value = graded.wrong
    if (graded.correct === null) {
      busy.value = false
      advance(graded)
    } else {
      feedback.value = graded
      pause = setTimeout(() => advance(graded), graded.correct ? 700 : 1400)
    }
  } catch (e) {
    if (left) return
    if (apiErrorResponse(e)?.status === 409) {
      // Answered in another tab: go on from the server's current question.
      busy.value = false
      await loadQuestion()
    } else if (!over(e)) {
      error.value = apiErrorMessage(e, 'Chưa gửi được câu trả lời. Đồng hồ vẫn chạy, bạn gửi lại ngay nhé.')
      retry.value = () => void send()
    }
  } finally {
    busy.value = false
  }
}

function advance(graded: TrialAnswer) {
  if (graded.result) {
    result.value = graded.result
    question.value = null
    void refreshToday(0).catch(() => {})
  } else if (graded.secondRound) {
    question.value = null
    betweenRounds.value = true
  } else {
    void loadQuestion()
  }
}

/** The trial is closed on the server (its time was over, or it was finished in another tab). */
function over(e: unknown) {
  const status = apiErrorResponse(e)?.status
  if (status !== 410 && status !== 409) return false
  void router.push({ name: 'cultivation', query: status === 410 ? { settled: '1' } : {} })
  return true
}

function onKey(event: KeyboardEvent) {
  if (!question.value || chosen.value !== null || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
  if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return
  const index = Number(event.key) - 1
  if (index >= 0 && index < question.value.options.length) choose(question.value.options[index]!)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  left = true
  stopClock()
  clearTimeout(pause)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page">
    <h1 class="trial-title">{{ tribulation ? 'Thiên kiếp' : 'Trắc linh căn' }}</h1>
    <p v-if="error" class="study-error" role="alert">{{ error }} <button v-if="retry" type="button" class="resend" @click="retry()">Gửi lại</button></p>

    <section v-if="!trial" class="study-panel intro">
      <template v-if="tribulation">
        <p>10 câu về từ vựng, ngữ pháp và cách đọc kanji trong phần bạn đã học. Mỗi câu 30 giây.</p>
        <ul>
          <li>Hộ thể đỡ được 2 câu sai, sai câu thứ 3 là dừng.</li>
          <li>Mỗi ngày được thử một lần. Trượt không mất tu vi hay xu.</li>
          <li>Phải làm xong trong 10 phút, kể cả khi bạn rời trang.</li>
        </ul>
      </template>
      <template v-else>
        <p>15 câu trình độ N4. Đúng từ 11 câu thì làm thêm 15 câu N3. Mỗi câu 30 giây.</p>
        <ul>
          <li>Câu nào không biết thì bấm “Không biết”, đoán bừa sẽ làm kết quả sai lệch.</li>
          <li>Kết quả chỉ có thể nâng cảnh giới của bạn, không bao giờ hạ. Thi lại được sau 30 ngày.</li>
          <li>Phải làm xong trong 30 phút, kể cả khi bạn rời trang.</li>
        </ul>
      </template>
      <div class="study-actions">
        <button type="button" class="study-button trial-begin" :disabled="busy" @click="begin">{{ busy ? 'Đang mở…' : 'Bắt đầu' }}</button>
        <RouterLink class="study-button ghost" :to="{ name: 'cultivation' }">Quay lại</RouterLink>
      </div>
    </section>

    <section v-else-if="question" class="study-panel" aria-labelledby="trial-q">
      <div class="play-meta">
        <span v-if="tribulation">Thiên lôi {{ question.index + 1 }}/{{ question.total }}</span>
        <span v-else>{{ question.index < ROUND ? 'Vòng 1: N4' : 'Vòng 2: N3' }} · Câu {{ question.index + 1 }}/{{ question.total }}</span>
        <span v-if="tribulation" class="shield"><i v-for="n in MAX_WRONG" :key="n" class="bi" :class="n <= shield ? 'bi-shield-fill' : 'bi-shield'" aria-hidden="true"></i>Hộ thể còn {{ shield }}</span>
        <span>{{ seconds }} giây</span>
      </div>
      <div class="timer" :class="{ low: remainingMs < question.limitMs * 0.3 }" aria-hidden="true"><span :style="{ width: `${(remainingMs / question.limitMs) * 100}%` }"></span></div>
      <p class="prompt-label">{{ question.question }}</p>
      <p id="trial-q" class="prompt" :lang="question.promptLang">
        <JapaneseText v-if="question.promptLang === 'ja'" :key="question.index" :text="question.prompt" :readings="false" />
        <template v-else>{{ question.prompt }}</template>
      </p>
      <ol class="trial-options">
        <li v-for="(option, i) in question.options" :key="option">
          <button type="button" class="trial-option" :lang="question.optionLang" :disabled="chosen !== null"
                  :class="{ chosen: chosen === option, correct: feedback?.correct && chosen === option, wrong: feedback?.correct === false && chosen === option }"
                  @click="choose(option)"><kbd aria-hidden="true">{{ i + 1 }}</kbd>{{ option }}</button>
        </li>
      </ol>
      <button v-if="!tribulation" type="button" class="study-button ghost dont-know" :disabled="chosen !== null" @click="choose('')">Không biết</button>
      <p v-if="feedback" class="trial-feedback" :class="feedback.correct ? 'ok' : 'no'" role="status">
        {{ feedback.correct ? 'Đúng, đỡ được đạo lôi này!' : feedback.timedOut || chosen === '' ? 'Hết giờ!' : 'Sai rồi!' }}
      </p>
    </section>

    <section v-else-if="betweenRounds" class="study-panel" role="status">
      <h2>Vòng 2: N3</h2>
      <p>Bạn đã qua vòng N4. Còn 15 câu N3 nữa, câu nào không biết cứ bấm “Không biết”.</p>
      <button type="button" class="study-button second-round" :disabled="busy" @click="loadQuestion">Làm vòng 2</button>
    </section>

    <template v-else-if="result">
      <section class="study-panel result" :class="{ passed: result.passed }" role="status">
        <i class="bi" :class="result.passed ? 'bi-stars' : 'bi-cloud-lightning-rain'" aria-hidden="true"></i>
        <template v-if="result.type === 'TRIBULATION'">
          <h2>{{ result.passed ? 'Đột phá thành công!' : 'Chưa qua thiên kiếp' }}</h2>
          <p v-if="result.passed">Bạn đã lên <b>{{ result.realm.fullName }}</b>. Đúng {{ result.correct }}/{{ result.total }} câu.</p>
          <p v-else>Đúng {{ result.correct }} câu. Tu vi vẫn giữ nguyên, mai bạn được thử lại. Xem lại các câu sai bên dưới nhé.</p>
        </template>
        <template v-else>
          <h2>Bạn được xếp vào {{ result.placed }}</h2>
          <p>Đúng {{ result.correct }}/{{ result.total }} câu. Cảnh giới hiện tại của bạn: <b>{{ result.realm.fullName }}</b>.</p>
        </template>
        <div class="study-actions"><RouterLink class="study-button" :to="{ name: 'cultivation' }">Về trang Tu luyện</RouterLink></div>
      </section>
      <section v-if="result.mistakes.length" class="study-panel mistakes" aria-labelledby="mistakes">
        <h2 id="mistakes">Câu sai ({{ result.mistakes.length }})</h2>
        <ul>
          <li v-for="(m, i) in result.mistakes" :key="i">
            <strong>{{ m.prompt }}</strong> <span class="study-meta">{{ m.question }}</span>
            <p>Đáp án: <b>{{ m.expected }}</b> · {{ m.timedOut ? `Hết giờ${m.choice ? ` (bạn chọn: ${m.choice})` : ''}` : m.choice ? `Bạn chọn: ${m.choice}` : 'Bạn chưa trả lời' }}</p>
            <p v-if="m.note" class="study-meta">{{ m.note }}</p>
          </li>
        </ul>
      </section>
    </template>

    <div v-else-if="busy" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải câu hỏi…</div>
  </main>
</template>

<style scoped>
.trial-title { margin: 0 0 14px; color: var(--text-strong); font-size: 24px; font-weight: 700; }
.study-panel + .study-panel { margin-top: 16px; }
.intro ul { margin: 0; padding-left: 20px; color: var(--text-body); line-height: 1.8; }
.play-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; color: var(--text-soft); font-weight: 600; font-variant-numeric: tabular-nums; }
.shield { display: inline-flex; align-items: center; gap: 5px; color: var(--azure); }
.timer { height: 8px; margin: 8px 0 16px; border-radius: 99px; background: var(--jade-wash); overflow: hidden; }
.timer span { display: block; height: 100%; background: var(--azure-fill); }
.timer.low span { background: var(--crimson-fill); }
.prompt-label { margin: 0 !important; }
.prompt { margin: 6px 0 16px !important; color: var(--text-strong) !important; font-size: 28px; font-weight: 700; overflow-wrap: anywhere; }
.trial-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.trial-option { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 56px; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface); color: var(--text-strong); font-size: 17px; text-align: left; }
.trial-option:hover:not(:disabled) { border-color: var(--azure); background: var(--surface-2); }
.trial-option kbd { padding: 2px 7px; border-radius: 6px; background: var(--surface-3); color: var(--text-body); font-size: 12px; }
.trial-option.chosen { border-color: var(--azure); }
.trial-option.correct { border-color: var(--moss); background: var(--moss-wash); }
.trial-option.wrong { border-color: var(--crimson); background: var(--crimson-wash); }
.dont-know { margin-top: 12px; }
.trial-feedback { margin: 12px 0 0 !important; font-weight: 700; }
.trial-feedback.ok { color: var(--moss) !important; }
.trial-feedback.no { color: var(--crimson) !important; }
.result { text-align: center; }
.result > i { font-size: 54px; color: var(--text-soft); }
.result.passed > i { color: var(--gold); animation: ascend .6s ease-out; }
.result h2 { font-size: 26px; }
.result .study-actions { justify-content: center; }
.mistakes ul { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; }
.mistakes li { padding-top: 12px; border-top: 1px solid var(--line); }
.mistakes strong { color: var(--text-strong); font-size: 18px; }
.mistakes li p { margin: 4px 0 0; }
@keyframes ascend { from { transform: translateY(14px) scale(.8); opacity: 0; } }
@media (max-width: 480px) { .play-meta { gap: 4px 8px; font-size: 13px; } }
@media (prefers-reduced-motion: reduce) { .result.passed > i { animation: none; } }
</style>
