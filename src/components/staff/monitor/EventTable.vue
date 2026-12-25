<script setup lang="ts">
import { operatorLabels, severityLabels, type MonitorEvent } from '@/monitor/monitorEventService'
// targetNames: khi truyền vào, bảng hiện thêm cột Target (dùng cho event của nhiều target).
// highlightIds: event vừa nhận realtime, được tô nhấn trong vài giây.
defineProps<{
  events: MonitorEvent[]
  targetNames?: Map<number, string>
  highlightIds?: Set<number>
}>()
const number = (value: number) =>
  new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)
</script>
<template>
  <div class="event-table-scroll">
    <table>
      <thead>
        <tr>
          <th>Thời gian</th>
          <th v-if="targetNames">Target</th>
          <th>Metric / object</th>
          <th>Event</th>
          <th>Mức độ</th>
          <th>Trạng thái</th>
          <th>Giá trị</th>
          <th>Điều kiện</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="event in events"
          :key="event.eventId"
          :class="{ 'live-new': highlightIds?.has(event.eventId) }"
        >
          <td>{{ new Date(event.timestamp * 1000).toLocaleString('vi-VN') }}</td>
          <td v-if="targetNames" class="event-target">
            {{
              (event.vpsId != null && targetNames.get(event.vpsId)) ||
              (event.vpsId != null ? `Target #${event.vpsId}` : '—')
            }}
          </td>
          <td>
            <strong>{{ event.metricName || event.metricCode }}</strong
            ><small>{{ event.objectName }}</small>
          </td>
          <td>
            <strong>{{ event.ruleName }}</strong
            ><small
              >#{{ event.eventId
              }}<template v-if="event.openedEventId">
                · Hồi phục #{{ event.openedEventId }}</template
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
          <td>{{ number(event.value) }} {{ event.unit }}</td>
          <td>
            {{ operatorLabels[event.operator] }} {{ number(event.threshold) }} {{ event.unit }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
<style scoped>
.event-table-scroll {
  overflow: auto;
  max-height: 650px;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  color: var(--text-body);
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
  padding: 14px 12px;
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
  font-size: 11px;
  color: var(--text-soft);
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
tr.live-new td {
  background: var(--gold-wash);
  transition: background 0.6s;
}
.recovered {
  background: var(--moss-wash);
  color: var(--moss);
}
</style>
