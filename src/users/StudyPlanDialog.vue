<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { gatewayUrl } from '@/api/authApi'
import { deleteTodayPlan, getMyCourses, saveTodayPlan, type MyCourse } from '@/api/study'
import { apiErrorMessage } from '@/services/apiError'
import { setPlan, todayPlan } from '@/services/studyPlan'

const emit = defineEmits<{ close: [] }>()
interface Book { bookId: number; bookName: string }
interface Lesson { lessonId: number; name: string }
interface Picked { courseId: number; lessonId: number; name: string }
const REMIND_CHOICES = [15, 30, 60, 120]

const courses = ref<MyCourse[]>([])
const courseId = ref<number | null>(null)
const books = ref<Book[]>([])
const bookId = ref<number | null>(null)
const lessons = ref<Lesson[]>([])
const picked = ref<Picked[]>((todayPlan.value?.lessons ?? []).map((l) => ({ courseId: l.courseId, lessonId: l.lessonId, name: l.name })))
const deadline = ref(todayPlan.value?.deadline ?? defaultDeadline())
const remindMinutes = ref(todayPlan.value?.remindMinutes ?? 60)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const dialog = ref<HTMLElement>()

/** Two hours from now, on the next half hour, but not past 23:30. */
function defaultDeadline() {
  const at = new Date(Date.now() + 2 * 3600_000)
  at.setMinutes(at.getMinutes() < 30 ? 30 : 60, 0, 0)
  const end = new Date(); end.setHours(23, 30, 0, 0)
  const value = at > end ? end : at
  return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`
}
const isPicked = (lessonId: number) => picked.value.some((p) => p.lessonId === lessonId)
function toggle(lesson: Lesson) {
  if (courseId.value === null) return
  picked.value = isPicked(lesson.lessonId)
    ? picked.value.filter((p) => p.lessonId !== lesson.lessonId)
    : [...picked.value, { courseId: courseId.value, lessonId: lesson.lessonId, name: lesson.name }]
}
const tooMany = computed(() => picked.value.length > 10)

async function loadCourses() {
  loading.value = true
  try {
    const now = Date.now()
    courses.value = (await getMyCourses()).filter((c) => Date.parse(c.expiredAt) > now)
      .sort((a, b) => Date.parse(b.lastStudiedAt ?? b.enrolledAt) - Date.parse(a.lastStudiedAt ?? a.enrolledAt))
    courseId.value = courses.value[0]?.courseId ?? null
  } catch (e) {
    error.value = apiErrorMessage(e, 'Không tải được khóa học.')
  } finally {
    loading.value = false
  }
}
watch(courseId, async (id) => {
  books.value = []; lessons.value = []; bookId.value = null
  if (id === null) return
  try {
    books.value = (await gatewayUrl.get<Book[]>(`/api/nihongo-user/getBooksByLevel/${id}`)).data
    const course = courses.value.find((c) => c.courseId === id)
    bookId.value = books.value.find((b) => b.bookId === course?.lastBookId)?.bookId ?? books.value[0]?.bookId ?? null
  } catch (e) {
    error.value = apiErrorMessage(e, 'Không tải được giáo trình.')
  }
})
watch(bookId, async (id) => {
  lessons.value = []
  if (id === null) return
  try {
    lessons.value = (await gatewayUrl.get<Lesson[]>('/api/staff/getLessonsByBook', { params: { bookId: id } })).data
  } catch (e) {
    error.value = apiErrorMessage(e, 'Không tải được danh sách bài.')
  }
})

async function save() {
  if (!picked.value.length || tooMany.value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    setPlan(await saveTodayPlan({
      lessons: picked.value.map(({ courseId, lessonId }) => ({ courseId, lessonId })),
      deadline: deadline.value,
      remindMinutes: remindMinutes.value,
    }))
    emit('close')
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa lưu được mục tiêu.')
  } finally {
    saving.value = false
  }
}
async function remove() {
  saving.value = true
  try {
    await deleteTodayPlan()
    setPlan(null)
    emit('close')
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa xóa được mục tiêu.')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void loadCourses()
  dialog.value?.focus()
})
</script>

<template>
  <Teleport to="body">
    <div class="plan-backdrop" @click.self="emit('close')">
      <section ref="dialog" class="plan-dialog" role="dialog" aria-modal="true" aria-labelledby="plan-dialog-title" tabindex="-1" @keydown.esc="emit('close')">
        <header class="plan-dialog-head">
          <h2 id="plan-dialog-title">Mục tiêu hôm nay</h2>
          <button type="button" class="plan-x" aria-label="Đóng" @click="emit('close')"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </header>

        <p v-if="loading" class="plan-hint" role="status">Đang tải khóa học…</p>
        <p v-else-if="!courses.length" class="plan-hint">Bạn chưa có khóa học còn hạn để đặt mục tiêu.</p>
        <template v-else>
          <div class="plan-row stacked">
            <label>Khóa học
              <select v-model="courseId"><option v-for="c in courses" :key="c.courseId" :value="c.courseId">{{ c.courseName }}</option></select>
            </label>
            <label>Giáo trình
              <select v-model="bookId" :disabled="!books.length"><option v-for="b in books" :key="b.bookId" :value="b.bookId">{{ b.bookName }}</option></select>
            </label>
          </div>
          <fieldset class="plan-lessons">
            <legend>Chọn bài sẽ học hôm nay</legend>
            <p v-if="bookId !== null && !lessons.length" class="plan-hint">Đang tải bài…</p>
            <label v-for="lesson in lessons" :key="lesson.lessonId" class="plan-lesson" :class="{ on: isPicked(lesson.lessonId) }">
              <input type="checkbox" :checked="isPicked(lesson.lessonId)" @change="toggle(lesson)" /> <span>{{ lesson.name }}</span>
            </label>
          </fieldset>

          <div v-if="picked.length" class="plan-picked" aria-label="Bài đã chọn">
            <span v-for="p in picked" :key="p.lessonId" class="plan-chip">{{ p.name }}
              <button type="button" :aria-label="`Bỏ ${p.name}`" @click="picked = picked.filter((x) => x.lessonId !== p.lessonId)">×</button>
            </span>
          </div>
          <p v-if="tooMany" class="plan-error" role="alert">Mỗi ngày chọn tối đa 10 bài.</p>

          <div class="plan-row">
            <label>Học xong trước
              <input v-model="deadline" type="time" required />
            </label>
            <label>Bắt đầu nhắc
              <select v-model.number="remindMinutes"><option v-for="m in REMIND_CHOICES" :key="m" :value="m">Trước {{ m < 60 ? `${m} phút` : `${m / 60} giờ` }}</option></select>
            </label>
          </div>
          <p class="plan-hint">Một bài tính là xong khi bạn đã <b>làm đủ kiểm tra từ vựng và ngữ pháp</b> của bài (khóa N3: kiểm tra ngữ pháp) và <b>làm hết bài tập</b> của bài đó. Dòng nhắc chạy trên đầu trang từ lúc bắt đầu nhắc đến giờ hẹn.</p>
        </template>

        <p v-if="error" class="plan-error" role="alert">{{ error }}</p>
        <footer class="plan-dialog-actions">
          <button v-if="todayPlan" type="button" class="plan-btn ghost" :disabled="saving" @click="remove">Xóa mục tiêu</button>
          <button type="button" class="plan-btn secondary" @click="emit('close')">Hủy</button>
          <button type="button" class="plan-btn" :disabled="!picked.length || tooMany || saving || !deadline" @click="save">{{ saving ? 'Đang lưu…' : 'Lưu mục tiêu' }}</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.plan-backdrop { position: fixed; inset: 0; z-index: 1200; display: grid; place-items: center; padding: 16px; background: rgb(3 8 10 / 66%); }
.plan-dialog { display: grid; gap: 16px; width: min(820px, 100%); max-height: calc(100vh - 32px); overflow-y: auto; padding: 26px 28px; border-radius: 14px; background: var(--surface); box-shadow: 0 24px 60px rgb(0 0 0 / 55%); outline: none; }
.plan-dialog-head { display: flex; align-items: center; justify-content: space-between; }
.plan-dialog-head h2 { margin: 0; font-size: 24px; color: var(--text-strong); }
.plan-x { display: grid; place-items: center; width: 32px; height: 32px; border: 0; border-radius: 8px; background: transparent; color: var(--text-soft); }
.plan-x:hover { background: var(--surface-3); }
.plan-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.plan-row label { display: grid; gap: 6px; font-size: 14px; font-weight: 600; color: var(--text-body); }
.plan-row select, .plan-row input { height: 46px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); font-size: 15px; }
.plan-lessons { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start; gap: 6px; max-height: min(420px, 50vh); margin: 0; padding: 10px; overflow-y: auto; border: 1px solid var(--line); border-radius: 10px; }
.plan-lessons legend { float: left; grid-column: 1 / -1; width: 100%; margin: 0 0 4px; font-size: 14px; font-weight: 600; color: var(--text-body); }
.plan-lesson { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 9px; font-size: 15px; cursor: pointer; }
.plan-lesson:hover { background: var(--surface-2); }
.plan-lesson.on { background: var(--jade-wash); color: var(--jade-bright); font-weight: 600; }
.plan-lesson input { flex-shrink: 0; width: 19px; height: 19px; accent-color: var(--jade); }
.plan-picked { display: flex; flex-wrap: wrap; gap: 6px; }
.plan-chip { display: inline-flex; align-items: center; gap: 4px; padding: 5px 6px 5px 12px; border-radius: 999px; background: var(--jade-wash); color: var(--jade-bright); font-size: 14px; font-weight: 600; }
.plan-chip button { width: 20px; height: 20px; border: 0; border-radius: 50%; background: transparent; color: var(--jade); line-height: 1; }
.plan-chip button:hover { background: var(--jade-wash); }
.plan-hint { margin: 0; color: var(--text-soft); font-size: 14px; line-height: 1.5; }
.plan-error { margin: 0; color: var(--crimson); font-size: 13px; font-weight: 600; }
.plan-dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.plan-btn { min-height: 44px; padding: 0 20px; font-size: 15px; border: 1px solid var(--jade); border-radius: 9px; background: var(--jade-fill); color: var(--on-jade); font-weight: 650; }
.plan-btn:disabled { opacity: .55; }
.plan-btn.secondary { background: var(--surface); color: var(--jade); }
.plan-btn.ghost { margin-right: auto; border-color: transparent; background: transparent; color: var(--crimson); }
@media (max-width: 640px) { .plan-row, .plan-lessons { grid-template-columns: minmax(0, 1fr); } .plan-dialog { padding: 20px; } }
.plan-row.stacked { grid-template-columns: minmax(0, 1fr); }
</style>
