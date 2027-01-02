<script setup lang="ts">
import { computed, useId } from 'vue'

/**
 * Avatar frame of a cultivation realm, laid over a round avatar: put it inside that avatar and give the avatar the class
 * `realm-framed` (game-frames.css). Qi winds around the first; then a lotus on its base, a golden core in flames, flying
 * swords, and phoenix wings with a crown. It reaches half the avatar's width beyond every side.
 * `size` is the avatar's width: small avatars get fewer, larger shapes and no stage gems. Decorative.
 */
const props = withDefaults(defineProps<{ realm: number; stage?: number; size?: number }>(), { stage: 0, size: 40 })

interface Shape { d: string; at?: string; fill?: 'metal' | 'blade' }

const PETAL = 'M0 0 C-10 -8 -8 -20 0 -28 C8 -20 10 -8 0 0Z'
const FLAME = 'M-8 4 C-11 -6 -3 -9 -4 -19 C2 -15 3 -11 3 -8 C5 -10 5 -12 5 -14 C10 -8 10 0 7 4Z'
const TOP_FLAME = 'M-13 -46 C-18 -60 -6 -64 -5 -75 C0 -71 2 -68 2 -64 C6 -67 6 -70 6 -73 C15 -64 18 -52 12 -45Z'
const QI = 'M-26 -41 C-14 -55 8 -57 16 -47 C21 -40 13 -34 8 -39'
const CROWN = 'M-20 -41 L-25 -60 L-12 -53 L0 -73 L12 -53 L25 -60 L20 -41 C8 -47 -8 -47 -20 -41Z'
const HILT = 'M-6.5 -53 H6.5 M0 -53 V-46'

const id = useId()
const url = (name: string) => `url(#${id}-${name})`
const tier = computed(() => Math.max(0, Math.min(4, props.realm)))
const fine = computed(() => props.size >= 45)

/** The same shape on the left and on the right. */
const both = (shapes: Shape[]) => shapes.flatMap(shape => [shape, { ...shape, at: `scale(-1 1) ${shape.at ?? ''}` }])
const petal = (y: number, turn: number, scale: number): Shape => ({ d: PETAL, at: `translate(0 ${y}) rotate(${turn}) scale(${scale})` })
const flame = (turn: number, scale: number): Shape => ({ d: FLAME, at: `rotate(${turn}) translate(0 -45) scale(${scale})` })
const diamond = (turn: number, w: number, h: number): Shape => ({ d: `M0 ${-43 - h} L${w} -43 L0 ${-43 + h} L${-w} -43Z`, at: `rotate(${turn})`, fill: 'metal' })
const feather = (turn: number, length: number, w: number): Shape => {
  const y = (part: number) => -42 - length * part
  return { d: `M-3 -42 C${-w} ${y(.5)} ${-w * .2} ${y(.85)} ${w * .9} ${y(1)} C${w * 1.1} ${y(.55)} ${w * .9} ${y(.2)} 4 -42Z`, at: `rotate(${turn})` }
}

const swords = computed(() => {
  if (tier.value !== 3) return []
  const right: [number, number][] = fine.value ? [[38, 1], [62, .98], [86, .93], [110, .86]] : [[50, 1], [90, 1]]
  return right.flatMap(([turn, scale]) => [turn, -turn].map(a => `rotate(${a}) scale(${scale})`))
})
/** Behind the ring. */
const back = computed<Shape[]>(() => {
  switch (tier.value) {
    case 1: return both(fine.value ? [petal(43, 72, 1.05), petal(44, 48, 1.12)] : [petal(42, 58, 1.2)])
    case 2: return both(fine.value ? [34, 54, 74, 94, 114, 134].map((turn, i) => flame(turn, 1.08 - i * .09)) : [40, 75, 110].map(turn => flame(turn, 1.15)))
    case 4: {
      const rays = Array.from({ length: fine.value ? 24 : 12 }, (_, i): Shape => {
        const turn = i * (fine.value ? 15 : 30)
        return { d: `M-3 -46 L0 ${turn % 30 ? -56 : -62} L3 -46Z`, at: `rotate(${turn})`, fill: 'metal' }
      })
      return [...rays, ...both(fine.value
        ? [feather(122, 20, 7), feather(106, 25, 8), feather(90, 29, 8), feather(74, 32, 8.5), feather(58, 33, 8.5)]
        : [feather(110, 24, 10), feather(84, 30, 11), feather(58, 32, 11)])]
    }
    default: return []
  }
})
/** On the ring. */
const front = computed<Shape[]>(() => {
  switch (tier.value) {
    case 1: return [
      ...(fine.value ? [-90, 0, 90] : [0]).map(turn => diamond(turn, 5.5, 8.5)), ...both([petal(56, 34, .95)]), petal(58, 0, .95),
      { d: 'M-24 55 H24 L19 61 H-19Z', fill: 'metal' }, ...(fine.value ? [{ d: 'M-16 62.5 H16 L12 67 H-12Z', fill: 'metal' } as Shape] : []),
    ]
    case 2: return [...both([flame(24, .95)]), { d: TOP_FLAME }, ...(fine.value ? both([diamond(90, 5, 7.5)]) : [])]
    case 3: return [...(fine.value ? both([diamond(67.5, 3.6, 5), diamond(112.5, 3.6, 5)]) : []), ...both([petal(-38, 62, .9), petal(-39, 34, 1.05)]), petal(-40, 0, 1.15)]
    case 4: return [
      ...(fine.value ? [...both([{ d: 'M0 44 C7 52 7 62 0 72 C-7 62 -7 52 0 44Z', at: 'rotate(24)' }]), { d: 'M0 44 C8.5 54 8 68 0 82 C-8 68 -8.5 54 0 44Z' }] : []),
      { d: CROWN, fill: 'metal' },
    ]
    default: return []
  }
})
/** Pearls of the ornaments: x, y, radius. */
const pearls = computed<[number, number, number][]>(() => [
  [], [], [[0, -47, 9.5]], [[0, -46, 6.5]], [[0, -54, 5.5], ...(fine.value ? [[-25, -62, 2.8], [25, -62, 2.8], [0, -74, 3], [0, 66, 2.6]] : [])],
][tier.value] as [number, number, number][])
/** Early, middle, late stage; the first realm counts layers instead. */
const gems = computed(() => (fine.value && tier.value > 0 && props.stage > 0 ? [1, 2, 3] : []))
const ring = computed(() => [{ r: 41, w: 2.4 }, { r: 42, w: 5 }, { r: 42.5, w: 6.5 }, { r: 42, w: 6 }, { r: 42.5, w: 7 }][tier.value]!)
</script>

