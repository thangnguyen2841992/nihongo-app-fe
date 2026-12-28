<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  answerTrial, getCultivation, nextTrialQuestion, startTrial, TRIAL_ROUTES, type Entrance, type RealmView, type StageTest, type TrialAnswer, type TrialQuestion, type TrialResult, type TrialType, type TrialView,
} from '@/api/cultivation'
import { gameToday, refreshToday } from '@/api/game'
import { apiErrorMessage, apiErrorResponse } from '@/services/apiError'
import RealmBreakthrough from '@/components/game/RealmBreakthrough.vue'
import RealmEmblem from '@/components/game/RealmEmblem.vue'
import OralCheck from '@/components/game/OralCheck.vue'
import OralQuestion from '@/components/game/OralQuestion.vue'
import JapaneseText from '@/components/common/JapaneseText.vue'
import './studyPages.css'

/**
 * One cultivation test: into the next stage, a tribulation ("thiên kiếp") or the entrance test ("thi vượt cấp"). The
 * server asks, times and grades; this page only shows (or plays) a question at a time. Only a tribulation judges each
 * answer at once.
 */
const MAX_WRONG = 2
/** A new question takes no answer at first: the second half of a double click would answer it unread. */
const SETTLE_MS = 300
/** A sentence is sent this long before its time is over, or the server would find it late. */
const SEND_EARLY_MS = 900

const route = useRoute()
const router = useRouter()
const type = computed(() => (Object.keys(TRIAL_ROUTES) as TrialType[]).find(key => TRIAL_ROUTES[key] === route.params.type) ?? 'TRIBULATION')
const tribulation = computed(() => type.value === 'TRIBULATION')
const placement = computed(() => type.value === 'PLACEMENT')
/** The speaker and microphone work, or the test has already begun: its clock is running. */
const checked = ref(false)
const resuming = ref(false)
const oral = ref<{ current: () => string } | null>(null)
/** Realm the chosen entrance test opens; absent when an unfinished test is resumed. */
const target = computed(() => (route.query.target ? Number(route.query.target) : undefined))

const trial = ref<TrialView | null>(null)
const question = ref<TrialQuestion | null>(null)
const chosen = ref<string | null>(null)
const feedback = ref<TrialAnswer | null>(null)
const wrong = ref(0)
/** What the entrance test asks; null until known. */
const entrance = ref<Entrance | null>(null)
/** What the test into the next stage asks; null until known. */
const stage = ref<StageTest | null>(null)
const goal = computed(() => trial.value?.target ?? entrance.value?.target ?? stage.value?.target)
const result = ref<TrialResult | null>(null)
/** The realm before this test, to tell whether the result opened a new one. */
const before = ref<RealmView | null>(null)
const celebrating = ref(false)
/** A failed entrance test can still open a lower realm than the one aimed at. */
const ascended = computed(() => !!result.value && (result.value.passed || (!!before.value && result.value.realm.index > before.value.index)))
const oralScore = computed(() => {
  const levels = result.value?.levels.filter(l => l.oralTotal) ?? []
  return levels.length ? `, phần nghe nói ${levels.map(l => `${levels.length > 1 ? `${l.level} ` : ''}${l.oral}/${l.oralTotal}`).join(', ')}` : ''
})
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
  const sentence = question.value?.kind === 'DICTATION' || question.value?.kind === 'SHADOWING'
  if (remainingMs.value <= (sentence ? SEND_EARLY_MS : 0)) {
    stopClock()
    void answer(sentence ? oral.value?.current() ?? '' : '')
    return
  }
  frame = requestAnimationFrame(tick)
}

