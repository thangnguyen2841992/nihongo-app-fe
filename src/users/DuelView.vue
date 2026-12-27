<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  answerDuel, countdownMs, createDuel, getDuel, joinDuel, listDuels, nextDuelQuestion, normalizeCode, refreshToday,
  type DuelAnswer, type DuelQuestion, type DuelView,
} from '@/api/game'
import { connectAuthenticatedRealtime, type RealtimeStatus } from '@/services/authenticatedRealtime'
import { apiErrorMessage } from '@/services/apiError'
import JapaneseText from '@/components/common/JapaneseText.vue'
import './studyPages.css'

/**
 * "Đấu 1–1": two learners of the course answer the same 10 questions; the server times and grades both. A notice on
 * the socket (or, if it is down, a short poll) tells the page when the opponent moved.
 */
const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const MODES = [
  { value: 'VOCABULARY', label: 'Từ vựng', icon: 'bi-translate' },
  { value: 'KANJI', label: 'Kanji', icon: 'bi-pencil' },
  { value: 'GRAMMAR', label: 'Ngữ pháp', icon: 'bi-diagram-3' },
] as const

const duel = ref<DuelView | null>(null)
const receivedAt = ref(0)
const recent = ref<DuelView[]>([])
const mode = ref<DuelView['mode']>('VOCABULARY')
const code = ref('')
const busy = ref(false)
const error = ref('')
const question = ref<DuelQuestion | null>(null)
const feedback = ref<DuelAnswer | null>(null)
const chosen = ref<string | null>(null)
const remainingMs = ref(0)
const now = ref(Date.now())
const realtime = ref<RealtimeStatus>('connecting')
const copied = ref(false)

let deadline = 0
let frame = 0
let ticker: ReturnType<typeof setInterval> | undefined
let poll: ReturnType<typeof setInterval> | undefined
let stopRealtime: (() => void) | undefined

const countdown = computed(() => (duel.value ? countdownMs(duel.value, receivedAt.value, now.value) : 0))
const playing = computed(() => duel.value?.status === 'PLAYING' && countdown.value === 0 && !duel.value.me.done)
const opponentPercent = computed(() => duel.value?.opponent ? (duel.value.opponent.position / duel.value.total) * 100 : 0)
const myPercent = computed(() => duel.value ? (duel.value.me.position / duel.value.total) * 100 : 0)

function show(view: DuelView) {
  duel.value = view
  receivedAt.value = Date.now()
}

async function loadRecent() {
  try { recent.value = await listDuels(courseId.value) } catch { /* the lobby still works */ }
}
async function refresh() {
  if (!duel.value) return
  try { show(await getDuel(courseId.value, duel.value.id)) } catch { /* next notice or poll retries */ }
}

async function create() {
  busy.value = true
  error.value = ''
  try {
    show(await createDuel(courseId.value, mode.value))
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tạo được phòng đấu.')
  } finally {
    busy.value = false
  }
}
async function join() {
  const value = normalizeCode(code.value)
  if (value.length < 6) { error.value = 'Mã phòng gồm 6 ký tự.'; return }
  busy.value = true
  error.value = ''
  try {
    show(await joinDuel(courseId.value, value))
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa vào được phòng đấu.')
  } finally {
    busy.value = false
  }
}
async function open(id: string) {
  error.value = ''
  try { show(await getDuel(courseId.value, id)) } catch (e) { error.value = apiErrorMessage(e, 'Không mở được trận đấu.') }
}
function leave() {
  duel.value = null
  question.value = null
  feedback.value = null
  stopClock()
  void loadRecent()
}
async function copyCode() {
  if (!duel.value?.code) return
  try {
    await navigator.clipboard.writeText(duel.value.code)
    copied.value = true
    setTimeout(() => { copied.value = false }, 1500)
  } catch { /* the code is visible anyway */ }
}

// ---------------------------------------------------------------- playing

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
async function loadQuestion() {
  if (!duel.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const q = await nextDuelQuestion(courseId.value, duel.value.id)
    question.value = q
    feedback.value = null
    chosen.value = null
    deadline = performance.now() + q.remainingMs
    stopClock()
    frame = requestAnimationFrame(tick)
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được câu hỏi.')
    await refresh()
  } finally {
    busy.value = false
  }
}
async function answer(option: string) {
  if (!duel.value || !question.value || chosen.value !== null) return
  chosen.value = option
  stopClock()
  try {
    const result = await answerDuel(courseId.value, duel.value.id, question.value.index, option)
    feedback.value = result
    show(result.duel)
    setTimeout(() => {
      if (duel.value?.status === 'PLAYING' && !duel.value.me.done) void loadQuestion()
      else question.value = null
    }, result.correct ? 700 : 1400)
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa gửi được câu trả lời.')
    chosen.value = null
    await refresh()
  }
}
function onKey(event: KeyboardEvent) {
  if (!question.value || chosen.value !== null) return
  const index = Number(event.key) - 1
  if (index >= 0 && index < question.value.options.length) void answer(question.value.options[index]!)
}

