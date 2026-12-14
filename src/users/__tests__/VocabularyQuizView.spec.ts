import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import VocabularyQuiz from '../VocabularyQuizView.vue'
import JapaneseText from '@/components/common/JapaneseText.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), route: { params: { courseId: '42' }, query: {} as Record<string, string> } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('@/services/japaneseReadings', () => ({ vJapaneseReadings: {}, japaneseReadingPrefs: { furigana: true, hanViet: true, meaning: false } }))

const deck = { id: 'minna', title: 'Minna II', level: 'N4', totalCards: 5, cards: [
  { number: 1, unit: 26, word: '運動会', reading: 'うんどうかい', meaning: 'hội thao', sinoVietnamese: 'VẬN ĐỘNG HỘI' },
  { number: 2, unit: 26, word: 'いつでも', reading: '', meaning: 'bất cứ lúc nào', sinoVietnamese: '' },
  { number: 3, unit: 26, word: '置き場', reading: 'おきば', meaning: 'chỗ để', sinoVietnamese: '' },
  { number: 4, unit: 26, word: '見えます', reading: 'みえます', meaning: 'nhìn thấy', sinoVietnamese: '' },
  { number: 5, unit: 27, word: '飼います', reading: 'かいます', meaning: 'nuôi', sinoVietnamese: '' },
] }
const open = () => mount(VocabularyQuiz, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })

beforeEach(() => {
  mocks.get.mockReset(); mocks.post.mockReset()
  mocks.get.mockImplementation((url: string) => Promise.resolve(url.endsWith('/summary')
    ? { data: { deckId: 'minna', units: [{ unit: 26, attempts: 2, bestPercent: 75, lastSubmittedAt: null }] } }
    : { data: deck }))
})

it('lists the lessons with their best score and the number of questions', async () => {
  const wrapper = open(); await flushPromises()
  expect(mocks.get).toHaveBeenCalledWith('/api/nihongo-user/courses/42/vocabulary-deck')
  expect(mocks.get).toHaveBeenCalledWith('/api/nihongo-user/courses/42/vocabulary-quiz/summary')
  const tiles = wrapper.findAll('.lesson-tile')
  expect(tiles.map((t) => t.find('strong').text())).toEqual(['Bài 26', 'Bài 27'])
  expect(tiles[0]!.text()).toContain('Cao nhất 75%')
  expect(tiles[1]!.text()).toContain('Chưa làm')
  expect(wrapper.get('.start-row .hint').text()).toContain('7 câu')
  await wrapper.findAll('.kind-picker input')[1]!.setValue(false)
  expect(wrapper.get('.start-row .hint').text()).toContain('4 câu')
})

it('answers every question, sends only the choices and shows the graded result', async () => {
  const wrapper = open(); await flushPromises()
  await wrapper.findAll('.kind-picker input')[1]!.setValue(false)
  await wrapper.get('.start-row .study-button').trigger('click')
  const meanings = Object.fromEntries(deck.cards.map((c) => [c.word, c.meaning]))
  for (let i = 0; i < 4; i++) {
    const word = wrapper.get('.prompt-word').text()
    const label = (o: { find: (s: string) => { text: () => string } }) => o.find('span').text()
    const pick = wrapper.findAll('.option').find((o) => (i === 0) !== (label(o) === meanings[word]))!
    await pick.trigger('click')
    expect(wrapper.findAll('.option.correct')).toHaveLength(1)
    if (i === 0) expect(wrapper.get('.feedback').text()).toContain(`Đáp án: ${meanings[word]}`)
    mocks.post.mockResolvedValue({ data: { attemptId: 1, unit: 26, total: 4, correct: 3, percent: 75, bestPercent: 75, newBest: false,
      answers: [{ number: 1, kind: 'MEANING', word: '運動会', choice: 'chỗ để', expected: 'hội thao', correct: false }] } })
    await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
    await flushPromises()
  }
  const [url, body] = mocks.post.mock.calls[0]!
  expect(url).toBe('/api/nihongo-user/courses/42/vocabulary-quiz/attempts')
  expect(body.unit).toBe(26)
  expect(body.answers).toHaveLength(4)
  expect(body.answers.every((a: { kind: string }) => a.kind === 'MEANING')).toBe(true)
  expect(body.answers[0]).not.toHaveProperty('answer')
  expect(wrapper.get('.score-number').text()).toBe('75%')
  expect(wrapper.get('.wrong-table tbody').text()).toContain('hội thao')
})

it('keeps the answers when saving fails so the learner can submit again', async () => {
  const wrapper = open(); await flushPromises()
  await wrapper.findAll('.lesson-tile')[1]!.trigger('click')
  await wrapper.get('.start-row .study-button').trigger('click')
  mocks.post.mockRejectedValueOnce(new Error('offline'))
  for (let i = 0; i < 2; i++) {
    await wrapper.findAll('.option')[0]!.trigger('click')
    await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
    await flushPromises()
  }
  expect(wrapper.get('[role="alert"]').text()).toContain('Chưa lưu được kết quả')
  expect(wrapper.get('.quiz-actions .study-button:not(.ghost)').text()).toBe('Nộp lại')
  mocks.post.mockResolvedValue({ data: { attemptId: 2, unit: 27, total: 2, correct: 2, percent: 100, bestPercent: 100, newBest: true, answers: [] } })
  await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
  await flushPromises()
  expect(wrapper.get('.score-number').text()).toBe('100%')
  expect(wrapper.text()).toContain('Điểm cao nhất mới')
})

it('moves to the next question one second after an answer, and submits after the last one', async () => {
  const wrapper = open(); await flushPromises()
  vi.useFakeTimers()
  try {
    await wrapper.findAll('.lesson-tile')[1]!.trigger('click')
    await wrapper.get('.start-row .study-button').trigger('click')
    mocks.post.mockResolvedValue({ data: { attemptId: 3, unit: 27, total: 2, correct: 1, percent: 50, bestPercent: 50, newBest: false, answers: [] } })
    expect(wrapper.get('.quiz-meta').text()).toContain('Câu 1 / 2')
    await wrapper.findAll('.option')[0]!.trigger('click')
    await vi.advanceTimersByTimeAsync(900)
    expect(wrapper.get('.quiz-meta').text()).toContain('Câu 1 / 2')
    await vi.advanceTimersByTimeAsync(100)
    expect(wrapper.get('.quiz-meta').text()).toContain('Câu 2 / 2')
    expect(wrapper.find('.feedback').exists()).toBe(false)
    await wrapper.findAll('.option')[0]!.trigger('click')
    expect(mocks.post).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.post).toHaveBeenCalledTimes(1)
    expect(wrapper.get('.score-number').text()).toBe('50%')
  } finally {
    vi.useRealTimers()
  }
})

it('does not jump ahead after the learner leaves the quiz', async () => {
  const wrapper = open(); await flushPromises()
  vi.useFakeTimers()
  try {
    await wrapper.get('.start-row .study-button').trigger('click')
    await wrapper.findAll('.option')[0]!.trigger('click')
    await wrapper.get('.quiz-actions .study-button.ghost').trigger('click')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.find('.lesson-grid').exists()).toBe(true)
    expect(mocks.post).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it('shows hiragana and Hán Việt on the word only after the learner answers', async () => {
  const wrapper = open(); await flushPromises()
  await wrapper.get('.start-row .study-button').trigger('click')
  const prompt = () => wrapper.get('.prompt-word').findComponent(JapaneseText)
  expect(prompt().props('readings')).toBe(false)
  await wrapper.findAll('.option')[0]!.trigger('click')
  expect(prompt().props('readings')).toBe(true)
})
