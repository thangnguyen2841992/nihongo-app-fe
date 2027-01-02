<script setup lang="ts">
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
import JapaneseReadingToggle from '@/components/common/JapaneseReadingToggle.vue'
import { useJapaneseSpeech } from '@/services/japaneseSpeech'
import { useSpeechInput } from '@/composables/useSpeechInput'
import { notebookCard } from './aiConversation'
import {
  CRITERIA, CUSTOM_TOPIC, diffChars, scoreLabel, textLength,
  type WritingOptions, type WritingSubmission,
} from './writingPractice'

const route = useRoute()
const router = useRouter()
const courseId = computed(() => String(route.params.courseId))
/** Gemini may take up to ~45 s (plus retries); the gateway allows these routes 70 s. */
const aiRequest = { timeout: 70_000 }
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}/writing`)

const options = ref<WritingOptions | null>(null)
/** Set when opened from a lesson: that lesson is the focus, without asking. */
const study = useLessonStudy('writing')
const lessonUnit = ref<number | null>(null)
const loading = ref(true)
const loadError = ref('')

const topic = ref('SELF_INTRO')
const customTopic = ref('')
const unit = ref<number | null>(null)
const patterns = ref<string[]>([])
const draft = ref('')
const submitting = ref(false)
const submitError = ref('')
const result = ref<WritingSubmission | null>(null)
const opening = ref(false)
const showModelTranslation = ref(false)
const editor = ref<HTMLTextAreaElement>()

const selectedTopic = computed(() => options.value?.topics.find((item) => item.id === topic.value) ?? null)
const selectedUnit = computed(() => options.value?.units.find((item) => item.unit === unit.value) ?? null)
const length = computed(() => textLength(draft.value))
const leftToday = computed(() => (options.value ? Math.max(0, options.value.dailyLimit - options.value.usedToday) : 0))
const canSubmit = computed(() => !!options.value && !submitting.value && leftToday.value > 0
  && length.value >= options.value.minLength && length.value <= options.value.maxLength
  && (topic.value !== CUSTOM_TOPIC || customTopic.value.trim().length > 0))
const verdict = computed(() => (result.value ? scoreLabel(result.value.score) : null))

watch(unit, () => {
  // Suggest the first two patterns of a newly chosen lesson; the learner can change them.
  patterns.value = selectedUnit.value?.patterns.slice(0, 2) ?? []
})

function togglePattern(pattern: string) {
  if (patterns.value.includes(pattern)) patterns.value = patterns.value.filter((item) => item !== pattern)
  else if (patterns.value.length < (options.value?.maxPatterns ?? 3)) patterns.value = [...patterns.value, pattern]
}

async function loadOptions() {
  loading.value = true
  loadError.value = ''
  try {
    options.value = (await gatewayUrl.get<WritingOptions>(`${base.value}/options`)).data
  } catch (error) {
    loadError.value = apiErrorMessage(error, 'Chưa tải được dữ liệu luyện viết.')
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (!canSubmit.value) return
  submitting.value = true
  submitError.value = ''
  quiet()
  try {
    const body = {
      topic: topic.value,
      customTopic: topic.value === CUSTOM_TOPIC ? customTopic.value.trim() : null,
      unit: unit.value,
      patterns: unit.value === null ? [] : patterns.value,
      text: draft.value,
    }
    showResult((await gatewayUrl.post<WritingSubmission>(`${base.value}/submissions`, body, aiRequest)).data)
    void checkUnit(Number(courseId.value), result.value!.unit)
    void study.refresh()
    await router.replace({ query: { ...route.query, submission: result.value!.id } })
    if (options.value) options.value = { ...options.value, usedToday: result.value!.usedToday }
    await nextTick()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (error) {
    submitError.value = apiErrorMessage(error, 'AI chưa chữa được bài. Bài viết của bạn vẫn còn, hãy thử nộp lại.')
  } finally {
    submitting.value = false
  }
}

function showResult(submission: WritingSubmission) {
  result.value = submission
  showModelTranslation.value = false
  savedWords.value = new Set()
  pickedWords.value = new Set(submission.review?.newWords.map((word) => word.word) ?? [])
  saveMessage.value = ''
}

async function openSubmission(id: string) {
  opening.value = true
  submitError.value = ''
  try {
    showResult((await gatewayUrl.get<WritingSubmission>(`${base.value}/submissions/${id}`)).data)
    await router.replace({ query: { ...route.query, submission: id } })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (error) {
    submitError.value = apiErrorMessage(error, 'Không mở được bài viết.')
  } finally {
    opening.value = false
  }
}

/** Back to the editor; with {@code again} the learner fixes the same composition themselves. */
async function backToEditor(again: boolean) {
  quiet()
  const previous = result.value
  result.value = null
  const query = { ...route.query }
  delete query.submission
  await router.replace({ query })
  if (again && previous) {
    if (previous.topic === CUSTOM_TOPIC || !options.value?.topics.some((item) => item.id === previous.topic)) {
      topic.value = CUSTOM_TOPIC
      customTopic.value = previous.topicTitle
    } else {
      topic.value = previous.topic
    }
    unit.value = previous.unit
    await nextTick() // let the unit watcher run before restoring the chosen patterns
    patterns.value = [...previous.patterns]
    draft.value = previous.text
  } else {
    draft.value = ''
  }
  await loadOptions()
  await nextTick()
  editor.value?.focus()
}

// ---------------------------------------------------------------- listening and mic

const { speechError, speechProvider, speaking, speakAudio, stopSpeaking } = useJapaneseSpeech()
const mic = useSpeechInput('ja-JP')
const micListening = mic.listening
const micInterim = mic.interim
const micError = mic.error
const playing = ref<'' | 'model' | 'improved'>('')
const usedVoicevox = ref(false)
watch(speaking, (value) => { if (!value) playing.value = '' })
watch(speechProvider, (value) => { if (value === 'voicevox') usedVoicevox.value = true })

function play(part: 'model' | 'improved') {
  const review = result.value?.review
  if (!result.value || !review) return
  if (playing.value === part) { stopSpeaking(); return }
  playing.value = part
  void speakAudio(`${base.value}/submissions/${result.value.id}/speech?part=${part}`,
    part === 'model' ? review.modelAnswer : review.improvedVersion)
}

function toggleMic() {
  if (micListening.value) { mic.stop(); return }
  stopSpeaking()
  mic.start((text) => {
    draft.value = (draft.value + text).slice(0, options.value?.maxLength ?? 600)
  })
}

function quiet() {
  stopSpeaking()
  mic.abort()
}

// ---------------------------------------------------------------- new words to the notebook

const pickedWords = ref(new Set<string>())
const savedWords = ref(new Set<string>())
const saving = ref(false)
const saveMessage = ref('')

function togglePick(word: string) {
  const next = new Set(pickedWords.value)
  if (next.has(word)) next.delete(word)
  else next.add(word)
  pickedWords.value = next
}

async function saveWords() {
  const words = result.value?.review?.newWords.filter((word) => pickedWords.value.has(word.word) && !savedWords.value.has(word.word)) ?? []
  if (!words.length || saving.value) return
  saving.value = true
  saveMessage.value = ''
  let saved = 0
  for (const word of words) {
    try {
      await saveCard({ ...notebookCard(word, Number(courseId.value) || null), note: 'Từ mới từ luyện viết' })
      savedWords.value = new Set([...savedWords.value, word.word])
      saved++
    } catch {
      // Keep going; the message says how many were saved.
    }
  }
  saving.value = false
  saveMessage.value = saved === words.length
    ? `Đã lưu ${saved} từ vào Sổ tay. Bạn sẽ được nhắc ôn theo lịch.`
    : `Đã lưu ${saved}/${words.length} từ. Hãy bấm lưu lại để thử các từ còn lại.`
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
}

watch(() => route.params.courseId, async () => {
  result.value = null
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
  const id = typeof route.query.submission === 'string' ? route.query.submission : ''
  if (id && !loadError.value) await openSubmission(id)
})
</script>

<template>
  <main class="study-page writing-page">
    <header class="study-hero character-art art-nam-cung-uyen art-compact">
      <p class="study-eyebrow">{{ options ? `Khóa học ${options.level} · Luyện viết` : 'Luyện viết' }}</p>
      <h1>Viết đoạn văn ngắn</h1>
      <JapaneseReadingToggle class="writing-reading-toggle" :meaning="false" />
      <p>Viết vài câu tiếng Nhật theo đề. AI sẽ chữa từng câu bằng tiếng Việt, chấm điểm theo 4 tiêu chí, viết lại bài cho tự nhiên và đưa bài mẫu để bạn tham khảo. <span class="writing-note">AI có thể nhầm — khi nghi ngờ, hãy hỏi lại giáo viên.</span></p>
    </header>
    <LessonStudyBar :study="study" />

    <section v-if="loading && !result" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải dữ liệu…</section>
    <section v-else-if="loadError && !result" class="study-panel writing-section">
      <p class="study-error" role="alert">{{ loadError }}</p>
      <div class="study-actions">
        <button class="study-button" type="button" @click="loadOptions">Thử lại</button>
        <RouterLink class="study-button secondary" to="/courses">Xem khóa học</RouterLink>
      </div>
    </section>

    <!-- Kết quả chữa bài -->
    <template v-else-if="result">
      <section class="study-panel writing-section" aria-labelledby="result-title">
        <div class="result-head">
          <div>
            <h2 id="result-title">{{ result.topicTitle }}</h2>
            <p class="result-meta">
              {{ result.level }}<template v-if="result.unitName"> · {{ result.unitName }}</template> · {{ formatDate(result.createdAt) }}
            </p>
            <p v-if="result.patterns.length" class="result-meta">Mẫu ngữ pháp: <span lang="ja">{{ result.patterns.join('、') }}</span></p>
          </div>
          <div class="score-box" :class="verdict?.tone">
            <strong>{{ result.score }}</strong><span>/100</span>
            <small>{{ verdict?.text }}</small>
          </div>
        </div>

        <LessonNextStep :study="study" />

        <template v-if="result.review">
          <ul class="criteria">
            <li v-for="item in CRITERIA" :key="item.key" :title="item.hint">
              <span class="criteria-label">{{ item.label }}</span>
              <span class="criteria-bar"><span :style="{ width: `${result.review.scores[item.key] * 10}%` }"></span></span>
              <span class="criteria-value">{{ result.review.scores[item.key] }}/10</span>
            </li>
          </ul>

          <h3>Chữa từng câu</h3>
          <ol class="sentence-list">
            <li v-for="(sentence, index) in result.review.sentences" :key="index" :class="sentence.correct ? 'ok' : 'fix'">
              <template v-if="sentence.correct">
                <p class="sentence-line" lang="ja"><i class="bi bi-check-circle-fill" aria-label="Đúng"></i> <JapaneseText :text="sentence.original" /></p>
              </template>
              <template v-else>
                <p class="sentence-diff" lang="ja" aria-label="Chỗ được sửa">
                  <template v-for="(part, partIndex) in diffChars(sentence.original, sentence.corrected)" :key="partIndex">
                    <del v-if="part.kind === 'removed'">{{ part.text }}</del>
                    <ins v-else-if="part.kind === 'added'">{{ part.text }}</ins>
                    <span v-else>{{ part.text }}</span>
                  </template>
                </p>
                <p class="sentence-line corrected" lang="ja"><i class="bi bi-arrow-return-right" aria-hidden="true"></i> <JapaneseText :text="sentence.corrected" /></p>
                <p v-if="sentence.explanation" class="sentence-note">{{ sentence.explanation }}</p>
              </template>
            </li>
          </ol>

          <template v-if="result.review.patternUse.length">
            <h3>Mẫu ngữ pháp đã chọn</h3>
            <ul class="pattern-use">
              <li v-for="item in result.review.patternUse" :key="item.pattern" :class="{ used: item.used }">
                <i class="bi" :class="item.used ? 'bi-check-circle-fill' : 'bi-x-circle'" aria-hidden="true"></i>
                <span lang="ja" class="pattern-name">{{ item.pattern }}</span>
                <span>{{ item.used ? 'Đã dùng đúng' : 'Chưa dùng đúng' }}<template v-if="item.comment"> — {{ item.comment }}</template></span>
              </li>
            </ul>
          </template>

          <h3>Nhận xét</h3>
          <p class="review-overall">{{ result.review.overall }}</p>
          <ul v-if="result.review.strengths.length" class="review-points">
            <li v-for="point in result.review.strengths" :key="point">{{ point }}</li>
          </ul>

          <div class="text-block">
            <div class="text-block-head">
              <h3>Bài của bạn sau khi sửa</h3>
              <button type="button" class="line-tool" :class="{ active: playing === 'improved' }" :aria-pressed="playing === 'improved'" @click="play('improved')">
                <i class="bi" :class="playing === 'improved' ? 'bi-stop-fill' : 'bi-volume-up'" aria-hidden="true"></i> {{ playing === 'improved' ? 'Dừng' : 'Nghe' }}
              </button>
            </div>
            <p class="text-body" lang="ja"><JapaneseText :text="result.review.improvedVersion" /></p>
          </div>

          <div v-if="result.review.modelAnswer" class="text-block model">
            <div class="text-block-head">
              <h3>Bài mẫu tham khảo</h3>
              <button type="button" class="line-tool" :class="{ active: playing === 'model' }" :aria-pressed="playing === 'model'" @click="play('model')">
                <i class="bi" :class="playing === 'model' ? 'bi-stop-fill' : 'bi-volume-up'" aria-hidden="true"></i> {{ playing === 'model' ? 'Dừng' : 'Nghe' }}
              </button>
              <button v-if="result.review.modelTranslation" type="button" class="line-tool" :aria-pressed="showModelTranslation" @click="showModelTranslation = !showModelTranslation">
                <i class="bi bi-translate" aria-hidden="true"></i> {{ showModelTranslation ? 'Ẩn nghĩa' : 'Xem nghĩa' }}
              </button>
            </div>
            <p class="text-body" lang="ja"><JapaneseText :text="result.review.modelAnswer" /></p>
            <p v-if="showModelTranslation" class="text-translation">{{ result.review.modelTranslation }}</p>
          </div>
          <p v-if="speechError" class="study-error" role="alert">{{ speechError }}</p>
          <p v-if="usedVoicevox" class="voice-credit">Giọng đọc: <a href="https://voicevox.hiroshiba.jp/product/zundamon/" target="_blank" rel="noopener noreferrer">VOICEVOX: ずんだもん</a></p>

          <template v-if="result.review.newWords.length">
            <h3>Từ mới nên học</h3>
            <ul class="review-words">
              <li v-for="word in result.review.newWords" :key="word.word">
                <label>
                  <input type="checkbox" :checked="pickedWords.has(word.word) || savedWords.has(word.word)" :disabled="savedWords.has(word.word)" @change="togglePick(word.word)">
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
        <p v-else class="study-error">Không đọc được kết quả chữa bài này.</p>

        <div class="study-actions result-actions">
          <button class="study-button" type="button" @click="backToEditor(true)">
            <i class="bi bi-pencil" aria-hidden="true"></i> Tự sửa và nộp lại
          </button>
          <button class="study-button secondary" type="button" @click="backToEditor(false)">Viết đề khác</button>
        </div>
      </section>
    </template>

    <!-- Soạn bài -->
    <template v-else-if="options">
      <section class="study-panel writing-section" aria-labelledby="topic-title">
        <h2 id="topic-title">1. Chọn đề</h2>
        <ul class="topic-grid">
          <li v-for="item in options.topics" :key="item.id">
            <button type="button" class="topic-tile" :class="{ selected: topic === item.id }" :aria-pressed="topic === item.id" @click="topic = item.id">
              <i class="bi" :class="item.icon" aria-hidden="true"></i>
              <strong>{{ item.title }}</strong>
            </button>
          </li>
          <li>
            <button type="button" class="topic-tile" :class="{ selected: topic === CUSTOM_TOPIC }" :aria-pressed="topic === CUSTOM_TOPIC" @click="topic = CUSTOM_TOPIC">
              <i class="bi bi-lightbulb" aria-hidden="true"></i>
              <strong>Tự chọn đề</strong>
            </button>
          </li>
        </ul>
        <p v-if="selectedTopic" class="topic-brief"><b>Gợi ý nội dung:</b> {{ selectedTopic.description }}</p>
        <label v-else class="custom-topic">
          Đề bài của bạn
          <input v-model="customTopic" class="form-control" maxlength="100" placeholder="Ví dụ: Mùa đông ở Hà Nội, Công việc làm thêm của tôi…">
        </label>
      </section>

      <section class="study-panel writing-section" aria-labelledby="unit-title">
        <h2 id="unit-title">2. Ngữ pháp muốn luyện <small v-if="lessonUnit === null">(tùy chọn)</small></h2>
        <p v-if="lessonUnit !== null" class="lesson-focus">Bài đang học: <strong>{{ selectedUnit?.name }}</strong> <button type="button" @click="lessonUnit = null">Chọn bài khác</button></p>
        <label v-else class="unit-picker">
          Bài trọng tâm
          <select v-model="unit">
            <option :value="null">Không chọn — viết tự do theo trình độ {{ options.level }}</option>
            <option v-for="item in options.units" :key="item.unit" :value="item.unit">{{ item.name }}</option>
          </select>
        </label>
        <p v-if="lessonUnit === null" class="hint">Có chọn bài trọng tâm và đạt từ 50 điểm thì bài viết được tính vào hoàn thành bài học.</p>
        <template v-if="selectedUnit && selectedUnit.patterns.length">
          <p class="hint">Chọn tối đa {{ options.maxPatterns }} mẫu để dùng trong bài. AI sẽ chấm xem bạn đã dùng đúng chưa.</p>
          <div class="pattern-chips">
            <button
              v-for="pattern in selectedUnit.patterns"
              :key="pattern"
              type="button"
              class="pattern-chip"
              :class="{ selected: patterns.includes(pattern) }"
              :aria-pressed="patterns.includes(pattern)"
              :disabled="!patterns.includes(pattern) && patterns.length >= options.maxPatterns"
              lang="ja"
              @click="togglePattern(pattern)"
            >{{ pattern }}</button>
          </div>
        </template>
      </section>

      <section class="study-panel writing-section" aria-labelledby="write-title">
        <h2 id="write-title">3. Viết bài</h2>
        <p class="hint">Viết khoảng 3–6 câu bằng tiếng Nhật. Không cần hoàn hảo — cứ viết theo cách bạn nghĩ, AI sẽ chữa giúp.</p>
        <textarea
          ref="editor"
          v-model="draft"
          class="writing-editor"
          rows="7"
          lang="ja"
          :maxlength="options.maxLength"
          :disabled="submitting"
          placeholder="例：先週の日曜日、友達と公園へ行きました。…"
          aria-label="Bài viết của bạn"
        ></textarea>
        <p v-if="micListening" class="mic-live" role="status">
          <span class="mic-dot" aria-hidden="true"></span>
          <span lang="ja">{{ micInterim || 'Đang nghe… hãy nói bằng tiếng Nhật' }}</span>
        </p>
        <p v-if="micError" class="mic-error" role="alert">{{ micError }}</p>
        <div class="editor-actions">
          <span class="editor-count" :class="{ short: length > 0 && length < options.minLength }">{{ length }}/{{ options.maxLength }} ký tự</span>
          <button
            v-if="mic.supported"
            class="study-button secondary mic-button"
            :class="{ listening: micListening }"
            type="button"
            :disabled="submitting"
            :aria-pressed="micListening"
            :title="micListening ? 'Bấm để dừng nghe' : 'Đọc bài bằng giọng nói (trình duyệt chuyển thành chữ)'"
            @click="toggleMic"
          >
            <i class="bi" :class="micListening ? 'bi-mic-fill' : 'bi-mic'" aria-hidden="true"></i> {{ micListening ? 'Dừng' : 'Nói' }}
          </button>
          <button class="study-button" type="button" :disabled="!canSubmit" @click="submit">
            <i class="bi bi-magic" aria-hidden="true"></i> {{ submitting ? 'AI đang chữa bài…' : 'Nộp bài để AI chữa' }}
          </button>
        </div>
        <p class="writing-quota">Còn {{ leftToday }}/{{ options.dailyLimit }} lượt chữa bài hôm nay<span v-if="submitting"> · thường mất 10–20 giây</span></p>
        <p v-if="submitError" class="study-error" role="alert">{{ submitError }}</p>

        <details class="ime-help">
          <summary>Chưa gõ được chữ tiếng Nhật?</summary>
          <ul>
            <li><b>Windows:</b> Cài đặt → Thời gian &amp; ngôn ngữ → Ngôn ngữ &amp; vùng → Thêm ngôn ngữ → 日本語. Bấm <kbd>Win</kbd>+<kbd>Space</kbd> để đổi bàn phím, <kbd>Alt</kbd>+<kbd>~</kbd> để bật/tắt gõ kana.</li>
            <li><b>macOS:</b> Cài đặt hệ thống → Bàn phím → Nguồn đầu vào → thêm "Tiếng Nhật – Romaji". Đổi bằng <kbd>Ctrl</kbd>+<kbd>Space</kbd>.</li>
            <li><b>Điện thoại:</b> thêm bàn phím 日本語 trong phần cài đặt bàn phím.</li>
            <li>Gõ theo romaji (ví dụ <code>tomodachi</code> → ともだち), bấm <kbd>Space</kbd> để chọn kanji, <kbd>Enter</kbd> để chốt. Hoặc bấm <b>Nói</b> để đọc bài.</li>
          </ul>
        </details>
      </section>

      <section v-if="options.recent.length" class="study-panel writing-section" aria-labelledby="history-title">
        <h2 id="history-title">Bài đã viết</h2>
        <ul class="history-list">
          <li v-for="item in options.recent" :key="item.id">
            <div>
              <strong>{{ item.topicTitle }}</strong>
              <span v-if="item.unitName" class="history-unit">· {{ item.unitName }}</span>
              <p lang="ja">{{ item.excerpt }}</p>
              <small>{{ formatDate(item.createdAt) }}</small>
            </div>
            <span class="history-score" :class="scoreLabel(item.score).tone">{{ item.score }}</span>
            <button class="study-button secondary" type="button" :disabled="opening" @click="openSubmission(item.id)">Xem</button>
          </li>
        </ul>
      </section>
    </template>
  </main>
</template>

<style scoped>
.lesson-focus { margin: 0 0 10px; }
.lesson-focus button { margin-left: 8px; padding: 0; border: 0; background: none; color: var(--jade); font-weight: 650; }
.writing-page .study-hero { position: relative; padding: 20px 24px; }
.writing-page .study-hero h1 { font-size: clamp(22px, 2.6vw, 28px); }
.writing-reading-toggle { position: absolute; top: 18px; right: calc(var(--art-width, 0px) + 20px); }
.writing-note { color: var(--gold); }
.writing-section { margin-top: 20px; }
.writing-section h2 { margin: 0 0 14px; font-size: 19px; }
.writing-section h2 small { color: var(--text-soft); font-size: 13px; font-weight: 500; }
.writing-section h3 { margin: 22px 0 10px; font-size: 16px; font-weight: 650; color: var(--text-strong); }
.hint { margin: 8px 0; color: var(--text-soft); font-size: 13px; }

.topic-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; margin: 0; padding: 0; list-style: none; }
.topic-tile { display: flex; align-items: center; gap: 8px; width: 100%; height: 100%; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--text-strong); text-align: left; cursor: pointer; transition: border-color .15s, background .15s; }
.topic-tile > i { font-size: 18px; color: var(--jade); }
.topic-tile strong { font-size: 14px; }
.topic-tile:hover { border-color: var(--jade); background: var(--surface-2); }
.topic-tile.selected { border-color: var(--jade); background: var(--jade-wash); box-shadow: inset 0 0 0 1px var(--jade); }
.topic-brief { margin: 12px 0 0; padding: 10px 14px; border-radius: 10px; background: var(--surface-2); color: var(--text-body); font-size: 14px; }
.custom-topic { display: grid; gap: 4px; margin-top: 12px; font-size: 13px; font-weight: 600; color: var(--text-body); }

.unit-picker { display: grid; gap: 4px; max-width: 420px; font-size: 13px; font-weight: 600; color: var(--text-body); }
.unit-picker select { height: 42px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--text-strong); font-size: 14px; }
.pattern-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.pattern-chip { padding: 6px 12px; border: 1px solid var(--line-strong); border-radius: 999px; background: var(--surface); color: var(--text-strong); font-size: 15px; cursor: pointer; }
.pattern-chip.selected { border-color: var(--jade); background: var(--jade-fill); color: var(--on-jade); }
.pattern-chip:disabled { cursor: not-allowed; opacity: .5; }

.writing-editor { width: 100%; padding: 12px 14px; border: 1px solid var(--line-strong); border-radius: 12px; font-size: 18px; line-height: 1.8; resize: vertical; }
.writing-editor:focus { outline: 2px solid var(--jade); outline-offset: 1px; }
.editor-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.editor-count { margin-right: auto; color: var(--text-soft); font-size: 12px; font-variant-numeric: tabular-nums; }
.editor-count.short { color: var(--gold); }
.writing-quota { margin: 8px 0 0; color: var(--text-soft); font-size: 13px; text-align: right; }
.mic-live { display: flex; align-items: center; gap: 8px; margin: 8px 0 0; padding: 6px 10px; border-radius: 8px; background: var(--crimson-wash); color: var(--crimson); font-size: 15px; }
.mic-dot { width: 10px; height: 10px; flex: none; border-radius: 50%; background: var(--crimson-fill); animation: blink 1.2s infinite ease-in-out; }
@keyframes blink { 0%, 80%, 100% { opacity: .3; } 40% { opacity: 1; } }
.mic-error { margin: 6px 0 0; color: var(--crimson); font-size: 13px; }
.mic-button.listening { border-color: var(--crimson); background: var(--crimson-wash); color: var(--crimson); }
.ime-help { margin-top: 14px; color: var(--text-body); font-size: 13px; }
.ime-help summary { color: var(--jade); cursor: pointer; }
.ime-help ul { margin: 8px 0 0; padding-left: 20px; }
.ime-help li { margin: 4px 0; }
.ime-help kbd { color: var(--text-strong); padding: 1px 5px; border: 1px solid var(--line-strong); border-radius: 4px; background: var(--surface-2); color: var(--text-strong); font-size: 12px; }

.history-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.history-list li { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 10px; }
.history-list li > div { flex: 1; min-width: 0; }
.history-list p { margin: 2px 0; overflow: hidden; color: var(--text-body); font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
.history-list small { color: var(--text-soft); }
.history-unit { color: var(--text-soft); font-size: .9em; }
.history-score { min-width: 44px; padding: 4px 8px; border-radius: 8px; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; }

.result-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.result-head h2 { margin: 0; }
.result-meta { margin: 4px 0 0; color: var(--text-soft); font-size: 13px; }
.score-box { display: grid; grid-template-columns: auto auto; align-items: baseline; column-gap: 2px; min-width: 110px; padding: 10px 16px; border-radius: 14px; text-align: center; }
.score-box strong { font-size: 40px; line-height: 1; font-variant-numeric: tabular-nums; }
.score-box span { font-size: 14px; }
.score-box small { grid-column: 1 / -1; font-size: 13px; font-weight: 600; }
.great { background: var(--moss-wash); color: var(--moss); }
.good { background: var(--jade-wash); color: var(--jade); }
.fair { background: var(--gold-wash); color: var(--gold); }
.weak { background: var(--crimson-wash); color: var(--crimson); }

.criteria { display: grid; gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
.criteria li { display: grid; grid-template-columns: 100px 1fr 48px; align-items: center; gap: 10px; font-size: 14px; }
.criteria-label { color: var(--text-body); font-weight: 600; }
.criteria-bar { height: 10px; overflow: hidden; border-radius: 999px; background: var(--surface-3); }
.criteria-bar span { display: block; height: 100%; border-radius: inherit; background: var(--jade-fill); }
.criteria-value { color: var(--text-soft); text-align: right; font-variant-numeric: tabular-nums; }

.sentence-list { display: grid; gap: 10px; margin: 0; padding-left: 22px; }
.sentence-list li { padding: 8px 12px; border-radius: 10px; }
.sentence-list li.ok { background: var(--moss-wash); }
.sentence-list li.fix { background: var(--gold-wash); }
.sentence-list p { margin: 2px 0; }
.sentence-line { font-size: 17px; color: var(--text-strong); }
.sentence-line .bi-check-circle-fill { color: var(--moss); }
.sentence-line.corrected { color: var(--moss); font-weight: 600; }
.sentence-diff { font-size: 17px; color: var(--text-strong); }
.sentence-diff del { color: var(--crimson); text-decoration: line-through; text-decoration-thickness: 2px; }
.sentence-diff ins { border-radius: 3px; background: var(--moss-wash); color: var(--moss); text-decoration: none; }
.sentence-note { color: var(--gold); font-size: 14px; }

.pattern-use { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; font-size: 14px; }
.pattern-use li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; color: var(--gold); }
.pattern-use li.used { color: var(--moss); }
.pattern-name { font-size: 16px; font-weight: 600; color: var(--text-strong); }
.review-overall { margin: 0; color: var(--text-body); line-height: 1.6; }
.review-points { margin: 8px 0 0; padding-left: 20px; color: var(--text-body); }

.text-block { margin-top: 18px; padding: 12px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
.text-block.model { background: var(--surface-2); }
.text-block-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.text-block-head h3 { margin: 0 auto 0 0; }
.text-body { margin: 8px 0 0; font-size: 18px; line-height: 1.8; color: var(--text-strong); white-space: pre-wrap; }
.text-translation { margin: 6px 0 0; color: var(--text-soft); font-size: 14px; }
.line-tool { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--jade); font-size: 13px; cursor: pointer; }
.line-tool:hover { border-color: var(--jade); background: var(--surface-2); }
.line-tool.active { border-color: var(--jade); background: var(--jade-wash); }
.voice-credit { margin: 8px 0 0; color: var(--text-soft); font-size: 12px; }
.voice-credit a { color: inherit; }

.review-words { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.review-words label { display: flex; flex-wrap: wrap; align-items: baseline; gap: 10px; padding: 6px 10px; border-radius: 8px; cursor: pointer; }
.review-words label:hover { background: var(--surface-2); }
.review-words .word { font-size: 18px; color: var(--text-strong); }
.review-words .reading { color: var(--jade); }
.review-words .meaning { color: var(--text-body); }
.review-words .saved { color: var(--moss); }
.review-saved { margin: 8px 0 0; color: var(--moss); font-size: 14px; }
.result-actions { margin-top: 22px; }

@media (max-width: 640px) {
  .writing-reading-toggle { position: static; }
  .criteria li { grid-template-columns: 80px 1fr 40px; }
}
</style>