async function begin() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const started = await (placement.value ? startTrial('PLACEMENT', target.value) : startTrial(type.value))
    if (left) return
    trial.value = started
    before.value ??= gameToday.value?.realm ?? null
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
    celebrating.value = ascended.value
    question.value = null
    void refreshToday(0).catch(() => {})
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
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  // Only for the introduction: the test can start without it.
  try {
    const { entrances, active, realm, stage: next } = await getCultivation()
    before.value = realm
    resuming.value = active?.type === type.value
    if (next?.type === type.value) stage.value = next
    if (!placement.value) return
    entrance.value = entrances.find(test => (target.value === undefined ? test.target === active?.target : test.realm === target.value)) ?? null
  } catch { /* the server still checks on start */ }
})
onBeforeUnmount(() => {
  left = true
  stopClock()
  clearTimeout(pause)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page">
    <h1 class="trial-title">{{ tribulation ? 'Thiên kiếp' : placement ? 'Thi vượt cấp' : 'Kiểm tra' }}{{ goal ? ` lên ${goal}` : '' }}</h1>
    <p v-if="error" class="study-error" role="alert">{{ error }} <button v-if="retry" type="button" class="resend" @click="retry()">Gửi lại</button></p>

    <section v-if="!trial" class="study-panel intro">
      <template v-if="tribulation">
        <p>10 câu của cấp bạn đang học: 5 câu từ vựng, ngữ pháp, kanji và 5 câu nghe, chép chính tả, shadowing.</p>
        <ul>
          <li>Hộ thể đỡ được 2 câu sai, sai câu thứ 3 là dừng.</li>
          <li>Mỗi ngày được thử một lần. Trượt không mất tu vi hay xu.</li>
          <li>Phải làm xong trong 10 phút, kể cả khi bạn rời trang.</li>
        </ul>
      </template>
      <template v-else-if="!placement">
        <p v-if="stage">{{ stage.questions }} câu, nội dung: {{ stage.lessons }}. Một nửa là nghe, chép chính tả và shadowing.</p>
        <p v-else>Bài kiểm tra các bài đã học của chặng này. Một nửa là nghe, chép chính tả và shadowing.</p>
        <ul>
          <li v-if="stage">Đạt khi đúng từ {{ stage.pass }}/{{ stage.questions }} câu, trong đó phần nghe nói từ {{ stage.oralPass }}/{{ stage.oral }}.</li>
          <li>Mỗi ngày được thử một lần. Trượt không mất tu vi hay xu.</li>
          <li>Đồng hồ vẫn chạy khi bạn rời trang<template v-if="stage">, tối đa {{ stage.minutes }} phút</template>.</li>
        </ul>
      </template>
      <template v-else>
        <p v-if="entrance">{{ entrance.questions }} câu {{ entrance.levels.join(' và ') }} để vào thẳng {{ entrance.target }}. Một nửa là nghe, chép chính tả và shadowing.</p>
        <p v-else>Bài tổng hợp các cấp bên dưới để vào thẳng cảnh giới cao hơn. Một nửa là nghe, chép chính tả và shadowing.</p>
        <ul>
          <li v-if="entrance">Đạt khi đúng từ {{ entrance.pass }}/{{ entrance.questions }} câu<template v-if="entrance.levels.length > 1">, và mỗi cấp đúng ít nhất {{ entrance.levelPass }}/{{ entrance.perLevel }}</template>. Phần nghe nói đúng từ {{ entrance.oralPass }}/{{ entrance.oral }}{{ entrance.levels.length > 1 ? ' mỗi cấp' : '' }}.</li>
          <li>Câu nào không biết thì bấm “Không biết”, đoán bừa sẽ làm kết quả sai lệch.</li>
          <li>Kết quả chỉ có thể nâng cảnh giới của bạn, không bao giờ hạ. Thi lại được sau 7 ngày.</li>
          <li>Đồng hồ vẫn chạy khi bạn rời trang<template v-if="entrance">, tối đa {{ entrance.minutes }} phút</template>.</li>
        </ul>
      </template>
      <ul class="oral-rules">
        <li>Câu chọn đáp án có 30 giây; câu chép và nói lại có 60 giây.</li>
        <li>Mỗi câu được nghe tối đa 2 lần. Chép giống từ 80%, nói giống từ 70% là đúng.</li>
      </ul>
      <OralCheck v-if="!resuming" @ready="checked = true" />
      <div class="study-actions">
        <button type="button" class="study-button trial-begin" :disabled="busy || !(checked || resuming)" @click="begin">{{ busy ? 'Đang mở…' : 'Bắt đầu' }}</button>
        <RouterLink class="study-button ghost" :to="{ name: 'cultivation' }">Quay lại</RouterLink>
      </div>
    </section>

    <section v-else-if="question" class="study-panel" aria-labelledby="trial-q">
      <div class="play-meta">
        <span v-if="tribulation">Thiên lôi {{ question.index + 1 }}/{{ question.total }}</span>
        <span v-else>Câu {{ question.index + 1 }}/{{ question.total }}</span>
        <span v-if="tribulation" class="shield"><i v-for="n in MAX_WRONG" :key="n" class="bi" :class="n <= shield ? 'bi-shield-fill' : 'bi-shield'" aria-hidden="true"></i>Hộ thể còn {{ shield }}</span>
        <span>{{ seconds }} giây</span>
      </div>
      <div class="timer" :class="{ low: remainingMs < question.limitMs * 0.3 }" aria-hidden="true"><span :style="{ width: `${(remainingMs / question.limitMs) * 100}%` }"></span></div>
      <p class="prompt-label">{{ question.question }}</p>
      <OralQuestion v-if="question.kind !== 'CHOICE'" id="trial-q" ref="oral" :key="`oral-${question.index}`" :trial-id="trial.id" :question="question" :locked="chosen !== null" @answer="answer" />
      <p v-else id="trial-q" class="prompt" :lang="question.promptLang">
        <JapaneseText v-if="question.promptLang === 'ja'" :key="question.index" :text="question.prompt" :readings="false" />
        <template v-else>{{ question.prompt }}</template>
      </p>
      <ol v-if="question.options.length" class="trial-options">
        <li v-for="(option, i) in question.options" :key="option">
          <button type="button" class="trial-option" :lang="question.optionLang" :disabled="chosen !== null"
                  :class="{ chosen: chosen === option, correct: feedback?.correct && chosen === option, wrong: feedback?.correct === false && chosen === option }"
                  @click="choose(option)"><kbd aria-hidden="true">{{ i + 1 }}</kbd>{{ option }}</button>
        </li>
      </ol>
      <button v-if="!tribulation || !question.options.length" type="button" class="study-button ghost dont-know" :disabled="chosen !== null" @click="choose('')">Không biết</button>
      <p v-if="feedback" class="trial-feedback" :class="feedback.correct ? 'ok' : 'no'" role="status">
        {{ feedback.correct ? 'Đúng, đỡ được đạo lôi này!' : feedback.timedOut || remainingMs <= 0 ? 'Hết giờ!' : 'Sai rồi!' }}
      </p>
    </section>

    <template v-else-if="result">
      <RealmBreakthrough v-if="celebrating" :realm="result.realm" :from="result.realm.index === before?.index ? before.fullName : before?.name" @close="celebrating = false" />
      <section class="study-panel result" :class="{ passed: ascended }" :data-realm="result.realm.index" role="status">
        <RealmEmblem v-if="ascended" class="result-emblem" :realm="result.realm.index" :stage="result.realm.stage" :size="150" animated />
        <i v-else class="bi bi-cloud-lightning-rain" aria-hidden="true"></i>
        <template v-if="result.type === 'TRIBULATION'">
          <h2>{{ result.passed ? 'Đột phá thành công!' : 'Chưa qua thiên kiếp' }}</h2>
          <p v-if="result.passed">Bạn đã lên <b>{{ result.realm.fullName }}</b>. Đúng {{ result.correct }}/{{ result.total }} câu.</p>
          <p v-else>Đúng {{ result.correct }} câu. Tu vi vẫn giữ nguyên, mai bạn được thử lại. Xem lại các câu sai bên dưới nhé.</p>
        </template>
        <template v-else-if="result.type !== 'PLACEMENT'">
          <h2>{{ result.passed ? `Đạt! Bạn lên ${trial.target}` : 'Chưa đạt lần này' }}</h2>
          <p>Đúng {{ result.correct }}/{{ result.total }} câu{{ oralScore }}. Cảnh giới hiện tại của bạn: <b>{{ result.realm.fullName }}</b>.</p>
          <p v-if="!result.passed">Tu vi vẫn giữ nguyên, mai bạn được thử lại. Xem lại các câu sai bên dưới nhé.</p>
        </template>
        <template v-else>
          <h2>{{ result.passed ? `Đạt! Bạn vào thẳng ${result.placed}` : ascended ? `Bạn đã lên ${result.realm.name}!` : 'Chưa đạt lần này' }}</h2>
          <p>Đúng {{ result.correct }}/{{ result.total }} câu ({{ result.levels.map(l => `${l.level}: ${l.correct}/${l.total}`).join(', ') }}){{ oralScore }}. Cảnh giới hiện tại của bạn: <b>{{ result.realm.fullName }}</b>.</p>
          <p v-if="ascended && !result.passed">Bạn chưa đủ điểm cho {{ trial.target }}, nhưng phần đã vững giúp bạn lên {{ result.realm.name }}. Thi lại bài này sau 7 ngày.</p>
          <p v-else-if="!result.passed">Bạn vẫn học tiếp bình thường và thi lại bài này sau 7 ngày.</p>
        </template>
        <div class="study-actions">
          <RouterLink class="study-button" :to="{ name: 'cultivation' }">Về trang Tu luyện</RouterLink>
          <button v-if="ascended" type="button" class="study-button ghost replay" @click="celebrating = true">Xem lại khoảnh khắc đột phá</button>
        </div>
      </section>
      <section v-if="result.mistakes.length" class="study-panel mistakes" aria-labelledby="mistakes">
        <h2 id="mistakes">Câu sai ({{ result.mistakes.length }})</h2>
        <ul>
          <li v-for="(m, i) in result.mistakes" :key="i">
            <strong v-if="m.prompt">{{ m.prompt }}</strong> <span class="study-meta">{{ m.question }}</span>
            <p>Đáp án: <b>{{ m.expected }}</b> · {{ m.timedOut ? `Hết giờ${m.choice ? ` (bạn trả lời: ${m.choice})` : ''}` : m.choice ? `Bạn trả lời: ${m.choice}` : 'Bạn chưa trả lời' }}</p>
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
.result.passed { border-color: rgb(var(--realm-rgb) / 60%); background: radial-gradient(circle at 50% 0, rgb(var(--realm-rgb) / 24%), transparent 65%), var(--surface); }
.result-emblem { margin-bottom: 8px; }
.result h2 { font-size: 26px; }
.result .study-actions { justify-content: center; }
.mistakes ul { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; }
.mistakes li { padding-top: 12px; border-top: 1px solid var(--line); }
.mistakes strong { color: var(--text-strong); font-size: 18px; }
.mistakes li p { margin: 4px 0 0; }
@media (max-width: 480px) { .play-meta { gap: 4px 8px; font-size: 13px; } }
</style>
