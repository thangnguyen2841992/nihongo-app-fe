<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gameToday } from '@/api/game'
import { useAuthState } from '@/services/authState'
import { closeMilestone, milestones, notePlan, setMilestoneOwner } from '@/services/milestones'
import { todayPlan } from '@/services/studyPlan'
import CelebrationStage from './CelebrationStage.vue'
import MilestoneEmblem from './MilestoneEmblem.vue'

/** Shows finished lessons and goals one after the other: a lesson in the learner's realm colours, a goal in gold. */
const { userEmail } = useAuthState()
const route = useRoute()
// Never over a cultivation test: its clock is running.
const current = computed(() => (route.name === 'trial' ? undefined : milestones.value[0]))

watch(userEmail, setMilestoneOwner, { immediate: true })
watch(todayPlan, notePlan, { immediate: true })
onUnmounted(() => setMilestoneOwner(''))
</script>

<template>
  <CelebrationStage v-if="current" :key="current.id" kicker="Chúc mừng bạn!" :title="current.title" action="Tiếp tục" :realm="current.kind === 'lesson' ? gameToday?.realm?.index ?? 0 : undefined" @close="closeMilestone">
    <template #emblem><MilestoneEmblem :kind="current.kind" /></template>
    <b>{{ current.text }}</b>
  </CelebrationStage>
</template>
