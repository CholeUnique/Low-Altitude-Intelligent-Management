<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import FilterActions from '@/components/FilterActions.vue'
import CollectionPhotoMap from '@/components/collection/CollectionPhotoMap.vue'
import { collectionMapScope, readCollectionMapCache, writeCollectionMapCache, type CollectionMapView } from '@/utils/collection-map-cache'
import { useUserStore } from '@/stores/user'
import { getUavFlightTaskOptions, getUavMediaSummary, type UavMediaSummary, type UavFlightTaskOption } from '@/api/patrol'
import { getMediaClusters, getCollectionMediaPage, type RawPage, type ClusterResult, type MediaFilter, type MediaViewport } from '@/api/collection-media'
import type { CollectionMediaEntry } from '@/utils/collection-media-pager'
import type { FlightReviewMedia } from '@/api/flight-review'
import { flightReviewFileApiPath } from '@/api/flight-review'
import { apiClient, isMockMode } from '@/api/client'
import { prepareTranscodedVideo, originalVideoUrl, type VideoPreparationState } from '@/utils/video-transcode'
import type { LiveMediaItem } from '@/mocks/patrol-live'
import SharedVideoPlayer from '@/workspace-components/spot-identification/SharedVideoPlayer.vue'
import PhotoPreviewBar from '@/components/PhotoPreviewBar.vue'
import PhotoLocationControl from '@/workspace-components/spot-identification/PhotoLocationControl.vue'

const SrtInfoDialog = defineAsyncComponent(() => import('@/workspace-components/spot-identification/SrtInfoDialog.vue'))


const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false })
const user=useUserStore()
const draftFilters = reactive({ keyword: '', mediaTypeFilter: '', taskFilter: '', timeFilter: '', deviceFilter: '' })
const sessionScope = () => collectionMapScope(apiClient.defaults.baseURL || '/api')
const restored = readCollectionMapCache(sessionScope())
if (restored) Object.assign(draftFilters, restored.filters)
let savedFilters = { ...draftFilters }
const mapVersion = ref(0)
const mapView = shallowRef<CollectionMapView | undefined>(restored?.view)
function rememberView(view: CollectionMapView) {
  mapView.value = view
  writeCollectionMapCache(sessionScope(), { view, filters: savedFilters })
}
const mediaTypeFilter = ref('')
const tasks = ref<UavFlightTaskOption[]>([])
const taskError = ref('')
const summaryError = ref('')
const clusterError = ref('')
const pageError = ref('')
const summary = shallowRef<UavMediaSummary>()
const clusterData = shallowRef<ClusterResult>()
const filteredMedia = shallowRef<CollectionMediaEntry[]>([])
const missingPhotoCount = ref<number>()
const allMediaCount = ref<number>()
// 只在当前筛选会话内复用，查询、重置、切换身份都会失效。
const viewportCache = new Map<string, { expires: number; result: ClusterResult }>()
type RecordPage = { entries: CollectionMediaEntry[]; total: number }
function newGridCache() {
  return {
    expires: Date.now() + 30000,
    skippedFiles: new Set<number>(),
    mixedPages: new Map<string, RawPage>(),
    pages: new Map<number, RecordPage>(),
  }
}
const recentGrids = new Map<string, ReturnType<typeof newGridCache>>()
let grid = newGridCache()
const pageSize = 20
const currentPage = ref(1)
const pageTotal = ref(0)
const pageLoading = ref(false)
const clusterLoading = ref(false)
const recordScope = ref('')
const missingCount = computed(() => {
  if (missingPhotoCount.value != null) return missingPhotoCount.value
  return mediaTypeFilter.value ? clusterData.value?.unlocatedCount : undefined
})
const selectedIndex = ref(0)
let applied: MediaFilter = {}
let viewport: MediaViewport | undefined
let mapTimer: ReturnType<typeof setTimeout> | undefined
let summaryRequest: AbortController | undefined
let clusterRequest: AbortController | undefined
let pageRequest: AbortController | undefined

