<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { getMyCourses, type MyCourse } from '@/api/study'
import {
  gameToday, getBoss, getGameProfile, getLeague, levelPercent, outcomeMessage, refreshToday, streakLabel,
  dateRange, daysUntil, type BossState, type GameProfile, type LeagueBoard, type QuestView,
} from '@/api/game'
import { realmHint } from '@/api/cultivation'
import RealmEmblem from '@/components/game/RealmEmblem.vue'
import { apiErrorMessage } from '@/services/apiError'
import './studyPages.css'

/** "Góc thi đua": today's quests, level and streak, the weekly league, the weekly boss and every badge. */
const today = gameToday
const profile = ref<GameProfile | null>(null)
const league = ref<LeagueBoard | null>(null)
const boss = ref<BossState | null>(null)
const course = ref<MyCourse | null>(null)
const loading = ref(true)
const error = ref('')
const leagueError = ref('')

const earned = computed(() => profile.value?.badges.filter((b) => b.earned) ?? [])
const locked = computed(() => profile.value?.badges.filter((b) => !b.earned) ?? [])

async function load() {
  loading.value = true
  error.value = ''
  try {
    await refreshToday(0)
    profile.value = await getGameProfile()
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được góc thi đua. Hãy thử lại.')
  } finally {
    loading.value = false
  }
  void getLeague().then((b) => { league.value = b }).catch((e) => { leagueError.value = apiErrorMessage(e, 'Chưa tải được giải đấu.') })
  void getBoss().then((b) => { boss.value = b }).catch(() => {})
  void getMyCourses().then((list) => {
    const active = list.filter((c) => Date.parse(c.expiredAt) > Date.now())
      .sort((a, b) => (Date.parse(b.lastStudiedAt || b.enrolledAt) || 0) - (Date.parse(a.lastStudiedAt || a.enrolledAt) || 0))
    course.value = active[0] ?? null
  }).catch(() => {})
}
onMounted(load)

/** Where to go to make progress on a quest (null when it has no single place). */
function questLink(quest: QuestView): RouteLocationRaw | null {
  const params = course.value ? { courseId: course.value.courseId } : null
  switch (quest.code) {
    case 'CARDS': return '/user/review'
    case 'WRONG': return { path: '/user/review', query: { tab: 'wrong' } }
    case 'LESSON': return '/user/my-courses'
    case 'WORD_GAME': return params ? { name: 'course-word-game', params } : '/user/my-courses'
    case 'AI_LINES': return params ? { name: 'course-ai-conversation', params } : '/user/my-courses'
    case 'SHADOWING': return params ? { name: 'course-shadowing', params } : '/user/my-courses'
    default: return null
  }
}
function questPercent(quest: QuestView) {
  return Math.round((Math.min(quest.progress, quest.target) / quest.target) * 100)
}
const zoneLabel = { PROMOTE: 'Vùng thăng hạng', STAY: '', DEMOTE: 'Vùng xuống hạng' } as const
</script>

