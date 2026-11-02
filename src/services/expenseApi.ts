import axios from 'axios'
import { gatewayUrl } from '@/api/authApi'

export type ExpenseCategory = 'AN_UONG' | 'DI_LAI' | 'NHA_O' | 'MUA_SAM' | 'GIAI_TRI' | 'HOC_TAP' | 'SUC_KHOE' | 'KHAC'
export type BudgetStatus = 'NO_BUDGET' | 'OK' | 'WARNING' | 'EXCEEDED'

export interface ExpenseItem {
  id: number; amount: number; spentOn: string; category: ExpenseCategory; categoryLabel: string
  note: string | null; source: 'MANUAL' | 'IMPORT'
}
export interface CategoryTotal { category: ExpenseCategory; label: string; total: number }
export interface MonthSummary {
  month: string; limitAmount: number | null; warnPercent: number; inheritedLimit: boolean; total: number
  percent: number | null; status: BudgetStatus; byCategory: CategoryTotal[]; expenses: ExpenseItem[]
}
export interface ExpenseInput { amount: number; spentOn: string; category: ExpenseCategory; note?: string }
export interface ExpenseSaved { expense: ExpenseItem; summary: MonthSummary }
export interface PreviewRow {
  line: number; spentOn: string; amount: number; category: ExpenseCategory; categoryLabel: string
  note: string | null; duplicate: boolean
}
export interface ImportPreview { previewId: string; rows: PreviewRow[]; errors: { line: number; message: string }[] }
export interface ImportResult { imported: number; summaries: MonthSummary[] }

/** Same order and labels as the server's ExpenseCategory enum. */
export const expenseCategories: { code: ExpenseCategory; label: string; icon: string }[] = [
  { code: 'AN_UONG', label: 'Ăn uống', icon: 'bi-cup-hot' },
  { code: 'DI_LAI', label: 'Đi lại', icon: 'bi-bus-front' },
  { code: 'NHA_O', label: 'Nhà ở', icon: 'bi-house' },
  { code: 'MUA_SAM', label: 'Mua sắm', icon: 'bi-bag' },
  { code: 'GIAI_TRI', label: 'Giải trí', icon: 'bi-controller' },
  { code: 'HOC_TAP', label: 'Học tập', icon: 'bi-book' },
  { code: 'SUC_KHOE', label: 'Sức khỏe', icon: 'bi-heart-pulse' },
  { code: 'KHAC', label: 'Khác', icon: 'bi-three-dots' },
]
export const categoryIcon = (code: ExpenseCategory) => expenseCategories.find(c => c.code === code)?.icon ?? 'bi-three-dots'

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024
const base = '/api/nihongo-user/expenses'

export const getExpenseMonth = async (month: string): Promise<MonthSummary> =>
  (await gatewayUrl.get(base, { params: { month } })).data
export const createExpense = async (input: ExpenseInput): Promise<ExpenseSaved> =>
  (await gatewayUrl.post(base, input)).data
export const updateExpense = async (id: number, input: ExpenseInput): Promise<ExpenseSaved> =>
  (await gatewayUrl.put(`${base}/${id}`, input)).data
export const deleteExpense = async (id: number): Promise<MonthSummary> =>
  (await gatewayUrl.delete(`${base}/${id}`)).data
export const setBudget = async (month: string, limitAmount: number, warnPercent: number): Promise<MonthSummary> =>
  (await gatewayUrl.put(`${base}/budget`, { limitAmount, warnPercent }, { params: { month } })).data

export const previewImport = async (file: File): Promise<ImportPreview> => {
  const form = new FormData()
  form.append('file', file)
  return (await gatewayUrl.post(`${base}/import/preview`, form)).data
}
export const confirmImport = async (previewId: string, lines: number[]): Promise<ImportResult> =>
  (await gatewayUrl.post(`${base}/import/confirm`, { previewId, lines })).data

export async function downloadTemplate() {
  const response = await gatewayUrl.get(`${base}/import/template`, { responseType: 'blob' })
  const url = URL.createObjectURL(response.data as Blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'mau-chi-tieu.xlsx'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const expenseError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error) && typeof error.response?.data?.message === 'string') return error.response.data.message
  if (axios.isAxiosError(error) && error.response?.status === 413) return 'File tối đa 2 MB'
  return fallback
}

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 })
const grouped = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
export const formatVnd = (value: number) => money.format(value)
/** "1500000" → "1.500.000" while typing. */
export const groupDigits = (value: number | null) => (value == null ? '' : grouped.format(value))
/** Reads what a person types: "150.000", "150,000", "150000đ" → 150000; null when not a whole positive number. */
export function parseMoney(text: string): number | null {
  const digits = text.replace(/[.,\s₫đ]|vnd/gi, '')
  if (!/^\d{1,13}$/.test(digits)) return null
  const value = Number(digits)
  return value > 0 ? value : null
}

const pad = (n: number) => String(n).padStart(2, '0')
export const currentMonth = (today = new Date()) => `${today.getFullYear()}-${pad(today.getMonth() + 1)}`
export const todayIso = (today = new Date()) => `${currentMonth(today)}-${pad(today.getDate())}`
export const isMonth = (value: unknown): value is string => typeof value === 'string' && /^(20\d\d|2100)-(0[1-9]|1[0-2])$/.test(value)
export function shiftMonth(month: string, delta: number) {
  const [year, value] = month.split('-').map(Number) as [number, number]
  const date = new Date(year, value - 1 + delta, 1)
  return currentMonth(date)
}
export const monthLabel = (month: string) => { const [y, m] = month.split('-'); return `${m}/${y}` }
export const dayLabel = (iso: string) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}` }
