<script setup lang="ts">
import { computed } from 'vue'
import { vJapaneseReadings } from '@/services/japaneseReadings'

/**
 * Plain Japanese text whose kanji words show hiragana and Hán Việt on hover / tap (v-japanese-readings).
 * The text is escaped and handed to the directive as HTML, because the directive rewrites the element's content.
 * readings=false renders the bare text (for example while the reading itself is the question).
 */
const props = withDefaults(defineProps<{ text: string; readings?: boolean }>(), { readings: true })
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const html = computed(() => props.text.replace(/[&<>"']/g, (c) => ENTITIES[c]!))
</script>

<template>
  <span v-if="props.readings" v-japanese-readings lang="ja" v-html="html"></span>
  <span v-else lang="ja">{{ props.text }}</span>
</template>
