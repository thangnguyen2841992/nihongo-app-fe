<script setup lang="ts">
withDefaults(defineProps<{ light?: boolean }>(), { light: false })
</script>

<template>
  <span class="nihongo-logo" :class="{ 'on-dark': light }" aria-label="NihongoApp">
    <img :src="'/nihongo-mark.svg'" class="logo-mark" alt="" width="42" height="42" />
    <span class="logo-type" aria-hidden="true">
      <span class="logo-name">nihongo<span class="logo-period">.</span></span>
      <span class="logo-tagline">HỌC TIẾNG NHẬT MỖI NGÀY</span>
    </span>
  </span>
</template>

<style scoped>
.nihongo-logo { display: inline-flex; align-items: center; gap: 10px; vertical-align: middle; white-space: nowrap; }
.logo-mark { display: block; flex-shrink: 0; width: 42px; height: 42px; }
.logo-type { display: flex; flex-direction: column; gap: 4px; }
.logo-name { color: var(--text-strong); font-family: var(--font-display); font-size: 27px; line-height: 1; font-weight: 700; letter-spacing: 0; }
.logo-period { color: var(--gold); }
.logo-tagline { color: var(--text-soft); font-size: 7px; font-weight: 650; letter-spacing: 1.1px; line-height: 1.2; }
.on-dark .logo-name { color: var(--text-strong); }
.on-dark .logo-tagline { color: var(--text-soft); }
@media (max-width: 480px) { .logo-mark { width: 35px; height: 35px; } .logo-name { font-size: 23px; } .logo-tagline { font-size: 6px; letter-spacing: .8px; } .nihongo-logo { gap: 8px; } }
</style>
