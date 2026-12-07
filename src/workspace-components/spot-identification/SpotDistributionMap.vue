<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { TaskAbnormal } from '@/api/governance-task'
import type { MapServiceItem } from '@/api/map-service'
import type { LandGeometry } from '@/types/land-supervision'
import { moveBoundaryVertex } from '@/utils/spot-boundary-edit'
import SpotLocationPanel from './SpotLocationPanel.vue'
import {
  createMapServiceLayer,
  MAP_SERVICE_IMAGERY_PANE,
  MAP_SERVICE_VECTOR_PANE,
  type MapServiceLayerHandle,
} from '@/utils/map-service-layer'

export type SpotDrawingMode = 'off' | 'available' | 'active' | 'preview' | 'blocked'

export interface ComparisonPeriod {
  number: number
  label: string
  kind: 'image' | 'map-service' | 'empty'
  imageUrl?: string
  mapService?: MapServiceItem
  /** 已重投影至 Web Mercator 的影像，以 WGS84 四至定位。 */
  bounds?: [number, number, number, number]
}

export interface SynchronizedMapView {
  center: [number, number]
  zoom: number
  source: symbol
}

const props = withDefaults(defineProps<{
  /** 地理影像窗口使用当前图斑的空间范围。 */
  spot?: TaskAbnormal
  period: ComparisonPeriod
  /** 用于期次栏缩略图时隐藏说明和期次浮标。 */
  thumbnail?: boolean
  showLocation?: boolean
  hidePeriodNumber?: boolean
  hidePeriodBadge?: boolean
  /** 仅地理影像窗口使用；普通图片查看器不参与视图联动。 */
  synchronizedView?: SynchronizedMapView
  /** 仅两幅普通图片使用相同归一化坐标时启用联动，不和地理坐标混用。 */
  synchronizeImages?: boolean
  /** 新增图斑时复用当前地理影像窗口进行圈画。 */
  showDrawingHints?: boolean
  drawingMode?: SpotDrawingMode
  draftCoordinates?: Array<[number, number]>
  editGeometry?: LandGeometry
  editDisabled?: boolean
}>(), { drawingMode: 'off', draftCoordinates: () => [] })

const emit = defineEmits<{
  select: [id: string]
  'view-change': [view: SynchronizedMapView]
  'draw-point': [period: number, coordinate: [number, number], mapServiceId?: string | number]
  'finish-drawing': []
  'update:edit-geometry': [geometry: LandGeometry]
}>()
const container = ref<HTMLElement>()
const locationOpen = ref(false)
const imageError = ref(false)
const referenceImageryError = ref('')
const renderedView = ref<{ center: string; zoom: number }>()
let map: L.Map | undefined
let resizeObserver: ResizeObserver | undefined
let resizeFrame: number | undefined
let synchronizationFrame: number | undefined
let referenceImagery: MapServiceLayerHandle | undefined
let spotBoundaryLayer: L.Layer | undefined
let draftShapeLayer: L.Layer | undefined
let draftVertexLayer: L.LayerGroup | undefined
let draftHoverLayer: L.Layer | undefined
let editShapeLayer: L.GeoJSON | undefined
let editVertexLayer: L.LayerGroup | undefined
let draggingVertex = false
let applyingSynchronizedView = false
let imageReady = false
const synchronizationSource = Symbol('spot-map')
const drawingCursor = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'%3E%3Cpath d='M18.8 2.7l6.5 6.5-12.8 12.8-7.4 1.7 1.7-7.4z' fill='%23ffffff' stroke='%23073550' stroke-width='1.7' stroke-linejoin='round'/%3E%3Cpath d='M6.8 16.3l6.5 6.5-8.2 1.9z' fill='%2319a5c7' stroke='%23073550' stroke-width='1.7' stroke-linejoin='round'/%3E%3Cpath d='M17.1 4.4l6.5 6.5' stroke='%2319a5c7' stroke-width='2'/%3E%3C/svg%3E") 4 24, crosshair`

