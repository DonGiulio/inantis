import { createApp, watchEffect } from 'vue'
import App from './App.vue'
import './style.css'
import { locale, selectLocale } from './i18n'

selectLocale()
watchEffect(() => {
  document.documentElement.lang = locale.value
})

createApp(App).mount('#app')
