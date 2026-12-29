<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { usePreviewLayers, type PreviewImage } from './usePreviewLayers'
import { createDrawingFeature } from '@/utils/map-drawing'
import { MAP_SERVICE_IMAGERY_PANE } from '@/utils/map-service-layer'
import type { ImageSpot } from '@/api/imagery'
import { parseBoundary, type Boundary } from '@/utils/imagery-boundary'

const props=defineProps<{
  boundary?:Boundary
  image?:PreviewImage
  sources?:PreviewImage[]
  spot?:ImageSpot
  editable?:boolean
  disabled?:boolean
  showReference?:boolean
}>()
const canvas=ref<HTMLElement>()
let map:L.Map|undefined, outline:L.GeoJSON|undefined
const {sourceBounds,references,message,issues,syncLayers,clearLayers}=usePreviewLayers()
const highlight=shallowRef<L.GeoJSON>()
let observer:ResizeObserver|undefined
const emit=defineEmits<{draw:[boundary:Boundary];drawing:[value:boolean]}>()
const drawing=ref(false),drawError=ref(''),points=shallowRef<L.LatLng[]>([])
let sketch:L.LayerGroup|undefined
function edit(active:boolean){
  drawing.value=active
  points.value=[]
  drawError.value=''
  sketch?.clearLayers()
  if(active)map?.doubleClickZoom.disable()
  else map?.doubleClickZoom.enable()
  emit('drawing',active)
}
function trace(cursor?:L.LatLng){
  if(!sketch)return
  sketch.clearLayers()
  const path=cursor?[...points.value,cursor]:points.value
  const style={interactive:false,color:'#ffcf54',weight:2,fillOpacity:0.16}
  if(path.length>=3)L.polygon(path,style).addTo(sketch)
  else if(path.length)L.polyline(path,style).addTo(sketch)
  for(const p of points.value)L.circleMarker(p,{...style,radius:4,fillOpacity:1,fillColor:'#133f60'}).addTo(sketch)
}
function undo(){points.value=points.value.slice(0,-1);drawError.value='';trace()}
function finish(){
  if(!drawing.value)return
  try{
    const feature=createDrawingFeature('polygon',points.value.map(p=>[p.lng,p.lat]),1)
    const result=parseBoundary(feature.geometry)
    edit(false)
    emit('draw',result)
  }catch(e){drawError.value=e instanceof Error?e.message:'请检查绘制范围'}
}
function escape(e:KeyboardEvent){
  if(drawing.value&&e.key==='Escape'){e.stopPropagation();edit(false)}
}
function fit(sourceOnly=false){
  const source=sourceBounds.value
  const bounds=sourceOnly?source:((highlight.value || outline)?.getBounds() ?? source)
  if (!bounds?.isValid()||!map)return
  map.fitBounds(bounds,{paddingTopLeft:[26,props.editable?50:30],paddingBottomRight:[26,40],maxZoom:18,animate:false})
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
  if(!props.sources)fit()
}
function draw(){
  outline?.remove();outline=undefined
  if (props.boundary && map) outline=L.geoJSON(props.boundary,{style:{weight:2,color:'#44f5f0',fillOpacity:.08}}).addTo(map)
  mark()
  if(map?.getZoom()==null && props.editable)map?.setView([32.49,119.92],12)
}
function sync(){
  if(!map)return
  const images=props.sources??(props.image?[{...props.image,reference:props.boundary}]:[])
  syncLayers(map,images,()=>{
    if(!drawing.value)fit(!!props.sources && !!sourceBounds.value)
  })
}
// 来源范围仅作等待期间的参考，不参与核验、面积计算或发布。
watch([()=>props.showReference,references],([visible,ranges],_,cleanup)=>{
  if(!map||!visible||!ranges.length)return
  const style={color:'#ffcf54',weight:2,dashArray:'6 5',fill:false,interactive:false}
  const group=L.layerGroup(ranges.map(r=>'type' in r?L.geoJSON(r,{style}):L.rectangle(r,style))).addTo(map)
  cleanup(()=>group.remove())
})
watch(()=>props.spot,mark)
watch([()=>props.image,()=>props.sources,()=>props.boundary],([,sources,boundary],[,previous])=>{
  draw()
  // 边界核验或重绘只更新轮廓，不干扰已选来源的加载。
  if(sources&&sources===previous){
    if(boundary&&!drawing.value&&map&&outline){
      const bounds=outline.getBounds()
      // 轮廓已清楚可见时保留当前视野，避免再次缩放和请求瓦片。
      if(!map.getBounds().pad(-0.08).contains(bounds)||map.getBoundsZoom(bounds)>map.getZoom()+1)fit()
    }
    return
  }
  sync()
})
onMounted(()=>{
  if (!canvas.value) return
  const instance=map=L.map(canvas.value,{attributionControl:false,maxZoom:22,zoomControl:false,zoomSnap:0.25,zoomAnimation:false,fadeAnimation:false})
  instance.createPane(MAP_SERVICE_IMAGERY_PANE).style.zIndex='310'
  const token=import.meta.env.VITE_TIANDITU_TOKEN
  if (token) L.tileLayer('https://t{s}.tianditu.gov.cn/img_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=img&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk='+token,{subdomains:'0123',maxNativeZoom:18,maxZoom:22}).addTo(instance)
  draw()
  observer=new ResizeObserver(()=>{instance.invalidateSize();if(!drawing.value&&!sourceBounds.value)fit()})
  observer.observe(canvas.value)
  if(props.editable){
    sketch=L.layerGroup().addTo(instance)
    instance.on('click',e=>{
      if(!drawing.value)return
      points.value=[...points.value,e.latlng];drawError.value='';trace()
    })
    instance.on('mousemove',e=>{if(drawing.value)trace(e.latlng)})
    instance.on('contextmenu',e=>{if(drawing.value){e.originalEvent.preventDefault();finish()}})
    window.addEventListener('keydown',escape,true)
  }
  sync()
})
onBeforeUnmount(()=>{
  clearLayers();window.removeEventListener('keydown',escape,true)
  observer?.disconnect();map?.remove();map=undefined
})
</script>
<template>
  <div class="preview">
    <div ref="canvas" class="map" :data-map-drawing="drawing"/>
    <span v-if="!boundary&&!editable" class="placeholder">暂无可预览的影像边界</span>
    <div class="tools">
      <template v-if="drawing">
        <button type="button" :disabled="!points.length" @click="undo">撤销</button>
        <button type="button" :disabled="points.length<3" @click="finish">完成绘制</button>
        <button type="button" @click="edit(false)">取消</button>
      </template>
      <template v-else>
        <button v-if="editable" type="button" :disabled="disabled" @click="edit(true)">{{boundary?'重绘边界':'绘制边界'}}</button>
        <button v-if="sources&&sourceBounds" type="button" @click="fit(true)">定位全部</button>
        <button v-if="boundary||(!sources&&sourceBounds)" type="button" @click="fit()">定位{{ highlight ? '图斑' : '边界' }}</button>
      </template>
    </div>
    <span v-if="boundary" class="key">◆ 影像边界 <b v-if="spot">{{highlight?'◆ 相交图斑':'所选图斑缺少位置'}}</b></span>
    <span v-else-if="showReference&&references.length" class="key reference">虚线为来源参考范围 · {{references.length}}/{{sources?.length}}</span>
    <span v-if="drawError||message" class="error" role="status" :title="issues.join('\n')">{{ drawError||message }}</span>
  </div>
</template>
<style scoped>
.preview,.map{height:100%;min-height:210px;position:relative;border-radius:10px;background:#082738;isolation:isolate;overflow:hidden}
.map{position:absolute;inset:0;z-index:0}
.preview span{position:absolute;z-index:1;pointer-events:none;padding:6px 10px;background:#082738e8;border-radius:6px;color:var(--ui-body);font-size:12px}
.placeholder{inset:0;display:grid;place-items:center}
.tools{position:absolute;z-index:1;top:10px;right:10px;display:flex;gap:6px}
.preview button{background:#082738ee;color:var(--ui-text);border-radius:6px;padding:7px 10px;font-size:12px;border:1px solid #6298ae;cursor:pointer}
.preview button:disabled{opacity:.55;cursor:not-allowed}
.preview .key{bottom:10px;left:10px;color:#44f5f0}
.preview .reference,.key b,.preview .error{color:#ffca76}
.error{bottom:48px;left:10px;right:auto;max-width:calc(100% - 20px)}
.preview .error[title]:not([title=""]){pointer-events:auto;cursor:help}
</style>
