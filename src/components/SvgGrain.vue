<script setup lang="ts">
// <pattern> із зерном паперу для використання всередині <defs> будь-якого SVG.
// Фігура малюється вдруге з fill="url(#id)" і класом .svg-grain (multiply).
import { onMounted, ref } from 'vue'
import { getGrainUrl } from '../lib/paper'

withDefaults(defineProps<{ id: string; size?: number }>(), { size: 128 })

const href = ref('')
onMounted(async () => {
  href.value = await getGrainUrl()
})
</script>

<template>
  <pattern :id="id" patternUnits="userSpaceOnUse" :width="size" :height="size">
    <image v-if="href" :href="href" x="0" y="0" :width="size" :height="size" preserveAspectRatio="none" />
  </pattern>
</template>
