import { beforeEach, describe, expect, it, vi } from 'vitest'
import { alertMessage, connectExpenseRealtime } from '../expenseRealtime'

const mocks = vi.hoisted(() => ({ clients: [] as any[] }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: { defaults: { baseURL: 'http://localhost:8082' }, get: vi.fn().mockResolvedValue({}) } }))
vi.mock('@stomp/stompjs', () => ({
  Client: class {
    options: any
    subscribe = vi.fn()
    activate = vi.fn()
    deactivate = vi.fn().mockResolvedValue(undefined)
    constructor(options: any) { this.options = options; mocks.clients.push(this) }
  },
}))
beforeEach(() => { mocks.clients.length = 0; vi.clearAllMocks() })

describe('expense realtime alerts', () => {
  it('subscribes to the private queue on the shared socket and drops duplicates and junk', () => {
    const alert = vi.fn()
    const stop = connectExpenseRealtime(alert)
    const client = mocks.clients[0]
    expect(client.options.brokerURL).toBe('ws://localhost:8082/api/nihongo-user/wallets/ws')
    client.options.onConnect()
    expect(client.subscribe).toHaveBeenCalledWith('/user/queue/expense', expect.any(Function))
    const receive = client.subscribe.mock.calls[0][1]
    const notice = { eventId: 'e1', type: 'WARNING', month: '2026-11', percent: 82, totalSpent: 820000, limitAmount: 1000000 }
    receive({ body: JSON.stringify(notice) })
    receive({ body: JSON.stringify(notice) })
    receive({ body: '{not json' })
    receive({ body: JSON.stringify({ ...notice, eventId: 'e2', type: 'SPAM' }) })
    expect(alert).toHaveBeenCalledOnce()
    expect(alert).toHaveBeenCalledWith(notice)
    stop(); expect(client.deactivate).toHaveBeenCalledOnce()
  })
  it('words both alert kinds for people', () => {
    expect(alertMessage({ type: 'WARNING', month: '2026-11', percent: 82 })).toBe('Bạn đã chi 82% hạn mức tháng 11/2026')
    expect(alertMessage({ type: 'EXCEEDED', month: '2026-11', percent: 104 })).toBe('Bạn đã vượt hạn mức chi tiêu tháng 11/2026 (104%)')
  })
})
