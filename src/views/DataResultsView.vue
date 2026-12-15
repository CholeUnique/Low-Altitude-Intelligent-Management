<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import FilterActions from '@/components/FilterActions.vue'
import CollectionPhotoMap from '@/components/collection/CollectionPhotoMap.vue'
import { useUserStore } from '@/stores/user'
import { collectionMapScope, readCollectionMapCache, writeCollectionMapCache, clearCollectionMapCache, type CollectionMapView } from '@/utils/collection-map-cache'
import { captureTime } from '@/utils/collection-photo-map'
import { getFlightTaskMedia, getUavFlightTaskOptions, getUavMediaSummary, type UavFlightTaskOption } from '@/api/patrol'
import { createCollectionMediaPager, type CollectionMediaEntry, type CollectionMediaFilter } from '@/utils/collection-media-pager'
import type { FlightReviewMedia } from '@/api/flight-review'
import { flightReviewFileApiPath } from '@/api/flight-review'
import { apiClient, isMockMode } from '@/api/client'
import { prepareTranscodedVideo, originalVideoUrl, type VideoPreparationState } from '@/utils/video-transcode'
import type { LiveMediaItem } from '@/mocks/patrol-live'
import SharedVideoPlayer from '@/workspace-components/spot-identification/SharedVideoPlayer.vue'
import PhotoLocationControl from '@/workspace-components/spot-identification/PhotoLocationControl.vue'

const SrtInfoDialog = defineAsyncComponent(() => import('@/workspace-components/spot-identification/SrtInfoDialog.vue'))

type DataTab = 'collection' | 'recognition'

const props = withDefaults(defineProps<{ embedded?: boolean; activeTab?: DataTab }>(), { embedded: false, activeTab: 'collection' })
const user=useUserStore()
const mapView=ref<CollectionMapView>()
let cacheScope='',restoringCache=false,cacheTime=0
let autoMapTimer:ReturnType<typeof setTimeout>|undefined
let previousViewport=''
const keyword = ref('')
const mediaTypeFilter = ref('')
const taskFilter = ref('')
const timeFilter = ref('')
const deviceFilter = ref('')
const statusFilter = ref('')
const draftFilters = reactive({ keyword: '', mediaTypeFilter: '', taskFilter: '', timeFilter: '', deviceFilter: '', statusFilter: '' })
function applyFilters() { keyword.value = draftFilters.keyword; mediaTypeFilter.value = draftFilters.mediaTypeFilter; taskFilter.value = draftFilters.taskFilter; timeFilter.value = draftFilters.timeFilter; deviceFilter.value = draftFilters.deviceFilter; statusFilter.value = draftFilters.statusFilter; currentPage.value = 1 }
function resetFilters() { Object.assign(draftFilters, { keyword: '', mediaTypeFilter: '', taskFilter: '', timeFilter: '', deviceFilter: '', statusFilter: '' }); applyFilters() }
const loading = ref(false)
const mediaScanLoading = ref(false)
const summaryError = ref('')
const error = ref('')
const tasks = ref<UavFlightTaskOption[]>([])
const total = ref(0)
const mediaSummaryTotal = ref<number>()
const photoSummaryTotal = ref<number>(),videoSummaryTotal = ref<number>()
const filteredMedia = shallowRef<CollectionMediaEntry[]>([])
const inventoryEntries=shallowRef<CollectionMediaEntry[]>([]),inventoryReady=ref(false),inventoryLoading=ref(false)
/** 索引数量与素材统计不一致时的提示；不阻断页面。 */
const inventoryCountNotice = ref('')
let inventoryController:AbortController|undefined
let inventoryFingerprint=''
const hasMoreMedia = ref(true)
const mediaCacheVersion = ref(0)
const currentPage = ref(1)
const pageSize = ref(40)
const previewMedia = ref<LiveMediaItem>()
const previewTask = ref<UavFlightTaskOption>()
const previewItems = ref<CollectionMediaEntry[]>([])
const videoPlayer = ref<InstanceType<typeof SharedVideoPlayer>>()
const videoPlayerVersion = ref(0)
const srtContext = shallowRef<{ planName: string; media: FlightReviewMedia }>()
const previewIndex = ref(-1)
const previewScale = ref(1)
const previewOffsetX = ref(0)
const previewOffsetY = ref(0)
const previewDragging = ref(false)
const previewSwitching = ref(false)
const previewNotice = ref('')
const videoPlaybackUrl = ref('')
const videoTranscodeProgress = ref<number>()
const videoTranscodeError = ref('')
const videoPreparation = ref<VideoPreparationState>()
const videoOriginalUrl = ref('')
const videoPlaybackSource = ref<'original' | 'transcoded'>()
let videoFallbackAttempted = false
const videoLoadingText = computed(() => {
  if (videoPlaybackUrl.value) return '正在读取视频…'
  const prefix = videoFallbackAttempted ? '兼容视频暂时无法播放，正在重新准备' : '正在准备转码视频'
  if (videoPreparation.value?.status === 'PENDING') return `${prefix}（等待后端处理）`
  if (videoPreparation.value?.status === 'RUNNING' && !videoOriginalUrl.value && !videoPreparation.value.sourceCodec && (videoTranscodeProgress.value === undefined || videoTranscodeProgress.value === 0)) return '后端尚未提供可播放文件，正在等待处理结果…'
  if (videoPreparation.value?.status === 'RUNNING') return videoTranscodeProgress.value === undefined ? `${prefix}（后端处理中，暂未提供进度）` : `${prefix} · 转码 ${videoTranscodeProgress.value}%`
  return `${prefix}…`
})
let videoTranscodeAbort: AbortController | undefined
const videoPlaybackReady = ref(false)
const videoPlaybackFailed = ref(false)
const videoFailureReason = ref<'timeout' | 'unsupported' | ''>('')
let previewPointerId: number | undefined
let previewDragStartX = 0
let previewDragStartY = 0
let previewDragOriginX = 0
let previewDragOriginY = 0
let videoLoadTimer: number | undefined
let loadVersion = 0
let queryVersion = 0
let previewVersion = 0
let filterTimer: ReturnType<typeof setTimeout> | undefined
let pager: ReturnType<typeof createCollectionMediaPager> | undefined
let previewFilter: CollectionMediaFilter | undefined

const deviceOptions = computed(() => [...new Map(tasks.value.filter(item => item.droneSn).map(item => [item.droneSn!, { sn: item.droneSn!, name: item.deviceName }] as const)).values()])
const taskOptions = computed(() => [...new Map(tasks.value.map((item) => [item.id, item.name])).entries()])
function currentFilter(): CollectionMediaFilter {
  const query = keyword.value.trim().toLowerCase()
  const cutoff = timeFilter.value ? Date.now() - Number(timeFilter.value) * 86400000 : 0
  const selectedTask = taskFilter.value
  const selectedDevice = deviceFilter.value
  const selectedType = mediaTypeFilter.value
  return {
    droneSn: selectedDevice || undefined,
    mediaType: selectedType === 'video' ? 'VIDEO' : selectedType === 'image' ? 'PHOTO' : undefined,
    task: task => !selectedTask || task.id === selectedTask,
    media: (media, task) => {
      if (selectedType === 'image' ? !isPhotoMedia(media) : selectedType === 'video' ? !isVideoMedia(media) : !isAerialMedia(media)) return false
      const taskMatches = `${task.name}${task.waylineName}${task.deviceName}${task.id}`.toLowerCase().includes(query)
      if (query && !taskMatches && !media.name.toLowerCase().includes(query)) return false
      return !cutoff || mediaTimestamp(media, task) >= cutoff
    },
  }
}
const deviceCount = computed(() => deviceOptions.value.length)
const mapSummaryTotal=computed(()=>{
  // A department total cannot be relabelled as a keyword/task/date subset count.
  if(keyword.value||taskFilter.value||timeFilter.value||deviceFilter.value||statusFilter.value)return hasMoreMedia.value?undefined:filteredMedia.value.length
  return mediaTypeFilter.value==='image'?photoSummaryTotal.value:mediaTypeFilter.value==='video'?videoSummaryTotal.value:mediaSummaryTotal.value
})
const previewImageStyle = computed(() => ({
  transform: `translate3d(${previewOffsetX.value}px, ${previewOffsetY.value}px, 0) scale(${previewScale.value})`,
}))
const previewReviewMedia = computed(() => previewMedia.value && previewTask.value ? toReviewMedia(previewMedia.value, previewTask.value) : undefined)
const previewTaskMedia = computed(() => previewTask.value ? taskReviewMedia(previewTask.value) : [])

