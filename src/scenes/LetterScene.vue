<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { content } from '../content'
import { go } from '../store'
import { handcutClip } from '../lib/paper'
import { typo } from '../lib/typo'
import { sound } from '../lib/sound'
import PaperButton from '../components/PaperButton.vue'
import WashiTape from '../components/WashiTape.vue'
import PaperStar from '../components/PaperStar.vue'

type Phase = 'closed' | 'open' | 'slide' | 'card' | 'reading'

const L = content.letter
const nLines = L.lines.length
/** кроки появи: рядки, підпис, P.S., кнопка */
const TOTAL = nLines + 3
const STEP = 380

const phase = ref<Phase>('closed')
const flapUnder = ref(false)
const shown = ref(0)

const miniEl = ref<HTMLElement | null>(null)
const wrapEl = ref<HTMLElement | null>(null)
const bodyEl = ref<HTMLElement | null>(null)

const cardClip = handcutClip(1201, 1.1)
const envClips = { back: handcutClip(1211, 1.2), mini: handcutClip(1212, 2) }

const timers: number[] = []
const later = (ms: number, fn: () => void): void => {
  timers.push(window.setTimeout(fn, ms))
}
let ticker = 0

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function startReading(): void {
  phase.value = 'reading'
  ticker = window.setInterval(() => {
    if (shown.value >= TOTAL) {
      window.clearInterval(ticker)
      return
    }
    shown.value++
  }, STEP)
}

