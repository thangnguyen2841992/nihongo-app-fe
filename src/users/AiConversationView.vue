<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import { saveCard } from '@/api/study'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'
import JapaneseText from '@/components/common/JapaneseText.vue'
import JapaneseReadingToggle from '@/components/common/JapaneseReadingToggle.vue'
import {
  leftToday, MAX_TEXT, notebookCard, sendBlocker, statusLabel,
  type Hint, type Hints, type NewWord, type Options, type Session,
} from './aiConversation'

const route = useRoute()
const router = useRouter()
const courseId = computed(() => String(route.params.courseId))
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}/ai-conversation`)

const options = ref<Options | null>(null)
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
const blocker = computed(() => (session.value ? sendBlocker(session.value) : ''))
const finished = computed(() => session.value?.status === 'FINISHED')
const canStart = computed(() => !!options.value && leftToday(options.value) > 0 && !busy.value)

function message(error: unknown, fallback: string) {
  return apiErrorMessage(error, fallback)
}

async function loadOptions() {
  loading.value = true
  loadError.value = ''
  try {
    options.value = (await gatewayUrl.get<Options>(`${base.value}/options`)).data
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
  try {
    const request = sameAs ? { scenario: sameAs.scenario, unit: sameAs.unit } : { scenario: scenario.value, unit: unit.value }
    session.value = (await gatewayUrl.post<Session>(`${base.value}/sessions`, request)).data
    resetChatState()
    await router.replace({ query: { ...route.query, session: session.value.id } })
    await scrollToEnd()
    input.value?.focus()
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
  pending.value = text
  await scrollToEnd()
  try {
    session.value = (await gatewayUrl.post<Session>(`${base.value}/sessions/${session.value.id}/messages`, { text })).data
    draft.value = ''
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
    const result = (await gatewayUrl.post<Hints>(`${base.value}/sessions/${session.value.id}/hints`)).data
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
  try {
    session.value = (await gatewayUrl.post<Session>(`${base.value}/sessions/${session.value.id}/finish`)).data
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

onMounted(async () => {
  await loadOptions()
  const id = typeof route.query.session === 'string' ? route.query.session : ''
  if (id && !loadError.value) await openSession(id)
})
</script>

<template>
  <main class="study-page talk-page">
    <header class="study-hero">
      <p class="study-eyebrow">{{ options ? `Khóa học ${options.level} · Luyện nói` : 'Luyện nói' }}</p>
      <h1>Hội thoại với AI</h1>
      <JapaneseReadingToggle class="talk-reading-toggle" :meaning="false" />
      <p>Nhập vai một tình huống đời thường. Mỗi câu bạn viết được sửa lỗi ngay bằng tiếng Việt, cuối buổi có nhận xét và từ mới để lưu vào Sổ tay. <span class="talk-note">AI có thể nhầm — khi nghi ngờ, hãy hỏi lại giáo viên.</span></p>
    </header>

    <section v-if="loading && !session" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải dữ liệu…</section>
    <section v-else-if="loadError && !session" class="study-panel talk-section">
      <p class="study-error" role="alert">{{ loadError }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="loadOptions">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <!-- Chọn tình huống -->
    <template v-else-if="!session && options">
      <section class="study-panel talk-section" aria-labelledby="scene-title">
        <h2 id="scene-title">Chọn tình huống</h2>
        <ul class="scene-grid">
          <li v-for="item in options.scenarios" :key="item.id">
            <button type="button" class="scene-tile" :class="{ selected: scenario === item.id }" :aria-pressed="scenario === item.id" @click="scenario = item.id">
              <i class="bi" :class="item.icon" aria-hidden="true"></i>
              <strong>{{ item.title }}</strong>
              <span class="scene-role">AI: {{ item.aiRole }}</span>
            </button>
          </li>
        </ul>

        <div v-if="selectedScenario" class="scene-brief">
          <p><b>Vai của bạn:</b> {{ selectedScenario.learnerRole }} · <b>AI đóng vai:</b> {{ selectedScenario.aiRole }}</p>
          <p v-if="selectedScenario.mission"><b>Nhiệm vụ:</b> {{ selectedScenario.mission }}</p>
          <p v-else>Không có nhiệm vụ cố định — nói về bất cứ chủ đề nào bạn thích.</p>
        </div>

        <div class="start-row">
          <label class="unit-picker">
            Bài trọng tâm (tùy chọn)
            <select v-model="unit">
              <option :value="null">Không chọn — dùng kiến thức {{ options.level }}</option>
              <option v-for="item in options.units" :key="item.unit" :value="item.unit">{{ item.name }}</option>
            </select>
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
          </div>
        </div>

        <div ref="chatLog" class="chat-log" aria-live="polite">
          <div v-for="turn in session.turns" :key="turn.seq" class="chat-line" :class="turn.role === 'AI' ? 'from-ai' : 'from-me'">
            <div class="bubble" lang="ja">
              <JapaneseText :text="turn.text" />
            </div>
            <template v-if="turn.role === 'AI'">
              <p v-if="turn.translation && (showTranslations || shownTranslations.has(turn.seq))" class="bubble-translation">{{ turn.translation }}</p>
              <button v-else-if="turn.translation" type="button" class="link-button" @click="toggleTranslation(turn.seq)">Xem nghĩa</button>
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
              placeholder="Viết câu trả lời bằng tiếng Nhật… (Enter để gửi, Shift+Enter xuống dòng)"
              aria-label="Câu trả lời của bạn"
              @keydown="onKeydown"
            ></textarea>
            <div class="composer-actions">
              <span class="composer-count">{{ draft.length }}/{{ MAX_TEXT }}</span>
              <button class="study-button secondary" type="button" :disabled="!!busy || session.hintsLeft === 0" @click="askHints">
                <i class="bi bi-lightbulb" aria-hidden="true"></i> {{ busy === 'hint' ? 'Đang gợi ý…' : `Gợi ý (${session.hintsLeft})` }}
              </button>
              <button class="study-button" type="submit" :disabled="!!busy || !draft.trim()">
                <i class="bi bi-send" aria-hidden="true"></i> Gửi
              </button>
            </div>
          </form>
          <p v-if="actionError" class="study-error" role="alert">{{ actionError }}</p>
          <div class="chat-footer">
            <span class="talk-quota">Còn {{ leftToday(session) }}/{{ session.dailyLimit }} câu hôm nay</span>
            <div class="study-actions">
              <button class="study-button secondary" type="button" :disabled="!!busy" @click="leaveSession">Chọn tình huống khác</button>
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
        <template v-if="session.summary">
          <p v-if="session.mission" class="review-goal" :class="{ done: session.summary.goalReached }">
            <i class="bi" :class="session.summary.goalReached ? 'bi-trophy-fill' : 'bi-flag'" aria-hidden="true"></i>
            {{ session.summary.goalReached ? 'Bạn đã hoàn thành nhiệm vụ!' : 'Chưa hoàn thành nhiệm vụ — thử lại lần nữa nhé.' }}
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
          <button class="study-button" type="button" :disabled="!!busy" @click="start(session)">{{ busy === 'start' ? 'AI đang chuẩn bị…' : 'Luyện lại tình huống này' }}</button>
          <button class="study-button secondary" type="button" :disabled="!!busy" @click="leaveSession">Chọn tình huống khác</button>
        </div>
        <p v-if="actionError" class="study-error" role="alert">{{ actionError }}</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.talk-page .study-hero { position: relative; padding: 20px 24px; }
.talk-page .study-hero h1 { font-size: clamp(22px, 2.6vw, 28px); }
.talk-reading-toggle { position: absolute; top: 18px; right: 20px; }
.talk-note { color: #8a5a00; }
.talk-section { margin-top: 20px; }
.talk-section h2 { margin: 0 0 16px; }
.talk-section h3 { margin: 22px 0 10px; font-size: 16px; font-weight: 650; color: #12313d; }

.scene-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.scene-tile { display: grid; gap: 4px; justify-items: start; width: 100%; height: 100%; padding: 12px 14px; border: 1px solid #d9e9ef; border-radius: 12px; background: #fff; color: #24434f; text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.scene-tile > i { font-size: 20px; color: #0a7a9e; }
.scene-tile strong { font-size: 15px; color: #12313d; }
.scene-role { font-size: 12px; color: #5b7682; }
.scene-tile:hover { border-color: #8fc5d6; background: #f3fbfd; }
.scene-tile.selected { border-color: #0a7a9e; background: #e4f6fa; box-shadow: inset 0 0 0 1px #0a7a9e; }
.scene-brief { margin-top: 14px; padding: 12px 14px; border-radius: 10px; background: #f5fafc; color: #24434f; font-size: 14px; }
.scene-brief p { margin: 2px 0; }
.start-row { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: 16px; }
.unit-picker { display: grid; gap: 4px; font-size: 13px; font-weight: 600; color: #24434f; }
.unit-picker select { min-width: 240px; height: 42px; padding: 0 12px; border: 1px solid #c3dbe4; border-radius: 10px; background: #fff; color: #12313d; font-size: 14px; }
.start-side { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.talk-quota { color: #5b7682; font-size: 13px; }

.recent-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.recent-list li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border: 1px solid #e1edf1; border-radius: 10px; }
.recent-list p { margin: 2px 0 0; color: #5b7682; font-size: 13px; }
.recent-unit { color: #5b7682; font-weight: 500; font-size: .9em; }

.chat-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.chat-head h2 { margin: 0; font-size: 19px; }
.chat-roles { margin: 4px 0 0; color: #5b7682; font-size: 13px; }
.chat-mission { margin: 6px 0 0; color: #24434f; font-size: 14px; }
.chat-mission.done { color: #1d7a3e; font-weight: 600; }
.chat-meta { display: grid; justify-items: end; gap: 6px; color: #5b7682; font-size: 13px; font-variant-numeric: tabular-nums; }
.chat-translate { display: flex; align-items: center; gap: 6px; cursor: pointer; }

.chat-log { display: flex; flex-direction: column; gap: 12px; max-height: min(60vh, 560px); overflow-y: auto; padding: 14px; border-radius: 12px; background: #f5fafc; }
.chat-line { display: grid; gap: 4px; max-width: min(78%, 620px); }
.chat-line.from-ai { justify-self: start; align-self: flex-start; }
.chat-line.from-me { justify-items: end; align-self: flex-end; }
.bubble { padding: 10px 14px; border-radius: 14px; font-size: 17px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.from-ai .bubble { border: 1px solid #d9e9ef; border-bottom-left-radius: 4px; background: #fff; color: #12313d; }
.from-me .bubble { border-bottom-right-radius: 4px; background: #0a7a9e; color: #fff; }
.bubble.pending { opacity: .7; }
.bubble-translation { margin: 0; padding: 0 4px; color: #5b7682; font-size: 13px; }
.link-button { justify-self: start; padding: 0 4px; border: 0; background: none; color: #08637f; font-size: 12px; cursor: pointer; text-decoration: underline; }
.typing { display: flex; gap: 4px; padding: 14px; }
.typing span:not(.visually-hidden) { width: 7px; height: 7px; border-radius: 50%; background: #8fb4c1; animation: blink 1.2s infinite ease-in-out; }
.typing span:nth-child(2) { animation-delay: .2s; }
.typing span:nth-child(3) { animation-delay: .4s; }
@keyframes blink { 0%, 80%, 100% { opacity: .3; } 40% { opacity: 1; } }

.feedback { width: 100%; padding: 8px 12px; border-radius: 10px; font-size: 13px; color: #24434f; text-align: left; }
.feedback p { margin: 2px 0; }
.feedback.ok { border: 1px solid #b9e3c6; background: #effaf2; }
.feedback.fix { border: 1px solid #f1d49b; background: #fff8e8; }
.feedback-title { font-weight: 650; }
.feedback.ok .feedback-title { color: #1d7a3e; }
.feedback.fix .feedback-title { color: #a35a00; }
.feedback-ja { font-size: 16px; color: #12313d; }
.feedback-natural span { font-size: 15px; color: #12313d; }

.hint-list { display: grid; gap: 6px; margin: 12px 0 0; padding: 0; list-style: none; }
.hint-list button { display: grid; gap: 2px; width: 100%; padding: 8px 12px; border: 1px dashed #8fc5d6; border-radius: 10px; background: #f3fbfd; color: #12313d; text-align: left; cursor: pointer; }
.hint-list button:hover { background: #e4f6fa; }
.hint-list span { font-size: 16px; }
.hint-list small { color: #5b7682; }
.chat-blocker { margin: 12px 0 0; padding: 10px 14px; border-radius: 10px; background: #fff8e8; color: #7a4b00; font-size: 14px; }
.composer { display: grid; gap: 8px; margin-top: 12px; }
.composer textarea { width: 100%; padding: 10px 12px; border: 1px solid #c3dbe4; border-radius: 10px; font-size: 16px; line-height: 1.5; resize: vertical; }
.composer textarea:focus { outline: 2px solid #8fc5d6; outline-offset: 1px; }
.composer-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; }
.composer-count { margin-right: auto; color: #8aa3ad; font-size: 12px; font-variant-numeric: tabular-nums; }
.chat-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px; padding-top: 12px; border-top: 1px solid #e4eef2; }

.review-goal { margin: 0 0 8px; font-size: 16px; font-weight: 650; color: #7a4b00; }
.review-goal.done { color: #1d7a3e; }
.review-overall { margin: 0; color: #24434f; line-height: 1.6; }
.review-points { margin: 0; padding-left: 20px; color: #24434f; }
.review-mistakes, .review-words { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.review-mistakes li { padding: 8px 12px; border-radius: 10px; background: #f5fafc; }
.review-mistakes p { margin: 2px 0; }
.review-mistakes .wrong { color: #b42318; text-decoration: line-through; }
.review-mistakes .right { color: #1d7a3e; font-weight: 600; }
.review-mistakes .note { color: #5b7682; font-size: 13px; }
.review-words label { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; padding: 6px 10px; border-radius: 8px; cursor: pointer; }
.review-words label:hover { background: #f3fbfd; }
.review-words .word { font-size: 18px; color: #12313d; }
.review-words .reading { color: #08637f; }
.review-words .meaning { color: #24434f; }
.review-words .saved { color: #1d7a3e; }
.review-saved { margin: 8px 0 0; color: #1d7a3e; font-size: 14px; }
.review-actions { margin-top: 20px; }

@media (max-width: 640px) {
  .chat-line { max-width: 92%; }
  .talk-reading-toggle { position: static; }
  .unit-picker select { min-width: 0; width: 100%; }
}
</style>
