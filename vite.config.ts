import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  // відносні шляхи: сайт працює і з кореня домену, і з підпапки (GitHub Pages: …github.io/gerda-gift/)
  base: './',
})
