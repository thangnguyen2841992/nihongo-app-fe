<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useAuthState } from '@/services/authState'
import { alertMessage, connectExpenseRealtime, EXPENSE_ALERT_EVENT, type BudgetAlertNotice } from '@/services/expenseRealtime'

const { isAuthenticated, userRole } = useAuthState()
const enabled = computed(() => isAuthenticated.value && ['ADMIN', 'STAFF', 'USER'].includes(userRole.value.replace(/^ROLE_/, '')))
const alerts = ref<BudgetAlertNotice[]>([])
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function dismiss(eventId: string) {
  alerts.value = alerts.value.filter(alert => alert.eventId !== eventId)
  clearTimeout(timers.get(eventId))
  timers.delete(eventId)
}
function show(notice: BudgetAlertNotice) {
  alerts.value = [notice, ...alerts.value.filter(alert => alert.month !== notice.month)].slice(0, 3)
  timers.set(notice.eventId, setTimeout(() => dismiss(notice.eventId), 15000))
  window.dispatchEvent(new CustomEvent(EXPENSE_ALERT_EVENT, { detail: notice }))
}

watch(enabled, (active, _, cleanup) => {
  alerts.value = []
  if (!active) return
  const stop = connectExpenseRealtime(show)
  cleanup(() => stop())
}, { immediate: true })
onUnmounted(() => timers.forEach(timer => clearTimeout(timer)))
</script>

<template>
  <div v-if="alerts.length" class="expense-alerts" aria-live="polite">
    <TransitionGroup name="expense-alert">
      <div v-for="alert in alerts" :key="alert.eventId" class="expense-alert" :class="alert.type.toLowerCase()" role="status" data-test="expense-alert">
        <i :class="alert.type === 'EXCEEDED' ? 'bi bi-exclamation-octagon-fill' : 'bi bi-exclamation-triangle-fill'" aria-hidden="true"></i>
        <RouterLink :to="{ path: '/user/expenses', query: { month: alert.month } }" class="alert-text" @click="dismiss(alert.eventId)">
          <strong>{{ alertMessage(alert) }}</strong>
          <span>Xem chi tiêu tháng</span>
        </RouterLink>
        <button type="button" class="alert-close" aria-label="Đóng cảnh báo chi tiêu" @click="dismiss(alert.eventId)"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.expense-alerts { position: fixed; left: 50%; top: 72px; z-index: 1045; display: grid; gap: 8px; width: min(440px, calc(100vw - 24px)); transform: translateX(-50%); }
.expense-alert { display: flex; align-items: center; gap: 12px; padding: 13px 14px; border: 1px solid var(--gold-line); border-left: 5px solid var(--gold); border-radius: 14px; background: var(--gold-wash); box-shadow: 0 10px 34px rgb(0 0 0 / 40%); color: var(--gold); }
.expense-alert.exceeded { border-color: var(--crimson-line); border-left-color: var(--crimson); background: var(--crimson-wash); color: var(--crimson); }
.expense-alert > i { font-size: 20px; color: var(--gold); }
.expense-alert.exceeded > i { color: var(--crimson); }
.alert-text { display: grid; flex: 1; gap: 2px; min-width: 0; color: inherit; text-decoration: none; }
.alert-text strong { font-size: 14px; line-height: 1.4; }
.alert-text span { font-size: 12px; text-decoration: underline; opacity: .8; }
.alert-close { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 9px; background: transparent; color: inherit; opacity: .7; cursor: pointer; }
.alert-close:hover { opacity: 1; background: #0000000d; }
.alert-text:focus-visible, .alert-close:focus-visible { outline: 2px solid var(--jade); outline-offset: 2px; }
.expense-alert-enter-active, .expense-alert-leave-active { transition: opacity .18s, transform .18s; }
.expense-alert-enter-from, .expense-alert-leave-to { opacity: 0; transform: translateY(-8px); }
@media (prefers-reduced-motion: reduce) { .expense-alert-enter-active, .expense-alert-leave-active { transition: none; } }
</style>
