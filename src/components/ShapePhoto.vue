<script setup lang="ts">
// Фото в контурі фігури + кремовий «припуск» (обвідка папером під фото).
import { computed, useId } from 'vue'
import type { Memory, ShapeId } from '../content'
import { SHAPES } from '../lib/shapes'
import SvgGrain from './SvgGrain.vue'

const props = withDefaults(
  defineProps<{ shape: ShapeId; src: string; focus?: Memory['focus']; allowance?: number; shadow?: boolean }>(),
  { focus: 'center', allowance: 14, shadow: false },
)

const uid = useId()
const ids = { clip: `${uid}-clip`, grain: `${uid}-grain`, shadow: `${uid}-sh` }
const def = computed(() => SHAPES[props.shape])
const align = computed(() =>
  props.focus === 'top' ? 'xMidYMin slice' : props.focus === 'bottom' ? 'xMidYMax slice' : 'xMidYMid slice',
)
</script>

<template>
  <svg class="shape-photo" viewBox="0 0 300 300" aria-hidden="true">
    <defs>
      <clipPath :id="ids.clip"><path :d="def.d" /></clipPath>
      <SvgGrain :id="ids.grain" />
      <filter v-if="shadow" :id="ids.shadow" x="-20%" y="-20%" width="140%" height="150%">
        <feGaussianBlur stdDeviation="6" />
      </filter>
    </defs>
    <path
      v-if="shadow"
      class="shape-shadow"
      :d="def.d"
      fill="rgba(40,25,15,.45)"
      stroke="rgba(40,25,15,.45)"
      :stroke-width="allowance * 2"
      stroke-linejoin="round"
      :filter="`url(#${ids.shadow})`"
      transform="translate(0 8)"
    />
    <path :d="def.d" fill="var(--paper)" stroke="var(--paper)" :stroke-width="allowance * 2" stroke-linejoin="round" />
    <path
      class="svg-grain"
      :d="def.d"
      :fill="`url(#${ids.grain})`"
      :stroke="`url(#${ids.grain})`"
      :stroke-width="allowance * 2"
      stroke-linejoin="round"
    />
    <image
      v-if="src"
      :href="src"
      :x="def.box.x"
      :y="def.box.y"
      :width="def.box.w"
      :height="def.box.h"
      :preserveAspectRatio="align"
      :clip-path="`url(#${ids.clip})`"
    />
    <path :d="def.d" fill="none" stroke="rgba(59,43,37,.18)" stroke-width="1" />
  </svg>
</template>

<style scoped>
.shape-photo {
  width: 100%;
  height: 100%;
  overflow: visible;
}
</style>
