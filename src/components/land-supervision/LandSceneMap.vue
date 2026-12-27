<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { LandGeometry, LandTask, SupervisionRegion, LandTopicObject } from '@/types/land-supervision'
import type { MapServiceItem } from '@/api/map-service'
import { createTopicImageLayer, MAP_SERVICE_IMAGERY_PANE, MAP_SERVICE_VECTOR_PANE } from '@/utils/map-service-layer'
import { createDrawingFeature } from '@/utils/map-drawing'
import OverviewMapScale from '@/components/OverviewMapScale.vue'
import TopicMapLegend, { type LegendGroup } from '@/components/TopicMapLegend.vue'
const props = defineProps<{ regions: SupervisionRegion[]; objects?:LandTopicObject[]; tasks: Array<Pick<LandTask, 'id' | 'name' | 'geometry' | 'stage'>>; selectedId?: string; selectedObjectId?: string; focus?: LandGeometry; imagery?: MapServiceItem; backgroundControls?:boolean; draft?: LandGeometry; drawMode?:boolean; editable?:boolean; fitImagery?:boolean; allTasks?:boolean; view?: {center:[number,number];zoom:number;source:symbol} }>()
const emit = defineEmits<{ select: [id: string]; 'select-object':[id:string]; drawn: [kind: 'region'|'plot', geometry: GeoJSON.Polygon]; drawing: [active: boolean]; 'update:draft':[geometry:LandGeometry]; 'view-change':[view:{center:[number,number];zoom:number;source:symbol}] }>()
const canvas = ref<HTMLElement>(), drawing = ref<'region'|'plot'>(), message = ref(''), mapError = ref('')
const scaleMap = shallowRef<L.Map>()
const colors = {
  scope: '#56d8ed', confirmed: '#ff897d', task: '#ffc75b', closed: '#33d9ab',
  transferred: '#a691f7', selected: '#fff064', draft: '#ff836f',
}
function taskColor(stage: LandTask['stage']) {
  return stage === 'CLOSED' ? colors.closed : stage === 'TRANSFERRED' ? colors.transferred : colors.task
}
const objectTypes = computed(() => new Set(props.objects?.map(item => item.objectType)))
const taskColors = computed(() => new Set(props.tasks.filter(task => task.geometry).map(task => taskColor(task.stage))))
const legendGroups = computed(() => {
  const groups: LegendGroup[] = []
  function add(label: string, color: string, fillOpacity: number, dashed = false) {
    groups.push({ key: label, name: label, symbols: [{
      label, color, fillOpacity, dashed, geometry: 'esriGeometryPolygon', mode: 'filled',
    }] })
  }
  const types = objectTypes.value
  if (types.has('SCOPE') || props.regions.length) add('监管范围', colors.scope, .15, !types.has('SCOPE'))
  if (types.has('SUSPECT')) add('疑似图斑', colors.task, .15)
  if (types.has('CONFIRMED')) add('确认图斑', colors.confirmed, .15)
  if (types.has('PLOT')) add('监测地块', colors.task, .15)
  const tasks = taskColors.value
  if (tasks.has(colors.task)) add(tasks.size > 1 ? '其他任务' : props.allTasks ? '全部任务' : '当前页任务', colors.task, .22)
  if (tasks.has(colors.closed)) add('已完成任务', colors.closed, .22)
  if (tasks.has(colors.transferred)) add('已转整改', colors.transferred, .22)
  if (props.selectedId || props.selectedObjectId) add('选中地块', colors.selected, .35)
  if (props.draft) add('当前图斑', colors.draft, .24)
  return groups
})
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
function start(kind: 'region'|'plot') { stop(true); drawing.value = kind; map?.doubleClickZoom.disable(); emit('drawing',true) }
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
function overviewPadding(): L.FitBoundsOptions {
  const frame = canvas.value?.closest?.('.land-overview-frame')
  if (!frame) return { padding: [35, 35] }
  const left = frame.querySelector<HTMLElement>('.land-left-panel:not([inert])')
  const right = frame.querySelector<HTMLElement>('.land-right-panel:not([inert])')
  const toolbar = frame.querySelector<HTMLElement>('.overview-actions')
  const start = left ? left.offsetLeft + left.offsetWidth : 0
  const end = right ? frame.clientWidth - right.offsetLeft : 0
  const scale = Math.min(1, frame.clientWidth * 0.6 / Math.max(1, start + end))
  const top = toolbar ? toolbar.offsetTop + toolbar.offsetHeight + 10 : 35
  return { paddingTopLeft: [35 + start * scale, top], paddingBottomRight: [35 + end * scale, 35] }
}

