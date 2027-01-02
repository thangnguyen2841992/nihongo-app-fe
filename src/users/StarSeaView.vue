<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getMyCourses, type MyCourse } from '@/api/study'
import { dateRange } from '@/api/game'
import { TRIAL_ROUTES } from '@/api/cultivation'
import { CORE_GRADES, getStarSea, seaPath, seaRoute, type Island, type IslandBeast, type StarSea } from '@/api/starSea'
import { apiErrorMessage } from '@/services/apiError'
import { beastArt, guardArt, mapArt, treasureArt } from '@/services/starSeaArt'
import { courseRegion, REGIONS, seaCourseRoute } from '@/services/seaCourse'
import './studyPages.css'

/**
 * "Loạn Tinh Hải": a map of the course's lessons, the beast of the week, and the palace that opens at weekends. Opened
 * from a course, it is that course's contents. An N4 course is charted as "Thiên Nam", the land before the sea.
 */
const SHOWN_CORES = 12

const route = useRoute()
const sea = ref<StarSea | null>(null)
const courses = ref<MyCourse[]>([])
const courseId = ref<number>()
const loading = ref(true)
const error = ref('')
/** Which island the panel tells about; the boat's until one is chosen. */
const chosen = ref<number | null>(null)
const info = ref<HTMLElement>()
let request = 0
/** The course it was opened from; without one the learner chooses. */
const ownCourse = computed(() => Number(route.params.courseId) || undefined)

const settled = computed(() => route.query.settled === '1')
const islands = computed(() => sea.value?.chart?.islands ?? [])
/** The places are the chapters of the textbook, and each opens after the one before. */
const gated = computed(() => !!sea.value?.chart?.gated)
const regionId = computed(() => sea.value?.region?.id ?? 'LOAN_TINH_HAI')
const region = computed(() => REGIONS[regionId.value])
const land = computed(() => regionId.value === 'THIEN_NAM')
const art = computed(() => mapArt[regionId.value])
const title = computed(() => (sea.value || !ownCourse.value ? region.value.name : 'Bản đồ khóa học'))
/** The lessons on the map can be studied; a course without a region waits only for the realm that may sail. */
const open = computed(() => (sea.value?.region ? !sea.value.region.closed : !!sea.value?.open))
/** The beast of the week, the palace and their trophies belong to the sea, not to the contents of an N4 course. */
const seaSections = computed(() => !(land.value && ownCourse.value))
/** The N3 course on the other side of the teleport array; null without one. */
const beyond = ref<number | null>(null)
/** A test that leads back to this map. */
const testRoute = (type: 'DUNGEON' | 'SECLUSION' | 'TELEPORT') => ({ name: 'trial', params: { type: TRIAL_ROUTES[type] }, query: { course: String(sea.value?.chart?.courseId) } })
/** The two ways to face the beast of an island; it falls after both. */
const battleRoute = (beast: IslandBeast) => ({ name: 'trial', params: { type: TRIAL_ROUTES.ISLAND }, query: { course: String(sea.value?.chart?.courseId), beast: String(beast.number) } })
const talkRoute = (beast: IslandBeast) => ({ name: 'course-ai-conversation', params: { courseId: String(sea.value?.chart?.courseId) }, query: { beast: String(beast.number) } })
/** The test after the last beast of N4 or N3. */
const seclusion = computed(() => sea.value?.seclusion)
const lessonsLeft = computed(() => (sea.value?.chart ? sea.value.chart.lessons - sea.value.chart.done : 0))
const beastsLeft = computed(() => islands.value.filter((i) => i.beast && !i.beast.beaten).length)
const here = computed(() => {
  const at = islands.value.findIndex((i) => i.state === 'CURRENT')
  return at < 0 ? islands.value.length - 1 : at
})
const selected = computed<Island | null>(() => islands.value[chosen.value ?? here.value] ?? null)
/** The city, the islands, then the palace: placed once for wide screens and once for phones. */
const wide = computed(() => seaRoute(islands.value.length + 2, 4))
const narrow = computed(() => seaRoute(islands.value.length + 2, 2))
const paths = computed(() => [wide.value, narrow.value].map(({ places }) => ({ all: seaPath(places), sailed: seaPath(places.slice(0, here.value + 2)) })))
const place = (i: number) => {
  const w = wide.value.places[i]!, n = narrow.value.places[i]!
  return { '--x': `${w.x}%`, '--y': `${w.y}%`, '--mx': `${n.x}%`, '--my': `${n.y}%` }
}
const palace = computed(() => sea.value?.palace)
const beast = computed(() => sea.value?.beast)
const beastPicture = computed(() => (beast.value ? (beastArt as Record<string, string>)[beast.value.bossKind] : undefined))
const owned = computed(() => sea.value?.treasures.filter((t) => t.count).length ?? 0)

