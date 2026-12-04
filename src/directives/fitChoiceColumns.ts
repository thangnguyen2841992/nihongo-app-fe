import type { Directive } from 'vue'

/**
 * Lays answer choices out so every choice stays on one line: as many per row as fit (up to the binding value),
 * then 2 per row, then 1. Only when a choice does not fit even alone on a row may its text wrap.
 * Re-fits when the grid is resized. Sets --fit-columns and the data-fit attribute on the grid.
 */
type FitElement = HTMLElement & { __fitMax?: number; __fitObserver?: ResizeObserver; __fitMutations?: MutationObserver; __fitFrame?: number }

export function columnCandidates(max: number): number[] {
  const top = Math.max(1, Math.floor(max) || 1)
  return [...new Set([top, 2, 1])].filter((columns) => columns <= top).sort((a, b) => b - a)
}

function overflowing(grid: HTMLElement) {
  return Array.from(grid.children).some((child) => {
    const item = child as HTMLElement
    return item.scrollWidth > item.clientWidth + 1
  })
}

export function fit(grid: FitElement) {
  grid.dataset.fit = 'line'
  for (const columns of columnCandidates(grid.__fitMax ?? 4)) {
    grid.style.setProperty('--fit-columns', String(columns))
    if (!overflowing(grid)) return
  }
  // Too long even alone on a row: let it wrap rather than hide part of the answer.
  grid.dataset.fit = 'wrap'
}

function schedule(grid: FitElement) {
  if (grid.__fitFrame) cancelAnimationFrame(grid.__fitFrame)
  grid.__fitFrame = requestAnimationFrame(() => {
    grid.__fitFrame = undefined
    fit(grid)
  })
}

export const vFitChoiceColumns: Directive<FitElement, number | undefined> = {
  mounted(grid, binding) {
    grid.__fitMax = binding.value ?? 4
    fit(grid)
    // Fonts may load after the first layout: fit again once they are ready.
    void document.fonts?.ready.then(() => schedule(grid))
    if (typeof ResizeObserver !== 'undefined') {
      grid.__fitObserver = new ResizeObserver(() => schedule(grid))
      grid.__fitObserver.observe(grid)
    }
    // Answers change width when kanji readings are added to them (v-japanese-readings): fit again.
    if (typeof MutationObserver !== 'undefined') {
      grid.__fitMutations = new MutationObserver(() => schedule(grid))
      grid.__fitMutations.observe(grid, { childList: true, characterData: true, subtree: true })
    }
  },
  updated(grid, binding) {
    grid.__fitMax = binding.value ?? 4
    schedule(grid)
  },
  unmounted(grid) {
    grid.__fitObserver?.disconnect()
    grid.__fitMutations?.disconnect()
    if (grid.__fitFrame) cancelAnimationFrame(grid.__fitFrame)
  },
}
