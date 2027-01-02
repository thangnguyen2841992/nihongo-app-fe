import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { seaRoute, seaPath } from '@/api/starSea'
import StarSeaView from '../StarSeaView.vue'
import TrialView from '../TrialView.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn(), route: { params: {} as Record<string, string>, query: {} as Record<string, string> } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ push: mocks.push }) }))

const realm = { index: 1, name: 'Trúc Cơ', fullName: 'Trúc Cơ sơ kỳ', shortName: 'Trúc Cơ sơ', perfected: false, stage: 1, percent: 0, levelXp: 0, nextLevelXp: 35 }
const island = (name: string, state: string, done: number, next: number | null) => ({ name, state, lessons: 3, done, first: `${name} đầu`, last: `${name} cuối`, nextLessonId: next, nextBookId: next && 9 })
const islands = [island('Đảo A', 'CLEARED', 3, null), island('Đảo B', 'CURRENT', 1, 5), island('Đảo C', 'FOG', 0, 7)]
const palace = { open: true, opens: '2027-01-02', conquered: false, conquests: 0, floors: ['N5', 'N5', 'N5', 'N4', 'N4'], perFloor: 4, shield: 3, minutes: 16, active: null as object | null }
const beast = { weekStart: '2026-12-28', weekEnd: '2027-01-03', bossName: 'Lôi Man Từ Vựng', bossKind: 'eel', wrongAnswers: 12, minWrongAnswers: 3, canStart: true, battle: null, defeatedTotal: 0, defeatXp: 50 }
const treasures = [{ code: 'PEARL', name: 'Định Hải Châu', description: 'Viên châu.', count: 1 }, { code: 'MIRROR', name: 'Hàn Băng Kính', description: 'Tấm gương.', count: 0 }]
const sea = { realm, entry: 'Trúc Cơ', open: true, chart: { courseId: 5, courseName: 'N4', lessons: 9, done: 4, islands: islands as object[] | null } as object | null, beast, cores: [] as object[], palace, treasures }
const course = (courseId: number, lastStudiedAt: string, expiredAt = '2999-01-01') => ({ courseId, courseName: `Khóa ${courseId}`, lastStudiedAt, enrolledAt: '2026-01-01', expiredAt })
const stubs = { RouterLink: { props: ['to'], template: '<a :href="JSON.stringify(to)"><slot /></a>' }, JapaneseText: true, OralCheck: { template: '<i />', mounted() { (this as unknown as { $emit: (e: string) => void }).$emit('ready') } }, JapaneseKeyboardHelp: true }

beforeEach(() => {
  vi.resetAllMocks()
  mocks.route.params = {}
  mocks.route.query = {}
})
enableAutoUnmount(afterEach)

