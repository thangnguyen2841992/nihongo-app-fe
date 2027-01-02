<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { getCultivation, TRIAL_ROUTES, type CultivationState, type TrialType } from '@/api/cultivation'
import { frameClass, gameToday, levelPercent, refreshToday } from '@/api/game'
import { apiErrorMessage } from '@/services/apiError'
import RealmEmblem from '@/components/game/RealmEmblem.vue'
import RealmFrame from '@/components/game/RealmFrame.vue'
import './studyPages.css'

/** "Tu luyện": the learner's realm, the way to the next one, and the tests that can move them. */
const route = useRoute()
const state = ref<CultivationState | null>(null)
const loading = ref(true)
const error = ref('')
/** Sent back here by a trial whose time was over. */
const settled = computed(() => route.query.settled === '1')

const left = computed(() => (state.value ? state.value.realm.nextLevelXp - state.value.realm.levelXp : 0))
/** A frame bought in the shop is worn instead of the realm's. */
const boughtFrame = computed(() => !!frameClass(gameToday.value?.frame))
function frameNote(index: number, current: number) {
  if (index < current) return 'Đã qua'
  if (index === current) return boughtFrame.value ? 'Đã nhận' : 'Đang đeo'
  return index === current + 1 ? 'Khung kế tiếp' : 'Chưa mở'
}
const STUDY_NOTE = {
  NO_COURSE: 'Bạn chưa có khóa học còn hạn của cấp này nên tu vi chưa tăng.',
  FEW_LESSONS: 'Giáo trình cấp này đang được bổ sung nên tu vi chưa tăng.',
  UNKNOWN: 'Chưa đọc được tiến độ học lúc này. Cảnh giới đã đạt vẫn được giữ.',
}
const trialRoute = (type: TrialType) => ({ name: 'trial', params: { type: TRIAL_ROUTES[type] } })
const entranceRoute = (target: number) => ({ ...trialRoute('PLACEMENT'), query: { target } })

