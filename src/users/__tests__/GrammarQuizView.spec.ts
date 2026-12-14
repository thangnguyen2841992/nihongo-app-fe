import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import GrammarQuiz from '../GrammarQuizView.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), route: { params: { courseId: '42' }, query: {} as Record<string, string> } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('@/services/japaneseReadings', () => ({ vJapaneseReadings: {}, japaneseReadingPrefs: { furigana: true, hanViet: true, meaning: false } }))

const bank = { id: 'minna-no-nihongo-2-grammar', title: 'Minna II', level: 'N4', totalQuestions: 3,
  lessons: [{ unit: 26, name: 'ごみは どこに 出したら いいですか' }, { unit: 27, name: '何でも 作れるんですね' }], questions: [
  { id: '26-01', unit: 26, grammar: '〜んです', kind: 'USAGE', prompt: 'Trong câu dưới, 〜んです dùng để làm gì?', sentence: 'どうして 遅れたんですか。',
    answer: 'Hỏi lý do', options: ['Hỏi lý do', 'Ra lệnh', 'Rủ rê', 'Xin phép'], explanation: 'Hỏi rõ lý do.' },
  { id: '26-02', unit: 26, grammar: '〜んです', kind: 'FORM', prompt: 'Chọn dạng đúng.', sentence: 'あしたから 旅行＿＿。',
    answer: 'なんです', options: ['なんです', 'だんです', 'んです', 'なです'], explanation: 'Danh từ ＋ な ＋ んです.' },
  { id: '27-01', unit: 27, grammar: '可能動詞', kind: 'FORM', prompt: 'Chọn dạng đúng.', sentence: '手紙が ＿＿。',
    answer: '書けます', options: ['書けます', '書かれます', '書かせます', '書きられます'], explanation: '書く → 書ける.' },
] }
const open = () => mount(GrammarQuiz, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
const label = (o: { find: (s: string) => { text: () => string } }) => o.find('span').text()
const pick = (wrapper: ReturnType<typeof open>, right: boolean) => {
  const answer = bank.questions.find((q) => q.prompt === wrapper.get('.grammar-question').text() && q.sentence.startsWith(wrapper.get('.grammar-sentence').text().slice(0, 3)))!.answer
  return wrapper.findAll('.option').find((o) => (label(o) === answer) === right)!
}

beforeEach(() => {
  mocks.get.mockReset(); mocks.post.mockReset()
  mocks.get.mockImplementation((url: string) => Promise.resolve(url.endsWith('/summary')
    ? { data: { bankId: bank.id, units: [{ unit: 26, attempts: 1, bestPercent: 50, lastSubmittedAt: null }] } }
    : { data: bank }))
})
afterEach(() => vi.useRealTimers())

it('lists the lessons with grammar counts and best score', async () => {
  const wrapper = open(); await flushPromises()
  expect(mocks.get).toHaveBeenCalledWith('/api/nihongo-user/courses/42/grammar-quiz')
  const tiles = wrapper.findAll('.lesson-tile')
  expect(tiles.map((t) => t.find('strong').text())).toEqual(['Bài 26', 'Bài 27'])
  expect(tiles[0]!.text()).toContain('1 mẫu · 2 câu')
  expect(tiles[0]!.get('.lesson-name').text()).toBe('ごみは どこに 出したら いいですか')
  expect(tiles[0]!.text()).toContain('Cao nhất 50%')
  expect(wrapper.get('.start-row .hint').text()).toContain('2 câu')
  await wrapper.findAll('.kind-picker input')[0]!.setValue(false)
  expect(wrapper.get('.start-row .hint').text()).toContain('1 câu')
})

it('moves on by itself after a right answer but waits on a wrong one to show the explanation', async () => {
  const wrapper = open(); await flushPromises()
  vi.useFakeTimers()
  await wrapper.get('.start-row .study-button').trigger('click')
  mocks.post.mockResolvedValue({ data: { attemptId: 1, unit: 26, total: 2, correct: 1, percent: 50, bestPercent: 50, newBest: false,
    answers: [{ id: '26-02', grammar: '〜んです', kind: 'FORM', prompt: 'Chọn dạng đúng.', sentence: 'あしたから 旅行＿＿。', choice: 'だんです', expected: 'なんです', explanation: 'Danh từ ＋ な ＋ んです.', correct: false }] } })

  await pick(wrapper, true).trigger('click')
  expect(wrapper.get('.explanation .verdict').text()).toBe('Chính xác.')
  await vi.advanceTimersByTimeAsync(1000)
  expect(wrapper.get('.quiz-meta').text()).toContain('Câu 2 / 2')

  await pick(wrapper, false).trigger('click')
  expect(wrapper.get('.explanation .verdict').text()).toBe('Chưa đúng.')
  expect(wrapper.get('.explanation').text()).not.toBe('')
  await vi.advanceTimersByTimeAsync(3000)
  expect(mocks.post).not.toHaveBeenCalled()
  await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
  await vi.advanceTimersByTimeAsync(0)

  const [url, body] = mocks.post.mock.calls[0]!
  expect(url).toBe('/api/nihongo-user/courses/42/grammar-quiz/attempts')
  expect(body.unit).toBe(26)
  expect(body.answers.map((a: { id: string }) => a.id).sort()).toEqual(['26-01', '26-02'])
  expect(wrapper.get('.score-number').text()).toBe('50%')
  expect(wrapper.get('.review-sentence').text()).toBe('あしたから 旅行［なんです］。')
})

it('explains which courses have the grammar quiz', async () => {
  mocks.get.mockRejectedValue({ response: { status: 404 } })
  const wrapper = open(); await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('hiện có cho khóa N4')
})

it('uses the TRY! N3 wording for N3 courses', async () => {
  mocks.get.mockImplementation((url: string) => Promise.resolve(url.endsWith('/summary')
    ? { data: { bankId: 'try-n3-grammar', units: [] } }
    : { data: { ...bank, id: 'try-n3-grammar', level: 'N3', lessons: [{ unit: 26, name: 'Lần đầu leo núi Phú Sĩ (1)' }] } }))
  const wrapper = open(); await flushPromises()
  expect(wrapper.get('.study-eyebrow').text()).toBe('Khóa học N3 · Ngữ pháp TRY! N3')
  expect(wrapper.get('.lesson-name').text()).toBe('Lần đầu leo núi Phú Sĩ (1)')
})

it('ends the lesson with a match question that is right only when every pair is right', async () => {
  const match = { id: '27-match', unit: 27, grammar: 'Tổng hợp mẫu ngữ pháp của bài', kind: 'MATCH', prompt: 'Ghép mỗi mẫu ngữ pháp của bài với ý nghĩa đúng của nó.', sentence: '',
    pairs: [{ pattern: '可能動詞', meaning: 'có thể làm' }, { pattern: 'しか〜ない', meaning: 'chỉ…' }],
    answer: 'có thể làm\nchỉ…', options: ['chỉ…', 'có thể làm'], explanation: 'Ôn lại.' }
  mocks.get.mockImplementation((url: string) => Promise.resolve(url.endsWith('/summary')
    ? { data: { bankId: bank.id, units: [] } }
    : { data: { ...bank, totalQuestions: 4, questions: [...bank.questions, match] } }))
  const wrapper = open(); await flushPromises()
  await wrapper.findAll('.lesson-tile')[1]!.trigger('click')
  expect(wrapper.get('.start-row .hint').text()).toContain('2 câu')
  await wrapper.get('.start-row .study-button').trigger('click')
  // The single-choice question first, the match question last.
  expect(wrapper.find('.match-list').exists()).toBe(false)
  await wrapper.findAll('.option')[0]!.trigger('click')
  await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
  expect(wrapper.get('.quiz-meta').text()).toContain('Tổng hợp')

  const selects = wrapper.findAll('.match-select')
  expect(selects).toHaveLength(2)
  const check = () => wrapper.findAll('.quiz-actions .study-button').find((b) => b.text() === 'Kiểm tra')!
  expect(check().attributes('disabled')).toBeDefined()
  await selects[0]!.setValue('chỉ…')
  await selects[1]!.setValue('có thể làm')
  await check().trigger('click')
  expect(wrapper.findAll('.match-row.missed')).toHaveLength(2)
  expect(wrapper.get('.explanation .verdict').text()).toBe('Đúng 0 / 2 cặp.')
  expect(wrapper.get('.match-expected').text()).toBe('Đúng: có thể làm')

  mocks.post.mockResolvedValue({ data: { attemptId: 2, unit: 27, total: 2, correct: 1, percent: 50, bestPercent: 50, newBest: false,
    answers: [{ id: '27-match', grammar: match.grammar, kind: 'MATCH', prompt: match.prompt, sentence: '', choice: 'chỉ…\ncó thể làm', expected: match.answer, explanation: 'Ôn lại.', correct: false }] } })
  await wrapper.get('.quiz-actions .study-button:not(.ghost)').trigger('click')
  await flushPromises()
  const body = mocks.post.mock.calls[0]![1]
  expect(body.answers.find((a: { id: string }) => a.id === '27-match').choice).toBe('chỉ…\ncó thể làm')
  expect(wrapper.findAll('.match-review li.missed')).toHaveLength(2)
})
