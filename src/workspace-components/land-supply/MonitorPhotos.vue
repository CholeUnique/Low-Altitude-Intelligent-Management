<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import type { MonitorPhoto } from '@/api/monitor'
import type { FlightReviewMedia } from '@/api/flight-review'
import { getMatchedUavMediaImage } from '@/api/uav-media-match'
import PhotoLocationControl from '@/workspace-components/spot-identification/PhotoLocationControl.vue'

const props = defineProps<{ photos: MonitorPhoto[]; token: string; showPageJump?: boolean }>()
const emit = defineEmits<{ 'thumbnails-settled': [] }>()
const selected = ref<MonitorPhoto>(), image = ref(''), error = ref(''), loading = ref(false)
const failedThumbs = ref<Record<string, boolean>>({})
const thumbnails = ref<Record<string, string>>({})
const page = ref(1)
const photosContainer = ref<HTMLElement>()
const pageSize = ref(6)
const pageCount = computed(() => Math.max(1, Math.ceil(props.photos.length / pageSize.value)))
const jumpTarget = ref<number | ''>('')
const canJump = computed(() => typeof jumpTarget.value === 'number' && Number.isInteger(jumpTarget.value)
  && jumpTarget.value >= 1 && jumpTarget.value <= pageCount.value)
function jumpToPage() {
  if (!canJump.value) return
  page.value = Number(jumpTarget.value)
  jumpTarget.value = ''
}
watch([page, pageSize, () => props.photos], () => { jumpTarget.value = '' })
const visiblePhotos = computed(() => props.photos.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
const selectedIndex = computed(() => selected.value ? props.photos.findIndex(photo => toRaw(photo) === toRaw(selected.value)) : -1)
let sizeObserver: ResizeObserver | undefined
function photosPerRow(width: number) {
  return Math.max(1, Math.min(30, Math.floor((width + 8) / 108)))
}
onMounted(() => {
  if (!photosContainer.value) return
  sizeObserver = new ResizeObserver(entries => {
    const width = entries[0]?.contentRect.width ?? 0
    if (width <= 0) return
    const next = photosPerRow(width)
    if (next === pageSize.value) return
    const firstIndex = (page.value - 1) * pageSize.value
    pageSize.value = next
    page.value = Math.floor(firstIndex / next) + 1
  })
  sizeObserver.observe(photosContainer.value)
})
let thumbnailVersion = 0
let thumbnailController: AbortController | undefined
function clearThumbnails() {
  thumbnailVersion++
  thumbnailController?.abort()
  thumbnailController = undefined
  Object.values(thumbnails.value).forEach(url => URL.revokeObjectURL(url))
  thumbnails.value = {}
  failedThumbs.value = {}
}
async function loadThumbnails() {
  clearThumbnails()
  const request = thumbnailVersion
  const abort = new AbortController()
  thumbnailController = abort
  for (const photo of visiblePhotos.value) {
    const id = String(photo.mediaId)
    try {
      const response = await fetch(thumbUrl(id), { signal: abort.signal })
      if (!response.ok) throw new Error('缩略图读取失败')
      const blob = await response.blob()
      if (request !== thumbnailVersion) return
      if (typeof createImageBitmap !== 'function') {
        thumbnails.value = { ...thumbnails.value, [id]: URL.createObjectURL(blob) }
        continue
      }
      // 限制交给页面绘制的图片尺寸，避免高分辨率素材占用大量图形资源。
      const bitmap = await createImageBitmap(blob, { resizeWidth: 220, resizeQuality: 'high' })
      if (request !== thumbnailVersion) { bitmap.close(); return }
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width; canvas.height = bitmap.height
      const context = canvas.getContext('2d')
      if (!context) { bitmap.close(); throw new Error('缩略图处理失败') }
      context.drawImage(bitmap, 0, 0); bitmap.close()
      const smallBlob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .85))
      if (!smallBlob) throw new Error('缩略图处理失败')
      if (request !== thumbnailVersion) return
      thumbnails.value = { ...thumbnails.value, [id]: URL.createObjectURL(smallBlob) }
    } catch {
      if (request !== thumbnailVersion || abort.signal.aborted) return
      failedThumbs.value = { ...failedThumbs.value, [id]: true }
    }
  }
  if (request === thumbnailVersion && !abort.signal.aborted) emit('thumbnails-settled')
}
watch(() => props.photos, () => { page.value = 1; close() })
watch(visiblePhotos, () => { void loadThumbnails() }, { immediate: true })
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
function navigatePhoto(offset: number) {
  const index = selectedIndex.value + offset
  const photo = props.photos[index]
  if (!selected.value || index < 0 || !photo) return
  page.value = Math.floor(index / pageSize.value) + 1
  void open(photo)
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
function key(event: KeyboardEvent) {
  if (!selected.value) return
  if (event.key === 'Escape') close()
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    navigatePhoto(event.key === 'ArrowLeft' ? -1 : 1)
  }
}
window.addEventListener('keydown', key)
onBeforeUnmount(() => { sizeObserver?.disconnect(); clearThumbnails(); close(); window.removeEventListener('keydown', key) })
</script>

