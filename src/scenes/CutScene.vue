<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { content, type ShapeId } from '../content'
import { store, nextMemory, debug } from '../store'
import { handcutClip } from '../lib/paper'
import { resolvePhoto, preloadPhoto } from '../lib/placeholder'
import { SHAPES } from '../lib/shapes'
import { typo } from '../lib/typo'
import CutStage from '../components/CutStage.vue'
import Stickers, { type StickerSpot } from '../components/Stickers.vue'
import FilmStamp from '../components/FilmStamp.vue'
import PaperButton from '../components/PaperButton.vue'
import PaperStar from '../components/PaperStar.vue'

const C = content.cut
const total = content.memories.length

// ?debug=1&shape=tree — перевірка будь-якої фігури (лише в debug)
const shapeOverride = (() => {
  const s = new URLSearchParams(window.location.search).get('shape')
  return debug && s && s in SHAPES ? (s as ShapeId) : null
})()

const index = computed(() => store.memoryIndex)
const memory = computed(() => content.memories[index.value]!)
const shape = computed<ShapeId>(() => shapeOverride ?? memory.value.shape)
const isLast = computed(() => index.value === total - 1)

const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches
const hint = finePointer ? C.hintMouse : C.hintTouch

type Step = 'cutting' | 'cut' | 'revealed'
const step = ref<Step>('cutting')
const showAuto = ref(false)
const flyAway = ref(false)
const leaving = ref(false)
const src = ref('')
type StageApi = InstanceType<typeof CutStage>
let stage: StageApi | null = null
// функціональний ref: під час зміни аркуша старий екземпляр не затирає новий
function setStage(el: unknown): void {
  if (el) stage = el as StageApi
}

let autoTimer = 0
function resetForMemory(): void {
  step.value = 'cutting'
  showAuto.value = false
  flyAway.value = false
  leaving.value = false
  window.clearTimeout(autoTimer)
  autoTimer = window.setTimeout(() => (showAuto.value = true), 5000)
  const i = index.value
  src.value = ''
  void resolvePhoto(memory.value, i).then((s) => {
    if (i === index.value) src.value = s
  })
  const next = content.memories[i + 1]
  if (next) preloadPhoto(next, i + 1)
}
onMounted(resetForMemory)
watch(index, resetForMemory)
onBeforeUnmount(() => window.clearTimeout(autoTimer))

function onCut(): void {
  step.value = 'cut'
  window.clearTimeout(autoTimer)
}
function onRevealed(): void {
  step.value = 'revealed'
}
function cutForMe(): void {
  stage?.auto()
}
function onStageKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' && step.value === 'cutting') {
    e.preventDefault()
    cutForMe()
  }
}
function goNext(): void {
  if (leaving.value) return
  leaving.value = true
  flyAway.value = true
  window.setTimeout(() => nextMemory(), 430)
}

const sheetClip = computed(() => handcutClip(1400 + index.value, 1.2))
const padClips = [handcutClip(1451, 1.4), handcutClip(1452, 1.4)]

// ── аркуш лежить на столі в перспективі; після вирізання підводиться до глядача ──
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
let tiltEl: HTMLElement | null = null
function setTilt(el: unknown): void {
  if (el) tiltEl = el as HTMLElement
}
let pressing = false
const onPress = (): void => {
  pressing = true
}
const onRelease = (): void => {
  pressing = false
}
let rx = reduce ? 0 : 22
let ry = 0
let tiltRaf = 0
let held = { x: 0, y: 0 }
// на телефоні без «дихання»: кожен кадр перерахунку перспективи з тінями-фільтрами дорогий
const drift = !window.matchMedia('(pointer: coarse)').matches
let lastTilt = ''
const tiltTick = (t: number): void => {
  const flat = step.value !== 'cutting'
  // поки палець ріже — аркуш не рухається під ним
  if (!pressing && drift) held = { x: Math.sin(t / 5200) * 3.2, y: Math.sin(t / 3900) * 1.6 }
  const tx = (flat ? 4 : 20) + held.y
  const ty = held.x * (flat ? 0.6 : 1)
  rx += (tx - rx) * 0.06
  ry += (ty - ry) * 0.06
  const tr = `perspective(1000px) rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) scale(0.96)`
  // пишемо в DOM лише коли щось змінилось (коли нахил устоявся — нуль роботи)
  if (tiltEl && tr !== lastTilt) tiltEl.style.transform = lastTilt = tr
  tiltRaf = requestAnimationFrame(tiltTick)
}
onMounted(() => {
  if (reduce) return
  tiltRaf = requestAnimationFrame(tiltTick)
  window.addEventListener('pointerup', onRelease)
  window.addEventListener('pointercancel', onRelease)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(tiltRaf)
  window.removeEventListener('pointerup', onRelease)
  window.removeEventListener('pointercancel', onRelease)
})
const scraps = [
  { cls: 's1', clip: handcutClip(1501, 3), color: 'var(--paper)' },
  { cls: 's2', clip: handcutClip(1502, 3), color: 'var(--red)' },
  { cls: 's3', clip: handcutClip(1503, 3), color: 'var(--gold)' },
  { cls: 's4', clip: handcutClip(1504, 3), color: 'var(--paper-2)' },
]
// на столі біля аркуша — своя наліпка для кожного спогаду, по черзі зліва й справа
const STICK = [5, 9, 13, 4, 11, 19, 17, 1, 7, 10, 12, 16, 18]
const spots = computed<StickerSpot[]>(() => [
  {
    n: STICK[index.value % STICK.length]!,
    // приклеєна до краю аркуша, по черзі справа й зліва; більша частина — на столі
    at: index.value % 2 ? { left: '-9%', top: '30%' } : { right: '-9%', top: '30%' },
    w: '25%',
    rot: index.value % 2 ? -9 : 9,
    delay: 600,
  },
])
</script>

