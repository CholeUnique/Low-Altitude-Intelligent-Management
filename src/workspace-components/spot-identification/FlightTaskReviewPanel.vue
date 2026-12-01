<script setup lang="ts">
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import FilterActions from '@/components/FilterActions.vue'
import { ElTooltip } from 'element-plus'
import RegionStepSelect from '@/components/RegionStepSelect.vue'
import { Calendar, FolderOpened, Picture, VideoCamera } from '@element-plus/icons-vue'
import { isMockMode } from '@/api/client'
import { prepareTranscodedVideo, originalVideoUrl } from '@/utils/video-transcode'
import { getUavMediaSummary, type UavMediaSummary } from '@/api/patrol'
import { getMetadataOptions, type MetadataOption } from '@/api/metadata'
import { regionPaths } from '@/utils/region-path'
import { algorithms } from '@/mocks/algorithm-catalog'
import type { RecognitionSpotCreateResult } from '@/api/recognition-spot'
import {
  getFlightReviewMedia,
  getFlightReviewMediaFile,
  getFlightReviewPlanRegion,
  getFlightReviewResultPage,
  getFlightReviewTasks,
  getFlightPlanDevices,
  recalculateFlightPlanRegion,
  type FlightReviewMedia,
  type FlightReviewPlan,
  type FlightReviewTask,
  type FlightReviewPage,
  type FlightPlanDevice,
  type FlightReviewResultQuery,
} from '@/api/flight-review'
import { useUserStore } from '@/stores/user'
import SpotUploadDialog from './SpotUploadDialog.vue'
import SharedVideoPlayer from './SharedVideoPlayer.vue'
import PhotoLocationControl from './PhotoLocationControl.vue'

const SrtInfoDialog = defineAsyncComponent(() => import('./SrtInfoDialog.vue'))

interface PlanRow {
  plan: FlightReviewPlan
  tasks: FlightReviewTask[]
  media: FlightReviewMedia[]
  routeType: string
  taskType: string
  device: string
  devices: FlightPlanDevice[]
  completedAt: string
  durationMinutes?: number
  imageCount: number
  videoCount: number
  otherCount: number
  mediaFailed: boolean
  mediaPending: boolean
  fileCount?: number
}

const user = useUserStore()
const plans = ref<FlightReviewPlan[]>([])
const resultTotal = ref(0)
const tasks = ref<FlightReviewTask[]>([])
const planDevices = ref<Record<string, FlightPlanDevice[]>>({})
const deviceLoadFailed = ref(false)
const mediaByTask = ref<Record<string, FlightReviewMedia[]>>({})
const failedMediaTasks = ref<string[]>([])
const completedMediaTaskIds = ref<string[]>([])
const loading = ref(false)
const planMediaTotals = ref<Record<string, number>>({})
const departmentMediaSummary = ref<UavMediaSummary>({})
const summaryFailed = ref(false)
const openingPlanId = ref('')
const exporting = ref(false)
const actionError = ref('')
/** 非阻断性提示（如区划重算未判定），用浮动提示而不是占一行表内警告条。 */
const actionNotice = ref('')
/** 浮动提示 3 秒后自动消失；手动关闭或换成新提示会重置计时。 */
let errorToastTimer: ReturnType<typeof setTimeout> | undefined
let noticeToastTimer: ReturnType<typeof setTimeout> | undefined
watch(actionError, (value) => {
  if (errorToastTimer) { clearTimeout(errorToastTimer); errorToastTimer = undefined }
  if (value) errorToastTimer = setTimeout(() => { actionError.value = '' }, 3000)
})
watch(actionNotice, (value) => {
  if (noticeToastTimer) { clearTimeout(noticeToastTimer); noticeToastTimer = undefined }
  if (value) noticeToastTimer = setTimeout(() => { actionNotice.value = '' }, 3000)
})
let pendingMedia = new Map<string, Promise<void>>()
const error = ref('')
const planKeyword = ref('')
const routeTypeFilter = ref('')
const taskTypeFilter = ref('')
const deviceFilter = ref('')
/** 区划筛选的“未判定”哨兵值：后端按轨迹未判定区划时 regionCode 为空。 */
const regionFilter = ref('')
const regionPathLabels = ref(new Map<string, string>())
const regionOptions = ref<MetadataOption[]>([])
function regionLevel(code: string, nodes = regionOptions.value, level = 1): number {
  for (const node of nodes) {
    if (node.code === code) return level
    const childLevel = node.children?.length ? regionLevel(code, node.children, level + 1) : 0
    if (childLevel) return childLevel
  }
  return 0
}
const regionMetadataReady = ref(false)
const regionMetadataAvailable = ref(false)
const attemptedRegionPlans = new Set<string>()
function regionLabel(plan: FlightReviewPlan) {
  if (!plan.regionCode) return '未判定'
  return regionPathLabels.value.get(plan.regionCode) || plan.regionName || plan.regionCode
}
const startDate = ref('')
const endDate = ref('')
const resultTypeFilter = ref('')
const draftFilters = reactive({ planKeyword: '', regionFilter: '', routeTypeFilter: '', taskTypeFilter: '', deviceFilter: '', startDate: '', endDate: '', resultTypeFilter: '' })
function applyFilters() {
  if (draftFilters.regionFilter && regionLevel(draftFilters.regionFilter) !== 3) {
    actionError.value = '请选择省、市下的区县后再查询。'
    return
  }
  planKeyword.value = draftFilters.planKeyword; regionFilter.value = draftFilters.regionFilter; routeTypeFilter.value = draftFilters.routeTypeFilter
  taskTypeFilter.value = draftFilters.taskTypeFilter; deviceFilter.value = draftFilters.deviceFilter; startDate.value = draftFilters.startDate
  endDate.value = draftFilters.endDate; resultTypeFilter.value = draftFilters.resultTypeFilter; currentPage.value = 1
}
function resetFilters() { Object.assign(draftFilters, { planKeyword: '', regionFilter: '', routeTypeFilter: '', taskTypeFilter: '', deviceFilter: '', startDate: '', endDate: '', resultTypeFilter: '' }); applyFilters() }
const currentPage = ref(1)
const pageSize = ref(16)
const detailPlanId = ref('')
const previewMediaId = ref('')
const mediaFullscreen = ref(false)
const previewImageScale = ref(1)
const previewImageOffsetX = ref(0)
const previewImageOffsetY = ref(0)
const previewImageDragging = ref(false)
const videoPlayer = ref<InstanceType<typeof SharedVideoPlayer>>()
const srtContext = shallowRef<{ planName: string; media: FlightReviewMedia }>()
const previewState = ref<'loading' | 'ready' | 'error'>('loading')
const previewFailure = ref<'missing' | 'unsupported' | 'timeout' | 'image' | 'video'>('missing')
const previewVideoUrl = ref('')
let previewVideoOriginal = false
const transcodeProgress = ref<number>()
const transcodeError = ref('')
const previewImageUrl = ref('')
const previewImageSource = ref<'local' | 'original' | 'thumbnail' | ''>('')
const imageFallbackUsed = ref(false)
const downloadBusy = ref(false)
const downloadError = ref('')
const mediaPreviewStatus = ref<Record<string, 'ready' | 'error'>>({})
const uploadVisible = ref(false)
const uploadMessage = ref('')
let uploadToastTimer: ReturnType<typeof setTimeout> | undefined
const aiPlan = ref<FlightReviewPlan | null>(null)
const selectedAlgorithmId = ref('')
const aiUnavailable = ref(false)
let aiNoticeTimer: ReturnType<typeof setTimeout> | undefined
const aiAlgorithms = algorithms.filter(algorithm => algorithm.family === 'ai')
let videoLoadTimer: ReturnType<typeof setTimeout> | undefined
let loadVersion = 0
let previewRequestVersion = 0
let previewAbortController: AbortController | undefined
let previewObjectUrl = ''
let previewFileBlob: Blob | undefined
let previewFileKey = ''
let previewImagePointerId: number | undefined
let previewImageDragStartX = 0
let previewImageDragStartY = 0
let previewImageDragOriginX = 0
let previewImageDragOriginY = 0

const previewImageStyle = computed(() => ({
  transform: `translate3d(${previewImageOffsetX.value}px, ${previewImageOffsetY.value}px, 0) scale(${previewImageScale.value})`,
}))

function resetPreviewImageTransform() {
  previewImageScale.value = 1
  previewImageOffsetX.value = 0
  previewImageOffsetY.value = 0
  previewImageDragging.value = false
  previewImagePointerId = undefined
}

function zoomPreviewImage(event: WheelEvent) {
  if (!previewMedia.value || mediaKind(previewMedia.value) !== 'image' || previewState.value !== 'ready') return
  event.preventDefault()
  const stage = event.currentTarget as HTMLElement
  const rect = stage.getBoundingClientRect()
  const oldScale = previewImageScale.value
  const nextScale = Math.min(8, Math.max(1, oldScale * (event.deltaY < 0 ? 1.15 : 1 / 1.15)))
  if (nextScale === oldScale) return
  const relativeX = event.clientX - (rect.left + rect.width / 2)
  const relativeY = event.clientY - (rect.top + rect.height / 2)
  previewImageOffsetX.value = relativeX - (relativeX - previewImageOffsetX.value) * (nextScale / oldScale)
  previewImageOffsetY.value = relativeY - (relativeY - previewImageOffsetY.value) * (nextScale / oldScale)
  previewImageScale.value = nextScale
  if (nextScale === 1) resetPreviewImageTransform()
}