const STATE_LABEL = { CLEARED: 'Đã chinh phục', CURRENT: 'Bạn đang ở đây', VISITED: 'Đã ghé qua', FOG: 'Còn trong sương' }
const stateLabel = (island: Island) => (island.locked ? 'Chưa mở' : STATE_LABEL[island.state])
const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const nextDay = (iso: string) => new Date(Date.parse(iso) + 86_400_000).toISOString().slice(0, 10)

/** Tells about an island; on a phone the panel is far below a tall map. */
async function choose(i: number) {
  chosen.value = i
  await nextTick()
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  info.value?.scrollIntoView?.({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' })
}

function lessonLink(bookId: number | null, lessonId: number | null) {
  return bookId
    ? { name: 'CourseBookDetail', params: { bookId }, query: { courseId: String(courseId.value), lessonId: String(lessonId) } }
    : { name: 'CourseBooks', params: { courseId: courseId.value } }
}

async function load() {
  const mine = ++request
  loading.value = true
  error.value = ''
  try {
    if (ownCourse.value) courseId.value = ownCourse.value
    else if (!courses.value.length) {
      const list = await getMyCourses()
      const studied = (c: MyCourse) => Date.parse(c.lastStudiedAt || c.enrolledAt) || 0
      courses.value = list.filter((c) => Date.parse(c.expiredAt) > Date.now()).sort((a, b) => studied(b) - studied(a))
      courseId.value ??= courses.value[0]?.courseId
    }
    const next = await getStarSea(courseId.value)
    if (mine !== request) return
    sea.value = next
    chosen.value = null
    if (next.region?.id === 'THIEN_NAM' && next.seclusion?.passed) void lookBeyond()
  } catch (e) {
    if (mine === request) error.value = apiErrorMessage(e, 'Chưa tải được bản đồ. Hãy thử lại.')
  } finally {
    if (mine === request) loading.value = false
  }
}
async function lookBeyond() {
  try {
    const mine = courses.value.length ? courses.value : await getMyCourses()
    beyond.value = mine.find((c) => courseRegion(c.courseName) === 'LOAN_TINH_HAI' && Date.parse(c.expiredAt) > Date.now())?.courseId ?? null
  } catch { /* the course list leads there too */ }
}
watch(ownCourse, () => {
  sea.value = null
  courses.value = []
  courseId.value = undefined
  void load()
}, { immediate: true })
</script>

<template>
  <main class="study-page sea-page">
    <header class="study-hero sea-hero" :class="{ land }">
      <p class="study-eyebrow">{{ gated ? region.book : 'Tu luyện ngoài biển' }}</p>
      <h1>{{ title }}</h1>
      <p v-if="land">Mỗi chặng là hai, ba bài của Minna no Nihongo. Học xong các bài rồi hạ yêu thú canh chặng thì chặng kế tiếp mới mở. Cuối đường là truyền tống trận tới Loạn Tinh Hải.</p>
      <p v-else-if="gated">Mỗi đảo là một chương của TRY! N3. Học xong các bài rồi hạ yêu thú canh đảo thì đảo kế tiếp mới mở.</p>
      <p v-else>Mỗi đảo là một chặng bài học. Học xong bài thì sương tan, thuyền đi tiếp. Dọc đường có yêu thú để săn, cuối tuần Hư Thiên Điện mở cửa.</p>
      <label v-if="courses.length > 1" class="course-choice">Bản đồ của khóa
        <select v-model="courseId" :disabled="loading" @change="load">
          <option v-for="c in courses" :key="c.courseId" :value="c.courseId">{{ c.courseName }}</option>
        </select>
      </label>
    </header>

    <p v-if="error" class="study-error" role="alert">{{ error }} <button type="button" @click="load">Thử lại</button></p>
    <div v-if="loading && !sea" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span>Đang mở bản đồ…</div>

    <template v-if="sea && palace && beast">
      <p v-if="settled" class="study-feedback" role="status">{{ ownCourse ? 'Bài thi' : 'Lượt vào Hư Thiên Điện trước' }} đã hết giờ. Câu chưa làm được tính là sai.</p>

      <section class="map-panel" :aria-label="`Bản đồ${sea.chart ? ` ${sea.chart.courseName}` : ''}`">
        <div class="map" :class="{ closed: !open, land }" :style="{ '--rows': wide.rows, '--mrows': narrow.rows }">
          <svg v-for="(path, i) in paths" :key="i" class="route" :class="i ? 'narrow' : 'wide'" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path :d="path.all" class="ahead" />
            <path v-if="open && islands.length" :d="path.sailed" class="sailed" />
          </svg>

          <div class="place city" :style="place(0)">
            <img :src="art.start" alt="" />
            <strong>{{ land ? 'Ngũ Lý Câu' : 'Thiên Tinh Thành' }}</strong>
          </div>
          <component :is="open ? 'button' : 'div'" v-for="(island, i) in islands" :key="island.name" :type="open ? 'button' : undefined"
                     class="place island" :class="[(open ? island.state : 'FOG').toLowerCase(), { selected: open && selected === island }]"
                     :aria-pressed="open ? selected === island : undefined" :style="place(i + 1)" @click="open && choose(i)">
            <img v-if="open && i === here" class="boat" :src="art.traveller" alt="" />
            <img :src="art.stops[i % art.stops.length]" alt="" />
            <img v-if="open && island.beast" class="guard-mark" :class="{ awake: island.beast.awake, beaten: island.beast.beaten }" :src="guardArt[island.beast.kind]" alt="" />
            <span class="mist" aria-hidden="true"></span>
            <strong>{{ island.name }}</strong>
            <small><template v-if="island.chapter">{{ land ? island.chapter : `Chương ${i + 1}` }} · </template>{{ island.done }}/{{ island.lessons }} bài<i v-if="island.locked" class="bi bi-lock-fill" aria-hidden="true"></i><i v-else-if="island.state === 'CLEARED'" class="bi bi-check-circle-fill" aria-hidden="true"></i><span class="visually-hidden"> · {{ stateLabel(island) }}{{ island.beast?.awake ? ', yêu thú đã thức dậy' : '' }}</span></small>
          </component>
          <div v-if="land" class="place palace" :class="{ lit: seclusion?.ready || seclusion?.active || seclusion?.passed }" :style="place(islands.length + 1)">
            <img :src="art.end" alt="" />
            <strong>Loạn Tinh Hải</strong>
            <small>{{ seclusion?.passed ? 'Đã thông' : 'Qua truyền tống trận' }}</small>
          </div>
          <a v-else href="#hu-thien-dien" class="place palace" :class="{ lit: palace.open }" :style="place(islands.length + 1)">
            <img :src="art.end" alt="" />
            <strong>Hư Thiên Điện</strong>
            <small>{{ palace.open ? 'Đang mở' : `Mở ${day(palace.opens)}` }}</small>
          </a>

          <div v-if="!open" class="gate">
            <template v-if="sea.region?.closed === 'TELEPORT'">
              <h2>Bạn đang ở Thiên Nam</h2>
              <p>Hạ hết yêu thú của khóa N4 rồi khởi động cổ truyền tống trận thì mới dịch chuyển được tới đây để học N3.</p>
              <RouterLink class="study-button" :to="sea.region.teleportCourse ? seaCourseRoute(sea.region.teleportCourse) : '/courses'">{{ sea.region.teleportCourse ? 'Về Thiên Nam' : 'Xem các khóa học' }}</RouterLink>
            </template>
            <template v-else-if="gated">
              <h2>Phó bản Luyện Khí</h2>
              <p>Vượt phó bản để lên {{ sea.entry }} thì mới vào học N3 được. 20 câu N5, sai câu thứ 2 là bị đẩy ra. Vào lại lúc nào cũng được.</p>
              <RouterLink class="study-button" :to="testRoute('DUNGEON')">Vào phó bản</RouterLink>
            </template>
            <template v-else>
              <h2>Biển còn phủ sương</h2>
              <p>Cần cảnh giới {{ sea.entry }} để ra khơi. Bạn đang ở {{ sea.realm.fullName }}. Các bài học vẫn mở như thường.</p>
              <RouterLink class="study-button" :to="{ name: 'cultivation' }">Tới trang Tu luyện</RouterLink>
            </template>
          </div>
        </div>

        <div v-if="open" ref="info" class="island-info" aria-live="polite">
          <template v-if="selected">
            <div>
              <h2>{{ selected.name }} <span class="study-badge" :class="{ success: selected.state === 'CLEARED', warning: selected.locked || selected.state === 'FOG' }">{{ stateLabel(selected) }}</span></h2>
              <p v-if="selected.chapter" class="chapter">{{ land ? `Minna no Nihongo, ${selected.chapter.replace('Bài', 'bài')}` : `Chương ${islands.indexOf(selected) + 1}: ${selected.chapter}` }}</p>
              <ol v-if="selected.stops?.length" class="stops">
                <li v-for="stop in selected.stops" :key="stop.lessonId">
                  <span v-if="selected.locked && !stop.done" class="shut"><i class="bi bi-lock-fill" aria-hidden="true"></i>{{ stop.name }}<span class="visually-hidden"> (chưa mở)</span></span>
                  <RouterLink v-else :to="lessonLink(stop.bookId, stop.lessonId)"><i class="bi" :class="stop.done ? 'bi-check-circle-fill' : 'bi-circle'" aria-hidden="true"></i>{{ stop.name }}<span v-if="stop.done" class="visually-hidden"> (đã xong)</span></RouterLink>
                </li>
              </ol>
              <p v-else>{{ selected.first }}<template v-if="selected.last !== selected.first"> đến {{ selected.last }}</template></p>
              <p v-if="selected.locked" class="lock-note">Học xong bài và hạ yêu thú ở các {{ region.stop }} trước thì {{ region.stop }} này mới mở.</p>
              <div class="study-progress" aria-hidden="true"><span :style="{ width: `${(selected.done / selected.lessons) * 100}%` }"></span></div>
              <p class="study-meta">Đã xong {{ selected.done }}/{{ selected.lessons }} bài của {{ region.stop }} · cả khóa {{ sea.chart!.done }}/{{ sea.chart!.lessons }} bài</p>
            </div>
            <button v-if="selected.locked" type="button" class="study-button secondary back-to-boat" @click="choose(here)">Về {{ region.stop }} đang học</button>
            <RouterLink v-else-if="selected.nextLessonId" class="study-button sail" :to="lessonLink(selected.nextBookId, selected.nextLessonId)">{{ selected.state === 'CURRENT' ? 'Học tiếp' : `Học bài ở ${region.stop} này` }}</RouterLink>
            <section v-if="selected.beast" class="guard" :class="{ awake: selected.beast.awake }" aria-labelledby="guard-title">
              <img :src="guardArt[selected.beast.kind]" :class="{ beaten: selected.beast.beaten }" alt="" />
              <div>
                <h3 id="guard-title">{{ selected.beast.name }}</h3>
                <p v-if="selected.beast.beaten">Bạn đã hạ yêu thú canh {{ region.stop }} này.</p>
                <p v-else-if="selected.beast.awake">Yêu thú canh {{ region.stop }} đã thức dậy. Thắng cả hai phần thì qua {{ region.stop }}, làm phần nào trước cũng được. Mọi câu chỉ hỏi những gì đã học ở {{ region.stop }} này.</p>
                <p v-else>Yêu thú canh {{ region.stop }} còn ngủ. Học xong các bài của {{ region.stop }} thì nó thức dậy.</p>
                <ul v-if="!selected.beast.beaten">
                  <li>
                    <span><b>Trận đánh</b> {{ selected.beast.questions }} câu nghe, ngữ pháp, từ vựng. Đúng {{ selected.beast.pass }} câu là thắng.</span>
                    <span v-if="selected.beast.fought" class="won"><i class="bi bi-check-circle-fill" aria-hidden="true"></i>Đã thắng</span>
                    <RouterLink v-else-if="selected.beast.awake" class="study-button fight" :to="battleRoute(selected.beast)">Đánh yêu thú</RouterLink>
                  </li>
                  <li>
                    <span><b>Hội thoại: {{ selected.beast.talk }}</b> Nói đúng {{ selected.beast.talkLines }} câu, dùng {{ selected.beast.talkPatterns }} mẫu ngữ pháp của {{ region.stop }}.</span>
                    <span v-if="selected.beast.talked" class="won"><i class="bi bi-check-circle-fill" aria-hidden="true"></i>Đã qua</span>
                    <RouterLink v-else-if="selected.beast.awake" class="study-button talk" :to="talkRoute(selected.beast)">Vào hội thoại</RouterLink>
                  </li>
                </ul>
              </div>
            </section>
          </template>
          <template v-else-if="!sea.chart">
            <p>Bạn chưa có khóa học còn hạn nên bản đồ còn trống.</p>
            <RouterLink class="study-button" to="/courses">Xem các khóa học</RouterLink>
          </template>
          <template v-else-if="!sea.chart.islands">
            <p>Chưa đọc được danh sách bài học lúc này.<template v-if="seaSections"> Yêu thú và Hư Thiên Điện vẫn mở.</template></p>
            <button type="button" class="study-button secondary" @click="load">Tải lại bản đồ</button>
          </template>
          <p v-else>Khóa này chưa có bài học nào.</p>
        </div>
        <nav v-if="open && !land" class="city-links" aria-label="Thiên Tinh Thành">
          <span>Ghé Thiên Tinh Thành:</span>
          <RouterLink to="/user/shop">Cửa hàng</RouterLink>
          <RouterLink to="/user/game">Giải đấu</RouterLink>
          <RouterLink to="/user/friends">Bạn bè</RouterLink>
        </nav>
      </section>

      <section v-if="seclusion" class="study-panel seclusion" :class="{ lit: seclusion.ready || seclusion.active }" aria-labelledby="seclusion-title">
        <h2 id="seclusion-title">{{ region.closing }}</h2>
        <template v-if="seclusion.passed && land">
          <p>Truyền tống trận đã khởi động, đường tới Loạn Tinh Hải đã thông. Tu vi N4 được cộng {{ seclusion.bonus }}%.</p>
          <RouterLink class="study-button beyond" :to="beyond ? seaCourseRoute(beyond) : '/courses'">{{ beyond ? 'Dịch chuyển tới Loạn Tinh Hải' : 'Xem khóa học N3' }}</RouterLink>
        </template>
        <p v-else-if="seclusion.passed">Bạn đã xuất quan, tu vi N3 được cộng {{ seclusion.bonus }}%.</p>
        <template v-else>
          <p>{{ land ? 'Hạ hết yêu thú của Thiên Nam thì khởi động cổ truyền tống trận để tới Loạn Tinh Hải' : 'Đi hết Loạn Tinh Hải thì bế quan để đột phá' }}: {{ seclusion.questions }} câu {{ region.level }}, đúng từ {{ seclusion.pass }} câu. Đậu thì <template v-if="seclusion.target">lên thẳng {{ seclusion.target }} và </template>tu vi {{ region.level }} được cộng {{ seclusion.bonus }}%.</p>
          <RouterLink v-if="seclusion.active || seclusion.ready" class="study-button seclude" :to="testRoute(land ? 'TELEPORT' : 'SECLUSION')">{{ seclusion.active ? 'Làm tiếp' : region.closing }}</RouterLink>
          <p v-else-if="lessonsLeft" class="palace-state">Còn {{ lessonsLeft }} bài{{ beastsLeft ? ` và ${beastsLeft} yêu thú` : '' }} nữa thì mở.</p>
          <p v-else-if="beastsLeft" class="palace-state">Còn {{ beastsLeft }} yêu thú nữa thì mở.</p>
        </template>
      </section>

      <template v-if="seaSections">
      <div class="sea-grid">
        <section class="study-panel beast" aria-labelledby="beast-title">
          <h2 id="beast-title">Yêu thú tuần này</h2>
          <img v-if="beastPicture" class="beast-art" :class="{ beaten: beast.battle?.status === 'DEFEATED' }" :src="beastPicture" alt="" />
          <h3>{{ beast.bossName }}</h3>
          <template v-if="beast.battle?.status === 'DEFEATED'"><p>Bạn đã hạ nó và lấy được yêu đan. Yêu thú mới nổi lên vào thứ Hai.</p></template>
          <template v-else-if="beast.battle">
            <div class="study-progress hp" aria-hidden="true"><span :style="{ width: `${(beast.battle.hp / beast.battle.maxHp) * 100}%` }"></span></div>
            <p>Còn {{ beast.battle.hp }}/{{ beast.battle.maxHp }} máu. Sửa đúng một câu sai là một đòn.</p>
          </template>
          <p v-else-if="beast.canStart">Nó lớn lên từ {{ beast.wrongAnswers }} câu bạn từng làm sai. Hạ nó để lấy yêu đan và +{{ beast.defeatXp }} XP.</p>
          <p v-else>Cần ít nhất {{ beast.minWrongAnswers }} câu từng làm sai thì yêu thú mới nổi lên. Bạn đang có {{ beast.wrongAnswers }}.</p>
          <RouterLink v-if="beast.battle?.status === 'ACTIVE' || beast.canStart" class="study-button hunt" to="/user/boss">{{ beast.battle ? 'Đánh tiếp' : 'Đi săn' }}</RouterLink>
        </section>

        <section id="hu-thien-dien" class="study-panel" :class="{ lit: palace.open && sea.open && !palace.conquered }" aria-labelledby="palace-title">
          <h2 id="palace-title">Hư Thiên Điện</h2>
          <ol class="floors" reversed>
            <li v-for="(level, i) in [...palace.floors].reverse()" :key="i"><span>Tầng {{ palace.floors.length - i }}</span><span>{{ palace.perFloor }} câu {{ level }}</span></li>
          </ol>
          <p>Vượt đủ {{ palace.floors.length }} tầng thì nhận một bảo vật. Được sai tối đa {{ palace.shield }} câu.</p>
          <p v-if="palace.active" class="palace-state">Bạn đang ở tầng {{ Math.floor(palace.active.position / palace.perFloor) + 1 }}, đồng hồ vẫn chạy.</p>
          <p v-else-if="!sea.open" class="palace-state">Từ {{ sea.entry }} trở lên mới vào được.</p>
          <p v-else-if="palace.conquered" class="palace-state">Bạn đã chinh phục điện tuần này. Điện mở lại vào thứ Bảy tới.</p>
          <p v-else-if="!palace.open" class="palace-state">Mở cửa thứ Bảy và Chủ nhật, {{ dateRange(palace.opens, nextDay(palace.opens)) }}.</p>
          <RouterLink v-if="palace.active || (sea.open && palace.open && !palace.conquered)" class="study-button enter" :to="{ name: 'trial', params: { type: 'palace' } }">{{ palace.active ? 'Quay lại điện' : 'Vào điện' }}</RouterLink>
        </section>
      </div>

      <section class="study-panel" aria-labelledby="cores-title">
        <h2 id="cores-title">Yêu đan <small>({{ sea.cores.length }})</small></h2>
        <p v-if="!sea.cores.length">Hạ yêu thú đầu tiên để có viên yêu đan đầu tiên. Yêu thú càng nhiều máu, yêu đan càng quý.</p>
        <ul v-else class="cores">
          <li v-for="core in sea.cores.slice(0, SHOWN_CORES)" :key="core.week">
            <span class="core" :class="[core.kind, `grade-${core.grade}`]" aria-hidden="true"></span>
            <strong>{{ CORE_GRADES[core.grade] }}</strong>
            <small>{{ core.beast }}<br />Tuần {{ day(core.week) }}</small>
          </li>
        </ul>
        <p v-if="sea.cores.length > SHOWN_CORES" class="study-meta">và {{ sea.cores.length - SHOWN_CORES }} viên cũ hơn</p>
      </section>

      <section class="study-panel" aria-labelledby="treasures-title">
        <h2 id="treasures-title">Bảo vật <small>({{ owned }}/{{ sea.treasures.length }})</small></h2>
        <ul class="treasures">
          <li v-for="t in sea.treasures" :key="t.code" :class="{ locked: !t.count }">
            <img :src="treasureArt(t.code)" alt="" />
            <strong>{{ t.name }}<template v-if="t.count > 1"> ×{{ t.count }}</template></strong>
            <small>{{ t.count ? t.description : 'Chưa có' }}</small>
          </li>
        </ul>
      </section>
      </template>
    </template>
  </main>
</template>

<style scoped>
.sea-hero { background: linear-gradient(100deg, rgb(6 18 38 / 92%), rgb(16 58 88 / 72%)), radial-gradient(circle at 85% 20%, #3d6fa8, transparent 55%), #071427; }
.sea-hero.land { background: linear-gradient(100deg, rgb(8 34 28 / 92%), rgb(30 84 62 / 72%)), radial-gradient(circle at 85% 20%, #6ba86a, transparent 55%), #0c2a22; }
.course-choice { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 16px; color: var(--text-strong); font-weight: 600; }
.course-choice select { max-width: 100%; min-height: 42px; padding: 8px 12px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); color: var(--text-strong); }
.study-panel, .map-panel, .study-feedback { margin-top: 16px; }
.map-panel { overflow: hidden; border: 1px solid var(--line-strong); border-radius: 16px; background: var(--surface); }

.map { position: relative; height: calc(var(--rows) * 190px); background:
  radial-gradient(1px 1px at 12% 18%, #fff, transparent), radial-gradient(1.5px 1.5px at 31% 62%, #cfe9ff, transparent), radial-gradient(1px 1px at 47% 27%, #fff, transparent),
  radial-gradient(2px 2px at 66% 71%, #ffeeb8, transparent), radial-gradient(1px 1px at 79% 34%, #fff, transparent), radial-gradient(1.5px 1.5px at 92% 58%, #cfe9ff, transparent),
  radial-gradient(ellipse at 75% 90%, rgb(110 70 190 / 45%), transparent 55%), radial-gradient(ellipse at 20% 15%, rgb(48 130 170 / 45%), transparent 55%), linear-gradient(#071630, #0b2c48);
  background-size: 260px 200px, 340px 260px, 300px 220px, 420px 300px, 280px 240px, 380px 280px, auto, auto, auto; }
.map.land { background: url('@/assets/thien-nam/ridges.svg') 0 0 / 640px 190px, radial-gradient(ellipse at 78% 8%, rgb(240 214 140 / 30%), transparent 45%), linear-gradient(#3b7668, #24564a); }
.route { position: absolute; inset: 0; width: 100%; height: 100%; }
.route path { fill: none; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.ahead { stroke: rgb(190 225 245 / 38%); stroke-width: 2; stroke-dasharray: 2 9; }
.sailed { stroke: var(--gold); stroke-width: 3; }
.route.narrow { display: none; }

.place { position: absolute; left: var(--x); top: var(--y); display: grid; justify-items: center; width: 170px; padding: 0; border: 0; background: none; color: #eaf4fb; font: inherit; line-height: 1.3; text-align: center; text-decoration: none; text-shadow: 0 1px 4px #03101f, 0 0 10px #03101f; transform: translate(-50%, -50%); }
.place > img:not(.boat, .guard-mark) { width: 118px; height: 84px; object-fit: contain; transition: filter .3s, transform .2s; }
.place.city > img, .place.palace > img { width: 138px; height: 108px; }
.place strong { font-size: 15px; font-weight: 700; }
.place small { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; }
.place small .bi { color: var(--moss); }
.place small .bi-lock-fill { color: inherit; }
button.place { cursor: pointer; border-radius: 14px; }
button.place:hover > img:not(.boat, .guard-mark) { transform: translateY(-3px); }
.place:focus-visible { outline: 3px solid var(--gold); outline-offset: 3px; }
.place.selected strong { color: var(--gold); }
.place.cleared > img:not(.boat, .guard-mark) { filter: drop-shadow(0 0 12px rgb(var(--gold-rgb) / 55%)); }
.place.current > img:not(.boat, .guard-mark) { filter: drop-shadow(0 0 16px rgb(120 215 255 / 75%)); }
.place.fog > img { filter: grayscale(.75) brightness(.6); }
.mist { display: none; }
.place.fog .mist { position: absolute; top: 22px; display: block; width: 160px; height: 58px; border-radius: 50%; background: radial-gradient(ellipse at 30% 55%, rgb(196 218 235 / 62%), transparent 60%), radial-gradient(ellipse at 72% 45%, rgb(176 202 224 / 55%), transparent 60%); filter: blur(5px); animation: drift 9s ease-in-out infinite alternate; }
.boat { position: absolute; z-index: 1; top: 34px; left: 0; width: 54px; animation: bob 3.2s ease-in-out infinite; }
.guard-mark { position: absolute; z-index: 1; top: 30px; right: 2px; width: 50px; height: 50px; object-fit: contain; opacity: .7; }
.guard-mark.awake { opacity: 1; filter: drop-shadow(0 0 10px #ff8a7a); }
.place.palace > img { filter: saturate(.5) brightness(.75); }
.place.palace.lit > img { filter: drop-shadow(0 0 20px #a987ff); }
.land .place.palace.lit > img { filter: drop-shadow(0 0 20px #8ff0ff); }
@keyframes bob { 50% { transform: translateY(-5px) rotate(2deg); } }
@keyframes drift { from { transform: translateX(-8px); } to { transform: translateX(8px); } }

.gate { position: absolute; inset: 0; display: grid; align-content: center; justify-items: center; gap: 6px; padding: 24px; background: rgb(5 16 32 / 68%); text-align: center; }
.gate h2 { margin: 0; color: #fff; font-size: 26px; font-weight: 700; }
.gate p { max-width: 46ch; margin: 0 0 8px; color: #dcebf5; line-height: 1.6; }
.closed .place :is(strong, small) { visibility: hidden; }
.closed .place > img { filter: grayscale(.7) brightness(.5); }

.island-info { scroll-margin: 90px 0 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px 24px; padding: 18px 22px; border-top: 1px solid var(--line); }
.island-info > div { flex: 1 1 300px; min-width: 0; }
.island-info h2 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; margin: 0 0 4px; color: var(--text-strong); font-size: 19px; font-weight: 700; }
.island-info p { margin: 0 0 10px; color: var(--text-body); }
.island-info .chapter { color: var(--text-strong); font-weight: 600; }
.stops { display: grid; gap: 4px; margin: 0 0 12px; padding: 0; list-style: none; }
.stops :is(a, .shut) { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--line); border-radius: 10px; color: var(--text-body); text-decoration: none; }
.stops a:hover { border-color: var(--line-strong); background: var(--surface-2); color: var(--text-strong); }
.stops .bi { color: var(--text-soft); } .stops .bi-check-circle-fill { color: var(--moss); }
.stops .shut { border-style: dashed; color: var(--text-soft); }
.island-info .study-meta { margin: 8px 0 0; }
.island-info > .guard { flex: 1 1 100%; display: flex; align-items: flex-start; gap: 18px; padding: 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface-2); }
.guard.awake { border-color: var(--crimson); }
.guard > img { flex: none; width: 120px; }
.guard:not(.awake) > img { opacity: .55; }
.guard > img.beaten, .guard-mark.beaten { filter: grayscale(1); opacity: .5; }
.guard > div { flex: 1; min-width: 0; }
.guard h3 { margin: 0 0 4px; color: var(--text-strong); font-size: 18px; font-weight: 700; }
.guard ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.guard li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding-top: 10px; border-top: 1px solid var(--line); color: var(--text-body); }
.guard li > span:first-child { flex: 1 1 240px; }
.guard li b { display: block; color: var(--text-strong); }
.guard .won { display: inline-flex; align-items: center; gap: 6px; color: var(--moss); font-weight: 600; }
.city-links { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 18px; padding: 0 22px 16px; color: var(--text-soft); font-size: 14px; }
.city-links a { display: inline-flex; align-items: center; min-height: 32px; color: var(--jade); font-weight: 600; }

.sea-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.beast { display: grid; justify-items: center; align-content: start; text-align: center; }
.beast h2 { justify-self: start; }
.beast h3 { margin: 6px 0 8px; color: var(--text-strong); font-size: 20px; font-weight: 700; }
.beast-art { width: min(230px, 80%); }
.beast-art.beaten { filter: grayscale(1); opacity: .5; }
.hp { width: min(260px, 100%); margin-bottom: 10px; }
.hp span { background: var(--crimson-fill); }
.floors { display: grid; justify-items: center; gap: 5px; margin: 0 0 14px; padding: 0; list-style: none; }
.floors li { display: flex; justify-content: space-between; width: calc(56% + var(--i, 0) * 11%); padding: 7px 14px; border: 1px solid #6f56b8; border-radius: 8px; background: #2a1d55; color: #efe7ff; font-size: 14px; }
.floors li:nth-child(2) { --i: 1; } .floors li:nth-child(3) { --i: 2; } .floors li:nth-child(4) { --i: 3; } .floors li:nth-child(5) { --i: 4; }
.study-panel.lit { border-color: #9a7be8; box-shadow: 0 0 26px rgb(154 123 232 / 35%); }
.seclusion p:last-child { margin-bottom: 0; }
.palace-state { color: var(--text-strong) !important; font-weight: 600; }

.cores, .treasures { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 18px 12px; margin: 0; padding: 0; list-style: none; text-align: center; }
.treasures { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.cores li, .treasures li { display: grid; justify-items: center; align-content: start; gap: 3px; }
.cores strong, .treasures strong { color: var(--text-strong); }
.cores small, .treasures small { color: var(--text-soft); line-height: 1.45; }
.core { --c: 47 143 123; width: 46px; height: 46px; margin-bottom: 5px; border-radius: 50%; background: radial-gradient(circle at 34% 28%, #fff, rgb(var(--c)) 42%, rgb(0 0 0 / 55%) 130%); }
.core.dragon { --c: 58 132 235; } .core.octopus { --c: 214 72 146; } .core.eel { --c: 226 178 32; }
.core.grade-2 { box-shadow: 0 0 14px rgb(var(--c) / 75%); }
.core.grade-3 { box-shadow: 0 0 0 3px var(--gold), 0 0 24px 5px rgb(var(--c) / 85%); }
.treasures img { width: 84px; height: 84px; }
.treasures .locked img { filter: brightness(0) invert(.55); opacity: .4; }
.treasures .locked strong { color: var(--text-soft); }

@media (max-width: 760px) {
  .island-info > .guard { display: block; padding: 14px; }
  .guard > img { float: left; width: 84px; margin: 0 12px 4px 0; }
  .guard ul { clear: both; }
  .map { height: calc(var(--mrows) * 168px); }
  .map.land { background-size: 560px 168px, auto, auto; }
  .place { left: var(--mx); top: var(--my); width: 150px; }
  .route.wide { display: none; } .route.narrow { display: block; }
  .sea-grid { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .cores, .treasures { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  /* The invitation stays near the top of a tall map. */
  .gate { align-content: start; padding-top: 90px; }
}
@media (prefers-reduced-motion: reduce) { .boat, .mist { animation: none; } .place > img:not(.boat, .guard-mark) { transition: none; } }
</style>
