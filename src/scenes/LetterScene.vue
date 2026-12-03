<script setup lang="ts">
import { content } from '../content'
import { go } from '../store'
import PaperButton from '../components/PaperButton.vue'
</script>

<template>
  <section class="scene stub bg-wall grain">
    <p class="note">{{ content.letter.lines[0] }}</p>
    <p class="note">{{ content.letter.lines[1] }}</p>
    <p class="note">{{ content.letter.signature }}</p>
    <PaperButton :seed="21" size="l" @click="go('cut')">{{ content.letter.button }}</PaperButton>
  </section>
</template>
