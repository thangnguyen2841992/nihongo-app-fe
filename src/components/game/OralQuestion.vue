<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { trialSpeechPath, type TrialQuestion } from '@/api/cultivation'
import { useJapaneseSpeech } from '@/services/japaneseSpeech'
import { useSpeechInput } from '@/composables/useSpeechInput'

/**
 * A sentence to hear, at most twice, and then to type or say again. Its text is never on screen. What the microphone
 * hears goes into the same box, where the learner can still correct it.
 */
const MAX_PLAYS = 2
const MAX_TAKES = 2

const props = defineProps<{ trialId: string; question: TrialQuestion; locked: boolean }>()
const emit = defineEmits<{ answer: [text: string, spoken: boolean] }>()

const speech = useJapaneseSpeech()
const mic = useSpeechInput('ja-JP')
const { speaking, speechError, speechProvider } = speech
const { listening, interim, error: micError } = mic
const plays = ref(0)
const takes = ref(0)
const typed = ref('')
const said = ref('')
const input = ref<HTMLInputElement | null>(null)
const playsLeft = computed(() => MAX_PLAYS - plays.value)

// Only what was really heard counts: not a sound that failed to load.
watch(speechProvider, (provider) => { if (provider) plays.value++ })

function play() {
  if (props.locked || speaking.value || listening.value || playsLeft.value <= 0) return
  void speech.speakHidden(trialSpeechPath(props.trialId, props.question.index))
}
function record() {
  if (props.locked || takes.value >= MAX_TAKES) return
  speech.stopSpeaking()
  takes.value++
  said.value = ''
  mic.start((text) => { typed.value = said.value = `${said.value}${text}`.trim() })
}
// A microphone that failed or heard nothing does not use up the second try.
watch(listening, (now, was) => { if (was && !now && !said.value) takes.value = Math.max(0, takes.value - 1) })
/** What the learner has given so far: sent when the time runs out. */
function current() {
  const heard = `${said.value}${interim.value}`.trim()
  if (listening.value && heard) return { text: heard, spoken: true }
  const text = typed.value.trim()
  return { text, spoken: !!text && text === said.value } // corrected by hand: typed
}
function submit() {
  const { text, spoken } = current()
  if (text && !props.locked && !listening.value) emit('answer', text, spoken)
}
watch(() => props.locked, (locked) => {
  if (!locked) return
  speech.stopSpeaking()
  mic.abort()
})
onMounted(async () => {
  play()
  await nextTick()
  input.value?.focus()
})
defineExpose({ current })
</script>

<template>
  <div class="oral">
    <button type="button" class="oral-play" :class="{ active: speaking }" :disabled="locked || speaking || listening || playsLeft <= 0" @click="play">
      <i class="bi" :class="speaking ? 'bi-soundwave' : 'bi-volume-up-fill'" aria-hidden="true"></i>
      {{ speaking ? 'Đang phát…' : playsLeft > 0 ? `Nghe (còn ${playsLeft} lượt)` : 'Hết lượt nghe' }}
    </button>
    <p v-if="speechError" class="study-error" role="alert">{{ speechError }}</p>

    <form class="oral-form" @submit.prevent="submit">
      <label for="oral-text">{{ mic.supported ? 'Gõ hoặc bấm nói lại câu bạn nghe được' : 'Gõ lại câu bạn nghe được' }}, kana hay kanji đều được</label>
      <div class="oral-answer">
        <input id="oral-text" ref="input" v-model="typed" type="text" lang="ja" maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false" :disabled="locked" :readonly="listening" />
        <button v-if="listening" type="button" class="study-button secondary oral-stop" @click="mic.stop()"><i class="bi bi-stop-circle-fill" aria-hidden="true"></i>Nói xong</button>
        <button v-else-if="mic.supported && takes < MAX_TAKES" type="button" class="study-button secondary oral-record" :disabled="locked" @click="record">
          <i class="bi bi-mic-fill" aria-hidden="true"></i>{{ takes ? 'Nói lại (1 lần)' : 'Nói' }}
        </button>
      </div>
      <p v-if="listening" role="status">Đang nghe bạn nói… <span lang="ja">{{ said }}{{ interim }}</span></p>
      <p v-else-if="said && typed.trim() === said" class="oral-note" role="status">Máy nghe được như trên. Nếu máy nghe nhầm, bạn sửa lại trong ô được.</p>
      <p v-if="micError" class="study-error" role="alert">{{ micError }}</p>
      <button type="submit" class="study-button oral-submit" :disabled="locked || listening || !typed.trim()">Trả lời</button>
    </form>
  </div>
</template>

<style scoped>
.oral { display: grid; justify-items: start; gap: 14px; margin: 10px 0 16px; }
.oral p { margin: 0; }
.oral-play { display: inline-flex; align-items: center; gap: 10px; min-height: 56px; padding: 10px 22px; border: 1px solid var(--azure); border-radius: 99px; background: var(--azure-fill); color: var(--text-strong); font-size: 17px; font-weight: 700; }
.oral-play:disabled { border-color: var(--line-strong); background: var(--surface-3); color: var(--text-body); }
.oral-play i { font-size: 22px; }
.oral-form { display: grid; justify-items: start; gap: 10px; width: 100%; }
.oral-form label { color: var(--text-body); }
.oral-answer { display: flex; flex-wrap: wrap; gap: 10px; width: 100%; }
.oral-answer .study-button { margin: 0; }
.oral-form input { flex: 1 1 260px; min-width: 0; min-height: 52px; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface-2); color: var(--text-strong); font-size: 20px; }
.oral-note { color: var(--text-soft); font-size: 14px; }
</style>
