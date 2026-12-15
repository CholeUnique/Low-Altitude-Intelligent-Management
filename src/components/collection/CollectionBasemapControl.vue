<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { ElPopover } from 'element-plus'
import L from 'leaflet'
import { styleMapOverlay } from '@/utils/map-overlay-style'
import { useUserStore } from '@/stores/user'
import { listEnabledMapServices, type MapServiceItem } from '@/api/map-service'
import { createMapServiceLayer, inspectMapService, MAP_SERVICE_IMAGERY_PANE } from '@/utils/map-service-layer'

const props = withDefaults(defineProps<{ map:L.Map; imageryEnabled?:boolean }>(),{imageryEnabled:true})
const emit=defineEmits<{'imagery-change':[ids:string[]]}>()
const user=useUserStore()
const open=ref<'base'|'imagery'>(),loading=ref(false),error=ref(''),selected=ref('image')
const control=ref<HTMLElement>(),menu=ref<HTMLElement>(),menuHost=shallowRef<HTMLElement|string>('body')
const popperOptions={strategy:'fixed' as const}
const services=shallowRef<MapServiceItem[]>([]),selectedIds=ref<string[]>([]),pendingIds=ref<string[]>([]),opacity=ref<Record<string,number>>({})
const overlays=new Map<string,L.Layer>(),versions=new Map<string,number>()
let base:L.LayerGroup|undefined,catalogVersion=0,disposed=false,loaded=false
const token=import.meta.env.VITE_TIANDITU_TOKEN
function basic(mode:string){
  const group=L.layerGroup()
  if(token)for(const layer of mode==='vector'?['vec','cva']:['img','cia'])L.tileLayer(`https://t{s}.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${token}`,{subdomains:['0','1','2','3'],maxNativeZoom:18,maxZoom:22}).addTo(group)
  return group
}
function chooseBase(value:string){const next=basic(value).addTo(props.map);base?.remove();base=next;selected.value=value;open.value=undefined;if(!token)error.value='未配置天地图密钥，可增加系统影像。'}
function refreshOrder(){selectedIds.value.forEach((id,index)=>{const layer=overlays.get(id);if(layer)styleMapOverlay(layer,opacity.value[id]??1,index+1)});emit('imagery-change',[...selectedIds.value])}
function remove(id:string){versions.set(id,(versions.get(id)||0)+1);overlays.get(id)?.remove();overlays.delete(id);selectedIds.value=selectedIds.value.filter(value=>value!==id);pendingIds.value=pendingIds.value.filter(value=>value!==id);refreshOrder()}
function toTop(id:string){selectedIds.value=[...selectedIds.value.filter(value=>value!==id),id];refreshOrder()}
async function toggleImagery(id:string){
  if(selectedIds.value.includes(id)){remove(id);return}
  const service=services.value.find(item=>String(item.id)===id);if(!service)return
  const version=(versions.get(id)||0)+1;versions.set(id,version)
  selectedIds.value=[...selectedIds.value,id];pendingIds.value=[...pendingIds.value,id];error.value=''
  try{
    const handle=await createMapServiceLayer(service,undefined,{fallbackRequestBounds:props.map.getBounds()})
    if(disposed||versions.get(id)!==version||!selectedIds.value.includes(id)){handle.layer.remove();return}
    handle.layer.addTo(props.map);overlays.set(id,handle.layer);refreshOrder()
  }catch(reason){if(!disposed&&versions.get(id)===version){remove(id);error.value=reason instanceof Error?reason.message:'影像加载失败'}}
  finally{if(versions.get(id)===version)pendingIds.value=pendingIds.value.filter(value=>value!==id)}
}
async function load(){
  if(loaded||loading.value)return
  const current=++catalogVersion,dept=user.activeDeptId
  if(!dept){error.value='请先选择当前部门';return}
  loading.value=true;error.value=''
  try{
    const rows=await listEnabledMapServices(dept),results=await Promise.allSettled(rows.map(service=>inspectMapService(service)))
    if(disposed||current!==catalogVersion)return
    services.value=rows.filter((service,index)=>{const result=results[index];return result?.status==='fulfilled'?result.value.isImagery:service.dataType!=='VECTOR'&&(/IMAGERY|RASTER/i.test(service.dataType||'')||/IMAGE_SERVER|IMAGESERVER|WMTS|WMS|XYZ|TMS/i.test(service.type))})
    loaded=true
  }catch(reason){if(!disposed&&current===catalogVersion)error.value=reason instanceof Error?reason.message:'系统影像列表读取失败'}
  finally{if(!disposed&&current===catalogVersion)loading.value=false}
}
function toggle(value:'base'|'imagery'){open.value=open.value===value?undefined:value;if(open.value==='imagery')void load()}
function closeOutside(event:PointerEvent){const target=event.target as Node|null;if(target&&!control.value?.contains(target)&&!menu.value?.contains(target))open.value=undefined}
function fullscreenChanged(){open.value=undefined;menuHost.value=(document.fullscreenElement as HTMLElement|null)||'body'}
onMounted(()=>{fullscreenChanged();document.addEventListener('fullscreenchange',fullscreenChanged);document.addEventListener('pointerdown',closeOutside)})
if(!props.map.getPane(MAP_SERVICE_IMAGERY_PANE))props.map.createPane(MAP_SERVICE_IMAGERY_PANE)
props.map.getPane(MAP_SERVICE_IMAGERY_PANE)!.style.zIndex='250'
watch(()=>user.activeDeptId,()=>{++catalogVersion;loaded=false;loading.value=false;services.value=[];selectedIds.value.forEach(remove);chooseBase('image')},{immediate:true})
onBeforeUnmount(()=>{disposed=true;++catalogVersion;document.removeEventListener('fullscreenchange',fullscreenChanged);document.removeEventListener('pointerdown',closeOutside);selectedIds.value.forEach(remove);base?.remove()})
</script>
<template>
 <div ref="control" class="collection-basemap" @keydown.esc.stop="open=undefined">
  <ElPopover :visible="open==='base'" :width="120" :persistent="false" :teleported="true" :append-to="menuHost" placement="bottom-end" :show-arrow="false" :popper-options="popperOptions" :z-index="1500" popper-class="collection-basemap-popper">
  <template #reference><button type="button" aria-label="切换底图" :aria-expanded="open==='base'" @click="toggle('base')">▧ 切换底图</button></template>
  <section v-if="open==='base'" ref="menu" class="basemap-menu" aria-label="底图选择" @keydown.esc.stop="open=undefined">
   <button type="button" :aria-pressed="selected==='vector'" @click="chooseBase('vector')">电子底图</button><button type="button" :aria-pressed="selected==='image'" @click="chooseBase('image')">卫星底图</button>
  </section>
  </ElPopover>
  <ElPopover v-if="imageryEnabled" :visible="open==='imagery'" :width="300" :persistent="false" :teleported="true" :append-to="menuHost" placement="bottom-end" :show-arrow="false" :popper-options="popperOptions" :z-index="1500" popper-class="collection-basemap-popper">
  <template #reference><button type="button" aria-label="增加影像" :aria-expanded="open==='imagery'" @click="toggle('imagery')">＋ 增加影像<span v-if="selectedIds.length"> {{ selectedIds.length }}</span></button></template>
  <section v-if="open==='imagery'" ref="menu" class="basemap-menu imagery-menu" aria-label="影像叠加" @keydown.esc.stop="open=undefined">
   <header><b>影像叠加 · {{ selectedIds.length }} 层</b><button type="button" aria-label="关闭影像选择" @click="open=undefined">×</button></header>
   <p v-if="loading" role="status">正在读取可用影像…</p>
   <article v-for="service in services" :key="service.id">
    <label><input type="checkbox" :checked="selectedIds.includes(String(service.id))" @change="toggleImagery(String(service.id))"/><span>{{ service.name }}</span></label>
    <div v-if="selectedIds.includes(String(service.id))" class="imagery-options"><span v-if="pendingIds.includes(String(service.id))" role="status">加载中…</span><input type="range" min="0.1" max="1" step="0.1" :aria-label="`${service.name}透明度`" :value="opacity[String(service.id)]??1" @input="opacity[String(service.id)]=Number(($event.target as HTMLInputElement).value);refreshOrder()"/><button type="button" @click="toTop(String(service.id))">置顶</button><button type="button" :aria-label="`移除${service.name}`" @click="remove(String(service.id))">×</button></div>
   </article>
   <p v-if="loaded&&!services.length">当前部门暂无可用影像</p>
  </section>
  </ElPopover>
  <p v-if="error" class="basemap-error" role="alert">{{ error }}</p>
 </div>
