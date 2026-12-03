<script setup lang="ts">
import { computed } from 'vue'
import { content } from '../content'
import { store, go, restart } from '../store'
import PaperButton from '../components/PaperButton.vue'

const finale = computed(() => store.scene === 'finale')
</script>

<template>
  <section class="scene stub bg-kraft grain">
    <p class="title">{{ content.coupon.label }}</p>
    <p class="note">{{ content.coupon.title }}</p>
    <PaperButton v-if="!finale" :seed="51" variant="red" @click="go('finale')">{{ content.coupon.hint }}</PaperButton>
    <template v-else>
      <h1 class="title">{{ content.finale.title }}</h1>
      <p class="note finale-text">{{ content.finale.text }}</p>
      <p class="note">{{ content.finale.sign }}</p>
      <PaperButton :seed="61" @click="restart()">{{ content.finale.again }}</PaperButton>
    </template>
  </section>
</template>

<style scoped>
.scene {
  color: var(--ink);
}
.finale-text {
  color: var(--red-deep);
}
</style>