function applyFilters() {
  recentGrids.clear()
  viewportCache.clear()
  const { keyword, deviceFilter, taskFilter, timeFilter } = draftFilters
  savedFilters = { ...draftFilters }
  writeCollectionMapCache(sessionScope(), { view: mapView.value, filters: savedFilters })
  mediaTypeFilter.value = draftFilters.mediaTypeFilter
  const start = new Date(Date.now() - Number(timeFilter) * 86400000)
  applied = {
    deptId: user.activeDeptId || undefined,
    keyword: keyword.trim() || undefined,
    mediaType: mediaTypeFilter.value === 'video' ? 'VIDEO' : mediaTypeFilter.value === 'image' ? 'PHOTO' : undefined,
    droneSn: deviceFilter || undefined, taskId: taskFilter || undefined,
    startTime: timeFilter ? new Date(start.getTime() - start.getTimezoneOffset() * 60000).toISOString().slice(0, 19) : undefined,
    previewableOnly: true,
  }
  closePreview()
  allMediaCount.value = undefined
  summary.value = undefined
  clusterData.value = undefined
  void loadSummary()
  void loadClusters()
  selectScope('')
}
function resetFilters() {
  Object.assign(draftFilters, { keyword: '', mediaTypeFilter: '', taskFilter: '', timeFilter: '', deviceFilter: '' })
  applyFilters()
}
async function loadSummary() {
  summaryRequest?.abort()
  const { signal } = summaryRequest = new AbortController()
  missingPhotoCount.value = undefined
  if (!applied.mediaType) {
    // 全部类型的聚合数含伴随文件，单独取无定位照片统计，不遍历素材。
    void getUavMediaSummary(applied.deptId, { ...applied, mediaType: 'PHOTO', hasLocation: false }, signal)
      .then(result => { if (!signal.aborted && missingPhotoCount.value == null) missingPhotoCount.value = result.unlocatedCount ?? result.totalCount })
      .catch(() => { /* 统计不可用时仍允许打开分页列表 */ })
  }
  summaryError.value = ''
  try {
    const result = await getUavMediaSummary(applied.deptId, applied, signal)
    if (!signal.aborted) summary.value = result
  } catch {
    if (!signal.aborted) summaryError.value = '素材统计读取失败'
  }
}
function updateViewport(bounds: MediaViewport) {
  viewport = bounds
  clearTimeout(mapTimer)
  clusterRequest?.abort()
  const hit = viewportCache.get(JSON.stringify(bounds))
  if (hit && hit.expires > Date.now()) {
    clusterData.value = { ...hit.result }
    clusterLoading.value = false
    clusterError.value = ''
    return
  }
  mapTimer = setTimeout(loadClusters, 150)
}
async function loadClusters() {
  clearTimeout(mapTimer)
  clusterRequest?.abort()
  if (!viewport) { clusterLoading.value = false; return }
  const key = JSON.stringify(viewport)
  const { signal } = clusterRequest = new AbortController()
  clusterLoading.value = true
  clusterError.value = ''
  try {
    const data = await getMediaClusters({ ...applied, ...viewport }, signal)
    if (signal.aborted) return
    clusterData.value = data
    viewportCache.delete(key)
    if (viewportCache.size >= 5) viewportCache.delete(viewportCache.keys().next().value!)
    viewportCache.set(key, { result: data, expires: Date.now() + 15000 })
  } catch (reason) {
    if (!signal.aborted) {
      clusterData.value = undefined
      clusterError.value = reason instanceof Error ? reason.message : '地图聚合读取失败'
    }
  } finally {
    if (!signal.aborted) clusterLoading.value = false
  }
}
// 空字符串为全部成果，missing 单独查询无定位记录，其他值为服务端网格 ID。
function selectScope(scope: string) {
  const hit = recentGrids.get(scope)
  grid = hit && hit.expires > Date.now() ? hit : newGridCache()
  if (scope && scope !== 'missing') {
    recentGrids.delete(scope)
    if (recentGrids.size >= 8) recentGrids.delete(recentGrids.keys().next().value!)
    recentGrids.set(scope, grid)
  }
  recordScope.value = scope
  currentPage.value = 1
  pageTotal.value = 0
  selectedIndex.value = 0
  filteredMedia.value = []
  void loadPage(1)
}
const photoExtensions = new Set(['JPG', 'JPEG', 'PNG', 'WEBP', 'GIF', 'BMP', 'TIF', 'TIFF', 'HEIC', 'HEIF', 'AVIF'])
const videoExtensions = new Set(['MP4', 'MOV', 'M4V', 'AVI', 'MKV', 'WEBM', 'MPG', 'MPEG', 'TS', 'MTS', 'M2TS', 'WMV', 'FLV', '3GP'])
async function filteredPage(scope: string, pageNum: number, signal: AbortSignal) {
  const { skippedFiles, mixedPages } = grid
  const mediaType = applied.mediaType ?? (scope === 'missing' ? 'PHOTO' : undefined)
  const spatial = scope === 'missing' ? { hasLocation: false } : scope ? { clusterId: scope } : {}
  // 服务端先筛照片和视频。若仍混入辅助文件，只记录其原始位置，按需补齐当前页。
  let offset = (pageNum - 1) * pageSize
  for (const skipped of [...skippedFiles].sort((a, b) => a - b)) {
    if (skipped > offset) break
    offset++
  }
  const entries: CollectionMediaEntry[] = []
  let total: number
  // 防止接口忽略类型条件时一次遍历整个素材库。
  let remainingRequests = 16
  do {
    if (!remainingRequests--) throw new Error('素材筛选返回过多无效文件，请检查服务端类型筛选。')
    const rawPage = Math.floor(offset / pageSize) + 1
    const data = await getCollectionMediaPage({
      ...applied, ...spatial, mediaType, pageNum: rawPage, pageSize,
    }, signal, mixedPages)
    signal.throwIfAborted()
    total = data.total
    const start = offset % pageSize
    if (start >= data.entries.length) break
    for (const item of data.entries.slice(start)) {
      const ext = mediaExtension(item.media)
      const video = videoExtensions.has(ext)
      if ((mediaType !== 'PHOTO' && video) || (mediaType !== 'VIDEO' && photoExtensions.has(ext))) {
        if (video) item.media.mediaType = '10'
        entries.push(item)
      }
      else skippedFiles.add(offset)
      offset++
      if (entries.length === pageSize) break
    }
  } while (entries.length < pageSize && offset < total)
  return { entries, total: Math.max(0, total - skippedFiles.size) }
}
let retryPage = 1
async function loadPage(pageNum: number, index = 0, fromPreview = false): Promise<boolean> {
  pageRequest?.abort()
  const { signal } = pageRequest = new AbortController()
  pageLoading.value = true
  pageError.value = ''
  const scope = recordScope.value
  try {
    if (grid.expires <= Date.now()) {
      grid = newGridCache()
      if (recentGrids.has(scope)) recentGrids.set(scope, grid)
    }
    const cached = grid.pages.get(pageNum)
    const data = cached ?? await filteredPage(scope, pageNum, signal)
    if (signal.aborted) return false
    if (!cached && scope && scope !== 'missing') {
      if (grid.pages.size >= 4) grid.pages.delete(grid.pages.keys().next().value!)
      grid.pages.set(pageNum, data)
    }
    const last = Math.max(1, Math.ceil(data.total / pageSize))
    if (pageNum > last && !fromPreview) return loadPage(last)
    if (fromPreview && !data.entries[index]) throw new Error('素材列表已变化，请返回列表刷新。')
    filteredMedia.value = data.entries
    currentPage.value = pageNum
    pageTotal.value = data.total
    if (!scope) allMediaCount.value = data.total
    if (scope === 'missing' && applied.mediaType !== 'VIDEO') missingPhotoCount.value = data.total
    selectedIndex.value = index
    return true
  } catch (reason) {
    if (!signal.aborted) {
      if (fromPreview) throw reason
      retryPage = pageNum
      pageError.value = reason instanceof Error ? reason.message : '素材分页读取失败'
    }
    return false
  } finally {
    if (!signal.aborted) pageLoading.value = false
  }
}
function selectRecord(index: number) {
  if (pageLoading.value) return
  const absolute = (currentPage.value - 1) * pageSize + index
  if (absolute < 0 || absolute >= pageTotal.value) return
  if (index >= 0 && index < filteredMedia.value.length) selectedIndex.value = index
  else void loadPage(Math.floor(absolute / pageSize) + 1, absolute % pageSize)
}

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
let previewVersion = 0

