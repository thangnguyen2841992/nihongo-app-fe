import { readonly, ref } from 'vue'

// Desktop sidebar width shared by the learner, staff and admin layouts. Everything that sits next to the
// sidebar (content margin, navbar, ticker, background) reads the --workspace-sidebar CSS variable.
export const SIDEBAR_DEFAULT_WIDTH = 288
export const SIDEBAR_MIN_WIDTH = 220
export const SIDEBAR_MAX_WIDTH = 440
const STORAGE_KEY = 'workspace-sidebar-width'

const clamp = (value: number) => Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, value)))

function storedWidth(): number {
  try {
    const value = Number(localStorage.getItem(STORAGE_KEY))
    return Number.isFinite(value) && value > 0 ? clamp(value) : SIDEBAR_DEFAULT_WIDTH
  } catch {
    return SIDEBAR_DEFAULT_WIDTH
  }
}

const width = ref(storedWidth())

function apply(value: number) {
  document.documentElement.style.setProperty('--workspace-sidebar', `${value}px`)
}
apply(width.value)

function setWidth(value: number, persist = true) {
  width.value = clamp(value)
  apply(width.value)
  if (!persist) return
  try {
    if (width.value === SIDEBAR_DEFAULT_WIDTH) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, String(width.value))
  } catch { /* storage unavailable: the width still applies for this page */ }
}

export function useSidebarWidth() {
  return {
    width: readonly(width),
    setWidth,
    resetWidth: () => setWidth(SIDEBAR_DEFAULT_WIDTH),
  }
}
