<script setup lang="ts">
import { computed } from 'vue'
import { handcutClip } from '../lib/paper'

const props = withDefaults(
  defineProps<{
    seed?: number
    variant?: 'paper' | 'red' | 'gold'
    size?: 'm' | 'l'
    label?: string
  }>(),
  { seed: 1, variant: 'paper', size: 'm', label: undefined },
)

defineEmits<{ click: [e: MouseEvent] }>()

const clip = computed(() => handcutClip(props.seed, 2.2))
</script>

<template>
  <button
    type="button"
    class="paper-btn"
    :class="[`is-${variant}`, `size-${size}`]"
    :aria-label="label"
    @click="$emit('click', $event)"
  >
    <span class="face grain" :style="{ '--clip': clip }">
      <span class="text"><slot /></span>
    </span>
  </button>
</template>

<style scoped>
.paper-btn {
  appearance: none;
  border: 0;
  padding: 0;
  background: none;
  cursor: pointer;
  display: inline-block;
  min-height: 44px;
  filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.1)) drop-shadow(0 5px 8px rgba(20, 14, 10, 0.3));
  transition: transform 220ms var(--ease-bounce);
  touch-action: manipulation;
}
.paper-btn:hover {
  transform: translateY(-2px) rotate(-0.6deg);
}
.paper-btn:active {
  transform: translateY(1px) scale(0.98);
}

.face {
  display: block;
  clip-path: var(--clip);
  padding: 8px 26px 10px;
  background-color: var(--paper);
  color: var(--ink);
  --grain-opacity: 0.35;
}
.text {
  position: relative;
  z-index: 2;
  display: block;
  font-family: var(--font-hand);
  font-weight: 700;
  font-size: var(--fs-m);
  line-height: 1.15;
  white-space: nowrap;
}
.size-l .face {
  padding: 10px 32px 12px;
}
.size-l .text {
  font-size: var(--fs-l);
}

.is-red .face {
  background-color: var(--red);
  color: var(--paper);
}
.is-gold .face {
  background-color: var(--gold);
  color: var(--ink);
}
</style>
