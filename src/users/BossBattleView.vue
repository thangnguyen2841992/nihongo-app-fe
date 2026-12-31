<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { gatewayUrl } from '@/api/authApi'
import { getWrongPage, practiceWrong, type WrongAnswer } from '@/api/study'
import { getBoss, refreshToday, summonBoss, type BossState } from '@/api/game'
import { apiErrorMessage } from '@/services/apiError'
import { createBossArena, type BossArena } from './arcade/bossArena'
import './studyPages.css'

/**
 * "Boss tuần": the learner fights a yokai made of their own wrong answers. Every answer goes through the normal
 * wrong-answer practice (graded by the content service); the server counts the hits on the boss.
 */
interface Question { exerciseKeywordId: number; contentNihongo: string; answerA: string; answerB: string; answerC: string; answerD: string }
interface Card { wrong: WrongAnswer; question: Question | null }

const MAX_HEARTS = 3
const state = ref<BossState | null>(null)
const loading = ref(true)
const error = ref('')
const busy = ref(false)
const cards = ref<Card[]>([])
const hearts = ref(MAX_HEARTS)
const feedback = ref<{ correct: boolean; answer: string; text: string } | null>(null)
const canvas = ref<HTMLCanvasElement>()
let arena: BossArena | null = null
const lessonQuestions = new Map<number, Promise<Question[]>>()

const battle = computed(() => state.value?.battle ?? null)
const fighting = computed(() => battle.value?.status === 'ACTIVE')
const current = computed(() => cards.value[0] ?? null)
const knockedOut = computed(() => hearts.value <= 0)

function plain(html: string) {
  const template = document.createElement('template')
  template.innerHTML = html || ''
  template.content.querySelectorAll('rt,rp').forEach((node) => node.remove())
  return template.content.textContent?.replace(/\s+/g, ' ').trim() || ''
}
function optionText(question: Question | null, key: string) {
  return question ? plain(question[`answer${key}` as 'answerA'] || '') : ''
}
function questionsOf(lessonId: number) {
  let request = lessonQuestions.get(lessonId)
  if (!request) {
    request = gatewayUrl.get<Question[]>(`/api/staff/getAllExcercisesKeywordOfLesson/${lessonId}`).then((r) => r.data)
    request.catch(() => lessonQuestions.delete(lessonId))
    lessonQuestions.set(lessonId, request)
  }
  return request
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    state.value = await getBoss()
    if (fighting.value) await loadCards()
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa tải được Boss tuần.')
  } finally {
    loading.value = false
  }
  await nextTick()
  mountArena()
}

async function loadCards() {
  const page = await getWrongPage(0)
  const list: Card[] = []
  for (const wrong of page.content) {
    let question: Question | null = null
    try {
      question = (await questionsOf(wrong.lessonId)).find((q) => q.exerciseKeywordId === wrong.exerciseId) ?? null
    } catch { /* shown without text; the learner can open the lesson */ }
    if (question) list.push({ wrong, question })
  }
  cards.value = list
}

function mountArena() {
  if (!canvas.value || !state.value || arena) return
  arena = createBossArena(canvas.value, state.value.bossKind)
  syncArena()
}
function syncArena() {
  if (!arena || !state.value) return
  const b = state.value.battle
  arena.setHp(b ? b.hp : 1, b ? b.maxHp : 1)
  arena.setHearts(hearts.value, MAX_HEARTS)
  if (b?.status === 'DEFEATED') arena.defeat()
}

async function summon() {
  busy.value = true
  error.value = ''
  try {
    state.value = await summonBoss()
    await loadCards()
    hearts.value = MAX_HEARTS
    await nextTick()
    mountArena()
    syncArena()
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa triệu hồi được Boss.')
  } finally {
    busy.value = false
  }
}

