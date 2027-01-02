<script setup lang="ts">

import {computed, ref, watch, onMounted, onUnmounted} from "vue"
import { getWallet, formatMoney } from '@/services/walletApi'
import { getUserProfile, type UserProfile } from '@/services/userProfile'
import HeaderClock from '@/components/common/HeaderClock.vue'
import NotificationBell from '@/components/common/NotificationBell.vue'
import BrandLogo from '@/components/common/BrandLogo.vue'
import NavbarPlanTicker from '@/components/common/NavbarPlanTicker.vue'
import GameStatusChip from '@/components/game/GameStatusChip.vue'
import { frameClass, frameRealm, gameToday } from '@/api/game'
import RealmFrame from '@/components/game/RealmFrame.vue'
import {useRouter} from "vue-router"
import {logout} from "@/services/authState.ts"
import { openJapaneseAiPopup } from '@/services/japaneseAiPopup'


const props = defineProps<{
  isLoggedIn: boolean
  name?: string
  email?: string
  role?: string
  sidebarOpen?: boolean
  hasSidebar?: boolean
}>()

const emit = defineEmits(["toggle"])

const router = useRouter()
const balance = ref<number | null>(null)
const balanceLoading = ref(false)
const avatarRealm = computed(() => frameRealm(gameToday.value))
const accountOpen = ref(false)
const accountDropdown = ref<HTMLElement | null>(null)
const profile = ref<UserProfile | null>(null)
const profileLoading = ref(false)
const profileError = ref('')
const profileFieldStatus = computed(() => profile.value ? 'Chưa cập nhật' : profileLoading.value ? 'Đang tải…' : 'Chưa tải được')
let profileRequest: AbortController | null = null
let balanceRequest = 0
let disposed = false
const closeAccountOnOutsideClick = (event: PointerEvent) => {
  if (!accountDropdown.value?.contains(event.target as Node)) accountOpen.value = false
}
async function loadProfile() {
  const email = props.email?.trim()
  if (!email) return
  profileRequest?.abort()
  const controller = new AbortController()
  profileRequest = controller
  profileLoading.value = true
  profileError.value = ''
  try {
    const result = await getUserProfile(email, controller.signal)
    if (!controller.signal.aborted && !disposed) profile.value = result
  } catch {
    if (!controller.signal.aborted && !disposed) profileError.value = 'Không tải được thông tin bổ sung.'
  } finally {
    if (profileRequest === controller) {
      profileRequest = null
      if (!disposed) profileLoading.value = false
    }
  }
}
function toggleAccount() {
  accountOpen.value = !accountOpen.value
  if (accountOpen.value && !profile.value && !profileLoading.value) void loadProfile()
}
// Returning to the tab refreshes the balance at most every 30 seconds; wallet changes made in the app
// ("wallet:changed") and realtime deposit notices still refresh immediately.
let balanceLoadedAt = 0
function refreshBalanceOnReturn() { if (Date.now() - balanceLoadedAt >= 30_000) void refreshBalance() }
async function refreshBalance() {
  balanceLoadedAt = Date.now()
  const request = ++balanceRequest
  if (!props.isLoggedIn || !props.email || disposed) return
  balanceLoading.value = true
  try {
    const wallet = await getWallet()
    if (request === balanceRequest && !disposed) balance.value = wallet.balance
  } catch {
    if (request === balanceRequest && !disposed) balance.value = null
  } finally {
    if (request === balanceRequest && !disposed) balanceLoading.value = false
  }
}
watch(() => [props.isLoggedIn, props.email], () => {
  profileRequest?.abort()
  profile.value = null
  profileError.value = ''
  profileLoading.value = false
  accountOpen.value = false
  balance.value = null
  balanceLoading.value = false
  void refreshBalance()
}, { immediate: true })
onMounted(() => {
  document.addEventListener('pointerdown', closeAccountOnOutsideClick)
  window.addEventListener('wallet:changed', refreshBalance)
  window.addEventListener('focus', refreshBalanceOnReturn)
})
onUnmounted(() => {
  disposed = true
  profileRequest?.abort()
  document.removeEventListener('pointerdown', closeAccountOnOutsideClick)
  ++balanceRequest
  window.removeEventListener('wallet:changed', refreshBalance)
  window.removeEventListener('focus', refreshBalanceOnReturn)
})

