import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive, ref } from 'vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), stop: vi.fn(), receive: undefined as undefined | ((message: { body: string }) => void), connect: undefined as undefined | (() => void), route: { name: 'home' } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get } }))
vi.mock('@/services/authState', () => ({ useAuthState: () => ({ userEmail: ref('a@example.test') }) }))
vi.mock('@/services/authenticatedRealtime', () => ({ connectAuthenticatedRealtime: (_path: string, onConnect: (subscribe: unknown) => void) => {
  mocks.connect = () => onConnect((destination: string, receive: typeof mocks.receive) => { if (destination === '/topic/breakthrough') mocks.receive = receive })
  mocks.connect()
  return mocks.stop
} }))
const route = reactive(mocks.route)
vi.mock('vue-router', () => ({ useRoute: () => route }))

import BreakthroughBanner from '@/components/game/BreakthroughBanner.vue'

const news = (id: string, name: string, title = 'Trúc Cơ') => ({ id, name, realm: 1, stage: 1, title, at: '2026-12-28T03:00:00Z' })
let wrapper: ReturnType<typeof mount> | undefined
const open = async () => { wrapper = mount(BreakthroughBanner, { global: { stubs: { transition: true } } }); await flushPromises(); return wrapper }
const text = () => wrapper!.find('.news span').exists() ? wrapper!.get('.news span').text() : ''
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); vi.clearAllMocks(); route.name = 'home'; mocks.get.mockResolvedValue({ data: [] }) })
afterEach(() => { wrapper?.unmount(); wrapper = undefined; vi.useRealTimers() })

it('tells what was missed, oldest first, then what happens now, each once', async () => {
  mocks.get.mockResolvedValue({ data: [news('2', 'Minh P.', 'Kết Đan'), news('1', 'Lan T.')] })
  await open()
  expect(text()).toBe('Chúc mừng Lan T. đột phá Trúc Cơ!')
  mocks.receive!({ body: JSON.stringify(news('3', 'Hoa N.')) })
  mocks.receive!({ body: JSON.stringify(news('1', 'Lan T.')) })
  await vi.advanceTimersByTimeAsync(8000)
  expect(text()).toBe('Chúc mừng Minh P. đột phá Kết Đan!')
  await wrapper!.get('button').trigger('click')
  expect(text()).toContain('Hoa N.')
  mocks.connect!() // the socket came back
  await vi.advanceTimersByTimeAsync(8000)
  expect(text()).toBe('')

  wrapper!.unmount()
  expect(mocks.stop).toHaveBeenCalledOnce()
  await open()
  expect(text()).toBe('')
})

it('waits until a cultivation test is over', async () => {
  route.name = 'trial'
  await open()
  mocks.receive!({ body: JSON.stringify(news('1', 'Lan T.')) })
  await vi.advanceTimersByTimeAsync(20_000)
  expect(text()).toBe('')
  route.name = 'cultivation'
  await flushPromises()
  expect(text()).toContain('Lan T.')
})

it('stays while the learner points at it, and survives a server without it', async () => {
  mocks.get.mockRejectedValue(new Error('404'))
  await open()
  mocks.receive!({ body: 'not json' })
  mocks.receive!({ body: JSON.stringify(news('1', 'Lan T.')) })
  await flushPromises()
  await wrapper!.get('.news').trigger('mouseenter')
  await vi.advanceTimersByTimeAsync(20_000)
  expect(text()).toContain('Lan T.')
  await wrapper!.get('.news').trigger('mouseleave')
  await vi.advanceTimersByTimeAsync(8000)
  expect(text()).toBe('')
})
