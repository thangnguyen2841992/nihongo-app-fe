<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import {
  getShadowLines, gradeDictation, gradeShadow, kanaDiff, litCharacters, refreshToday, shadowSpeechPath, shadowVerdict,
  type DictationResult, type ShadowGrade, type ShadowLine,
} from '@/api/game'
import { selectJapaneseVoice } from '@/services/japaneseSpeech'
import { useSpeechInput } from '@/composables/useSpeechInput'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'

/**
 * Karaoke shadowing: listen to a course sentence while its characters light up, then say it. The browser's speech
 * recognition writes down what it heard; the server compares the sounds (in kana) and scores 0–100.
 */
const route = useRoute()
const courseId = computed(() => String(route.params.courseId))

const lines = ref<ShadowLine[]>([])
const units = ref<number[]>([])
const level = ref('')
const unit = ref<number | null>(null)
const index = ref(0)
const loading = ref(true)
const loadError = ref('')
const rate = ref(1)
const lit = ref(0)
const playing = ref(false)
const audioError = ref('')
const transcript = ref('')
const grade = ref<ShadowGrade | null>(null)
const grading = ref(false)
const gradeError = ref('')
const showTranslation = ref(true)
const sessionXp = ref(0)
/** shadowing: listen and say it; dictation: listen and type it (the sentence stays hidden until checked). */
const mode = ref<'shadowing' | 'dictation'>(route.query.mode === 'dictation' ? 'dictation' : 'shadowing')
const typed = ref('')
const dictation = ref<DictationResult | null>(null)
const dictationDiff = computed(() => (dictation.value ? kanaDiff(dictation.value.expectedKana, dictation.value.typedKana) : []))
const hidden = computed(() => mode.value === 'dictation' && !dictation.value)
watch(mode, () => reset())

async function checkDictation() {
  if (!line.value || !typed.value.trim() || grading.value) return
  grading.value = true
  gradeError.value = ''
  try {
    dictation.value = await gradeDictation(courseId.value, line.value.ref, typed.value)
    if (dictation.value.xp) {
      sessionXp.value += dictation.value.xp
      void refreshToday(0).catch(() => {})
    }
  } catch (e) {
    gradeError.value = apiErrorMessage(e, 'Chưa chấm được. Hãy thử lại.')
  } finally {
    grading.value = false
  }
}

