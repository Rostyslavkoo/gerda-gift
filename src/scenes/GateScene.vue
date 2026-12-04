<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { content } from '../content'
import { go, afterGate } from '../store'
import { checkWord, rememberGate } from '../lib/gate'
import { handcutClip } from '../lib/paper'
import { sound } from '../lib/sound'
import { typo } from '../lib/typo'
import PaperButton from '../components/PaperButton.vue'
import Stickers, { type StickerSpot } from '../components/Stickers.vue'

const G = content.gate
const word = ref('')
const state = ref<'idle' | 'wrong' | 'open'>('idle')
/** лічильник спроб: ключ для перезапуску «трусіння» і вибір репліки */
const tries = ref(0)
const message = ref('')
const inputEl = ref<HTMLInputElement | null>(null)
const fieldClip = handcutClip(7301, 1.2)
const timers: number[] = []

function submit(): void {
  if (state.value === 'open') return
  if (!word.value.trim()) {
    inputEl.value?.focus()
    return
  }
  if (checkWord(word.value, G.hash)) {
    state.value = 'open'
    message.value = ''
    inputEl.value?.blur()
    sound.chime()
    rememberGate(G.hash)
    timers.push(window.setTimeout(() => go(afterGate()), 1500))
    return
  }
  tries.value++
  message.value = G.wrong[(tries.value - 1) % G.wrong.length] ?? ''
  state.value = 'wrong'
  sound.pop()
  timers.push(window.setTimeout(() => state.value === 'wrong' && (state.value = 'idle'), 600))
}

onMounted(() => {
  // на телефоні не відкриваємо клавіатуру самі: спершу хай роздивиться коробку
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) inputEl.value?.focus()
})
onBeforeUnmount(() => timers.forEach((t) => window.clearTimeout(t)))
const spots: StickerSpot[] = [
  // приклеєні до коробки: ліворуч унизу й праворуч на кришці
  { n: 17, at: { left: '-14%', top: '44%' }, w: '44%', rot: -9 },
  { n: 6, at: { right: '-16%', top: '-6%' }, w: '42%', rot: 8, delay: 550 },
]
</script>

<template>
  <section class="scene gate bg-wall grain" :class="`is-${state}`">
    <h1 class="title">{{ G.title }}</h1>

    <div :key="tries" class="box-wrap" aria-hidden="true">
      <div class="glow" />
      <Stickers :spots="spots" />
      <svg class="box" viewBox="0 0 240 230">
        <ellipse cx="120" cy="214" rx="98" ry="10" fill="rgba(8,10,28,.35)" />
        <!-- коробка -->
        <g class="body">
          <rect x="34" y="96" width="172" height="114" rx="3" fill="var(--kraft)" />
          <rect x="34" y="96" width="172" height="10" fill="rgba(60,35,15,.18)" />
          <rect x="108" y="96" width="24" height="114" fill="var(--red)" />
          <rect x="108" y="96" width="5" height="114" fill="var(--red-deep)" opacity=".5" />
        </g>
        <!-- кришка з бантом -->
        <g class="lid">
          <rect x="26" y="72" width="188" height="30" rx="3" fill="var(--kraft)" />
          <rect x="26" y="96" width="188" height="6" fill="var(--kraft-deep)" opacity=".7" />
          <rect x="108" y="72" width="24" height="30" fill="var(--red)" />
          <path d="M120 72 C100 44 70 44 74 62 C77 74 104 74 120 72 Z" fill="var(--red)" />
          <path d="M120 72 C140 44 170 44 166 62 C163 74 136 74 120 72 Z" fill="var(--red)" />
          <path d="M120 72 C108 58 88 54 86 62" fill="none" stroke="var(--red-deep)" stroke-width="2" opacity=".6" />
          <path d="M120 72 C132 58 152 54 154 62" fill="none" stroke="var(--red-deep)" stroke-width="2" opacity=".6" />
          <path d="M120 72 L104 96 L112 96 Z M120 72 L136 96 L128 96 Z" fill="var(--red-deep)" />
          <rect x="112" y="64" width="16" height="14" rx="4" fill="var(--red-deep)" />
        </g>
      </svg>
      <!-- замок окремим шаром: гойдається весь шар (на відеокарті), коробка з тінню не перемальовується -->
      <svg class="lock" viewBox="0 0 240 230">
        <path d="M100 182 H144" stroke="rgba(8,10,28,.3)" stroke-width="4" stroke-linecap="round" />
        <path class="shackle" d="M107 146 V132 A13 13 0 0 1 133 132 V146" fill="none" stroke="#c99a35" stroke-width="7" stroke-linecap="round" />
        <rect x="98" y="142" width="44" height="38" rx="7" fill="var(--gold)" stroke="#c99a35" stroke-width="2" />
        <rect x="102" y="146" width="36" height="6" rx="3" fill="#fff" opacity=".35" />
        <circle cx="120" cy="160" r="5" fill="var(--ink)" />
        <path d="M117.5 162 L116 171 H124 L122.5 162 Z" fill="var(--ink)" />
      </svg>
    </div>

    <p class="text">{{ typo(G.text) }}</p>

    <form class="form" @submit.prevent="submit">
      <label class="field" :style="{ clipPath: fieldClip }">
        <span class="sr-only">{{ G.label }}</span>
        <input
          ref="inputEl"
          v-model="word"
          class="input"
          type="text"
          name="gift-word"
          :placeholder="G.placeholder"
          autocomplete="off"
          autocapitalize="none"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          :disabled="state === 'open'"
        />
      </label>
      <PaperButton type="submit" :seed="7302" variant="gold" :disabled="state === 'open'">{{ G.button }}</PaperButton>
    </form>

    <p class="msg" aria-live="polite">{{ message }}</p>
    <p v-if="G.hint" class="hint">{{ typo(G.hint) }}</p>
  </section>
