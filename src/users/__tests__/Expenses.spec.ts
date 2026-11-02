import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import ExpensesView from '../ExpensesView.vue'
import * as api from '@/services/expenseApi'
import type { MonthSummary } from '@/services/expenseApi'

const nav = vi.hoisted(() => ({ route: undefined as any, replace: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => nav.route, useRouter: () => ({ replace: nav.replace }) }))
vi.mock('@/api/authApi', () => ({ gatewayUrl: {} }))
vi.mock('@/services/expenseApi', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/expenseApi')>()),
  getExpenseMonth: vi.fn(), createExpense: vi.fn(), updateExpense: vi.fn(), deleteExpense: vi.fn(),
  setBudget: vi.fn(), previewImport: vi.fn(), confirmImport: vi.fn(), downloadTemplate: vi.fn(),
}))

const summary = (patch: Partial<MonthSummary> = {}): MonthSummary => ({
  month: '2026-11', limitAmount: 1_000_000, warnPercent: 80, inheritedLimit: false, total: 850_000, percent: 85,
  status: 'WARNING', byCategory: [{ category: 'AN_UONG', label: 'Ăn uống', total: 850_000 }],
  expenses: [{ id: 7, amount: 850_000, spentOn: '2026-11-02', category: 'AN_UONG', categoryLabel: 'Ăn uống', note: 'Tiệc', source: 'MANUAL' }],
  ...patch,
})

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.clearAllMocks()
  nav.route = reactive({ query: { month: '2026-11' } })
  vi.mocked(api.getExpenseMonth).mockResolvedValue(summary())
})

describe('monthly expenses page', () => {
  it('loads the month from the URL and shows budget status', async () => {
    const wrapper = mount(ExpensesView); await flushPromises()
    expect(api.getExpenseMonth).toHaveBeenCalledWith('2026-11')
    expect(wrapper.get('[data-test=month-label]').text()).toBe('Tháng 11/2026')
    expect(wrapper.get('[data-test=budget-card]').classes()).toContain('warning')
    expect(wrapper.get('[data-test=status]').text()).toContain('80%')
    expect(wrapper.get('[data-test=expense-list]').text()).toContain('Tiệc')
  })

  it('adds an expense with the typed amount parsed and shows the new totals', async () => {
    const after = summary({ total: 1_050_000, percent: 105, status: 'EXCEEDED' })
    vi.mocked(api.createExpense).mockResolvedValue({ expense: after.expenses[0]!, summary: after })
    const wrapper = mount(ExpensesView); await flushPromises()
    await wrapper.get('[data-test=amount]').setValue('200.000')
    await wrapper.get('[data-test=date]').setValue('2026-11-03')
    await wrapper.get('[data-test=category]').setValue('DI_LAI')
    await wrapper.get('[data-test=note]').setValue('  Taxi ')
    await wrapper.get('[data-test=expense-form]').trigger('submit')
    await flushPromises()
    expect(api.createExpense).toHaveBeenCalledWith({ amount: 200_000, spentOn: '2026-11-03', category: 'DI_LAI', note: 'Taxi' })
    expect(wrapper.get('[data-test=budget-card]').classes()).toContain('danger')
    expect((wrapper.get('[data-test=amount]').element as HTMLInputElement).value).toBe('')
  })

  it('refuses an invalid amount without calling the server', async () => {
    const wrapper = mount(ExpensesView); await flushPromises()
    await wrapper.get('[data-test=amount]').setValue('abc')
    await wrapper.get('[data-test=expense-form]').trigger('submit')
    expect(api.createExpense).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Nhập số tiền là số nguyên dương')
  })

  it('previews an import, leaves duplicates unchecked, and saves only the chosen lines', async () => {
    vi.mocked(api.previewImport).mockResolvedValue({
      previewId: 'p1',
      rows: [
        { line: 2, spentOn: '2026-11-02', amount: 45000, category: 'AN_UONG', categoryLabel: 'Ăn uống', note: 'Cơm', duplicate: true },
        { line: 3, spentOn: '2026-11-03', amount: 30000, category: 'DI_LAI', categoryLabel: 'Đi lại', note: null, duplicate: false },
      ],
      errors: [{ line: 4, message: 'Số tiền không hợp lệ: x' }],
    })
    vi.mocked(api.confirmImport).mockResolvedValue({ imported: 1, summaries: [summary({ total: 880_000, percent: 88 })] })
    const wrapper = mount(ExpensesView); await flushPromises()
    await wrapper.get('[data-test=open-import]').trigger('click')
    const input = wrapper.get('[data-test=import-file]')
    const file = new File(['Ngày,Số tiền'], 'chi.csv', { type: 'text/csv' })
    Object.defineProperty(input.element, 'files', { value: [file] })
    await input.trigger('change'); await flushPromises()
    expect(api.previewImport).toHaveBeenCalledWith(file)
    expect(wrapper.get('[data-test=import-dialog]').text()).toContain('Số tiền không hợp lệ: x')
    expect(wrapper.get('[data-test=import-save]').text()).toBe('Lưu 1 khoản chi')
    await wrapper.get('[data-test=import-save]').trigger('click'); await flushPromises()
    expect(api.confirmImport).toHaveBeenCalledWith('p1', [3])
    expect(wrapper.find('[data-test=import-dialog]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Đã lưu 1 khoản chi')
  })

  it('rejects other file types before uploading', async () => {
    const wrapper = mount(ExpensesView); await flushPromises()
    await wrapper.get('[data-test=open-import]').trigger('click')
    const input = wrapper.get('[data-test=import-file]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'a.pdf')] })
    await input.trigger('change')
    expect(api.previewImport).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Chỉ nhận file .xlsx hoặc .csv')
  })

  it('sets a budget and reloads when a realtime alert for this month arrives', async () => {
    vi.mocked(api.getExpenseMonth).mockResolvedValue(summary({ limitAmount: null, percent: null, status: 'NO_BUDGET' }))
    vi.mocked(api.setBudget).mockResolvedValue(summary())
    const wrapper = mount(ExpensesView); await flushPromises()
    await wrapper.get('.budget-edit').trigger('click')
    await wrapper.get('[data-test=budget-limit]').setValue('1.000.000')
    await wrapper.get('[data-test=budget-warn]').setValue('80')
    await wrapper.get('.budget-form').trigger('submit'); await flushPromises()
    expect(api.setBudget).toHaveBeenCalledWith('2026-11', 1_000_000, 80)
    window.dispatchEvent(new CustomEvent('expense:alert', { detail: { month: '2026-10' } }))
    window.dispatchEvent(new CustomEvent('expense:alert', { detail: { month: '2026-11' } }))
    await flushPromises()
    expect(api.getExpenseMonth).toHaveBeenCalledTimes(2)
  })
})