const mic = useSpeechInput('ja-JP')
const list = computed(() => (unit.value === null ? lines.value : lines.value.filter((l) => l.unit === unit.value)))
const line = computed(() => list.value[Math.min(index.value, list.value.length - 1)] ?? null)
const chars = computed(() => [...(line.value?.japanese ?? '')])
const diff = computed(() => (grade.value ? kanaDiff(grade.value.expectedKana, grade.value.heardKana) : []))
const unitLabel = computed(() => (level.value === 'N3' ? 'Unit' : 'Bài'))

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const data = await getShadowLines(courseId.value)
    lines.value = data.lines
    units.value = data.units
    level.value = data.level
    index.value = 0
  } catch (e) {
    loadError.value = apiErrorMessage(e, 'Chưa tải được câu luyện nói.')
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(unit, () => { index.value = 0; reset() })

// ---------------------------------------------------------------- listening with karaoke highlight

let audio: HTMLAudioElement | null = null
let audioUrl = ''
let frame = 0
let version = 0
let fallbackStart = 0
let fallbackDuration = 0

function stopAudio() {
  version++
  cancelAnimationFrame(frame)
  audio?.pause()
  audio = null
  if (audioUrl) URL.revokeObjectURL(audioUrl)
  audioUrl = ''
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  playing.value = false
}
function follow() {
  const text = line.value?.japanese ?? ''
  if (audio) {
    const duration = Number.isFinite(audio.duration) ? audio.duration * 1000 : 0
    lit.value = litCharacters(text, audio.currentTime * 1000, duration)
  } else {
    lit.value = litCharacters(text, performance.now() - fallbackStart, fallbackDuration)
  }
  if (playing.value) frame = requestAnimationFrame(follow)
  else lit.value = chars.value.length
}
async function listen() {
  if (!line.value) return
  stopAudio()
  const current = ++version
  const text = line.value.japanese
  audioError.value = ''
  lit.value = 0
  playing.value = true
  try {
    const response = await gatewayUrl.get<Blob>(shadowSpeechPath(courseId.value, line.value.ref), { responseType: 'blob', timeout: 45000 })
    if (current !== version) return
    audioUrl = URL.createObjectURL(response.data)
    audio = new Audio(audioUrl)
    audio.playbackRate = rate.value
    audio.onended = () => { if (current === version) { playing.value = false; lit.value = chars.value.length } }
    await audio.play()
    frame = requestAnimationFrame(follow)
  } catch {
    if (current !== version) return
    audio = null
    browserVoice(text, current)
  }
}
/** Without the server voice: the browser's Japanese voice, with an estimated pace for the highlight. */
function browserVoice(text: string, current: number) {
  const voice = 'speechSynthesis' in window ? selectJapaneseVoice(window.speechSynthesis.getVoices()) : undefined
  if (!voice) {
    playing.value = false
    lit.value = chars.value.length
    audioError.value = 'Chưa phát được âm thanh: máy chưa có giọng đọc tiếng Nhật.'
    return
  }
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.voice = voice
  utterance.lang = voice.lang
  utterance.rate = rate.value
  utterance.onend = () => { if (current === version) { playing.value = false; lit.value = chars.value.length } }
  fallbackStart = performance.now()
  fallbackDuration = (chars.value.length * 170) / rate.value
  window.speechSynthesis.speak(utterance)
  frame = requestAnimationFrame(follow)
}

// ---------------------------------------------------------------- speaking and grading

function record() {
  stopAudio()
  transcript.value = ''
  grade.value = null
  gradeError.value = ''
  mic.start((text) => { transcript.value = `${transcript.value}${text}`.trim() })
}
function stopRecording() {
  mic.stop()
}
watch(mic.listening, (listening, was) => {
  if (was && !listening && transcript.value) void submit()
})
async function submit() {
  if (!line.value || !transcript.value.trim()) return
  grading.value = true
  gradeError.value = ''
  try {
    grade.value = await gradeShadow(courseId.value, line.value.ref, transcript.value)
    if (grade.value.xp) {
      sessionXp.value += grade.value.xp
      void refreshToday(0).catch(() => {})
    }
  } catch (e) {
    gradeError.value = apiErrorMessage(e, 'Chưa chấm được câu nói. Hãy thử lại.')
  } finally {
    grading.value = false
  }
}

function reset() {
  stopAudio()
  mic.abort()
  transcript.value = ''
  grade.value = null
  gradeError.value = ''
  lit.value = 0
  typed.value = ''
  dictation.value = null
}
function go(step: number) {
  if (!list.value.length) return
  index.value = (index.value + step + list.value.length) % list.value.length
  reset()
}
function shuffle() {
  if (list.value.length > 1) go(1 + Math.floor(Math.random() * (list.value.length - 1)))
}
onBeforeUnmount(stopAudio)
</script>

<template>
  <main class="study-page shadow-page">
    <header class="study-hero shadow-hero character-art art-nam-cung-uyen art-compact">
      <p class="study-eyebrow">Khóa học {{ level }} · Luyện nói theo</p>
      <h1>{{ mode === 'dictation' ? 'Nghe – chép chính tả' : 'Karaoke shadowing' }}</h1>
      <p>Nghe câu mẫu trong lúc chữ sáng dần theo giọng đọc, rồi bấm mic và nói lại thật giống. Máy chấm theo âm đọc (kana), nên viết bằng kanji hay kana đều được. Câu đạt từ 60 điểm được +3 XP (tối đa 30 câu mỗi ngày).</p>
      <p v-if="sessionXp" class="study-badge success">+{{ sessionXp }} XP trong buổi này</p>
    </header>

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải câu luyện…</section>
    <p v-else-if="loadError" class="study-error" role="alert">{{ loadError }} <button type="button" @click="load">Thử lại</button></p>
    <p v-else-if="!lines.length" class="study-empty">Khóa học này chưa có câu mẫu để luyện nói.</p>

    <template v-else>
      <div class="shadow-toolbar">
        <label>Phạm vi
          <select v-model="unit">
            <option :value="null">Tất cả ({{ lines.length }} câu)</option>
            <option v-for="u in units" :key="u" :value="u">{{ unitLabel }} {{ u }}</option>
          </select>
        </label>
        <label>Tốc độ
          <select v-model.number="rate">
            <option :value="0.75">Chậm</option>
            <option :value="1">Bình thường</option>
          </select>
        </label>
        <span class="mode-switch" role="radiogroup" aria-label="Kiểu luyện">
          <button type="button" role="radio" :aria-checked="mode === 'shadowing'" :class="{ on: mode === 'shadowing' }" @click="mode = 'shadowing'"><i class="bi bi-mic" aria-hidden="true"></i> Nói theo</button>
          <button type="button" role="radio" :aria-checked="mode === 'dictation'" :class="{ on: mode === 'dictation' }" @click="mode = 'dictation'"><i class="bi bi-headphones" aria-hidden="true"></i> Chép chính tả</button>
        </span>
        <label class="toggle"><input v-model="showTranslation" type="checkbox" /> Hiện nghĩa</label>
        <span class="study-meta">Câu {{ Math.min(index, list.length - 1) + 1 }}/{{ list.length }}</span>
      </div>

      <section v-if="line" class="study-panel stage" aria-labelledby="shadow-line">
        <p v-if="hidden" class="karaoke hidden-line" aria-label="Câu đang ẩn, hãy nghe rồi gõ lại">
          <span v-for="(char, i) in chars" :key="i" :class="{ lit: i < lit }" aria-hidden="true">{{ /[\s、。！？]/.test(char) ? char : '◯' }}</span>
        </p>
        <p v-else id="shadow-line" class="karaoke" lang="ja" :aria-label="line.japanese">
          <span v-for="(char, i) in chars" :key="i" :class="{ lit: i < lit }" aria-hidden="true">{{ char }}</span>
        </p>
        <p v-if="showTranslation && line.vietnamese && !hidden" class="translation">{{ line.vietnamese }}</p>
        <p v-if="line.hint" class="hint"><i class="bi bi-lightbulb" aria-hidden="true"></i> {{ line.hint }}</p>

        <div class="controls">
          <button type="button" class="round-button listen" :class="{ active: playing }" :aria-label="playing ? 'Dừng' : 'Nghe câu mẫu'" @click="playing ? stopAudio() : listen()">
            <i class="bi" :class="playing ? 'bi-stop-fill' : 'bi-volume-up-fill'" aria-hidden="true"></i>
          </button>
          <button v-if="mic.supported && mode === 'shadowing'" type="button" class="round-button mic" :class="{ active: mic.listening.value }"
                  :aria-label="mic.listening.value ? 'Dừng thu âm và chấm' : 'Bấm để nói'" :disabled="grading"
                  @click="mic.listening.value ? stopRecording() : record()">
            <i class="bi" :class="mic.listening.value ? 'bi-stop-circle-fill' : 'bi-mic-fill'" aria-hidden="true"></i>
          </button>
        </div>
        <form v-if="mode === 'dictation'" class="dictation-form" @submit.prevent="checkDictation">
          <label for="dictation-input">Gõ lại câu bạn nghe được (kana hoặc kanji đều được)</label>
          <textarea id="dictation-input" v-model="typed" rows="2" lang="ja" maxlength="300" :disabled="!!dictation" placeholder="例：まいにち にほんごを べんきょうします"></textarea>
          <button class="study-button" type="submit" :disabled="grading || !typed.trim() || !!dictation">Kiểm tra</button>
        </form>
        <div v-if="dictation" class="result" :class="{ passed: dictation.passed }" role="status">
          <div class="score-ring" :style="{ '--score': dictation.score }"><strong>{{ dictation.score }}</strong></div>
          <div class="result-body">
            <strong>{{ dictation.passed ? 'Chính xác! Tai bạn rất thính.' : 'Chưa khớp hết — so sánh với câu đúng nhé.' }}</strong>
            <p class="kana" lang="ja"><span v-for="(run, i) in dictationDiff" :key="i" :class="run.ok ? 'ok' : 'miss'">{{ run.text }}</span></p>
            <small>Câu đúng: <span lang="ja">{{ dictation.japanese }}</span><template v-if="dictation.xp"> · +{{ dictation.xp }} XP</template></small>
          </div>
        </div>
        <p v-if="!mic.supported && mode === 'shadowing'" class="study-error">Trình duyệt này chưa hỗ trợ nhận dạng giọng nói. Hãy dùng Chrome hoặc Edge.</p>
        <p v-if="mic.listening.value" class="listening" role="status">Đang nghe… {{ transcript }}<span class="interim">{{ mic.interim.value }}</span></p>
        <p v-if="mic.error.value" class="study-error" role="alert">{{ mic.error.value }}</p>
        <p v-if="audioError" class="study-error" role="alert">{{ audioError }}</p>
        <p v-if="grading" class="study-meta" role="status">Đang chấm…</p>
        <p v-if="gradeError" class="study-error" role="alert">{{ gradeError }}</p>

        <div v-if="grade" class="result" :class="{ passed: grade.passed }" role="status">
          <div class="score-ring" :style="{ '--score': grade.score }"><strong>{{ grade.score }}</strong></div>
          <div class="result-body">
            <strong>{{ shadowVerdict(grade.score) }}</strong>
            <p class="kana" lang="ja"><span v-for="(run, i) in diff" :key="i" :class="run.ok ? 'ok' : 'miss'">{{ run.text }}</span></p>
            <small>Máy nghe được: <span lang="ja">{{ transcript }}</span><template v-if="grade.xp"> · +{{ grade.xp }} XP</template><template v-else-if="grade.passed && grade.linesToday >= grade.dailyLimit"> · đã đủ XP luyện nói hôm nay</template></small>
          </div>
        </div>

        <div class="study-actions nav-actions">
          <button type="button" class="study-button secondary" @click="go(-1)"><i class="bi bi-arrow-left" aria-hidden="true"></i> Câu trước</button>
          <button type="button" class="study-button secondary" @click="shuffle"><i class="bi bi-shuffle" aria-hidden="true"></i> Ngẫu nhiên</button>
          <button type="button" class="study-button" @click="go(1)">Câu tiếp <i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.shadow-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin: 18px 0 12px; }
