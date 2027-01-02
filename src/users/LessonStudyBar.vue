<script setup lang="ts">
import { computed } from 'vue'
import type { LessonStudy } from '@/services/lessonStudy'

/** On a practice page opened from a lesson: the way back, and what the lesson still needs. */
const props = defineProps<{ study: LessonStudy }>()
const lesson = computed(() => props.study.lesson.value)
const steps = computed(() => props.study.steps.value)
const done = computed(() => steps.value.filter(step => step.done).length)
const unit = computed(() => props.study.unit.value)
const failed = computed(() => props.study.failed.value)
</script>

<template>
  <nav v-if="lesson" class="lesson-bar" aria-label="Tiến độ bài đang học">
    <div class="lesson-bar-head">
      <RouterLink class="lesson-bar-back" :to="study.back.value!"><i class="bi bi-arrow-left" aria-hidden="true"></i> Về bài học</RouterLink>
      <span v-if="steps.length" class="lesson-bar-count" role="status">{{ unit ? `Bài ${unit} · ` : '' }}đã xong {{ done }}/{{ steps.length }} mục</span>
      <span v-else-if="failed" class="lesson-bar-count" role="alert">Chưa tải được tiến độ. <button type="button" @click="study.refresh()">Thử lại</button></span>
    </div>
    <ul v-if="steps.length" class="lesson-bar-steps">
      <li v-for="step in steps" :key="step.id">
        <span v-if="step.done || step.id === study.current" class="lesson-step" :class="{ done: step.done, current: step.id === study.current }" :aria-current="step.id === study.current ? 'step' : undefined">
          <i class="bi" :class="step.done ? 'bi-check-circle-fill' : 'bi-pencil'" aria-hidden="true"></i>{{ step.short }}<span class="visually-hidden">{{ step.done ? ' (đã xong)' : ' (đang làm)' }}</span>
        </span>
        <RouterLink v-else class="lesson-step todo" :to="study.linkTo(step.id)"><i class="bi bi-circle" aria-hidden="true"></i>{{ step.short }}<span class="visually-hidden"> (chưa xong)</span></RouterLink>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.lesson-bar { display: grid; gap: 10px; margin: 14px 0; padding: 12px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); font-size: 14px; }
.lesson-bar-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 16px; }
.lesson-bar-back { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; color: var(--jade); font-weight: 650; text-decoration: none; }
.lesson-bar-back:hover { text-decoration: underline; }
.lesson-bar-count { color: var(--text-soft); }
.lesson-bar-count button { padding: 0; border: 0; background: none; color: var(--jade); font-weight: 650; }
.lesson-bar-steps { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.lesson-step { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 6px 12px; border: 1px solid var(--line-strong); border-radius: 8px; color: var(--text-body); text-decoration: none; }
.lesson-step.done { border-color: var(--learn-success); background: var(--learn-success-soft); color: var(--learn-success); }
.lesson-step.current { border-color: var(--jade); box-shadow: inset 0 0 0 1px var(--jade); font-weight: 650; }
.lesson-step.todo { color: var(--jade); }
.lesson-step.todo:hover { border-color: var(--jade); background: var(--jade-wash); }
.lesson-bar a:focus-visible, .lesson-bar button:focus-visible { outline: 3px solid rgb(var(--jade-rgb) / 55%); outline-offset: 2px; }
</style>