function addGeographicBasemap(target:L.Map) {
  const token=import.meta.env.VITE_TIANDITU_TOKEN
  if(!token)return
  for(const layer of ['img','cia'])L.tileLayer(`https://t{s}.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${token}`,{subdomains:['0','1','2','3'],maxNativeZoom:18,maxZoom:24}).addTo(target)
}
function isSynchronizedImagery() {
  return !props.thumbnail && (props.period.kind === 'map-service' || Boolean(props.period.bounds) || (props.period.kind === 'image' && props.synchronizeImages))
}

function sameView(view: SynchronizedMapView) {
  if (!map) return true
  const center = map.getCenter()
  return map.getZoom() === view.zoom
    && Math.abs(center.lat - view.center[0]) < 1e-9
    && Math.abs(center.lng - view.center[1]) < 1e-9
}

function applySynchronizedView(view?: SynchronizedMapView) {
  if (props.period.kind === 'image' && !imageReady) return
  if (!map || !view || view.source === synchronizationSource || !isSynchronizedImagery() || sameView(view)) return
  applyingSynchronizedView = true
  map.setView(view.center, view.zoom, { animate: false })
  updateRenderedView()
  applyingSynchronizedView = false
}

function updateRenderedView() {
  if (!map) return
  const center = map.getCenter()
  renderedView.value = { center: `${center.lat},${center.lng}`, zoom: map.getZoom() }
}

function publishMapView() {
  synchronizationFrame = undefined
  if (!map || applyingSynchronizedView || !isSynchronizedImagery()) return
  updateRenderedView()
  const center = map.getCenter()
  emit('view-change', { center: [center.lat, center.lng], zoom: map.getZoom(), source: synchronizationSource })
}

function scheduleMapViewPublish() {
  if (applyingSynchronizedView || synchronizationFrame !== undefined) return
  synchronizationFrame = window.requestAnimationFrame(publishMapView)
}

function enableViewSynchronization() {
  if (!map || !isSynchronizedImagery()) return
  // 已有基准视图时直接采用；否则由当前（通常为第 1 期）窗口发布初始视图。
  if (props.synchronizedView) applySynchronizedView(props.synchronizedView)
  map.on('move', scheduleMapViewPublish)
  if (!props.synchronizedView) publishMapView()
}

function isArea(bounds: L.LatLngBounds) {
  return bounds.isValid() && !bounds.getNorthEast().equals(bounds.getSouthWest())
}

function isDrawingOnThisMap() {
  return !props.thumbnail && (props.period.kind === 'map-service' || Boolean(props.period.bounds))
    && (props.drawingMode === 'available' || props.drawingMode === 'active')
}

function renderDraftBoundary() {
  draftShapeLayer?.remove()
  draftVertexLayer?.remove()
  draftShapeLayer = undefined
  draftVertexLayer = undefined
  if (!map || !['active', 'preview', 'blocked'].includes(props.drawingMode) || !props.draftCoordinates.length) return
  const latLngs = props.draftCoordinates.map(([longitude, latitude]) => L.latLng(latitude, longitude))
  draftVertexLayer = L.layerGroup().addTo(map)
  latLngs.forEach((latLng, index) => {
    L.circleMarker(latLng, {
      pane: 'spot-drawing', radius: 5, color: '#fff', weight: 2,
      fillColor: index === 0 ? '#fff1a8' : '#ffc928', fillOpacity: 1,
    }).addTo(draftVertexLayer!)
  })
  draftShapeLayer = latLngs.length >= 3
    ? L.polygon(latLngs, { pane: 'spot-drawing', color: '#ffbd00', weight: 3, fillColor: '#ffd84d', fillOpacity: .28 })
    : L.polyline(latLngs, { pane: 'spot-drawing', color: '#ffbd00', weight: 3, dashArray: '7 5' })
  draftShapeLayer?.addTo(map)
}

function clearDraftHover() {
  draftHoverLayer?.remove()
  draftHoverLayer = undefined
}

function renderDraftHover(latlng: L.LatLng) {
  clearDraftHover()
  if (!map || !isDrawingOnThisMap() || !props.draftCoordinates.length) return
  const previewPoints = [
    ...props.draftCoordinates.map(([longitude, latitude]) => L.latLng(latitude, longitude)),
    latlng,
  ]
  const pathOptions: L.PathOptions = {
    pane: 'spot-drawing', color: '#ffcf3d', weight: 3, opacity: .95,
    dashArray: '7 5', fillColor: '#ffe36c', fillOpacity: .28,
  }
  draftHoverLayer = previewPoints.length >= 3
    ? L.polygon(previewPoints, pathOptions)
    : L.polyline(previewPoints, pathOptions)
  draftHoverLayer.addTo(map)
}

