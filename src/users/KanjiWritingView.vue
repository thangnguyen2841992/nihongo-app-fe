<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gatewayUrl } from '@/api/authApi'
import { refreshToday, rewardKanji } from '@/api/game'
import { apiErrorMessage } from '@/services/apiError'
import { BOX, kanjiOf, loadStrokes, matchStroke, pathPoints, type KanjiStrokes, type Point } from './kanjiWriting'
import './studyPages.css'

/**
 * "Luyện viết kanji": write each kanji of a lesson with the right stroke order and direction. Every stroke is checked
 * against KanjiVG's model stroke; after two misses on a stroke its model is shown as a hint.
 */
interface Card { unit: number; word: string; reading: string; meaning: string }
interface Deck { level: string; cards: Card[] }

const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const deck = ref<Deck | null>(null)
const loading = ref(true)
const error = ref('')
const unit = ref<number | null>(null)
const index = ref(0)
const strokes = ref<KanjiStrokes | null>(null)
const done = ref(0)
const mistakes = ref(0)
const strokeMisses = ref(0)
const message = ref('')
const showGuide = ref(true)
const drawing = ref<Point[]>([])
const flash = ref<'ok' | 'wrong' | ''>('')
const finished = ref(false)
const reward = ref('')
const sessionXp = ref(0)
const animating = ref(-1)
const board = ref<SVGSVGElement>()
let models: Point[][] = []