/* =========================
   LOGOUT
========================= */

const handleLogout = async () => {
  accountOpen.value = false
  profileRequest?.abort()

  try {

    await logout()

    await router.replace("/login")

  } catch (e) {

    console.error(
      "Logout error",
      e
    )

  }
}


/* =========================
   AI SEARCH
========================= */

const searchKeyword = ref("")

const searchLoading = ref(false)

const handleSearch = async () => {

  const keyword =
    searchKeyword.value.trim()

  if (
    !keyword ||
    searchLoading.value
  ) {
    return
  }

  try {

    searchLoading.value = true

    openJapaneseAiPopup(keyword)
    searchKeyword.value = ''

  } catch (e) {

    console.error(
      "Japanese AI search error:",
      e
    )

  } finally {

    searchLoading.value = false

  }
}


/* =========================
   WALLET
========================= */

const goToWallet = () => {

  router.push("/wallet")

}

</script>


<template>

  <nav class="navbar-custom">

    <!-- MOBILE SIDEBAR -->

    <button
      v-if="hasSidebar !== false"
      type="button"
      class="mobile-menu-btn"
      :aria-label="sidebarOpen ? 'Đóng menu học tập' : 'Mở menu học tập'"
      :aria-expanded="Boolean(sidebarOpen)"
      aria-controls="user-sidebar"
      @click="emit('toggle')"
    >
      <i class="bi" :class="sidebarOpen ? 'bi-chevron-double-left' : 'bi-list'" aria-hidden="true"></i>
    </button>


    <!-- BRAND -->

    <RouterLink
      class="brand"
      to="/"
      aria-label="NihongoApp — Trang chủ"
    >
      <BrandLogo />
    </RouterLink>


    <!-- AI SEARCH -->

    <form
      class="ai-search"
      @submit.prevent="handleSearch"
    >

      <span class="search-icon">
        <i class="bi bi-search" aria-hidden="true"></i>
      </span>

      <input
        v-model="searchKeyword"
        type="text"
        placeholder="Tra cứu tiếng Nhật / tiếng Việt..."
        maxlength="2000"
        aria-label="Tìm kiếm AI"
        :disabled="searchLoading"
      />

      <button
        v-if="searchKeyword"
        type="button"
        class="search-clear"
        @click="searchKeyword = ''"
      >
        ×
      </button>

      <button
        type="submit"
        class="search-ai-btn"
        :disabled="
          searchLoading ||
          !searchKeyword.trim()
        "
      >

        <span
          v-if="searchLoading"
        >
          ...
        </span>

        <span v-else>
          AI
        </span>

      </button>

    </form>

    <!-- Nhắc mục tiêu hôm nay: chữ đỏ chạy, bấm vào để học bài còn thiếu -->
    <NavbarPlanTicker v-if="(role || '').replace(/^ROLE_/, '') === 'USER'" />

    <!-- RIGHT -->

    <div class="ms-auto">

      <!-- LOGGED IN -->

      <div
        v-if="isLoggedIn"
        class="navbar-right"
      >

        <RouterLink v-if="role === 'ADMIN'" to="/admin/dashboard" class="workspace-switch" aria-label="Về giao diện Admin">
          <i class="bi bi-shield-check" aria-hidden="true"></i><span>Admin</span>
        </RouterLink>
        <RouterLink v-if="role === 'ADMIN'" to="/staff" class="workspace-switch" aria-label="Về giao diện Staff">
          <i class="bi bi-person-workspace" aria-hidden="true"></i><span>Staff</span>
        </RouterLink>


        <HeaderClock />

        <GameStatusChip v-if="(role || '').replace(/^ROLE_/, '') === 'USER'" />

        <NotificationBell />

        <!-- WALLET -->

        <button
          type="button"
          class="wallet-btn"
          @click="goToWallet"
        >

          <span class="wallet-icon">
            <i class="bi bi-wallet2" aria-hidden="true"></i>
          </span>

          <div class="wallet-info">

            <span class="wallet-label">
              Ví của tôi
            </span>

            <span class="wallet-balance" aria-live="polite">
              {{ balance !== null ? formatMoney(balance) : balanceLoading ? 'Đang tải…' : 'Chưa tải được số dư' }}
            </span>

          </div>

        </button>


        <!-- USER -->

        <div ref="accountDropdown" class="account-dropdown" @keydown.esc="accountOpen = false">
          <button
            type="button"
            class="account-trigger"
            aria-controls="user-account-panel"
            :aria-expanded="accountOpen"
            @click="toggleAccount"
          >
            <span class="avatar" :class="[frameClass(gameToday?.frame), { 'realm-framed': avatarRealm }]" aria-hidden="true">{{ (name || email || 'U').charAt(0).toUpperCase() }}<RealmFrame v-if="avatarRealm" :realm="avatarRealm.index" :stage="avatarRealm.stage" :size="32" /></span>
            <span class="user-detail">
              <span class="user-name">{{ name || 'Người dùng' }}</span>
              <span class="user-email">{{ email }}</span>
            </span>
            <i class="bi bi-chevron-down account-chevron" aria-hidden="true"></i>
          </button>

          <section v-if="accountOpen" id="user-account-panel" class="account-panel" aria-label="Thông tin tài khoản">
            <div class="account-panel-header">
              <span class="account-panel-avatar" :class="[frameClass(gameToday?.frame), { 'realm-framed': avatarRealm }]" aria-hidden="true">{{ (name || email || 'U').charAt(0).toUpperCase() }}<RealmFrame v-if="avatarRealm" :realm="avatarRealm.index" :stage="avatarRealm.stage" :size="46" /></span>
              <div>
                <strong>{{ profile?.fullName || name || 'Người dùng' }}</strong>
                <span>{{ email }}</span>
              </div>
            </div>
            <dl class="account-details">
              <div><dt>Họ và tên</dt><dd>{{ profile?.fullName || name || 'Chưa cập nhật' }}</dd></div>
              <div><dt>Email</dt><dd>{{ profile?.email || email || 'Chưa cập nhật' }}</dd></div>
              <div><dt>Số điện thoại</dt><dd>{{ profile?.phoneNumber || profileFieldStatus }}</dd></div>
              <div><dt>Địa chỉ</dt><dd>{{ profile?.address || profileFieldStatus }}</dd></div>
            </dl>
            <p v-if="profileLoading" class="account-status" role="status">Đang tải thông tin bổ sung...</p>
            <p v-if="profileError" class="account-status account-error" role="alert">
              {{ profileError }} <button type="button" @click="loadProfile">Thử lại</button>
            </p>
            <div class="account-actions">
              <button type="button" class="account-logout" @click="handleLogout">
                <i class="bi bi-box-arrow-right" aria-hidden="true"></i> Đăng xuất
              </button>
            </div>
          </section>
        </div>

      </div>


      <!-- NOT LOGGED IN -->

      <div v-else>

        <button
          type="button"
          @click="
            router.push('/login')
          "
          class="
            btn
            btn-outline-primary
            btn-sm
            me-2
          "
        >
          Đăng nhập
        </button>

        <button
          type="button"
          @click="
            router.push('/register')
          "
          class="
            btn
            btn-primary
            btn-sm
          "
        >
          Đăng ký
        </button>

      </div>

    </div>

  </nav>