function toReviewMedia(media: LiveMediaItem, task: UavFlightTaskOption): FlightReviewMedia {
  return { id: media.id, taskId: task.id, fileName: media.name, type: isVideoMedia(media) ? 'video' : media.mediaType || 'image',
    thumbnailUrl: media.thumbnail, originalUrl: media.originalUrl || '', localFileUrl: media.localFileUrl || '', transcodeStatus: media.transcodeStatus, transcodeFileUrl: media.transcodeFileUrl, shootTime: media.capturedAt,
    downloadStatus: media.downloadStatus, fileCleaned: media.fileCleaned,
    longitude: media.longitude, latitude: media.latitude }
}
function taskReviewMedia(task: UavFlightTaskOption) {
  void mediaCacheVersion.value
  if(inventoryReady.value)return inventoryEntries.value.filter(entry=>entry.task.id===task.id).map(entry=>toReviewMedia(entry.media,entry.task))
  return (pager?.taskMedia(task.id, previewFilter?.droneSn, previewFilter?.mediaType) || []).map(media => toReviewMedia(media, task))
}
function openSrtInfo(media: LiveMediaItem, task: UavFlightTaskOption) {
  if (!isVideoMedia(media)) return
  videoPlayer.value?.pause()
  srtContext.value = { planName: task.name, media: toReviewMedia(media, task) }
}
function mediaExtension(media: LiveMediaItem) {
  const name = media.name.split(/[?#]/)[0]?.trim() || ''
  return name.match(/\.([^.]+)$/)?.[1]?.toUpperCase() || ''
}
function isVideoMedia(media: LiveMediaItem) {
  const declaredType = String(media.mediaType || '').toUpperCase()
  return declaredType === '10' || ['MP4', 'MOV', 'M4V', 'AVI', 'MKV', 'WEBM'].includes(mediaExtension(media)) || declaredType.includes('VIDEO')
}
function isPhotoMedia(media: LiveMediaItem) {
  if (isVideoMedia(media)) return false
  const extension = mediaExtension(media)
  if (extension) return ['JPG', 'JPEG', 'PNG', 'WEBP', 'BMP', 'TIF', 'TIFF', 'HEIC', 'HEIF'].includes(extension)
  const type = String(media.mediaType || '').trim().toUpperCase()
  return type === 'PHOTO' || type === 'IMAGE' || type.startsWith('IMAGE/')
}
function isAerialMedia(media: LiveMediaItem) {
  return isVideoMedia(media) || isPhotoMedia(media)
}
async function loadSummary(version: number) {
  try {
    const summary = await getUavMediaSummary()
    if (version !== loadVersion) return
    if (summary.photoCount === undefined || summary.videoCount === undefined) throw new Error('素材统计暂未提供')
    mediaSummaryTotal.value = summary.photoCount + summary.videoCount
    photoSummaryTotal.value=summary.photoCount;videoSummaryTotal.value=summary.videoCount
    saveMapCache()
    if(tasks.value.length)void prepareInventory()
  } catch {
    if (version === loadVersion) summaryError.value = '素材统计暂时无法读取'
  }
}
function applyInventoryFilter(){
  const filter=currentFilter()
  filteredMedia.value=inventoryEntries.value.filter(entry=>filter.task(entry.task)&&(!filter.droneSn||entry.task.droneSn===filter.droneSn)&&filter.media(entry.media,entry.task))
  hasMoreMedia.value=false;mediaCacheVersion.value++
}
async function prepareInventory(){
  if(isMockMode()||!tasks.value.length||mediaSummaryTotal.value===undefined)return
  const fingerprint=JSON.stringify([cacheScope,mediaSummaryTotal.value,tasks.value.map(task=>[task.id,task.status,task.createTime])])
  if(fingerprint===inventoryFingerprint&&(inventoryLoading.value||inventoryReady.value))return
  inventoryController?.abort()
  const controller=new AbortController(),version=loadVersion,scope=cacheScope
  inventoryController=controller;inventoryFingerprint=fingerprint;inventoryLoading.value=true;inventoryReady.value=false
  clearTimeout(autoMapTimer)
  try{
    const {loadCollectionInventory}=await import('@/utils/collection-inventory')
    const entries=await loadCollectionInventory({scope,tasks:tasks.value,total:mediaSummaryTotal.value,signal:controller.signal,request:getFlightTaskMedia})
    if(controller.signal.aborted||version!==loadVersion||scope!==cacheScope)return
    // 索引来自“按任务逐个读取素材”，统计来自 media-summary，两者口径本就不同：
    // 统计不含 other 类型；任务分页按部门级联排除；已清理/未下载素材在两边处理也不同。
    // 因此数量不一致只作为提示，不能阻断整页——索引本身已通过分页完整性校验。
    const aerial=entries.filter(entry=>isAerialMedia(entry.media))
    inventoryCountNotice.value=aerial.length===mediaSummaryTotal.value
      ? ''
      : `位置索引 ${aerial.length} 项与素材统计 ${mediaSummaryTotal.value} 项不一致（任务排除范围或素材类型口径不同），地图按已读取的 ${aerial.length} 项索引展示。`
    inventoryEntries.value=entries.sort((a,b)=>captureTime(b)-captureTime(a))
    inventoryReady.value=true;queryVersion++;mediaScanLoading.value=false;clearTimeout(autoMapTimer);error.value=''
    applyInventoryFilter();saveMapCache()
  }catch(reason){
    if(!controller.signal.aborted&&version===loadVersion)error.value=reason instanceof Error?reason.message:'完整成果位置索引读取失败'
    controller.abort()
  }finally{if(inventoryController===controller)inventoryLoading.value=false}
}
function saveMapCache(){
 if(!pager||!cacheScope||cacheScope!==collectionMapScope(apiClient.defaults.baseURL||'/api'))return
 // The complete metadata lives in IndexedDB. Session storage only holds a small
 // first-frame sample plus UI state, so saving a pan never serializes 70k records.
 writeCollectionMapCache(cacheScope,{time:cacheTime||Date.now(),tasks:tasks.value,total:total.value,summary:mediaSummaryTotal.value,photoCount:photoSummaryTotal.value,videoCount:videoSummaryTotal.value,entries:inventoryReady.value?filteredMedia.value.slice(0,200):filteredMedia.value,more:inventoryReady.value?true:hasMoreMedia.value,pager:inventoryReady.value?[]:pager.snapshot(),filters:{keyword:keyword.value,mediaTypeFilter:mediaTypeFilter.value,taskFilter:taskFilter.value,timeFilter:timeFilter.value,deviceFilter:deviceFilter.value,statusFilter:statusFilter.value},view:mapView.value})
}
function rememberMapView(view:CollectionMapView){
 mapView.value=view;saveMapCache()
 const viewport=`${view.zoom}:${view.center[0].toFixed(4)}:${view.center[1].toFixed(4)}`
 const moved=!!previousViewport&&previousViewport!==viewport;previousViewport=viewport
 if(!moved||view.zoom<14||!hasMoreMedia.value||mediaScanLoading.value||inventoryLoading.value||props.activeTab!=='collection')return
 clearTimeout(autoMapTimer)
 autoMapTimer=setTimeout(()=>{if(!mediaScanLoading.value&&hasMoreMedia.value&&props.activeTab==='collection')void scanCollectionMap()},350)
}
async function scanCollectionMap() {
 if(inventoryReady.value){applyInventoryFilter();return}
 if(inventoryFingerprint&&!inventoryLoading.value&&!inventoryReady.value&&!isMockMode())void prepareInventory()
 if(!pager||props.activeTab!=='collection'||mediaScanLoading.value)return
 const currentPager=pager,version=++queryVersion,filter=currentFilter(),scope=cacheScope
 mediaScanLoading.value=true;error.value=''
 try{
   const result=await currentPager.readUntil(filteredMedia.value.length+200,filter,()=>version===queryVersion&&scope===collectionMapScope(apiClient.defaults.baseURL||'/api')&&props.activeTab==='collection',undefined,2)
   if(result&&version===queryVersion){filteredMedia.value=[...result.entries].sort((a,b)=>captureTime(b)-captureTime(a));hasMoreMedia.value=result.hasMore;mediaCacheVersion.value++;cacheTime=Date.now();saveMapCache()}
 }catch(reason){if(version===queryVersion)error.value=reason instanceof Error?reason.message:'地图成果读取失败'}
 finally{if(version===queryVersion){mediaScanLoading.value=false
   // Empty bounded batches must continue automatically (e.g. tasks containing photos only
   // while VIDEO is selected). Stop on a match/error; never require a load-more button.
   if(!error.value&&(!inventoryLoading.value||mediaTypeFilter.value==='video')&&(!filteredMedia.value.length||mediaTypeFilter.value==='video')&&hasMoreMedia.value&&props.activeTab==='collection'){
     clearTimeout(autoMapTimer)
     autoMapTimer=setTimeout(()=>{if(version===queryVersion&&!mediaScanLoading.value)void scanCollectionMap()},350)
   }
 }}
}
function localMediaUrl(media: LiveMediaItem) {
  if (!media.localFileUrl) return ''
  try {
    const path = flightReviewFileApiPath(media.localFileUrl).split('?')[0]
    const base = new URL(apiClient.defaults.baseURL || '/api', window.location.origin)
    if (base.origin !== window.location.origin) return ''
    const url = new URL(`${base.pathname.replace(/\/$/, '')}${path}`, base.origin)
    const token = localStorage.getItem('access_token')
    if (token) url.searchParams.set('token', token)
    return url.href
  } catch { return '' }
}
function localThumbnailUrl(media: LiveMediaItem) {
  if (!media.localThumbnailUrl) return ''
  try {
    const path = new URL(media.localThumbnailUrl, window.location.origin).pathname.replace(/^\/api(?=\/v1\/uav\/media\/thumb\/)/, '')
    if (!/^\/v1\/uav\/media\/thumb\/[\w-]+\/?$/.test(path) || path.split('/').filter(Boolean).slice(-1)[0] !== media.id) return ''
    const base = new URL(apiClient.defaults.baseURL || '/api', window.location.origin)
    if (base.origin !== window.location.origin) return ''
    const url = new URL(`${base.pathname.replace(/\/$/, '')}${path}`, base.origin)
    const token = localStorage.getItem('access_token')
    if (token) url.searchParams.set('token', token)
    return url.href
  } catch { return '' }
}
function mediaSource(media: LiveMediaItem) { return localThumbnailUrl(media) || media.thumbnail || localMediaUrl(media) || media.originalUrl || '' }
function videoSource(media: LiveMediaItem) { return localMediaUrl(media) || media.originalUrl || '' }
function videoDownloadUrl(media: LiveMediaItem) {
  if (isMockMode()) return videoSource(media)
  return /^\d+$/.test(media.id) ? originalVideoUrl(media.id) : ''
}
/**
 * 后端本地副本状态提示：本地已可读取时不显示。
 * 用于点击下载前说明原片是否需要后端先补下载，避免只能靠 10201 兜底猜。
 */
function mediaCacheHint(media?: LiveMediaItem) {
  if (!media || media.localFileUrl) return ''
  if (media.fileCleaned === 1) return '后端本地文件已清理'
  if (media.downloadStatus === 1) return '后端正在缓存原文件'
  if (media.downloadStatus === 3) return '后端缓存原文件失败'
  if (media.downloadStatus === 0) return '后端尚未缓存原文件'
  return ''
}
function mediaTimestamp(media: LiveMediaItem, task: UavFlightTaskOption) {
  const captured = Date.parse((media.capturedAt || '').replace(' ', 'T'))
  if (Number.isFinite(captured)) return captured
  const created = Date.parse(task.createTime.replace(' ', 'T'))
  return Number.isFinite(created) ? created : 0
}
function resetPreviewTransform() {
  previewScale.value = 1
  previewOffsetX.value = 0
  previewOffsetY.value = 0
  previewDragging.value = false
  previewPointerId = undefined
}
function resetVideoPlayback() {
  videoPlayerVersion.value += 1
  videoTranscodeAbort?.abort()
  videoTranscodeAbort = undefined
  videoPlaybackUrl.value = ''
  videoTranscodeProgress.value = undefined
  videoTranscodeError.value = ''
  videoPreparation.value = undefined
  videoOriginalUrl.value = ''
  videoPlaybackSource.value = undefined
  videoFallbackAttempted = false
  window.clearTimeout(videoLoadTimer)
  videoPlaybackReady.value = false
  videoPlaybackFailed.value = false
  videoFailureReason.value = ''
}
function beginVideoPlaybackCheck() {
  window.clearTimeout(videoLoadTimer)
  videoLoadTimer = window.setTimeout(() => {
    if (videoPlaybackReady.value) return
    handleVideoFailure('timeout')
  }, 20_000)
}
async function startVideoPlayback(media: LiveMediaItem, forceTranscode = false) {
  videoTranscodeAbort?.abort()
  const controller = new AbortController()
  videoTranscodeAbort = controller
  try {
    const url = isMockMode() ? videoSource(media) : await prepareTranscodedVideo(media, controller.signal, progress => { if (!controller.signal.aborted) videoTranscodeProgress.value = progress }, forceTranscode, {
      onUpdate: state => { if (!controller.signal.aborted) { videoPreparation.value = state; videoTranscodeProgress.value = state.progress; videoOriginalUrl.value = state.originalUrl || videoOriginalUrl.value } },
      onSource: source => { if (!controller.signal.aborted) videoPlaybackSource.value = source },
    })
    if (controller.signal.aborted) return
    if (!url) throw new Error('后端未返回视频播放地址。')
    videoPlaybackUrl.value = url
    beginVideoPlaybackCheck()
  } catch (reason) {
    if (controller.signal.aborted) return
    videoTranscodeError.value = reason instanceof Error ? reason.message : '视频转码失败。'
    videoPlaybackFailed.value = true
  }
}
function openMedia(media: LiveMediaItem, task: UavFlightTaskOption, items: CollectionMediaEntry[]) {
  if (!media.originalUrl && !media.thumbnail && !media.localFileUrl && !media.transcodeFileUrl) return
  previewVersion++
  previewFilter = currentFilter()
  previewSwitching.value = false
  previewNotice.value = ''
  previewItems.value = items.filter(({ media: item }) => item.originalUrl || item.thumbnail || item.localFileUrl || item.transcodeFileUrl)
  previewIndex.value = previewItems.value.findIndex((item) => item.task.id === task.id && item.media.id === media.id)
  const entry = previewItems.value[previewIndex.value]
  previewMedia.value = entry?.media || media
  previewTask.value = entry?.task || task
  resetPreviewTransform()
  resetVideoPlayback()
  if (isVideoMedia(previewMedia.value)) void startVideoPlayback(previewMedia.value)
}
function closePreview() {
  previewVersion++
  previewSwitching.value = false
  previewNotice.value = ''
  previewFilter = undefined
  srtContext.value = undefined
  previewMedia.value = undefined
  previewTask.value = undefined
  previewItems.value = []
  previewIndex.value = -1
  resetPreviewTransform()
  resetVideoPlayback()
}
async function switchPreview(step: number) {
  if (!previewItems.value.length || previewSwitching.value) return
  const version = previewVersion
  const query = queryVersion
  const active = () => version === previewVersion && query === queryVersion
  let index = previewIndex.value + step
  if (index < 0) { previewNotice.value = '已经是第一条素材'; return }
  previewSwitching.value = true
  previewNotice.value = ''
  try {
    if(index >= previewItems.value.length && hasMoreMedia.value){previewNotice.value=mediaScanLoading.value?'更多成果正在读取，请稍后再切换':'尚有未读取成果，请返回地图重试读取';return}
    if (!active()) return
    const entry = previewItems.value[index]
    if (!entry) { previewNotice.value = '已经是最后一条可预览素材'; return }
    previewIndex.value = index
    previewMedia.value = entry.media
    previewTask.value = entry.task
    previewNotice.value = ''
    resetPreviewTransform()
    resetVideoPlayback()
    if (isVideoMedia(entry.media)) void startVideoPlayback(entry.media)
  } catch (reason) {
    if (active()) previewNotice.value = `${reason instanceof Error ? reason.message : '素材读取失败'}，请再次切换重试`
  } finally {
    if (version === previewVersion) previewSwitching.value = false
  }
}
watch(filteredMedia,entries=>{
  if(!previewMedia.value||!previewTask.value)return
  const key=`${previewTask.value.id}:${previewMedia.value.id}`
  const items=entries.filter(({media})=>media.originalUrl||media.thumbnail||media.localFileUrl||media.transcodeFileUrl)
  const index=items.findIndex(({media,task})=>`${task.id}:${media.id}`===key)
  if(index>=0){previewItems.value=items;previewIndex.value=index}
})
function markVideoReady() {
  window.clearTimeout(videoLoadTimer)
  videoPlaybackReady.value = true
  videoPlaybackFailed.value = false
  videoFailureReason.value = ''
}
function markVideoFailed() {
  handleVideoFailure('unsupported')
}
function handleVideoFailure(reason: 'timeout' | 'unsupported') {
  window.clearTimeout(videoLoadTimer)
  videoPlaybackReady.value = false
  if (!isMockMode() && videoPlaybackSource.value === 'original' && !videoFallbackAttempted && previewMedia.value) {
    videoFallbackAttempted = true
    videoPlayer.value?.pause()
    videoPlayerVersion.value++
    videoPlaybackUrl.value = ''
    videoTranscodeProgress.value = undefined
    videoPlaybackFailed.value = false
    videoFailureReason.value = ''
    void startVideoPlayback(previewMedia.value, true)
    return
  }
  videoPlaybackFailed.value = true
  videoFailureReason.value = reason
}
function retryVideoPlayback() {
  const forceTranscode = videoFallbackAttempted || videoPlaybackSource.value === 'transcoded'
  resetVideoPlayback()
  videoFallbackAttempted = forceTranscode
  if (previewMedia.value) void startVideoPlayback(previewMedia.value, forceTranscode)
}
function zoomPreview(event: WheelEvent) {
  if (!previewMedia.value || isVideoMedia(previewMedia.value)) return
  event.preventDefault()
  const oldScale = previewScale.value
  const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
  const nextScale = Math.min(8, Math.max(1, oldScale * factor))
  if (nextScale === oldScale) return
  const relativeX = event.clientX - window.innerWidth / 2
  const relativeY = event.clientY - window.innerHeight / 2
  previewOffsetX.value = relativeX - (relativeX - previewOffsetX.value) * (nextScale / oldScale)
  previewOffsetY.value = relativeY - (relativeY - previewOffsetY.value) * (nextScale / oldScale)
  previewScale.value = nextScale
  if (nextScale === 1) resetPreviewTransform()
}
function startPreviewDrag(event: PointerEvent) {
  if (previewScale.value <= 1 || event.button !== 0) return
  previewPointerId = event.pointerId
  previewDragging.value = true
  previewDragStartX = event.clientX
  previewDragStartY = event.clientY
  previewDragOriginX = previewOffsetX.value
  previewDragOriginY = previewOffsetY.value
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
function movePreviewDrag(event: PointerEvent) {
  if (!previewDragging.value || previewPointerId !== event.pointerId) return
  previewOffsetX.value = previewDragOriginX + event.clientX - previewDragStartX
  previewOffsetY.value = previewDragOriginY + event.clientY - previewDragStartY
}
function endPreviewDrag(event: PointerEvent) {
  if (previewPointerId !== event.pointerId) return
  previewDragging.value = false
  previewPointerId = undefined
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId)
}
function handlePreviewKey(event: KeyboardEvent) {
  if (srtContext.value) return
  if (!previewMedia.value) return
  if (event.key === 'Escape') closePreview()
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') switchPreview(-1)
  else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') switchPreview(1)
  else return
  event.preventDefault()
}
async function loadTasks(force=false) {
  const scope=collectionMapScope(apiClient.defaults.baseURL||'/api')
  if(scope!==cacheScope){inventoryController?.abort();inventoryFingerprint='';inventoryReady.value=false;inventoryLoading.value=false;inventoryEntries.value=[]}
  if(force)clearCollectionMapCache(scope)
  const cached=force?undefined:readCollectionMapCache(scope)
  cacheScope=scope
  if(cached){
    restoringCache=true
    closePreview();tasks.value=cached.tasks;total.value=cached.total;mediaSummaryTotal.value=cached.summary;filteredMedia.value=cached.entries;hasMoreMedia.value=cached.more;mapView.value=cached.view;cacheTime=cached.time
    photoSummaryTotal.value=cached.photoCount;videoSummaryTotal.value=cached.videoCount
    pager=createCollectionMediaPager(tasks.value,getFlightTaskMedia,200);pager.restore(cached.pager)
    keyword.value=cached.filters.keyword||'';mediaTypeFilter.value=cached.filters.mediaTypeFilter||'';taskFilter.value=cached.filters.taskFilter||'';timeFilter.value=cached.filters.timeFilter||'';deviceFilter.value=cached.filters.deviceFilter||'';statusFilter.value=cached.filters.statusFilter||''
    Object.assign(draftFilters,cached.filters);loading.value=false;mediaScanLoading.value=false;void loadSummary(++loadVersion);await nextTick();restoringCache=false
    if((!filteredMedia.value.length||mediaTypeFilter.value==='video')&&hasMoreMedia.value)void scanCollectionMap()
    if(mediaSummaryTotal.value!==undefined)void prepareInventory()
    return
  }
  mapView.value=undefined;previousViewport='';cacheTime=0
  closePreview()
  const version = ++loadVersion
  queryVersion++
  clearTimeout(filterTimer)
  pager = undefined
  loading.value = true
  mediaScanLoading.value = false
  filteredMedia.value = []
  hasMoreMedia.value = true
  currentPage.value = 1
  mediaSummaryTotal.value = undefined
  photoSummaryTotal.value=undefined;videoSummaryTotal.value=undefined
  inventoryController?.abort();inventoryFingerprint='';inventoryReady.value=false;inventoryLoading.value=false;inventoryEntries.value=[]
  summaryError.value = ''
  error.value = ''
  void loadSummary(version)
  try {
    const result = await getUavFlightTaskOptions({ pageNum: 1, pageSize: 200 })
    if (version !== loadVersion) return
    const taskList = [...result.list]
    // 下拉选项只读取任务元信息，不提前请求这些任务的素材。
    for (let pageNum = 2; taskList.length < result.total; pageNum++) {
      const next = await getUavFlightTaskOptions({ pageNum, pageSize: 200 })
      if (version !== loadVersion) return
      if (!next.list.length) throw new Error('任务列表读取不完整，请重试')
      const known = new Set(taskList.map(task => task.id))
      const added = next.list.filter(task => !known.has(task.id))
      if (!added.length) throw new Error('任务分页未返回新的记录，请重试')
      taskList.push(...added)
    }
    tasks.value = [...new Map(taskList.map(task => [task.id, task])).values()].sort((a,b)=>Date.parse(b.createTime.replace(' ','T'))-Date.parse(a.createTime.replace(' ','T')))
    total.value = result.total
    pager = createCollectionMediaPager(tasks.value, getFlightTaskMedia, 200)
    await scanCollectionMap()
    if(mediaSummaryTotal.value!==undefined)void prepareInventory()
  } catch (reason) {
    if (version !== loadVersion) return
    tasks.value = []
    total.value = 0
    error.value = reason instanceof Error ? reason.message : '采集任务读取失败'
  } finally {
    if (version === loadVersion) loading.value = false
  }
}

watch([keyword, mediaTypeFilter, taskFilter, timeFilter, deviceFilter, statusFilter, pageSize], (next, previous) => {
  if(restoringCache)return
  closePreview()
  queryVersion++
  mediaScanLoading.value=false
  clearTimeout(filterTimer)
  filteredMedia.value = []
  mapView.value=undefined
  previousViewport=''
  clearTimeout(autoMapTimer)
  hasMoreMedia.value = true
  currentPage.value = 1
  if(inventoryReady.value){applyInventoryFilter();return}
  if (!pager) return
  if (next[0] !== previous[0]) filterTimer = setTimeout(() => { void scanCollectionMap() }, 300)
  else void scanCollectionMap()
})
watch(() => props.activeTab, (tab) => {
  if (tab !== 'collection') {
    closePreview()
    queryVersion++
    clearTimeout(filterTimer)
    clearTimeout(autoMapTimer)
    mediaScanLoading.value = false
    return
  }
  if (!tasks.value.length && !loading.value) void loadTasks()
  else if(!inventoryReady.value)void prepareInventory()
  // Returning to this tab restores existing data without a request.
})
watch(()=>[user.currentUser?.id,user.activeDeptId,user.token],()=>{queryVersion++;loadVersion++;closePreview();pager=undefined;filteredMedia.value=[];tasks.value=[];if(props.activeTab==='collection')void loadTasks()})
onMounted(() => {
  window.addEventListener('keydown', handlePreviewKey)
  if(props.activeTab==='collection')void loadTasks()
})
onBeforeUnmount(() => {
  inventoryController?.abort()
  saveMapCache()
  loadVersion += 1
  queryVersion++
  previewVersion++
  clearTimeout(filterTimer)
  clearTimeout(autoMapTimer)
  videoTranscodeAbort?.abort()
  window.clearTimeout(videoLoadTimer)
  window.removeEventListener('keydown', handlePreviewKey)
})
</script>

<template>
  <div class="results-page" :class="{ embedded: props.embedded }">

    <main>
      <section v-if="props.activeTab === 'collection'" class="collection-page">
        <header class="collection-heading">
          <div class="summary-strip">
            <div class="summary-card total-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M9 3v3h6V3M8 11h3m-3 4h3m3-4h3m-3 4h3" /></svg></i><span><small>采集任务总数</small><strong><b>{{ total || tasks.length }}</b><em>个</em></strong><p>当前已接入的飞行采集任务</p></span></div>
            <div class="summary-card image-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="15" height="15" rx="2" /><path d="M18 18v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1" /><circle cx="16.5" cy="7.5" r="1.2" /><path d="m7 16 3.3-3.4 2.5 2 2.1-2.2L19 16" /></svg></i><span><small>素材总数</small><strong><b>{{ mediaSummaryTotal ?? '—' }}</b><em v-if="mediaSummaryTotal !== undefined">项</em></strong><p>{{ summaryError || '全部图片与视频素材' }}</p></span></div>
            <div class="summary-card device-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="5" r="2" /><circle cx="19" cy="5" r="2" /><circle cx="5" cy="19" r="2" /><circle cx="19" cy="19" r="2" /><path d="m6.5 6.5 4 4m7-4-4 4m-7 7 4-4m7 4-4-4" /><rect x="10" y="10" width="4" height="4" rx="1" /></svg></i><span><small>采集设备</small><strong><b>{{ deviceCount }}</b><em>台</em></strong><p>参与数据采集的设备数量</p></span></div>
            <div class="summary-card complete-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l3 3v15H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M15 3v4h3M8 11h7m-7 4h7m-7 4h5" /></svg></i><span><small title="当前部门全部图片与视频成果总数，不随地图分批加载改变">已载入成果</small><strong><b>{{ mediaSummaryTotal ?? '—' }}</b><em v-if="mediaSummaryTotal !== undefined">项</em></strong><p>全部成果，地图按层级逐步显示</p></span></div>
          </div>
        </header>
        <header class="collection-toolbar">
          <input class="ui-filter-search" v-model="draftFilters.keyword" aria-label="搜索任务或数据名称" placeholder="搜索任务或数据名称..." @keyup.enter="applyFilters" />
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.mediaTypeFilter" aria-label="数据类型"><ElOption value="" label="数据类型" /><ElOption value="video" label="视频" /><ElOption value="image" label="图片" /></ElSelect></label>
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.taskFilter"><ElOption value="" label="任务名称" /><ElOption v-for="[id, name] in taskOptions" :key="id" :value="id" :label="String(name)" /></ElSelect></label>
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.timeFilter"><ElOption value="" label="采集时间" /><ElOption value="1" label="最近 1 天" /><ElOption value="7" label="最近 7 天" /><ElOption value="30" label="最近 30 天" /></ElSelect></label>
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.deviceFilter"><ElOption value="" label="飞行设备" /><ElOption v-for="item in deviceOptions" :key="item.sn" :value="item.sn" :label="item.name" /></ElSelect></label>
          <label class="select-control status-select" title="等待后端提供状态码枚举"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.statusFilter" disabled><ElOption value="" label="状态（待后端枚举）" /></ElSelect></label>
                  <FilterActions @query="applyFilters" @reset="resetFilters" />
        </header>

        <div v-if="loading" class="page-state">正在读取采集任务…</div>
        <template v-else>
          <div v-if="error" class="collection-map-error" role="alert"><span>{{ error }}</span><button @click="pager ? scanCollectionMap() : loadTasks(true)">重试读取</button></div>
          <!-- 口径差异只提示，不影响地图与筛选结果。 -->
          <div v-else-if="inventoryCountNotice" class="collection-map-notice" role="status"><span>{{ inventoryCountNotice }}</span></div>
          <CollectionPhotoMap :total="mapSummaryTotal" :media-type="mediaTypeFilter" :initial-view="mapView" @view-change="rememberMapView" :entries="filteredMedia" :loading="mediaScanLoading||inventoryLoading" :complete="inventoryReady||!hasMoreMedia" :source="entry=>mediaSource(entry.media)" :original="entry=>localMediaUrl(entry.media)||entry.media.originalUrl||''" @preview="entry=>openMedia(entry.media,entry.task,filteredMedia)" @srt="entry=>openSrtInfo(entry.media,entry.task)"><template #overlay>
    <div v-if="previewMedia" class="preview-mask" :class="{ 'is-video': isVideoMedia(previewMedia) }" role="dialog" aria-modal="true" @click.self="closePreview">
      <button class="preview-close" title="关闭预览（Esc）" aria-label="关闭预览" @click="closePreview"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
      <button class="preview-nav preview-prev" :disabled="previewSwitching" title="上一张（← / ↑）" aria-label="上一张" @click.stop="switchPreview(-1)">‹</button>
      <section v-if="isVideoMedia(previewMedia)" class="preview-video-stage" @click.stop>
        <SharedVideoPlayer v-if="videoPlaybackUrl && previewReviewMedia && !videoPlaybackFailed" ref="videoPlayer" :key="`${previewTask?.id}:${previewMedia.id}:${videoPlayerVersion}`" :media="previewReviewMedia" :media-list="previewTaskMedia" :src="videoPlaybackUrl" autoplay fullscreen live-location @ready="markVideoReady" @error="markVideoFailed" />
        <div v-if="!videoPlaybackReady && !videoPlaybackFailed" class="video-loading" role="status"><i></i><span>{{ videoLoadingText }}</span></div>
        <section v-if="videoPlaybackFailed" class="hevc-notice">
          <i>!</i>
          <h2>{{ videoTranscodeError ? (videoFallbackAttempted ? '视频转码失败' : '视频读取失败') : videoFailureReason === 'timeout' ? '视频分段读取超时' : '当前浏览器无法播放该视频' }}</h2>
          <p>{{ videoTranscodeError || (videoFailureReason === 'timeout' ? '浏览器已尝试边缓冲边播放，但未能在 20 秒内取得可播放数据。请检查视频服务是否支持 HTTP Range、Content-Length 及 MP4 Fast Start。' : '可能由 HEVC/H.265 编码、视频地址跨域或服务端响应格式异常导致，可下载原视频后使用本地播放器打开。') }}</p>
          <button type="button" @click="retryVideoPlayback">重新尝试</button>
        </section>
      </section>
      <div
        v-else
        class="preview-image-stage"
        :class="{ dragging: previewDragging, zoomed: previewScale > 1 }"
        @click.stop
        @wheel="zoomPreview"
        @pointerdown="startPreviewDrag"
        @pointermove="movePreviewDrag"
        @pointerup="endPreviewDrag"
        @pointercancel="endPreviewDrag"
        @dblclick="resetPreviewTransform"
      >
        <img :src="localMediaUrl(previewMedia) || previewMedia.originalUrl || mediaSource(previewMedia)" :alt="previewMedia.name" :style="previewImageStyle" draggable="false" />
        <PhotoLocationControl v-if="previewReviewMedia" :key="previewReviewMedia.id" :media="previewReviewMedia" fullscreen />
      </div>
      <button class="preview-nav preview-next" :disabled="previewSwitching" title="下一张（→ / ↓）" aria-label="下一张" @click.stop="switchPreview(1)">›</button>
      <p v-if="previewNotice" class="preview-notice" role="status">{{ previewNotice }}</p>
      <footer class="preview-caption"><strong>{{ previewMedia.name }}</strong><span>{{ previewIndex + 1 }} / {{ previewItems.length }}{{ hasMoreMedia ? '+' : '' }}</span><small>{{ isVideoMedia(previewMedia) ? '方向键切换　Esc 退出' : `滚轮缩放　拖拽平移　双击复位　${Math.round(previewScale * 100)}%` }}</small><small v-if="isVideoMedia(previewMedia) && mediaCacheHint(previewMedia)" class="preview-cache-hint" :title="mediaCacheHint(previewMedia)">{{ mediaCacheHint(previewMedia) }}</small><a v-if="isVideoMedia(previewMedia) && videoDownloadUrl(previewMedia)" class="preview-video-download" :href="videoDownloadUrl(previewMedia)" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" download>下载原视频</a></footer>
    </div>
    <SrtInfoDialog v-if="srtContext" :plan-name="srtContext.planName" :media="srtContext.media" @close="srtContext = undefined" />
          </template></CollectionPhotoMap>
        </template>
      </section>
      <div v-else class="page-state">识别成果暂不可用</div>
    </main>


  </div>
</template>

<style scoped lang="scss">
.search-control input:focus::placeholder { opacity: 0; }
.results-page{width:100%;height:100dvh;min-height:0;display:flex;flex-direction:column;color:#243550;background:#f2f6fb;font-family:var(--ui-font)}.results-page.embedded{height:100%}.results-page>main{min-height:0;flex:1;overflow:hidden}.collection-page{height:100%;min-height:0;display:flex;flex-direction:column;padding:16px 20px 12px;overflow:hidden}.collection-toolbar{display:grid;grid-template-columns:minmax(340px,4fr) repeat(4,minmax(0,1fr));align-items:center;gap:14px;margin-bottom:16px}.search-control,.select-control{height:44px;display:flex;align-items:center;overflow:hidden;border:1px solid #dbe3ed;border-radius:7px;background:#fff;box-shadow:0 1px 2px #24405d0a}.search-control i,.select-control i{width:42px;flex:0 0 42px;color:#647590;font-size:21px;font-style:normal;text-align:center}.search-control input,.select-control select{min-width:0;height:100%;flex:1;border:0;outline:0;color:#34445e;background:#fff;font-size:14px}.search-control input::placeholder{color:#8996a9}.select-control select{padding:0 28px 0 3px;cursor:pointer}.toolbar-actions{display:flex;justify-content:flex-end;gap:12px}.toolbar-actions button{height:46px;padding:0 18px;border:1px solid #477bf3;border-radius:6px;color:#3470eb;background:#fff;font-size:14px;font-weight:600;white-space:nowrap;cursor:pointer}.toolbar-actions button.primary{color:#fff;background:linear-gradient(135deg,#435ff3,#2f7bf5);box-shadow:0 5px 14px #3868ef2e}.toolbar-actions b{margin-right:7px;font-size:20px;font-weight:400;vertical-align:-1px}.task-groups{min-height:0;flex:1;display:flex;flex-direction:column;gap:12px;overflow-y:auto;padding-right:2px}.task-group{flex:0 0 auto;overflow:hidden;border:1px solid #e0e7ef;border-radius:9px;background:#fff;box-shadow:0 2px 8px #263f6410}.task-group__header{width:100%;height:56px;display:grid;grid-template-columns:19px 25px minmax(220px,1fr) auto auto 6px auto 6px minmax(130px,auto) 24px;align-items:center;gap:8px;padding:0 14px;border:0;color:#53627a;background:#fff;text-align:left;cursor:pointer}.task-group__header .chevron{color:#31425c;font-size:27px;font-style:normal;transform:rotate(0);transition:.18s}.task-group.expanded .chevron{transform:rotate(90deg)}.task-group__header .folder{color:#477ff3;font-size:20px;font-style:normal}.task-group__header strong{overflow:hidden;color:#243550;font-size:16px;text-overflow:ellipsis;white-space:nowrap}.task-group__header em{padding:5px 9px;border-radius:4px;color:#3475e8;background:#eaf2ff;font-size:12px;font-style:normal}.task-group__header em.complete{color:#2a9874;background:#e4f7ef}.task-group__header em.running{color:#3282e6;background:#e5f1ff}.task-group__header span{white-space:nowrap}.task-group__header small{color:#c6cfdb}.task-group__header>b{border:0;color:#4c5c75;background:transparent;font-size:20px;text-align:center}.task-group__body{padding:10px 16px 16px;border-top:1px solid #edf1f5}.media-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}.media-card{min-width:0;overflow:hidden;padding:0;border:1px solid #dfe6ee;border-radius:6px;color:#283950;background:#fff;box-shadow:0 3px 10px #263e5b17;text-align:left;cursor:pointer;transition:.18s}.media-card:hover{border-color:#79a6ff;box-shadow:0 6px 16px #376cb62b;transform:translateY(-2px)}.media-preview{height:130px;display:grid;place-items:center;overflow:hidden;color:#8291a5;background:linear-gradient(135deg,#dfe8ef,#cbd9e4)}.media-preview img{width:100%;height:100%;object-fit:cover}.media-card>div:last-child{position:relative;padding:10px 12px}.media-card strong{display:block;padding-right:30px;overflow:hidden;font-size:14px;text-overflow:ellipsis;white-space:nowrap}.media-card b{position:absolute;top:6px;right:9px;color:#53627a;font-size:15px}.media-card small{display:block;margin-top:6px;color:#8895a7;font-size:12px}.group-state,.page-state{min-height:120px;display:grid;place-items:center;color:#7b899b}.page-state{height:100%}.error-state{color:#c4515b}.error-state button{margin-left:10px;padding:6px 10px;border:1px solid #d58087;border-radius:4px;color:#b9434d;background:#fff;cursor:pointer}.collection-pagination{height:52px;flex:0 0 52px;display:flex;align-items:end;justify-content:space-between;color:#718096;font-size:13px}.collection-pagination nav{display:flex;align-items:center;gap:7px}.collection-pagination select,.collection-pagination button,.collection-pagination input{height:34px;border:1px solid #d5deea;border-radius:5px;color:#53627a;background:#fff}.collection-pagination select{padding:0 25px 0 10px}.collection-pagination button{min-width:34px;padding:0 9px;cursor:pointer}.collection-pagination button.active{color:#fff;border-color:#3678ef;background:#3678ef}.collection-pagination button:disabled{opacity:.45;cursor:not-allowed}.collection-pagination label{margin-left:10px}.collection-pagination input{width:43px;margin:0 5px;text-align:center}.data-notice{position:fixed;z-index:60;top:92px;left:50%;padding:10px 18px;border-radius:5px;color:#fff;background:#243853e8;box-shadow:0 6px 20px #1c2d4866;transform:translateX(-50%)}.notice-enter-active,.notice-leave-active{transition:.2s}.notice-enter-from,.notice-leave-to{opacity:0;transform:translate(-50%,-8px)}.preview-mask{position:fixed;z-index:80;inset:0;display:grid;grid-template-rows:minmax(0,1fr) auto;place-items:center;padding:48px;background:#07111de8}.preview-mask img{max-width:92vw;max-height:82vh;object-fit:contain}.preview-mask strong{padding-top:12px;color:#fff}.preview-close{position:absolute;top:22px;right:28px;border:0;color:#fff;background:transparent;font-size:38px;cursor:pointer}
@media(max-width:1500px){.collection-toolbar{grid-template-columns:minmax(240px,2fr) repeat(4,minmax(0,1fr));gap:9px}.toolbar-actions button{padding:0 12px}.media-grid{gap:11px}.media-preview{height:112px}.task-group__header{grid-template-columns:17px 23px minmax(180px,1fr) auto auto 4px auto 4px minmax(110px,auto) 22px}}
@media(max-width:1180px){.collection-toolbar{grid-template-columns:repeat(4,minmax(0,1fr))}.collection-toolbar .search-control{grid-column:1/-1}.media-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.task-group__header small,.task-group__header span:nth-of-type(2){display:none}}

.collection-toolbar :deep(.filter-actions){grid-column:auto}

.collection-page{padding:10px;gap:8px;background:var(--ui-page-background)}.collection-heading{flex:none;margin:0}.collection-toolbar{flex:none;margin:0;background:var(--ui-panel-background);border-color:var(--ui-border);padding:8px}.summary-strip{gap:8px}.summary-card{min-height:60px;padding:8px 12px;background:var(--ui-panel-background);border-color:var(--ui-border);box-shadow:none}.summary-card b{color:var(--ui-text);font-size:21px}.summary-card small,.summary-card em{color:var(--ui-body)}.summary-card p{display:none}.summary-card i{background:#22b9d918;color:#65d8eb;width:32px;height:32px;flex-basis:32px}.results-page{background:var(--ui-bg);color:var(--ui-text)}.collection-map-error{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px;background:#71374455;color:#ffc2b5;font-size:12px}.collection-map-error button{border:1px solid var(--ui-border);background:var(--ui-input);color:var(--ui-text);border-radius:5px;padding:5px 9px;cursor:pointer}.collection-map-notice{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#1d4a5f55;color:#a9d3e2;font-size:12px;border-left:3px solid #3d8ba8}
</style>

<style scoped lang="scss">
.results-page { background:#eef3f9; }
.collection-page { position:relative; padding:18px 22px 12px; background:radial-gradient(circle at 84% 0,#dceaff 0,transparent 30%),linear-gradient(180deg,#f7faff,#eef3f9 44%); }
.collection-heading { margin-bottom:14px; }
.summary-strip { width:100%; display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:14px; }
.summary-card { min-width:0; min-height:76px; display:flex; align-items:center; gap:13px; padding:11px 17px; border:1px solid #d9e3ee; border-radius:9px; background:#fff; box-shadow:0 3px 12px #294a6e12; }
.summary-card i { width:39px; height:39px; flex:0 0 39px; display:grid; place-items:center; border-radius:8px; color:#25a3bd; background:#e5f7fa; font-size:20px; font-style:normal; }
.summary-card i svg { display:block; width:22px; height:22px; }
.summary-card span,.summary-card small,.summary-card strong,.summary-card b,.summary-card em,.summary-card p { display:block; }
.summary-card span { min-width:0; }
.summary-card small { color:#6f8097; font-size:12px; }
.summary-card strong { display:flex; align-items:baseline; gap:4px; margin-top:1px; line-height:1; }
.summary-card b { color:#17324f; font-size:23px; font-weight:700; }
.summary-card em { color:#3c506a; font-size:12px; font-style:normal; font-weight:600; }
.summary-card p { margin:5px 0 0; overflow:hidden; color:#9aa6b5; font-size:12px; text-overflow:ellipsis; white-space:nowrap; }
.summary-card.image-card i { color:#d99a25; background:#fff4d9; }
.summary-card.device-card i { color:#3a83e8; background:#e8f1ff; }
.summary-card.complete-card i { color:#20ae87; background:#e3f8f1; }
.collection-toolbar { grid-template-columns:minmax(260px,2fr) repeat(5,minmax(0,1fr)); gap:12px; margin-bottom:14px; padding:11px; border:1px solid #dfe7f0; border-radius:10px; background:#ffffffd6; box-shadow:0 4px 16px #263e5d12; }
.search-control,.select-control { border-color:#d7e1ec; box-shadow:0 1px 3px #294b710d; transition:border-color .18s,box-shadow .18s; }
.select-control select { width:100%; padding-left:15px; color:#3f526d; font-weight:500; }
.select-control:hover:not(.status-select) { background:#315f91; border-color:#315f91; }
.select-control:hover select { color:#fff; background:transparent; }
.select-control:hover select option { color:#3f526d; background:#fff; }
.status-select { opacity:.62; background:#eef2f7; cursor:not-allowed; }
.status-select select:disabled { color:#7e8b9d; background:#eef2f7; cursor:not-allowed; }
.status-select:hover select:disabled { color:#7e8b9d; background:#eef2f7; }
.search-control:focus-within,.select-control:focus-within { border-color:#6b9cf6; box-shadow:0 0 0 3px #4d84ee18; }
.toolbar-actions button { border-radius:7px; transition:transform .18s,box-shadow .18s,background .18s; }
.toolbar-actions button:hover { box-shadow:0 6px 15px #315fae21; transform:translateY(-1px); }
.task-groups { gap:10px; padding:2px 3px 8px; scrollbar-color:#b7c5d7 transparent; }
.task-group { position:relative; border-color:#dae4ee; border-radius:10px; box-shadow:0 4px 14px #294a6e12; transition:border-color .18s,box-shadow .18s,transform .18s; }
.task-group::before { position:absolute; z-index:2; top:0; bottom:0; left:0; width:4px; border-radius:10px 0 0 10px; background:#94add0; content:""; transition:background .18s; }
.task-group:hover { border-color:#bdcee2; box-shadow:0 7px 20px #294a6e1b; transform:translateY(-1px); }
.task-group.expanded { border-color:#b9cff0; box-shadow:0 9px 24px #24549020; }
.task-group.expanded::before { background:linear-gradient(#337cf0,#42b8ee); }
.task-group__header { min-height:64px; height:auto; grid-template-columns:20px 30px minmax(240px,1fr) auto 6px auto 6px minmax(150px,auto) 28px; padding:8px 15px 8px 18px; background:linear-gradient(90deg,#fff,#fbfdff); }
.task-group.expanded .task-group__header { background:linear-gradient(90deg,#f8fbff,#fff); }
.task-group__header .chevron { color:#5d7190; font-size:24px; }
.task-group__header .folder { position:relative; width:24px; height:18px; border-radius:3px; background:linear-gradient(135deg,#4e8bf6,#326ddb); box-shadow:0 3px 7px #3971d435; }
.task-group__header .folder::before { position:absolute; top:-4px; left:2px; width:10px; height:6px; border-radius:3px 3px 0 0; background:#70a2f8; content:""; }
.task-title { min-width:0; display:block; }
.task-title strong,.task-title small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.task-title strong { color:#203754; font-size:15px; letter-spacing:.1px; }
.task-title small { margin-top:4px; color:#8a98aa; font-size:12px; }
.task-group__header em { min-width:55px; text-align:center; font-weight:600; }
.task-group__header span:not(.task-title) { color:#6f7f94; font-size:12px; }
.task-group__body { padding:14px 16px 17px; background:linear-gradient(180deg,#f7faff,#fff 55px); }
.media-grid { max-height:362px; grid-auto-rows:174px; align-content:start; gap:14px; overflow-y:auto; padding-right:6px; }
.media-card { height:174px; display:grid; grid-template-rows:122px 52px; border-radius:8px; box-shadow:0 4px 13px #263e5b16; }
.collection-media-grid { min-height:0; max-height:none; flex:1; grid-auto-rows:214px; align-content:start; gap:14px; overflow-y:auto; padding:3px 5px 10px 3px; }
.collection-media-grid .media-card { height:214px; grid-template-rows:140px 74px; }
.collection-media-grid .media-preview { height:140px; }
.collection-media-grid .media-card__info { overflow:hidden; }
.collection-media-grid .media-card strong { padding-right:0; }
.collection-media-grid .media-card__info small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.collection-media-grid .media-card__task { color:#6a809b; }
.collection-media-grid .media-card { position:relative; display:block; }
.media-card-open { display:grid; grid-template-rows:140px 74px; width:100%; height:100%; min-width:0; padding:0; border:0; color:inherit; background:#fff; text-align:left; font:inherit; cursor:pointer; }
.media-card-open:hover { filter:none!important; box-shadow:none!important; }
.media-card-open:focus-visible { outline-offset:-3px; }
.collection-media-grid .media-card .media-card__info { min-width:0; padding:10px 12px 11px; }
.collection-media-grid .media-card.has-srt strong { padding-right:76px; }
.collection-media-grid .media-card:not(.has-srt) { height:auto; min-height:214px; }
.collection-media-grid .media-card:not(.has-srt) .media-card-open { position:relative; display:flex; flex-direction:column; justify-content:flex-end; min-height:214px; }
.collection-media-grid .media-card:not(.has-srt) .media-preview { position:absolute; inset:0; height:100%; }
.collection-media-grid .media-card:not(.has-srt) .media-card__info { position:relative; width:100%; box-sizing:border-box; overflow:visible; }
.collection-media-grid .media-card:not(.has-srt) .media-card__info :is(strong,small) { overflow:visible; white-space:normal; overflow-wrap:anywhere; text-overflow:clip; }
.media-card-srt { position:absolute; top:148px; right:8px; min-height:24px; padding:3px 7px; border:1px solid #add5e2; border-radius:4px; color:#167e9d; background:#edf9fc; font:600 12px/16px var(--ui-font); cursor:pointer; }
.media-card-srt:hover { color:#fff; background:#167e9d; border-color:#167e9d; }
.media-preview { position:relative; height:122px; background:linear-gradient(135deg,#d8e4ed,#c5d5e0); }
.media-preview::after { position:absolute; inset:0; background:linear-gradient(180deg,transparent 65%,#0a1c2f42); content:""; pointer-events:none; }
.media-preview.video-preview { color:#c8d7e4; background:linear-gradient(145deg,#172a3a,#09131d); text-align:center; }
.media-preview.video-preview>img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
.video-preview__play { position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; gap:6px; color:#fff; font-size:12px; line-height:1.2; text-shadow:0 1px 5px #000; }
.video-preview__play i { width:38px; height:38px; display:grid; place-items:center; padding-left:2px; border:1px solid #ffffffc4; border-radius:50%; color:#fff; background:#07192ba8; box-shadow:0 4px 13px #0007; font-size:15px; font-style:normal; }
.video-preview__play em { padding:2px 7px; border-radius:8px; background:#07192b99; font-style:normal; }
.media-card>div:last-child { padding:10px 12px 11px; }
.media-card strong { color:#263a56; }
.media-card small { color:#8795a8; }
.collection-pagination { min-height:50px; padding:0 4px; }
.collection-pagination>span { color:#64758c; font-weight:500; }
.collection-pagination button.active { box-shadow:0 4px 10px #3678ef40; }
.collection-pagination select:hover { color:#fff; background:#315f91; }
.collection-pagination select:hover option { color:#53627a; background:#fff; }
.preview-mask { z-index:1000; display:flex; align-items:center; justify-content:center; padding:76px 110px 86px; background:rgba(3,11,22,.94); backdrop-filter:blur(5px); }
.preview-image-stage { position:relative; width:calc(100vw - 220px); height:calc(100vh - 162px); display:flex; align-items:center; justify-content:center; overflow:hidden; cursor:zoom-in; touch-action:none; user-select:none; }
.preview-image-stage.zoomed { cursor:grab; }
.preview-image-stage.dragging { cursor:grabbing; }
.preview-image-stage img { width:auto; height:auto; max-width:100%; max-height:100%; border-radius:3px; object-fit:contain; box-shadow:0 16px 55px #000b; transform-origin:center; transition:transform .08s ease-out; will-change:transform; pointer-events:none; }
.preview-image-stage.dragging img { transition:none; }
.preview-video-stage { position:relative; width:calc(100vw - 220px); height:calc(100vh - 162px); display:flex; align-items:center; justify-content:center; overflow:hidden; background:#02060a; box-shadow:0 16px 55px #000b; }
.preview-mask.is-video { flex-direction:column; padding:0; background:#081822; }
.preview-mask.is-video .preview-video-stage { flex:1; min-height:0; width:100%; height:auto; box-shadow:none; }
.preview-mask.is-video .preview-caption { position:static; flex:none; justify-content:flex-start; width:100%; min-height:50px; box-sizing:border-box; padding:8px 17px; border-top:1px solid #203949; color:#e6f4f8; background:#102735; }
.preview-mask.is-video .preview-close { top:14px; right:14px; }
.preview-mask.is-video .preview-nav { width:44px; height:52px; font-size:35px; line-height:1; }
.preview-mask.is-video .preview-prev { left:24px; }
.preview-mask.is-video .preview-next { right:24px; }
.video-loading { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; color:#b9c8d5; background:#07111ddd; font-size:13px; pointer-events:none; }
.video-loading i { width:32px; height:32px; border:3px solid #648399; border-top-color:#58c7ff; border-radius:50%; animation:video-loading-spin .8s linear infinite; }
.preview-video-download { flex:none; margin-left:auto; padding:0; border:0; color:#168eae; background:transparent; font-size:12px; font-weight:700; text-decoration:none; white-space:nowrap; cursor:pointer; }
.preview-video-download:hover { color:#168eae; }
@keyframes video-loading-spin { to { transform:rotate(360deg); } }
.preview-close { z-index:12; top:24px; right:30px; width:32px; height:32px; display:grid; place-items:center; padding:0; border:1px solid #8eb9c9; border-radius:4px; color:#dff4fc; background:#0b3449e8; box-shadow:0 3px 10px #00152355; transition:.18s; }
.preview-close:hover { border-color:#7fc9ff; background:#24669a; }
.preview-close svg { width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round; }
.preview-nav { position:absolute; z-index:2; top:50%; width:54px; height:78px; border:1px solid #ffffff40; border-radius:9px; color:#fff; background:#102238b8; box-shadow:0 8px 24px #0005; font-size:52px; font-weight:200; line-height:60px; cursor:pointer; transform:translateY(-50%); transition:.18s; }
.preview-nav:hover { border-color:#7fc9ff; background:#2677b5; transform:translateY(-50%) scale(1.05); }
.preview-nav:disabled { opacity:.5; cursor:wait; }
.preview-notice { position:absolute; z-index:13; left:50%; bottom:70px; max-width:calc(100% - 80px); transform:translateX(-50%); margin:0; padding:10px 16px; border:1px solid #5d8fa5; border-radius:6px; color:#e6f4f8; background:#102d40ed; font-size:13px; text-align:center; pointer-events:none; }
.preview-prev { left:28px; }
.preview-next { right:28px; }
.preview-caption { position:absolute; right:100px; bottom:24px; left:100px; display:flex; align-items:center; justify-content:center; gap:18px; color:#fff; text-shadow:0 2px 6px #000; }
.preview-caption strong { min-width:0; max-width:56vw; overflow:hidden; padding:0; font-size:15px; text-overflow:ellipsis; white-space:nowrap; }
.preview-caption span { padding:4px 10px; border-radius:12px; background:#ffffff1d; font-size:12px; }
.preview-caption small { color:#aebdcd; font-size:12px; }
.preview-cache-hint { flex:none; padding:2px 8px; border:1px solid #f0c98766; border-radius:10px; color:#f3c98b !important; white-space:nowrap; }
.hevc-notice { width:min(620px,72vw); padding:52px 48px; border:1px solid #47657d; border-radius:12px; color:#fff; background:linear-gradient(145deg,#172a3bea,#0b1722f2); box-shadow:0 20px 70px #000a; text-align:center; }
.hevc-notice>i { width:68px; height:68px; display:grid; place-items:center; margin:0 auto 22px; border:1px solid #72b9e7; border-radius:50%; color:#9fd8ff; background:#2b77a735; font-size:28px; font-style:normal; }
.hevc-notice h2 { margin:0; font-size:22px; }
.hevc-notice p { margin:14px 0 25px; color:#aebfcd; font-size:13px; }
.hevc-notice button { height:42px; margin-right:10px; padding:0 20px; color:#d9f3ff; border:1px solid #5f8fab; border-radius:6px; background:#17364b; font-size:14px; font-weight:600; cursor:pointer; transition:.18s; }
.hevc-notice button:hover { border-color:#72c9f7; background:#20506f; }
.hevc-notice a { display:inline-flex; align-items:center; justify-content:center; min-width:132px; height:42px; padding:0 20px; border:1px solid #55bfff; border-radius:6px; color:#fff; background:#167dbb; font-size:14px; font-weight:600; text-decoration:none; transition:.18s; }
.hevc-notice a:hover { background:#2296d7; box-shadow:0 7px 20px #0d80c34d; transform:translateY(-1px); }
@media(max-width:1500px){
  .collection-heading { margin-bottom:10px; }
  .summary-strip { gap:9px; }
  .summary-card { min-height:68px; padding:8px 11px; }
  .summary-card i { width:34px; height:34px; flex-basis:34px; }
  .summary-card p { display:none; }
  .collection-toolbar { grid-template-columns:minmax(230px,1.8fr) repeat(5,minmax(0,1fr)); gap:8px; padding:8px; }
  .collection-media-grid { grid-template-columns:repeat(4,minmax(0,1fr)); }
  .toolbar-actions { gap:8px; }
  .toolbar-actions button { padding:0 11px; }
  .task-group__header { grid-template-columns:18px 27px minmax(180px,1fr) auto 4px auto 4px minmax(110px,auto) 24px; }
}
@media(max-width:1180px){
  .summary-strip { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .task-title small { display:none; }
  .collection-toolbar { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .collection-toolbar .search-control { grid-column:auto; }
  .collection-media-grid { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
@media(max-width:760px){.collection-media-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.collection-pagination{height:auto;min-height:68px;align-items:flex-start;flex-direction:column;gap:8px}.collection-pagination nav{max-width:100%;overflow-x:auto}}

.collection-page{padding:10px;gap:8px;background:var(--ui-page-background)}.collection-heading{flex:none;margin:0}.collection-toolbar{flex:none;margin:0;background:var(--ui-panel-background);border-color:var(--ui-border);padding:8px}.summary-strip{gap:8px}.summary-card{min-height:60px;padding:8px 12px;background:var(--ui-panel-background);border-color:var(--ui-border);box-shadow:none}.summary-card b{color:var(--ui-text);font-size:21px}.summary-card small,.summary-card em{color:var(--ui-body)}.summary-card p{display:none}.summary-card i{background:#22b9d918;color:#65d8eb;width:32px;height:32px;flex-basis:32px}.results-page{background:var(--ui-bg);color:var(--ui-text)}.collection-map-error{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 12px;background:#71374455;color:#ffc2b5;font-size:12px}.collection-map-error button{border:1px solid var(--ui-border);background:var(--ui-input);color:var(--ui-text);border-radius:5px;padding:5px 9px;cursor:pointer}.collection-map-notice{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#1d4a5f55;color:#a9d3e2;font-size:12px;border-left:3px solid #3d8ba8}
</style>

<style scoped>
.preview-mask{z-index:2000}
</style>
