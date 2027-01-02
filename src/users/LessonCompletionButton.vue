<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { readFeature, featureError } from '@/services/additionalFeatures'
import { useLatestRequest } from '@/services/latestRequest'
import { lessonSteps, stepRoute, type ExerciseProgress, type LessonStudyState as State, type StepId } from '@/services/lessonStudy'
import { lessonFinished, noteLesson } from '@/services/milestones'

/**
 * "Học xong" of a lesson, ticked only by the app: textbook lessons with lesson quizzes are done once the quizzes are
 * taken in full with at least 50% (N4: vocabulary + grammar, N3: grammar), and — for lessons with grammar — an AI
 * conversation of at least 4 lines and a composition scoring at least 50/100, both focused on that lesson.
 * The learner cannot tick or untick a lesson.
 * The lesson counts in the course progress only when its exercises are also done, so "Đã hoàn thành" waits for them too.
 */
const props = defineProps<{ lessonId: number; courseId?: number; bookId?: number; name?: string }>()
const emit = defineEmits<{ changed: [lessonId: number, completed: boolean] }>()
const state = ref<State>({ completed: false })
const error = ref('')
const request = useLatestRequest()
const exercises = ref<ExerciseProgress | null>(null)
const automatic = computed(() => !!state.value.automatic)
/** "Đã hoàn thành": ticked by the quizzes AND exercises done, the same rule as the course progress. */
const finished = computed(() => lessonFinished(state.value, exercises.value))
const steps = computed(() => lessonSteps(state.value, exercises.value))
const linkTo = (step: StepId) => stepRoute(step, props, state.value.unit)

watch(() => [props.lessonId, props.courseId] as const, async ([id, courseId]) => {
  const pending = request.begin()
  error.value = ''
  try {
    const [next, exerciseState] = await Promise.all([
      readFeature<State>(`/api/nihongo-user/study/lessons/${id}/completion`, courseId ? { courseId } : {}, pending.signal),
      courseId
        ? readFeature<ExerciseProgress>(`/api/nihongo-user/study/lessons/${id}/exercise-progress`, { courseId }, pending.signal).catch(() => null)
        : Promise.resolve(null),
    ])
    if (!pending.isCurrent()) return
    exercises.value = exerciseState
    const was = state.value.completed
    state.value = next
    // Unknown exercise progress says nothing about the lesson.
    if (courseId && exerciseState) noteLesson({ lessonId: id, courseId, unit: next.unit, name: props.name }, finished.value)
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
    <div v-if="automatic" class="lesson-auto" :class="{ done: finished }" role="status">
      <p class="lesson-auto-title">
        <i class="bi" :class="finished ? 'bi-check-circle-fill' : 'bi-hourglass-split'" aria-hidden="true"></i>
        {{ finished ? 'Đã hoàn thành bài học' : `Đã xong ${steps.filter((step) => step.done).length}/${steps.length} mục của bài học` }}
      </p>
      <ul v-if="!finished" class="lesson-auto-steps">
        <li v-for="step in steps" :key="step.id" :class="{ ok: step.done }">
          <i class="bi" :class="step.done ? 'bi-check-lg' : 'bi-dot'" aria-hidden="true"></i>
          {{ step.label }}<template v-if="step.id === 'exercises' && exercises && exercises.exercises !== null">: đã làm {{ Math.min(exercises.answered, exercises.exercises) }} / {{ exercises.exercises }} câu</template>
          <RouterLink v-if="!step.done && (courseId || step.id === 'exercises')" :to="linkTo(step.id)">Làm ngay</RouterLink>
        </li>
      </ul>
      <small v-if="!finished" class="lesson-auto-note">Kiểm tra: trả lời hết các câu trong một lần làm và đạt từ 50% trở lên.<template v-if="state.conversationRequired"> Hội thoại AI: nói từ 4 câu. Luyện viết: đạt từ 50 điểm.</template> Bài tập: trả lời hết các câu trong một lần nộp.</small>
    </div>
    <!-- Lessons without a quiz: no button, the learner cannot tick them -->
    <p v-else-if="finished" class="lesson-complete done" role="status">
      <i class="bi bi-check-circle-fill" aria-hidden="true"></i>
      Đã hoàn thành bài học
    </p>
    <small v-if="error" class="d-block text-danger" role="alert">{{ error }}</small>
  </div>
</template>

<style scoped>
.lesson-complete { display: inline-flex; align-items: center; gap: 8px; margin: 0; padding: 8px 14px; border: 1px solid var(--moss-line); border-radius: 10px; background: var(--surface); color: var(--learn-success); font-size: var(--learn-text-sm); font-weight: 650; }
.lesson-complete.done { border-color: var(--learn-success); background: var(--learn-success-soft); }
.lesson-auto { display: inline-grid; gap: 6px; padding: 10px 14px; border: 1px solid var(--gold-line); border-radius: 10px; background: var(--gold-wash); font-size: var(--learn-text-sm); }
.lesson-auto.done { border-color: var(--learn-success); background: var(--learn-success-soft); }
.lesson-auto-title { margin: 0; font-weight: 650; color: var(--gold); }
.lesson-auto.done .lesson-auto-title { color: var(--learn-success); }
.lesson-auto-steps { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.lesson-auto-steps li { display: flex; align-items: center; gap: 6px; color: var(--text-soft); }
.lesson-auto-steps li.ok { color: var(--learn-success); }
.lesson-auto-steps a { margin-left: 4px; font-weight: 650; color: var(--jade); }
.lesson-auto-note { color: var(--text-soft); }
</style>
