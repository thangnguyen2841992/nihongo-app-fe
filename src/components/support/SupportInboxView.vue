<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { connectSupportRealtime } from '@/services/supportRealtime'
import {
  closeSupportConversation, getStaffSupportThread, getSupportConversations, sendStaffSupportMessage,
  type SupportConversation, type SupportMessage, type SupportPage, type SupportStatus,
} from '@/services/supportChat'
import type { RealtimeStatus } from '@/services/authenticatedRealtime'
import { refreshStaffSupportSummary } from '@/services/staffSupportNotifications'

const conversations = ref<SupportConversation[]>([])
const selected = ref<SupportConversation | null>(null)
const messages = ref<SupportMessage[]>([])
const filter = ref<'ALL' | SupportStatus>('ALL')
const page = ref(0)
const totalPages = ref(0)
const totalElements = ref(0)
const loadingList = ref(false)
const loadingThread = ref(false)
const sending = ref(false)
const error = ref('')
const draft = ref('')
const live = ref<RealtimeStatus>('connecting')
const messageList = ref<HTMLElement>()
let listRequest = 0
let threadRequest = 0
let stopRealtime: (() => void) | undefined
let disposed = false
const listCache = new Map<string, SupportPage>()

const filters: Array<{ value: 'ALL' | SupportStatus; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: 'WAITING_STAFF', label: 'Chờ hỗ trợ' },
  { value: 'WAITING_USER', label: 'Đã phản hồi' },
  { value: 'RESOLVED', label: 'Đã kết thúc' },
]
const pendingCount = computed(() => conversations.value.filter(row => row.status === 'WAITING_STAFF').length)

const cacheKey = (value: 'ALL' | SupportStatus, targetPage: number) => `${value}:${targetPage}`

function applyList(result: SupportPage, keepSelection: boolean, refreshSelection = true) {
  conversations.value = result.content
  totalPages.value = result.totalPages
  totalElements.value = result.totalElements
  if (!keepSelection) { selected.value = null; messages.value = [] }
  else if (refreshSelection && selected.value) selected.value = result.content.find(row => row.id === selected.value?.id) ?? selected.value
}

async function loadList(keepSelection = true) {
  const requestedFilter = filter.value
  const requestedPage = page.value
  const key = cacheKey(requestedFilter, requestedPage)
  const current = ++listRequest
  const cached = listCache.get(key)
  if (cached) {
    applyList(cached, keepSelection, false)
    loadingList.value = false
  } else {
    loadingList.value = true
    if (!keepSelection) { conversations.value = []; selected.value = null; messages.value = [] }
  }
  try {
    const result = await getSupportConversations(requestedFilter, requestedPage)
    listCache.set(key, result)
    if (current !== listRequest) return
    applyList(result, keepSelection)
    error.value = ''
  } catch { if (current === listRequest) error.value = 'Không tải được danh sách hỗ trợ.' }
  finally { if (current === listRequest) loadingList.value = false }
}

async function prefetchFilterTabs() {
  await Promise.all(filters.filter(item => item.value !== filter.value).map(async item => {
    const key = cacheKey(item.value, 0)
    try {
      const result = await getSupportConversations(item.value, 0)
      if (!disposed) listCache.set(key, result)
    } catch { /* The selected tab still performs its own retry. */ }
  }))
}

async function openConversation(conversation: SupportConversation) {
  selected.value = conversation
  const current = ++threadRequest
  loadingThread.value = true
  try {
    const result = await getStaffSupportThread(conversation.id)
    if (current !== threadRequest) return
    selected.value = result.conversation
    messages.value = result.messages
    const row = conversations.value.find(item => item.id === conversation.id)
    if (row) row.unreadForStaff = 0
    void refreshStaffSupportSummary()
    scrollToLatest()
  } catch { if (current === threadRequest) error.value = 'Không tải được nội dung hội thoại.' }
  finally { if (current === threadRequest) loadingThread.value = false }
}

function scrollToLatest() {
  void nextTick(() => { if (messageList.value) messageList.value.scrollTop = messageList.value.scrollHeight })
}