<template>
  <div ref="photosContainer" class="photos">
    <button v-for="photo in visiblePhotos" :key="`${page}-${photo.mediaId}`" type="button" class="photo" @click="open(photo)">
      <span class="thumbnail"><img v-if="thumbnails[String(photo.mediaId)]" :src="thumbnails[String(photo.mediaId)]" alt="监测照片缩略图" decoding="async" /><span v-else-if="failedThumbs[String(photo.mediaId)]">暂无缩略图<br />点击查看原图</span><span v-else>加载中…</span></span>
      <small>{{ photo.shootTime?.replace('T', ' ') || '拍摄时间未知' }}</small>
    </button>
  </div>
  <nav v-if="photos.length" class="photo-pages" :class="{ 'with-jump': showPageJump }" aria-label="监测照片分页">
    <span class="page-record-count">共 <b>{{ photos.length }}</b> 条记录　每页显示 <b>{{ pageSize }}</b> 条</span>
    <span aria-live="polite">{{ showPageJump ? page + ' / ' + pageCount : '第 ' + page + ' / ' + pageCount + ' 页' }}</span>
    <div class="photo-page-actions">
      <button type="button" :disabled="page <= 1" @click="page--">上一页</button>
      <button type="button" :disabled="page >= pageCount" @click="page++">下一页</button>
      <form v-if="showPageJump" @submit.prevent="jumpToPage">
        <input v-model.number="jumpTarget" type="number" inputmode="numeric" min="1" :max="pageCount"
          required placeholder="页码" :aria-label="'跳转页码，1 至 ' + pageCount + ' 页'" />
        <button type="submit" :disabled="!canJump">跳转</button>
      </form>
    </div>
  </nav>
  <Teleport to="body"><div v-if="selected" class="preview" role="dialog" aria-modal="true" aria-label="监测照片预览" @click.self="close" @wheel="zoom" @pointermove="move" @pointerup="up" @pointercancel="up" @dblclick.self="reset">
    <button class="close" type="button" aria-label="关闭照片预览" @click="close">×</button>
    <button class="preview-nav preview-nav--previous" type="button" aria-label="上一张照片" :disabled="selectedIndex <= 0" @click="navigatePhoto(-1)">‹</button>
    <button class="preview-nav preview-nav--next" type="button" aria-label="下一张照片" :disabled="selectedIndex < 0 || selectedIndex >= photos.length - 1" @click="navigatePhoto(1)">›</button>
    <p v-if="loading" role="status">正在读取原图…</p>
    <div v-else-if="error" class="preview-error" role="alert"><p>{{ error }}</p><button type="button" @click="open(selected)">重试</button></div>
    <img v-else-if="image" :src="image" :alt="selected.fileName || '监测照片'" :style="{ transform: `translate(${x}px, ${y}px) scale(${scale})`, cursor: scale > 1 ? (dragging ? 'grabbing' : 'grab') : 'default' }" draggable="false" @pointerdown="down" @dblclick.stop="reset" />
    <PhotoLocationControl v-if="locationMedia" :key="locationMedia.id" :media="locationMedia" fullscreen />
    <footer>{{ selected.fileName || '监测照片' }}　{{ selected.shootTime?.replace('T', ' ') || '拍摄时间未知' }}　{{ selectedIndex + 1 }} / {{ photos.length }}<small>滚轮缩放　拖拽平移　方向键切换　双击复位　Esc 退出</small><small v-if="locationMedia?.longitude === undefined">暂无拍摄坐标</small></footer>
  </div></Teleport>
