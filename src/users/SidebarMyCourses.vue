<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, useId, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { getMyCourses, type MyCourse } from '@/api/study'
import { saveLearningPosition } from '@/api/learningPosition'
import { useAuthState } from '@/services/authState'
import { isSeaCourse, seaCourseRoute } from '@/services/seaCourse'

const emit = defineEmits<{ navigate: [] }>()
const { isAuthenticated, userEmail, userRole } = useAuthState()
const owner = computed(() =>
  isAuthenticated.value && userRole.value.replace(/^ROLE_/, '') === 'USER' ? userEmail.value : '',
)
const route = useRoute(),
  router = useRouter()
const courses = ref<MyCourse[]>([]),
  loading = ref(false),
  error = ref(''),
  opening = ref<number | null>(null)
const now = ref(Date.now())
const activeCourses = computed(() =>
  courses.value
    .filter((course) => Date.parse(course.expiredAt) > now.value)
    .sort((a, b) => recent(b) - recent(a)),
)
function recent(course: MyCourse) {
  return Date.parse(course.lastStudiedAt || course.startedAt || course.enrolledAt) || 0
}
function destination(course: MyCourse) {
  return course.lastBookId
    ? {
        name: 'CourseBookDetail',
        params: { bookId: course.lastBookId },
        query: {
          courseId: String(course.courseId),
          ...(course.lastLessonId ? { lessonId: String(course.lastLessonId) } : {}),
        },
      }
    : { name: 'CourseBooks', params: { courseId: course.courseId } }
}
function isCurrent(course: MyCourse) {
  return Number(route.query.courseId || route.params.courseId) === course.courseId
}
// N3 and N4 courses have their textbook (N3 as a map), vocabulary flashcards and listening sections.
function hasSections(course: MyCourse) {
  return /\bN\s*[34]\b/i.test(course.courseName.normalize('NFKC'))
}
function sections(course: MyCourse) {
  const params = { courseId: course.courseId }
  return [
    isSeaCourse(course.courseName)
      ? { name: 'course-star-sea', label: 'TRY! N3 · Loạn Tinh Hải', icon: 'bi-water', to: seaCourseRoute(course.courseId) }
      : { name: 'CourseBooks', label: 'Giáo trình sách', icon: 'bi-journal-bookmark', to: { name: 'CourseBooks', params } },
    { name: 'course-vocabulary-flashcards', label: 'Flashcard từ vựng', icon: 'bi-card-text', to: { name: 'course-vocabulary-flashcards', params } },
    { name: 'course-vocabulary-quiz', label: 'Kiểm tra từ vựng', icon: 'bi-ui-checks', to: { name: 'course-vocabulary-quiz', params } },
    { name: 'course-grammar-quiz', label: 'Kiểm tra ngữ pháp', icon: 'bi-spellcheck', to: { name: 'course-grammar-quiz', params } },
    { name: 'course-conversation-listening', label: 'Hội thoại', icon: 'bi-headphones', to: { name: 'course-conversation-listening', params } },
    { name: 'course-word-game', label: 'Game phản xạ', icon: 'bi-controller', to: { name: 'course-word-game', params } },
    { name: 'course-quiz-runner', label: 'Vượt chướng ngại vật', icon: 'bi-joystick', to: { name: 'course-quiz-runner', params } },
    { name: 'course-zombie-game', label: 'Bắn zombie', icon: 'bi-crosshair', to: { name: 'course-zombie-game', params } },
    { name: 'course-racing-game', label: 'Đua xe', icon: 'bi-car-front', to: { name: 'course-racing-game', params } },
    { name: 'course-climb-game', label: 'Leo núi Phú Sĩ', icon: 'bi-flag', to: { name: 'course-climb-game', params } },
    { name: 'course-ai-conversation', label: 'Hội thoại AI', icon: 'bi-chat-dots', to: { name: 'course-ai-conversation', params } },
    { name: 'course-writing', label: 'Luyện viết', icon: 'bi-pencil', to: { name: 'course-writing', params } },
    { name: 'course-shadowing', label: 'Karaoke nói theo', icon: 'bi-mic', to: { name: 'course-shadowing', params } },
    { name: 'course-duel', label: 'Đấu 1–1', icon: 'bi-people', to: { name: 'course-duel', params } },
    { name: 'course-journey', label: 'Hành trình Nhật Bản', icon: 'bi-map', to: { name: 'course-journey', params } },
    { name: 'course-kanji-writing', label: 'Luyện viết kanji', icon: 'bi-brush', to: { name: 'course-kanji-writing', params } },
  ]
}
type Section = ReturnType<typeof sections>[number]
interface SectionGroup { id: string; label?: string; icon?: string; items: Section[] }
/** What N3 offers besides its map, by content. */
const SEA_GROUPS = [
  { id: 'words', label: 'Từ vựng & Kanji', icon: 'bi-card-text', names: ['course-vocabulary-flashcards', 'course-vocabulary-quiz', 'course-kanji-writing'] },
  { id: 'grammar', label: 'Ngữ pháp & Viết', icon: 'bi-spellcheck', names: ['course-grammar-quiz', 'course-writing'] },
  { id: 'speaking', label: 'Nghe & Nói', icon: 'bi-headphones', names: ['course-conversation-listening', 'course-ai-conversation', 'course-shadowing'] },
  { id: 'games', label: 'Trò chơi', icon: 'bi-controller', names: ['course-word-game', 'course-quiz-runner', 'course-zombie-game', 'course-racing-game', 'course-climb-game', 'course-duel', 'course-journey'] },
]
/** The sections of a course in groups; one without a label is always open. */
function groups(course: MyCourse): SectionGroup[] {
  const all = sections(course)
  if (!isSeaCourse(course.courseName)) return [{ id: 'all', items: all }]
  const grouped = SEA_GROUPS.map(({ names, ...group }) => ({ ...group, items: names.flatMap(name => all.filter(section => section.name === name)) }))
  return [{ id: 'main', items: all.filter(section => !SEA_GROUPS.some(group => group.names.includes(section.name))) }, ...grouped]
}
const menuId = useId()
const groupKey = (course: MyCourse, group: SectionGroup) => `${course.courseId}-${group.id}`
const expanded = reactive<Record<string, boolean>>({})
const isGroupCurrent = (course: MyCourse, group: SectionGroup) => group.items.some(section => isSectionCurrent(course, section.name))
/** The group of the page on screen opens by itself, and can still be closed by hand. */
const currentGroup = computed(() => {
  const course = activeCourses.value.find(item => isCurrent(item) && hasSections(item))
  const group = course && groups(course).find(item => isGroupCurrent(course, item))
  return course && group ? groupKey(course, group) : ''
})
watch(currentGroup, (key) => { if (key) expanded[key] = true }, { immediate: true })
function isSectionCurrent(course: MyCourse, name: string) {
  return isCurrent(course) && (route.name === name || (['CourseBooks', 'course-star-sea'].includes(name)
    && ['CourseBookDetail', 'course-lesson-exercises'].includes(String(route.name))))
}
function progress(course: MyCourse) {
  return Math.round(Math.max(0, Math.min(100, Number(course.progress) || 0)))
}
let request: AbortController | undefined,
  disposed = false,
  lastLoaded = 0,
  ownerVersion = 0,
  selectionVersion = 0