</template>


<style scoped>

.navbar-custom {

  position: fixed;

  top: 0;
  left: 0;

  width: 100%;
  height: 64px;

  display: flex;
  align-items: center;

  padding: 0 24px;

  background: var(--surface);

  border-bottom: 1px solid var(--line);

  z-index: 1000;

  box-shadow: 0 2px 12px rgb(0 0 0 / 12%);
}
.mobile-menu-btn { display: grid; place-items: center; width: 40px; height: 40px; flex-shrink: 0; margin-right: 10px; border: 1px solid var(--line-strong); border-radius: 11px; background: rgb(var(--surface-rgb) / 56%); color: var(--text-soft); font-size: 22px; }
.mobile-menu-btn:hover { background: var(--surface-3); }
.ai-search,.ai-search input{min-width:0}
.navbar-custom>.ms-auto{flex-shrink:0}


.brand {
  text-decoration: none;
  flex-shrink: 0;

  font-size: 22px;

  font-weight: 700;

  color: var(--jade);

  cursor: pointer;

  white-space: nowrap;
}


.navbar-right {

  display: flex;

  align-items: center;

  gap: 18px;
}

.workspace-switch { display: inline-flex; align-items: center; gap: 6px; padding: 8px 11px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--surface-2); color: var(--text-soft); font-size: 13px; font-weight: 700; text-decoration: none; white-space: nowrap; }
.workspace-switch:hover, .workspace-switch.router-link-active { background: var(--surface-3); color: var(--jade); }
@media (max-width: 1000px) { .workspace-switch span { display: none; } .workspace-switch { padding: 8px 10px; } }