</template>

<style scoped>
.photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,100px),1fr));gap:8px;margin-top:12px}.photo{display:grid;gap:4px;min-width:0;padding:0;border:0;color:#6d8a98;background:transparent;text-align:left;font:inherit;font-size:11px;cursor:pointer}.thumbnail{display:grid;width:100%;height:80px;place-items:center;overflow:hidden;border-radius:4px;background:#eaf1f4;color:#829ba6;text-align:center;line-height:1.6}.thumbnail img{width:100%;height:100%;object-fit:cover}.photo small{font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.preview{position:fixed;z-index:4000;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:55px;background:rgba(0,12,22,.94);color:#def2f5}.preview>img{max-width:100%;max-height:100%;object-fit:contain;user-select:none;touch-action:none}.close{position:absolute;z-index:10;top:20px;right:25px;width:38px;height:38px;border:1px solid #558193;border-radius:6px;background:#15394f;color:#fff;font-size:26px;cursor:pointer}.preview-error{text-align:center}.preview-error button{padding:7px 14px;border:1px solid #558193;border-radius:4px;color:white;background:#15394f;cursor:pointer}.preview footer{position:absolute;bottom:18px;left:20px;right:20px;text-align:center;font-size:13px;pointer-events:none}.preview footer small{display:block;margin-top:5px;color:#9bb9c5}
</style>
<style scoped>
.photo-pages{display:flex;align-items:center;gap:4px;flex-wrap:nowrap;margin-top:10px;color:#91b6c7;font-size:10px;white-space:nowrap}.photo-pages:not(.with-jump) span{flex:1 1 auto;min-width:0}.photo-pages button{flex:none;padding:3px 5px;border:1px solid #54889c;border-radius:4px;color:#cceaf4;background:#16445a;font-size:10px;white-space:nowrap;cursor:pointer}.photo-pages button:disabled{opacity:.45;cursor:default}
.photo-page-actions,.photo-page-actions form { display:flex; align-items:center; gap:4px; }
.photo-pages.with-jump { flex-wrap:wrap; justify-content:space-between; row-gap:7px; font-size:12px; }
.with-jump .photo-page-actions { flex:1 0 100%; flex-wrap:wrap; gap:6px; }
.with-jump button { height:28px; padding:0 6px; font-size:12px; }
.with-jump button:enabled:hover { border-color:var(--ui-accent); background:var(--ui-selected); }
.photo-page-actions form { margin:0 0 0 auto; }
.photo-page-actions input {
  box-sizing:border-box; width:50px; height:28px; padding:0 3px; appearance:textfield;
  border:1px solid var(--ui-border); border-radius:5px; text-align:center;
  background:var(--ui-input); color:var(--ui-body); font-size:12px;
}
.photo-page-actions input::-webkit-inner-spin-button { appearance:none; }
.photo-page-actions input:focus-visible { outline:1px solid var(--ui-accent); }
.preview-nav{position:absolute;z-index:10;top:50%;transform:translateY(-50%);width:46px;height:72px;border:1px solid #558193;border-radius:6px;background:#15394fcc;color:#fff;font-size:42px;line-height:1;cursor:pointer}.preview-nav--previous{left:18px}.preview-nav--next{right:18px}.preview-nav:disabled{opacity:.35;cursor:default}
</style>