const startRequests = new Map<number, Promise<void>>()
async function load(force = false) {
  now.value = Date.now()
  if (!owner.value || disposed || (loading.value && !force)) return
  request?.abort()
  const controller = new AbortController()
  request = controller
  loading.value = true
  error.value = ''
  try {
    const result = await getMyCourses(controller.signal)
    if (!controller.signal.aborted && !disposed) {
      courses.value = result
      lastLoaded = Date.now()
    }
  } catch {
    if (!controller.signal.aborted && !disposed) error.value = 'Chưa tải được khóa học.'
  } finally {
    if (!controller.signal.aborted && !disposed) loading.value = false
  }
}
async function openCourse(event: MouseEvent, course: MyCourse, target?: RouteLocationRaw) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (!(Date.parse(course.expiredAt) > Date.now())) {
    error.value = 'Khóa học đã hết hạn.'
    now.value = Date.now()
    return
  }
  const currentOwner = owner.value
  const version = ownerVersion
  const selection = ++selectionVersion
  const isOwner = () => Boolean(currentOwner) && currentOwner === owner.value && version === ownerVersion && !disposed
  const isLatest = () => isOwner() && selection === selectionVersion
  opening.value = course.courseId
  error.value = ''
  try {
    if (!course.startedAt) {
      let start = startRequests.get(course.courseId)
      if (!start) {
        start = saveLearningPosition(course.courseId)
        startRequests.set(course.courseId, start)
      }
      try { await start }
      finally {
        if (startRequests.get(course.courseId) === start) startRequests.delete(course.courseId)
      }
    }
    if (!isOwner()) return
    if (!course.startedAt) course.startedAt = new Date().toISOString()
    if (!isLatest()) return
    await router.push(target ?? destination(course))
    if (isLatest()) emit('navigate')
  } catch {
    if (isLatest())
      error.value = 'Chưa mở được khóa học. Vui lòng thử lại.'
  } finally {
    if (isLatest()) opening.value = null
  }
}
function refreshIfStale() {
  now.value = Date.now()
  if (!document.hidden && Date.now() - lastLoaded > 30000) void load()
}
function membershipChanged() {
  void load(true)
}
watch(
  owner,
  () => {
    ownerVersion++
    selectionVersion++
    startRequests.clear()
    request?.abort()
    courses.value = []
    loading.value = false
    opening.value = null
    error.value = ''
    lastLoaded = 0
    if (owner.value) void load()
  },
  { immediate: true },
)
watch(() => route.fullPath, refreshIfStale)
onMounted(() => {
  window.addEventListener('focus', refreshIfStale)
  window.addEventListener('wallet:changed', membershipChanged)
})
onBeforeUnmount(() => {
  disposed = true
  request?.abort()
  window.removeEventListener('focus', refreshIfStale)
  window.removeEventListener('wallet:changed', membershipChanged)
})
</script>