<template>
  <main class="study-page hub">
    <header class="study-hero hub-hero character-art art-nguyen-dao">
      <p class="study-eyebrow">Góc thi đua</p>
      <h1>Học mỗi ngày, lên cấp mỗi tuần</h1>
      <p>Hoàn thành nhiệm vụ hằng ngày, giữ chuỗi học, đánh bại Boss tuần và leo hạng trong giải đấu cùng các bạn học.</p>
      <div v-if="today" class="hero-stats">
        <component :is="today.realm ? 'RouterLink' : 'div'" class="stat realm-stat" :to="today.realm ? '/user/cultivation' : undefined">
          <span class="stat-label">{{ today.realm ? 'Cảnh giới' : 'Cấp độ' }}</span>
          <strong><RealmEmblem v-if="today.realm" class="stat-emblem" :realm="today.realm.index" :size="34" />{{ today.realm?.fullName ?? `Lv ${today.level}` }}</strong>
          <span class="study-progress"><span :style="{ width: `${levelPercent(today.realm ?? today)}%` }"></span></span>
          <small>{{ realmHint(today) }} · tổng {{ today.totalXp }} XP</small>
        </component>
        <div class="stat">
          <span class="stat-label">Chuỗi học</span>
          <strong :class="{ cold: !today.activeToday }"><i class="bi bi-fire" aria-hidden="true"></i> {{ streakLabel(today.streak) }}</strong>
          <small>Dài nhất: {{ today.longestStreak }} ngày<template v-if="!today.activeToday"> · Học hôm nay để giữ chuỗi!</template></small>
        </div>
        <div class="stat">
          <span class="stat-label">Băng giữ chuỗi</span>
          <strong class="freeze"><i v-for="n in today.maxFreezes" :key="n" class="bi" :class="n <= today.freezes ? 'bi-snow' : 'bi-circle'" aria-hidden="true"></i> {{ today.freezes }}/{{ today.maxFreezes }}</strong>
          <small>Cứ 7 ngày liên tiếp nhận 1 băng. Lỡ một ngày, băng tự giữ chuỗi cho bạn.</small>
        </div>
        <div class="stat">
          <span class="stat-label">Hôm nay</span>
          <strong>+{{ today.xpToday }} XP</strong>
          <small>{{ today.quests.filter((q) => q.done).length }}/{{ today.quests.length }} nhiệm vụ</small>
        </div>
      </div>
    </header>

    <section v-if="loading && !today" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải…</section>
    <p v-if="error" class="study-error" role="alert">{{ error }} <button type="button" @click="load">Thử lại</button></p>

    <div v-if="today" class="hub-grid">
      <div class="hub-column">
      <section class="study-panel" aria-labelledby="quests-title">
        <div class="study-section-heading">
          <div><h2 id="quests-title">Nhiệm vụ hôm nay</h2><p>Mỗi nhiệm vụ +10 XP, xong cả ba thêm +20 XP. Nhiệm vụ đổi mỗi ngày.</p></div>
          <span v-if="today.allQuestsDone" class="study-badge success"><i class="bi bi-check2-all" aria-hidden="true"></i> Đã xong</span>
        </div>
        <ul class="quest-list">
          <li v-for="quest in today.quests" :key="quest.code" class="quest" :class="{ done: quest.done }">
            <i class="bi quest-icon" :class="quest.done ? 'bi-check-circle-fill' : quest.icon" aria-hidden="true"></i>
            <div class="quest-body">
              <strong>{{ quest.title }}</strong>
              <span class="study-progress" role="progressbar" :aria-valuenow="quest.progress" aria-valuemin="0" :aria-valuemax="quest.target"><span :style="{ width: `${questPercent(quest)}%` }"></span></span>
              <small>{{ quest.progress }}/{{ quest.target }} · +{{ quest.xp }} XP</small>
            </div>
            <RouterLink v-if="!quest.done && questLink(quest)" class="study-button secondary" :to="questLink(quest)!">Làm ngay</RouterLink>
          </li>
        </ul>
      </section>

      <section class="study-panel league" aria-labelledby="league-title">
        <div class="study-section-heading">
          <div>
            <h2 id="league-title">Giải đấu tuần</h2>
            <p v-if="league">Hạng <b>{{ league.tierName }}</b> · còn {{ league.daysLeft }} ngày · top {{ league.promote }} được thăng hạng</p>
          </div>
          <i v-if="league" class="bi league-icon" :class="league.tierIcon" aria-hidden="true"></i>
        </div>
        <p v-if="leagueError" class="study-error">{{ leagueError }}</p>
        <template v-if="league">
          <p class="league-outcome">{{ outcomeMessage(league) }}</p>
          <ol class="tier-track" aria-label="Các hạng">
            <li v-for="(name, i) in league.tiers" :key="name" :class="{ current: i === league.tier, passed: i < league.tier }">{{ name }}</li>
          </ol>
          <ol class="league-table">
            <li v-for="entry in league.entries" :key="`${entry.rank}-${entry.displayName}-${entry.me}`" :class="[entry.zone.toLowerCase(), { me: entry.me }]">
              <span class="rank">{{ entry.rank }}</span>
              <span class="name">{{ entry.displayName }}<span v-if="entry.title" class="game-title-tag">{{ entry.title }}</span></span>
              <span v-if="zoneLabel[entry.zone]" class="zone" :title="zoneLabel[entry.zone]"><i class="bi" :class="entry.zone === 'PROMOTE' ? 'bi-arrow-up-circle-fill' : 'bi-arrow-down-circle-fill'" aria-hidden="true"></i><span class="visually-hidden">{{ zoneLabel[entry.zone] }}</span></span>
              <span class="xp">{{ entry.xp }} XP</span>
            </li>
          </ol>
          <p class="study-meta">Mọi XP bạn kiếm trong tuần (thẻ ôn, bài tập, game, hội thoại AI…) đều được tính.</p>
        </template>
      </section>
      </div>

      <div class="hub-column">
      <section v-if="today.event" class="study-panel event-card" :class="{ active: today.event.active }" aria-labelledby="event-title">
        <p class="event-when">{{ today.event.active ? `Đang diễn ra · ${dateRange(today.event.start, today.event.end)}` : `Sắp diễn ra · còn ${daysUntil(today.day, today.event.start)} ngày` }}</p>
        <h2 id="event-title"><i class="bi" :class="today.event.icon" aria-hidden="true"></i> {{ today.event.title }}</h2>
        <p>{{ today.event.description }}</p>
        <template v-if="today.event.active">
          <span class="study-progress"><span :style="{ width: `${Math.min(100, (today.event.xp / today.event.goal) * 100)}%` }"></span></span>
          <small>{{ today.event.badgeEarned ? 'Đã nhận huy hiệu sự kiện!' : `${today.event.xp}/${today.event.goal} XP để nhận huy hiệu sự kiện` }}</small>
        </template>
        <small v-else>Trong sự kiện mọi XP được nhân {{ today.event.multiplier }}. Kiếm {{ today.event.goal }} XP để nhận huy hiệu.</small>
      </section>
      <section class="study-panel boss-card" aria-labelledby="boss-title">
        <h2 id="boss-title"><i class="bi bi-emoji-angry" aria-hidden="true"></i> Boss tuần</h2>
        <template v-if="boss">
          <p v-if="boss.battle?.status === 'DEFEATED'">Bạn đã hạ gục <b>{{ boss.bossName }}</b> tuần này! Boss mới xuất hiện vào thứ Hai.</p>
          <p v-else-if="boss.battle">{{ boss.bossName }} còn <b>{{ boss.battle.hp }}/{{ boss.battle.maxHp }}</b> máu. Mỗi câu sai bạn sửa đúng là một đòn đánh.</p>
          <p v-else-if="boss.canStart"><b>{{ boss.bossName }}</b> được tạo từ {{ boss.wrongAnswers }} câu bạn từng làm sai. Hạ nó để nhận +{{ boss.defeatXp }} XP.</p>
          <p v-else>Cần ít nhất {{ boss.minWrongAnswers }} câu từng làm sai để triệu hồi Boss. Bạn đang làm rất tốt!</p>
          <small class="study-meta">Đã hạ {{ boss.defeatedTotal }} boss</small>
        </template>
        <div class="study-actions"><RouterLink class="study-button" to="/user/boss"><i class="bi bi-lightning-fill" aria-hidden="true"></i> Vào trận</RouterLink></div>
      </section>

      <section class="study-panel more-games" aria-labelledby="more-title">
        <h2 id="more-title">Thử thách khác</h2>
        <ul class="game-links">
          <li><RouterLink to="/user/star-sea"><i class="bi bi-water" aria-hidden="true"></i><span><b>Loạn Tinh Hải</b><small>Giong thuyền qua các đảo bài học, săn yêu thú, cuối tuần vào Hư Thiên Điện</small></span></RouterLink></li>
          <li><RouterLink :to="course ? { name: 'course-duel', params: { courseId: course.courseId } } : '/user/my-courses'"><i class="bi bi-people" aria-hidden="true"></i><span><b>Đấu 1–1</b><small>Thách bạn học trả lời nhanh hơn · thắng +40 XP</small></span></RouterLink></li>
          <li><RouterLink :to="course ? { name: 'course-journey', params: { courseId: course.courseId } } : '/user/my-courses'"><i class="bi bi-map" aria-hidden="true"></i><span><b>Hành trình Nhật Bản</b><small>Mỗi bài học là một chặng · +20 XP mỗi chặng</small></span></RouterLink></li>
          <li><RouterLink :to="course ? { name: 'course-shadowing', params: { courseId: course.courseId } } : '/user/my-courses'"><i class="bi bi-mic" aria-hidden="true"></i><span><b>Karaoke nói theo</b><small>Nghe, nói lại và được chấm điểm phát âm</small></span></RouterLink></li>
          <li><RouterLink to="/user/friends"><i class="bi bi-people-fill" aria-hidden="true"></i><span><b>Bạn bè</b><small>Kết bạn bằng mã, xem bạn học thế nào, mời đấu nhanh</small></span></RouterLink></li>
          <li><RouterLink to="/user/shop"><i class="bi bi-bag-heart" aria-hidden="true"></i><span><b>Cửa hàng · {{ today.coins }} xu</b><small>Đổi xu lấy khung avatar và danh hiệu</small></span></RouterLink></li>
          <li><RouterLink :to="course ? { name: 'course-kanji-writing', params: { courseId: course.courseId } } : '/user/my-courses'"><i class="bi bi-brush" aria-hidden="true"></i><span><b>Luyện viết kanji</b><small>Viết theo đúng thứ tự nét · +2 XP mỗi chữ</small></span></RouterLink></li>
          <li><RouterLink :to="course ? { name: 'course-shadowing', params: { courseId: course.courseId }, query: { mode: 'dictation' } } : '/user/my-courses'"><i class="bi bi-headphones" aria-hidden="true"></i><span><b>Nghe – chép chính tả</b><small>Nghe câu mẫu rồi gõ lại · +3 XP mỗi câu đúng</small></span></RouterLink></li>
          <li><RouterLink :to="course ? { name: 'course-ai-conversation', params: { courseId: course.courseId }, query: { scenario: 'MYSTERY_CAKE' } } : '/user/my-courses'"><i class="bi bi-incognito" aria-hidden="true"></i><span><b>Nhiệm vụ bí ẩn</b><small>Hỏi AI bằng tiếng Nhật để phá án · +40 XP</small></span></RouterLink></li>
        </ul>
      </section>
      </div>

      <section class="study-panel badges" aria-labelledby="badges-title">
        <h2 id="badges-title">Huy hiệu <small>({{ earned.length }}/{{ profile?.badges.length ?? 0 }})</small></h2>
        <ul class="badge-grid">
          <li v-for="badge in earned" :key="badge.code" class="badge-tile earned" :title="badge.description">
            <i class="bi" :class="badge.icon" aria-hidden="true"></i>
            <strong>{{ badge.title }}</strong>
            <small>{{ badge.description }}</small>
          </li>
          <li v-for="badge in locked" :key="badge.code" class="badge-tile" :title="badge.description">
            <i class="bi bi-lock" aria-hidden="true"></i>
            <strong>{{ badge.title }}</strong>
            <small>{{ badge.description }}</small>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>

