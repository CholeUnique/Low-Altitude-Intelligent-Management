import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

export function useMapFullscreen(root:Ref<HTMLElement|undefined>){
  const fullscreen=ref(false),fallback=ref(false)
  function sync(){fullscreen.value=document.fullscreenElement===root.value||fallback.value}
  async function toggle(){
    if(fallback.value){fallback.value=false;sync();return}
    try{if(document.fullscreenElement===root.value)await document.exitFullscreen();else if(root.value?.requestFullscreen)await root.value.requestFullscreen();else{fallback.value=true;sync()}}
    catch{fallback.value=true;sync()}
  }
  function key(event:KeyboardEvent){if(event.key==='Escape'&&fallback.value){fallback.value=false;sync()}}
  onMounted(()=>{document.addEventListener('fullscreenchange',sync);window.addEventListener('keydown',key)})
  onBeforeUnmount(()=>{document.removeEventListener('fullscreenchange',sync);window.removeEventListener('keydown',key)})
  return {fullscreen,toggle}
}
