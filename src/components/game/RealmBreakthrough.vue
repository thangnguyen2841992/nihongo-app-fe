<script setup lang="ts">
import type { RealmView } from '@/api/cultivation'
import CelebrationStage from './CelebrationStage.vue'
import RealmEmblem from './RealmEmblem.vue'

/** Celebration of a new realm, or of a new stage in it. */
defineProps<{ realm: RealmView; /** Name of the realm just left. */ from?: string }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <CelebrationStage kicker="Đột phá thành công" :title="realm.name" action="Xem kết quả" :realm="realm.index" @close="$emit('close')">
    <template #emblem><RealmEmblem :realm="realm.index" :stage="realm.stage" :size="250" animated /></template>
    <template v-if="from">{{ from }} <i class="bi bi-arrow-right" aria-hidden="true"></i><span class="visually-hidden">lên</span> </template><b>{{ realm.fullName }}</b>
  </CelebrationStage>
</template>
