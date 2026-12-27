<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { getCultivation, type CultivationState } from '@/api/cultivation'
import { levelPercent, refreshToday } from '@/api/game'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'

/** "Tu luyện": the learner's realm, the way to the next one, and the two tests that can move them. */
const route = useRoute()
const state = ref<CultivationState | null>(null)
const loading = ref(true)
const error = ref('')
/** Sent back here by a trial whose time was over. */
const settled = computed(() => route.query.settled === '1')

const left = computed(() => (state.value ? state.value.realm.nextLevelXp - state.value.realm.levelXp : 0))
const number = (value: number) => value.toLocaleString('vi-VN')
const day = (iso: string) => iso.split('-').reverse().join('/')
const trialRoute = (type: 'tribulation' | 'placement') => ({ name: 'trial', params: { type } })

async function load() {
  loading.value = true
  error.value = ''
  try {
    state.value = await getCultivation()
    if (settled.value) void refreshToday(0).catch(() => {})
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được trang tu luyện.')
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <main class="study-page">
    <header class="study-hero character-art art-han-lap">
      <p class="study-eyebrow">Tu luyện</p>
      <h1>{{ state?.realm.fullName ?? 'Tu luyện' }}</h1>
      <template v-if="state">
        <div class="study-progress realm-progress" aria-hidden="true"><span :style="{ width: `${levelPercent(state.realm)}%` }"></span></div>
        <p>
          {{ number(state.realm.cultivation) }} tu vi ·
          <template v-if="state.realm.perfected">Viên mãn, chờ độ kiếp để lên {{ state.nextRealm }}</template>
          <template v-else-if="!state.realm.nextLevelXp">Bạn đã ở cảnh giới cao nhất</template>
          <template v-else>Còn {{ number(left) }} tu vi nữa để lên tiếp</template>
        </p>
      </template>
      <p v-else>Học đều mỗi ngày để tích tu vi và mở cảnh giới mới.</p>
    </header>

    <p v-if="error" class="study-error" role="alert">{{ error }} <button type="button" @click="load">Thử lại</button></p>
    <div v-if="loading && !state" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải…</div>

    <template v-if="state">
      <p v-if="settled" class="study-feedback" role="status">Bài thi đã hết giờ và được chấm. Câu chưa làm được tính là sai.</p>

      <section v-if="state.active" class="study-panel action" aria-labelledby="trial-active">
        <h2 id="trial-active">{{ state.active.type === 'TRIBULATION' ? 'Thiên kiếp đang dở' : 'Bài trắc linh căn đang dở' }}</h2>
        <p>Bạn đã làm {{ state.active.position }}/{{ state.active.total }} câu. Hết thời gian của bài thì câu chưa làm bị tính là sai.</p>
        <RouterLink class="study-button trial-resume" :to="trialRoute(state.active.type === 'TRIBULATION' ? 'tribulation' : 'placement')">Làm tiếp</RouterLink>
      </section>

      <section v-else-if="state.realm.perfected" class="study-panel action" aria-labelledby="trial-tribulation">
        <h2 id="trial-tribulation">Thiên kiếp</h2>
        <template v-if="state.tribulationReady">
          <p>10 câu, đúng 8 là lên {{ state.nextRealm }}. Câu hỏi lấy từ phần bạn đã học. Mỗi ngày được thử một lần.</p>
          <RouterLink class="study-button tribulation-start" :to="trialRoute('tribulation')"><i class="bi bi-cloud-lightning-fill" aria-hidden="true"></i>Độ thiên kiếp</RouterLink>
        </template>
        <p v-else>Hôm nay bạn đã độ kiếp. Mai bạn được thử lại, tu vi vẫn giữ nguyên và tiếp tục tăng khi bạn học.</p>
      </section>

      <section class="study-panel realms" aria-labelledby="realms">
        <h2 id="realms">Các cảnh giới</h2>
        <ol class="realm-track">
          <li v-for="(name, i) in state.realms" :key="name" :class="{ done: i < state.realm.index, current: i === state.realm.index }"
              :aria-current="i === state.realm.index ? 'step' : undefined">
            <i class="bi" :class="i < state.realm.index ? 'bi-check-circle-fill' : i === state.realm.index ? 'bi-record-circle-fill' : 'bi-circle'" aria-hidden="true"></i>
            <span>{{ name }}</span>
          </li>
        </ol>
        <p v-if="state.nextRealm" class="study-meta">Tu vi tăng cùng XP khi bạn học. Đủ tu vi thì qua một thiên kiếp để mở cảnh giới kế tiếp. Trượt không mất gì.</p>
        <p v-else class="study-meta">Tu vi vẫn tăng cùng XP khi bạn học.</p>
      </section>

      <section v-if="!state.active && (state.placementAvailable || state.placementNextDay)" class="study-panel" aria-labelledby="placement">
        <h2 id="placement">Trắc linh căn</h2>
        <template v-if="state.placementAvailable">
          <p>Đã biết tiếng Nhật? Thi 10–15 phút để được xếp cảnh giới. Kết quả không bao giờ làm bạn tụt xuống.</p>
          <RouterLink class="study-button secondary placement-start" :to="trialRoute('placement')">Trắc linh căn</RouterLink>
        </template>
        <p v-else-if="state.placementNextDay">Bạn đã thi. Thi lại từ {{ day(state.placementNextDay) }}.</p>
      </section>
    </template>
  </main>
</template>

<style scoped>
.study-panel, .study-feedback { margin-top: 16px; }
.realm-progress { max-width: 460px; margin: 12px 0 10px; }
.action { border-color: var(--gold-line); }
.realm-track { display: flex; flex-wrap: wrap; gap: 10px 22px; margin: 0 0 14px; padding: 0; list-style: none; }
.realm-track li { display: inline-flex; align-items: center; gap: 7px; color: var(--text-soft); }
.realm-track .done { color: var(--moss); }
.realm-track .current { color: var(--gold); font-weight: 700; }
</style>
