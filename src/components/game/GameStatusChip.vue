<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gameToday, levelPercent, markBadgesSeen, refreshToday, type BadgeView } from '@/api/game'
import { realmLabel } from '@/api/cultivation'
import RealmEmblem from './RealmEmblem.vue'
import { connectAuthenticatedRealtime } from '@/services/authenticatedRealtime'

/**
 * Streak and level in the learner navbar. Loading it is what applies streak freezes and grants finished quests and
 * new badges on the server, so it also announces them (one toast at a time).
 */
const route = useRoute()
const toasts = ref<{ id: number; icon: string; title: string; text: string }[]>([])
let nextId = 1
let timer: ReturnType<typeof setTimeout> | undefined
let disposed = false

const today = gameToday
const doneQuests = computed(() => today.value?.quests.filter((q) => q.done).length ?? 0)
const label = computed(() => today.value
  ? `Chuỗi ${today.value.streak} ngày, ${today.value.realm?.fullName ?? `cấp ${today.value.level}`}, ${doneQuests.value}/${today.value.quests.length} nhiệm vụ hôm nay${today.value.tribulationReady ? ', có thể độ thiên kiếp' : ''}${today.value.stageReady ? ', có thể kiểm tra lên tiểu cảnh giới' : ''}`
  : 'Góc thi đua')

// The learner pages take the colours of the learner's realm (realm-theme.css).
// The last one is remembered, so a reload does not flash the first realm's colours.
const THEME = 'realm-theme'
watch(today, (status) => {
  if (status) {
    if (status.realm) localStorage.setItem(THEME, String(status.realm.index))
    else localStorage.removeItem(THEME)
  }
  const index = status ? status.realm?.index : localStorage.getItem(THEME)
  if (index === undefined || index === null) delete document.documentElement.dataset.realm
  else document.documentElement.dataset.realm = String(index)
}, { immediate: true })
onBeforeUnmount(() => { delete document.documentElement.dataset.realm })

function toast(icon: string, title: string, text: string) {
  toasts.value = [...toasts.value, { id: nextId++, icon, title, text }]
  scheduleDismiss()
}
function scheduleDismiss() {
  clearTimeout(timer)
  if (toasts.value.length) timer = setTimeout(() => { toasts.value = toasts.value.slice(1); scheduleDismiss() }, 5000)
}
function dismiss(id: number) {
  toasts.value = toasts.value.filter((t) => t.id !== id)
  scheduleDismiss()
}

async function load(maxAgeMs: number) {
  try {
    const status = await refreshToday(maxAgeMs)
    if (disposed) return
    if (status.freezesUsed > 0)
      toast('bi-snow', 'Đã dùng băng giữ chuỗi', `${status.freezesUsed} băng đã giữ chuỗi ${status.streak} ngày của bạn.`)
    if (status.freezeEarned)
      toast('bi-snow2', 'Nhận 1 băng giữ chuỗi', `Chuỗi ${status.streak} ngày! Băng sẽ tự giữ chuỗi nếu bạn lỡ một ngày.`)
    announce(status.newBadges)
  } catch {
    // The chip is a bonus: the app works without it.
  }
}
function announce(badges: BadgeView[]) {
  if (!badges.length) return
  for (const badge of badges) toast(badge.icon, `Huy hiệu mới: ${badge.title}`, badge.description)
  // Mark them shown; the local copy no longer lists them so they are not announced again.
  if (gameToday.value) gameToday.value = { ...gameToday.value, newBadges: [], freezesUsed: 0, freezeEarned: false }
  void markBadgesSeen().catch(() => {})
}

// Duel invitations from friends arrive on the shared socket.
interface Invite { type?: string; duelId?: string; courseId?: number; from?: string }
let stopRealtime: (() => void) | undefined
onMounted(() => {
  void load(0)
  stopRealtime = connectAuthenticatedRealtime('/api/nihongo-user/wallets/ws', (subscribe) => {
    subscribe('/user/queue/duel', (message) => {
      try {
        const notice = JSON.parse(message.body) as Invite
        if (notice.type === 'INVITE' && notice.duelId && notice.courseId) {
          toast('bi-lightning-charge-fill', `${notice.from || 'Một người bạn'} mời bạn đấu 1–1`, 'Mở trang Bạn bè để vào trận.')
        }
      } catch { /* not ours */ }
    })
  }, () => {})
})
onBeforeUnmount(() => stopRealtime?.())
// Coming back to the app or moving between pages refreshes it, at most once a minute.
watch(() => route.fullPath, () => void load(60_000))
const onVisible = () => { if (!document.hidden) void load(60_000) }
document.addEventListener('visibilitychange', onVisible)
onBeforeUnmount(() => {
  disposed = true
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', onVisible)
})
</script>

