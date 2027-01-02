import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import CourseView from '../CourseView.vue'
import HomeUser from '../Home-User.vue'
import MyCoursesView from '../MyCoursesView.vue'

/** Opening an N3 or N4 course shows its map, never the lesson list of the book read last. */
const mocks = vi.hoisted(() => ({ get: vi.fn(), publicGet: vi.fn(), push: vi.fn() }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: vi.fn(), put: vi.fn() }, publicClient: { get: mocks.publicGet } }))
vi.mock('@/api/learningPosition', () => ({ saveLearningPosition: async () => {} }))
vi.mock('@/services/authState', () => ({ useAuthState: () => ({ isAuthenticated: ref(true), userEmail: ref('a@example.test'), userRole: ref('USER') }) }))
vi.mock('vue-router', async (original) => ({ ...(await original<object>()), useRoute: () => ({ params: {}, query: {} }), useRouter: () => ({ push: mocks.push }) }))

const book = { name: 'CourseBookDetail', params: { bookId: 12 }, query: { courseId: '9', lessonId: '24' } }
const map = { name: 'course-star-sea', params: { courseId: '9' } }
beforeEach(() => { vi.resetAllMocks() })
enableAutoUnmount(afterEach)

const pages = [['the home page', HomeUser], ['my courses', MyCoursesView], ['the catalog', CourseView]] as const
const courses = [['Khóa học N3', map], ['Khóa học N4', map], ['Khóa học N5', book]] as const
it.each(pages.flatMap(([page, view]) => courses.map(([name, to]) => [name, page, view, to] as const)))('opens %s from %s', async (courseName, _, view, to) => {
  const mine = [{ courseId: 9, courseName, packageName: 'VIP', progress: 10, startedAt: '2026-12-01', lastBookId: 12, lastLessonId: 24, lastStudiedAt: '2027-01-01', enrolledAt: '2026-12-01', expiredAt: '2999-01-01' }]
  mocks.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/my-courses-dto')) return { data: mine }
    throw new Error('down')
  })
  mocks.publicGet.mockResolvedValue({ data: [{ courseId: 9, courseName, courseDescription: '', active: 'ACTIVE', packages: [] }] })
  const wrapper = mount(view, { global: { stubs: { RouterLink: true, StudyDashboard: true } } })
  await flushPromises()
  await wrapper.findAll('button').find((button) => button.text().includes('Học tiếp'))!.trigger('click')
  await flushPromises()
  expect(mocks.push.mock.calls).toEqual([[to]])
})
