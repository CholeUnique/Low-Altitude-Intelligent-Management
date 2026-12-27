<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { ElPopover } from 'element-plus'
import L from 'leaflet'
import { styleMapOverlay } from '@/utils/map-overlay-style'
import { useUserStore } from '@/stores/user'
import { listEnabledMapServices } from '@/api/map-service'
import { createTopicImageLayer, inspectMapService, MAP_SERVICE_IMAGERY_PANE } from '@/utils/map-service-layer'
import { topicImages, topicImageLabel, topicImageSearchText, type TopicImage } from '@/utils/topic-imagery'
import { applyMapPeriodNames, loadMapPeriodNames } from '@/utils/map-service-periods'

const props = withDefaults(defineProps<{ map:L.Map; imageryEnabled?:boolean }>(),{imageryEnabled:true})
const emit=defineEmits<{'imagery-change':[ids:string[]]}>()
const user=useUserStore()
const open=ref<'base'|'imagery'>(),loading=ref(false),error=ref(''),selected=ref('image')
const control=ref<HTMLElement>(),menu=ref<HTMLElement>(),menuHost=shallowRef<HTMLElement|string>('body')
const popperOptions={strategy:'fixed' as const}
const services=shallowRef<TopicImage[]>([]),selectedIds=ref<string[]>([]),pendingIds=ref<string[]>([]),opacity=ref<Record<string,number>>({})
const expandedGroupIds=ref<string[]>([])
const imagerySearch = ref('')
const hasGroupMembers=(service:TopicImage)=>Boolean(service.periodServices?.length)
const imageryLabel=topicImageLabel,imagerySearchText=topicImageSearchText
function isGroupExpanded(id:string){return expandedGroupIds.value.includes(id)}
function toggleGroupExpanded(id:string){
  expandedGroupIds.value=isGroupExpanded(id)?expandedGroupIds.value.filter(value=>value!==id):[...expandedGroupIds.value,id]
}
const visibleServices = computed(() => {
  const keyword = imagerySearch.value.trim().toLowerCase()
  return keyword ? services.value.filter(item => imagerySearchText(item).includes(keyword)) : services.value
})
watch(open, value => { if (value !== 'imagery') imagerySearch.value = '' })
const overlays=new Map<string,L.Layer>(),versions=new Map<string,number>()
let base:L.LayerGroup|undefined,catalogVersion=0,disposed=false,loaded=false
const token=import.meta.env.VITE_TIANDITU_TOKEN
function basic(mode:string){
  const group=L.layerGroup()
  if(token)for(const layer of mode==='vector'?['vec','cva']:['img','cia'])L.tileLayer(`https://t{s}.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${token}`,{subdomains:['0','1','2','3'],maxNativeZoom:18,maxZoom:22}).addTo(group)
  return group
}
function chooseBase(value:string){const next=basic(value).addTo(props.map);base?.remove();base=next;selected.value=value;open.value=undefined;if(!token)error.value='未配置天地图密钥，可叠加系统影像。'}
function refreshOrder(){selectedIds.value.forEach((id,index)=>{const layer=overlays.get(id);if(layer)styleMapOverlay(layer,opacity.value[id]??1,index+1)});emit('imagery-change',[...selectedIds.value])}
function remove(id:string){versions.set(id,(versions.get(id)||0)+1);overlays.get(id)?.remove();overlays.delete(id);selectedIds.value=selectedIds.value.filter(value=>value!==id);pendingIds.value=pendingIds.value.filter(value=>value!==id);refreshOrder()}
function toTop(id:string){selectedIds.value=[...selectedIds.value.filter(value=>value!==id),id];refreshOrder()}
async function toggleImagery(id:string){
  if(selectedIds.value.includes(id)){remove(id);return}
  const service=services.value.find(item=>String(item.id)===id);if(!service)return
  const version=(versions.get(id)||0)+1;versions.set(id,version)
  selectedIds.value=[...selectedIds.value,id];pendingIds.value=[...pendingIds.value,id];error.value=''
  try{
    const handle=await createTopicImageLayer(service,{fallbackRequestBounds:props.map.getBounds()})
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
    const [rows,periodNames]=await Promise.all([listEnabledMapServices(dept),loadMapPeriodNames()]),results=await Promise.allSettled(rows.map(service=>inspectMapService(service)))
    if(disposed||current!==catalogVersion)return
    const imagery=rows.filter((service,index)=>{const result=results[index];return result?.status==='fulfilled'?result.value.isImagery:service.dataType!=='VECTOR'&&(/IMAGERY|RASTER/i.test(service.dataType||'')||/IMAGE_SERVER|IMAGESERVER|WMTS|WMS|XYZ|TMS/i.test(service.type))})
    // 同一区划、同一所属期的影像合成一个选项；未配置分组字段的仍按单项提供。
    services.value=topicImages(applyMapPeriodNames(imagery,periodNames))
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
watch(()=>user.activeDeptId,()=>{++catalogVersion;loaded=false;loading.value=false;services.value=[];expandedGroupIds.value=[];selectedIds.value.forEach(remove);chooseBase('image')},{immediate:true})
onBeforeUnmount(()=>{disposed=true;++catalogVersion;document.removeEventListener('fullscreenchange',fullscreenChanged);document.removeEventListener('pointerdown',closeOutside);selectedIds.value.forEach(remove);base?.remove()})
</script>
<template>
 <div ref="control" class="collection-basemap" @keydown.esc.stop="open=undefined">
  <ElPopover :visible="open==='base'" :width="120" :persistent="false" :teleported="true" :append-to="menuHost" placement="bottom" :show-arrow="false" :popper-options="popperOptions" :z-index="1500" popper-class="collection-basemap-popper">
  <template #reference><button type="button" aria-label="切换底图" :aria-expanded="open==='base'" @click="toggle('base')">▧ 切换底图</button></template>
  <section v-if="open==='base'" ref="menu" class="basemap-menu" aria-label="底图选择" @keydown.esc.stop="open=undefined">
   <button type="button" :aria-pressed="selected==='vector'" @click="chooseBase('vector')">电子底图</button><button type="button" :aria-pressed="selected==='image'" @click="chooseBase('image')">卫星底图</button>
  </section>
  </ElPopover>
  <ElPopover v-if="imageryEnabled" :visible="open==='imagery'" :width="340" :persistent="false" :teleported="true" :append-to="menuHost" placement="bottom" :show-arrow="false" :popper-options="popperOptions" :z-index="1500" popper-class="collection-basemap-popper imagery-popper">
   <template #reference>
    <button type="button" class="imagery-toggle" aria-label="叠加影像" :aria-expanded="open==='imagery'" @click="toggle('imagery')">
     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/></svg>
     叠加影像<span v-if="selectedIds.length">{{ selectedIds.length }}</span>
    </button>
   </template>
   <section v-if="open==='imagery'" ref="menu" class="basemap-menu imagery-menu" aria-label="叠加影像" @keydown.esc.stop="open=undefined">
    <header><b>叠加影像</b><span>已选 {{ selectedIds.length }} 组</span><button type="button" aria-label="关闭影像选择" @click="open=undefined">×</button></header>
    <div class="imagery-search">
     <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
     <input :value="imagerySearch" @input="imagerySearch=($event.target as HTMLInputElement).value" type="search" aria-label="搜索影像名称" placeholder="搜索影像名称" />
    </div>
    <div class="imagery-list">
     <p v-if="loading" role="status">正在读取可用影像…</p>
     <article v-for="service in visibleServices" :key="service.id" :class="{picked:selectedIds.includes(String(service.id))}">
    <div class="imagery-row">
     <label><input type="checkbox" :checked="selectedIds.includes(String(service.id))" @change="toggleImagery(String(service.id))"/><span>{{ imageryLabel(service) }}</span></label>
     <button v-if="hasGroupMembers(service)" type="button" class="imagery-group-toggle" :aria-expanded="isGroupExpanded(String(service.id))" :aria-label="`${isGroupExpanded(String(service.id)) ? '收起' : '展开'}${imageryLabel(service)}的成员影像`" :title="`${isGroupExpanded(String(service.id)) ? '收起' : '展开'}${imageryLabel(service)}的成员影像`" @click="toggleGroupExpanded(String(service.id))">{{ isGroupExpanded(String(service.id)) ? '收起' : '展开' }}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg></button>
    </div>
    <ul v-if="hasGroupMembers(service) && isGroupExpanded(String(service.id))" class="imagery-group-members" :aria-label="`${imageryLabel(service)}包含的影像`">
     <li v-for="member in service.periodServices || []" :key="member.id"><span>{{ member.name || `影像 ${member.id}` }}</span></li>
    </ul>
    <div v-if="selectedIds.includes(String(service.id))" class="imagery-options"><span v-if="pendingIds.includes(String(service.id))" role="status">加载中…</span><input type="range" min="0.1" max="1" step="0.1" :aria-label="`${imageryLabel(service)}透明度`" :value="opacity[String(service.id)]??1" @input="opacity[String(service.id)]=Number(($event.target as HTMLInputElement).value);refreshOrder()"/><button type="button" @click="toTop(String(service.id))">置顶</button><button type="button" :aria-label="`移除${imageryLabel(service)}`" @click="remove(String(service.id))">×</button></div>
   </article>
     <p v-if="loaded && !visibleServices.length">{{ services.length ? '未找到匹配的影像' : '当前部门暂无可用影像' }}</p>
    </div>
  </section>
  </ElPopover>
  <p v-if="error" class="basemap-error" role="alert">{{ error }}</p>
 </div>
</template>
<style scoped>
.collection-basemap{position:relative;display:inline-flex;align-items:center;gap:6px;font-size:12px}.collection-basemap button,.basemap-menu button{padding:8px 10px;border:1px solid #517b91;border-radius:6px;background:var(--ui-input,#12394e);color:var(--ui-text,#e0f4ff);font:inherit;cursor:pointer}.collection-basemap button{background:#12394ef5;color:#e0f4ff}.basemap-menu{display:grid;gap:5px;max-height:min(420px,65vh);overflow:auto;font-size:12px;color:var(--ui-text,#e0f4ff)}.basemap-menu button{text-align:left;overflow-wrap:anywhere}.basemap-menu button[aria-pressed=true]{border-color:#35d6e7;background:#15637c;color:#b7f8ff}.basemap-menu header{display:flex;justify-content:space-between;align-items:center}.basemap-menu b{font-weight:500}.basemap-menu article{padding:7px 0;border-bottom:1px solid #517b9133}.basemap-menu label{display:flex;align-items:center;gap:8px;color:var(--ui-text);cursor:pointer}.basemap-menu input[type=checkbox]{flex:none;accent-color:#38cbdc}.imagery-options{display:flex;align-items:center;gap:6px;padding:7px 0 0 22px}.imagery-options input{min-width:50px;flex:1;width:80px;accent-color:#38cbdc}.imagery-options button{padding:3px 6px}.basemap-menu p,.basemap-error{margin:3px;color:#ffdb94;line-height:1.6}.basemap-error{position:absolute;top:100%;left:0;width:250px;padding:8px;border-radius:6px;background:#15354af5}
.imagery-toggle,.imagery-search { display:flex; align-items:center; gap:6px; }
.imagery-toggle svg,.imagery-search svg { width:15px; height:15px; fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
.collection-basemap .imagery-toggle[aria-expanded=true] { border-color:#47d4ed; color:#8cefff; background:#104e66; }
.imagery-menu { display:flex; flex-direction:column; gap:10px; overflow:hidden; max-height:min(460px,65vh); }
.imagery-menu header { gap:10px; padding:12px 12px 0 16px; }
.imagery-menu b { font-size:15px; font-weight:600; }
.imagery-menu header span,.imagery-toggle span { padding:2px 8px; border-radius:12px; background:#12607980; color:#83e7ff; font-size:12px; }
.imagery-menu header button { margin-left:auto; padding:0; width:26px; height:26px; text-align:center; font-size:18px; background:transparent; border-color:transparent; }
.imagery-menu button:hover { background:#25617a; }
.imagery-search { flex:none; margin:0 12px; padding:0 10px; background:#092536; color:#9abfce; border:1px solid #32596c; border-radius:7px; }
.imagery-search:focus-within { border-color:#4dd4ee; }
.imagery-search input { flex:1; min-width:0; height:32px; border:0; outline:none; background:transparent; color:#e4f5ff; font:inherit; }
.imagery-search input::placeholder { color:#94b7cb; }
.imagery-list { overflow:auto; overscroll-behavior:contain; padding:0 8px 8px; scrollbar-width:thin; scrollbar-color:#3d687d transparent; }
.imagery-list article { padding:0; margin-bottom:3px; border:1px solid transparent; border-radius:7px; }
.imagery-list article:hover { background:#1a455a; }
.imagery-list .picked { border-color:#287993; background:#11465c; }
.imagery-list label { padding:9px; font-size:13px; line-height:1.5; gap:10px; overflow-wrap:anywhere; color:#dceef7; }
.imagery-list input[type=checkbox] { width:15px; height:15px; margin:0; }
.imagery-list .imagery-options { padding:0 8px 8px 34px; }
.imagery-list p { text-align:center; padding:16px; color:#a8cada; }
.imagery-row { display:flex; align-items:center; gap:4px; }
.imagery-row > label { flex:1; min-width:0; }
.imagery-row .imagery-group-toggle { flex:none; display:inline-flex; align-items:center; gap:3px; min-height:26px; margin-right:3px; padding:3px 5px 3px 7px; color:#9cd8e9; background:transparent; border:1px solid transparent; border-radius:5px; font-size:12px; line-height:1; white-space:nowrap; cursor:pointer; }
.imagery-row .imagery-group-toggle:hover { color:#d9f8ff; background:#1d566e; border-color:#34788d; }
.imagery-row .imagery-group-toggle:focus-visible { outline:1px solid #52d5ed; outline-offset:1px; }
.imagery-row .imagery-group-toggle svg { width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:1.6; stroke-linecap:round; stroke-linejoin:round; transition:transform .18s ease; }
.imagery-row .imagery-group-toggle[aria-expanded=true] svg { transform:rotate(180deg); }
.imagery-group-members { display:grid; gap:4px; margin:0; padding:0 10px 8px 34px; list-style:none; color:#b3d8e6; font-size:12px; line-height:1.45; }
.imagery-group-members li { position:relative; padding-left:11px; overflow-wrap:anywhere; }
.imagery-group-members li::before { position:absolute; top:.62em; left:0; width:4px; height:4px; border-radius:50%; background:#54cde4; content:''; }
@media (prefers-reduced-motion:reduce) { .imagery-row .imagery-group-toggle svg { transition:none; } }
</style>

<style>
.el-popper.collection-basemap-popper{box-sizing:border-box;min-width:0;max-width:calc(100vw - 24px);padding:6px;border:1px solid #527c91;border-radius:9px;background:var(--ui-modal-background,#103346);box-shadow:0 8px 22px #00152280;color:var(--ui-text,#e0f4ff)}
.el-popper.collection-basemap-popper.imagery-popper{padding:0;border-radius:12px;background:#103246;border-color:#396579;box-shadow:0 12px 34px #00142388}
</style>
