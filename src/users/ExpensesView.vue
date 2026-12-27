<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  categoryIcon, confirmImport, createExpense, currentMonth, dayLabel, deleteExpense, downloadTemplate, expenseCategories,
  expenseError, formatVnd, getExpenseMonth, groupDigits, isMonth, MAX_IMPORT_BYTES, monthLabel, parseMoney, previewImport,
  setBudget, shiftMonth, todayIso, updateExpense,
  type ExpenseCategory, type ExpenseItem, type ImportPreview, type MonthSummary,
} from '@/services/expenseApi'
import { EXPENSE_ALERT_EVENT, type BudgetAlertNotice } from '@/services/expenseRealtime'
import './studyPages.css'

const route = useRoute()
const router = useRouter()
const month = computed(() => (isMonth(route.query.month) ? route.query.month : currentMonth()))
const summary = ref<MonthSummary | null>(null)
const loading = ref(true)
const error = ref('')
const notice = ref('')
let request = 0

async function load() {
  const ticket = ++request
  error.value = ''
  try {
    const data = await getExpenseMonth(month.value)
    if (ticket === request) summary.value = data
  } catch (cause) {
    if (ticket === request) error.value = expenseError(cause, 'Không tải được chi tiêu tháng này.')
  } finally {
    if (ticket === request) loading.value = false
  }
}
function applySummary(data: MonthSummary) {
  if (data.month !== month.value) return
  request++ // a newer answer than any load still in flight
  summary.value = data
  loading.value = false
}
function goMonth(delta: number) { void router.replace({ query: { ...route.query, month: shiftMonth(month.value, delta) } }) }
watch(month, () => { loading.value = !summary.value || summary.value.month !== month.value; resetForm(); void load() })

let noticeTimer: ReturnType<typeof setTimeout> | undefined
function flash(text: string) {
  notice.value = text
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.value = '' }, 5000)
}

// ---- budget ----
const status = computed(() => summary.value?.status ?? 'NO_BUDGET')
const statusClass = computed(() => ({ OK: 'ok', WARNING: 'warning', EXCEEDED: 'danger', NO_BUDGET: 'none' })[status.value])
const statusText = computed(() => ({
  OK: 'Trong hạn mức', WARNING: `Đã chạm ngưỡng ${summary.value?.warnPercent ?? 80}%`, EXCEEDED: 'Đã vượt hạn mức', NO_BUDGET: 'Chưa đặt hạn mức',
})[status.value])
const barWidth = computed(() => Math.min(100, summary.value?.percent ?? 0))
const remaining = computed(() => (summary.value?.limitAmount ?? 0) - (summary.value?.total ?? 0))
const budgetOpen = ref(false)
const budgetForm = reactive({ limit: '', warn: 80 })
const budgetError = ref('')
const savingBudget = ref(false)
function openBudget() {
  budgetForm.limit = groupDigits(summary.value?.limitAmount ?? null)
  budgetForm.warn = summary.value?.warnPercent ?? 80
  budgetError.value = ''
  budgetOpen.value = true
}
async function saveBudget() {
  const limit = parseMoney(budgetForm.limit)
  if (!limit || limit < 1000) { budgetError.value = 'Hạn mức tối thiểu 1.000 ₫'; return }
  if (!Number.isInteger(budgetForm.warn) || budgetForm.warn < 50 || budgetForm.warn > 99) { budgetError.value = 'Ngưỡng cảnh báo từ 50% đến 99%'; return }
  savingBudget.value = true
  budgetError.value = ''
  try {
    applySummary(await setBudget(month.value, limit, budgetForm.warn))
    budgetOpen.value = false
    flash(`Đã đặt hạn mức tháng ${monthLabel(month.value)}`)
  } catch (cause) { budgetError.value = expenseError(cause, 'Không lưu được hạn mức.') }
  finally { savingBudget.value = false }
}

