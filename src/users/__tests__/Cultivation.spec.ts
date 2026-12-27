import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import CultivationView from '../CultivationView.vue'
import TrialView from '../TrialView.vue'
import PlacementCard from '@/components/game/PlacementCard.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn(), route: { params: {} as Record<string, string>, query: {} as Record<string, string> } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ push: mocks.push }) }))

const realm = { index: 0, name: 'Luyện Khí', fullName: 'Luyện Khí tầng 5', shortName: 'Luyện Khí 5', perfected: false, level: 5, cultivation: 500, levelXp: 100, nextLevelXp: 450 }
const perfected = { ...realm, fullName: 'Luyện Khí tầng 13 · viên mãn', shortName: 'Luyện Khí 13', perfected: true, level: 13, cultivation: 4500, levelXp: 625, nextLevelXp: 625 }
const opened = { ...realm, index: 1, name: 'Trúc Cơ', fullName: 'Trúc Cơ sơ kỳ', shortName: 'Trúc Cơ sơ', level: 14, cultivation: 4500 }
const state = { realm, realms: ['Luyện Khí', 'Trúc Cơ', 'Kết Đan', 'Nguyên Anh', 'Hóa Thần', 'Luyện Hư', 'Hợp Thể', 'Đại Thừa'], nextRealm: 'Trúc Cơ',
  tribulationReady: false, triedToday: false, placementAvailable: false, placementTaken: false, placementNextDay: null, active: null }
const stubs = { RouterLink: { props: ['to'], template: '<a :href="JSON.stringify(to)"><slot /></a>' }, JapaneseText: { props: ['text'], template: '<span>{{ text }}</span>' } }
const mistake = { prompt: '経験', question: 'Chữ Hán này đọc là gì?', choice: 'けいげん', expected: 'けいけん', note: '経験 けいけん – kinh nghiệm' }

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  mocks.route.params = {}
  mocks.route.query = {}
})
enableAutoUnmount(afterEach)
afterEach(() => vi.useRealTimers())

