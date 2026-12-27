<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { saveLearningPosition } from '@/api/learningPosition'
import { getMyCourses, getDashboard, type MyCourse, type StudyDashboard as DashboardData } from '@/api/study'
import PlacementCard from '@/components/game/PlacementCard.vue'
import StudyDashboard from './StudyDashboard.vue'
import './studyPages.css'

const router = useRouter()
const courses = ref<MyCourse[]>([])
const dueCount = ref(0)
const weakCount = ref(0)
const dashboard = ref<DashboardData | null>(null)
const loading = ref(true)
const error = ref('')
const opening = ref(false)
const recent = computed(() => [...courses.value].filter(c => Date.parse(c.expiredAt) > Date.now())
  .sort((a, b) => Number(Boolean(b.startedAt)) - Number(Boolean(a.startedAt)) || Date.parse(b.lastStudiedAt || b.startedAt || b.enrolledAt) - Date.parse(a.lastStudiedAt || a.startedAt || a.enrolledAt))[0])

async function load() {
  loading.value = true; error.value = ''
  const [courseResult, overviewResult] = await Promise.allSettled([getMyCourses(), getDashboard()])
  if (courseResult.status === 'fulfilled') courses.value = courseResult.value
  if (overviewResult.status === 'fulfilled') { dashboard.value = overviewResult.value; dueCount.value = overviewResult.value.dueCards; weakCount.value = overviewResult.value.weakLessons }
  if ([courseResult, overviewResult].some(r => r.status === 'rejected')) error.value = 'Một số dữ liệu học tập chưa tải được. Hãy thử tải lại.'
  loading.value = false
}
async function continueCourse(course: MyCourse) {
  if (opening.value) return
  opening.value = true; error.value = ''
  try {
    if (!course.startedAt) await saveLearningPosition(course.courseId)
    if (course.lastBookId) await router.push({ name: 'CourseBookDetail', params: { bookId: course.lastBookId }, query: { courseId: String(course.courseId), ...(course.lastLessonId ? { lessonId: String(course.lastLessonId) } : {}) } })
    else await router.push({ name: 'CourseBooks', params: { courseId: course.courseId } })
  } catch { error.value = 'Không mở được khóa học. Hãy thử lại.' }
  finally { opening.value = false }
}
onMounted(load)
</script>

<template>
  <div class="study-page">
    <header class="study-hero character-art art-han-lap"><p class="study-eyebrow">Tổng quan cá nhân</p><h1>Học hôm nay</h1><p>Tiếp tục bài đang học, hoàn thành mục tiêu và ôn lại đúng phần bạn cần.</p></header>
    <p v-if="error" class="study-error" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i>{{ error }} <button type="button" @click="load">Tải lại</button></p>
    <div v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span><span>Đang tải hành trình học...</span></div>
    <div v-else class="study-grid">
      <section class="study-panel"><span class="study-icon"><i class="bi bi-play-circle" aria-hidden="true"></i></span><h2>Tiếp tục học</h2>
        <template v-if="recent"><p>{{ recent.courseName }}</p><div class="study-progress"><span :style="{ width: `${Math.max(0, Math.min(100, recent.progress || 0))}%` }"></span></div><p class="study-meta">Đã hoàn thành {{ recent.progress || 0 }}%</p><button class="study-button" :disabled="opening" @click="continueCourse(recent)">{{ opening ? 'Đang mở...' : 'Học tiếp' }}</button></template>
        <template v-else><p>Bạn chưa có khóa học đang hoạt động.</p><RouterLink class="study-button" to="/courses">Khám phá khóa học</RouterLink></template>
      </section>
      <section class="study-panel"><span class="study-icon"><i class="bi bi-arrow-repeat" aria-hidden="true"></i></span><h2>Thẻ cần ôn</h2><div class="study-count">{{ dueCount }}</div><p>Thẻ đã đến lịch ôn tập.</p><RouterLink class="study-button secondary" to="/user/review">Ôn tập ngay</RouterLink></section>
      <section class="study-panel"><span class="study-icon"><i class="bi bi-graph-down" aria-hidden="true"></i></span><h2>Bài cần luyện lại</h2><div class="study-count">{{ weakCount }}</div><p>Bài có lần làm gần nhất dưới 80 điểm.</p><RouterLink class="study-button secondary" :to="{ path: '/user/review', query: { tab: 'lessons' } }">Xem bài yếu</RouterLink></section>
    </div>
    <PlacementCard v-if="!loading" />
    <StudyDashboard v-if="!loading && dashboard" :dashboard="dashboard" :courses="courses" @saved="load" />
  </div>
</template>
