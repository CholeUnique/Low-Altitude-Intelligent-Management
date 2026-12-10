<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import L from 'leaflet'
import { FullScreen, ArrowLeft, ArrowRight } from '@element-plus/icons-vue'
import { useMapFullscreen } from '@/composables/useMapFullscreen'
import 'leaflet/dist/leaflet.css'
import type { CollectionMapView } from '@/utils/collection-map-cache'
import type { CollectionMediaEntry } from '@/utils/collection-media-pager'
import CollectionBasemapControl from './CollectionBasemapControl.vue'
import OverviewMapScale from '@/components/OverviewMapScale.vue'
import { captureTime, clusterPhotoSites, collectionClusterCount, entryKey, photoPosition, photoSites, type PhotoSite } from '@/utils/collection-photo-map'
const props=defineProps<{total?:number;mediaType?:string;initialView?:CollectionMapView;entries:CollectionMediaEntry[];loading:boolean;complete:boolean;source:(entry:CollectionMediaEntry)=>string;original:(entry:CollectionMediaEntry)=>string}>()
const emit=defineEmits<{'view-change':[view:CollectionMapView];preview:[entry:CollectionMediaEntry];srt:[entry:CollectionMediaEntry]}>()
const CollectionVideoProjection=defineAsyncComponent(()=>import('./CollectionVideoProjection.vue'))
const projectionEntry=shallowRef<CollectionMediaEntry>(),projectionMap=shallowRef<L.Map>()
const detailsOpen=ref(true)
const root=ref<HTMLElement>()
const {fullscreen,toggle:toggleFullscreen}=useMapFullscreen(root)
const videoMode=computed(()=>props.mediaType==='video')
const videoEntries=computed(()=>props.entries.filter(isVideo))
const hasDetails=computed(()=>detailsOpen.value&&(videoMode.value||showMissing.value||!!selected.value))
const selectionPinned=ref(!!props.initialView?.site)
const canvas=ref<HTMLElement>(),selectedSite=ref(props.initialView?.site||''),selectedIndex=ref(props.initialView?.index||0),showMissing=ref(false),zoom=ref(11),imageError=ref(false)
const sites=computed(()=>photoSites(props.entries))
const unlocated=computed(()=>props.entries.filter(entry=>!photoPosition(entry)))
const site=computed(()=>sites.value.find(item=>item.key===selectedSite.value))
const selected=computed(()=>site.value?.entries[selectedIndex.value])
const historyStart=computed(()=>Math.max(0,selectedIndex.value-12))
const historyEntries=computed(()=>site.value?.entries.slice(historyStart.value,historyStart.value+30)||[])
const isVideo=(entry:CollectionMediaEntry)=>entry.media.mediaType==='10'||/video/i.test(entry.media.mediaType||'')||/\.(mp4|mov|m4v|avi|mkv|webm)$/i.test(entry.media.name)
let map:L.Map|undefined,layers:L.LayerGroup|undefined,observer:ResizeObserver|undefined,frame=0,fitted=false,historyDelta=0
function choose(item:PhotoSite,locate=false){detailsOpen.value=true;selectionPinned.value=true;selectedSite.value=item.key;selectedIndex.value=0;imageError.value=false;showMissing.value=false;if(locate&&map)map.setView([item.position[1],item.position[0]],Math.max(18,map.getZoom()));render();remember()}
function history(index:number){if(!site.value)return;selectionPinned.value=true;selectedIndex.value=Math.max(0,Math.min(site.value.entries.length-1,index));imageError.value=false;render();remember()}
function rollHistory(event:WheelEvent){historyDelta+=event.deltaY||event.deltaX;if(Math.abs(historyDelta)<60)return;history(selectedIndex.value+Math.sign(historyDelta));historyDelta=0}
interface VisibleNode {marker:L.Marker;sites:PhotoSite[];position:[number,number];global:boolean;image?:HTMLImageElement;badge:HTMLElement;cover:string;timer?:ReturnType<typeof setTimeout>}
const rendered=new Map<string,VisibleNode>()
let lastZoom:number|undefined
const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true
function remember(){if(!map)return;const center=map.getCenter();emit('view-change',{center:[center.lat,center.lng],zoom:map.getZoom(),site:selectedSite.value,index:selectedIndex.value})}
function render(){
 if(!map||!layers)return
 const previous=[...rendered.values()].filter(node=>!node.timer),incoming=new Set<string>()
 const changedZoom=lastZoom!==undefined&&lastZoom!==map.getZoom();lastZoom=map.getZoom();zoom.value=map.getZoom()
 const visible=sites.value.filter(item=>map!.getBounds().pad(.15).contains([item.position[1],item.position[0]]))
 // The outermost node is an inventory album, not a sample-derived spatial cluster.
 // Its count is authoritative even while individual locations are still being read.
 const global=!props.complete||map.getZoom()<=12
 const clusters=global?[{sites:sites.value,global:true}]:clusterPhotoSites(visible,p=>{const point=map!.project([p[1],p[0]],map!.getZoom());return [point.x,point.y]}).map(cluster=>({...cluster,global:false}))
 const siteKeys=new WeakMap<PhotoSite[],Set<string>>()
 const overlap=(a:PhotoSite[],b:PhotoSite[])=>{let keys=siteKeys.get(b);if(!keys){keys=new Set(b.map(item=>item.key));siteKeys.set(b,keys)}return a.some(item=>keys!.has(item.key))}
 const destinations:Array<{sites:PhotoSite[];position:[number,number]}>=[]
 for(const cluster of clusters){
  const key=cluster.global?'all-results':cluster.sites.map(s=>s.key).sort().join('|')
  const latest=cluster.global?props.entries[0]:cluster.sites.flatMap(s=>s.entries.slice(0,1)).sort((a,b)=>captureTime(b)-captureTime(a))[0]
  const single=!cluster.global&&cluster.sites.length===1,item=cluster.sites[0],displayed=single&&item?.key===selectedSite.value?selected.value||latest:latest,cover=displayed?props.source(displayed):''
  if(!displayed&&(!cluster.global||props.total===0||props.total===undefined))continue
  incoming.add(key)
  const center=map.getCenter()
  const position=(displayed&&photoPosition(displayed))||item?.position||[center.lng,center.lat] as [number,number]
  destinations.push({sites:cluster.sites,position})
  let node=rendered.get(key)
  if(!node){
   const button=document.createElement('div');button.className='map-photo-pin'
   const image=document.createElement('img');image.alt='';image.loading='lazy';image.referrerPolicy='no-referrer';image.onerror=()=>{image.style.visibility='hidden'};button.appendChild(image)
   const badge=document.createElement('b');button.appendChild(badge)
   const origin=changedZoom&&!reducedMotion()?previous.find(old=>overlap(old.sites,cluster.sites))?.position:undefined
   const start=origin||position
   const marker=L.marker([start[1],start[0]],{icon:L.divIcon({html:button,className:'photo-pin',iconSize:[62,52],iconAnchor:[31,57]})}).addTo(layers)
   node={marker,sites:cluster.sites,position,global:cluster.global,image,badge,cover:''};rendered.set(key,node)
   const state=node
   marker.on('click',()=>{detailsOpen.value=true;if(state.global){if(!videoMode.value){if(state.sites.length){map!.fitBounds(L.latLngBounds(state.sites.map(s=>[s.position[1],s.position[0]])),{maxZoom:16,padding:[100,100]});if(map!.getZoom()<=12)map!.setZoom(13)}else showMissing.value=true}}else if(state.sites.length===1)choose(state.sites[0]!,true);else map!.fitBounds(L.latLngBounds(state.sites.map(s=>[s.position[1],s.position[0]])),{maxZoom:Math.min(20,map!.getZoom()+3),padding:[100,100]})})
   button.addEventListener('wheel',event=>{if(state.sites.length===1&&state.sites[0]!.key===selectedSite.value){event.preventDefault();event.stopPropagation();rollHistory(event)}},{passive:false})
   if(origin){marker.getElement()?.getBoundingClientRect();requestAnimationFrame(()=>{if(map&&rendered.get(key)===state&&!state.timer)marker.setLatLng([state.position[1],state.position[0]])})}
  }
  if(node.timer){clearTimeout(node.timer);node.timer=undefined}
  node.sites=cluster.sites;node.position=position;node.global=cluster.global
  if(node.cover!==cover){node.cover=cover;if(node.image){node.image.style.visibility=cover?'visible':'hidden';if(cover)node.image.src=cover;else node.image.removeAttribute('src')}}
  const count=collectionClusterCount(cluster.global,props.complete,props.total,cluster.global?props.entries.length:cluster.sites.reduce((n,s)=>n+s.entries.length,0))
  node.badge.textContent=`${single&&displayed&&isVideo(displayed)?'▶ ':''}${count??'统计中'}`
  const title=cluster.global?`全部${videoMode.value?'视频':props.mediaType==='image'?'图片':'成果'}集合，${count===undefined?'统计中':`${count} 项`}`:`${count===undefined?'成果集合':`${count} 项采集成果`}，${displayed?.media.name||''}`
  const element=node.marker.getElement();element?.classList.toggle('selected',single&&item?.key===selectedSite.value);element?.classList.toggle('preparing',cluster.global&&!props.complete);if(element){element.style.pointerEvents='auto';element.style.opacity='1';element.setAttribute('aria-label',title);element.setAttribute('aria-busy',String(cluster.global&&!props.complete));element.setAttribute('title',cluster.global?props.complete?'全部成果相册；集合位置不代表单个拍摄点':'正在准备完整位置索引，总数保持不变；完成后自动拆分':title)}
  if(previous.includes(node))node.marker.setLatLng([position[1],position[0]])
  node.marker.setZIndexOffset(single&&item?.key===selectedSite.value?1000:0)
 }
 for(const [key,node]of rendered){if(incoming.has(key)||node.timer)continue
  const parent=changedZoom?destinations.find(next=>overlap(next.sites,node.sites)):undefined
  if(parent&&!reducedMotion())node.marker.setLatLng([parent.position[1],parent.position[0]])
  const element=node.marker.getElement();if(element){element.style.opacity='0';element.style.pointerEvents='none'}
  node.timer=setTimeout(()=>{layers?.removeLayer(node.marker);rendered.delete(key)},reducedMotion()?0:280)
 }

}
function fitAll(){if(!map)return;if(sites.value.length)map.fitBounds(L.latLngBounds(sites.value.map(s=>[s.position[1],s.position[0]])),{padding:[90,90],maxZoom:12});else map.setZoom(12)}
watch(sites,(items,old)=>{if(!items.length)selectionPinned.value=false;if(!selectionPinned.value){selectedSite.value=items[0]?.key||'';selectedIndex.value=0}const retained=selectedIndex.value>0?old?.find(item=>item.key===selectedSite.value)?.entries[selectedIndex.value]:undefined;if(retained){const index=items.find(item=>item.key===selectedSite.value)?.entries.findIndex(entry=>entryKey(entry)===entryKey(retained));if(index!=null&&index>=0)selectedIndex.value=index;}if(!items.some(item=>item.key===selectedSite.value)){selectedSite.value=items[0]?.key||'';selectedIndex.value=0}if(map&&!fitted&&items.length){fitAll();fitted=true}render()},{immediate:true})
watch(()=>props.entries.length,count=>{if(!count)fitted=false})
watch([()=>props.total,()=>props.complete],()=>render())
watch(()=>props.mediaType,()=>{detailsOpen.value=true;showMissing.value=false;projectionEntry.value=undefined;render()})
onMounted(async()=>{await nextTick();if(!canvas.value)return;map=L.map(canvas.value,{zoomControl:false,attributionControl:false,maxZoom:22,zoomAnimation:true,markerZoomAnimation:true}).setView(props.initialView?.center||[32.4555,119.9255],props.initialView?.zoom??11);map.createPane('photos').style.zIndex='350';map.getPane('photos')!.style.pointerEvents='none';layers=L.layerGroup().addTo(map);
 projectionMap.value=map
 map.on('moveend',()=>{render();remember()});observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>map?.invalidateSize())});observer.observe(canvas.value);if(props.initialView)fitted=true;else if(sites.value.length){fitAll();fitted=true}render()
})
onBeforeUnmount(()=>{observer?.disconnect();cancelAnimationFrame(frame);for(const node of rendered.values())if(node.timer)clearTimeout(node.timer);rendered.clear();map?.remove();map=undefined})
</script>
<template>
 <section ref="root" class="collection-photo-map" :class="{'has-details':hasDetails,'is-fullscreen':fullscreen}" aria-label="采集成果地图">
  <div ref="canvas" class="photo-map-canvas"/>
  <OverviewMapScale :map="projectionMap" />
  <nav class="map-tools"><span class="mode-label">◉ {{ videoMode?'视频地图':zoom>=18?'近景 · 拍摄位置':'照片地图' }}</span><button @click="fitAll" :disabled="!sites.length&&!total">全部成果</button><button v-if="videoMode" @click="detailsOpen=!detailsOpen" :aria-pressed="hasDetails">视频列表</button><button v-else @click="showMissing=!showMissing;detailsOpen=true" :aria-pressed="showMissing&&detailsOpen">无定位 {{ unlocated.length }}</button><button v-if="!videoMode&&!detailsOpen&&selected" @click="detailsOpen=true">成果详情</button><CollectionBasemapControl v-if="projectionMap" :map="projectionMap" /></nav>
  <button type="button" class="map-fullscreen" :aria-label="fullscreen?'退出地图全屏':'地图全屏'" :title="fullscreen?'退出全屏':'地图全屏'" @click="toggleFullscreen"><FullScreen/></button>
  <button v-if="videoMode||selected||showMissing" type="button" class="results-toggle" :aria-label="hasDetails?'收起成果列表':'展开成果列表'" :aria-expanded="hasDetails" @click="detailsOpen=!detailsOpen"><ArrowRight v-if="hasDetails"/><ArrowLeft v-else/></button>
  <b class="map-north" title="正北朝上">N<span>▲</span></b>
  <aside v-if="detailsOpen&&videoMode" class="photo-detail video-browser" aria-label="视频成果列表">
   <header><b>视频成果 <small v-if="total!==undefined">{{ total }} 项</small></b></header>
   <div class="video-results-scroll" @wheel.stop><article v-for="entry in videoEntries" :key="entryKey(entry)" class="video-result">
    <button class="video-cover" @click="emit('preview',entry)" :aria-label="`播放 ${entry.media.name}`"><img v-if="source(entry)" :src="source(entry)" alt="" loading="lazy" referrerpolicy="no-referrer"/><i>▶</i></button>
    <b :title="entry.media.name">{{ entry.media.name }}</b><small>{{ entry.media.capturedAt }}</small>
    <div><button @click="emit('preview',entry)">播放视频</button><button @click="projectionEntry=entry">航迹与视频投影</button><button @click="emit('srt',entry)">SRT 信息</button></div>
   </article>
   <p v-if="loading||!complete" class="video-list-state" role="status">正在读取视频列表…</p><p v-else-if="!videoEntries.length" class="video-list-state">没有符合条件的视频成果</p></div>
  </aside>
  <aside v-else-if="detailsOpen&&showMissing" class="missing-panel"><header><b>未提供有效拍摄坐标</b></header><p v-if="!unlocated.length">所有已读取成果均有定位。</p><article v-for="entry in unlocated" :key="entryKey(entry)" class="missing-item"><button @click="emit('preview',entry)"><span>{{ isVideo(entry)?'▶':'▧' }} {{ entry.media.name }}</span><small>{{ entry.media.capturedAt }}</small></button><button v-if="isVideo(entry)" @click="emit('srt',entry)">SRT 信息</button><button v-if="isVideo(entry)" @click="projectionEntry=entry">航迹与视频投影</button></article></aside>
  <aside v-else-if="detailsOpen&&selected" class="photo-detail">
   <header><div><b :title="selected.media.name">{{ selected.media.name }}</b><small>{{ selected.media.capturedAt }} · {{ selectedIndex===0?'此区域最新':'历史记录' }}</small></div><button @click="emit('preview',selected)">{{ isVideo(selected)?'播放视频':'查看原图' }} ↗</button></header>
   <button class="selected-photo" @wheel.stop.prevent="rollHistory" @click="emit('preview',selected)"><img v-if="source(selected)&&!imageError" :src="source(selected)" :alt="selected.media.name" referrerpolicy="no-referrer" @error="imageError=true"/><span v-else>暂无可读取的预览，点击尝试原文件</span><i v-if="isVideo(selected)">▶</i></button>
   <p class="source-task">{{ selected.task.name }}</p><p class="coordinates">{{ photoPosition(selected)?.[0].toFixed(6) }}° E · {{ photoPosition(selected)?.[1].toFixed(6) }}° N</p>
   <button v-if="isVideo(selected)" class="srt-button" @click="emit('srt',selected)">SRT 信息</button>
   <button v-if="isVideo(selected)" class="srt-button" @click="projectionEntry=selected">航迹与视频投影</button>
   <footer><b>附近拍摄记录 <small>50m 网格 · {{ site?.entries.length }} 项</small></b><div class="history-actions"><button :disabled="selectedIndex===0" @click="history(selectedIndex-1)">较新</button><button :disabled="selectedIndex===(site?.entries.length||1)-1" @click="history(selectedIndex+1)">较早</button><button :disabled="selectedIndex===0" @click="history(0)">最新</button></div><div class="history-strip" @wheel.stop><button v-for="(entry,index) in historyEntries" :key="entryKey(entry)" :class="{active:index+historyStart===selectedIndex}" :aria-label="`切换到 ${entry.media.capturedAt} ${entry.media.name}`" @click="history(index+historyStart)"><img v-if="source(entry)" :src="source(entry)" alt="" loading="lazy" referrerpolicy="no-referrer"/><small>{{ entry.media.capturedAt.slice(0,16) }}</small></button></div></footer>
  </aside>
  <CollectionVideoProjection v-if="projectionEntry&&projectionMap" :key="entryKey(projectionEntry)" :map="projectionMap" :entry="projectionEntry" @close="projectionEntry=undefined"/>
  <div v-if="complete&&!loading&&!entries.length" class="map-empty">没有符合筛选条件的采集成果</div>
 <slot name="overlay"/>
 </section>
