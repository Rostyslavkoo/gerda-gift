<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { content } from '../content'
import { store } from '../store'
import { handcutClip } from '../lib/paper'
import { resolvePhoto } from '../lib/placeholder'
import { typo } from '../lib/typo'
import FilmStamp from './FilmStamp.vue'
import WashiTape from './WashiTape.vue'

const memory = computed(() => (store.lightbox === null ? null : (content.memories[store.lightbox] ?? null)))
const src = ref('')
const closeBtn = ref<HTMLButtonElement | null>(null)
let returnFocus: HTMLElement | null = null

watch(
  () => store.lightbox,
  async (i) => {
    if (i === null) {
      returnFocus?.focus?.()
      returnFocus = null
      return
    }
    returnFocus = document.activeElement as HTMLElement | null
    src.value = ''
    const m = content.memories[i]
    if (m) src.value = await resolvePhoto(m, i)
    await nextTick()
    closeBtn.value?.focus()
  },
)

function close(): void {
  store.lightbox = null
}
function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape' && store.lightbox !== null) close()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const clip = computed(() => handcutClip(3000 + (store.lightbox ?? 0), 1.1))
</script>

<template>
  <Transition name="lb">
    <div
      v-if="memory"
      class="lightbox"
      role="dialog"
      aria-modal="true"
      :aria-label="memory.caption"
      @click="close"
    >
      <button ref="closeBtn" type="button" class="close" :aria-label="content.ui.close" @click.stop="close">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6 L18 18 M18 6 L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
        </svg>
      </button>

      <figure class="print-wrap">
        <WashiTape class="tape" :seed="31 + (store.lightbox ?? 0)" width="110px" :rotate="3" />
        <div class="print" :style="{ clipPath: clip }">
          <div class="photo-box">
            <img v-if="src" class="photo" :src="src" alt="" decoding="async" />
            <FilmStamp class="stamp" :date="memory.date" />
          </div>
          <figcaption class="caption">{{ typo(memory.caption) }}</figcaption>
        </div>
      </figure>
    </div>
  </Transition>
</template>

<style scoped>
.lightbox {
  position: fixed;
  inset: 0;
  z-index: var(--z-lightbox);
  background: rgba(11, 16, 32, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(var(--sat) + 56px) 16px calc(var(--sab) + 24px);
  cursor: zoom-out;
  touch-action: none;
}
.close {
  position: absolute;
  top: calc(var(--sat) + 12px);
  right: calc(var(--sar) + 12px);
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  background: var(--paper);
  color: var(--ink);
  display: grid;
  place-items: center;
  cursor: pointer;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.35);
}
.close svg {
  width: 20px;
  height: 20px;
}
.print-wrap {
  position: relative;
  margin: 0;
  transform: rotate(-1.5deg);
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.1)) drop-shadow(0 16px 24px rgba(0, 0, 0, 0.45));
}
.tape {
  position: absolute;
  z-index: 2;
  top: -12px;
  left: 50%;
  translate: -50% 0;
}
.print {
  background: #fffdf8;
  padding: 12px 12px 6px;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.photo-box {
  position: relative;
  line-height: 0;
}
.photo {
  display: block;
  max-width: 80vw;
  max-height: 62vh;
  max-height: 62svh;
  width: auto;
  height: auto;
  object-fit: contain;
}
.stamp {
  position: absolute;
  right: 10px;
  bottom: 10px;
  line-height: 1;
}
.caption {
  max-width: min(80vw, 440px);
  padding: 8px 4px 6px;
  text-align: center;
  font-size: var(--fs-l);
  font-weight: 700;
  line-height: 1.15;
  color: var(--ink);
}

.lb-enter-active,
.lb-leave-active {
  transition: opacity 300ms var(--ease-in-paper);
}
.lb-enter-active .print-wrap,
.lb-leave-active .print-wrap {
  transition: transform 400ms var(--ease-bounce);
}
.lb-enter-from,
.lb-leave-to {
  opacity: 0;
}
.lb-enter-from .print-wrap {
  transform: rotate(-6deg) scale(0.85) translateY(20px);
}
.lb-leave-to .print-wrap {
  transform: rotate(2deg) scale(0.92);
}
</style>
