<script setup lang="ts">
import { useId } from 'vue'
import { content } from '../../content'
import { roughenPath } from '../../lib/paper'
import { mulberry32, range } from '../../lib/rng'
import SvgGrain from '../../components/SvgGrain.vue'

const grainId = `${useId()}-grain`

// Нитка: квадратична крива у viewBox 0 0 400 120
const P0 = { x: -6, y: 12 }
const P1 = { x: 200, y: 64 }
const P2 = { x: 406, y: 12 }
const THREAD = `M${P0.x} ${P0.y} Q${P1.x} ${P1.y} ${P2.x} ${P2.y}`

const at = (t: number) => ({
  x: (1 - t) ** 2 * P0.x + 2 * (1 - t) * t * P1.x + t ** 2 * P2.x,
  y: (1 - t) ** 2 * P0.y + 2 * (1 - t) * t * P1.y + t ** 2 * P2.y,
})
const angleAt = (t: number): number => {
  const dx = 2 * (1 - t) * (P1.x - P0.x) + 2 * t * (P2.x - P1.x)
  const dy = 2 * (1 - t) * (P1.y - P0.y) + 2 * t * (P2.y - P1.y)
  return (Math.atan2(dy, dx) * 180) / Math.PI
}

const COLORS = [
  { bg: 'var(--red)', ink: 'var(--paper)' },
  { bg: 'var(--paper)', ink: 'var(--red)' },
  { bg: 'var(--gold)', ink: 'var(--ink)' },
] as const

const W = 52
const H = 64
// рамка одного прапорця (з запасом під тінь і шум країв): точка кріплення (0,0) — у верхньому центрі
const BX = -W / 2 - 3
const BY = -3
const BW = W + 9
const BH = H + 10
const letters = [...content.name.toUpperCase()]
const rng = mulberry32(29)
const flags = letters.map((ch, i) => {
  const n = letters.length
  // прапорці займають середину нитки (над вікном)
  const t = 0.5 + (i - (n - 1) / 2) * (0.62 / Math.max(n, 5))
  const p = at(t)
  const shape = roughenPath(`M${-W / 2} 0 L${W / 2} 0 L0 ${H} Z`, 7, 0.55, 300 + i)
  return {
    ch,
    x: p.x,
    y: p.y,
    rot: angleAt(t) * 0.8,
    color: COLORS[i % COLORS.length]!,
    shape,
    dur: range(rng, 3, 5),
    delay: -range(rng, 0, 4),
  }
})
</script>

<template>
  <div class="bunting" aria-hidden="true">
    <svg class="thread" viewBox="0 0 400 120">
      <path :d="THREAD" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2" transform="translate(0 2)" />
      <path :d="THREAD" fill="none" stroke="var(--paper)" stroke-width="1.5" />
      <!-- кінці нитки прикріплені паперовими зірочками -->
      <g v-for="x in [6, 394]" :key="x" :transform="`translate(${x} 16)`">
        <circle r="4.5" fill="var(--gold)" />
        <circle r="1.6" fill="var(--kraft-deep)" />
      </g>
    </svg>
    <!-- кожен прапорець — окремий HTML-шар: гойдання йде на відеокарті, SVG малюється один раз -->
    <div
      v-for="(f, i) in flags"
      :key="i"
      class="flag-pos"
      :style="{
        left: `${(((f.x + BX) / 400) * 100).toFixed(3)}%`,
        top: `${(((f.y + BY) / 120) * 100).toFixed(3)}%`,
        transform: `rotate(${f.rot.toFixed(1)}deg)`,
      }"
    >
      <svg class="flag" :viewBox="`${BX} ${BY} ${BW} ${BH}`" :style="{ animationDuration: `${f.dur.toFixed(2)}s`, animationDelay: `${f.delay.toFixed(2)}s` }">
        <defs v-if="i === 0"><SvgGrain :id="grainId" /></defs>
        <!-- тінь — копія фігури, без фільтрів -->
        <path :d="f.shape" fill="rgba(8,10,30,.35)" transform="translate(2 4)" />
        <path :d="f.shape" :fill="f.color.bg" />
        <path class="svg-grain" :d="f.shape" :fill="`url(#${grainId})`" />
        <path :d="`M${-W / 2 + 2} 3 H${W / 2 - 2}`" stroke="rgba(0,0,0,.12)" stroke-width="1.2" />
        <text class="letter" x="0" y="31" :fill="f.color.ink" text-anchor="middle">{{ f.ch }}</text>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.bunting {
  position: relative;
  width: 100%;
  aspect-ratio: 400 / 120;
}
.thread {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.flag-pos {
  position: absolute;
  width: calc(100% * 61 / 400);
  aspect-ratio: 61 / 74;
  transform-origin: calc(100% * 29 / 61) calc(100% * 3 / 74);
}
.flag {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  transform-origin: calc(100% * 29 / 61) calc(100% * 3 / 74);
  animation: sway 4s ease-in-out infinite alternate;
}
@keyframes sway {
  from { transform: rotate(-4deg); }
  to { transform: rotate(4deg); }
}
@media (prefers-reduced-motion: reduce) {
  .flag { animation: none; }
}
.letter {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 34px;
}
</style>
