<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { speechSamplePath } from '@/api/cultivation'
import { useJapaneseSpeech } from '@/services/japaneseSpeech'
import { useSpeechInput } from '@/composables/useSpeechInput'

/** Tries the speaker and the microphone before a test starts, so a machine that cannot do it costs no attempt. */
const emit = defineEmits<{ ready: [] }>()
const { speaking, speechError, speechProvider, speakHidden, stopSpeaking } = useJapaneseSpeech()
const mic = useSpeechInput('ja-JP')
const { listening, error: micError } = mic
const played = ref(false)
const heard = ref(false)
const said = ref('')
const done = computed(() => heard.value && !!said.value)

watch(speechProvider, (provider) => { if (provider) played.value = true })
watch(done, (now) => { if (now) { mic.stop(); emit('ready') } })
function record() {
  stopSpeaking()
  said.value = ''
  mic.start((text) => { said.value = text })
}
</script>

<template>
  <div class="oral-check">
    <h2>Thử loa và micro</h2>
    <p v-if="!mic.supported" class="study-error" role="alert">Bài thi có phần nói, mà trình duyệt này chưa nhận dạng được giọng nói. Hãy mở trang này bằng Chrome hoặc Edge. Bạn chưa mất lượt thi.</p>
    <ol v-else>
      <li :class="{ ok: heard }">
        <span>Bấm nghe câu mẫu.</span>
        <button type="button" class="study-button secondary check-play" :disabled="speaking" @click="speakHidden(speechSamplePath)"><i class="bi bi-volume-up-fill" aria-hidden="true"></i>{{ speaking ? 'Đang phát…' : 'Nghe thử' }}</button>
        <button v-if="played && !heard" type="button" class="study-button check-heard" @click="heard = true">Mình nghe rõ</button>
        <i v-if="heard" class="bi bi-check-circle-fill" role="img" aria-label="Loa dùng được"></i>
        <p v-if="speechError" class="study-error" role="alert">{{ speechError }}</p>
      </li>
      <li :class="{ ok: said }">
        <span>Bấm nói rồi đọc: <b lang="ja">こんにちは</b></span>
        <button v-if="!said" type="button" class="study-button secondary check-speak" @click="listening ? mic.stop() : record()"><i class="bi bi-mic-fill" aria-hidden="true"></i>{{ listening ? 'Đang nghe…' : 'Nói thử' }}</button>
        <i v-else class="bi bi-check-circle-fill" role="img" aria-label="Micro dùng được"></i>
        <p v-if="micError" class="study-error" role="alert">{{ micError }}</p>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.oral-check { margin: 18px 0; padding-top: 16px; border-top: 1px solid var(--line); }
.oral-check ol { display: grid; gap: 12px; margin: 0; padding-left: 20px; color: var(--text-body); }
.oral-check li > span { display: inline-block; margin-right: 12px; }
.oral-check li > .study-button { margin: 0 8px 0 0; }
.oral-check li > .bi { color: var(--moss); font-size: 20px; }
.oral-check li p { margin: 8px 0 0; }
.oral-check b { color: var(--text-strong); }
</style>
