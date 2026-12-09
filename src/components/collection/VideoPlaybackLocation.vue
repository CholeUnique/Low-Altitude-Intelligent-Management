<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'
import { createPlaybackAddressLookup } from '@/api/playback-address'
import { createTelemetryLocationResolver, type TelemetryLocationState } from '@/utils/telemetry-location'
import { formatTelemetryCoordinates, type VideoTelemetryPoint } from '@/utils/video-telemetry'
import NavigationQrDialog from '@/workspace-components/spot-identification/NavigationQrDialog.vue'

const props = withDefaults(defineProps<{ point?: VideoTelemetryPoint; showTelemetry?: boolean }>(), { showTelemetry: true })
const user = useUserStore()
const location = ref<TelemetryLocationState>({ status: 'idle', text: '当前时刻无有效定位' })
const navigationTarget = ref<{ longitude: number; latitude: number; address: string }>()
const height = computed(() => props.point?.relativeAltitude !== undefined ? `相对高度 ${props.point.relativeAltitude.toFixed(1)} m`
  : props.point?.absoluteAltitude !== undefined ? `海拔高度 ${props.point.absoluteAltitude.toFixed(1)} m` : '高度 —')
watch(() => String(user.activeDeptId || ''), (dept, _old, cleanup) => {
  const resolver = createTelemetryLocationResolver(createPlaybackAddressLookup(dept, import.meta.env.VITE_TIANDITU_TOKEN || ''), state => { location.value = state })
  navigationTarget.value = undefined
  const stop = watch(() => props.point, point => resolver.update(point), { immediate: true })
  cleanup(() => { stop(); resolver.dispose() })
}, { immediate: true })
function navigate() {
  const point = props.point
  if (!point) return
  // Freeze the actual playback coordinates at the click, never the last geocoder's cached sample.
  navigationTarget.value = { longitude: point.longitude, latitude: point.latitude,
    address: location.value.status === 'ready' ? location.value.text : formatTelemetryCoordinates(point) }
}
onBeforeUnmount(() => { navigationTarget.value = undefined })
</script>
<template>
  <div class="playback-location" aria-label="视频实时位置">
    <div v-if="showTelemetry" class="playback-telemetry"><span>{{ formatTelemetryCoordinates(point) }}</span><b>{{ height }}</b></div>
    <div class="playback-address"><span>当前位置：</span><span class="address-text" :title="location.text" role="status">{{ location.text }}</span><button type="button" :disabled="!point" @click="navigate">导航</button></div>
    <NavigationQrDialog v-if="navigationTarget" :target="navigationTarget" @close="navigationTarget = undefined" />
  </div>
</template>
<style scoped>
.playback-location{padding:8px 10px;color:var(--ui-text,#dff4fc);font-size:12px;line-height:1.6}.playback-telemetry{display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;font-variant-numeric:tabular-nums}.playback-telemetry b{font-weight:500;white-space:nowrap;color:#79e5ee}.playback-address{display:flex;align-items:center;gap:4px;margin-top:5px}.playback-address>span:first-child{flex:none;color:var(--ui-muted,#9ec2d2)}.address-text{flex:1;min-width:0;overflow-wrap:anywhere}.playback-address button{flex:none;padding:4px 10px;border:1px solid #527c91;border-radius:5px;background:var(--ui-input,#1d4356);color:inherit;font:inherit;cursor:pointer}.playback-address button:disabled{opacity:.45;cursor:default}
</style>
