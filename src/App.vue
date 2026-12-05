<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch, type Component } from 'vue'
import { store, type SceneId } from './store'
import TeaserScene from './scenes/TeaserScene.vue'
import GateScene from './scenes/GateScene.vue'
import NightScene from './scenes/NightScene.vue'
import LetterScene from './scenes/LetterScene.vue'
import CutScene from './scenes/CutScene.vue'
import GarlandScene from './scenes/GarlandScene.vue'
import CouponScene from './scenes/CouponScene.vue'
import Lightbox from './components/Lightbox.vue'
import SnowLayer from './components/SnowLayer.vue'
import Overlay3D from './components/Overlay3D.vue'
import { fx3d } from './lib/fx3d'
import SoundToggle from './components/SoundToggle.vue'
import { sound } from './lib/sound'

// «Купон» і «Фінал» — одна сцена, тож ключ однаковий і вона не перемонтовується.
const SCENE_MAP: Record<SceneId, { key: string; comp: Component }> = {
  gate: { key: 'gate', comp: GateScene },
  teaser: { key: 'teaser', comp: TeaserScene },
  night: { key: 'night', comp: NightScene },
  letter: { key: 'letter', comp: LetterScene },
  cut: { key: 'cut', comp: CutScene },
  garland: { key: 'garland', comp: GarlandScene },
  coupon: { key: 'coupon', comp: CouponScene },
  finale: { key: 'coupon', comp: CouponScene },
}

const current = computed(() => SCENE_MAP[store.scene])

// Звук: AudioContext дозволений лише після жесту (iOS) — перший тап/клавіша його вмикає.
// Слухаємо, доки контекст справді не запрацює: iOS іноді не вмикає звук із першого жесту.
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const
let firstGesture = true
function onFirstGesture(): void {
  if (firstGesture) sound.setEnabled(store.soundOn)
  firstGesture = false
  sound.unlock()
  if (sound.running()) GESTURES.forEach((g) => window.removeEventListener(g, onFirstGesture, true))
}
const onVisibility = (): void => sound.setHidden(document.hidden)
onMounted(() => {
  GESTURES.forEach((g) => window.addEventListener(g, onFirstGesture, true))
  document.addEventListener('visibilitychange', onVisibility)
})
onBeforeUnmount(() => {
  GESTURES.forEach((g) => window.removeEventListener(g, onFirstGesture, true))
  document.removeEventListener('visibilitychange', onVisibility)
})
watch(
  () => store.soundOn,
  (on) => sound.setEnabled(on),
)
</script>

<template>
  <Transition name="scene">
    <component :is="current.comp" :key="`${current.key}-${store.run}`" />
  </Transition>
  <SnowLayer v-if="!fx3d.overlay" />
  <Overlay3D />
  <SoundToggle />
  <Lightbox />
</template>