function startPreviewImageDrag(event: PointerEvent) {
  if (previewImageScale.value <= 1 || event.button !== 0 || (event.target as HTMLElement).closest('button')) return
  previewImagePointerId = event.pointerId
  previewImageDragging.value = true
  previewImageDragStartX = event.clientX
  previewImageDragStartY = event.clientY
  previewImageDragOriginX = previewImageOffsetX.value
  previewImageDragOriginY = previewImageOffsetY.value
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function movePreviewImageDrag(event: PointerEvent) {
  if (!previewImageDragging.value || previewImagePointerId !== event.pointerId) return
  previewImageOffsetX.value = previewImageDragOriginX + event.clientX - previewImageDragStartX
  previewImageOffsetY.value = previewImageDragOriginY + event.clientY - previewImageDragStartY
}

function endPreviewImageDrag(event: PointerEvent) {
  if (previewImagePointerId !== event.pointerId) return
  previewImageDragging.value = false
  previewImagePointerId = undefined
  const stage = event.currentTarget as HTMLElement
  if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId)
}

function openAiRecognition(plan: FlightReviewPlan) {
  if (aiNoticeTimer) clearTimeout(aiNoticeTimer)
  selectedAlgorithmId.value = ''
  aiUnavailable.value = false
  aiPlan.value = plan
}
function showAiUnavailable() {
  if (!selectedAlgorithmId.value) return
  if (aiNoticeTimer) clearTimeout(aiNoticeTimer)
  aiUnavailable.value = true
  aiNoticeTimer = setTimeout(() => { aiUnavailable.value = false }, 3000)
}
function handleSpotUploaded(result: RecognitionSpotCreateResult) {
  uploadVisible.value = false
  uploadMessage.value = `成功导入 ${result.count || result.spotNos?.length || 0} 个疑似图斑，当前为待人工审核状态。可前往场景异常识别查看。`
  if (uploadToastTimer) clearTimeout(uploadToastTimer)
  uploadToastTimer = setTimeout(() => { uploadMessage.value = '' }, 5000)
}