// ---- add / edit ----
const defaultDay = () => (month.value === currentMonth() ? todayIso() : `${month.value}-01`)
const form = reactive({ amount: '', spentOn: defaultDay(), category: 'AN_UONG' as ExpenseCategory, note: '' })
const editingId = ref<number | null>(null)
const formError = ref('')
const saving = ref(false)
function resetForm() {
  editingId.value = null
  form.amount = ''; form.spentOn = defaultDay(); form.note = ''
  formError.value = ''
}
function edit(item: ExpenseItem) {
  editingId.value = item.id
  form.amount = groupDigits(item.amount); form.spentOn = item.spentOn; form.category = item.category; form.note = item.note ?? ''
  formError.value = ''
  document.getElementById('expense-amount')?.focus()
}
function formatAmountInput() { const value = parseMoney(form.amount); if (value) form.amount = groupDigits(value) }
async function submit() {
  const amount = parseMoney(form.amount)
  if (!amount) { formError.value = 'Nhập số tiền là số nguyên dương, ví dụ 45.000'; return }
  if (!form.spentOn) { formError.value = 'Chọn ngày chi'; return }
  if (form.note.length > 255) { formError.value = 'Ghi chú tối đa 255 ký tự'; return }
  saving.value = true
  formError.value = ''
  const input = { amount, spentOn: form.spentOn, category: form.category, note: form.note.trim() || undefined }
  try {
    const saved = editingId.value ? await updateExpense(editingId.value, input) : await createExpense(input)
    const savedMonth = saved.summary.month
    flash(editingId.value ? 'Đã cập nhật khoản chi' : `Đã thêm ${formatVnd(amount)}${savedMonth !== month.value ? ` vào tháng ${monthLabel(savedMonth)}` : ''}`)
    if (savedMonth === month.value) applySummary(saved.summary)
    else await load()
    const keepCategory = form.category
    resetForm()
    form.category = keepCategory
  } catch (cause) { formError.value = expenseError(cause, 'Không lưu được khoản chi.') }
  finally { saving.value = false }
}

// ---- delete ----
const confirmingDelete = ref<number | null>(null)
async function remove(item: ExpenseItem) {
  if (confirmingDelete.value !== item.id) { confirmingDelete.value = item.id; return }
  confirmingDelete.value = null
  try {
    applySummary(await deleteExpense(item.id))
    if (editingId.value === item.id) resetForm()
    flash('Đã xoá khoản chi')
  } catch (cause) { error.value = expenseError(cause, 'Không xoá được khoản chi.') }
}

// ---- categories ----
const categoryRows = computed(() => {
  const rows = summary.value?.byCategory ?? []
  const max = Math.max(1, ...rows.map(row => row.total))
  const total = Math.max(1, summary.value?.total ?? 0)
  return rows.map(row => ({ ...row, width: Math.max(2, Math.round(row.total * 100 / max)), share: Math.round(row.total * 100 / total) }))
})

// ---- import ----
const importOpen = ref(false)
const importStep = ref<'pick' | 'review'>('pick')
const importBusy = ref(false)
const importError = ref('')
const preview = ref<ImportPreview | null>(null)
const selected = ref<number[]>([])
const fileInput = ref<HTMLInputElement | null>(null)
const selectedTotal = computed(() => preview.value?.rows.filter(row => selected.value.includes(row.line)).reduce((sum, row) => sum + row.amount, 0) ?? 0)
const allSelected = computed(() => !!preview.value?.rows.length && selected.value.length === preview.value.rows.length)
function openImport() {
  importOpen.value = true; importStep.value = 'pick'; importError.value = ''; preview.value = null; selected.value = []
}
function closeImport() { if (!importBusy.value) importOpen.value = false }
async function pickFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  importError.value = ''
  if (!/\.(xlsx|csv)$/i.test(file.name)) { importError.value = 'Chỉ nhận file .xlsx hoặc .csv'; return }
  if (file.size > MAX_IMPORT_BYTES) { importError.value = 'File tối đa 2 MB'; return }
  importBusy.value = true
  try {
    preview.value = await previewImport(file)
    selected.value = preview.value.rows.filter(row => !row.duplicate).map(row => row.line)
    importStep.value = 'review'
  } catch (cause) { importError.value = expenseError(cause, 'Không đọc được file.') }
  finally { importBusy.value = false; if (fileInput.value) fileInput.value.value = '' }
}
function toggleAll() { selected.value = allSelected.value ? [] : (preview.value?.rows.map(row => row.line) ?? []) }
async function saveImport() {
  if (!preview.value || !selected.value.length) return
  importBusy.value = true
  importError.value = ''
  try {
    const result = await confirmImport(preview.value.previewId, selected.value)
    const here = result.summaries.find(item => item.month === month.value)
    if (here) applySummary(here)
    const months = result.summaries.map(item => monthLabel(item.month)).join(', ')
    flash(`Đã lưu ${result.imported} khoản chi (tháng ${months})`)
    importOpen.value = false
  } catch (cause) { importError.value = expenseError(cause, 'Không lưu được dữ liệu import.') }
  finally { importBusy.value = false }
}
async function template() {
  try { await downloadTemplate() } catch (cause) { importError.value = expenseError(cause, 'Không tải được file mẫu.') }
}

