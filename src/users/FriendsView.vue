<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getMyCourses, type MyCourse } from '@/api/study'
import {
  acceptFriend, addFriend, createDuel, frameClass, frameRealm, gameToday, getFriends, lastActiveLabel, normalizeCode, removeFriend,
  type Friends, type FriendView,
} from '@/api/game'
import { realmLabel } from '@/api/cultivation'
import RealmEmblem from '@/components/game/RealmEmblem.vue'
import RealmFrame from '@/components/game/RealmFrame.vue'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'

/** Friends: share your code, accept requests, see how friends study this week, invite one to a duel. */
const router = useRouter()
const data = ref<Friends | null>(null)
const courses = ref<MyCourse[]>([])
const loading = ref(true)
const error = ref('')
const code = ref('')
const busy = ref(false)
const copied = ref(false)
const inviting = ref<number | null>(null)
const course = ref<number | null>(null)
const today = computed(() => gameToday.value?.day ?? new Date().toISOString().slice(0, 10))

async function load() {
  loading.value = true
  error.value = ''
  try {
    data.value = await getFriends()
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được danh sách bạn bè.')
  } finally {
    loading.value = false
  }
  try {
    courses.value = (await getMyCourses()).filter((c) => Date.parse(c.expiredAt) > Date.now())
    course.value = courses.value[0]?.courseId ?? null
  } catch { /* inviting needs a course; the rest works without */ }
}
async function run(action: () => Promise<Friends>, fallback: string) {
  busy.value = true
  error.value = ''
  try { data.value = await action() } catch (e) { error.value = apiErrorMessage(e, fallback) } finally { busy.value = false }
}
function add() {
  const value = normalizeCode(code.value)
  if (value.length < 6) { error.value = 'Mã kết bạn gồm 6 ký tự.'; return }
  void run(() => addFriend(value), 'Chưa gửi được lời mời.').then(() => { if (!error.value) code.value = '' })
}
async function copy() {
  if (!data.value) return
  try { await navigator.clipboard.writeText(data.value.myCode); copied.value = true; setTimeout(() => { copied.value = false }, 1500) } catch { /* visible anyway */ }
}
async function invite(friend: FriendView) {
  if (!course.value) { error.value = 'Bạn cần một khóa học còn hạn để mời đấu.'; return }
  inviting.value = friend.id
  error.value = ''
  try {
    const duel = await createDuel(course.value, 'VOCABULARY', friend.id)
    await router.push({ name: 'course-duel', params: { courseId: course.value }, query: { open: duel.id } })
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa mời được. Hai bạn cần học cùng một khóa.')
  } finally {
    inviting.value = null
  }
}
onMounted(load)
</script>