// Start asking questions once the countdown is over.
watch(playing, (value) => { if (value && !question.value) void loadQuestion() })
watch(() => duel.value?.status, (status, previous) => {
  if (status === 'FINISHED' && previous && previous !== 'FINISHED') void refreshToday(0).catch(() => {})
})

onMounted(() => {
  void loadRecent()
  // Opened from a friend invite (?join=CODE) or right after inviting a friend (?open=id).
  const joinCode = typeof route.query.join === 'string' ? normalizeCode(route.query.join) : ''
  const openId = typeof route.query.open === 'string' ? route.query.open : ''
  if (joinCode) { code.value = joinCode; void join() }
  else if (openId) void open(openId)
  ticker = setInterval(() => { now.value = Date.now() }, 200)
  // Polling backs up the socket while a duel is open (cheap: one small read every few seconds).
  poll = setInterval(() => {
    if (duel.value && ['WAITING', 'PLAYING'].includes(duel.value.status) && realtime.value !== 'live') void refresh()
  }, 3000)
  stopRealtime = connectAuthenticatedRealtime('/api/nihongo-user/wallets/ws', (subscribe) => {
    subscribe('/user/queue/duel', (message) => {
      try {
        const notice = JSON.parse(message.body) as { duelId?: string }
        if (notice.duelId && notice.duelId === duel.value?.id) void refresh()
      } catch { /* HTTP stays the source of truth */ }
    })
    void refresh()
  }, (status) => { realtime.value = status })
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  stopClock()
  clearInterval(ticker)
  clearInterval(poll)
  stopRealtime?.()
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page duel-page">
    <header class="study-hero duel-hero character-art art-nguyen-dao">
      <p class="study-eyebrow">Đấu 1–1 · 10 câu · 10 giây mỗi câu</p>
      <h1>Thách đấu bạn học</h1>
      <p>Tạo phòng rồi gửi mã cho bạn cùng khóa. Cả hai trả lời cùng một bộ câu hỏi — đúng càng nhanh càng nhiều điểm. Người thắng nhận +30 XP, ai tham gia cũng có +10 XP.</p>
    </header>

    <p v-if="error" class="study-error" role="alert">{{ error }}</p>

    <!-- Lobby -->
    <div v-if="!duel" class="duel-lobby">
      <section class="study-panel" aria-labelledby="create-title">
        <h2 id="create-title"><i class="bi bi-plus-circle" aria-hidden="true"></i> Tạo phòng đấu</h2>
        <div class="mode-row" role="radiogroup" aria-label="Chế độ">
          <button v-for="item in MODES" :key="item.value" type="button" class="mode-pill" :class="{ selected: mode === item.value }"
                  role="radio" :aria-checked="mode === item.value" @click="mode = item.value">
            <i class="bi" :class="item.icon" aria-hidden="true"></i> {{ item.label }}
          </button>
        </div>
        <button class="study-button duel-button" type="button" :disabled="busy" @click="create"><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i> Tạo phòng</button>
      </section>
      <section class="study-panel" aria-labelledby="join-title">
        <h2 id="join-title"><i class="bi bi-box-arrow-in-right" aria-hidden="true"></i> Vào phòng bằng mã</h2>
        <form class="join-form" @submit.prevent="join">
          <label class="visually-hidden" for="duel-code">Mã phòng</label>
          <input id="duel-code" v-model="code" class="code-input" maxlength="8" autocomplete="off" placeholder="VD: K7P2QX" @input="code = normalizeCode(code)" />
          <button class="study-button" type="submit" :disabled="busy">Vào đấu</button>
        </form>
      </section>
      <section v-if="recent.length" class="study-panel recent" aria-labelledby="recent-title">
        <h2 id="recent-title">Trận gần đây</h2>
        <ul class="recent-list">
          <li v-for="item in recent" :key="item.id">
            <span class="study-badge" :class="{ success: item.result === 'WIN', danger: item.result === 'LOSE' }">
              {{ item.result === 'WIN' ? 'Thắng' : item.result === 'LOSE' ? 'Thua' : item.result === 'DRAW' ? 'Hòa' : item.status === 'WAITING' ? 'Đang chờ' : item.status === 'PLAYING' ? 'Đang đấu' : 'Đã đóng' }}
            </span>
            <span>{{ item.opponent ? `với ${item.opponent.displayName}` : 'chưa có đối thủ' }} · {{ item.me.score }}<template v-if="item.opponent"> – {{ item.opponent.score }}</template></span>
            <button v-if="item.status === 'WAITING' || item.status === 'PLAYING'" type="button" class="study-button ghost" @click="open(item.id)">Mở</button>
          </li>
        </ul>
      </section>
    </div>

    <!-- Duel -->
    <template v-else>
      <section class="study-panel scoreboard" aria-label="Bảng điểm">
        <div class="player me">
          <strong>Bạn</strong>
          <span class="score">{{ duel.me.score }}</span>
          <span class="study-progress"><span :style="{ width: `${myPercent}%` }"></span></span>
          <small>{{ duel.me.position }}/{{ duel.total }} câu · đúng {{ duel.me.correct }}</small>
        </div>
        <span class="versus" aria-hidden="true">VS</span>
        <div class="player opponent">
          <strong>{{ duel.opponent?.displayName ?? 'Đang chờ…' }}</strong>
          <span class="score">{{ duel.opponent?.score ?? 0 }}</span>
          <span class="study-progress"><span :style="{ width: `${opponentPercent}%` }"></span></span>
          <small v-if="duel.opponent">{{ duel.opponent.position }}/{{ duel.total }} câu · đúng {{ duel.opponent.correct }}</small>
          <small v-else>&nbsp;</small>
        </div>
        <span class="live-dot" :class="realtime" :title="realtime === 'live' ? 'Cập nhật trực tiếp' : 'Đang cập nhật định kỳ'"><i class="bi bi-broadcast" aria-hidden="true"></i></span>
      </section>

      <section v-if="duel.status === 'WAITING'" class="study-panel waiting" aria-live="polite">
        <p>Gửi mã này cho bạn học cùng khóa:</p>
        <button type="button" class="room-code" :aria-label="`Mã phòng ${duel.code}, bấm để sao chép`" @click="copyCode">{{ duel.code }}</button>
        <p class="study-meta">{{ copied ? 'Đã sao chép!' : 'Bấm vào mã để sao chép. Phòng tự đóng sau 15 phút nếu không ai vào.' }}</p>
        <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <button type="button" class="study-button secondary" @click="leave">Quay lại</button>
      </section>

      <section v-else-if="duel.status === 'PLAYING' && countdown > 0" class="study-panel countdown" aria-live="assertive">
        <p>Đối thủ đã vào! Bắt đầu sau</p>
        <strong>{{ Math.ceil(countdown / 1000) }}</strong>
      </section>

      <section v-else-if="playing && question" class="study-panel play" aria-labelledby="duel-q">
        <div class="play-meta"><span>Câu {{ question.index + 1 }}/{{ question.total }}</span><span>{{ (remainingMs / 1000).toFixed(1) }} giây</span></div>
        <div class="timer" :class="{ low: remainingMs < question.limitMs * 0.3 }"><span :style="{ width: `${(remainingMs / question.limitMs) * 100}%` }"></span></div>
        <p class="prompt-label">{{ question.question }}</p>
        <p id="duel-q" class="prompt" :lang="question.promptLang">
          <JapaneseText v-if="question.promptLang === 'ja'" :key="question.index" :text="question.prompt" :readings="false" />
          <template v-else>{{ question.prompt }}</template>
        </p>
        <ol class="duel-options">
          <li v-for="(option, i) in question.options" :key="option">
            <button type="button" class="duel-option" :lang="question.optionLang" :disabled="chosen !== null"
                    :class="{ correct: feedback && option === feedback.expected, wrong: feedback && chosen === option && option !== feedback.expected }"
                    @click="answer(option)"><kbd aria-hidden="true">{{ i + 1 }}</kbd>{{ option }}</button>
          </li>
        </ol>
        <p v-if="feedback" class="duel-feedback" :class="feedback.correct ? 'ok' : 'no'" role="status">
          {{ feedback.correct ? `+${feedback.points} điểm` : feedback.timedOut ? `Hết giờ! Đáp án: ${feedback.expected}` : `Sai rồi! Đáp án: ${feedback.expected}` }}
        </p>
      </section>

      <section v-else-if="duel.status === 'PLAYING' && duel.me.done" class="study-panel waiting" aria-live="polite">
        <p>Bạn đã trả lời xong! Đang chờ {{ duel.opponent?.displayName ?? 'đối thủ' }} hoàn thành…</p>
        <div class="dots" aria-hidden="true"><span></span><span></span><span></span></div>
      </section>

      <section v-else-if="duel.status === 'FINISHED'" class="study-panel result" :class="duel.result?.toLowerCase()" role="status">
        <i class="bi" :class="duel.result === 'WIN' ? 'bi-trophy-fill' : duel.result === 'DRAW' ? 'bi-hand-thumbs-up' : 'bi-emoji-frown'" aria-hidden="true"></i>
        <h2>{{ duel.result === 'WIN' ? 'Bạn thắng!' : duel.result === 'DRAW' ? 'Hòa!' : 'Thua sát nút!' }}</h2>
        <p>{{ duel.me.score }} – {{ duel.opponent?.score ?? 0 }} · +{{ duel.result === 'WIN' ? 40 : 10 }} XP</p>
        <div class="study-actions"><button class="study-button" type="button" @click="leave">Đấu trận khác</button></div>
      </section>

      <section v-else-if="duel.status === 'EXPIRED'" class="study-panel">
        <p>Phòng đã đóng vì không có ai vào.</p>
        <button class="study-button" type="button" @click="leave">Tạo phòng mới</button>
      </section>

      <section v-else-if="busy" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải câu hỏi…</section>
    </template>
  </main>
</template>

<style scoped>
.duel-lobby { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; margin-top: 18px; }
.recent { grid-column: 1 / -1; }
.mode-row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.mode-pill { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border: 1px solid var(--line-strong); border-radius: 999px; background: var(--surface); color: var(--text-body); font-weight: 600; }
.mode-pill.selected { border-color: var(--azure); background: var(--jade-wash); color: var(--azure); }
.join-form { display: flex; gap: 8px; }
.code-input { flex: 1; min-width: 0; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 8px; font: 700 20px/1 ui-monospace, monospace; letter-spacing: 4px; text-transform: uppercase; }
.recent-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.recent-list li { display: flex; align-items: center; gap: 10px; }
.recent-list .study-button { margin-left: auto; min-height: 32px; }
.scoreboard { position: relative; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 16px; margin-top: 18px; }
.player { display: grid; gap: 6px; }
.player.opponent { text-align: right; }
.player .score { font-size: 32px; font-weight: 800; color: var(--text-strong); font-variant-numeric: tabular-nums; }
.player.me .study-progress span { background: var(--azure-fill); }
.player.opponent .study-progress span { background: var(--gold-fill); }
.versus { font-size: 22px; font-weight: 900; color: var(--text-soft); }
.live-dot { position: absolute; top: 10px; right: 12px; color: var(--text-soft); font-size: 13px; }
.live-dot.live { color: var(--moss); }
.waiting, .countdown, .result { margin-top: 16px; text-align: center; }
.room-code { margin: 8px auto; padding: 10px 26px; border: 2px dashed var(--azure); border-radius: 14px; background: var(--surface-2); color: var(--azure); font: 800 40px/1.1 ui-monospace, monospace; letter-spacing: 8px; cursor: copy; }
.dots { display: flex; justify-content: center; gap: 6px; margin: 12px 0; }
.dots span { width: 10px; height: 10px; border-radius: 50%; background: var(--azure-fill); animation: dot 1s infinite ease-in-out; }
.dots span:nth-child(2) { animation-delay: .15s; }
.dots span:nth-child(3) { animation-delay: .3s; }
@keyframes dot { 50% { transform: translateY(-6px); opacity: .5; } }
.countdown strong { display: block; font-size: 72px; color: var(--azure); }
.play { margin-top: 16px; }
.play-meta { display: flex; justify-content: space-between; color: var(--text-soft); font-weight: 600; }
.timer { height: 8px; margin: 8px 0 16px; border-radius: 99px; background: var(--jade-wash); overflow: hidden; }
.timer span { display: block; height: 100%; background: var(--azure-fill); }
.timer.low span { background: var(--crimson-fill); }
.prompt-label { margin: 0 !important; color: var(--text-soft); }
.prompt { margin: 6px 0 16px !important; color: var(--text-strong) !important; font-size: 30px; font-weight: 700; }
.duel-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.duel-option { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 56px; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface); color: var(--text-strong); font-size: 18px; text-align: left; }
.duel-option:hover:not(:disabled) { border-color: var(--azure); background: var(--surface-2); }
.duel-option kbd { padding: 2px 7px; border-radius: 6px; background: var(--surface-3); color: var(--text-body); font-size: 12px; }
.duel-option.correct { border-color: var(--moss); background: var(--moss-wash); }
.duel-option.wrong { border-color: var(--crimson); background: var(--crimson-wash); }
.duel-feedback { margin-top: 12px !important; font-weight: 700; }
.duel-feedback.ok { color: var(--moss) !important; }
.duel-feedback.no { color: var(--crimson) !important; }
.result > i { font-size: 54px; color: var(--text-soft); }
.result.win > i { color: var(--gold); }
.result h2 { font-size: 28px; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (prefers-reduced-motion: reduce) { .dots span { animation: none; } }
</style>
