import { createApp } from 'vue'
import '@fontsource/caveat/400.css'
import '@fontsource/caveat/700.css'
import '@fontsource/amatic-sc/700.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/paper.css'
import './styles/cutter.css'
import App from './App.vue'
import { installGrain } from './lib/paper'

void installGrain()
createApp(App).mount('#app')
