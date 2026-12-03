<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { content } from '../content'
import { go, debug } from '../store'
import NightWindow from './night/NightWindow.vue'

const T = content.teaser

// у debug без unlockAt — відлік 10 с, щоб перевірити перехід
const target = content.unlockAt
  ? new Date(content.unlockAt).getTime()
  : debug
    ? Date.now() + 10_000
    : null

const now = ref(Date.now())
let timer = 0
onMounted(() => {
  timer = window.setInterval(() => {
    now.value = Date.now()
    if (target !== null && now.value >= target) {
      window.clearInterval(timer)
      go('night')
    }
  }, 1000)
})
onBeforeUnmount(() => window.clearInterval(timer))

const parts = computed(() => {
  if (target === null) return null
  const s = Math.max(0, Math.floor((target - now.value) / 1000))
  const pad = (n: number): string => String(n).padStart(2, '0')
  return [pad(Math.floor(s / 3600)), pad(Math.floor((s % 3600) / 60)), pad(s % 60)]
})
</script>

<template>
  <section class="scene teaser bg-wall grain">
    <div class="window-wrap">
      <NightWindow />
    </div>
    <h1 class="title">{{ T.title }}</h1>
    <p class="text">{{ T.text }}</p>
    <p v-if="parts" class="countdown" role="timer">
      <template v-for="(p, i) in parts" :key="i">
        <span v-if="i" class="sep">:</span>
        <span v-for="(ch, j) in p" :key="j" class="digit">{{ ch }}</span>
      </template>
    </p>
  </section>
</template>

<style scoped>
.teaser {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  text-align: center;
}
.window-wrap {
  width: min(66vw, 34vh, 300px);
  width: min(66vw, 34svh, 300px);
  margin-bottom: 18px;
  filter: drop-shadow(0 10px 14px rgba(8, 10, 28, 0.45));
}
.title {
  color: var(--paper);
}
.text {
  font-size: var(--fs-l);
  max-width: 20ch;
  line-height: 1.15;
}
.countdown {
  margin-top: 6px;
  font-family: var(--font-title);
  font-weight: 700;
  font-size: 56px;
  line-height: 1;
  color: var(--gold);
  display: flex;
  align-items: baseline;
}
.digit {
  display: inline-block;
  width: 0.5em;
  text-align: center;
}
.sep {
  padding: 0 0.12em;
  opacity: 0.8;
}
</style>