async function send() {
  const content = draft.value.trim()
  if (!selected.value || !content || sending.value) return
  sending.value = true
  try {
    const result = await sendStaffSupportMessage(selected.value.id, content)
    selected.value = result.conversation
    messages.value = result.messages
    draft.value = ''
    scrollToLatest()
    await loadList()
    void prefetchFilterTabs()
    void refreshStaffSupportSummary()
  } catch { error.value = 'Chưa gửi được phản hồi. Vui lòng thử lại.' }
  finally { sending.value = false }
}

async function closeConversation() {
  if (!selected.value || selected.value.status === 'RESOLVED') return
  try {
    const result = await closeSupportConversation(selected.value.id)
    selected.value = result.conversation
    messages.value = result.messages
    await loadList()
    void prefetchFilterTabs()
    void refreshStaffSupportSummary()
  } catch { error.value = 'Chưa kết thúc được phiên hỗ trợ.' }
}

async function changeFilter() { page.value = 0; selected.value = null; messages.value = []; await loadList(false) }
async function changePage(next: number) { page.value = next; selected.value = null; messages.value = []; await loadList(false) }
function composerKey(event: KeyboardEvent) { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() } }

function statusLabel(status: SupportStatus) {
  return status === 'WAITING_STAFF' ? 'Chờ hỗ trợ' : status === 'WAITING_USER' ? 'Đã phản hồi' : 'Đã kết thúc'
}
function relative(value: string) {
  const date = new Date(value), diff = Date.now() - date.getTime()
  if (diff < 60_000) return 'Vừa xong'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} phút trước`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} giờ trước`
  return date.toLocaleDateString('vi-VN')
}
const time = (value: string) => new Date(value).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })

onMounted(() => {
  void loadList()
  void prefetchFilterTabs()
  stopRealtime = connectSupportRealtime(true, notice => {
    void loadList()
    if (notice) void prefetchFilterTabs()
    if (notice && notice.conversationId === selected.value?.id) void openConversation(selected.value)
  }, value => { live.value = value })
})
onUnmounted(() => { disposed = true; stopRealtime?.(); ++listRequest; ++threadRequest })
</script>

