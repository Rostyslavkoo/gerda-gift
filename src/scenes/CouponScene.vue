<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { content } from '../content'
import { store, go, restart, debug } from '../store'
import { createCutter, type Cutter } from '../lib/cutter'
import { confetti } from '../lib/confetti'
import { confetti3d } from '../lib/fx3d'
import { sound } from '../lib/sound'
import { handcutClip } from '../lib/paper'
import { typo } from '../lib/typo'
import PaperButton from '../components/PaperButton.vue'
import Stickers, { type StickerSpot } from '../components/Stickers.vue'
import PaperStar from '../components/PaperStar.vue'
import SvgGrain from '../components/SvgGrain.vue'

const K = content.coupon
const F = content.finale

const uid = useId()
const ids = { grain: `${uid}-grain`, shadow: `${uid}-sh` }

// форма квитка: півкруглі вирізи на x=312 зверху й знизу
const MAIN = 'M10 0 H300 A12 12 0 0 0 312 12 V188 A12 12 0 0 0 300 200 H10 A10 10 0 0 1 0 190 V10 A10 10 0 0 1 10 0 Z'
const STUB = 'M312 12 A12 12 0 0 0 324 0 H390 A10 10 0 0 1 400 10 V190 A10 10 0 0 1 390 200 H324 A12 12 0 0 0 312 188 Z'
const CUT_LINE = 'M312 12 L312 188'
// маленький орнамент-витинанка: ромб із чотирма пелюстками
const ORN = 'M0 -7 L2 -2 L7 0 L2 2 L0 7 L-2 2 L-7 0 L-2 -2 Z'
const CORNERS = [
  [24, 24],
  [288, 24],
  [24, 176],
  [288, 176],
] as const

type Phase = 'cutting' | 'cut' | 'finale'
const startFinale = store.scene === 'finale'
const phase = ref<Phase>(startFinale ? 'finale' : 'cutting')
const showAuto = ref(false)

const sceneEl = ref<HTMLElement | null>(null)
const finaleEl = ref<HTMLElement | null>(null)
/** скільки підказок уже відкрито */
const hintsShown = ref(0)
function nextHint(): void {
  if (hintsShown.value < F.hints.length) hintsShown.value++
  sound.rustle()
}
const hintEl = ref<HTMLElement | null>(null)
/** поки фіналу нема, стек зсунутий униз, щоб купон стояв по центру */
const shift = ref(0)
function measure(): void {
  const f = finaleEl.value?.offsetHeight ?? 0
  const h = hintEl.value?.offsetHeight ?? 0
  shift.value = Math.max(0, (f - h) / 2)
}
const overlay = ref<SVGSVGElement | null>(null)
let cutter: Cutter | null = null
const timers: number[] = []
const later = (ms: number, fn: () => void): void => {
  timers.push(window.setTimeout(fn, ms))
}

function onCutDone(): void {
  phase.value = 'cut'
  sound.pop()
  go('finale')
  if (!confetti3d(60, 700) && sceneEl.value) confetti(sceneEl.value, { count: 60, spread: 700 })
  later(900, () => {
    phase.value = 'finale'
    sound.chime()
  })
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
  if (startFinale || !overlay.value) return
  cutter = createCutter({
    svg: overlay.value,
    d: CUT_LINE,
    closed: false,
    radius: 22,
    samples: 60,
    threshold: 0.9,
    debug,
    shavingsParent: sceneEl.value ?? undefined,
    onSnip: () => sound.snip(),
    onDone: onCutDone,
  })
  later(5000, () => (showAuto.value = true))
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  cutter?.destroy()
  timers.forEach((t) => window.clearTimeout(t))
})

function cutForMe(): void {
  cutter?.auto()
}
function onKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' && phase.value === 'cutting') {
    e.preventDefault()
    cutForMe()
  }
}

const finaleClip = handcutClip(4100, 1.4)
const noteClips = [handcutClip(4101, 1.6), handcutClip(4102, 1.6)]

// ── зберегти купон картинкою: готуємо PNG заздалегідь, щоб share() стартував одразу з тапу (iOS) ──
const mainEl = ref<HTMLElement | null>(null)
let imageBlob: Promise<Blob> | null = null
const prepareImage = (): Promise<Blob> | null => {
  if (!mainEl.value) return null
  imageBlob ??= import('../lib/couponImage').then((m) =>
    m.renderCouponImage(mainEl.value!, { caption: K.imageCaption }),
  )
  imageBlob.catch(() => (imageBlob = null))
  return imageBlob
}
watch(
  phase,
  (p) => {
    if (p === 'finale') window.setTimeout(() => void prepareImage(), 300)
  },
  { immediate: true },
)
const saving = ref(false)
async function saveCoupon(): Promise<void> {
  if (saving.value) return
  saving.value = true
  try {
    const blob = await prepareImage()
    if (!blob) return
    const { saveImage } = await import('../lib/couponImage')
    await saveImage(blob, K.fileName, K.title)
  } catch (e) {
    console.warn('[gerda] не вдалося зберегти купон', e)
  } finally {
    saving.value = false
  }
}
// визирають з-за верхнього краю купона (над основною частиною, не над корінцем)
const spots: StickerSpot[] = [
  { n: 2, at: { left: '-3%', bottom: '90%' }, w: '30%', rot: -8 },
  { n: 20, at: { left: '44%', bottom: '90%' }, w: '26%', rot: 7, delay: 550 },
]
</script>

