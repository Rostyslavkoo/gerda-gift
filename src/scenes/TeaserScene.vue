<script setup lang="ts">
import { content } from '../content'
</script>

<template>
  <section class="scene stub-layout bg-wall grain">
    <h1 class="title">{{ content.teaser.title }}</h1>
    <p class="note">{{ content.teaser.text }}</p>
  </section>
</template>
