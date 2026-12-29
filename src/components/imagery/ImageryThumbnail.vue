<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { Picture } from '@element-plus/icons-vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { boundaryExtent, parseBoundary } from '@/utils/imagery-boundary'
import { createMapServiceLayer, MAP_SERVICE_IMAGERY_PANE } from '@/utils/map-service-layer'
import type { ImageRecord } from '@/api/imagery'

const props=defineProps<{record:ImageRecord}>()
defineEmits<{open:[]}>()
const canvas=ref<HTMLElement>(),loaded=ref(false)
let observer:IntersectionObserver|undefined,map:L.Map|undefined
async function start(){
  const row=props.record
  if(!canvas.value||!row.serviceUrl)return
  try{
    let bounds:L.LatLngBounds|undefined
    if(row.boundaryGeojson){
      const [w,s,e,n]=boundaryExtent(parseBoundary(row.boundaryGeojson))
      bounds=L.latLngBounds([s,w],[n,e])
    }
    const center=bounds?.getCenter()??L.latLng(row.centerLat!,row.centerLng!)
    if(!Number.isFinite(center.lat)||!Number.isFinite(center.lng))return
    const handle=await createMapServiceLayer({...row,type:row.serviceType,dataType:'IMAGERY'},undefined,{fallbackRequestBounds:bounds})
    if(!canvas.value)return
    map=L.map(canvas.value,{zoomControl:false,attributionControl:false,dragging:false,scrollWheelZoom:false,
      doubleClickZoom:false,keyboard:false,boxZoom:false,touchZoom:false,trackResize:false,zoomAnimation:false,maxZoom:18})
    map.createPane(MAP_SERVICE_IMAGERY_PANE).style.zIndex='310'
    const zoom=bounds?Math.min(18,map.getBoundsZoom(bounds,true)):16
    map.setView(center,zoom)
    handle.layer.on('tileload',()=>{loaded.value=true}).addTo(map)
  }catch{map?.remove();map=undefined}
}
onMounted(()=>{
  observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting)){observer?.disconnect();void start()}
  })
  if(canvas.value)observer.observe(canvas.value)
})
onBeforeUnmount(()=>{observer?.disconnect();map?.remove()})
</script>
<template>
  <button type="button" class="im-thumb" :aria-label="'查看影像 '+record.name" :title="loaded?'查看影像':'缩略图暂不可用，点击查看详情'" @click="$emit('open')">
    <span ref="canvas" aria-hidden="true"/><Picture v-if="!loaded"/>
  </button>
</template>
<style scoped>
.im-panel .im-scroll td .im-thumb:is(button):not([class*="el-"]){
  position:relative;isolation:isolate;display:grid;place-items:center;width:76px;height:48px;flex:none;padding:0;
  border:1px solid var(--ui-border);border-radius:7px;overflow:hidden;background:var(--ui-input);color:var(--ui-muted)
}
.im-panel .im-scroll td .im-thumb:is(button):hover{border-color:var(--ui-accent)}
.im-thumb span{position:absolute;inset:0;z-index:-1;pointer-events:none;background:transparent}
</style>
