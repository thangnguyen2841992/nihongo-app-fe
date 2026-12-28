// 🔥 PHẢI nằm trên cùng file, trước mọi import
;(window as unknown as { global: Window }).global = window

import { createApp } from 'vue'
import 'bootstrap/dist/css/bootstrap.min.css'
import 'bootstrap-icons/font/bootstrap-icons.css'
import './assets/main.css'
import './assets/workspace-ui.css'
import './assets/learner-theme.css'
import './assets/design-system.css'
import './assets/character-art.css'
import './assets/game-frames.css'
import './assets/realm-theme.css'

import App from './App.vue'
import router from './router'

const app = createApp(App)

app.use(router)

app.mount('#app')
