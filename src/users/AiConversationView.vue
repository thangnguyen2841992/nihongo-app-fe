<script setup lang="ts">
import { REGIONS, regionOfBeast } from '@/services/seaCourse'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { checkUnit } from '@/services/milestones'
import { useLessonStudy } from '@/services/lessonStudy'
import LessonStudyBar from './LessonStudyBar.vue'
import LessonNextStep from './LessonNextStep.vue'
import { gatewayUrl } from '@/api/authApi'
import { saveCard } from '@/api/study'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'
import JapaneseText from '@/components/common/JapaneseText.vue'
import JapaneseKeyboardHelp from '@/components/common/JapaneseKeyboardHelp.vue'
import JapaneseReadingToggle from '@/components/common/JapaneseReadingToggle.vue'
import { useJapaneseSpeech } from '@/services/japaneseSpeech'
import { useSpeechInput } from '@/composables/useSpeechInput'
import {
  leftToday, MAX_TEXT, notebookCard, QUEST_XP, questStars, sendBlocker, statusLabel,
  type Hint, type Hints, type NewWord, type Options, type Session, type Turn,
} from './aiConversation'

const route = useRoute()
const router = useRouter()
const courseId = computed(() => String(route.params.courseId))
/** Gemini may take up to ~45 s (plus retries); the gateway allows these routes 70 s. */
const aiRequest = { timeout: 70_000 }
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}/ai-conversation`)

const options = ref<Options | null>(null)
/** Set when opened from a lesson: that lesson is the focus, without asking. */
const study = useLessonStudy('conversation')
const lessonUnit = ref<number | null>(null)
const loading = ref(true)
const loadError = ref('')

const scenario = ref('SELF_INTRO')
const unit = ref<number | null>(null)
const session = ref<Session | null>(null)
const draft = ref('')
const busy = ref<'' | 'start' | 'send' | 'hint' | 'finish'>('')
const actionError = ref('')
const hints = ref<Hint[]>([])
const showTranslations = ref(false)
const shownTranslations = ref(new Set<number>())
const chatLog = ref<HTMLElement>()
const input = ref<HTMLTextAreaElement>()

const selectedScenario = computed(() => options.value?.scenarios.find((item) => item.id === scenario.value) ?? null)
const everydayScenarios = computed(() => (options.value?.scenarios ?? []).filter((item) => !item.quest))
const questScenarios = computed(() => (options.value?.scenarios ?? []).filter((item) => item.quest))
const blocker = computed(() => (session.value ? sendBlocker(session.value) : ''))
const finished = computed(() => session.value?.status === 'FINISHED')
const canStart = computed(() => !!options.value && leftToday(options.value) > 0 && !busy.value)

// ---------------------------------------------------------------- listening (VOICEVOX, browser voice as fallback) and mic

const { speechError, speechProvider, speaking, speakAudio, stopSpeaking } = useJapaneseSpeech()
const mic = useSpeechInput('ja-JP')
const micListening = mic.listening
const micInterim = mic.interim
const micError = mic.error
const AUTO_READ_KEY = 'nihongo.aiConversation.autoRead'
const autoRead = ref(readAutoRead())
const playing = ref<{ seq: number; slow: boolean } | null>(null)
const usedVoicevox = ref(false)

function readAutoRead() {
  try { return localStorage.getItem(AUTO_READ_KEY) !== '0' } catch { return true }
}
watch(autoRead, (value) => {
  try { localStorage.setItem(AUTO_READ_KEY, value ? '1' : '0') } catch { /* private mode: keep it for this visit */ }
})
watch(speaking, (value) => { if (!value) playing.value = null })
watch(speechProvider, (value) => { if (value === 'voicevox') usedVoicevox.value = true })

function isPlaying(turn: Turn, slow = false) {
  return playing.value?.seq === turn.seq && playing.value.slow === slow
}

function play(turn: Turn, slow = false) {
  if (!session.value) return
  if (isPlaying(turn, slow)) { stopSpeaking(); return }
  mic.abort()
  playing.value = { seq: turn.seq, slow }
  void speakAudio(`${base.value}/sessions/${session.value.id}/turns/${turn.seq}/speech`, turn.text, slow ? 0.75 : 1)
}

/** Reads the AI's newest line aloud when the learner turned automatic reading on. */
function readLatest() {
  if (!autoRead.value || !session.value) return
  const latest = [...session.value.turns].reverse().find((turn) => turn.role === 'AI')
  if (latest) play(latest)
}

function toggleMic() {
  if (micListening.value) { mic.stop(); return }
  stopSpeaking()
  mic.start((text) => {
    draft.value = (draft.value + text).slice(0, MAX_TEXT)
  })
}

function quiet() {
  stopSpeaking()
  mic.abort()
}

function message(error: unknown, fallback: string) {
  return apiErrorMessage(error, fallback)
}

async function loadOptions() {
  loading.value = true
  loadError.value = ''
  try {
    options.value = (await gatewayUrl.get<Options>(`${base.value}/options`)).data
    // Opened from the journey map or the game hub with a scene to play.
    const wanted = typeof route.query.scenario === 'string' ? route.query.scenario : ''
    if (wanted && options.value.scenarios.some((item) => item.id === wanted)) scenario.value = wanted
  } catch (error) {
    loadError.value = message(error, 'Chưa tải được dữ liệu luyện hội thoại.')
  } finally {
    loading.value = false
  }
}

async function openSession(id: string) {
  actionError.value = ''
  try {
    session.value = (await gatewayUrl.get<Session>(`${base.value}/sessions/${id}`)).data
    resetChatState()
    await scrollToEnd()
  } catch (error) {
    actionError.value = message(error, 'Không mở được buổi hội thoại.')
    await leaveSession()
  }
}

function resetChatState() {
  hints.value = []
  draft.value = ''
  shownTranslations.value = new Set()
  savedWords.value = new Set()
  pickedWords.value = new Set(session.value?.summary?.newWords.map((word) => word.word) ?? [])
}

async function start(sameAs?: Session) {
  if (busy.value) return
  busy.value = 'start'
  actionError.value = ''
  quiet()
  try {
    const request = sameAs ? { scenario: sameAs.scenario, unit: sameAs.unit } : { scenario: scenario.value, unit: unit.value }
    session.value = (await gatewayUrl.post<Session>(`${base.value}/sessions`, request, aiRequest)).data
    resetChatState()
    await router.replace({ query: { ...route.query, session: session.value.id } })
    await scrollToEnd()
    input.value?.focus()
    readLatest()
  } catch (error) {
    actionError.value = message(error, 'Chưa bắt đầu được buổi hội thoại. Hãy thử lại.')
  } finally {
    busy.value = ''
  }
}

/** The beast of an N3 island or an N4 stop this page was opened for, from its map or after a battle. */
const beast = computed(() => Number(route.query.beast) || session.value?.duel?.beast || 0)
const region = computed(() => REGIONS[regionOfBeast(beast.value)])
const sea = computed(() => ({ name: 'course-star-sea', params: { courseId: courseId.value } }))
const meeting = computed(() => !session.value && !!Number(route.query.beast))

/** Faces the beast: the server goes on with the unfinished conversation, or starts one. */
async function meetBeast() {
  if (busy.value || !beast.value) return
  const number = beast.value
  busy.value = 'start'
  actionError.value = ''
  quiet()
  try {
    session.value = (await gatewayUrl.post<Session>(`${base.value}/beasts/${number}`, undefined, aiRequest)).data
    resetChatState()
    const query: typeof route.query = { ...route.query, session: session.value.id }
    delete query.beast
    await router.replace({ query })
    await scrollToEnd()
    input.value?.focus()
    readLatest()
  } catch (error) {
    actionError.value = message(error, 'Chưa bắt đầu được buổi hội thoại. Hãy thử lại.')
  } finally {
    busy.value = ''
  }
}

async function send() {
  const text = draft.value.trim()
  if (!session.value || !text || busy.value || blocker.value) return
  busy.value = 'send'
  actionError.value = ''
  hints.value = []
  quiet()
  pending.value = text
  await scrollToEnd()
  try {
    session.value = (await gatewayUrl.post<Session>(`${base.value}/sessions/${session.value.id}/messages`, { text }, aiRequest)).data
    draft.value = ''
    readLatest()
    // The server counts the conversation from its fourth line on.
    if (session.value.unit !== null && session.value.learnerTurns >= 4 && !study.step.value?.done) void study.refresh()
  } catch (error) {
    actionError.value = message(error, 'AI chưa trả lời được. Câu của bạn vẫn còn trong ô nhập, hãy thử gửi lại.')
  } finally {
    pending.value = ''
    busy.value = ''
    await scrollToEnd()
    input.value?.focus()
  }
}
const pending = ref('')

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void send()
  }
}

async function askHints() {
  if (!session.value || busy.value) return
  busy.value = 'hint'
  actionError.value = ''
  try {
    const result = (await gatewayUrl.post<Hints>(`${base.value}/sessions/${session.value.id}/hints`, undefined, aiRequest)).data
    hints.value = result.hints
    session.value = { ...session.value, hintsLeft: result.hintsLeft }
  } catch (error) {
    actionError.value = message(error, 'Chưa lấy được gợi ý.')
  } finally {
    busy.value = ''
  }
}

function useHint(hint: Hint) {
  draft.value = hint.japanese
  hints.value = []
  input.value?.focus()
}

async function finish() {
  if (!session.value || busy.value) return
  busy.value = 'finish'
  actionError.value = ''
  quiet()
  try {
    session.value = (await gatewayUrl.post<Session>(`${base.value}/sessions/${session.value.id}/finish`, undefined, aiRequest)).data
    void checkUnit(Number(courseId.value), session.value.unit)
    void study.refresh()
    resetChatState()
    await nextTick()
    document.getElementById('conversation-review')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  } catch (error) {
    actionError.value = message(error, 'Chưa tổng kết được. Hãy thử lại.')
  } finally {
    busy.value = ''
  }
}

async function leaveSession() {
  quiet()
  session.value = null
  const query = { ...route.query }
  delete query.session
  await router.replace({ query })
  await loadOptions()
}

function toggleTranslation(seq: number) {
  const next = new Set(shownTranslations.value)
  if (next.has(seq)) next.delete(seq)
  else next.add(seq)
  shownTranslations.value = next
}

async function scrollToEnd() {
  await nextTick()
  const log = chatLog.value
  if (log) log.scrollTop = log.scrollHeight
}

// ---------------------------------------------------------------- review: new words to the notebook

const pickedWords = ref(new Set<string>())
const savedWords = ref(new Set<string>())
const saving = ref(false)
const saveMessage = ref('')

function togglePick(word: NewWord) {
  const next = new Set(pickedWords.value)
  if (next.has(word.word)) next.delete(word.word)
  else next.add(word.word)
  pickedWords.value = next
}

async function saveWords() {
  const words = session.value?.summary?.newWords.filter((word) => pickedWords.value.has(word.word) && !savedWords.value.has(word.word)) ?? []
  if (!words.length || saving.value) return
  saving.value = true
  saveMessage.value = ''
  let saved = 0
  for (const word of words) {
    try {
      await saveCard(notebookCard(word, Number(courseId.value) || null))
      savedWords.value = new Set([...savedWords.value, word.word])
      saved++
    } catch {
      // Keep going; the message below says how many were saved.
    }
  }
  saving.value = false
  saveMessage.value = saved === words.length
    ? `Đã lưu ${saved} từ vào Sổ tay. Bạn sẽ được nhắc ôn theo lịch.`
    : `Đã lưu ${saved}/${words.length} từ. Hãy bấm lưu lại để thử các từ còn lại.`
}

watch(() => route.params.courseId, async () => {
  session.value = null
  await loadOptions()
})

/** Opened from a lesson: that lesson is the focus. */
async function focusFromLink() {
  const wanted = await study.askedUnit()
  if (options.value?.units.some((item) => item.unit === wanted)) unit.value = lessonUnit.value = wanted
}

onMounted(async () => {
  await loadOptions()
  await focusFromLink()
  // A conversation about the lesson left halfway goes on where it was.
  const halfway = study.step.value && !study.step.value.done && !meeting.value && lessonUnit.value !== null
    ? options.value?.recent.find((item) => item.status === 'ACTIVE' && item.unit === lessonUnit.value)?.id : undefined
  const id = typeof route.query.session === 'string' ? route.query.session : halfway ?? ''
  if (id && !loadError.value) await openSession(id)
  else if (meeting.value && !loadError.value) await meetBeast()
})
</script>

<template>
  <main class="study-page talk-page">
    <header class="study-hero character-art art-nam-cung-uyen art-compact">
      <p class="study-eyebrow">{{ options ? `Khóa học ${options.level} · Luyện nói` : 'Luyện nói' }}</p>
      <h1>Hội thoại với AI</h1>
      <JapaneseReadingToggle class="talk-reading-toggle" :meaning="false" />
      <p>Nhập vai một tình huống đời thường. Mỗi câu bạn viết được sửa lỗi ngay bằng tiếng Việt, cuối buổi có nhận xét và từ mới để lưu vào Sổ tay. <span class="talk-note">AI có thể nhầm — khi nghi ngờ, hãy hỏi lại giáo viên.</span></p>
    </header>
    <LessonStudyBar :study="study" />

    <section v-if="loading && !session" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải dữ liệu…</section>
    <section v-else-if="loadError && !session" class="study-panel talk-section">
      <p class="study-error" role="alert">{{ loadError }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="loadOptions">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <!-- Yêu thú canh đảo (N3) hoặc canh chặng (N4) -->
    <section v-else-if="meeting" class="study-panel talk-section meeting">
      <template v-if="actionError">
        <p class="study-error" role="alert">{{ actionError }}</p>
        <div class="study-actions">
          <button class="study-button" type="button" :disabled="!!busy" @click="meetBeast">Thử lại</button>
          <RouterLink class="study-button secondary" :to="sea">Về {{ region.name }}</RouterLink>
        </div>
      </template>
      <div v-else class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Yêu thú đang chuẩn bị cuộc nói chuyện…</div>
    </section>

    <!-- Chọn tình huống -->
    <template v-else-if="!session && options">
      <section class="study-panel talk-section" aria-labelledby="scene-title">
        <h2 id="scene-title">Chọn tình huống</h2>
        <ul class="scene-grid">
          <li v-for="item in everydayScenarios" :key="item.id">
            <button type="button" class="scene-tile" :class="{ selected: scenario === item.id }" :aria-pressed="scenario === item.id" @click="scenario = item.id">
              <i class="bi" :class="item.icon" aria-hidden="true"></i>
              <strong>{{ item.title }}</strong>
              <span class="scene-role">AI: {{ item.aiRole }}</span>
            </button>
          </li>
        </ul>

        <template v-if="questScenarios.length">
          <h3 class="quest-heading"><i class="bi bi-incognito" aria-hidden="true"></i> Nhiệm vụ bí ẩn <span class="quest-xp">+{{ QUEST_XP }} XP</span></h3>
          <p class="quest-intro">AI giữ một bí mật. Hãy hỏi bằng tiếng Nhật để tìm ra đáp án — càng ít câu càng nhiều sao.</p>
          <ul class="scene-grid">
            <li v-for="item in questScenarios" :key="item.id">
              <button type="button" class="scene-tile quest" :class="{ selected: scenario === item.id }" :aria-pressed="scenario === item.id" @click="scenario = item.id">
                <i class="bi" :class="item.icon" aria-hidden="true"></i>
                <strong>{{ item.title }}</strong>
                <span class="scene-role">AI: {{ item.aiRole }}</span>
              </button>
            </li>
          </ul>
        </template>

        <div v-if="selectedScenario" class="scene-brief">
          <p><b>Vai của bạn:</b> {{ selectedScenario.learnerRole }} · <b>AI đóng vai:</b> {{ selectedScenario.aiRole }}</p>
          <p v-if="selectedScenario.mission"><b>Nhiệm vụ:</b> {{ selectedScenario.mission }}</p>
          <p v-else>Không có nhiệm vụ cố định — nói về bất cứ chủ đề nào bạn thích.</p>
        </div>

        <div class="start-row">
          <p v-if="lessonUnit !== null" class="lesson-focus">Bài đang học: <strong>{{ options.units.find((item) => item.unit === lessonUnit)?.name }}</strong> <button type="button" @click="lessonUnit = null">Chọn bài khác</button></p>
          <label v-else class="unit-picker">
            Bài trọng tâm (tùy chọn)
            <select v-model="unit">
              <option :value="null">Không chọn — dùng kiến thức {{ options.level }}</option>
              <option v-for="item in options.units" :key="item.unit" :value="item.unit">{{ item.name }}</option>
            </select>
            <small class="unit-note">Có chọn bài và nói từ 4 câu thì buổi này được tính vào hoàn thành bài học.</small>
          </label>
          <div class="start-side">
            <span class="talk-quota">Còn {{ leftToday(options) }}/{{ options.dailyLimit }} câu hôm nay · tối đa {{ options.maxTurns }} câu/buổi</span>
            <button class="study-button" type="button" :disabled="!canStart" @click="start()">
              {{ busy === 'start' ? 'AI đang chuẩn bị…' : 'Bắt đầu hội thoại' }}
            </button>
          </div>
        </div>
        <p v-if="actionError" class="study-error" role="alert">{{ actionError }}</p>
      </section>

      <section v-if="options.recent.length" class="study-panel talk-section" aria-labelledby="recent-title">
        <h2 id="recent-title">Buổi gần đây</h2>
        <ul class="recent-list">
          <li v-for="item in options.recent" :key="item.id">
            <div>
              <strong>{{ item.title }}</strong>
              <span v-if="item.unitName" class="recent-unit">· {{ item.unitName }}</span>
              <p>{{ statusLabel(item) }} · {{ new Date(item.updatedAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) }}</p>
            </div>
            <button class="study-button secondary" type="button" @click="router.replace({ query: { ...route.query, session: item.id } }).then(() => openSession(item.id))">
              {{ item.status === 'ACTIVE' ? 'Tiếp tục' : 'Xem lại' }}
            </button>
          </li>
        </ul>
      </section>
    </template>

    <!-- Hội thoại -->
    <template v-else-if="session">
      <section class="study-panel talk-section talk-chat" aria-labelledby="chat-title">
        <div class="chat-head">
          <div>
            <h2 id="chat-title"><i class="bi" :class="session.icon" aria-hidden="true"></i> {{ session.title }}<span v-if="session.unitName" class="recent-unit"> · {{ session.unitName }}</span></h2>
            <p class="chat-roles">Bạn: {{ session.learnerRole }} · AI: {{ session.aiRole }} · {{ session.level }}</p>
            <p v-if="session.mission" class="chat-mission" :class="{ done: session.goalReached }">
              <i class="bi" :class="session.goalReached ? 'bi-check-circle-fill' : 'bi-flag'" aria-hidden="true"></i>
              {{ session.goalReached ? 'Đã hoàn thành nhiệm vụ: ' : 'Nhiệm vụ: ' }}{{ session.mission }}
            </p>
          </div>
          <div class="chat-meta">
            <span>Câu {{ session.learnerTurns }}/{{ session.maxTurns }}</span>
            <label class="chat-translate"><input v-model="showTranslations" type="checkbox"> Hiện bản dịch</label>
            <label class="chat-translate"><input v-model="autoRead" type="checkbox"> Tự đọc câu của AI</label>
          </div>
        </div>

        <div v-if="session.duel" class="duel">
          <p v-if="session.goalReached" class="duel-won" role="status">Bạn đã qua bài hội thoại của {{ region.stop }} này. <RouterLink :to="sea">Về {{ region.name }}</RouterLink></p>
          <p class="duel-count"><span>Câu đúng <b>{{ Math.min(session.duel.correct, session.duel.needCorrect) }}/{{ session.duel.needCorrect }}</b></span><span>Mẫu ngữ pháp đã dùng <b>{{ Math.min(session.duel.used, session.duel.needUsed) }}/{{ session.duel.needUsed }}</b></span></p>
          <details open>
            <summary>Ngữ pháp của {{ region.stop }}</summary>
            <ul>
              <li v-for="item in session.duel.patterns" :key="item.pattern" :class="{ used: item.used }"><i v-if="item.used" class="bi bi-check-circle-fill" aria-hidden="true"></i><span lang="ja">{{ item.pattern }}</span><small>{{ item.meaning }}</small><span v-if="item.used" class="visually-hidden">(đã dùng)</span></li>
            </ul>
          </details>
        </div>

        <div ref="chatLog" class="chat-log" aria-live="polite">
          <div v-for="turn in session.turns" :key="turn.seq" class="chat-line" :class="turn.role === 'AI' ? 'from-ai' : 'from-me'">
            <div class="bubble" lang="ja">
              <JapaneseText :text="turn.text" />
            </div>
            <template v-if="turn.role === 'AI'">
              <div class="line-tools">
                <button type="button" class="line-tool" :class="{ active: isPlaying(turn) }" :aria-pressed="isPlaying(turn)" :aria-label="isPlaying(turn) ? 'Dừng đọc' : 'Nghe câu này'" @click="play(turn)">
                  <i class="bi" :class="isPlaying(turn) ? 'bi-stop-fill' : 'bi-volume-up'" aria-hidden="true"></i> {{ isPlaying(turn) ? 'Dừng' : 'Nghe' }}
                </button>
                <button type="button" class="line-tool" :class="{ active: isPlaying(turn, true) }" :aria-pressed="isPlaying(turn, true)" :aria-label="isPlaying(turn, true) ? 'Dừng đọc' : 'Nghe chậm câu này'" @click="play(turn, true)">
                  <i class="bi" :class="isPlaying(turn, true) ? 'bi-stop-fill' : 'bi-hourglass-split'" aria-hidden="true"></i> Chậm
                </button>
                <button v-if="turn.translation && !showTranslations" type="button" class="line-tool" :aria-pressed="shownTranslations.has(turn.seq)" @click="toggleTranslation(turn.seq)">
                  <i class="bi bi-translate" aria-hidden="true"></i> {{ shownTranslations.has(turn.seq) ? 'Ẩn nghĩa' : 'Xem nghĩa' }}
                </button>
              </div>
              <p v-if="turn.translation && (showTranslations || shownTranslations.has(turn.seq))" class="bubble-translation">{{ turn.translation }}</p>
            </template>
            <div v-else-if="turn.feedback" class="feedback" :class="turn.feedback.correct ? 'ok' : 'fix'">
              <p class="feedback-title">
                <i class="bi" :class="turn.feedback.correct ? 'bi-check-circle-fill' : 'bi-pencil-fill'" aria-hidden="true"></i>
                {{ turn.feedback.correct ? 'Chính xác' : 'Sửa lại' }}
              </p>
              <p v-if="!turn.feedback.correct && turn.feedback.corrected" class="feedback-ja" lang="ja"><JapaneseText :text="turn.feedback.corrected" /></p>
              <p v-if="turn.feedback.explanation">{{ turn.feedback.explanation }}</p>
              <p v-if="turn.feedback.natural" class="feedback-natural">Tự nhiên hơn: <span lang="ja"><JapaneseText :text="turn.feedback.natural" /></span></p>
            </div>
          </div>
          <div v-if="pending" class="chat-line from-me">
            <div class="bubble pending" lang="ja">{{ pending }}</div>
          </div>
          <div v-if="busy === 'send'" class="chat-line from-ai">
            <div class="bubble typing" role="status"><span></span><span></span><span></span><span class="visually-hidden">AI đang trả lời</span></div>
          </div>
        </div>

        <p v-if="speechError" class="study-error speech-note" role="alert">{{ speechError }}</p>
        <p v-if="usedVoicevox" class="voice-credit">Giọng đọc: <a href="https://voicevox.hiroshiba.jp/product/zundamon/" target="_blank" rel="noopener noreferrer">VOICEVOX: ずんだもん</a></p>

        <template v-if="!finished">
          <ul v-if="hints.length" class="hint-list" aria-label="Gợi ý câu trả lời">
            <li v-for="hint in hints" :key="hint.japanese">
              <button type="button" @click="useHint(hint)">
                <span lang="ja">{{ hint.japanese }}</span>
                <small>{{ hint.vietnamese }}</small>
              </button>
            </li>
          </ul>
          <p v-if="blocker" class="chat-blocker">{{ blocker }}</p>
          <form v-else class="composer" @submit.prevent="send">
            <textarea
              ref="input"
              v-model="draft"
              rows="2"
              lang="ja"
              :maxlength="MAX_TEXT"
              :disabled="busy === 'send'"
              :placeholder="mic.supported ? 'Viết hoặc bấm mic để nói bằng tiếng Nhật… (Enter để gửi, Shift+Enter xuống dòng)' : 'Viết câu trả lời bằng tiếng Nhật… (Enter để gửi, Shift+Enter xuống dòng)'"
              aria-label="Câu trả lời của bạn"
              @keydown="onKeydown"
            ></textarea>
            <p v-if="micListening" class="mic-live" role="status">
              <span class="mic-dot" aria-hidden="true"></span>
              <span lang="ja">{{ micInterim || 'Đang nghe… hãy nói bằng tiếng Nhật' }}</span>
            </p>
            <p v-if="micError" class="mic-error" role="alert">{{ micError }}</p>
            <div class="composer-actions">
              <span class="composer-count">{{ draft.length }}/{{ MAX_TEXT }}</span>
              <button
                v-if="mic.supported"
                class="study-button secondary mic-button"
                :class="{ listening: micListening }"
                type="button"
                :disabled="busy === 'send'"
                :aria-pressed="micListening"
                :title="micListening ? 'Bấm để dừng nghe' : 'Nói câu trả lời (giọng nói được trình duyệt chuyển thành chữ)'"
                @click="toggleMic"
              >
                <i class="bi" :class="micListening ? 'bi-mic-fill' : 'bi-mic'" aria-hidden="true"></i> {{ micListening ? 'Dừng' : 'Nói' }}
              </button>
              <button class="study-button secondary" type="button" :disabled="!!busy || session.hintsLeft === 0" @click="askHints">
                <i class="bi bi-lightbulb" aria-hidden="true"></i> {{ busy === 'hint' ? 'Đang gợi ý…' : `Gợi ý (${session.hintsLeft})` }}
              </button>
              <button class="study-button" type="submit" :disabled="!!busy || !draft.trim()">
                <i class="bi bi-send" aria-hidden="true"></i> Gửi
              </button>
            </div>
            <JapaneseKeyboardHelp />
          </form>
          <p v-if="actionError" class="study-error" role="alert">{{ actionError }}</p>
          <LessonNextStep v-if="study.step.value?.done" :study="study" />
          <div class="chat-footer">
            <span class="talk-quota">Còn {{ leftToday(session) }}/{{ session.dailyLimit }} câu hôm nay</span>
            <div class="study-actions">
              <RouterLink v-if="session.duel" class="study-button secondary" :to="sea">Về {{ region.name }}</RouterLink>
              <button v-else class="study-button secondary" type="button" :disabled="!!busy" @click="leaveSession">Chọn tình huống khác</button>
              <button class="study-button" type="button" :disabled="!!busy" @click="finish">
                {{ busy === 'finish' ? 'Đang tổng kết…' : 'Kết thúc & tổng kết' }}
              </button>
            </div>
          </div>
        </template>
      </section>

      <!-- Tổng kết -->
      <section v-if="finished" id="conversation-review" class="study-panel talk-section" aria-labelledby="review-title">
        <h2 id="review-title">Tổng kết buổi hội thoại</h2>
        <LessonNextStep :study="study" />
        <template v-if="session.summary">
          <p v-if="session.mission" class="review-goal" :class="{ done: session.summary.goalReached }">
            <i class="bi" :class="session.summary.goalReached ? 'bi-trophy-fill' : 'bi-flag'" aria-hidden="true"></i>
            {{ session.summary.goalReached ? 'Bạn đã hoàn thành nhiệm vụ!' : 'Chưa hoàn thành nhiệm vụ — thử lại lần nữa nhé.' }}
          </p>
          <p v-if="session.quest && session.summary.goalReached" class="quest-stars" :aria-label="`${questStars(session.learnerTurns)} trên 3 sao`">
            <i v-for="n in 3" :key="n" class="bi" :class="n <= questStars(session.learnerTurns) ? 'bi-star-fill' : 'bi-star'" aria-hidden="true"></i>
            <span>Giải được sau {{ session.learnerTurns }} câu · +{{ QUEST_XP }} XP</span>
          </p>
          <p class="review-overall">{{ session.summary.overall }}</p>

          <template v-if="session.summary.strengths.length">
            <h3>Điểm tốt</h3>
            <ul class="review-points"><li v-for="point in session.summary.strengths" :key="point">{{ point }}</li></ul>
          </template>

          <template v-if="session.summary.mistakes.length">
            <h3>Lỗi cần nhớ</h3>
            <ul class="review-mistakes">
              <li v-for="item in session.summary.mistakes" :key="item.wrong">
                <p><span class="wrong" lang="ja">{{ item.wrong }}</span> → <span class="right" lang="ja"><JapaneseText :text="item.right" /></span></p>
                <p v-if="item.note" class="note">{{ item.note }}</p>
              </li>
            </ul>
          </template>

          <template v-if="session.summary.newWords.length">
            <h3>Từ mới</h3>
            <ul class="review-words">
              <li v-for="word in session.summary.newWords" :key="word.word">
                <label>
                  <input type="checkbox" :checked="pickedWords.has(word.word) || savedWords.has(word.word)" :disabled="savedWords.has(word.word)" @change="togglePick(word)">
                  <span class="word" lang="ja">{{ word.word }}</span>
                  <span v-if="word.reading && word.reading !== word.word" class="reading" lang="ja">{{ word.reading }}</span>
                  <span class="meaning">{{ word.meaning }}</span>
                  <i v-if="savedWords.has(word.word)" class="bi bi-bookmark-check-fill saved" aria-label="Đã lưu"></i>
                </label>
              </li>
            </ul>
            <div class="study-actions">
              <button class="study-button" type="button" :disabled="saving || ![...pickedWords].some((w) => !savedWords.has(w))" @click="saveWords">
                <i class="bi bi-journal-plus" aria-hidden="true"></i> {{ saving ? 'Đang lưu…' : 'Lưu từ đã chọn vào Sổ tay' }}
              </button>
            </div>
            <p v-if="saveMessage" class="review-saved" role="status">{{ saveMessage }}</p>
          </template>
        </template>
        <p v-else>Bạn chưa nói câu nào trong buổi này nên chưa có nhận xét.</p>

        <div class="study-actions review-actions">
          <RouterLink v-if="session.duel" class="study-button secondary" :to="sea">Về {{ region.name }}</RouterLink>
          <button v-if="session.duel && !session.goalReached" class="study-button again" type="button" :disabled="!!busy" @click="meetBeast">{{ busy === 'start' ? 'AI đang chuẩn bị…' : 'Nói lại với yêu thú' }}</button>
          <button v-else-if="!session.duel" class="study-button" type="button" :disabled="!!busy" @click="start(session)">{{ busy === 'start' ? 'AI đang chuẩn bị…' : 'Luyện lại tình huống này' }}</button>
          <button v-if="!session.duel" class="study-button secondary" type="button" :disabled="!!busy" @click="leaveSession">Chọn tình huống khác</button>
        </div>
        <p v-if="actionError" class="study-error" role="alert">{{ actionError }}</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.lesson-focus { margin: 0; }
.lesson-focus button { margin-left: 8px; padding: 0; border: 0; background: none; color: var(--jade); font-weight: 650; }
.talk-page .study-hero { position: relative; padding: 20px 24px; }
.talk-page .study-hero h1 { font-size: clamp(22px, 2.6vw, 28px); }
.talk-reading-toggle { position: absolute; top: 18px; right: calc(var(--art-width, 0px) + 20px); }
.talk-note { color: var(--gold); }
.talk-section { margin-top: 20px; }
.talk-section h2 { margin: 0 0 16px; }
.talk-section h3 { margin: 22px 0 10px; font-size: 16px; font-weight: 650; color: var(--text-strong); }

.scene-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.scene-tile { display: grid; gap: 4px; justify-items: start; width: 100%; height: 100%; padding: 12px 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--text-body); text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.scene-tile > i { font-size: 20px; color: var(--jade); }
.scene-tile strong { font-size: 15px; color: var(--text-strong); }
.scene-role { font-size: 12px; color: var(--text-soft); }
.scene-tile:hover { border-color: var(--jade); background: var(--surface-2); }
.scene-tile.selected { border-color: var(--jade); background: var(--jade-wash); box-shadow: inset 0 0 0 1px var(--jade); }
.quest-heading { display: flex; align-items: center; gap: 8px; margin: 22px 0 4px; color: var(--violet); font-size: 16px; font-weight: 700; }
.quest-xp { padding: 2px 8px; border-radius: 999px; background: var(--violet-wash); color: var(--violet); font-size: 12px; }
.quest-intro { margin: 0 0 10px !important; font-size: 14px; }
.scene-tile.quest > i { color: var(--violet); }
.scene-tile.quest.selected { border-color: var(--violet); background: var(--violet-wash); box-shadow: inset 0 0 0 1px var(--violet); }
.quest-stars { display: flex; align-items: center; gap: 4px; color: var(--gold); font-size: 22px; }
.quest-stars span { margin-left: 8px; color: var(--text-soft); font-size: 14px; }
.scene-brief { margin-top: 14px; padding: 12px 14px; border-radius: 10px; background: var(--surface-2); color: var(--text-body); font-size: 14px; }
.scene-brief p { margin: 2px 0; }
.start-row { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: 16px; }
.unit-picker { display: grid; gap: 4px; font-size: 13px; font-weight: 600; color: var(--text-body); }
.unit-picker select { min-width: 240px; height: 42px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--text-strong); font-size: 14px; }
.unit-note { color: var(--text-soft); font-size: 12px; font-weight: 500; }
.start-side { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.talk-quota { color: var(--text-soft); font-size: 13px; }

.recent-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.recent-list li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 10px; }
.recent-list p { margin: 2px 0 0; color: var(--text-soft); font-size: 13px; }
.recent-unit { color: var(--text-soft); font-weight: 500; font-size: .9em; }

.chat-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.chat-head h2 { margin: 0; font-size: 19px; }
.chat-roles { margin: 4px 0 0; color: var(--text-soft); font-size: 13px; }
.chat-mission { margin: 6px 0 0; color: var(--text-body); font-size: 14px; }
.chat-mission.done { color: var(--moss); font-weight: 600; }
.duel { padding: 12px 14px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-2); color: var(--text-body); font-size: 14px; }
.duel p { margin: 0 0 8px; }
.duel-won { color: var(--moss); font-weight: 600; }
.duel-count { display: flex; flex-wrap: wrap; gap: 4px 20px; font-variant-numeric: tabular-nums; }
.duel-count b { color: var(--text-strong); }
.duel summary { color: var(--text-strong); cursor: pointer; }
.duel ul { display: flex; flex-wrap: wrap; gap: 6px; max-height: 172px; margin: 8px 0 0; padding: 0; overflow-y: auto; list-style: none; }
.duel li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 6px; padding: 4px 10px; border: 1px solid var(--line-strong); border-radius: 8px; color: var(--text-strong); }
.duel li small { color: var(--text-soft); }
.duel li.used { border-color: var(--moss); background: var(--moss-wash); }
.duel li .bi { color: var(--moss); }
.chat-meta { display: grid; justify-items: end; gap: 6px; color: var(--text-soft); font-size: 13px; font-variant-numeric: tabular-nums; }
.chat-translate { display: flex; align-items: center; gap: 6px; cursor: pointer; }

.chat-log { display: flex; flex-direction: column; gap: 12px; max-height: min(60vh, 560px); overflow-y: auto; padding: 14px; border-radius: 12px; background: var(--surface-2); }
.chat-line { display: grid; gap: 4px; max-width: min(78%, 620px); }
.chat-line.from-ai { justify-self: start; align-self: flex-start; }
.chat-line.from-me { justify-items: end; align-self: flex-end; }
.bubble { padding: 10px 14px; border-radius: 14px; font-size: 17px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.from-ai .bubble { border: 1px solid var(--line); border-bottom-left-radius: 4px; background: var(--surface); color: var(--text-strong); }
.from-me .bubble { border-bottom-right-radius: 4px; background: var(--jade-fill); color: var(--on-jade); }
.bubble.pending { opacity: .7; }
.bubble-translation { margin: 0; padding: 0 4px; color: var(--text-soft); font-size: 13px; }
.link-button { justify-self: start; padding: 0 4px; border: 0; background: none; color: var(--jade); font-size: 12px; cursor: pointer; text-decoration: underline; }
.typing { display: flex; gap: 4px; padding: 14px; }
.typing span:not(.visually-hidden) { width: 7px; height: 7px; border-radius: 50%; background: var(--slate-fill); animation: blink 1.2s infinite ease-in-out; }
.typing span:nth-child(2) { animation-delay: .2s; }
.typing span:nth-child(3) { animation-delay: .4s; }
@keyframes blink { 0%, 80%, 100% { opacity: .3; } 40% { opacity: 1; } }

.feedback { width: 100%; padding: 8px 12px; border-radius: 10px; font-size: 13px; color: var(--text-body); text-align: left; }
.feedback p { margin: 2px 0; }
.feedback.ok { border: 1px solid var(--moss-line); background: var(--moss-wash); }
.feedback.fix { border: 1px solid var(--gold-line); background: var(--gold-wash); }
.feedback-title { font-weight: 650; }
.feedback.ok .feedback-title { color: var(--moss); }
.feedback.fix .feedback-title { color: var(--gold); }
.feedback-ja { font-size: 16px; color: var(--text-strong); }
.feedback-natural span { font-size: 15px; color: var(--text-strong); }

.hint-list { display: grid; gap: 6px; margin: 12px 0 0; padding: 0; list-style: none; }
.hint-list button { display: grid; gap: 2px; width: 100%; padding: 8px 12px; border: 1px dashed var(--jade); border-radius: 10px; background: var(--surface-2); color: var(--text-strong); text-align: left; cursor: pointer; }
.hint-list button:hover { background: var(--jade-wash); }
.hint-list span { font-size: 16px; }
.hint-list small { color: var(--text-soft); }
.chat-blocker { margin: 12px 0 0; padding: 10px 14px; border-radius: 10px; background: var(--gold-wash); color: var(--gold); font-size: 14px; }
.composer { display: grid; gap: 8px; margin-top: 12px; }
.composer textarea { width: 100%; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 10px; font-size: 16px; line-height: 1.5; resize: vertical; }
.composer textarea:focus { outline: 2px solid var(--jade); outline-offset: 1px; }
.composer-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
.composer-count { margin-right: auto; color: var(--text-soft); font-size: 12px; font-variant-numeric: tabular-nums; }
.chat-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }

.review-goal { margin: 0 0 8px; font-size: 16px; font-weight: 650; color: var(--gold); }
.review-goal.done { color: var(--moss); }
.review-overall { margin: 0; color: var(--text-body); line-height: 1.6; }
.review-points { margin: 0; padding-left: 20px; color: var(--text-body); }
.review-mistakes, .review-words { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.review-mistakes li { padding: 8px 12px; border-radius: 10px; background: var(--surface-2); }
.review-mistakes p { margin: 2px 0; }
.review-mistakes .wrong { color: var(--crimson); text-decoration: line-through; }
.review-mistakes .right { color: var(--moss); font-weight: 600; }
.review-mistakes .note { color: var(--text-soft); font-size: 13px; }
.review-words label { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; padding: 6px 10px; border-radius: 8px; cursor: pointer; }
.review-words label:hover { background: var(--surface-2); }
.review-words .word { font-size: 18px; color: var(--text-strong); }
.review-words .reading { color: var(--jade); }
.review-words .meaning { color: var(--text-body); }
.review-words .saved { color: var(--moss); }
.review-saved { margin: 8px 0 0; color: var(--moss); font-size: 14px; }
.review-actions { margin-top: 20px; }

.line-tools { display: flex; flex-wrap: wrap; gap: 4px; }
.line-tool { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--jade); font-size: 12px; cursor: pointer; }
.line-tool:hover { border-color: var(--jade); background: var(--surface-2); }
.line-tool.active { border-color: var(--jade); background: var(--jade-wash); }
.speech-note { margin-top: 8px; }
.voice-credit { margin: 8px 0 0; color: var(--text-soft); font-size: 12px; }
.voice-credit a { color: inherit; }
.mic-live { display: flex; align-items: center; gap: 8px; margin: 0; padding: 6px 10px; border-radius: 8px; background: var(--crimson-wash); color: var(--crimson); font-size: 15px; }
.mic-dot { width: 10px; height: 10px; flex: none; border-radius: 50%; background: var(--crimson-fill); animation: blink 1.2s infinite ease-in-out; }
.mic-error { margin: 0; color: var(--crimson); font-size: 13px; }
.mic-button.listening { border-color: var(--crimson); background: var(--crimson-wash); color: var(--crimson); }

@media (max-width: 640px) {
  .chat-line { max-width: 92%; }
  .talk-reading-toggle { position: static; }
  .unit-picker select { min-width: 0; width: 100%; }
}
</style>