const deviceOptions = computed(() => [...new Map(tasks.value.filter(item => item.droneSn).map(item => [item.droneSn!, { sn: item.droneSn!, name: item.deviceName }] as const)).values()])
const taskOptions = computed(() => [...new Map(tasks.value.map((item) => [item.id, item.name])).entries()])
const mediaSummaryTotal = computed(() => {
  if (allMediaCount.value != null) return allMediaCount.value
  const stats = summary.value
  if (mediaTypeFilter.value) return stats?.totalCount ?? clusterData.value?.totalCount
  if (stats?.photoCount != null && stats.videoCount != null) return stats.photoCount + stats.videoCount
  return undefined
})
const previewPosition = computed(() => (currentPage.value - 1) * pageSize + previewIndex.value + 1)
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
  return filteredMedia.value.filter(entry => entry.task.id === task.id).map(entry => toReviewMedia(entry.media,entry.task))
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
  return declaredType === '10' || videoExtensions.has(mediaExtension(media)) || declaredType.includes('VIDEO')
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
function localThumbnailUrl(media: Pick<LiveMediaItem, 'id' | 'localThumbnailUrl'>) {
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
function mediaSource(media: LiveMediaItem) {
  // 缩略图缺失时也不能把原视频或整页原图作为列表封面下载。
  return localThumbnailUrl(media) || media.thumbnail || (media.localFileUrl && !isVideoMedia(media)
    ? localThumbnailUrl({ id: media.id, localThumbnailUrl: '/api/v1/uav/media/thumb/' + media.id })
    : '')
}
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
  if (!media.originalUrl && !media.thumbnail && !media.localFileUrl && !media.transcodeFileUrl) {
    previewNotice.value = '当前素材没有可用的预览地址。'
    return
  }
  previewVersion++
  previewSwitching.value = false
  previewNotice.value = ''
  previewItems.value = items
  previewIndex.value = previewItems.value.findIndex((item) => item.task.id === task.id && item.media.id === media.id)
  selectedIndex.value = previewIndex.value
  const entry = previewItems.value[previewIndex.value]
  previewMedia.value = entry?.media || media
  previewTask.value = entry?.task || task
  resetPreviewTransform()
  resetVideoPlayback()
  if (isVideoMedia(previewMedia.value)) void startVideoPlayback(previewMedia.value)
}
function closePreview() {
  previewVersion++
  if (previewSwitching.value) { pageRequest?.abort(); pageLoading.value = false }
  previewSwitching.value = false
  previewNotice.value = ''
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
  const active = () => version === previewVersion
  const absolute = previewPosition.value - 1 + step
  if (absolute < 0 || absolute >= pageTotal.value) {
    previewNotice.value = absolute < 0 ? '已经是第一条素材' : '已经是最后一条素材'
    return
  }
  previewSwitching.value = true
  previewNotice.value = ''
  try {
    const page = Math.floor(absolute / pageSize) + 1
    const index = absolute % pageSize
    if (page !== currentPage.value) {
      if (!await loadPage(page, index, true) || !active()) return
      previewItems.value = filteredMedia.value
    }
    selectedIndex.value = index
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
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const relativeX = event.clientX - bounds.left - bounds.width / 2
  const relativeY = event.clientY - bounds.top - bounds.height / 2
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
async function loadTasks() {
  const version = ++loadVersion
  taskError.value = ''
  try {
    const result = await getUavFlightTaskOptions({ pageNum: 1, pageSize: 200, deptId: user.activeDeptId || undefined })
    if (version !== loadVersion) return
    const taskList = [...result.list]
    for (let pageNum = 2; taskList.length < result.total; pageNum++) {
      const next = await getUavFlightTaskOptions({ pageNum, pageSize: 200, deptId: user.activeDeptId || undefined })
      if (version !== loadVersion) return
      const known = new Set(taskList.map(task => task.id))
      const added = next.list.filter(task => !known.has(task.id))
      if (!added.length) throw new Error('任务分页未返回新的记录，请重试')
      taskList.push(...added)
    }
    tasks.value = taskList
  } catch {
    if (version === loadVersion) taskError.value = '采集任务选项读取失败'
  }
}
function retryData() {
  if (taskError.value) void loadTasks()
  if (summaryError.value) void loadSummary()
  if (clusterError.value) void loadClusters()
  if (pageError.value) void loadPage(retryPage)
}
watch(() => [user.currentUser?.id, user.activeDeptId, user.token], () => {
  tasks.value = []
  mapVersion.value++
  viewport = undefined
  mapView.value = undefined
  resetFilters()
  void loadTasks()
})
onMounted(() => {
  window.addEventListener('keydown', handlePreviewKey)
  applyFilters()
  void loadTasks()
})
onBeforeUnmount(() => {
  loadVersion++
  previewVersion++
  clearTimeout(mapTimer)
  summaryRequest?.abort()
  clusterRequest?.abort()
  pageRequest?.abort()
  videoTranscodeAbort?.abort()
  window.clearTimeout(videoLoadTimer)
  window.removeEventListener('keydown', handlePreviewKey)
})

</script>

<template>
  <div class="results-page" :class="{ embedded: props.embedded }">

    <main>
      <section class="collection-page">
        <header class="collection-heading">
          <div class="summary-strip">
            <div class="summary-card total-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="17" rx="2" /><path d="M9 3v3h6V3M8 11h3m-3 4h3m3-4h3m-3 4h3" /></svg></i><span><small>采集任务总数</small><strong><b>{{ summary?.taskCount ?? '—' }}</b><em>个</em></strong><p>当前已接入的飞行采集任务</p></span></div>
            <div class="summary-card image-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="15" height="15" rx="2" /><path d="M18 18v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h1" /><circle cx="16.5" cy="7.5" r="1.2" /><path d="m7 16 3.3-3.4 2.5 2 2.1-2.2L19 16" /></svg></i><span><small>素材总数</small><strong :title="summaryError || undefined"><b>{{ mediaSummaryTotal ?? '—' }}</b><em v-if="mediaSummaryTotal !== undefined">项</em></strong></span></div>
            <div class="summary-card device-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="5" r="2" /><circle cx="19" cy="5" r="2" /><circle cx="5" cy="19" r="2" /><circle cx="19" cy="19" r="2" /><path d="m6.5 6.5 4 4m7-4-4 4m-7 7 4-4m7 4-4-4" /><rect x="10" y="10" width="4" height="4" rx="1" /></svg></i><span><small>采集设备</small><strong><b>{{ summary?.deviceCount ?? '—' }}</b><em>台</em></strong><p>参与数据采集的设备数量</p></span></div>
            <div class="summary-card complete-card"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l3 3v15H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" /><path d="M15 3v4h3M8 11h7m-7 4h7m-7 4h5" /></svg></i><span><small>当前视野素材</small><strong><b>{{ clusterData?.visibleCount ?? "—" }}</b><em>项</em></strong><p>当前地图范围内有定位的素材</p></span></div>
          </div>
        </header>
        <header class="collection-toolbar">
          <input class="ui-filter-search" v-model="draftFilters.keyword" aria-label="搜索任务或数据名称" placeholder="搜索任务或数据名称..." @keyup.enter="applyFilters" />
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.mediaTypeFilter" aria-label="数据类型"><ElOption value="" label="全部类型" /><ElOption value="video" label="视频" /><ElOption value="image" label="图片" /></ElSelect></label>
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.taskFilter" aria-label="任务名称"><ElOption value="" label="全部任务" /><ElOption v-for="[id, name] in taskOptions" :key="id" :value="id" :label="String(name)" /></ElSelect></label>
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.timeFilter" aria-label="采集时间"><ElOption value="" label="全部时间" /><ElOption value="1" label="最近 1 天" /><ElOption value="7" label="最近 7 天" /><ElOption value="30" label="最近 30 天" /></ElSelect></label>
          <label class="select-control"><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.deviceFilter" aria-label="飞行设备"><ElOption value="" label="全部设备" /><ElOption v-for="item in deviceOptions" :key="item.sn" :value="item.sn" :label="item.name" /></ElSelect></label>
                  <FilterActions @query="applyFilters" @reset="resetFilters" />
        </header>

        <div v-if="taskError || summaryError || clusterError || pageError" class="collection-map-error" role="alert">
          <span>{{ [taskError, summaryError, clusterError, pageError].filter(Boolean).join(' · ') }}</span>
          <button @click="retryData">重试读取</button>
        </div>
        <CollectionPhotoMap :key="mapVersion" :initial-view="mapView" @view-change="rememberView" :media-type="mediaTypeFilter" :entries="filteredMedia" :clusters="clusterData" :missing-count="missingCount"
          :scope="recordScope" :page="currentPage" :page-size="pageSize" :total="pageTotal" :selected-index="selectedIndex"
          :loading="pageLoading" :cluster-loading="clusterLoading" :source="entry=>mediaSource(entry.media)"
          :thumbnail="cluster=>localThumbnailUrl({ id:String(cluster.latestMediaId), localThumbnailUrl:cluster.thumbnailUrl })"
          @viewport="updateViewport" @scope="selectScope" @page="loadPage" @select="selectRecord"
          @preview="entry=>openMedia(entry.media,entry.task,filteredMedia)" @srt="entry=>openSrtInfo(entry.media,entry.task)">
          <template #overlay>
    <OperationToast v-model="previewNotice" type="info" />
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
      <PhotoPreviewBar v-if="!isVideoMedia(previewMedia)" :name="previewMedia.name" :time="previewMedia.capturedAt"
        :index="previewPosition" :total="pageTotal" :scale="previewScale"
        :url="localMediaUrl(previewMedia) || previewMedia.originalUrl" :notice="mediaCacheHint(previewMedia)" @reset="resetPreviewTransform" />
      <footer v-else class="preview-caption"><strong>{{ previewMedia.name }}</strong><span>{{ previewPosition }} / {{ pageTotal }}</span><small>方向键切换　Esc 退出</small><small v-if="mediaCacheHint(previewMedia)" class="preview-cache-hint" :title="mediaCacheHint(previewMedia)">{{ mediaCacheHint(previewMedia) }}</small><a v-if="isVideoMedia(previewMedia) && videoDownloadUrl(previewMedia)" class="preview-video-download" :href="videoDownloadUrl(previewMedia)" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" download>下载原视频</a></footer>
    </div>
    <SrtInfoDialog v-if="srtContext" :plan-name="srtContext.planName" :media="srtContext.media" @close="srtContext = undefined" />
          </template></CollectionPhotoMap>
      </section>
    </main>


  </div>
</template>

<style scoped lang="scss">
.search-control input:focus::placeholder { opacity: 0; }
.results-page{width:100%;height:100dvh;min-height:0;display:flex;flex-direction:column;color:#243550;background:#f2f6fb;font-family:var(--ui-font)}.results-page.embedded{height:100%}.results-page>main{min-height:0;flex:1;overflow:hidden}.collection-page{height:100%;min-height:0;display:flex;flex-direction:column;padding:16px 20px 12px;overflow:hidden}.collection-toolbar{display:grid;grid-template-columns:minmax(340px,4fr) repeat(4,minmax(0,1fr));align-items:center;gap:14px;margin-bottom:16px}.search-control,.select-control{height:44px;display:flex;align-items:center;overflow:hidden;border:1px solid #dbe3ed;border-radius:7px;background:#fff;box-shadow:0 1px 2px #24405d0a}.search-control i,.select-control i{width:42px;flex:0 0 42px;color:#647590;font-size:21px;font-style:normal;text-align:center}.search-control input,.select-control select{min-width:0;height:100%;flex:1;border:0;outline:0;color:#34445e;background:#fff;font-size:14px}.search-control input::placeholder{color:#8996a9}.select-control select{padding:0 28px 0 3px;cursor:pointer}.toolbar-actions{display:flex;justify-content:flex-end;gap:12px}.toolbar-actions button{height:46px;padding:0 18px;border:1px solid #477bf3;border-radius:6px;color:#3470eb;background:#fff;font-size:14px;font-weight:600;white-space:nowrap;cursor:pointer}.toolbar-actions button.primary{color:#fff;background:linear-gradient(135deg,#435ff3,#2f7bf5);box-shadow:0 5px 14px #3868ef2e}.toolbar-actions b{margin-right:7px;font-size:20px;font-weight:400;vertical-align:-1px}.task-groups{min-height:0;flex:1;display:flex;flex-direction:column;gap:12px;overflow-y:auto;padding-right:2px}.task-group{flex:0 0 auto;overflow:hidden;border:1px solid #e0e7ef;border-radius:9px;background:#fff;box-shadow:0 2px 8px #263f6410}.task-group__header{width:100%;height:56px;display:grid;grid-template-columns:19px 25px minmax(220px,1fr) auto auto 6px auto 6px minmax(130px,auto) 24px;align-items:center;gap:8px;padding:0 14px;border:0;color:#53627a;background:#fff;text-align:left;cursor:pointer}.task-group__header .chevron{color:#31425c;font-size:27px;font-style:normal;transform:rotate(0);transition:.18s}.task-group.expanded .chevron{transform:rotate(90deg)}.task-group__header .folder{color:#477ff3;font-size:20px;font-style:normal}.task-group__header strong{overflow:hidden;color:#243550;font-size:16px;text-overflow:ellipsis;white-space:nowrap}.task-group__header em{padding:5px 9px;border-radius:4px;color:#3475e8;background:#eaf2ff;font-size:12px;font-style:normal}.task-group__header em.complete{color:#2a9874;background:#e4f7ef}.task-group__header em.running{color:#3282e6;background:#e5f1ff}.task-group__header span{white-space:nowrap}.task-group__header small{color:#c6cfdb}.task-group__header>b{border:0;color:#4c5c75;background:transparent;font-size:20px;text-align:center}.task-group__body{padding:10px 16px 16px;border-top:1px solid #edf1f5}.media-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}.media-card{min-width:0;overflow:hidden;padding:0;border:1px solid #dfe6ee;border-radius:6px;color:#283950;background:#fff;box-shadow:0 3px 10px #263e5b17;text-align:left;cursor:pointer;transition:.18s}.media-card:hover{border-color:#79a6ff;box-shadow:0 6px 16px #376cb62b;transform:translateY(-2px)}.media-preview{height:130px;display:grid;place-items:center;overflow:hidden;color:#8291a5;background:linear-gradient(135deg,#dfe8ef,#cbd9e4)}.media-preview img{width:100%;height:100%;object-fit:cover}.media-card>div:last-child{position:relative;padding:10px 12px}.media-card strong{display:block;padding-right:30px;overflow:hidden;font-size:14px;text-overflow:ellipsis;white-space:nowrap}.media-card b{position:absolute;top:6px;right:9px;color:#53627a;font-size:15px}.media-card small{display:block;margin-top:6px;color:#8895a7;font-size:12px}.group-state,.page-state{min-height:120px;display:grid;place-items:center;color:#7b899b}.page-state{height:100%}.error-state{color:#c4515b}.error-state button{margin-left:10px;padding:6px 10px;border:1px solid #d58087;border-radius:4px;color:#b9434d;background:#fff;cursor:pointer}.collection-pagination{height:52px;flex:0 0 52px;display:flex;align-items:end;justify-content:space-between;color:#718096;font-size:13px}.collection-pagination nav{display:flex;align-items:center;gap:7px}.collection-pagination select,.collection-pagination button,.collection-pagination input{height:34px;border:1px solid #d5deea;border-radius:5px;color:#53627a;background:#fff}.collection-pagination select{padding:0 25px 0 10px}.collection-pagination button{min-width:34px;padding:0 9px;cursor:pointer}.collection-pagination button.active{color:#fff;border-color:#3678ef;background:#3678ef}.collection-pagination button:disabled{opacity:.45;cursor:not-allowed}.collection-pagination label{margin-left:10px}.collection-pagination input{width:43px;margin:0 5px;text-align:center}.data-notice{position:fixed;z-index:60;top:92px;left:50%;padding:10px 18px;border-radius:5px;color:#fff;background:#243853e8;box-shadow:0 6px 20px #1c2d4866;transform:translateX(-50%)}.notice-enter-active,.notice-leave-active{transition:.2s}.notice-enter-from,.notice-leave-to{opacity:0;transform:translate(-50%,-8px)}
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
.collection-toolbar { grid-template-columns:minmax(260px,2fr) repeat(4,minmax(0,1fr)) auto; gap:12px; margin-bottom:14px; padding:11px; border:1px solid #dfe7f0; border-radius:10px; background:#ffffffd6; box-shadow:0 4px 16px #263e5d12; }
.search-control,.select-control { border-color:#d7e1ec; box-shadow:0 1px 3px #294b710d; transition:border-color .18s,box-shadow .18s; }
.select-control select { width:100%; padding-left:15px; color:#3f526d; font-weight:500; }
.select-control:hover { background:#315f91; border-color:#315f91; }
.select-control:hover select { color:#fff; background:transparent; }
.select-control:hover select option { color:#3f526d; background:#fff; }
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
.preview-mask { position:fixed; inset:0; z-index:2000; display:flex; flex-direction:column; padding:0; background:#081822; }
.preview-image-stage { position:relative; flex:1; min-height:0; width:100%; display:flex; align-items:center; justify-content:center; overflow:hidden; cursor:zoom-in; touch-action:none; user-select:none; }
.preview-image-stage.zoomed { cursor:grab; }
.preview-image-stage.dragging { cursor:grabbing; }
.preview-image-stage img { width:100%; height:100%; max-width:none; max-height:none; object-fit:contain; transform-origin:center; transition:transform .08s ease-out; will-change:transform; pointer-events:none; }
.preview-image-stage.dragging img { transition:none; }
.preview-video-stage { position:relative; width:calc(100vw - 220px); height:calc(100vh - 162px); display:flex; align-items:center; justify-content:center; overflow:hidden; background:#02060a; box-shadow:0 16px 55px #000b; }
.preview-mask.is-video .preview-video-stage { flex:1; min-height:0; width:100%; height:auto; box-shadow:none; }
.preview-mask.is-video .preview-caption { position:static; flex:none; justify-content:flex-start; width:100%; min-height:50px; box-sizing:border-box; padding:8px 17px; border-top:1px solid #203949; color:#e6f4f8; background:#102735; }
.video-loading { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; color:#b9c8d5; background:#07111ddd; font-size:13px; pointer-events:none; }
.video-loading i { width:32px; height:32px; border:3px solid #648399; border-top-color:#58c7ff; border-radius:50%; animation:video-loading-spin .8s linear infinite; }
.preview-video-download { flex:none; margin-left:auto; padding:0; border:0; color:#168eae; background:transparent; font-size:12px; font-weight:700; text-decoration:none; white-space:nowrap; cursor:pointer; }
.preview-video-download:hover { color:#168eae; }
@keyframes video-loading-spin { to { transform:rotate(360deg); } }
.preview-close { position:absolute; cursor:pointer; z-index:12; top:14px; right:14px; width:32px; height:32px; display:grid; place-items:center; padding:0; border:1px solid #8eb9c9; border-radius:4px; color:#dff4fc; background:#0b3449e8; box-shadow:0 3px 10px #00152355; transition:.18s; }
.preview-close:hover { border-color:#7fc9ff; background:#24669a; }
.preview-close svg { width:16px; height:16px; fill:none; stroke:currentColor; stroke-width:2.2; stroke-linecap:round; stroke-linejoin:round; }
.preview-nav { position:absolute; z-index:4; top:calc(50% - 25px); width:44px; height:52px; border:1px solid #ffffff66; border-radius:7px; color:#fff; background:#0b3449b8; font-size:35px; line-height:1; cursor:pointer; transform:translateY(-50%); }
.preview-nav:hover { background:#187f9f; }
.preview-nav:disabled { opacity:.5; cursor:wait; }
.preview-notice { position:absolute; z-index:13; left:50%; bottom:70px; max-width:calc(100% - 80px); transform:translateX(-50%); margin:0; padding:10px 16px; border:1px solid #5d8fa5; border-radius:6px; color:#e6f4f8; background:#102d40ed; font-size:13px; text-align:center; pointer-events:none; }
.preview-prev { left:24px; }
.preview-next { right:24px; }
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
  .collection-toolbar { grid-template-columns:minmax(230px,1.8fr) repeat(4,minmax(0,1fr)) auto; gap:8px; padding:8px; }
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
</style>
