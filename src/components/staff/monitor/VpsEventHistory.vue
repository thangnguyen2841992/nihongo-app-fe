<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import {
  getMonitorEvents,
  operatorLabels,
  severityLabels,
  type MonitorEvent,
} from '@/monitor/monitorEventService'

const props = defineProps<{
  vpsId: number
  metricCode: string
  unit: string
  events: MonitorEvent[]
}>()
const items = ref<MonitorEvent[]>([])
const loading = ref(false)
const more = ref(false)
const error = ref('')
const request = new AbortController()
let disposed = false
let historyRevision = 0
function merge(events: MonitorEvent[]) {
  items.value = [...new Map([...items.value, ...events].map((e) => [e.eventId, e])).values()].sort(
    (a, b) => b.eventId - a.eventId,
  )
}
watch(
  () => props.events,
  (events) => {
    // If more than one page arrived while disconnected, reload from the new cursor.
    // Merging the old page would otherwise skip the events between the two pages.
    if (
      events.length >= 50 &&
      items.value.length &&
      events[events.length - 1]!.eventId > items.value[0]!.eventId
    ) {
      items.value = []
      historyRevision++
      error.value = ''
    }
    if (!items.value.length) more.value = events.length >= 50
    merge(events)
  },
  { immediate: true },
)
async function older() {
  if (loading.value || !items.value.length) return
  loading.value = true
  error.value = ''
  const revision = historyRevision
  try {
    const events = await getMonitorEvents(
      props.vpsId,
      props.metricCode,
      items.value[items.value.length - 1]!.eventId,
      request.signal,
    )
    if (disposed || revision !== historyRevision) return
    merge(events)
    more.value = events.length === 50
  } catch {
    if (!disposed && revision === historyRevision)
      error.value = 'Không tải được event cũ. Vui lòng thử lại.'
  } finally {
    if (!disposed) loading.value = false
  }
}
onBeforeUnmount(() => {
  disposed = true
  request.abort()
})
const value = (n: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(n)
</script>

<template>
  <section class="events" aria-labelledby="vps-events-title">
    <div class="heading">
      <div>
        <h2 id="vps-events-title">Event của metric</h2>
        <p>Lưu trong DB và cập nhật trực tiếp. Các object được đánh giá độc lập.</p>
      </div>
      <span>{{ items.length }} event</span>
    </div>
    <p v-if="!items.length" class="empty">
      Chưa phát sinh event. Mở “Cấu hình event” để đặt điều kiện.
    </p>
    <div v-else class="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Thời gian</th>
            <th>Event / object</th>
            <th>Mức độ</th>
            <th>Trạng thái</th>
            <th>Giá trị ghi nhận</th>
            <th>Điều kiện</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="event in items" :key="event.eventId">
            <td>{{ new Date(event.timestamp * 1000).toLocaleString('vi-VN') }}</td>
            <td>
              <strong>{{ event.ruleName }}</strong
              ><small
                >{{ event.objectName }} · #{{ event.eventId
                }}<template v-if="event.openedEventId">
                  · Hồi phục event #{{ event.openedEventId }}</template
                ></small
              >
            </td>
            <td>
              <span class="badge" :class="event.severity.toLowerCase()">{{
                severityLabels[event.severity]
              }}</span>
            </td>
            <td>
              <span class="badge" :class="{ recovered: event.kind === 'RECOVERY' }">{{
                event.kind === 'RECOVERY' ? 'Hồi phục' : 'Phát sinh'
              }}</span>
            </td>
            <td>{{ value(event.value) }} {{ unit }}</td>
            <td>{{ operatorLabels[event.operator] }} {{ value(event.threshold) }} {{ unit }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <button v-if="more" type="button" :disabled="loading" @click="older">
      {{ loading ? 'Đang tải...' : 'Xem event cũ hơn' }}
    </button>
  </section>
</template>

<style scoped>
.events {
  margin-top: 22px;
  padding: 24px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 17px;
  color: var(--text-body);
}
.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
h2 {
  font-size: 17px;
  margin: 0 0 6px;
}
p,
small,
.heading > span {
  font-size: 12px;
  color: var(--text-soft);
  line-height: 1.6;
}
.table-scroll {
  overflow: auto;
  max-height: 420px;
  margin-top: 18px;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}
th {
  text-align: left;
  color: var(--text-soft);
  font-weight: 600;
  background: var(--surface-2);
  position: sticky;
  top: 0;
}
th,
td {
  padding: 13px 12px;
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}
strong {
  display: block;
  max-width: 260px;
  white-space: normal;
  overflow-wrap: anywhere;
}
small {
  display: block;
  margin-top: 5px;
}
.badge {
  border-radius: 6px;
  padding: 5px 8px;
  background: var(--jade-wash);
  color: var(--jade);
}
.minor {
  background: var(--jade-wash);
  color: var(--jade);
}
.warning {
  background: var(--gold-wash);
  color: var(--gold);
}
.critical {
  background: var(--crimson-wash);
  color: var(--crimson);
}
.fatal {
  background: var(--jade-wash);
  color: var(--rose);
  border: 1px solid var(--rose-line);
  font-weight: 700;
}
.recovered {
  background: var(--moss-wash);
  color: var(--moss);
}
.empty {
  padding: 22px;
  text-align: center;
  background: var(--surface-2);
  border-radius: 10px;
}
button {
  margin-top: 15px;
  padding: 9px 13px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--text-soft);
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
}
button:focus-visible {
  outline: 3px solid var(--line-strong);
  outline-offset: 2px;
}
.error {
  color: var(--crimson);
}
@media (max-width: 650px) {
  .events {
    padding: 18px;
  }
}
</style>