<style scoped>
.hero-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-top: 20px; }
.stat { display: grid; gap: 6px; padding: 14px 16px; border: 1px solid var(--gold-line); border-radius: 12px; background: var(--surface); }
a.stat { text-decoration: none; }
a.stat:hover { border-color: var(--gold); }
a.stat:focus-visible { outline: 3px solid rgb(var(--gold-rgb) / 55%); outline-offset: 2px; }
.stat-label { color: var(--gold); font-size: 13px; font-weight: 600; }
.stat strong { color: var(--gold); font-size: 22px; }
.stat strong .bi-fire { color: var(--gold); }
.stat strong.cold, .stat strong.cold .bi-fire { color: var(--text-soft); }
.stat strong.freeze { color: var(--azure); letter-spacing: 2px; }
.stat small { color: var(--gold); line-height: 1.45; }
.stat .study-progress span { background: var(--gold-fill); }
.hub-grid { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 16px; margin-top: 20px; align-items: start; }
.hub-column { display: grid; gap: 16px; min-width: 0; }
.game-links { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.game-links a { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; color: var(--text-body); text-decoration: none; }
.game-links a:hover { border-color: var(--jade); background: var(--surface-2); }
.game-links i { font-size: 22px; color: var(--jade); }
.game-links span { display: grid; gap: 2px; }
.game-links small { color: var(--text-soft); }
.quest-list { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
.quest { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 12px; }
.quest.done { border-color: var(--moss-line); background: var(--surface-2); }
.quest-icon { font-size: 22px; color: var(--jade); }
.quest.done .quest-icon { color: var(--moss); }
.quest-body { display: grid; gap: 6px; min-width: 0; }
.quest-body strong { color: var(--text-strong); }
.quest-body small { color: var(--text-soft); }
.quest.done .study-progress span { background: var(--moss-fill); }
.event-card { border-color: var(--rose-line); background: linear-gradient(160deg, var(--rose-wash), var(--surface)); }
.event-card.active { border-color: var(--rose); box-shadow: 0 0 0 2px rgb(242 171 199 / 18%); }
.event-card h2 { color: var(--rose); }
.event-card .study-progress span { background: var(--rose-fill); }
.event-when { margin: 0 0 4px !important; color: var(--rose) !important; font-size: 13px; font-weight: 700; }
.boss-card { background: linear-gradient(160deg, var(--violet-wash), var(--surface)); border-color: var(--violet-line); color: var(--text-strong); }
.boss-card h2, .boss-card p, .boss-card b { color: var(--text-strong); }
.boss-card .study-meta { color: var(--violet); }
.boss-card .study-button { border-color: var(--crimson); background: var(--crimson-fill); color: var(--text-strong); }
.league-icon { font-size: 34px; color: var(--gold); }
.league-outcome { font-weight: 600; color: var(--text-body) !important; }
.tier-track { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; padding: 0; list-style: none; }
.tier-track li { padding: 4px 10px; border-radius: 999px; background: var(--surface-2); color: var(--text-soft); font-size: 12px; font-weight: 600; }
.tier-track li.passed { background: var(--moss-wash); color: var(--moss); }
.tier-track li.current { background: var(--gold-fill); color: var(--on-gold); }
.league-table { display: grid; gap: 4px; margin: 0 0 12px; padding: 0; list-style: none; }
.league-table li { display: grid; grid-template-columns: 34px 1fr auto auto; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 10px; background: var(--surface-2); }
.league-table li.promote { background: var(--moss-wash); }
.league-table li.demote { background: var(--crimson-wash); }
.league-table li.me { outline: 2px solid var(--jade); font-weight: 700; }
.league-table .rank { color: var(--text-soft); font-variant-numeric: tabular-nums; text-align: center; }
.league-table .xp { color: var(--text-strong); font-variant-numeric: tabular-nums; }
.league-table .zone .bi-arrow-up-circle-fill { color: var(--moss); }
.league-table .zone .bi-arrow-down-circle-fill { color: var(--crimson); }
.badges { grid-column: 1 / -1; }
.badges h2 small { color: var(--text-soft); font-weight: 500; }
.badge-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.badge-tile { display: grid; justify-items: center; gap: 4px; padding: 14px 10px; border: 1px dashed var(--line-strong); border-radius: 12px; color: var(--text-soft); text-align: center; }
.badge-tile i { font-size: 28px; }
.badge-tile strong { font-size: 14px; color: var(--text-soft); }
.badge-tile small { font-size: 12px; line-height: 1.4; }
.badge-tile.earned { border: 1px solid var(--gold-line); background: linear-gradient(180deg, var(--gold-wash), var(--surface)); color: var(--gold); }
.badge-tile.earned i { color: var(--gold); }
.badge-tile.earned strong { color: var(--gold); }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@media (max-width: 900px) { .hub-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) { .quest { grid-template-columns: auto 1fr; } .quest .study-button { grid-column: 1 / -1; } }
.stat-emblem { margin: -6px 6px -6px -4px; vertical-align: middle; }
</style>
