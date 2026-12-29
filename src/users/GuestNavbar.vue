<script setup lang="ts">
import HeaderClock from '@/components/common/HeaderClock.vue'
import BrandLogo from '@/components/common/BrandLogo.vue'

defineProps<{ isOpen: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <nav class="guest-navbar" aria-label="Điều hướng chính">
    <button class="menu-toggle" type="button" aria-label="Mở hoặc đóng menu"
      aria-controls="guest-sidebar" :aria-expanded="isOpen" @click="emit('toggle')">
      <i class="bi" :class="isOpen ? 'bi-x-lg' : 'bi-list'" aria-hidden="true"></i>
    </button>
    <RouterLink to="/courses" class="brand" aria-label="NihongoApp — Trang chủ">
      <BrandLogo />
    </RouterLink>
    <div class="guest-actions">
      <HeaderClock />
      <RouterLink to="/login" class="login-link">Đăng nhập</RouterLink>
      <RouterLink to="/register" class="register-link">Đăng ký</RouterLink>
    </div>
  </nav>
</template>

<style scoped>
.guest-navbar { position: fixed; top: 0; left: 0; width: 100%; height: 64px; display: flex; align-items: center; padding: 0 24px; background: var(--surface); border-bottom: 1px solid var(--line); z-index: 1000; box-shadow: 0 2px 12px rgb(0 0 0 / 12%); }
.brand { display: flex; align-items: center; flex-shrink: 0; text-decoration: none; white-space: nowrap; }
.guest-actions { margin-left: auto; display: flex; align-items: center; gap: 10px; }
.guest-actions a { display: inline-flex; align-items: center; justify-content: center; min-height: 36px; padding: 7px 14px; border: 1px solid var(--jade); border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none; white-space: nowrap; transition: background .15s, color .15s; }
.login-link { color: var(--jade); background: var(--surface); }
.login-link:hover { background: var(--surface-2); }
.register-link { background: var(--jade-fill); color: var(--on-jade); }
.register-link:hover { background: var(--jade-fill-hover); }
.menu-toggle { display: none; align-items: center; justify-content: center; flex-shrink: 0; width: 36px; height: 36px; margin-right: 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface-2); color: var(--jade-bright); font-size: 22px; }
a:focus-visible, button:focus-visible { outline: 2px solid var(--crimson); outline-offset: 3px; }
@media (max-width: 768px) { .menu-toggle { display: flex; } }
@media (max-width: 480px) { .guest-navbar { padding: 0 12px; } .guest-actions { gap: 6px; } .guest-actions a { padding: 7px 9px; font-size: var(--learn-text-xs); } }
@media (max-width: 430px) { .brand :deep(.logo-type) { display: none; } }
@media (max-width: 360px) { .guest-navbar { padding: 0 8px; } .guest-actions .login-link { display: none; } }
@media (prefers-reduced-motion: reduce) { .guest-actions a { transition: none; } }
</style>
<style scoped src="./userNavbarTheme.css"></style>