<template>
  <main class="support-workspace">
    <header class="workspace-header">
      <div><span class="eyebrow">CHĂM SÓC HỌC VIÊN</span><h1>Hỗ trợ trực tuyến</h1><p>Tiếp nhận và phản hồi câu hỏi của học viên theo thời gian thực.</p></div>
      <div class="header-status"><span class="live-dot" :class="{ active: live === 'live' }"></span>{{ live === 'live' ? 'Đang nhận tin trực tiếp' : 'Đang kết nối lại' }}</div>
    </header>

    <p v-if="error" class="workspace-error"><i class="bi bi-exclamation-triangle"></i> {{ error }} <button @click="error = ''; loadList()">Thử lại</button></p>
    <section class="inbox-card">
      <aside class="conversation-panel" :class="{ hidden: selected }">
        <div class="list-heading"><div><h2>Hộp thư hỗ trợ</h2><p>{{ totalElements }} hội thoại · {{ pendingCount }} đang chờ trong trang này</p></div><button type="button" title="Làm mới" aria-label="Làm mới danh sách" @click="loadList()"><i class="bi bi-arrow-clockwise"></i></button></div>
        <div class="filter-tabs" role="tablist" aria-label="Lọc hội thoại">
          <button v-for="item in filters" :key="item.value" type="button" :class="{ active: filter === item.value }" @click="filter = item.value; changeFilter()">{{ item.label }}</button>
        </div>
        <div class="conversation-list">
          <div v-if="loadingList && !conversations.length" class="panel-state"><span class="spinner-border spinner-border-sm"></span> Đang tải…</div>
          <div v-else-if="!conversations.length" class="panel-state empty"><i class="bi bi-inbox"></i><strong>Chưa có hội thoại</strong><span>Các câu hỏi mới của học viên sẽ xuất hiện tại đây.</span></div>
          <button v-for="conversation in conversations" :key="conversation.id" type="button" class="conversation-item" :class="{ selected: selected?.id === conversation.id, unread: conversation.unreadForStaff }" @click="openConversation(conversation)">
            <span class="learner-avatar">{{ (conversation.userName || conversation.userEmail || 'H').charAt(0).toUpperCase() }}</span>
            <span class="conversation-copy"><span class="conversation-title"><strong>{{ conversation.userName || 'Học viên' }}</strong><time>{{ relative(conversation.lastMessageAt) }}</time></span><span class="learner-email">{{ conversation.userEmail || `ID: ${conversation.userId}` }}</span><span class="preview">{{ conversation.lastMessagePreview }}</span><span class="status-chip" :class="conversation.status.toLowerCase()">{{ statusLabel(conversation.status) }}</span></span>
            <span v-if="conversation.unreadForStaff" class="count-badge">{{ conversation.unreadForStaff }}</span>
          </button>
        </div>
        <footer v-if="totalPages > 1" class="pagination-bar"><button :disabled="page === 0" @click="changePage(page - 1)"><i class="bi bi-chevron-left"></i></button><span>Trang {{ page + 1 }}/{{ totalPages }}</span><button :disabled="page + 1 >= totalPages" @click="changePage(page + 1)"><i class="bi bi-chevron-right"></i></button></footer>
      </aside>

      <section class="thread-panel" :class="{ visible: selected }">
        <div v-if="!selected" class="thread-empty"><span><i class="bi bi-chat-square-text"></i></span><h2>Chọn một hội thoại</h2><p>Nội dung trao đổi và thông tin học viên sẽ hiển thị tại đây.</p></div>
        <template v-else>
          <header class="thread-header"><button class="back-button" type="button" aria-label="Quay lại danh sách" @click="selected = null; messages = []"><i class="bi bi-arrow-left"></i></button><span class="learner-avatar">{{ (selected.userName || selected.userEmail || 'H').charAt(0).toUpperCase() }}</span><div><h2>{{ selected.userName || 'Học viên' }}</h2><p>{{ selected.userEmail || `ID: ${selected.userId}` }} · <span :class="`text-${selected.status.toLowerCase()}`">{{ statusLabel(selected.status) }}</span></p></div><button v-if="selected.status !== 'RESOLVED'" class="resolve-button" type="button" @click="closeConversation"><i class="bi bi-check2-circle"></i>Kết thúc hỗ trợ</button></header>
          <div ref="messageList" class="thread-messages">
            <div v-if="loadingThread" class="panel-state"><span class="spinner-border spinner-border-sm"></span> Đang tải tin nhắn…</div>
            <article v-for="message in messages" v-else :key="message.id" class="staff-message" :class="message.senderType.toLowerCase()"><div><strong v-if="message.senderType !== 'USER'">{{ message.senderName }}</strong><p>{{ message.content }}</p><time>{{ time(message.createdAt) }}</time></div></article>
          </div>
          <div v-if="selected.status === 'RESOLVED'" class="closed-thread"><i class="bi bi-lock-fill"></i><span><strong>Phiên hỗ trợ đã kết thúc</strong><small>Hội thoại được lưu trong mục Đã kết thúc và không thể nhắn thêm.</small></span></div>
          <form v-else class="reply-box" @submit.prevent="send"><textarea v-model="draft" maxlength="2000" rows="2" placeholder="Nhập phản hồi cho học viên…" aria-label="Nội dung phản hồi" @keydown="composerKey"></textarea><div><span>{{ draft.length }}/2000 · Enter để gửi</span><button type="submit" :disabled="sending || !draft.trim()"><span v-if="sending" class="spinner-border spinner-border-sm"></span><i v-else class="bi bi-send-fill"></i> Gửi phản hồi</button></div></form>
        </template>
      </section>
    </section>
  </main>
</template>