<template>
  <section class="scene cut bg-kraft grain">
    <div class="scraps" aria-hidden="true">
      <span v-for="s in scraps" :key="s.cls" class="scrap" :class="s.cls" :style="{ clipPath: s.clip, background: s.color }" />
    </div>

    <header class="head">
      <h1 class="title">{{ C.title }}</h1>
      <div class="counter" aria-hidden="true">
        <PaperStar
          v-for="i in total"
          :key="i"
          size="22px"
          :rotate="(i * 37) % 24 - 12"
          :fill="i - 1 < index || (i - 1 === index && step !== 'cutting') ? 'var(--red)' : 'var(--paper-2)'"
        />
      </div>
      <p class="sr-only" aria-live="polite">{{ content.ui.counter(index + 1, total) }}</p>
    </header>

    <div class="sheet-area">
      <Transition name="sheet">
        <div :key="index" class="sheet-wrap">
          <Stickers :spots="spots" />
          <div :ref="setTilt" class="sheet-tilt">
          <!-- стос аркушів під верхнім: видно товщину блокнота -->
          <div class="pad" aria-hidden="true">
            <div v-for="(c, i) in padClips" :key="i" class="pad-sheet" :class="`p${i}`" :style="{ clipPath: c }" />
          </div>
          <!-- фон аркуша окремим шаром: filter/clip-path на предках 3D-перевороту ламають його в Safari -->
          <div class="sheet-shadow" aria-hidden="true">
            <div class="sheet-bg paper grain" :style="{ clipPath: sheetClip }" />
            <div class="sheet-light" :style="{ clipPath: sheetClip }" />
          </div>
          <div class="sheet">
            <div
              class="stage-box"
              tabindex="0"
              role="application"
              :aria-label="hint"
              @keydown="onStageKey"
              @focus="showAuto = true"
              @pointerdown="onPress"
            >
              <CutStage
                :ref="setStage"
                :shape="shape"
                :src="src"
                :focus="memory.focus"
                :debug="debug"
                :fly-away="flyAway"
                @cut="onCut"
                @revealed="onRevealed"
              />
            </div>

            <div class="info">
              <Transition name="info" mode="out-in">
                <p v-if="step !== 'revealed'" key="hint" class="hint" :class="{ faded: step === 'cut' }">{{ hint }}</p>
                <div v-else key="cap" class="caption-box">
                  <p class="caption" :class="{ long: memory.caption.length > 46 }">{{ typo(memory.caption) }}</p>
                  <FilmStamp :date="memory.date" />
                </div>
              </Transition>
            </div>

            <div class="actions">
              <PaperButton
                v-if="step === 'revealed'"
                :seed="1600 + index"
                variant="red"
                class="btn-next"
                @click="goNext"
              >
                {{ isLast ? C.last : C.next }}
              </PaperButton>
              <PaperButton
                v-else
                :seed="1700"
                class="btn-auto"
                :class="{ visible: showAuto && step === 'cutting' }"
                @click="cutForMe"
                @focus="showAuto = true"
              >
                {{ C.auto }}
              </PaperButton>
            </div>
          </div>
          </div>
        </div>
      </Transition>
    </div>
  </section>
</template>

<style scoped>
.cut {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 2svh, 18px);
  padding-top: calc(var(--sat) + clamp(10px, 2.5svh, 28px));
  color: var(--ink);
  --stage: min(78vw, 44svh, 380px);
}

/* статичні обрізки паперу по краях столу */
.scraps {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
}
.scrap {
  position: absolute;
  display: block;
  filter: drop-shadow(0 2px 2px rgba(60, 40, 20, 0.3));
}
.s1 { width: 70px; height: 46px; left: -18px; top: 18%; transform: rotate(-24deg); }
.s2 { width: 34px; height: 70px; right: -8px; top: 9%; transform: rotate(18deg); }
.s3 { width: 52px; height: 22px; left: 6%; bottom: 5%; transform: rotate(12deg); }
.s4 { width: 80px; height: 40px; right: -22px; bottom: 16%; transform: rotate(-14deg); }

