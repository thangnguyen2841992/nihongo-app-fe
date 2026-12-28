<script setup lang="ts">
import { useId } from 'vue'

/** Emblem of a finished lesson (an open book giving off light) or of the day's goal (a target hit under the sun). Decorative. */
defineProps<{ kind: 'lesson' | 'goal' }>()
const id = useId()
const url = (name: string) => `url(#${id}-${name})`
const turns = (n: number) => Array.from({ length: n }, (_, i) => (360 / n) * i)
/** Leaves of a laurel branch: angle from the bottom, on either side. */
const leaves = [24, 42, 60, 78, 96, 114, 132]
</script>

<template>
  <svg class="milestone-emblem" width="250" height="250" viewBox="-64 -64 128 128" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient :id="`${id}-aura`"><stop offset="0" class="main" stop-opacity=".6" /><stop offset=".6" class="main" stop-opacity=".18" /><stop offset="1" class="main" stop-opacity="0" /></radialGradient>
      <linearGradient :id="`${id}-metal`" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="light" /><stop offset=".5" class="main" /><stop offset="1" class="deep" /></linearGradient>
      <linearGradient :id="`${id}-page`" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" /><stop offset="1" class="light" /></linearGradient>
    </defs>
    <circle r="62" :fill="url('aura')" />
    <g class="spin"><path v-for="a in turns(kind === 'goal' ? 24 : 12)" :key="a" :transform="`rotate(${a})`" d="M-2.400 -51 L0 -62 L2.400 -51Z" :fill="url('metal')" /></g>
    <circle r="47" fill="var(--canvas-deep)" fill-opacity=".78" :stroke="url('metal')" stroke-width="3.500" />
    <g v-for="side in [1, -1]" :key="side" :transform="`scale(${side} 1)`" :fill="url('metal')">
      <path v-for="a in leaves" :key="a" :transform="`rotate(${-a}) translate(0 38.500) rotate(62)`" d="M0 -6 C4.200 -2.500 4.200 2.500 0 6 C-4.200 2.500 -4.200 -2.500 0 -6Z" />
    </g>

    <g v-if="kind === 'lesson'">
      <path v-for="a in [-34, -17, 0, 17, 34]" :key="a" :transform="`translate(0 8) rotate(${a})`" d="M-1.300 -20 L0 -36 L1.300 -20Z" class="ray" />
      <path d="M0 -6 C-8 -13 -19 -13 -27 -9 V17 C-19 13 -8 13 0 20 C8 13 19 13 27 17 V-9 C19 -13 8 -13 0 -6Z" :fill="url('page')" stroke="var(--realm-deep)" stroke-width="1.600" stroke-linejoin="round" />
      <path d="M0 -6 V20 M-22 -3 C-16 -5.500 -9 -4.500 -5 -1 M-22 3 C-16 .500 -9 1.500 -5 5 M22 -3 C16 -5.500 9 -4.500 5 -1 M22 3 C16 .500 9 1.500 5 5" fill="none" stroke="var(--realm-deep)" stroke-width="1.600" stroke-linecap="round" />
      <g class="pulse"><circle cy="17" r="10" :fill="url('metal')" stroke="var(--canvas-deep)" stroke-width="1.800" /><path d="M-4.500 17 L-1.200 20.300 L4.800 13.800" fill="none" stroke="#fff" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round" /></g>
    </g>
    <g v-else>
      <circle r="26" :fill="url('metal')" /><circle r="20" fill="var(--canvas-deep)" /><circle r="14.500" :fill="url('page')" /><circle r="9" fill="var(--canvas-deep)" />
      <circle r="4.800" :fill="url('metal')" class="pulse" />
      <path d="M0 0 L25 -25" stroke="#fff" stroke-width="3" stroke-linecap="round" /><path d="M20 -20 L22 -30 L31 -39 L31.500 -31.500 L39 -31 L30 -22Z" :fill="url('metal')" stroke="var(--canvas-deep)" stroke-width="1" stroke-linejoin="round" />
    </g>
  </svg>
</template>

<style scoped>
.main { stop-color: var(--realm); }
.light { stop-color: var(--realm-light); }
.deep { stop-color: var(--realm-deep); }
.ray { fill: var(--realm-light); }
.spin { transform-origin: 0 0; }
.pulse { transform-box: fill-box; transform-origin: center; }
@media (prefers-reduced-motion: no-preference) {
  .spin { animation: milestone-spin 40s linear infinite; }
  .pulse { animation: milestone-pulse 2.4s ease-in-out infinite; }
}
@keyframes milestone-spin { to { transform: rotate(360deg); } }
@keyframes milestone-pulse { 50% { transform: scale(1.1); } }
</style>
