<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { boardLayout, getJourney, refreshToday, routePath, type Journey, type JourneyCity } from '@/api/game'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'

/**
 * "Hành trình qua Nhật Bản": the course's lessons as a trip from Tokyo to Okinawa. Finishing lessons moves the
 * traveller forward; each city unlocks AI role-play scenes that take place there.
 */
const route = useRoute()
const courseId = computed(() => String(route.params.courseId))
const journey = ref<Journey | null>(null)
const loading = ref(true)
const error = ref('')
const selectedId = ref<string | null>(null)

/** Cities with stops, placed on a winding board (their real geography would crowd Kansai into one spot). */
const board = computed(() => {
  const list = (journey.value?.cities ?? []).filter((c) => c.stops > 0)
  const layout = boardLayout(list.length)
  return { height: layout.height, cities: list.map((c, i) => ({ ...c, x: layout.positions[i]!.x, y: layout.positions[i]!.y })) }
})
const cities = computed(() => board.value.cities)
const path = computed(() => routePath(cities.value))
const reachedPath = computed(() => routePath(cities.value.filter((c) => c.reached)))
const here = computed(() => {
  const j = journey.value
  if (!j || !j.stops.length) return null
  const index = j.currentStop ?? j.stops.length - 1
  return cities.value.find((c) => c.id === j.stops[index]?.cityId) ?? null
})
const selected = computed<JourneyCity | null>(() =>
  cities.value.find((c) => c.id === selectedId.value) ?? here.value ?? cities.value[0] ?? null)
const selectedStops = computed(() => (journey.value?.stops ?? []).filter((s) => s.cityId === selected.value?.id))

