<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  answerTrial, getCultivation, nextTrialQuestion, startTrial, TRIAL_ROUTES, type Dungeon, type RealmView, type StageTest, type TrialAnswer, type TrialQuestion, type TrialResult, type TrialType, type TrialView,
} from '@/api/cultivation'
import { getStarSea, type IslandBeast, type Treasure } from '@/api/starSea'
import { guardArt, treasureArt } from '@/services/starSeaArt'
import { REGIONS, regionOfBeast } from '@/services/seaCourse'
import { gameToday, refreshToday } from '@/api/game'
import { apiErrorMessage, apiErrorResponse } from '@/services/apiError'
import RealmBreakthrough from '@/components/game/RealmBreakthrough.vue'
import RealmEmblem from '@/components/game/RealmEmblem.vue'
import OralCheck from '@/components/game/OralCheck.vue'
import OralQuestion from '@/components/game/OralQuestion.vue'
import JapaneseKeyboardHelp from '@/components/common/JapaneseKeyboardHelp.vue'
import JapaneseText from '@/components/common/JapaneseText.vue'
import './studyPages.css'

/**
 * One cultivation test: into the next stage, a tribulation ("thiên kiếp"), the dungeon ("phó bản Luyện Khí"), the
 * seclusion ("bế quan") after the sea of N3, the teleport array after the land of N4, the battle with the beast of one of
 * their places, or the climb of "Hư Thiên Điện". The server asks, times and grades; this page
 * only shows (or plays) a question at a time. A tribulation, the dungeon, the palace and a battle judge each answer at once.
 */
/** Questions on each floor of the palace. */
const PER_FLOOR = 4
/** Questions in each room ("ải") of the dungeon. */
const PER_ROOM = 5
/** A new question takes no answer at first: the second half of a double click would answer it unread. */
const SETTLE_MS = 300
/** A sentence is sent this long before its time is over, or the server would find it late. */
const SEND_EARLY_MS = 900

const route = useRoute()
const router = useRouter()
const type = computed(() => (Object.keys(TRIAL_ROUTES) as TrialType[]).find(key => TRIAL_ROUTES[key] === route.params.type) ?? 'TRIBULATION')
const tribulation = computed(() => type.value === 'TRIBULATION')
const palace = computed(() => type.value === 'VOID_PALACE')
const dungeon = computed(() => type.value === 'DUNGEON')
const teleport = computed(() => type.value === 'TELEPORT')
/** The closing test of N3 or N4. */
const seclusion = computed(() => type.value === 'SECLUSION' || teleport.value)
const battle = computed(() => type.value === 'ISLAND')
/** Every answer is judged at once, and one mistake too many ends the test. */
const live = computed(() => tribulation.value || dungeon.value || palace.value || battle.value)
/** Mistakes the test forgives. */
const maxWrong = computed(() => (palace.value ? 3 : battle.value ? 2 : 1))
/** Where the test was opened from. */
const home = computed(() => (route.query.course
  ? { name: 'course-star-sea', params: { courseId: String(route.query.course) } }
  : { name: palace.value || battle.value ? 'star-sea' : 'cultivation' }))
/** The speaker works, or the test has already begun: its clock is running. */
const checked = ref(false)
const resuming = ref(false)
const oral = ref<{ current: () => { text: string; spoken: boolean } } | null>(null)

