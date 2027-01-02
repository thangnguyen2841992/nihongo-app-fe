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
  expect(wrapper.get('.start-row .hint').text()).toContain('4 từ')
  await wrapper.findAll('.kind-picker input')[0]!.setValue(false)
  expect(wrapper.get('.start-row .hint').text()).toContain('3 từ')
})

type Wrapper = ReturnType<typeof open>
const answers = Object.fromEntries(deck.cards.flatMap((c) => [[`${c.word}:MEANING`, c.meaning], [`${c.word}:READING`, c.reading]]))
/** Matches the word whose turn it is. */
async function match(wrapper: Wrapper, right = true) {
  const word = wrapper.get('.match-word.active').text()
  const kind = wrapper.get('.round-title').text().includes('nghĩa') ? 'MEANING' : 'READING'
  const answer = answers[`${word}:${kind}`]
  await wrapper.findAll('.option').find((o) => o.attributes('disabled') === undefined && (o.find('span').text() === answer) === right)!.trigger('click')
  return { word, answer }
}
const graded = (total: number, correct: number, list: unknown[] = []) => ({ data: { attemptId: 1, unit: 26, total, correct, percent: Math.floor(correct * 100 / total), bestPercent: 75, newBest: false, answers: list } })
const start = (wrapper: Wrapper) => wrapper.get('.start-row .study-button').trigger('click')

it('matches every word of the lesson once, shows the right answer at once and sends only the choices', async () => {
  const wrapper = open(); await flushPromises()
  await wrapper.findAll('.kind-picker input')[1]!.setValue(false)
  await start(wrapper)
  expect(wrapper.findAll('.match-word')).toHaveLength(4)
  expect(wrapper.findAll('.option')).toHaveLength(5)
  const first = await match(wrapper, false)
  expect(wrapper.get('.match-word.wrong').text()).toContain(first.answer)
  for (let i = 0; i < 3; i++) await match(wrapper)
  expect(wrapper.findAll('.match-word.correct')).toHaveLength(3)
  expect(wrapper.get('.feedback').text()).toContain('Sai 1 từ')
  mocks.post.mockResolvedValue(graded(4, 3, [{ number: 1, kind: 'MEANING', word: '運動会', choice: 'chỗ để', expected: 'hội thao', correct: false }]))
  await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
  await flushPromises()
  const [url, body] = mocks.post.mock.calls[0]!
  expect(url).toBe('/api/nihongo-user/courses/42/vocabulary-quiz/attempts')
  expect(body.unit).toBe(26)
  expect(body.answers.map((a: { number: number }) => a.number).sort()).toEqual([1, 2, 3, 4])
  expect(body.answers.filter((a: { number: number; choice: string }) => a.choice === deck.cards[a.number - 1]!.meaning)).toHaveLength(3)
  expect(body.answers[0]).not.toHaveProperty('answer')
  expect(wrapper.get('.score-number').text()).toBe('75%')
  expect(wrapper.get('.wrong-table tbody').text()).toContain('hội thao')
})

it('lets the learner pick which word to match first', async () => {
  const wrapper = open(); await flushPromises()
  await start(wrapper)
  const last = wrapper.findAll('.match-word').reverse()[0]!
  const word = last.text()
  await last.trigger('click')
  expect((await match(wrapper)).word).toBe(word)
  expect(wrapper.get('.match-word.correct').text()).toContain(word)
})

it('keeps the answers when saving fails so the learner can submit again', async () => {
  const wrapper = open(); await flushPromises()
  await wrapper.findAll('.lesson-tile')[1]!.trigger('click')
  await start(wrapper)
  mocks.post.mockRejectedValueOnce(new Error('offline'))
  await match(wrapper)
  await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('Chưa lưu được kết quả')
  expect(wrapper.get('.quiz-actions .study-button:not(.ghost)').text()).toBe('Nộp lại')
  mocks.post.mockResolvedValue({ data: { attemptId: 2, unit: 27, total: 1, correct: 1, percent: 100, bestPercent: 100, newBest: true, answers: [] } })
  await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
  await flushPromises()
  expect(wrapper.get('.score-number').text()).toBe('100%')
  expect(wrapper.text()).toContain('Điểm cao nhất mới')
})

it('goes on by itself one second after a round without mistakes, and waits after a mistake', async () => {
  const wrapper = open(); await flushPromises()
  vi.useFakeTimers()
  try {
    await start(wrapper)
    mocks.post.mockResolvedValue(graded(4, 3))
    expect(wrapper.get('.quiz-meta').text()).toContain('Lượt 1 / 2')
    for (let left = wrapper.findAll('.match-word').length; left > 0; left--) await match(wrapper)
    await vi.advanceTimersByTimeAsync(900)
    expect(wrapper.get('.quiz-meta').text()).toContain('Lượt 1 / 2')
    await vi.advanceTimersByTimeAsync(100)
    expect(wrapper.get('.quiz-meta').text()).toContain('Lượt 2 / 2')
    await match(wrapper, false)
    for (let left = wrapper.findAll('button.match-word').length; left > 0; left--) await match(wrapper)
    await vi.advanceTimersByTimeAsync(5000)
    expect(mocks.post).not.toHaveBeenCalled()
    await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.post).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

it('does not jump ahead after the learner leaves the quiz', async () => {
  const wrapper = open(); await flushPromises()
  vi.useFakeTimers()
  try {
    await start(wrapper)
    for (let left = wrapper.findAll('.match-word').length; left > 0; left--) await match(wrapper)
    await wrapper.get('.quiz-actions .study-button.ghost').trigger('click')
    await vi.advanceTimersByTimeAsync(2000)
    expect(wrapper.find('.lesson-grid').exists()).toBe(true)
    expect(mocks.post).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

it('shows hiragana and Hán Việt on a word only after it is matched', async () => {
  const wrapper = open(); await flushPromises()
  await start(wrapper)
  expect(wrapper.get('.match-words').findComponent(JapaneseText).exists()).toBe(false)
  await match(wrapper)
  expect(wrapper.get('.match-words').findAllComponents(JapaneseText)).toHaveLength(1)
  expect(wrapper.get('.match-words').findComponent(JapaneseText).props('readings')).toBe(true)
})