async function load() {
  loading.value = true
  error.value = ''
  try {
    state.value = await getCultivation()
    if (settled.value) void refreshToday(0).catch(() => {})
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được trang tu luyện.')
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <main class="study-page">
    <header class="study-hero character-art art-han-lap realm-hero" :class="{ grand: (state?.realm.index ?? 0) > 0 }" :data-realm="state?.realm.index">
      <RealmEmblem v-if="state" class="hero-emblem" :realm="state.realm.index" :stage="state.realm.stage" :size="168" animated />
      <div class="hero-text">
      <p class="study-eyebrow">Tu luyện</p>
      <h1>{{ state?.realm.fullName ?? 'Tu luyện' }}</h1>
      <template v-if="state">
        <div class="study-progress realm-progress" aria-hidden="true"><span :style="{ width: `${levelPercent(state.realm)}%` }"></span></div>
        <p>
          {{ state.realm.percent }}% tu vi {{ state.level }} ·
          <template v-if="!state.realm.perfected && left <= 0">Đủ tu vi, chờ bài kiểm tra để lên {{ state.stage?.target ?? 'tiếp' }}</template>
          <template v-else-if="!state.realm.perfected">Còn {{ left }}% nữa để lên tiếp</template>
          <template v-else-if="state.nextRealm">Viên mãn, chờ độ kiếp để lên {{ state.nextRealm }}</template>
          <template v-else>Bạn đã viên mãn cảnh giới cao nhất</template>
        </p>
      </template>
      <p v-else>Học bài, làm bài tập, hội thoại và shadowing để tích tu vi.</p>
      </div>
    </header>

    <p v-if="error" class="study-error" role="alert">{{ error }} <button type="button" @click="load">Thử lại</button></p>
    <div v-if="loading && !state" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải…</div>

    <template v-if="state">
      <p v-if="settled" class="study-feedback" role="status">Bài thi đã hết giờ và được chấm. Câu chưa làm được tính là sai.</p>

      <section v-if="state.active" class="study-panel action" aria-labelledby="trial-active">
        <h2 id="trial-active">{{ state.active.type === 'VOID_PALACE' ? 'Hư Thiên Điện đang dở' : state.active.type === 'TRIBULATION' ? 'Thiên kiếp đang dở' : state.active.type === 'PLACEMENT' ? 'Bài thi vượt cấp đang dở' : `Bài kiểm tra lên ${state.active.target} đang dở` }}</h2>
        <p>Bạn đã làm {{ state.active.position }}/{{ state.active.total }} câu. Hết thời gian của bài thì câu chưa làm bị tính là sai.</p>
        <RouterLink class="study-button trial-resume" :to="trialRoute(state.active.type)">Làm tiếp</RouterLink>
      </section>

      <section v-else-if="state.realm.perfected && state.nextRealm" class="study-panel action" aria-labelledby="trial-tribulation">
        <h2 id="trial-tribulation">Thiên kiếp</h2>
        <template v-if="state.tribulationReady">
          <p>20 câu, một nửa là câu nghe, đúng 19 là lên {{ state.nextRealm }}. Câu hỏi ở trình độ {{ state.level }}. Trượt thì thử lại lúc nào cũng được.</p>
          <RouterLink class="study-button tribulation-start" :to="trialRoute('TRIBULATION')"><i class="bi bi-cloud-lightning-fill" aria-hidden="true"></i>Độ thiên kiếp</RouterLink>
        </template>
        <p v-else>Thiên kiếp của cấp {{ state.level }} đang được chuẩn bị.</p>
      </section>

      <section v-if="!state.active && state.stage" class="study-panel" :class="{ action: state.stage.ready }" aria-labelledby="stage-test">
        <h2 id="stage-test">Kiểm tra lên {{ state.stage.target }}</h2>
        <p>{{ state.stage.questions }} câu, nội dung: {{ state.stage.lessons }}. Một nửa là câu nghe. Đạt khi đúng từ {{ state.stage.pass }} câu.</p>
        <RouterLink v-if="state.stage.ready" class="study-button stage-start" :to="trialRoute(state.stage.type)">Làm bài kiểm tra</RouterLink>
        <p v-else class="study-meta">Mở khi đạt {{ state.stage.percent }}% tu vi.</p>
      </section>

      <section class="study-panel" aria-labelledby="study-parts">
        <h2 id="study-parts">Tu vi {{ state.level }}</h2>
        <p v-if="state.study !== 'READY'" class="study-note">{{ STUDY_NOTE[state.study] }}</p>
        <ul v-else class="study-parts">
          <li v-for="part in state.parts" :key="part.code">
            <div><span>{{ part.title }}</span><span class="study-meta">{{ part.done }}/{{ part.total }} {{ part.unit }} · tối đa {{ part.weight }}%</span></div>
            <div class="study-progress" aria-hidden="true"><span :style="{ width: `${(part.done / part.total) * 100}%` }"></span></div>
          </li>
        </ul>
        <p class="study-meta">Làm lại cùng một bài hay một câu không cộng thêm. Cảnh giới đã đạt không bao giờ tụt.</p>
      </section>

      <section class="study-panel realms" aria-labelledby="realms">
        <h2 id="realms">Các cảnh giới</h2>
        <ol class="realm-track">
          <li v-for="(name, i) in state.realms" :key="name" :data-realm="i" :class="{ current: i === state.realm.index }"
              :aria-current="i === state.realm.index ? 'step' : undefined">
            <RealmEmblem :realm="i" :size="84" :locked="i > state.realm.index" :animated="i === state.realm.index" />
            <span>{{ name }}</span>
            <small>N{{ 5 - i }} · {{ i < state.realm.index ? 'Đã qua' : i === state.realm.index ? 'Hiện tại' : 'Chưa mở' }}</small>
          </li>
        </ol>
        <p class="study-meta">Ở mỗi cảnh giới từ Trúc Cơ, lên trung kỳ và hậu kỳ cần đậu bài kiểm tra. Đạt 90% tu vi ở hậu kỳ thì qua thiên kiếp để mở cảnh giới kế tiếp. Trượt không mất gì.</p>
      </section>

      <section class="study-panel frames" aria-labelledby="frames">
        <h2 id="frames">Khung avatar theo cảnh giới</h2>
        <p>Lên cảnh giới nào, avatar của bạn tự có khung đó. Bạn bè cũng thấy khung này.</p>
        <ol class="realm-track frame-track">
          <li v-for="(name, i) in state.realms" :key="name" :data-realm="i" :class="{ current: i === state.realm.index, locked: i > state.realm.index }">
            <span class="frame-avatar realm-framed" aria-hidden="true">あ<RealmFrame :realm="i" :stage="i < state.realm.index ? 3 : i === state.realm.index ? state.realm.stage : 0" :size="56" /></span>
            <span>{{ name }}</span>
            <small>{{ frameNote(i, state.realm.index) }}</small>
          </li>
        </ol>
        <p v-if="boughtFrame" class="study-meta">Bạn đang đeo khung mua bằng xu. Tháo ra ở <RouterLink to="/user/shop">Cửa hàng</RouterLink> để hiện khung cảnh giới.</p>
      </section>

      <section v-if="!state.active && state.entrances?.length" class="study-panel" aria-labelledby="placement">
        <h2 id="placement">Thi vượt cấp</h2>
        <p>Chọn cảnh giới bạn muốn vào thẳng. Trượt thì thi lại lúc nào cũng được, kết quả không bao giờ làm bạn tụt xuống.</p>
        <ul class="entrances">
          <li v-for="test in state.entrances" :key="test.realm">
            <RealmEmblem :realm="test.realm" :size="56" />
            <div>
              <h3>Lên {{ test.target }}</h3>
              <p>{{ test.questions }} câu {{ test.levels.join(' và ') }}, đúng từ {{ test.pass }} câu.</p>
            </div>
            <RouterLink class="study-button secondary placement-start" :aria-label="`Thi lên ${test.target}`" :to="entranceRoute(test.realm)">Thi</RouterLink>
          </li>
        </ul>
      </section>
    </template>
  </main>
</template>

<style scoped>
.study-panel, .study-feedback { margin-top: 16px; }
.realm-progress { max-width: 460px; margin: 12px 0 10px; }
.study-parts { display: grid; gap: 14px; margin: 0 0 14px; padding: 0; list-style: none; }
.study-parts li > div:first-child { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 16px; margin-bottom: 6px; color: var(--text-strong); font-weight: 600; }
.study-parts .study-meta { font-weight: 400; font-variant-numeric: tabular-nums; }
.entrances { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
.entrances li { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 8px 16px; padding-top: 12px; border-top: 1px solid var(--line); }
/* The button sits under the text: the floating chat buttons cover the right edge. */
.entrances .study-button, .entrances li > .study-meta { grid-column: 2; justify-self: start; }
.entrances h3 { margin: 0 0 2px; color: var(--text-strong); font-size: 17px; font-weight: 700; }
.entrances p { margin: 0; }
.action { border-color: var(--gold-line); }
.realm-hero { display: flex; align-items: center; gap: 12px 28px; }
.hero-text { flex: 1; min-width: 0; }
.hero-emblem { margin: -10px 0 -10px -8px; filter: drop-shadow(0 0 20px rgb(var(--realm-rgb) / 45%)); }
.realm-hero.grand h1 { font-family: var(--font-display); font-size: clamp(32px, 4.4vw, 54px); line-height: 1.15; padding-bottom: .12em; background: linear-gradient(180deg, #fff 20%, var(--realm-light) 50%, var(--realm)); background-clip: text; -webkit-background-clip: text; color: transparent; text-shadow: none; }
.realm-hero.grand::after { content: ''; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none; background: radial-gradient(circle at var(--emblem-at, 110px 50%), rgb(var(--realm-rgb) / 30%), transparent 340px), linear-gradient(90deg, transparent 45%, rgb(var(--realm-rgb) / 14%)); }
.realm-track { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin: 0 0 16px; padding: 0; list-style: none; }
.realm-track li { display: grid; justify-items: center; align-content: start; gap: 2px; padding: 14px 6px 12px; border: 1px solid transparent; border-radius: 14px; color: var(--text-body); text-align: center; }
.realm-track span { margin-top: 6px; white-space: nowrap; font-weight: 700; }
.realm-track small { color: var(--text-soft); }
.realm-track .current { border-color: rgb(var(--realm-rgb) / 60%); background: radial-gradient(circle at 50% 30%, rgb(var(--realm-rgb) / 24%), transparent 75%); }
.realm-track .current span { color: var(--realm-light); }
.frame-track .frame-avatar, .frame-track .current .frame-avatar { display: grid; place-items: center; width: 56px; height: 56px; margin: 30px 0 32px; border-radius: 50%; background: var(--jade-fill); color: var(--on-jade); font-size: 22px; }
.frame-track .locked .frame-avatar { opacity: .5; filter: grayscale(.6); }
@media (max-width: 600px) {
  /* Without the scene: its moon would sit behind the emblem. */
  .realm-hero { flex-direction: column; align-items: stretch; background: var(--ornament-corners), linear-gradient(180deg, var(--surface-2), var(--canvas)); text-align: center; }
  .realm-hero.grand { --emblem-at: 50% 100px; }
  .hero-emblem { align-self: center; margin: -6px 0; }
  .realm-progress { margin-inline: auto; }
  .realm-track { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .realm-track li { grid-column: span 2; }
  .realm-track li:nth-child(4) { grid-column: 2 / span 2; }
  .frame-track .frame-avatar, .frame-track .current .frame-avatar { width: 48px; height: 48px; margin: 26px 0 28px; font-size: 19px; }
}
</style>
