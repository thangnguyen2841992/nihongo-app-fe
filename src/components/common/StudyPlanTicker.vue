<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useMinuteTicker } from '@/composables/useMinuteTicker'
import { useRoute } from 'vue-router'
import { useAuthState } from '@/services/authState'
import { broadcastVisible } from '@/services/notificationState'
import {
  firstUnfinished, lessonLink, refreshPlan, reminderVisible, snooze, snoozedUntil, startPlanPolling, stopPlanPolling,
  tickerText, timeLeft, todayPlan,
} from '@/services/studyPlan'

// Looping reminder of today's goal lessons: from the reminder time until the deadline, while lessons are left.
const { userEmail } = useAuthState()
const route = useRoute()
const now = ref(Date.now())
const lane = ref<HTMLElement | null>(null)
const line = ref<HTMLElement | null>(null)
const celebrate = ref(false)
let clock: ReturnType<typeof setInterval> | undefined
let celebrateTimer: ReturnType<typeof setTimeout> | undefined

const visible = computed(() => !broadcastVisible.value && reminderVisible(todayPlan.value, now.value, snoozedUntil.value))
const text = computed(() => (todayPlan.value ? tickerText(todayPlan.value, now.value) : ''))
const next = computed(() => firstUnfinished(todayPlan.value))

watch(userEmail, (email) => (email ? startPlanPolling(email) : stopPlanPolling()), { immediate: true })
// Studying happens on other pages: pick up finished lessons when the learner moves on.
watch(() => route.fullPath, () => void refreshPlan())
watch(() => todayPlan.value?.status, (status, previous) => {
  if (status === 'DONE' && previous === 'ACTIVE') {
    celebrate.value = true
    clearTimeout(celebrateTimer)
    celebrateTimer = setTimeout(() => { celebrate.value = false }, 6000)
  }
})

onMounted(() => { clock = setInterval(() => { now.value = Date.now() }, 15000) })
onUnmounted(() => {
  clearInterval(clock)
  clearTimeout(celebrateTimer)
  stopPlanPolling()
})

// Once a minute across the bar (phones); a still summary in between.
const summary = computed(() => (todayPlan.value
  ? `⏰ Còn ${timeLeft(todayPlan.value, now.value)} · ${todayPlan.value.total - todayPlan.value.finished} bài chưa xong · Bấm để học`
  : ''))
const { running, pause, resume } = useMinuteTicker(lane, line, visible)
</script>

<template>
  <aside v-if="visible && todayPlan" class="study-plan-ticker" role="status" aria-live="off" :aria-label="text">
    <div ref="lane" class="plan-lane" @mouseenter="pause" @mouseleave="resume"><RouterLink v-if="next" class="plan-link" :to="lessonLink(next)" :aria-label="`${text}. Bấm để học ${next.name}`"><span ref="line" class="plan-line" :class="{ moving: running }" aria-hidden="true">{{ text }}</span><span v-if="!running" class="plan-still" aria-hidden="true">{{ summary }}</span></RouterLink></div>
    <div class="plan-actions">
      <button type="button" class="plan-close" title="Ẩn 10 phút" aria-label="Ẩn nhắc nhở 10 phút" @click="snooze()"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
    </div>
  </aside>
  <div v-if="celebrate" class="plan-done-toast" role="status">🎉 Bạn đã hoàn thành mục tiêu hôm nay!</div>
</template>

<style scoped>
.study-plan-ticker {
  position: fixed;
  top: 72px;
  right: 0;
  left: var(--learning-sidebar);
  z-index: 990;
  display: flex;
  align-items: center;
  height: 36px;
  border-block: 1px solid var(--crimson-line);
  background: rgb(var(--surface-rgb) / 97%);
  box-shadow: 0 4px 14px rgb(0 0 0 / 24%);
}
.plan-lane { position: relative; flex: 1; height: 100%; overflow: hidden; contain: layout paint; }
.plan-link { position: absolute; inset: 0; display: block; text-decoration: none; }
.plan-line {
  position: absolute;
  top: 50%;
  left: 0;
  width: max-content;
  margin: 0;
  color: var(--crimson);
  font-size: 15px;
  font-weight: 800;
  line-height: 36px;
  white-space: nowrap;
  visibility: hidden;
  transform: translate3d(100vw, -50%, 0);
  will-change: transform;
}
.plan-line.moving { visibility: visible; }
.plan-still { position: absolute; inset: 0 10px; overflow: hidden; color: var(--crimson); font-size: 14px; font-weight: 700; line-height: 36px; text-overflow: ellipsis; white-space: nowrap; }
.plan-actions { display: flex; align-items: center; gap: 6px; padding: 0 10px; background: inherit; }
.plan-close { display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: var(--gold); }
.plan-close:hover { background: var(--crimson-wash); }
/* On wider screens the reminder runs inside the navbar (NavbarPlanTicker). */
@media (min-width: 769px) { .study-plan-ticker { display: none; } }
.plan-done-toast { position: fixed; top: 80px; left: 50%; z-index: 1100; padding: 10px 18px; border-radius: 999px; background: var(--moss-fill); color: var(--text-strong); font-weight: 700; box-shadow: 0 10px 30px rgb(0 0 0 / 54%); transform: translateX(-50%); }
@media (max-width: 768px) {
  .study-plan-ticker { left: 0; }
  .plan-line { font-size: 14px; }
}
</style>
