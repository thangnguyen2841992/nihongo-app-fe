<script setup lang="ts">
import { onBeforeUnmount } from 'vue'
import { SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH, useSidebarWidth } from '@/composables/useSidebarWidth'

const props = withDefaults(defineProps<{ controls: string; top?: string }>(), { top: '0px' })
const { width, setWidth, resetWidth } = useSidebarWidth()
let startX = 0, startWidth = 0, dragging = false

function stop() {
  if (!dragging) return
  dragging = false
  document.body.classList.remove('sidebar-resizing')
  window.removeEventListener('pointermove', move)
  window.removeEventListener('pointerup', stop)
  window.removeEventListener('pointercancel', stop)
  setWidth(width.value)
}
function move(event: PointerEvent) {
  if (dragging) setWidth(startWidth + event.clientX - startX, false)
}
function start(event: PointerEvent) {
  if (event.button !== 0) return
  event.preventDefault()
  dragging = true
  startX = event.clientX
  startWidth = width.value
  document.body.classList.add('sidebar-resizing')
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', stop)
  window.addEventListener('pointercancel', stop)
}
function key(event: KeyboardEvent) {
  const step = event.shiftKey ? 48 : 16
  if (event.key === 'ArrowLeft') setWidth(width.value - step)
  else if (event.key === 'ArrowRight') setWidth(width.value + step)
  else if (event.key === 'Home') setWidth(SIDEBAR_MIN_WIDTH)
  else if (event.key === 'End') setWidth(SIDEBAR_MAX_WIDTH)
  else return
  event.preventDefault()
}
onBeforeUnmount(stop)
</script>

<template>
  <div
    class="sidebar-resizer"
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    aria-label="Kéo để đổi độ rộng menu (nhấp đúp để về mặc định)"
    title="Kéo để đổi độ rộng · Nhấp đúp để về mặc định"
    :aria-controls="props.controls"
    :style="{ top: props.top }"
    :aria-valuenow="width"
    :aria-valuemin="SIDEBAR_MIN_WIDTH"
    :aria-valuemax="SIDEBAR_MAX_WIDTH"
    @pointerdown="start"
    @dblclick="resetWidth"
    @keydown="key"
  ></div>
</template>

<style scoped>
.sidebar-resizer {
  position: fixed;
  top: 0;
  bottom: 0;
  left: calc(var(--workspace-sidebar) - 4px);
  z-index: 1041;
  width: 8px;
  cursor: col-resize;
  touch-action: none;
}
.sidebar-resizer::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 3px;
  width: 2px;
  background: transparent;
  transition: background .15s;
}
.sidebar-resizer:hover::after,
.sidebar-resizer:focus-visible::after,
:global(body.sidebar-resizing) .sidebar-resizer::after { background: var(--jade-fill); }
.sidebar-resizer:focus-visible { outline: none; }
:global(body.sidebar-resizing) { cursor: col-resize; user-select: none; }
:global(body.sidebar-resizing iframe) { pointer-events: none; }
@media (max-width: 768px) { .sidebar-resizer { display: none; } }
</style>
