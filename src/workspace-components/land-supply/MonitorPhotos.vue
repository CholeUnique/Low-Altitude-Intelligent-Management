<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { MonitorPhoto } from '@/api/monitor'
import type { FlightReviewMedia } from '@/api/flight-review'
import { getMatchedUavMediaImage } from '@/api/uav-media-match'
import PhotoLocationControl from '@/workspace-components/spot-identification/PhotoLocationControl.vue'

const props = defineProps<{ photos: MonitorPhoto[]; token: string }>()
const selected = ref<MonitorPhoto>(), image = ref(''), error = ref(''), loading = ref(false)
const failedThumbs = ref<Record<string, boolean>>({})
const scale = ref(1), x = ref(0), y = ref(0), dragging = ref(false)
let version = 0, controller: AbortController | undefined, pointer: number | undefined
let dragX = 0, dragY = 0, originX = 0, originY = 0
function thumbUrl(id: string | number) { return `/api/v1/uav/media/thumb/${encodeURIComponent(String(id))}?token=${encodeURIComponent(props.token)}` }
function reset() { scale.value = 1; x.value = 0; y.value = 0; dragging.value = false; pointer = undefined }
function releaseImage() { if (image.value) URL.revokeObjectURL(image.value); image.value = '' }
function close() { version++; controller?.abort(); controller = undefined; selected.value = undefined; loading.value = false; error.value = ''; releaseImage(); reset() }
async function open(photo: MonitorPhoto) {
  const request = ++version
  controller?.abort(); controller = new AbortController(); releaseImage(); reset()
  selected.value = photo; error.value = ''; loading.value = true
  try {
    const blob = await getMatchedUavMediaImage(photo.mediaId, controller.signal)
    if (request !== version) return
    image.value = URL.createObjectURL(blob)
  } catch (reason) { if (request === version) error.value = reason instanceof Error ? reason.message : '照片读取失败，请重试。' }
  finally { if (request === version) loading.value = false }
}
const locationMedia = computed<FlightReviewMedia | undefined>(() => {
  const photo = selected.value
  if (!photo) return undefined
  const longitude = photo.longitude, latitude = photo.latitude
  const valid = typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180 && typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 90 && (longitude !== 0 || latitude !== 0)
  return { id: String(photo.mediaId), taskId: '', fileName: photo.fileName || '监测照片', type: 'image', thumbnailUrl: '', originalUrl: '', localFileUrl: '', shootTime: photo.shootTime || '', longitude: valid ? longitude : undefined, latitude: valid ? latitude : undefined }
})
function zoom(event: WheelEvent) {
  if (!image.value) return
  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const next = Math.max(1, Math.min(8, scale.value * (event.deltaY < 0 ? 1.15 : 1 / 1.15)))
  const px = event.clientX - rect.left - rect.width / 2, py = event.clientY - rect.top - rect.height / 2
  x.value = px - (px - x.value) * next / scale.value; y.value = py - (py - y.value) * next / scale.value; scale.value = next
  if (next === 1) reset()
}
function down(event: PointerEvent) { if (scale.value <= 1 || event.button !== 0) return; pointer = event.pointerId; dragging.value = true; dragX = event.clientX; dragY = event.clientY; originX = x.value; originY = y.value; (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId) }
function move(event: PointerEvent) { if (dragging.value && pointer === event.pointerId) { x.value = originX + event.clientX - dragX; y.value = originY + event.clientY - dragY } }
function up(event: PointerEvent) { if (pointer === event.pointerId) { dragging.value = false; pointer = undefined } }
function key(event: KeyboardEvent) { if (event.key === 'Escape' && selected.value) close() }
window.addEventListener('keydown', key)
onBeforeUnmount(() => { close(); window.removeEventListener('keydown', key) })
</script>

<template>
  <div class="photos">
    <button v-for="photo in photos" :key="photo.mediaId" type="button" class="photo" @click="open(photo)">
      <span class="thumbnail"><img v-if="!failedThumbs[String(photo.mediaId)]" :src="thumbUrl(photo.mediaId)" alt="监测照片缩略图" loading="lazy" @error="failedThumbs[String(photo.mediaId)] = true" /><span v-else>暂无缩略图<br />点击查看原图</span></span>
      <small>{{ photo.shootTime?.replace('T', ' ') || '拍摄时间未知' }}</small>
    </button>
  </div>
  <Teleport to="body"><div v-if="selected" class="preview" role="dialog" aria-modal="true" aria-label="监测照片预览" @click.self="close" @wheel="zoom" @pointermove="move" @pointerup="up" @pointercancel="up" @dblclick.self="reset">
    <button class="close" type="button" aria-label="关闭照片预览" @click="close">×</button>
    <p v-if="loading" role="status">正在读取原图…</p>
    <div v-else-if="error" class="preview-error" role="alert"><p>{{ error }}</p><button type="button" @click="open(selected)">重试</button></div>
    <img v-else-if="image" :src="image" :alt="selected.fileName || '监测照片'" :style="{ transform: `translate(${x}px, ${y}px) scale(${scale})`, cursor: scale > 1 ? (dragging ? 'grabbing' : 'grab') : 'default' }" draggable="false" @pointerdown="down" @dblclick.stop="reset" />
    <PhotoLocationControl v-if="locationMedia" :key="locationMedia.id" :media="locationMedia" fullscreen />
    <footer>{{ selected.fileName || '监测照片' }}　{{ selected.shootTime?.replace('T', ' ') || '拍摄时间未知' }}<small>滚轮缩放　拖拽平移　双击复位　Esc 退出</small><small v-if="locationMedia?.longitude === undefined">暂无拍摄坐标</small></footer>
  </div></Teleport>
</template>

<style scoped>
.photos{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.photo{display:grid;gap:4px;width:110px;padding:0;border:0;color:#6d8a98;background:transparent;text-align:left;font:inherit;font-size:11px;cursor:pointer}.thumbnail{display:grid;width:110px;height:80px;place-items:center;overflow:hidden;border-radius:4px;background:#eaf1f4;color:#829ba6;text-align:center;line-height:1.6}.thumbnail img{width:100%;height:100%;object-fit:cover}.photo small{font-size:11px;white-space:nowrap}.preview{position:fixed;z-index:4000;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:55px;background:rgba(0,12,22,.94);color:#def2f5}.preview>img{max-width:100%;max-height:100%;object-fit:contain;user-select:none;touch-action:none}.close{position:absolute;z-index:10;top:20px;right:25px;width:38px;height:38px;border:1px solid #558193;border-radius:6px;background:#15394f;color:#fff;font-size:26px;cursor:pointer}.preview-error{text-align:center}.preview-error button{padding:7px 14px;border:1px solid #558193;border-radius:4px;color:white;background:#15394f;cursor:pointer}.preview footer{position:absolute;bottom:18px;left:20px;right:20px;text-align:center;font-size:13px;pointer-events:none}.preview footer small{display:block;margin-top:5px;color:#9bb9c5}
</style>
