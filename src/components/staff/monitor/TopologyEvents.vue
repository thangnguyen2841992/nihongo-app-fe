<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import EventTable from './EventTable.vue'
import {
  getAllEvents,
  getVpsEvents,
  severityLabels,
  type EventSeverity,
  type MonitorEvent,
} from '@/monitor/monitorEventService'
import type { MonitorVps } from '@/monitor/monitorVpsService'
import { connectAllVpsEvents, connectVpsEvents } from '@/monitor/vpsEventRealtime'
import type { PerformanceLiveStatus } from '@/monitor/vpsPerformanceRealtime'

// Bảng event dưới bản đồ Topology: mặc định là event của tất cả target,
// khi đang chọn một target thì chỉ hiện event của target đó.
const props = defineProps<{
  targets: MonitorVps[]
  selected?: MonitorVps
  refreshToken?: string
}>()
const emit = defineEmits<{ showAll: []; liveEvents: [events: MonitorEvent[]] }>()

const events = ref<MonitorEvent[]>([])
const nextCursor = ref<number | null>(null)
const severity = ref<EventSeverity | ''>('')
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
const liveStatus = ref<PerformanceLiveStatus>('connecting')
// Event realtime mới nhận, dùng để nhấn mạnh dòng vừa phát sinh trong vài giây.
const freshIds = ref(new Set<number>())
let request: AbortController | undefined
let stopSocket: (() => void) | undefined
let socketGeneration = 0
let disposed = false
const freshTimers = new Set<ReturnType<typeof setTimeout>>()

const targetNames = computed(
  () => new Map(props.targets.map((target) => [target.vpsId, target.hostname])),
)
const scopeId = computed(() => props.selected?.vpsId ?? null)

function fetchPage(beforeId: number | undefined, signal: AbortSignal) {
  const query = { severity: severity.value || undefined, beforeId }
  return scopeId.value === null
    ? getAllEvents(query, signal)
    : getVpsEvents(scopeId.value, query, signal)
}
async function load() {
  request?.abort()
  const controller = new AbortController()
  request = controller
  loading.value = true
  loadingMore.value = false
  error.value = ''
  try {
    const page = await fetchPage(undefined, controller.signal)
    if (controller.signal.aborted) return
    events.value = Array.isArray(page?.events) ? page.events : []
    nextCursor.value = page?.nextCursor ?? null
  } catch {
    if (controller.signal.aborted) return
    error.value = 'Không tải được danh sách event.'
  } finally {
    if (request === controller) loading.value = false
  }
}
async function loadMore() {
  if (nextCursor.value === null || loadingMore.value || loading.value) return
  const controller = new AbortController()
  request = controller
  loadingMore.value = true
  try {
    const page = await fetchPage(nextCursor.value, controller.signal)
    if (controller.signal.aborted) return
    const seen = new Set(events.value.map((event) => event.eventId))
    const more = Array.isArray(page?.events) ? page.events : []
    events.value = [...events.value, ...more.filter((event) => !seen.has(event.eventId))]
    nextCursor.value = page?.nextCursor ?? null
  } catch {
    if (!controller.signal.aborted) error.value = 'Không tải thêm được event.'
  } finally {
    if (request === controller) loadingMore.value = false
  }
}
const newestFirst = (a: MonitorEvent, b: MonitorEvent) =>
  b.timestamp - a.timestamp || b.eventId - a.eventId
function receive(rows: MonitorEvent[]) {
  const wanted = rows.filter(
    (row) =>
      (scopeId.value === null || row.vpsId === scopeId.value) &&
      (!severity.value || row.severity === severity.value),
  )
  if (!wanted.length) return
  const byId = new Map(events.value.map((row) => [row.eventId, row]))
  for (const row of wanted) byId.set(row.eventId, row)
  events.value = [...byId.values()].sort(newestFirst)
  const ids = new Set(freshIds.value)
  for (const row of wanted) ids.add(row.eventId)
  freshIds.value = ids
  const timer = setTimeout(() => {
    freshTimers.delete(timer)
    const next = new Set(freshIds.value)
    for (const row of wanted) next.delete(row.eventId)
    freshIds.value = next
  }, 4000)
  freshTimers.add(timer)
  emit('liveEvents', wanted)
}
function connect() {
  stopSocket?.()
  const generation = ++socketGeneration
  liveStatus.value = 'connecting'
  const onEvents = (rows?: MonitorEvent[]) => {
    if (disposed || generation !== socketGeneration) return
    // Không có rows nghĩa là vừa (kết nối lại): đồng bộ lại từ DB để không sót event.
    if (!rows) void load()
    else receive(rows)
  }
  const onStatus = (status: PerformanceLiveStatus) => {
    if (!disposed && generation === socketGeneration) liveStatus.value = status
  }
  stopSocket =
    scopeId.value === null
      ? connectAllVpsEvents(onEvents, onStatus)
      : connectVpsEvents(scopeId.value, onEvents, onStatus)
}
watch(
  scopeId,
  () => {
    connect()
    void load()
  },
  { immediate: true },
)
watch(severity, () => void load())
// Dự phòng khi mất kết nối realtime: làm mới cùng nhịp với bản đồ.
watch(
  () => props.refreshToken,
  (value, previous) => {
    if (liveStatus.value === 'live') return
    if (value && previous && !loadingMore.value && events.value.length <= 50) void load()
  },
)
onBeforeUnmount(() => {
  disposed = true
  request?.abort()
  stopSocket?.()
  for (const timer of freshTimers) clearTimeout(timer)
})
</script>