<template>
  <main class="study-page friends-page">
    <header class="study-hero friends-hero character-art art-tu-linh">
      <p class="study-eyebrow">Bạn bè</p>
      <h1>Học cùng bạn bè</h1>
      <p>Gửi mã kết bạn cho bạn học. Bạn bè thấy cảnh giới và XP tuần của nhau, và có thể mời nhau đấu 1–1 chỉ với một nút bấm.</p>
      <div v-if="data" class="my-code">
        <span>Mã kết bạn của bạn</span>
        <button type="button" class="code" :aria-label="`Mã ${data.myCode}, bấm để sao chép`" @click="copy">{{ data.myCode }}</button>
        <small>{{ copied ? 'Đã sao chép!' : 'Bấm để sao chép' }}</small>
      </div>
    </header>

    <p v-if="error" class="study-error" role="alert">{{ error }}</p>
    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải…</section>

    <div v-if="data" class="friends-grid">
      <div class="column">
        <section class="study-panel" aria-labelledby="add-title">
          <h2 id="add-title">Thêm bạn</h2>
          <form class="add-form" @submit.prevent="add">
            <label class="visually-hidden" for="friend-code">Mã kết bạn</label>
            <input id="friend-code" v-model="code" maxlength="8" autocomplete="off" placeholder="Nhập mã, VD: Q7K2MX" @input="code = normalizeCode(code)" />
            <button class="study-button" type="submit" :disabled="busy">Gửi lời mời</button>
          </form>
        </section>

        <section v-if="data.invites.length" class="study-panel invites" aria-labelledby="invites-title">
          <h2 id="invites-title"><i class="bi bi-lightning-charge-fill" aria-hidden="true"></i> Lời mời đấu</h2>
          <ul class="plain-list">
            <li v-for="invite in data.invites" :key="invite.duelId">
              <span><b>{{ invite.from }}</b> mời bạn đấu 1–1</span>
              <RouterLink class="study-button" :to="{ name: 'course-duel', params: { courseId: invite.courseId }, query: { join: invite.code } }">Vào đấu</RouterLink>
            </li>
          </ul>
        </section>

        <section v-if="data.incoming.length || data.outgoing.length" class="study-panel" aria-labelledby="requests-title">
          <h2 id="requests-title">Lời mời kết bạn</h2>
          <ul class="plain-list">
            <li v-for="r in data.incoming" :key="r.id">
              <span><b>{{ r.name }}</b><span v-if="r.title" class="game-title-tag">{{ r.title }}</span> muốn kết bạn</span>
              <span class="actions">
                <button class="study-button" type="button" :disabled="busy" @click="run(() => acceptFriend(r.id), 'Chưa đồng ý được.')">Đồng ý</button>
                <button class="study-button secondary" type="button" :disabled="busy" @click="run(() => removeFriend(r.id), 'Chưa từ chối được.')">Từ chối</button>
              </span>
            </li>
            <li v-for="r in data.outgoing" :key="r.id">
              <span>Đã mời <b>{{ r.name }}</b> · chờ đồng ý</span>
              <button class="study-button ghost" type="button" :disabled="busy" @click="run(() => removeFriend(r.id), 'Chưa hủy được.')">Hủy</button>
            </li>
          </ul>
        </section>
      </div>

      <section class="study-panel" aria-labelledby="list-title">
        <div class="study-section-heading">
          <div><h2 id="list-title">Bạn bè ({{ data.friends.length }})</h2><p>Xếp theo XP tuần này.</p></div>
          <label v-if="courses.length > 1" class="course-pick">Đấu trong khóa
            <select v-model="course"><option v-for="c in courses" :key="c.courseId" :value="c.courseId">{{ c.courseName }}</option></select>
          </label>
        </div>
        <p v-if="!data.friends.length" class="study-empty">Chưa có bạn nào. Gửi mã của bạn cho bạn học để bắt đầu!</p>
        <ul class="friend-list">
          <li v-for="(f, i) in data.friends" :key="f.id">
            <span class="rank">{{ i + 1 }}</span>
            <span class="avatar" :class="[frameClass(f.frame), { 'realm-framed': frameRealm(f) }]" aria-hidden="true">{{ f.name.charAt(0) }}<RealmFrame v-if="frameRealm(f)" :realm="frameRealm(f)!.index" :stage="frameRealm(f)!.stage" :size="40" /></span>
            <span class="who">
              <b>{{ f.name }}</b><span v-if="f.title" class="game-title-tag">{{ f.title }}</span>
              <small><RealmEmblem v-if="f.realm" class="friend-emblem" :realm="f.realm.index" :size="22" /> {{ realmLabel(f) }} · {{ f.weekXp }} XP tuần này · <span :class="{ active: f.activeToday }">{{ lastActiveLabel(today, f.lastActive) }}</span></small>
            </span>
            <span class="actions">
              <button class="study-button" type="button" :disabled="inviting !== null" @click="invite(f)"><i class="bi bi-people" aria-hidden="true"></i> {{ inviting === f.id ? 'Đang mời…' : 'Mời đấu' }}</button>
              <button class="study-button ghost" type="button" :disabled="busy" :aria-label="`Hủy kết bạn với ${f.name}`" @click="run(() => removeFriend(f.id), 'Chưa hủy kết bạn được.')"><i class="bi bi-person-dash" aria-hidden="true"></i></button>
            </span>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>

<style scoped>
.my-code { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 14px; }
.my-code > span { color: var(--moss); font-weight: 700; }
.my-code .code { padding: 6px 18px; border: 2px dashed var(--moss); border-radius: 12px; background: var(--moss-wash); color: var(--moss); font: 800 26px/1.1 ui-monospace, monospace; letter-spacing: 6px; cursor: copy; }
.my-code small { color: var(--text-soft); }
.friends-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 16px; margin-top: 18px; align-items: start; }
.column { display: grid; gap: 16px; }
.add-form { display: flex; gap: 8px; }
.add-form input { flex: 1; min-width: 0; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 8px; font: 700 18px ui-monospace, monospace; letter-spacing: 3px; text-transform: uppercase; }
.plain-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.plain-list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.actions { display: inline-flex; gap: 6px; }
.invites { border-color: var(--gold); background: var(--gold-wash); }
.course-pick { display: grid; gap: 4px; font-size: 13px; color: var(--text-soft); }
.friend-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.friend-list li { display: grid; grid-template-columns: 26px auto 1fr auto; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; }
.rank { color: var(--text-soft); text-align: center; font-variant-numeric: tabular-nums; }
.avatar { display: grid; place-items: center; width: 40px; height: 40px; margin: 12px 16px; border-radius: 50%; background: var(--jade-fill); color: var(--on-jade); font-weight: 700; }
.who { display: grid; gap: 2px; min-width: 0; }
.who small { color: var(--text-soft); }
.who .active { color: var(--moss); font-weight: 700; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 1100px) { .friends-grid { grid-template-columns: minmax(0, 1fr); } .friend-list li { grid-template-columns: auto 1fr; } .friend-list .rank { display: none; } .friend-list .actions { grid-column: 1 / -1; } }
.friend-emblem { margin: -4px 0; vertical-align: middle; }
</style>
