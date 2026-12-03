import { nextTick, onUnmounted, ref, watch, type Ref } from 'vue'

/**
 * Scrolls `line` across `lane` once, then again every `everyMs` (a pass that takes longer starts the next one right
 * after it). `running` is true while the text is moving, so the caller can show a still summary in between.
 * Uses the Web Animations API, so the global reduced-motion CSS rule does not stop this explicitly requested ticker.
 */
export function useMinuteTicker(
  lane: Ref<HTMLElement | null | undefined>,
  line: Ref<HTMLElement | null | undefined>,
  active: Ref<boolean>,
  { pixelsPerSecond = 45, everyMs = 60_000 } = {},
) {
  const running = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let animation: Animation | undefined

  function stop() {
    clearTimeout(timer)
    timer = undefined
    animation?.cancel()
    animation = undefined
    running.value = false
  }

  function pass() {
    const laneEl = lane.value, lineEl = line.value
    if (!laneEl || !lineEl || typeof lineEl.animate !== 'function') return
    const laneWidth = laneEl.clientWidth, textWidth = lineEl.scrollWidth
    if (!laneWidth || !textWidth) {
      timer = setTimeout(pass, 1000) // not laid out yet
      return
    }
    const duration = ((laneWidth + textWidth) / pixelsPerSecond) * 1000
    animation?.cancel()
    running.value = true
    animation = lineEl.animate(
      [{ transform: `translate3d(${laneWidth}px, -50%, 0)` }, { transform: `translate3d(${-textWidth}px, -50%, 0)` }],
      { duration, easing: 'linear' },
    )
    animation.onfinish = () => { running.value = false }
    timer = setTimeout(pass, Math.max(everyMs, duration))
  }

  /** Hover: hold the text still so it can be read and clicked. */
  const pause = () => animation?.pause()
  const resume = () => { if (animation?.playState === 'paused') animation.play() }

  watch(active, async (on) => {
    stop()
    if (!on) return
    await nextTick()
    pass()
  }, { immediate: true })
  onUnmounted(stop)

  return { running, pause, resume }
}
