<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { readFeature, featureError } from '@/services/additionalFeatures'
import { useLatestRequest } from '@/services/latestRequest'

/**
 * "Học xong" of a lesson, ticked only by the app: textbook lessons with lesson quizzes are done once the quizzes are
 * taken in full with at least 50% (N4: vocabulary + grammar, N3: grammar). The learner cannot tick or untick a lesson.
 */
interface State {
  completed: boolean
  automatic?: boolean
  unit?: number | null
  vocabularyRequired?: boolean
  vocabularyDone?: boolean
  grammarRequired?: boolean
  grammarDone?: boolean
}
const props = defineProps<{ lessonId: number; courseId?: number }>()
const emit = defineEmits<{ changed: [lessonId: number, completed: boolean] }>()
const state = ref<State>({ completed: false })
const error = ref('')
const request = useLatestRequest()
const automatic = computed(() => !!state.value.automatic)
const quizLink = (kind: 'vocabulary-quiz' | 'grammar-quiz') => ({ path: `/course/${props.courseId}/${kind}`, query: { unit: String(state.value.unit ?? '') } })

watch(() => [props.lessonId, props.courseId] as const, async ([id, courseId]) => {
  const pending = request.begin()
  error.value = ''
  try {
    const next = await readFeature<State>(`/api/nihongo-user/study/lessons/${id}/completion`, courseId ? { courseId } : {}, pending.signal)
    if (!pending.isCurrent()) return
    const was = state.value.completed
    state.value = next
    // Opening the lesson ticks it when its quizzes were already done: tell the lesson list.
    if (next.completed && !was && next.automatic) emit('changed', id, true)
  } catch (cause) {
    if (pending.isCurrent()) error.value = featureError(cause)
  }
}, { immediate: true })
</script>

<template>
  <div class="my-3">
    <!-- Ticked by the lesson quizzes -->
    <div v-if="automatic" class="lesson-auto" :class="{ done: state.completed }" role="status">
      <p class="lesson-auto-title">
        <i class="bi" :class="state.completed ? 'bi-check-circle-fill' : 'bi-hourglass-split'" aria-hidden="true"></i>
        {{ state.completed ? 'Đã hoàn thành bài học' : 'Bài học tự hoàn thành khi bạn làm đủ:' }}
      </p>
      <ul v-if="!state.completed" class="lesson-auto-steps">
        <li v-if="state.vocabularyRequired" :class="{ ok: state.vocabularyDone }">
          <i class="bi" :class="state.vocabularyDone ? 'bi-check-lg' : 'bi-dot'" aria-hidden="true"></i>
          Kiểm tra từ vựng bài {{ state.unit }}
          <RouterLink v-if="!state.vocabularyDone && courseId" :to="quizLink('vocabulary-quiz')">Làm ngay</RouterLink>
        </li>
        <li v-if="state.grammarRequired" :class="{ ok: state.grammarDone }">
          <i class="bi" :class="state.grammarDone ? 'bi-check-lg' : 'bi-dot'" aria-hidden="true"></i>
          Kiểm tra ngữ pháp bài {{ state.unit }}
          <RouterLink v-if="!state.grammarDone && courseId" :to="quizLink('grammar-quiz')">Làm ngay</RouterLink>
        </li>
      </ul>
      <small v-if="!state.completed" class="lesson-auto-note">Trả lời hết các câu trong một lần làm và đạt từ 50% trở lên.</small>
    </div>
    <!-- Lessons without a quiz: no button, the learner cannot tick them -->
    <p v-else-if="state.completed" class="lesson-complete done" role="status">
      <i class="bi bi-check-circle-fill" aria-hidden="true"></i>
      Đã hoàn thành bài học
    </p>
    <small v-if="error" class="d-block text-danger" role="alert">{{ error }}</small>
  </div>
</template>

<style scoped>
.lesson-complete { display: inline-flex; align-items: center; gap: 8px; margin: 0; padding: 8px 14px; border: 1px solid #b9dcc8; border-radius: 10px; background: #fff; color: var(--learn-success); font-size: var(--learn-text-sm); font-weight: 650; }
.lesson-complete.done { border-color: var(--learn-success); background: var(--learn-success-soft); }
.lesson-auto { display: inline-grid; gap: 6px; padding: 10px 14px; border: 1px solid #f1d29b; border-radius: 10px; background: #fffaf0; font-size: var(--learn-text-sm); }
.lesson-auto.done { border-color: var(--learn-success); background: var(--learn-success-soft); }
.lesson-auto-title { margin: 0; font-weight: 650; color: #8a5a00; }
.lesson-auto.done .lesson-auto-title { color: var(--learn-success); }
.lesson-auto-steps { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.lesson-auto-steps li { display: flex; align-items: center; gap: 6px; color: #3e5d6b; }
.lesson-auto-steps li.ok { color: var(--learn-success); }
.lesson-auto-steps a { margin-left: 4px; font-weight: 650; color: #0a7a9e; }
.lesson-auto-note { color: #6b7f88; }
</style>
