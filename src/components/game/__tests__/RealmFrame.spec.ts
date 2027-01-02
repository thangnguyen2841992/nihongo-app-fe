import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { frameRealm } from '@/api/game'
import type { RealmView } from '@/api/cultivation'
import FriendsView from '@/users/FriendsView.vue'
import RealmFrame from '../RealmFrame.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: vi.fn() } }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
afterEach(() => vi.resetAllMocks())

const realm: RealmView = { index: 2, name: 'Kết Đan', fullName: 'Kết Đan trung kỳ', shortName: 'Kết Đan trung', perfected: false, stage: 2, percent: 40, levelXp: 5, nextLevelXp: 35 }

it('gives way to a frame bought in the shop', () => {
  expect(frameRealm({ frame: null, realm })).toBe(realm)
  expect(frameRealm({ frame: 'FRAME_GOLD', realm })).toBeNull()
  expect(frameRealm({ frame: null })).toBeNull() // the server is older than realms
  expect(frameRealm(null)).toBeNull()
})

it('draws another frame for each realm', () => {
  const drawings = [0, 1, 2, 3, 4].map(index => mount(RealmFrame, { props: { realm: index, size: 90 } }))
  expect(new Set(drawings.map(w => w.findAll('path, circle').length + w.get('.ornaments').html().replace(/#[\w-]+/g, ''))).size).toBe(5)
  expect(drawings.map(w => w.attributes('data-realm'))).toEqual(['0', '1', '2', '3', '4'])
  expect(drawings[0]!.attributes('aria-hidden')).toBe('true')
})

it('lights one gem for each stage, only where there is room', () => {
  const gems = (props: object) => mount(RealmFrame, { props: { realm: 2, size: 90, ...props } }).findAll('.stage-gem').map(gem => gem.classes('lit'))
  expect(gems({ stage: 2 })).toEqual([true, true, false])
  expect(gems({ stage: 3 })).toEqual([true, true, true])
  expect(gems({ stage: 9, realm: 0 })).toEqual([]) // its 13 layers are not stages
  expect(gems({ stage: 2, size: 40 })).toEqual([])
})

it('frames friends by realm, except those wearing a bought frame', async () => {
  const friend = { id: 1, name: 'Mai', title: null, frame: null, level: 3, weekXp: 10, lastActive: null, activeToday: false, realm }
  mocks.get.mockImplementation((url: string) => Promise.resolve({ data: url.includes('friends')
    ? { myCode: 'ABC234', friends: [friend, { ...friend, id: 2, name: 'Lan', frame: 'FRAME_GOLD' }, { ...friend, id: 3, name: 'Hà', realm: null }], incoming: [], outgoing: [], invites: [] } : [] }))
  const wrapper = mount(FriendsView, { global: { stubs: { RouterLink: true, RealmEmblem: true } } })
  await flushPromises()
  const avatars = wrapper.findAll('.friend-list .avatar')
  expect(avatars.map(avatar => avatar.findComponent(RealmFrame).exists())).toEqual([true, false, false])
  expect(avatars[1]!.classes()).toContain('frame-gold')
  expect(avatars[0]!.text()).toBe('M')
})
