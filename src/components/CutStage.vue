<script setup lang="ts">
// Сцена різання: 1) «дірка», 2) шматок-картка з двома гранями, 3) оверлей різання.
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { can3D, withTimeout } from '../lib/webgl'
import { screenToUnit, type P2 } from '../lib/homography'
import type { Cut3D } from '../lib/three/cut3d'
import type { Memory, ShapeId } from '../content'
import { SHAPES } from '../lib/shapes'
import { createCutter, type Cutter } from '../lib/cutter'
import { sound } from '../lib/sound'
import ShapePhoto from './ShapePhoto.vue'
import SvgGrain from './SvgGrain.vue'

const props = withDefaults(
  defineProps<{ shape: ShapeId; src: string; focus?: Memory['focus']; debug?: boolean; flyAway?: boolean }>(),
  { focus: 'center', debug: false, flyAway: false },
)
const emit = defineEmits<{
  snip: [pt: { x: number; y: number }]
  cut: []
  flip: []
  revealed: []
}>()

const uid = useId()
const ids = { grain: `${uid}-grain`, inner: `${uid}-inner`, liftSh: `${uid}-lsh` }
const d = SHAPES[props.shape].d

const overlay = ref<SVGSVGElement | null>(null)
const stageEl = ref<HTMLElement | null>(null)
const state = ref<'idle' | 'cut' | 'lifted' | 'flipped'>('idle')

// ── 3D-шматок (three.js окремим чанком; без WebGL лишається CSS-переворот) ──
// канвас ширший за сцену: −150…450 × −330…420 (одиниці viewBox 300), щоб шматок міг злітати
const BOUNDS = { left: -150, top: -330, right: 450, bottom: 420 }
const glEl = ref<HTMLCanvasElement | null>(null)
const is3d = ref(false)
let three: Cut3D | null = null
let alive = true
const drop3d = (): void => {
  three?.destroy()
  three = null
  is3d.value = false
}
onMounted(async () => {
  if (!can3D() || !glEl.value) return
  try {
    const { mountCut3D } = await withTimeout(import('../lib/three/cut3d'), 8000)
    if (!alive || !glEl.value || state.value !== 'idle') return
    three = await mountCut3D({ canvas: glEl.value, shape: props.shape, focus: props.focus, bounds: BOUNDS, onContextLost: drop3d })
    if (!alive || state.value !== 'idle') return drop3d()
    three.setPhoto(props.src)
    is3d.value = true
  } catch (e) {
    console.warn('[gerda] 3D-різання недоступне, лишаю CSS', e)
    drop3d()
  }
})
watch(
  () => props.src,
  (s) => three?.setPhoto(s),
)
// канвас видно лише від вирізання до кінця польоту: під 3D-перегортанням аркуша він не потрібен
const glDone = ref(false)
watch(
  () => props.flyAway,
  (f) => {
    if (!f || !three) return
    three.flyAway()
    later(410, () => {
      glDone.value = true
      drop3d()
    })
  },
)

// аркуш може лежати в перспективі (CSS 3D): палець → координати паперу через гомографію за 4 кутами
const corners = ref<HTMLElement[]>([])
// кути кешуються: читати getBoundingClientRect на кожен рух пальця — це перерахунок розкладки
// всієї сцени щоразу (головна причина лагів різання). Поки палець ріже, аркуш нерухомий.
let cornerCache: { x: number; y: number }[] | null = null
let cornerAt = 0
const resetCorners = (): void => {
  cornerCache = null
}
function toLocal(cx: number, cy: number): P2 {
  const now = performance.now()
  if (!cornerCache || (!pressing && now - cornerAt > 400)) {
    cornerCache = corners.value.map((el) => {
      const r = el.getBoundingClientRect()
      return { x: r.left, y: r.top }
    })
    cornerAt = now
  }
  const c = cornerCache
  if (c.length !== 4) {
    const r = overlay.value?.getBoundingClientRect()
    if (!r) return { x: 0, y: 0 }
    return { x: ((cx - r.left) / r.width) * 300, y: ((cy - r.top) / r.height) * 300 }
  }
  const u = screenToUnit([c[0]!, c[1]!, c[2]!, c[3]!])(cx, cy)
  return { x: u.x * 300, y: u.y * 300 }
}