.shadow-toolbar label { display: inline-flex; align-items: center; gap: 8px; color: var(--text-body); font-weight: 600; }
.shadow-toolbar select { padding: 6px 10px; border: 1px solid var(--line-strong); border-radius: 8px; }
.shadow-toolbar .study-meta { margin-left: auto; }
.stage { text-align: center; }
.karaoke { margin: 12px 0 8px !important; font-size: clamp(26px, 4.2vw, 40px); font-weight: 700; line-height: 1.5 !important; color: var(--text-soft) !important; letter-spacing: .02em; }
.karaoke span { transition: color .12s; }
.karaoke span.lit { color: var(--rose); }
.mode-switch { display: inline-flex; border: 1px solid var(--rose-line); border-radius: 999px; overflow: hidden; }
.mode-switch button { padding: 6px 12px; border: 0; background: var(--surface); color: var(--rose); font-weight: 600; }
.mode-switch button.on { background: var(--rose-fill); color: var(--text-strong); }
.hidden-line span { color: var(--text-body); }
.hidden-line span.lit { color: var(--rose); }
.dictation-form { display: grid; gap: 8px; max-width: 620px; margin: 10px auto 0; text-align: left; }
.dictation-form label { color: var(--text-body); font-weight: 600; }
.dictation-form textarea { padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 10px; font-size: 20px; resize: vertical; }
.dictation-form .study-button { justify-self: start; }
.translation { color: var(--text-body) !important; font-size: 17px; }
.hint { color: var(--gold) !important; font-size: 14px; }
.controls { display: flex; justify-content: center; gap: 22px; margin: 18px 0 10px; }
.round-button { display: grid; place-items: center; width: 76px; height: 76px; border: 0; border-radius: 50%; color: var(--text-strong); font-size: 32px; box-shadow: 0 6px 18px rgb(0 0 0 / 45%); transition: transform .12s; }
.round-button:hover:not(:disabled) { transform: scale(1.06); }
.round-button:focus-visible { outline: 4px solid rgb(242 171 199 / 50%); outline-offset: 3px; }
.round-button.listen { background: var(--jade-fill); color: var(--on-jade); }
.round-button.mic { background: var(--rose-fill); }
.round-button.mic.active { animation: pulse 1.1s infinite; background: var(--crimson-fill); }
@keyframes pulse { 50% { box-shadow: 0 0 0 14px rgb(224 49 49 / 18%); } }
.listening { color: var(--rose) !important; font-weight: 600; }
.interim { color: var(--text-soft); }
.result { display: flex; align-items: center; gap: 18px; max-width: 620px; margin: 16px auto 0; padding: 16px 18px; border: 1px solid var(--gold-line); border-radius: 14px; background: var(--gold-wash); text-align: left; }
.result.passed { border-color: var(--moss-line); background: var(--surface-2); }
.score-ring { --score: 0; display: grid; place-items: center; flex-shrink: 0; width: 82px; height: 82px; border-radius: 50%; background: conic-gradient(var(--moss-fill) calc(var(--score) * 1%), var(--surface-3) 0); }
.result:not(.passed) .score-ring { background: conic-gradient(var(--gold-fill) calc(var(--score) * 1%), var(--surface-3) 0); }
.score-ring strong { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 50%; background: var(--surface); color: var(--text-strong); font-size: 24px; }
.result-body { display: grid; gap: 4px; }
.kana { margin: 4px 0 !important; font-size: 20px; }
.kana .ok { color: var(--moss); }
.kana .miss { color: var(--crimson); text-decoration: underline wavy; }
.nav-actions { justify-content: center; margin-top: 22px; }
@media (prefers-reduced-motion: reduce) { .round-button.mic.active { animation: none; } .karaoke span { transition: none; } }
</style>
