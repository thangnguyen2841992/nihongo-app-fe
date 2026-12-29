import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import HeaderClock from './HeaderClock.vue'
import { clockIn, difference, findPlaces, PLACES } from '@/services/worldTime'

const VN = 'Asia/Ho_Chi_Minh'
const at = Date.parse('2026-12-29T16:30:05Z') // 23:30:05 in Hà Nội
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

it('tells the time, the day and the difference in other zones', () => {
  expect(clockIn(at, VN)).toEqual({ time: '23:30', seconds: '05', weekday: 'Thứ Ba', shortWeekday: 'T3', day: '29/12', date: '29/12/2026' })
  expect(clockIn(at, 'Asia/Tokyo')).toMatchObject({ time: '01:30', weekday: 'Thứ Tư', date: '30/12/2026' })
  expect(clockIn(Date.parse('2026-12-31T17:00:00Z'), VN)).toMatchObject({ time: '00:00', date: '01/01/2027' })
  expect(difference(at, 'Asia/Tokyo', VN)).toBe('Ngày mai · nhanh hơn 2 giờ')
  expect(difference(at, 'Asia/Kolkata', VN)).toBe('Hôm nay · chậm hơn 1 giờ 30 phút')
  expect(difference(at, 'Asia/Bangkok', VN)).toBe('Hôm nay · cùng giờ')
  expect(difference(Date.parse('2026-12-29T01:00:00Z'), 'America/New_York', VN)).toBe('Hôm qua · chậm hơn 12 giờ')
  // Summer time
  expect(difference(Date.parse('2026-07-01T12:00:00Z'), 'America/New_York', VN)).toBe('Hôm nay · chậm hơn 11 giờ')
})

it('finds places with or without accents, and knows all their zones', () => {
  expect(findPlaces('nhat').map(place => place.city)).toEqual(['Tokyo'])
  expect(findPlaces(' ĐỨC ').map(place => place.city)).toEqual(['Berlin'])
  expect(findPlaces('new york')).toHaveLength(1)
  for (const place of PLACES) expect(clockIn(at, place.zone).time).toMatch(/^\d\d:\d\d$/)
})

it('keeps running, and opens and closes the list of countries', async () => {
  const zone = new Intl.DateTimeFormat().resolvedOptions()
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...zone, timeZone: VN })
  const wrapper = mount(HeaderClock, { attachTo: document.body })
  const trigger = wrapper.get('.clock-trigger')
  expect(trigger.text()).toBe('23:30T3, 29/12/2026')
  await vi.advanceTimersByTimeAsync(55_000)
  expect(trigger.text()).toContain('23:31')

  await trigger.trigger('click')
  expect(wrapper.findAll('li')).toHaveLength(PLACES.length)
  expect(wrapper.get('li').text()).toContain('Nhật Bản')
  expect(wrapper.get('li').text()).toContain('01:31')
  await wrapper.get('input').setValue('khong co')
  expect(wrapper.text()).toContain('Không có nước này')
  await wrapper.get('input').trigger('keydown', { key: 'Escape' })
  expect(wrapper.find('.clock-panel').exists()).toBe(false)
  expect(document.activeElement).toBe(trigger.element)

  await trigger.trigger('click')
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
  await vi.advanceTimersByTimeAsync(0)
  expect(wrapper.find('.clock-panel').exists()).toBe(false)
  wrapper.unmount()
  expect(vi.getTimerCount()).toBe(0)
})
