import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import CultivationView from '../CultivationView.vue'
import TrialView from '../TrialView.vue'
import { gameToday, type GameToday } from '@/api/game'
import PlacementCard from '@/components/game/PlacementCard.vue'

const mocks = vi.hoisted(() => ({ start: vi.fn(), get: vi.fn(), post: vi.fn(), push: vi.fn(), mic: { supported: true }, route: { params: {} as Record<string, string>, query: {} as Record<string, string> } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ push: mocks.push }) }))

// The machine's voice and microphone.
vi.mock('@/services/japaneseSpeech', async () => {
  const { ref } = await import('vue')
  return { useJapaneseSpeech: () => {
    const speechProvider = ref<string | null>(null)
    const speaking = ref(false)
    return { speaking, speechProvider, speechError: ref(''), stopSpeaking: () => { speechProvider.value = null; speaking.value = false },
      speakHidden: (path: string) => { mocks.get(path); speechProvider.value = null; void Promise.resolve().then(() => { speechProvider.value = 'voicevox' }) } }
  } }
})
vi.mock('@/composables/useSpeechInput', async () => {
  const { ref } = await import('vue')
  return { useSpeechInput: () => {
    const listening = ref(false)
    const interim = ref('')
    return { supported: mocks.mic.supported, listening, interim, error: ref(''), abort: () => { listening.value = false }, stop: () => { listening.value = false },
      start: (onText: (text: string) => void) => { listening.value = true; mocks.start(onText) } }
  } }
})

const realm = { index: 0, name: 'Luyện Khí', fullName: 'Luyện Khí tầng 5', shortName: 'Luyện Khí 5', perfected: false, stage: 5, percent: 30, levelXp: 2, nextLevelXp: 7 }
const perfected = { ...realm, fullName: 'Luyện Khí tầng 13 · viên mãn', shortName: 'Luyện Khí 13', perfected: true, stage: 13, percent: 92, levelXp: 6, nextLevelXp: 6 }
const opened = { ...realm, index: 1, name: 'Trúc Cơ', fullName: 'Trúc Cơ sơ kỳ', shortName: 'Trúc Cơ sơ', stage: 1, percent: 0, levelXp: 0, nextLevelXp: 35 }
const parts = [{ code: 'LESSONS', title: 'Bài học', unit: 'bài', weight: 50, done: 10, total: 20 }, { code: 'SHADOWING', title: 'Shadowing', unit: 'câu', weight: 15, done: 75, total: 150 }]
const lower = { realm: 1, target: 'Trúc Cơ', levels: ['N5'], questions: 20, pass: 19, minutes: 19 }
const entrance = { realm: 2, target: 'Kết Đan', levels: ['N5', 'N4'], questions: 40, pass: 38, minutes: 37 }
const stage = { type: 'STAGE_MIDDLE', target: 'Trúc Cơ trung kỳ', lessons: 'Bài 26–34', percent: 35, questions: 20, pass: 19, minutes: 19, ready: true }
const state = { realm, realms: ['Luyện Khí', 'Trúc Cơ', 'Kết Đan', 'Nguyên Anh', 'Hóa Thần'], nextRealm: 'Trúc Cơ', level: 'N5', study: 'READY', parts,
  tribulationReady: false, stage: null, entrances: [] as object[], active: null }
