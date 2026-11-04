import { expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import JapaneseText from '../JapaneseText.vue'

const directive = vi.hoisted(() => ({ mounted: vi.fn() }))
vi.mock('@/services/japaneseReadings', () => ({ vJapaneseReadings: directive }))

it('hands escaped text to the readings directive', () => {
  const wrapper = mount(JapaneseText, { props: { text: '<b>漢字</b> & 読み' } })
  expect(wrapper.element.innerHTML).toBe('&lt;b&gt;漢字&lt;/b&gt; &amp; 読み')
  expect(wrapper.attributes('lang')).toBe('ja')
  expect(directive.mounted).toHaveBeenCalledTimes(1)
})

it('renders bare text without readings when they would give the answer away', () => {
  directive.mounted.mockClear()
  const wrapper = mount(JapaneseText, { props: { text: '運動会', readings: false } })
  expect(wrapper.text()).toBe('運動会')
  expect(directive.mounted).not.toHaveBeenCalled()
})
