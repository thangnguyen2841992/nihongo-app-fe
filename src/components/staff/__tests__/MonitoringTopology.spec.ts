import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import MonitoringTopology from '../monitor/MonitoringTopology.vue'
import { listVps, type MonitorVps } from '@/monitor/monitorVpsService'
import { targetKind, topologyLayout } from '@/monitor/topology'
import { getAllEvents, getVpsEvents, type MonitorEvent } from '@/monitor/monitorEventService'
import { connectAllVpsEvents, connectVpsEvents } from '@/monitor/vpsEventRealtime'

vi.mock('@/monitor/monitorVpsService', () => ({ listVps: vi.fn() }))
vi.mock('@/monitor/vpsEventRealtime', () => ({
  connectAllVpsEvents: vi.fn(() => () => {}),
  connectVpsEvents: vi.fn(() => () => {}),
}))
vi.mock('@/monitor/monitorEventService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/monitor/monitorEventService')>()),
  getAllEvents: vi.fn(),
  getVpsEvents: vi.fn(),
}))
const target = (
  id: number,
  exporterType: MonitorVps['exporterType'],
  status = 'UP',
): MonitorVps => ({
  vpsId: id,
  hostname: `target-${id}`,
  ipAddress: `10.0.0.${id}`,
  agentPort: 80,
  exporterType,
  osType: 'Linux',
  osVersion: '',
  architecture: '',
  status,
  lastSeenAt: '2026-10-17T10:00:00',
})
const rows = [
  target(1, 'NODE_EXPORTER'),
  target(2, 'WINDOWS_EXPORTER'),
  target(3, 'MYSQL_JDBC', 'DOWN'),
  target(4, 'KAFKA_ADMIN'),
  target(5, 'PORT_CHECK', 'UNKNOWN'),
  target(6, 'WEB_CHECK'),
]
let wrapper: VueWrapper | undefined
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(listVps).mockResolvedValue(rows)
  vi.mocked(getAllEvents).mockResolvedValue({ events: [], nextCursor: null })
  vi.mocked(getVpsEvents).mockResolvedValue({ events: [], nextCursor: null })
  vi.mocked(connectAllVpsEvents).mockImplementation(() => () => {})
  vi.mocked(connectVpsEvents).mockImplementation(() => () => {})
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.restoreAllMocks()
  vi.useRealTimers()
})
async function open() {
  Element.prototype.scrollIntoView ??= () => {}
  wrapper = mount(MonitoringTopology, {
    global: { stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } },
  })
  await flushPromises()
}
it('renders all six target icons, statuses and correct detail links', async () => {
  await open()
  expect(wrapper!.findAll('.target-node')).toHaveLength(6)
  expect(wrapper!.findAll('.target-icon').map((icon) => icon.classes().join(' '))).toEqual(
    expect.arrayContaining([
      'bi target-icon bi-hdd-rack',
      'bi target-icon bi-windows',
      'bi target-icon bi-database',
      'bi target-icon bi-diagram-3',
      'bi target-icon bi-plug',
      'bi target-icon bi-globe2',
    ]),
  )
  await wrapper!.get('[data-target-id="3"]').trigger('click')
  const detail = wrapper!.get('.target-detail')
  expect(detail.text()).toContain('DOWN')
  expect(detail.findAll('a').map((link) => link.attributes('href'))).toEqual([
    '/staff/monitoring/vps/performance?vps=3',
    '/staff/monitoring/vps/events?vps=3',
  ])
  await detail.get('button').trigger('click')
  expect(wrapper!.find('.target-detail').exists()).toBe(false)
})
it('filters the map by target type without a new request', async () => {
  await open()
  expect(wrapper!.find('.map-layout select').exists()).toBe(false)
  await wrapper!.get('[data-type="MYSQL_JDBC"]').trigger('click')
  expect(wrapper!.findAll('.target-node')).toHaveLength(1)
  await wrapper!.get('.tree-all').trigger('click')
  expect(wrapper!.findAll('.target-node')).toHaveLength(6)
  expect(listVps).toHaveBeenCalledTimes(1)
})
it('searches targets by name inside the Type tree and points to the match', async () => {
  await open()
  const input = wrapper!.get('.type-tree input[type="search"]')
  await input.setValue('10.0.0.6')
  await flushPromises()
  expect(wrapper!.get('.tree-search-result').text()).toBe('Không tìm thấy target')
  expect(wrapper!.findAll('.tree-targets button')).toHaveLength(0)
  await input.setValue('TARGET-3')
  await flushPromises()
  expect(wrapper!.findAll('.tree-type').map((type) => type.attributes('data-type'))).toEqual([
    'MYSQL_JDBC',
  ])
  expect(wrapper!.get('#type-children-MYSQL_JDBC').isVisible()).toBe(true)
  const found = wrapper!.get('.tree-targets button.found')
  expect(found.attributes('data-tree-target')).toBe('3')
  expect(found.attributes('aria-current')).toBe('true')
  expect(wrapper!.findAll('.target-node')).toHaveLength(6)
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
  expect(wrapper!.findAll('.target-node')).toHaveLength(1)
  expect(wrapper!.get('.target-detail h2').text()).toBe('target-3')
  await input.setValue('target')
  await flushPromises()
  expect(wrapper!.findAll('.tree-targets button')).toHaveLength(6)
  expect(wrapper!.get('.tree-targets button.found').attributes('data-tree-target')).toBe('3')
  await input.trigger('keydown', { key: 'ArrowDown' })
  await flushPromises()
  expect(wrapper!.get('.tree-targets button.found').attributes('data-tree-target')).not.toBe('3')
  expect(listVps).toHaveBeenCalledTimes(1)
})
it('expands Type branches and locates a target from the tree menu', async () => {
  await open()
  const branch = wrapper!.get('[aria-label="Mở rộng MySQL"]')
  await branch.trigger('click')
  expect(wrapper!.get('[aria-label="Thu gọn MySQL"]').attributes('aria-expanded')).toBe('true')
  await wrapper!.get('#type-children-MYSQL_JDBC button').trigger('click')
  await flushPromises()
  expect(wrapper!.findAll('.target-node')).toHaveLength(1)
  expect(wrapper!.get('.target-detail h2').text()).toBe('target-3')
  await wrapper!.get('[aria-label="Thu gọn MySQL"]').trigger('click')
  expect(wrapper!.get('[aria-label="Mở rộng MySQL"]').attributes('aria-expanded')).toBe('false')
  expect(listVps).toHaveBeenCalledTimes(1)
})
it('updates statuses without clearing a selected target or its map position', async () => {
  await open()
  await wrapper!.get('[data-target-id="1"]').trigger('click')
  vi.mocked(listVps).mockResolvedValueOnce(rows.map((row) => ({ ...row, status: 'DOWN' })))
  await wrapper!.get('.refresh-button').trigger('click')
  await flushPromises()
  expect(wrapper!.get('.target-detail').text()).toContain('DOWN')
  expect(wrapper!.get('[data-target-id="1"]').classes()).toContain('selected')
  vi.mocked(listVps).mockRejectedValueOnce(new Error('offline'))
  await wrapper!.get('.refresh-button').trigger('click')
  await flushPromises()
  expect(wrapper!.get('[role="alert"]').text()).toContain('giữ dữ liệu lần cập nhật trước')
  expect(wrapper!.findAll('.target-node')).toHaveLength(6)
})
it('pauses refresh while hidden, coalesces requests and cancels on unmount', async () => {
  vi.useFakeTimers()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  await open()
  await vi.advanceTimersByTimeAsync(30000)
  expect(listVps).toHaveBeenCalledTimes(2)
  hidden.mockReturnValue(true)
  await vi.advanceTimersByTimeAsync(60000)
  expect(listVps).toHaveBeenCalledTimes(2)
  hidden.mockReturnValue(false)
  vi.mocked(listVps).mockImplementationOnce(() => new Promise(() => {}))
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('focus'))
  expect(listVps).toHaveBeenCalledTimes(3)
  const signal = vi.mocked(listVps).mock.calls[2]![0]!
  wrapper!.unmount()
  wrapper = undefined
  expect(signal.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(60000)
  window.dispatchEvent(new Event('focus'))
  expect(listVps).toHaveBeenCalledTimes(3)
})
it('shows empty targets and supports retry after the initial load fails', async () => {
  vi.mocked(listVps).mockRejectedValueOnce(new Error('offline'))
  await open()
  expect(wrapper!.get('[role="alert"]').text()).toContain('Chưa tải được')
  vi.mocked(listVps).mockResolvedValueOnce([])
  await wrapper!.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(wrapper!.text()).toContain('Chưa có target để hiển thị')
})
it('opens the map menu and closes it on Escape, outside click and arranging', async () => {
  await open()
  const map = wrapper!.get('.map-viewport')
  await map.trigger('contextmenu', { clientX: 200, clientY: 100 })
  expect(wrapper!.get('[role="menuitem"]').text()).toContain('Sắp xếp tự động')
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await flushPromises()
  expect(wrapper!.find('[role="menu"]').exists()).toBe(false)
  await map.trigger('contextmenu', { clientX: 200, clientY: 100 })
  document.dispatchEvent(new Event('pointerdown'))
  await flushPromises()
  expect(wrapper!.find('[role="menu"]').exists()).toBe(false)
  await map.trigger('keydown', { key: 'F10', shiftKey: true })
  await flushPromises()
  await wrapper!.get('[role="menuitem"]').trigger('click')
  expect(wrapper!.find('[role="menu"]').exists()).toBe(false)
  expect(wrapper!.findAll('.target-node')).toHaveLength(6)
  expect(listVps).toHaveBeenCalledTimes(1)
})
it('lays out stable non-overlapping nodes, retains dragged positions and handles legacy types', () => {
  const positions = new Map([[1, { x: 300, y: 900 }]])
  const graph = topologyLayout([...rows, target(7, 'NODE_EXPORTER')], positions)
  expect(graph.nodes.find((node) => node.target.vpsId === 1)).toMatchObject({ x: 300, y: 900 })
  expect(graph.height).toBeGreaterThan(900)
  const unrestricted = topologyLayout(rows, new Map([[1, { x: -800, y: -400 }]]))
  expect(unrestricted.nodes.find((node) => node.target.vpsId === 1)).toMatchObject({
    x: -800,
    y: -400,
  })
  expect(unrestricted.minX).toBeLessThan(-800)
  expect(unrestricted.minY).toBeLessThan(-400)
  expect(
    graph.nodes
      .filter((node) => node.group.key === 'NODE_EXPORTER')
      .map((node) => node.target.vpsId),
  ).toEqual([1, 7])
  expect(targetKind({ ...rows[0]!, exporterType: undefined, osType: 'Windows Server' }).key).toBe(
    'WINDOWS_EXPORTER',
  )
  expect(
    targetKind({ ...rows[0]!, exporterType: 'FUTURE_TYPE' as MonitorVps['exporterType'] }).key,
  ).toBe('OTHER')
})
it('colors target icons by the highest open event severity', async () => {
  vi.mocked(listVps).mockResolvedValue([
    { ...rows[0]!, activeSeverity: 'CRITICAL', activeEvents: 2 },
    { ...rows[1]!, activeSeverity: 'MINOR', activeEvents: 1 },
    ...rows.slice(2),
  ])
  await open()
  const critical = wrapper!.get('[data-target-id="1"]')
  expect(critical.classes()).toEqual(expect.arrayContaining(['has-event', 'severity-critical']))
  expect(critical.attributes('aria-label')).toContain('Event Critical (2 đang mở)')
  expect(wrapper!.get('[data-target-id="2"]').classes()).toContain('severity-minor')
  expect(wrapper!.get('[data-target-id="3"]').classes()).not.toContain('has-event')
  await critical.trigger('click')
  expect(wrapper!.get('.target-detail .severity-badge').text()).toBe('Event Critical (2 đang mở)')
})
const event = (id: number, vpsId: number): MonitorEvent => ({
  eventId: id,
  vpsId,
  ruleId: 1,
  ruleName: `rule-${id}`,
  objectKey: 'vps',
  objectName: 'Toàn VPS',
  metricCode: 'CPU',
  metricName: 'CPU',
  unit: '%',
  kind: 'ALERT',
  severity: 'WARNING',
  operator: 'GT',
  threshold: 80,
  value: 91,
  timestamp: 1793583329,
  openedEventId: null,
})
it('shows events of all targets below the map and narrows to the clicked target', async () => {
  vi.mocked(getAllEvents).mockResolvedValue({
    events: [event(11, 1), event(12, 3)],
    nextCursor: null,
  })
  vi.mocked(getVpsEvents).mockResolvedValue({ events: [event(12, 3)], nextCursor: null })
  await open()
  const panel = () => wrapper!.get('.topology-events')
  expect(panel().get('h2').text()).toBe('Event của tất cả target')
  expect(panel().findAll('tbody tr')).toHaveLength(2)
  expect(panel().findAll('tbody .event-target').map((cell) => cell.text())).toEqual([
    'target-1',
    'target-3',
  ])
  await wrapper!.get('[data-target-id="3"]').trigger('click')
  await flushPromises()
  expect(getVpsEvents).toHaveBeenLastCalledWith(3, expect.any(Object), expect.any(AbortSignal))
  expect(panel().get('h2').text()).toBe('Event của target-3')
  expect(panel().findAll('tbody tr')).toHaveLength(1)
  expect(panel().find('.event-target').exists()).toBe(false)
  await panel().get('.show-all').trigger('click')
  await flushPromises()
  expect(panel().get('h2').text()).toBe('Event của tất cả target')
  expect(wrapper!.find('.target-detail').exists()).toBe(false)
  expect(getAllEvents).toHaveBeenCalledTimes(2)
})
it('streams events in realtime for all targets, then only for the selected target', async () => {
  type Push = (rows?: MonitorEvent[]) => void
  type Status = (status: 'connecting' | 'live' | 'offline') => void
  let pushAll: Push = () => {}
  let pushOne: Push = () => {}
  const stopAll = vi.fn()
  vi.mocked(connectAllVpsEvents).mockImplementation((onEvents, onStatus) => {
    pushAll = onEvents
    ;(onStatus as Status)('live')
    return stopAll
  })
  vi.mocked(connectVpsEvents).mockImplementation((_id, onEvents) => {
    pushOne = onEvents
    return () => {}
  })
  vi.mocked(getAllEvents).mockResolvedValue({ events: [event(11, 1)], nextCursor: null })
  await open()
  const panel = () => wrapper!.get('.topology-events')
  expect(panel().get('.live-status').text()).toBe('Realtime')
  pushAll([event(20, 3)])
  await flushPromises()
  const rowsNow = panel().findAll('tbody tr')
  expect(rowsNow).toHaveLength(2)
  expect(rowsNow[0]!.text()).toContain('rule-20')
  expect(rowsNow[0]!.classes()).toContain('live-new')
  await wrapper!.get('[data-target-id="3"]').trigger('click')
  await flushPromises()
  expect(stopAll).toHaveBeenCalled()
  expect(connectVpsEvents).toHaveBeenLastCalledWith(3, expect.any(Function), expect.any(Function))
  pushOne([event(21, 3)])
  pushAll([event(22, 1)])
  await flushPromises()
  expect(panel().findAll('tbody tr').map((row) => row.text().includes('rule-21'))).toContain(true)
  expect(panel().text()).not.toContain('rule-22')
})
