<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthState } from '@/services/authState'
import { breakthroughs, listenForBreakthroughs, markSeen, nextBreakthrough } from '@/services/breakthroughs'
import { milestones } from '@/services/milestones'
import RealmEmblem from './RealmEmblem.vue'

/** Server-wide congratulation to a learner who reached a new realm or stage: a banner in the colours of that realm. */
const SHOW_MS = 8000
const { userEmail } = useAuthState()
const route = useRoute()
const hovered = ref(false)
// It waits for the end of a cultivation test and of the learner's own full-screen celebration.
const current = computed(() => (route.name === 'trial' || milestones.value.length ? undefined : breakthroughs.value[0]))
let stop: (() => void) | undefined
let timer: ReturnType<typeof setTimeout> | undefined

watch(userEmail, (email) => {
  stop?.()
  stop = email ? listenForBreakthroughs(email) : undefined
}, { immediate: true })
watch([() => current.value?.id, hovered], ([id, paused]) => {
  clearTimeout(timer)
  if (!id) { hovered.value = false; return }
  markSeen(id)
  if (!paused) timer = setTimeout(nextBreakthrough, SHOW_MS)
}, { immediate: true })
onUnmounted(() => { clearTimeout(timer); stop?.() })
</script>

<template>
  <div class="breakthrough-news" role="status" aria-live="polite">
    <Transition name="news" mode="out-in">
      <div v-if="current" :key="current.id" class="news" :data-realm="current.realm" @mouseenter="hovered = true" @mouseleave="hovered = false">
        <RealmEmblem class="news-emblem" :realm="current.realm" :stage="current.stage" :size="64" animated />
        <p><small>Tin vui toàn server</small><span>Chúc mừng <b>{{ current.name }}</b> đột phá <strong>{{ current.title }}</strong>!</span></p>
        <button type="button" aria-label="Đóng tin chúc mừng" @click="nextBreakthrough"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.breakthrough-news { position: fixed; top: 84px; left: 50%; z-index: 1500; width: max-content; max-width: calc(100vw - 24px); transform: translateX(-50%); pointer-events: none; }
.news { position: relative; display: flex; align-items: center; gap: 14px; overflow: hidden; padding: 10px 12px 10px 16px; border: 1px solid var(--realm); border-radius: 16px; background: linear-gradient(100deg, rgb(var(--realm-rgb) / 30%), rgb(var(--realm-rgb) / 8%) 60%), var(--canvas-deep); color: var(--text-strong); box-shadow: 0 0 34px rgb(var(--realm-rgb) / 42%), 0 12px 30px rgb(0 0 0 / 55%); pointer-events: auto; }
.news::after { position: absolute; inset: 0; background: linear-gradient(105deg, transparent 40%, rgb(255 255 255 / 22%) 50%, transparent 60%); content: ''; transform: translateX(-100%); pointer-events: none; }
.news-emblem { flex: none; }
.news p { min-width: 0; margin: 0; font-size: 17px; line-height: 1.4; overflow-wrap: anywhere; }
.news small { display: block; color: var(--realm-light); font-size: 13px; font-weight: 600; }
.news strong { color: var(--realm-light); font-weight: 800; }
.news button { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: 8px; background: transparent; color: var(--text-body); }
.news button:hover { background: rgb(var(--realm-rgb) / 20%); color: var(--text-strong); }
.news button:focus-visible { outline: 2px solid var(--realm-light); }
@media (max-width: 600px) {
  .breakthrough-news { width: calc(100vw - 24px); }
  .news { gap: 10px; padding: 8px 8px 8px 10px; }
  .news p { flex: 1; font-size: 15px; }
  .news-emblem { width: 50px; height: 50px; }
}
@media (prefers-reduced-motion: no-preference) {
  .news::after { animation: news-shine 2.6s ease-out .5s 2; }
  .news-enter-active { transition: transform .5s cubic-bezier(.2, 1.4, .4, 1), opacity .3s; }
  .news-leave-active { transition: transform .3s ease-in, opacity .3s; }
  .news-enter-from, .news-leave-to { opacity: 0; transform: translateY(-40px) scale(.94); }
}
@keyframes news-shine { 45%, 100% { transform: translateX(100%); } }
</style>