</template>

<style scoped>
.gate {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(6px, 1.6svh, 14px);
  text-align: center;
}
.title {
  color: var(--paper);
}
.box-wrap {
  position: relative;
  width: min(62vw, 30svh, 270px);
  aspect-ratio: 240 / 230;
}
.box {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: visible;
  filter: drop-shadow(0 8px 12px rgba(8, 10, 28, 0.4));
}
.glow {
  position: absolute;
  inset: -10% -20% 20%;
  background: radial-gradient(closest-side, rgba(255, 210, 122, 0.85), rgba(255, 210, 122, 0) 70%);
  opacity: 0;
  transform: scale(0.6);
  transition:
    opacity 700ms var(--ease-in-paper) 250ms,
    transform 900ms var(--ease-in-paper) 250ms;
}
.lid,
.shackle {
  transform-box: fill-box;
  transition: transform 600ms var(--ease-bounce), opacity 400ms ease;
}
.lid {
  transform-origin: 0% 100%;
}
.lock {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  /* точка підвісу — верх дужки (120, 119) */
  transform-origin: 50% 51.7%;
  animation: lock-swing 3.6s ease-in-out infinite;
}
@keyframes lock-swing {
  0%,
  100% {
    transform: rotate(-4deg);
  }
  50% {
    transform: rotate(4deg);
  }
}
.is-wrong .box-wrap {
  animation: shake 520ms ease-in-out;
}
@keyframes shake {
  0%,
  100% {
    transform: none;
  }
  20% {
    transform: translateX(-9px) rotate(-2deg);
  }
  45% {
    transform: translateX(8px) rotate(1.5deg);
  }
  70% {
    transform: translateX(-5px) rotate(-1deg);
  }
  85% {
    transform: translateX(3px);
  }
}
/* відімкнено: дужка вискакує, замок падає, кришка відкривається, зсередини світло */
.is-open .shackle {
  transform: translateY(-9px);
  transition-duration: 300ms;
}
.is-open .lock {
  animation: lock-fall 900ms cubic-bezier(0.5, 0, 0.75, 0) 300ms forwards;
}
@keyframes lock-fall {
  from {
    transform: rotate(0);
    opacity: 1;
  }
  to {
    transform: translateY(70px) rotate(28deg);
    opacity: 0;
  }
}
.is-open .lid {
  transform: translate(-6px, -34px) rotate(-12deg);
  transition-delay: 500ms;
  transition-duration: 800ms;
}
.is-open .glow {
  opacity: 1;
  transform: scale(1);
}
.text {
  max-width: 24ch;
  font-size: var(--fs-l);
  line-height: 1.12;
  color: var(--paper);
}
.form {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 10px 12px;
  margin-top: 4px;
}
.field {
  display: block;
  width: min(78vw, 300px);
  background: var(--paper);
  transform: rotate(-1deg);
}
.input {
  width: 100%;
  padding: 8px 14px 6px;
  border: 0;
  border-bottom: 2px dashed rgba(59, 43, 37, 0.35);
  background: transparent;
  font: inherit;
  font-size: var(--fs-l);
  color: var(--ink);
  text-align: center;
  outline: none;
  user-select: text;
  -webkit-user-select: text;
}
.input::placeholder {
  color: rgba(59, 43, 37, 0.45);
}
.field:focus-within {
  outline: 3px solid var(--gold);
  outline-offset: 2px;
}
.msg {
  min-height: 1.2em;
  font-size: var(--fs-m);
  color: var(--gold);
}
.hint {
  max-width: 30ch;
  font-size: 18px;
  color: var(--paper);
  opacity: 0.65;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .lock {
    animation: none;
  }
  .is-wrong .box-wrap {
    animation: none;
  }
}
</style>
