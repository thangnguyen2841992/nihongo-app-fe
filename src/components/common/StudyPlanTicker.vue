<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthState } from '@/services/authState'
import { broadcastVisible } from '@/services/notificationState'
import {
  firstUnfinished, lessonLink, refreshPlan, reminderVisible, snooze, snoozedUntil, startPlanPolling, stopPlanPolling,
  tickerText, todayPlan,
} from '@/services/studyPlan'

// Looping reminder of today's goal lessons: from the reminder time until the deadline, while lessons are left.
const { userEmail } = useAuthState()
const route = useRoute()
const now = ref(Date.now())
const lane = ref<HTMLElement | null>(null)
const line = ref<HTMLElement | null>(null)
const motionStyle = ref<Record<string, string>>({})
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

// Same reading speed as the broadcast ticker; the text changes in place so the loop is not restarted.
watch(visible, async (shown, _, cleanup) => {
  let observer: ResizeObserver | undefined
  cleanup(() => observer?.disconnect())
  if (!shown) return
  await nextTick()
  if (!lane.value || !line.value) return
  const measure = () => {
    const laneWidth = lane.value?.clientWidth ?? 0
    const textWidth = line.value?.scrollWidth ?? 0
    if (!laneWidth || !textWidth) return
    const pixelsPerSecond = 40
    motionStyle.value = {
      '--ticker-lane-width': `${laneWidth}px`,
      '--ticker-duration': `${(laneWidth + textWidth) / pixelsPerSecond}s`,
    }
  }
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure)
    observer.observe(lane.value)
    observer.observe(line.value)
  }
}, { immediate: true })
</script>

<template>
  <aside v-if="visible && todayPlan" class="study-plan-ticker" role="status" aria-live="off" :aria-label="text">
    <div ref="lane" class="plan-lane"><p ref="line" class="plan-line" :style="motionStyle">{{ text }}</p></div>
    <div class="plan-actions">
      <RouterLink v-if="next" class="plan-go" :to="lessonLink(next)">Học ngay <i class="bi bi-arrow-right" aria-hidden="true"></i></RouterLink>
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
  border-block: 1px solid #fde2b8;
  background: rgb(255 248 235 / 96%);
  box-shadow: 0 4px 14px rgb(18 49 61 / 8%);
}
.plan-lane { position: relative; flex: 1; height: 100%; overflow: hidden; pointer-events: none; contain: layout paint; }
.plan-line {
  position: absolute;
  top: 50%;
  left: 0;
  width: max-content;
  margin: 0;
  color: #b35000;
  font-size: 15px;
  font-weight: 700;
  line-height: 36px;
  white-space: nowrap;
  animation: plan-ticker var(--ticker-duration, 40s) linear infinite;
  animation-duration: var(--ticker-duration, 40s) !important;
  will-change: transform;
}
@keyframes plan-ticker {
  from { transform: translate3d(var(--ticker-lane-width, 100vw), -50%, 0); }
  to { transform: translate3d(-100%, -50%, 0); }
}
.plan-actions { display: flex; align-items: center; gap: 6px; padding: 0 10px; background: inherit; }
.plan-go { display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border-radius: 999px; background: #e8590c; color: #fff; font-size: 13px; font-weight: 700; text-decoration: none; white-space: nowrap; }
.plan-go:hover { background: #c2410c; color: #fff; }
.plan-close { display: grid; place-items: center; width: 26px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: #8a5a2b; }
.plan-close:hover { background: #fde2b8; }
.plan-done-toast { position: fixed; top: 80px; left: 50%; z-index: 1100; padding: 10px 18px; border-radius: 999px; background: #116b4a; color: #fff; font-weight: 700; box-shadow: 0 10px 30px rgb(0 0 0 / 18%); transform: translateX(-50%); }
@media (max-width: 768px) {
  .study-plan-ticker { left: 0; }
  .plan-line { font-size: 14px; }
}
</style>
