<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import './studyPages.css'
import { MODES } from './wordGame'
import { questionSource, unitsFor, type ArcadeCard, type ArcadeGrammarQuestion } from './arcade/arcadeQuestions'

/**
 * The obstacle runner is a standalone page in public/games/quiz-runner, embedded here inside the course layout.
 * It asks the course's own vocabulary, kanji and grammar (N3, N4…): this page builds the questions and sends them
 * to the game with postMessage once the game says it is ready.
 */
interface Deck { id: string; level: string; cards: ArcadeCard[] }
interface Bank { id: string; level: string; questions: ArcadeGrammarQuestion[] }

/** Time factor per topic: a grammar sentence takes longer to read than one word. */
const TOPIC_TIME = { VOCABULARY: 1.4, KANJI: 1.3, GRAMMAR: 2.4 } as const
const MAX_PER_TOPIC = 400

const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const base = computed(() => `/api/nihongo-user/courses/${courseId.value}`)
const gameUrl = `${import.meta.env.BASE_URL}games/quiz-runner/index.html`

const frame = ref<HTMLIFrameElement>()
const deck = ref<Deck | null>(null)
const bank = ref<Bank | null>(null)
const loading = ref(true)
const loadError = ref('')
const unit = ref<number | null>(null)

const cards = computed(() => deck.value?.cards ?? [])
const grammar = computed(() => bank.value?.questions ?? [])
const level = computed(() => deck.value?.level ?? bank.value?.level ?? '')
const unitWord = computed(() => (level.value === 'N3' ? 'Unit' : 'Bài'))
const units = computed(() => [...new Set(MODES.flatMap((m) => unitsFor(m.value, cards.value, grammar.value)))].sort((a, b) => a - b))

async function load() {
  loading.value = true
  loadError.value = ''
  const [deckResult, bankResult] = await Promise.allSettled([
    gatewayUrl.get<Deck>(`${base.value}/vocabulary-deck`),
    gatewayUrl.get<Bank>(`${base.value}/grammar-quiz`),
  ])
  deck.value = deckResult.status === 'fulfilled' ? deckResult.value.data : null
  bank.value = bankResult.status === 'fulfilled' ? bankResult.value.data : null
  if (!deck.value && !bank.value) loadError.value = 'Không tải được câu hỏi của khóa học, game đang dùng bộ câu hỏi cơ bản có sẵn.'
  loading.value = false
  sendBank()
}

/** The course's questions in the game's format: { q, options, answer (index), note } per topic. */
function buildTopics() {
  const topics: Record<string, { time: number; questions: { q: string; options: string[]; answer: number; note: string }[] }> = {}
  for (const mode of MODES) {
    const source = questionSource(mode.value, cards.value, grammar.value, unit.value)
    if (!source) continue
    const questions = Array.from({ length: Math.min(source.size, MAX_PER_TOPIC) }, () => {
      const q = source.next()
      return { q: [q.prompt, q.question || q.sentence].join('\n'), options: q.options, answer: q.options.indexOf(q.answer), note: q.note }
    })
    topics[mode.label] = { time: TOPIC_TIME[mode.value], questions }
  }
  return topics
}

function sendBank() {
  const target = frame.value?.contentWindow
  if (!target || loading.value || (!deck.value && !bank.value)) return
  const scope = unit.value === null ? '' : ` · ${unitWord.value} ${unit.value}`
  target.postMessage({
    type: 'quiz-runner:bank',
    key: `${courseId.value}`,
    label: `Câu hỏi khóa ${level.value}${scope}`,
    topics: buildTopics(),
  }, window.location.origin)
}

function onMessage(event: MessageEvent) {
  if (event.origin !== window.location.origin || event.source !== frame.value?.contentWindow) return
  if ((event.data as { type?: string } | null)?.type === 'quiz-runner:ready') sendBank()
}

watch(unit, sendBank)
watch(courseId, () => {
  unit.value = null
  void load()
})
onMounted(() => {
  window.addEventListener('message', onMessage)
  void load()
})
onBeforeUnmount(() => window.removeEventListener('message', onMessage))
</script>

<template>
  <main class="study-page quiz-runner-page">
    <header class="study-hero character-art art-nguyen-dao art-compact">
      <p class="study-eyebrow">{{ level ? `Khóa học ${level} · Game ôn tập` : 'Game ôn tập' }}</p>
      <h1>Vượt chướng ngại vật</h1>
      <p>Nhân vật tự chạy. Khi chướng ngại vật lao tới, câu hỏi từ vựng, Kanji hoặc ngữ pháp của khóa học hiện ra và game không dừng lại: trả lời đúng trước khi đâm vào để nhảy qua. Bấm vào khung game rồi dùng phím 1–4 để trả lời.</p>
    </header>

    <div class="quiz-runner-bar">
      <label v-if="units.length">
        <span>Phạm vi câu hỏi</span>
        <select v-model="unit">
          <option :value="null">Tất cả các bài</option>
          <option v-for="u in units" :key="u" :value="u">{{ unitWord }} {{ u }}</option>
        </select>
      </label>
      <span v-if="loading" class="quiz-runner-status">Đang tải câu hỏi của khóa học…</span>
      <span v-else-if="loadError" class="quiz-runner-status warn" role="status">{{ loadError }}</span>
    </div>

    <section class="study-panel quiz-runner-frame">
      <iframe ref="frame" :src="gameUrl" title="Game vượt chướng ngại vật tiếng Nhật" @load="sendBank" />
    </section>
  </main>
</template>

<style scoped>
.quiz-runner-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin-top: 18px; }
.quiz-runner-bar label { display: inline-flex; align-items: center; gap: 10px; font-weight: 600; }
.quiz-runner-bar select { padding: 6px 10px; border: 1px solid var(--study-border); border-radius: 8px; }
.quiz-runner-status { color: var(--text-soft); font-size: 14px; }
.quiz-runner-status.warn { color: var(--gold); }
.quiz-runner-frame { margin-top: 12px; padding: 0; overflow: hidden; }
.quiz-runner-frame iframe { display: block; width: 100%; height: min(640px, 80vh); min-height: 480px; border: 0; }
</style>
