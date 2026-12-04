<script setup lang="ts">
// Паперові наліпки з Гердою: визирають із-за краю екрана чи предметів. Тап — підстрибує.
import { ref } from 'vue'
import { content } from '../content'
import { asset } from '../lib/asset'

export interface StickerSpot {
  /** номер наліпки, 1…content.stickers (береться по колу) */
  n: number
  /** позиція відносно батька (CSS-довжини): наліпка «приклеєна» до предмета */
  at: { left?: string; right?: string; top?: string; bottom?: string }
  /** ширина, CSS-довжина */
  w: string
  rot: number
  /** затримка появи, мс */
  delay?: number
}
defineProps<{ spots: StickerSpot[] }>()

const src = (n: number): string => asset(`stickers/${String(((n - 1) % content.stickers) + 1).padStart(2, '0')}.webp`)
const hopping = ref<Set<number>>(new Set())
function hop(i: number): void {
  const s = new Set(hopping.value)
  s.delete(i)
  hopping.value = s
  // перезапуск анімації наступним кадром
  requestAnimationFrame(() => {
    hopping.value = new Set(hopping.value).add(i)
  })
}
const done = (i: number): void => {
  const s = new Set(hopping.value)
  s.delete(i)
  hopping.value = s
}
</script>

<template>
  <div v-if="content.stickers" class="stickers" aria-hidden="true">
    <img
      v-for="(s, i) in spots"
      :key="i"
      class="sticker"
      :class="{ hop: hopping.has(i) }"
      :src="src(s.n)"
      alt=""
      draggable="false"
      decoding="async"
      :style="{
        ...s.at,
        width: s.w,
        '--r': `${s.rot}deg`,
        animationDelay: `${s.delay ?? 300}ms`,
      }"
      @pointerdown="hop(i)"
      @animationend="(e) => e.animationName.includes('hop') && done(i)"
    />
  </div>
</template>

<style scoped>
.stickers {
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
}
.sticker {
  position: absolute;
  height: auto;
  pointer-events: auto;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-drag: none;
  /* тінь статична: наліпка рухається лише коротко, після тапу */
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.12)) drop-shadow(0 5px 7px rgba(10, 10, 25, 0.35));
  transform: rotate(var(--r));
  opacity: 0;
  animation: stick-in 700ms var(--ease-bounce) forwards;
}
/* «ляп» — наліпку приклеюють: трохи більша й повернута, потім притискається */
@keyframes stick-in {
  from {
    opacity: 0;
    transform: translateY(-10px) rotate(calc(var(--r) * 2.2)) scale(1.25);
  }
  to {
    opacity: 1;
    transform: rotate(var(--r));
  }
}
.sticker.hop {
  opacity: 1;
  animation: stick-hop 520ms var(--ease-bounce);
}
@keyframes stick-hop {
  0% {
    transform: rotate(var(--r));
  }
  35% {
    transform: translateY(-14px) rotate(calc(var(--r) - 7deg)) scale(1.06);
  }
  65% {
    transform: translateY(-4px) rotate(calc(var(--r) + 5deg)) scale(1.02);
  }
  100% {
    transform: rotate(var(--r));
  }
}
@media (prefers-reduced-motion: reduce) {
  .sticker,
  .sticker.hop {
    animation: none;
    opacity: 1;
  }
}
</style>