<template>
  <section ref="sceneEl" class="scene coupon-scene bg-kraft grain" :class="`phase-${phase}`">
    <div class="stack" :style="{ '--shift': `${shift}px` }">
      <div
        class="coupon"
        tabindex="0"
        role="application"
        :aria-label="K.hint"
        @keydown="onKey"
        @focus="showAuto = true"
      >
        <Stickers :spots="spots" />
        <!-- основна частина -->
        <div ref="mainEl" class="part main">
          <svg viewBox="0 0 312 200" aria-hidden="true">
            <defs>
              <SvgGrain :id="ids.grain" />
              <filter :id="ids.shadow" x="-10%" y="-10%" width="120%" height="130%">
                <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#3e2a17" flood-opacity=".35" />
              </filter>
            </defs>
            <path :d="MAIN" fill="var(--paper)" :filter="`url(#${ids.shadow})`" />
            <path class="svg-grain" :d="MAIN" :fill="`url(#${ids.grain})`" />
            <rect x="8" y="8" width="292" height="184" rx="6" fill="none" stroke="var(--red)" stroke-width="2.2" />
            <rect x="13.5" y="13.5" width="281" height="173" rx="4" fill="none" stroke="var(--red)" stroke-width="1" />
            <g v-for="([x, y], i) in CORNERS" :key="i" :transform="`translate(${x} ${y}) rotate(${i * 15})`">
              <path :d="ORN" fill="var(--red)" />
              <circle r="1.6" fill="var(--paper)" />
            </g>
          </svg>
          <div class="text">
            <p class="label">{{ K.label }}</p>
            <p class="c-title">{{ typo(K.title) }}</p>
            <p class="c-text">{{ typo(K.text) }}</p>
            <p class="c-fine">{{ K.fine }}</p>
          </div>
        </div>

        <!-- корінець -->
        <div class="part stub">
          <svg viewBox="312 0 88 200" aria-hidden="true">
            <path :d="STUB" fill="var(--paper)" :filter="`url(#${ids.shadow})`" />
            <path class="svg-grain" :d="STUB" :fill="`url(#${ids.grain})`" />
            <rect x="327" y="8" width="65" height="184" rx="6" fill="none" stroke="var(--red)" stroke-width="2.2" />
          </svg>
          <div class="stub-text">
            <PaperStar size="calc(var(--u) * 5)" fill="var(--red)" />
            <span>{{ K.stub }}</span>
          </div>
        </div>

        <!-- оверлей різання -->
        <svg v-if="!startFinale" ref="overlay" class="overlay" viewBox="0 0 400 200" />
      </div>

      <div class="below">
        <div ref="hintEl" class="hint-row">
          <p class="hint">{{ K.hint }}</p>
          <PaperButton
            :seed="1701"
            class="btn-auto"
            :class="{ visible: showAuto }"
            @click="cutForMe"
            @focus="showAuto = true"
          >
            {{ content.cut.auto }}
          </PaperButton>
        </div>

        <div ref="finaleEl" class="finale" :aria-hidden="phase !== 'finale'">
          <div class="finale-bg" :style="{ clipPath: finaleClip }" />
          <h1 class="f-title">{{ F.title }}</h1>
          <p class="f-text">{{ typo(F.text) }}</p>
          <p class="f-sign">{{ F.sign }}</p>
          <div class="f-hint" aria-live="polite">
            <Transition name="note" mode="out-in">
              <p v-if="hintsShown" :key="hintsShown" class="f-note" :style="{ clipPath: noteClips[(hintsShown - 1) % 2] }">
                <span class="f-note-n">{{ content.ui.counter(hintsShown, F.hints.length) }}</span>
                {{ typo(F.hints[hintsShown - 1]) }}
              </p>
            </Transition>
          </div>
          <div class="f-actions">
            <PaperButton v-if="hintsShown < F.hints.length" :seed="63" class="f-hint-btn" @click="nextHint">
              {{ hintsShown ? F.hintMore : F.hint }}
            </PaperButton>
            <PaperButton :seed="62" variant="gold" class="f-save" :disabled="saving" @click="saveCoupon">
              <span class="f-save-in">
                <svg class="f-save-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 4 V15 M7.5 10.5 L12 15 L16.5 10.5 M5 19 H19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                {{ K.save }}
              </span>
            </PaperButton>
            <PaperButton :seed="61" class="f-again" @click="restart()">{{ F.again }}</PaperButton>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.coupon-scene {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink);
  --w: min(92vw, 420px);
  --u: min(0.92vw, 4.2px); /* 1% ширини купона */
}
.stack {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(16px, 3svh, 28px);
  transform: translateY(var(--shift, 0px));
  transition: transform 900ms var(--ease-in-paper);
}
.phase-finale .stack {
  transform: none;
}

