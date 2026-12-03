<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { store } from '../store'
import { snowflakeVariants } from '../lib/snowflake'
import { mulberry32, range } from '../lib/rng'

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const wide = window.matchMedia('(min-width: 768px)').matches
const count = reduce ? 6 : wide ? 22 : 14

const variants = ref<string[]>([])
onMounted(() => {
  variants.value = snowflakeVariants()
})

const rng = mulberry32(606)
const flakes = Array.from({ length: count }, (_, i) => ({
  x: reduce ? 8 + ((i * 17) % 84) : range(rng, 0, 100),
  y: reduce ? 6 + ((i * 37) % 70) : 0,
  size: range(rng, 18, 48),
  fall: range(rng, 14, 26),
  delay: -range(rng, 0, 26),
  sway: range(rng, 3, 6),
  swayDelay: -range(rng, 0, 6),
  v: i % 6,
  opacity: range(rng, 0.65, 1),
}))

// на сценах різання й купона сніг ледь помітний, щоб не заважав
const dim = computed(() => ['cut', 'coupon', 'finale'].includes(store.scene))
</script>

<template>
  <div class="snow" :class="{ dim, still: reduce }" aria-hidden="true">
    <template v-if="variants.length">
      <div
        v-for="(f, i) in flakes"
        :key="i"
        class="flake"
        :style="{
          left: `${f.x}%`,
          top: reduce ? `${f.y}%` : '0',
          width: `${f.size}px`,
          height: `${f.size}px`,
          animationDuration: `${f.fall}s`,
          animationDelay: `${f.delay}s`,
          opacity: f.opacity,
        }"
      >
        <div class="sway" :style="{ animationDuration: `${f.sway}s`, animationDelay: `${f.swayDelay}s` }">
          <img :src="variants[f.v]" alt="" draggable="false" />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.snow {
  position: fixed;
  inset: 0;
  z-index: var(--z-snow);
  pointer-events: none;
  overflow: hidden;
  transition: opacity 700ms ease;
}
.snow.dim {
  opacity: 0.3;
}
.flake {
  position: absolute;
  will-change: transform;
  animation: fall 20s linear infinite;
}
.sway {
  width: 100%;
  height: 100%;
  animation: sway 4s ease-in-out infinite alternate;
}
.flake img {
  display: block;
  width: 100%;
  height: 100%;
}
@keyframes fall {
  from { transform: translateY(-60px); }
  to { transform: translateY(calc(100vh + 60px)); }
}
@keyframes sway {
  from { transform: translateX(-14px) rotate(-25deg); }
  to { transform: translateX(14px) rotate(25deg); }
}
.still .flake,
.still .sway {
  animation: none;
}
</style>