</template>
<style scoped>
.collection-basemap{position:relative;display:inline-flex;align-items:center;gap:6px;font-size:12px}.collection-basemap button,.basemap-menu button{padding:8px 10px;border:1px solid #517b91;border-radius:6px;background:var(--ui-input,#12394e);color:var(--ui-text,#e0f4ff);font:inherit;cursor:pointer}.collection-basemap button{background:#12394ef5;color:#e0f4ff}.basemap-menu{display:grid;gap:5px;max-height:min(420px,65vh);overflow:auto;font-size:12px;color:var(--ui-text,#e0f4ff)}.basemap-menu button{text-align:left;overflow-wrap:anywhere}.basemap-menu button[aria-pressed=true]{border-color:#35d6e7;background:#15637c;color:#b7f8ff}.basemap-menu header{display:flex;justify-content:space-between;align-items:center}.basemap-menu b{font-weight:500}.basemap-menu article{padding:7px 0;border-bottom:1px solid #517b9133}.basemap-menu label{display:flex;align-items:center;gap:8px;color:var(--ui-text);cursor:pointer}.basemap-menu input[type=checkbox]{flex:none;accent-color:#38cbdc}.imagery-options{display:flex;align-items:center;gap:6px;padding:7px 0 0 22px}.imagery-options input{min-width:50px;flex:1;width:80px;accent-color:#38cbdc}.imagery-options button{padding:3px 6px}.basemap-menu p,.basemap-error{margin:3px;color:#ffdb94;line-height:1.6}.basemap-error{position:absolute;top:100%;left:0;width:250px;padding:8px;border-radius:6px;background:#15354af5}
</style>

<style>
.el-popper.collection-basemap-popper{box-sizing:border-box;min-width:0;max-width:calc(100vw - 24px);padding:6px;border:1px solid #527c91;border-radius:9px;background:var(--ui-modal-background,#103346);box-shadow:0 8px 22px #00152280;color:var(--ui-text,#e0f4ff)}
</style>