<template>
  <svg class="realm-frame" :data-realm="tier" viewBox="-76 -76 152 152" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient :id="`${id}-glow`"><stop offset=".5" class="s-main" :stop-opacity=".12 + .07 * tier" /><stop offset="1" class="s-main" stop-opacity="0" /></radialGradient>
      <radialGradient :id="`${id}-pearl`" cx=".38" cy=".32"><stop offset="0" stop-color="#fff" /><stop offset=".35" class="s-light" /><stop offset="1" class="s-main" /></radialGradient>
      <linearGradient :id="`${id}-metal`" gradientUnits="userSpaceOnUse" x1="-46" y1="-46" x2="46" y2="46"><stop offset="0" class="s-light" /><stop offset=".45" class="s-main" /><stop offset=".8" class="s-deep" /><stop offset="1" class="s-main" /></linearGradient>
      <linearGradient :id="`${id}-blade`" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-light" /><stop offset=".45" class="s-main" /><stop offset="1" class="s-deep" /></linearGradient>
    </defs>

    <path :fill="url('glow')" fill-rule="evenodd" d="M-76 0 A76 76 0 1 0 76 0 A76 76 0 1 0 -76 0Z M-39 0 A39 39 0 1 0 39 0 A39 39 0 1 0 -39 0Z" />
    <g class="ornaments">
      <g v-for="at in swords" :key="at" :transform="at">
        <path class="edge" d="M0 -82 L3.6 -73 L2.8 -54 H-2.8 L-3.6 -73Z" :fill="url('blade')" />
        <path :d="HILT" class="dark" stroke-width="5" /><path :d="HILT" :stroke="url('metal')" stroke-width="3" stroke-linecap="round" />
      </g>
      <path v-for="(shape, i) in back" :key="`b${i}`" class="edge" :d="shape.d" :transform="shape.at" :fill="url(shape.fill ?? 'blade')" />

      <circle :r="ring.r" class="dark" :stroke-width="ring.w + 2.4" /><circle :r="ring.r" fill="none" :stroke="url('metal')" :stroke-width="ring.w" />
      <circle v-if="fine && tier === 1" r="48.5" class="line" stroke-dasharray="1.5 4" />
      <circle v-if="fine && tier === 2" r="42.5" class="dark" stroke-width="1.6" stroke-opacity=".55" stroke-dasharray="5 4.5" />
      <circle v-if="fine && tier === 4" r="42.5" class="line" stroke-dasharray="1 5.68" stroke-linecap="round" />

      <template v-if="tier === 0">
        <g v-for="turn in [20, 140, 260]" :key="turn" :transform="`rotate(${turn})`" stroke-linecap="round">
          <path :d="QI" class="dark" stroke-width="7.5" /><path :d="QI" fill="none" :stroke="url('metal')" stroke-width="4.4" />
          <path v-if="fine" d="M-8 -57 C2 -61 14 -59 20 -53" class="line" stroke-width="1.5" stroke-opacity=".7" />
        </g>
      </template>
      <path v-for="(shape, i) in front" :key="`f${i}`" class="edge" :d="shape.d" :transform="shape.at" :fill="url(shape.fill ?? 'blade')" />
      <circle v-for="[x, y, r] in pearls" :key="`${x} ${y}`" class="edge" :cx="x" :cy="y" :r="r" :fill="url('pearl')" />
      <g v-if="fine && tier === 2" transform="rotate(-16 0 -47)"><ellipse cy="-47" rx="17" ry="4.6" class="dark" stroke-width="3.4" /><ellipse cy="-47" rx="17" ry="4.6" class="line" stroke-width="1.5" /></g>
    </g>
    <circle v-for="n in gems" :key="n" class="edge stage-gem" :class="{ lit: n <= stage }" :cx="(n - 2) * 12" :cy="(tier === 1 ? 71 : 44) + (n === 2 ? 1.5 : 0)" r="5"
            :fill="n <= stage ? url('pearl') : 'var(--surface-3)'" />
  </svg>
</template>

<style scoped>
.realm-frame { position: absolute; top: -50%; left: -50%; width: 200%; height: 200%; overflow: visible; pointer-events: none; }
.s-light { stop-color: var(--realm-light); }
.s-main { stop-color: var(--realm); }
.s-deep { stop-color: var(--realm-deep); }
.edge { stroke: var(--canvas-deep); stroke-width: 1.3; stroke-linejoin: round; }
.dark { fill: none; stroke: var(--canvas-deep); stroke-linecap: round; }
.line { fill: none; stroke: var(--realm-light); }
</style>