let pressing = false
let lastP = -1
const onPress = (): void => {
  resetCorners()
  pressing = true
}
const onRelease = (): void => {
  pressing = false
}

let cutter: Cutter | null = null
const timers: number[] = []
const later = (ms: number, fn: () => void): void => {
  timers.push(window.setTimeout(fn, ms))
}

onMounted(() => {
  // capture на window: спрацьовує раніше за обробник різалки
  window.addEventListener('pointerdown', onPress, true)
  window.addEventListener('pointerup', onRelease, true)
  window.addEventListener('pointercancel', onRelease, true)
  window.addEventListener('resize', resetCorners)
  if (!overlay.value) return
  cutter = createCutter({
    svg: overlay.value,
    d,
    closed: true,
    radius: 22,
    samples: 150,
    threshold: 0.9,
    debug: props.debug,
    shavingsParent: stageEl.value ?? undefined,
    toLocal,
    // прогрес сходинками по 5%: інакше стилі всього шматка з фото перераховувались на кожен рух
    onProgress: (p) => {
      const q = Math.round(p * 20) / 20
      if (q === lastP) return
      lastP = q
      stageEl.value?.style.setProperty('--p', q.toFixed(2))
    },
    onSnip: (pt) => {
      sound.snip()
      emit('snip', pt)
    },
    onDone: () => {
      state.value = 'cut'
      three?.cut()
      sound.pop()
      emit('cut')
      later(120, () => {
        state.value = 'lifted'
        three?.lift()
      })
      later(520, () => {
        state.value = 'flipped'
        three?.flip()
        sound.rustle()
        emit('flip')
      })
      later(520 + 820, () => emit('revealed'))
    },
  })
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onPress, true)
  window.removeEventListener('pointerup', onRelease, true)
  window.removeEventListener('pointercancel', onRelease, true)
  window.removeEventListener('resize', resetCorners)
  alive = false
  drop3d()
  cutter?.destroy()
  timers.forEach((t) => window.clearTimeout(t))
})

defineExpose({
  auto: () => cutter?.auto(),
})
</script>

<template>
  <div ref="stageEl" class="cut-stage" :class="[`is-${state}`, { 'fly-away': flyAway, is3d, 'gl-done': glDone }]">
    <canvas ref="glEl" class="gl" aria-hidden="true" />
    <span v-for="k in 4" :key="k" ref="corners" class="corner" :class="`c${k}`" aria-hidden="true" />
    <!-- 1. дірка -->
    <svg class="layer hole" viewBox="0 0 300 300" aria-hidden="true">
      <defs>
        <filter :id="ids.inner" x="-10%" y="-10%" width="120%" height="120%">
          <feOffset dx="0" dy="3" />
          <feGaussianBlur stdDeviation="4" result="o" />
          <feComposite in="SourceAlpha" in2="o" operator="out" result="ring" />
          <feFlood flood-color="#3e2a17" flood-opacity=".75" />
          <feComposite in2="ring" operator="in" result="sh" />
          <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="sh" /></feMerge>
        </filter>
      </defs>
      <path :d="d" fill="var(--kraft-deep)" :filter="`url(#${ids.inner})`" />
    </svg>

    <!-- 2. шматок -->
    <div class="layer piece">
      <div class="flipper">
        <div class="face front">
          <svg viewBox="0 0 300 300" aria-hidden="true">
            <defs>
              <SvgGrain :id="ids.grain" />
              <filter :id="ids.liftSh" x="-20%" y="-20%" width="140%" height="150%">
                <feGaussianBlur stdDeviation="7" />
              </filter>
            </defs>
            <path class="lift-shadow" :d="d" fill="rgba(40,25,15,.5)" :filter="`url(#${ids.liftSh})`" transform="translate(0 10)" />
            <path :d="d" fill="var(--paper)" />
            <path class="svg-grain" :d="d" :fill="`url(#${ids.grain})`" />
          </svg>
        </div>
        <div class="face back">
          <ShapePhoto :shape="shape" :src="src" :focus="focus" shadow />
        </div>
      </div>
    </div>

    <!-- 3. оверлей різання -->
    <svg ref="overlay" class="layer overlay" viewBox="0 0 300 300" />
  </div>