const trial = ref<TrialView | null>(null)
const question = ref<TrialQuestion | null>(null)
const chosen = ref<string | null>(null)
let chosenSpoken = false
const feedback = ref<TrialAnswer | null>(null)
const wrong = ref(0)
/** What the dungeon asks; null until known. */
const gateway = ref<Dungeon | null>(null)
/** What the test into the next stage asks; null until known. */
const stage = ref<StageTest | null>(null)
/** The beast of this battle; null until known, and when the battle is resumed from elsewhere. */
const guard = ref<IslandBeast | null>(null)
/** It guards the last island. */
const lastGuard = ref(false)
/** Hits that fell it, and those it has taken. */
const health = computed(() => (trial.value ? trial.value.total - maxWrong.value : 0))
const hits = computed(() => (question.value ? question.value.index + (feedback.value ? 1 : 0) - wrong.value : 0))
const title = computed(() => {
  if (battle.value) return trial.value?.target ?? guard.value?.name ?? 'Trận đánh yêu thú'
  if (palace.value) return 'Hư Thiên Điện'
  if (dungeon.value) return 'Phó bản Luyện Khí'
  if (teleport.value) return 'Cổ truyền tống trận'
  if (seclusion.value) return 'Bế quan'
  const goal = trial.value?.target ?? stage.value?.target
  return `${tribulation.value ? 'Thiên kiếp' : 'Kiểm tra'}${goal ? ` lên ${goal}` : ''}`
})
const result = ref<TrialResult | null>(null)
/** The map this test belongs to. A battle resumed from elsewhere tells its level only at the end. */
const region = computed(() => {
  const land = teleport.value || (battle.value && (regionOfBeast(Number(route.query.beast)) === 'THIEN_NAM' || result.value?.levels[0]?.level === 'N4'))
  return REGIONS[land ? 'THIEN_NAM' : 'LOAN_TINH_HAI']
})
/** The realm before this test, to tell whether the result opened a new one. */
const before = ref<RealmView | null>(null)
const celebrating = ref(false)
/** The seclusion only adds study for a learner already in the realm it opens. */
const ascended = computed(() => !!result.value?.passed && !palace.value && !battle.value
  && (!seclusion.value || (!!before.value && result.value.realm.index > before.value.index)))
const oralScore = computed(() => {
  const level = result.value?.levels.find(l => l.oralTotal)
  return level ? `, phần nghe ${level.oral}/${level.oralTotal}` : ''
})
/** Floors of the palace climbed before the last answer. */
const floors = ref(0)
/** What the palace gave; null until known. */
const treasure = ref<Treasure | null>(null)
const remainingMs = ref(0)
const busy = ref(false)
const error = ref('')
/** What to do again after a network error. */
const retry = ref<(() => void) | null>(null)

let deadline = 0
let shownAt = 0
let frame = 0
let pause: ReturnType<typeof setTimeout> | undefined
let left = false

const shield = computed(() => Math.max(0, maxWrong.value - wrong.value))
const seconds = computed(() => Math.ceil(remainingMs.value / 1000))

function stopClock() {
  cancelAnimationFrame(frame)
  frame = 0
}
function tick() {
  remainingMs.value = Math.max(0, deadline - performance.now())
  const sentence = question.value?.kind === 'HEARD'
  if (remainingMs.value <= (sentence ? SEND_EARLY_MS : 0)) {
    stopClock()
    const given = sentence ? oral.value?.current() : undefined
    void answer(given?.text ?? '', given?.spoken)
    return
  }
  frame = requestAnimationFrame(tick)
}

async function begin() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const started = await (battle.value ? startTrial(type.value, Number(route.query.beast) || undefined) : startTrial(type.value))
    if (left) return
    trial.value = started
    before.value ??= gameToday.value?.realm ?? null
    wrong.value = started.wrong
  } catch (e) {
    if (left || (apiErrorResponse(e)?.status === 410 && over(e))) return
    error.value = apiErrorMessage(e, 'Chưa bắt đầu được bài thi. Hãy thử lại.')
    return
  } finally {
    busy.value = false
  }
  await loadQuestion()
}

async function loadQuestion() {
  if (!trial.value || busy.value) return
  busy.value = true
  error.value = ''
  retry.value = null
  try {
    const next = await nextTrialQuestion(trial.value.id)
    if (left) return
    question.value = next
    feedback.value = null
    chosen.value = null
    remainingMs.value = next.remainingMs
    shownAt = performance.now()
    deadline = shownAt + next.remainingMs
    stopClock()
    frame = requestAnimationFrame(tick)
  } catch (e) {
    if (left || over(e)) return
    error.value = apiErrorMessage(e, 'Chưa tải được câu hỏi.')
    retry.value = () => void loadQuestion()
  } finally {
    busy.value = false
  }
}

