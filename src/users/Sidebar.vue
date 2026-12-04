<script setup lang="ts">
import { reactive, useId, watch } from 'vue'
import { useRoute } from 'vue-router'
import AccountMenu from '@/components/common/AccountMenu.vue'
import SidebarResizer from '@/components/common/SidebarResizer.vue'
import SidebarMyCourses from './SidebarMyCourses.vue'
import StudyPlanPanel from './StudyPlanPanel.vue'
import { navigationItemActive, userNavigationGroups } from '@/services/userNavigation'
defineProps<{ isOpen: boolean }>()
const emit = defineEmits<{ close: []; navigate: [] }>()
const route = useRoute(), menuId = useId()
const expanded = reactive<Record<string, boolean>>({ study: route.path === '/' })
const groupActive = (id: string) => userNavigationGroups.find(group => group.id === id)?.items.some(item => navigationItemActive(item, route.path)) || false
watch(() => route.path, () => {
  for (const group of userNavigationGroups) if (groupActive(group.id)) expanded[group.id] = true
}, { immediate: true })
</script>

<template>
  <aside id="user-sidebar" class="learning-sidebar user-sidebar" :class="{ open: isOpen }" aria-label="Menu học tập" @keydown.esc="emit('close')">
    <nav aria-label="Điều hướng học tập">
      <!-- "Học hôm nay" and the collapse button share the first row. -->
      <div class="home-row">
        <RouterLink to="/" class="learning-link home-link" active-class="" exact-active-class="selected" @click="emit('navigate')"><i class="bi bi-house-heart" aria-hidden="true"></i><span>Học hôm nay</span></RouterLink>
        <button type="button" class="close-menu" aria-label="Đóng menu" @click="emit('close')"><i class="bi bi-chevron-double-left" aria-hidden="true"></i></button>
      </div>
      <StudyPlanPanel @navigate="emit('navigate')" />
      <div class="sidebar-groups">
        <section v-for="group in userNavigationGroups" :key="group.id" class="menu-group">
          <button type="button" class="menu-parent" :class="{ selected: groupActive(group.id) }" :aria-expanded="Boolean(expanded[group.id])" :aria-controls="`${menuId}-${group.id}`" @click="expanded[group.id] = !expanded[group.id]">
            <i class="bi group-icon" :class="group.icon" aria-hidden="true"></i><span>{{ group.label }}</span><i class="bi menu-chevron" :class="expanded[group.id] ? 'bi-chevron-down' : 'bi-chevron-right'" aria-hidden="true"></i>
          </button>
          <ul v-show="expanded[group.id]" :id="`${menuId}-${group.id}`" class="menu-children">
            <li v-for="item in group.items" :key="item.to"><RouterLink :to="item.to" class="menu-child" :class="{ selected: navigationItemActive(item, route.path) }" @click="emit('navigate')"><i class="bi" :class="item.icon" aria-hidden="true"></i><span>{{ item.label }}</span></RouterLink><SidebarMyCourses v-if="item.to === '/user/my-courses'" @navigate="emit('navigate')" /></li>
          </ul>
        </section>
        <AccountMenu @navigate="emit('navigate')" />
      </div>
      <div class="sidebar-support"><RouterLink to="/user/content-reports" class="support-link" @click="emit('navigate')"><i class="bi bi-flag" aria-hidden="true"></i><span>Báo lỗi của tôi</span></RouterLink><p>Học đều mỗi ngày, tiến bộ từng chút.</p></div>
    </nav>
    <SidebarResizer controls="user-sidebar" top="64px" />
  </aside>
  <button v-if="isOpen" type="button" class="sidebar-overlay" aria-label="Đóng menu" @click="emit('close')"></button>
</template>

