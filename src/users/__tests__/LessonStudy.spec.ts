import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import VocabularyQuiz from '../VocabularyQuizView.vue'
import AiConversation from '../AiConversationView.vue'
import Writing from '../WritingPracticeView.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), replace: vi.fn(), route: { params: { courseId: '42' }, query: {} as Record<string, string> } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ replace: mocks.replace }) }))
vi.mock('@/services/japaneseReadings', () => ({ vJapaneseReadings: {}, japaneseReadingPrefs: { furigana: true, hanViet: true, meaning: false } }))

const card = (number: number, unit: number) => ({ id: `c${number}`, number, unit, word: `語${number}`, reading: `ご${number}`, meaning: `nghĩa ${number}`, sinoVietnamese: '' })
const deck = { id: 'minna', title: 'Minna II', level: 'N4', totalCards: 8, cards: [1, 2, 3, 4].map(n => card(n, 26)).concat([5, 6, 7, 8].map(n => card(n, 27))) }
let state: Record<string, unknown>
let recent: unknown[]
const stubs = { RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' }, JapaneseText: { props: ['text'], template: '<span>{{ text }}</span>' }, JapaneseReadingToggle: true, JapaneseKeyboardHelp: true }
const open = (view: object) => mount(view, { global: { stubs } })

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('scrollTo', vi.fn())
  mocks.route.query = { lesson: '7', book: '3' }
  recent = []
  state = { completed: false, automatic: true, unit: 27, vocabularyRequired: true, vocabularyDone: false, grammarRequired: true, grammarDone: true, conversationRequired: true, conversationDone: false, writingRequired: true, writingDone: false }
  const units = [{ unit: 26, name: 'Bài 26', patterns: ['a'] }, { unit: 27, name: 'Bài 27', patterns: ['b', 'c'] }]
  mocks.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/completion')) return { data: state }
    if (url.endsWith('/exercise-progress')) return { data: { exercises: 5, answered: 5, done: true } }
    if (url.endsWith('/vocabulary-deck')) return { data: deck }
    if (url.includes('/sessions/')) return { data: { id: 'old', scenario: 'S', title: 'Giới thiệu', icon: '', aiRole: '', learnerRole: '', mission: '', unit: 27, unitName: 'Bài 27', level: 'N4', status: 'ACTIVE', goalReached: false, learnerTurns: 2, maxTurns: 10, hintsLeft: 3, dailyLimit: 30, usedToday: 2, turns: [], summary: null } }
    if (url.endsWith('ai-conversation/options')) return { data: { level: 'N4', scenarios: [], units, dailyLimit: 30, usedToday: 0, maxTurns: 10, recent } }
    if (url.endsWith('writing/options')) return { data: { level: 'N4', topics: [], units, maxPatterns: 3, minLength: 10, maxLength: 600, dailyLimit: 5, usedToday: 0, recent: [] } }
    return { data: { units: [] } }
  })
})

it('starts the quiz of the lesson at once, then shows what is left and the way back', async () => {
  const wrapper = open(VocabularyQuiz); await flushPromises()
  expect(wrapper.find('.lesson-grid').exists()).toBe(false)
  expect(wrapper.get('.quiz-meta').text()).toContain('Bài 27')
  expect(wrapper.get('.lesson-bar-count').text()).toBe('Bài 27 · đã xong 2/5 mục')
  expect(JSON.parse(wrapper.get('.lesson-bar-back').attributes('data-to')!)).toEqual({ name: 'CourseBookDetail', params: { bookId: '3' }, query: { courseId: '42', lessonId: '7' } })
  expect(wrapper.findAll('.lesson-step.todo').map(link => link.text())).toEqual([expect.stringContaining('Hội thoại AI'), expect.stringContaining('Luyện viết')])

  mocks.post.mockResolvedValue({ data: { attemptId: 1, unit: 27, total: 4, correct: 4, percent: 100, bestPercent: 100, newBest: true, answers: [] } })
  state = { ...state, vocabularyDone: true }
  while (!wrapper.find('.lesson-next').exists()) {
    for (let left = wrapper.findAll('button.match-word').length; left > 0; left--) await wrapper.findAll('.option').find(option => option.attributes('disabled') === undefined)!.trigger('click')
    await wrapper.get('.quiz-actions button').trigger('click')
    await flushPromises()
  }
  expect(wrapper.get('.lesson-bar-count').text()).toContain('3/5')
  expect(wrapper.get('.lesson-next').text()).toContain('đã xong')
  const links = wrapper.findAll('.lesson-next a')
  expect(links.map(link => link.text())).toEqual(['Làm tiếp: Hội thoại AI', 'Về bài học'])
  expect(JSON.parse(links[0]!.attributes('data-to')!)).toEqual({ path: '/course/42/ai-conversation', query: { unit: '27', lesson: '7', book: '3' } })
  wrapper.unmount()
})

it('lets the learner choose when opened from the menu or when the lesson has no such quiz', async () => {
  mocks.route.query = {}
  let wrapper = open(VocabularyQuiz); await flushPromises()
  expect(wrapper.find('.lesson-grid').exists()).toBe(true)
  expect(wrapper.find('.lesson-bar').exists()).toBe(false)
  wrapper.unmount()
  mocks.route.query = { lesson: '7', book: '3' }
  state = { ...state, vocabularyRequired: false }
  wrapper = open(VocabularyQuiz); await flushPromises()
  expect(wrapper.find('.lesson-grid').exists()).toBe(true)
  wrapper.unmount()
})

it('still opens the quiz of the lesson when its progress cannot be read', async () => {
  mocks.route.query = { unit: '27', lesson: '7', book: '3' }
  const answer = mocks.get.getMockImplementation()!
  mocks.get.mockImplementation((url: string) => url.endsWith('/completion') ? Promise.reject(new Error('down')) : answer(url))
  const wrapper = open(VocabularyQuiz); await flushPromises()
  expect(wrapper.get('.quiz-meta').text()).toContain('Bài 27')
  expect(wrapper.get('.lesson-bar [role="alert"]').text()).toContain('Chưa tải được tiến độ')
  wrapper.unmount()
})

it('does not ask for the lesson in the conversation and writing pages', async () => {
  for (const view of [AiConversation, Writing]) {
    const wrapper = open(view); await flushPromises()
    expect(wrapper.get('.lesson-focus').text()).toContain('Bài 27')
    expect(wrapper.find('.unit-picker').exists()).toBe(false)
    await wrapper.get('.lesson-focus button').trigger('click')
    expect((wrapper.get('.unit-picker select').element as HTMLSelectElement).value).toBe('27')
    wrapper.unmount()
  }
})

it('goes on with the conversation about the lesson that was left halfway', async () => {
  recent = [{ id: 'other', status: 'ACTIVE', unit: 26 }, { id: 'old', status: 'ACTIVE', unit: 27 }].map(item => ({ scenario: 'S', title: 'T', unitName: '', learnerTurns: 2, goalReached: false, updatedAt: '2027-01-02T10:00:00', ...item }))
  const wrapper = open(AiConversation); await flushPromises()
  expect(mocks.get.mock.calls.map(call => call[0]).filter(url => url.includes('/sessions/'))).toEqual(['/api/nihongo-user/courses/42/ai-conversation/sessions/old'])
  expect(wrapper.get('#chat-title').text()).toContain('Giới thiệu')
  wrapper.unmount()
})
