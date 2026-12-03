<script setup lang="ts">
withDefaults(defineProps<{ size?: string; fill?: string; rotate?: number }>(), {
  size: '20px',
  fill: 'var(--red)',
  rotate: -8,
})
const D = 'M12 1.6 L14.9 8.3 L22.1 8.9 L16.6 13.6 L18.3 20.7 L12 16.9 L5.7 20.7 L7.4 13.6 L1.9 8.9 L9.1 8.3 Z'
</script>

<template>
  <svg class="paper-star" viewBox="0 0 24 24" :style="{ width: size, height: size, transform: `rotate(${rotate}deg)` }" aria-hidden="true">
    <path :d="D" fill="rgba(30,15,10,.28)" transform="translate(.6 1.2)" />
    <path :d="D" :fill="fill" stroke="rgba(0,0,0,.18)" stroke-width=".6" stroke-linejoin="round" />
    <path d="M12 4 L12 15" stroke="rgba(255,255,255,.25)" stroke-width=".8" />
  </svg>
</template>

<style scoped>
.paper-star {
  display: inline-block;
  flex: none;
}
</style>
