import { ref, watch } from 'vue'

const collapsed=ref(false)
try { collapsed.value=localStorage.getItem('navigation-collapsed')==='true' } catch { /* Storage may be disabled. */ }
watch(collapsed,value=>{try{localStorage.setItem('navigation-collapsed',String(value))}catch{}})
export function useSidebarCollapse(){return collapsed}
