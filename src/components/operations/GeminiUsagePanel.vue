<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { readFeature, featureError } from '@/services/additionalFeatures'

/** Admin: Gemini requests sent today (counted by the app) against the daily limits typed in from AI Studio. */
interface ModelUsage {
  model: string
  requests: number
  rateLimited: number
  lastRateLimitedAt: number | null
  dailyLimit: number | null
  remaining: number | null
}
interface Report { quotaDay: string; resetsAt: number; limitsConfigured: boolean; models: ModelUsage[] }

const report = ref<Report | null>(null), busy = ref(false), error = ref('')

async function load() {
  busy.value = true
  error.value = ''
  try {
    report.value = await readFeature<Report>('/api/nihongo-user/admin/gemini-usage')
  } catch (cause) {
    error.value = featureError(cause)
  } finally {
    busy.value = false
  }
}

function time(value: number) {
  return new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
}

function percentLeft(row: ModelUsage) {
  return row.dailyLimit && row.remaining !== null ? Math.round((row.remaining / row.dailyLimit) * 100) : null
}

onMounted(load)
</script>

<template>
  <section class="ops-panel">
    <h2>Lượt dùng Gemini hôm nay</h2>
    <p class="ops-muted">
      Số request app đã gửi tới Gemini (học viên + nhập sách), app tự đếm nên là số ước tính.
      <template v-if="report">Lượt theo ngày đặt lại lúc {{ time(report.resetsAt) }}.</template>
    </p>
    <button class="ops-button secondary" :disabled="busy" @click="load">{{ busy ? 'Đang tải…' : 'Tải lại' }}</button>
    <p v-if="error" class="ops-error" role="alert">{{ error }}</p>
    <div v-if="report" class="ops-table-wrap">
      <table class="ops-table">
        <thead>
          <tr><th>Model</th><th>Đã dùng</th><th>Giới hạn/ngày</th><th>Còn lại</th><th>Bị chặn (429)</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in report.models" :key="row.model">
            <td>{{ row.model }}</td>
            <td>{{ row.requests }}</td>
            <td>{{ row.dailyLimit ?? '—' }}</td>
            <td :class="{ 'gemini-warn': row.remaining !== null && (percentLeft(row) ?? 100) <= 10 }">
              <template v-if="row.remaining !== null">{{ row.remaining }} ({{ percentLeft(row) }}%)</template>
              <template v-else>—</template>
            </td>
            <td :class="{ 'gemini-warn': row.rateLimited > 0 }">
              {{ row.rateLimited }}<template v-if="row.lastRateLimitedAt">, lần cuối {{ time(row.lastRateLimitedAt) }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="report && !report.limitsConfigured" class="ops-muted">
      Chưa nhập giới hạn nên chưa tính được số còn lại. Xem giới hạn RPD của từng model tại aistudio.google.com/rate-limit rồi đặt
      <code>gemini.daily-limits</code> (hoặc biến môi trường <code>GEMINI_DAILY_LIMITS</code>) cho nihongo-user, ví dụ
      <code>gemini-3.1-flash-lite=500,gemini-3.5-flash-lite=500</code>.
    </p>
    <p v-if="report?.models?.some(row => row.rateLimited > 0)" class="ops-muted">
      Có request bị Gemini chặn vì quá giới hạn: hết lượt trong ngày, hoặc gửi quá nhiều trong một phút.
    </p>
  </section>
</template>

<style scoped>
.gemini-warn { color: var(--crimson); font-weight: 600; }
</style>
