<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Full-screen celebration: one flash, a pillar of light, an emblem (slot `emblem`) and fireworks in its colour, either
 * the colour of a realm or gold.
 * Learners who asked their system for less motion get the same card without any of it.
 */
defineProps<{ kicker: string; title: string; action: string; /** Realm whose colours to use; gold without one. */ realm?: number }>()
const emit = defineEmits<{ close: [] }>()

const canvas = ref<HTMLCanvasElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
const root = ref<HTMLElement | null>(null)
const SHOW_MS = 9000

interface Spark { x: number; y: number; vx: number; vy: number; life: number; fade: number; size: number; color: string; fall: number }
let frame = 0
let before: HTMLElement | null = null

function fireworks(target: HTMLCanvasElement, colors: string[]) {
  const context = target.getContext('2d')
  if (!context) return
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  let width = 0
  let height = 0
  let sparks: Spark[] = []
  const color = () => colors[Math.floor(Math.random() * colors.length)]!
  const between = (min: number, max: number) => min + Math.random() * (max - min)

  function burst(x: number, y: number, count: number, power: number) {
    const tint = color()
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + between(-.08, .08)
      const speed = power * between(.55, 1)
      sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, fade: between(.42, .75), size: between(1.8, 3.6), color: Math.random() < .75 ? tint : '#ffffff', fall: 95 })
    }
  }
  // Counted in drawn time, so a slow start does not eat the show.
  let clock = 0
  let last = performance.now()
  let nextBurst = 650
  function draw(now: number) {
    if (target.width !== Math.round(innerWidth * ratio) || target.height !== Math.round(innerHeight * ratio)) {
      width = innerWidth
      height = innerHeight
      target.width = Math.round(width * ratio)
      target.height = Math.round(height * ratio)
      context!.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    const dt = Math.min(.05, (now - last) / 1000)
    last = now
    clock += dt * 1000
    const running = clock < SHOW_MS
    if (running && clock >= nextBurst) {
      const first = nextBurst === 650
      if (first) burst(width / 2, height * .36, 150, Math.min(width, 900) * .62)
      // Left and right of the card in turn, a ring inside a wider ring.
      else {
        const x = width * (Math.random() < .5 ? between(.06, .34) : between(.66, .94))
        const y = height * between(.1, .55)
        const power = between(.7, 1) * Math.min(420, width * .62)
        burst(x, y, width < 600 ? 44 : 84, power)
        burst(x, y, width < 600 ? 20 : 36, power * .5)
      }
      nextBurst = clock + between(260, 480)
    }
    // Embers rising past the card.
    if (running && Math.random() < dt * 38)
      sparks.push({ x: Math.random() * width, y: height + 8, vx: between(-14, 14), vy: between(-190, -80), life: 1, fade: between(.16, .3), size: between(1, 2.6), color: color(), fall: 0 })
    if (sparks.length > 900) sparks = sparks.slice(-900)

    context!.clearRect(0, 0, width, height)
    context!.globalCompositeOperation = 'lighter'
    context!.lineCap = 'round'
    for (const s of sparks) {
      s.life -= s.fade * dt
      s.vy += s.fall * dt
      const drag = s.fall ? 1 - 1.3 * dt : 1
      s.vx *= drag
      s.vy *= drag
      s.x += s.vx * dt
      s.y += s.vy * dt
      context!.globalAlpha = Math.max(0, s.life)
      context!.strokeStyle = s.color
      context!.lineWidth = s.size
      context!.beginPath()
      context!.moveTo(s.x, s.y)
      context!.lineTo(s.x - s.vx * .075, s.y - s.vy * .075)
      context!.stroke()
    }
    sparks = sparks.filter(s => s.life > 0 && s.y > -20)
    if (running || sparks.length) frame = requestAnimationFrame(draw)
    else context!.clearRect(0, 0, width, height)
  }
  frame = requestAnimationFrame(draw)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
  // The dialog has a single button: keep the focus on it.
  if (event.key === 'Tab') { event.preventDefault(); button.value?.focus() }
}
onMounted(async () => {
  before = document.activeElement instanceof HTMLElement ? document.activeElement : null
  document.documentElement.classList.add('breakthrough-open')
  window.addEventListener('keydown', onKey)
  await nextTick()
  button.value?.focus({ preventScroll: true })
  const moving = window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches
  if (moving && canvas.value && root.value) {
    const style = getComputedStyle(root.value)
    fireworks(canvas.value, ['--realm', '--realm-light', '--gold'].map(name => style.getPropertyValue(name).trim() || '#ffffff'))
  }
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  document.documentElement.classList.remove('breakthrough-open')
  window.removeEventListener('keydown', onKey)
  before?.focus?.({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="breakthrough" :class="{ gold: realm === undefined }" :data-realm="realm" role="dialog" aria-modal="true" aria-labelledby="breakthrough-title" aria-describedby="breakthrough-text">
      <div class="pillar" aria-hidden="true"></div>
      <div class="rays" aria-hidden="true"></div>
      <canvas ref="canvas" aria-hidden="true"></canvas>
      <div class="flash" aria-hidden="true"></div>
      <div class="card-area">
        <p class="kicker">{{ kicker }}</p>
        <div class="emblem">
          <i v-for="n in 3" :key="n" class="wave" :style="{ animationDelay: `${.5 + n * .35}s` }" aria-hidden="true"></i>
          <slot name="emblem" />
        </div>
        <h2 id="breakthrough-title" :class="{ long: title.length > 12 }">{{ title }}</h2>
        <p id="breakthrough-text" class="line-text"><slot /></p>
        <button ref="button" type="button" class="continue" @click="emit('close')">{{ action }}</button>
      </div>
    </div>
  </Teleport>
</template>

<style>
.breakthrough-open { overflow: hidden; }
</style>
<style scoped>
.breakthrough { position: fixed; inset: 0; z-index: 3000; display: grid; overflow: hidden auto; background: radial-gradient(circle at 50% 38%, rgb(var(--realm-rgb) / 30%), transparent 60%), rgb(3 8 10 / 98.5%); color: var(--text-strong); text-align: center; }
.breakthrough > * { grid-area: 1 / 1; }
.gold { --realm: #f2b63d; --realm-light: #fff0bf; --realm-deep: #a2560f; --realm-rgb: 242 182 61; }
canvas { position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.card-area { position: relative; display: grid; justify-items: center; align-content: center; gap: 6px; padding: 24px 18px 40px; }
.kicker { margin: 0; color: var(--realm-light); font-size: clamp(16px, 2.4vw, 21px); font-weight: 600; }
.emblem { position: relative; display: grid; place-items: center; margin: 14px 0 6px; filter: drop-shadow(0 0 34px rgb(var(--realm-rgb) / 60%)); }
.emblem :deep(svg) { width: min(250px, 60vw, 38vh); height: auto; }
h2 { margin: 0 0 -.12em; padding-bottom: .2em; text-wrap: balance; font-family: var(--font-display); font-size: clamp(50px, 11vw, 104px); font-weight: 700; line-height: 1.12; background: linear-gradient(180deg, #fff 18%, var(--realm-light) 45%, var(--realm) 88%); background-clip: text; -webkit-background-clip: text; color: transparent; filter: drop-shadow(0 4px 22px rgb(var(--realm-rgb) / 55%)); }
h2.long { font-size: clamp(38px, 7.6vw, 78px); }
.line-text { max-width: min(38em, 92vw); text-wrap: balance; margin: 0; overflow-wrap: anywhere; color: var(--text-body); font-size: clamp(16px, 2.2vw, 20px); }
.line-text :deep(b) { color: var(--realm-light); }
.line-text :deep(.bi) { margin: 0 6px; color: var(--realm); }
.continue { min-height: 48px; margin-top: 22px; padding: 10px 30px; border: 1px solid var(--realm-light); border-radius: 10px; background: linear-gradient(180deg, var(--realm-light), var(--realm)); color: #0b1416; font-size: 16px; font-weight: 700; box-shadow: 0 6px 30px rgb(var(--realm-rgb) / 45%); }
.continue:hover { filter: brightness(1.08); }
.continue:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.pillar { position: fixed; top: 0; bottom: 0; left: 50%; width: min(340px, 62vw); transform: translateX(-50%); background: linear-gradient(90deg, transparent, rgb(var(--realm-rgb) / 26%) 35%, rgb(255 255 255 / 24%) 50%, rgb(var(--realm-rgb) / 26%) 65%, transparent); mask-image: linear-gradient(180deg, #000 45%, transparent 92%); }
.rays { position: fixed; top: 38%; left: 50%; width: 190vmax; height: 190vmax; margin: -95vmax 0 0 -95vmax; background: repeating-conic-gradient(rgb(var(--realm-rgb) / 13%) 0 5deg, transparent 5deg 15deg); mask-image: radial-gradient(circle, #000 4%, transparent 46%); }
.flash { position: fixed; inset: 0; background: #fff; opacity: 0; pointer-events: none; }
.wave { position: absolute; width: 60%; aspect-ratio: 1; border: 3px solid var(--realm); border-radius: 50%; opacity: 0; }

@media (prefers-reduced-motion: no-preference) {
  .flash { animation: flash .9s ease-out .35s both; }
  .pillar { animation: pillar .7s cubic-bezier(.2, .8, .2, 1) .3s both; }
  .rays { animation: rays 70s linear infinite, appear 1.2s ease-out .5s both; }
  .kicker { animation: rise .6s ease-out .9s both; }
  .emblem { animation: arrive .9s cubic-bezier(.2, 1.5, .4, 1) .45s both; }
  .wave { animation: wave 1.7s ease-out both; }
  h2 { animation: title .8s cubic-bezier(.2, .9, .2, 1) 1.05s both; }
  .line-text { animation: rise .6s ease-out 1.45s both; }
  .continue { animation: rise .6s ease-out 1.75s both; }
}
@keyframes flash { 0% { opacity: 0; } 12% { opacity: .6; } 100% { opacity: 0; } }
@keyframes pillar { from { transform: translateX(-50%) scaleX(.02); opacity: 0; } }
@keyframes rays { to { transform: rotate(360deg); } }
@keyframes appear { from { opacity: 0; } }
@keyframes arrive { from { transform: scale(.1) rotate(-160deg); opacity: 0; } }
@keyframes wave { 0% { transform: scale(.7); opacity: .85; } 100% { transform: scale(4.2); opacity: 0; } }
@keyframes title { from { transform: scale(1.7); opacity: 0; } }
@keyframes rise { from { transform: translateY(18px); opacity: 0; } }
</style>
