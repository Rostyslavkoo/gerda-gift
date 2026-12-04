<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { content } from '../../content'
import { store } from '../../store'
import { roughenPath } from '../../lib/paper'
import { sound } from '../../lib/sound'
import SvgGrain from '../../components/SvgGrain.vue'

const emit = defineEmits<{ lift: []; fly: []; open: [] }>()

const uid = useId()
const ids = {
  grain: `${uid}-grain`,
  pillowShadow: `${uid}-psh`,
  backShadow: `${uid}-bsh`,
  blanketShadow: `${uid}-blsh`,
  envShadow: `${uid}-esh`,
  envGlow: `${uid}-eglow`,
  blanketClip: `${uid}-blclip`,
  pillowShade: `${uid}-pshade`,
}
const url = (id: string): string => `url(#${id})`

// ── bed-back ─────────────────────────────────────────
const HEART_HOLE =
  'M200 101 C196 98 187 93 186 86 C185 80 189 76 194 76 C197 76 199 78 200 80.5 C201 78 203 76 206 76 C211 76 215 80 214 86 C213 93 204 98 200 101 Z'
const HEADBOARD =
  roughenPath('M62 236 V100 C62 70 90 56 130 53 Q200 42 270 53 C310 56 338 70 338 100 V236 Z', 8, 0.7, 501) +
  ' ' +
  HEART_HOLE
const HEADBOARD_INNER = 'M76 230 V104 C76 82 98 70 134 67 Q200 57 266 67 C302 70 324 82 324 104 V230'
const POSTS = [
  roughenPath('M44 300 V80 H64 V300 Z', 8, 0.6, 511),
  roughenPath('M336 300 V80 H356 V300 Z', 8, 0.6, 512),
]
const SHEET = roughenPath('M40 178 Q40 160 58 160 H342 Q360 160 360 178 V304 H40 Z', 8, 0.6, 521)

