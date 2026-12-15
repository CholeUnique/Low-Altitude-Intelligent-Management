<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { LandGeometry, LandTask, SupervisionRegion, LandTopicObject } from '@/types/land-supervision'
import type { MapServiceItem } from '@/api/map-service'
import { createMapServiceLayer, MAP_SERVICE_IMAGERY_PANE, MAP_SERVICE_VECTOR_PANE } from '@/utils/map-service-layer'
import { createDrawingFeature } from '@/utils/map-drawing'
import OverviewMapScale from '@/components/OverviewMapScale.vue'
const props = defineProps<{ regions: SupervisionRegion[]; objects?:LandTopicObject[]; tasks: Array<Pick<LandTask, 'id' | 'name' | 'geometry' | 'stage'>>; selectedId?: string; selectedObjectId?: string; focus?: LandGeometry; imagery?: MapServiceItem; backgroundControls?:boolean; draft?: LandGeometry; drawMode?:boolean; editable?:boolean; fitImagery?:boolean; allTasks?:boolean; view?: {center:[number,number];zoom:number;source:symbol} }>()
const emit = defineEmits<{ select: [id: string]; 'select-object':[id:string]; drawn: [kind: 'region'|'plot', geometry: GeoJSON.Polygon]; drawing: [active: boolean]; 'update:draft':[geometry:LandGeometry]; 'view-change':[view:{center:[number,number];zoom:number;source:symbol}] }>()
const canvas = ref<HTMLElement>(), drawing = ref<'region'|'plot'>(), message = ref(''), mapError = ref('')
const scaleMap = shallowRef<L.Map>()
let map: L.Map | undefined, observer: ResizeObserver | undefined, geometryLayer: L.LayerGroup, objectLayer:L.LayerGroup|undefined, objectRenderer:L.Renderer|undefined, sketch: L.LayerGroup, imageryLayer: L.Layer | undefined, imageVersion = 0
let vertices: L.LatLng[] = []
const objectLayers=new Map<string,{item:LandTopicObject;layer:L.GeoJSON;selected:boolean}>()
let renderedSelectedObjectId:string|undefined
const source=Symbol('land-map')
let syncing=false
function applyView(view=props.view){
  if(!map||!view||view.source===source)return
  const center=map.getCenter()
  if(map.getZoom()===view.zoom&&Math.abs(center.lat-view.center[0])<1e-9&&Math.abs(center.lng-view.center[1])<1e-9)return
  syncing=true;map.setView(view.center,view.zoom,{animate:false});syncing=false
}
function stop(silent=false) { drawing.value = undefined; vertices = []; sketch?.clearLayers(); map?.doubleClickZoom.enable(); if(!silent)emit('drawing',false); message.value = '' }
function start(kind: 'region'|'plot') { stop(true); drawing.value = kind; map?.doubleClickZoom.disable(); emit('drawing',true); message.value = '点击添加顶点，右键完成；Esc 取消。一次圈定一个面。' }
function sketchAt(cursor?: L.LatLng) {
  sketch.clearLayers(); const path = cursor ? [...vertices,cursor] : vertices
  if (path.length>1) L.polygon(path,{color:'#fff064',fillOpacity:.12,interactive:false}).addTo(sketch)
  vertices.forEach(p => L.circleMarker(p,{radius:4,color:'#fff064',interactive:false}).addTo(sketch))
}
function finish() {
  if(!drawing.value)return
  try { const feature = createDrawingFeature('polygon',vertices.map(p=>[p.lng,p.lat]),1); const kind=drawing.value; stop(); emit('drawn',kind,feature.geometry as GeoJSON.Polygon) }
  catch(error) { message.value=error instanceof Error?error.message:'请重画有效面。' }
}
function key(event: KeyboardEvent) { if(event.key==='Escape')stop() }
function locate(geometry?: LandGeometry) { if(!map||!geometry)return; const bounds=L.geoJSON(geometry).getBounds(); if(bounds.isValid())map.fitBounds(bounds,{padding:[35,35],maxZoom:18}) }
function objectStyle(item:LandTopicObject):L.PathOptions{
  const selected=props.selectedObjectId===item.id
  return {color:selected?'#fff064':item.objectType==='SCOPE'?'#56d8ed':item.objectType==='CONFIRMED'?'#ff897d':'#ffc75b',weight:selected?4:2,fillOpacity:selected?.35:.15}
}
function addObject(item:LandTopicObject){
  if(!objectLayer)return
  const layer=L.geoJSON(item.geometry,{style:()=>({...objectStyle(item),renderer:objectRenderer})}).bindTooltip(item.name).on('click',()=>{if(!drawing.value)emit('select-object',item.id)})
  const selected=props.selectedObjectId===item.id
  layer.addTo(objectLayer);objectLayers.set(item.id,{item,layer,selected})
}
function syncObjects(){
  const group=objectLayer;if(!group)return
  const incoming=new Map((props.objects||[]).map(item=>[item.id,item]))
  for(const [id,record] of objectLayers)if(!incoming.has(id)){group.removeLayer(record.layer);objectLayers.delete(id)}
  for(const item of incoming.values()){
    const current=objectLayers.get(item.id)
    if(current&&current.item.geometry===item.geometry&&current.item.name===item.name&&current.item.objectType===item.objectType){
      const selected=props.selectedObjectId===item.id
      if(current.selected!==selected){current.layer.setStyle(objectStyle(item));current.selected=selected}
      current.item=item;continue
    }
    if(current)group.removeLayer(current.layer)
    addObject(item)
  }
  renderedSelectedObjectId=props.selectedObjectId
}
function syncSelectedObject(){
  if(renderedSelectedObjectId===props.selectedObjectId)return
  for(const id of [renderedSelectedObjectId,props.selectedObjectId]){
    const record=id?objectLayers.get(id):undefined
    if(record){record.layer.setStyle(objectStyle(record.item));record.selected=id===props.selectedObjectId}
  }
  renderedSelectedObjectId=props.selectedObjectId
}
function render() {
  if(!map)return; geometryLayer.clearLayers()
  props.regions.forEach(region=>L.geoJSON(region.geometry,{style:{color:'#56d8ed',weight:2,fillOpacity:.045,dashArray:'7 5'}}).bindTooltip(region.name).addTo(geometryLayer))
  props.tasks.forEach(task=>{
    if(!task.geometry)return
    const selected=props.selectedId===task.id, color=task.stage==='CLOSED'?'#33d9ab':task.stage==='TRANSFERRED'?'#a691f7':'#ffc75b'
    L.geoJSON(task.geometry,{style:{color:selected?'#fff064':color,weight:selected?4:2,fillColor:color,fillOpacity:selected?.48:.22}}).bindTooltip(task.name).on('click',()=>{if(!drawing.value)emit('select',task.id)}).addTo(geometryLayer)
  })
  if(props.draft){
    L.geoJSON(props.draft,{style:{color:'#ff836f',weight:3,fillOpacity:.24}}).addTo(geometryLayer)
    if(props.editable&&!drawing.value){
      const polygons=props.draft.type==='Polygon'?[props.draft.coordinates]:props.draft.coordinates
      polygons.forEach((polygon,pi)=>polygon.forEach((ring,ri)=>ring.slice(0,-1).forEach((point,vi)=>{
        const marker=L.marker([point[1]!,point[0]!],{draggable:true,icon:L.divIcon({className:'land-edit-vertex',iconSize:[12,12]})}).addTo(geometryLayer)
        marker.on('dragend',()=>{const next=JSON.parse(JSON.stringify(props.draft)) as LandGeometry,polys=next.type==='Polygon'?[next.coordinates]:next.coordinates,points=polys[pi]![ri]!,position=marker.getLatLng();points[vi]=[position.lng,position.lat];if(vi===0)points[points.length-1]=[position.lng,position.lat];emit('update:draft',next)})
      })))
    }
  }
}
async function loadImagery(){
  const request=++imageVersion; imageryLayer?.remove(); imageryLayer=undefined; mapError.value=''
  if(!map||props.backgroundControls||!props.imagery)return
  try{const handle=await createMapServiceLayer(props.imagery);if(request!==imageVersion||!map)return;imageryLayer=handle.layer;imageryLayer.addTo(map);if(props.fitImagery&&!props.focus&&!props.regions.length&&handle.bounds?.isValid())map.fitBounds(handle.bounds,{padding:[20,20],maxZoom:18,animate:false})}
  catch(error){if(request===imageVersion)mapError.value=error instanceof Error?error.message:'影像加载失败。'}
}
onMounted(()=>{
  if(!canvas.value)return
  map=L.map(canvas.value,{center:[32.49,119.92],zoom:13,zoomControl:false,attributionControl:false,maxZoom:22})
  scaleMap.value=map
  map.createPane(MAP_SERVICE_IMAGERY_PANE).style.zIndex='250'; map.createPane(MAP_SERVICE_VECTOR_PANE).style.zIndex='350';map.createPane('land-object-pane').style.zIndex='399'
  const token=import.meta.env.VITE_TIANDITU_TOKEN
  if(token&&!props.backgroundControls)for(const type of ['img','cia'])L.tileLayer(`https://t{s}.tianditu.gov.cn/${type}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${type}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${token}`,{subdomains:['0','1','2','3'],maxNativeZoom:18,maxZoom:22}).addTo(map)
  else if(!token)mapError.value='未配置底图，请选择已授权的背景影像。'
  objectRenderer=L.canvas({pane:'land-object-pane',padding:.25});objectLayer=L.layerGroup().addTo(map);geometryLayer=L.layerGroup().addTo(map);sketch=L.layerGroup().addTo(map)
  map.on('click',event=>{if(drawing.value){vertices.push(event.latlng);sketchAt()}})
  map.on('mousemove',event=>{if(drawing.value)sketchAt(event.latlng)})
  map.on('contextmenu',event=>{if(drawing.value){event.originalEvent.preventDefault();finish()}})
  map.on('moveend',()=>{if(map&&!syncing){const center=map.getCenter();emit('view-change',{center:[center.lat,center.lng],zoom:map.getZoom(),source})}})
  observer=new ResizeObserver(()=>map?.invalidateSize());observer.observe(canvas.value);window.addEventListener('keydown',key)
  render();syncObjects();if(props.focus)locate(props.focus);else if(props.regions.length){const bounds=L.featureGroup(props.regions.map(r=>L.geoJSON(r.geometry))).getBounds();map.fitBounds(bounds,{padding:[25,25]})}
  void loadImagery()
  applyView()
})
onBeforeUnmount(()=>{imageVersion++;window.removeEventListener('keydown',key);observer?.disconnect();scaleMap.value=undefined;map?.remove();map=undefined})
watch(()=>[props.regions,props.tasks,props.selectedId,props.draft],render,{deep:true})
watch(()=>props.objects,syncObjects)
watch(()=>props.selectedObjectId,syncSelectedObject)
watch(()=>props.focus,locate);watch(()=>props.imagery,loadImagery)
watch(()=>props.view,applyView)
watch(()=>props.drawMode,value=>{if(value)start('plot');else stop(true)})
watch(()=>props.editable,render)
defineExpose({start,stop,locate,map:scaleMap})
</script>
<template><div class="land-scene-map"><div ref="canvas" class="land-scene-canvas" /><OverviewMapScale :map="scaleMap" /><div v-if="message" class="land-map-hint" role="status">{{ message }}<button @click="finish">完成绘制</button><button @click="stop()">取消</button></div><p v-if="mapError" class="land-map-error" role="alert">{{ mapError }}</p><div class="land-map-key"><span v-if="regions.length||objects?.some(item=>item.objectType==='SCOPE')" class="key-region">┄ 监管范围</span><span v-if="tasks.length" class="key-task">■ {{ allTasks?'全部任务':'当前页任务' }}</span><span v-if="draft||selectedId||selectedObjectId" class="key-selected">■ 选中地块</span></div></div></template>
<style scoped>
.land-scene-map :deep(.land-edit-vertex){background:#ffdc55;border:2px solid #fff;border-radius:50%;box-shadow:0 1px 5px #001b2f;cursor:move}
.land-scene-map{position:relative;height:100%;min-height:300px;background:#0c3445}.land-scene-canvas{position:absolute;inset:0}.land-map-hint,.land-map-error,.land-map-key{position:absolute;z-index:500;border:1px solid #80c6df40;background:#072941ee;color:#deeffb;border-radius:8px;padding:9px 12px;font-size:12px}.land-map-hint{top:70px;left:12px;right:12px}.land-map-error{bottom:48px;left:12px;max-width:80%}.land-map-key{bottom:12px;left:12px;right:auto;display:flex;gap:15px}.land-map-key .key-region{color:#56d8ed}.land-map-key .key-task{color:#ffc75b}.land-map-key .key-selected{color:#fff064}.land-map-hint button{margin-left:8px;background:#225673;color:white;border:1px solid #78c9de60;border-radius:4px;font:inherit;padding:3px 7px}
</style>
<style scoped>
.land-map-key:empty{display:none}
</style>
