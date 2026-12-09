<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { viewWorkflowFile, type WorkflowFile } from '@/api/task-workflow'
import ReviewPhotoViewport from '@/workspace-components/non-grain/ReviewPhotoViewport.vue'

const props = defineProps<{ files: WorkflowFile[]; deptId?: string }>()
const urls = ref<Record<string, string>>({}), failures = ref<Record<string, string>>({}), previewId = ref(''), downloading = ref('')
let version = 0
function isImage(file: WorkflowFile) { return /^(jpe?g|png|gif|webp|bmp)$/i.test(file.fileExt || file.fileName.split('.').pop() || '') }
function clear() { previewId.value = ''; Object.values(urls.value).forEach(url => URL.revokeObjectURL(url)); urls.value = {}; failures.value = {} }
const previewFiles = computed(() => props.files.filter(file => isImage(file) && urls.value[file.id]))
const previewIndex = computed(() => previewFiles.value.findIndex(file => file.id === previewId.value))
function switchPhoto(offset: number) { const target = previewFiles.value[previewIndex.value + offset]; if (target) previewId.value = target.id }
function keydown(event: KeyboardEvent) { if (!previewId.value) return; if (event.key === 'Escape') { event.stopPropagation(); previewId.value = '' } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); event.stopPropagation(); switchPhoto(event.key === 'ArrowLeft' ? -1 : 1) } }
function imageError(id: string) { if (urls.value[id]) URL.revokeObjectURL(urls.value[id]); delete urls.value[id]; failures.value[id] = '图片无法显示。' }
onMounted(() => window.addEventListener('keydown', keydown))
watch(() => [props.files, props.deptId] as const, async ([files, deptId]) => {
  const request = ++version
  clear()
  await Promise.all(files.filter(isImage).map(async file => {
    try {
      const blob = await viewWorkflowFile(file.id, deptId)
      if (!blob.type.startsWith('image/')) throw new Error('返回的附件不是图片类型。')
      if (request === version) urls.value[file.id] = URL.createObjectURL(blob)
    } catch (error) { if (request === version) failures.value[file.id] = error instanceof Error ? error.message : '图片读取失败。' }
  }))
}, { immediate: true })
async function download(file: WorkflowFile) {
  if (downloading.value) return
  downloading.value = file.id; failures.value[file.id] = ''
  try {
    const blob = await viewWorkflowFile(file.id, props.deptId)
    const url = URL.createObjectURL(blob), link = document.createElement('a')
    link.href = url; link.download = file.fileName; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) { failures.value[file.id] = error instanceof Error ? error.message : '附件读取失败。' }
  finally { downloading.value = '' }
}
onBeforeUnmount(() => { version++; window.removeEventListener('keydown', keydown); clear() })
</script>

<template>
  <div class="field-materials">
    <div v-if="files.length" class="material-grid"><div v-for="file in files" :key="file.id" class="material-item">
      <button v-if="isImage(file) && urls[file.id]" type="button" class="material-image" :title="`全屏查看 ${file.fileName}`" @click="previewId = file.id"><img :src="urls[file.id]" :alt="file.fileName" @error="imageError(file.id)" /></button>
      <span v-else-if="isImage(file)" class="material-state">{{ failures[file.id] ? '图片读取失败' : '图片加载中…' }}</span>
      <button v-else type="button" class="material-download" :disabled="!!downloading" @click="download(file)">{{ downloading === file.id ? '读取中…' : '下载附件' }}</button>
      <span class="material-name" :title="file.fileName">{{ file.fileName }}</span><small>附件 ID：{{ file.id }}</small>
      <small v-if="failures[file.id]" class="material-error" role="alert">{{ failures[file.id] }}</small>
    </div></div><p v-else>实地采集节点未返回附件。</p>
    <Teleport to="body"><div v-if="previewId && urls[previewId]" class="photo-fullscreen" role="dialog" aria-modal="true" aria-label="实地采集图片全屏预览"><div class="photo-stage"><ReviewPhotoViewport :src="urls[previewId] || ''" :alt="previewFiles[previewIndex]?.fileName || '现场照片'" fit="contain" /></div><button type="button" class="photo-close" aria-label="关闭全屏预览" @click="previewId = ''">×</button><button v-if="previewFiles.length > 1" type="button" class="photo-nav photo-prev" :disabled="previewIndex <= 0" aria-label="上一张" @click="switchPhoto(-1)">‹</button><button v-if="previewFiles.length > 1" type="button" class="photo-nav photo-next" :disabled="previewIndex >= previewFiles.length - 1" aria-label="下一张" @click="switchPhoto(1)">›</button><p class="photo-caption">{{ previewFiles[previewIndex]?.fileName }} · {{ previewIndex + 1 }} / {{ previewFiles.length }}　滚轮缩放 · 拖动平移 · 双击复位</p></div></Teleport>
  </div>
</template>

<style scoped>
.material-grid{display:flex;flex-wrap:wrap;gap:12px}.material-item{width:150px;min-width:0}.material-image{display:block;width:150px;height:100px;padding:0;border:1px solid #cbdce6;border-radius:4px;overflow:hidden;background:#edf4f7;cursor:zoom-in}.material-image img{width:100%;height:100%;object-fit:cover}.material-state{display:grid;place-items:center;height:100px;background:#eef4f7;color:#698596;font-size:12px}.material-download{padding:8px;border:1px solid #b9d4e1;border-radius:4px;background:#eff8fc;color:#276984;cursor:pointer}.material-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;margin-top:5px}.material-item small{display:block;color:#718a9a;font-size:11px}.material-item .material-error{color:#a73737;word-break:break-all}.photo-fullscreen{position:fixed;z-index:3000;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:56px 24px 24px;box-sizing:border-box;background:#020a10ed;color:#fff}.photo-fullscreen img{max-width:100%;max-height:calc(100% - 40px);object-fit:contain}.photo-close{position:absolute;top:18px;right:22px;width:40px;height:40px;border:1px solid #7899ad;border-radius:5px;background:#102b3c;color:#fff;font-size:28px;cursor:pointer}
</style>
<style scoped>
.photo-stage{position:absolute;inset:60px 76px 56px}.photo-stage :deep(.review-photo-viewport){background:#020a10}.photo-close,.photo-nav,.photo-caption{z-index:1}.photo-nav{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:64px;border:1px solid #7899ad;border-radius:5px;background:#102b3cbb;color:#fff;font-size:38px;cursor:pointer}.photo-nav:disabled{opacity:.35;cursor:default}.photo-prev{left:18px}.photo-next{right:18px}.photo-caption{position:absolute;bottom:12px;left:70px;right:70px;margin:0;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;pointer-events:none}@media(max-width:700px){.photo-stage{inset:60px 48px 56px}.photo-nav{width:34px}.photo-prev{left:6px}.photo-next{right:6px}}
</style>
