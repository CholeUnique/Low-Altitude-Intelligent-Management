<script setup lang="ts">
import SpotDateTimePicker from './SpotDateTimePicker.vue'
import PanelListPager from '@/components/PanelListPager.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import PanelCollapseToggle from '@/components/PanelCollapseToggle.vue'
import SpotInfoEditDialog from '@/components/SpotInfoEditDialog.vue'
import { usePanelList } from '@/composables/usePanelList'
import { useMapFullscreen } from '@/composables/useMapFullscreen'
import { useFillPage } from '@/composables/useFillPage'
import WorkbenchRequiredMark from '@/workspace-components/shared/WorkbenchRequiredMark.vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { PortalTask, WorkspaceNodeConfig } from '@/types'
import { createTasksFromAbnormals, getTaskAbnormalPage, updateGovernanceTask } from '@/api/governance-task'
import { startCreatedSpotTask } from '@/utils/start-created-spot-task'
import type { GovernanceTask, TaskAbnormal } from '@/api/governance-task'
import { defaultMonitorNodes } from '@/utils/monitor-node-defaults'
import { monitorNodeTime } from '@/utils/monitor-time'
import { createMonitorForSpot, getRecognitionSpotDetail, getRecognitionSpotPage, ignoreRecognitionSpots, reviewRecognitionSpots, updateRecognitionSpotGeometry, type RecognitionSpotCreateResult } from '@/api/recognition-spot'
import { deleteAdminResource, updateAdminAbnormal } from '@/api/admin-resources'
import { landPolygons } from '@/utils/land-supervision-adapter'
import type { LandGeometry } from '@/types/land-supervision'
import { ApiBusinessError } from '@/api/client'
import { apiErrorMessage } from '@/utils/api-error-message'
import { monitorDetail, type MonitorNode } from '@/api/monitor'
import { reclamationMonitorState, type ReclamationMonitorState } from '@/utils/reclamation-monitor-status'
import { Plus, Upload, Refresh } from '@element-plus/icons-vue'
import { selectedPeriods, topicImages } from '@/utils/topic-imagery'
import { applyMapPeriodNames, loadMapPeriodNames } from '@/utils/map-service-periods'
import { isMonitorScene, isReclamationScene } from '@/utils/monitor-scene'
import { listAnalysisMapServices, type MapServiceItem } from '@/api/map-service'
import { getSceneDictionary, type SceneDictionaryItem } from '@/api/scene'
import { inspectMapService } from '@/utils/map-service-layer'
import { useUserStore } from '@/stores/user'
import { useTaskWorkbenchAccess } from '@/composables/useTaskWorkbenchAccess'
import { useSpotAddress } from '@/composables/useSpotAddress'
import RecognitionMapWindow from '@/components/land-supervision/RecognitionMapWindow.vue'
import SpotDistributionMap from './SpotDistributionMap.vue'
import MonitorPhotos from '@/workspace-components/land-supply/MonitorPhotos.vue'
import TopicImageryDialog from './TopicImageryDialog.vue'
import ManualSpotCreatePanel from './ManualSpotCreatePanel.vue'
import SpotUploadDialog from './SpotUploadDialog.vue'
import TaskLocationPreview from '@/components/TaskLocationPreview.vue'
import '@/styles/land-supervision.scss'
import '@/styles/land-recognition.scss'
import type { ComparisonPeriod, SpotDrawingMode, SynchronizedMapView } from './SpotDistributionMap.vue'

const user = useUserStore()
const router = useRouter()
const props = withDefaults(defineProps<{
  task?: PortalTask
  tasks?: GovernanceTask[]
  selectedTaskId?: string
  taskLoading?: boolean
  taskError?: string
  sceneName?: string
  scopedSceneCode?: string
  node?: WorkspaceNodeConfig
}>(), { tasks: () => [], selectedTaskId: '', taskLoading: false, taskError: '' })
type SceneSpot = TaskAbnormal & {
  deptId?: string
  taskId?: string
  sourceTaskName?: string
  mapServices: MapServiceItem[]
  fromRecognitionApi?: boolean
}
const sceneFilter = ref('')
const keyword = ref('')
const handleStatus = ref<number | string>(props.scopedSceneCode ? '' : -1)
const reclamationStatuses = ref<Record<string, ReclamationMonitorState>>({})
const reclamationMonitorNodes = ref<Record<string, MonitorNode[]>>({})
const reclamationMonitorErrors = ref<Record<string, string>>({})
const reclamationMonitorLoading = ref<Record<string, boolean>>({})
const activeId = ref('')
const periods = ref(1)
const periodsManuallySelected = ref(false)
const synchronizedMapView = ref<SynchronizedMapView>()
const mapFullscreen = ref(false)
const listCollapsed = ref(false)
const detailCollapsed = ref(false)
const loading = ref(false)
const loadError = ref('')
const taskSpotWarning = ref('')
const detailLoading = ref(false)
const detailError = ref('')
const infoEditOpen = ref(false), infoEditBusy = ref(false), infoEditError = ref('')
const records = ref<SceneSpot[]>([])
const activeImageIndex = ref(0)
const hiddenImageIdsBySpot = ref<Record<string, string[]>>({})
const mapServiceOrderBySpot = ref<Record<string, string[]>>({})
const pendingDeleteImage = ref<RelatedImagery>()
const servicePickerVisible = ref(false)
const servicePickerLoading = ref(false)
const servicePickerError = ref('')
const imageryMapServices = ref<MapServiceItem[]>([])
let imageryServiceRequestVersion = 0
const selectedMapServiceIds = ref<string[]>([])
const scenes = ref<SceneDictionaryItem[]>([])
let sceneRequestVersion = 0
const spotDrawing = ref(false)
const uploadVisible = ref(false)
const forestImageryDialog = ref(false), forestTaskDialog = ref(false), forestTaskBusy = ref(false), forestTaskUncertain = ref(false)
const forestTaskName = ref(''), forestTaskError = ref(''), forestTaskSpotId = ref(''), forestPriority = ref(1)
const creatingSpot = ref(false)
const creationMapServiceIds=ref<Array<string|number>>([])
const creationSubmissionLocked = ref(false)
const drawingPeriod = ref<number>()
const draftCoordinates = ref<Array<[number, number]>>([])
const pendingReview = ref<{ sceneCode: string; id: string; spotNo: string; title: string; deptId: string }>()
const reviewBusy = ref(false)
const reviewError = ref('')
const reviewMessage = ref('')
type PendingSpotAction = { id: string; spotNo: string; title: string; deptId: string; handleStatus: number }
const pendingSpotAction = ref<PendingSpotAction>()
const spotActionBusy = ref(false)
const spotActionError = ref('')
type PendingSpotDeletion = { id: string; spotNo: string; title: string; deptId: string; handleStatus: number }
const pendingSpotDeletion = ref<PendingSpotDeletion>()
const spotDeletionBusy = ref(false)
let requestVersion = 0
let detailRequestVersion = 0
const statusOptions = [
  { value: -1, label: '待人工审核' },
  { value: 0, label: '待核查' },
  { value: 1, label: '核查中' },
  { value: 2, label: '已处置' },
  { value: 3, label: '已销号' },
  { value: 4, label: '已忽略' },
]
const sceneOptions = computed(() => [...new Map(records.value.filter((item) => item.sceneCode).map((item) => [item.sceneCode,
  scenes.value.find((scene) => scene.code === item.sceneCode)?.name
    || props.tasks.find((task) => task.sceneCode === item.sceneCode)?.sceneName
    || item.sceneCode,
])).entries()])
const filtered = computed(() => records.value.filter((item) => {
  const matchKeyword = !keyword.value.trim() || `${item.id} ${item.spotNo} ${item.title} ${item.description} ${item.abnormalTypeDesc}`.toLowerCase().includes(keyword.value.trim().toLowerCase())
  return matchKeyword
    && (!sceneFilter.value || item.sceneCode === sceneFilter.value)
    && (handleStatus.value === '' || spotStatus(item) === handleStatus.value)
}))
const listPanel = ref<HTMLElement>()
const { page: listPage, size: listSize, rows: listRows, reset: resetList, offset: listOffset, reveal: revealSpot } = usePanelList(listPanel, filtered, '.spot-item')
watch([keyword, sceneFilter, handleStatus], resetList)
const active = computed(() => filtered.value.find((item) => item.id === activeId.value) || filtered.value[0])
const activeReclamationTaskId = computed(() => String(active.value?.taskId || active.value?.bizTaskId || ''))
const activeReclamationNodes = computed(() => reclamationMonitorNodes.value[activeReclamationTaskId.value] || [])
const activeReclamationError = computed(() => reclamationMonitorErrors.value[activeReclamationTaskId.value] || '')
const activeReclamationLoading = computed(() => Boolean(activeReclamationTaskId.value && reclamationMonitorLoading.value[activeReclamationTaskId.value]))
const boundaryDraft = ref<LandGeometry>()
const boundarySpotId = ref(''), boundaryDeptId = ref(''), boundaryError = ref('')
const boundaryBusy = ref(false), boundaryUncertain = ref(false), boundaryRevision = ref(0)
const canEditBoundary = computed(() => {
  const spot = active.value
  return Boolean(spot?.fromRecognitionApi && (!props.scopedSceneCode || (!spot.taskId && !spot.bizTaskId)) && [-1, 0, 1].includes(spot.handleStatus) && spot.boundaryGeoJson?.features.length === 1 && landPolygons(spot.boundaryGeoJson.features[0]) && (user.currentUser?.role === 'ADMIN' || !spot.deptId || String(spot.deptId) === String(user.activeDeptId)))
})
const canEditSpotInfo = computed(() => {
  const spot = active.value
  if (!spot || !spot.id || creatingSpot.value || detailLoading.value || infoEditBusy.value) return false
  if (!(user.currentUser?.role === 'ADMIN' || user.isActiveDepartmentAdmin)) return false
  if (spot.taskId || spot.bizTaskId || ![-1, 0, 1].includes(spot.handleStatus)) return false
  return user.currentUser?.role === 'ADMIN' || !spot.deptId || String(spot.deptId) === String(user.activeDeptId)
})
function openSpotInfoEditor() {
  if (!canEditSpotInfo.value) return
  infoEditError.value = ''
  infoEditOpen.value = true
}
async function saveSpotInfo(value: { title: string; description: string }) {
  const spot = active.value
  if (!spot || !canEditSpotInfo.value || infoEditBusy.value) return
  const deptId = String(spot.deptId || user.activeDeptId || '')
  if (!deptId) {
    infoEditError.value = '当前图斑缺少处理部门，无法保存。'
    return
  }
  infoEditBusy.value = true
  infoEditError.value = ''
  try {
    await updateAdminAbnormal({ id: spot.id, deptId, title: value.title, description: value.description })
    infoEditOpen.value = false
    reviewMessage.value = '图斑信息已更新'
    await loadSpots(spot.spotNo)
  } catch (reason) {
    infoEditError.value = apiErrorMessage(reason, '图斑信息更新失败，请稍后重试。')
  } finally {
    infoEditBusy.value = false
  }
}
function openBoundaryEditor() {
  const spot = active.value
  if (!spot || !canEditBoundary.value || creatingSpot.value || detailLoading.value || !(props.scopedSceneCode ? scopedPeriods.value : comparisonPeriods.value).some(period => period.kind === 'map-service' || period.bounds)) return
  const shape = landPolygons(spot.boundaryGeoJson?.features[0])
  if (!shape) return
  boundarySpotId.value = spot.id; boundaryDeptId.value = user.activeDeptId || ''
  boundaryDraft.value = JSON.parse(JSON.stringify(shape)) as LandGeometry
  boundaryError.value = ''; boundaryUncertain.value = false
}
function cancelBoundaryEditor() {
  if (boundaryBusy.value) return
  boundaryDraft.value = undefined; boundaryError.value = ''; boundarySpotId.value = ''; boundaryUncertain.value = false
}
watch([() => active.value?.id, () => user.activeDeptId], ([id, dept]) => {
  if (boundaryDraft.value && !boundaryBusy.value && (id !== boundarySpotId.value || (dept || '') !== boundaryDeptId.value)) cancelBoundaryEditor()
})
async function saveBoundary() {
  if (boundaryBusy.value || boundaryUncertain.value || !boundaryDraft.value || !boundarySpotId.value) return
  const id = boundarySpotId.value, deptId = boundaryDeptId.value
  const geometry = landPolygons(boundaryDraft.value)
  if (!geometry) { boundaryError.value = '边界无效，请检查各顶点。'; return }
  boundaryBusy.value = true; boundaryError.value = ''
  try {
    if (props.scopedSceneCode) {
      if (!canEditBoundary.value || active.value?.id !== id) { boundaryError.value = '图斑已关联任务或状态发生变化，不能修改边界。'; return }
      let latest
      try { latest = await getRecognitionSpotDetail({ id, deptId: deptId || undefined }) }
      catch { boundaryError.value = '无法确认图斑是否已关联任务，请刷新后重试。'; return }
      if (latest.taskId || active.value?.taskId || active.value?.bizTaskId) { boundaryError.value = '图斑已关联任务，不能修改边界。'; return }
    }
    const saved = await updateRecognitionSpotGeometry({ abnormalId: id, deptId: deptId || undefined, geometry })
    const updated = landPolygons(saved.geojson)
    if (!updated || (saved.abnormal?.id != null && String(saved.abnormal.id) !== id)) throw new Error('保存响应缺少有效的图斑边界，请刷新后核对。')
    const index = records.value.findIndex(item => item.id === id)
    if (index >= 0 && deptId === (user.activeDeptId || '')) {
      const previous = records.value[index]!, item = saved.abnormal
      records.value[index] = { ...previous, boundaryGeoJson: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: updated, properties: {} }] }, area: item?.area ?? saved.area ?? previous.area, longitude: item?.lng ?? previous.longitude, latitude: item?.lat ?? previous.latitude, handleStatus: item?.handleStatus ?? previous.handleStatus, updateTime: item?.updateTime ?? previous.updateTime }
      boundaryRevision.value++
      reviewMessage.value = saved.skippedTerminalTaskIds?.length ? '边界已保存；已结束任务的范围未同步。' : '图斑边界已保存。'
    }
    boundaryDraft.value = undefined
  } catch (reason) {
    if (reason instanceof ApiBusinessError) {
      boundaryError.value = reason.code === '10107' ? '无权修改其他部门的图斑。' : reason.code === '10220' ? '图斑状态已变化，不能再修改边界，请关闭后刷新。' : reason.message
      if (reason.code === '10220') void loadSpots()
    } else { boundaryUncertain.value = true; boundaryError.value = '保存结果未能确认，请关闭后刷新图斑并核对，避免重复提交。' }
  } finally { boundaryBusy.value = false }
}
const canOpenScopedWorkbench = useTaskWorkbenchAccess(computed(() => props.scopedSceneCode && (active.value?.bizTaskId || active.value?.taskId) ? String(active.value.bizTaskId || active.value.taskId) : undefined), computed(() => props.scopedSceneCode))
const activeSceneName = computed(() => {
  const sceneCode = active.value?.sceneCode || selectedGovernanceTask.value?.sceneCode
  return scenes.value.find((scene) => scene.code === sceneCode)?.name
    || (selectedGovernanceTask.value?.sceneCode === sceneCode ? selectedGovernanceTask.value?.sceneName : '')
    || sceneCode
})
const { spotAddress, spotAddressLoading, spotAddressError } = useSpotAddress(
  () => active.value?.longitude,
  () => active.value?.latitude,
)