describe('StarSeaView', () => {
  async function open(over: object = {}, courses: object[] = [course(4, '2026-12-01'), course(5, '2026-12-20'), course(6, '2026-12-25', '2026-12-26')]) {
    mocks.get.mockImplementation(async (url: string) => ({ data: url.includes('star-sea') ? { ...sea, ...over } : courses }))
    const wrapper = mount(StarSeaView, { global: { stubs } })
    await flushPromises()
    return wrapper
  }
  const askedFor = () => mocks.get.mock.calls.filter(([url]) => url.includes('star-sea')).map(([, options]) => options.params.courseId)

  it('charts the course studied last and stops at the island of the boat', async () => {
    const wrapper = await open()
    expect(askedFor()).toEqual([5])
    expect(wrapper.findAll('.course-choice option')).toHaveLength(2)
    expect(wrapper.get('.island-info').text()).toContain('Đảo B')
    expect(wrapper.get('.sail').attributes('href')).toContain('"lessonId":"5"')
    expect(wrapper.findAll('.boat')).toHaveLength(1)
  })
  it('tells about the island chosen on the map, and offers no lesson on a finished one', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    const wrapper = await open()
    await wrapper.findAll('button.island')[0]!.trigger('click')
    expect(scroll.mock.contexts[0]).toBe(wrapper.get('.island-info').element)
    expect(wrapper.get('.island-info').text()).toContain('Đảo A đầu đến Đảo A cuối')
    expect(wrapper.find('.sail').exists()).toBe(false)
  })
  it('loads the chart of another course', async () => {
    const wrapper = await open()
    await wrapper.get('select').setValue(4)
    await flushPromises()
    expect(askedFor()).toEqual([5, 4])
  })
  it('keeps the sea closed below the entry realm', async () => {
    const wrapper = await open({ open: false })
    expect(wrapper.get('.gate').text()).toContain('Cần cảnh giới Trúc Cơ')
    expect(wrapper.find('button.island').exists()).toBe(false)
    expect(wrapper.find('.enter').exists()).toBe(false)
    expect(wrapper.find('.hunt').exists()).toBe(true)
  })
  const stop = (lessonId: number, name: string, done: boolean) => ({ lessonId, bookId: 6, name, done })
  const n3 = { courseId: 7, courseName: 'Khóa học N3', lessons: 4, done: 3, gated: true, islands: [
    { ...island('Đảo A', 'CLEARED', 2, null), lessons: 2, chapter: 'Lần đầu leo núi Phú Sĩ', stops: [stop(1, '01. Lần đầu leo núi Phú Sĩ (1)', true), stop(2, '02. Lần đầu leo núi Phú Sĩ (2)', true)] },
    { ...island('Đảo B', 'CURRENT', 1, 4), lessons: 2, chapter: 'Kuro', stops: [stop(3, '03. Kuro (1)', true), stop(4, '04. Kuro (2)', false)] },
  ] }
  it('is the contents of a course it was opened from, a chapter an island', async () => {
    mocks.route.params = { courseId: '7' }
    const wrapper = await open({ chart: n3 })
    expect(askedFor()).toEqual([7])
    expect(wrapper.find('.course-choice').exists()).toBe(false)
    expect(wrapper.get('.study-eyebrow').text()).toBe('TRY! N3')
    expect(wrapper.findAll('button.island')[1]!.text()).toContain('Chương 2 · 1/2 bài')
    expect(wrapper.get('.chapter').text()).toBe('Chương 2: Kuro')
    expect(wrapper.findAll('.stops a').map((a) => a.text())).toEqual(['03. Kuro (1) (đã xong)', '04. Kuro (2)'])
    expect(JSON.parse(wrapper.findAll('.stops a')[0]!.attributes('href')!)).toEqual({ name: 'CourseBookDetail', params: { bookId: 6 }, query: { courseId: '7', lessonId: '3' } })
    await wrapper.findAll('button.island')[0]!.trigger('click')
    expect(wrapper.findAll('.stops a')).toHaveLength(2)
  })
  it('keeps an island closed until the ones before it are finished', async () => {
    mocks.route.params = { courseId: '7' }
    const locked = { ...island('Đảo C', 'VISITED', 1, 6), lessons: 2, chapter: 'Hội thi', locked: true, stops: [stop(5, '05. Hội thi (1)', true), stop(6, '06. Hội thi (2)', false)] }
    const wrapper = await open({ chart: { ...n3, islands: [...n3.islands, locked] } })
    const places = wrapper.findAll('button.island')
    expect(places.map((p) => p.find('.bi-lock-fill').exists())).toEqual([false, false, true])
    expect(places[2]!.text()).toContain('Chưa mở')
    await places[2]!.trigger('click')
    const info = wrapper.get('.island-info')
    expect(info.get('.study-badge').text()).toBe('Chưa mở')
    expect(info.text()).toContain('Học xong bài và hạ yêu thú ở các đảo trước')
    expect(info.find('.sail').exists()).toBe(false)
    // A lesson finished earlier stays open for review.
    expect(info.findAll('.stops a').map((a) => a.text())).toEqual(['05. Hội thi (1) (đã xong)'])
    expect(info.get('.stops .shut').text()).toBe('06. Hội thi (2) (chưa mở)')
    await info.get('.back-to-boat').trigger('click')
    expect(wrapper.get('.chapter').text()).toBe('Chương 2: Kuro')
    expect(wrapper.find('.sail').exists()).toBe(true)
  })
  const rules = { questions: 20, pass: 19, minutes: 19, bonus: 20, active: null }
  it.each([
    [{ ready: false, passed: false, target: 'Kết Đan' }, false, 'Còn 1 bài nữa thì mở'],
    [{ ready: true, passed: false, target: 'Kết Đan' }, true, 'lên thẳng Kết Đan và tu vi N3 được cộng 20%'],
    [{ ready: true, passed: false, target: null }, true, 'Đậu thì tu vi N3 được cộng 20%'],
    [{ ready: false, passed: true, target: null }, false, 'Bạn đã xuất quan'],
  ])('ends the sea of N3 with the seclusion: %o', async (over, enter, text) => {
    mocks.route.params = { courseId: '7' }
    const wrapper = await open({ chart: n3, seclusion: { ...rules, ...over } })
    expect(wrapper.get('.seclusion').text()).toContain(text)
    expect(wrapper.find('.seclude').exists()).toBe(enter)
    if (enter) expect(JSON.parse(wrapper.get('.seclude').attributes('href')!)).toEqual({ name: 'trial', params: { type: 'seclusion' }, query: { course: '7' } })
  })
  it('has no seclusion in other seas', async () => {
    expect((await open()).find('.seclusion').exists()).toBe(false)
  })
  it('sends a newcomer to the dungeon that opens N3, and back to this map', async () => {
    mocks.route.params = { courseId: '7' }
    const wrapper = await open({ open: false, realm: { ...realm, index: 0, fullName: 'Luyện Khí tầng 1' }, chart: { ...n3, islands: [{ ...island('Đảo A', 'FOG', 0, null), lessons: 0, first: null, last: null, stops: [] }] } })
    expect(wrapper.get('.gate').text()).toContain('Vượt phó bản để lên Trúc Cơ thì mới vào học N3 được')
    expect(wrapper.get('.gate').text()).not.toContain('vẫn mở như thường')
    expect(JSON.parse(wrapper.get('.gate a').attributes('href')!)).toEqual({ name: 'trial', params: { type: 'dungeon' }, query: { course: '7' } })
    expect(wrapper.find('.stops').exists()).toBe(false)
  })
  it('works without a course and without the lessons', async () => {
    expect((await open({ chart: null }, [])).get('.island-info').text()).toContain('chưa có khóa học còn hạn')
    const wrapper = await open({ chart: { ...sea.chart, islands: null } })
    expect(wrapper.get('.island-info').text()).toContain('Chưa đọc được danh sách bài học')
    expect(wrapper.find('.enter').exists()).toBe(true)
  })
  it.each([
    [{ open: false }, false, 'Mở cửa thứ Bảy và Chủ nhật'],
    [{ conquered: true }, false, 'đã chinh phục điện tuần này'],
    [{ open: false, active: { position: 9 } }, true, 'đang ở tầng 3'],
    [{}, true, 'Được sai tối đa 3 câu'],
  ])('opens the palace door when it can be entered: %o', async (over, enter, text) => {
    const wrapper = await open({ palace: { ...palace, ...over } })
    expect(wrapper.find('.enter').exists()).toBe(enter)
    expect(wrapper.get('#hu-thien-dien').text()).toContain(text)
  })
  it('shows cores by grade and treasures still to find', async () => {
    const wrapper = await open({ cores: [{ week: '2026-12-21', beast: 'Lôi Man', kind: 'eel', grade: 3 }] })
    expect(wrapper.get('.core').classes()).toEqual(['core', 'eel', 'grade-3'])
    expect(wrapper.findAll('.treasures .locked')).toHaveLength(1)
  })
  it('offers to try again after an error', async () => {
    mocks.get.mockRejectedValueOnce(new Error('down'))
    const wrapper = mount(StarSeaView, { global: { stubs } })
    await flushPromises()
    mocks.get.mockImplementation(async (url: string) => ({ data: url.includes('star-sea') ? sea : [] }))
    await wrapper.get('.study-error button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.map').exists()).toBe(true)
  })
})

