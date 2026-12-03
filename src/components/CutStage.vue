<script setup lang="ts">
// Сцена різання: 1) «дірка», 2) шматок-картка з двома гранями, 3) оверлей різання.
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'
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

let cutter: Cutter | null = null
const timers: number[] = []
const later = (ms: number, fn: () => void): void => {
  timers.push(window.setTimeout(fn, ms))
}

onMounted(() => {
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
    onSnip: (pt) => {
      sound.snip()
      emit('snip', pt)
    },
    onDone: () => {
      state.value = 'cut'
      sound.pop()
      emit('cut')
      later(120, () => (state.value = 'lifted'))
      later(520, () => {
        state.value = 'flipped'
        sound.rustle()
        emit('flip')
      })
      later(520 + 820, () => emit('revealed'))
    },
  })
})
onBeforeUnmount(() => {
  cutter?.destroy()
  timers.forEach((t) => window.clearTimeout(t))
})

defineExpose({
  auto: () => cutter?.auto(),
})
</script>

<template>
  <div ref="stageEl" class="cut-stage" :class="[`is-${state}`, { 'fly-away': flyAway }]">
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