describe('CultivationView', () => {
  async function open(over: object) {
    mocks.get.mockResolvedValue({ data: { ...state, ...over } })
    mocks.post.mockResolvedValue({ data: { quests: [] } }) // the navbar status
    const wrapper = mount(CultivationView, { global: { stubs } })
    await flushPromises()
    return wrapper
  }

  it('shows how much is left before the next step', async () => {
    const wrapper = await open({})
    expect(wrapper.get('h1').text()).toBe('Luyện Khí tầng 5')
    expect(wrapper.text()).toContain('Còn 350 tu vi nữa')
    expect(wrapper.text()).not.toContain('Độ thiên kiếp')
    expect(wrapper.findAll('.realm-track li')).toHaveLength(8)
    expect(wrapper.get('.realm-track [aria-current]').text()).toContain('Luyện Khí')
  })

  it('offers the tribulation to a perfected learner once a day', async () => {
    const ready = await open({ realm: perfected, tribulationReady: true })
    expect(ready.get('.tribulation-start').text()).toContain('Độ thiên kiếp')
    expect(ready.text()).toContain('10 câu, đúng 8 là lên Trúc Cơ')
    const tried = await open({ realm: perfected, triedToday: true })
    expect(tried.find('.tribulation-start').exists()).toBe(false)
    expect(tried.text()).toContain('Mai bạn được thử lại')
  })

  it('resumes an unfinished trial instead of offering another', async () => {
    const wrapper = await open({ realm: perfected, placementAvailable: true, active: { id: 't', type: 'TRIBULATION', position: 3, total: 10, wrong: 1, target: 'Trúc Cơ' } })
    expect(wrapper.get('.trial-resume').text()).toContain('Làm tiếp')
    expect(wrapper.find('.placement-start').exists()).toBe(false)
  })

  it('offers the placement test, or says when it may be taken again', async () => {
    expect((await open({ placementAvailable: true })).get('.placement-start').text()).toContain('Trắc linh căn')
    const waiting = await open({ placementTaken: true, placementNextDay: '2027-01-25' })
    expect(waiting.find('.placement-start').exists()).toBe(false)
    expect(waiting.text()).toContain('Thi lại từ 25/01/2027')
  })

  it('explains a trial that ran out of time', async () => {
    mocks.route.query = { settled: '1' }
    expect((await open({ triedToday: true })).get('[role="status"]').text()).toContain('Bài thi đã hết giờ và được chấm')
  })

  it('has no next step in the last realm', async () => {
    const wrapper = await open({ realm: { ...realm, index: 7, name: 'Đại Thừa', fullName: 'Đại Thừa', nextLevelXp: 0 }, nextRealm: null })
    expect(wrapper.text()).toContain('cảnh giới cao nhất')
    expect(wrapper.text()).not.toContain('nữa để lên tiếp')
  })

  it('lets the learner retry when it cannot load', async () => {
    mocks.get.mockRejectedValue(new Error('down'))
    const wrapper = mount(CultivationView, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Thử lại')
  })
})

describe('TrialView', () => {
  const question = (index: number, total = 10) => ({ index, total, prompt: '経験', question: 'Chữ Hán này đọc là gì?', promptLang: 'ja', optionLang: 'ja',
    options: ['けいけん', 'けいげん', 'きょうけん', 'けけん'], limitMs: 30_000, remainingMs: 30_000 })
  /** Answers of the server, in order; asking for a question gives the next one. */
  function server(type: 'TRIBULATION' | 'PLACEMENT', answers: unknown[], total = 10) {
    let index = 0
    const queue = [...answers]
    mocks.post.mockImplementation((url: string) => {
      if (url.endsWith('/trials')) return Promise.resolve({ data: { id: 't', type, position: 0, total, wrong: 0, target: 'Trúc Cơ' } })
      if (url.endsWith('/next')) return Promise.resolve({ data: question(index, index >= 15 ? 30 : total) })
      if (url.endsWith('/answers')) {
        const answer = queue.shift()
        if (answer instanceof Error) return Promise.reject(answer)
        index = (answer as { index: number }).index + 1
        return Promise.resolve({ data: answer })
      }
      return Promise.resolve({ data: { quests: [] } })
    })
  }
  const sent = () => mocks.post.mock.calls.filter(([url]) => String(url).endsWith('/answers')).map(([, body]) => body)
  async function open(type: string) {
    vi.useFakeTimers()
    mocks.route.params = { type }
    const wrapper = mount(TrialView, { global: { stubs } })
    await flushPromises()
    return wrapper
  }
  async function begin(type: string) {
    const wrapper = await open(type)
    await wrapper.get('.trial-begin').trigger('click')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(400) // a learner looks before answering
    return wrapper
  }
  const step = async (wrapper: Awaited<ReturnType<typeof open>>, option: number) => {
    await wrapper.findAll('.trial-option')[option]!.trigger('click')
    await flushPromises()
    await vi.advanceTimersByTimeAsync(2000)
    await flushPromises()
  }

  it('does not start before the learner says so', async () => {
    server('TRIBULATION', [])
    const wrapper = await open('tribulation')
    expect(mocks.post).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('sai câu thứ 3')
    await wrapper.get('.trial-begin').trigger('click')
    await flushPromises()
    expect(mocks.post).toHaveBeenCalledWith('/api/nihongo-user/game/trials', { type: 'TRIBULATION' })
    expect(wrapper.text()).toContain('Thiên lôi 1/10')
    expect(wrapper.text()).toContain('Hộ thể còn 2')
  })

  it('loses protection with a wrong answer and celebrates a success', async () => {
    server('TRIBULATION', [
      { index: 0, correct: false, wrong: 1, secondRound: false, result: null },
      { index: 1, correct: true, wrong: 1, secondRound: false, result: { type: 'TRIBULATION', passed: true, correct: 9, total: 10, placed: null, realm: opened, mistakes: [mistake] } },
    ])
    const wrapper = await begin('tribulation')
    await step(wrapper, 1)
    expect(sent()[0]).toEqual({ index: 0, choice: 'けいげん' })
    expect(wrapper.text()).toContain('Thiên lôi 2/10')
    expect(wrapper.text()).toContain('Hộ thể còn 1')
    await step(wrapper, 0)
    expect(wrapper.text()).toContain('Đột phá thành công')
    expect(wrapper.text()).toContain('Trúc Cơ sơ kỳ')
    expect(mocks.post).toHaveBeenCalledWith('/api/nihongo-user/game/today')
  })

  it('shows the mistakes after a failure', async () => {
    server('TRIBULATION', [{ index: 0, correct: false, wrong: 3, secondRound: false,
      result: { type: 'TRIBULATION', passed: false, correct: 0, total: 10, placed: null, realm: perfected, mistakes: [mistake] } }])
    const wrapper = await begin('tribulation')
    await step(wrapper, 1)
    expect(wrapper.text()).toContain('Chưa qua thiên kiếp')
    expect(wrapper.get('.mistakes').text()).toContain('けいけん')
    expect(wrapper.get('.mistakes').text()).toContain('kinh nghiệm')
  })

  it('does not judge placement answers and announces the second round', async () => {
    server('PLACEMENT', [
      { index: 0, correct: null, wrong: 0, secondRound: false, result: null },
      { index: 14, correct: null, wrong: 0, secondRound: true, result: null },
      { index: 15, correct: null, wrong: 0, secondRound: false, result: { type: 'PLACEMENT', passed: true, correct: 11, total: 30, placed: 'Trúc Cơ sơ kỳ', realm: opened, mistakes: [] } },
    ], 15)
    const wrapper = await begin('placement')
    expect(wrapper.text()).toContain('Vòng 1: N4')
    expect(wrapper.text()).not.toContain('Hộ thể')
    await wrapper.get('.dont-know').trigger('click')
    await flushPromises()
    expect(sent()[0]).toEqual({ index: 0, choice: '' })
    expect(wrapper.find('.trial-feedback').exists()).toBe(false)
    expect(wrapper.text()).toContain('Câu 2/15')
    await wrapper.get('.dont-know').trigger('click') // the second half of a double click
    expect(sent()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(400)
    await step(wrapper, 0)
    expect(wrapper.text()).toContain('Vòng 2: N3')
    const asked = mocks.post.mock.calls.filter(([url]) => String(url).endsWith('/next')).length
    await vi.advanceTimersByTimeAsync(5000)
    expect(mocks.post.mock.calls.filter(([url]) => String(url).endsWith('/next'))).toHaveLength(asked) // waits for the learner
    await wrapper.get('.second-round').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Câu 16/30')
    await vi.advanceTimersByTimeAsync(400)
    await step(wrapper, 0)
    expect(wrapper.text()).toContain('Bạn được xếp vào Trúc Cơ sơ kỳ')
  })

  it('sends an empty answer when the time is over', async () => {
    server('TRIBULATION', [{ index: 0, correct: false, wrong: 1, secondRound: false, result: null }])
    await begin('tribulation')
    await vi.advanceTimersByTimeAsync(30_100)
    expect(sent()).toEqual([{ index: 0, choice: '' }])
  })

  it('sends the same answer again after a network error', async () => {
    server('TRIBULATION', [new Error('offline'), { index: 0, correct: true, wrong: 0, secondRound: false, result: null }])
    const wrapper = await begin('tribulation')
    await step(wrapper, 0)
    expect(wrapper.get('[role="alert"]').text()).toContain('Gửi lại')
    await wrapper.get('.resend').trigger('click')
    await flushPromises()
    expect(sent()).toEqual([{ index: 0, choice: 'けいけん' }, { index: 0, choice: 'けいけん' }])
    await vi.advanceTimersByTimeAsync(1600)
    expect(wrapper.text()).toContain('Thiên lôi 2/10')
  })

  it('says an answer came too late instead of calling it wrong', async () => {
    server('TRIBULATION', [{ index: 0, correct: false, timedOut: true, wrong: 3, secondRound: false,
      result: { type: 'TRIBULATION', passed: false, correct: 0, total: 10, placed: null, realm: perfected, mistakes: [{ ...mistake, choice: 'けいけん', timedOut: true }] } }])
    const wrapper = await begin('tribulation')
    await wrapper.findAll('.trial-option')[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.get('.trial-feedback').text()).toContain('Hết giờ')
    await vi.advanceTimersByTimeAsync(1600)
    expect(wrapper.get('.mistakes').text()).toContain('Hết giờ')
  })

  it('answers with the number keys, but not with a held key or while typing elsewhere', async () => {
    server('TRIBULATION', [{ index: 0, correct: true, timedOut: false, wrong: 0, secondRound: false, result: null }])
    await begin('tribulation')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', repeat: true }))
    const search = document.body.appendChild(document.createElement('input'))
    search.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))
    search.remove()
    await flushPromises()
    expect(sent()).toHaveLength(0)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2' }))
    await flushPromises()
    expect(sent()).toEqual([{ index: 0, choice: 'けいげん' }])
  })

  it('goes back when the trial turns out to be over on start', async () => {
    mocks.post.mockRejectedValue(Object.assign(new Error('gone'), { response: { status: 410, data: {} } }))
    await begin('tribulation')
    expect(mocks.push).toHaveBeenCalledWith({ name: 'cultivation', query: { settled: '1' } })
  })

  it('leaves the learner alone once they have left the page', async () => {
    let fail: (e: unknown) => void = () => {}
    server('TRIBULATION', [])
    const wrapper = await begin('tribulation')
    mocks.post.mockImplementation(() => new Promise((_, reject) => { fail = reject }))
    await wrapper.findAll('.trial-option')[0]!.trigger('click')
    wrapper.unmount()
    fail(Object.assign(new Error('gone'), { response: { status: 410, data: {} } }))
    await flushPromises()
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('goes back when the server has already closed the trial', async () => {
    server('TRIBULATION', [Object.assign(new Error('gone'), { response: { status: 410, data: {} } })])
    const wrapper = await begin('tribulation')
    await step(wrapper, 0)
    expect(mocks.push).toHaveBeenCalledWith({ name: 'cultivation', query: { settled: '1' } })
  })
})

describe('PlacementCard', () => {
  async function open(over: object) {
    mocks.get.mockResolvedValue({ data: { ...state, ...over } })
    const wrapper = mount(PlacementCard, { global: { stubs } })
    await flushPromises()
    return wrapper
  }

  it('invites learners who never took the test', async () => {
    expect((await open({ placementAvailable: true })).text()).toContain('Trắc linh căn')
    expect((await open({ placementAvailable: true, placementTaken: true })).find('section').exists()).toBe(false)
    expect((await open({ placementAvailable: false })).find('section').exists()).toBe(false)
  })

  it('stays away once a beginner declines', async () => {
    const wrapper = await open({ placementAvailable: true })
    await wrapper.get('.placement-skip').trigger('click')
    expect(wrapper.find('section').exists()).toBe(false)
    mocks.get.mockClear()
    expect((await open({ placementAvailable: true })).find('section').exists()).toBe(false)
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('never gets in the way when it cannot load', async () => {
    mocks.get.mockRejectedValue(new Error('down'))
    const wrapper = mount(PlacementCard, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(false)
  })
})
