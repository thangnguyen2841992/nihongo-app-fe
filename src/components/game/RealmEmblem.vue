<script setup lang="ts">
import { computed, useId } from 'vue'

/**
 * Emblem of a cultivation realm, drawn here (no artwork from the film). Every realm adds to the one before: a wisp of
 * qi, a lotus on its foundation, a golden core, a spirit among swords, a crowned spirit in sunlight.
 * `size` under 40 drops the fine lines. Decorative: the realm's name is always written next to it.
 */
const props = withDefaults(defineProps<{ realm: number; stage?: number; size?: number; locked?: boolean; animated?: boolean }>(),
  { stage: 0, size: 64, locked: false, animated: false })

const id = useId()
const url = (name: string) => `url(#${id}-${name})`
const tier = computed(() => Math.max(0, Math.min(4, props.realm)))
const fine = computed(() => props.size >= 40)
const turns = (n: number, offset = 0) => Array.from({ length: n }, (_, i) => offset + (360 / n) * i)
/** Early, middle, late stage; the first realm counts layers instead. */
const gems = computed(() => (fine.value && tier.value > 0 && props.stage > 0 ? [1, 2, 3] : []))
</script>

<template>
  <svg class="realm-emblem" :class="[`tier-${tier}`, { locked, animated }]" :data-realm="tier" :width="size" :height="size"
       viewBox="-64 -64 128 128" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient :id="`${id}-aura`"><stop offset="0" class="s-main" stop-opacity=".55" /><stop offset=".6" class="s-main" stop-opacity=".16" /><stop offset="1" class="s-main" stop-opacity="0" /></radialGradient>
      <radialGradient :id="`${id}-core`" cx=".38" cy=".32"><stop offset="0" stop-color="#fff" /><stop offset=".35" class="s-light" /><stop offset="1" class="s-main" /></radialGradient>
      <linearGradient :id="`${id}-metal`" x1="0" y1="0" x2="1" y2="1"><stop offset="0" class="s-light" /><stop offset=".5" class="s-main" /><stop offset="1" class="s-deep" /></linearGradient>
      <linearGradient :id="`${id}-petal`" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="s-light" /><stop offset="1" class="s-deep" /></linearGradient>
    </defs>

    <circle r="62" :fill="url('aura')" />

    <!-- Sunlight: the last realm -->
    <g v-if="tier === 4" class="spin slow">
      <path v-for="a in turns(fine ? 16 : 8)" :key="a" :transform="`rotate(${a})`" d="M-3.2 -46 L0 -63 L3.2 -46Z" :fill="url('metal')" />
    </g>

    <!-- Rings: one line for the first realm, engraved from the second on -->
    <circle r="46" fill="var(--canvas-deep)" fill-opacity=".72" :stroke="url('metal')" :stroke-width="tier === 0 ? 2 : fine ? 3.5 : 5"
            :stroke-dasharray="tier === 0 ? '58 14' : undefined" stroke-linecap="round" />
    <g v-if="fine && tier > 0" class="spin">
      <circle r="40.5" fill="none" class="line" stroke-width=".9" stroke-dasharray="1.5 4.2" />
      <path v-for="a in turns(tier > 1 ? 8 : 4)" :key="a" :transform="`rotate(${a})`" d="M0 -53 L4.2 -46.500 L0 -40 L-4.2 -46.500Z" :fill="url('metal')" stroke="var(--canvas-deep)" stroke-width="1" />
    </g>

    <!-- Flying swords around the spirit -->
    <g v-if="tier >= 3 && fine" class="spin reverse">
      <g v-for="a in turns(tier === 4 ? 8 : 6, 22.5)" :key="a" :transform="`rotate(${a})`">
        <path d="M0 -61 L2.300 -54 L1.700 -37 H-1.700 L-2.300 -54Z" :fill="url('petal')" /><path d="M-4.500 -37 H4.500 M0 -37 V-31" class="line" stroke-width="1.800" stroke-linecap="round" />
      </g>
    </g>

    <!-- 1 · Luyện Khí: a wisp of qi gathering -->
    <template v-if="tier === 0">
      <g class="spin" fill="none" stroke-linecap="round">
        <path v-for="a in turns(3)" :key="a" :transform="`rotate(${a})`" d="M4 -9 C22 -14 30 4 18 20" :stroke="url('metal')" stroke-width="4.500" />
      </g>
      <circle r="8" :fill="url('core')" />
    </template>

    <!-- 2 · Trúc Cơ: a lotus opening on its foundation -->
    <g v-else-if="tier === 1">
      <path d="M-27 25 H27 L22 31 H-22Z M-20 33 H20 L16 38 H-16Z" :fill="url('metal')" />
      <path v-for="a in [-68, 68, -36, 36, 0]" :key="a" :transform="`translate(0 22) rotate(${a})`" d="M0 0 C-13 -11 -10 -26 0 -36 C10 -26 13 -11 0 0Z" :fill="url('petal')" stroke="var(--canvas-deep)" stroke-width="1.300" />
      <circle cy="-21" r="6.500" :fill="url('core')" class="pulse" />
    </g>

    <!-- 3 · Kết Đan: the golden core in its flame -->
    <g v-else-if="tier === 2">
      <path v-for="a in turns(8)" :key="a" :transform="`rotate(${a})`" d="M-7 -15 C-9 -25 1 -27 3 -36 C10 -28 9 -20 7 -15Z" :fill="url('petal')" />
      <circle r="18" :fill="url('core')" class="pulse" />
      <g v-if="fine" fill="none" class="line" stroke-width="1.800"><ellipse rx="35" ry="10" transform="rotate(-24)" /><ellipse rx="35" ry="10" transform="rotate(36)" /></g>
    </g>

    <!-- 4, 5 · Nguyên Anh, Hóa Thần: the spirit in meditation -->
    <g v-else>
      <circle cy="-11" r="21" fill="none" class="line" stroke-width="2" />
      <circle v-if="tier === 4" cy="-11" r="26" fill="none" class="line" stroke-width="1" stroke-dasharray="3 3" />
      <path v-for="a in [-74, 74, -46, 46, -16, 16]" :key="a" :transform="`translate(0 33) rotate(${a})`" d="M0 0 C-9 -7 -7 -17 0 -24 C7 -17 9 -7 0 0Z" :fill="url('petal')" stroke="var(--canvas-deep)" stroke-width="1" />
      <path d="M0 -8 C9 -8 12 -1 13 8 C20 10 25 15 23 19 C14 24 -14 24 -23 19 C-25 15 -20 10 -13 8 C-12 -1 -9 -8 0 -8Z" :fill="url('core')" stroke="var(--canvas-deep)" stroke-width="1" />
      <circle cy="-16" r="7.500" :fill="url('core')" /><circle cy="-25.500" r="3.200" :fill="url('core')" />
      <circle cy="9" r="3.600" fill="#fff" class="pulse" />
      <path v-if="tier === 4" d="M-10 -29 L-8 -39 L-3.500 -33 L0 -43 L3.500 -33 L8 -39 L10 -29Z" :fill="url('metal')" stroke="var(--canvas-deep)" stroke-width="1" />
    </g>

    <circle v-for="n in gems" :key="n" :cx="(n - 2) * 13" :cy="n === 2 ? 53 : 51" r="4.600" :fill="n <= stage ? url('core') : 'var(--surface-3)'" stroke="var(--canvas-deep)" stroke-width="1.500" />
  </svg>
</template>

<style scoped>
.realm-emblem { flex: none; overflow: visible; }
.s-light { stop-color: var(--realm-light); }
.s-main { stop-color: var(--realm); }
.s-deep { stop-color: var(--realm-deep); }
.line { stroke: var(--realm-light); }
.locked { opacity: .38; filter: grayscale(.85); }
.spin, .pulse { transform-origin: 0 0; }
.pulse { transform-box: fill-box; transform-origin: center; }
@media (prefers-reduced-motion: no-preference) {
  .animated .spin { animation: emblem-spin 26s linear infinite; }
  .animated .spin.slow { animation-duration: 60s; }
  .animated .spin.reverse { animation-direction: reverse; animation-duration: 40s; }
  .animated .pulse { animation: emblem-pulse 2.6s ease-in-out infinite; }
}
@keyframes emblem-spin { to { transform: rotate(360deg); } }
@keyframes emblem-pulse { 50% { transform: scale(1.12); } }
</style>
