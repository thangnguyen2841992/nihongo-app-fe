<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useMinuteTicker } from '@/composables/useMinuteTicker'
import { firstUnfinished, lessonLink, reminderVisible, snooze, snoozedUntil, tickerText, timeLeft, todayPlan } from '@/services/studyPlan'

/**
 * Today's goal reminder inside the learner navbar: red text scrolling across once a minute between the search box
 * and the account menu, a still summary in between. Clicking it opens the first lesson still to finish.
 * (Loading the plan is done by StudyPlanTicker in App.)
 */
const now = ref(Date.now())
const lane = ref<HTMLElement | null>(null)
const line = ref<HTMLElement | null>(null)
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => { clock = setInterval(() => { now.value = Date.now() }, 15000) })
onUnmounted(() => clearInterval(clock))

const visible = computed(() => reminderVisible(todayPlan.value, now.value, snoozedUntil.value))
const text = computed(() => (todayPlan.value ? tickerText(todayPlan.value, now.value) : ''))
const next = computed(() => firstUnfinished(todayPlan.value))
const summary = computed(() => (todayPlan.value
  ? `⏰ Còn ${timeLeft(todayPlan.value, now.value)} · ${todayPlan.value.total - todayPlan.value.finished} bài chưa xong · Bấm để học`
  : ''))
const { running, pause, resume } = useMinuteTicker(lane, line, visible)
</script>

<template>
  <div v-if="visible && next" class="nav-plan" role="status">
    <div ref="lane" class="nav-plan-lane" @mouseenter="pause" @mouseleave="resume">
      <RouterLink class="nav-plan-link" :to="lessonLink(next)" :aria-label="`${text}. Bấm để học ${next.name}`" :title="`Bấm để học ${next.name}`">
        <span ref="line" class="nav-plan-line" :class="{ moving: running }" aria-hidden="true">{{ text }}</span>
        <span v-if="!running" class="nav-plan-still" aria-hidden="true">{{ summary }}</span>
      </RouterLink>
    </div>
    <button type="button" class="nav-plan-close" title="Ẩn 10 phút" aria-label="Ẩn nhắc nhở 10 phút" @click="snooze()"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
  </div>
</template>

<style scoped>
.nav-plan { display: flex; align-items: center; flex: 1 1 auto; min-width: 120px; height: 42px; margin: 0 16px; border: 1px solid var(--crimson-line); border-radius: 999px; background: var(--crimson-wash); overflow: hidden; }
.nav-plan-lane { position: relative; flex: 1; height: 100%; overflow: hidden; contain: layout paint; }
.nav-plan-link { position: absolute; inset: 0; display: block; text-decoration: none; cursor: pointer; }
.nav-plan-link:hover :is(.nav-plan-line, .nav-plan-still) { text-decoration: underline; }
.nav-plan-link:focus-visible { outline: 3px solid rgb(0 0 0 / 40%); outline-offset: -3px; border-radius: 999px; }
.nav-plan-line {
  position: absolute;
  top: 50%;
  left: 0;
  width: max-content;
  color: var(--crimson);
  font-size: 15px;
  font-weight: 800;
  line-height: 42px;
  white-space: nowrap;
  visibility: hidden;
  transform: translate3d(100vw, -50%, 0);
  will-change: transform;
}
.nav-plan-line.moving { visibility: visible; }
.nav-plan-still { position: absolute; inset: 0 12px; overflow: hidden; color: var(--crimson); font-size: 14px; font-weight: 700; line-height: 42px; text-overflow: ellipsis; white-space: nowrap; }
.nav-plan-close { display: grid; place-items: center; flex-shrink: 0; width: 30px; height: 30px; margin-right: 6px; border: 0; border-radius: 50%; background: transparent; color: var(--crimson); }
.nav-plan-close:hover { background: var(--crimson-wash); }
/* Phones: the navbar has no room; the bar under it (StudyPlanTicker) shows the reminder instead. */
@media (max-width: 768px) { .nav-plan { display: none; } }
</style>
