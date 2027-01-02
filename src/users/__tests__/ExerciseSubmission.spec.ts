import { beforeEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createRouter, createMemoryHistory } from 'vue-router'
vi.mock('@/api/authApi.ts', () => ({ gatewayUrl: { get: vi.fn(), post: vi.fn() } }))
import { gatewayUrl } from '@/api/authApi.ts'
import ExerciseView from '../CourseLessonExerciseView.vue'
import { useAuthState } from '@/services/authState'
import n4Layout from '@/data/try-n4-review-layout.json'
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(gatewayUrl.get).mockImplementation(async (url) => ({ data:
    url === '/api/staff/exerciseTypes' ? [{ exerciseTypeId: 1, name: 'Test' }] :
    url?.includes('getAllExcercises') ? [{ exerciseKeywordId: 10, contentNihongo: 'Question', answerA: 'One', answerB: 'Two', answerC: 'Three', answerD: 'Four', correctAnswer: null, lessonId: 1, exerciseTypeId: 1, exerciseTypeName: 'Test' }] :
    { lessonId: 1, name: 'Lesson', description: '', reading: '', bookId: 1 } }))
})
it('sends answers rather than a client score and allows retry after a failed submission', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/lesson/:lessonId', component: ExerciseView }] })
  await router.push('/lesson/1'); await router.isReady()
  const wrapper = mount(ExerciseView, { global: { plugins: [router] } })
  await flushPromises()
  vi.mocked(gatewayUrl.post).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: { totalQuestion: 1, correctCount: 0, wrongCount: 1, correctAnswers: { 10: 'B' } } })
  await wrapper.get('.start-btn').trigger('click')
  await wrapper.get('.submit-btn').trigger('click'); await flushPromises()
  expect(gatewayUrl.post).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('Còn 1 câu chưa trả lời')
  await wrapper.get('.confirm-submit-btn').trigger('click'); await flushPromises()
  expect(wrapper.text()).toContain('Chưa lưu được bài làm')
  expect(wrapper.get('.submit-btn').attributes('disabled')).toBeUndefined()
  expect(wrapper.get('.submit-btn').text()).toBe('Nộp lại')
  await wrapper.get('.submit-btn').trigger('click'); await flushPromises()
  expect(gatewayUrl.post).toHaveBeenLastCalledWith('/api/nihongo-user/userExerciseAttempt', expect.objectContaining({ lessonId: 1, answers: {}, submissionId: expect.any(String) }))
  expect(vi.mocked(gatewayUrl.post).mock.calls[0]![1]).toEqual(vi.mocked(gatewayUrl.post).mock.calls[1]![1])
  expect(wrapper.find('.submit-btn').exists()).toBe(false)
  expect(wrapper.get('.score-line').text()).toBe('Đúng 0/1')
  wrapper.unmount()
})
it('allows practice but prevents submitting N4 questions whose source answers are unverified', async () => {
  const typeName = n4Layout.sections[0]!.typeName
  vi.mocked(gatewayUrl.get).mockImplementation(async url => ({ data:
    url === '/api/staff/exerciseTypes' ? [{ exerciseTypeId: 1, name: typeName }] :
    url?.includes('getAllExcercises') ? [{ exerciseKeywordId: 10, contentNihongo: 'CD 06', answerA: '1', answerB: '2', answerC: '3', answerD: '', correctAnswer: null, lessonId: 1, exerciseTypeId: 1, exerciseTypeName: typeName }] :
    { lessonId: 1, name: 'N4 lesson', description: '', reading: '', bookId: 7 } }))
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/lesson/:lessonId', component: ExerciseView }] })
  await router.push('/lesson/1'); await router.isReady()
  const wrapper = mount(ExerciseView, { global: { plugins: [router] } })
  await flushPromises()
  expect(wrapper.get('.start-btn').attributes('disabled')).toBeDefined()
  expect(wrapper.find('.submit-btn').exists()).toBe(false)
  expect(wrapper.text()).toContain('câu chờ kiểm tra')
  await wrapper.get('.answer-item').trigger('click')
  expect(wrapper.get('.answer-item').classes()).toContain('selected')
  expect(gatewayUrl.post).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('uses a new submission ID when starting another attempt and saves the selected answers', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/lesson/:lessonId', component: ExerciseView }] })
  await router.push('/lesson/1'); await router.isReady()
  const wrapper = mount(ExerciseView, { global: { plugins: [router] } })
  await flushPromises()
  vi.mocked(gatewayUrl.post).mockResolvedValue({ data: { totalQuestion: 1, correctCount: 1, wrongCount: 0, unansweredCount: 0, correctAnswers: { 10: 'A' } } })
  try {
    await wrapper.get('.start-btn').trigger('click')
    await wrapper.findAll('.answer-item')[0]!.trigger('click')
    await wrapper.get('.submit-btn').trigger('click'); await flushPromises()
    const first = vi.mocked(gatewayUrl.post).mock.calls[0]![1] as { submissionId: string; answers: Record<string, string> }
    expect(first.submissionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(first.answers).toEqual({ 10: 'A' })
    await wrapper.get('.result-dialog .restart-btn').trigger('click')
    await wrapper.get('.start-btn').trigger('click')
    await wrapper.get('.submit-btn').trigger('click')
    await wrapper.get('.confirm-submit-btn').trigger('click'); await flushPromises()
    const second = vi.mocked(gatewayUrl.post).mock.calls[1]![1] as typeof first
    expect(second.submissionId).not.toBe(first.submissionId)
    expect(second.answers).toEqual({})
  } finally { wrapper.unmount() }
})

it('distinguishes a loading failure from a lesson with no exercises', async () => {
  let fail = true
  vi.mocked(gatewayUrl.get).mockImplementation(async url => {
    if (url?.includes('getAllExcercises')) {
      if (fail) throw new Error('offline')
      return { data: [] } as never
    }
    return { data: url === '/api/staff/exerciseTypes' ? [] : { lessonId: 1, name: 'Lesson', bookId: 1 } } as never
  })
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/lesson/:lessonId', component: ExerciseView }] })
  await router.push('/lesson/1'); await router.isReady()
  const wrapper = mount(ExerciseView, { global: { plugins: [router] } })
  try {
    await flushPromises()
    expect(wrapper.text()).toContain('Không tải được danh sách bài tập')
    expect(wrapper.text()).not.toContain('Không có bài tập')
    fail = false
    await wrapper.get('.empty-retry-btn').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toContain('Không có bài tập')
    expect(wrapper.find('.start-btn').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    errorLog.mockRestore()
  }
})

async function mountExercise() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/lesson/:lessonId', component: ExerciseView }] })
  await router.push('/lesson/1'); await router.isReady()
  const wrapper = mount(ExerciseView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

it('practises without a timer and still saves the attempt', async () => {
  vi.mocked(gatewayUrl.post).mockResolvedValue({ data: { totalQuestion: 1, correctCount: 1, wrongCount: 0, unansweredCount: 0, correctAnswers: { 10: 'A' } } })
  const wrapper = await mountExercise()
  try {
    await wrapper.get('.practice-btn').trigger('click')
    expect(wrapper.get('[role="timer"]').text()).toBe('Đã làm 0/1')
    await wrapper.findAll('.answer-item')[0]!.trigger('click')
    expect(wrapper.get('[role="timer"]').text()).toBe('Đã làm 1/1')
    await wrapper.get('.submit-btn').trigger('click'); await flushPromises()
    expect(gatewayUrl.post).toHaveBeenCalledWith('/api/nihongo-user/userExerciseAttempt', expect.objectContaining({ answers: { 10: 'A' } }))
  } finally { wrapper.unmount() }
})

it('keeps an attempt in progress across a reload and uses the original deadline', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  try {
    let wrapper = await mountExercise()
    await wrapper.get('.start-btn').trigger('click')
    await wrapper.findAll('.answer-item')[1]!.trigger('click')
    vi.advanceTimersByTime(10_000)
    wrapper.unmount()
    wrapper = await mountExercise()
    expect(wrapper.text()).toContain('Đã khôi phục bài làm dở')
    expect(wrapper.get('[role="timer"]').text()).toContain('00:20')
    expect(wrapper.get('[role="timer"]').text()).toContain('Đã làm 1/1')
    wrapper.unmount()
  } finally { vi.useRealTimers() }
})

/** Two parts of a Minna lesson: two questions, then one. */
const minna = [
  { exerciseKeywordId: 10, exerciseTypeId: 1, exerciseTypeName: '練習 A · Luyện tập A', contentNihongo: 'Câu một', answerA: 'a1', answerB: 'b1', answerC: 'c1', answerD: 'd1' },
  { exerciseKeywordId: 11, exerciseTypeId: 1, exerciseTypeName: '練習 A · Luyện tập A', contentNihongo: 'Câu hai', answerA: 'a2', answerB: 'b2', answerC: '', answerD: '' },
  { exerciseKeywordId: 12, exerciseTypeId: 2, exerciseTypeName: '問題 · Bài tập', contentNihongo: 'Câu ba', answerA: 'a3', answerB: 'b3', answerC: 'c3', answerD: 'd3' },
]
const withParts = () => vi.mocked(gatewayUrl.get).mockImplementation(async url => ({ data:
  url === '/api/staff/exerciseTypes' ? [] : url?.includes('getAllExcercises') ? minna.map(e => ({ ...e })) : { lessonId: 1, name: 'Lesson', bookId: 1 } }))
type Page = Awaited<ReturnType<typeof mountExercise>>
const tabs = (page: Page) => page.findAll('.exercise-tab').map(tab => tab.text())
const pick = (page: Page, card: number, option: number) => page.findAll('.exercise-card')[card]!.findAll('.answer-item')[option]!.trigger('click')

it('shows one part at a time, with its own name and progress', async () => {
  withParts()
  const page = await mountExercise()
  try {
    expect(tabs(page)).toEqual(['練習 A2 câu', '問題1 câu'])
    expect(page.findAll('.exercise-card')).toHaveLength(2)
    await page.get('.practice-btn').trigger('click')
    await pick(page, 0, 0)
    expect(tabs(page)).toEqual(['練習 A1/2', '問題0/1'])
    await page.get('.next-part-btn').trigger('click')
    expect(page.findAll('.exercise-card')).toHaveLength(1)
    expect(page.get('.exercise-title').text()).toContain('Câu ba')
    expect(page.get('.next-part-btn').text()).toBe('Nộp bài')
  } finally { page.unmount() }
})

it('names the parts with questions left and opens the first of them', async () => {
  withParts()
  const page = await mountExercise()
  try {
    await page.get('.practice-btn').trigger('click')
    await pick(page, 0, 0)
    await page.get('.next-part-btn').trigger('click')
    await pick(page, 0, 0)
    await page.get('.submit-btn').trigger('click')
    expect(page.get('.exercise-tabs [role="alert"]').text()).toContain('Còn 1 câu chưa trả lời (練習 A: 1)')
    await page.get('.keep-working-btn').trigger('click')
    expect(page.findAll('.exercise-card')).toHaveLength(2)
    expect(gatewayUrl.post).not.toHaveBeenCalled()
  } finally { page.unmount() }
})

it('marks the right answer after submitting, scores each part and can show only the mistakes', async () => {
  withParts()
  vi.mocked(gatewayUrl.post).mockResolvedValue({ data: { totalQuestion: 3, correctCount: 1, wrongCount: 1, unansweredCount: 1, correctAnswers: { 10: 'A', 11: 'B', 12: 'D' } } })
  const page = await mountExercise()
  try {
    await page.get('.practice-btn').trigger('click')
    await pick(page, 0, 0)
    await pick(page, 1, 0)
    expect(page.find('.correct').exists()).toBe(false)
    await page.get('.submit-btn').trigger('click')
    await page.get('.confirm-submit-btn').trigger('click'); await flushPromises()
    expect(gatewayUrl.post).toHaveBeenCalledWith('/api/nihongo-user/userExerciseAttempt', expect.objectContaining({ answers: { 10: 'A', 11: 'A' } }))
    expect(page.findAll('.result-parts button').map(row => row.text())).toEqual(['練習 A1/2', '問題0/1'])
    await page.get('.answer-btn').trigger('click')
    expect(tabs(page)).toEqual(['練習 Ađúng 1/2', '問題đúng 0/1'])
    const second = page.findAll('.exercise-card')[1]!
    expect(second.get('.answer-item.wrong').text()).toContain('a2')
    expect(second.get('.answer-item.correct').text()).toContain('b2')
    await page.get('.wrong-only-btn').trigger('click')
    expect(page.findAll('.exercise-card').map(card => card.get('.question-number').text())).toEqual(['Câu 2'])
    await page.get('.next-part-btn').trigger('click')
    expect(page.get('.unanswered').text()).toBe('Chưa trả lời')
  } finally { page.unmount() }
})

it('keeps an unfinished attempt after the browser is closed, for this account only', async () => {
  withParts()
  let page = await mountExercise()
  await page.get('.practice-btn').trigger('click')
  await pick(page, 1, 1)
  await page.get('.next-part-btn').trigger('click')
  page.unmount()
  sessionStorage.clear()
  page = await mountExercise()
  expect(page.text()).toContain('Đã khôi phục bài làm dở (1/3 câu)')
  expect(page.get('.exercise-title').text()).toContain('Câu ba')
  page.unmount()
  const { userEmail } = useAuthState()
  userEmail.value = 'other@example.test'
  page = await mountExercise()
  expect(page.find('.practice-btn').exists()).toBe(true)
  page.unmount()
  userEmail.value = ''
})

it('keeps the answers of a timed attempt whose time ran out while the page was closed', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  try {
    let page = await mountExercise()
    await page.get('.start-btn').trigger('click')
    await pick(page, 0, 1)
    page.unmount()
    vi.advanceTimersByTime(86_400_000)
    page = await mountExercise()
    expect(page.text()).toContain('làm tiếp không tính giờ')
    expect(page.get('[role="timer"]').text()).toBe('Đã làm 1/1')
    vi.advanceTimersByTime(60_000)
    expect(gatewayUrl.post).not.toHaveBeenCalled()
    page.unmount()
  } finally { vi.useRealTimers() }
})

it('shows hiragana words in kanji and still sends the letter that was chosen', async () => {
  vi.mocked(gatewayUrl.get).mockImplementation(async url => ({ data: url === '/api/staff/exerciseTypes' ? [] : url?.includes('getAllExcercises')
    ? [{ ...minna[0], contentNihongo: 'わたしは きょう（　）。', answerA: 'いそぎます', answerB: 'わかります', answerC: '', answerD: '' }] : { lessonId: 1, name: 'Lesson', bookId: 1 } }))
  vi.mocked(gatewayUrl.post).mockResolvedValue({ data: { totalQuestion: 1, correctCount: 1, wrongCount: 0, unansweredCount: 0, correctAnswers: { 10: 'B' } } })
  const page = await mountExercise()
  try {
    expect(page.get('.exercise-title').text()).toBe('私は 今日（　）。')
    expect(page.findAll('.answer-item').map(item => item.text())).toEqual(['A. 急ぎます', 'B. 分かります'])
    await page.get('.practice-btn').trigger('click')
    await pick(page, 0, 1)
    await page.get('.submit-btn').trigger('click'); await flushPromises()
    expect(gatewayUrl.post).toHaveBeenCalledWith('/api/nihongo-user/userExerciseAttempt', expect.objectContaining({ answers: { 10: 'B' } }))
  } finally { page.unmount() }
})
