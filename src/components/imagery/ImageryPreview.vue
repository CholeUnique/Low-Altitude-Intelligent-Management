<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import L from 'leaflet'
import { createMapServiceLayer, MAP_SERVICE_IMAGERY_PANE } from '@/utils/map-service-layer'
import type { ImageRecord, ImageSpot } from '@/api/imagery'
import { parseBoundary, type Boundary } from '@/utils/imagery-boundary'

const props=defineProps<{boundary?:Boundary; image?:ImageRecord; spot?:ImageSpot}>()
const canvas=ref<HTMLElement>(),error=ref('')
let map:L.Map|undefined, outline:L.GeoJSON|undefined
const highlight=shallowRef<L.GeoJSON>()
let observer:ResizeObserver|undefined
function fit(){
  const bounds=(highlight.value || outline)?.getBounds()
  if (bounds?.isValid()) map?.fitBounds(bounds,{padding:[30,30],maxZoom:18,animate:false})
}
function mark(){
  highlight.value?.remove();highlight.value=undefined
  if (!map) return
  const spot=props.spot
  if (spot) {
    let feature:GeoJSON.Geometry|undefined
    try {feature=parseBoundary(spot.boundaryGeojson)} catch {
      let coordinates:unknown
      try {
        const point=JSON.parse(spot.boundaryGeojson||'null')
        if (point?.type==='Point') coordinates=point.coordinates
      } catch { /* 缺少几何时继续检查中心点 */ }
      const [lng,lat]=Array.isArray(coordinates)?coordinates:[spot.lng,spot.lat]
      if (Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng)<=180 && Math.abs(lat)<=90)
        feature={type:'Point',coordinates:[lng,lat]}
    }
    if (feature) highlight.value=L.geoJSON(feature,{style:{color:'#ffbc56',fillOpacity:.3},pointToLayer:(_,p)=>L.circleMarker(p,{color:'#ffbc56'})}).addTo(map)
  }
  fit()
}
function draw(){
  outline?.remove();outline=undefined
  if (props.boundary && map) outline=L.geoJSON(props.boundary,{style:{weight:2,color:'#44f5f0',fillOpacity:.08}}).addTo(map)
  mark()
}
watch(()=>props.spot,mark)
watch(()=>props.boundary,draw)
onMounted(async()=>{
  if (!canvas.value) return
  const instance=map=L.map(canvas.value,{attributionControl:false,maxZoom:22,zoomControl:false})
  instance.createPane(MAP_SERVICE_IMAGERY_PANE).style.zIndex='310'
  const token=import.meta.env.VITE_TIANDITU_TOKEN
  if (token) L.tileLayer('https://t{s}.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk='+token,{subdomains:'0123',maxNativeZoom:18,maxZoom:22}).addTo(instance)
  draw()
  observer=new ResizeObserver(()=>{instance.invalidateSize();fit()})
  observer.observe(canvas.value)
  if (!props.image || !outline) return
  try {
    const image=props.image
    const handle=await createMapServiceLayer({...image,type:image.serviceType,dataType:'IMAGERY'},undefined,{fallbackRequestBounds:outline.getBounds()})
    if (map!==instance) return
    let loaded=false
    handle.layer.on('loading',()=>{loaded=false}).on('tileload',()=>{loaded=true;error.value=''})
      .on('load',()=>{if(!loaded) error.value='当前视野未加载到影像，仅显示参考底图和边界'})
    handle.layer.addTo(instance)
  } catch {if(map===instance)error.value='影像服务不可用，仅显示参考底图和边界'}
})
onBeforeUnmount(()=>{observer?.disconnect();map?.remove();map=undefined})
</script>
<template>
  <div class="preview">
    <div ref="canvas" class="map"/>
    <span v-if="!boundary" class="placeholder">暂无可预览的影像边界</span>
    <template v-else>
      <button type="button" @click="fit">定位{{ highlight ? '图斑' : '边界' }}</button>
      <span class="key">◆ 影像边界 <b v-if="spot">{{highlight?'◆ 相交图斑':'所选图斑缺少位置'}}</b></span>
      <span v-if="error" class="error">{{ error }}</span>
    </template>
  </div>
</template>
<style scoped>
.preview,.map{height:100%;min-height:210px;position:relative;border-radius:10px;background:#082738;isolation:isolate;overflow:hidden}
.map{position:absolute;inset:0;z-index:0}
.preview span,.preview button{position:absolute;z-index:1;padding:6px 10px;background:#082738e8;border-radius:6px;color:var(--ui-body);font-size:12px}
.placeholder{inset:0;display:grid;place-items:center}
.preview button{top:10px;right:10px;border:1px solid #6298ae;cursor:pointer}
.preview .key{bottom:10px;left:10px;color:#44f5f0}
.key b,.preview .error{color:#ffca76}
.error{bottom:48px;left:10px}
</style>