<template>
  <section class="topology-events" aria-labelledby="topology-events-title">
    <header>
      <div>
        <h2 id="topology-events-title">
          <i class="bi bi-bell" aria-hidden="true"></i>
          <template v-if="selected">Event của {{ selected.hostname }}</template>
          <template v-else>Event của tất cả target</template>
        </h2>
        <p>
          {{
            selected
              ? 'Đang lọc theo target được chọn trên bản đồ.'
              : 'Chọn một target trên bản đồ hoặc cây Type để xem riêng event của target đó.'
          }}
        </p>
      </div>
      <div class="actions">
        <span class="live-status" :class="liveStatus" role="status">
          <i aria-hidden="true"></i>
          {{
            liveStatus === 'live'
              ? 'Realtime'
              : liveStatus === 'connecting'
                ? 'Đang kết nối…'
                : 'Mất kết nối realtime'
          }}
        </span>
        <label
          >Mức độ<select v-model="severity" aria-label="Lọc event theo mức độ">
            <option value="">Tất cả</option>
            <option v-for="(label, key) in severityLabels" :key="key" :value="key">
              {{ label }}
            </option>
          </select></label
        >
        <button v-if="selected" type="button" class="show-all" @click="emit('showAll')">
          Xem tất cả target
        </button>
        <button type="button" :disabled="loading" @click="load">
          {{ loading ? 'Đang tải…' : 'Làm mới event' }}
        </button>
      </div>
    </header>
    <p v-if="error" role="alert" class="events-error">
      {{ error }} <button type="button" @click="load">Thử lại</button>
    </p>
    <p v-if="loading && !events.length" class="events-empty" role="status">Đang tải event…</p>
    <p v-else-if="!events.length && !error" class="events-empty">
      {{ selected ? 'Target này chưa có event nào.' : 'Chưa có event nào.' }}
    </p>
    <template v-else-if="events.length">
      <EventTable
        :events="events"
        :target-names="selected ? undefined : targetNames"
        :highlight-ids="freshIds"
      />
      <div v-if="nextCursor !== null" class="more">
        <button type="button" :disabled="loadingMore" @click="loadMore">
          {{ loadingMore ? 'Đang tải…' : 'Tải thêm event' }}
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.topology-events {
  margin-top: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 15px;
  padding: 16px 18px;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
h2 {
  display: flex;
  gap: 8px;
  align-items: center;
  margin: 0;
  font-size: 15px;
  color: var(--text-strong);
}
header p {
  margin: 4px 0 0;
  font-size: 11px;
  color: var(--text-soft);
}
.actions {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  flex-wrap: wrap;
}
.actions label {
  display: grid;
  gap: 4px;
  font-size: 10px;
  font-weight: 650;
  color: var(--text-soft);
}
select {
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text-strong);
  font: inherit;
  font-size: 11px;
}
button {
  border: 1px solid var(--line-strong);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text-body);
  padding: 8px 12px;
  font-size: 11px;
}
button.show-all {
  background: var(--jade-wash);
  color: var(--jade);
  border-color: var(--jade-line);
}
button:disabled {
  opacity: 0.55;
}
.events-empty {
  font-size: 12px;
  color: var(--text-soft);
  padding: 18px 4px;
  margin: 0;
}
.events-error {
  font-size: 12px;
  color: var(--crimson);
}
.live-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: center;
  font-size: 10px;
  font-weight: 700;
  color: var(--text-soft);
}
.live-status i {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}
.live-status.live {
  color: var(--moss);
}
.live-status.live i {
  animation: live-pulse 1.6s ease-in-out infinite;
}
.live-status.offline {
  color: var(--crimson);
}
@keyframes live-pulse {
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .live-status.live i {
    animation: none;
  }
}
.more {
  display: flex;
  justify-content: center;
  padding-top: 12px;
}
</style>
