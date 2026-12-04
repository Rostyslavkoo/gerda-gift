<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { content } from '../content'
import { store, go } from '../store'
import { resolvePhoto } from '../lib/placeholder'
import { SHAPES } from '../lib/shapes'
import { mulberry32, range } from '../lib/rng'
import { can3D, withTimeout } from '../lib/webgl'
import type { Garland3D } from '../lib/three/garland3d'
import PaperButton from '../components/PaperButton.vue'
import ShapePhoto from '../components/ShapePhoto.vue'

const G = content.garland
const memories = content.memories
const n = memories.length
const ALLOW = 14 // припуск паперу навколо фото (одиниці viewBox 300)
// різна довжина ниток (частка розміру фігурки): висять «вразбрід», як справжня гірлянда
const DROP = [0.04, 0.22, 0.08, 0.26, 0.12, 0.18]

const areaEl = ref<HTMLElement | null>(null)
const W = ref(0)
const H = ref(0)
const photos = ref<string[]>(memories.map(() => ''))

let ro: ResizeObserver | null = null
onMounted(() => {
  memories.forEach((m, i) => {
    void resolvePhoto(m, i).then((src) => (photos.value[i] = src))
  })
  if (areaEl.value) {
    ro = new ResizeObserver(([entry]) => {
      if (!entry) return
      W.value = entry.contentRect.width
      H.value = entry.contentRect.height
    })
    ro.observe(areaEl.value)
  }
})
onBeforeUnmount(() => ro?.disconnect())

const rng = mulberry32(2024)
const sway = memories.map(() => ({ dur: range(rng, 2.6, 4.2), delay: -range(rng, 0, 4) }))

interface Item {
  i: number
  x: number
  y: number
  pin: number
  drop: number
  size: number
}
interface Row {
  d: string
  y0: number
  cy: number
  items: Item[]
}

/**
 * Розкладка: до 3 у рядку на вузьких екранах (<900px), до 5 ширше.
 * Фігурки більші, ніж у ТЗ (до 230px), і висять на нитках різної довжини.
 */
const layout = computed<{ rows: Row[]; items: Item[]; size: number }>(() => {
  const w = W.value
  const h = H.value
  if (!w || !h) return { rows: [], items: [], size: 0 }
  const maxPerRow = w < 900 ? 3 : 5
  const rowsN = Math.ceil(n / maxPerRow)
  const perRow = Math.ceil(n / rowsN)
  const rowH = h / rowsN
  const size = Math.min((w / perRow) * (w <= 600 ? 0.95 : 0.8), 230, rowH * 0.62)
  const sag = 0.3 * size
  const maxDrop = Math.max(...DROP)
  // висота одного рядка з фігурками (провис + прищіпка + найдовша нитка + фігурка);
  // увесь блок рядків центруємо по висоті області
  const contentH = 2 * sag + size * (1.25 + maxDrop)
  const pitch = rowsN > 1 ? Math.min(rowH, contentH + size * 0.35) : contentH
  const offset = Math.max(0, (h - (pitch * (rowsN - 1) + contentH)) / 2)
  const rows: Row[] = []
  const items: Item[] = []
  let k0 = 0
  for (let r = 0; r < rowsN; r++) {
    const count = Math.min(perRow, n - k0)
    const top = offset + r * pitch
    const y0 = top + 4
    const cy = top + 2 * sag
    const rowItems: Item[] = []
    for (let k = 0; k < count; k++) {
      const i = k0 + k
      const x = (w * (k + 1)) / (count + 1)
      const t = (x + 10) / (w + 20)
      const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y0
      const drop = DROP[i % DROP.length]!
      const it = { i, x, y, pin: size * 0.1 + drop * size, drop, size }
      rowItems.push(it)
      items.push(it)
    }
    rows.push({ d: `M-10 ${y0} Q${w / 2} ${cy} ${w + 10} ${y0}`, y0, cy, items: rowItems })
    k0 += count
  }
  return { rows, items, size }
})

/** Зсув коробки фото так, щоб верх паперу (hangY − припуск) був під прищіпкою. */
function boxStyle(it: Item): Record<string, string> {
  const shape = SHAPES[memories[it.i]!.shape]
  const s = it.size / 300
  return {
    width: `${it.size}px`,
    height: `${it.size}px`,
    left: `${-it.size / 2}px`,
    top: `${it.pin - (shape.hangY - ALLOW) * s}px`,
  }
}

function open(i: number): void {
  store.lightbox = i
}

// ── 3D (three.js окремим чанком): канвас сам ловить тапи/наведення/обертання;
//    HTML-кнопки лишаються для клавіатури й скрінрідера ──
const glEl = ref<HTMLCanvasElement | null>(null)
const is3d = ref(false)
let g3d: Garland3D | null = null
let alive = true
const sync = (): void => {
  const l = layout.value
  if (!g3d || !l.size) return
  let order = 0
  g3d.setLayout({
    w: W.value,
    h: H.value,
    size: l.size,
    rows: l.rows.map((r) => ({
      y0: r.y0,
      cy: r.cy,
      items: r.items.map((it) => ({ i: it.i, x: it.x, drop: it.drop, order: order++ })),
    })),
  })
}
const drop3d = (): void => {
  g3d?.destroy()
  g3d = null
  is3d.value = false
}
onMounted(async () => {
  if (!can3D() || !glEl.value) return
  try {
    const { mountGarland3D } = await withTimeout(import('../lib/three/garland3d'), 8000)
    if (!alive || !glEl.value) return
    g3d = await mountGarland3D({
      canvas: glEl.value,
      memories: memories.map((m, i) => ({ shape: m.shape, focus: m.focus, date: m.date, sway: sway[i]! })),
      onOpen: open,
      onContextLost: drop3d,
    })
    if (!alive) return drop3d()
    photos.value.forEach((src, i) => g3d?.setPhoto(i, src))
    sync()
    is3d.value = true
  } catch (e) {
    console.warn('[gerda] 3D-гірлянда недоступна, лишаю 2D', e)
    drop3d()
  }
})
onBeforeUnmount(() => {
  alive = false
  drop3d()
})
watch(layout, sync)
watch(photos, (list) => list.forEach((src, i) => g3d?.setPhoto(i, src)), { deep: true })
</script>