<template>
  <div class="sidebar-my-courses" aria-label="Khóa học đang tham gia" :aria-busy="loading">
    <p v-if="loading && !courses.length" class="course-message" role="status">Đang tải khóa học…</p>
    <p v-if="error" class="course-message course-error" role="alert">
      {{ error }} <button type="button" :disabled="loading" @click="load()">Thử lại</button>
    </p>
    <ul v-if="activeCourses.length" class="quick-courses">
      <li v-for="course in activeCourses" :key="course.courseId">
        <a
          :href="router.resolve(destination(course)).href"
          class="quick-course"
          :class="{ selected: isCurrent(course) }"
          :aria-current="isCurrent(course) ? (hasSections(course) ? 'location' : 'page') : undefined"
          :aria-busy="opening === course.courseId"
          :title="course.courseName"
          @click="openCourse($event, course)"
          ><i class="bi bi-book" aria-hidden="true"></i
          ><span
            ><span class="course-title"
              ><strong>{{ course.courseName }}</strong>{{ ' ' }}<span class="course-progress">({{ progress(course) }}%)</span></span
            ><small v-if="opening === course.courseId || !course.startedAt">{{
              opening === course.courseId ? 'Đang mở…' : 'Bắt đầu học'
            }}</small></span
          ></a
        >
        <div v-if="hasSections(course)" class="course-sections" role="group" :aria-label="`Nội dung ${course.courseName}`">
          <div v-for="group in groups(course)" :key="group.id" class="course-group">
            <button
              v-if="group.label"
              type="button"
              class="group-toggle"
              :class="{ selected: isGroupCurrent(course, group) }"
              :aria-expanded="Boolean(expanded[groupKey(course, group)])"
              :aria-controls="`${menuId}-${groupKey(course, group)}`"
              @click="expanded[groupKey(course, group)] = !expanded[groupKey(course, group)]"
            ><i class="bi" :class="group.icon" aria-hidden="true"></i><span>{{ group.label }}</span><i class="bi chevron" :class="expanded[groupKey(course, group)] ? 'bi-chevron-down' : 'bi-chevron-right'" aria-hidden="true"></i></button>
            <ul v-show="!group.label || expanded[groupKey(course, group)]" :id="`${menuId}-${groupKey(course, group)}`" :class="{ nested: group.label }" :aria-label="group.label">
              <li v-for="section in group.items" :key="section.name">
                <a
                  :href="router.resolve(section.to).href"
                  class="course-section"
                  :class="{ selected: isSectionCurrent(course, section.name) }"
                  :aria-current="isSectionCurrent(course, section.name) ? 'page' : undefined"
                  @click="openCourse($event, course, section.to)"
                ><i class="bi" :class="section.icon" aria-hidden="true"></i><span>{{ section.label }}</span></a>
              </li>
            </ul>
          </div>
        </div>
      </li>
    </ul>
    <p v-else-if="!loading && !error" class="course-message">Chưa có khóa học còn hạn.</p>
  </div>