<template>
  <RouterLink to="/user/game" class="game-chip" :aria-label="label" :title="label">
    <span class="streak" :class="{ cold: !today?.activeToday }">
      <i class="bi bi-fire" aria-hidden="true"></i>{{ today?.streak ?? 0 }}
    </span>
    <span v-if="today && today.freezes > 0" class="freeze" :title="`${today.freezes} băng giữ chuỗi`">
      <i class="bi bi-snow" aria-hidden="true"></i>{{ today.freezes }}
    </span>
    <RealmEmblem v-if="today?.realm" class="chip-emblem" :realm="today.realm.index" :size="28" />
    <span class="level">
      <span class="level-text">{{ realmLabel(today ?? { level: 1 }) }}</span>
      <span class="level-bar" aria-hidden="true"><span :style="{ width: `${today ? levelPercent(today.realm ?? today) : 0}%` }"></span></span>
    </span>
    <span v-if="today?.tribulationReady" class="tribulation-dot" title="Có thể độ thiên kiếp"><i class="bi bi-cloud-lightning-fill" aria-hidden="true"></i></span>
    <span v-else-if="today?.stageReady" class="tribulation-dot" title="Có thể kiểm tra lên tiểu cảnh giới"><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i></span>
    <span v-if="today?.event?.active" class="event" :title="`${today.event.title}: XP x${today.event.multiplier}`"><i class="bi" :class="today.event.icon" aria-hidden="true"></i>x{{ today.event.multiplier }}</span>
    <span v-if="today" class="quests" :class="{ done: today.allQuestsDone }">
      <i class="bi" :class="today.allQuestsDone ? 'bi-check2-circle' : 'bi-list-check'" aria-hidden="true"></i>{{ doneQuests }}/{{ today.quests.length }}
    </span>
  </RouterLink>

  <Teleport to="body">
    <div class="game-toasts" aria-live="polite">
      <div v-for="item in toasts.slice(0, 3)" :key="item.id" class="game-toast" role="status">
        <i class="bi" :class="item.icon" aria-hidden="true"></i>
        <div>
          <strong>{{ item.title }}</strong>
          <p>{{ item.text }}</p>
        </div>
        <RouterLink v-if="item.icon === 'bi-lightning-charge-fill'" class="toast-link" to="/user/friends" @click="dismiss(item.id)">Xem</RouterLink>
        <button type="button" aria-label="Đóng" @click="dismiss(item.id)"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.game-chip { display: inline-flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px; border: 1px solid var(--gold-line); border-radius: 999px; background: linear-gradient(180deg, var(--gold-wash), var(--gold-wash)); color: var(--gold); font-size: 14px; font-weight: 700; text-decoration: none; white-space: nowrap; }
.game-chip:hover { border-color: var(--gold); color: var(--gold); }
.game-chip:focus-visible { outline: 3px solid rgb(var(--gold-rgb) / 55%); outline-offset: 2px; }
.streak { display: inline-flex; align-items: center; gap: 3px; color: var(--gold); }
.streak.cold { color: var(--text-soft); }
.freeze { display: inline-flex; align-items: center; gap: 2px; color: var(--azure); }
.chip-emblem { margin: 0 -4px; }
.level { display: inline-flex; flex-direction: column; gap: 2px; line-height: 1; }
.level-text { font-size: 12px; color: var(--gold); }
.tribulation-dot { color: var(--azure); }
.level-bar { display: block; width: 100%; min-width: 46px; height: 4px; border-radius: 4px; background: var(--gold-wash); overflow: hidden; }
.level-bar span { display: block; height: 100%; background: var(--gold-fill); border-radius: inherit; }
.event { display: inline-flex; align-items: center; gap: 2px; padding: 1px 6px; border-radius: 999px; background: var(--rose-wash); color: var(--rose); font-size: 12px; }
.toast-link { align-self: center; color: var(--crimson); font-weight: 700; }
.quests { display: inline-flex; align-items: center; gap: 3px; color: var(--gold); font-size: 13px; }
.quests.done { color: var(--moss); }
.game-toasts { position: fixed; top: 76px; right: 18px; z-index: 2000; display: grid; gap: 10px; width: min(360px, calc(100vw - 36px)); }
.game-toast { display: grid; grid-template-columns: auto 1fr auto auto; gap: 12px; align-items: start; padding: 14px 16px; border: 1px solid var(--gold-line); border-radius: 14px; background: var(--surface); box-shadow: 0 10px 30px rgb(0 0 0 / 54%); animation: toast-in .25s ease-out; }
.game-toast > i { font-size: 26px; color: var(--gold); }
.game-toast strong { display: block; color: var(--gold); font-size: 15px; }
.game-toast p { margin: 2px 0 0; color: var(--gold); font-size: 13px; line-height: 1.45; }
.game-toast button { border: 0; background: transparent; color: var(--gold); }
@keyframes toast-in { from { transform: translateY(-12px); opacity: 0; } }
/* Realm names are long: leave room for the search box. */
@media (min-width: 721px) and (max-width: 1200px) { .quests, .freeze { display: none; } }
@media (min-width: 769px) and (max-width: 900px) { .event { display: none; } }
@media (max-width: 720px) { .level, .quests { display: none; } .game-chip { gap: 6px; padding: 0 10px; } }
@media (max-width: 480px) { .freeze { display: none; } }
@media (prefers-reduced-motion: reduce) { .game-toast { animation: none; } }
</style>