<style scoped>
.support-workspace { max-width: 1500px; margin: 0 auto; color: var(--jade-bright); }.workspace-header { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; margin-bottom: 18px; }.eyebrow { color: var(--jade); font-size: 10px; font-weight: 800; }.workspace-header h1 { margin: 5px 0 6px; font-size: clamp(23px,3vw,32px); font-weight: 780; letter-spacing: -.04em; }.workspace-header p { margin: 0; color: var(--text-soft); font-size: 12px; }.header-status { display: flex; align-items: center; gap: 7px; padding: 9px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--text-soft); font-size: 10px; }.live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--slate-fill); }.live-dot.active { background: var(--moss-fill); box-shadow: 0 0 0 4px #25a97f16; }
.workspace-error { margin: 0 0 12px; padding: 10px 13px; border: 1px solid var(--crimson-line); border-radius: 10px; background: var(--crimson-wash); color: var(--crimson); font-size: 11px; }.workspace-error button { border: 0; background: transparent; color: inherit; font-weight: 700; text-decoration: underline; }.inbox-card { height: calc(100dvh - 195px); min-height: 520px; display: grid; grid-template-columns: minmax(300px,380px) 1fr; overflow: hidden; border: 1px solid var(--line); border-radius: 18px; background: var(--surface); box-shadow: 0 8px 30px rgb(0 0 0 / 13%); }.conversation-panel { display: flex; min-width: 0; flex-direction: column; border-right: 1px solid var(--line); }.list-heading { display: flex; justify-content: space-between; align-items: center; padding: 16px 17px 12px; }.list-heading h2 { margin: 0; font-size: 15px; }.list-heading p { margin: 4px 0 0; color: var(--text-soft); font-size: 9px; }.list-heading button,.pagination-bar button { display: grid; place-items: center; width: 31px; height: 31px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); color: var(--text-soft); }.filter-tabs { display: flex; gap: 5px; padding: 0 12px 11px; overflow-x: auto; }.filter-tabs button { white-space: nowrap; border: 0; border-radius: 8px; padding: 7px 9px; background: var(--surface-2); color: var(--text-soft); font-size: 9px; }.filter-tabs button.active { background: var(--jade-wash); color: var(--jade); font-weight: 700; }.conversation-list { flex: 1; min-height: 0; overflow-y: auto; }.conversation-item { position: relative; width: 100%; display: flex; align-items: flex-start; gap: 10px; border: 0; border-top: 1px solid var(--line); padding: 13px 12px; background: var(--surface); color: inherit; text-align: left; cursor: pointer; }.conversation-item:hover,.conversation-item.selected { background: var(--surface-2); }.conversation-item.unread { background: var(--surface-2); }.learner-avatar { display: grid; place-items: center; width: 38px; height: 38px; flex-shrink: 0; border-radius: 13px; background: linear-gradient(145deg,var(--jade-wash),var(--jade-wash)); color: var(--jade); font-size: 14px; font-weight: 800; }.conversation-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }.conversation-title { display: flex; justify-content: space-between; gap: 6px; }.conversation-title strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; }.conversation-title time { flex-shrink: 0; color: var(--text-soft); font-size: 8px; }.learner-email,.preview { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-soft); font-size: 9px; }.preview { color: var(--text-soft); font-size: 10px; }.status-chip { align-self: flex-start; margin-top: 3px; border-radius: 999px; padding: 3px 7px; background: var(--surface-3); color: var(--text-soft); font-size: 8px; }.status-chip.waiting_staff { background: var(--gold-wash); color: var(--gold); }.status-chip.waiting_user { background: var(--jade-wash); color: var(--jade); }.status-chip.resolved { background: var(--moss-wash); color: var(--moss); }.count-badge { display: grid; place-items: center; min-width: 19px; height: 19px; border-radius: 999px; padding: 0 4px; background: var(--jade-fill); color: var(--on-jade); font-size: 8px; }.pagination-bar { display: flex; justify-content: center; align-items: center; gap: 12px; padding: 8px; border-top: 1px solid var(--line); color: var(--text-soft); font-size: 9px; }.pagination-bar button { width: 27px; height: 27px; }.pagination-bar button:disabled { opacity: .4; }
.thread-panel { min-width: 0; display: flex; flex-direction: column; }.thread-empty,.panel-state { height: 100%; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--text-soft); text-align: center; font-size: 10px; }.thread-empty > span { display: grid; place-items: center; width: 70px; height: 70px; border-radius: 23px; background: var(--jade-wash); color: var(--jade); font-size: 28px; }.thread-empty h2 { margin: 6px 0 0; color: var(--text-body); font-size: 16px; }.thread-empty p { margin: 0; }.panel-state.empty i { font-size: 28px; }.panel-state.empty strong { color: var(--text-soft); }.thread-header { display: flex; align-items: center; gap: 11px; padding: 14px 16px; border-bottom: 1px solid var(--line); }.thread-header > div { flex: 1; min-width: 0; }.thread-header h2 { margin: 0; font-size: 13px; }.thread-header p { margin: 4px 0 0; color: var(--text-soft); font-size: 9px; }.text-waiting_staff { color: var(--gold); }.text-waiting_user { color: var(--jade); }.text-resolved { color: var(--moss); }.resolve-button { border: 1px solid var(--line); border-radius: 9px; padding: 8px 10px; background: var(--surface); color: var(--text-soft); font-size: 9px; }.resolve-button i { margin-right: 5px; color: var(--moss); }.back-button { display: none; }.thread-messages { flex: 1; min-height: 0; overflow-y: auto; padding: 18px; background: var(--surface-2); }.staff-message { display: flex; margin: 8px 0; }.staff-message.staff { justify-content: flex-end; }.staff-message > div { max-width: 75%; border: 1px solid var(--line); border-radius: 5px 14px 14px; padding: 10px 12px 7px; background: var(--surface); box-shadow: 0 2px 8px rgb(0 0 0 / 11%); }.staff-message.staff > div { border-color: var(--jade); border-radius: 14px 14px 5px; background: var(--jade-fill); color: var(--on-jade); }.staff-message.auto > div { background: var(--jade-wash); border-color: var(--jade-line); }.staff-message strong { display: block; margin-bottom: 4px; color: var(--jade); font-size: 9px; }.staff-message p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 11px; line-height: 1.55; }.staff-message time { display: block; margin-top: 5px; text-align: right; color: var(--text-soft); font-size: 8px; }.staff-message.staff time { color: var(--jade-bright); }.reply-box { padding: 12px 15px; border-top: 1px solid var(--line); }.reply-box textarea { width: 100%; resize: none; border: 1px solid var(--line); border-radius: 11px; padding: 10px 11px; color: var(--text-strong); font: inherit; font-size: 11px; }.reply-box textarea:focus { outline: 2px solid var(--jade-line); border-color: var(--jade); }.reply-box > div { display: flex; align-items: center; justify-content: space-between; margin-top: 7px; }.reply-box span { color: var(--text-soft); font-size: 8px; }.reply-box button { border: 0; border-radius: 9px; padding: 8px 12px; background: var(--jade-fill); color: var(--on-jade); font-size: 9px; font-weight: 700; }.reply-box button:disabled { opacity: .45; }
.closed-thread { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-top: 1px solid var(--moss-line); background: var(--surface-2); color: var(--moss); }.closed-thread > i { font-size: 17px; }.closed-thread span { display: flex; flex-direction: column; gap: 3px; }.closed-thread strong { font-size: 10px; }.closed-thread small { color: var(--text-soft); font-size: 8px; }
button { cursor: pointer; }button:focus-visible,textarea:focus-visible { outline: 2px solid var(--jade); outline-offset: 2px; }
@media(max-width:900px) { .workspace-header { align-items: flex-start; flex-direction: column; }.inbox-card { height: calc(100dvh - 235px); grid-template-columns: minmax(270px,340px) 1fr; } }
@media(max-width:680px) { .support-workspace { margin: -5px; }.workspace-header p { display: none; }.header-status { position: absolute; right: 12px; }.inbox-card { height: calc(100dvh - 170px); min-height: 480px; display: block; }.conversation-panel,.thread-panel { height: 100%; }.conversation-panel.hidden { display: none; }.thread-panel:not(.visible) { display: none; }.back-button { display: grid; place-items: center; width: 32px; height: 32px; flex-shrink: 0; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); color: var(--text-soft); }.resolve-button { padding: 8px; }.thread-header .learner-avatar { display: none; }.staff-message > div { max-width: 88%; } }
</style>
