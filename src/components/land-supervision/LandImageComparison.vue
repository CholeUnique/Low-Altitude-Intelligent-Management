<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount, shallowRef } from 'vue'
import TaskRangeMap from '@/components/TaskRangeMap.vue'
import type { MapServiceItem } from '@/api/map-service'
import type { LandGeometry } from '@/types/land-supervision'
const props=defineProps<{host?:HTMLElement;geometry:LandGeometry;services:MapServiceItem[];beforeId?:string;afterId?:string}>()
const emit=defineEmits<{close:[];choose:[before:string,after:string]}>()
const surface = shallowRef<HTMLElement>()
let ownsFullscreen = false
function fullscreenChanged() {
  if (document.fullscreenElement === surface.value) ownsFullscreen = true
  else if (ownsFullscreen) emit('close')
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape' && !event.defaultPrevented && !ownsFullscreen) emit('close')
}
onMounted(() => {
  document.addEventListener('fullscreenchange', fullscreenChanged)
  document.addEventListener('keydown', escape)
  // 总览已全屏时复用其容器。浏览器拒绝全屏时仍铺满可视区域。
  if (!props.host && !document.fullscreenElement) {
    void surface.value?.requestFullscreen?.().catch(() => {})
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', fullscreenChanged)
  document.removeEventListener('keydown', escape)
  if (surface.value && document.fullscreenElement === surface.value) void document.exitFullscreen().catch(() => {})
})
const before=ref(props.beforeId||''),after=ref(props.afterId||''),view=ref<{center:[number,number];zoom:number}>()
watch(()=>props.beforeId,id=>{before.value=id||''})
watch(()=>props.afterId,id=>{after.value=id||''})
const geometry=computed(()=>({type:'FeatureCollection' as const,features:[{type:'Feature' as const,geometry:props.geometry,properties:{}}]}))
</script>
<template><Teleport :to="host || 'body'"><div ref="surface" class="land-dialog-mask comparison-screen" data-map-labels="layer"><section class="land-dialog land-comparison" role="dialog" aria-modal="true" aria-label="历史影像对比"><header><h2>历史影像对比</h2><button aria-label="关闭影像对比" @click="emit('close')">×</button></header><div class="land-comparison-grid"><figure v-for="side in ['before','after']" :key="side"><label>{{ side==='before'?'前期影像':'后期影像' }}<ElSelect :append-to="surface" v-if="side==='before'" v-model="before" class="system-select" popper-class="system-select-options" placeholder="请选择前期影像" aria-label="前期影像"><ElOption v-for="service in services" :key="String(service.id)" :value="String(service.id)" :label="service.name" /></ElSelect><ElSelect :append-to="surface" v-else v-model="after" class="system-select" popper-class="system-select-options" placeholder="请选择后期影像" aria-label="后期影像"><ElOption v-for="service in services" :key="String(service.id)" :value="String(service.id)" :label="service.name" /></ElSelect></label><div class="land-comparison-map"><TaskRangeMap :geo-json="geometry" :show-dom-imagery="true" :imagery-service="services.find(s=>String(s.id)===(side==='before'?before:after))" :view="view" @view-change="view=$event" /></div></figure></div><p v-if="!services.length" role="status">当前部门暂无可用影像服务，请先配置背景影像。</p><footer><button @click="emit('close')">取消</button><button class="primary" :disabled="!before||!after||before===after" @click="emit('choose',before,after)">采用这两期影像</button></footer></section></div></Teleport></template>
<style scoped>
.comparison-screen {
  position: fixed;
  inset: 0;
  padding: 0;
  background: #08283c;
}
.comparison-screen .land-comparison {
  width: 100%;
  height: 100%;
  max-height: none;
  border: none;
  border-radius: 0;
  padding: var(--ui-panel-gap, 10px);
  gap: var(--ui-panel-gap, 10px);
  grid-template-rows: auto minmax(0, 1fr) auto;
}
.land-comparison-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--ui-panel-gap, 10px);
}
.land-comparison-grid figure {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
  margin: 0;
  gap: var(--ui-panel-gap, 10px);
}
.land-comparison-grid label {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  min-width: 0;
}
.land-comparison-map { min-height: 0; overflow: hidden; border-radius: 10px; }
.land-comparison-map > :deep(*) { min-height: 0; }
.land-comparison p { font-size: 12px; color: #b5cede; margin: 0; }
@media (max-width: 750px) {
  .land-comparison-grid { grid-template-columns: 1fr; grid-template-rows: repeat(2, minmax(0, 1fr)); }
}
</style>