<template>
  <section class="scene garland bg-wall grain">
    <header class="head">
      <h1 class="title">{{ G.title }}</h1>
      <p class="text">{{ G.text }}</p>
    </header>

    <div ref="areaEl" class="area" :class="{ is3d }">
      <canvas ref="glEl" class="gl" aria-hidden="true" />
      <svg class="threads" :viewBox="`0 0 ${W || 1} ${H || 1}`" aria-hidden="true">
        <g v-for="(r, ri) in layout.rows" :key="ri">
          <path :d="r.d" fill="none" stroke="rgba(0,0,0,.28)" stroke-width="2" transform="translate(0 2)" />
          <path :d="r.d" fill="none" stroke="var(--paper)" stroke-width="1.5" />
        </g>
      </svg>

      <div
        v-for="(it, order) in layout.items"
        :key="it.i"
        class="hang"
        :style="{ left: `${it.x}px`, top: `${it.y}px`, animationDelay: `${order * 120}ms` }"
      >
        <div class="sway" :style="{ animationDuration: `${sway[it.i]!.dur}s`, animationDelay: `${sway[it.i]!.delay}s` }">
          <span class="string" :style="{ height: `${it.pin + it.size * 0.03}px` }" />
          <svg class="pin" viewBox="0 0 10 24" :style="{ height: `${Math.max(16, it.size * 0.16)}px`, top: `${it.pin - Math.max(16, it.size * 0.16) * 0.8}px` }" aria-hidden="true">
            <rect x="1" y="0" width="8" height="24" rx="1.6" fill="var(--kraft)" stroke="var(--kraft-deep)" stroke-width=".8" />
            <line x1="5" y1="1.5" x2="5" y2="22.5" stroke="var(--kraft-deep)" stroke-width=".9" />
            <rect x="0.4" y="9" width="9.2" height="3" rx="1" fill="#9aa1a8" />
          </svg>
          <button
            type="button"
            class="figure"
            :style="boxStyle(it)"
            :aria-label="memories[it.i]!.caption"
            @click="open(it.i)"
            @focus="g3d?.focus(it.i)"
            @blur="g3d?.focus(null)"
          >
            <ShapePhoto :shape="memories[it.i]!.shape" :src="photos[it.i] ?? ''" :focus="memories[it.i]!.focus" shadow />
          </button>
        </div>
      </div>
    </div>

    <div class="actions">
      <PaperButton :seed="41" variant="gold" size="l" @click="go('coupon')">{{ G.button }}</PaperButton>
    </div>
  </section>
</template>

<style scoped>
.garland {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding-top: calc(var(--sat) + clamp(16px, 4svh, 40px));
  padding-bottom: calc(var(--sab) + clamp(16px, 3svh, 32px));
}
.head {
  position: relative;
  z-index: 2;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 30ch;
  flex: none;
}
.text {
  font-size: var(--fs-m);
  opacity: 0.9;
}

.area {
  position: relative;
  z-index: 2;
  flex: 1 1 auto;
  min-height: 0;
  width: 100vw;
}
.threads {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}
.gl {
  position: absolute;
  z-index: 1;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.5s ease;
}
/* у 3D усе малює канвас і сам ловить тапи; HTML — невидимі кнопки для клавіатури */
.is3d .gl {
  z-index: 3;
  opacity: 1;
  pointer-events: auto;
  touch-action: none;
}
.is3d .threads,
.is3d .string,
.is3d .pin,
.is3d .figure > * {
  opacity: 0;
}
.is3d .hang {
  pointer-events: none;
}
/* під 3D-гірляндою 2D-фігурки невидимі: не гойдаємо їх даремно */
.is3d .sway {
  animation: none;
}
.is3d .figure:hover,
.is3d .figure:active {
  transform: none;
}
.hang {
  position: absolute;
  z-index: 2;
  width: 0;
  height: 0;
  animation: drop 900ms var(--ease-bounce) backwards;
}
@keyframes drop {
  from {
    transform: translateY(-110vh);
  }
  to {
    transform: none;
  }
}
.sway {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  animation: sway 3s ease-in-out infinite alternate;
}
@keyframes sway {
  from { transform: rotate(-3.5deg); }
  to { transform: rotate(3.5deg); }
}
.string {
  position: absolute;
  left: -0.75px;
  top: 0;
  width: 1.5px;
  background: var(--paper);
  opacity: 0.9;
}
.pin {
  position: absolute;
  z-index: 2;
  left: 0;
  transform: translateX(-50%);
  width: auto;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
}
.figure {
  position: absolute;
  z-index: 1;
  appearance: none;
  border: 0;
  padding: 0;
  background: none;
  cursor: pointer;
  border-radius: 20%;
  transition: transform 220ms var(--ease-bounce);
}
.figure:hover {
  transform: scale(1.04);
}
.figure:active {
  transform: scale(0.97);
}

.actions {
  position: relative;
  z-index: 2;
  flex: none;
}

@media (prefers-reduced-motion: reduce) {
  .hang {
    animation-duration: 200ms;
  }
  .sway {
    animation: none;
  }
}
</style>