/* ── купон ────────────────────────────── */
.coupon {
  position: relative;
  width: var(--w);
  aspect-ratio: 2 / 1;
  border-radius: 8px;
  transition: transform 700ms var(--ease-bounce);
}
.part {
  position: absolute;
  top: 0;
  height: 100%;
}
.part svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}
.main {
  left: 0;
  width: 78%;
  transition: transform 700ms var(--ease-bounce);
}
.stub {
  left: 78%;
  width: 22%;
}
.overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  z-index: 3;
}

.text {
  position: absolute;
  inset: 9% 6% 8% 6%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: calc(var(--u) * 0.8);
  text-align: center;
  line-height: 1.05;
}
.label {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: calc(var(--u) * 9);
  color: var(--red);
  letter-spacing: 0.04em;
}
.c-title {
  font-weight: 700;
  font-size: calc(var(--u) * 6.6);
}
.c-text {
  font-size: max(16px, calc(var(--u) * 4.8));
  line-height: 1.1;
}
.c-fine {
  font-size: max(14px, calc(var(--u) * 3.6));
  color: #7a6255;
}
.stub-text {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: calc(var(--u) * 2);
}
.stub-text span {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-weight: 700;
  font-size: max(16px, calc(var(--u) * 5));
  color: var(--red-deep);
  white-space: nowrap;
}

/* після різання: корінець падає, купон стає по центру */
.phase-cut .stub,
.phase-finale .stub {
  transform: translateY(110vh) rotate(35deg);
  transition: transform 1200ms cubic-bezier(0.5, 0, 0.9, 0.4);
}
.phase-cut .main,
.phase-finale .main {
  /* центр основної частини (39%) → центр купона (50%) */
  transform: translateX(14.1%) rotate(-2deg) scale(1.06);
}
.phase-cut .overlay,
.phase-finale .overlay {
  opacity: 0;
  pointer-events: none;
  transition: opacity 300ms ease;
}

/* ── підказка й фінал (займають одне місце) ─ */
.below {
  position: relative;
  width: min(92vw, 420px);
  display: grid;
}
.below > * {
  grid-area: 1 / 1;
}
.hint-row {
  align-self: start;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  transition: opacity 300ms ease;
}
.hint {
  font-size: var(--fs-m);
  color: #4d3a30;
}
.phase-cut .hint-row,
.phase-finale .hint-row {
  opacity: 0;
  pointer-events: none;
}
.btn-auto {
  opacity: 0;
  pointer-events: none;
  transition: opacity 400ms ease;
}
.btn-auto.visible,
.btn-auto:focus-visible {
  opacity: 1;
  pointer-events: auto;
}

.finale {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 6px;
  padding: 22px 20px 20px;
  opacity: 0;
  transform: translateY(16px);
  pointer-events: none;
  transition:
    opacity 700ms var(--ease-in-paper),
    transform 700ms var(--ease-in-paper);
}
.phase-finale .finale {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}
.finale-bg {
  /* темний «нічний» папір: золото на крафті не читається (контраст ~1.6) */
  position: absolute;
  inset: 0;
  z-index: -1;
  background: var(--wall-deep);
  box-shadow: inset 0 0 0 100px rgba(255, 255, 255, 0.02);
}
.f-title {
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 52px;
  line-height: 1;
  color: var(--paper);
}
.f-text {
  font-size: 30px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--gold);
}
.f-sign {
  font-size: var(--fs-m);
  color: var(--paper);
  opacity: 0.9;
}
.f-hint {
  min-height: 0;
}
.f-note {
  position: relative;
  margin: 6px 0 2px;
  padding: 8px 16px 9px;
  max-width: 300px;
  background: var(--paper);
  color: var(--ink);
  font-size: var(--fs-m);
  line-height: 1.15;
  transform: rotate(-1.5deg);
}
.f-note-n {
  display: block;
  font-size: 18px;
  color: var(--red);
  opacity: 0.85;
}
.note-enter-active,
.note-leave-active {
  transition:
    opacity 320ms var(--ease-in-paper),
    transform 420ms var(--ease-bounce);
}
.note-enter-from {
  opacity: 0;
  transform: translateY(10px) rotate(3deg) scale(0.92);
}
.note-leave-to {
  opacity: 0;
  transform: translateY(-6px) rotate(-4deg);
}
.f-actions {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 10px 14px;
}
.f-save-in {
  display: inline-flex;
  align-items: center;
  gap: 0.3em;
  white-space: nowrap;
}
.f-save-icon {
  flex: none;
  width: 1em;
  height: 1em;
}

/* низькі екрани: фінал із підказкою має влазити без скролу */
@media (max-height: 720px) {
  .finale {
    gap: 2px;
    padding: 14px 16px 14px;
  }
  .f-title {
    font-size: 42px;
  }
  .f-text {
    font-size: 25px;
  }
  .f-note {
    margin: 4px 0 0;
    padding: 5px 14px 6px;
  }
  .f-actions {
    margin-top: 4px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .phase-cut .stub,
  .phase-finale .stub {
    transition-duration: 200ms;
  }
}
</style>