</template>
<style scoped>
.collection-photo-map.is-fullscreen{position:fixed;inset:0;z-index:1600;width:100vw;height:100dvh;border:0;border-radius:0}.collection-photo-map>.video-browser{display:flex;flex-direction:column;overflow:hidden}.video-browser>header{flex:none}.video-results-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#38829b transparent}.video-results-scroll>.video-result{flex:none}.results-toggle{position:absolute;z-index:475;right:0;top:50%;display:grid;place-items:center;width:25px;height:48px;padding:4px;border:1px solid #5b849966;border-radius:8px 0 0 8px;background:#12394ef5;color:#d5f4ff;cursor:pointer;transition:right .28s ease}.results-toggle svg,.map-tools>button svg{width:17px;height:17px}.has-details .results-toggle{right:332px}@media(max-width:1000px){.has-details .results-toggle{right:277px}}@media(max-width:700px){.has-details .results-toggle{right:0;top:auto;bottom:42%}}

.collection-photo-map>.photo-detail:not(.video-browser){display:flex;flex-direction:column;overflow:hidden}.photo-detail>header,.photo-detail>.selected-photo,.photo-detail>.source-task,.photo-detail>.coordinates{flex:none}.photo-detail>footer{display:flex;flex:1;min-height:0;flex-direction:column}.photo-detail>footer>b,.photo-detail .history-actions{flex:none}.photo-detail .history-strip{flex:1}
.map-tools:has(:deep(.basemap-menu)){z-index:520}
.collection-photo-map{position:relative;flex:1;min-height:340px;overflow:hidden;border:1px solid var(--ui-border);border-radius:14px;background:#0b293e;color:var(--ui-text)}.photo-map-canvas{position:absolute;inset:0;background:#0b293e}.map-tools{position:absolute;z-index:450;left:12px;top:12px;right:360px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}.map-tools button,.map-tools label,.mode-label{padding:8px 12px;border:1px solid #70c0da55;border-radius:8px;background:#0c3046ed;color:#def3ff;font:inherit;font-size:12px}.map-tools label{display:flex;align-items:center;gap:6px}.map-tools input{width:70px;accent-color:#25cbd9}.map-status{position:absolute;z-index:440;bottom:34px;left:12px;max-width:calc(100% - 410px);padding:6px 10px;border-radius:7px;background:#092b40e6;font-size:12px;color:#b7d7e7;pointer-events:none}.map-north{position:absolute;z-index:440;left:14px;top:70px;display:grid;justify-items:center;text-shadow:0 1px 3px #000;font-size:13px}.map-north span{font-size:24px}.map-service-notice{position:absolute;bottom:65px;left:12px;z-index:440;font-size:12px;color:#ffdaa0;background:#163347e6;padding:6px;border-radius:5px;max-width:45%}.photo-detail,.missing-panel{position:absolute;z-index:460;top:12px;right:12px;bottom:12px;width:320px;overflow:auto;scrollbar-width:none;padding:12px;border:1px solid #78b7cf55;border-radius:12px;background:var(--ui-modal-background);box-shadow:0 10px 30px #00182455;box-sizing:border-box}.photo-detail header,.missing-panel header{display:flex;align-items:center;gap:8px;justify-content:space-between;margin-bottom:10px}.photo-detail header>div{min-width:0}.photo-detail header b{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px}.photo-detail header small{display:block;margin-top:5px;font-size:11px;color:var(--ui-muted)}.photo-detail button,.missing-panel button{color:var(--ui-text);background:var(--ui-input);border:1px solid var(--ui-border);border-radius:6px;padding:6px 8px;font:inherit;cursor:pointer}.photo-detail header>button{flex:none;font-size:12px}.selected-photo{position:relative;display:grid;place-items:center;width:100%;height:160px;overflow:hidden;padding:0!important}.selected-photo img{width:100%;height:100%;object-fit:contain}.selected-photo i{position:absolute;font-style:normal;font-size:30px;text-shadow:0 2px 4px #000}.selected-photo span{font-size:12px}.source-task{font-size:12px;color:var(--ui-body);margin:10px 0 5px}.coordinates{font-size:12px;color:#76e4ed;margin:5px 0}.projection-notice,.projection-ready{padding:8px;border-radius:6px;background:#d6a24413;color:#f4d59d;font-size:12px;line-height:1.6}.projection-ready{color:#7ce6c1;background:#17a77a16}.photo-detail footer{margin-top:12px;padding-top:10px;border-top:1px solid var(--ui-border)}.photo-detail footer>b{font-size:13px}.photo-detail footer small{font-size:11px;font-weight:400;color:var(--ui-muted)}.history-actions{display:flex;gap:6px;margin:9px 0}.history-actions button{font-size:12px}.photo-detail button:disabled,.map-tools button:disabled{opacity:.4;cursor:not-allowed}.history-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:max-content;align-content:start;gap:6px;min-height:0;overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#38829b transparent;padding-bottom:5px}.history-strip button{min-width:0;padding:3px}.history-strip img{display:block;width:100%;height:56px;object-fit:cover}.history-strip small{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;line-height:1.4}.history-strip button.active{border-color:#45dce6;background:#23a5b430}.missing-item{display:grid;width:100%;gap:5px;text-align:left;margin:6px 0;font-size:12px!important;overflow-wrap:anywhere}.missing-item>button{text-align:left}.missing-item span,.missing-item small{display:block}.missing-item small{color:var(--ui-muted)}.map-empty{position:absolute;z-index:440;top:45%;left:15%;padding:16px;background:#0c3046ed;border-radius:10px;font-size:14px}
:deep(.leaflet-bottom.leaflet-right){right:356px}:deep(.map-photo-pin){position:relative;width:62px;height:52px;border:3px solid #edf9ff;border-radius:10px;background:#19455b;box-shadow:0 4px 14px #001b2daa;cursor:pointer;padding:0;display:grid;place-items:center}:deep(.map-photo-pin::after){content:'';position:absolute;bottom:-10px;left:21px;border-left:7px solid transparent;border-right:7px solid transparent;border-top:9px solid #edf9ff}:deep(.map-photo-pin img){width:100%;height:100%;object-fit:cover;border-radius:6px}:deep(.map-photo-pin b){position:absolute;right:-9px;top:-10px;min-width:22px;padding:3px;border-radius:12px;color:white;background:#178eac;font-size:11px}:deep(.selected .map-photo-pin){border-color:#ffda63}:deep(.selected .map-photo-pin::after){border-top-color:#ffda63}:deep(.ground-photo){position:absolute;width:1px!important;height:1px!important;max-width:none!important;transform-origin:0 0;pointer-events:none}
:deep(.photo-pin){transition:transform 280ms cubic-bezier(.22,.61,.36,1),opacity 220ms ease}:deep(.leaflet-zoom-anim .photo-pin){transition:transform 250ms cubic-bezier(0,0,.25,1),opacity 220ms ease}@media(prefers-reduced-motion:reduce){:deep(.photo-pin){transition:opacity 100ms linear}}
@media(max-width:1000px){:deep(.leaflet-bottom.leaflet-right){right:298px}.photo-detail,.missing-panel{width:265px}.map-tools{right:285px}.map-status{max-width:calc(100% - 310px)}.selected-photo{height:130px}}@media(max-width:700px){:deep(.leaflet-bottom.leaflet-right){right:10px;bottom:44%}.photo-detail,.missing-panel{top:auto;bottom:8px;left:8px;right:8px;width:auto;max-height:42%;}.selected-photo{display:none}.map-tools{right:8px;top:8px}.map-status{max-width:90%;bottom:44%;font-size:11px}.map-north{top:100px}}
@media(max-height:850px) and (min-width:701px){.photo-detail .selected-photo{height:100px}.photo-detail .source-task{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:7px}.photo-detail .projection-notice,.photo-detail .projection-ready{font-size:11px;line-height:1.5;margin:6px 0;padding:6px}.photo-detail footer{margin-top:8px;padding-top:8px}.history-actions{margin:6px 0}.history-strip img{height:45px}.photo-detail header{margin-bottom:8px}}
</style>
<style scoped>
.map-tools{right:12px;transition:right .28s ease}.has-details .map-tools{right:356px}
:deep(.leaflet-bottom.leaflet-right){right:10px;bottom:0;transition:right .28s ease,bottom .28s ease}
.has-details :deep(.leaflet-bottom.leaflet-right){right:356px}
.video-result{padding:10px 0;border-top:1px solid var(--ui-border)}.video-result>b,.video-result>small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:7px 0;font-size:12px}.video-result>small,.video-list-state{color:var(--ui-muted)}.video-result>div{display:flex;flex-wrap:wrap;gap:6px}.video-result>div button{font-size:11px}.video-cover{position:relative;display:grid;place-items:center;width:100%;height:120px;padding:0!important;overflow:hidden;background:#061a29!important}.video-cover img{width:100%;height:100%;object-fit:contain}.video-cover i{position:absolute;font-size:28px;font-style:normal;color:#fff;text-shadow:0 2px 8px #000}.video-list-state{font-size:12px;line-height:1.6}
.map-fullscreen{position:absolute;z-index:455;top:12px;right:12px;display:grid;place-items:center;width:40px;height:36px;box-sizing:border-box;padding:8px;border:1px solid #70c0da55;border-radius:8px;background:#0c3046ed;color:#def3ff;cursor:pointer;transition:right .28s ease}.map-fullscreen svg{width:17px;height:17px}.has-details .map-fullscreen{right:340px}:deep(.overview-scale){transition:right .28s ease}.has-details :deep(.overview-scale){right:340px}
@media(max-width:1000px){.has-details .map-tools{right:298px}.has-details :deep(.leaflet-bottom.leaflet-right){right:298px}.has-details .map-fullscreen{right:285px}.has-details :deep(.overview-scale){right:285px}}
@media(max-width:700px){.map-tools,.has-details .map-tools{right:8px}.has-details :deep(.leaflet-bottom.leaflet-right){right:10px;bottom:44%}.has-details .map-fullscreen{right:12px}.has-details :deep(.overview-scale){right:14px;bottom:calc(42% + 10px)}.video-cover{height:100px}}
@media(prefers-reduced-motion:reduce){.map-tools,.map-fullscreen,:deep(.leaflet-bottom.leaflet-right){transition:none}}
</style>
