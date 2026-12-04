<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { canDecor3D, withTimeout } from '../../lib/webgl'
import type { Window3D } from '../../lib/three/window3d'
import { content } from '../../content'
import { roughenPath } from '../../lib/paper'
import { mulberry32, range } from '../../lib/rng'
import SvgGrain from '../../components/SvgGrain.vue'
import NightSanta from './NightSanta.vue'
import { LITE } from '../../lib/webgl'
import { rasterize, type RasterBox } from '../../lib/svgRaster'

const uid = useId()
const ids = {
  arch: `${uid}-arch`,
  sky: `${uid}-sky`,
  moonMask: `${uid}-moon`,
  moonGlow: `${uid}-mglow`,
  glow: `${uid}-glow`,
  layerShadow: `${uid}-lsh`,
  frameShadow: `${uid}-fsh`,
  grain: `${uid}-grain`,
}
const url = (id: string): string => `url(#${id})`

// ── 3D-діорама (three.js вантажиться окремим чанком; SVG — фолбек) ──
const svgEl = ref<SVGSVGElement | null>(null)
const glEl = ref<HTMLCanvasElement | null>(null)
const is3d = ref(false)
let win3d: Window3D | null = null
let alive = true
const fallback = (): void => {
  is3d.value = false
  win3d?.destroy()
  win3d = null
}
onMounted(async () => {
  if (!canDecor3D() || !svgEl.value || !glEl.value) return
  try {
    const { mountWindow3D } = await withTimeout(import('../../lib/three/window3d'), 8000)
    if (!alive || !svgEl.value || !glEl.value) return
    const cs = getComputedStyle(document.documentElement)
    win3d = await mountWindow3D({
      canvas: glEl.value,
      svg: svgEl.value,
      arch: ARCH,
      line: content.night.windowLine
        ? {
            text: content.night.windowLine,
            x: 38,
            y: 136,
            rotate: -4,
            size: 17,
            color: cs.getPropertyValue('--paper').trim(),
            opacity: 0.8,
            font: cs.getPropertyValue('--font-hand').trim(),
          }
        : undefined,
      onContextLost: fallback,
    })
    if (!alive) return win3d.destroy()
    is3d.value = true
  } catch (e) {
    console.warn('[gerda] 3D-вікно недоступне, лишаю SVG', e)
    fallback()
  }
})
onBeforeUnmount(() => {
  alive = false
  win3d?.destroy()
})

// ── «плаский» режим для телефона ─────────────────────────
// Анімації всередині SVG (зірки, Миколай) не йдуть на відеокарту: щокадру браузер
// перемальовував увесь SVG разом із розмитими тінями. Тут статичні шари один раз
// растеризуються в канваси, а зірки й Миколай — окремі HTML-шари між ними (лише transform/opacity).
const BOX: RasterBox = { x: -12, y: -12, w: 324, h: 386 }
const flat = ref(false)
const backEl = ref<HTMLCanvasElement | null>(null)
const midEl = ref<HTMLCanvasElement | null>(null)
const frontEl = ref<HTMLCanvasElement | null>(null)
const pct = (v: number, o: number, len: number): string => `${(((v - o) / len) * 100).toFixed(3)}%`
const SVGNS = 'http://www.w3.org/2000/svg'

