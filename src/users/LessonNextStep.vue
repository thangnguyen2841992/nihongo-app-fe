<script setup lang="ts">
import { computed } from 'vue'
import type { LessonStudy } from '@/services/lessonStudy'
import './studyPages.css'

/** After a practice opened from a lesson: whether it counts, what is left, and the way back. */
const props = defineProps<{ study: LessonStudy }>()
const shown = computed(() => !!props.study.lesson.value)
const loading = computed(() => props.study.loading.value)
const step = computed(() => props.study.step.value)
const next = computed(() => props.study.next.value)
const allDone = computed(() => !!step.value?.done && !next.value)
</script>

<template>
  <div v-if="shown" class="lesson-next">
    <p v-if="!loading && step" role="status" :class="{ done: step.done }">
      <template v-if="allDone">Bạn đã xong mọi mục của bài này.</template>
      <template v-else-if="step.done">Mục “{{ step.short }}” đã xong.</template>
      <template v-else>Mục “{{ step.short }}” chưa được tính là xong. {{ step.need }}</template>
    </p>
    <div class="study-actions">
      <RouterLink v-if="!loading && next" class="study-button" :class="{ secondary: !step?.done }" :to="study.linkTo(next.id)">Làm tiếp: {{ next.short }}</RouterLink>
      <RouterLink class="study-button" :class="{ secondary: !allDone }" :to="study.back.value!">Về bài học</RouterLink>
    </div>
  </div>
</template>

<style scoped>
.lesson-next { margin: 16px 0; }
.lesson-next p { margin: 0 0 10px; color: var(--text-body); font-size: 15px; }
.lesson-next p.done { color: var(--learn-success); font-weight: 600; }
.lesson-next .study-actions { justify-content: inherit; }
</style>