function updateDrawingMode() {
  const hideOriginalBoundary = Boolean(props.editGeometry) || ['available', 'active', 'blocked'].includes(props.drawingMode)
  const canvas = container.value
  if (canvas) canvas.style.cursor = isDrawingOnThisMap() ? drawingCursor : ''
  if (!isDrawingOnThisMap()) clearDraftHover()
  if (spotBoundaryLayer) {
    if (hideOriginalBoundary && map?.hasLayer(spotBoundaryLayer)) spotBoundaryLayer.remove()
    else if (!hideOriginalBoundary && map && !map.hasLayer(spotBoundaryLayer)) spotBoundaryLayer.addTo(map)
  }
  renderDraftBoundary()
}

function renderEditGeometry() {
  editShapeLayer?.remove(); editShapeLayer = undefined
  if (!map || props.thumbnail || !props.editGeometry || !(props.period.kind === 'map-service' || props.period.bounds)) {
    editVertexLayer?.remove(); editVertexLayer = undefined
    updateDrawingMode(); return
  }
  editShapeLayer = L.geoJSON(props.editGeometry, { pane: 'spot-drawing', style: { color: '#ff836f', weight: 3, fillOpacity: .24, interactive: false } }).addTo(map)
  if (!draggingVertex) {
    editVertexLayer?.remove()
    editVertexLayer = L.layerGroup().addTo(map)
    const polygons = props.editGeometry.type === 'Polygon' ? [props.editGeometry.coordinates] : props.editGeometry.coordinates
    polygons.forEach((polygon, pi) => polygon.forEach((ring, ri) => ring.slice(0, -1).forEach((point, vi) => {
      const marker = L.marker([point[1]!, point[0]!], { pane: 'spot-drawing', draggable: !props.editDisabled, icon: L.divIcon({ className: 'spot-edit-vertex', iconSize: [12, 12] }) }).addTo(editVertexLayer!)
      marker.on('dragstart', () => { draggingVertex = true })
      marker.on('drag', () => {
        if (!props.editGeometry) return
        const position = marker.getLatLng()
        emit('update:edit-geometry', moveBoundaryVertex(props.editGeometry, pi, ri, vi, position.lng, position.lat))
      })
      marker.on('dragend', () => { void nextTick(() => { draggingVertex = false; renderEditGeometry() }) })
    })))
  }
  updateDrawingMode()
}

function handleMapClick(event: L.LeafletMouseEvent) {
  if (!isDrawingOnThisMap()) return
  emit('draw-point', props.period.number, [Number(event.latlng.lng.toFixed(8)), Number(event.latlng.lat.toFixed(8))], props.period.mapService?.id)
}

function handleMapContextMenu() {
  if (!isDrawingOnThisMap() || props.draftCoordinates.length < 3) return
  clearDraftHover()
  emit('finish-drawing')
}

function handleMapMouseMove(event: L.LeafletMouseEvent) {
  renderDraftHover(event.latlng)
}

function handleMapMouseOut() {
  clearDraftHover()
}

/** GeoTIFF 预览已重投影到 Web Mercator，与地图服务共用地理视图。 */
function createGeographicImageViewer(imageUrl: string) {
  if (!container.value || !props.period.bounds) return
  const [west, south, east, north] = props.period.bounds
  const bounds = L.latLngBounds([south, west], [north, east])
  map = L.map(container.value, { maxZoom: 24, zoomControl: false, attributionControl: false }).fitBounds(bounds, { animate: false })
  map.createPane('spot-drawing').style.zIndex = '620'
  addGeographicBasemap(map)
  L.imageOverlay(imageUrl, bounds).on('error', () => { imageError.value = true }).addTo(map)
  imageReady = true
  if (props.spot?.boundaryGeoJson) spotBoundaryLayer = L.geoJSON(props.spot.boundaryGeoJson as GeoJSON.FeatureCollection, { style: { color: '#ff4656', weight: 3, fillOpacity: .1, dashArray: '5 4' } }).addTo(map)
}

