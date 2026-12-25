<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { lessonLink, missing, planLoaded, timeLeft, todayPlan } from '@/services/studyPlan'
import StudyPlanDialog from './StudyPlanDialog.vue'

/** "Mục tiêu hôm nay" in the sidebar (and the study dashboard): today's lessons, countdown, and the edit dialog. */
withDefaults(defineProps<{ wide?: boolean }>(), { wide: false })
const emit = defineEmits<{ navigate: [] }>()
const editing = ref(false)
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => { clock = setInterval(() => { now.value = Date.now() }, 30000) })
onUnmounted(() => clearInterval(clock))

const plan = computed(() => todayPlan.value)
const percent = computed(() => (plan.value?.total ? Math.round((plan.value.finished / plan.value.total) * 100) : 0))
const state = computed(() => {
  const p = plan.value
  if (!p) return ''
  if (p.status === 'DONE') return 'done'
  if (p.status === 'MISSED' || now.value >= p.deadlineAt) return 'missed'
  return now.value >= p.remindAt ? 'soon' : 'active'
})
</script>

<template>
  <section class="plan-panel" :class="[state, { wide }]" aria-labelledby="plan-panel-title">
    <div class="plan-head">
      <h3 id="plan-panel-title"><i class="bi bi-bullseye" aria-hidden="true"></i> Mục tiêu hôm nay</h3>
      <button v-if="plan" type="button" class="plan-edit" @click="editing = true">Sửa</button>
    </div>

    <template v-if="plan">
      <p class="plan-status">
        <template v-if="state === 'done'">🎉 Đã hoàn thành {{ plan.total }}/{{ plan.total }} bài</template>
        <template v-else-if="state === 'missed'">Đã quá {{ plan.deadline }} · xong {{ plan.finished }}/{{ plan.total }} bài</template>
        <template v-else>Hạn {{ plan.deadline }} · còn {{ timeLeft(plan, now) }} · {{ plan.finished }}/{{ plan.total }} bài</template>
      </p>
      <div class="plan-bar" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100" aria-label="Tiến độ mục tiêu hôm nay"><span :style="{ width: `${percent}%` }"></span></div>
      <ul class="plan-items">
        <li v-for="lesson in plan.lessons" :key="lesson.lessonId" :class="{ finished: lesson.finished }">
          <RouterLink :to="lessonLink(lesson)" @click="emit('navigate')">
            <i class="bi" :class="lesson.finished ? 'bi-check-circle-fill' : 'bi-circle'" aria-hidden="true"></i>
            <span class="plan-name">{{ lesson.name }}</span>
            <small v-if="!lesson.finished">{{ missing(lesson) }}</small>
          </RouterLink>
        </li>
      </ul>
    </template>
    <template v-else-if="planLoaded">
      <p class="plan-status">Chọn bài sẽ học và giờ hoàn thành, mình sẽ nhắc bạn trước giờ hẹn.</p>
      <button type="button" class="plan-set" @click="editing = true"><i class="bi bi-plus-lg" aria-hidden="true"></i> Đặt mục tiêu</button>
    </template>
    <p v-else class="plan-status">Đang tải…</p>

    <StudyPlanDialog v-if="editing" @close="editing = false" />
  </section>
</template>

<style scoped>
.plan-panel { margin: 0 0 16px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface-2); }
.plan-panel.soon { border-color: var(--gold-line); background: var(--gold-wash); }
.plan-panel.done { border-color: var(--moss-line); background: var(--moss-wash); }
.plan-panel.missed { border-color: var(--crimson-line); background: var(--crimson-wash); }
.plan-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.plan-head h3 { margin: 0; font-size: 15px; font-weight: 650; color: var(--jade-bright); }
.plan-head h3 i { color: var(--gold); }
.plan-edit { padding: 2px 8px; border: 1px solid var(--line-strong); border-radius: 7px; background: var(--surface); color: var(--jade); font-size: 12px; font-weight: 600; }
.plan-status { margin: 6px 0 8px; color: var(--text-soft); font-size: 13px; line-height: 1.45; }
.plan-panel.soon .plan-status { color: var(--gold); font-weight: 650; }
.plan-bar { height: 6px; overflow: hidden; border-radius: 999px; background: var(--surface-3); }
.plan-bar span { display: block; height: 100%; border-radius: inherit; background: var(--moss-fill); }
.plan-items { display: grid; gap: 2px; margin: 8px 0 0; padding: 0; list-style: none; }
.plan-items a { display: grid; grid-template-columns: 18px minmax(0, 1fr); column-gap: 6px; padding: 5px 6px; border-radius: 7px; color: var(--text-body); font-size: 13px; text-decoration: none; }
.plan-items a:hover { background: var(--jade-wash); }
.plan-items i { grid-row: span 2; margin-top: 2px; color: var(--text-soft); }
.plan-items .finished i { color: var(--moss); }
.plan-items .finished .plan-name { color: var(--text-soft); text-decoration: line-through; }
.plan-name { overflow-wrap: anywhere; font-weight: 600; }
.plan-items small { color: var(--gold); font-size: 11px; }
.plan-set { display: inline-flex; align-items: center; gap: 6px; width: 100%; justify-content: center; min-height: 36px; border: 1px dashed var(--jade); border-radius: 9px; background: var(--surface); color: var(--jade); font-size: 13px; font-weight: 700; }
.plan-set:hover { background: var(--jade-wash); }
.plan-panel.wide { margin: 0; }
</style>