type RelatedImagery = { id: string; label: string; url?: string; date?: string; local?: boolean; mapService?: MapServiceItem }
const manualImageryBySpot = ref<Record<string, RelatedImagery[]>>({})
const currentSpotId = computed(() => active.value?.id || '')
const currentManualImagery = computed(() => currentSpotId.value ? (manualImageryBySpot.value[currentSpotId.value] || []) : [])
const currentHiddenImageIds = computed(() => currentSpotId.value ? (hiddenImageIdsBySpot.value[currentSpotId.value] || []) : [])

function hiddenImageryStorageKey(taskId?: string) {
  return taskId ? `spot-imagery-exclusions:${taskId}` : ''
}
function loadHiddenImagery(taskId?: string) {
  hiddenImageIdsBySpot.value = {}
  const key = hiddenImageryStorageKey(taskId)
  if (!key) return
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || '{}') as Record<string, unknown>
    hiddenImageIdsBySpot.value = Object.fromEntries(Object.entries(parsed)
      .filter(([, value]) => Array.isArray(value))
      .map(([spotId, value]) => [spotId, [...new Set((value as unknown[]).filter((id): id is string => typeof id === 'string'))]]))
  } catch {
    hiddenImageIdsBySpot.value = {}
  }
}
function persistHiddenImagery() {
  const key = hiddenImageryStorageKey(active.value?.bizTaskId || `recognition-${user.activeDeptId}`)
  if (!key) return
  try {
    window.localStorage.setItem(key, JSON.stringify(hiddenImageIdsBySpot.value))
  } catch {
    // 存储不可用时仍保留当前会话内的图斑级排除状态。
  }
}
const selectedGovernanceTask = computed(() => props.tasks.find((task) => task.id === active.value?.bizTaskId))
const taskComparisonImagery = computed<RelatedImagery[]>(() => {
  const taskImages = (selectedGovernanceTask.value?.comparisonImages || []).map((image) => ({
    id: `task-comparison-${selectedGovernanceTask.value?.id}-${image.id}`,
    label: image.label,
    url: image.imageUrl,
    date: image.captureTime,
    mapService: image.mapService,
  }))
  const taskServiceIds = new Set(taskImages.flatMap((image) => image.mapService ? [String(image.mapService.id)] : []))
  const spotServices = (active.value?.mapServices || []).filter((service) => !taskServiceIds.has(String(service.id)))
  return [...taskImages, ...spotServices.map((service) => ({ id: `spot-service-${service.id}`, label: service.name, mapService: service }))]
})
const displayableImagery = computed(() => {
  const images = [...taskComparisonImagery.value, ...currentManualImagery.value]
    .filter((item) => Boolean(item.url || item.mapService) && !currentHiddenImageIds.value.includes(item.id))
  const order = mapServiceOrderBySpot.value[currentSpotId.value] || []
  if (!order.length) return images
  const orderIndex = new Map(order.map((id, index) => [String(id), index]))
  return images.map((image, index) => ({ image, index, order: image.mapService ? orderIndex.get(String(image.mapService.id)) : undefined }))
    .sort((left, right) => {
      if (left.order !== undefined && right.order !== undefined) return left.order - right.order
      if (left.order !== undefined) return -1
      if (right.order !== undefined) return 1
      return left.index - right.index
    })
    .map(({ image }) => image)
})
const activeMapServiceIds = computed<Array<string | number>>(() => [...new Set(displayableImagery.value.flatMap((image) => image.mapService ? [String(image.mapService.id)] : []))])
const formMapServices = computed(() => {
  const services = new Map<string, MapServiceItem>()
  for (const service of imageryMapServices.value) services.set(String(service.id), service)
  for (const image of [...taskComparisonImagery.value, ...currentManualImagery.value]) {
    if (image.mapService && !services.has(String(image.mapService.id))) services.set(String(image.mapService.id), image.mapService)
  }
  const items = [...services.values()]
  return props.scopedSceneCode ? topicImages(items) : items
})
const comparisonPeriods = computed<ComparisonPeriod[]>(() => {
  const images = displayableImagery.value
  return Array.from({ length: periods.value }, (_, index) => {
    const image = images[activeImageIndex.value + index]
    const periodNumber = activeImageIndex.value + index + 1
    if (!image) return { number: periodNumber, label: '暂无多期影像', kind: 'empty' }
    if (image.mapService) return { number: periodNumber, label: image.label, kind: 'map-service', mapService: image.mapService }
    return { number: periodNumber, label: image.label, kind: 'image', imageUrl: image.url }
  })
})
const scopedPage = ref(1)
const scopedPanel = ref<HTMLElement>(), scopedSize = ref(10)
useFillPage(scopedPanel, scopedPage, scopedSize, () => filtered.value.length, undefined, ':scope > button')
const imageryRoot = ref<HTMLElement>()
const imageryGroup = { root: imageryRoot, ...useMapFullscreen(imageryRoot) }
const scopedBeforeId = ref(''), scopedAfterId = ref('')
const singleMonitorImagery = computed(() => isMonitorScene(props.scopedSceneCode))
const scopedPageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / scopedSize.value)))
const scopedPageRecords = computed(() => filtered.value.slice((scopedPage.value - 1) * scopedSize.value, scopedPage.value * scopedSize.value))
const scopedPeriods = computed<ComparisonPeriod[]>(() => (singleMonitorImagery.value ? [scopedAfterId.value] : [scopedBeforeId.value, scopedAfterId.value]).map((id, index) => {
  const service = formMapServices.value.find(item => String(item.id) === id)
  return service ? { number: index + 1, label: service.name, kind: 'map-service', mapService: service } : { number: index + 1, label: '请选择影像', kind: 'empty' }
}))
watch([keyword, handleStatus], () => { scopedPage.value = 1 })
watch([() => active.value?.id, formMapServices, () => active.value?.mapServices?.map(item => item.id).join(',')], ([id, , linkedIds], previous) => {
  if (!props.scopedSceneCode || creatingSpot.value) return
  if (id !== previous?.[0] || (linkedIds && linkedIds !== previous?.[2])) scopedBeforeId.value = scopedAfterId.value = ''
  const linked = active.value?.mapServices?.map(service => service.id) || []
  const ids = selectedPeriods(formMapServices.value, [...linked, ...activeMapServiceIds.value])
  const available = new Set(formMapServices.value.map(item => String(item.id)))
  if (singleMonitorImagery.value) {
    if (!available.has(scopedAfterId.value)) scopedAfterId.value = ids[0] || ''
    return
  }
  if (!available.has(scopedBeforeId.value)) scopedBeforeId.value = ids[0] || ''
  if (!available.has(scopedAfterId.value) || scopedAfterId.value === scopedBeforeId.value) {
    scopedAfterId.value = ids.find(id => id !== scopedBeforeId.value) || ''
  }
}, { immediate: true })
function scopedSelectSpot(id: string) {
  if (boundaryDraft.value || boundaryBusy.value || creatingSpot.value || active.value?.id === id) return
  scopedBeforeId.value = ''; scopedAfterId.value = ''; selectSpot(id)
}
function openScopedWorkbench() {
  const taskId = active.value?.bizTaskId || active.value?.taskId
  if (canOpenScopedWorkbench.value && taskId && props.scopedSceneCode) void router.push({ name: 'workspace', params: { sceneId: props.scopedSceneCode, taskId } })
}
function openScopedTaskDetail() {
  const taskId = active.value?.bizTaskId || active.value?.taskId
  if (taskId) void router.push({ name: 'task-detail', params: { taskId }, query: { returnTo: router.currentRoute.value.fullPath } })
}
function imageryThumbnailPeriod(image: RelatedImagery, index: number): ComparisonPeriod {
  return image.mapService
    ? { number: index + 1, label: image.label, kind: 'map-service', mapService: image.mapService }
    : { number: index + 1, label: image.label, kind: image.url ? 'image' : 'empty', imageUrl: image.url }
}

