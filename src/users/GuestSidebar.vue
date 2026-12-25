<script setup lang="ts">
defineProps<{ isOpen: boolean }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <aside id="guest-sidebar" class="learning-sidebar guest-sidebar" :class="{ open: isOpen }" aria-label="Menu học tập" @keydown.esc="emit('close')">
    <div class="sidebar-heading">
      <span>Học tập</span>
      <button class="close-menu" type="button" aria-label="Đóng menu" @click="emit('close')"><i class="bi bi-chevron-double-left" aria-hidden="true"></i></button>
    </div>
    <nav aria-label="Điều hướng học tập">
      <RouterLink to="/courses" class="learning-link" @click="emit('close')">
        <i class="bi bi-compass" aria-hidden="true"></i><span>Khám phá khóa học</span>
      </RouterLink>
    </nav>
    <section class="guest-features" aria-label="Học gì ở Nihongo">
      <p class="features-title">Học gì ở Nihongo</p>
      <ul>
        <li><i class="bi bi-journals" aria-hidden="true"></i><span>Giáo trình theo cấp độ N5–N1, đọc kèm ngữ pháp và ví dụ</span></li>
        <li><i class="bi bi-volume-up" aria-hidden="true"></i><span>Nghe phát âm mẫu và luyện nói theo từng câu</span></li>
        <li><i class="bi bi-arrow-repeat" aria-hidden="true"></i><span>Ôn tập theo lịch, luyện lại đúng câu bạn làm sai</span></li>
      </ul>
    </section>
    <div class="guest-account">
      <div class="account-icon" aria-hidden="true"><i class="bi bi-person-circle"></i></div>
      <h2>Chào mừng đến Nihongo</h2>
      <p>Đăng nhập để đăng ký khóa học và theo dõi tiến độ học tập.</p>
      <RouterLink to="/login" class="account-login" @click="emit('close')">Đăng nhập</RouterLink>
      <RouterLink to="/register" class="account-register" @click="emit('close')">Tạo tài khoản miễn phí</RouterLink>
    </div>
  </aside>
  <button v-if="isOpen" class="sidebar-overlay guest-overlay" type="button" aria-label="Đóng menu" @click="emit('close')"></button>
</template>

<style scoped src="./learningSidebar.css"></style>
<style scoped>
.guest-sidebar { display: flex; flex-direction: column; }
.guest-features { margin: 18px 4px 16px; padding-top: 14px; border-top: 1px solid var(--line-strong); }
.features-title { margin: 0 0 10px 6px; color: var(--text-soft); font-size: var(--learn-text-xs); font-weight: 650; letter-spacing: .04em; }
.guest-features ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.guest-features li { display: flex; gap: 10px; align-items: flex-start; padding: 0 6px; color: var(--text-soft); font-size: var(--learn-text-sm); line-height: 1.55; }
.guest-features i { flex: none; color: var(--text-soft); font-size: 15px; line-height: 1.4; }
.guest-account { margin-top: auto; padding: 18px 12px 12px; border: 1px solid var(--line-strong); border-radius: 14px; background: linear-gradient(140deg, rgb(var(--surface-rgb) / 69%), rgb(var(--surface-rgb) / 50%)); }
.account-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--surface-3); color: var(--text-soft); font-size: 24px; margin-bottom: 12px; }
.guest-account h2 { font-size: 12px; font-weight: 650; color: var(--text-body); line-height: 1.6; margin: 0 0 8px; }
.guest-account p { color: var(--text-soft); font-size: var(--learn-text-xs); line-height: 1.8; margin: 0 0 16px; }
.guest-account a { display: block; border-radius: 9px; padding: 10px 8px; text-align: center; font-size: 12px; font-weight: 600; text-decoration: none; }
.account-login { color: var(--text-strong); background: linear-gradient(110deg, var(--slate-fill), var(--slate-fill)); box-shadow: 0 3px 12px rgb(var(--jade-rgb) / 8%); }
.account-login:hover { background: var(--slate-fill); }
.account-register { margin-top: 4px; color: var(--text-soft); }
.account-register:hover { color: var(--text-body); background: var(--surface-3); }
</style>