function locate(geometry?: LandGeometry) { if(!map||!geometry)return; const bounds=L.geoJSON(geometry).getBounds(); if(bounds.isValid())map.fitBounds(bounds,{...overviewPadding(),maxZoom:18}) }
function objectStyle(item:LandTopicObject):L.PathOptions{
  const selected=props.selectedObjectId===item.id
  return {color:selected?colors.selected:item.objectType==='SCOPE'?colors.scope:item.objectType==='CONFIRMED'?colors.confirmed:colors.task,weight:selected?4:2,fillOpacity:selected?.35:.15}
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
  props.regions.forEach(region=>L.geoJSON(region.geometry,{style:{color:colors.scope,weight:2,fillOpacity:.045,dashArray:'7 5'}}).bindTooltip(region.name).addTo(geometryLayer))
  props.tasks.forEach(task=>{
    if(!task.geometry)return
    const selected=props.selectedId===task.id, color=taskColor(task.stage)
    L.geoJSON(task.geometry,{style:{color:selected?colors.selected:color,weight:selected?4:2,fillColor:color,fillOpacity:selected?.48:.22}}).bindTooltip(task.name).on('click',()=>{if(!drawing.value)emit('select',task.id)}).addTo(geometryLayer)
  })
  if(props.draft){
    L.geoJSON(props.draft,{style:{color:colors.draft,weight:3,fillOpacity:.24}}).addTo(geometryLayer)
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
  try{const handle=await createTopicImageLayer(props.imagery);if(request!==imageVersion||!map)return;imageryLayer=handle.layer;imageryLayer.addTo(map);if(props.fitImagery&&!props.focus&&!props.regions.length&&handle.bounds?.isValid())map.fitBounds(handle.bounds,{padding:[20,20],maxZoom:18,animate:false})}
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
function fitObjects() {
  if (!map) return
  const bounds = L.latLngBounds([])
  for (const { layer } of objectLayers.values()) bounds.extend(layer.getBounds())
  if (bounds.isValid()) map.fitBounds(bounds, { ...overviewPadding(), maxZoom: 18 })
}
defineExpose({start,finish,stop,locate,fitObjects,map:scaleMap})
</script>
<template>
  <div class="land-scene-map">
    <div ref="canvas" class="land-scene-canvas" :data-map-drawing="!!drawing" />
    <OverviewMapScale :map="scaleMap" />
    <OperationToast v-model="message" type="error" />
    <p v-if="mapError" class="land-map-error" role="alert">{{ mapError }}</p>
    <div v-if="legendGroups.length" class="land-map-legend">
      <TopicMapLegend embedded :groups="legendGroups" />
    </div>
  </div>
</template>
<style scoped>
.land-scene-map :deep(.land-edit-vertex){background:#ffdc55;border:2px solid #fff;border-radius:50%;box-shadow:0 1px 5px #001b2f;cursor:move}
.land-scene-map{position:relative;height:100%;min-height:300px;background:#0c3445}
.land-scene-canvas{position:absolute;inset:0}
.land-map-error{position:absolute;z-index:500;border:1px solid #80c6df40;background:#072941ee;color:#deeffb;border-radius:8px;padding:9px 12px;font-size:12px}
.land-map-error{bottom:48px;left:12px;max-width:80%}
.land-map-legend {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 490;
  width: min(300px, calc(100% - 120px));
  max-height: min(36vh, 156px);
}
.land-map-error:has(+ .land-map-legend) { bottom: 180px; }
</style>
