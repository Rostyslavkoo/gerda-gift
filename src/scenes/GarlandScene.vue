<script setup lang="ts">
import { content } from '../content'
import { go } from '../store'
import PaperButton from '../components/PaperButton.vue'
</script>

<template>
  <section class="scene stub bg-wall grain">
    <h1 class="title">{{ content.garland.title }}</h1>
    <p class="note">{{ content.garland.text }}</p>
    <PaperButton :seed="41" variant="gold" @click="go('coupon')">{{ content.garland.button }}</PaperButton>
  </section>
</template>