// A realtime alert for the month on screen means another tab or device changed it.
const onAlert = (event: Event) => {
  const detail = (event as CustomEvent<BudgetAlertNotice>).detail
  if (detail?.month === month.value) void load()
}
onMounted(() => { void load(); window.addEventListener(EXPENSE_ALERT_EVENT, onAlert) })
onUnmounted(() => { window.removeEventListener(EXPENSE_ALERT_EVENT, onAlert); clearTimeout(noticeTimer) })
</script>

<template>
  <div class="study-page expenses-page">
    <header class="study-hero character-art art-tu-linh">
      <p class="study-eyebrow">Tiện ích cá nhân</p>
      <h1>Chi tiêu tháng</h1>
      <p>Ghi lại các khoản chi, tự đặt hạn mức cho mỗi tháng. Bạn sẽ được báo qua email và ngay trong app khi gần chạm hoặc vượt hạn mức.</p>
    </header>

    <nav class="month-nav" aria-label="Chọn tháng">
      <button type="button" class="study-button secondary icon-only" aria-label="Tháng trước" @click="goMonth(-1)"><i class="bi bi-chevron-left" aria-hidden="true"></i></button>
      <strong data-test="month-label">Tháng {{ monthLabel(month) }}</strong>
      <button type="button" class="study-button secondary icon-only" aria-label="Tháng sau" @click="goMonth(1)"><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
      <button v-if="month !== currentMonth()" type="button" class="study-button ghost" @click="router.replace({ query: { ...route.query, month: currentMonth() } })">Tháng này</button>
    </nav>

    <p v-if="error" class="study-error" role="alert"><i class="bi bi-exclamation-circle" aria-hidden="true"></i>{{ error }} <button type="button" @click="load">Tải lại</button></p>
    <p v-if="notice" class="expense-notice" role="status"><i class="bi bi-check-circle" aria-hidden="true"></i>{{ notice }}</p>
    <div v-if="loading" class="study-loading" role="status"><span class="study-spinner" aria-hidden="true"></span><span>Đang tải chi tiêu…</span></div>

    <template v-else-if="summary">
      <section class="study-panel budget-card" :class="statusClass" data-test="budget-card" aria-labelledby="budget-title">
        <div class="budget-head">
          <div>
            <h2 id="budget-title">Đã chi {{ formatVnd(summary.total) }}</h2>
            <p v-if="summary.limitAmount" class="budget-limit">
              trên hạn mức {{ formatVnd(summary.limitAmount) }}
              <span v-if="summary.inheritedLimit" class="inherited">(dùng hạn mức tháng trước)</span>
            </p>
            <p v-else class="budget-limit">Đặt hạn mức để nhận cảnh báo khi chi gần chạm mức.</p>
          </div>
          <span class="study-badge status-badge" :class="statusClass" data-test="status">{{ statusText }}</span>
        </div>
        <template v-if="summary.limitAmount">
          <div class="budget-bar" role="progressbar" :aria-valuenow="summary.percent ?? 0" aria-valuemin="0" aria-valuemax="100" :aria-label="`Đã dùng ${summary.percent}% hạn mức`">
            <span :style="{ width: `${barWidth}%` }"></span>
            <i class="warn-mark" :style="{ left: `${summary.warnPercent}%` }" :title="`Ngưỡng cảnh báo ${summary.warnPercent}%`"></i>
          </div>
          <div class="budget-foot">
            <span><strong>{{ summary.percent }}%</strong> hạn mức</span>
            <span v-if="remaining >= 0">Còn lại <strong>{{ formatVnd(remaining) }}</strong></span>
            <span v-else class="over">Vượt <strong>{{ formatVnd(-remaining) }}</strong></span>
          </div>
        </template>
        <button v-if="!budgetOpen" type="button" class="study-button secondary budget-edit" @click="openBudget">
          <i class="bi bi-sliders" aria-hidden="true"></i>{{ summary.limitAmount && !summary.inheritedLimit ? 'Sửa hạn mức' : 'Đặt hạn mức' }}
        </button>
        <form v-else class="budget-form" @submit.prevent="saveBudget">
          <label>Hạn mức tháng {{ monthLabel(month) }} (₫)
            <input v-model="budgetForm.limit" inputmode="numeric" autocomplete="off" placeholder="5.000.000" data-test="budget-limit" @blur="budgetForm.limit = groupDigits(parseMoney(budgetForm.limit))" />
          </label>
          <label>Báo trước khi chạm (%)
            <input v-model.number="budgetForm.warn" type="number" min="50" max="99" step="1" data-test="budget-warn" />
          </label>
          <div class="form-actions">
            <button type="submit" class="study-button" :disabled="savingBudget">{{ savingBudget ? 'Đang lưu…' : 'Lưu hạn mức' }}</button>
            <button type="button" class="study-button ghost" @click="budgetOpen = false">Huỷ</button>
          </div>
          <p v-if="budgetError" class="field-error" role="alert">{{ budgetError }}</p>
          <p class="hint">Hạn mức được dùng tiếp cho các tháng sau cho đến khi bạn đổi.</p>
        </form>
      </section>

      <section class="study-panel" aria-labelledby="add-title">
        <div class="study-section-heading">
          <div class="study-heading-copy"><span class="study-icon"><i class="bi bi-plus-lg" aria-hidden="true"></i></span>
            <div><h2 id="add-title">{{ editingId ? 'Sửa khoản chi' : 'Thêm khoản chi' }}</h2><p>Hoặc nhập nhiều khoản cùng lúc từ Excel/CSV.</p></div>
          </div>
          <button type="button" class="study-button secondary" data-test="open-import" @click="openImport"><i class="bi bi-file-earmark-arrow-up" aria-hidden="true"></i>Import Excel/CSV</button>
        </div>
        <form class="expense-form" data-test="expense-form" @submit.prevent="submit">
          <label class="amount">Số tiền (₫)
            <input id="expense-amount" v-model="form.amount" inputmode="numeric" autocomplete="off" placeholder="45.000" required data-test="amount" @blur="formatAmountInput" />
          </label>
          <label>Ngày
            <input v-model="form.spentOn" type="date" required data-test="date" />
          </label>
          <label>Danh mục
            <select v-model="form.category" data-test="category">
              <option v-for="option in expenseCategories" :key="option.code" :value="option.code">{{ option.label }}</option>
            </select>
          </label>
          <label class="note">Ghi chú
            <input v-model="form.note" maxlength="255" placeholder="Cơm trưa, xe buýt…" data-test="note" />
          </label>
          <div class="form-actions">
            <button type="submit" class="study-button" :disabled="saving" data-test="submit">{{ saving ? 'Đang lưu…' : editingId ? 'Lưu' : 'Thêm' }}</button>
            <button v-if="editingId" type="button" class="study-button ghost" @click="resetForm">Huỷ</button>
          </div>
        </form>
        <p v-if="formError" class="field-error" role="alert">{{ formError }}</p>
      </section>

      <div class="expense-columns">
        <section class="study-panel" aria-labelledby="category-title">
          <h2 id="category-title">Theo danh mục</h2>
          <p v-if="!categoryRows.length" class="study-empty">Chưa có khoản chi nào trong tháng.</p>
          <ul v-else class="category-list">
            <li v-for="row in categoryRows" :key="row.category">
              <div class="category-line"><span><i :class="['bi', categoryIcon(row.category)]" aria-hidden="true"></i>{{ row.label }}</span><strong>{{ formatVnd(row.total) }}</strong></div>
              <div class="category-bar"><span :style="{ width: `${row.width}%` }"></span></div>
              <small>{{ row.share }}% tổng chi</small>
            </li>
          </ul>
        </section>

        <section class="study-panel list-panel" aria-labelledby="list-title">
          <div class="study-section-heading"><h2 id="list-title">Các khoản chi</h2><span class="study-badge">{{ summary.expenses.length }} khoản</span></div>
          <p v-if="!summary.expenses.length" class="study-empty">Tháng {{ monthLabel(month) }} chưa có khoản chi. Thêm khoản đầu tiên ở trên.</p>
          <ul v-else class="expense-list" data-test="expense-list">
            <li v-for="item in summary.expenses" :key="item.id" :class="{ editing: editingId === item.id }">
              <span class="expense-icon"><i :class="['bi', categoryIcon(item.category)]" aria-hidden="true"></i></span>
              <div class="expense-main">
                <strong>{{ item.note || item.categoryLabel }}</strong>
                <small>{{ dayLabel(item.spentOn) }} · {{ item.categoryLabel }}<template v-if="item.source === 'IMPORT'"> · import</template></small>
              </div>
              <span class="expense-amount">{{ formatVnd(item.amount) }}</span>
              <div class="expense-actions">
                <button type="button" class="icon-button" :aria-label="`Sửa khoản chi ${formatVnd(item.amount)}`" @click="edit(item)"><i class="bi bi-pencil" aria-hidden="true"></i></button>
                <button type="button" class="icon-button danger" :class="{ confirm: confirmingDelete === item.id }" :aria-label="confirmingDelete === item.id ? 'Bấm lần nữa để xoá' : `Xoá khoản chi ${formatVnd(item.amount)}`" @click="remove(item)" @blur="confirmingDelete = null">
                  <i class="bi bi-trash3" aria-hidden="true"></i><span v-if="confirmingDelete === item.id">Xoá?</span>
                </button>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </template>

    <div v-if="importOpen" class="import-backdrop" @click.self="closeImport" @keydown.esc="closeImport">
      <section class="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title" data-test="import-dialog">
        <header>
          <h2 id="import-title">{{ importStep === 'pick' ? 'Import khoản chi' : 'Kiểm tra trước khi lưu' }}</h2>
          <button type="button" class="icon-button" aria-label="Đóng" :disabled="importBusy" @click="closeImport"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </header>
        <div v-if="importStep === 'pick'" class="import-body">
          <p>Chọn file <strong>.xlsx</strong> hoặc <strong>.csv</strong> (tối đa 2 MB, 1.000 dòng). Dòng đầu là tiêu đề với các cột <strong>Ngày</strong>, <strong>Số tiền</strong>, và tuỳ chọn <strong>Danh mục</strong>, <strong>Ghi chú</strong>.</p>
          <ul class="hint-list">
            <li>Ngày: 01/11/2026 hoặc 2026-11-01</li>
            <li>Số tiền: 45000, 45.000 hoặc 45.000 ₫</li>
            <li>Danh mục không khớp sẽ thành "Khác"</li>
          </ul>
          <label class="file-pick" :class="{ busy: importBusy }">
            <input ref="fileInput" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" :disabled="importBusy" data-test="import-file" @change="pickFile" />
            <i class="bi bi-cloud-arrow-up" aria-hidden="true"></i><span>{{ importBusy ? 'Đang đọc file…' : 'Chọn file để xem trước' }}</span>
          </label>
          <button type="button" class="study-button ghost" @click="template"><i class="bi bi-download" aria-hidden="true"></i>Tải file mẫu</button>
        </div>
        <div v-else-if="preview" class="import-body">
          <p class="import-summary">{{ preview.rows.length }} dòng hợp lệ<template v-if="preview.errors.length">, <span class="error-text">{{ preview.errors.length }} dòng lỗi</span></template>. Đã chọn {{ selected.length }} khoản · {{ formatVnd(selectedTotal) }}</p>
          <p v-if="preview.rows.some(row => row.duplicate)" class="hint">Các dòng giống khoản chi đã có (cùng ngày, số tiền, ghi chú) được bỏ chọn sẵn.</p>
          <div class="table-wrap">
            <table class="preview-table">
              <thead><tr><th><input type="checkbox" :checked="allSelected" aria-label="Chọn tất cả" @change="toggleAll" /></th><th>Dòng</th><th>Ngày</th><th class="num">Số tiền</th><th>Danh mục</th><th>Ghi chú</th></tr></thead>
              <tbody>
                <tr v-for="row in preview.rows" :key="row.line" :class="{ duplicate: row.duplicate }">
                  <td><input v-model="selected" type="checkbox" :value="row.line" :aria-label="`Chọn dòng ${row.line}`" /></td>
                  <td>{{ row.line }}</td><td>{{ dayLabel(row.spentOn) }}</td><td class="num">{{ formatVnd(row.amount) }}</td>
                  <td>{{ row.categoryLabel }}</td><td>{{ row.note }}<span v-if="row.duplicate" class="dup-tag">trùng</span></td>
                </tr>
                <tr v-for="item in preview.errors" :key="`e${item.line}`" class="error-row"><td></td><td>{{ item.line }}</td><td colspan="4">{{ item.message }}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <p v-if="importError" class="field-error" role="alert">{{ importError }}</p>
        <footer v-if="importStep === 'review'">
          <button type="button" class="study-button ghost" :disabled="importBusy" @click="openImport">Chọn file khác</button>
          <button type="button" class="study-button" :disabled="importBusy || !selected.length" data-test="import-save" @click="saveImport">{{ importBusy ? 'Đang lưu…' : `Lưu ${selected.length} khoản chi` }}</button>
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.expenses-page { --ok: var(--moss); --warn: var(--gold); --danger: var(--crimson); }
.month-nav { display: flex; align-items: center; gap: 10px; margin: 20px 0 6px; }
.month-nav strong { min-width: 120px; text-align: center; color: var(--text-body); font-size: 18px; }
.icon-only { width: 42px; padding: 0; }
.expense-notice { display: flex; align-items: center; gap: 8px; margin: 10px 0; padding: 11px 14px; border-radius: 12px; background: var(--moss-wash); color: var(--moss); font-size: 13px; }
.study-panel { margin-top: 16px; }
.study-panel:hover { transform: none; }
.budget-card { border-left: 5px solid var(--line-strong); }
.budget-card.ok { border-left-color: var(--ok); }
.budget-card.warning { border-left-color: var(--warn); }
.budget-card.danger { border-left-color: var(--danger); }
.budget-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.budget-head h2 { margin: 0 0 4px; font-size: clamp(22px, 3vw, 28px); }
.budget-limit { margin: 0 !important; font-size: 14px; }
.inherited { color: var(--text-soft); font-size: 12px; }
.status-badge.ok { background: var(--moss-wash); color: var(--moss); }
.status-badge.warning { background: var(--gold-wash); color: var(--gold); }
.status-badge.danger { background: var(--crimson-wash); color: var(--crimson); }
.budget-bar { position: relative; height: 14px; margin: 18px 0 8px; border-radius: 10px; background: var(--surface-3); overflow: visible; }
.budget-bar > span { display: block; height: 100%; border-radius: inherit; background: var(--ok); transition: width .3s ease; }
.warning .budget-bar > span { background: var(--warn); }
.danger .budget-bar > span { background: var(--danger); }
.warn-mark { position: absolute; top: -4px; bottom: -4px; width: 2px; background: var(--slate-fill); opacity: .45; }
.budget-foot { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; color: var(--text-soft); font-size: 13px; }
.budget-foot .over { color: var(--danger); }
.budget-edit { margin-top: 16px; }
.budget-form, .expense-form { display: grid; gap: 12px; align-items: end; margin-top: 16px; }
.budget-form { grid-template-columns: minmax(0, 1fr) 170px; }
.expense-form { grid-template-columns: 160px 160px 150px minmax(0, 1fr) auto; }
label { display: grid; gap: 6px; color: var(--text-soft); font-size: 12px; font-weight: 650; }
input, select { min-height: 42px; width: 100%; padding: 8px 11px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface); color: var(--text-body); font-size: 14px; }
input:focus-visible, select:focus-visible { outline: 3px solid var(--jade-line); border-color: var(--jade); }
.amount input { font-variant-numeric: tabular-nums; font-weight: 700; }
.form-actions { display: flex; gap: 8px; }
.budget-form .form-actions, .budget-form .field-error, .budget-form .hint { grid-column: 1 / -1; }
.field-error { margin: 10px 0 0 !important; color: var(--crimson) !important; font-size: 13px; }
.hint { margin: 0 !important; color: var(--text-soft) !important; font-size: 12px; }
.expense-columns { display: grid; grid-template-columns: minmax(240px, 1fr) minmax(0, 2fr); gap: 16px; }
.category-list, .expense-list { list-style: none; margin: 0; padding: 0; }
.category-list li { margin-bottom: 14px; }
.category-line { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; color: var(--text-soft); }
.category-line i { margin-right: 7px; color: var(--text-soft); }
.category-bar { height: 7px; margin: 6px 0 3px; border-radius: 6px; background: var(--surface-3); }
.category-bar span { display: block; height: 100%; border-radius: inherit; background: var(--jade-fill); }
.category-list small { color: var(--text-soft); font-size: var(--learn-text-xs); }
.list-panel .study-section-heading h2 { margin: 0; }
.expense-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: 12px; padding: 12px 4px; border-top: 1px solid var(--line); }
.expense-list li.editing { background: var(--surface-2); border-radius: 10px; }
.expense-icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 11px; background: var(--surface-3); color: var(--jade); }
.expense-main { display: grid; gap: 3px; min-width: 0; }
.expense-main strong { overflow: hidden; color: var(--text-body); font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
.expense-main small { color: var(--text-soft); font-size: 12px; }
.expense-amount { color: var(--text-body); font-weight: 750; font-variant-numeric: tabular-nums; white-space: nowrap; }
.expense-actions { display: flex; gap: 4px; }
.icon-button { display: inline-flex; align-items: center; gap: 4px; min-width: 34px; height: 34px; justify-content: center; padding: 0 8px; border: 0; border-radius: 9px; background: transparent; color: var(--text-soft); cursor: pointer; font-size: 13px; }
.icon-button:hover { background: var(--surface-3); color: var(--text-body); }
.icon-button.danger:hover, .icon-button.confirm { background: var(--crimson-wash); color: var(--crimson); }
.icon-button:focus-visible { outline: 3px solid var(--line-strong); outline-offset: 2px; }
.import-backdrop { position: fixed; inset: 0; z-index: 1050; display: grid; place-items: center; padding: 16px; background: rgb(3 8 10 / 66%); }
.import-dialog { display: flex; flex-direction: column; width: min(760px, 100%); max-height: calc(100dvh - 32px); border-radius: 20px; background: var(--surface); box-shadow: 0 24px 70px rgb(0 0 0 / 55%); overflow: hidden; }
.import-dialog header, .import-dialog footer { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 16px 20px; }
.import-dialog header { border-bottom: 1px solid var(--line); }
.import-dialog header h2 { margin: 0; color: var(--text-body); font-size: 18px; }
.import-dialog footer { border-top: 1px solid var(--line); justify-content: flex-end; }
.import-body { display: grid; gap: 12px; padding: 18px 20px; overflow: auto; color: var(--text-soft); font-size: 14px; }
.import-body p { margin: 0; line-height: 1.6; }
.hint-list { margin: 0; padding-left: 18px; color: var(--text-soft); font-size: 13px; line-height: 1.7; }
.file-pick { position: relative; display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 110px; border: 2px dashed var(--line-strong); border-radius: 16px; background: var(--surface-2); color: var(--jade); font-size: 15px; cursor: pointer; }
.file-pick:hover { border-color: var(--jade); }
.file-pick.busy { opacity: .7; cursor: progress; }
.file-pick input { position: absolute; inset: 0; opacity: 0; cursor: inherit; min-height: 0; }
.file-pick i { font-size: 26px; }
.import-dialog > .field-error { padding: 0 20px; }
.import-summary { font-weight: 650; }
.error-text { color: var(--crimson); }
.table-wrap { overflow: auto; max-height: 50dvh; border: 1px solid var(--line); border-radius: 12px; }
.preview-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.preview-table th, .preview-table td { padding: 8px 10px; border-bottom: 1px solid var(--line); text-align: left; white-space: nowrap; }
.preview-table th { position: sticky; top: 0; background: var(--surface-2); color: var(--text-soft); font-size: 12px; }
.preview-table input { width: 16px; min-height: 16px; height: 16px; padding: 0; }
.preview-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.preview-table tr.duplicate td { color: var(--text-soft); }
.preview-table tr.error-row td { background: var(--crimson-wash); color: var(--crimson); white-space: normal; }
.dup-tag { margin-left: 6px; padding: 1px 6px; border-radius: 6px; background: var(--gold-wash); color: var(--gold); font-size: 11px; }
@media (max-width: 900px) {
  .expense-form { grid-template-columns: 1fr 1fr; }
  .expense-form .note, .expense-form .form-actions { grid-column: 1 / -1; }
  .expense-columns { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .expenses-page { padding-left: 12px; padding-right: 12px; }
  .expense-form, .budget-form { grid-template-columns: minmax(0, 1fr); }
  .form-actions .study-button { flex: 1; }
  .expense-list li { grid-template-columns: auto minmax(0, 1fr) auto; }
  .expense-actions { grid-column: 2 / -1; justify-content: flex-end; }
  .import-dialog footer { flex-direction: column-reverse; align-items: stretch; }
}
@media (prefers-reduced-motion: reduce) { .budget-bar > span { transition: none; } }
</style>