function createImageViewer(imageUrl: string) {
  if (!container.value) return
  map = L.map(container.value, {
    crs: L.CRS.Simple,
    minZoom: props.synchronizeImages ? 0 : -4,
    maxZoom: props.synchronizeImages ? 16 : 4,
    zoomControl: false,
    attributionControl: false,
    zoomSnap: .25,
  }).setView([0, 0], 0)
  const source = new Image()
  source.onload = () => {
    if (!map || !source.naturalWidth || !source.naturalHeight) return
    const bounds = props.synchronizeImages ? L.latLngBounds([0, 0], [source.naturalHeight / source.naturalWidth, 1]) : L.latLngBounds([0, 0], [source.naturalHeight, source.naturalWidth])
    L.imageOverlay(imageUrl, bounds, { opacity: 1, interactive: false }).on('error', () => { imageError.value = true }).addTo(map)
    map.setMaxBounds(bounds.pad(.5))
    map.fitBounds(bounds, { padding: [12, 12], animate: false })
    imageReady = true
    if (props.synchronizeImages) {
      enableViewSynchronization()
    }
  }
  source.onerror = () => { imageError.value = true }
  source.src = imageUrl
}

/** 地图服务影像保留地理坐标，可与当前图斑边界在同一视图中展示。 */
async function createMapServiceViewer(service: MapServiceItem) {
  if (!container.value) return
  referenceImageryError.value = ''
  map = L.map(container.value, {
    maxZoom: 22,
    zoomControl: false,
    attributionControl: false,
    dragging: !props.thumbnail,
    scrollWheelZoom: !props.thumbnail,
    doubleClickZoom: !props.thumbnail,
    boxZoom: !props.thumbnail,
    keyboard: !props.thumbnail,
  }).setView([32.4555, 119.9255], 11)
  addGeographicBasemap(map)
  const imageryPane = map.createPane(MAP_SERVICE_IMAGERY_PANE)
  imageryPane.style.zIndex = '225'
  imageryPane.style.pointerEvents = 'none'
  const vectorPane = map.createPane(MAP_SERVICE_VECTOR_PANE)
  vectorPane.style.zIndex = '335'
  vectorPane.style.pointerEvents = 'none'
  const drawingPane = map.createPane('spot-drawing')
  drawingPane.style.zIndex = '620'

  try {
    const handle = await createMapServiceLayer(service)
    if (!map) {
      handle.layer.remove()
      return
    }
    referenceImagery = handle
    handle.layer.addTo(map)

    let spotBounds: L.LatLngBounds | undefined
    if (props.spot?.boundaryGeoJson?.features.length) {
      try {
        const boundary = L.geoJSON(props.spot.boundaryGeoJson as GeoJSON.FeatureCollection, {
          style: { color: '#f3475b', weight: 3, opacity: 1, fillColor: '#f3475b', fillOpacity: .16, dashArray: '5 4' },
          pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
            radius: 7, color: '#fff', weight: 2, fillColor: '#f3475b', fillOpacity: 1,
          }),
        })
        const bounds = boundary.getBounds()
        if (bounds.isValid()) {
          boundary.addTo(map)
          spotBoundaryLayer = boundary
          spotBounds = bounds
        }
      } catch {
        // 历史图斑边界不规范时继续使用中心点或服务范围定位。
      }
    }
    if (spotBounds && isArea(spotBounds)) {
      map.fitBounds(spotBounds.pad(.7), { padding: props.thumbnail ? [0, 0] : [24, 24], maxZoom: 20, animate: false })
    } else if (props.spot?.latitude !== undefined && props.spot.longitude !== undefined) {
      spotBoundaryLayer = L.circleMarker([props.spot.latitude, props.spot.longitude], {
        radius: 8, color: '#fff', weight: 2, fillColor: '#f3475b', fillOpacity: 1,
      }).addTo(map)
      map.setView([props.spot.latitude, props.spot.longitude], 18, { animate: false })
    } else if (handle.bounds?.isValid()) {
      map.fitBounds(handle.bounds, { padding: [12, 12], maxZoom: 18, animate: false })
    }
  } catch (reason) {
    referenceImageryError.value = reason instanceof Error ? reason.message : '地图服务影像加载失败'
  }
}