</template>

<style scoped>
.cut-stage {
  position: relative;
  width: 100%;
  aspect-ratio: 1;
}
.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.layer svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.corner {
  position: absolute;
  width: 0;
  height: 0;
  pointer-events: none;
}
.c1 { left: 0; top: 0; }
.c2 { left: 100%; top: 0; }
.c3 { left: 100%; top: 100%; }
.c4 { left: 0; top: 100%; }

/* поки ріжемо — шматок потроху відходить від аркуша: прорізи стають щілинами з тінню */
.is-idle .piece {
  transform: translateY(calc(var(--p, 0) * -2.5%)) scale(calc(1 + var(--p, 0) * 0.012));
  transition: transform 160ms ease-out;
}
.is-idle .hole {
  opacity: calc(var(--p, 0) * 1.2);
}
.is-idle .lift-shadow {
  opacity: calc(var(--p, 0) * 0.85);
}
.gl {
  position: absolute;
  z-index: 2;
  left: -50%;
  top: -110%;
  width: 200%;
  height: 250%;
  pointer-events: none;
  visibility: hidden;
}
.is3d:not(.is-idle):not(.gl-done) .gl {
  visibility: visible;
}
.gl-done .gl {
  display: none;
}
/* у 3D після вирізання HTML-шматок ховаємо — його місце займає паперова фігурка з канваса */
.is3d:not(.is-idle) .piece,
.gl-done .piece {
  visibility: hidden;
}
.overlay {
  overflow: visible;
  z-index: 3;
  transition: opacity 400ms ease;
}
.is-lifted .overlay,
.is-flipped .overlay {
  opacity: 0;
  pointer-events: none;
}

/* дірка з'являється після вирізання */
.hole {
  z-index: 0;
  opacity: 0;
  transition: opacity 200ms ease;
}
.cut-stage:not(.is-idle) .hole {
  opacity: 1;
}

/* шматок */
.piece {
  z-index: 1;
  perspective: 1100px;
  pointer-events: none;
  transition: transform 450ms var(--ease-bounce);
}
/* шматок піднімається й трохи зсувається — видно дірку під ним */
.is-lifted .piece,
.is-flipped .piece {
  transform: translate(3%, -6%) rotate(-3deg) scale(1.04);
}
.fly-away .piece {
  transform: translateY(-75vh) scale(0.45) rotate(10deg) !important;
  opacity: 0;
  transition:
    transform 480ms cubic-bezier(0.5, 0, 0.75, 0.2),
    opacity 480ms ease-in 120ms;
}
.flipper {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  transition: transform 800ms cubic-bezier(0.45, 0.05, 0.25, 1);
}
.is-flipped .flipper {
  transform: rotateY(180deg);
}
.face {
  position: absolute;
  inset: 0;
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}
.back {
  transform: rotateY(180deg);
}
.lift-shadow {
  opacity: 0;
  transition: opacity 400ms ease;
}
.is-lifted .lift-shadow,
.is-flipped .lift-shadow {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  /* переворот замінено на crossfade */
  .flipper,
  .is-flipped .flipper {
    transform: none;
    transition: none;
  }
  .back {
    transform: none;
    opacity: 0;
    transition: opacity 300ms ease;
  }
  .front {
    transition: opacity 300ms ease;
  }
  .is-flipped .back {
    opacity: 1;
  }
  .is-flipped .front {
    opacity: 0;
  }
}
</style>
