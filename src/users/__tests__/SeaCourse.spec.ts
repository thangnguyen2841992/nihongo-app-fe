import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils'
import { isSeaCourse } from '@/services/seaCourse'
import CourseBookDetailView from '../CourseBookDetailView.vue'
import CourseBooksView from '../CourseBooksView.vue'
import CourseLessonExerciseView from '../CourseLessonExerciseView.vue'

/** Every way into N3 ends at the map; other courses keep their books. */
const mocks = vi.hoisted(() => ({ get: vi.fn(), courses: vi.fn(), replace: vi.fn(), route: { params: {} as Record<string, string>, query: {} as Record<string, string> } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: vi.fn(), put: vi.fn() } }))
vi.mock('@/api/study', async (original) => ({ ...(await original<object>()), getMyCourses: mocks.courses, getCards: async () => [] }))
vi.mock('@/api/learningPosition', () => ({ saveLearningPosition: async () => {} }))
vi.mock('vue-router', async (original) => ({ ...(await original<object>()), useRoute: () => mocks.route, useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }) }))

const map = { name: 'course-star-sea', params: { courseId: '7' } }
const refused = (status: number) => Object.assign(new Error('refused'), { response: { status } })
const toMap = () => mocks.replace.mock.calls.filter(([to]) => to.name === 'course-star-sea').map(([to]) => to)
beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.courses.mockResolvedValue([{ courseId: 7, courseName: 'Khóa học N3' }, { courseId: 4, courseName: 'Khóa học N4' }])
  mocks.get.mockResolvedValue({ data: [] })
})
enableAutoUnmount(afterEach)

it('knows N3 by its name', () => {
  expect(['Khóa học N3', 'Ｎ３ cấp tốc', 'n 3'].map(isSeaCourse)).toEqual([true, true, true])
  expect(['Khóa học N4', 'N30', 'Khóa 3'].map(isSeaCourse)).toEqual([false, false, false])
})

it('opens the map instead of the books of N3, even when the server keeps them closed', async () => {
  mocks.route = { params: { courseId: '7' }, query: {} }
  mocks.get.mockRejectedValue(refused(403))
  const wrapper = shallowMount(CourseBooksView)
  await flushPromises()
  expect(mocks.replace.mock.calls).toEqual([[map]])
  expect(wrapper.find('.study-error').exists()).toBe(false)
})

it.each([['another course', undefined], ['a course list that cannot be read', new Error('down')]])('lists the books of %s', async (_, failure) => {
  mocks.route = { params: { courseId: '4' }, query: {} }
  if (failure) mocks.courses.mockRejectedValue(failure)
  mocks.get.mockResolvedValue({ data: [{ bookId: 8, bookName: 'Minna', description: null, imageUrls: [], typeName: 'Sách', levelName: 'N4' }] })
  const wrapper = shallowMount(CourseBooksView)
  await flushPromises()
  expect(mocks.replace).not.toHaveBeenCalled()
  expect(wrapper.get('.book-info h2').text()).toBe('Minna')
})

it.each([
  ['a hidden or closed N3 book', 7, 403, [map]],
  ['a book of another course', 4, 403, []],
  ['a server error', 7, 500, []],
] as const)('leaves for the map only from %s', async (_, course, status, expected) => {
  mocks.route = { params: { bookId: '5' }, query: { courseId: String(course), lessonId: '50' } }
  mocks.get.mockRejectedValue(refused(status))
  shallowMount(CourseBookDetailView)
  await flushPromises()
  expect(toMap()).toEqual(expected)
})

it.each([
  ['a lesson on a closed island', 7, 403, [map]],
  ['a closed lesson of another course', 4, 403, []],
  ['a lesson that fails to load', 7, 500, []],
] as const)('leaves for the map only from %s', async (_, course, status, expected) => {
  mocks.route = { params: { bookId: '6' }, query: { courseId: String(course), lessonId: '50' } }
  mocks.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/books/6')) return { data: { bookId: 6, bookName: 'TRY! N3' } }
    if (url.endsWith('/getLessonsByBook')) return { data: [] }
    throw refused(status)
  })
  shallowMount(CourseBookDetailView)
  await flushPromises()
  expect(toMap()).toEqual(expected)
})

it('leaves the exercises of a closed N3 lesson for the map', async () => {
  mocks.route = { params: { lessonId: '50' }, query: { courseId: '7' } }
  // The kinds of exercises are the same for everyone.
  mocks.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/exerciseTypes')) return { data: [] }
    throw refused(403)
  })
  shallowMount(CourseLessonExerciseView)
  await flushPromises()
  expect(toMap()).toEqual([map])
})
