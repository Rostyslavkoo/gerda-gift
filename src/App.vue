<script setup lang="ts">
import { computed, type Component } from 'vue'
import { store, type SceneId } from './store'
import TeaserScene from './scenes/TeaserScene.vue'
import NightScene from './scenes/NightScene.vue'
import LetterScene from './scenes/LetterScene.vue'
import CutScene from './scenes/CutScene.vue'
import GarlandScene from './scenes/GarlandScene.vue'
import CouponScene from './scenes/CouponScene.vue'
import Lightbox from './components/Lightbox.vue'

// «Купон» і «Фінал» — одна сцена, тож ключ однаковий і вона не перемонтовується.
const SCENE_MAP: Record<SceneId, { key: string; comp: Component }> = {
  teaser: { key: 'teaser', comp: TeaserScene },
  night: { key: 'night', comp: NightScene },
  letter: { key: 'letter', comp: LetterScene },
  cut: { key: 'cut', comp: CutScene },
  garland: { key: 'garland', comp: GarlandScene },
  coupon: { key: 'coupon', comp: CouponScene },
  finale: { key: 'coupon', comp: CouponScene },
}

const current = computed(() => SCENE_MAP[store.scene])
</script>

<template>
  <Transition name="scene">
    <component :is="current.comp" :key="`${current.key}-${store.run}`" />
  </Transition>
  <Lightbox />
</template>