async function mountFlat(): Promise<void> {
  const svg = svgEl.value
  if (!svg) return
  const defs = svg.querySelector('defs')
  const layer = (n: string): Element | null => svg.querySelector(`[data-layer="${n}"]`)
  /** клони шарів у групі з аркою-кліпом */
  const clipped = (names: string[], drop = ''): Element => {
    const g = document.createElementNS(SVGNS, 'g')
    g.setAttribute('clip-path', url(ids.arch))
    for (const n of names) {
      const c = layer(n)?.cloneNode(true) as Element | undefined
      if (!c) continue
      if (drop) c.querySelectorAll(drop).forEach((e) => e.remove())
      g.append(c)
    }
    return g
  }
  const w = svg.getBoundingClientRect().width * 1.08 || 300
  const scale = Math.min(3, Math.max(1, (w * Math.min(window.devicePixelRatio || 1, 2.5)) / BOX.w))
  const frame = layer('frame')
  const [back, mid, front] = await Promise.all([
    rasterize([clipped(['sky'], '[data-layer="stars"]')], defs, BOX, scale),
    rasterize([clipped(['far', 'mid'])], defs, BOX, scale),
    rasterize([clipped(['near']), ...(frame ? [frame] : [])], defs, BOX, scale),
  ])
  // рукописний рядок — на небо (у SVG-зображенні веб-шрифти недоступні)
  const line = content.night.windowLine
  const ctx = back.getContext('2d')
  if (line && ctx) {
    const cs = getComputedStyle(document.documentElement)
    const font = `17px ${cs.getPropertyValue('--font-hand').trim()}`
    await document.fonts.load(font).catch(() => [])
    ctx.save()
    ctx.scale(scale, scale)
    ctx.translate(38 - BOX.x, 136 - BOX.y)
    ctx.rotate((-4 * Math.PI) / 180)
    ctx.globalAlpha = 0.8
    ctx.fillStyle = cs.getPropertyValue('--paper').trim()
    ctx.font = font
    ctx.fillText(line, 0, 0)
    ctx.restore()
  }
  if (!alive) return
  flat.value = true
  await nextTick()
  for (const [el, src] of [[backEl.value, back], [midEl.value, mid], [frontEl.value, front]] as const) {
    if (!el) continue
    el.width = src.width
    el.height = src.height
    el.getContext('2d')?.drawImage(src, 0, 0)
  }
}
onMounted(() => {
  if (!LITE || canDecor3D()) return
  mountFlat().catch((e) => console.warn('[gerda] пласке вікно не вдалося, лишаю SVG', e))
})

const ARCH = 'M28 352 V150 A122 122 0 0 1 272 150 V352 Z'
const FRAME = 'M10 360 V150 A140 140 0 0 1 290 150 V360 Z ' + ARCH

