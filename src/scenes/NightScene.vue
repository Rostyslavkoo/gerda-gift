<script setup lang="ts">
import { content } from '../content'
import { go } from '../store'
import PaperButton from '../components/PaperButton.vue'
</script>

<template>
  <section class="scene stub bg-wall grain">
    <p class="note">{{ content.night.windowLine }}</p>
    <h1 class="title">{{ content.name.toUpperCase() }}</h1>
    <p class="note">{{ content.night.tag[0] }}<br />{{ content.night.tag[1] }}</p>
    <PaperButton :seed="11" variant="red" @click="go('letter')">{{ content.night.tagAfterLift[1] }}</PaperButton>
  </section>
</template>