/** The learner's own choice, by click or key. */
function choose(option: string) {
  if (performance.now() - shownAt >= SETTLE_MS) void answer(option)
}

async function answer(option: string, spoken = false) {
  if (!question.value || chosen.value !== null) return
  chosen.value = option
  chosenSpoken = spoken
  stopClock()
  await send()
}

/** Sends the chosen answer; the server grades it once, so sending it again after a network error is safe. */
async function send() {
  if (!trial.value || !question.value || chosen.value === null || busy.value) return
  busy.value = true
  error.value = ''
  retry.value = null
  try {
    const graded = await answerTrial(trial.value.id, question.value.index, chosen.value, chosenSpoken)
    if (left) return
    wrong.value = graded.wrong
    if (graded.correct === null) {
      busy.value = false
      advance(graded)
    } else {
      feedback.value = graded
      pause = setTimeout(() => advance(graded), graded.correct ? 700 : 1400)
    }
  } catch (e) {
    if (left) return
    if (apiErrorResponse(e)?.status === 409) {
      // Answered in another tab: go on from the server's current question.
      busy.value = false
      await loadQuestion()
    } else if (!over(e)) {
      error.value = apiErrorMessage(e, 'Chưa gửi được câu trả lời. Đồng hồ vẫn chạy, bạn gửi lại ngay nhé.')
      retry.value = () => void send()
    }
  } finally {
    busy.value = false
  }
}

function advance(graded: TrialAnswer) {
  if (graded.result) {
    result.value = graded.result
    celebrating.value = ascended.value
    if (palace.value) void showPalaceResult(graded.index, graded.result.passed)
    question.value = null
    void refreshToday(0).catch(() => {})
  } else {
    void loadQuestion()
  }
}

/** Shows which beast it is; the battle can start without it. */
async function meetGuard() {
  const course = Number(route.query.course), number = Number(route.query.beast)
  if (!course || !number) return
  try {
    const guards = ((await getStarSea(course)).chart?.islands ?? []).flatMap((island) => island.beast ?? [])
    guard.value = guards.find((beast) => beast.number === number) ?? null
    lastGuard.value = !!guard.value && guards[guards.length - 1] === guard.value
  } catch { /* its name comes with the battle */ }
}

async function showPalaceResult(index: number, passed: boolean) {
  floors.value = Math.floor((passed ? index + 1 : index) / PER_FLOOR)
  if (!passed) return
  try {
    const { palace: { conquests }, treasures } = await getStarSea()
    treasure.value = treasures[(conquests - 1) % treasures.length] ?? null
  } catch { /* the collection shows it */ }
}

/** The trial is closed on the server (its time was over, or it was finished in another tab). */
function over(e: unknown) {
  const status = apiErrorResponse(e)?.status
  if (status !== 410 && status !== 409) return false
  void router.push({ ...home.value, query: status === 410 ? { settled: '1' } : {} })
  return true
}

