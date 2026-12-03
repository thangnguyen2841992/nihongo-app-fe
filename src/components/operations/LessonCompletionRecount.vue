<script setup lang="ts">
import { ref } from 'vue'
import { writeFeature, featureError } from '@/services/additionalFeatures'

/** Admin: remove every learner's "Học xong" ticks and tick again from passed lesson quizzes (≥ 50%). */
interface Result { backupTable: string; backedUp: number; removed: number; ticked: number; learners: number }
const CONFIRMATION = 'XOA TOAN BO'
const confirm = ref(''), busy = ref(false), error = ref(''), result = ref<Result | null>(null)

async function run() {
  if (busy.value || confirm.value !== CONFIRMATION) return
  busy.value = true
  error.value = ''
  result.value = null
  try {
    result.value = await writeFeature<Result>('/api/nihongo-user/admin/lesson-completions/recount', { confirm: confirm.value })
    confirm.value = ''
  } catch (cause) {
    error.value = featureError(cause)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="ops-panel">
    <h2>Tính lại "Học xong" cho mọi học viên</h2>
    <p class="ops-muted">
      Sao lưu bảng lesson_completion, xóa toàn bộ dấu "Học xong" của mọi tài khoản, rồi chỉ đánh dấu lại các bài mà học viên
      đã làm đủ câu bài kiểm tra của bài và đạt từ 50% (N4: từ vựng + ngữ pháp, N3: ngữ pháp). Dấu tự tick của bài không có
      bài kiểm tra sẽ mất (vẫn còn trong bảng sao lưu).
    </p>
    <label>Gõ <strong>{{ CONFIRMATION }}</strong> để xác nhận<input v-model="confirm" autocomplete="off"></label>
    <button class="ops-button" :disabled="busy || confirm !== CONFIRMATION" @click="run">
      {{ busy ? 'Đang tính lại…' : 'Xóa và tính lại' }}
    </button>
    <p v-if="error" class="ops-error" role="alert">{{ error }}</p>
    <p v-if="result" class="ops-success" role="status">
      Đã xóa {{ result.removed }} dấu cũ (sao lưu ở bảng {{ result.backupTable }}, {{ result.backedUp }} dòng).
      Đánh dấu lại {{ result.ticked }} bài cho {{ result.learners }} học viên.
    </p>
  </section>
</template>
