<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getCultivation, type Entrance } from '@/api/cultivation'

/** Invites a learner to the highest entrance test open to them; declining hides it for good on this browser. */
const SKIPPED = 'placement-invite-skipped'
const entrance = ref<Entrance | null>(null)

function skip() {
  localStorage.setItem(SKIPPED, '1')
  entrance.value = null
}
onMounted(async () => {
  if (localStorage.getItem(SKIPPED)) return
  try {
    const state = await getCultivation()
    entrance.value = state.active ? null : state.entrances.filter(test => !test.nextDay).pop() ?? null
  } catch { /* only an invitation: the home page works without it */ }
})
</script>

<template>
  <section v-if="entrance" class="study-panel placement-card" aria-labelledby="placement-invite">
    <div>
      <h2 id="placement-invite">Bạn đã vững {{ entrance.levels.join(' và ') }}?</h2>
      <p>Thi vượt cấp {{ entrance.questions }} câu để vào thẳng {{ entrance.target }}, không phải đi từng cảnh giới.</p>
    </div>
    <div class="study-actions">
      <RouterLink class="study-button" :to="{ name: 'trial', params: { type: 'placement' }, query: { target: entrance.realm } }">Thi vượt cấp</RouterLink>
      <button type="button" class="study-button ghost placement-skip" @click="skip">Để sau</button>
    </div>
  </section>
</template>

<style scoped>
.placement-card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 24px; margin-top: 16px; }
.placement-card > div:first-child { flex: 1 1 320px; }
.placement-card h2 { margin-bottom: 4px; }
.placement-card p, .placement-card .study-actions { margin: 0; }
</style>
