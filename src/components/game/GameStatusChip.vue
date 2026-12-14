<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { gameToday, levelPercent, markBadgesSeen, refreshToday, type BadgeView } from '@/api/game'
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
  ? `Chuỗi ${today.value.streak} ngày, cấp ${today.value.level}, ${doneQuests.value}/${today.value.quests.length} nhiệm vụ hôm nay`
  : 'Góc thi đua')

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
    <span class="level">
      <span class="level-text">Lv {{ today?.level ?? 1 }}</span>
      <span class="level-bar" aria-hidden="true"><span :style="{ width: `${today ? levelPercent(today) : 0}%` }"></span></span>
    </span>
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
.game-chip { display: inline-flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px; border: 1px solid #ffd9a8; border-radius: 999px; background: linear-gradient(180deg, #fffaf2, #fff3e0); color: #6b3d00; font-size: 14px; font-weight: 700; text-decoration: none; white-space: nowrap; }
.game-chip:hover { border-color: #ffb257; color: #4a2a00; }
.game-chip:focus-visible { outline: 3px solid rgb(255 150 30 / 45%); outline-offset: 2px; }
.streak { display: inline-flex; align-items: center; gap: 3px; color: #e8590c; }
.streak.cold { color: #a3a3a3; }
.freeze { display: inline-flex; align-items: center; gap: 2px; color: #1c7ed6; }
.level { display: inline-flex; flex-direction: column; gap: 2px; line-height: 1; }
.level-text { font-size: 12px; color: #6b3d00; }
.level-bar { display: block; width: 46px; height: 4px; border-radius: 4px; background: #ffe2b8; overflow: hidden; }
.level-bar span { display: block; height: 100%; background: #f08c00; border-radius: inherit; }
.event { display: inline-flex; align-items: center; gap: 2px; padding: 1px 6px; border-radius: 999px; background: #ffdeeb; color: #c2255c; font-size: 12px; }
.toast-link { align-self: center; color: #c2410c; font-weight: 700; }
.quests { display: inline-flex; align-items: center; gap: 3px; color: #8a5a00; font-size: 13px; }
.quests.done { color: #2b8a3e; }
.game-toasts { position: fixed; top: 76px; right: 18px; z-index: 2000; display: grid; gap: 10px; width: min(360px, calc(100vw - 36px)); }
.game-toast { display: grid; grid-template-columns: auto 1fr auto auto; gap: 12px; align-items: start; padding: 14px 16px; border: 1px solid #ffd9a8; border-radius: 14px; background: #fff; box-shadow: 0 10px 30px rgb(80 40 0 / 18%); animation: toast-in .25s ease-out; }
.game-toast > i { font-size: 26px; color: #f08c00; }
.game-toast strong { display: block; color: #4a2a00; font-size: 15px; }
.game-toast p { margin: 2px 0 0; color: #6b5a45; font-size: 13px; line-height: 1.45; }
.game-toast button { border: 0; background: transparent; color: #8a7a65; }
@keyframes toast-in { from { transform: translateY(-12px); opacity: 0; } }
@media (max-width: 720px) { .level, .quests { display: none; } .game-chip { gap: 6px; padding: 0 10px; } }
@media (prefers-reduced-motion: reduce) { .game-toast { animation: none; } }
</style>
