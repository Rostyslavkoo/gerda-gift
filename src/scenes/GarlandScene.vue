<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { can3D, withTimeout } from '../lib/webgl'
import type { Garland3D } from '../lib/three/garland3d'
import { content } from '../content'
import { store, go } from '../store'
import { resolvePhoto } from '../lib/placeholder'
import { SHAPES } from '../lib/shapes'
import { mulberry32, range } from '../lib/rng'
import PaperButton from '../components/PaperButton.vue'
import ShapePhoto from '../components/ShapePhoto.vue'

const G = content.garland
const memories = content.memories
const n = memories.length
const ALLOW = 14 // припуск паперу навколо фото (одиниці viewBox 300)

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
  size: number
}
interface Row {
  d: string
  top: number
}

/** Розкладка: ≤3 у рядку до 600px, ≤5 ширше; нитка — квадратична крива з провисом 0.35·size. */
const layout = computed<{ rows: Row[]; items: Item[]; size: number }>(() => {
  const w = W.value
  const h = H.value
  if (!w || !h) return { rows: [], items: [], size: 0 }
  const maxPerRow = window.innerWidth <= 600 ? 3 : 5
  const rowsN = Math.ceil(n / maxPerRow)
  const perRow = Math.ceil(n / rowsN)
  const rowH = h / rowsN
  const size = Math.min((w / perRow) * 0.8, 150, rowH * 0.62)
  const sag = 0.35 * size
  const rows: Row[] = []
  const items: Item[] = []
  // блок рядків центруємо по вертикалі: висота рядка = провис + прищіпка + фігурка + відступ
  const pitch = Math.min(rowH, sag + size * 1.35)
  const offset = Math.max(0, (h - pitch * rowsN) / 2)
  let k0 = 0
  for (let r = 0; r < rowsN; r++) {
    const count = Math.min(perRow, n - k0)
    const top = offset + r * pitch
    const y0 = top + 4
    const cy = top + 2 * sag
    rows.push({ d: `M-10 ${y0} Q${w / 2} ${cy} ${w + 10} ${y0}`, top })
    for (let k = 0; k < count; k++) {
      const x = (w * (k + 1)) / (count + 1)
      const t = (x + 10) / (w + 20)
      const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t ** 2 * y0
      items.push({ i: k0 + k, x, y, pin: size * 0.1, size })
    }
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

// ── 3D (three.js окремим чанком; HTML-фігурки лишаються кнопками для тапу й фокуса) ──
const glEl = ref<HTMLCanvasElement | null>(null)
const is3d = ref(false)
let g3d: Garland3D | null = null
let alive = true
const sync = (): void => {
  if (!g3d) return
  g3d.setLayout(W.value, H.value, layout.value.items.map((it, order) => ({ ...it, order })))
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
    g3d = await mountGarland3D(
      glEl.value,
      memories.map((m, i) => ({ shape: m.shape, focus: m.focus, sway: sway[i]! })),
      drop3d,
    )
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

// крутити фігурку пальцем; якщо крутили — не відкривати лайтбокс
let drag: { id: number; x: number; moved: number } | null = null
function onDown(e: PointerEvent): void {
  if (!is3d.value || !e.isPrimary) return
  drag = { id: e.pointerId, x: e.clientX, moved: 0 }
}
function onMove(e: PointerEvent, i: number): void {
  if (!drag || drag.id !== e.pointerId) return
  const dx = e.clientX - drag.x
  drag.x = e.clientX
  drag.moved += Math.abs(dx)
  if (drag.moved > 6) {
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    g3d?.spin(i, dx * 0.35)
  }
}
let suppressClick = false
function onUp(): void {
  suppressClick = !!drag && drag.moved > 10
  drag = null
}

function open(i: number): void {
  if (suppressClick) {
    suppressClick = false
    return
  }
  store.lightbox = i
}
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
          <svg class="pin" viewBox="0 0 10 24" :style="{ height: `${Math.max(16, it.size * 0.16)}px`, top: `${it.pin * 0.2}px` }" aria-hidden="true">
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
            @pointerdown="onDown"
            @pointermove="onMove($event, it.i)"
            @pointerup="onUp"
            @pointercancel="onUp"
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
.is3d .gl {
  opacity: 1;
}
/* у 3D видно картки з канваса; HTML лишається невидимими кнопками */
.is3d .string,
.is3d .pin,
.is3d .figure > * {
  opacity: 0;
}
.is3d .figure {
  touch-action: none;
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