function statusLabel(value: number) {
  return statusOptions.find((status) => status.value === value)?.label || '未知状态'
}
function reclamationSpotState(spot: SceneSpot): ReclamationMonitorState | 'unlinked' {
  const taskId = spot.taskId || spot.bizTaskId
  return taskId ? reclamationStatuses.value[String(taskId)] || 'unavailable' : 'unlinked'
}
async function loadReclamationMonitorTask(id: string, version = requestVersion) {
  const key = String(id)
  if (!key || version !== requestVersion) return
  reclamationMonitorLoading.value = { ...reclamationMonitorLoading.value, [key]: true }
  const errors = { ...reclamationMonitorErrors.value }
  delete errors[key]
  reclamationMonitorErrors.value = errors
  try {
    const task = await monitorDetail(key)
    if (version !== requestVersion) return
    const nodes = task.monitorNodes || []
    reclamationMonitorNodes.value = { ...reclamationMonitorNodes.value, [key]: nodes }
    reclamationStatuses.value = { ...reclamationStatuses.value, [key]: reclamationMonitorState({ taskStatus: task.taskStatus ?? -1 }, nodes) }
  } catch (reason) {
    if (version !== requestVersion) return
    const message = reason instanceof Error ? reason.message : '监测节点读取失败。'
    reclamationMonitorErrors.value = { ...reclamationMonitorErrors.value, [key]: message }
    reclamationStatuses.value = { ...reclamationStatuses.value, [key]: 'unavailable' }
  } finally {
    if (version === requestVersion) {
      const loading = { ...reclamationMonitorLoading.value }
      delete loading[key]
      reclamationMonitorLoading.value = loading
    }
  }
}
const monitorOptions = [
  { value: 'pending', label: '待执行' }, { value: 'monitoring', label: '监测中' },
  { value: 'paused', label: '暂停监测' }, { value: 'completed', label: '已完成' },
  { value: 'unavailable', label: '暂无监测状态' }, { value: 'unlinked', label: '未创建监测任务' },
] as const
function spotStatus(spot: SceneSpot) {
  return isMonitorScene(props.scopedSceneCode) ? reclamationSpotState(spot) : spot.handleStatus
}
function scopedSpotLabel(spot: SceneSpot) {
  const value = spotStatus(spot)
  return typeof value === 'number' ? statusLabel(value) : monitorOptions.find(option => option.value === value)?.label || '未知状态'
}
const scopedStatusOptions = computed(() => {
  const available = new Set<string | number>(records.value.map(spotStatus))
  const options = singleMonitorImagery.value ? monitorOptions : statusOptions
  return options.filter(option => available.has(option.value) || option.value === handleStatus.value)
})
function formatTime(value?: string) {
  return value ? value.replace('T', ' ').slice(0, 16) : '-'
}
function spotSourceLabel(value: string) {
  return ({ MANUAL_UPLOAD: '离线AI识别', MANUAL_DRAW: '手工绘制', API_IMPORT: '接口导入', TASK_ABNORMAL: '任务识别' } as Record<string, string>)[value] || value
}
function selectSpot(id: string) {
  if (boundaryDraft.value || boundaryBusy.value) return
  detailCollapsed.value = false
  revealSpot(filtered.value.findIndex(item => item.id === id))
  activeId.value = id
  activeImageIndex.value = 0
}
function selectImage(index: number) {
  if (boundaryDraft.value) return
  if (spotDrawing.value || draftCoordinates.value.length) cancelSpotDrawing()
  activeImageIndex.value = index
}
function isImageDisplayed(index: number) {
  return index >= activeImageIndex.value
    && index < activeImageIndex.value + periods.value
}
function selectPeriods(value: number) {
  if (boundaryDraft.value) return
  if (value > displayableImagery.value.length) return
  if (spotDrawing.value || draftCoordinates.value.length) cancelSpotDrawing()
  periods.value = value
  periodsManuallySelected.value = true
}
function drawingMode(period: ComparisonPeriod): SpotDrawingMode {
  if (!spotDrawing.value) {
    return draftCoordinates.value.length >= 3 && (period.kind === 'map-service' || Boolean(period.bounds)) ? 'preview' : 'off'
  }
  if (period.kind !== 'map-service') return 'blocked'
  if (drawingPeriod.value === undefined) return 'available'
  return drawingPeriod.value === period.number ? 'active' : 'blocked'
}
function startSpotDrawing() {
  if (boundaryDraft.value) return
  detailCollapsed.value = false
  clearSpotDrawing()
  if(props.scopedSceneCode&&!creatingSpot.value){creationMapServiceIds.value=[...new Set((singleMonitorImagery.value ? [scopedAfterId.value] : [scopedBeforeId.value,scopedAfterId.value]).filter(Boolean))];creatingSpot.value=true;spotDrawing.value=false;return}
  creatingSpot.value = true
  spotDrawing.value = true
}
function cancelSpotDrawing() {
  clearSpotDrawing()
  spotDrawing.value = false
}
function cancelSpotCreation() {
  cancelSpotDrawing()
  creatingSpot.value = false
  creationSubmissionLocked.value = false
}
function selectScopedImage(index: number, id: string) {
  if (singleMonitorImagery.value) {
    scopedAfterId.value = id
    selectScopedMonitorImage(id)
  } else if (index === 0) scopedBeforeId.value = id
  else scopedAfterId.value = id
}
function selectScopedMonitorImage(id: string) {
  if (singleMonitorImagery.value && creatingSpot.value && !creationSubmissionLocked.value) creationMapServiceIds.value = id ? [id] : []
}
function finishSpotDrawing() {
  if (draftCoordinates.value.length >= 3) spotDrawing.value = false
}
function addSpotDrawingPoint(period: number, coordinate: [number, number]) {
  if (!spotDrawing.value || (drawingPeriod.value !== undefined && drawingPeriod.value !== period)) return
  if (drawingPeriod.value === undefined) drawingPeriod.value = period
  draftCoordinates.value = [...draftCoordinates.value, coordinate]
}
function undoSpotDrawingPoint() {
  draftCoordinates.value = draftCoordinates.value.slice(0, -1)
  if (!draftCoordinates.value.length) drawingPeriod.value = undefined
}
function clearSpotDrawing() {
  draftCoordinates.value = []
  drawingPeriod.value = undefined
}
async function handleSpotCreated(result: RecognitionSpotCreateResult) {
  cancelSpotCreation()
  await loadSpots(result.spotNos?.[0])
  if (isMonitorScene(props.scopedSceneCode) && result.taskId) {
    reviewMessage.value = isReclamationScene(props.scopedSceneCode) ? '复垦监测任务已创建。' : '供后监测任务已创建。'
    window.dispatchEvent(new Event('workflow-todos-changed'))
  }
  if (props.scopedSceneCode !== 'FOREST_LAW_ENFORCE') return
  const spot = records.value.find(item => item.spotNo === result.spotNos?.[0])
  if (!spot || result.spotNos?.length !== 1) { detailError.value = '图斑已保存，但未能唯一确认图斑编号，请刷新后在核查任务研判中创建任务。'; return }
  forestTaskSpotId.value = spot.id; forestTaskName.value = forestDefaultTaskName(spot)
  forestTaskError.value = ''; forestTaskUncertain.value = false; forestPriority.value = 1; forestTaskDialog.value = true
}
function forestDefaultTaskName(spot: SceneSpot) {
  const name = spot.title.trim() || spot.abnormalTypeDesc.trim() || '异常图斑'
  return (name.endsWith('核查') ? name : `${name}核查`).slice(0, 200)
}
function openForestTaskDialog() {
  const spot = active.value
  if (props.scopedSceneCode !== 'FOREST_LAW_ENFORCE' || !spot || !spot.fromRecognitionApi || spot.handleStatus !== 0 || spot.taskId || spot.bizTaskId || boundaryDraft.value || detailLoading.value) return
  if (!user.hasPermission('smart-recognition')) { detailError.value = '当前账号没有智能研判菜单权限，无法创建任务。'; return }
  forestTaskSpotId.value = spot.id; forestTaskName.value = forestDefaultTaskName(spot)
  forestTaskError.value = ''; forestTaskUncertain.value = false; forestPriority.value = 1; forestTaskDialog.value = true
}
function confirmForestImagery(before: string, after: string) {
  scopedBeforeId.value = before
  scopedAfterId.value = after
  forestImageryDialog.value = false
  detailCollapsed.value = false
  clearSpotDrawing()
  creationMapServiceIds.value = [before, after]
  creatingSpot.value = true
  spotDrawing.value = true
}
async function createForestTask() {
  const spot = records.value.find(item => item.id === forestTaskSpotId.value)
  if (!spot || forestTaskBusy.value || forestTaskUncertain.value || !forestTaskName.value.trim()) return
  if (!user.hasPermission('smart-recognition')) { forestTaskError.value = '当前账号没有智能研判菜单权限，无法创建任务。'; return }
  forestTaskBusy.value = true; forestTaskError.value = ''
  let createdId = ''
  try {
    const deptId = spot.deptId || user.activeDeptId
    if (!deptId) throw new Error('图斑缺少所属部门。')
    if (spot.handleStatus === -1) {
      const reviewed = await reviewRecognitionSpots({ deptId, ids: [spot.id] })
      if (!reviewed.count) throw new Error('图斑审核未成功，请刷新后核对。')
      spot.handleStatus = 0
    }
    if (spot.handleStatus !== 0 || spot.taskId || spot.bizTaskId) throw new Error('图斑状态已变化，请刷新后核对。')
    const latest = await getRecognitionSpotDetail({ id: spot.id, deptId })
    if (latest.sceneCode !== 'FOREST_LAW_ENFORCE' || latest.handleStatus !== 0 || latest.taskId) throw new Error('图斑状态已变化，请刷新后核对。')
    const tasks = await createTasksFromAbnormals({ deptId, abnormalIds: [spot.id], merge: false, priority: forestPriority.value, startFlow: false })
    if (tasks.length !== 1 || !tasks[0]?.id) { forestTaskUncertain.value = true; throw new Error('任务创建结果无法确认，请到任务列表核对，勿重复提交。') }
    const task = tasks[0]; createdId = task.id
    let sourceId = task.sourceAbnormalId
    if (!sourceId || sourceId !== spot.id) {
      const page = await getTaskAbnormalPage({ deptId: task.deptId || deptId, bizTaskId: task.id, pageNum: 1, pageSize: 200 })
      const matches = page.records.filter(item => item.id === spot.id)
      if (matches.length !== 1) throw new Error('任务未能唯一匹配来源图斑。')
      sourceId = matches[0]!.id
    }
    let renameError = ''
    if (task.name !== forestTaskName.value.trim()) {
      try { await updateGovernanceTask({ id: task.id, deptId: task.deptId || deptId, name: forestTaskName.value.trim() }) }
      catch (reason) { renameError = reason instanceof Error ? reason.message : '任务改名失败' }
    }
    await startCreatedSpotTask(task, spot.sceneCode, deptId)
    if (renameError) throw new Error(`工作流已启动，但任务改名失败：${renameError}`)
    forestTaskDialog.value = false; window.dispatchEvent(new Event('workflow-todos-changed')); await loadSpots(spot.spotNo)
    window.dispatchEvent(new CustomEvent('abnormal-tasks-created', { detail: { abnormalIds: [spot.id] } }))
    reviewMessage.value = '核查任务已创建并启动。'
  } catch (reason) {
    if (createdId) { forestTaskUncertain.value = true; forestTaskError.value = `任务 ${createdId} 已创建，但后续处理失败：${reason instanceof Error ? reason.message : '未知错误'}。请到任务列表核对，勿重复提交。` }
    else { if (!(reason instanceof ApiBusinessError)) forestTaskUncertain.value = true; forestTaskError.value = `${reason instanceof Error ? reason.message : '创建失败'}${forestTaskUncertain.value ? ' 请刷新并核对任务，勿重复提交。' : ''}` }
  } finally { forestTaskBusy.value = false }
}
function synchronizeMapView(view: SynchronizedMapView) {
  synchronizedMapView.value = view
}
function toggleMapFullscreen() {
  mapFullscreen.value = !mapFullscreen.value
}
function handleMapFullscreenKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (servicePickerVisible.value) servicePickerVisible.value = false
  else if (mapFullscreen.value) mapFullscreen.value = false
}
async function loadImageryMapServices() {
  const requestVersion = ++imageryServiceRequestVersion
  const [services, periodNames] = await Promise.all([listAnalysisMapServices(user.activeDeptId), loadMapPeriodNames()])
  const inspections = await Promise.allSettled(services.map((service) => inspectMapService(service)))
  if (requestVersion !== imageryServiceRequestVersion) return
  imageryMapServices.value = applyMapPeriodNames(services.filter((service, index) => {
    const inspection = inspections[index]
    if (inspection?.status === 'fulfilled') return inspection.value.isImagery
    const type = String(service.type || '').toUpperCase()
    return /IMAGE_SERVER|IMAGESERVER|WMTS|WMS|XYZ|TMS/.test(type)
  }), periodNames)
}
async function loadSceneOptions() {
  const requestVersion = ++sceneRequestVersion
  try {
    const items = await getSceneDictionary(user.organization.scenes, user.activeDeptId)
    if (requestVersion === sceneRequestVersion) scenes.value = items.filter((scene) => scene.enabled)
  } catch {
    if (requestVersion === sceneRequestVersion) scenes.value = []
  }
}
function clearManualImagery() {
  manualImageryBySpot.value = {}
}
function isMapServiceAdded(service: MapServiceItem) {
  return displayableImagery.value.some((image) => String(image.mapService?.id) === String(service.id))
}
function synchronizeMapServiceSelection(ids: Array<string | number>) {
  if(props.scopedSceneCode&&creatingSpot.value){creationMapServiceIds.value=[...new Set(ids.map(String))];scopedBeforeId.value=String(ids[0]||'');scopedAfterId.value=String(ids[1]||ids[0]||'');return}
  const spotId = currentSpotId.value
  if (!spotId) return
  const orderedIds = [...new Set(ids.map(String))]
  mapServiceOrderBySpot.value = { ...mapServiceOrderBySpot.value, [spotId]: orderedIds }
  const selectedIds = new Set(orderedIds)
  const visibleIds = new Set(activeMapServiceIds.value.map(String))
  const hiddenIds = new Set(currentHiddenImageIds.value)
  const manualImages = [...currentManualImagery.value]

  for (const image of displayableImagery.value) {
    if (image.mapService && !selectedIds.has(String(image.mapService.id))) hiddenIds.add(image.id)
  }
  for (const serviceId of selectedIds) {
    if (visibleIds.has(serviceId)) continue
    const hiddenImage = [...taskComparisonImagery.value, ...manualImages].find((image) =>
      image.mapService && String(image.mapService.id) === serviceId && hiddenIds.has(image.id))
    if (hiddenImage) {
      hiddenIds.delete(hiddenImage.id)
      continue
    }
    const service = formMapServices.value.find((item) => String(item.id) === serviceId)
    if (service) manualImages.push({ id: `selected-service-${spotId}-${service.id}`, label: service.name, mapService: service })
  }

  manualImageryBySpot.value = { ...manualImageryBySpot.value, [spotId]: manualImages }
  if (hiddenIds.size !== currentHiddenImageIds.value.length || [...hiddenIds].some((id) => !currentHiddenImageIds.value.includes(id))) {
    hiddenImageIdsBySpot.value = { ...hiddenImageIdsBySpot.value, [spotId]: [...hiddenIds] }
    persistHiddenImagery()
  }
  activeImageIndex.value = 0
}
async function openImageServicePicker() {
  if (!active.value) return
  servicePickerVisible.value = true
  servicePickerError.value = ''
  selectedMapServiceIds.value = []
  if (imageryMapServices.value.length) return
  servicePickerLoading.value = true
  try {
    await loadImageryMapServices()
  } catch (error) {
    servicePickerError.value = error instanceof Error ? error.message : '参考影像地图服务加载失败。'
  } finally {
    servicePickerLoading.value = false
  }
}
function addSelectedMapServices() {
  if (!currentSpotId.value || !selectedMapServiceIds.value.length) return
  synchronizeMapServiceSelection([...activeMapServiceIds.value, ...selectedMapServiceIds.value])
  servicePickerVisible.value = false
  selectedMapServiceIds.value = []
}
function requestImageDelete(image: RelatedImagery) {
  pendingDeleteImage.value = image
}
function confirmImageDelete() {
  const image = pendingDeleteImage.value
  const spotId = currentSpotId.value
  if (!image || !spotId) return
  if (currentManualImagery.value.some((item) => item.id === image.id)) {
    manualImageryBySpot.value = {
      ...manualImageryBySpot.value,
      [spotId]: currentManualImagery.value.filter((item) => item.id !== image.id),
    }
  } else if (!currentHiddenImageIds.value.includes(image.id)) {
    hiddenImageIdsBySpot.value = {
      ...hiddenImageIdsBySpot.value,
      [spotId]: [...currentHiddenImageIds.value, image.id],
    }
    persistHiddenImagery()
  }
  pendingDeleteImage.value = undefined
  activeImageIndex.value = 0
}

async function loadAllRecognitionSpots(deptId?: string) {
  const first = await getRecognitionSpotPage({ deptId, sceneCode: props.scopedSceneCode || undefined, pageNum: 1, pageSize: 200 })
  const all = [...first.records]
  const pageSize = Math.max(1, first.records.length || first.pageSize || 200)
  for (let pageNum = 2; pageNum <= Math.ceil(first.total / pageSize); pageNum += 1) {
    const page = await getRecognitionSpotPage({ deptId, sceneCode: props.scopedSceneCode || undefined, pageNum, pageSize: 200 })
    all.push(...page.records)
  }
  return all
}

async function loadSpotDetail(id: string) {
  const summary = records.value.find((item) => item.id === id)
  const version = ++detailRequestVersion
  detailError.value = ''
  if (!summary?.fromRecognitionApi) {
    detailLoading.value = false
    return
  }
  detailLoading.value = true
  try {
    const detail = await getRecognitionSpotDetail({ id, deptId: summary.deptId || user.activeDeptId || undefined })
    if (version !== detailRequestVersion || active.value?.id !== id) return
    if (props.scopedSceneCode && detail.sceneCode !== props.scopedSceneCode) throw new Error('图斑详情所属场景与当前专题不一致')
    const index = records.value.findIndex((item) => item.id === id)
    if (index < 0) return
    records.value[index] = {
      ...records.value[index]!,
      ...detail,
      fromRecognitionApi: true,
      bizTaskId: records.value[index]!.bizTaskId || detail.taskId || '',
      abnormalLevel: records.value[index]!.abnormalLevel || 1,
      sourceTaskName: records.value[index]!.sourceTaskName,
      imageMediaId: records.value[index]!.imageMediaId,
      imageUrl: records.value[index]!.imageUrl,
    }
  } catch (error) {
    if (version !== detailRequestVersion || active.value?.id !== id) return
    detailError.value = error instanceof ApiBusinessError && error.code === '10107'
      ? '当前账号无权读取该图斑详情，暂显示列表摘要。'
      : error instanceof Error ? `${error.message}，暂显示列表摘要。` : '图斑详情读取失败，暂显示列表摘要。'
  } finally {
    if (version === detailRequestVersion) detailLoading.value = false
  }
}

async function loadAllTaskSpots(task: GovernanceTask): Promise<SceneSpot[]> {
  const first = await getTaskAbnormalPage({ bizTaskId: task.id, pageNum: 1, pageSize: 200 })
  const all = [...first.records]
  const pageSize = Math.max(1, first.records.length || first.pageSize || 200)
  for (let pageNum = 2; pageNum <= Math.ceil(first.total / pageSize); pageNum += 1) {
    const page = await getTaskAbnormalPage({ bizTaskId: task.id, pageNum, pageSize: 200 })
    all.push(...page.records)
  }
  const mapServices = (task.comparisonImages || []).flatMap((image) => image.mapService ? [image.mapService] : [])
  return all.map((item) => ({ ...item, bizTaskId: task.id, sceneCode: item.sceneCode || task.sceneCode,
    deptId: task.deptId, sourceTaskName: task.name, mapServices }))
}