/* =========================
   NOTIFICATION
========================= */

.notification-wrapper {

  position: relative;
}


.notification-btn {

  position: relative;

  width: 42px;
  height: 42px;

  border: none;

  border-radius: 50%;

  background: var(--surface-2);

  font-size: 20px;

  cursor: pointer;

  transition: .2s;
}


.notification-btn:hover {

  background: var(--surface-3);

}


.notification-badge {

  position: absolute;

  top: -4px;
  right: -4px;

  min-width: 20px;
  height: 20px;

  border-radius: 999px;

  background: var(--crimson-fill);

  color: var(--text-strong);

  font-size: var(--learn-text-xs);

  font-weight: 700;

  display: flex;

  align-items: center;

  justify-content: center;
}


.notification-dropdown {

  position: absolute;

  top: 52px;
  right: 0;

  width: 320px;

  background: var(--surface);

  border-radius: 16px;

  overflow: hidden;

  box-shadow: 0 10px 30px rgb(0 0 0 / 45%);
}


.notification-title {

  padding: 14px 16px;

  font-weight: 700;

  border-bottom: 1px solid var(--line);
}


.notification-item {

  padding: 14px 16px;

  cursor: pointer;
}


.notification-item:hover {

  background: var(--surface-2);

}


/* =========================
   WALLET
========================= */

.wallet-btn {

  display: flex;

  align-items: center;

  gap: 9px;

  border: 1px solid var(--line);

  background: var(--surface-2);

  border-radius: 12px;

  padding: 6px 12px;

  cursor: pointer;

  transition: .2s;

  text-align: left;
}


.wallet-btn:hover {

  background: var(--surface-2);

  border-color: var(--jade-line);

}


.wallet-icon {

  width: 34px;
  height: 34px;

  display: flex;

  align-items: center;

  justify-content: center;

  border-radius: 9px;

  background: var(--jade-wash);

  font-size: 18px;
}


.wallet-info {

  display: flex;

  flex-direction: column;

  line-height: 1.15;
}


.wallet-label {

  font-size: 13px;

  font-weight: 700;

  color: var(--text-strong);
}


.wallet-balance {

  font-size: var(--learn-text-xs);

  color: var(--text-soft);

}


/* =========================
   USER
========================= */

.account-dropdown { position: relative; }

.account-trigger {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 4px 9px 4px 5px;
  border: 1px solid transparent;
  border-radius: 14px;
  background: transparent;
  color: var(--text-body);
  cursor: pointer;
  text-align: left;
}
.account-trigger:hover, .account-trigger[aria-expanded="true"] { background: rgb(var(--surface-rgb) / 66%); border-color: var(--line-strong); }
.account-trigger:focus-visible, .account-panel button:focus-visible { outline: 2px solid var(--line-strong); outline-offset: 2px; }
.account-chevron { font-size: 12px; color: var(--text-soft); transition: transform .18s; }
.account-trigger[aria-expanded="true"] .account-chevron { transform: rotate(180deg); }


.avatar {

  width: 42px;
  height: 42px;

  border-radius: 50%;

  background: linear-gradient(
    135deg,
    var(--jade-fill),
    var(--jade-fill)
  );

  color: var(--on-jade);

  font-weight: 700;

  display: flex;

  align-items: center;

  justify-content: center;
}


.user-detail {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}


.user-name {

  font-weight: 700;

}


.user-email {

  font-size: 12px;

  color: var(--text-soft);
}


