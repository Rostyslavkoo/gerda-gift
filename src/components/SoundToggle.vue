<script setup lang="ts">
import { content } from '../content'
import { store, setSound } from '../store'
</script>

<template>
  <button
    type="button"
    class="sound-toggle"
    :aria-label="store.soundOn ? content.ui.soundOff : content.ui.soundOn"
    :aria-pressed="store.soundOn"
    @click="setSound(!store.soundOn)"
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9.5 H7.5 L12 5.5 V18.5 L7.5 14.5 H4 Z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
      <g v-if="store.soundOn" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <path d="M15 9.2 Q16.8 12 15 14.8" />
        <path d="M17.6 7 Q20.8 12 17.6 17" />
      </g>
      <g v-else stroke="var(--red)" stroke-width="2" stroke-linecap="round">
        <path d="M15.5 9.5 L20.5 14.5 M20.5 9.5 L15.5 14.5" />
      </g>
    </svg>
  </button>
</template>

<style scoped>
.sound-toggle {
  position: fixed;
  z-index: var(--z-sound);
  top: calc(var(--sat) + 12px);
  right: calc(var(--sar) + 12px);
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 50%;
  padding: 0;
  display: grid;
  place-items: center;
  background: var(--paper);
  color: var(--ink);
  cursor: pointer;
  box-shadow:
    0 1px 0 rgba(0, 0, 0, 0.1),
    0 4px 10px rgba(8, 10, 28, 0.35);
  transition: transform 200ms var(--ease-bounce);
  touch-action: manipulation;
}
.sound-toggle:active {
  transform: scale(0.94);
}
.sound-toggle svg {
  width: 24px;
  height: 24px;
}
</style>
