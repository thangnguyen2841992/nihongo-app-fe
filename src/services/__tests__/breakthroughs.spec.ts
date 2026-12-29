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

import { breakthroughVisible, broadcastVisible } from '@/services/notificationState'
import BreakthroughTicker from '@/components/game/BreakthroughTicker.vue'

const news = (id: string, name: string, title = 'Trúc Cơ') => ({ id, name, realm: 1, stage: 1, title, at: '2026-12-28T03:00:00Z' })
let wrapper: ReturnType<typeof mount> | undefined
const open = async () => { wrapper = mount(BreakthroughTicker); await flushPromises(); return wrapper }
const line = () => wrapper!.find('.breakthrough-line')
const text = () => line().exists() ? line().text() : ''
/** The text has left the screen. */
const end = async () => { await line().trigger('animationend'); await flushPromises() }
beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); route.name = 'home'; mocks.get.mockResolvedValue({ data: [] }) })
afterEach(() => { wrapper?.unmount(); wrapper = undefined; broadcastVisible.value = false })

it('tells what was missed, oldest first, then what happens now, each once', async () => {
  mocks.get.mockResolvedValue({ data: [news('2', 'Minh P.', 'Kết Đan'), news('1', 'Lan T.')] })
  await open()
  expect(text()).toBe('🎉 Chúc mừng Lan T. đã đột phá cảnh giới Trúc Cơ!')
  mocks.receive!({ body: JSON.stringify(news('3', 'Hoa N.')) })
  mocks.receive!({ body: JSON.stringify(news('1', 'Lan T.')) })
  await end()
  expect(text()).toBe('🎉 Chúc mừng Minh P. đã đột phá cảnh giới Kết Đan!')
  await end()
  expect(text()).toContain('Hoa N.')
  mocks.connect!() // the socket came back
  await end()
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
  await flushPromises()
  expect(text()).toBe('')
  route.name = 'cultivation'
  await flushPromises()
  expect(text()).toContain('Lan T.')
})

it('runs after a system broadcast and keeps the lane for itself, also on a server without the news', async () => {
  mocks.get.mockRejectedValue(new Error('404'))
  broadcastVisible.value = true
  await open()
  mocks.receive!({ body: 'not json' })
  mocks.receive!({ body: JSON.stringify(news('1', 'Lan T.')) })
  await flushPromises()
  expect(text()).toBe('')
  expect(breakthroughVisible.value).toBe(false)

  broadcastVisible.value = false
  await flushPromises()
  expect(text()).toContain('Lan T.')
  expect(line().classes()).toContain('running')
  expect(breakthroughVisible.value).toBe(true)
  await end()
  expect(text()).toBe('')
  expect(breakthroughVisible.value).toBe(false)
})