onMounted(async () => {
  await nextTick()
  if (!container.value || props.period.kind === 'empty') return
  if (props.period.kind === 'map-service' && props.period.mapService) await createMapServiceViewer(props.period.mapService)
  else if (props.period.imageUrl && props.period.bounds) createGeographicImageViewer(props.period.imageUrl)
  else if (props.period.imageUrl) createImageViewer(props.period.imageUrl)
  if (!map) return
  map.on('click', handleMapClick)
  map.on('contextmenu', handleMapContextMenu)
  map.on('mousemove', handleMapMouseMove)
  map.on('mouseout', handleMapMouseOut)
  updateDrawingMode()
  renderEditGeometry()
  if (props.period.kind !== 'image' || props.period.bounds) enableViewSynchronization()
  resizeObserver = new ResizeObserver(() => {
    if (resizeFrame !== undefined) window.cancelAnimationFrame(resizeFrame)
    resizeFrame = window.requestAnimationFrame(() => map?.invalidateSize({ pan: true, animate: false }))
  })
  resizeObserver.observe(container.value)
})

watch(() => props.synchronizedView, (view) => applySynchronizedView(view))
watch(() => props.drawingMode, updateDrawingMode)
watch(() => props.draftCoordinates, renderDraftBoundary, { deep: true })
watch(() => [props.editGeometry, props.editDisabled], renderEditGeometry, { deep: true })

onBeforeUnmount(() => {
  if (resizeFrame !== undefined) window.cancelAnimationFrame(resizeFrame)
  if (synchronizationFrame !== undefined) window.cancelAnimationFrame(synchronizationFrame)
  resizeObserver?.disconnect()
  referenceImagery?.layer.remove()
  referenceImagery = undefined
  spotBoundaryLayer?.remove()
  spotBoundaryLayer = undefined
  draftShapeLayer?.remove()
  draftVertexLayer?.remove()
  editShapeLayer?.remove()
  editVertexLayer?.remove()
  clearDraftHover()
  map?.off('move', scheduleMapViewPublish)
  map?.off('click', handleMapClick)
  map?.off('contextmenu', handleMapContextMenu)
  map?.off('mousemove', handleMapMouseMove)
  map?.off('mouseout', handleMapMouseOut)
  map?.remove()
  map = undefined
})
</script>

<template>
  <div class="spot-map" :data-center="renderedView?.center" :data-zoom="renderedView?.zoom" :class="{ 'spot-map--empty': period.kind === 'empty', 'spot-map--thumbnail': thumbnail, 'spot-map--drawing': drawingMode === 'available' || drawingMode === 'active', 'spot-map--drawing-active': drawingMode === 'active', 'spot-map--drawing-preview': drawingMode === 'preview' }">
    <div v-if="period.kind !== 'empty'" ref="container" class="spot-map__canvas"></div>
    <button v-if="showLocation && !thumbnail" class="spot-location-button" :class="{ 'is-active': locationOpen }" type="button" :aria-pressed="locationOpen" :disabled="spot?.longitude === undefined || spot?.latitude === undefined" :title="spot?.longitude === undefined || spot?.latitude === undefined ? '图斑暂无中心坐标' : locationOpen ? '关闭图斑位置' : '查看图斑位置'" @click.stop="locationOpen = !locationOpen">位置信息</button>
    <SpotLocationPanel v-if="showLocation && locationOpen && spot?.longitude !== undefined && spot?.latitude !== undefined" :key="spot.id" :longitude="spot.longitude" :latitude="spot.latitude" @close="locationOpen = false" />
    <div v-if="!thumbnail" class="map-top-labels">
      <div v-if="showDrawingHints!==false && drawingMode === 'active'" class="drawing-prompt drawing-prompt--active drawing-prompt--top">至少绘制三个点，单击鼠标右键完成绘制 · 已绘制 {{ draftCoordinates.length }} 个点</div>
      <div v-else-if="showDrawingHints!==false && drawingMode === 'blocked'" class="drawing-prompt drawing-prompt--active drawing-prompt--top">请在已选中的影像窗口继续绘制</div>
      <span v-if="!hidePeriodBadge" class="period-badge">{{ hidePeriodNumber ? period.label : `第 ${period.number} 期 · ${period.label}` }}</span>
    </div>
    <div v-if="!thumbnail && period.kind === 'map-service' && referenceImageryError" class="imagery-layer-error">{{ referenceImageryError }}</div>
    <div v-if="!thumbnail && period.kind === 'empty'" class="empty-imagery">暂无多期影像</div>
    <div v-else-if="!thumbnail && period.kind === 'image' && imageError" class="empty-imagery empty-imagery--error">关联影像加载失败</div>
    <div v-if="showDrawingHints!==false && !thumbnail && editGeometry && (period.kind === 'map-service' || period.bounds)" class="drawing-prompt drawing-prompt--preview">拖动顶点调整图斑边界</div>
    <div v-else-if="showDrawingHints!==false && !thumbnail && drawingMode === 'available'" class="drawing-prompt">在此窗口点选第一个边界点</div>
    <div v-else-if="showDrawingHints!==false && !thumbnail && drawingMode === 'preview'" class="drawing-prompt drawing-prompt--preview">新增图斑边界预览</div>
    <div v-if="!thumbnail && drawingMode === 'blocked'" class="drawing-blocked"></div>
  </div>