<style scoped src="./learningSidebar.css"></style>
<style scoped>
.close-menu{display:grid;place-items:center;flex-shrink:0;width:30px;height:30px;margin-left:8px;border:1px solid #d0dde4;border-radius:7px;background:#ffffff80;color:#4e707f}
.user-sidebar { padding: 22px 12px 20px; scrollbar-width: thin; scrollbar-color: #b9d3df transparent; }
.sidebar-heading { padding: 0 10px; font-size: var(--learn-text-sm); margin-bottom: 12px; }
.home-link { min-height: 48px; margin: 0 0 16px; padding: 10px; }.home-link.selected { background: #e4f6fa; border-color: transparent; color: #064b60; font-weight: 650; }.home-link.selected > i { background: #0a7a9e; color: #fff; }
.sidebar-groups { padding-top: 10px; border-top: 1px solid #d0dde4; }.menu-group { margin: 4px 0; }
.menu-parent { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 46px; padding: 9px 10px; border: 1px solid transparent; border-radius: 10px; background: transparent; color: #3e5d6b; font-size: 15px; font-weight: 650; text-align: left; cursor: pointer; }
.menu-parent > span { flex: 1; line-height: 1.5; }.group-icon { display: grid; place-items: center; width: 25px; height: 25px; flex-shrink: 0; color: #57899f; font-size: 18px; }.menu-chevron { font-size: 13px; color: #739daf; }
.menu-parent:hover,.menu-parent.selected { background: #dcebf3; color: #006c8d; }.menu-parent.selected .group-icon { color: #057b9f; }
.menu-children { list-style: none; margin: 4px 0 12px 22px; padding: 0 0 0 10px; border-left: 1px solid #c0d6e1; }.menu-children li { position: relative; }.menu-children li::before { content: ''; position: absolute; width: 9px; height: 1px; left: -10px; top: 22px; background: #c0d6e1; }
.menu-child { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 8px; border: 1px solid transparent; border-radius: 8px; color: #496b7a; text-decoration: none; font-size: 14px; line-height: 1.45; }.menu-child > i { flex-shrink: 0; color: #439bbf; font-size: 15px; }.menu-child:hover { background: #dfeef5; }.menu-child.selected { background: #d3e9f4; border-color: #bfddeb; color: #046d8e; font-weight: 650; }.menu-child.selected > i { color: #057da2; }
.sidebar-groups :deep(.account-parent) { gap: 9px; min-height: 48px; padding: 10px; font-weight: 600; line-height: 1.5; }.sidebar-groups :deep(.account-parent > i:first-child) { display: grid; place-items: center; width: 25px; height: 25px; flex-shrink: 0; font-size: 17px; color: #57899f; }.sidebar-groups :deep(.account-children) { margin-left: 22px; padding-left: 10px; }.sidebar-groups :deep(.account-children a) { padding: 9px 8px; }
.sidebar-support { margin-top: 16px; padding-top: 12px; border-top: 1px solid #d0dde4; }.support-link { display: flex; gap: 10px; align-items: center; min-height: 44px; padding: 10px; border-radius: 9px; color: #557380; text-decoration: none; font-size: 14px; }.support-link:hover,.support-link.router-link-exact-active { background: #dcebf3; color: #006c8d; }.sidebar-support p { margin: 12px 10px 0; color: #698c9c; font-size: var(--learn-text-sm); line-height: 1.7; }
@media(max-width:768px) { .user-sidebar { padding-top: 18px; padding-bottom: max(20px,env(safe-area-inset-bottom)); }.sidebar-heading { font-size: var(--learn-text-xs); }.menu-parent,.home-link { font-size: 15px; }.menu-child,.support-link { font-size: 14px; }.close-menu { width: 36px; height: 36px; } }
/* Every top-level entry of the sidebar has the same size and weight (also on phones). */
.home-link, .home-link.selected, .menu-parent, .sidebar-groups :deep(.account-parent), .support-link { font-size: 15px; font-weight: 650; }
.home-row { display: flex; align-items: center; gap: 8px; margin: 0 0 16px; }
.home-row .home-link { flex: 1; min-width: 0; margin: 0; }
.home-row .close-menu { margin-left: 0; }
</style>