async function loadSpots(preferredSpotNo?: string) {
  const version = ++requestVersion
  const previousActiveId = activeId.value
  detailRequestVersion += 1
  detailLoading.value = false
  detailError.value = ''
  const deptId = user.activeDeptId
  loadError.value = ''
  taskSpotWarning.value = ''
  loading.value = true
  try {
    const recognitionSpots = await loadAllRecognitionSpots(deptId)
    const taskResults = await Promise.allSettled(props.tasks.filter(task => !props.scopedSceneCode || task.sceneCode === props.scopedSceneCode).map(loadAllTaskSpots))
    if (version !== requestVersion || deptId !== user.activeDeptId) return
    const failedTasks = taskResults.filter(result => result.status === 'rejected').length
    if (failedTasks) taskSpotWarning.value = `${failedTasks} 个任务的图斑读取失败，列表可能不完整。`
    const merged = new Map<string, SceneSpot>()
    const recognitionById = new Map(recognitionSpots.map((item) => [item.id, item]))
    taskResults.forEach((result) => {
      if (result.status !== 'fulfilled') return
      result.value.forEach((item) => {
        const existing = merged.get(item.id)
        const derivedTaskId = recognitionById.get(item.id)?.taskId
        if (!existing || item.bizTaskId === derivedTaskId || existing.bizTaskId !== derivedTaskId) merged.set(item.id, item)
      })
    })
    recognitionSpots.forEach((item) => {
      const existing = merged.get(item.id)
      const services = new Map<string, MapServiceItem>()
      for (const service of [...item.mapServices, ...(existing?.mapServices || [])]) {
        const key = String(service.id || service.serviceUrl)
        if (!services.has(key)) services.set(key, service)
      }
      merged.set(item.id, {
        ...existing,
        ...item,
        fromRecognitionApi: true,
        bizTaskId: existing?.bizTaskId || item.taskId || '',
        abnormalLevel: existing?.abnormalLevel || 1,
        imageMediaId: existing?.imageMediaId,
        imageUrl: existing?.imageUrl,
        mapServices: [...services.values()],
      })
    })
    records.value = [...merged.values()].filter(item => !props.scopedSceneCode || item.sceneCode === props.scopedSceneCode).sort((left, right) =>
      (right.foundTime || right.createTime || '').localeCompare(left.foundTime || left.createTime || ''))
    reclamationStatuses.value = {}
    reclamationMonitorNodes.value = {}
    reclamationMonitorErrors.value = {}
    reclamationMonitorLoading.value = {}
    if (isMonitorScene(props.scopedSceneCode)) {
      const ids = [...new Set(records.value.map(item => item.taskId || item.bizTaskId).filter((id): id is string => !!id))]
      let cursor = 0
      const readStatus = async () => {
        while (cursor < ids.length && version === requestVersion) {
          const id = ids[cursor++]!
          await loadReclamationMonitorTask(id, version)
        }
      }
      void Promise.all(Array.from({ length: Math.min(ids.length, 6) }, () => readStatus()))
    }
    const nextActiveId = records.value.find((item) => item.spotNo === preferredSpotNo)?.id
      || (records.value.some((item) => item.id === activeId.value) ? activeId.value : records.value[0]?.id || '')
    activeId.value = nextActiveId
    if (nextActiveId && nextActiveId === previousActiveId) void loadSpotDetail(nextActiveId)
  } catch (error) {
    if (version !== requestVersion) return
    records.value = []
    activeId.value = ''
    loadError.value = error instanceof Error ? error.message : '异常图斑加载失败。'
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

const reviewNodes = ref(defaultMonitorNodes('LAND_RECLAMATION_SUPERVISE'))
const reviewApproved = ref(false)
const canCreateMonitor = computed(() => user.currentUser?.role === 'ADMIN' ||
  (user.isActiveDepartmentAdmin && (user.hasPermission('smart-recognition') || user.hasPermission('special-analysis'))))
/** 场景异常识别中的图斑删除调用管理后台删除接口，仅系统管理员和当前部门管理员可用。 */
const canDeleteSpot = computed(() => user.currentUser?.role === 'ADMIN' || Boolean(user.isActiveDepartmentAdmin))
function openReview() {
  const spot = active.value
  if (!spot || reviewBusy.value || spot.taskId || spot.bizTaskId) return
  const monitoring = isMonitorScene(spot.sceneCode)
  if (spot.handleStatus !== -1 && !(monitoring && spot.handleStatus === 0)) return
  if (monitoring && !canCreateMonitor.value) {
    reviewError.value = '请由系统管理员或所属部门管理员审核并创建监测任务。'
    return
  }
  reviewApproved.value = spot.handleStatus === 0
  reviewNodes.value = defaultMonitorNodes(spot.sceneCode)
  const deptId = spot.deptId || user.activeDeptId
  if (!deptId) {
    reviewError.value = '当前图斑缺少处理部门，无法审核。'
    return
  }
  reviewError.value = ''
  reviewMessage.value = ''
  pendingReview.value = { sceneCode: spot.sceneCode, id: spot.id, spotNo: spot.spotNo || spot.id, title: spot.title, deptId }
}

async function confirmReview() {
  const pending = pendingReview.value
  if (!pending || reviewBusy.value) return
  const current = records.value.find((item) => item.id === pending.id)
  if (!current || current.sceneCode !== pending.sceneCode || current.taskId || current.bizTaskId || current.handleStatus !== (reviewApproved.value ? 0 : -1) || (current.deptId || user.activeDeptId) !== pending.deptId) {
    reviewError.value = '图斑状态已变化，请重新选择后再试。'
    return
  }
  reviewBusy.value = true
  reviewError.value = ''
  const submittingDeptId = user.activeDeptId
  try {
    if (isMonitorScene(pending.sceneCode)) {
      if (!canCreateMonitor.value || (user.currentUser?.role !== 'ADMIN' && pending.deptId !== submittingDeptId)) {
        reviewError.value = '当前账号无权为该部门创建监测任务。'
        return
      }
      const nodes = reviewNodes.value.map(node => ({ name: node.name, nodeTime: monitorNodeTime(node.time) || '' }))
      if (nodes.some(node => !node.nodeTime)) {
        reviewError.value = '请填写四个监测节点的有效时间。'
        return
      }
      if (nodes.some((node, i) => i > 0 && Date.parse(node.nodeTime) - Date.parse(nodes[i-1]!.nodeTime) <= 7 * 86400000)) {
        reviewError.value = '请按先后顺序填写，相邻节点须间隔超过 7 天。'
        return
      }
      if (!reviewApproved.value) {
        const reviewed = await reviewRecognitionSpots({ deptId: pending.deptId, ids: [pending.id] })
        if (pendingReview.value !== pending || submittingDeptId !== user.activeDeptId) return
        if (Number(reviewed.count) !== 1) throw new Error('未确认审核成功，请刷新核对图斑状态。')
        current.handleStatus = 0
        reviewApproved.value = true
      }
      const taskId = await createMonitorForSpot(pending.deptId, pending.id, nodes, pending.sceneCode)
      if (pendingReview.value !== pending || submittingDeptId !== user.activeDeptId) return
      current.taskId = taskId
      pendingReview.value = undefined
      await loadSpots(pending.spotNo)
      if (submittingDeptId === user.activeDeptId) reviewMessage.value = (isReclamationScene(pending.sceneCode) ? '复垦' : '供后') + '图斑已关联监测任务，任务 ID：' + taskId
      return
    }
    const result = await reviewRecognitionSpots({ deptId: pending.deptId, ids: [pending.id] })
    if (submittingDeptId !== user.activeDeptId) return
    if (Number(result.count) > 0) {
      pendingReview.value = undefined
      await loadSpots(pending.spotNo)
      if (submittingDeptId !== user.activeDeptId) return
      reviewMessage.value = `图斑“${pending.title}”已审核通过，转为待核查。`
    } else {
      pendingReview.value = undefined
      await loadSpots(pending.spotNo)
      reviewError.value = '后台未处理该图斑，列表已刷新，请确认最新状态。'
    }
  } catch (error) {
    if (submittingDeptId !== user.activeDeptId) return
    if (error instanceof ApiBusinessError && ['10220', '10201', '10214'].includes(error.code)) {
      pendingReview.value = undefined
      await loadSpots(pending.spotNo)
      reviewError.value = '图斑状态已变化或记录不存在，列表已刷新。'
    } else {
      if (reviewApproved.value) {
        reviewError.value = '图斑已审核，监测任务创建未确认。' + (error instanceof Error ? error.message : '请刷新核对或重试。')
        return
      }
      reviewError.value = error instanceof ApiBusinessError && error.code === '10107'
        ? '当前账号无权审核该图斑，请联系管理员。'
        : error instanceof Error ? error.message : '审核失败，请稍后再试。'
    }
  } finally {
    reviewBusy.value = false
  }
}

function canOperateSpot(spot: SceneSpot | undefined) {
  return Boolean(spot?.fromRecognitionApi && !spot.taskId && (spot.handleStatus === -1 || spot.handleStatus === 0))
}

function openSpotAction() {
  const spot = active.value
  if (!spot || !canOperateSpot(spot) || spotActionBusy.value) return
  const deptId = spot.deptId || user.activeDeptId
  if (!deptId) {
    reviewError.value = '当前图斑缺少处理部门，无法提交操作。'
    return
  }
  reviewError.value = ''
  reviewMessage.value = ''
  spotActionError.value = ''
  pendingSpotAction.value = { id: spot.id, spotNo: spot.spotNo || spot.id, title: spot.title, deptId, handleStatus: spot.handleStatus }
}

function closeSpotAction() {
  if (spotActionBusy.value) return
  pendingSpotAction.value = undefined
  spotActionError.value = ''
}

async function confirmSpotAction() {
  const pending = pendingSpotAction.value
  if (!pending || spotActionBusy.value) return
  const current = records.value.find((item) => item.id === pending.id)
  if (!current || !canOperateSpot(current) || current.handleStatus !== pending.handleStatus || (current.deptId || user.activeDeptId) !== pending.deptId) {
    spotActionError.value = '图斑信息已变化，请关闭弹窗后重新选择。'
    return
  }
  spotActionBusy.value = true
  spotActionError.value = ''
  const submittingDeptId = user.activeDeptId
  try {
    const input = { deptId: pending.deptId, ids: [pending.id] }
    const result = await ignoreRecognitionSpots(input)
    if (submittingDeptId !== user.activeDeptId) return
    pendingSpotAction.value = undefined
    await loadSpots(pending.spotNo)
    if (Number(result.count) > 0) reviewMessage.value = `图斑“${pending.title}”已忽略。`
    else reviewError.value = '后台未处理该图斑，列表已刷新，请确认最新状态。'
  } catch (error) {
    if (submittingDeptId !== user.activeDeptId) return
    if (error instanceof ApiBusinessError && ['10220', '10201'].includes(error.code)) {
      pendingSpotAction.value = undefined
      await loadSpots(pending.spotNo)
      reviewError.value = '图斑状态已变化或记录不存在，列表已刷新。'
    } else {
      spotActionError.value = error instanceof ApiBusinessError && error.code === '10107'
        ? '当前账号无权处理该图斑，请联系管理员。'
        : error instanceof Error ? error.message : '图斑处理失败，请稍后再试。'
    }
  } finally {
    spotActionBusy.value = false
  }
}

function openSpotDeletion() {
  const spot = active.value
  if (!spot || !canDeleteSpot.value || !canOperateSpot(spot) || spotDeletionBusy.value) return
  const deptId = spot.deptId || user.activeDeptId
  if (!deptId) {
    reviewError.value = '当前图斑缺少处理部门，无法删除。'
    return
  }
  reviewError.value = ''
  reviewMessage.value = ''
  pendingSpotDeletion.value = { id: spot.id, spotNo: spot.spotNo || spot.id, title: spot.title, deptId, handleStatus: spot.handleStatus }
}

function closeSpotDeletion() {
  if (spotDeletionBusy.value) return
  pendingSpotDeletion.value = undefined
}

async function confirmSpotDeletion() {
  const pending = pendingSpotDeletion.value
  if (!pending || spotDeletionBusy.value || !canDeleteSpot.value) return
  const current = records.value.find((item) => item.id === pending.id)
  if (!current || !canOperateSpot(current) || current.handleStatus !== pending.handleStatus || (current.deptId || user.activeDeptId) !== pending.deptId) {
    pendingSpotDeletion.value = undefined
    reviewError.value = '图斑信息已变化，请关闭弹窗后重新选择。'
    return
  }
  spotDeletionBusy.value = true
  const submittingDeptId = user.activeDeptId
  try {
    // 管理后台删除接口会写删除人/删除时间并级联逻辑删除边界几何，图斑可在回收站恢复。
    await deleteAdminResource('abnormal', String(pending.id), pending.deptId)
    if (submittingDeptId !== user.activeDeptId) return
    pendingSpotDeletion.value = undefined
    await loadSpots(pending.spotNo)
    if (submittingDeptId !== user.activeDeptId) return
    reviewMessage.value = `图斑“${pending.title}”已移入回收站。`
  } catch (error) {
    if (submittingDeptId !== user.activeDeptId) return
    pendingSpotDeletion.value = undefined
    if (error instanceof ApiBusinessError && ['10201', '10227'].includes(error.code)) {
      await loadSpots(pending.spotNo)
      if (submittingDeptId !== user.activeDeptId) return
      reviewError.value = '图斑状态已变化或已不存在，列表已刷新。'
    } else {
      reviewError.value = error instanceof ApiBusinessError && ['10107', '403'].includes(error.code)
        ? '当前账号无权删除该图斑，请联系管理员。'
        : error instanceof Error ? error.message : '图斑删除失败，请稍后再试。'
    }
  } finally {
    spotDeletionBusy.value = false
  }
}

watch([() => props.tasks.map((task) => task.id).join(','), () => user.activeDeptId, () => props.scopedSceneCode], () => {
  cancelSpotCreation()
  records.value = []
  activeId.value = ''
  pendingReview.value = undefined
  pendingSpotAction.value = undefined
  pendingSpotDeletion.value = undefined
  reviewError.value = ''
  reviewMessage.value = ''
  clearManualImagery()
  mapServiceOrderBySpot.value = {}
  void loadSpots()
}, { immediate: true })
watch(() => active.value?.bizTaskId, (taskId) => {
  cancelSpotCreation()
  loadHiddenImagery(taskId || `recognition-${user.activeDeptId}`)
  pendingDeleteImage.value = undefined
})
watch(filtered, (items) => {
  if (!items.some((item) => item.id === activeId.value)) {
    activeId.value = items[0]?.id || ''
    activeImageIndex.value = 0
  }
})
watch(() => active.value?.id, () => {
  cancelSpotCreation()
  synchronizedMapView.value = undefined
  periodsManuallySelected.value = false
  periods.value = displayableImagery.value.length >= 2 ? 2 : 1
  if (active.value?.id) void loadSpotDetail(active.value.id)
}, { flush: 'post', immediate: true })
watch(periods, () => {
  // 切换期数时各窗口会重新创建，初始联动视图重新以第 1 期图斑范围为准。
  synchronizedMapView.value = undefined
}, { flush: 'sync' })
watch(() => displayableImagery.value.length, (imageCount) => {
  const availablePeriods = Math.max(1, imageCount)
  periods.value = periodsManuallySelected.value
    ? Math.min(periods.value, availablePeriods)
    : Math.min(2, availablePeriods)
  activeImageIndex.value = Math.min(activeImageIndex.value, Math.max(0, imageCount - 1))
})
onMounted(() => {
  window.addEventListener('keydown', handleMapFullscreenKeydown)
  void loadImageryMapServices().catch((error) => {
    servicePickerError.value = error instanceof Error ? error.message : '参考影像地图服务加载失败。'
  })
  void loadSceneOptions()
})
watch(() => user.activeDeptId, () => {
  imageryServiceRequestVersion += 1
  imageryMapServices.value = []
  scenes.value = []
  selectedMapServiceIds.value = []
  servicePickerVisible.value = false
  clearManualImagery()
  void loadImageryMapServices().catch((error) => {
    servicePickerError.value = error instanceof Error ? error.message : '参考影像地图服务加载失败。'
  })
  void loadSceneOptions()
})
onBeforeUnmount(() => {
  detailRequestVersion += 1
  window.removeEventListener('keydown', handleMapFullscreenKeydown)
})
</script>

<template>
  <div :class="scopedSceneCode ? 'land-topic land-recognition' : ['governance-page spot-page', { 'spot-list-collapsed': listCollapsed, 'spot-detail-collapsed': detailCollapsed && !creatingSpot }]">
    <OperationToast v-model="reviewMessage" type="success" />
    <OperationToast v-model="reviewError" type="error" />
    <div v-if="scopedSceneCode" class="land-recognition-layout scoped-recognition" :class="{ 'is-list-collapsed': listCollapsed, 'is-detail-collapsed': detailCollapsed && !creatingSpot }">
      <aside class="land-panel land-recognition-list">
        <header><h2>识别图斑</h2><div class="land-recognition-header-tools"><span>{{ filtered.length }} 个</span><PanelCollapseToggle side="left" label="识别图斑" :collapsed="listCollapsed" @toggle="listCollapsed = !listCollapsed" /></div></header>
        <form class="land-recognition-search" @submit.prevent="scopedPage = 1"><input v-model="keyword" :disabled="!!boundaryDraft" placeholder="图斑名称、编号" aria-label="搜索识别图斑" /><button>搜索</button></form>
        <ElSelect v-model="handleStatus" :disabled="!!boundaryDraft" :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" aria-label="图斑状态"><ElOption value="" label="全部状态" /><ElOption v-for="item in scopedStatusOptions" :key="item.value" :value="item.value" :label="item.label" /></ElSelect>
        <p v-if="taskError || taskSpotWarning" class="scene-task-warning" role="alert">{{ taskError ? `关联任务读取失败：${taskError}` : taskSpotWarning }}</p>
        <div ref="scopedPanel" class="land-recognition-records" :aria-busy="loading"><p v-if="loading">正在读取图斑…</p><p v-else-if="loadError" class="land-error">{{ loadError }}</p><p v-else-if="!filtered.length">当前场景暂无符合条件的识别图斑。</p><button v-for="item in scopedPageRecords" :key="item.id" :class="{ selected: !creatingSpot&&active?.id === item.id }" :disabled="creatingSpot" @click="scopedSelectSpot(item.id)"><b>{{ item.title }}</b><small>{{ item.spotNo || item.id }}</small><span>{{ scopedSpotLabel(item) }} · {{ item.abnormalTypeDesc }}</span></button></div>
        <footer class="land-pagination"><span class="page-record-count">共 <b>{{ filtered.length }}</b> 条记录　每页显示 <b>{{ scopedSize }}</b> 条</span><button :disabled="scopedPage <= 1" @click="scopedPage--">上一页</button><span>{{ scopedPage }} / {{ scopedPageCount }}</span><button :disabled="scopedPage >= scopedPageCount" @click="scopedPage++">下一页</button></footer>
      </aside>
      <main class="land-recognition-main">
        <nav class="land-recognition-tools" aria-label="专题分析操作"><button v-if="scopedSceneCode === 'FOREST_LAW_ENFORCE'" class="primary" :disabled="!!boundaryDraft || creatingSpot || !scenes.some(scene => scene.code === scopedSceneCode)" @click="forestImageryDialog = true"><Plus />新增违法核查任务</button><button v-else-if="singleMonitorImagery" class="primary" :disabled="!!boundaryDraft || creatingSpot" @click="startSpotDrawing"><Plus />新增全流程监管任务</button><button v-else @click="router.push({ name: 'recognition', params: { tab: 'topics' }, query: { topic: scopedSceneCode } })">返回专题地图</button><button :disabled="!!boundaryDraft || creatingSpot" @click="uploadVisible = true"><Upload v-if="singleMonitorImagery || scopedSceneCode === 'FOREST_LAW_ENFORCE'" />上传图斑</button><button v-if="!singleMonitorImagery && scopedSceneCode !== 'FOREST_LAW_ENFORCE'" :disabled="!!boundaryDraft || creatingSpot" @click="startSpotDrawing">新增图斑</button><button :disabled="!!boundaryDraft || creatingSpot || loading" @click="loadSpots()"><Refresh v-if="singleMonitorImagery || scopedSceneCode === 'FOREST_LAW_ENFORCE'" />刷新</button></nav>
        <div ref="imageryRoot" class="land-recognition-maps" :class="{ 'single-monitor-map': singleMonitorImagery, 'imagery-fullscreen': imageryGroup.fullscreen.value }">
          <RecognitionMapWindow v-for="(period, index) in scopedPeriods" :key="index"
            :label="singleMonitorImagery ? '监管影像' : index === 0 ? '前期影像' : '后期影像'"
            :group="imageryGroup" :hide-fullscreen="index !== scopedPeriods.length - 1"
            :services="formMapServices"
            :model-value="singleMonitorImagery || index !== 0 ? scopedAfterId : scopedBeforeId"
            :disabled="!!boundaryDraft || (singleMonitorImagery ? creationSubmissionLocked : creatingSpot)"
            @update:model-value="selectScopedImage(index, $event)">
            <SpotDistributionMap :key="`${index}-${period.mapService?.id || 'empty'}-${creatingSpot?'create':active?.id || 'none'}-${boundaryRevision}`" :spot="creatingSpot?undefined:active" :period="period" show-scale :hide-period-badge="singleMonitorImagery" :show-location="index === 0&&!creatingSpot&&!singleMonitorImagery" :synchronized-view="synchronizedMapView" :drawing-mode="drawingMode(period)" :draft-coordinates="draftCoordinates" :edit-geometry="boundaryDraft" :edit-disabled="boundaryBusy || boundaryUncertain" @update:edit-geometry="boundaryDraft = $event" @view-change="synchronizeMapView" @draw-point="addSpotDrawingPoint" @finish-drawing="finishSpotDrawing" />
          </RecognitionMapWindow>
        </div>
      </main>
      <aside class="land-panel land-recognition-details">
        <ManualSpotCreatePanel v-if="creatingSpot" :reclamation-monitor="singleMonitorImagery" :single-map-service="singleMonitorImagery" :topic-mode="scopedSceneCode === 'FOREST_LAW_ENFORCE'" :scene-code="scopedSceneCode" fixed-scene :scenes="scenes" :dept-id="user.activeDeptId" :map-services="formMapServices" :initial-map-service-ids="creationMapServiceIds" :drawing-available="Boolean(scopedAfterId)" :drawing="spotDrawing" :drawing-period="drawingPeriod" :coordinates="draftCoordinates" @start-drawing="startSpotDrawing" @cancel-drawing="cancelSpotCreation" @finish-drawing="finishSpotDrawing" @undo-point="undoSpotDrawingPoint" @clear-drawing="clearSpotDrawing" @map-service-selection-change="synchronizeMapServiceSelection" @submission-lock-change="creationSubmissionLocked = $event" @created="handleSpotCreated" />
        <template v-else><header><div class="land-recognition-detail-heading"><PanelCollapseToggle side="right" label="图斑详情" :collapsed="detailCollapsed" @toggle="detailCollapsed = !detailCollapsed" /><h2>图斑详情</h2></div><span v-if="detailLoading">正在读取…</span><button v-else-if="active && (active.bizTaskId || active.taskId)" type="button" :disabled="!!boundaryDraft || boundaryBusy" @click="openScopedTaskDetail">任务详情</button><button v-if="canEditSpotInfo && !detailLoading" type="button" class="detail-edit-button" :disabled="!!boundaryDraft || creatingSpot || infoEditBusy" @click="openSpotInfoEditor">编辑信息</button></header><p v-if="detailError" class="land-error" role="alert">{{ detailError }}</p><p v-if="boundaryError" class="land-error" role="alert">{{ boundaryError }}</p><template v-if="active"><h3>{{ active.title }}</h3><p>{{ active.spotNo || active.id }}</p><dl><div><dt>图斑状态</dt><dd>{{ scopedSpotLabel(active) }}</dd></div><div><dt>违法类型</dt><dd>{{ active.abnormalTypeDesc }}</dd></div><div><dt>图斑面积</dt><dd>{{ active.area == null ? '—' : (active.area / (2000 / 3)).toFixed(2) + ' 亩' }}</dd></div><div><dt>发现时间</dt><dd>{{ formatTime(active.foundTime) }}</dd></div></dl><p>{{ active.description || '暂无描述' }}</p><div class="land-recognition-buttons"><template v-if="boundaryDraft"><button type="button" :disabled="boundaryBusy" @click="cancelBoundaryEditor">取消</button><button type="button" :disabled="boundaryBusy || boundaryUncertain" @click="saveBoundary">{{ boundaryBusy ? '保存中…' : '保存修改' }}</button></template><button v-else-if="!active.bizTaskId && !active.taskId" type="button" :disabled="detailLoading || !canEditBoundary || !scopedPeriods.some(period => period.kind === 'map-service' || period.bounds)" @click="openBoundaryEditor">编辑边界</button><button v-if="scopedSceneCode === 'FOREST_LAW_ENFORCE' && active.fromRecognitionApi && active.handleStatus === 0 && !active.taskId && !active.bizTaskId" type="button" class="primary" :disabled="!!boundaryDraft || boundaryBusy || detailLoading" @click="openForestTaskDialog">创建任务</button><button v-if="canOpenScopedWorkbench" class="primary" @click="openScopedWorkbench">进入工作台 →</button><button v-else-if="isMonitorScene(active.sceneCode) && canCreateMonitor && active.handleStatus === 0 && !active.taskId && !active.bizTaskId && active.fromRecognitionApi" class="primary" :disabled="!!boundaryDraft || reviewBusy" @click="openReview">创建监测任务</button><button v-else-if="!active.bizTaskId && !active.taskId && active.handleStatus === -1 && active.fromRecognitionApi" class="primary" :disabled="!!boundaryDraft || reviewBusy" @click="openReview">人工审核通过</button><button v-if="canOperateSpot(active)" :disabled="!!boundaryDraft || spotActionBusy" @click="openSpotAction">忽略图斑</button></div><TaskLocationPreview v-if="active.boundaryGeoJson" :geo-json="active.boundaryGeoJson" title="图斑位置" :destination-name="active.title" header-navigation hide-zoom-controls />
          <section v-if="singleMonitorImagery" class="reclamation-photo-panel" aria-label="监测节点照片">
            <header><h3>监测节点照片</h3><button v-if="activeReclamationError && activeReclamationTaskId" type="button" :disabled="activeReclamationLoading" @click="loadReclamationMonitorTask(activeReclamationTaskId)">重试</button></header>
            <p v-if="!activeReclamationTaskId" class="reclamation-photo-state">当前图斑尚未关联监测任务。</p>
            <p v-else-if="activeReclamationLoading" class="reclamation-photo-state">正在读取监测节点与照片…</p>
            <p v-else-if="activeReclamationError" class="reclamation-photo-state reclamation-photo-state--error" role="alert">监测节点读取失败：{{ activeReclamationError }}</p>
            <p v-else-if="!activeReclamationNodes.length" class="reclamation-photo-state">暂无监测节点记录。</p>
            <article v-for="(node, index) in activeReclamationNodes" :key="node.id" class="reclamation-photo-node">
              <div class="reclamation-photo-node__heading"><div><b>第 {{ index + 1 }} 期 · {{ node.nodeName }}</b><small>{{ formatTime(node.nodeTime) }}</small></div><span>{{ node.fetchCount ?? node.photos?.length ?? 0 }} 张</span></div>
              <MonitorPhotos v-if="node.photos?.length" show-page-jump :photos="node.photos" :token="user.token" />
              <p v-else class="reclamation-photo-state">{{ node.fetchRemark || '该监测节点暂无照片。' }}</p>
            </article>
          </section>
        </template><p v-else>请选择图斑查看详情。</p></template>
      </aside>
    </div>
    <template v-else>
    <aside class="left-column">
      <section class="panel spot-list">
        <div class="panel-title"><span>问题图斑列表</span><div class="spot-list-actions"><button v-if="scopedSceneCode" type="button" @click="uploadVisible = true">上传图斑</button><button class="create-spot-button detail-edit-button" type="button" title="绘制并新增异常图斑" :disabled="!!boundaryDraft || creatingSpot || !displayableImagery.some((image) => Boolean(image.mapService))" @click="startSpotDrawing">新增图斑</button></div><PanelCollapseToggle side="left" label="问题图斑列表" :collapsed="listCollapsed" @toggle="listCollapsed = !listCollapsed" /></div>
        <div class="filters" :class="{ 'filters--scoped': scopedSceneCode }">
          <input class="ui-filter-search" v-model="keyword" :disabled="!!boundaryDraft" placeholder="搜索图斑编号、名称或类型" />
          <ElSelect v-if="!scopedSceneCode" class="system-select" :empty-values="[null, undefined]" popper-class="system-select-options" v-model="sceneFilter" :disabled="!!boundaryDraft" aria-label="场景类型"><ElOption value="" label="全部场景类型" /><ElOption v-for="[value, label] in sceneOptions" :key="value" :value="value" :label="label" /></ElSelect>
          <ElSelect class="system-select" :empty-values="[null, undefined]" popper-class="system-select-options" v-model="handleStatus" :disabled="!!boundaryDraft" aria-label="处置状态"><ElOption value="" label="全部处置状态" /><ElOption v-for="item in statusOptions" :key="item.value" :value="item.value" :label="item.label" /></ElSelect>
        </div>
        <p v-if="taskError || taskSpotWarning" class="scene-task-warning" role="alert">{{ taskError ? `关联任务读取失败：${taskError}` : taskSpotWarning }}</p>
        <div ref="listPanel" class="spot-scroll">
          <button
            v-for="(item, index) in listRows"
            :key="item.id"
            class="spot-item"
            :class="{ active: item.id === active?.id }"
            :title="'图斑名称：' + (item.title || '-') + '\n图斑编号：' + (item.spotNo || '#' + item.id)"
            @click="selectSpot(item.id)"
          >
            <i>{{ listOffset + index + 1 }}</i>
            <span><b>{{ item.title }}</b><small>图斑 {{ item.spotNo || `#${item.id}` }} · {{ item.abnormalTypeDesc }}</small><small v-if="item.sourceTaskName" class="source-task">来源任务：{{ item.sourceTaskName }}</small></span>
            <em :class="`status-${item.handleStatus}`">{{ statusLabel(item.handleStatus) }}</em>
          </button>
          <div v-if="loading" class="list-empty">正在加载场景异常图斑…</div>
          <div v-else-if="loadError" class="list-empty list-empty--error">{{ loadError }}</div>
          <div v-else-if="!filtered.length" class="list-empty">当前筛选条件下暂无异常图斑</div>
        </div>
        <PanelListPager v-model="listPage" :total="filtered.length" :size="listSize" aria-label="场景异常图斑分页" />
      </section>
    </aside>

    <section class="center-column">
      <div class="panel map-panel" :class="{ 'map-panel--fullscreen': mapFullscreen }">
        <div class="panel-title"><span>问题图斑分布</span><div class="map-header-actions"><small v-if="active">当前：{{ active.title }}</small><button type="button" :aria-label="mapFullscreen ? '退出问题图斑分布全屏' : '全屏展示问题图斑分布'" @click="toggleMapFullscreen">{{ mapFullscreen ? '退出全屏' : '全屏展示' }}</button></div></div>
        <div v-if="active" class="map-compare" :class="`compare-${periods}`">
          <SpotDistributionMap
            v-for="(period, index) in comparisonPeriods"
            :key="`${active.id}-${periods}-${period.number}-${period.imageUrl || period.mapService?.id || period.kind}-${boundaryRevision}`"
            :spot="active"
            :period="period"
            :show-location="index === 0"
            :synchronized-view="synchronizedMapView"
            :drawing-mode="drawingMode(period)"
            :draft-coordinates="draftCoordinates"
            :edit-geometry="boundaryDraft"
            :edit-disabled="boundaryBusy || boundaryUncertain"
            @select="selectSpot"
            @view-change="synchronizeMapView"
            @draw-point="addSpotDrawingPoint"
            @finish-drawing="finishSpotDrawing"
            @update:edit-geometry="boundaryDraft = $event"
          />
        </div>
        <div v-else class="map-empty">{{ loading ? '正在加载图斑地图…' : '请选择当前任务中的异常图斑' }}</div>
      </div>

      <div class="panel analysis">
        <div class="panel-title"><span>多期影像 / 变化分析 <small class="analysis-title-hint">（点选下方影像可切换当前显示的起始期次）</small></span><section class="analysis-actions create-spot-bar"><div class="spot-primary-actions"><button class="review-button" type="button" title="审核通过当前异常图斑" :disabled="!!boundaryDraft || creatingSpot || !active || active.handleStatus !== -1 || reviewBusy" @click="openReview">审核通过</button><button v-if="canDeleteSpot" class="detail-action detail-action--delete" type="button" title="删除当前异常图斑并移入回收站" :disabled="!!boundaryDraft || creatingSpot || loading || !canOperateSpot(active) || spotDeletionBusy" @click="openSpotDeletion">删除</button></div><div class="spot-boundary-actions"><template v-if="boundaryDraft"><button type="button" :disabled="boundaryBusy" @click="cancelBoundaryEditor">取消</button><button type="button" :disabled="boundaryBusy || boundaryUncertain" @click="saveBoundary">{{ boundaryBusy ? '保存中…' : '保存修改' }}</button></template><button v-else type="button" :disabled="creatingSpot || detailLoading || !canEditBoundary || !comparisonPeriods.some(period => period.kind === 'map-service' || period.bounds)" title="仅可修改本部门未处置完成且具有完整边界的图斑，需有地理影像" @click="openBoundaryEditor">编辑边界</button></div></section></div>
        <div class="periods">
          <button v-for="n in [1, 2, 3, 4]" :key="n" :class="{ active: periods === n }" :disabled="n > displayableImagery.length" :title="n > displayableImagery.length ? `当前图斑仅有 ${displayableImagery.length} 期影像` : `显示 ${n} 期影像`" @click="selectPeriods(n)">{{ n }} 期影像</button>
          <span>当前对比：{{ active?.title || '未选择图斑' }}</span>
        </div>
        <div class="imagery">
          <button v-for="(image, index) in displayableImagery" :key="image.id" class="image-card" :class="{ active: activeImageIndex === index, displayed: isImageDisplayed(index) }" :title="`第 ${index + 1} 期 · ${image.label}`" @click="selectImage(index)">
            <SpotDistributionMap v-if="image.mapService && active" class="image-card__map-thumbnail" :spot="active" :period="imageryThumbnailPeriod(image, index)" thumbnail />
            <img v-else-if="image.url" :src="image.url" :alt="image.label" />
            <div class="image-card__caption"><b>第 {{ index + 1 }} 期影像</b><small>{{ image.label }}{{ image.date ? ` · ${formatTime(image.date)}` : '' }}</small></div>
            <span class="image-card__delete" role="button" tabindex="0" aria-label="从当前图斑移除影像" title="从当前图斑移除" @click.stop="requestImageDelete(image)" @keydown.enter.stop="requestImageDelete(image)">×</span>
          </button>
          <div v-if="!displayableImagery.length" class="imagery-empty">当前任务暂未关联可用的参考影像，可从地图服务中添加</div>
          <button class="image-card image-card--add" type="button" :disabled="!active" @click="openImageServicePicker"><i>＋</i><b>添加影像</b><small>从后端影像地图服务中选择</small></button>
        </div>
      </div>
    </section>

    <aside class="right-column">
      <ManualSpotCreatePanel
        v-if="creatingSpot"
        :key="user.activeDeptId || 'no-dept'"
        :scene-code="scopedSceneCode || active?.sceneCode"
        :fixed-scene="Boolean(scopedSceneCode)"
        :scenes="scenes"
        :dept-id="active?.deptId || user.activeDeptId"
        :map-services="formMapServices"
        :initial-map-service-ids="activeMapServiceIds"
        :drawing-available="displayableImagery.some((image) => Boolean(image.mapService))"
        :drawing="spotDrawing"
        :drawing-period="drawingPeriod"
        :coordinates="draftCoordinates"
        @start-drawing="startSpotDrawing"
        @cancel-drawing="cancelSpotCreation"
        @finish-drawing="finishSpotDrawing"
        @undo-point="undoSpotDrawingPoint"
        @clear-drawing="clearSpotDrawing"
        @map-service-selection-change="synchronizeMapServiceSelection"
        @created="handleSpotCreated"
      />
      <section v-else class="panel detail">
        <div class="panel-title detail-title"><PanelCollapseToggle side="right" label="异常图斑详细信息" :collapsed="detailCollapsed" @toggle="detailCollapsed = !detailCollapsed" /><span>异常图斑详细信息<small v-if="detailLoading">正在读取…</small></span><div class="detail-title-actions"><button v-if="canEditSpotInfo" type="button" class="detail-edit-button" :disabled="!!boundaryDraft || creatingSpot || infoEditBusy" @click="openSpotInfoEditor">修改名称</button></div></div>
        <div class="detail-body">
        <p v-if="boundaryError" class="review-feedback review-feedback--error" role="alert">{{ boundaryError }}</p>
        <p v-if="detailError" class="review-feedback review-feedback--error" role="alert">{{ detailError }}</p>
        <template v-if="active">
          <dl>
            <dt>图斑编号</dt><dd>{{ active.spotNo || `#${active.id}` }}</dd>
            <dt>图斑名称</dt><dd>{{ active.title }}</dd>
            <dt>所属场景</dt><dd>{{ activeSceneName || '未返回' }}</dd>
            <template v-if="active.spotSource"><dt>图斑来源</dt><dd>{{ spotSourceLabel(active.spotSource) }}</dd></template>
            <dt>关联任务</dt><dd>{{ active.sourceTaskName || selectedGovernanceTask?.name || active.bizTaskId || '-' }}</dd>
            <dt>异常类型</dt><dd>{{ active.abnormalTypeDesc }}</dd>
            <dt>面积</dt><dd>{{ active.area == null ? '-' : `${active.area} ㎡` }}</dd>
            <template v-if="active.longitude !== undefined && active.latitude !== undefined">
              <dt>中心坐标</dt><dd>{{ active.longitude.toFixed(6) }}，{{ active.latitude.toFixed(6) }}</dd>
              <dt>图斑地址</dt><dd :class="{ 'address-loading': spotAddressLoading, 'address-error': spotAddressError }">{{ spotAddress }}</dd>
            </template>
            <dt>处置状态</dt><dd>{{ statusLabel(active.handleStatus) }}</dd>
            <dt>发现时间</dt><dd>{{ formatTime(active.foundTime) }}</dd>
            <template v-if="active.createTime"><dt>创建时间</dt><dd>{{ formatTime(active.createTime) }}</dd></template>
            <template v-if="active.updateTime"><dt>更新时间</dt><dd>{{ formatTime(active.updateTime) }}</dd></template>
            <dt>关联影像</dt><dd>{{ displayableImagery.length ? `${displayableImagery.length} 项` : '未关联' }}</dd>
          </dl>
          <p>{{ active.description || '暂无异常图斑描述。' }}</p>
        </template>
        <div v-else class="detail-empty">暂无图斑信息</div>
        </div>
      </section>
    </aside>
    </template>
    <TopicImageryDialog v-if="forestImageryDialog" :services="formMapServices"
      :before="scopedBeforeId" :after="scopedAfterId"
      @cancel="forestImageryDialog = false" @confirm="confirmForestImagery" />
    <Teleport to="body"><div v-if="forestTaskDialog" class="review-mask"><section class="forest-create-dialog" role="dialog" aria-modal="true" aria-label="创建林业核查任务"><h3>创建核查任务</h3><p>{{ records.find(item => item.id === forestTaskSpotId)?.handleStatus === -1 ? '确认后将审核图斑并创建核查任务。' : '确认后将为当前图斑创建核查任务并启动工作流。' }}</p><label>任务名称<input v-model.trim="forestTaskName" maxlength="200" :disabled="forestTaskBusy || forestTaskUncertain" /></label><label>优先级<select v-model.number="forestPriority" :disabled="forestTaskBusy || forestTaskUncertain"><option :value="0">低</option><option :value="1">中</option><option :value="2">高</option></select></label><p v-if="forestTaskError" role="alert">{{ forestTaskError }}</p><footer><button :disabled="forestTaskBusy" @click="forestTaskDialog = false">取消</button><button :disabled="forestTaskBusy || forestTaskUncertain || !forestTaskName.trim()" @click="createForestTask">{{ forestTaskBusy ? '正在创建…' : '确认创建任务' }}</button></footer></section></div></Teleport>
    <Teleport to="body"><SpotUploadDialog v-if="uploadVisible" :fixed-scene-code="scopedSceneCode" @close="uploadVisible = false; loadSpots()" @uploaded="uploadVisible = false; loadSpots()" /></Teleport>
    <div v-if="pendingReview" class="review-mask" @click.self="!reviewBusy && (pendingReview = undefined)">
      <section class="review-dialog approval-dialog" role="alertdialog" aria-modal="true" aria-labelledby="spot-review-title">
        <header>
          <h3 id="spot-review-title"><span aria-hidden="true">✓</span>{{ reviewApproved ? (isReclamationScene(pendingReview.sceneCode) ? '创建复垦监测任务' : '创建供后监测任务') : '确认审核通过' }}</h3>
          <button type="button" aria-label="关闭" :disabled="reviewBusy" @click="pendingReview = undefined">×</button>
        </header>
        <div class="approval-spot">
          <strong>{{ pendingReview.title }}</strong>
          <small>{{ pendingReview.spotNo || pendingReview.id }}</small>
        </div>
        <template v-if="isMonitorScene(pendingReview.sceneCode)">
          <p>{{ reviewApproved ? '图斑已审核通过，可直接创建监测任务。' : '审核通过后将自动创建监测任务。' }}<br />相邻节点须间隔超过 7 天。</p>
          <div class="review-nodes">
            <div v-for="(node, index) in reviewNodes" :key="node.name" class="review-node">
              <span>{{ index + 1 }}</span><b>{{ node.name }}</b>
              <SpotDateTimePicker v-model="node.time" confirm-label="确认" :disabled="reviewBusy" :aria-label="node.name + '监测时间'" required />
            </div>
          </div>
        </template>
        <p v-else>审核通过后将转为待核查，可继续创建核查任务。</p>
        <footer><button type="button" :disabled="reviewBusy" @click="pendingReview = undefined">取消</button><button type="button" class="primary" :disabled="reviewBusy" @click="confirmReview">{{ reviewBusy ? '正在处理…' : reviewApproved ? '创建监测任务' : isMonitorScene(pendingReview.sceneCode) ? '审核并创建监测任务' : '确认通过' }}</button></footer>
      </section>
    </div>
    <div v-if="pendingSpotAction" class="review-mask" @click.self="closeSpotAction">
      <section class="review-dialog spot-action-dialog spot-action-dialog--ignore" role="alertdialog" aria-modal="true" aria-labelledby="spot-action-title">
        <h3 id="spot-action-title">忽略图斑</h3>
        <p>忽略后图斑仍可查询，但不再参与派单，也不能用于创建核查任务。</p>
        <dl><div><dt>图斑</dt><dd>{{ pendingSpotAction.title }}</dd></div><div><dt>编号</dt><dd>{{ pendingSpotAction.spotNo }}</dd></div><div><dt>当前状态</dt><dd>{{ statusLabel(pendingSpotAction.handleStatus) }}</dd></div></dl>
        <OperationToast v-model="spotActionError" type="error" />
        <footer><button type="button" :disabled="spotActionBusy" @click="closeSpotAction">返回</button><button type="button" class="primary" :disabled="spotActionBusy" @click="confirmSpotAction">{{ spotActionBusy ? '正在处理…' : '确认忽略' }}</button></footer>
      </section>
    </div>
    <StatusConfirmDialog :open="!!pendingSpotDeletion" action="delete" subject="图斑"
      :target="pendingSpotDeletion ? `${pendingSpotDeletion.title}（${pendingSpotDeletion.spotNo}）` : ''"
      description="确认后该图斑将移入回收站，可在后台「图斑管理」中恢复；若图斑已派生未删除的核查任务，需先删除任务后再删除图斑。"
      :busy="spotDeletionBusy" @cancel="closeSpotDeletion" @confirm="confirmSpotDeletion" />
    <SpotInfoEditDialog :open="infoEditOpen" :title="active?.title || ''" :description="active?.description || ''"
      :busy="infoEditBusy" :error="infoEditError" @cancel="infoEditOpen = false" @save="saveSpotInfo" />
    <div v-if="pendingDeleteImage" class="image-delete-mask" @click.self="pendingDeleteImage = undefined">
      <section class="image-delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="image-delete-title">
        <h3 id="image-delete-title">确认从当前图斑移除</h3>
        <p>确定移除“{{ pendingDeleteImage.label }}”吗？该操作仅影响当前图斑，不会删除原始影像或影响其他图斑。</p>
        <footer><button @click="pendingDeleteImage = undefined">取消</button><button class="danger" @click="confirmImageDelete">确认移除</button></footer>
      </section>
    </div>
    <div v-if="servicePickerVisible" class="service-picker-mask" @click.self="servicePickerVisible = false">
      <section class="service-picker-dialog" role="dialog" aria-modal="true" aria-labelledby="service-picker-title">
        <header>
          <div><h3 id="service-picker-title">添加参考影像</h3><p>从后端非矢量地图服务中选择影像</p></div>
          <button type="button" aria-label="关闭" @click="servicePickerVisible = false">×</button>
        </header>
        <div class="service-picker-body">
          <div v-if="servicePickerLoading" class="service-picker-state">正在读取参考影像地图服务…</div>
          <div v-else-if="servicePickerError" class="service-picker-state service-picker-state--error">{{ servicePickerError }}</div>
          <div v-else-if="!imageryMapServices.length" class="service-picker-state">暂无非矢量影像地图服务</div>
          <fieldset v-else>
            <legend>参考影像地图服务 <WorkbenchRequiredMark /></legend>
            <label v-for="service in imageryMapServices" :key="service.id" :class="{ added: isMapServiceAdded(service) }">
              <input v-model="selectedMapServiceIds" type="checkbox" :value="String(service.id)" :disabled="isMapServiceAdded(service)" />
              <span><b>{{ service.name }}</b><small>{{ isMapServiceAdded(service) ? '已关联到当前图斑' : service.type }}</small></span>
            </label>
          </fieldset>
          <p class="service-picker-tip">只展示通过影像类型检查的地图服务，矢量、图斑和边界服务不会出现在此列表中。</p>
          <p class="service-picker-tip service-picker-tip--warning">当前后端没有“更新图斑参考影像”的保存接口，本次新增只在本页会话内生效，刷新后会恢复为已保存的影像。</p>
        </div>
        <footer><button type="button" class="cancel" @click="servicePickerVisible = false">取消</button><button type="button" class="primary" :disabled="servicePickerLoading || !selectedMapServiceIds.length" @click="addSelectedMapServices">确认添加（{{ selectedMapServiceIds.length }}）</button></footer>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.forest-create-dialog{width:min(560px,calc(100vw - 36px));padding:20px;box-sizing:border-box;border:1px solid #426d82;border-radius:12px;background:#103247;color:#e3f3fa}.forest-create-dialog h3{margin:0 0 12px}.forest-create-dialog p{font-size:12px;color:#b5d2df}.forest-create-dialog label{display:grid;gap:6px;margin-top:14px;font-size:13px}.forest-create-dialog input,.forest-create-dialog select{padding:9px;border:1px solid #426d82;border-radius:5px;background:#0b293b;color:#e3f3fa}.forest-create-dialog footer{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}.forest-create-dialog button{padding:8px 12px;border:1px solid #5da6bf;border-radius:5px;background:#126c8a;color:white;cursor:pointer}.forest-create-dialog button:disabled{opacity:.5;cursor:not-allowed}
.scoped-recognition .single-monitor-map { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
.scoped-recognition .land-recognition-map > :deep(.spot-map) { flex:1; min-height:0; }
.scoped-recognition .land-recognition-list footer { margin-top:auto; }
.scoped-recognition .land-recognition-details:has(>.manual-spot-panel){padding:0;display:flex;overflow:hidden}.scoped-recognition .land-recognition-details > :deep(.manual-spot-panel){flex:1;height:100%;border:0;background:var(--ui-panel-background)}
.governance-page { height: 100%; min-height: 0; display: grid; grid-template-columns: var(--spot-list-width, 300px) minmax(0, 1fr) var(--spot-detail-width, 330px); grid-template-rows:minmax(360px,1fr) 250px; gap: 10px; padding: 10px; background: #e8eef3; color: #29475a; }
.panel { min-height: 0; overflow: hidden; background: #fff; border: 1px solid #cbdbe5; border-radius: 7px; box-shadow: 0 2px 9px #1c3b5214; }
.panel-title { height: 42px; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 13px; border-bottom: 1px solid #e1ebf1; color: #173c54; font-size: 17px; font-weight: 700; }.panel-title small { color: #6c8595; font-size: 12px; font-weight: 500; }
.analysis-title-hint { margin-left:4px; color:#6c8595; font-size:12px; font-weight:500; white-space:nowrap; }
.left-column { min-height: 0; grid-column:1; grid-row:1 / 3; display: grid; grid-template-rows: 338px minmax(0, 1fr); gap: 10px; }
.task-selector { display: flex; flex-direction: column; }.task-filters { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 7px; padding: 9px; border-bottom: 1px solid #e8eff3; }.task-filters select { min-width: 0; height: 33px; padding: 0 7px; color: #38586a; background: #fbfdfe; border: 1px solid #c9dce7; border-radius: 4px; font-size: 12px; outline: none; }.task-filters select:hover,.task-filters select:focus { color:#fff; background:#075273; border-color:#1599c1; }.task-filters select option { color:#38586a; background:#fff; }.task-scroll { min-height:0; flex:1; overflow-y:auto; }.recognition-task-item { width:100%; display:block; padding:8px 10px; color:#29475a; border:0; border-bottom:1px solid #e8eef2; background:#fff; text-align:left; cursor:pointer; }.recognition-task-item:hover { background:#f2f9fc; }.recognition-task-item.active { padding-left:6px; border-left:4px solid #129bc3; background:#e5f5fb; }.recognition-task-item span,.recognition-task-item b,.recognition-task-item small { display:block; min-width:0; }.recognition-task-item b,.recognition-task-item small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }.recognition-task-item b { color:#1d435b; font-size:14px; }.recognition-task-item small { margin-top:3px; color:#708897; font-size:12px; }.task-empty { display:grid; min-height:70px; place-items:center; padding:12px; color:#6f8796; font-size:12px; text-align:center; }
.spot-list { display: flex; flex-direction: column; }.filters { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px; }.filters input { grid-column: 1 / -1; }.filters input,.filters select { min-width: 0; height: 34px; padding: 0 9px; color: #38586a; background: #fbfdfe; border: 1px solid #c9dce7; border-radius: 4px; font-size: 12px; outline: none; }.filters input:focus,.filters select:focus { border-color: #1a9ac0; box-shadow: 0 0 0 2px #1a9ac01c; }
.spot-list-actions{display:flex;align-items:center;gap:8px}.spot-list-actions button{padding:5px 9px;color:var(--ui-link);background:var(--ui-selected);border:1px solid var(--ui-border);border-radius:var(--ui-control-radius);font:inherit;font-size:12px;cursor:pointer}
.spot-list > .panel-title > .spot-list-actions .create-spot-button {
  height:36px;
  min-height:36px;
  padding:0 15px;
  border:1px solid #b9d2dc;
  border-radius:6px;
  background:#fff;
  color:#3b6779;
  font:inherit;
  font-size:14px;
  font-weight:700;
}
.spot-list > .panel-title > .spot-list-actions .create-spot-button:hover:not(:disabled) { color:var(--ui-accent); background:var(--ui-hover); border-color:var(--ui-accent); }
.spot-list > .panel-title > .spot-list-actions .create-spot-button:disabled { opacity:.5; cursor:not-allowed; }
.filters select:hover,.filters select:focus { color:#fff; background:#075273; border-color:#1599c1; }.filters select option { color:#38586a; background:#fff; }
.filters--scoped { grid-template-columns:minmax(0,1fr); }
.scene-task-warning { margin:0 10px 8px; color:#d59168; font-size:12px; line-height:1.5; }
.filters input:focus::placeholder { color: transparent; }
.spot-scroll { flex: 1; min-height: 0; overflow: auto; }.spot-item { width: 100%; display: grid; grid-template-columns: 31px minmax(0,1fr) auto; gap: 9px; align-items: center; padding: 11px 10px; border: 0; border-bottom: 1px solid #e8eef2; background: #fff; color: #29475a; text-align: left; cursor: pointer; transition: background .15s; }.spot-item:hover { background: #f2f9fc; }.spot-item.active { background: #e5f5fb; }.spot-item>i { display: grid; width: 28px; height: 28px; place-items: center; color: #ffffff; background: #3e91b1; border-radius: 50%; font-style: normal; font-size: 13px; font-weight: 700; }.spot-item>i.level-2 { background: #d79228; }.spot-item>i.level-3 { background: #d55762; }.spot-item b,.spot-item small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }.spot-item b { color:#1d435b; font-size:14px; }.spot-item small { margin-top:4px;color:#6f8796;font-size:12px; }.spot-item em { padding:4px 6px;border-radius:3px;font-style:normal;font-size:12px;white-space:nowrap; }.status-0 { color:#9a680f;background:#fff3d9; }.status-1 { color:#1b79a2;background:#e2f3fa; }.status-2 { color:#21875e;background:#e3f6ed; }.status-3 { color:#667986;background:#ecf0f2; }.list-empty { display:grid; min-height:150px; place-items:center; padding:16px; color:#6f8796; font-size:13px; text-align:center; }.list-empty--error { color:#c7535e; }
.center-column { display:contents; }.map-panel { grid-column:2; grid-row:1; display:flex; flex-direction:column; }.map-header-actions{min-width:0;display:flex;align-items:center;justify-content:flex-end;gap:10px}.map-header-actions small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.map-header-actions button{flex:none;height:30px;padding:0 11px;color:#167895;background:#f3fafc;border:1px solid #8fc8d8;border-radius:4px;font-size:12px;font-weight:700;cursor:pointer}.map-header-actions button:hover,.map-header-actions button:focus-visible{color:#fff;background:#137f9e;border-color:#137f9e;outline:none}.map-panel.map-panel--fullscreen{position:fixed;z-index:4000;inset:0;grid-column:auto;grid-row:auto;border:0;border-radius:0;background:#c9d8df;box-shadow:none}.map-panel.map-panel--fullscreen>.panel-title{height:54px;flex:0 0 54px;padding-inline:18px;color:#fff;background:#07344f;border-color:#1e6684;font-size:20px}.map-panel.map-panel--fullscreen .map-header-actions small{color:#b4d7e5;font-size:13px}.map-panel.map-panel--fullscreen .map-header-actions button{color:#fff;background:#126f91;border-color:#6ed8eb}.map-compare { flex:1; min-height:0; display:grid; gap:4px; padding:4px; background:#c9d8df; }.map-compare.compare-2,.map-compare.compare-3 { grid-template-columns:repeat(var(--period-count),minmax(0,1fr)); }.map-compare.compare-2 { --period-count:2; }.map-compare.compare-3 { --period-count:3; }.map-compare.compare-4 { grid-template-columns:repeat(2,minmax(0,1fr)); grid-template-rows:repeat(2,minmax(0,1fr)); }.map-compare :deep(.spot-map) { min-width:0; min-height:0; border:1px solid #adc6d2; }.map-empty { display:grid; flex:1; place-items:center; color:#6b8493; background:#eef3f5; font-size:14px; }
.analysis { grid-column:2; grid-row:2; display:flex; flex-direction:column; }.periods { display:flex; align-items:center; gap:7px; padding:9px 11px 7px; }.periods button { padding:7px 11px; color:#426478; background:#f5f9fb; border:1px solid #cbdde7; border-radius:4px; font-size:12px; cursor:pointer; }.periods button.active { color:#fff; background:#168db5; border-color:#168db5; box-shadow:0 2px 5px #168db544; }.periods button:disabled { color:#9eacb3; background:#eef2f4; border-color:#dce4e8; box-shadow:none; cursor:not-allowed; opacity:.72; }.periods span { margin-left:auto; overflow:hidden; color:#6f8796; font-size:12px; text-overflow:ellipsis; white-space:nowrap; }.imagery { flex:1; min-height:0; display:flex; gap:8px; padding:0 11px 11px; overflow-x:auto; }.image-card { position:relative; isolation:isolate; flex:0 0 180px; height:112px; overflow:hidden; padding:0; color:#f4fcff; background:linear-gradient(135deg,#276c80,#17445b); border:1px solid transparent; border-radius:5px; text-align:left; cursor:pointer; transition:border-color .18s,box-shadow .18s; }.image-card:hover,.image-card.active { border-color:#13a9d3; box-shadow:0 0 0 2px #13a9d325; }.image-card.displayed { border-color:#ff4054; box-shadow:0 0 4px #ff4054b8,inset 0 0 2px #ff8a9699; }.image-card__map-thumbnail { position:absolute; z-index:0; inset:0; display:block; pointer-events:none; }.image-card>img { position:absolute; z-index:0; inset:0; width:100%; height:100%; object-fit:cover; }.image-card__caption { position:absolute; z-index:2; right:0; bottom:0; left:0; min-width:0; padding:20px 9px 8px; color:#fff; background:linear-gradient(180deg,transparent,#061f2ddd); pointer-events:none; }.image-card__caption b,.image-card__caption small { display:block; overflow:hidden; margin:0; text-overflow:ellipsis; white-space:nowrap; text-shadow:0 1px 2px #002030; }.image-card__caption b { font-size:14px; }.image-card__caption small { margin-top:3px; font-size:12px; }.image-card.unavailable { cursor:not-allowed; }.imagery-empty { display:grid; min-width:260px; place-items:center; padding:0 16px; color:#728796; background:#f3f6f8; border:1px dashed #c4d3db; border-radius:5px; font-size:12px; line-height:1.6; }.imagery-empty--error { color:#b24e58; border-color:#e2aeb4; background:#fff5f6; }
.image-card--add { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; color:#377b95; background:#f4fafc; border:1px dashed #69aec4; text-align:center; }.image-card--add:hover:not(:disabled) { color:#0b86ae; background:#e9f7fb; border-color:#159bc4; }.image-card--add:disabled { cursor:not-allowed; opacity:.55; }.image-card--add i { width:30px; height:30px; display:grid; place-items:center; border:1px solid currentColor; border-radius:50%; font-size:22px; font-style:normal; line-height:1; }.image-card--add b { margin:4px 0 0; color:currentColor; text-shadow:none; }.image-card--add small { color:#6d92a2; text-shadow:none; }
.image-card > .image-card__delete { position:absolute; z-index:3; top:5px; right:5px; width:14px; height:14px; min-height:14px; padding:0; display:grid; place-items:center; color:#fff; background:#d64755; border:1px solid #fff8; border-radius:50%; box-shadow:0 1px 3px #3e1420aa; font-size:12px; font-weight:400; line-height:1; text-shadow:none; }.image-card > .image-card__delete:hover,.image-card > .image-card__delete:focus-visible { background:#b92739; outline:2px solid #ffd2d7; outline-offset:1px; }
.image-delete-mask { position:fixed; z-index:3100; inset:0; display:grid; place-items:center; padding:20px; background:#10243180; }.image-delete-dialog { width:min(390px,calc(100vw - 40px)); overflow:hidden; color:#29475a; background:#fff; border:1px solid #b9d1dc; border-radius:7px; box-shadow:0 12px 32px #102a3d66; }.image-delete-dialog h3 { margin:0; padding:15px 18px; color:#203f53; border-bottom:1px solid #e0eaef; font-size:19px; }.image-delete-dialog p { margin:0; padding:18px; color:#5c7481; font-size:14px; line-height:1.7; }.image-delete-dialog footer { display:flex; justify-content:flex-end; gap:8px; padding:11px 18px; background:#f5f8fa; border-top:1px solid #e1ebef; }.image-delete-dialog button { min-width:76px; padding:7px 12px; color:#466877; background:#fff; border:1px solid #bfd4df; border-radius:4px; cursor:pointer; }.image-delete-dialog button.danger { color:#fff; background:#cf4655; border-color:#cf4655; }.image-delete-dialog button.danger:hover { background:#b92e40; }
.service-picker-mask { position:fixed; z-index:4200; inset:0; display:grid; place-items:center; padding:24px; background:#102431b8; backdrop-filter:blur(3px); }.service-picker-dialog { width:min(720px,calc(100vw - 40px)); max-height:calc(100vh - 48px); display:flex; flex-direction:column; overflow:hidden; color:#29475a; background:#fff; border:1px solid #b9d1dc; border-radius:9px; box-shadow:0 20px 60px #001d2e66; }.service-picker-dialog>header { flex:none; display:flex; align-items:center; justify-content:space-between; padding:17px 20px; border-bottom:1px solid #d7e4ea; }.service-picker-dialog h3,.service-picker-dialog p { margin:0; }.service-picker-dialog h3 { color:#173c54; font-size:22px; }.service-picker-dialog header p { margin-top:4px; color:#7d929d; font-size:12px; }.service-picker-dialog header button { width:34px; height:34px; border:0; color:#627c89; background:transparent; font-size:26px; cursor:pointer; }.service-picker-body { min-height:0; overflow:auto; padding:18px 20px; }.service-picker-body fieldset { margin:0; padding:12px; border:1px solid #cbdde5; border-radius:6px; }.service-picker-body legend { padding:0 5px; color:#536f7d; font-size:13px; font-weight:700; }.service-picker-body legend em { color:#d14b58; font-style:normal; }.service-picker-body label { min-height:50px; display:flex; align-items:center; gap:10px; padding:7px 10px; border-bottom:1px solid #e6eef2; cursor:pointer; }.service-picker-body label:last-child { border-bottom:0; }.service-picker-body label:hover { background:#f2f9fc; }.service-picker-body label.added { color:#94a4ac; background:#f7f9fa; cursor:not-allowed; }.service-picker-body label input { flex:none; width:16px; height:16px; accent-color:#168eae; }.service-picker-body label span,.service-picker-body label b,.service-picker-body label small { display:block; min-width:0; }.service-picker-body label b { overflow:hidden; color:#294d60; font-size:14px; text-overflow:ellipsis; white-space:nowrap; }.service-picker-body label small { margin-top:4px; color:#718b98; font-size:12px; }.service-picker-body label.added b { color:#8d9ca4; }.service-picker-state { min-height:160px; display:grid; place-items:center; color:#718894; border:1px dashed #c8d9e1; border-radius:6px; font-size:14px; }.service-picker-state--error { color:#b84450; background:#fff4f5; }.service-picker-tip { margin:12px 0 0!important; padding:9px 11px; color:#587786; background:#edf7fa; border-left:3px solid #1b9cba; border-radius:4px; font-size:12px; line-height:1.6; }.service-picker-tip--warning { color:#8a5a12; background:#fff7e6; border-left-color:#e5a33a; }.service-picker-dialog>footer { flex:none; display:flex; justify-content:flex-end; gap:9px; padding:13px 20px; border-top:1px solid #d7e4ea; background:#fff; }.service-picker-dialog footer button { min-width:92px; height:38px; padding:0 15px; border:1px solid #168aa9; border-radius:4px; font-weight:700; cursor:pointer; }.service-picker-dialog footer button.cancel { color:#587786; background:#fff; border-color:#bfd4de; }.service-picker-dialog footer button.primary { color:#fff; background:#168eae; }.service-picker-dialog footer button:disabled { opacity:.45; cursor:not-allowed; }
.right-column { min-width:0; min-height:0; grid-column:3; grid-row:1 / 3; display:grid; grid-template-rows:minmax(0, 1.2fr) minmax(0, .8fr); gap:10px; }.detail { min-height:0; display:flex; flex-direction:column; overflow:hidden; }.detail-body { flex:1; min-height:0; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain; }.detail>.panel-title { flex:0 0 42px; }.detail dl { flex:0 0 auto; display:grid; grid-template-columns:94px 1fr; margin:0; padding:9px 13px; }.detail dt,.detail dd { margin:0; padding:8px 0; border-bottom:1px solid #edf2f5; font-size:12px; }.detail dt { color:#718895; }.detail dd { color:#29485a; font-weight:700; text-align:right; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }.text-level-2 { color:#bd7a18!important; }.text-level-3 { color:#c94856!important; }.detail-body>p { flex:0 0 auto; margin:0 13px 11px; padding:10px; color:#607987; background:#f3f7f9; font-size:12px; line-height:1.7; }.detail-empty { display:grid; min-height:120px; place-items:center; color:#728796; font-size:13px; }

/* 场景任务研判在大屏上仍保持清晰可读，统一放大各面板标题与正文层级。 */
.panel-title {
  height: 46px;
  flex: 0 0 46px;
  padding-inline: 14px;
  font-size: 19px;
}
.panel-title > span { color: inherit; font-size: inherit; font-weight: inherit; }
.panel-title small { font-size: 13px; }
.task-filters select,
.filters input,
.filters select {
  height: 38px;
  font-size: 13px;
}
.recognition-task-item { padding-block: 10px; }
.recognition-task-item b { font-size: 14px; }
.recognition-task-item small { margin-top: 4px; font-size: 12px; }
.task-empty,
.list-empty { font-size: 14px; }
.spot-item { min-height: 66px; padding-block: 12px; }
.spot-item.active { padding-left: 10px; }
.spot-item > i {
  width: 30px;
  height: 30px;
  font-size: 14px;
}
.spot-item b { font-size: 15px; }
.spot-item small { font-size: 12px; }
.spot-item em { padding: 5px 7px; font-size: 12px; }
.left-column { display: block; }
.left-column > .spot-list { height: 100%; box-sizing: border-box; }
.spot-item { min-height: 70px; grid-template-columns: 34px minmax(0, 1fr) auto; border-top: 1px solid #e3ebef; border-bottom: 0; }
.spot-item small.source-task { margin-top: 2px; color: #3790a8; }
.spot-item em.status--1 { color: #9a6a0c; background: #fff2cf; }
.spot-item em.status-4 { color: #667986; background: #ecf0f2; }
.map-header-actions small,
.map-header-actions button,
.analysis-title-hint,
.periods button,
.periods span { font-size: 13px; }
.periods button { min-height: 32px; }
.image-card b { font-size: 14px; }
.image-card small { font-size: 12px; }
.image-card--add i { font-size: 23px; }
.detail > .panel-title { flex-basis: 46px; }
.detail dl {
  grid-template-columns: 100px minmax(0, 1fr);
  padding: 10px 14px;
}
.detail dt,
.detail dd {
  padding-block: 10px;
  font-size: 14px;
}
.detail dd {
  overflow: visible;
  overflow-wrap: anywhere;
  white-space: normal;
}
.detail dd.address-loading { color: #5f8495; font-weight: 500; }
.detail dd.address-error { color: #b14c58; font-weight: 500; }
.detail-body > p {
  margin-inline: 14px;
  padding: 12px;
  font-size: 13px;
}
.detail-empty { font-size: 14px; }
.detail {
  overflow: hidden;
}
/* 新增表单可内部滚动，两个右侧面板均分可用高度。 */
.right-column { grid-template-rows: minmax(0, 1fr); }
.create-spot-bar { display: flex; flex-direction:column; gap: 6px; padding: 10px; }
.spot-primary-actions,.spot-boundary-actions { display:flex; gap:6px; width:100%; }
.create-spot-bar button { flex: 1 1 auto; min-width: 0; min-height: 36px; padding: 5px 7px; border: 1px solid var(--ui-border); border-radius: 5px; font-size: 16px; font-weight: 700; white-space: nowrap; cursor: pointer; }
.create-spot-bar button:disabled { opacity: .5; cursor: not-allowed; }
.spot-primary-actions .detail-action--delete,.spot-primary-actions .create-spot-button { flex: 1 1 0; }
.review-button { flex: none; padding: 6px 10px; color: #08799d; background: #e8f6fa; border: 1px solid #9ed4e3; border-radius: 5px; font-size: 12px; font-weight: 700; line-height: 1.2; cursor: pointer; transition: background .18s ease, border-color .18s ease, box-shadow .18s ease; }
.review-button:hover:not(:disabled) { color: #fff; background: #168eb3; border-color: #168eb3; box-shadow: 0 2px 8px #08779c32; }
.review-button:focus-visible { outline: 2px solid #08799d; outline-offset: 2px; }
.review-button:disabled { color: #91a7b2; background: #edf3f5; border-color: #d6e2e8; cursor: not-allowed; }
.analysis .panel-title { height: 48px; }
.analysis .panel-title > span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail-title-actions { display: flex; align-items: center; gap: 6px; flex: none; margin-left: auto; }
#app .governance-page .detail > .panel-title.detail-title { padding-inline: 14px 4px; }
/* 图斑信息的“编辑信息”与核查任务研判共用同一按钮外观，避免两个页面两套样式。 */
.detail-edit-button { flex:none; display:inline-flex; align-items:center; justify-content:center; height:36px; padding:0 15px; border:1px solid #b9d2dc; border-radius:6px; background:#fff; color:#3b6779; font:inherit; font-size:14px; font-weight:700; white-space:nowrap; cursor:pointer; transition:background .18s, border-color .18s, box-shadow .18s, transform .18s; }
.detail-edit-button:hover:not(:disabled) { transform:translateY(-1px); box-shadow:0 3px 9px #18465b1c; }
.detail-edit-button:focus-visible { outline:2px solid #63c4db; outline-offset:2px; }
.detail-edit-button:disabled { opacity:.55; cursor:not-allowed; box-shadow:none; transform:none; }
.scoped-recognition .land-recognition-details > header { margin-right:-10px; }
.analysis .panel-title .analysis-actions { display: flex; flex-direction: row; flex: none; align-items: center; gap: 8px; width: auto; padding: 0; background: transparent; }
.analysis-actions .spot-primary-actions, .analysis-actions .spot-boundary-actions { display: contents; }
.analysis-actions button { flex: 0 0 auto; height: 36px; min-height: 36px; padding: 0 14px; border-radius: 6px; font-size: 13px; font-weight: 700; transition: background .16s ease, border-color .16s ease, box-shadow .16s ease; }
.analysis-actions button:focus-visible { outline: 2px solid var(--ui-accent, #74dcef); outline-offset: 2px; }
.analysis-actions .spot-primary-actions .detail-action--delete, .analysis-actions .spot-primary-actions .create-spot-button { flex: 0 0 auto; }
.detail-action { min-height: 30px; padding: 5px 7px; border: 1px solid; border-radius: 5px; background: #fff; font-size: 12px; font-weight: 700; cursor: pointer; transition: background .18s ease, border-color .18s ease, box-shadow .18s ease; }
.detail-action--ignore { color: #567481; border-color: #afc7d2; }
.detail-action--ignore:hover:not(:disabled) { color: #fff; background: #607e8b; border-color: #607e8b; box-shadow: 0 2px 8px #607e8b32; }
.detail-action--delete { color: #b83f48; border-color: #dca5aa; }
.detail-action--delete:hover:not(:disabled) { color: #fff; background: #b83f48; border-color: #b83f48; box-shadow: 0 2px 8px #b83f4832; }
.detail-action:focus-visible { outline: 2px solid #08799d; outline-offset: 2px; }
.detail-action:disabled { color: #91a7b2; background: #edf3f5; border-color: #d6e2e8; cursor: not-allowed; }
.detail-body > p.review-feedback { margin: 9px 14px 0; padding: 8px 10px; font-size: 12px; }
.detail-body > p.review-feedback--error { color: #b63f4d; background: #ffedf0; }
.review-mask { position: fixed; z-index: 4300; inset: 0; display: grid; place-items: center; padding: 20px; background: #10243199; backdrop-filter: blur(2px); }
.review-dialog { width: min(420px, calc(100vw - 40px)); overflow: hidden; color: #29475a; background: #fff; border: 1px solid #b9d1dc; border-radius: 8px; box-shadow: 0 18px 46px #102a3d66; }
.review-nodes { display:grid; gap:10px; padding:0 18px 18px; }
.review-dialog h3 { margin: 0; padding: 16px 18px; color: #173c54; border-bottom: 1px solid #e0eaef; font-size: 19px; }
.review-dialog p { margin: 0; padding: 17px 18px; font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }
.review-dialog footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 18px; background: #f6f9fa; border-top: 1px solid #e0eaef; }
.review-dialog footer button { min-width: 76px; min-height: 34px; padding: 0 12px; color: #466877; background: #fff; border: 1px solid #bfd4df; border-radius: 4px; cursor: pointer; }
.review-dialog footer button.primary { color: #fff; background: #168eae; border-color: #168eae; }
.review-dialog footer button:disabled { opacity: .5; cursor: not-allowed; }
.spot-action-dialog dl { display: grid; gap: 8px; margin: 0 18px 16px; padding: 11px 13px; border: 1px solid #e3edf1; border-radius: 6px; background: #f8fbfc; }
.spot-action-dialog dl div { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.spot-action-dialog dt { flex: none; color: #8199a5; }
.spot-action-dialog dd { min-width: 0; margin: 0; color: #335568; font-weight: 700; overflow-wrap: anywhere; text-align: right; }
.review-dialog p.spot-action-error { padding: 0 18px 15px; color: #a84545; }
.spot-action-dialog--ignore footer button.primary { background: #607e8b; border-color: #607e8b; }
.map-compare :deep(.period-badge) { font-size: 13px; }
.map-compare :deep(.empty-imagery) { font-size: 15px; }
@media (max-width: 1180px) {
  .governance-page { grid-template-columns: var(--spot-list-width, clamp(215px, 23vw, 270px)) minmax(400px, 1fr) var(--spot-detail-width, clamp(235px, 24vw, 280px)); gap: 7px; padding: 7px; }
  .governance-page { grid-template-rows:minmax(300px,1fr) 230px; }.left-column { grid-template-rows: 375px minmax(0,1fr); gap:7px; }.filters { padding: 7px; }.task-filters { grid-template-columns:minmax(0,1fr); padding:7px; }
}

.image-delete-dialog,.service-picker-dialog,.review-dialog{color:var(--ui-body);background:var(--ui-modal-background);border-color:var(--ui-border);color-scheme:dark}
.image-delete-dialog h3,.service-picker-dialog h3,.review-dialog h3,.service-picker-body label b,.spot-action-dialog dd{color:var(--ui-text)}
.image-delete-dialog p,.service-picker-dialog header p,.service-picker-body legend,.service-picker-body label small,.service-picker-tip{color:var(--ui-body)}
.image-delete-dialog footer,.service-picker-dialog>footer,.review-dialog footer,.spot-action-dialog dl,.service-picker-tip{background:var(--ui-input);border-color:var(--ui-border)}
.image-delete-dialog button:not(.danger),.service-picker-dialog footer button.cancel,.review-dialog footer button:not(.primary){color:var(--ui-body);background:var(--ui-input);border-color:var(--ui-border)}
.service-picker-body label:hover,.service-picker-body label.added{background:#185169}.service-picker-state--error{color:#ffb4ad;background:#692d3c55}
.reclamation-photo-panel{margin-top:12px;padding:10px;border:1px solid var(--ui-border);border-radius:8px;background:var(--ui-panel-background)}.reclamation-photo-panel>header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px}.reclamation-photo-panel>header h3{margin:0;font-size:13px;color:var(--ui-text)}.reclamation-photo-panel>header button{padding:4px 8px;border:1px solid var(--ui-border);border-radius:5px;background:var(--ui-input);color:var(--ui-body);cursor:pointer}.reclamation-photo-node{padding:8px 0;border-top:1px solid var(--ui-border)}.reclamation-photo-node__heading{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:7px;color:var(--ui-text);font-size:12px}.reclamation-photo-node__heading>div{display:grid;gap:3px;min-width:0}.reclamation-photo-node__heading b{overflow-wrap:anywhere}.reclamation-photo-node__heading small,.reclamation-photo-node__heading span{color:var(--ui-muted);font-size:11px}.reclamation-photo-state{margin:6px 0;color:var(--ui-muted);font-size:12px;line-height:1.5}.reclamation-photo-state--error{color:#ffb4ad}

.review-dialog.approval-dialog {
  width: min(500px, calc(100vw - 32px));
  max-height: 90dvh;
  overflow: auto;
  border-radius: 14px;
  header, h3, .review-node { display: flex; align-items: center; gap: 10px; }
  header { justify-content: space-between; padding: 16px 18px; background: linear-gradient(110deg, #14afd522, transparent); border-bottom: 1px solid var(--ui-border); }
  h3 { padding: 0; border: 0; }
  header button { border: 0; background: transparent; font-size: 22px; cursor: pointer; }
  h3 span, .review-node span { display: grid; place-items: center; border-radius: 50%; color: #56dfed; background: #125167; width: 30px; height: 30px; }
  .approval-spot { display: grid; gap: 6px; margin: 18px 18px 0; padding: 12px 14px; background: var(--ui-input); border-left: 3px solid #36c7e2; border-radius: 6px; overflow-wrap: anywhere; }
  .approval-spot strong, .review-node b { color: var(--ui-text); }
  .review-node { display: grid; grid-template-columns: 24px 54px minmax(0,1fr); font-size: 13px; }
  .review-node span { position: relative; width: 24px; height: 24px; }
  .review-node:not(:last-child) span::after { content: ''; position: absolute; top: 100%; height: 26px; border-left: 1px solid #327a94; }
  footer button { border-radius: 7px; min-height: 38px; }
  button:hover:not(:disabled) { filter: brightness(1.18); }
}

/* 问题图斑列表和异常图斑详情可以分别收成贴边的窄条，让中间地图与分析区获得更多宽度。 */
.governance-page {
  transition: grid-template-columns .28s cubic-bezier(.22, 1, .36, 1);
}
.governance-page.spot-list-collapsed { --spot-list-width: 48px; }
.governance-page.spot-detail-collapsed { --spot-detail-width: 48px; }
.governance-page .left-column { min-width: 0; }
.spot-list > .panel-title > .spot-list-actions { margin-left: auto; }
.detail > .panel-title.detail-title {
  justify-content: flex-start;
  gap: 8px;
}
.detail > .panel-title.detail-title > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
#app .governance-page.spot-list-collapsed .spot-list > .panel-title {
  justify-content: center;
  padding-inline: 0;
}
#app .governance-page.spot-list-collapsed .spot-list > .panel-title > span,
#app .governance-page.spot-list-collapsed .spot-list > .panel-title > .spot-list-actions {
  display: none;
}
#app .governance-page.spot-list-collapsed .spot-list > :not(.panel-title) {
  display: none;
}
#app .governance-page.spot-detail-collapsed .detail > .panel-title {
  justify-content: center;
  padding-inline: 0;
}
#app .governance-page.spot-detail-collapsed .detail > .panel-title > span,
#app .governance-page.spot-detail-collapsed .detail > .detail-body {
  display: none;
}
#app .governance-page.spot-detail-collapsed .detail-title-actions { display: none; }
@media (min-width: 1351px) {
  #app .governance-page.spot-detail-collapsed .right-column {
    grid-template-rows: minmax(0, 1fr);
    overflow: hidden;
  }
}
@media (prefers-reduced-motion: reduce) {
  .governance-page { transition: none; }
}
</style>
