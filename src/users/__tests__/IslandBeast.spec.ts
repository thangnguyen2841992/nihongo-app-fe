import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import AiConversationView from '../AiConversationView.vue'
import StarSeaView from '../StarSeaView.vue'
import TrialView from '../TrialView.vue'

/** The beasts that guard the islands of N3: a battle and a conversation about the island's own lessons. */
const mocks = vi.hoisted(() => ({
  get: vi.fn(), post: vi.fn(), push: vi.fn(), replace: vi.fn(), route: { params: {} as Record<string, string>, query: {} as Record<string, string> },
}))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ push: mocks.push, replace: mocks.replace }) }))

const realm = { index: 1, name: 'Trúc Cơ', fullName: 'Trúc Cơ sơ kỳ', shortName: 'Trúc Cơ sơ', perfected: false, stage: 1, percent: 0, levelXp: 0, nextLevelXp: 35 }
const beast = (over: object = {}) => ({
  number: 1, name: 'Thiết Giáp Huyền Quy', kind: 'turtle', awake: false, fought: false, talked: false, beaten: false,
  questions: 15, pass: 13, minutes: 12, talk: 'Kể chuyện leo núi', talkLines: 4, talkPatterns: 3, ...over,
})
const stop = (lessonId: number, done: boolean) => ({ lessonId, bookId: 6, name: `Bài ${lessonId}`, done })
const sea = (first: object, done = 2, seclusion: object | null = null) => ({
  realm, entry: 'Trúc Cơ', open: true, cores: [], treasures: [], seclusion,
  chart: { courseId: 7, courseName: 'Khóa học N3', lessons: 4, done: seclusion ? 4 : done, gated: true, islands: [
    { name: 'Khôi Tinh Đảo', state: 'CURRENT', lessons: 2, done, first: 'Bài 1', last: 'Bài 2', nextLessonId: done < 2 ? 2 : null, nextBookId: done < 2 ? 6 : null, chapter: 'Núi', stops: [stop(1, true), stop(2, done > 1)], beast: first },
    { name: 'Bạch Sa Đảo', state: 'FOG', lessons: 2, done: 0, first: 'Bài 3', last: 'Bài 4', nextLessonId: 3, nextBookId: 6, chapter: 'Kuro', stops: [stop(3, false), stop(4, false)], locked: true, beast: beast({ number: 2, name: 'Bạch Sa Giao Long', kind: 'dragon' }) },
  ] },
  beast: { weekStart: '2026-12-28', weekEnd: '2027-01-03', bossName: 'Lôi Man', bossKind: 'eel', wrongAnswers: 0, minWrongAnswers: 3, canStart: false, battle: null, defeatedTotal: 0, defeatXp: 50 },
  palace: { open: false, opens: '2027-01-02', conquered: false, conquests: 0, floors: [], perFloor: 4, shield: 3, minutes: 16, active: null },
})
const stubs = {
  RouterLink: { props: ['to'], template: '<a :href="JSON.stringify(to)"><slot /></a>' }, JapaneseText: true, JapaneseReadingToggle: true, JapaneseKeyboardHelp: true,
  OralCheck: { template: '<i />', mounted() { (this as unknown as { $emit: (e: string) => void }).$emit('ready') } },
}
const link = (a: { attributes: (name: string) => string | undefined }) => JSON.parse(a.attributes('href')!)

beforeEach(() => {
  vi.resetAllMocks()
  mocks.route.params = { courseId: '7' }
  mocks.route.query = {}
})
enableAutoUnmount(afterEach)

describe('on the map', () => {
  async function open(data: object) {
    mocks.get.mockResolvedValue({ data })
    const wrapper = mount(StarSeaView, { global: { stubs } })
    await flushPromises()
    return wrapper
  }
  it('sleeps until the lessons of its island are finished', async () => {
    const wrapper = await open(sea(beast(), 1))
    expect(wrapper.get('.guard').text()).toContain('Học xong các bài của đảo thì nó thức dậy')
    expect(wrapper.find('.fight').exists() || wrapper.find('.talk').exists()).toBe(false)
    expect(wrapper.findAll('.guard-mark')).toHaveLength(2)
  })
  it('once awake leads to its battle and its conversation', async () => {
    const wrapper = await open(sea(beast({ awake: true })))
    expect(wrapper.find('.sail').exists()).toBe(false)
    expect(link(wrapper.get('.fight'))).toEqual({ name: 'trial', params: { type: 'island' }, query: { course: '7', beast: '1' } })
    expect(link(wrapper.get('.talk'))).toEqual({ name: 'course-ai-conversation', params: { courseId: '7' }, query: { beast: '1' } })
  })
  it('shows which half is won, and nothing left to do when beaten', async () => {
    const half = await open(sea(beast({ awake: true, fought: true })))
    expect(half.find('.fight').exists()).toBe(false)
    expect(half.get('.won').text()).toBe('Đã thắng')
    expect(half.find('.talk').exists()).toBe(true)
    const beaten = await open(sea(beast({ fought: true, talked: true, beaten: true })))
    expect(beaten.get('.guard').text()).toContain('Bạn đã hạ yêu thú canh đảo này')
    expect(beaten.find('.guard li').exists()).toBe(false)
  })
  it('holds back the seclusion when only beasts are left', async () => {
    const rules = { ready: false, passed: false, target: 'Kết Đan', questions: 20, pass: 19, minutes: 19, bonus: 20, active: null }
    expect((await open(sea(beast({ awake: true }), 2, rules))).get('.seclusion').text()).toContain('Còn 2 yêu thú nữa thì mở')
  })
})