.account-panel {
  position: absolute;
  top: calc(100% + 12px);
  right: 0;
  width: min(340px, calc(100vw - 24px));
  max-height: calc(100dvh - 80px);
  overflow-y: auto;
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 18px;
  background: var(--surface);
  box-shadow: 0 18px 48px rgb(0 0 0 / 51%);
  color: var(--text-body);
  z-index: 1010;
}
.account-panel-header { display: flex; align-items: center; gap: 12px; padding-bottom: 15px; border-bottom: 1px solid var(--line); }
.account-panel-header > div { display: flex; flex-direction: column; min-width: 0; gap: 3px; overflow-wrap: anywhere; }
.account-panel-header strong { font-size: 15px; }
.account-panel-header span { font-size: 12px; color: var(--text-soft); }
.account-panel .account-panel-avatar { display: grid; place-items: center; flex: 0 0 46px; height: 46px; border-radius: 50%; background: var(--jade-fill); color: var(--on-jade); font-weight: 700; }
.account-details { margin: 15px 0 0; }
.account-details > div { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 10px; margin: 0 0 12px; font-size: 13px; }
.account-details dt { color: var(--text-soft); font-weight: 500; }
.account-details dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.account-status { margin: 8px 0; color: var(--text-soft); font-size: 12px; }
.account-error { color: var(--crimson); }
.account-error button { padding: 0; border: 0; background: none; color: var(--jade); font-weight: 700; cursor: pointer; }
.account-actions { padding-top: 12px; border-top: 1px solid var(--line); }
.account-logout { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 9px 12px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--surface); color: var(--text-body); font-weight: 700; cursor: pointer; }
.account-logout:hover { border-color: var(--crimson-line); background: var(--crimson-wash); color: var(--crimson); }


/* =========================
   AI SEARCH
========================= */

.ai-search {

  position: relative;

  display: flex;

  align-items: center;

  width: 360px;

  margin-left: 40px;
}


.ai-search input {

  width: 100%;

  height: 42px;

  padding: 0 75px 0 40px;

  border: 1px solid var(--line);

  border-radius: 12px;

  background: var(--surface-2);

  outline: none;

  font-size: 14px;

  transition: .2s;
}


.ai-search input:focus {

  background: var(--surface);

  border-color: var(--jade);

  box-shadow: 0 0 0 3px rgb(var(--jade-rgb) / 10%);
}


.search-icon {

  position: absolute;

  left: 14px;

  z-index: 2;

  font-size: 15px;
}


.search-clear {

  position: absolute;

  right: 48px;

  width: 25px;
  height: 25px;

  border: none;

  border-radius: 50%;

  background: transparent;

  color: var(--text-soft);

  cursor: pointer;
}


.search-ai-btn {

  position: absolute;

  right: 5px;

  height: 32px;

  padding: 0 10px;

  border: none;

  border-radius: 8px;

  background: var(--jade-fill);

  color: var(--on-jade);

  font-size: 12px;

  font-weight: 700;

  cursor: pointer;
}


.search-ai-btn:disabled {

  opacity: .5;

  cursor: not-allowed;

}


/* =========================
   MOBILE
========================= */

@media (max-width: 1000px) {

  .ai-search {

    width: 280px;

    margin-left: 20px;
  }

}


@media (max-width: 1200px) {

  .user-detail {

    display: none;
  }

}


@media (max-width: 768px) {

  .navbar-custom { padding: 0 12px; }
  .navbar-right { gap: 8px; }
  .brand :deep(.logo-type) { display: none; }

  .ai-search {

    display: none;
  }

  .wallet-info {

    display: none;
  }

  .wallet-btn {

    width: 42px;
    height: 42px;

    padding: 0;

    justify-content: center;

    border-radius: 50%;
  }

  .user-email {

    display: none;
  }

  .account-trigger { gap: 5px; padding: 4px; }
  .account-chevron { display: none; }
  .avatar { width: 38px; height: 38px; }

}

/* The realm's frame is twice the avatar: kept inside the 64px header. */
.avatar.realm-framed { flex: none; width: 32px; height: 32px; margin: 0 14px; font-size: 14px; }
.account-panel .account-panel-avatar.realm-framed { margin: 18px 20px; }

/* Room for the clock. */
.navbar-custom > .ms-auto { padding-left: 14px; }
@media (max-width: 1000px) { .wallet-info { display: none; } }
@media (max-width: 900px) { .ai-search { display: none; } }
@media (max-width: 480px) { .navbar-custom > .ms-auto { padding-left: 0; } .navbar-right { gap: 6px; } }
@media (max-width: 385px) { .brand { display: none; } }

</style>
<style scoped src="./userNavbarTheme.css"></style>