async function choose(choice: string) {
  const card = current.value
  if (!card || busy.value || feedback.value || knockedOut.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await practiceWrong(card.wrong.id, choice)
    feedback.value = { correct: result.correct, answer: result.correctAnswer, text: optionText(card.question, result.correctAnswer) }
    if (result.correct) {
      arena?.strike()
      state.value = await getBoss()
      syncArena()
      if (state.value.battle?.status === 'DEFEATED') void refreshToday(0).catch(() => {})
    } else {
      hearts.value = Math.max(0, hearts.value - 1)
      arena?.hurt()
      syncArena()
    }
  } catch (e) {
    error.value = apiErrorMessage(e, 'Chưa gửi được câu trả lời. Hãy thử lại.')
  } finally {
    busy.value = false
  }
}

/** Next question: a fixed one leaves the list, a missed one goes to the back to be tried again later. */
function next() {
  const [first, ...rest] = cards.value
  if (!first || !feedback.value) return
  cards.value = feedback.value.correct ? rest : [...rest, first]
  feedback.value = null
}

function rest() {
  hearts.value = MAX_HEARTS
  feedback.value = null
  syncArena()
}

function onKey(event: KeyboardEvent) {
  if (!fighting.value || !current.value) return
  const key = event.key.toUpperCase()
  if (!feedback.value && ['A', 'B', 'C', 'D', '1', '2', '3', '4'].includes(key)) {
    const index = ['1', '2', '3', '4'].indexOf(key)
    void choose(index >= 0 ? 'ABCD'[index]! : key)
  } else if (feedback.value && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault()
    next()
  }
}
onMounted(() => {
  void load()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  arena?.destroy()
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page boss-page">
    <header class="study-hero boss-hero character-art art-nguyen-dao">
      <p class="study-eyebrow">Boss tuần · {{ state ? `${state.weekStart.slice(8, 10)}/${state.weekStart.slice(5, 7)} – ${state.weekEnd.slice(8, 10)}/${state.weekEnd.slice(5, 7)}` : '' }}</p>
      <h1>{{ state?.bossName ?? 'Boss tuần' }}</h1>
      <p>Boss được tạo từ chính những câu bạn từng làm sai. Trả lời đúng một câu là chém trúng một nhát, sai thì boss đánh trả. Hạ gục boss để nhận +{{ state?.defeatXp ?? 50 }} XP, huy hiệu và một viên yêu đan.</p>
    </header>

    <section v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải…</section>
    <p v-if="error" class="study-error" role="alert">{{ error }}</p>

    <template v-if="state && !loading">
      <div class="arena-wrap" v-show="battle">
        <canvas ref="canvas" class="arena" aria-label="Trận đấu với boss" role="img"></canvas>
      </div>

      <section v-if="!battle" class="study-panel">
        <template v-if="state.canStart">
          <h2>Triệu hồi {{ state.bossName }}</h2>
          <p>Bạn có {{ state.wrongAnswers }} câu từng làm sai. Boss sẽ có {{ Math.min(10, state.wrongAnswers) }} máu — mỗi câu sửa đúng trong tuần này (ở đây hay ở trang Ôn tập) đều gây sát thương.</p>
          <button class="study-button boss-button" type="button" :disabled="busy" @click="summon"><i class="bi bi-lightning-fill" aria-hidden="true"></i> Triệu hồi boss</button>
        </template>
        <template v-else>
          <h2>Chưa có boss nào dám xuất hiện</h2>
          <p>Cần ít nhất {{ state.minWrongAnswers }} câu từng làm sai để triệu hồi boss (bạn đang có {{ state.wrongAnswers }}). Làm thêm bài tập rồi quay lại nhé!</p>
          <RouterLink class="study-button secondary" to="/user/my-courses">Làm bài tập</RouterLink>
        </template>
      </section>

      <section v-else-if="battle.status === 'DEFEATED'" class="study-panel victory" role="status">
        <h2><i class="bi bi-trophy-fill" aria-hidden="true"></i> Bạn đã hạ gục {{ state.bossName }}!</h2>
        <p>+{{ state.defeatXp }} XP. Tổng cộng bạn đã hạ {{ state.defeatedTotal }} boss. Boss mới xuất hiện vào thứ Hai tới.</p>
        <div class="study-actions">
          <RouterLink class="study-button" to="/user/star-sea">Xem yêu đan ở Loạn Tinh Hải</RouterLink>
          <RouterLink class="study-button secondary" to="/user/game">Về Góc thi đua</RouterLink>
          <RouterLink v-if="state.wrongAnswers" class="study-button secondary" :to="{ path: '/user/review', query: { tab: 'wrong' } }">Ôn nốt {{ state.wrongAnswers }} câu sai</RouterLink>
        </div>
      </section>

      <section v-else-if="knockedOut" class="study-panel">
        <h2><i class="bi bi-heartbreak" aria-hidden="true"></i> Bạn bị hạ gục!</h2>
        <p>Boss vẫn mất số máu bạn đã đánh. Đọc lại đáp án đúng, nghỉ một chút rồi chiến tiếp.</p>
        <button class="study-button boss-button" type="button" @click="rest">Hồi máu và chiến tiếp</button>
      </section>

      <section v-else-if="current" class="study-panel boss-question" aria-labelledby="boss-q">
        <p class="study-meta">Còn {{ cards.length }} câu sai để tấn công · phím A–D hoặc 1–4 để chọn</p>
        <h2 id="boss-q" lang="ja">{{ plain(current.question?.contentNihongo ?? '') }}</h2>
        <div class="study-options">
          <button
            v-for="key in ['A', 'B', 'C', 'D']"
            :key="key"
            type="button"
            class="study-button secondary option"
            :class="{ correct: feedback && feedback.answer === key, wrong: feedback && !feedback.correct && feedback.answer !== key }"
            :disabled="busy || !!feedback"
            lang="ja"
            @click="choose(key)"
          >{{ key }} · {{ optionText(current.question, key) }}</button>
        </div>
        <p v-if="feedback" class="study-feedback" :class="feedback.correct ? 'hit' : 'miss'" role="status">
          <template v-if="feedback.correct">Trúng đòn! Boss mất 1 máu.</template>
          <template v-else>Boss đánh trả! Đáp án đúng: {{ feedback.answer }} · {{ feedback.text }}</template>
        </p>
        <div v-if="feedback" class="study-actions"><button class="study-button" type="button" @click="next">Câu tiếp <i class="bi bi-arrow-right" aria-hidden="true"></i></button></div>
      </section>

      <section v-else class="study-panel">
        <h2>Hết câu để tấn công</h2>
        <p>Bạn đã sửa hết các câu sai hiện có nhưng boss vẫn còn đứng. Làm thêm bài tập — câu sai mới cũng thành đòn đánh.</p>
        <RouterLink class="study-button secondary" to="/user/my-courses">Làm bài tập</RouterLink>
      </section>
    </template>
  </main>
</template>

<style scoped>
.boss-hero h1, .boss-hero p { color: var(--text-strong); }
.boss-hero .study-eyebrow { color: var(--crimson) !important; }
.arena-wrap { max-width: 860px; margin: 18px auto 0; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 30px rgb(0 0 0 / 55%); }
.arena { display: block; width: 100%; aspect-ratio: 960 / 440; }
.study-panel { margin-top: 16px; }
.boss-button { border-color: var(--crimson); background: var(--crimson-fill); }
.boss-button:hover { border-color: var(--crimson); background: var(--crimson-fill); }
.boss-question h2 { font-size: 22px; line-height: 1.6; }
.option.correct { border-color: var(--moss) !important; background: var(--moss-wash) !important; color: var(--moss) !important; opacity: 1; }
.option.wrong { opacity: .5; }
.study-feedback.hit { background: var(--moss-wash); color: var(--moss); font-weight: 600; }
.study-feedback.miss { background: var(--crimson-wash); color: var(--crimson); }
.victory { border-color: var(--gold); background: var(--gold-wash); }
.victory h2 { color: var(--gold); }
</style>