const units = computed(() => [...new Set((deck.value?.cards ?? []).map((c) => c.unit))].sort((a, b) => a - b))
const cards = computed(() => (deck.value?.cards ?? []).filter((c) => unit.value === null || c.unit === unit.value))
const characters = computed(() => kanjiOf(cards.value.map((c) => c.word)))
const character = computed(() => characters.value[index.value] ?? '')
const examples = computed(() => cards.value.filter((c) => c.word.includes(character.value)).slice(0, 3))
const unitLabel = computed(() => (deck.value?.level === 'N3' ? 'Unit' : 'Bài'))
const drawnPath = computed(() => drawing.value.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '))

async function load() {
  loading.value = true
  error.value = ''
  try {
    deck.value = (await gatewayUrl.get<Deck>(`/api/nihongo-user/courses/${courseId.value}/vocabulary-deck`)).data
    unit.value = units.value[0] ?? null
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được từ vựng của khóa học.')
  } finally {
    loading.value = false
  }
}

async function openCharacter() {
  strokes.value = null
  done.value = 0
  mistakes.value = 0
  strokeMisses.value = 0
  finished.value = false
  reward.value = ''
  message.value = ''
  drawing.value = []
  if (!character.value) return
  const data = await loadStrokes(character.value)
  if (!data) { message.value = 'Chưa có dữ liệu nét cho chữ này, chuyển sang chữ tiếp theo nhé.'; return }
  strokes.value = data
  models = data.s.map((d) => pathPoints(d))
}
watch([character], openCharacter)
watch(unit, () => { index.value = 0 })

function toBox(event: PointerEvent): Point {
  const rect = board.value!.getBoundingClientRect()
  return { x: ((event.clientX - rect.left) / rect.width) * BOX, y: ((event.clientY - rect.top) / rect.height) * BOX }
}
function down(event: PointerEvent) {
  if (!strokes.value || finished.value) return
  board.value?.setPointerCapture(event.pointerId)
  drawing.value = [toBox(event)]
}
function move(event: PointerEvent) {
  if (!drawing.value.length) return
  drawing.value = [...drawing.value, toBox(event)]
}
function up() {
  if (!drawing.value.length || !strokes.value) return
  const verdict = matchStroke(drawing.value, models[done.value]!)
  drawing.value = []
  if (verdict === 'ok') {
    done.value++
    strokeMisses.value = 0
    flash.value = 'ok'
    message.value = ''
    if (done.value === strokes.value.s.length) void complete()
  } else {
    mistakes.value++
    strokeMisses.value++
    flash.value = 'wrong'
    message.value = verdict === 'reversed' ? 'Đúng nét nhưng ngược chiều — viết lại theo chiều mũi tên.'
      : strokeMisses.value >= 2 ? 'Nét gợi ý màu đỏ là nét cần viết tiếp theo.' : `Chưa đúng nét thứ ${done.value + 1}. Thử lại nhé!`
  }
  setTimeout(() => { flash.value = '' }, 350)
}

async function complete() {
  finished.value = true
  try {
    const result = await rewardKanji(character.value, mistakes.value)
    if (result.xp) {
      sessionXp.value += result.xp
      reward.value = `+${result.xp} XP`
      void refreshToday(0).catch(() => {})
    } else reward.value = mistakes.value > 3 ? 'Viết lại ít lỗi hơn để nhận XP' : 'Đã nhận XP chữ này hôm nay'
  } catch {
    reward.value = ''
  }
}

/** Shows the stroke order: each stroke drawn in turn. */
async function animate() {
  if (!strokes.value) return
  for (let i = 0; i < strokes.value.s.length; i++) {
    animating.value = i
    await new Promise((resolve) => setTimeout(resolve, 650))
  }
  animating.value = -1
}
function go(step: number) {
  if (!characters.value.length) return
  index.value = (index.value + step + characters.value.length) % characters.value.length
}
function restart() { void openCharacter() }

/** Start of a model stroke, for the direction arrow of the hint. */
function startOf(i: number) { return models[i]?.[0] }
onMounted(load) // the character watcher opens the first kanji
</script>

<template>
  <main class="study-page kanji-page">
    <header class="study-hero kanji-hero character-art art-nam-cung-uyen art-compact">
      <p class="study-eyebrow">Khóa học {{ deck?.level }} · Luyện viết</p>
      <h1>Viết kanji theo đúng thứ tự nét</h1>
      <p>Dùng chuột hoặc ngón tay viết từng nét vào ô. Mỗi nét được kiểm tra thứ tự, hình dạng và chiều viết. Viết xong một chữ với tối đa 3 lỗi được +2 XP (40 chữ mỗi ngày).</p>
      <p v-if="sessionXp" class="study-badge success">+{{ sessionXp }} XP trong buổi này</p>
    </header>

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải…</section>
    <p v-else-if="error" class="study-error" role="alert">{{ error }}</p>

    <div v-else-if="deck" class="kanji-layout">
      <section class="study-panel board-panel" aria-label="Ô viết">
        <div class="toolbar">
          <label>Phạm vi
            <select v-model="unit">
              <option :value="null">Tất cả</option>
              <option v-for="u in units" :key="u" :value="u">{{ unitLabel }} {{ u }}</option>
            </select>
          </label>
          <label class="toggle"><input v-model="showGuide" type="checkbox" /> Hiện chữ mẫu mờ</label>
          <span class="study-meta">Chữ {{ characters.length ? index + 1 : 0 }}/{{ characters.length }}</span>
        </div>

        <svg ref="board" class="board" :class="flash" :viewBox="`0 0 ${BOX} ${BOX}`" role="img"
             :aria-label="strokes ? `Ô viết chữ ${character}, đã đúng ${done}/${strokes.s.length} nét` : 'Ô viết'"
             @pointerdown.prevent="down" @pointermove.prevent="move" @pointerup="up" @pointercancel="up" @pointerleave="up">
          <line x1="54.5" y1="0" x2="54.5" y2="109" class="grid" /><line x1="0" y1="54.5" x2="109" y2="54.5" class="grid" />
          <template v-if="strokes">
            <path v-for="(d, i) in strokes.s" v-show="showGuide || animating >= 0" :key="`g${i}`" :d="d" class="guide" />
            <path v-for="(d, i) in strokes.s.slice(0, done)" :key="`s${i}`" :d="d" class="stroke" />
            <path v-if="animating >= 0" :key="`a${animating}`" :d="strokes.s[animating]" class="animate" pathLength="1" />
            <template v-if="strokeMisses >= 2 && done < strokes.s.length">
              <path :d="strokes.s[done]" class="hint" />
              <circle v-if="startOf(done)" :cx="startOf(done)!.x" :cy="startOf(done)!.y" r="2.6" class="hint-start" />
            </template>
          </template>
          <path v-if="drawing.length > 1" :d="drawnPath" class="ink" />
        </svg>
        <p class="feedback" role="status">
          <template v-if="finished">Hoàn thành chữ <b lang="ja">{{ character }}</b> với {{ mistakes }} lỗi. <b v-if="reward">{{ reward }}</b></template>
          <template v-else>{{ message || (strokes ? `Viết nét thứ ${done + 1}/${strokes.s.length}` : '') }}</template>
        </p>
        <div class="study-actions">
          <button class="study-button secondary" type="button" @click="go(-1)"><i class="bi bi-arrow-left" aria-hidden="true"></i></button>
          <button class="study-button secondary" type="button" :disabled="!strokes || animating >= 0" @click="animate"><i class="bi bi-play-circle" aria-hidden="true"></i> Xem thứ tự nét</button>
          <button class="study-button secondary" type="button" @click="restart"><i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> Viết lại</button>
          <button class="study-button" type="button" @click="go(1)">Chữ tiếp <i class="bi bi-arrow-right" aria-hidden="true"></i></button>
        </div>
      </section>

      <aside class="study-panel info" aria-live="polite">
        <p class="big" lang="ja">{{ character }}</p>
        <p v-if="strokes" class="study-meta">{{ strokes.s.length }} nét</p>
        <h2>Từ có chữ này</h2>
        <ul class="examples">
          <li v-for="card in examples" :key="card.word"><b lang="ja">{{ card.word }}</b><span v-if="card.reading" lang="ja"> ({{ card.reading }})</span> — {{ card.meaning }}</li>
        </ul>
        <p class="credit">Dữ liệu nét: <a href="https://kanjivg.tagaini.net" target="_blank" rel="noopener noreferrer">KanjiVG</a> (CC BY-SA 3.0).</p>
      </aside>
    </div>
  </main>
</template>

<style scoped>
.kanji-layout { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(240px, 1fr); gap: 16px; margin-top: 18px; align-items: start; }
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; margin-bottom: 12px; }
.toolbar label { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--text-body); }
.toolbar select { padding: 5px 8px; border: 1px solid var(--line-strong); border-radius: 8px; }
.toolbar .study-meta { margin-left: auto; }
.board { display: block; width: min(100%, 420px); aspect-ratio: 1; margin: 0 auto; border: 2px solid var(--violet-line); border-radius: 16px; background: var(--surface-2); touch-action: none; cursor: crosshair; transition: border-color .2s; }
.board.ok { border-color: var(--moss); }
.board.wrong { border-color: var(--crimson); animation: shake .25s; }
@keyframes shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
.grid { stroke: var(--gold); stroke-width: .5; stroke-dasharray: 2 2; }
.guide { fill: none; stroke: var(--text-body); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.stroke { fill: none; stroke: var(--text-strong); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
.ink { fill: none; stroke: var(--violet); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.hint { fill: none; stroke: var(--crimson); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 4 3; }
.hint-start { fill: var(--crimson); }
.animate { fill: none; stroke: var(--rose); stroke-width: 3.4; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw .6s forwards; }
@keyframes draw { to { stroke-dashoffset: 0; } }
.feedback { min-height: 26px; margin: 12px 0 0 !important; text-align: center; color: var(--text-body) !important; }
.study-actions { justify-content: center; }
.info .big { margin: 0 !important; font-size: 96px; line-height: 1.1 !important; color: var(--text-strong) !important; text-align: center; }
.examples { padding-left: 18px; line-height: 1.8; }
.credit { margin-top: 18px !important; font-size: 12px; color: var(--text-soft) !important; }
@media (max-width: 860px) { .kanji-layout { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .board.wrong { animation: none; } .animate { animation-duration: .01s; } }
</style>