const stubs = { RouterLink: { props: ['to'], template: '<a :href="JSON.stringify(to)"><slot /></a>' }, JapaneseText: { props: ['text'], template: '<span>{{ text }}</span>' } }
const mistake = { prompt: '経験', question: 'Chữ Hán này đọc là gì?', choice: 'けいげん', expected: 'けいけん', note: '経験 けいけん – kinh nghiệm' }

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  mocks.mic.supported = true
  mocks.route.params = {}
  mocks.route.query = {}
})
enableAutoUnmount(afterEach)
const overlay = () => document.querySelector<HTMLElement>('.breakthrough')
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
    expect(wrapper.text()).toContain('30% tu vi N5 · Còn 5% nữa')
    expect(wrapper.text()).not.toContain('Độ thiên kiếp')
    expect(wrapper.findAll('.realms .realm-track li')).toHaveLength(5)
    expect(wrapper.get('.study-parts').text()).toContain('10/20 bài')
    expect(wrapper.get('.study-parts').text()).toContain('75/150 câu')
    expect(wrapper.get('.realm-track [aria-current]').text()).toContain('Luyện Khí')
  })

  it('shows the five avatar frames and which one is worn', async () => {
    gameToday.value = { frame: null, quests: [] } as unknown as GameToday
    const wrapper = await open({ realm: opened })
    const frames = wrapper.findAll('.frame-track li')
    expect(frames.map(frame => frame.get('small').text())).toEqual(['Đã qua', 'Đang đeo', 'Khung kế tiếp', 'Chưa mở', 'Chưa mở'])
    expect(frames.map(frame => frame.classes('locked'))).toEqual([false, false, true, true, true])
    expect(wrapper.get('.frames').text()).not.toContain('Cửa hàng')
    gameToday.value = { ...gameToday.value!, frame: 'FRAME_GOLD' }
    await flushPromises()
    expect(wrapper.findAll('.frame-track small')[1]!.text()).toBe('Đã nhận')
    expect(wrapper.get('.frames').text()).toContain('Bạn đang đeo khung mua bằng xu')
    gameToday.value = null
  })

  it('offers the tribulation to a perfected learner', async () => {
    const ready = await open({ realm: perfected, tribulationReady: true })
    expect(ready.get('.tribulation-start').text()).toContain('Độ thiên kiếp')
    expect(ready.text()).toContain('20 câu, một nửa là câu nghe, đúng 19 là lên Trúc Cơ')
    expect(ready.text()).toContain('Trượt thì thử lại lúc nào cũng được')
  })

  it('resumes an unfinished trial instead of offering another', async () => {
    const wrapper = await open({ realm: perfected, entrances: [entrance], active: { id: 't', type: 'TRIBULATION', position: 3, total: 10, wrong: 1, target: 'Trúc Cơ' } })
    expect(wrapper.get('.trial-resume').text()).toContain('Làm tiếp')
    expect(wrapper.find('.placement-start').exists()).toBe(false)
  })

  it('says why a level cannot be filled yet', async () => {
    expect((await open({ study: 'FEW_LESSONS', parts: [] })).text()).toContain('Giáo trình cấp này đang được bổ sung')
    expect((await open({ study: 'NO_COURSE', parts: [] })).text()).toContain('chưa có khóa học còn hạn')
    expect((await open({ realm: perfected })).text()).toContain('Thiên kiếp của cấp N5 đang được chuẩn bị')
  })

  it('lets the learner choose between entrance tests, each with its rules', async () => {
    const offered = await open({ entrances: [lower, entrance] })
    expect(offered.findAll('.placement-start').map(link => JSON.parse(link.attributes('href')!).query.target)).toEqual([1, 2])
    expect(offered.text().replace(/\s+/g, ' ')).toContain('Lên Trúc Cơ20 câu N5, đúng từ 19 câu.')
    expect(offered.text().replace(/\s+/g, ' ')).toContain('40 câu N5 và N4, đúng từ 38 câu.')
  })

  it('offers the test into the next stage once enough is studied', async () => {
    const full = { ...opened, percent: 40, levelXp: 35 }
    const ready = await open({ realm: full, stage })
    expect(ready.get('.stage-start').attributes('href')).toContain('"middle"')
    expect(ready.text()).toContain('Đủ tu vi, chờ bài kiểm tra để lên Trúc Cơ trung kỳ')
    expect(ready.text()).toContain('nội dung: Bài 26–34')
    expect(ready.text()).toContain('Đạt khi đúng từ 19 câu')
    const early = await open({ realm: opened, stage: { ...stage, ready: false } })
    expect(early.find('.stage-start').exists()).toBe(false)
    expect(early.text()).toContain('Mở khi đạt 35% tu vi')
  })

  it('explains a trial that ran out of time', async () => {
    mocks.route.query = { settled: '1' }
    expect((await open({})).get('[role="status"]').text()).toContain('Bài thi đã hết giờ và được chấm')
  })

  it('has no next step in the last realm', async () => {
    const wrapper = await open({ realm: { ...perfected, index: 4, name: 'Hóa Thần', fullName: 'Hóa Thần hậu kỳ · viên mãn' }, nextRealm: null, level: 'N1' })
    expect(wrapper.text()).not.toContain('Thiên kiếp của cấp')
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
  const question = (index: number, total = 20) => ({ kind: 'CHOICE', index, total, prompt: '経験', question: 'Chữ Hán này đọc là gì?', promptLang: 'ja', optionLang: 'ja',
    options: ['けいけん', 'けいげん', 'きょうけん', 'けけん'], limitMs: 30_000, remainingMs: 30_000 })
  /** Answers of the server, in order; asking for a question gives the next one. */
  function server(type: 'TRIBULATION' | 'PLACEMENT' | 'STAGE_MIDDLE', answers: unknown[], total = 20, kinds: string[] = [], oralMs = 60_000) {
    let index = 0
    const queue = [...answers]
    mocks.post.mockImplementation((url: string) => {
      if (url.endsWith('/trials')) return Promise.resolve({ data: { id: 't', type, position: 0, total, wrong: 0, target: 'Trúc Cơ' } })
      if (url.endsWith('/next')) return Promise.resolve({ data: { ...question(index, total), ...(kinds[index] ? { kind: kinds[index], prompt: '', limitMs: oralMs, remainingMs: oralMs, options: [] } : {}) } })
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
  /** Tries the speaker and the microphone, as the page asks. */
  async function check(wrapper: Awaited<ReturnType<typeof open>>) {
    await wrapper.get('.check-play').trigger('click')
    await flushPromises()
    await wrapper.get('.check-heard').trigger('click')
    await wrapper.get('.check-speak').trigger('click')
    mocks.start.mock.lastCall![0]('こんにちは')
    await flushPromises()
  }
  async function begin(type: string) {
    const wrapper = await open(type)
    await check(wrapper)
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
    expect(wrapper.text()).toContain('sai câu thứ 2')
    expect(wrapper.get('.trial-begin').attributes('disabled')).toBeDefined() // the speaker and microphone first
    await check(wrapper)
    await wrapper.get('.trial-begin').trigger('click')
    await flushPromises()
    expect(mocks.post).toHaveBeenCalledWith('/api/nihongo-user/game/trials', { type: 'TRIBULATION' })
    expect(wrapper.text()).toContain('Thiên lôi 1/20')
    expect(wrapper.text()).toContain('Hộ thể còn 1')
  })

  it('loses protection with a wrong answer and celebrates a success', async () => {
    server('TRIBULATION', [
      { index: 0, correct: false, wrong: 1, result: null },
      { index: 1, correct: true, wrong: 1, result: { type: 'TRIBULATION', passed: true, correct: 9, total: 10, placed: null, levels: [], realm: opened, mistakes: [mistake] } },
    ])
    const wrapper = await begin('tribulation')
    await step(wrapper, 1)
    expect(sent()[0]).toEqual({ index: 0, choice: 'けいげん' })
    expect(wrapper.text()).toContain('Thiên lôi 2/20')
    expect(wrapper.text()).toContain('Hộ thể còn 0')
    await step(wrapper, 0)
    expect(wrapper.text()).toContain('Đột phá thành công')
    expect(overlay()?.textContent).toContain('Trúc Cơ sơ kỳ')
    expect(overlay()?.dataset.realm).toBe('1')
    expect(document.activeElement?.className).toBe('continue')
    expect(document.activeElement?.textContent).toBe('Xem kết quả')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(overlay()).toBeNull()
    await wrapper.get('.replay').trigger('click')
    expect(overlay()).not.toBeNull()
    expect(wrapper.text()).toContain('Trúc Cơ sơ kỳ')
    expect(mocks.post).toHaveBeenCalledWith('/api/nihongo-user/game/today')
  })

  it('shows the mistakes after a failure', async () => {
    server('TRIBULATION', [{ index: 0, correct: false, wrong: 3,
      result: { type: 'TRIBULATION', passed: false, correct: 0, total: 10, placed: null, levels: [], realm: perfected, mistakes: [mistake] } }])
    const wrapper = await begin('tribulation')
    await step(wrapper, 1)
    expect(wrapper.text()).toContain('Chưa qua thiên kiếp')
    expect(wrapper.text()).toContain('thử lại lúc nào cũng được')
    expect(overlay()).toBeNull()
    expect(wrapper.get('.mistakes').text()).toContain('けいけん')
    expect(wrapper.get('.mistakes').text()).toContain('kinh nghiệm')
  })

  it('tells the rules of the entrance test and does not judge its answers until the end', async () => {
    mocks.get.mockResolvedValue({ data: { ...state, entrances: [lower, entrance] } })
    mocks.route.query = { target: '2' }
    server('PLACEMENT', [
      { index: 0, correct: null, wrong: 0, result: null },
      { index: 1, correct: null, wrong: 0, result: { type: 'PLACEMENT', passed: false, correct: 28, total: 40, placed: 'Trúc Cơ', realm: opened,
        levels: [{ level: 'N5', correct: 17, total: 20, oral: 9, oralTotal: 10 }, { level: 'N4', correct: 11, total: 20, oral: 4, oralTotal: 10 }], mistakes: [] } },
    ], 40)
    const intro = await open('placement')
    expect(intro.text()).toContain('40 câu N5 và N4')
    expect(intro.text()).toContain('Đạt khi đúng từ 38/40 câu')
    intro.unmount()
    const wrapper = await begin('placement')
    expect(mocks.post).toHaveBeenCalledWith('/api/nihongo-user/game/trials', { type: 'PLACEMENT', target: 2 })
    expect(wrapper.text()).toContain('Câu 1/40')
    expect(wrapper.text()).not.toContain('Hộ thể')
    await wrapper.get('.dont-know').trigger('click')
    await flushPromises()
    expect(sent()[0]).toEqual({ index: 0, choice: '' })
    expect(wrapper.find('.trial-feedback').exists()).toBe(false)
    expect(wrapper.text()).toContain('Câu 2/40')
    await vi.advanceTimersByTimeAsync(400)
    await step(wrapper, 0)
    expect(wrapper.text()).toContain('Bạn đã lên Trúc Cơ!') // N5 was solid: a lower realm than the one aimed at
    expect(wrapper.text()).toContain('chưa đủ điểm cho')
    expect(wrapper.text()).toContain('thi lại bất cứ lúc nào')
    expect(wrapper.text()).not.toContain('7 ngày')
    expect(overlay()?.textContent).toContain('Trúc Cơ sơ kỳ')
    expect(wrapper.text()).toContain('N5: 17/20, N4: 11/20), phần nghe N5 9/10, N4 4/10')
    expect(wrapper.text()).toContain('Trúc Cơ sơ kỳ')
  })

  it('celebrates a passed entrance test, and starts even when its rules cannot load', async () => {
    mocks.get.mockRejectedValue(new Error('down'))
    server('PLACEMENT', [{ index: 0, correct: null, wrong: 0, result: { type: 'PLACEMENT', passed: true, correct: 33, total: 40, placed: 'Kết Đan',
      realm: { ...opened, index: 2, name: 'Kết Đan', fullName: 'Kết Đan sơ kỳ' }, levels: [], mistakes: [] } }], 40)
    const wrapper = await begin('placement')
    await step(wrapper, 0)
    expect(wrapper.text()).toContain('Đạt! Bạn vào thẳng Kết Đan')
  })

  it('celebrates nothing when an entrance test changes nothing', async () => {
    mocks.get.mockResolvedValue({ data: { ...state, realm: opened, entrances: [entrance] } })
    server('PLACEMENT', [{ index: 0, correct: null, wrong: 0, result: { type: 'PLACEMENT', passed: false, correct: 9, total: 40, placed: 'Trúc Cơ', realm: opened, levels: [], mistakes: [] } }], 40)
    const wrapper = await begin('placement')
    await step(wrapper, 0)
    expect(wrapper.text()).toContain('Chưa đạt lần này')
    expect(overlay()).toBeNull()
    expect(wrapper.find('.replay').exists()).toBe(false)
  })

  it('plays a sentence twice at most and sends what was typed', async () => {
    mocks.get.mockResolvedValue({ data: { ...state, realm: opened, stage } })
    server('STAGE_MIDDLE', [{ index: 0, correct: null, wrong: 0, result: null }], 20, ['HEARD', 'HEARD'])
    const wrapper = await begin('middle')
    expect(mocks.post).toHaveBeenCalledWith('/api/nihongo-user/game/trials', { type: 'STAGE_MIDDLE' })
    const audio = () => mocks.get.mock.calls.filter(([url]) => url === '/api/nihongo-user/game/trials/t/speech?index=0').length
    expect(audio()).toBe(1) // at once
    expect(wrapper.get('.oral-play').text()).toContain('còn 1 lượt')
    await wrapper.get('.oral-play').trigger('click')
    await flushPromises()
    expect(audio()).toBe(2)
    expect(wrapper.get('.oral-play').attributes('disabled')).toBeDefined()
    await wrapper.get('#oral-text').setValue('いまにも あめが')
    await wrapper.get('.oral-form').trigger('submit')
    await flushPromises()
    expect(sent()).toEqual([{ index: 0, choice: 'いまにも あめが' }])
    expect(wrapper.find('.oral-record').exists()).toBe(true) // the next question
    expect(wrapper.get('.oral-play').text()).toContain('còn 1 lượt')
  })

  it('lets the learner say a sentence again once before sending it', async () => {
    server('STAGE_MIDDLE', [{ index: 0, correct: null, wrong: 0, result: { type: 'STAGE_MIDDLE', passed: true, correct: 17, total: 20, placed: null,
      realm: { ...opened, fullName: 'Trúc Cơ trung kỳ', stage: 2 }, levels: [{ level: 'N4', correct: 17, total: 20, oral: 8, oralTotal: 10 }], mistakes: [] } }], 20, ['HEARD'])
    const wrapper = await begin('middle')
    const say = async (text: string) => {
      await wrapper.get('.oral-record').trigger('click')
      if (text) mocks.start.mock.lastCall![0](text)
      await wrapper.get('.oral-stop').trigger('click')
    }
    const box = () => (wrapper.get('#oral-text').element as HTMLInputElement).value
    await say('') // heard nothing: does not count
    await say('あめ')
    expect(box()).toBe('あめ')
    expect(sent()).toEqual([])
    await say('雨です')
    expect(box()).toBe('雨です')
    expect(wrapper.find('.oral-record').exists()).toBe(false)
    await wrapper.get('.oral-form').trigger('submit')
    await flushPromises()
    expect(sent()).toEqual([{ index: 0, choice: '雨です', spoken: true }])
    expect(wrapper.text()).toContain('Đạt! Bạn lên')
    expect(wrapper.text()).toContain('phần nghe 8/10')
    expect(overlay()?.textContent).toContain('Trúc Cơ trung kỳ')
  })

  it('counts a sentence corrected by hand as typed', async () => {
    server('STAGE_MIDDLE', [{ index: 0, correct: null, wrong: 0, result: null }], 20, ['HEARD', 'HEARD'])
    const wrapper = await begin('middle')
    await wrapper.get('.oral-record').trigger('click')
    mocks.start.mock.lastCall![0]('飴です')
    await wrapper.get('.oral-stop').trigger('click')
    await wrapper.get('#oral-text').setValue('雨です')
    await wrapper.get('.oral-form').trigger('submit')
    await flushPromises()
    expect(sent()).toEqual([{ index: 0, choice: '雨です' }])
    expect((wrapper.get('#oral-text').element as HTMLInputElement).value).toBe('') // the next question starts empty
  })

  it('sends what was being said when the time is over', async () => {
    server('TRIBULATION', [{ index: 0, correct: true, wrong: 0, result: null }], 20, ['HEARD'], 5_000)
    const wrapper = await begin('tribulation')
    await wrapper.get('#oral-text').setValue('あ')
    await wrapper.get('.oral-record').trigger('click')
    mocks.start.mock.lastCall![0]('雨です')
    await vi.advanceTimersByTimeAsync(4_500)
    expect(sent()).toEqual([{ index: 0, choice: '雨です', spoken: true }])
  })

  it('can be taken without a microphone, by typing', async () => {
    mocks.mic.supported = false
    server('STAGE_MIDDLE', [{ index: 0, correct: null, wrong: 0, result: null }], 20, ['HEARD'])
    const wrapper = await open('middle')
    expect(wrapper.find('.check-speak').exists()).toBe(false)
    expect(wrapper.text()).toContain('gõ')
    await wrapper.get('.check-play').trigger('click')
    await flushPromises()
    await wrapper.get('.check-heard').trigger('click')
    expect(wrapper.get('.trial-begin').attributes('disabled')).toBeUndefined()
    await wrapper.get('.trial-begin').trigger('click')
    await flushPromises()
    expect(wrapper.find('.oral-record').exists()).toBe(false)
    expect(wrapper.find('#oral-text').exists()).toBe(true)
  })

  it('sends an unfinished sentence just before the time is over', async () => {
    server('TRIBULATION', [{ index: 0, correct: true, wrong: 0, result: null }], 20, ['HEARD'], 5_000)
    const wrapper = await begin('tribulation')
    await wrapper.get('#oral-text').setValue('あめです')
    await vi.advanceTimersByTimeAsync(3_500)
    expect(sent()).toEqual([])
    await vi.advanceTimersByTimeAsync(1_000)
    expect(sent()).toEqual([{ index: 0, choice: 'あめです' }])
  })

  it('goes straight back to a test whose clock is running', async () => {
    mocks.get.mockResolvedValue({ data: { ...state, active: { id: 't', type: 'TRIBULATION', position: 1, total: 10, wrong: 0, target: 'Trúc Cơ' } } })
    const wrapper = await open('tribulation')
    expect(wrapper.find('.oral-check').exists()).toBe(false)
    expect(wrapper.get('.trial-begin').attributes('disabled')).toBeUndefined()
  })

  it('sends an empty answer when the time is over', async () => {
    server('TRIBULATION', [{ index: 0, correct: false, wrong: 1, result: null }])
    await begin('tribulation')
    await vi.advanceTimersByTimeAsync(30_100)
    expect(sent()).toEqual([{ index: 0, choice: '' }])
  })

  it('sends the same answer again after a network error', async () => {
    server('TRIBULATION', [new Error('offline'), { index: 0, correct: true, wrong: 0, result: null }])
    const wrapper = await begin('tribulation')
    await step(wrapper, 0)
    expect(wrapper.get('[role="alert"]').text()).toContain('Gửi lại')
    await wrapper.get('.resend').trigger('click')
    await flushPromises()
    expect(sent()).toEqual([{ index: 0, choice: 'けいけん' }, { index: 0, choice: 'けいけん' }])
    await vi.advanceTimersByTimeAsync(1600)
    expect(wrapper.text()).toContain('Thiên lôi 2/20')
  })

  it('says an answer came too late instead of calling it wrong', async () => {
    server('TRIBULATION', [{ index: 0, correct: false, timedOut: true, wrong: 3,
      result: { type: 'TRIBULATION', passed: false, correct: 0, total: 10, placed: null, levels: [], realm: perfected, mistakes: [{ ...mistake, choice: 'けいけん', timedOut: true }] } }])
    const wrapper = await begin('tribulation')
    await wrapper.findAll('.trial-option')[0]!.trigger('click')
    await flushPromises()
    expect(wrapper.get('.trial-feedback').text()).toContain('Hết giờ')
    await vi.advanceTimersByTimeAsync(1600)
    expect(wrapper.get('.mistakes').text()).toContain('Hết giờ')
  })

  it('answers with the number keys, but not with a held key or while typing elsewhere', async () => {
    server('TRIBULATION', [{ index: 0, correct: true, timedOut: false, wrong: 0, result: null }])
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

  it('invites learners who can take the test', async () => {
    expect((await open({ entrances: [lower, entrance] })).text()).toContain('Thi vượt cấp 40 câu để vào thẳng Kết Đan')
    expect((await open({ entrances: [] })).find('section').exists()).toBe(false)
  })

  it('stays away once a beginner declines', async () => {
    const wrapper = await open({ entrances: [lower, entrance] })
    await wrapper.get('.placement-skip').trigger('click')
    expect(wrapper.find('section').exists()).toBe(false)
    mocks.get.mockClear()
    expect((await open({ entrances: [lower, entrance] })).find('section').exists()).toBe(false)
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('never gets in the way when it cannot load', async () => {
    mocks.get.mockRejectedValue(new Error('down'))
    const wrapper = mount(PlacementCard, { global: { stubs } })
    await flushPromises()
    expect(wrapper.find('section').exists()).toBe(false)
  })
})