function showCard(): void {
  phase.value = 'card'
  const wrap = wrapEl.value
  const mini = miniEl.value
  if (!wrap || !mini || reduce) {
    later(reduce ? 0 : 200, startReading)
    return
  }
  // FLIP: картка «розгортається» з листа, що визирає з конверта
  const a = mini.getBoundingClientRect()
  const b = wrap.getBoundingClientRect()
  const dx = a.left + a.width / 2 - (b.left + b.width / 2)
  const dy = a.top + a.height / 2 - (b.top + b.height / 2)
  wrap.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${a.width / b.width}, ${a.height / b.height})`, opacity: 1 },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' },
  )
  later(620, startReading)
}

function showAll(): void {
  if (phase.value !== 'reading') return
  shown.value = TOTAL
  window.clearInterval(ticker)
}

// у довгому листі підкручуємо до щойно проявленого рядка
watch(shown, async () => {
  await nextTick()
  const body = bodyEl.value
  if (!body) return
  const items = body.querySelectorAll<HTMLElement>('.on')
  const last = items[items.length - 1]
  if (!last) return
  const bottom = last.offsetTop + last.offsetHeight + 16
  if (bottom > body.scrollTop + body.clientHeight) {
    body.scrollTo({ top: bottom - body.clientHeight, behavior: reduce ? 'auto' : 'smooth' })
  }
})

onMounted(() => {
  if (reduce) {
    showCard()
    return
  }
  later(300, () => {
    phase.value = 'open'
    sound.rustle()
  })
  later(300 + 300, () => (flapUnder.value = true))
  later(300 + 600, () => (phase.value = 'slide'))
  later(300 + 600 + 700, showCard)
})
onBeforeUnmount(() => {
  timers.forEach((t) => window.clearTimeout(t))
  window.clearInterval(ticker)
})

const cardVisible = computed(() => phase.value === 'card' || phase.value === 'reading')
</script>

<template>
  <section class="scene letter bg-wall grain" :class="`phase-${phase}`">
    <!-- конверт -->
    <div v-if="!reduce" class="env" aria-hidden="true">
      <div class="env-back" :style="{ clipPath: envClips.back }" />
      <div ref="miniEl" class="env-mini paper grain" :style="{ clipPath: envClips.mini }">
        <span v-for="i in 4" :key="i" class="mini-line" :style="{ width: `${88 - i * 9}%` }" />
      </div>
      <div class="env-pocket grain">
        <svg viewBox="0 0 90 58" preserveAspectRatio="none">
          <path d="M3 55 L38 31 M87 55 L52 31" stroke="var(--paper)" stroke-width="1.4" vector-effect="non-scaling-stroke" opacity=".8" fill="none" />
        </svg>
      </div>
      <div class="env-flap" :class="{ under: flapUnder }">
        <div class="flap-face flap-shade" />
        <div class="flap-face flap-front grain" />
        <div class="flap-face flap-back" />
        <div class="flap-seal"><PaperStar size="100%" fill="var(--gold)" :rotate="0" /></div>
      </div>
    </div>

    <!-- картка листа -->
    <div ref="wrapEl" class="card-wrap" :class="{ visible: cardVisible }">
      <WashiTape class="tape" :seed="7" width="min(34%, 140px)" :rotate="-3" />
      <div class="card paper grain" :style="{ clipPath: cardClip }" @click="showAll">
        <div ref="bodyEl" class="card-body">
          <p
            v-for="(line, i) in L.lines"
            :key="i"
            class="line"
            :class="{ on: i < shown, first: i === 0 }"
          >
            <span class="ink">{{ typo(line) }}</span>
            <span class="ink-soft" aria-hidden="true">{{ typo(line) }}</span>
          </p>
          <p class="line sign" :class="{ on: shown > nLines }">
            <span class="ink">{{ L.signature }} <PaperStar size="0.9em" :rotate="-12" /></span>
            <span class="ink-soft" aria-hidden="true">{{ L.signature }}</span>
          </p>
          <p class="line ps" :class="{ on: shown > nLines + 1 }">
            <span class="ink">{{ typo(L.ps) }}</span>
            <span class="ink-soft" aria-hidden="true">{{ typo(L.ps) }}</span>
          </p>
        </div>
      </div>
    </div>

    <div class="actions" :class="{ on: shown >= TOTAL }">
      <PaperButton :seed="21" size="l" variant="red" @click="go('cut')">{{ L.button }}</PaperButton>
    </div>
  </section>
</template>

<style scoped>
.letter {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  padding-top: calc(var(--sat) + 30px);
  padding-bottom: calc(var(--sab) + 18px);
  --env-w: min(56vw, 300px);
}

/* ── конверт ───────────────────────────── */
.env {
  position: absolute;
  z-index: 20;
  left: 50%;
  top: 50%;
  width: var(--env-w);
  aspect-ratio: 90 / 58;
  perspective: 900px;
  transform: translate(-50%, -50%) rotate(-3deg);
  transition:
    transform 600ms var(--ease-in-paper),
    opacity 400ms var(--ease-in-paper);
  filter: drop-shadow(0 10px 14px rgba(8, 10, 28, 0.45));
}
.phase-open .env {
  transform: translate(-50%, -50%) rotate(0deg);
}
.phase-slide .env {
  transform: translate(-50%, -10%) rotate(0deg);
  transition-duration: 700ms;
}
.phase-card .env,
.phase-reading .env {
  z-index: 5;
  transform: translate(-50%, 70vh) rotate(4deg);
  opacity: 0;
  transition:
    transform 600ms cubic-bezier(0.5, 0, 0.8, 0.4),
    opacity 500ms ease-in 100ms;
}

.env-back,
.env-pocket,
.env-mini,
.env-flap {
  position: absolute;
}
.env-back {
  inset: 0;
  background: var(--red-deep);
  z-index: 0;
}
.env-mini {
  z-index: 2;
  left: 7%;
  right: 7%;
  top: 7%;
  height: 84%;
  padding: 12% 10%;
  display: flex;
  flex-direction: column;
  gap: 10%;
  transition: transform 700ms var(--ease-in-paper);
}
.mini-line {
  display: block;
  height: 2px;
  background: rgba(59, 43, 37, 0.35);
  border-radius: 2px;
}
.phase-slide .env-mini {
  transform: translateY(-72%);
}
.phase-card .env-mini,
.phase-reading .env-mini {
  transform: translateY(-72%);
  opacity: 0;
  transition: none;
}
.env-pocket {
  inset: 0;
  z-index: 3;
  background: var(--red);
  clip-path: polygon(0 0, 50% 54%, 100% 0, 100% 100%, 0 100%);
}
.env-pocket svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.env-flap {
  z-index: 4;
  left: 0;
  right: 0;
  top: 0;
  height: 60%;
  transform-origin: 50% 0;
  transform-style: preserve-3d;
  transition: transform 600ms var(--ease-in-paper);
}
.env-flap.under {
  z-index: 1;
}
.phase-open .env-flap,
.phase-slide .env-flap,
.phase-card .env-flap,
.phase-reading .env-flap {
  transform: rotateX(180deg);
}
.flap-face {
  position: absolute;
  inset: 0;
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}
.flap-front {
  background: var(--red);
  clip-path: polygon(0 0, 100% 0, 50% 100%);
  box-shadow: inset 0 -20px 30px rgba(0, 0, 0, 0.12);
}
.flap-shade {
  /* тінь клапана на кишеню: та сама форма, трохи довша й темна */
  bottom: -5%;
  background: rgba(60, 10, 6, 0.32);
  clip-path: polygon(0 0, 100% 0, 50% 100%);
}
.flap-back {
  /* зворот клапана: після перевороту вістрям угору */
  background: #b02f26;
  clip-path: polygon(0 100%, 100% 100%, 50% 0);
  transform: rotateX(180deg);
}
.flap-seal {
  position: absolute;
  left: 50%;
  top: 100%;
  width: 22%;
  aspect-ratio: 1;
  transform: translate(-50%, -62%);
  -webkit-backface-visibility: hidden;
  backface-visibility: hidden;
}

/* ── картка ────────────────────────────── */
.card-wrap {
  position: relative;
  z-index: 10;
  width: min(88vw, 460px);
  flex: 0 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  opacity: 0;
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.08)) drop-shadow(0 10px 16px rgba(8, 10, 28, 0.4));
}
.card-wrap.visible {
  opacity: 1;
}
.tape {
  position: absolute;
  z-index: 3;
  top: -13px;
  left: 50%;
  translate: -50% 0;
}
.card {
  min-height: 0;
  display: flex;
  flex-direction: column;
  cursor: pointer;
}
.card-body {
  --row: calc(var(--fs-m) * 1.6);
  position: relative;
  z-index: 2;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  padding: calc(var(--row) * 0.9) 24px calc(var(--row) * 0.6) 30px;
  font-size: var(--fs-m);
  line-height: var(--row);
  color: var(--ink);
  /* лінійки кожні 1.6em, прокручуються разом із текстом */
  background-image: repeating-linear-gradient(
    to bottom,
    transparent 0,
    transparent calc(var(--row) - 1px),
    rgba(150, 115, 70, 0.2) calc(var(--row) - 1px),
    rgba(150, 115, 70, 0.2) var(--row)
  );
  background-attachment: local;
  background-position: 0 calc(var(--row) * 0.9 - 8px);
  scrollbar-width: none;
}
.card-body::-webkit-scrollbar {
  display: none;
}
.line {
  position: relative;
}
.line.first {
  font-weight: 700;
}
.sign {
  margin-top: var(--row);
  text-align: right;
  font-weight: 700;
  font-size: var(--fs-l);
}
.sign .ink {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.sign .ink-soft {
  text-align: right;
  padding-right: calc(0.9em + 6px);
}
.ps {
  margin-top: calc(var(--row) * 0.5);
  font-size: var(--fs-s);
  color: #5a463c;
}

/* «чорнило»: чітка копія проявляється, розмита копія (text-shadow) спалахує й гасне — тільки opacity/transform */
.ink {
  display: inline-block;
  opacity: 0;
  transform: translateY(4px);
}
.ink-soft {
  position: absolute;
  inset: 0;
  color: transparent;
  text-shadow: 0 0 3px rgba(59, 43, 37, 0.85);
  opacity: 0;
  pointer-events: none;
}
.line.on .ink {
  opacity: 1;
  transform: none;
  transition:
    opacity 520ms var(--ease-in-paper) 80ms,
    transform 520ms var(--ease-in-paper) 80ms;
}
.line.on .ink-soft {
  animation: ink-bleed 620ms var(--ease-in-paper);
}
@keyframes ink-bleed {
  0% { opacity: 0; transform: translateY(4px); }
  35% { opacity: 0.9; }
  100% { opacity: 0; transform: none; }
}

/* ── кнопка ────────────────────────────── */
.actions {
  position: relative;
  z-index: 10;
  flex: none;
  opacity: 0;
  transform: translateY(8px);
  pointer-events: none;
  transition:
    opacity 500ms var(--ease-in-paper),
    transform 500ms var(--ease-bounce);
}
.actions.on {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}

@media (prefers-reduced-motion: reduce) {
  .line.on .ink-soft {
    animation: none;
  }
}
</style>
