<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import L from 'leaflet'
import { useUserStore } from '@/stores/user'
import { listEnabledMapServices, type MapServiceItem } from '@/api/map-service'
import { createMapServiceLayer, inspectMapService, MAP_SERVICE_IMAGERY_PANE } from '@/utils/map-service-layer'

const props = defineProps<{ map: L.Map }>()
const user = useUserStore()
const open = ref(false), loading = ref(false), switching = ref(false), error = ref(''), selected = ref('image')
const services = shallowRef<MapServiceItem[]>([])
let base: L.LayerGroup | undefined, imagery: L.Layer | undefined, version = 0, catalogVersion = 0, disposed = false, loaded = false
const token = import.meta.env.VITE_TIANDITU_TOKEN
function basic(mode: string) {
  const group = L.layerGroup()
  if (token) for (const layer of mode === 'vector' ? ['vec', 'cva'] : ['img', 'cia']) {
    L.tileLayer(`https://t{s}.tianditu.gov.cn/${layer}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${token}`,
      { subdomains: ['0', '1', '2', '3'], maxNativeZoom: 18, maxZoom: 22 }).addTo(group)
  }
  return group
}
async function choose(value: string) {
  const current = ++version
  error.value = ''; switching.value = false
  if (value === 'vector' || value === 'image') {
    const next = basic(value).addTo(props.map)
    imagery?.remove(); imagery = undefined; base?.remove(); base = next; selected.value = value; open.value = false
    if (!token) error.value = '未配置天地图密钥，可选择系统影像。'
    return
  }
  const service = services.value.find(item => String(item.id) === value)
  if (!service) return
  switching.value = true
  try {
    const handle = await createMapServiceLayer(service, undefined, { fallbackRequestBounds: props.map.getBounds() })
    if (disposed || current !== version) { handle.layer.remove(); return }
    // Keep the basic background beneath local imagery, so areas outside its footprint remain visible.
    handle.layer.addTo(props.map); imagery?.remove(); imagery = handle.layer; selected.value = value; open.value = false
  } catch (reason) { if (!disposed && current === version) error.value = reason instanceof Error ? reason.message : '影像加载失败，请选择其他底图。' }
  finally { if (!disposed && current === version) switching.value = false }
}
async function load() {
  if (loaded || loading.value) return
  const current = ++catalogVersion, dept = user.activeDeptId
  if (!dept) { error.value = '请先选择当前部门'; return }
  loading.value = true; error.value = ''
  try {
    const rows = await listEnabledMapServices(dept)
    const results = await Promise.allSettled(rows.map(service => inspectMapService(service)))
    if (disposed || current !== catalogVersion) return
    services.value = rows.filter((service, i) => {
      const result = results[i]
      return result?.status === 'fulfilled' ? result.value.isImagery
        : service.dataType !== 'VECTOR' && /IMAGE_SERVER|IMAGESERVER|WMTS|WMS|XYZ|TMS/i.test(service.type)
    })
    loaded = true
  } catch (reason) { if (!disposed && current === catalogVersion) error.value = reason instanceof Error ? reason.message : '系统影像列表读取失败' }
  finally { if (!disposed && current === catalogVersion) loading.value = false }
}
function toggle() { open.value = !open.value; if (open.value) void load() }
if (!props.map.getPane(MAP_SERVICE_IMAGERY_PANE)) props.map.createPane(MAP_SERVICE_IMAGERY_PANE)
props.map.getPane(MAP_SERVICE_IMAGERY_PANE)!.style.zIndex = '250'
watch(() => user.activeDeptId, () => {
  ++catalogVersion; loaded = false; loading.value = false; services.value = []; void choose('image')
}, { immediate: true })
onBeforeUnmount(() => { disposed = true; ++version; ++catalogVersion; imagery?.remove(); base?.remove() })
</script>
<template>
  <div class="collection-basemap">
    <button type="button" aria-label="切换底图" :aria-expanded="open" @click="toggle">▧ 切换底图</button>
    <section v-if="open" class="basemap-menu" aria-label="底图选择">
      <button type="button" :aria-pressed="selected === 'vector'" @click="choose('vector')">电子底图</button>
      <button type="button" :aria-pressed="selected === 'image'" @click="choose('image')">卫星底图</button>
      <b>系统影像</b><p v-if="loading" role="status">正在读取可用影像…</p>
      <button v-for="service in services" :key="service.id" type="button" :aria-pressed="selected === String(service.id)" @click="choose(String(service.id))">{{ service.name }}</button>
      <p v-if="loaded && !services.length">当前部门暂无可用影像</p>
    </section>
    <p v-if="switching" class="basemap-error" role="status">正在切换影像…</p>
    <p v-if="error" class="basemap-error" role="alert">{{ error }}</p>
  </div>
</template>
<style scoped>
.collection-basemap{position:relative;display:inline-block;font-size:12px}.collection-basemap button{padding:9px 11px;border:1px solid #517b91;border-radius:6px;background:var(--ui-input,#12394e);color:var(--ui-text,#e0f4ff);font:inherit;cursor:pointer}.basemap-menu{position:absolute;top:calc(100% + 7px);left:0;z-index:510;display:grid;gap:5px;width:260px;max-width:65vw;max-height:320px;overflow:auto;padding:9px;border:1px solid #527c91;border-radius:8px;background:var(--ui-modal-background,#103346);box-shadow:0 8px 22px #00152280}.basemap-menu button{text-align:left;overflow-wrap:anywhere}.basemap-menu button[aria-pressed=true]{border-color:#35d6e7;background:#15637c;color:#b7f8ff}.basemap-menu b{padding:5px;color:var(--ui-muted,#a5c8d7);font-weight:500}.basemap-menu p,.basemap-error{margin:3px;color:#ffdb94;line-height:1.6}.basemap-error{position:absolute;top:100%;left:0;width:250px;padding:8px;border-radius:6px;background:#15354af5}
</style>
