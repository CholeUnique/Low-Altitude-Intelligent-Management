<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { createPinQueue, type PinImage } from '@/utils/collection-thumbnails'
import L from 'leaflet'
import { FullScreen, ArrowLeft, ArrowRight } from '@element-plus/icons-vue'
import { useMapFullscreen } from '@/composables/useMapFullscreen'
import 'leaflet/dist/leaflet.css'
import type { CollectionMediaEntry } from '@/utils/collection-media-pager'
import CollectionBasemapControl from './CollectionBasemapControl.vue'
import OverviewMapScale from '@/components/OverviewMapScale.vue'
import type { CollectionMapView } from '@/utils/collection-map-cache'
import type { ClusterResult, MediaCluster, MediaViewport } from '@/api/collection-media'
import { entryKey, photoPosition } from '@/utils/collection-photo-map'
const props = defineProps<{
  initialView?: CollectionMapView
  mediaType: string
  entries: CollectionMediaEntry[]
  clusters?: ClusterResult
  missingCount?: number
  scope: string
  page: number
  pageSize: number
  total: number
  selectedIndex: number
  loading: boolean
  clusterLoading: boolean
  source: (entry: CollectionMediaEntry) => string
  thumbnail: (cluster: MediaCluster) => string
}>()
const emit = defineEmits<{
  'view-change': [view: CollectionMapView]
  viewport: [bounds: MediaViewport]
  scope: [id: string]
  page: [page: number]
  select: [index: number]
  preview: [entry: CollectionMediaEntry]
  srt: [entry: CollectionMediaEntry]
}>()
const CollectionVideoProjection=defineAsyncComponent(()=>import('./CollectionVideoProjection.vue'))
const projectionEntry=shallowRef<CollectionMediaEntry>(),projectionMap=shallowRef<L.Map>()
const detailsOpen=ref(true)
const root=ref<HTMLElement>()
const {fullscreen,toggle:toggleFullscreen}=useMapFullscreen(root)
const videoMode=computed(()=>props.mediaType==='video')
const isVideo=(entry:CollectionMediaEntry)=>entry.media.mediaType==='10'||/video/i.test(entry.media.mediaType||'')||/\.(mp4|mov|m4v|avi|mkv|webm)$/i.test(entry.media.name)
const canvas = ref<HTMLElement>()
const imageError = ref(false)
const selected = computed(() => props.entries[props.selectedIndex])
const showMissing = computed(() => props.scope === 'missing')
const hasDetails = computed(() => detailsOpen.value && Boolean(props.entries.length || props.scope || props.loading))
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const ordinal = computed(() => (props.page - 1) * props.pageSize + props.selectedIndex)
const jump = ref('')
const gridSize = ref<number>()
function jumpToPage() {
  const target = Number(jump.value)
  if (props.loading || !Number.isInteger(target) || target < 1 || target > pages.value) return
  if (target !== props.page) emit('page', target)
  jump.value = ''
}
let map: L.Map | undefined
let layers: L.LayerGroup | undefined
let observer: ResizeObserver | undefined
let frame = 0
let historyDelta = 0
const pins = createPinQueue()
const rendered = new Map<string, PinImage & { latitude: number; longitude: number; marker: L.Marker; badge: HTMLElement }>()
const pendingCover = ref('')
function highlight(id: string, active: boolean) {
  const node = rendered.get(id)
  node?.marker.getElement()?.classList.toggle('selected', active)
  node?.marker.setZIndexOffset(active ? 1000 : 0)
}
function selectScope(id: string) {
  const pin = rendered.get(id)
  pendingCover.value = pin?.objectUrl || pin?.url || ''
  detailsOpen.value = true
  gridSize.value = props.clusters?.cellMeters
  emit('scope', id)
}
function fitAll() {
  selectScope('')
  map?.setView([32.4555,119.9255],11)
}
function rollHistory(event: WheelEvent) {
  historyDelta += event.deltaY || event.deltaX
  if (Math.abs(historyDelta) < 60) return
  emit('select', props.selectedIndex + Math.sign(historyDelta))
  historyDelta = 0
}
function sendViewport() {
  if (!map) return
  const bounds = map.getBounds()
  const center = map.getCenter()
  pins.pause()
  for (const node of rendered.values()) {
    if (!node.objectUrl && (node.latitude < bounds.getSouth() || node.latitude > bounds.getNorth()
        || node.longitude < bounds.getWest() || node.longitude > bounds.getEast())) pins.release(node)
  }
  emit('view-change', { center: [center.lat, center.lng], zoom: map.getZoom() })
  const minLongitude = Math.max(-180, bounds.getWest()), maxLongitude = Math.min(180, bounds.getEast())
  const minLatitude = Math.max(-85.05112878, bounds.getSouth()), maxLatitude = Math.min(85.05112878, bounds.getNorth())
  if (minLongitude >= maxLongitude || minLatitude >= maxLatitude) return
  emit('viewport', { minLongitude, maxLongitude, minLatitude, maxLatitude, zoom: Math.round(map.getZoom()) })
}
function render() {
  if (!map || !layers) return
  const center = map.getCenter()
  const longitudeScale = Math.cos(center.lat * Math.PI / 180)
  const incoming = new Set<string>()
  for (const cluster of props.clusters?.clusters || []) {
    const { clusterId, latitude, longitude, count } = cluster
    if (!clusterId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue
    incoming.add(clusterId)
    let node = rendered.get(clusterId)
    if (!node) {
      const button = document.createElement('div')
      button.className = 'map-photo-pin'
      const image = document.createElement('img')
      image.alt = ''
      image.decoding = 'async'
      image.referrerPolicy = 'no-referrer'
      image.onerror = () => { image.style.visibility = 'hidden' }
      const badge = document.createElement('b')
      button.appendChild(image)
      button.appendChild(badge)
      const marker = L.marker([latitude,longitude], { icon: L.divIcon({
        html: button, className: 'photo-pin', iconSize: [62,52], iconAnchor: [31,57],
      }) }).addTo(layers)
      marker.on('click', () => selectScope(clusterId))
      button.addEventListener('wheel', event => {
        if (props.scope !== clusterId) return
        event.preventDefault()
        event.stopPropagation()
        rollHistory(event)
      }, { passive: false })
      node = { marker, image, badge, latitude, longitude, url: '', distance: 0 }
      rendered.set(clusterId, node)
    }
    const url = props.thumbnail(cluster)
    if (node.url !== url) {
      if (node.url) pins.release(node)
      node.image.style.visibility = 'visible'
      node.url = url
    }
    node.latitude = latitude
    node.longitude = longitude
    node.distance = (latitude - center.lat) ** 2 + ((longitude - center.lng) * longitudeScale) ** 2
    node.badge.textContent = String(count)
    node.marker.setLatLng([latitude,longitude])
    const element = node.marker.getElement()
    element?.classList.toggle('selected', props.scope === clusterId)
    element?.setAttribute('aria-label', count + ' 项采集成果，查看附近拍摄记录')
    element?.setAttribute('title', count + ' 项采集成果 · ' + (cluster.shootTime || '').replace('T',' '))
    node.marker.setZIndexOffset(props.scope === clusterId ? 1000 : 0)
  }
  for (const [id, node] of rendered) {
    if (incoming.has(id)) continue
    pins.release(node)
    layers.removeLayer(node.marker)
    rendered.delete(id)
  }
  pins.update(rendered.values())
}
watch(() => props.clusters, render)
watch(() => props.scope, (id, previous) => {
  highlight(previous, false)
  highlight(id, true)
})
watch(() => props.loading, loading => {
  pins.prioritizeDetails(loading)
  if (!loading) pendingCover.value = ''
}, { immediate: true })
watch(selected, () => { imageError.value = false })
watch(() => props.entries, () => { projectionEntry.value = undefined; jump.value = '' })
watch(() => props.mediaType, () => { detailsOpen.value = true })
onMounted(async () => {
  await nextTick()
  if (!canvas.value) return
  map = L.map(canvas.value, { zoomControl:false, attributionControl:false, minZoom: 3, maxZoom:22,
    maxBounds: [[-85,-180],[85,180]], zoomAnimation:true, markerZoomAnimation:true }).setView(props.initialView?.center ?? [32.4555,119.9255], props.initialView?.zoom ?? 11)
  map.createPane('photos').style.zIndex = '350'
  map.getPane('photos')!.style.pointerEvents = 'none'
  layers = L.layerGroup().addTo(map)
  projectionMap.value = map
  map.on('moveend', sendViewport)
  observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => map?.invalidateSize())
  })
  observer.observe(canvas.value)
  sendViewport()
  render()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  cancelAnimationFrame(frame)
  pins.dispose(rendered.values())
  rendered.clear()
  map?.remove()
  map = undefined
})
</script>
<template>
 <section ref="root" class="collection-photo-map" :class="{'has-details':hasDetails,'is-fullscreen':fullscreen}" aria-label="采集成果地图">
  <div ref="canvas" class="photo-map-canvas"/>
  <OverviewMapScale :map="projectionMap" />
  <nav class="map-tools">
    <span class="mode-label">{{ videoMode ? '视频地图' : mediaType === 'image' ? '照片地图' : '成果地图' }}</span>
    <button @click="fitAll">全部成果</button>
    <button @click="selectScope(showMissing ? '' : 'missing')" :aria-pressed="showMissing && detailsOpen">{{ mediaType === 'video' ? '无定位视频' : '无定位图片' }} {{ missingCount ?? '—' }}</button>
    <button v-if="!detailsOpen && entries.length" @click="detailsOpen=true">成果详情</button>
    <CollectionBasemapControl v-if="projectionMap" :map="projectionMap" />
  </nav>
  <button type="button" class="map-fullscreen" :aria-label="fullscreen?'退出地图全屏':'地图全屏'" :title="fullscreen?'退出全屏':'地图全屏'" @click="toggleFullscreen"><FullScreen/></button>
  <button v-if="entries.length || scope" type="button" class="results-toggle" :aria-label="hasDetails?'收起成果列表':'展开成果列表'" :aria-expanded="hasDetails" @click="detailsOpen=!detailsOpen"><ArrowRight v-if="hasDetails"/><ArrowLeft v-else/></button>
  <aside v-if="hasDetails" class="photo-detail" :class="{'video-browser':videoMode}" :aria-busy="loading">
    <div v-if="loading" class="video-list-state" role="status">
      <img v-if="pendingCover && !entries.length && scope && !showMissing" class="pending-cover" :src="pendingCover"
           alt="所选网格缩略图" fetchpriority="high" referrerpolicy="no-referrer" @error="pendingCover=''" />
      {{ scope && !showMissing ? '正在读取附近拍摄记录…' : '正在读取素材…' }}
    </div>
    <p v-else-if="!entries.length">没有符合条件的{{ showMissing ? '无定位' : '' }}素材</p>
    <template v-else-if="videoMode">
      <header><b>{{ showMissing ? '无定位视频' : scope ? '附近视频' : '视频成果' }} <small>{{ total }} 项</small></b></header>
   <div class="video-results-scroll" @wheel.stop><article v-for="entry in entries" :key="entryKey(entry)" class="video-result">
    <button class="video-cover" @click="emit('preview',entry)" :aria-label="`播放 ${entry.media.name}`"><img v-if="source(entry)" :src="source(entry)" alt="" loading="lazy" referrerpolicy="no-referrer"/><i>▶</i></button>
    <b :title="entry.media.name">{{ entry.media.name }}</b><small>{{ entry.media.capturedAt }}</small>
    <div><button @click="emit('preview',entry)">播放视频</button><button @click="projectionEntry=entry">航迹与视频投影</button><button @click="emit('srt',entry)">SRT 信息</button></div>
   </article>
      </div>
    </template>
    <template v-else-if="selected">
   <header><div><b :title="selected.media.name">{{ selected.media.name }}</b><small>{{ selected.media.capturedAt }} · {{ ordinal===0?'最新记录':'历史记录' }}</small></div><button @click="emit('preview',selected)">{{ isVideo(selected)?'播放视频':'查看原图' }} ↗</button></header>
   <button class="selected-photo" @wheel.stop.prevent="rollHistory" @click="emit('preview',selected)"><img fetchpriority="high" v-if="source(selected)&&!imageError" :src="source(selected)" :alt="selected.media.name" referrerpolicy="no-referrer" @error="imageError=true"/><span v-else>暂无可读取的预览，点击尝试原文件</span><i v-if="isVideo(selected)">▶</i></button>
   <p class="source-task">{{ selected.task.name }}</p><p v-if="photoPosition(selected)" class="coordinates">{{ photoPosition(selected)?.[0].toFixed(6) }}° E · {{ photoPosition(selected)?.[1].toFixed(6) }}° N</p>
   <button v-if="isVideo(selected)" class="srt-button" @click="emit('srt',selected)">SRT 信息</button>
   <button v-if="isVideo(selected)" class="srt-button" @click="projectionEntry=selected">航迹与视频投影</button>
      <footer>
        <b>{{ showMissing ? '无定位图片' : scope ? '附近拍摄记录' : '全部拍摄记录' }}
          <small v-if="scope && !showMissing">{{ gridSize }} m 网格</small>
        </b>
        <div class="history-actions">
          <button :disabled="ordinal===0" @click="emit('select',selectedIndex-1)">上一张</button>
          <button :disabled="ordinal>=total-1" @click="emit('select',selectedIndex+1)">下一张</button>
          <button :disabled="ordinal===0" @click="page===1 ? emit('select',0) : emit('page',1)">回到最新</button>
        </div>
        <div class="history-strip" @wheel.stop>
          <button v-for="(entry,index) in entries" :key="entryKey(entry)" :class="{active:index===selectedIndex}" :aria-label="'切换到 '+entry.media.name" @click="emit('select',index)">
            <img v-if="source(entry)" :src="source(entry)" alt="" loading="lazy" referrerpolicy="no-referrer"/>
            <small>{{ entry.media.capturedAt.slice(0,16) }}</small>
          </button>
        </div>
      </footer>
    </template>
    <nav v-if="total" class="record-pages" aria-label="素材分页">
      <form @submit.prevent="jumpToPage">
        <small>共 {{ total }} 条，每页 {{ pageSize }} 条</small>
        <input type="number" aria-label="跳转页码" placeholder="页码" :value="jump" min="1" :max="pages" :disabled="loading"
          required @input="jump = ($event.target as HTMLInputElement).value" />
        <button type="submit" :disabled="loading || !jump">跳转</button>
      </form>
      <button :disabled="loading || page <= 1" @click="emit('page',page-1)">上一页</button>
      <span>{{ page }} / {{ pages }}</span>
      <button :disabled="loading || page >= pages" @click="emit('page',page+1)">下一页</button>
    </nav>
  </aside>
  <CollectionVideoProjection v-if="projectionEntry&&projectionMap" :key="entryKey(projectionEntry)" :map="projectionMap" :entry="projectionEntry" @close="projectionEntry=undefined"/>
  <div v-if="clusterLoading" class="map-loading" role="status">正在更新地图…</div>
  <div v-else-if="clusters && !clusters.visibleCount" class="map-empty">
    {{ !clusters.totalCount ? '没有符合筛选条件的采集成果' : !clusters.locatedCount ? '筛选结果均未定位' : '当前视野暂无素材，请移动或缩小地图' }}
  </div>
 <slot name="overlay"/>
 </section>