.head {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  flex: none;
}
.head .title {
  color: var(--ink);
  font-size: clamp(38px, 9vw, 52px);
}
.counter {
  display: flex;
  gap: 6px;
}

.sheet-area {
  position: relative;
  z-index: 2;
  flex: none;
  width: min(92vw, 440px);
}
.sheet-wrap {
  position: relative;
  width: 100%;
  transform: rotate(-1deg);
}
.sheet-tilt {
  position: relative;
  transform-origin: 50% 62%;
  transform: perspective(1000px) rotateX(20deg) scale(0.96);
}
.pad {
  position: absolute;
  inset: 0;
  filter: drop-shadow(0 6px 8px rgba(60, 35, 15, 0.3));
}
.pad-sheet {
  position: absolute;
  inset: 0;
  background: #e9dcc2;
}
.pad-sheet.p0 {
  transform: translate(3px, 6px) rotate(0.9deg);
  background: #eadfc8;
}
.pad-sheet.p1 {
  transform: translate(-2px, 11px) rotate(-0.7deg);
  background: #dccdb0;
}
.sheet-light {
  position: absolute;
  inset: 0;
  pointer-events: none;
  /* світло від лампи зверху ліворуч: аркуш читається як площина в просторі */
  background: linear-gradient(165deg, rgba(255, 252, 240, 0.32) 0%, rgba(255, 252, 240, 0) 38%, rgba(60, 35, 15, 0) 62%, rgba(60, 35, 15, 0.1) 100%);
}
.sheet-shadow {
  position: absolute;
  inset: 0;
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.08)) drop-shadow(0 10px 14px rgba(60, 35, 15, 0.35));
}
.sheet-bg {
  position: absolute;
  inset: 0;
}
.sheet {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: clamp(12px, 2.4svh, 22px) 14px clamp(10px, 2svh, 18px);
}
.stage-box {
  position: relative;
  z-index: 2;
  width: var(--stage);
  border-radius: 8px;
}
.stage-box:focus-visible {
  outline-offset: 2px;
}

.info {
  position: relative;
  z-index: 2;
  width: 100%;
  height: calc(var(--fs-l) * 2.3 + 24px);
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 0 8px;
}
.hint {
  font-size: var(--fs-m);
  color: #6b5446;
  transition: opacity 300ms ease;
}
.hint.faded {
  opacity: 0;
}
.caption-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.caption {
  font-size: var(--fs-l);
  font-weight: 700;
  line-height: 1.1;
  color: var(--ink);
}
.caption.long {
  /* довгий підпис дрібніше, щоб із штампом влазив у блок фіксованої висоти */
  font-size: var(--fs-m);
}
.info-enter-active {
  transition: opacity 450ms var(--ease-in-paper), transform 450ms var(--ease-bounce);
}
.info-leave-active {
  transition: opacity 200ms ease;
}
.info-enter-from {
  opacity: 0;
  transform: translateY(10px);
}
.info-leave-to {
  opacity: 0;
}

.actions {
  position: relative;
  z-index: 2;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.btn-auto {
  opacity: 0;
  pointer-events: none;
  transition: opacity 400ms ease, transform 220ms var(--ease-bounce);
}
.btn-auto.visible,
.btn-auto:focus-visible {
  opacity: 1;
  pointer-events: auto;
}
.btn-next {
  animation: pop-in 420ms var(--ease-bounce);
}
@keyframes pop-in {
  from { opacity: 0; transform: translateY(8px) scale(0.96); }
  to { opacity: 1; transform: none; }
}

/* зміна аркуша в 3D: старий перегортається вліво, як сторінка блокнота,
   новий піднімається зі стосу під ним */
.sheet-area {
  perspective: 1300px;
  perspective-origin: 50% 35%;
}
.sheet-enter-active {
  transition:
    transform 700ms cubic-bezier(0.2, 0.8, 0.2, 1) 120ms,
    opacity 400ms ease 120ms;
}
.sheet-leave-active {
  position: absolute;
  z-index: 3;
  top: 0;
  left: 0;
  transform-origin: 0% 50%;
  transition:
    transform 720ms cubic-bezier(0.5, 0.05, 0.55, 0.75),
    opacity 260ms ease 460ms;
}
.sheet-enter-from {
  transform: translate3d(0, 26px, -170px) rotateX(14deg) rotate(1.5deg);
  opacity: 0;
}
.sheet-leave-to {
  transform: translate3d(-14%, -2%, -60px) rotateY(84deg) rotateZ(-4deg);
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .sheet-tilt {
    transform: none;
  }
  .sheet-enter-from,
  .sheet-leave-to {
    transform: rotate(-1deg);
    opacity: 0;
  }
}
</style>
