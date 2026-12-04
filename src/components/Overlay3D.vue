<script setup lang="ts">
// 3D-шар над сценами: паперові сніжинки й конфеті (three.js). Без WebGL лишається 2D SnowLayer.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { store } from '../store'
import { canDecor3D, withTimeout } from '../lib/webgl'
import { setOverlay, setSnowDim3d, fx3d } from '../lib/fx3d'
import type { Overlay3D } from '../lib/three/overlay3d'

const el = ref<HTMLCanvasElement | null>(null)
let o: Overlay3D | null = null
let alive = true
const dim = computed(() => ['cut', 'coupon', 'finale'].includes(store.scene))

const drop = (): void => {
  o?.destroy()
  o = null
  setOverlay(null)
}
const onLost = (e: Event): void => {
  e.preventDefault()
  drop()
}

onMounted(async () => {
  if (!canDecor3D() || !el.value) return
  try {
    const { mountOverlay } = await withTimeout(import('../lib/three/overlay3d'), 8000)
    if (!alive || !el.value) return
    o = mountOverlay(el.value)
    o.setSnowDim(dim.value)
    el.value.addEventListener('webglcontextlost', onLost)
    setOverlay(o)
  } catch (e) {
    console.warn('[gerda] 3D-сніг недоступний, лишаю 2D', e)
    drop()
  }
})
watch(dim, (d) => setSnowDim3d(d))
onBeforeUnmount(() => {
  alive = false
  el.value?.removeEventListener('webglcontextlost', onLost)
  drop()
})
</script>

<template>
  <canvas ref="el" class="overlay3d" :class="{ on: fx3d.overlay }" aria-hidden="true" />
</template>

<style scoped>
.overlay3d {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: var(--z-snow, 20);
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.8s ease;
}
.overlay3d.on {
  opacity: 1;
}
</style>
