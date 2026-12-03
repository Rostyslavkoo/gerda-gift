<script setup lang="ts">
// Плівковий штамп дати: 'YYYY-MM-DD' → «'26 05 18»
import { computed } from 'vue'

const props = defineProps<{ date?: string }>()

const text = computed(() => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(props.date ?? '')
  if (!m) return ''
  return `'${m[1]!.slice(2)} ${m[2]} ${m[3]}`
})
</script>

<template>
  <span v-if="text" class="film-stamp">{{ text }}</span>
</template>

<style scoped>
.film-stamp {
  display: inline-block;
  font-family: var(--font-stamp);
  font-weight: 700;
  font-size: 16px;
  line-height: 1;
  letter-spacing: 0.08em;
  color: var(--stamp);
  text-shadow:
    0 0 3px rgba(255, 120, 30, 0.9),
    0 0 8px rgba(255, 120, 30, 0.45);
  white-space: nowrap;
}
</style>
