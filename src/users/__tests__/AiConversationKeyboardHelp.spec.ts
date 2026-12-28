import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import AiConversationView from '../AiConversationView.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), route: { params: { courseId: '1' }, query: { session: 's1' } } }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { get: mocks.get, post: mocks.post } }))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ replace: vi.fn() }) }))

const options = { level: 'N5', scenarios: [], units: [], dailyLimit: 30, usedToday: 0, maxTurns: 12, recent: [] }
const session = {
  id: 's1', scenario: 'SELF_INTRO', title: 'Tự giới thiệu', icon: 'bi-person', aiRole: 'Bạn mới', learnerRole: 'Bạn', mission: '',
  unit: null, unitName: null, level: 'N5', status: 'ACTIVE', goalReached: false, learnerTurns: 0, maxTurns: 12, hintsLeft: 3,
  dailyLimit: 30, usedToday: 0, turns: [{ seq: 1, role: 'AI', text: 'はじめまして。', translation: null, feedback: null }], summary: null,
}

beforeEach(() => vi.resetAllMocks())
enableAutoUnmount(afterEach)

async function open(over: object = {}) {
  mocks.get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/options') ? options : { ...session, ...over } }))
  const wrapper = mount(AiConversationView, { global: { stubs: { RouterLink: true, JapaneseText: true, JapaneseReadingToggle: true } } })
  await flushPromises()
  return wrapper
}

describe('Hướng dẫn bộ gõ trong Hội thoại AI', () => {
  it('sits closed under the answer box and tells how to switch between English and Japanese', async () => {
    const wrapper = await open()
    const help = wrapper.get('.composer details.keyboard-help')
    expect(help.attributes('open')).toBeUndefined()
    expect(help.get('summary').text()).toContain('gõ tiếng Nhật trên Windows')
    const keys = help.findAll('.key-combo').map((combo) => combo.findAll('kbd').map((key) => key.text()).join('+'))
    expect(keys).toEqual(expect.arrayContaining(['Win+Space', 'Alt+`']))
  })

  it('does not send the answer when Enter only confirms the kanji', async () => {
    const wrapper = await open()
    const box = wrapper.get('textarea')
    await box.setValue('学生です')
    await box.trigger('keydown', { key: 'Enter', isComposing: true })
    expect(mocks.post).not.toHaveBeenCalled()
  })

  it('is gone once nothing more can be typed', async () => {
    expect((await open({ status: 'FINISHED' })).find('.keyboard-help').exists()).toBe(false)
    expect((await open({ learnerTurns: 12 })).find('.keyboard-help').exists()).toBe(false)
  })
})
