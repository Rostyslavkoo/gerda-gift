<script setup lang="ts">
// Васі-стрічка: напівпрозора смужка з діагональними смугами й зубчастими кінцями.
import { computed } from 'vue'
import { mulberry32, range } from '../lib/rng'

const props = withDefaults(
  defineProps<{ seed?: number; width?: string; rotate?: number; color?: 'gold' | 'red' | 'paper' }>(),
  { seed: 1, width: '120px', rotate: -2, color: 'gold' },
)

const clip = computed(() => {
  const rng = mulberry32(props.seed)
  const teeth = 5
  const left: string[] = []
  const right: string[] = []
  for (let i = 0; i <= teeth; i++) {
    const y = (i / teeth) * 100
    const out = i % 2 === 0
    left.push(`${(out ? 0 : range(rng, 3, 5)).toFixed(1)}% ${y.toFixed(1)}%`)
    right.push(`${(out ? 100 : 100 - range(rng, 3, 5)).toFixed(1)}% ${(100 - y).toFixed(1)}%`)
  }
  return `polygon(${[...left, ...right].join(', ')})`
})
</script>

<template>
  <span
    class="washi"
    :class="`is-${color}`"
    :style="{ width, clipPath: clip, transform: `rotate(${rotate}deg)` }"
    aria-hidden="true"
  />
</template>

<style scoped>
.washi {
  display: block;
  height: 26px;
  opacity: 0.86;
  background-image: repeating-linear-gradient(
    45deg,
    var(--c1) 0 7px,
    var(--c2) 7px 14px
  );
  box-shadow: inset 0 0 0 100px rgba(255, 255, 255, 0.06);
}
.is-gold {
  --c1: rgba(243, 197, 94, 0.82);
  --c2: rgba(243, 197, 94, 0.62);
}
.is-red {
  --c1: rgba(200, 55, 45, 0.78);
  --c2: rgba(200, 55, 45, 0.58);
}
.is-paper {
  --c1: rgba(248, 241, 228, 0.8);
  --c2: rgba(239, 227, 204, 0.6);
}
</style>