</template>
<style scoped>
.collection-photo-map.is-fullscreen{position:fixed;inset:0;z-index:1600;width:100vw;height:100dvh;border:0;border-radius:0}.collection-photo-map>.video-browser{display:flex;flex-direction:column;overflow:hidden}.video-browser>header{flex:none}.video-results-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#38829b transparent}.video-results-scroll>.video-result{flex:none}.results-toggle{position:absolute;z-index:475;right:0;top:50%;display:grid;place-items:center;width:25px;height:48px;padding:4px;border:1px solid #5b849966;border-radius:8px 0 0 8px;background:#12394ef5;color:#d5f4ff;cursor:pointer;transition:right .28s ease}.results-toggle svg,.map-tools>button svg{width:17px;height:17px}.has-details .results-toggle{right:332px}@media(max-width:1000px){.has-details .results-toggle{right:277px}}@media(max-width:700px){.has-details .results-toggle{right:0;top:auto;bottom:42%}}

.collection-photo-map>.photo-detail:not(.video-browser){display:flex;flex-direction:column;overflow:hidden}.photo-detail>header,.photo-detail>.selected-photo,.photo-detail>.source-task,.photo-detail>.coordinates{flex:none}.photo-detail>footer{display:flex;flex:1;min-height:0;flex-direction:column}.photo-detail>footer>b,.photo-detail .history-actions{flex:none}.photo-detail .history-strip{flex:1}
.map-tools:has(:deep(.basemap-menu)){z-index:520}
.collection-photo-map{position:relative;flex:1;min-height:340px;overflow:hidden;border:1px solid var(--ui-border);border-radius:14px;background:#0b293e;color:var(--ui-text)}.photo-map-canvas{position:absolute;inset:0;background:#0b293e}.map-tools{position:absolute;z-index:450;left:12px;top:12px;right:360px;display:flex;flex-wrap:wrap;align-items:center;gap:8px}.map-tools button,.map-tools label,.mode-label{padding:8px 12px;border:1px solid #70c0da55;border-radius:8px;background:#0c3046ed;color:#def3ff;font:inherit;font-size:12px}.map-tools label{display:flex;align-items:center;gap:6px}.map-tools input{width:70px;accent-color:#25cbd9}.map-status{position:absolute;z-index:440;bottom:34px;left:12px;max-width:calc(100% - 410px);padding:6px 10px;border-radius:7px;background:#092b40e6;font-size:12px;color:#b7d7e7;pointer-events:none}.map-service-notice{position:absolute;bottom:65px;left:12px;z-index:440;font-size:12px;color:#ffdaa0;background:#163347e6;padding:6px;border-radius:5px;max-width:45%}.photo-detail,.missing-panel{position:absolute;z-index:460;top:12px;right:12px;bottom:12px;width:320px;overflow:auto;scrollbar-width:none;padding:12px;border:1px solid #78b7cf55;border-radius:12px;background:var(--ui-modal-background);box-shadow:0 10px 30px #00182455;box-sizing:border-box}.photo-detail header,.missing-panel header{display:flex;align-items:center;gap:8px;justify-content:space-between;margin-bottom:10px}.photo-detail header>div{min-width:0}.photo-detail header b{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px}.photo-detail header small{display:block;margin-top:5px;font-size:11px;color:var(--ui-muted)}.photo-detail button,.missing-panel button{color:var(--ui-text);background:var(--ui-input);border:1px solid var(--ui-border);border-radius:6px;padding:6px 8px;font:inherit;cursor:pointer}.photo-detail header>button{flex:none;font-size:12px}.selected-photo{position:relative;display:grid;place-items:center;width:100%;height:160px;overflow:hidden;padding:0!important}.selected-photo img{width:100%;height:100%;object-fit:contain}.selected-photo i{position:absolute;font-style:normal;font-size:30px;text-shadow:0 2px 4px #000}.selected-photo span{font-size:12px}.source-task{font-size:12px;color:var(--ui-body);margin:10px 0 5px}.coordinates{font-size:12px;color:#76e4ed;margin:5px 0}.projection-notice,.projection-ready{padding:8px;border-radius:6px;background:#d6a24413;color:#f4d59d;font-size:12px;line-height:1.6}.projection-ready{color:#7ce6c1;background:#17a77a16}.photo-detail footer{margin-top:12px;padding-top:10px;border-top:1px solid var(--ui-border)}.photo-detail footer>b{font-size:13px}.photo-detail footer small{font-size:11px;font-weight:400;color:var(--ui-muted)}.history-actions{display:flex;gap:6px;margin:9px 0}.history-actions button{font-size:12px}.photo-detail button:disabled,.map-tools button:disabled{opacity:.4;cursor:not-allowed}.history-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-auto-rows:max-content;align-content:start;gap:6px;min-height:0;overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#38829b transparent;padding-bottom:5px}.history-strip button{min-width:0;padding:3px}.history-strip img{display:block;width:100%;height:56px;object-fit:cover}.history-strip small{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;line-height:1.4}.history-strip button.active{border-color:#45dce6;background:#23a5b430}.missing-item{display:grid;width:100%;gap:5px;text-align:left;margin:6px 0;font-size:12px!important;overflow-wrap:anywhere}.missing-item>button{text-align:left}.missing-item span,.missing-item small{display:block}.missing-item small{color:var(--ui-muted)}.map-empty{position:absolute;z-index:440;top:45%;left:15%;padding:16px;background:#0c3046ed;border-radius:10px;font-size:14px}
:deep(.leaflet-bottom.leaflet-right){right:356px}:deep(.map-photo-pin){position:relative;width:62px;height:52px;border:3px solid #edf9ff;border-radius:10px;background:#19455b;box-shadow:0 4px 14px #001b2daa;cursor:pointer;padding:0;display:grid;place-items:center}:deep(.map-photo-pin::after){content:'';position:absolute;bottom:-10px;left:21px;border-left:7px solid transparent;border-right:7px solid transparent;border-top:9px solid #edf9ff}:deep(.map-photo-pin img){width:100%;height:100%;object-fit:cover;border-radius:6px}:deep(.map-photo-pin b){position:absolute;right:-9px;top:-10px;min-width:22px;padding:3px;border-radius:12px;color:white;background:#178eac;font-size:11px}:deep(.selected .map-photo-pin){border-color:#ffda63}:deep(.selected .map-photo-pin::after){border-top-color:#ffda63}:deep(.ground-photo){position:absolute;width:1px!important;height:1px!important;max-width:none!important;transform-origin:0 0;pointer-events:none}
:deep(.photo-pin){transition:transform 280ms cubic-bezier(.22,.61,.36,1),opacity 220ms ease}:deep(.leaflet-zoom-anim .photo-pin){transition:transform 250ms cubic-bezier(0,0,.25,1),opacity 220ms ease}@media(prefers-reduced-motion:reduce){:deep(.photo-pin){transition:opacity 100ms linear}}
@media(max-width:1000px){:deep(.leaflet-bottom.leaflet-right){right:298px}.photo-detail,.missing-panel{width:265px}.map-tools{right:285px}.map-status{max-width:calc(100% - 310px)}.selected-photo{height:130px}}@media(max-width:700px){:deep(.leaflet-bottom.leaflet-right){right:10px;bottom:44%}.photo-detail,.missing-panel{top:auto;bottom:8px;left:8px;right:8px;width:auto;max-height:42%;}.selected-photo{display:none}.map-tools{right:8px;top:8px}.map-status{max-width:90%;bottom:44%;font-size:11px}}
@media(max-height:850px) and (min-width:701px){.photo-detail .selected-photo{height:100px}.photo-detail .source-task{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:7px}.photo-detail .projection-notice,.photo-detail .projection-ready{font-size:11px;line-height:1.5;margin:6px 0;padding:6px}.photo-detail footer{margin-top:8px;padding-top:8px}.history-actions{margin:6px 0}.history-strip img{height:45px}.photo-detail header{margin-bottom:8px}}

.record-pages { position:sticky;bottom:0;display:grid;grid-template-columns:auto 1fr auto;align-items:center;text-align:center;gap:6px;margin-top:10px;padding:8px 0;border-top:1px solid var(--ui-border);background:var(--ui-modal-background);font-size:12px;flex:none }
.record-pages form { grid-column:1/-1;display:flex;align-items:center;gap:6px;flex-wrap:wrap }
.record-pages input { box-sizing:border-box;min-width:0;width:62px;height:28px;border-radius:6px;border:1px solid var(--ui-border);background:var(--ui-input);color:var(--ui-text);padding:0 5px;font:inherit }
.record-pages small { flex:1;text-align:left;color:var(--ui-body);font-size:12px }
.record-pages button:disabled { opacity:.45;cursor:default }
.map-loading { position:absolute;z-index:440;bottom:16px;left:50%;translate:-50% 0;padding:7px 14px;border-radius:8px;background:var(--ui-modal-background);color:var(--ui-text);pointer-events:none }
</style>
<style scoped>
.map-tools{right:12px;transition:right .28s ease}.has-details .map-tools{right:356px}
:deep(.leaflet-bottom.leaflet-right){right:10px;bottom:0;transition:right .28s ease,bottom .28s ease}
.has-details :deep(.leaflet-bottom.leaflet-right){right:356px}
.video-result{padding:10px 0;border-top:1px solid var(--ui-border)}.video-result>b,.video-result>small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin:7px 0;font-size:12px}.video-result>small,.video-list-state{color:var(--ui-muted)}.video-result>div{display:flex;flex-wrap:wrap;gap:6px}.video-result>div button{font-size:11px}.video-cover{position:relative;display:grid;place-items:center;width:100%;height:120px;padding:0!important;overflow:hidden;background:#061a29!important}.video-cover img{width:100%;height:100%;object-fit:contain}.video-cover i{position:absolute;font-size:28px;font-style:normal;color:#fff;text-shadow:0 2px 8px #000}.pending-cover{display:block;width:100%;height:158px;object-fit:cover;border-radius:8px;margin-bottom:12px}.video-list-state{font-size:12px;line-height:1.6}
.map-fullscreen{position:absolute;z-index:455;top:12px;right:12px;display:grid;place-items:center;width:40px;height:36px;box-sizing:border-box;padding:8px;border:1px solid #70c0da55;border-radius:8px;background:#0c3046ed;color:#def3ff;cursor:pointer;transition:right .28s ease}.map-fullscreen svg{width:17px;height:17px}.has-details .map-fullscreen{right:340px}:deep(.overview-scale){transition:right .28s ease}.has-details :deep(.overview-scale){right:340px}
@media(max-width:1000px){.has-details .map-tools{right:298px}.has-details :deep(.leaflet-bottom.leaflet-right){right:298px}.has-details .map-fullscreen{right:285px}.has-details :deep(.overview-scale){right:285px}}
@media(max-width:700px){.map-tools,.has-details .map-tools{right:8px}.has-details :deep(.leaflet-bottom.leaflet-right){right:10px;bottom:44%}.has-details .map-fullscreen{right:12px}.has-details :deep(.overview-scale){right:14px;bottom:calc(42% + 10px)}.video-cover{height:100px}}
@media(prefers-reduced-motion:reduce){.map-tools,.map-fullscreen,:deep(.leaflet-bottom.leaflet-right){transition:none}}
</style>