async function load() {
  loading.value = true
  error.value = ''
  try {
    journey.value = await getJourney(courseId.value)
    selectedId.value = null
    // Newly finished stops give XP and maybe badges: refresh the navbar.
    if (journey.value.xpEarned > 0 || journey.value.newBadges.length) void refreshToday(0).catch(() => {})
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được hành trình. Hãy thử lại.')
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(courseId, load)

function lessonLink(stop: { lessonId: number; bookId: number | null }) {
  return stop.bookId
    ? { name: 'CourseBookDetail', params: { bookId: stop.bookId }, query: { courseId: courseId.value, lessonId: String(stop.lessonId) } }
    : { name: 'CourseBooks', params: { courseId: courseId.value } }
}
function sceneLink(id: string) {
  return { name: 'course-ai-conversation', params: { courseId: courseId.value }, query: { scenario: id } }
}
</script>

<template>
  <main class="study-page journey-page">
    <header class="study-hero journey-hero character-art art-han-lap">
      <p class="study-eyebrow">{{ journey?.courseName ?? 'Khóa học' }} · Hành trình</p>
      <h1>Hành trình qua Nhật Bản</h1>
      <p>Mỗi bài học là một chặng đường từ Tokyo đến Okinawa. Học xong bài để đi tiếp (+20 XP mỗi chặng), đến thành phố mới để mở khóa tình huống hội thoại AI diễn ra ở đó.</p>
      <div v-if="journey" class="journey-progress">
        <span class="study-progress"><span :style="{ width: `${journey.percent}%` }"></span></span>
        <strong>{{ journey.doneStops }}/{{ journey.totalStops }} chặng · {{ journey.percent }}%</strong>
      </div>
      <p v-if="journey && journey.xpEarned" class="study-badge success journey-xp">+{{ journey.xpEarned }} XP cho chặng mới hoàn thành!</p>
    </header>

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang vẽ bản đồ…</section>
    <p v-else-if="error" class="study-error" role="alert">{{ error }} <button type="button" @click="load">Thử lại</button></p>

    <div v-else-if="journey" class="journey-layout">
      <section class="map-panel" aria-label="Bản đồ hành trình">
        <svg :viewBox="`0 0 100 ${board.height}`" class="map" role="img" :aria-label="`Đã đi ${journey.doneStops} trên ${journey.totalStops} chặng`">
          <defs>
            <linearGradient id="sea" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#1c4448" />
              <stop offset="1" stop-color="#0c2529" />
            </linearGradient>
            <pattern id="waves" width="8" height="4" patternUnits="userSpaceOnUse">
              <path d="M0 2 Q2 0 4 2 T8 2" fill="none" stroke="#a8d6ca" stroke-opacity=".22" stroke-width=".3" />
            </pattern>
          </defs>
          <rect width="100" :height="board.height" fill="url(#sea)" />
          <rect width="100" :height="board.height" fill="url(#waves)" />
          <!-- Stylised islands under the route -->
          <path :d="path" fill="none" stroke="#22524f" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" />
          <path :d="path" fill="none" stroke="#2f6a5c" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" />
          <!-- Route: dashed ahead, solid where travelled -->
          <path :d="path" fill="none" stroke="#a9d8c8" stroke-width=".6" stroke-dasharray="1.2 1.2" />
          <path :d="reachedPath" fill="none" stroke="#e0bc6e" stroke-width="1.1" stroke-linecap="round" />
          <g v-for="city in cities" :key="city.id" class="city" :class="{ reached: city.reached, selected: selected?.id === city.id }"
             role="button" tabindex="0" :aria-label="`${city.name}: ${city.done}/${city.stops} bài`"
             @click="selectedId = city.id" @keydown.enter="selectedId = city.id" @keydown.space.prevent="selectedId = city.id">
            <circle :cx="city.x" :cy="city.y" r="3.2" class="city-dot" />
            <text :x="city.x" :y="city.y + 0.9" class="city-count">{{ city.done }}/{{ city.stops }}</text>
            <text :x="city.x" :y="city.y + 7.2" class="city-name">{{ city.name }}</text>
            <text :x="city.x" :y="city.y - 4.6" class="city-jp-label">{{ city.japanese }}</text>
          </g>
          <g v-if="here" class="traveller" :transform="`translate(${here.x + 6} ${here.y})`">
            <circle r="2.6" fill="#0f1e23" stroke="#e0bc6e" stroke-width=".5" />
            <text y="1" class="traveller-icon">🎒</text>
          </g>
        </svg>
      </section>

      <aside v-if="selected" class="study-panel city-panel" aria-live="polite">
        <p class="city-jp" lang="ja">{{ selected.japanese }}</p>
        <h2><i class="bi" :class="selected.icon" aria-hidden="true"></i> {{ selected.name }}</h2>
        <p>{{ selected.fact }}</p>
        <p v-if="!selected.reached" class="study-badge warning"><i class="bi bi-lock" aria-hidden="true"></i> Học tới chặng {{ selected.firstStop + 1 }} để đến đây</p>

        <template v-if="selected.scenarios.length">
          <h3>Tình huống hội thoại ở đây</h3>
          <ul class="scene-links">
            <li v-for="scene in selected.scenarios" :key="scene.id">
              <RouterLink v-if="selected.reached" class="study-button secondary" :to="sceneLink(scene.id)">
                <i class="bi" :class="scene.icon" aria-hidden="true"></i> {{ scene.title }}<span v-if="scene.quest" class="quest-tag">bí ẩn</span>
              </RouterLink>
              <span v-else class="study-button secondary locked" aria-disabled="true"><i class="bi bi-lock" aria-hidden="true"></i> {{ scene.title }}</span>
            </li>
          </ul>
        </template>

        <h3>Các chặng ({{ selected.done }}/{{ selected.stops }})</h3>
        <ol class="stop-list">
          <li v-for="stop in selectedStops" :key="stop.lessonId" :class="{ done: stop.done, current: stop.current }">
            <i class="bi" :class="stop.done ? 'bi-check-circle-fill' : stop.current ? 'bi-geo-alt-fill' : 'bi-circle'" aria-hidden="true"></i>
            <RouterLink :to="lessonLink(stop)">{{ stop.index + 1 }}. {{ stop.name }}</RouterLink>
            <span v-if="stop.current" class="study-badge highlight">Bạn đang ở đây</span>
          </li>
        </ol>
      </aside>
    </div>
    <p v-if="journey && !journey.totalStops" class="study-empty">Khóa học chưa có bài học nào để tạo hành trình.</p>
  </main>
</template>

<style scoped>
.journey-progress { display: flex; align-items: center; gap: 14px; margin-top: 16px; max-width: 520px; }
.journey-progress .study-progress { flex: 1; }
.journey-progress .study-progress span { background: var(--gold-fill); }
.journey-progress strong { color: var(--gold); white-space: nowrap; }
.journey-xp { margin-top: 12px !important; }
.journey-layout { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(280px, 1fr); gap: 16px; margin-top: 18px; align-items: start; }
.map-panel { border-radius: 16px; overflow: hidden; border: 1px solid var(--azure-line); box-shadow: 0 6px 20px rgb(0 0 0 / 36%); }
.map { display: block; width: 100%; height: auto; }
.city-jp-label { font-size: 2.6px; text-anchor: middle; fill: var(--crimson); font-weight: 700; pointer-events: none; }
.city { cursor: pointer; outline: none; }
.city-dot { fill: var(--text-strong); stroke: var(--text-soft); stroke-width: .6; transition: r .15s; }
.city.reached .city-dot { stroke: var(--gold); fill: var(--text-strong); }
.city.selected .city-dot, .city:focus-visible .city-dot { r: 4; stroke-width: .9; stroke: var(--crimson); }
.city-count { font-size: 2px; text-anchor: middle; fill: var(--text-body); font-weight: 700; pointer-events: none; }
.city-name { font-size: 2.6px; text-anchor: middle; fill: var(--text-body); font-weight: 700; paint-order: stroke; stroke: var(--text-strong); stroke-width: .6px; pointer-events: none; }
.traveller-icon { font-size: 3.2px; text-anchor: middle; dominant-baseline: middle; }
.traveller { animation: bob 1.6s ease-in-out infinite; }
@keyframes bob { 50% { translate: 0 -1px; } }
.city-panel h2 { display: flex; align-items: center; gap: 8px; }
.city-panel h3 { margin: 18px 0 8px; font-size: 15px; color: var(--text-strong); }
.city-jp { margin: 0 !important; font-size: 28px; font-weight: 700; color: var(--crimson) !important; line-height: 1.2 !important; }
.scene-links { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.scene-links .study-button { width: 100%; justify-content: flex-start; }
.scene-links .locked { opacity: .55; cursor: not-allowed; }
.quest-tag { margin-left: auto; padding: 1px 8px; border-radius: 999px; background: var(--violet-wash); color: var(--violet); font-size: 12px; }
.stop-list { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; max-height: 320px; overflow: auto; }
.stop-list li { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; }
.stop-list li.done i { color: var(--moss); }
.stop-list li.current { background: var(--gold-wash); }
.stop-list li.current i { color: var(--gold); }
.stop-list a { color: var(--text-body); text-decoration: none; }
.stop-list a:hover { text-decoration: underline; }
@media (max-width: 860px) { .journey-layout { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .traveller { animation: none; } }
</style>