/** "Thiên Nam": the same map over the lessons of Minna no Nihongo, ending at the teleport array. */
describe('in N4', () => {
  const rules = { ready: false, passed: false, target: 'Trúc Cơ', questions: 20, pass: 19, minutes: 19, bonus: 20, active: null }
  const region = { id: 'THIEN_NAM', name: 'Thiên Nam', level: 'N4', closed: null, teleportCourse: null, closing: 'TELEPORT' }
  const wolf = (over: object = {}) => beast({ number: 101, name: 'Thanh Ngưu Sơn Lang', kind: 'wolf', ...over })
  function land(first: object, closing: object = rules) {
    const data = sea(first, 2, closing)
    data.chart.courseName = 'Khóa học N4'
    data.chart.islands[0]!.chapter = 'Bài 26–27'
    return { ...data, open: false, realm: { ...realm, index: 0, name: 'Luyện Khí' }, region }
  }
  async function open(data: object, mine: object[] = []) {
    mocks.get.mockImplementation(async (url: string) => ({ data: url.includes('star-sea') ? data : mine }))
    const wrapper = mount(StarSeaView, { global: { stubs } })
    await flushPromises()
    return wrapper
  }

  it('is open from Luyện Khí and speaks of stops and lessons', async () => {
    const wrapper = await open(land(wolf({ awake: true })))
    expect(wrapper.get('h1').text()).toBe('Thiên Nam')
    expect(wrapper.find('.gate').exists()).toBe(false)
    expect(wrapper.findAll('button.island')[0]!.text()).toContain('Bài 26–27 · 2/2 bài')
    expect(wrapper.get('.chapter').text()).toBe('Minna no Nihongo, bài 26–27')
    expect(wrapper.get('.guard').text()).toContain('Yêu thú canh chặng đã thức dậy')
    expect(link(wrapper.get('.fight')).query).toEqual({ course: '7', beast: '101' })
    expect(wrapper.get('.island-info').text()).not.toContain('đảo')
    expect(wrapper.find('#hu-thien-dien').exists() || wrapper.find('.city-links').exists()).toBe(false)
  })
  it('leads to the teleport array once every beast is beaten', async () => {
    expect((await open(land(wolf({ awake: true })))).get('.seclusion').text()).toContain('Còn 2 yêu thú nữa thì mở')
    const ready = await open(land(wolf({ beaten: true }), { ...rules, ready: true }))
    expect(ready.get('.seclusion h2').text()).toBe('Khởi động truyền tống trận')
    expect(link(ready.get('.seclude'))).toEqual({ name: 'trial', params: { type: 'teleport' }, query: { course: '7' } })
  })
  it.each([
    ['the N3 course', [{ courseId: 9, courseName: 'N3 cũ', expiredAt: '2020-01-01' }, { courseId: 3, courseName: 'Khóa học N3', expiredAt: '2999-01-01' }], { name: 'course-star-sea', params: { courseId: '3' } }],
    ['the shop, without one', [{ courseId: 7, courseName: 'Khóa học N4', expiredAt: '2999-01-01' }], '/courses'],
  ])('once passed leads to %s', async (_, mine, to) => {
    const wrapper = await open(land(wolf({ beaten: true }), { ...rules, passed: true }), mine)
    expect(link(wrapper.get('.beyond'))).toEqual(to)
  })
  it('the sea sends an N4 learner back to the array, and others to the dungeon', async () => {
    const closed = (reason: string, teleportCourse: number | null) => open({ ...sea(beast()), region: { ...region, id: 'LOAN_TINH_HAI', level: 'N3', closed: reason, teleportCourse } })
    const back = await closed('TELEPORT', 4)
    expect(link(back.get('.gate a'))).toEqual({ name: 'course-star-sea', params: { courseId: '4' } })
    expect(back.find('button.island').exists() || back.find('.island-info').exists()).toBe(false)
    expect(link((await closed('DUNGEON', null)).get('.gate a')).params).toEqual({ type: 'dungeon' })
  })
  it('the array tells what it opens', async () => {
    const at = { ...realm, percent: 20 }
    mocks.route.params = { type: 'teleport' }
    mocks.route.query = { course: '7' }
    mocks.get.mockResolvedValue({ data: { dungeon: null, active: null, realm: { ...realm, index: 0 }, stage: null } })
    mocks.post.mockImplementation(async (url: string) => ({ data: url.endsWith('/trials') ? { id: 't', type: 'TELEPORT', position: 19, total: 20, wrong: 0, target: 'Cổ truyền tống trận' }
      : url.endsWith('/next') ? { kind: 'CHOICE', index: 19, total: 20, prompt: '山', question: '?', promptLang: 'ja', optionLang: 'vi', options: ['a', 'b'], limitMs: 30000, remainingMs: 30000 }
        : url.endsWith('/answers') ? { index: 19, correct: null, wrong: 0, result: { type: 'TELEPORT', passed: true, correct: 20, total: 20, realm: at, levels: [], mistakes: [] } } : { quests: [] } }))
    const wrapper = mount(TrialView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('.intro').text()).toContain('20 câu về cả cấp N4')
    await wrapper.get('.trial-begin').trigger('click')
    await flushPromises()
    await new Promise((r) => setTimeout(r, 320))
    await wrapper.get('.trial-option').trigger('click')
    await flushPromises()
    expect(wrapper.get('.result h2').text()).toBe('Truyền tống trận đã sáng! Bạn đã lên Trúc Cơ')
    expect(wrapper.get('.result .back').text()).toBe('Về Thiên Nam')
  })
})