// ── envelope ─────────────────────────────────────────
const ENVELOPE = roughenPath('M155 140 H245 V198 H155 Z', 7, 0.5, 531)
const STAR_SEAL = (() => {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 9 : 4
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${(200 + Math.cos(a) * r).toFixed(2)} ${(171 + Math.sin(a) * r).toFixed(2)}`)
  }
  return `M${pts.join(' L')} Z`
})()

// ── pillow ───────────────────────────────────────────
const PILLOW = roughenPath(
  'M88 126 Q86 111 102 111 Q200 103 298 111 Q314 111 312 126 Q319 160 312 194 Q314 209 298 209 Q200 216 102 209 Q86 209 88 194 Q81 160 88 126 Z',
  7, 0.6, 541,
)
const PILLOW_SEAM = 'M104 124 Q200 117 296 124 Q302 160 296 196 Q200 203 104 196 Q98 160 104 124 Z'
const PATCH = 'M283 141 C281 139.5 276 137 275.5 133 C275 130 277 128 279.5 128 C281 128 282.4 129 283 130.4 C283.6 129 285 128 286.5 128 C289 128 291 130 290.5 133 C290 137 285 139.5 283 141 Z'

// ── blanket ──────────────────────────────────────────
const BLANKET = (() => {
  let d = 'M-6 306 V222'
  for (let x = -6; x < 404; x += 26) d += ' a13 9 0 0 1 26 0'
  return roughenPath(d + ' V306 Z', 5, 0.6, 551)
})()
const STITCH = (() => {
  let d = 'M-6 230'
  for (let x = -6; x < 404; x += 26) d += ' a13 9 0 0 1 26 0'
  return d
})()
const ORNAMENT = (() => {
  const rh: string[] = []
  const tri: string[] = []
  const dots: Array<{ x: number; y: number }> = []
  for (let x = 6; x < 400; x += 28) {
    rh.push(`M${x} 249 L${x + 8} 258 L${x} 267 L${x - 8} 258 Z`)
    dots.push({ x, y: 258 })
    const m = x + 14
    tri.push(`M${m - 5} 249 L${m + 5} 249 L${m} 254.5 Z`, `M${m - 5} 267 L${m + 5} 267 L${m} 261.5 Z`)
  }
  return { rhombs: rh.join(' '), tris: tri.join(' '), dots }
})()

// ── взаємодія ────────────────────────────────────────
const lifted = computed(() => store.pillowLifted)
const touched = ref(false)
const dragY = ref(0)
const dragging = ref(false)
const flying = ref(false)
const envRef = ref<SVGSVGElement | null>(null)

let startX = 0
let startY = 0
let pointerId: number | null = null

function lift(): void {
  if (store.pillowLifted) return
  touched.value = true
  dragging.value = false
  dragY.value = 0
  store.pillowLifted = true
  sound.rustle()
  emit('lift')
}

function onDown(e: PointerEvent): void {
  if (!e.isPrimary || store.pillowLifted) return
  touched.value = true
  pointerId = e.pointerId
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  startX = e.clientX
  startY = e.clientY
  dragging.value = true
}
function onMove(e: PointerEvent): void {
  if (!dragging.value || e.pointerId !== pointerId) return
  const dy = e.clientY - startY
  dragY.value = Math.max(-90, Math.min(12, dy * 0.5))
}
function onUp(e: PointerEvent): void {
  if (!dragging.value || e.pointerId !== pointerId) return
  pointerId = null
  const dx = e.clientX - startX
  const dy = e.clientY - startY
  const isTap = Math.hypot(dx, dy) < 10
  if (isTap || -dy > 50) lift()
  else {
    dragging.value = false
    dragY.value = 0
  }
}
function onCancel(): void {
  pointerId = null
  dragging.value = false
  dragY.value = 0
}
function onKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    lift()
  }
}

const pillowStyle = computed(() => {
  if (store.pillowLifted) return { transform: 'translateY(-22%) rotate(-9deg)' }
  if (dragging.value) return { transform: `translateY(${dragY.value}px)`, transition: 'none' }
  return { transform: 'none' }
})

function openEnvelope(): void {
  if (!store.pillowLifted || flying.value) return
  const el = envRef.value
  flying.value = true
  emit('fly')
  if (el) {
    const box = el.getBoundingClientRect()
    // центр конверта у viewBox (200,169) → у пікселях
    const ex = box.left + (200 / 400) * box.width
    const ey = box.top + (169 / 300) * box.height
    const tx = window.innerWidth / 2 - ex
    const ty = window.innerHeight / 2 - ey
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.animate(
      [
        { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
        { transform: `translate(${tx}px, ${ty}px) scale(2.4) rotate(-3deg)` },
      ],
      { duration: reduce ? 200 : 650, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' },
    )
    window.setTimeout(() => emit('open'), reduce ? 150 : 520)
  } else emit('open')
}
function onEnvKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault()
    openEnvelope()
  }
}
</script>

<template>
  <div class="bed" :class="{ lifted, flying }">
    <!-- bed-back: узголів'я та простирадло -->
    <svg class="layer" viewBox="0 0 400 300" aria-hidden="true">
      <defs>
        <SvgGrain :id="ids.grain" />
        <filter :id="ids.backShadow" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#0c1026" flood-opacity=".45" />
        </filter>
      </defs>
      <g :filter="url(ids.backShadow)">
        <path :d="HEADBOARD" fill="var(--kraft)" fill-rule="evenodd" />
      </g>
      <path class="svg-grain" :d="HEADBOARD" fill-rule="evenodd" :fill="url(ids.grain)" />
      <path :d="HEADBOARD_INNER" fill="none" stroke="var(--kraft-deep)" stroke-width="2" stroke-dasharray="6 5" opacity=".7" />
      <g :filter="url(ids.backShadow)">
        <path v-for="(d, i) in POSTS" :key="i" :d="d" fill="var(--kraft-deep)" />
        <circle cx="54" cy="74" r="12" fill="var(--kraft-deep)" />
        <circle cx="346" cy="74" r="12" fill="var(--kraft-deep)" />
      </g>
      <g class="svg-grain" :fill="url(ids.grain)">
        <path v-for="(d, i) in POSTS" :key="i" :d="d" />
        <circle cx="54" cy="74" r="12" />
        <circle cx="346" cy="74" r="12" />
      </g>
      <g :filter="url(ids.backShadow)">
        <path :d="SHEET" fill="var(--paper-2)" />
      </g>
      <path class="svg-grain" :d="SHEET" :fill="url(ids.grain)" />
    </svg>

    <!-- envelope -->
    <svg
      ref="envRef"
      class="layer envelope"
      viewBox="0 0 400 300"
    >
      <defs>
        <filter :id="ids.envGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter :id="ids.envShadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#3b1410" flood-opacity=".4" />
        </filter>
      </defs>
      <rect class="env-glow" x="142" y="128" width="116" height="84" rx="16" fill="var(--gold)" :filter="url(ids.envGlow)" />
      <g
        class="env-body"
        role="button"
        :tabindex="lifted ? 0 : -1"
        :aria-label="content.night.tagAfterLift[1]"
        :aria-hidden="!lifted"
        @click="openEnvelope"
        @keydown="onEnvKey"
      >
        <rect x="140" y="126" width="120" height="86" fill="transparent" />
        <g :filter="url(ids.envShadow)">
          <path :d="ENVELOPE" fill="var(--red)" />
        </g>
        <path class="svg-grain" :d="ENVELOPE" :fill="url(ids.grain)" />
        <path
          d="M158 143 L200 172 L242 143 M158 195 L190 167 M242 195 L210 167"
          fill="none"
          stroke="var(--paper)"
          stroke-width="1.6"
          stroke-linecap="round"
          opacity=".85"
        />
        <path :d="STAR_SEAL" fill="var(--gold)" stroke="#c99a35" stroke-width=".8" stroke-linejoin="round" />
      </g>
    </svg>

    <!-- «дихання» подушки окремим шаром: анімується весь шар (на відеокарті), а не вміст SVG із тінню -->
    <svg v-if="!touched" class="layer ring" viewBox="0 0 400 300" aria-hidden="true">
      <path :d="PILLOW" fill="none" stroke="var(--gold)" stroke-width="4" />
    </svg>

    <!-- pillow -->
    <svg class="layer pillow" :style="pillowStyle" viewBox="0 0 400 300">
      <defs>
        <filter :id="ids.pillowShadow" x="-15%" y="-25%" width="130%" height="160%">
          <feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#2a1d14" flood-opacity=".35" />
        </filter>
        <radialGradient :id="ids.pillowShade" cx=".5" cy=".42" r=".62">
          <stop offset=".45" stop-color="#e6d6ba" stop-opacity="0" />
          <stop offset="1" stop-color="#d9c6a4" stop-opacity=".75" />
        </radialGradient>
      </defs>
      <g
        class="pillow-hit"
        role="button"
        :tabindex="lifted ? -1 : 0"
        :aria-label="content.night.tag[1]"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onCancel"
        @keydown="onKey"
      >
        <g :filter="url(ids.pillowShadow)">
          <path class="pillow-shape" :d="PILLOW" fill="var(--paper)" />
        </g>
        <path :d="PILLOW" :fill="url(ids.pillowShade)" />
        <path class="svg-grain" :d="PILLOW" :fill="url(ids.grain)" />
        <path :d="PILLOW_SEAM" fill="none" stroke="#d8cbb3" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round" />
        <path :d="PATCH" fill="var(--red)" />
        <path :d="PATCH" fill="none" stroke="var(--paper)" stroke-width=".9" stroke-dasharray="1.6 1.6" transform="translate(283 134) scale(.72) translate(-283 -134)" />
      </g>
    </svg>

    <!-- blanket -->
    <svg class="layer blanket" viewBox="0 0 400 300" aria-hidden="true">
      <defs>
        <filter :id="ids.blanketShadow" x="-5%" y="-30%" width="110%" height="140%">
          <feDropShadow dx="0" dy="-2" stdDeviation="3.5" flood-color="#1b0b08" flood-opacity=".4" />
        </filter>
        <clipPath :id="ids.blanketClip"><path :d="BLANKET" /></clipPath>
      </defs>
      <g :filter="url(ids.blanketShadow)">
        <path :d="BLANKET" fill="var(--red)" />
      </g>
      <path class="svg-grain" :d="BLANKET" :fill="url(ids.grain)" />
      <g :clip-path="url(ids.blanketClip)">
      <path :d="STITCH" fill="none" stroke="var(--paper)" stroke-width="1.4" stroke-dasharray="3.5 3.5" opacity=".65" />
      <rect x="-6" y="243" width="412" height="2.6" fill="var(--paper)" />
      <rect x="-6" y="271" width="412" height="2.6" fill="var(--paper)" />
      <path :d="ORNAMENT.rhombs" fill="var(--paper)" />
      <path :d="ORNAMENT.tris" fill="var(--paper)" />
      <circle v-for="(p, i) in ORNAMENT.dots" :key="i" :cx="p.x" :cy="p.y" r="2.4" fill="var(--red)" />
      <circle v-for="(p, i) in ORNAMENT.dots" :key="`o${i}`" :cx="p.x + 14" cy="258" r="1.8" fill="var(--paper)" />
      <path class="svg-grain" d="M-6 243 H406 V274 H-6 Z" :fill="url(ids.grain)" />
      </g>
    </svg>
  </div>
</template>

<style scoped>
.bed {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  touch-action: none;
}
.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.layer > * {
  pointer-events: none;
}

/* подушка */
.pillow {
  transform-origin: 50% 53.3%;
  transition: transform 700ms var(--ease-bounce);
}
.pillow-hit {
  pointer-events: auto;
  cursor: pointer;
  touch-action: none;
}
.pillow-hit:focus-visible {
  outline: none;
}
.pillow-hit:focus-visible .pillow-shape {
  stroke: var(--gold);
  stroke-width: 3;
  stroke-dasharray: 6 5;
}
.ring {
  transform-origin: 50% 53.3%;
  animation: breathe 2.4s ease-out infinite;
  opacity: 0;
}
@keyframes breathe {
  0% { transform: scale(0.98); opacity: 0; }
  25% { opacity: 0.85; }
  100% { transform: scale(1.1); opacity: 0; }
}

/* конверт */
.envelope {
  transform-origin: 50% 56.3%;
}
.env-glow {
  opacity: 0;
  transition: opacity 600ms var(--ease-in-paper) 250ms;
}
.lifted .env-glow {
  opacity: 0.75;
}
.env-body {
  transform-box: fill-box;
  transform-origin: 50% 60%;
}
.lifted .env-body {
  pointer-events: auto;
  cursor: pointer;
}
/* ворушиться весь шар конверта: так анімація лишається на відеокарті */
.lifted:not(.flying) .envelope {
  animation: wiggle 2.2s ease-in-out 700ms infinite;
}
.lifted .env-body > * {
  pointer-events: auto;
}
.flying .envelope {
  z-index: 5;
}
.flying .env-body {
  animation: none;
}
.flying .env-glow {
  opacity: 0;
  transition: opacity 120ms linear;
}
@keyframes wiggle {
  0%, 60%, 100% { transform: rotate(0deg) translateY(0); }
  70% { transform: rotate(-3deg) translateY(-0.7%); }
  80% { transform: rotate(2.5deg) translateY(-0.35%); }
  90% { transform: rotate(-1deg) translateY(0); }
}

.blanket {
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .pillow { transition-duration: 200ms; }
  .ring, .lifted:not(.flying) .envelope { animation: none; }
}
</style>
