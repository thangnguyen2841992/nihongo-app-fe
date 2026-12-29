<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { clockIn, difference, findPlaces, localZone } from '@/services/worldTime'

/** Date and time of this device in the header; clicking it shows the time in other countries. */
const home = localZone()
const now = ref(Date.now())
const open = ref(false)
const query = ref('')
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
let timer: ReturnType<typeof setInterval> | undefined

const here = computed(() => clockIn(now.value, home))
const places = computed(() => (open.value
  ? findPlaces(query.value).map(place => ({ ...place, ...clockIn(now.value, place.zone), difference: difference(now.value, place.zone, home) }))
  : []))

function toggle() {
  open.value = !open.value
  query.value = ''
}
function escape() {
  if (!open.value) return
  open.value = false
  trigger.value?.focus()
}
const closeOutside = (event: PointerEvent) => { if (!root.value?.contains(event.target as Node)) open.value = false }
onMounted(() => {
  timer = setInterval(() => { now.value = Date.now() }, 1000)
  document.addEventListener('pointerdown', closeOutside)
})
onUnmounted(() => {
  clearInterval(timer)
  document.removeEventListener('pointerdown', closeOutside)
})
</script>

<template>
  <div ref="root" class="header-clock" @keydown.esc="escape">
    <button ref="trigger" type="button" class="clock-trigger" aria-controls="world-clock" :aria-expanded="open" title="Xem giờ các nước"
      :aria-label="`${here.time}, ${here.weekday} ${here.date}. Xem giờ các nước`" @click="toggle">
      <strong>{{ here.time }}</strong>
      <span>{{ here.shortWeekday }}, {{ here.day }}<span class="clock-year">{{ here.date.slice(5) }}</span></span>
    </button>
    <section v-if="open" id="world-clock" class="clock-panel" aria-label="Giờ các nước">
      <header>
        <p class="clock-now">{{ here.time }}<small>:{{ here.seconds }}</small></p>
        <p>{{ here.weekday }}, {{ here.date }} · giờ trên máy bạn</p>
      </header>
      <input v-model="query" type="search" placeholder="Tìm nước hoặc thành phố" aria-label="Tìm nước hoặc thành phố" maxlength="50">
      <ul v-if="places.length">
        <li v-for="place in places" :key="place.zone">
          <div><strong>{{ place.country }}</strong><span>{{ place.city }} · {{ place.difference }}</span></div>
          <div class="place-time"><strong>{{ place.time }}</strong><span>{{ place.shortWeekday }}, {{ place.day }}</span></div>
        </li>
      </ul>
      <p v-else class="clock-empty">Không có nước này trong danh sách.</p>
    </section>
  </div>
</template>

<style scoped>
.header-clock { position: relative; flex-shrink: 0; }
.clock-trigger { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 42px; padding: 0 8px; border: 1px solid transparent; border-radius: 10px; background: transparent; color: var(--text-strong); line-height: 1.2; white-space: nowrap; font-variant-numeric: tabular-nums; }
.clock-trigger:hover, .clock-trigger[aria-expanded="true"] { border-color: var(--line-strong); background: var(--surface-2); }
.clock-trigger:focus-visible, .clock-panel input:focus-visible { outline: 2px solid var(--jade); outline-offset: 1px; }
.clock-trigger strong { font-size: 16px; }
.clock-trigger > span { color: var(--text-soft); font-size: 12px; }
.clock-panel { position: absolute; top: calc(100% + 12px); right: 0; z-index: 1010; display: flex; flex-direction: column; width: 340px; max-height: min(560px, calc(100dvh - 84px)); padding: 16px; border: 1px solid var(--line); border-radius: 16px; background: var(--surface); box-shadow: 0 18px 48px rgb(0 0 0 / 51%); color: var(--text-body); text-align: left; font-variant-numeric: tabular-nums; }
.clock-panel p { margin: 0; font-size: 14px; }
.clock-panel .clock-now { color: var(--text-strong); font-size: 32px; font-weight: 700; line-height: 1.2; }
.clock-now small { color: var(--text-soft); font-size: 18px; }
.clock-panel input { flex: none; width: 100%; height: 40px; margin: 12px 0 6px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface-2); color: var(--text-strong); font-size: 14px; }
.clock-panel ul { min-height: 0; margin: 0 -8px 0 0; padding: 0 8px 0 0; overflow-y: auto; overscroll-behavior: contain; list-style: none; }
.clock-panel li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); }
.clock-panel li:last-child { border-bottom: 0; }
.clock-panel li div { display: flex; flex-direction: column; min-width: 0; line-height: 1.35; }
.clock-panel li strong { color: var(--text-strong); font-size: 15px; }
.clock-panel li span { color: var(--text-soft); font-size: 12.5px; }
.clock-panel .place-time { flex-shrink: 0; align-items: flex-end; }
.clock-panel .place-time strong { font-size: 18px; }
.clock-panel .clock-empty { padding: 14px 0 6px; color: var(--text-soft); }
@media (max-width: 1500px) { .clock-year { display: none; } }
/* Phones: the header spans the screen, so the panel does too. */
@media (max-width: 768px) {
  .header-clock { position: static; }
  .clock-trigger { padding: 0 4px; }
  .clock-trigger strong { font-size: 14px; }
  .clock-trigger > span { font-size: 11px; }
  .clock-panel { top: 70px; right: 12px; left: 12px; width: auto; }
}
</style>
