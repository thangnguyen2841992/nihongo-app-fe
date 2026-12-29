<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthState } from '@/services/authState'
import { breakthroughs, listenForBreakthroughs, markSeen, nextBreakthrough } from '@/services/breakthroughs'
import { milestones } from '@/services/milestones'
import { breakthroughVisible, broadcastVisible } from '@/services/notificationState'

/**
 * Server-wide congratulation to a learner who reached a new realm or stage: red text running once under the header,
 * in the lane and style of the admin's broadcasts (BroadcastTicker), which go first.
 */
const PIXELS_PER_SECOND = 60
const { userEmail } = useAuthState()
const route = useRoute()
const lane = ref<HTMLElement | null>(null)
const line = ref<HTMLElement | null>(null)
const motion = ref<Record<string, string>>()
// It also waits for the end of a cultivation test and of the learner's own full-screen celebration.
const current = computed(() => (broadcastVisible.value || route.name === 'trial' || milestones.value.length ? undefined : breakthroughs.value[0]))
let stop: (() => void) | undefined

watch(userEmail, (email) => {
  stop?.()
  stop = email ? listenForBreakthroughs(email) : undefined
}, { immediate: true })
watch(() => current.value?.id, async (id) => {
  breakthroughVisible.value = !!id
  motion.value = undefined
  if (!id) return
  markSeen(id)
  await nextTick()
  if (current.value?.id !== id) return
  const laneWidth = lane.value?.clientWidth || window.innerWidth
  const textWidth = line.value?.scrollWidth ?? 0
  motion.value = { '--lane-width': `${laneWidth}px`, '--run-time': `${(laneWidth + textWidth) / PIXELS_PER_SECOND}s` }
}, { immediate: true })
onUnmounted(() => { stop?.(); breakthroughVisible.value = false })
</script>

<template>
  <aside v-if="current" ref="lane" class="breakthrough-ticker" role="status" aria-live="polite">
    <p :key="current.id" ref="line" class="breakthrough-line" :class="{ running: motion }" :style="motion" @animationend="nextBreakthrough">🎉 Chúc mừng <strong>{{ current.name }}</strong> đã đột phá cảnh giới <strong>{{ current.title }}</strong>!</p>
  </aside>
</template>

<style scoped>
.breakthrough-ticker { position: fixed; top: 72px; right: 0; left: var(--workspace-sidebar); z-index: 990; height: 34px; overflow: hidden; pointer-events: none; contain: layout paint; }
.breakthrough-line {
  position: absolute;
  top: 50%;
  left: 0;
  width: max-content;
  margin: 0;
  color: var(--crimson);
  font-size: 17px;
  font-weight: 700;
  line-height: 34px;
  white-space: nowrap;
  text-shadow: -1px -1px 0 var(--canvas), 1px -1px 0 var(--canvas), -1px 1px 0 var(--canvas),
    1px 1px 0 var(--canvas), 0 2px 5px rgb(0 0 0 / 24%);
  transform: translate3d(100vw, -50%, 0);
  will-change: transform;
}
.breakthrough-line.running {
  animation: breakthrough-run var(--run-time) linear both;
  /* Like the admin's ticker, it stays readable under the global .01ms motion rule. */
  animation-duration: var(--run-time) !important;
}
.breakthrough-line strong { font-weight: 900; }
@keyframes breakthrough-run {
  from { transform: translate3d(var(--lane-width), -50%, 0); }
  to { transform: translate3d(-100%, -50%, 0); }
}
@media (max-width: 768px) {
  .breakthrough-ticker { left: 0; }
  .breakthrough-line { font-size: 15px; }
}
</style>
