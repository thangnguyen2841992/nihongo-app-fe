<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getCultivation } from '@/api/cultivation'

/** Invites a learner who never took the placement test; a beginner hides it for good on this browser. */
const SKIPPED = 'placement-invite-skipped'
const visible = ref(false)

function skip() {
  localStorage.setItem(SKIPPED, '1')
  visible.value = false
}
onMounted(async () => {
  if (localStorage.getItem(SKIPPED)) return
  try {
    const state = await getCultivation()
    visible.value = state.placementAvailable && !state.placementTaken
  } catch { /* only an invitation: the home page works without it */ }
})
</script>

<template>
  <section v-if="visible" class="study-panel placement-card" aria-labelledby="placement-invite">
    <div>
      <h2 id="placement-invite">Bạn đã biết tiếng Nhật?</h2>
      <p>Trắc linh căn 10–15 phút để được xếp cảnh giới phù hợp, không phải bắt đầu từ Luyện Khí tầng 1.</p>
    </div>
    <div class="study-actions">
      <RouterLink class="study-button" :to="{ name: 'trial', params: { type: 'placement' } }">Trắc linh căn</RouterLink>
      <button type="button" class="study-button ghost placement-skip" @click="skip">Mình mới bắt đầu</button>
    </div>
  </section>
</template>

<style scoped>
.placement-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 24px; margin-top: 16px; }
.placement-card > div:first-child { flex: 1 1 320px; }
.placement-card h2 { margin-bottom: 4px; }
.placement-card p, .placement-card .study-actions { margin: 0; }
</style>