// ── зірки ──────────────────────────────────────────────
const STAR5 = (() => {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 1 : 0.45
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${(Math.cos(a) * r).toFixed(3)} ${(Math.sin(a) * r).toFixed(3)}`)
  }
  return `M${pts.join(' L')} Z`
})()

interface Star { x: number; y: number; s: number; rot: number; dur: number; delay: number }
const stars: Star[] = (() => {
  const rng = mulberry32(3)
  const out: Star[] = []
  let guard = 0
  while (out.length < 18 && guard++ < 500) {
    const x = range(rng, 40, 260)
    const y = range(rng, 44, 222)
    const inArch = y >= 150 || (x - 150) ** 2 + (y - 150) ** 2 < 112 ** 2
    const nearMoon = (x - 218) ** 2 + (y - 104) ** 2 < 38 ** 2
    const onText = x < 150 && y > 112 && y < 146
    const crowded = out.some((s) => (s.x - x) ** 2 + (s.y - y) ** 2 < 22 ** 2)
    const onBars = Math.abs(x - 150) < 7 || Math.abs(y - 150) < 7
    if (!inArch || nearMoon || onText || crowded || onBars) continue
    out.push({ x, y, s: range(rng, 2.6, 5.4), rot: range(rng, -30, 30), dur: range(rng, 2, 5), delay: -range(rng, 0, 5) })
  }
  return out
})()

// ── дальній шар (#33467c): купол, вежі ──────────────────
const far = {
  base: roughenPath(
    'M24 356 L24 272 L40 272 L40 266 L58 266 L58 274 L70 274 L70 258 L84 258 L84 250 L106 250 L106 258 L122 258 L122 266 L131 266 L131 248 L141 248 L141 266 L158 266 L158 262 L169 262 L169 250 L179 250 L179 262 L196 262 L196 270 L210 270 L210 254 L236 254 L236 268 L250 268 L250 260 L262 260 L262 272 L276 272 L276 356 Z',
    6, 0.5, 11,
  ),
  extras: [
    'M86 251 V240 H104 V251 Z', // барабан
    'M84 241 A11 11 0 0 1 106 241 Z', // купол
    'M93.5 232 H96.5 V224 H93.5 Z', // ліхтар
    'M94.4 224 V218 H95.6 V224 Z M92.6 220 H97.4 V221.2 H92.6 Z', // хрестик
    'M130 249 L136 228 L142 249 Z', // шпиль
    'M168 251 L174 234 L180 251 Z', // шпиль
    'M213 255 V246 H233 V255 Z', // барабан Метрополіса
    'M211.5 247 A11.5 9.5 0 0 1 234.5 247 Z',
    'M223 238 L220.5 233.5 L223 228.5 L225.5 233.5 Z', // статуя
  ],
}

// ── середній шар (#222f5a): будинки з вікнами ───────────
interface Bld { x: number; w: number; top: number; roof: 'flat' | 'gable' | 'step' }
const BLDS: Bld[] = [
  { x: 22, w: 34, top: 286, roof: 'flat' },
  { x: 56, w: 28, top: 280, roof: 'gable' },
  { x: 84, w: 40, top: 293, roof: 'step' },
  { x: 124, w: 30, top: 283, roof: 'flat' },
  { x: 154, w: 36, top: 297, roof: 'gable' },
  { x: 190, w: 30, top: 281, roof: 'flat' },
  { x: 220, w: 32, top: 291, roof: 'step' },
  { x: 252, w: 30, top: 284, roof: 'gable' },
]
function bldPath(b: Bld): string {
  const { x, w, top } = b
  const r = x + w
  if (b.roof === 'gable') return `M${x} 360 V${top} L${x + w / 2} ${top - 11} L${r} ${top} V360 Z`
  if (b.roof === 'step') return `M${x} 360 V${top} H${x + 6} V${top - 6} H${r - 6} V${top} H${r} V360 Z`
  return `M${x} 360 V${top} H${x + 2} V${top - 3} H${r - 2} V${top} H${r} V360 Z`
}
const mid = BLDS.map((b, i) => roughenPath(bldPath(b), 6, 0.45, 40 + i))

interface Win { x: number; y: number; lit: boolean }
const windows: Win[] = (() => {
  const rng = mulberry32(17)
  const out: Win[] = []
  for (const b of BLDS) {
    const cols = Math.max(1, Math.floor((b.w - 6) / 9))
    const x0 = b.x + (b.w - (cols * 9 - 5)) / 2
    for (let row = 0; row < 4; row++) {
      for (let c = 0; c < cols; c++) {
        out.push({ x: x0 + c * 9, y: b.top + 7 + row * 11, lit: rng() < 0.42 })
      }
    }
  }
  return out
})()
const litWins = windows.filter((w) => w.lit)
const darkWins = windows.filter((w) => !w.lit)

// ── ближній шар (#151c3a): черепичні дахи, димарі, антена ─
const near = roughenPath(
  'M20 364 L20 327 L52 309 L84 327 L91 327 L91 313 L101 313 L101 327 L112 327 L141 305 L170 327 L178 327 L178 314 L187 314 L187 327 L198 327 L229 303 L260 324 L282 324 L282 364 Z',
  6, 0.6, 77,
)
const tiles = [336, 346, 356]
  .map((y, i) => {
    let d = `M${20 + (i % 2) * 5} ${y}`
    for (let x = 20 + (i % 2) * 5; x < 280; x += 10) d += ` q5 4 10 0`
    return d
  })
  .join(' ')
</script>

<template>
  <div class="window-box" :class="{ is3d, flat }">
  <canvas ref="glEl" class="window-gl" aria-hidden="true" />
  <div v-if="flat" class="flat-win" aria-hidden="true">
    <canvas ref="backEl" class="fl" />
    <span
      v-for="(s, i) in stars"
      :key="i"
      class="fl-star"
      :style="{
        left: pct(s.x - s.s, BOX.x, BOX.w),
        top: pct(s.y - s.s, BOX.y, BOX.h),
        width: pct(BOX.x + s.s * 2, BOX.x, BOX.w),
        transform: `rotate(${s.rot.toFixed(0)}deg)`,
        animationDuration: `${s.dur.toFixed(2)}s`,
        animationDelay: `${s.delay.toFixed(2)}s`,
      }"
    >
      <svg viewBox="-1 -1 2 2"><path :d="STAR5" fill="var(--paper)" /></svg>
    </span>
    <canvas ref="midEl" class="fl" />
    <div class="fl-lane">
      <div class="fl-santa" :style="{ left: pct(-46, BOX.x, BOX.w), top: pct(278, BOX.y, BOX.h), width: pct(BOX.x + 32, BOX.x, BOX.w) }">
        <svg class="fl-bob" viewBox="-16 -40 32 44"><NightSanta /></svg>
      </div>
    </div>
    <canvas ref="frontEl" class="fl" />
  </div>
  <svg ref="svgEl" class="window" viewBox="0 0 300 360" aria-hidden="true">
    <defs>
      <clipPath :id="ids.arch"><path :d="ARCH" /></clipPath>
      <linearGradient :id="ids.sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="var(--sky-top)" />
        <stop offset="1" stop-color="var(--sky-bottom)" />
      </linearGradient>
      <radialGradient :id="ids.moonGlow">
        <stop offset="0" stop-color="#ffe9b0" stop-opacity=".32" />
        <stop offset=".55" stop-color="#ffe9b0" stop-opacity=".08" />
        <stop offset="1" stop-color="#ffe9b0" stop-opacity="0" />
      </radialGradient>
      <mask :id="ids.moonMask">
        <circle cx="218" cy="104" r="24" fill="#fff" />
        <circle cx="230" cy="95" r="21" fill="#000" />
      </mask>
      <filter :id="ids.glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="2.2" result="b" />
        <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <filter :id="ids.layerShadow" x="-10%" y="-30%" width="120%" height="160%">
        <feDropShadow dx="0" dy="-1.5" stdDeviation="2.4" flood-color="#05081a" flood-opacity=".55" />
      </filter>
      <filter :id="ids.frameShadow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="2.5" stdDeviation="2.6" flood-color="#070a1c" flood-opacity=".6" />
      </filter>
      <SvgGrain :id="ids.grain" />
    </defs>

    <g :clip-path="url(ids.arch)">
      <g data-layer="sky">
      <rect x="0" y="0" width="300" height="360" :fill="url(ids.sky)" />

      <g class="stars" data-layer="stars">
        <path
          v-for="(s, i) in stars"
          :key="i"
          class="star"
          :d="STAR5"
          fill="var(--paper)"
          :transform="`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.rot.toFixed(0)}) scale(${s.s.toFixed(2)})`"
          :style="{ animationDuration: `${s.dur.toFixed(2)}s`, animationDelay: `${s.delay.toFixed(2)}s` }"
        />
      </g>

      <circle cx="218" cy="104" r="66" :fill="url(ids.moonGlow)" />
      <circle cx="218" cy="104" r="24" fill="#fbecc4" :mask="url(ids.moonMask)" />
      </g>

      <text
        v-if="content.night.windowLine"
        class="window-line"
        x="38"
        y="136"
        transform="rotate(-4 38 136)"
      >{{ content.night.windowLine }}</text>

      <g fill="#33467c" data-layer="far">
        <path :d="far.base" />
        <path v-for="(d, i) in far.extras" :key="i" :d="d" />
      </g>

      <g data-layer="mid">
      <g :filter="url(ids.layerShadow)">
        <path v-for="(d, i) in mid" :key="i" :d="d" fill="#222f5a" />
        <rect v-for="(w, i) in darkWins" :key="`d${i}`" :x="w.x" :y="w.y" width="4" height="6" fill="#1a2449" />
      </g>
      <g :filter="url(ids.glow)" fill="var(--window-light)">
        <rect v-for="(w, i) in litWins" :key="`l${i}`" :x="w.x" :y="w.y" width="4" height="6" />
      </g>
      </g>

      <!-- пасхалка: святий Миколай іде за ближніми дахами (раз на ~90 с, за 45 с) -->
      <g class="mykolai-walk" data-layer="santa">
        <g class="mykolai-bob" fill="#0d1230"><NightSanta /></g>
      </g>

      <g data-layer="near">
      <g :filter="url(ids.layerShadow)">
        <path :d="near" fill="#151c3a" />
        <path d="M141 305 V286 M136 291 H146 M137.5 296 H144.5" stroke="#151c3a" stroke-width="1.6" stroke-linecap="round" fill="none" />
      </g>
      <path :d="tiles" stroke="#1d2650" stroke-width="1.2" fill="none" />
      </g>
    </g>

    <!-- рама -->
    <g data-layer="frame">
    <g :filter="url(ids.frameShadow)">
      <path :d="FRAME" fill-rule="evenodd" fill="var(--paper)" />
      <rect x="147" y="30" width="6" height="322" fill="var(--paper)" />
      <rect x="28" y="147" width="244" height="6" fill="var(--paper)" />
    </g>
    <g class="svg-grain">
      <path :d="FRAME" fill-rule="evenodd" :fill="url(ids.grain)" />
      <rect x="147" y="30" width="6" height="322" :fill="url(ids.grain)" />
      <rect x="28" y="147" width="244" height="6" :fill="url(ids.grain)" />
    </g>

    <!-- підвіконня -->
    <path d="M-2 342 H302 V356 Q302 361 297 361 H3 Q-2 361 -2 356 Z" fill="var(--kraft)" />
    <path d="M-2 342 H302 V345 H-2 Z" fill="#d9b585" />
    <path d="M-2 356 Q-2 361 3 361 H297 Q302 361 302 356 V358 H-2 Z" fill="var(--kraft-deep)" />
    <path class="svg-grain" d="M-2 342 H302 V356 Q302 361 297 361 H3 Q-2 361 -2 356 Z" :fill="url(ids.grain)" />
    </g>
  </svg>
  </div>
</template>

<style scoped>
.window-box {
  position: relative;
}
/* канвас = viewBox −12…312 × −12…374 (запас під тінь рами й зсув шарів) */
.window-gl {
  position: absolute;
  left: 0;
  top: 0;
  width: 108%;
  aspect-ratio: 324 / 386;
  margin: -4% 0 0 -4%;
  opacity: 0;
  transition: opacity 0.6s ease;
  pointer-events: none;
}
.is3d .window-gl {
  opacity: 1;
}
.is3d .window {
  opacity: 0;
  transition: opacity 0.6s ease;
}
.flat .window {
  visibility: hidden;
}
.flat .window * {
  animation: none !important;
}
.flat-win {
  position: absolute;
  left: 0;
  top: 0;
  width: 108%;
  aspect-ratio: 324 / 386;
  margin: -4% 0 0 -4%;
  pointer-events: none;
}
.fl {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.fl-star {
  position: absolute;
  aspect-ratio: 1;
  animation: twinkle 3s ease-in-out infinite alternate;
}
.fl-star svg {
  display: block;
  width: 100%;
  height: 100%;
}
/* Миколай ходить лише в межах арки (x 28…272) */
.fl-lane {
  position: absolute;
  inset: 0;
  clip-path: inset(0 12.35% 0 12.35%);
}
.fl-santa {
  position: absolute;
  aspect-ratio: 32 / 44;
  animation: fl-walk 90s linear -2s infinite;
}
@keyframes fl-walk {
  0% { transform: translateX(0); }
  50% { transform: translateX(1125%); }
  50.01%, 100% { transform: translateX(0); }
}
.fl-bob {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
  transform-origin: 50% 100%;
  animation: mykolai-bob 0.7s ease-in-out infinite alternate;
}
@media (prefers-reduced-motion: reduce) {
  .fl-santa { display: none; }
  .fl-star { animation: none; opacity: 0.85; }
}
.window {
  width: 100%;
  height: auto;
  overflow: visible;
}
.star {
  animation: twinkle 3s ease-in-out infinite alternate;
}
@keyframes twinkle {
  from { opacity: 0.4; }
  to { opacity: 1; }
}
/* Миколай: ~11% висоти вікна (≈40 од.), ноги за ближніми дахами */
.mykolai-walk {
  transform: translate(-30px, 318px);
  animation: mykolai-walk 90s linear infinite;
  animation-delay: -2s;
}
@keyframes mykolai-walk {
  0% { transform: translate(-30px, 318px); }
  50% { transform: translate(330px, 318px); }
  50.01%, 100% { transform: translate(-30px, 318px); }
}
.mykolai-bob {
  transform-box: fill-box;
  transform-origin: 50% 100%;
  animation: mykolai-bob 0.7s ease-in-out infinite alternate;
}
@keyframes mykolai-bob {
  from { transform: translateY(0) rotate(-2.5deg); }
  to { transform: translateY(-1.4px) rotate(2.5deg); }
}
@media (prefers-reduced-motion: reduce) {
  .mykolai-walk { display: none; }
  .star { animation: none; opacity: 0.85; }
}
.window-line {
  font-family: var(--font-hand);
  font-size: 17px;
  fill: var(--paper);
  opacity: 0.8;
}
</style>