function onKey(event: KeyboardEvent) {
  if (!question.value || chosen.value !== null || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
  if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return
  const index = Number(event.key) - 1
  if (index >= 0 && index < question.value.options.length) choose(question.value.options[index]!)
}
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  if (battle.value) void meetGuard()
  // Only for the introduction: the test can start without it.
  try {
    const { dungeon: open, active, realm, stage: next } = await getCultivation()
    before.value = realm
    resuming.value = active?.type === type.value
    if (next?.type === type.value) stage.value = next
    gateway.value = open
  } catch { /* the server still checks on start */ }
})
onBeforeUnmount(() => {
  left = true
  stopClock()
  clearTimeout(pause)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <main class="study-page">
    <h1 class="trial-title">{{ title }}</h1>
    <p v-if="error" class="study-error" role="alert">{{ error }} <button v-if="retry" type="button" class="resend" @click="retry()">Gửi lại</button></p>

    <section v-if="!trial" class="study-panel intro">
      <template v-if="tribulation">
        <p>20 câu của cấp bạn đang học: 10 câu từ vựng, ngữ pháp, kanji và 10 câu nghe.</p>
        <ul>
          <li>Đạt khi đúng từ 19/20 câu. Hộ thể đỡ được 1 câu sai, sai câu thứ 2 là dừng.</li>
          <li>Trượt không mất tu vi hay xu, và thử lại lúc nào cũng được.</li>
          <li>Đồng hồ vẫn chạy khi bạn rời trang, tối đa 19 phút.</li>
        </ul>
      </template>
      <template v-else-if="palace">
        <p>Năm tầng, mỗi tầng 4 câu, càng lên cao càng khó. Câu cuối mỗi tầng là câu nghe.</p>
        <ul>
          <li>Hộ thể đỡ được 3 câu sai trong cả chuyến đi, sai câu thứ 4 là bị đẩy ra ngoài.</li>
          <li>Vượt đủ 5 tầng thì nhận một bảo vật, mỗi cuối tuần một món. Cảnh giới, XP và xu không đổi.</li>
          <li>Bị đẩy ra thì vào lại lúc nào cũng được, miễn là điện còn mở. Đồng hồ vẫn chạy khi bạn rời trang.</li>
        </ul>
      </template>
      <template v-else-if="dungeon">
        <p>{{ gateway?.questions ?? 20 }} câu {{ gateway?.level ?? 'N5' }} chia làm 4 ải, một nửa là câu nghe. Vượt hết thì lên {{ gateway?.target ?? 'Trúc Cơ' }}<template v-if="route.query.course"> và vào học N3</template>.</p>
        <ul>
          <li>Hộ thể đỡ được 1 câu sai, sai câu thứ 2 là bị đẩy ra ngoài.</li>
          <li>Không cần tu vi. Bị đẩy ra thì vào lại lúc nào cũng được.</li>
          <li>Đồng hồ vẫn chạy khi bạn rời trang, tối đa {{ gateway?.minutes ?? 19 }} phút.</li>
        </ul>
      </template>
      <template v-else-if="battle">
        <img v-if="guard" class="guard-art" :src="guardArt[guard.kind]" alt="" />
        <p>{{ guard?.questions ?? 15 }} câu chỉ hỏi những gì đã học ở {{ region.stop }} này: ngữ pháp, từ vựng và nghe, mỗi phần 5 câu.</p>
        <ul>
          <li>Mỗi câu đúng là một đòn, đủ {{ guard?.pass ?? 13 }} đòn thì yêu thú gục. Được sai 2 câu, sai câu thứ 3 là thua trận.</li>
          <li>Thua không mất gì, và đánh lại lúc nào cũng được.</li>
          <li>Đồng hồ vẫn chạy khi bạn rời trang, tối đa {{ guard?.minutes ?? 12 }} phút.</li>
        </ul>
      </template>
      <template v-else-if="seclusion">
        <p v-if="teleport">20 câu về cả cấp N4, một nửa là câu nghe. Đậu thì truyền tống trận đưa bạn tới Loạn Tinh Hải để học N3, tu vi N4 tăng, ai còn ở Luyện Khí lên thẳng Trúc Cơ.</p>
        <p v-else>20 câu về cả cấp N3, một nửa là câu nghe. Đậu thì tu vi N3 tăng, ai còn ở Trúc Cơ lên thẳng Kết Đan.</p>
        <ul>
          <li>Đạt khi đúng từ 19/20 câu. Kết quả có ở cuối bài.</li>
          <li>Trượt không mất gì, và thử lại lúc nào cũng được.</li>
          <li>Đồng hồ vẫn chạy khi bạn rời trang, tối đa 19 phút.</li>
        </ul>
      </template>
      <template v-else>
        <p v-if="stage">{{ stage.questions }} câu, nội dung: {{ stage.lessons }}. Một nửa là câu nghe.</p>
        <p v-else>Bài kiểm tra các bài đã học của chặng này. Một nửa là câu nghe.</p>
        <ul>
          <li v-if="stage">Đạt khi đúng từ {{ stage.pass }}/{{ stage.questions }} câu.</li>
          <li>Trượt không mất tu vi hay xu, và thử lại lúc nào cũng được.</li>
          <li>Đồng hồ vẫn chạy khi bạn rời trang<template v-if="stage">, tối đa {{ stage.minutes }} phút</template>.</li>
        </ul>
      </template>
      <ul class="oral-rules">
        <li>Câu chọn đáp án có 30 giây, câu nghe có 60 giây.</li>
        <li>Câu nghe: nghe tối đa 2 lần rồi gõ hoặc nói lại cả câu, cách nào cũng được. Gõ giống từ 80%, nói giống từ 70% là đúng.</li>
      </ul>
      <OralCheck v-if="!resuming" @ready="checked = true" />
      <JapaneseKeyboardHelp />
      <div class="study-actions">
        <button type="button" class="study-button trial-begin" :disabled="busy || !(checked || resuming)" @click="begin">{{ busy ? 'Đang mở…' : 'Bắt đầu' }}</button>
        <RouterLink class="study-button ghost" :to="home">Quay lại</RouterLink>
      </div>
    </section>

    <section v-else-if="question" class="study-panel" aria-labelledby="trial-q">
      <div v-if="battle" class="guard-bar">
        <img v-if="guard" :src="guardArt[guard.kind]" :class="{ hit: feedback?.correct }" alt="" />
        <div><span>Yêu thú còn {{ health - hits }}/{{ health }} máu</span><div class="study-progress hp" aria-hidden="true"><span :style="{ width: `${((health - hits) / health) * 100}%` }"></span></div></div>
      </div>
      <div class="play-meta">
        <span v-if="palace">Tầng {{ Math.floor(question.index / PER_FLOOR) + 1 }}/{{ question.total / PER_FLOOR }} · câu {{ (question.index % PER_FLOOR) + 1 }}/{{ PER_FLOOR }}</span>
        <span v-else-if="dungeon">Ải {{ Math.floor(question.index / PER_ROOM) + 1 }}/{{ question.total / PER_ROOM }} · câu {{ (question.index % PER_ROOM) + 1 }}/{{ PER_ROOM }}</span>
        <span v-else-if="tribulation">Thiên lôi {{ question.index + 1 }}/{{ question.total }}</span>
        <span v-else>Câu {{ question.index + 1 }}/{{ question.total }}</span>
        <span v-if="live" class="shield"><i v-for="n in maxWrong" :key="n" class="bi" :class="n <= shield ? 'bi-shield-fill' : 'bi-shield'" aria-hidden="true"></i>Hộ thể còn {{ shield }}</span>
        <span>{{ seconds }} giây</span>
      </div>
      <div class="timer" :class="{ low: remainingMs < question.limitMs * 0.3 }" aria-hidden="true"><span :style="{ width: `${(remainingMs / question.limitMs) * 100}%` }"></span></div>
      <p class="prompt-label">{{ question.question }}</p>
      <OralQuestion v-if="question.kind !== 'CHOICE'" id="trial-q" ref="oral" :key="`oral-${question.index}`" :trial-id="trial.id" :question="question" :locked="chosen !== null" @answer="answer" />
      <p v-else id="trial-q" class="prompt" :lang="question.promptLang">
        <JapaneseText v-if="question.promptLang === 'ja'" :key="question.index" :text="question.prompt" :readings="false" />
        <template v-else>{{ question.prompt }}</template>
      </p>
      <ol v-if="question.options.length" class="trial-options">
        <li v-for="(option, i) in question.options" :key="option">
          <button type="button" class="trial-option" :lang="question.optionLang" :disabled="chosen !== null"
                  :class="{ chosen: chosen === option, correct: feedback?.correct && chosen === option, wrong: feedback?.correct === false && chosen === option }"
                  @click="choose(option)"><kbd aria-hidden="true">{{ i + 1 }}</kbd>{{ option }}</button>
        </li>
      </ol>
      <button v-if="!live || !question.options.length" type="button" class="study-button ghost dont-know" :disabled="chosen !== null" @click="choose('')">Không biết</button>
      <p v-if="feedback" class="trial-feedback" :class="feedback.correct ? 'ok' : 'no'" role="status">
        {{ feedback.correct ? battle ? 'Đúng, trúng đòn!' : !tribulation ? 'Đúng, phá được cấm chế!' : 'Đúng, đỡ được đạo lôi này!' : feedback.timedOut || remainingMs <= 0 ? 'Hết giờ!' : 'Sai rồi!' }}
      </p>
    </section>

    <template v-else-if="result">
      <RealmBreakthrough v-if="celebrating" :realm="result.realm" :from="result.realm.index === before?.index ? before.fullName : before?.name" @close="celebrating = false" />
      <section class="study-panel result" :class="{ passed: result.passed }" :data-realm="result.realm.index" role="status">
        <template v-if="palace">
          <img v-if="treasure" class="result-treasure" :src="treasureArt(treasure.code)" alt="" />
          <i v-else class="bi" :class="result.passed ? 'bi-gem' : 'bi-door-closed'" aria-hidden="true"></i>
        </template>
        <RealmEmblem v-else-if="!battle && result.passed" class="result-emblem" :realm="result.realm.index" :stage="result.realm.stage" :size="150" animated />
        <i v-else-if="!battle" class="bi" :class="dungeon ? 'bi-door-closed' : 'bi-cloud-lightning-rain'" aria-hidden="true"></i>
        <template v-if="palace">
          <h2>{{ result.passed ? 'Chinh phục Hư Thiên Điện!' : 'Bị đẩy ra khỏi điện' }}</h2>
          <p v-if="result.passed">Đúng {{ result.correct }}/{{ result.total }} câu.<template v-if="treasure"> Bạn nhận được <b>{{ treasure.name }}</b>. {{ treasure.description }}</template><template v-else> Bảo vật đã vào bộ sưu tập của bạn.</template></p>
          <p v-else>Bạn vượt được {{ floors }}/{{ result.total / PER_FLOOR }} tầng. Xem lại các câu sai bên dưới rồi vào lại lúc nào cũng được, miễn là điện còn mở.</p>
        </template>
        <template v-else-if="result.type === 'TRIBULATION'">
          <h2>{{ result.passed ? 'Đột phá thành công!' : 'Chưa qua thiên kiếp' }}</h2>
          <p v-if="result.passed">Bạn đã lên <b>{{ result.realm.fullName }}</b>. Đúng {{ result.correct }}/{{ result.total }} câu.</p>
          <p v-else>Đúng {{ result.correct }} câu. Tu vi vẫn giữ nguyên. Xem lại các câu sai bên dưới rồi thử lại lúc nào cũng được.</p>
        </template>
        <template v-else-if="dungeon">
          <h2>{{ result.passed ? 'Vượt phó bản thành công!' : 'Bị đẩy ra khỏi phó bản' }}</h2>
          <p v-if="result.passed">Bạn đã lên <b>{{ result.realm.fullName }}</b>. Đúng {{ result.correct }}/{{ result.total }} câu.</p>
          <p v-else>Đúng {{ result.correct }} câu. Xem lại các câu sai bên dưới rồi vào lại lúc nào cũng được.</p>
        </template>
        <template v-else-if="battle">
          <img v-if="guard" class="guard-art" :class="{ beaten: result.passed && guard.talked }" :src="guardArt[guard.kind]" alt="" />
          <h2>{{ !result.passed ? `${title} vẫn đứng vững` : guard?.talked ? `Đã hạ ${title}!` : `Thắng trận với ${title}!` }}</h2>
          <template v-if="result.passed">
            <p v-if="guard?.talked">{{ lastGuard ? `Bạn đã chinh phục ${region.stop} cuối cùng. Về bản đồ để ${region.close}.` : `Bạn đã chinh phục ${region.stop} này, ${region.stop} kế tiếp đã mở.` }}</p>
            <p v-else>Còn bài hội thoại của {{ region.stop }} này. Qua nốt thì {{ lastGuard ? region.level === 'N4' ? 'truyền tống trận' : 'bế quan' : `${region.stop} kế tiếp` }} mới mở.</p>
          </template>
          <p v-else>Đúng {{ result.correct }} câu. Xem lại các câu sai bên dưới rồi đánh lại lúc nào cũng được.</p>
        </template>
        <template v-else-if="seclusion">
          <h2 v-if="teleport">{{ !result.passed ? 'Trận pháp chưa sáng' : ascended ? `Truyền tống trận đã sáng! Bạn đã lên ${result.realm.name}` : 'Truyền tống trận đã sáng! Tu vi N4 đã tăng' }}</h2>
          <h2 v-else>{{ !result.passed ? 'Chưa xuất quan được' : ascended ? `Xuất quan! Bạn đã lên ${result.realm.name}` : 'Xuất quan! Tu vi N3 đã tăng' }}</h2>
          <p>Đúng {{ result.correct }}/{{ result.total }} câu{{ oralScore }}. Hiện tại: <b>{{ result.realm.fullName }}</b>, {{ result.realm.percent }}% tu vi.</p>
          <p v-if="teleport && result.passed">Đường tới Loạn Tinh Hải đã thông, khóa N3 đã mở cho bạn.</p>
          <p v-if="!result.passed">Tu vi vẫn giữ nguyên. Xem lại các câu sai bên dưới rồi thử lại lúc nào cũng được.</p>
        </template>
        <template v-else>
          <h2>{{ result.passed ? `Đạt! Bạn lên ${trial.target}` : 'Chưa đạt lần này' }}</h2>
          <p>Đúng {{ result.correct }}/{{ result.total }} câu{{ oralScore }}. Cảnh giới hiện tại của bạn: <b>{{ result.realm.fullName }}</b>.</p>
          <p v-if="!result.passed">Tu vi vẫn giữ nguyên. Xem lại các câu sai bên dưới rồi thử lại lúc nào cũng được.</p>
        </template>
        <div class="study-actions">
          <RouterLink v-if="battle && result.passed && guard && !guard.talked" class="study-button to-talk" :to="{ name: 'course-ai-conversation', params: { courseId: String(route.query.course) }, query: { beast: String(guard.number) } }">Vào hội thoại</RouterLink>
          <RouterLink class="study-button back" :class="{ ghost: battle && result.passed && guard && !guard.talked }" :to="home">{{ palace || battle || route.query.course ? `Về ${region.name}` : 'Về trang Tu luyện' }}</RouterLink>
          <button v-if="ascended" type="button" class="study-button ghost replay" @click="celebrating = true">Xem lại khoảnh khắc đột phá</button>
        </div>
      </section>
      <section v-if="result.mistakes.length" class="study-panel mistakes" aria-labelledby="mistakes">
        <h2 id="mistakes">Câu sai ({{ result.mistakes.length }})</h2>
        <ul>
          <li v-for="(m, i) in result.mistakes" :key="i">
            <strong v-if="m.prompt">{{ m.prompt }}</strong> <span class="study-meta">{{ m.question }}</span>
            <p>Đáp án: <b>{{ m.expected }}</b> · {{ m.timedOut ? `Hết giờ${m.choice ? ` (bạn trả lời: ${m.choice})` : ''}` : m.choice ? `Bạn trả lời: ${m.choice}` : 'Bạn chưa trả lời' }}</p>
            <p v-if="m.note" class="study-meta">{{ m.note }}</p>
          </li>
        </ul>
      </section>
    </template>

    <div v-else-if="busy" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang tải câu hỏi…</div>
  </main>
</template>

<style scoped>
.trial-title { margin: 0 0 14px; color: var(--text-strong); font-size: 24px; font-weight: 700; }
.study-panel + .study-panel { margin-top: 16px; }
.intro ul { margin: 0; padding-left: 20px; color: var(--text-body); line-height: 1.8; }
.play-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; color: var(--text-soft); font-weight: 600; font-variant-numeric: tabular-nums; }
.shield { display: inline-flex; align-items: center; gap: 5px; color: var(--azure); }
.timer { height: 8px; margin: 8px 0 16px; border-radius: 99px; background: var(--jade-wash); overflow: hidden; }
.timer span { display: block; height: 100%; background: var(--azure-fill); }
.timer.low span { background: var(--crimson-fill); }
.prompt-label { margin: 0 !important; }
.prompt { margin: 6px 0 16px !important; color: var(--text-strong) !important; font-size: 28px; font-weight: 700; overflow-wrap: anywhere; }
.trial-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.trial-option { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 56px; padding: 10px 14px; border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface); color: var(--text-strong); font-size: 17px; text-align: left; }
.trial-option:hover:not(:disabled) { border-color: var(--azure); background: var(--surface-2); }
.trial-option kbd { padding: 2px 7px; border-radius: 6px; background: var(--surface-3); color: var(--text-body); font-size: 12px; }
.trial-option.chosen { border-color: var(--azure); }
.trial-option.correct { border-color: var(--moss); background: var(--moss-wash); }
.trial-option.wrong { border-color: var(--crimson); background: var(--crimson-wash); }
.dont-know { margin-top: 12px; }
.trial-feedback { margin: 12px 0 0 !important; font-weight: 700; }
.trial-feedback.ok { color: var(--moss) !important; }
.trial-feedback.no { color: var(--crimson) !important; }
.guard-art { display: block; width: 150px; margin: 0 auto 10px; }
.guard-art.beaten { filter: grayscale(1); opacity: .5; }
.guard-bar { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; color: var(--text-strong); font-weight: 600; font-variant-numeric: tabular-nums; }
.guard-bar img { width: 76px; }
.guard-bar img.hit { animation: hit .4s; }
.guard-bar > div { flex: 1; min-width: 0; }
.guard-bar .hp { margin-top: 6px; }
.guard-bar .hp > span { background: var(--crimson-fill); transition: width .3s; }
@keyframes hit { 25% { transform: translateX(-7px); } 60% { transform: translateX(6px); } }
@media (prefers-reduced-motion: reduce) { .guard-bar img.hit { animation: none; } .guard-bar .hp > span { transition: none; } }
.result { text-align: center; }
.result > i { font-size: 54px; color: var(--text-soft); }
.result.passed { border-color: rgb(var(--realm-rgb) / 60%); background: radial-gradient(circle at 50% 0, rgb(var(--realm-rgb) / 24%), transparent 65%), var(--surface); }
.result-emblem { margin-bottom: 8px; }
.result-treasure { width: 150px; margin-bottom: 8px; filter: drop-shadow(0 0 22px rgb(var(--realm-rgb) / 60%)); }
.result h2 { font-size: 26px; }
.result .study-actions { justify-content: center; }
.mistakes ul { display: grid; gap: 14px; margin: 0; padding: 0; list-style: none; }
.mistakes li { padding-top: 12px; border-top: 1px solid var(--line); }
.mistakes strong { color: var(--text-strong); font-size: 18px; }
.mistakes li p { margin: 4px 0 0; }
@media (max-width: 480px) { .play-meta { gap: 4px 8px; font-size: 13px; } }
</style>
