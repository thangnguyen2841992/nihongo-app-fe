import { connectAuthenticatedRealtime, type RealtimeStatus } from './authenticatedRealtime'

export interface BudgetAlertNotice {
  eventId: string; type: 'WARNING' | 'EXCEEDED'; month: string; percent: number; totalSpent: number; limitAmount: number
}
/** Fired on window when an alert arrives, so an open expense page can reload its numbers. */
export const EXPENSE_ALERT_EVENT = 'expense:alert'

export function connectExpenseRealtime(onAlert: (notice: BudgetAlertNotice) => void, onStatus: (status: RealtimeStatus) => void = () => {}) {
  const seen = new Set<string>()
  return connectAuthenticatedRealtime('/api/nihongo-user/wallets/ws', subscribe => {
    subscribe('/user/queue/expense', message => {
      try {
        const notice = JSON.parse(message.body) as BudgetAlertNotice
        if (!notice.eventId || !['WARNING', 'EXCEEDED'].includes(notice.type) || !/^\d{4}-\d{2}$/.test(notice.month)
          || !Number.isFinite(notice.percent) || seen.has(notice.eventId)) return
        seen.add(notice.eventId)
        if (seen.size > 200) seen.delete(seen.values().next().value!)
        onAlert(notice)
      } catch { /* Ignore malformed notices; the page reads totals from the HTTP API. */ }
    })
  }, onStatus)
}

export function alertMessage(notice: Pick<BudgetAlertNotice, 'type' | 'month' | 'percent'>) {
  const [year, month] = notice.month.split('-')
  return notice.type === 'EXCEEDED'
    ? `Bạn đã vượt hạn mức chi tiêu tháng ${month}/${year} (${notice.percent}%)`
    : `Bạn đã chi ${notice.percent}% hạn mức tháng ${month}/${year}`
}
