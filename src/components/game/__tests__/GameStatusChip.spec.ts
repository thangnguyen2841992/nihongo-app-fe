import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import GameStatusChip from '../GameStatusChip.vue'
import { gameToday } from '@/api/game'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), route: { fullPath: '/' } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('@/services/authenticatedRealtime', () => ({ connectAuthenticatedRealtime: () => () => {} }))

const today = { day: '2026-12-26', totalXp: 400, level: 5, levelXp: 0, nextLevelXp: 225, xpToday: 0, streak: 1, longestStreak: 1, activeToday: true,
  freezes: 0, maxFreezes: 2, freezesUsed: 0, freezeEarned: false, quests: [], allQuestsDone: false, newBadges: [], coins: 0, frame: null, title: null, event: null }
const realm = { index: 1, name: 'Trúc Cơ', fullName: 'Trúc Cơ sơ kỳ', shortName: 'Trúc Cơ sơ', perfected: false, stage: 1, percent: 14, levelXp: 14, nextLevelXp: 35 }
async function open(extra: object) {
  mocks.post.mockResolvedValue({ data: { ...today, ...extra } })
  const wrapper = mount(GameStatusChip, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' }, Teleport: true } } })
  await flushPromises()
  return wrapper
}
beforeEach(() => { gameToday.value = null; localStorage.clear() })
afterEach(() => vi.clearAllMocks())

it('names the realm for sight and for screen readers', async () => {
  const wrapper = await open({ realm, tribulationReady: false })
  expect(wrapper.get('.level-text').text()).toBe('Trúc Cơ sơ')
  expect(wrapper.get('.game-chip').attributes('aria-label')).toContain('Trúc Cơ sơ kỳ')
  expect(document.documentElement.dataset.realm).toBe('1') // the pages take the realm's colours
  expect(wrapper.find('.tribulation-dot').exists()).toBe(false)
  expect(wrapper.get('.level-bar span').attributes('style')).toContain('40%') // the realm's progress, not the XP level's
})

it('marks when a tribulation can be tried', async () => {
  const wrapper = await open({ realm, tribulationReady: true })
  expect(wrapper.get('.tribulation-dot').attributes('title')).toBe('Có thể độ thiên kiếp')
  expect(wrapper.get('.game-chip').attributes('aria-label')).toContain('có thể độ thiên kiếp')
})

it('still works with a server that does not know realms', async () => {
  const wrapper = await open({})
  expect(wrapper.get('.level-text').text()).toBe('Lv 5')
  expect(document.documentElement.dataset.realm).toBeUndefined()
  expect(wrapper.find('.tribulation-dot').exists()).toBe(false)
})

it("keeps the realm's colours while the page reloads", async () => {
  localStorage.setItem('realm-theme', '2')
  mocks.post.mockReturnValue(new Promise(() => {}))
  const wrapper = mount(GameStatusChip, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' }, Teleport: true } } })
  expect(document.documentElement.dataset.realm).toBe('2')
  wrapper.unmount()
  expect(document.documentElement.dataset.realm).toBeUndefined()
})