function mediaKind(media: FlightReviewMedia): 'image' | 'video' | 'other' {
  const type = media.type.toLowerCase()
  const extension = media.fileName.split(/[?#]/)[0]?.match(/\.([^.]+)$/)?.[1]?.toLowerCase() || ''
  if (type.includes('video') || ['mp4', 'mov', 'avi', 'm4v', 'mkv', 'webm'].includes(extension)) return 'video'
  if (type.includes('photo') || type.includes('image') || ['jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'bmp'].includes(extension)) return 'image'
  return 'other'
}

function mediaKey(media: FlightReviewMedia) { return `${media.taskId}:${media.id}` }
function mediaRank(media: FlightReviewMedia) {
  const kind = mediaKind(media)
  if (kind === 'other' || !(media.originalUrl || ((media.localFileUrl || media.transcodeFileUrl || (kind === 'image' && media.thumbnailUrl))))) return 3
  const status = mediaPreviewStatus.value[mediaKey(media)]
  return status === 'ready' ? 0 : status === 'error' ? 2 : 1
}
function clearVideoTimer() {
  if (videoLoadTimer) clearTimeout(videoLoadTimer)
  videoLoadTimer = undefined
}
function markPreviewReady() {
  clearVideoTimer()
  const media = previewMedia.value
  if (!media) return
  previewState.value = 'ready'
  mediaPreviewStatus.value = { ...mediaPreviewStatus.value, [mediaKey(media)]: 'ready' }
}
function markPreviewFailed(reason: 'missing' | 'unsupported' | 'timeout' | 'image' | 'video') {
  clearVideoTimer()
  if ((reason === 'video' || reason === 'timeout') && previewVideoOriginal && !isMockMode()) {
    previewVideoOriginal = false
    videoPlayer.value?.pause()
    void initializePreview(true)
    return
  }
  previewState.value = 'error'
  previewFailure.value = reason
  const media = previewMedia.value
  if (media) mediaPreviewStatus.value = { ...mediaPreviewStatus.value, [mediaKey(media)]: 'error' }
}
function releasePreviewFile() {
  if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl)
  previewObjectUrl = ''
  previewFileBlob = undefined
  previewFileKey = ''
}
function useRemoteImage(media: FlightReviewMedia) {
  if (media.originalUrl) {
    previewImageSource.value = 'original'
    previewImageUrl.value = media.originalUrl
  } else if (media.thumbnailUrl) {
    previewImageSource.value = 'thumbnail'
    imageFallbackUsed.value = true
    previewImageUrl.value = media.thumbnailUrl
  } else {
    markPreviewFailed(media.localFileUrl ? 'image' : 'missing')
  }
}
function handlePreviewImageError() {
  const media = previewMedia.value
  if (!media) return
  if (previewImageSource.value === 'local') {
    releasePreviewFile()
    useRemoteImage(media)
    return
  }
  if (previewImageSource.value === 'original' && media.thumbnailUrl) {
    previewImageSource.value = 'thumbnail'
    imageFallbackUsed.value = true
    previewImageUrl.value = media.thumbnailUrl
    return
  }
  markPreviewFailed('image')
}
async function initializePreview(forceTranscode = false) {
  const version = ++previewRequestVersion
  previewAbortController?.abort()
  previewAbortController = undefined
  releasePreviewFile()
  clearVideoTimer()
  const media = previewMedia.value
  previewState.value = 'loading'
  previewFailure.value = 'missing'
  previewImageUrl.value = ''
  previewVideoUrl.value = ''
  previewVideoOriginal = false
  transcodeProgress.value = undefined
  transcodeError.value = ''
  previewImageSource.value = ''
  imageFallbackUsed.value = false
  downloadError.value = ''
  if (!media) return
  const kind = mediaKind(media)
  if (kind === 'other') { markPreviewFailed('unsupported'); return }
  if (kind === 'image') {
    if (media.localFileUrl) {
      const controller = new AbortController()
      previewAbortController = controller
      try {
        const file = await getFlightReviewMediaFile(media.localFileUrl, controller.signal)
        if (version !== previewRequestVersion) return
        previewFileBlob = file
        previewFileKey = mediaKey(media)
        previewObjectUrl = URL.createObjectURL(file)
        previewImageSource.value = 'local'
        previewImageUrl.value = previewObjectUrl
      } catch {
        if (version === previewRequestVersion) useRemoteImage(media)
      } finally {
        if (version === previewRequestVersion) previewAbortController = undefined
      }
    } else {
      useRemoteImage(media)
    }
    return
  }
  if (isMockMode()) {
    if (!media.originalUrl) { markPreviewFailed('missing'); return }
    previewVideoUrl.value = media.originalUrl
  } else {
    const controller = new AbortController()
    previewAbortController = controller
    try {
      const url = await prepareTranscodedVideo(media, controller.signal, progress => { if (version === previewRequestVersion) transcodeProgress.value = progress }, forceTranscode, {
        onSource: source => { if (version === previewRequestVersion) previewVideoOriginal = source === 'original' },
      })
      if (version !== previewRequestVersion) return
      previewVideoUrl.value = url
    } catch (reason) {
      if (version === previewRequestVersion) { transcodeError.value = reason instanceof Error ? reason.message : '视频转码失败'; markPreviewFailed('video') }
      return
    } finally {
      if (version === previewRequestVersion) previewAbortController = undefined
    }
  }
  videoLoadTimer = setTimeout(() => {
    if (previewState.value === 'loading') markPreviewFailed('timeout')
  }, 20_000)
}
function previewErrorTitle() {
  if (previewFailure.value === 'missing') return '后端未返回可预览地址'
  if (previewFailure.value === 'unsupported') return '当前文件格式不支持在线预览'
  if (previewFailure.value === 'timeout') return '视频读取超时'
  return mediaKind(previewMedia.value!) === 'video' ? '当前浏览器无法播放该视频' : '图片加载失败'
}
function previewErrorDescription() {
  if (previewFailure.value === 'missing') return '当前文件缺少预览地址；若有原文件地址，可下载后在本地打开。'
  if (previewFailure.value === 'unsupported') return '该文件不是浏览器可直接显示的图片或视频格式，请下载原文件查看。'
  if (previewFailure.value === 'timeout') return '浏览器在 20 秒内未取得可播放数据，可能与视频分段读取、服务响应或编码有关。'
  if (previewFailure.value === 'video' && transcodeError.value) return transcodeError.value
  if (previewFailure.value === 'video') return '可能由 HEVC/H.265 编码、跨域限制或服务端响应格式异常导致，可下载原视频后使用本地播放器打开。'
  return previewMedia.value?.localFileUrl
    ? '后端文件地址、原图及缩略图均未能读取，请检查文件接口权限、地址和图片格式。'
    : '原图及可用缩略图均未能读取，可能是文件地址失效、跨域限制或图片格式不受浏览器支持。'
}
/**
 * 后端本地副本状态提示：本地已可读取时不显示。
 * 展示本地缓存状态；后端仍可能通过云端提供原文件。
 */
function mediaCacheHint(media?: FlightReviewMedia) {
  if (!media || media.localFileUrl) return ''
  if (media.fileCleaned === 1) return '后端本地文件已清理'
  if (media.downloadStatus === 1) return '后端正在缓存原文件'
  if (media.downloadStatus === 3) return '后端缓存原文件失败'
  if (media.downloadStatus === 0) return '后端尚未缓存原文件'
  return ''
}
function videoDownloadUrl(media: FlightReviewMedia) {
  if (isMockMode()) return media.originalUrl
  return /^\d+$/.test(media.id) ? originalVideoUrl(media.id) : ''
}
async function downloadPreviewMedia() {
  const media = previewMedia.value
  if (!media?.localFileUrl || downloadBusy.value) return
  downloadBusy.value = true
  downloadError.value = ''
  try {
    const file = previewFileKey === mediaKey(media) && previewFileBlob
      ? previewFileBlob
      : await getFlightReviewMediaFile(media.localFileUrl)
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = media.fileName || '飞行成果文件'
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch {
    downloadError.value = '后端文件下载失败，请检查文件接口权限或稍后重试。'
  } finally {
    downloadBusy.value = false
  }
}
function toggleMediaFullscreen() {
  if (previewState.value !== 'ready') return
  mediaFullscreen.value = !mediaFullscreen.value
}
function switchDetailMedia(step: number) {
  const items = detailMedia.value
  const index = items.findIndex((item) => mediaKey(item) === previewMediaId.value)
  if (items.length < 2 || index < 0) return
  previewMediaId.value = mediaKey(items[(index + step + items.length) % items.length]!)
}
function handleDetailKeydown(event: KeyboardEvent) {
  if (srtContext.value) return
  if (!mediaFullscreen.value) return
  if (event.key === 'Escape') mediaFullscreen.value = false
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') switchDetailMedia(-1)
  else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') switchDetailMedia(1)
  else return
  event.preventDefault()
}
function closeDetail() {
  srtContext.value = undefined
  previewRequestVersion += 1
  mediaFullscreen.value = false
  detailPlanId.value = ''
  previewMediaId.value = ''
  clearVideoTimer()
  previewAbortController?.abort()
  previewAbortController = undefined
  releasePreviewFile()
}

function display(value: string | undefined) { return value?.trim() || '--' }
function dateTime(value: string) { return value ? value.replace('T', ' ').slice(0, 16) : '--' }
function timeValue(value: string) {
  const result = Date.parse(value.replace(' ', 'T'))
  return Number.isFinite(result) ? result : undefined
}
function durationOf(task: FlightReviewTask) {
  const start = timeValue(task.startTime)
  const end = timeValue(task.endTime)
  return start === undefined || end === undefined || end < start ? undefined : (end - start) / 60000
}
function routeTypeLabel(value: string) {
  const normalized = value.toUpperCase()
  if (!normalized) return '--'
  if (normalized.includes('MAPPING2D') || normalized.includes('ORTHO')) return '正射航线'
  if (normalized.includes('MAPPING3D') || normalized.includes('OBLIQUE')) return '倾斜航线'
  if (normalized.includes('STRIP') || normalized.includes('LINEAR')) return '带状航线'
  if (normalized.includes('GRID')) return '网格航线'
  if (normalized.includes('WAYPOINT')) return '航点航线'
  return value
}
function taskTypeLabel(value: string) {
  const code = value?.trim()
  const labels: Record<string, string> = { '1': '立即执行', '2': '定时执行', '3': '重复执行', '4': '一键起飞' }
  return code ? labels[code] || `类型 ${code}` : '--'
}

async function readAll<T>(request: (pageNum: number) => Promise<FlightReviewPage<T>>): Promise<T[]> {
  const first = await request(1)
  const all = [...first.records]
  const pageCount = Math.ceil(first.total / first.pageSize)
  for (let pageNum = 2; pageNum <= pageCount; pageNum += 4) {
    const pages = await Promise.all(Array.from({ length: Math.min(4, pageCount - pageNum + 1) }, (_, offset) => request(pageNum + offset)))
    pages.forEach((next) => all.push(...next.records))
  }
  return all
}

function publishTaskMedia(taskId: string, media: FlightReviewMedia[], version: number) {
  if (version !== loadVersion) return
  mediaByTask.value = { ...mediaByTask.value, [taskId]: media }
}

async function loadTaskMedia(taskId: string, version: number) {
  if (completedMediaTaskIds.value.includes(taskId) && !failedMediaTasks.value.includes(taskId)) return
  const existing = pendingMedia.get(taskId)
  if (existing) return existing
  const pending = readTaskMedia(taskId, version)
  pendingMedia.set(taskId, pending)
  try { await pending } finally { if (pendingMedia.get(taskId) === pending) pendingMedia.delete(taskId) }
}

async function readTaskMedia(taskId: string, version: number) {
  const deptId = user.activeDeptId
  try {
    const first = await getFlightReviewMedia(taskId, 1, 200, deptId)
    if (version !== loadVersion) return
    publishTaskMedia(taskId, first.records, version)
    const pageCount = Math.ceil(first.total / first.pageSize)
    if (pageCount > 1) {
      const remaining: FlightReviewMedia[][] = new Array(pageCount - 1)
      let nextPage = 2
      let pageFailed = false
      async function readNextPages() {
        while (nextPage <= pageCount && version === loadVersion && !pageFailed) {
          const pageNum = nextPage++
          try {
            const result = await getFlightReviewMedia(taskId, pageNum, 200, deptId)
            remaining[pageNum - 2] = result.records
          } catch (error) {
            pageFailed = true
            throw error
          }
        }
      }
      const pageResults = await Promise.allSettled(Array.from({ length: Math.min(2, pageCount - 1) }, () => readNextPages()))
      if (pageResults.some((result) => result.status === 'rejected')) throw new Error('部分成果分页读取失败')
      if (version !== loadVersion) return
      publishTaskMedia(taskId, [...first.records, ...remaining.flat()], version)
    }
    failedMediaTasks.value = failedMediaTasks.value.filter(id => id !== taskId)
  } catch {
    if (version !== loadVersion) return
    failedMediaTasks.value = [...failedMediaTasks.value, taskId]
  } finally {
    if (version === loadVersion && !completedMediaTaskIds.value.includes(taskId)) completedMediaTaskIds.value = [...completedMediaTaskIds.value, taskId]
  }
}

async function forEachTask(taskList: FlightReviewTask[], version: number, read: (task: FlightReviewTask) => Promise<void>) {
  let index = 0
  await Promise.all(Array.from({ length: Math.min(3, taskList.length) }, async () => {
    while (version === loadVersion && index < taskList.length) {
      const task = taskList[index++]
      if (task) await read(task)
    }
  }))
}

async function loadDepartmentSummary(version: number) {
  try {
    const result = await getUavMediaSummary(user.activeDeptId)
    if (version === loadVersion) departmentMediaSummary.value = result
  } catch { if (version === loadVersion) summaryFailed.value = true }
}

function resultQuery(pageNum = currentPage.value, size = pageSize.value): FlightReviewResultQuery {
  return {
    deptId: user.activeDeptId, pageNum, pageSize: size,
    keyword: planKeyword.value.trim() || undefined,
    regionCode: regionFilter.value || undefined, waylineType: routeTypeFilter.value || undefined,
    type: taskTypeFilter.value || undefined, droneSn: deviceFilter.value || undefined,
    startTime: startDate.value ? `${startDate.value}T00:00:00` : undefined,
    endTime: endDate.value ? `${endDate.value}T23:59:59` : undefined,
    mediaType: resultTypeFilter.value === 'image' ? 'photo' : resultTypeFilter.value || undefined,
  }
}

async function loadData() {
  const version = ++loadVersion
  closeDetail()
  plans.value = []
  resultTotal.value = 0
  tasks.value = []
  planDevices.value = {}
  deviceLoadFailed.value = false
  mediaByTask.value = {}
  failedMediaTasks.value = []
  completedMediaTaskIds.value = []
  planMediaTotals.value = {}
  departmentMediaSummary.value = {}
  summaryFailed.value = false
  actionError.value = ''
  actionNotice.value = ''
  aiPlan.value = null
  openingPlanId.value = ''
  pendingMedia = new Map()
  mediaPreviewStatus.value = {}
  loading.value = true
  error.value = ''
  if (isMockMode()) {
    error.value = 'AI线索发现仅展示真实后端数据，请切换到真实接口模式。'
    loading.value = false
    return
  }
  try {
    const deptId = user.activeDeptId
    void loadDepartmentSummary(version)
    const [result, taskList] = await Promise.all([
      getFlightReviewResultPage(resultQuery()),
      readAll((pageNum) => getFlightReviewTasks(deptId, pageNum)),
    ])
    if (version !== loadVersion) return
    const lastPage = Math.max(1, Math.ceil(result.total / pageSize.value))
    if (currentPage.value > lastPage) { currentPage.value = lastPage; return }
    plans.value = result.records.filter(plan => plan.id)
    resultTotal.value = result.total
    tasks.value = taskList.filter(task => task.id)
    planMediaTotals.value = Object.fromEntries(plans.value.map(plan => [plan.id, plan.mediaFileCount!]))
    try {
      const devices = await getFlightPlanDevices(plans.value.map(plan => plan.id), deptId)
      if (version !== loadVersion) return
      planDevices.value = devices
    } catch {
      if (version !== loadVersion) return
      deviceLoadFailed.value = true
    }
  } catch (reason) {
    if (version !== loadVersion) return
    plans.value = []
    tasks.value = []
    error.value = reason instanceof Error ? reason.message : '飞行成果读取失败。'
  } finally {
    if (version === loadVersion) {
      loading.value = false
    }
  }
}

const rows = computed<PlanRow[]>(() => plans.value.map((plan) => {
  const linkedTasks = tasks.value.filter((task) => task.planId === plan.id)
  const media = linkedTasks.flatMap((task) => mediaByTask.value[task.id] || [])
  const completedTimes = linkedTasks.map((task) => task.endTime).filter(Boolean).sort()
  const completedAt = plan.finishTime || completedTimes[completedTimes.length - 1] || ''
  const durations = linkedTasks.map(durationOf).filter((value): value is number => value !== undefined)
  const counts = { image: 0, video: 0, other: 0 }
  const devices = planDevices.value[plan.id] || []
  media.forEach((item) => { counts[mediaKind(item)] += 1 })
  return {
    plan,
    tasks: linkedTasks,
    media,
    routeType: plan.waylineType || linkedTasks.find((task) => task.waylineType)?.waylineType || '',
    taskType: plan.type || '',
    devices,
    device: [...new Set(devices.filter(item => item.droneSn).map(item => item.droneName || item.droneSn))].join('、'),
    completedAt,
    durationMinutes: durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0)) : undefined,
    imageCount: counts.image,
    videoCount: counts.video,
    otherCount: counts.other,
    mediaFailed: linkedTasks.some((task) => failedMediaTasks.value.includes(task.id)),
    mediaPending: linkedTasks.some((task) => !completedMediaTaskIds.value.includes(task.id)),
    fileCount: planMediaTotals.value[plan.id],
  }
}))
const routeTypes = computed(() => [...new Set([...tasks.value.map(task => task.waylineType), ...rows.value.map(row => row.routeType)].filter(Boolean))])
const taskTypes = computed(() => [...new Set(['1', '2', '3', '4', taskTypeFilter.value, ...rows.value.map(row => row.taskType)].filter(Boolean))])
const devices = computed(() => {
  const values = new Map<string, { sn: string; name: string }>()
  tasks.value.filter(task => task.sn).forEach(task => values.set(task.sn, { sn: task.sn, name: task.deviceType ? `${task.deviceType} · ${task.sn}` : task.sn }))
  rows.value.flatMap(row => row.devices).filter(device => device.droneSn).forEach(device => values.set(device.droneSn, { sn: device.droneSn, name: device.droneName || device.droneSn }))
  return [...values.values()]
})
const pageCount = computed(() => Math.max(1, Math.ceil(resultTotal.value / pageSize.value)))
const pageRows = computed(() => rows.value)
const resultsLoading = computed(() => loading.value)
const detailRow = computed(() => rows.value.find((row) => row.plan.id === detailPlanId.value))
/** 成果弹窗只列可预览的图片/视频；.DSC/.DAT 等后端附带文件不进列表。 */
const detailMedia = computed(() => [...(detailRow.value?.media || [])]
  .filter(item => mediaKind(item) !== 'other')
  .sort((left, right) => mediaRank(left) - mediaRank(right)))
const previewMedia = computed(() => detailMedia.value.find((item) => mediaKey(item) === previewMediaId.value) || detailMedia.value[0])
const previewOrdinal = computed(() => previewMedia.value ? detailMedia.value.findIndex((item) => mediaKey(item) === mediaKey(previewMedia.value!)) + 1 : 0)
watch(() => previewMedia.value ? `${mediaKey(previewMedia.value)}|${previewMedia.value.localFileUrl}|${previewMedia.value.originalUrl}|${previewMedia.value.thumbnailUrl}` : '', () => { resetPreviewImageTransform(); void initializePreview() })
watch(mediaFullscreen, resetPreviewImageTransform)
watch([planKeyword, routeTypeFilter, taskTypeFilter, deviceFilter, regionFilter, startDate, endDate, resultTypeFilter, pageSize], () => { currentPage.value = 1 })
watch([planKeyword, routeTypeFilter, taskTypeFilter, deviceFilter, regionFilter, startDate, endDate, resultTypeFilter, pageSize, currentPage], () => { void loadData() })
watch(() => user.activeDeptId, () => { currentPage.value = 1; void loadData() }, { immediate: true })
watch([plans, regionMetadataReady, () => user.currentUser?.role], () => { void recalculateMissingRegions() })
onMounted(() => {
  window.addEventListener('keydown', handleDetailKeydown)
  void getMetadataOptions('ADMIN_REGION').then(options => {
    regionOptions.value = options
    regionPathLabels.value = regionPaths(options)
    regionMetadataAvailable.value = true
  }).catch(() => { regionOptions.value = []; regionPathLabels.value = new Map() }).finally(() => { regionMetadataReady.value = true })
})
onBeforeUnmount(() => {
  loadVersion += 1
  previewRequestVersion += 1
  if (aiNoticeTimer) clearTimeout(aiNoticeTimer)
  if (errorToastTimer) clearTimeout(errorToastTimer)
  if (noticeToastTimer) clearTimeout(noticeToastTimer)
  if (uploadToastTimer) clearTimeout(uploadToastTimer)
  clearVideoTimer()
  previewAbortController?.abort()
  releasePreviewFile()
  window.removeEventListener('keydown', handleDetailKeydown)
})

function hasCompleteRegionName(plan: FlightReviewPlan) {
  const name = regionPathLabels.value.get(plan.regionCode) || plan.regionName || ''
  return name.split(/\s*[/／]\s*/).filter(Boolean).length >= 3 || /(?:省|自治区|市).*(?:市|自治州|地区|盟).*(?:区|县|旗|市)/.test(name)
}

/** 重算为管理员接口；每次进入页面同一部门的计划最多尝试一次。 */
async function recalculateMissingRegions() {
  if (!regionMetadataReady.value || user.currentUser?.role !== 'ADMIN') return
  const version = loadVersion
  const deptId = user.activeDeptId
  const candidates = plans.value.filter(plan => {
    const key = `${deptId ?? ''}:${plan.id}`
    // 字典不可用时无法判断名称是否完整，只处理明确缺少编码的计划。
    if (attemptedRegionPlans.has(key) || (plan.regionCode && (!regionMetadataAvailable.value || hasCompleteRegionName(plan)))) return false
    attemptedRegionPlans.add(key)
    return true
  })
  let next = 0
  let failed = 0
  await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, async () => {
    while (next < candidates.length && version === loadVersion) {
      const plan = candidates[next++]!
      try {
        await recalculateFlightPlanRegion(plan.id, deptId)
        if (version !== loadVersion) return
        const region = await getFlightReviewPlanRegion(plan.id, deptId)
        if (version !== loadVersion) return
        plan.regionCode = region.regionCode
        plan.regionName = region.regionName
      } catch { if (version === loadVersion) failed++ }
    }
  }))
  if (version === loadVersion && failed) actionNotice.value = `${failed} 条飞行计划的区划自动补算失败，请稍后重试。`
}
async function openDetail(row: PlanRow) {
  if (openingPlanId.value) return
  const version = loadVersion
  openingPlanId.value = row.plan.id
  actionError.value = ''
  try {
    await forEachTask(row.tasks, version, task => loadTaskMedia(task.id, version))
    if (version !== loadVersion) return
    if (row.tasks.some(task => failedMediaTasks.value.includes(task.id))) {
      actionError.value = '该计划部分成果读取失败，请点击“查看成果”重试。'
      return
    }
    if (!rows.value.find(item => item.plan.id === row.plan.id)?.media.some(media => mediaKind(media) !== 'other')) {
      actionError.value = '该计划暂无可预览的成果文件。'
      return
    }
    detailPlanId.value = row.plan.id
    previewMediaId.value = detailMedia.value[0] ? mediaKey(detailMedia.value[0]) : ''
  } finally { if (version === loadVersion) openingPlanId.value = '' }
}
function openSrtInfo(row: PlanRow, selected?: FlightReviewMedia) {
  const videos = row.media.filter(item => mediaKind(item) === 'video')
  const initial = selected || videos[0]
  if (!initial) return
  videoPlayer.value?.pause()
  srtContext.value = { planName: row.plan.name || '未命名计划', media: initial }
}
function csvCell(value: string | number) {
  const safe = String(value).replace(/^[\s]*[=+@-]/, (prefix) => `'${prefix}`)
  return `"${safe.replace(/"/g, '""')}"`
}
async function exportList() {
  if (!resultTotal.value || exporting.value) return
  const version = loadVersion
  const query = resultQuery(1, 200)
  exporting.value = true
  actionError.value = ''
  try {
    const exportPlans = await readAll(pageNum => getFlightReviewResultPage({ ...query, pageNum }))
    const exportDevices = await getFlightPlanDevices(exportPlans.map(plan => plan.id), query.deptId)
    if (version !== loadVersion) return
    const headers = ['飞行计划', '计划ID', '所属区划', '关联需求工单', '航线类型', '任务类型', '执行设备', '完成时间', '时长(分钟)', '素材文件数']
    const lines = exportPlans.map(plan => {
      const linkedTasks = tasks.value.filter(task => task.planId === plan.id)
      const durations = linkedTasks.map(durationOf).filter((value): value is number => value !== undefined)
      const duration = durations.length ? Math.round(durations.reduce((sum, value) => sum + value, 0)) : '--'
      const names = [...new Set((exportDevices[plan.id] || []).filter(device => device.droneSn).map(device => device.droneName || device.droneSn))].join('、')
      return [plan.name, plan.id, regionLabel(plan), '--', routeTypeLabel(plan.waylineType), taskTypeLabel(plan.type), display(names), dateTime(plan.finishTime || ''), duration, plan.mediaFileCount ?? '—']
    })
    const content = [headers, ...lines].map(line => line.map(csvCell).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\ufeff', content], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'AI线索发现清单.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (reason) {
    if (version === loadVersion) actionError.value = reason instanceof Error ? reason.message : '导出清单失败，请重试。'
  } finally { exporting.value = false }
}
</script>

<template>
  <div class="flight-review">
    <section class="filter-panel panel">
      <div class="filter-grid">
        <label>飞行计划<input v-model="draftFilters.planKeyword" class="ui-filter-search plan-keyword-input" placeholder="计划名称" @keyup.enter="applyFilters" /></label>
        <label>所属区划<RegionStepSelect v-model="draftFilters.regionFilter" :options="regionOptions" /></label>
        <label>航线类型<ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.routeTypeFilter"><ElOption value="" label="全部航线" /><ElOption v-for="item in routeTypes" :key="item" :value="item" :label="String(routeTypeLabel(item))" /></ElSelect></label>
        <label>任务类型<ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.taskTypeFilter"><ElOption value="" label="全部类型" /><ElOption v-for="item in taskTypes" :key="item" :value="item" :label="String(taskTypeLabel(item))" /></ElSelect></label>
        <label>飞行设备<ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.deviceFilter"><ElOption value="" label="全部设备" /><ElOption v-for="item in devices" :key="item.sn" :value="item.sn" :label="item.name" /></ElSelect></label>
        <label>完成日期 · 起<SpotDateTimePicker v-model="draftFilters.startDate" date-only match-anchor-width placeholder="请选择日期" aria-label="完成日期起" /></label>
        <label>完成日期 · 止<SpotDateTimePicker v-model="draftFilters.endDate" date-only match-anchor-width placeholder="请选择日期" aria-label="完成日期止" :min="draftFilters.startDate || undefined" /></label>
        <label>成果类型<ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="draftFilters.resultTypeFilter"><ElOption value="" label="全部文件" /><ElOption value="image" label="图片" /><ElOption value="video" label="视频" /></ElSelect></label>
        <FilterActions @query="applyFilters" @reset="resetFilters" />
      </div>
    </section>

    <section class="summary-grid">
      <article class="summary-card panel"><i class="summary-icon" aria-hidden="true"><Calendar /></i><div><span>飞行计划</span><strong>{{ resultsLoading ? '—' : resultTotal }}</strong><small>当前筛选结果</small></div></article>
      <article class="summary-card panel"><i class="summary-icon" aria-hidden="true"><Picture /></i><div><span>图片文件</span><strong>{{ departmentMediaSummary.photoCount?.toLocaleString() ?? '—' }}</strong><small>{{ summaryFailed ? '部门素材统计读取失败' : '当前部门素材统计，不随列表筛选变化' }}</small></div></article>
      <article class="summary-card panel"><i class="summary-icon" aria-hidden="true"><VideoCamera /></i><div><span>视频文件</span><strong>{{ departmentMediaSummary.videoCount?.toLocaleString() ?? '—' }}</strong><small>{{ summaryFailed ? '部门素材统计读取失败' : '当前部门素材统计，不随列表筛选变化' }}</small></div></article>
      <article class="summary-card panel"><i class="summary-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><rect x="2.75" y="2.75" width="18.5" height="18.5" rx="2" /><path d="M12 2.75v18.5M2.75 12h18.5" opacity=".55" /><path d="m4.5 9 3-3 3.2 2.2m3.2 9.4 2.2-2.1 3.2 1" opacity=".8" /><path d="m4.5 19.5 3.2-4.2 2.8-1.6 3.2-3.5 5.8-5.7" stroke-width="2" /></svg></i><div><span>正射成果</span><strong>--</strong><small>待后端提供成果关联</small></div></article>
      <div class="summary-actions">
        <button type="button" class="summary-upload-button" @click="uploadVisible = true">线下AI识别结果上传</button>
      </div>
    </section>

    <section class="result-panel panel">
      <header><div><h2>全部飞行结果</h2><span>{{ resultsLoading ? '正在读取成果…' : `符合条件的计划 · ${resultTotal} 条` }}</span></div><button type="button" class="outline-button" :disabled="resultsLoading || exporting || !resultTotal" @click="exportList">{{ exporting ? '正在生成…' : '导出清单' }}</button></header>
      <div v-if="error" class="state error"><strong>成果读取失败</strong><span>{{ error }}</span><button type="button" @click="loadData">重新加载</button></div>
      <div v-else-if="resultsLoading" class="state">正在核实飞行计划及成果，请稍候…</div>
      <div v-else-if="!resultTotal" class="state">当前条件下暂无飞行计划</div>
      <template v-else>
        <div v-if="deviceLoadFailed" class="warning">飞行计划关联设备读取失败，请重新加载。</div>
        <div v-if="failedMediaTasks.length" class="warning">{{ failedMediaTasks.length }} 个飞行任务的素材未能读取；相关数量可能不完整，可重新加载。</div>
        <div class="table-scroll"><table><thead><tr><th>飞行计划 / 结果目录</th><th>所属区划</th><th>关联需求工单</th><th>航线类型</th><th>任务类型</th><th>执行设备</th><th>完成时间</th><th>时长</th><th>成果文件</th><th>操作</th></tr></thead><tbody>
          <tr v-for="row in pageRows" :key="row.plan.id">
            <td><div class="plan-cell"><span class="folder-icon" aria-hidden="true"><FolderOpened /></span><div><b :title="row.plan.name">{{ display(row.plan.name) }}</b><small>计划 ID：{{ row.plan.id }}</small><small v-if="row.tasks.length">{{ row.tasks.length }} 个关联飞行任务</small></div></div></td>
            <td :class="{ muted: !row.plan.regionCode }" :title="row.plan.regionCode ? `${regionLabel(row.plan)}（${row.plan.regionCode}）` : '后端未按轨迹判定所属区划'">{{ regionLabel(row.plan) }}</td><td class="muted">--</td><td><span class="soft-tag">{{ routeTypeLabel(row.routeType) }}</span></td><td>{{ taskTypeLabel(row.taskType) }}</td><td><template v-for="device in row.devices.filter(item => item.droneSn)" :key="`${device.droneSn}-${device.gatewaySn}`"><span :title="device.droneSn">{{ device.droneName || device.droneSn }}</span><small v-if="device.droneType" class="cell-sub">{{ device.droneType }}</small></template><span v-if="!row.device" class="muted">{{ deviceLoadFailed ? '读取失败' : '--' }}</span></td><td>{{ dateTime(row.completedAt) }}</td><td>{{ row.durationMinutes === undefined ? '--' : `${row.durationMinutes} min` }}</td>
            <td>{{ row.fileCount === undefined ? '—' : `${row.fileCount} 个文件` }}</td>
            <td><div class="row-actions">
              <button class="view-button" type="button" :disabled="!!openingPlanId || row.fileCount === 0" @click="openDetail(row)">{{ openingPlanId === row.plan.id ? '正在读取…' : '查看成果' }}</button>
              <button class="view-button" type="button" :disabled="row.fileCount === 0" :aria-label="`${display(row.plan.name)}：AI识别`" @click="openAiRecognition(row.plan)">AI识别</button>
            </div></td>
          </tr>
        </tbody></table></div>
        <footer><span>共 {{ resultTotal }} 条计划 · {{ failedMediaTasks.length ? '部分素材预览读取失败' : '成果文件按需读取' }}</span><div><button type="button" :disabled="currentPage <= 1" @click="currentPage--">‹</button><b>{{ currentPage }} / {{ pageCount }}</b><button type="button" :disabled="currentPage >= pageCount" @click="currentPage++">›</button><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" v-model="pageSize" aria-label="每页条数"><ElOption :value="8" label="8 条/页" /><ElOption :value="16" label="16 条/页" /><ElOption :value="32" label="32 条/页" /></ElSelect></div></footer>
      </template>
    </section>

    <div v-if="detailRow" class="detail-backdrop" :class="{ 'is-fullscreen': mediaFullscreen }" @click.self="closeDetail">
      <section class="detail-dialog" :class="{ 'is-fullscreen': mediaFullscreen }" role="dialog" aria-modal="true" aria-label="飞行成果详情">
        <header><div class="detail-heading"><h2>飞行成果</h2><div class="detail-heading__summary"><strong>{{ display(detailRow.plan.name) }}</strong><small>计划 ID：{{ detailRow.plan.id }} · {{ detailRow.tasks.length }} 个飞行任务 · {{ detailMedia.length }} 个可预览文件</small></div></div><button type="button" aria-label="关闭" @click="closeDetail">×</button></header>
        <div class="detail-body">
          <aside aria-label="成果文件列表">
            <div v-for="item in detailMedia" :key="mediaKey(item)" class="detail-media-item" :class="{ 'is-selected': previewMedia && mediaKey(previewMedia) === mediaKey(item), 'has-srt': mediaKind(item) === 'video' }"><button type="button" class="media-preview-choice" :class="{ selected: previewMedia && mediaKey(previewMedia) === mediaKey(item), unavailable: mediaRank(item) >= 2 }" @click="previewMediaId = mediaKey(item)">
              <span>{{ mediaKind(item) === 'video' ? '▶' : mediaKind(item) === 'image' ? '▧' : '□' }}</span>
              <div><b :title="item.fileName">{{ display(item.fileName) }}</b><small>{{ dateTime(item.shootTime) }}<em v-if="mediaRank(item) >= 2"> · 无法预览</em></small></div>
            </button><button v-if="mediaKind(item) === 'video'" type="button" class="media-srt-button" :aria-label="`${item.fileName}：SRT 信息`" @click="openSrtInfo(detailRow, item)">SRT 信息</button></div>
          </aside>
          <main>
            <template v-if="previewMedia">
              <div class="media-stage" :class="{ 'can-expand': previewState === 'ready' && mediaKind(previewMedia) === 'image', 'image-zoomed': previewImageScale > 1, 'image-dragging': previewImageDragging }" @wheel="zoomPreviewImage" @pointerdown="startPreviewImageDrag" @pointermove="movePreviewImageDrag" @pointerup="endPreviewImageDrag" @pointercancel="endPreviewImageDrag" @dblclick="resetPreviewImageTransform">
                <SharedVideoPlayer v-if="mediaKind(previewMedia) === 'video' && previewState !== 'error' && previewVideoUrl" ref="videoPlayer" :key="mediaKey(previewMedia)" :media="previewMedia" :media-list="detailMedia" :src="previewVideoUrl" :fullscreen="mediaFullscreen" :collaboration-available="previewState === 'ready'" @ready="markPreviewReady" @error="markPreviewFailed('video')" />
                <img v-else-if="mediaKind(previewMedia) === 'image' && previewState !== 'error' && previewImageUrl" :key="`${mediaKey(previewMedia)}:${previewImageUrl}`" :src="previewImageUrl" :alt="previewMedia.fileName" :style="previewImageStyle" draggable="false" @load="markPreviewReady" @error="handlePreviewImageError" />
                <PhotoLocationControl v-if="mediaKind(previewMedia) === 'image' && previewState === 'ready'" :key="`location:${mediaKey(previewMedia)}`" :media="previewMedia" :fullscreen="mediaFullscreen" />
                <button v-if="previewState === 'ready'" class="fullscreen-toggle" type="button" :aria-label="mediaFullscreen ? '退出全屏' : '进入全屏'" :title="mediaFullscreen ? '退出全屏' : '进入全屏'" @click="toggleMediaFullscreen">
                  <svg v-if="!mediaFullscreen" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5m13 5h5v-5" /></svg>
                  <svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                </button>
                <div v-if="previewState === 'loading'" class="preview-loading" role="status">{{ mediaKind(previewMedia) === 'video' && transcodeProgress !== undefined && !previewVideoUrl ? `视频转码中 ${transcodeProgress}%` : `正在读取${mediaKind(previewMedia) === 'video' ? '视频' : '图片'}…` }}</div>
                <section v-if="previewState === 'error'" class="preview-unavailable" role="status">
                  <span class="preview-unavailable__icon">!</span>
                  <h3>{{ previewErrorTitle() }}</h3><p>{{ previewErrorDescription() }}</p>
                  <div><button type="button" @click="initializePreview(true)">重新尝试</button><a v-if="mediaKind(previewMedia) === 'video' && videoDownloadUrl(previewMedia)" class="preview-download" :href="videoDownloadUrl(previewMedia)" :download="previewMedia.fileName" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">下载原视频</a><button v-else-if="mediaKind(previewMedia) !== 'video' && previewMedia.localFileUrl" class="preview-download" type="button" :disabled="downloadBusy" @click="downloadPreviewMedia">{{ downloadBusy ? '下载中…' : `下载原${mediaKind(previewMedia) === 'video' ? '视频' : mediaKind(previewMedia) === 'image' ? '图片' : '文件'}` }}</button><a v-else-if="mediaKind(previewMedia) !== 'video' && previewMedia.originalUrl" :href="previewMedia.originalUrl" :download="previewMedia.fileName" target="_blank" rel="noopener noreferrer">下载原{{ mediaKind(previewMedia) === 'video' ? '视频' : mediaKind(previewMedia) === 'image' ? '图片' : '文件' }}</a></div>
                  <small v-if="downloadError" class="download-error">{{ downloadError }}</small><small v-else-if="!previewMedia.localFileUrl && !previewMedia.originalUrl">后端未提供原文件地址，暂无法下载。</small><small v-if="mediaCacheHint(previewMedia)" class="media-cache-hint">{{ mediaCacheHint(previewMedia) }}</small>
                </section>
                <button v-if="mediaFullscreen && detailMedia.length > 1" type="button" class="fullscreen-nav previous" aria-label="上一个文件" title="上一项（← / ↑）" @click="switchDetailMedia(-1)">‹</button>
                <button v-if="mediaFullscreen && detailMedia.length > 1" type="button" class="fullscreen-nav next" aria-label="下一个文件" title="下一项（→ / ↓）" @click="switchDetailMedia(1)">›</button>
              </div>
              <footer><span :title="previewMedia.fileName">{{ display(previewMedia.fileName) }}<small v-if="mediaFullscreen">　{{ previewOrdinal }} / {{ detailMedia.length }} · 方向键切换 · Esc 退出</small><small v-else-if="imageFallbackUsed && previewState === 'ready'">　未提供原图或原图无法加载，当前显示缩略图</small><small v-if="downloadError" class="download-error">　{{ downloadError }}</small><small v-if="mediaCacheHint(previewMedia)" class="media-cache-hint">　{{ mediaCacheHint(previewMedia) }}</small></span><a v-if="mediaKind(previewMedia) === 'video' && videoDownloadUrl(previewMedia)" class="preview-download" :href="videoDownloadUrl(previewMedia)" :download="previewMedia.fileName" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">下载原视频</a><button v-else-if="mediaKind(previewMedia) !== 'video' && previewMedia.localFileUrl" class="preview-download" type="button" :disabled="downloadBusy" @click="downloadPreviewMedia">{{ downloadBusy ? '下载中…' : `下载原${mediaKind(previewMedia) === 'video' ? '视频' : mediaKind(previewMedia) === 'image' ? '图片' : '文件'}` }}</button><a v-else-if="mediaKind(previewMedia) !== 'video' && previewMedia.originalUrl" :href="previewMedia.originalUrl" :download="previewMedia.fileName" target="_blank" rel="noopener noreferrer">下载原{{ mediaKind(previewMedia) === 'video' ? '视频' : mediaKind(previewMedia) === 'image' ? '图片' : '文件' }}</a></footer>
            </template>
            <div v-else class="preview-empty">该飞行计划暂无可浏览成果</div>
          </main>
        </div>
      </section>
    </div>
    <ElDialog :model-value="!!aiPlan" class="ai-recognition-dialog" title="AI识别" width="min(480px, 92vw)" align-center append-to-body @update:model-value="(open: boolean) => { if (!open) aiPlan = null }">
      <div class="ai-selection-dialog">
        <p>选择算法，识别飞行成果中的异常信息。</p>
        <div class="ai-selection-plan"><span>飞行计划</span><strong :title="aiPlan?.name">{{ aiPlan?.name }}</strong></div>
        <label class="ai-selection-field"><span>识别算法</span><ElSelect v-model="selectedAlgorithmId" class="system-select" popper-class="system-select-options" placeholder="请选择算法"><ElOption v-for="algorithm in aiAlgorithms" :key="algorithm.id" :value="algorithm.id" :label="algorithm.name" /></ElSelect></label>
      </div>
      <template #footer><div class="ai-selection-actions"><button type="button" @click="aiPlan = null">取消</button><ElTooltip :visible="aiUnavailable" placement="right" effect="light" popper-class="ai-pending-popper" :popper-style="{ padding: '0', border: '1px solid #c4dde8', borderRadius: '8px', boxShadow: '0 10px 28px #123b5240' }"><template #content><div class="ai-pending-tip" role="status">该功能暂未开放</div></template><button type="button" class="primary" :disabled="!selectedAlgorithmId" @click="showAiUnavailable">确认</button></ElTooltip></div></template>
    </ElDialog>
    <div v-if="uploadMessage" class="action-toast success" role="status">{{ uploadMessage }}<button type="button" aria-label="关闭提示" @click="uploadMessage = ''">×</button></div>
    <div v-if="actionError" class="action-toast error" role="alert">{{ actionError }}<button type="button" aria-label="关闭提示" @click="actionError = ''">×</button></div>
    <div v-if="actionNotice" class="action-toast notice" role="status">{{ actionNotice }}<button type="button" aria-label="关闭提示" @click="actionNotice = ''">×</button></div>
    <SpotUploadDialog v-if="uploadVisible" @close="uploadVisible = false" @uploaded="handleSpotUploaded" />
    <SrtInfoDialog v-if="srtContext" :plan-name="srtContext.planName" :media="srtContext.media" @close="srtContext = undefined" />
  </div>
</template>

<style scoped lang="scss">
.plan-keyword-input:focus::placeholder { opacity: 0; }
.summary-card>.summary-icon { width:40px; height:40px; flex:0 0 40px; color:#168bab; border:1px solid #d3edf3; border-radius:10px; background:linear-gradient(145deg,#f4fcfe,#e3f5f9); box-shadow:inset 0 1px #fff; }
.summary-card>.summary-icon svg { width:21px; height:21px; }
.summary-card:nth-child(2)>.summary-icon { color:#2786b0; border-color:#d8ebf3; background:linear-gradient(145deg,#f5fbfe,#e8f4fa); }
.summary-card:nth-child(3)>.summary-icon { color:#3b82b4; border-color:#dbe9f5; background:linear-gradient(145deg,#f7fbff,#eaf2fa); }
.summary-card:nth-child(4)>.summary-icon { color:#299584; border-color:#d5ede7; background:linear-gradient(145deg,#f6fdfb,#e7f8f2); }
.folder-icon { border:1px solid #d4ecf2; background:#edf9fc; }
.folder-icon svg { width:17px; height:17px; }
.flight-review{height:100%;min-height:0;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:14px;background:#edf3f7;color:#24495d;overflow:auto}.panel{background:#fff;border:1px solid #d6e5ec;border-radius:7px;box-shadow:0 2px 10px #173c500a}.filter-panel{padding:14px 16px 16px}.filter-panel>header,.result-panel>header{display:flex;justify-content:space-between;align-items:center;gap:15px}.filter-panel h2,.result-panel h2{display:inline;margin:0;font-size:18px;color:#24495c}.filter-panel header span,.result-panel header span{margin-left:10px;color:#8aa0ab;font-size:12px}.text-button{border:0;background:none;color:#1593b2;font-size:12px;font-weight:700;cursor:pointer}.text-button:hover{text-decoration:underline}.filter-grid{display:grid;grid-template-columns:1.15fr 1.05fr repeat(7,minmax(105px,1fr));gap:10px;margin-top:16px}.filter-grid label{min-width:0;display:grid;gap:6px;color:#758e9c;font-size:12px;font-weight:700}.filter-grid input,.filter-grid select{width:100%;height:37px;box-sizing:border-box;padding:0 10px;color:#315568;background:#f9fcfd;border:1px solid #c9dce6;border-radius:4px;outline:none;font:inherit;font-size:12px}.filter-grid input:focus,.filter-grid select:focus{border-color:#1696b7;box-shadow:0 0 0 3px #159ac01a}.filter-grid input:disabled{color:#a7b9c1;background:#f3f6f7;cursor:not-allowed}.summary-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) minmax(240px,1.32fr);gap:10px}.summary-card{min-height:86px;box-sizing:border-box;display:flex;align-items:center;gap:13px;padding:13px 16px}.summary-card>i{width:38px;height:38px;display:grid;place-items:center;flex:none;color:#198faf;background:#e6f6fa;border-radius:50%;font-size:17px;font-style:normal}.summary-card span,.summary-card small{display:block;color:#8ba1ac;font-size:12px}.summary-card strong{display:block;margin:2px 0;color:#1d6580;font-size:24px;line-height:1}.summary-tip{padding:13px 15px;background:linear-gradient(125deg,#f7fdff,#edf8fb);border-color:#b8dce9}.summary-tip b{color:#207d9c;font-size:13px}.summary-tip p{margin:7px 0 0;color:#648393;font-size:12px;line-height:1.55}.summary-tip code{font-family:inherit;color:#207d9c}.result-panel{flex:1;min-height:300px;display:flex;flex-direction:column;overflow:hidden}.result-panel>header{min-height:54px;box-sizing:border-box;padding:0 16px;border-bottom:1px solid #dce9ee}.result-panel .loading-note{color:#238aa5}.outline-button,.view-button{border:1px solid #9acddd;border-radius:4px;background:#edf9fc;color:#137e9f;font-size:12px;font-weight:700;cursor:pointer}.outline-button{height:32px;padding:0 12px}.view-button{height:31px;padding:0 11px;white-space:nowrap}.outline-button:hover:not(:disabled),.view-button:hover:not(:disabled){background:#d7f2f9;border-color:#4aaec7}.outline-button:disabled,.view-button:disabled{opacity:.55;cursor:not-allowed}.warning{padding:7px 16px;color:#9a6727;background:#fff7e7;border-bottom:1px solid #f4dfbd;font-size:12px}.table-scroll{flex:1;min-height:0;overflow:auto}table{width:100%;min-width:1210px;border-collapse:collapse;table-layout:fixed}th{height:45px;padding:0 12px;color:#728c9c;background:#eef6fa;text-align:left;font-size:14px;font-weight:700}th:nth-child(1){width:22%}th:nth-child(2){width:11%}th:nth-child(3){width:8%}th:nth-child(4){width:10%}th:nth-child(5){width:11%}th:nth-child(6){width:12%}th:nth-child(7){width:7%}th:nth-child(8){width:11%}th:nth-child(9){width:8%}td{height:69px;box-sizing:border-box;padding:9px 12px;border-bottom:1px solid #e5eef2;font-size:12px;color:#48677a}tbody tr:hover{background:#f8fcfd}.plan-cell{display:flex;align-items:center;gap:10px;min-width:0}.folder-icon{width:29px;height:29px;display:grid;place-items:center;flex:none;color:#1696b7;background:#e8f6fa;border-radius:5px}.plan-cell>div{min-width:0}.plan-cell b,.plan-cell small,.cell-sub{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plan-cell b{color:#315b70;font-size:14px}.plan-cell small,.cell-sub{margin-top:3px;color:#91a6b0;font-size:12px}.muted{color:#9aadb7}.soft-tag{display:inline-block;max-width:100%;overflow:hidden;padding:5px 7px;color:#28849f;background:#e9f6fa;border-radius:3px;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.media-count{display:flex;flex-wrap:wrap;gap:4px}.media-count span{padding:3px 5px;color:#2189a8;background:#e8f7fb;border-radius:3px;font-size:12px}.media-count.failed{color:#b26942}.result-panel>footer{min-height:48px;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:0 15px;color:#8ca3af;border-top:1px solid #e0eaef;font-size:12px}.result-panel>footer>div{display:flex;align-items:center;gap:7px}.result-panel footer button,.result-panel footer select{height:29px;padding:0 8px;border:1px solid #d6e4ea;border-radius:4px;color:#547285;background:#fff;cursor:pointer}.result-panel footer button:disabled{opacity:.4;cursor:not-allowed}.result-panel footer b{min-width:44px;text-align:center}.state{flex:1;min-height:200px;display:grid;align-content:center;justify-items:center;gap:9px;color:#8ba1ac;font-size:13px}.state.error{color:#a24d52}.state button{padding:7px 12px;border:0;border-radius:4px;color:#fff;background:#168ead;cursor:pointer}.detail-backdrop{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:28px;background:#091c2da8}.detail-dialog{width:min(1100px,100%);height:min(720px,100%);display:flex;flex-direction:column;overflow:hidden;background:#fff;border-radius:9px;box-shadow:0 25px 80px #06172766}.detail-dialog>header{min-height:76px;box-sizing:border-box;display:flex;justify-content:space-between;align-items:center;padding:13px 22px;border-bottom:1px solid #dce8ed}.detail-dialog>header span{color:#1994b3;font-size:12px;font-weight:700}.detail-dialog h2{margin:3px 0;color:#24495c;font-size:20px}.detail-dialog>header small{color:#8fa3ac;font-size:12px}.detail-dialog>header button{width:31px;height:31px;border:0;border-radius:4px;color:#688494;background:#f0f5f7;font-size:22px;cursor:pointer}.detail-body{flex:1;min-height:0;display:grid;grid-template-columns:280px minmax(0,1fr)}.detail-body aside{overflow:auto;background:#f7fafb;border-right:1px solid #dce8ed}.detail-body aside button{width:100%;display:flex;align-items:center;gap:9px;padding:11px 13px;border:0;border-bottom:1px solid #e2ebef;color:#496779;background:transparent;text-align:left;cursor:pointer}.detail-body aside button.selected,.detail-body aside button:hover{background:#e6f5f9}.detail-body aside button>span{width:30px;height:30px;display:grid;place-items:center;flex:none;color:#198eac;background:#d6eef5;border-radius:4px}.detail-body aside button>div{min-width:0}.detail-body aside b,.detail-body aside small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.detail-body aside b{font-size:12px}.detail-body aside small{margin-top:4px;color:#90a5af;font-size:12px}.detail-body main{min-width:0;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#e9f0f4}.detail-body main img,.detail-body main video{max-width:100%;max-height:calc(100% - 55px);object-fit:contain}.preview-empty{color:#8ca4b1;font-size:13px}.detail-body main footer{width:100%;min-height:50px;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:15px;margin-top:auto;padding:0 17px;background:#fff;border-top:1px solid #dce8ed;color:#546f7e;font-size:12px}.detail-body main footer span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.detail-body main footer a{flex:none;color:#168eae;text-decoration:none}@media(max-width:1500px){.filter-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.summary-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.summary-tip{grid-column:1/-1}}@media(max-width:800px){.filter-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.summary-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.detail-body{grid-template-columns:190px minmax(0,1fr)}}
.flight-review > .filter-panel {
  display: block;
  width: 100%;
  box-sizing: border-box;
  margin: 0;
}
@media (min-width: 1501px) { .flight-review .filter-grid { grid-template-columns: 1.15fr 1.05fr repeat(6, minmax(105px, 1fr)); } }
.flight-review .filter-grid label {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  min-width: 0;
  white-space: nowrap;
}
.flight-review .filter-grid input,
.flight-review .filter-grid select {
  min-width: 0;
  font-weight: 400;
}
.flight-review .filter-grid :deep(.spot-datetime__input) {
  height: 37px;
  color: var(--ui-body, #315568);
  background: var(--ui-input, #f9fcfd);
  border-color: var(--ui-border, #c9dce6);
  font: inherit;
}
.flight-review .filter-grid :deep(.spot-datetime__input.empty) { color: var(--ui-muted, #8299a4); }
.flight-review .filter-grid :deep(.spot-datetime__input:hover),
.flight-review .filter-grid :deep(.spot-datetime__input.open) { border-color: var(--ui-accent, #1597bc); }
.flight-review .filter-grid :deep(.spot-datetime__input > span:nth-child(2)) { font-size: 12px; }
.flight-review .filter-grid select:hover,
.flight-review .filter-grid select:focus,
.flight-review .filter-grid input[type="date"]:hover,
.flight-review .filter-grid input[type="date"]:focus,
.flight-review .result-panel > footer select:hover,
.flight-review .result-panel > footer select:focus {
  color: #fff;
  background: #075273;
  border-color: #1599c1;
}
.flight-review .filter-grid select option,
.flight-review .result-panel > footer select option {
  color: #315568;
  background: #fff;
}
.flight-review .filter-grid input[type="date"]:hover::-webkit-calendar-picker-indicator,
.flight-review .filter-grid input[type="date"]:focus::-webkit-calendar-picker-indicator {
  filter: brightness(0) invert(1);
}
.flight-review .summary-grid { grid-template-columns: repeat(4,minmax(0,1fr)) 240px; }
.summary-actions { min-height: 86px; box-sizing: border-box; display: flex; align-items: stretch; justify-content: center; flex-direction: column; padding: 0; }
.summary-upload-button { display: grid; flex: 1; place-items: center; width: 100%; min-height: 86px; box-sizing: border-box; padding: 12px 16px; color: #187e9d; background: #edf8fb; border: 1px solid #9acddd; border-radius: 7px; box-shadow: 0 2px 10px #173c500a; font-size: 16px; font-weight: 700; letter-spacing: .3px; cursor: pointer; transition: color .18s,background .18s,border-color .18s,box-shadow .18s; }
.summary-upload-button:hover,.summary-upload-button:focus-visible { color: #fff; background: #168eae; border-color: #168eae; box-shadow: 0 2px 8px #08779c32; outline: none; }
.row-actions { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.row-actions .view-button { padding: 0 8px; }
.row-actions .recalc-button { border-style: dashed; color: #4a7c90; background: #f7fbfd; font-weight: 600; }
.row-actions .recalc-button:hover:not(:disabled) { border-color: #168eae; color: #12799a; background: #eaf7fb; }
/* 十列在可用宽度内共同收缩；操作按钮按需换行，不再用 1360px 强制撑出横向滚动。 */
.flight-review .table-scroll { overflow-x: hidden; }
.flight-review table { min-width: 0; }
.flight-review th,.flight-review td { padding-inline: 7px; overflow-wrap: anywhere; }
.flight-review td .row-actions { flex-wrap: wrap; gap: 4px; }
.flight-review .row-actions .view-button { width: 68px; box-sizing: border-box; height: 28px; padding-inline: 6px; }
.flight-review th:nth-child(1) { width: 18%; }
.flight-review th:nth-child(2) { width: 9%; }
.flight-review th:nth-child(3) { width: 8%; }
.flight-review th:nth-child(4) { width: 8%; }
.flight-review th:nth-child(5) { width: 8%; }
.flight-review th:nth-child(6) { width: 9%; }
.flight-review th:nth-child(7) { width: 9%; }
.flight-review th:nth-child(8) { width: 6%; }
.flight-review th:nth-child(9) { width: 9%; }
.flight-review th:nth-child(10) { width: 16%; min-width: 0; white-space: nowrap; overflow-wrap: normal; }
.flight-review td:nth-child(10) { white-space: normal; }
/* 操作反馈用浮动提示，不再占用表格内的一行高度。 */
.action-toast { position: fixed; top: 82px; left: 50%; z-index: 3200; width: max-content; min-width: 220px; max-width: min(560px, calc(100vw - 32px)); padding: 11px 40px; transform: translateX(-50%); border: 1px solid; border-radius: 4px; box-shadow: 0 10px 30px #00131faa; color: #fff; font-size: 13px; line-height: 1.5; text-align: center; overflow-wrap: anywhere; }
.action-toast.success { background: #167b6a; border-color: #42c9a8; }
.action-toast.error { background: #8e3544; border-color: #e26d7b; }
.action-toast.notice { background: #7c5a1f; border-color: #dcb264; }
.action-toast button { position: absolute; top: 4px; right: 7px; border: 0; background: transparent; color: #fff; font-size: 20px; line-height: 1; cursor: pointer; }
.ai-selection-dialog { display: grid; gap: 16px; color: var(--ui-body); }
.ai-selection-dialog p { margin: 0; line-height: 1.6; }
.ai-selection-plan { display: flex; gap: 12px; align-items: center; padding: 11px 12px; background: var(--ui-input); border: 1px solid var(--ui-border); border-radius: 6px; }
.ai-selection-plan span { flex: none; color: var(--ui-muted); }
.ai-selection-plan strong { overflow: hidden; color: var(--ui-text); text-overflow: ellipsis; white-space: nowrap; }
.ai-selection-field { display: grid; gap: 8px; font-weight: 600; }
.ai-selection-field .system-select { width: 100%; }
.ai-pending-tip { padding: 9px 12px; border-radius: 7px; color: #c43b4d; background: #fff5f6; font-size: 12px; font-weight: 700; white-space: nowrap; }
.ai-selection-actions { display: flex; justify-content: flex-end; gap: 10px; }
.ai-selection-actions button { min-width: 76px; padding: 8px 16px; color: var(--ui-body); background: var(--ui-input); border: 1px solid var(--ui-border); border-radius: 5px; cursor: pointer; }
.ai-selection-actions button.primary { color: #fff; background: var(--ui-action); border-color: var(--ui-action); }
.ai-selection-actions button:disabled { opacity: .45; cursor: not-allowed; }
@media(max-width:1500px) { .flight-review .summary-grid { grid-template-columns: repeat(4,minmax(0,1fr)) 220px; } .flight-review .summary-actions { grid-column: auto; } }
@media(max-width:1050px) { .flight-review .summary-grid { grid-template-columns: repeat(2,minmax(0,1fr)); } .flight-review .summary-actions { grid-column: 1/-1; flex-direction: row; } }
.detail-dialog { position: relative; width: min(1280px,100%); height: min(800px,100%); }
.detail-body aside button.unavailable { opacity: .7; }
.detail-body aside button small em { color: #b77352; font-style: normal; }
.detail-body main { align-items: stretch; justify-content: stretch; background: #132836; }
.media-stage { position: relative; flex: 1; width: 100%; min-height: 0; display: flex; align-items: center; justify-content: center; overflow: hidden; box-sizing: border-box; background: #142936; }
.media-stage :deep(.shared-video-player) { right: 0; width: auto; }
.detail-dialog:not(.is-fullscreen) .media-stage :deep(.collaboration-toggle) { box-sizing: border-box; height: 32px; display: flex; align-items: center; }
.detail-body main .media-stage img { display: block; width: 100%; height: 100%; max-width: none; max-height: none; object-fit: contain; transform-origin: center; transition: transform .08s ease-out; will-change: transform; pointer-events: none; user-select: none; }
.media-stage.can-expand { cursor: zoom-in; touch-action: none; user-select: none; }
.media-stage.can-expand.image-zoomed { cursor: grab; }
.media-stage.can-expand.image-dragging { cursor: grabbing; }
.media-stage.image-dragging img { transition: none; }
.preview-loading { position: absolute; inset: 0; display: grid; place-items: center; color: #d7e8ee; background: #152b35aa; font-size: 13px; pointer-events: none; }
.preview-unavailable { max-width: 430px; margin: 20px; padding: 26px 30px; border: 1px solid #d2e3e8; border-radius: 10px; color: #345568; background: #f7fbfc; box-shadow: 0 12px 32px #071d2a55; text-align: center; }
.preview-unavailable__icon { width: 36px; height: 36px; display: grid; place-items: center; margin: 0 auto 12px; border-radius: 50%; color: #b26c36; background: #fff0d9; font-size: 21px; font-weight: 700; }
.preview-unavailable h3 { margin: 0; color: #244d63; font-size: 18px; }
.preview-unavailable p { margin: 10px 0 16px; color: #65808e; font-size: 12px; line-height: 1.7; }
.preview-unavailable div { display: flex; justify-content: center; flex-wrap: wrap; gap: 9px; }
.preview-unavailable button,.preview-unavailable a { min-height: 34px; box-sizing: border-box; display: inline-grid; place-items: center; padding: 0 13px; border: 1px solid #9bcbd9; border-radius: 5px; color: #157d9c; background: #ecf8fb; font-size: 12px; font-weight: 700; text-decoration: none; cursor: pointer; }
.preview-unavailable a { border-color: #168eae; color: #fff; background: #168eae; }
.preview-unavailable button.preview-download { border-color: #168eae; color: #fff; background: #168eae; }
.preview-unavailable button.preview-download:disabled { opacity: .65; cursor: wait; }
.preview-unavailable small { display: block; margin-top: 12px; color: #8499a4; font-size: 12px; }
.preview-unavailable small.download-error { color: #b04747; }
.preview-unavailable small.media-cache-hint { color: #a9741f; }
.fullscreen-toggle { position: absolute; z-index: 9; top: 12px; right: 14px; display: grid; width: 32px; height: 32px; place-items: center; padding: 0; border: 1px solid #8eb9c9; border-radius: 4px; color: #dff4fc; background: #0b3449e8; box-shadow: 0 3px 10px #00152355; cursor: pointer; }
.fullscreen-toggle svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.fullscreen-toggle:hover { border-color: #4ed6e8; color: #fff; background: #187f9f; }
.detail-media-item{position:relative;border-bottom:1px solid #e2ebef}.detail-media-item.is-selected{background:#e6f5f9}.detail-body aside .media-preview-choice{border-bottom:0}.detail-body aside .has-srt .media-preview-choice small{box-sizing:border-box;padding-right:60px}.detail-body aside .media-srt-button{position:absolute;right:6px;bottom:7px;width:auto;margin:0;padding:2px 5px;border:1px solid #b6dbe5;border-radius:4px;background:#edf9fc;color:#1685a3;font-size:12px;line-height:16px;white-space:nowrap}.detail-body aside .media-srt-button:hover{background:#d5f0f6}.row-actions{flex-wrap:wrap}
.detail-body main footer { margin-top: 0; }
.detail-body main footer small { color: #8199a5; font-size: 12px; }
.detail-body main footer a { font-weight: 700; white-space: nowrap; }
.detail-body main footer .preview-download { flex: none; padding: 0; border: 0; color: #168eae; background: transparent; font: inherit; font-weight: 700; white-space: nowrap; cursor: pointer; }
.detail-body main footer .preview-download:disabled { opacity: .6; cursor: wait; }
.detail-body main footer .download-error { color: #b04747; }
.detail-body main footer .media-cache-hint { color: #a9741f; }
.detail-backdrop.is-fullscreen { padding: 0; background: #07131deb; }
.detail-dialog.is-fullscreen { width: 100vw; height: 100dvh; max-width: none; border-radius: 0; background: #081822; }
.detail-dialog.is-fullscreen > header,.detail-dialog.is-fullscreen .detail-body aside { display: none; }
.detail-dialog.is-fullscreen .detail-body { grid-template-columns: minmax(0,1fr); }
.detail-dialog.is-fullscreen .detail-body main { background: #081822; }
.detail-dialog.is-fullscreen .media-stage { background: #081822; }
.detail-dialog.is-fullscreen .detail-body main footer { border-color: #203949; color: #e6f4f8; background: #102735; }
.detail-dialog.is-fullscreen .detail-body main footer small { color: #a8c0cb; }
.detail-dialog.is-fullscreen .fullscreen-toggle { position: fixed; top: 14px; right: 14px; }
.fullscreen-nav { position: absolute; z-index: 4; top: 50%; width: 44px; height: 52px; border: 1px solid #ffffff66; border-radius: 7px; color: #fff; background: #0b3449b8; font-size: 35px; line-height: 1; transform: translateY(-50%); cursor: pointer; }
.fullscreen-nav:hover { background: #187f9f; }
.fullscreen-nav.previous { left: 24px; }.fullscreen-nav.next { right: 24px; }
.detail-dialog>header { gap: 18px; }
.detail-heading { display: flex; flex: 1; min-width: 0; align-items: center; gap: 22px; }
.detail-heading h2 { flex: none; margin: 0; color: #24495c; font-size: 22px; line-height: 1.3; }
.detail-heading__summary { display: flex; min-width: 0; flex-direction: column; gap: 5px; padding-left: 22px; border-left: 1px solid #dce8ed; }
.detail-heading__summary strong { overflow: hidden; color: #31566b; font-size: 17px; text-overflow: ellipsis; white-space: nowrap; }
.detail-dialog .detail-heading__summary small { overflow: hidden; color: #8197a4; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.detail-dialog>header button { flex: none; }
.detail-dialog.is-fullscreen .media-stage :deep(.shared-video-player) { right: 0; width: 100%; }
@media(max-width:800px) { .detail-backdrop:not(.is-fullscreen) { padding: 8px; } .detail-body { grid-template-columns: 180px minmax(0,1fr); } .detail-heading { gap: 12px; } .detail-heading h2 { font-size: 20px; } .detail-heading__summary { gap: 3px; padding-left: 12px; } .detail-heading__summary strong { font-size: 14px; } .detail-dialog .detail-heading__summary small { font-size: 12px; } .preview-unavailable { margin: 12px; padding: 18px; } .fullscreen-nav.previous { left: 8px; } .fullscreen-nav.next { right: 8px; } }

.flight-review .filter-grid{grid-template-columns:minmax(105px,1.1fr) repeat(7,minmax(105px,1fr)) auto;align-items:end;overflow-x:auto}
.flight-review .filter-grid :deep(.filter-actions){grid-column:auto}
</style>

<style lang="scss">
.el-dialog.ai-recognition-dialog { background: var(--ui-surface-raised, #15394f); }
.el-popper.ai-pending-popper, .el-popper.ai-pending-popper > .el-popper__arrow::before { background: #fff5f6; }
</style>
