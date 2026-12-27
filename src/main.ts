import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './utils/map-interaction'
import './styles/index.scss'
import './styles/system.scss'
import App from './App.vue'
import OperationToast from './components/OperationToast.vue'
import router from './router'
import { installMapTownshipLabels } from './utils/map-township-labels'

const pinia = createPinia()
const app = createApp(App).use(pinia).use(router)
app.component('OperationToast', OperationToast)
installMapTownshipLabels(pinia)
app.mount('#app')