describe('in battle', () => {
  async function fight(index: number, wrong: number, answer: object, over: object = {}) {
    mocks.route.params = { type: 'island' }
    mocks.route.query = { course: '7', beast: '1' }
    mocks.get.mockImplementation(async (url: string) => ({ data: url.includes('star-sea') ? sea(beast({ awake: true, ...over })) : { dungeon: null, active: null, realm, stage: null } }))
    mocks.post.mockImplementation(async (url: string) => ({ data: url.endsWith('/trials') ? { id: 't', type: 'ISLAND', position: index, total: 15, wrong, target: 'Thiết Giáp Huyền Quy' }
      : url.endsWith('/next') ? { kind: 'CHOICE', index, total: 15, prompt: '山', question: '?', promptLang: 'ja', optionLang: 'vi', options: ['a', 'b'], limitMs: 30000, remainingMs: 30000 }
        : url.endsWith('/answers') ? { index, timedOut: false, ...answer } : { quests: [] } }))
    const wrapper = mount(TrialView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('.trial-begin').trigger('click')
    await flushPromises()
    return wrapper
  }
  async function reply(wrapper: Awaited<ReturnType<typeof fight>>) {
    await new Promise((r) => setTimeout(r, 320))
    await wrapper.get('.trial-option').trigger('click')
    await flushPromises()
  }
  const result = (passed: boolean) => ({ type: 'ISLAND', passed, correct: 13, total: 15, realm, levels: [], mistakes: [] })
  const ended = (wrapper: Awaited<ReturnType<typeof fight>>) => vi.waitFor(() => expect(wrapper.find('.result').exists()).toBe(true), { timeout: 2500 })

  it('names the beast it fights and loses health with each hit', async () => {
    const wrapper = await fight(5, 1, { correct: true, wrong: 1, result: null })
    expect(mocks.post).toHaveBeenCalledWith(expect.stringContaining('/trials'), { type: 'ISLAND', beast: 1 })
    expect(wrapper.get('h1').text()).toBe('Thiết Giáp Huyền Quy')
    expect(wrapper.get('.guard-bar').text()).toContain('còn 9/13 máu')
    expect(wrapper.get('.shield').text()).toContain('còn 1')
    await reply(wrapper)
    expect(wrapper.get('.guard-bar').text()).toContain('còn 8/13 máu')
    expect(wrapper.get('.trial-feedback').text()).toBe('Đúng, trúng đòn!')
  })
  it('after a win leads on to the conversation, without a breakthrough', async () => {
    const wrapper = await fight(12, 0, { correct: true, wrong: 0, result: result(true) })
    await reply(wrapper)
    await ended(wrapper)
    expect(wrapper.get('.result').text()).toContain('Thắng trận với Thiết Giáp Huyền Quy!')
    expect(wrapper.get('.result').text()).toContain('đảo kế tiếp mới mở')
    expect(link(wrapper.get('.to-talk')).query).toEqual({ beast: '1' })
    expect(document.querySelector('.breakthrough')).toBeNull()
    expect(wrapper.find('.result > i, .result-emblem').exists()).toBe(false)
    expect(link(wrapper.get('.result .back'))).toEqual({ name: 'course-star-sea', params: { courseId: '7' } })
  })
  it('opens the next island when the conversation was passed before', async () => {
    const wrapper = await fight(12, 0, { correct: true, wrong: 0, result: result(true) }, { talked: true })
    await reply(wrapper)
    await ended(wrapper)
    expect(wrapper.get('.result').text()).toContain('đảo kế tiếp đã mở')
    expect(wrapper.get('.result').text()).toContain('Đã hạ Thiết Giáp Huyền Quy!')
    expect(wrapper.find('.to-talk').exists()).toBe(false)
  })
  it('can be lost', async () => {
    const wrapper = await fight(8, 2, { correct: false, wrong: 3, result: result(false) })
    await reply(wrapper)
    await ended(wrapper)
    expect(wrapper.get('.result').text()).toContain('đánh lại lúc nào cũng được')
  })
})

describe('in conversation', () => {
  const options = { level: 'N3', scenarios: [], units: [], dailyLimit: 40, usedToday: 0, maxTurns: 12, recent: [] }
  const duel = { beast: 1, correct: 2, needCorrect: 4, used: 1, needUsed: 3, patterns: [{ pattern: '〜続ける', meaning: 'tiếp tục làm', used: true }, { pattern: '〜なら', meaning: 'nếu…', used: false }] }
  const session = {
    id: 's1', scenario: 'ISLE_1', title: 'Kể chuyện leo núi', icon: 'bi-triangle', aiRole: 'Bạn', learnerRole: 'Bạn', mission: 'Nói đúng ít nhất 4 câu', unit: null, unitName: null,
    level: 'N3', status: 'ACTIVE', goalReached: false, learnerTurns: 3, maxTurns: 12, hintsLeft: 3, dailyLimit: 40, usedToday: 3,
    turns: [{ seq: 1, role: 'AI', text: 'どうでしたか。', translation: null, feedback: null }], summary: null, duel,
  }
  async function open(query: Record<string, string>, over: object = {}) {
    mocks.route.query = query
    mocks.get.mockImplementation(async (url: string) => ({ data: url.endsWith('/options') ? options : { ...session, ...over } }))
    const wrapper = mount(AiConversationView, { global: { stubs } })
    await flushPromises()
    return wrapper
  }
  const talk = '/api/nihongo-user/courses/7/ai-conversation/beasts/1'

  it('meets the beast it was opened for and shows what it takes', async () => {
    mocks.post.mockResolvedValue({ data: session })
    const wrapper = await open({ beast: '1' })
    expect(mocks.post.mock.calls.map(([url]) => url)).toEqual([talk])
    expect(mocks.replace).toHaveBeenCalledWith({ query: { session: 's1' } })
    expect(wrapper.get('.duel-count').text()).toBe('Câu đúng 2/4Mẫu ngữ pháp đã dùng 1/3')
    expect(wrapper.findAll('.duel li.used')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('Chọn tình huống khác')
  })
  it('says why it cannot be met, never offering the scenes of other practice', async () => {
    mocks.post.mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { message: 'Hãy học xong hết bài của đảo này rồi mới đánh yêu thú.' } } })
    const wrapper = await open({ beast: '1' })
    expect(wrapper.get('.meeting').text()).toContain('Hãy học xong hết bài của đảo này')
    expect(wrapper.find('#scene-title').exists()).toBe(false)
  })
  const summary = { goalReached: false, overall: 'Tốt', strengths: [], mistakes: [], newWords: [] }
  it('can be tried again after falling short, but not after passing', async () => {
    const short = await open({ session: 's1' }, { status: 'FINISHED', summary })
    mocks.post.mockResolvedValue({ data: session })
    await short.get('.again').trigger('click')
    await flushPromises()
    expect(mocks.post.mock.calls.map(([url]) => url)).toEqual([talk])
    const passed = await open({ session: 's1' }, { status: 'FINISHED', goalReached: true, summary: { ...summary, goalReached: true } })
    expect(passed.find('.again').exists()).toBe(false)
    expect(passed.get('.duel-won').text()).toContain('Bạn đã qua bài hội thoại của đảo này')
    expect(passed.text()).not.toContain('Luyện lại tình huống này')
  })
})