</template>

<style scoped>
.spot-map :deep(.spot-edit-vertex) { background:#ffdc55; border:2px solid #fff; border-radius:50%; box-shadow:0 1px 5px #001b2f; cursor:move; }
.spot-map { position: relative; width: 100%; height: 100%; min-height: 0; overflow: hidden; background: var(--ui-bg); }
.spot-map--empty { background: var(--ui-bg); }
.spot-map__canvas { position: absolute; inset: 0; }
.spot-location-button { position:absolute; z-index:710; top:9px; left:9px; padding:6px 10px; border:1px solid #54a9c1; border-radius:4px; color:#e1f7ff; background:#10384ddd; cursor:pointer; }
.spot-location-button.is-active { color:#70edff; border-color:#33cde4; background:#075875ef; box-shadow:0 0 0 1px #27c4dd55; }
.spot-location-button:disabled { opacity:.5; cursor:not-allowed; }
.map-top-labels { position:absolute; z-index:700; top:9px; left:9px; right:9px; display:flex; justify-content:flex-end; align-items:flex-start; gap:8px; min-width:0; pointer-events:none; }
.period-badge { flex:none; padding:5px 8px; color:#effbff; background:#08364ad9; border:1px solid #54d6e099; border-radius:4px; font-size:12px; font-weight:600; white-space:nowrap; pointer-events:none; }
.empty-imagery { position: absolute; z-index: 500; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 10px 15px; color: var(--ui-muted); background: var(--ui-surface-raised); border: 1px solid var(--ui-border); border-radius: 4px; font-size: 14px; font-weight: 600; white-space: nowrap; pointer-events: none; }
.empty-imagery--error { color: #a64a4a; }
.imagery-layer-error { position: absolute; z-index: 500; right: 9px; bottom: 9px; max-width: calc(100% - 18px); padding: 5px 8px; color: #fff0f0; border: 1px solid #d98787; border-radius: 4px; background: #661f25d9; font-size: 12px; pointer-events: none; }
.spot-map--drawing { box-shadow: inset 0 0 0 3px #14a9cf; }.spot-map--drawing-active { box-shadow: inset 0 0 0 3px #ff4055; }.spot-map--drawing-preview { box-shadow:inset 0 0 0 3px #21a47a; }.drawing-prompt { position:absolute; z-index:700; left:50%; bottom:14px; transform:translateX(-50%); padding:7px 12px; color:#fff; background:#087da5e8; border:1px solid #6ae5f4; border-radius:16px; box-shadow:0 3px 10px #00263e66; font-size:12px; font-weight:700; white-space:nowrap; pointer-events:none; }.drawing-prompt--active { background:#bd3043e8; border-color:#ffc1c8; }.drawing-prompt--top { position:static; min-width:0; overflow:hidden; transform:none; text-overflow:ellipsis; }.drawing-prompt--preview { background:#147b60e8; border-color:#9ff0d4; }.drawing-blocked { position:absolute; z-index:690; inset:0; background:rgba(233,240,243,.1); pointer-events:none; }
</style>