describe('Hư Thiên Điện', () => {
  const question = (index: number) => ({ kind: 'CHOICE', index, total: 20, prompt: '水', question: '?', promptLang: 'vi', optionLang: 'ja', options: ['a', 'b'], limitMs: 30000, remainingMs: 30000 })
  const result = { type: 'VOID_PALACE', passed: true, correct: 18, total: 20, realm, levels: [], mistakes: [] }
  async function climb(index: number, answer: object) {
    mocks.route.params = { type: 'palace' }
    mocks.get.mockImplementation(async (url: string) => ({ data: url.includes('star-sea') ? { ...sea, palace: { ...palace, conquests: 1 } } : { dungeon: null, active: null, realm, stage: null } }))
    mocks.post.mockImplementation(async (url: string) => ({ data: url.endsWith('/trials') ? { id: 't', type: 'VOID_PALACE', position: index, total: 20, wrong: 1, target: 'Hư Thiên Điện' }
      : url.endsWith('/next') ? question(index) : url.endsWith('/answers') ? { index, timedOut: false, ...answer } : { quests: [] } }))
    const wrapper = mount(TrialView, { global: { stubs } })
    await flushPromises()
    await wrapper.get('.trial-begin').trigger('click')
    await flushPromises()
    return wrapper
  }
  async function reply(wrapper: Awaited<ReturnType<typeof climb>>) {
    await new Promise((r) => setTimeout(r, 320))
    await wrapper.get('.trial-option').trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(wrapper.find('.result').exists()).toBe(true), { timeout: 2500 })
    await flushPromises()
  }
  it('starts the palace and shows the floor and what is left of the shield', async () => {
    const wrapper = await climb(9, {})
    expect(mocks.post).toHaveBeenCalledWith(expect.stringContaining('/trials'), { type: 'VOID_PALACE' })
    expect(wrapper.get('h1').text()).toBe('Hư Thiên Điện')
    expect(wrapper.get('.play-meta').text()).toContain('Tầng 3/5 · câu 2/4')
    expect(wrapper.get('.shield').text()).toContain('còn 2')
  })
  it('gives a treasure at the top, without a breakthrough', async () => {
    const wrapper = await climb(19, { correct: true, wrong: 2, result })
    await reply(wrapper)
    expect(wrapper.get('.result').text()).toContain('Định Hải Châu')
    expect(document.querySelector('.breakthrough')).toBeNull()
    expect(wrapper.find('.replay').exists()).toBe(false)
    expect(wrapper.get('.result a').attributes('href')).toContain('star-sea')
  })
  it('says how many floors were climbed when thrown out', async () => {
    const wrapper = await climb(8, { correct: false, wrong: 4, result: { ...result, passed: false, correct: 5 } })
    await reply(wrapper)
    expect(wrapper.get('.result').text()).toContain('Bạn vượt được 2/5 tầng')
  })
})

describe('sea route', () => {
  it('winds inside the map and joins every place', () => {
    for (const count of [2, 3, 7, 12]) for (const perRow of [2, 4]) {
      const { places } = seaRoute(count, perRow)
      expect(places).toHaveLength(count)
      expect(places.every((p) => p.x > 0 && p.x < 100 && p.y > 0 && p.y < 100)).toBe(true)
      expect(seaPath(places).match(/C/g) ?? []).toHaveLength(count - 1)
    }
  })
})
