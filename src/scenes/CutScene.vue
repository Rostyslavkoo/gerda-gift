<script setup lang="ts">
import { computed } from 'vue'
import { content } from '../content'
import { store, nextMemory } from '../store'
import PaperButton from '../components/PaperButton.vue'

const total = content.memories.length
const memory = computed(() => content.memories[store.memoryIndex])
const isLast = computed(() => store.memoryIndex === total - 1)
</script>

<template>
  <section class="scene stub bg-kraft grain">
    <h1 class="title">{{ content.cut.title }}</h1>
    <p class="note">{{ content.ui.counter(store.memoryIndex + 1, total) }}</p>
    <p v-if="memory" class="note">{{ memory.caption }}</p>
    <PaperButton :seed="31 + store.memoryIndex" @click="nextMemory()">
      {{ isLast ? content.cut.last : content.cut.next }}
    </PaperButton>
  </section>
</template>

<style scoped>
.scene {
  color: var(--ink);
}
</style>
