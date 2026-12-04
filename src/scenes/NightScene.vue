<script setup lang="ts">
import { computed, ref } from 'vue'
import { content } from '../content'
import { store, go } from '../store'
import { handcutClip } from '../lib/paper'
import NightWindow from './night/NightWindow.vue'
import NightBunting from './night/NightBunting.vue'
import NightBed from './night/NightBed.vue'
import Stickers, { type StickerSpot } from '../components/Stickers.vue'

const tagLines = computed(() => (store.pillowLifted ? content.night.tagAfterLift : content.night.tag))
const tagClip = handcutClip(901, 2.4)
const flying = ref(false)
const spots: StickerSpot[] = [
  // на рамі вікна: унизу ліворуч і збоку праворуч
  { n: 15, at: { left: '-13%', bottom: '2%' }, w: '33%', rot: -8, delay: 900 },
  { n: 18, at: { right: '-11%', top: '7%' }, w: '26%', rot: 7, delay: 1300 },
]
</script>

<template>
  <section class="scene night bg-wall grain" :class="{ flying }">
    <div class="floor grain" aria-hidden="true" />

    <div class="window-wrap">
      <NightWindow />
      <Stickers :spots="spots" />
    </div>
    <div class="bunting-wrap">
      <NightBunting />
    </div>

    <div class="bed-wrap">
      <NightBed @fly="flying = true" @open="go('letter')" />
    </div>

    <div class="tag" aria-live="polite">
      <span class="tag-pin" aria-hidden="true" />
      <span class="tag-thread" aria-hidden="true" />
      <div class="tag-paper paper grain" :style="{ '--clip': tagClip }">
        <span class="tag-hole" aria-hidden="true" />
        <Transition name="tag" mode="out-in">
          <p :key="store.pillowLifted ? 'b' : 'a'" class="tag-text">
            <span>{{ tagLines[0] }}</span>
            <span>{{ tagLines[1] }}</span>
          </p>
        </Transition>
      </div>
    </div>
  </section>
</template>

<style scoped>
.night {
  padding: 0;
  touch-action: none;
  --vh: 100vh;
  /* на низьких екранах вікно менше, щоб ярлик помістився між вікном і подушкою */
  --win-fit: calc((var(--vh) - var(--bed-h) * 0.94 - var(--win-top) - 14px - var(--tag-h)) / 1.2);
  --win-w: min(78vw, 42vh, 380px, var(--win-fit));
  --win-top: calc(var(--sat) + 7vh);
  --bed-w: min(100vw, 560px, 100vh);
  --bed-h: calc(var(--bed-w) * 0.75);
  --sill: calc(var(--win-top) + var(--win-w) * 1.2);
  --tag-h: calc(var(--fs-m) * 2.2 + 27px);
  /* низ ярлика — трохи нижче верху узголів'я */
  --tag-target: calc(var(--vh) - var(--bed-h) * 0.93);
}
@supports (height: 1svh) {
  .night {
    --vh: 100dvh;
    --win-w: min(78vw, 42svh, 380px, var(--win-fit));
    --win-top: calc(var(--sat) + 7svh);
    --bed-w: min(100vw, 560px, 100svh);
  }
}

.floor {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(var(--bed-w) * 0.1);
  background: var(--wall-deep);
  z-index: 0;
}

.window-wrap {
  position: absolute;
  z-index: 1;
  top: var(--win-top);
  left: 50%;
  width: var(--win-w);
  transform: translateX(-50%);
  filter: drop-shadow(0 10px 14px rgba(8, 10, 28, 0.45));
}
/* з 3D-вікном фільтр на обгортці перераховувався б щокадру: тінь — статичним шаром позаду */
.window-wrap:has(.is3d) {
  filter: none;
}
.window-wrap:has(.is3d)::before {
  content: '';
  position: absolute;
  inset: 4% 2% 0;
  border-radius: 50% 50% 4px 4px / 34% 34% 4px 4px;
  box-shadow: 0 12px 22px rgba(8, 10, 28, 0.5);
  pointer-events: none;
}

.bunting-wrap {
  position: absolute;
  z-index: 2;
  top: calc(var(--win-top) - var(--win-w) * 0.13);
  left: 50%;
  width: calc(var(--win-w) * 1.45);
  transform: translateX(-50%);
  pointer-events: none;
}

.bed-wrap {
  position: absolute;
  z-index: 3;
  bottom: 0;
  left: 50%;
  width: var(--bed-w);
  transform: translateX(-50%);
}

.flying .bed-wrap {
  z-index: 5;
}
.flying .tag {
  opacity: 0;
  transition: opacity 250ms var(--ease-in-paper);
}

/* ярлик на нитці, що звисає з підвіконня */
.tag {
  position: absolute;
  z-index: 4;
  top: calc(var(--sill) - 3px);
  left: 50%;
  transform: translateX(-42%) rotate(-3deg);
  transform-origin: 50% 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
}
.tag-thread {
  width: 1.5px;
  height: max(14px, calc(var(--tag-target) - var(--tag-h) - var(--sill)));
  background: var(--paper);
  opacity: 0.9;
}
.tag-pin {
  display: none;
}

/* Широкі екрани: між вікном і ліжком нема місця — ярлик висить на шпильці праворуч від вікна */
@media (min-aspect-ratio: 4/5) {
  .night {
    --win-fit: 9999px;
  }
  .tag {
    top: calc(var(--win-top) + var(--win-w) * 0.6);
    left: calc(50% + var(--win-w) * 0.5 + 26px);
    transform: rotate(4deg);
  }
  .tag-thread {
    height: 18px;
  }
  .tag-pin {
    display: block;
    width: 10px;
    height: 10px;
    margin-bottom: -3px;
    border-radius: 50%;
    background: var(--gold);
    box-shadow: 0 2px 3px rgba(8, 10, 28, 0.5), inset 0 -2px 0 rgba(150, 100, 30, 0.45);
    position: relative;
    z-index: 1;
  }
}

.tag-paper {
  position: relative;
  clip-path: var(--clip);
  height: var(--tag-h);
  padding: 8px 18px 9px;
  filter: none;
  box-shadow: none;
  --grain-opacity: 0.35;
}
.tag::after {
  /* тінь ярлика: окремий шар під папером, бо clip-path ріже box-shadow */
  content: '';
  position: absolute;
  left: 4px;
  right: -4px;
  top: auto;
  height: calc(var(--tag-h) - 10px);
  bottom: -6px;
  background: rgba(8, 10, 28, 0.35);
  filter: blur(6px);
  z-index: -1;
}
.tag-hole {
  position: absolute;
  z-index: 2;
  left: calc(50% - 4px);
  top: 6px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--wall);
  box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.4);
}
.tag-text {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 10px;
  font-size: var(--fs-m);
  line-height: 1.1;
  color: var(--ink);
  white-space: nowrap;
}
.tag-text span:last-child {
  font-weight: 700;
  color: var(--red-deep);
}

.tag-enter-active,
.tag-leave-active {
  transition: opacity 260ms var(--ease-in-paper), transform 260ms var(--ease-in-paper);
}
.tag-enter-from,
.tag-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
</style>