</template>

<style scoped>
.sidebar-my-courses {
  margin: 0 0 10px 15px;
  padding-left: 9px;
  border-left: 1px solid var(--line-strong);
  min-width: 0;
}
.quick-courses {
  list-style: none;
  padding: 0;
  margin: 0;
}
.quick-course {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 8px 6px;
  border-radius: 8px;
  color: var(--text-soft);
  text-decoration: none;
  min-width: 0;
}
.quick-course > i {
  flex-shrink: 0;
  font-size: 14px;
  margin-top: 2px;
  color: var(--text-soft);
}
.quick-course > span {
  display: grid;
  gap: 4px;
  min-width: 0;
  flex: 1;
}
.quick-course .course-title {
  font-size: 14px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.quick-course strong {
  font-weight: 600;
}
.quick-course .course-progress {
  font-weight: 500;
  white-space: nowrap;
}
.quick-course small {
  font-size: var(--learn-text-sm);
  color: var(--text-soft);
}
.quick-course:hover,
.quick-course.selected {
  background: var(--jade-wash);
  color: var(--jade);
}
.quick-course[aria-busy='true'] {
  opacity: 0.65;
  cursor: wait;
}
.quick-course:focus-visible,
.course-section:focus-visible,
.group-toggle:focus-visible,
.course-message button:focus-visible {
  outline: 2px solid var(--jade);
  outline-offset: 2px;
}
.course-sections {
  margin: 2px 0 9px 12px;
  padding: 0 0 0 6px;
  border-left: 1px solid var(--line-strong);
}
.course-group ul { list-style: none; margin: 0; padding: 0; }
.course-group ul.nested { margin: 0 0 6px 12px; padding-left: 6px; border-left: 1px solid var(--line-strong); }
.group-toggle {
  width: 100%;
  border: 0;
  background: none;
  font-family: inherit;
  font-weight: 600;
  text-align: left;
}
.group-toggle .chevron { margin-left: auto; font-size: 11px; }
.group-toggle,
.course-section {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 6px;
  border-radius: 7px;
  color: var(--text-soft);
  font-size: var(--learn-text-sm);
  line-height: 1.5;
  text-decoration: none;
}
.group-toggle i,
.course-section i { flex-shrink: 0; font-size: 14px; }
.group-toggle span,
.course-section span { min-width: 0; overflow-wrap: anywhere; }
.group-toggle:hover,
.course-section:hover,
.course-section.selected { color: var(--jade); background: var(--jade-wash); }
.group-toggle.selected { color: var(--jade); }
.course-section.selected { font-weight: 650; }
.course-message {
  padding: 7px 5px;
  margin: 0;
  color: var(--text-soft);
  font-size: var(--learn-text-sm);
  line-height: 1.6;
}
.course-error {
  color: var(--crimson);
}
.course-message button {
  border: 0;
  background: transparent;
  color: var(--jade);
  text-decoration: underline;
  padding: 2px;
  font: inherit;
}
</style>
