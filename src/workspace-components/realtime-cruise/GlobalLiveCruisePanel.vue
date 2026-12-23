<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { LiveStream } from '@/adapters/dasFly'
import { getLiveStreams, getRoutes, getUavComponentUrl, getUavFlightTaskOptions, type UavFlightTaskOption } from '@/api/patrol'
import { collectPages } from '@/api/pagination'
import { useUserStore } from '@/stores/user'
import type { FlightRoute } from '@/mocks/route-planning'
import { componentSelectionState } from '@/utils/uav-component-capabilities'
import { useComponentFeedback } from '@/workspace-components/shared/component-feedback'
import PanelListPager from '@/components/PanelListPager.vue'
import { usePanelList } from '@/composables/usePanelList'
import { FullScreen } from '@element-plus/icons-vue'

const props = withDefaults(defineProps<{ visible?: boolean; fullscreen?: boolean; initialDeviceId?: string }>(), { visible: true, fullscreen: false, initialDeviceId: '' })
const emit = defineEmits<{ 'exit-fullscreen': [] }>()

const user = useUserStore()
const loading = ref(false)
const tasksLoading = ref(false)
const error = ref('')
const routes = ref<FlightRoute[]>([])
const streams = ref<LiveStream[]>([])
const playerStates = ref(new Map<string, string>())
function playerStatus(stream: LiveStream) {
  return playerStates.value.get(stream.id) || '连接中'
}
function playerClass(stream: LiveStream) {
  const state = playerStatus(stream)
  return state === '播放失败' ? 'offline' : state === '连接中' || state === '缓冲中' ? 'starting' : 'online'
}
type PlaybackFlightTask = UavFlightTaskOption & {
  availability: 'available' | 'unavailable'
  targetId?: string
  unavailableReason?: string
}
const flightTasks = ref<PlaybackFlightTask[]>([])
const activeDeviceId = ref('')
const selectedFlightTaskId = ref('')
const flightTaskKeyword = ref('')
const flightTaskList = ref<HTMLElement>()
const playbackUrl = ref('')
const playbackLoading = ref(false)
const playbackError = ref('')
const showComponentError = useComponentFeedback()
const playbackPanel = ref<HTMLElement>()
const playbackViewport = ref<HTMLElement>()
// 开放组件按桌面画布排版；缩放整个 iframe，避免窄窗口截掉内部侧栏和底部控件。
const playbackCanvasSize = {width:1920,height:1080}
const playbackScale = ref(1)
const playbackStageStyle = computed(() => ({width:`${playbackCanvasSize.width * playbackScale.value}px`,height:`${playbackCanvasSize.height * playbackScale.value}px`}))
const playbackFrameStyle = computed(() => ({width:`${playbackCanvasSize.width}px`,height:`${playbackCanvasSize.height}px`,transform:`scale(${playbackScale.value})`}))
let playbackResizeObserver: ResizeObserver | undefined
watch(playbackViewport, element => {
  playbackResizeObserver?.disconnect()
  if (!element) return
  const fit = () => {
    if (element.clientWidth > 0 && element.clientHeight > 0) {
      playbackScale.value = Math.min(
        element.clientWidth / playbackCanvasSize.width,
        element.clientHeight / playbackCanvasSize.height,
      )
    }
  }
  fit()
  playbackResizeObserver = new ResizeObserver(fit)
  playbackResizeObserver.observe(element)
}, {flush:'post'})
const playbackFullscreen = ref(false)
const fullscreenHintVisible = ref(false)
const previewDeviceId = ref('')
let overviewRequestVersion = 0
let playbackRequestVersion = 0
let fullscreenHintTimer: number | undefined

const selectedDevice = computed(() => streams.value.find((item) => item.id === activeDeviceId.value))
const previewDevice = computed(() => streams.value.find((item) => item.id === previewDeviceId.value))
const previewDeviceIndex = computed(() => streams.value.findIndex((item) => item.id === previewDeviceId.value))
type WallPageSize = 1 | 4 | 8 | 12 | 16
const wallPageSizes: WallPageSize[] = [1, 4, 8, 12, 16]
const wallFullscreen = ref(false)
const wallPageSize = ref<WallPageSize>(4)
const wallPage = ref(1)
const wallPageCount = computed(() => Math.max(1, Math.ceil(streams.value.length / wallPageSize.value)))
const wallPageStart = computed(() => (wallPage.value - 1) * wallPageSize.value)
// 直播窗口只切换显示状态，不重建节点：跨页和进入单画面都保留同一套 iframe，避免直播重新加载。
const wallVisibleIds = computed(() => {
  if (!wallFullscreen.value) return undefined
  return new Set(streams.value.slice(wallPageStart.value, wallPageStart.value + wallPageSize.value).map((stream) => stream.id))
})
const wallEmptySlots = computed(() => {
  if (!wallFullscreen.value) return 0
  const visibleCount = streams.value.slice(wallPageStart.value, wallPageStart.value + wallPageSize.value).length
  return Math.max(0, wallPageSize.value - visibleCount)
})
const wallColumns = computed(() => wallPageSize.value === 1 ? 1 : wallPageSize.value === 4 ? 2 : 4)
const wallRows = computed(() => Math.ceil(wallPageSize.value / wallColumns.value))
const wallGridStyle = computed(() => wallFullscreen.value
  ? { gridTemplateColumns: `repeat(${wallColumns.value}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${wallRows.value}, minmax(0, 1fr))` }
  : undefined)
const selectedFlightTask = computed(() => flightTasks.value.find((item) => item.id === selectedFlightTaskId.value))
const filteredFlightTasks = computed(() => {
  const keyword = flightTaskKeyword.value.trim().toLowerCase()
  const source = keyword
    ? flightTasks.value.filter((item) => `${item.name}${item.waylineName}${item.deviceName}${item.id}${item.status}${item.unavailableReason || ''}`.toLowerCase().includes(keyword))
    : flightTasks.value
  const rank = { available: 0, unavailable: 1 }
  return [...source].sort((left, right) => rank[left.availability] - rank[right.availability])
})
const { page: flightTaskPage, size: flightTaskPageSize, rows: pagedFlightTasks, reset: resetFlightTaskPage } = usePanelList(
  flightTaskList,
  filteredFlightTasks,
  ':scope > .flight-task-row',
)
watch(flightTaskKeyword, () => resetFlightTaskPage())
const playbackEmbedUrl = computed(() => {
  if (!playbackUrl.value) return ''
  try {
    const source = new URL(playbackUrl.value)
    if (source.hostname !== 'fly-api.get3d.cn') return source.toString()
    const componentPage = new URL('https://fly.get3d.cn')
    componentPage.pathname = source.pathname
    componentPage.search = source.search
    componentPage.hash = source.hash
    return componentPage.toString()
  } catch {
    return playbackUrl.value
  }
})
const playbackStateText = computed(() => playbackError.value
  || (selectedFlightTask.value
    ? `已选择“${selectedFlightTask.value.name}”，点击右上角“进入轨迹回放”加载对应开放组件。`
    : '请选择具有有效飞行任务 ID 的任务，确认后将进入对应的开放组件。'))

function prepareFlightTasks(items: UavFlightTaskOption[]) {
  return items.filter((item) => Boolean(item.id?.trim())).map<PlaybackFlightTask>((item) => ({
    ...item,
    ...componentSelectionState(item.componentCapabilities?.trajectoryPlayback),
  }))
}

async function loadLive(version: number) {
  loading.value = true
  const preferred = props.initialDeviceId.trim()
  function publish(stream: LiveStream) {
    if (version !== overviewRequestVersion) return
    const index = streams.value.findIndex(item => item.id === stream.id)
    const previous = streams.value[index]
    if (previous?.playUrl !== stream.playUrl || previous?.embedUrl !== stream.embedUrl || !previous) {
      playerStates.value.delete(stream.id)
    }
    if (index < 0) streams.value.push(stream)
    else streams.value[index] = stream
    if (!selectedDevice.value || stream.id === preferred) activeDeviceId.value = stream.id
  }
  try {
    const { list, onlineDeviceCount } = await getLiveStreams(publish)
    if (version !== overviewRequestVersion) return
    // 保留已挂载的顺序，移动 iframe 节点也会触发浏览器重新加载。
    const ids = new Set(list.map(item => item.id))
    streams.value = streams.value.filter(item => ids.has(item.id))
    for (const id of playerStates.value.keys()) if (!ids.has(id)) playerStates.value.delete(id)
    if (!selectedDevice.value) activeDeviceId.value = streams.value[0]?.id || ''
    if (!previewDevice.value) closePreview()
    if (onlineDeviceCount > list.length) error.value = '部分在线设备未能获取直播地址，请刷新重试'
  } catch (reason) {
    if (version === overviewRequestVersion) error.value = reason instanceof Error ? reason.message : '直播设备加载失败'
  } finally {
    if (version === overviewRequestVersion) loading.value = false
  }
}

async function loadTasks(version: number) {
  tasksLoading.value = true
  try {
    const records = await collectPages(async (pageNum, pageSize) => {
      if (version !== overviewRequestVersion) return { records: [], total: 0 }
      const page = await getUavFlightTaskOptions({ pageNum, pageSize })
      return { records: page.list, total: page.total }
    })
    if (version !== overviewRequestVersion) return
    flightTasks.value = prepareFlightTasks([...new Map(records.map(task => [task.id, task])).values()])
    resetFlightTaskPage()
    if (selectedFlightTask.value?.availability !== 'available') {
      selectedFlightTaskId.value = ''
      playbackUrl.value = ''
    }
  } catch (reason) {
    if (version === overviewRequestVersion) error.value = reason instanceof Error ? reason.message : '飞行任务加载失败'
  } finally {
    if (version === overviewRequestVersion) tasksLoading.value = false
  }
}

function loadOverview() {
  const version = ++overviewRequestVersion
  error.value = ''
  void loadLive(version)
  if (props.fullscreen) return
  playbackRequestVersion++
  playbackLoading.value = false
  playbackUrl.value = ''
  playbackError.value = ''
  void loadTasks(version)
  void getRoutes({ pageNum: 1, pageSize: 200 }).then(page => {
    if (version === overviewRequestVersion) routes.value = page.list
  }).catch(() => {
    if (version === overviewRequestVersion) error.value = '航线加载失败'
  })
}

async function selectFlightTask(taskId: string) {
  const task = flightTasks.value.find((item) => item.id === taskId)
  if (task?.availability !== 'available') return
  if (selectedFlightTaskId.value === taskId && (playbackEmbedUrl.value || playbackLoading.value)) return
  playbackUrl.value = ''
  selectedFlightTaskId.value = taskId
  playbackError.value = ''
  await enterTrajectoryPlayback()
}

async function enterTrajectoryPlayback() {
  const requestVersion = ++playbackRequestVersion
  playbackUrl.value = ''
  playbackError.value = ''
  const task = selectedFlightTask.value
  if (!task?.targetId || task.availability !== 'available') {
    playbackError.value = '请选择具有有效飞行任务 ID 的任务，确认后将进入对应的开放组件。'
    return
  }
  playbackLoading.value = true
  try {
    const url = await getUavComponentUrl('TRAJECTORY_PLAYBACK', { flightTaskId: task.targetId })
    if (requestVersion === playbackRequestVersion) playbackUrl.value = url
  } catch (reason) {
    if (requestVersion !== playbackRequestVersion) return
    showComponentError(reason instanceof Error ? reason.message : '轨迹回放开放组件加载失败，请重试。')
  } finally {
    if (requestVersion === playbackRequestVersion) playbackLoading.value = false
  }
}

function handleFullscreenChange() {
  playbackFullscreen.value = document.fullscreenElement === playbackPanel.value
  if (!playbackFullscreen.value) {
    fullscreenHintVisible.value = false
    if (fullscreenHintTimer !== undefined) window.clearTimeout(fullscreenHintTimer)
    fullscreenHintTimer = undefined
  }
}

async function showPlaybackFullscreen() {
  if (document.fullscreenElement === playbackPanel.value) {
    await document.exitFullscreen()
    return
  }
  if (!playbackPanel.value || !playbackEmbedUrl.value) return
  try {
    await playbackPanel.value.requestFullscreen()
    fullscreenHintVisible.value = true
    if (fullscreenHintTimer !== undefined) window.clearTimeout(fullscreenHintTimer)
    fullscreenHintTimer = window.setTimeout(() => {
      fullscreenHintVisible.value = false
      fullscreenHintTimer = undefined
    }, 3000)
  } catch (reason) {
    playbackError.value = reason instanceof Error ? reason.message : '无法进入全屏模式。'
  }
}

function deviceLabel(stream: LiveStream) {
  return stream.aircraftName || stream.aircraftId || '未命名设备'
}

function liveDevicePanelLabel(stream: LiveStream) {
  return stream.callsign || deviceLabel(stream)
}

// 用浏览器顶层展示原节点，避免 Teleport 移动或复制 iframe 后重新拉流。
function vPreview(element: HTMLElement, { value, oldValue }: { value: boolean; oldValue: boolean | null }) {
  // 退出时 Vue 已移除 popover 属性，浏览器会自动关闭，再调用 hidePopover 会抛错。
  if (!value || oldValue) return
  element.showPopover?.()
  element.querySelector<HTMLButtonElement>('.live-preview-close')?.focus()
}

function openPreview(stream: LiveStream) {
  activeDeviceId.value = stream.id
  previewDeviceId.value = stream.id
}

function closePreview() {
  previewDeviceId.value = ''
}

function streamOnWallPage(stream: LiveStream) {
  return !wallVisibleIds.value || wallVisibleIds.value.has(stream.id)
}

function openVideoWallFullscreen() {
  if (props.fullscreen || !streams.value.length) return
  closePreview()
  wallPageSize.value = 4
  wallPage.value = 1
  wallFullscreen.value = true
}

function closeVideoWallFullscreen() {
  closePreview()
  wallFullscreen.value = false
}

function setWallPageSize(size: WallPageSize) {
  if (!wallPageSizes.includes(size) || size === wallPageSize.value) return
  // 保持切换前首屏的那路直播仍在视野内，避免翻页后失去当前关注画面。
  const firstVisible = wallPageStart.value
  wallPageSize.value = size
  wallPage.value = Math.min(wallPageCount.value, Math.floor(firstVisible / size) + 1)
}

function changeWallPage(step: number) {
  const next = wallPage.value + step
  if (next < 1 || next > wallPageCount.value) return
  wallPage.value = next
}

function switchPreview(step: number) {
  if (streams.value.length < 2 || previewDeviceIndex.value < 0) return
  const nextIndex = (previewDeviceIndex.value + step + streams.value.length) % streams.value.length
  const next = streams.value[nextIndex]
  if (!next) return
  // 单画面切换可跨页时，同步翻到目标所在页，保证复用的 iframe 仍处于可见容器内。
  if (wallFullscreen.value) wallPage.value = Math.min(wallPageCount.value, Math.floor(nextIndex / wallPageSize.value) + 1)
  previewDeviceId.value = next.id
  activeDeviceId.value = next.id
}

function handlePreviewKeydown(event: KeyboardEvent) {
  if (!props.visible) return
  if (previewDevice.value) {
    if (event.key === 'Escape') closePreview()
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') switchPreview(-1)
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') switchPreview(1)
    else return
    event.preventDefault()
    return
  }
  if (wallFullscreen.value && event.key === 'Escape') {
    closeVideoWallFullscreen()
    event.preventDefault()
  }
}

watch(() => streams.value.length, (count) => {
  if (!count) {
    if (wallFullscreen.value) closeVideoWallFullscreen()
    return
  }
  if (wallPage.value > wallPageCount.value) wallPage.value = wallPageCount.value
})
watch(() => props.fullscreen, (value) => {
  if (!value) return
  closePreview()
  wallFullscreen.value = false
})

onMounted(() => {
  window.addEventListener('keydown', handlePreviewKeydown)
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  void loadOverview()
})
onBeforeUnmount(() => {
  overviewRequestVersion++
  playbackRequestVersion++
  playbackResizeObserver?.disconnect()
  window.removeEventListener('keydown', handlePreviewKeydown)
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  if (fullscreenHintTimer !== undefined) window.clearTimeout(fullscreenHintTimer)
})
watch(() => props.visible, visible => {
  if (visible) {
    if (!loading.value) loadOverview()
    return
  }
  closePreview()
  wallFullscreen.value = false
  if (playbackFullscreen.value) void document.exitFullscreen().catch(() => {})
  playbackRequestVersion++
  playbackLoading.value = false
  playbackUrl.value = ''
  selectedFlightTaskId.value = ''
  livePanel.value?.querySelectorAll('video').forEach(video => { video.muted = true })
})
const livePanel = ref<HTMLElement>()
watch(() => user.activeDeptId, () => {
  playerStates.value.clear()
  streams.value = []
  routes.value = []
  flightTasks.value = []
  selectedFlightTaskId.value = ''
  activeDeviceId.value = ''
  wallFullscreen.value = false
  wallPage.value = 1
  closePreview()
  loadOverview()
})
</script>

<template>
  <div ref="livePanel" class="global-live-cruise" :class="{ 'is-fullscreen': props.fullscreen }">
    <p v-if="error" class="overview-error">{{ error }}</p>

    <section v-if="props.fullscreen" class="fullscreen-live">
      <button type="button" class="fullscreen-exit" @click="emit('exit-fullscreen')">退出全屏</button>
      <div v-if="loading && !streams.length" class="fullscreen-empty">正在加载首路直播画面…</div>
      <div v-else-if="!selectedDevice" class="fullscreen-empty">暂无直播画面</div>
      <article v-else class="fullscreen-screen">
        <video v-if="selectedDevice.playUrl" :src="selectedDevice.playUrl" @playing="playerStates.set(selectedDevice!.id, '播放中')" @waiting="playerStates.set(selectedDevice!.id, '缓冲中')" @pause="playerStates.set(selectedDevice!.id, '已暂停')" @error="playerStates.set(selectedDevice!.id, '播放失败')" muted autoplay playsinline controls></video>
        <iframe v-else-if="selectedDevice.embedUrl" :src="selectedDevice.embedUrl" @load="playerStates.set(selectedDevice!.id, 'Online')" :title="`${deviceLabel(selectedDevice)} 实时直播`" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>
        <div v-else class="fullscreen-empty">暂无可播放直播画面</div>
        <footer><b>{{ deviceLabel(selectedDevice) }}</b><span>● {{ playerStatus(selectedDevice) }}</span></footer>
      </article>
    </section>

    <section v-if="!props.fullscreen" class="overview-main">
      <aside class="overview-panel device-panel">
        <div class="panel-title">直播设备 <span>{{ streams.length }} 台</span></div>
        <p class="panel-tip">点选设备名称，高亮对应直播小屏。</p>
        <div v-if="loading && !streams.length" class="empty-state">加载中…</div>
        <button
          v-for="stream in streams"
          :key="stream.id"
          type="button"
          class="device-row"
          :class="{ active: activeDeviceId === stream.id }"
          @click="activeDeviceId = stream.id"
        >
          <i :class="playerClass(stream)"></i>
          <span><b>{{ liveDevicePanelLabel(stream) }}</b><small>{{ stream.aircraftId || '设备编号待同步' }}</small></span>
          <em>{{ playerStatus(stream) }}</em>
        </button>
        <div v-if="!loading && !streams.length" class="empty-state">暂无在线直播设备</div>
        <div v-if="selectedDevice" class="selected-device"><b>当前设备</b><span>{{ liveDevicePanelLabel(selectedDevice) }}</span><small>{{ selectedDevice.protocol }} · {{ playerStatus(selectedDevice) }}</small></div>
      </aside>

      <section ref="playbackPanel" class="overview-panel map-panel" :class="{ 'is-playback-fullscreen': playbackFullscreen }">
        <div v-if="playbackLoading" class="playback-state"><i>↻</i><b>正在获取轨迹回放授权…</b><span>请稍候，正在加载对应飞行任务。</span></div>
        <div v-else-if="playbackEmbedUrl" ref="playbackViewport" class="playback-viewport">
          <div class="playback-stage" :style="playbackStageStyle">
            <iframe class="playback-frame" :style="playbackFrameStyle" :src="playbackEmbedUrl" :title="`${selectedFlightTask?.name || '飞行任务'}轨迹回放`" allow="fullscreen; clipboard-read; clipboard-write; geolocation" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
          </div>
          <button v-if="!playbackFullscreen" type="button" class="playback-fullscreen-toggle" aria-label="全屏显示轨迹回放" title="全屏显示" @click="showPlaybackFullscreen">全屏显示</button>
        </div>
        <div v-else class="playback-state" :class="{ error: playbackError }"><i>⌁</i><b>{{ playbackError ? '暂未进入轨迹回放' : selectedFlightTask ? '等待进入轨迹回放' : '请选择关联飞行任务' }}</b><span>{{ playbackStateText }}</span></div>
        <button v-if="playbackFullscreen" type="button" class="playback-fullscreen-exit" aria-label="退出轨迹回放全屏" title="退出全屏（Esc）" @click="showPlaybackFullscreen">退出全屏</button>
        <Transition name="fullscreen-hint"><div v-if="fullscreenHintVisible" class="fullscreen-hint">已进入全屏，按 Esc 键退出全屏</div></Transition>
      </section>

      <aside class="overview-panel route-panel">
        <div class="panel-title route-panel-title"><b>选择历史飞行任务</b><span>{{ flightTasks.filter(item => item.availability === 'available').length }} 条可用</span></div>
        <div class="flight-task-search-wrap">
          <input v-model="flightTaskKeyword" class="ui-filter-search flight-task-search" placeholder="搜索任务名称、航线、设备或 ID" />
        </div>
        <div ref="flightTaskList" class="flight-task-list" :aria-busy="tasksLoading">
        <button v-for="task in pagedFlightTasks" :key="task.id" type="button" class="route-row flight-task-row" :class="{ active: selectedFlightTaskId === task.id, unavailable: task.availability === 'unavailable' }" :disabled="task.availability !== 'available'" :title="task.unavailableReason || ''" @click="selectFlightTask(task.id)">
          <span><b>{{ task.name }}</b><small>{{ task.waylineName || '未关联航线' }} · {{ task.deviceName || '未关联设备' }}</small><small>飞行任务 ID：{{ task.id }}</small><small v-if="task.availability === 'unavailable'" class="unavailable-reason">{{ task.unavailableReason || '该任务无法进入轨迹回放' }}</small></span><em>{{ task.availability === 'unavailable' ? '不可用' : '可用' }}</em>
        </button>
        <div v-if="tasksLoading" class="empty-state">正在读取飞行任务…</div>
        <div v-else-if="!filteredFlightTasks.length" class="empty-state">{{ flightTaskKeyword ? '没有匹配的飞行任务' : '暂无可选择飞行任务' }}</div>
        </div>
        <PanelListPager v-model="flightTaskPage" :total="filteredFlightTasks.length" :size="flightTaskPageSize" aria-label="历史飞行任务分页" />
      </aside>
    </section>

    <section v-if="!props.fullscreen" class="video-wall-panel overview-panel" :class="{ 'wall-fullscreen': wallFullscreen }">
      <div class="panel-title video-wall-title">
        <template v-if="wallFullscreen">
          <div class="wall-toolbar-heading">
            <h2 class="wall-toolbar-title">多屏直播</h2>
            <em class="wall-toolbar-live">{{ streams.length }} 路直播</em>
          </div>
          <div class="wall-page-sizes" role="group" aria-label="每页直播窗口数量">
            <button v-for="size in wallPageSizes" :key="size" type="button" class="wall-page-size" :class="{ active: wallPageSize === size }"
              :aria-pressed="wallPageSize === size" :title="`每页展示 ${size} 个直播窗口`" @click="setWallPageSize(size)">{{ size }} 画面</button>
          </div>
          <div class="wall-toolbar-pager" aria-label="直播窗口分页">
            <button type="button" :disabled="wallPage <= 1" aria-label="上一页直播窗口" title="上一页" @click="changeWallPage(-1)">‹</button>
            <em class="wall-toolbar-page">第 <strong>{{ wallPage }}</strong> / {{ wallPageCount }} 页</em>
            <button type="button" :disabled="wallPage >= wallPageCount" aria-label="下一页直播窗口" title="下一页" @click="changeWallPage(1)">›</button>
          </div>
          <button type="button" class="wall-exit" title="退出全屏（Esc）" @click="closeVideoWallFullscreen">退出全屏</button>
        </template>
        <template v-else>
          <b>多屏直播</b>
          <div class="overview-actions"><span>{{ streams.length }} 路直播 · {{ routes.length }} 条航线</span><button type="button" @click="loadOverview">刷新</button></div>
          <div class="video-wall-tools">
            <span class="video-wall-hint">点击小屏进入单画面播放</span>
            <button type="button" class="video-wall-fullscreen" :disabled="!streams.length" title="全屏展示多屏直播" @click="openVideoWallFullscreen"><FullScreen aria-hidden="true"/>全屏展示</button>
          </div>
        </template>
      </div>
      <div v-if="loading && !streams.length" class="video-empty">正在加载直播设备…</div>
      <div v-else-if="!streams.length" class="video-empty">暂无在线直播画面</div>
      <div v-else class="video-wall" :class="{ 'wall-grid': wallFullscreen }" :style="wallGridStyle">
        <article v-for="stream in streams" :key="stream.id" class="video-screen"
          v-preview="previewDeviceId === stream.id"
          :popover="previewDeviceId === stream.id ? 'manual' : undefined"
          :class="{ active: activeDeviceId === stream.id, 'live-preview-stage': previewDeviceId === stream.id, 'wall-offpage': wallFullscreen && !streamOnWallPage(stream) && previewDeviceId !== stream.id }"
          :role="previewDeviceId === stream.id ? 'dialog' : 'button'" tabindex="0"
          :inert="!!previewDevice && previewDeviceId !== stream.id"
          :aria-label="`全屏预览${deviceLabel(stream)}`" @click="openPreview(stream)"
          @keydown.enter.self.prevent="openPreview(stream)" @keydown.space.self.prevent="openPreview(stream)">
          <video v-if="stream.playUrl" :src="stream.playUrl" @playing="playerStates.set(stream!.id, '播放中')" @waiting="playerStates.set(stream!.id, '缓冲中')" @pause="playerStates.set(stream!.id, '已暂停')" @error="playerStates.set(stream!.id, '播放失败')" muted autoplay playsinline controls></video>
          <iframe v-else-if="stream.embedUrl" :src="stream.embedUrl" @load="playerStates.set(stream!.id, 'Online')" :title="`${deviceLabel(stream)} 实时直播`" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>
          <div v-else class="video-placeholder">暂无可播放直播画面</div>
          <footer>
            <b>{{ deviceLabel(stream) }}</b><span :class="playerClass(stream)">● {{ playerStatus(stream) }}</span>
            <small v-if="previewDeviceId === stream.id && streams.length > 1">{{ previewDeviceIndex + 1 }} / {{ streams.length }}　方向键切换</small>
          </footer>
          <template v-if="previewDeviceId === stream.id">
            <button type="button" class="live-preview-close" :aria-label="wallFullscreen ? '返回多屏直播' : '退出全屏'" :title="wallFullscreen ? '返回多屏直播（Esc）' : '退出全屏（Esc）'" @click.stop="closePreview">{{ wallFullscreen ? '返回多屏' : '退出全屏' }}</button>
            <button v-if="streams.length > 1" type="button" class="live-preview-nav live-preview-nav--prev" aria-label="上一个直播" title="上一个直播（← / ↑）" @click.stop="switchPreview(-1)">‹</button>
            <button v-if="streams.length > 1" type="button" class="live-preview-nav live-preview-nav--next" aria-label="下一个直播" title="下一个直播（→ / ↓）" @click.stop="switchPreview(1)">›</button>
          </template>
        </article>
        <template v-if="wallFullscreen">
          <div v-for="slot in wallEmptySlots" :key="`wall-empty-${slot}`" class="wall-empty-slot" aria-hidden="true">
            <i></i><span>暂无直播画面</span>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.playback-viewport{flex:1;min-width:0;min-height:0;position:relative;display:grid;place-items:center;overflow:hidden;background:#20272c}.playback-stage{position:relative;flex:none;overflow:hidden}.playback-stage>.playback-frame{position:absolute;inset:0;display:block;max-width:none;max-height:none;transform-origin:top left;border:0}
.global-live-cruise { height: 100%; min-height: 0; display: grid; grid-template-columns: 290px minmax(460px, 1fr) 270px; grid-template-rows: minmax(300px, 1fr) minmax(190px, .56fr); gap: 8px; padding: 8px; background: #e8eef3; color: #1f3d52; }
.global-live-cruise.is-fullscreen { height: 100vh; padding: 0; display: block; background: #06121c; }.fullscreen-live { position: relative; width: 100%; height: 100%; display: grid; place-items: center; background: #3f494f; }.fullscreen-screen { position: relative; width: 100%; height: 100%; overflow: hidden; background: #3f494f; }.fullscreen-screen video,.fullscreen-screen iframe { width: 100%; height: 100%; display: block; border: 0; object-fit: contain; background: #3f494f; }.fullscreen-screen footer { position: absolute; right: 0; bottom: 0; left: 0; display: flex; justify-content: space-between; padding: 11px 16px; color: #fff; background: #02101bbf; font-size: 14px; pointer-events: none; }.fullscreen-screen footer span { color: #57edb0; }.fullscreen-exit { position: absolute; z-index: 3; top: 76px; right: 22px; padding: 9px 15px; border: 1px solid #76e9fb; border-radius: 4px; color: #e9fcff; background: #073a58e8; cursor: pointer; font-size: 14px; }.fullscreen-exit:hover { background: #09618a; }.fullscreen-empty { width: 100%; height: 100%; display: grid; place-items: center; color: #dce4e8; background: #58636b; font-size: 16px; }
.overview-actions { display: flex; align-items: center; gap: 8px; color: #6f8393; font-size: 12px; }.overview-actions button { padding: 4px 10px; border: 1px solid #1785c0; border-radius: 3px; color: #0876b6; background: #fff; cursor: pointer; }
.overview-error { position: absolute; z-index: 2; top: 72px; left: 50%; transform: translateX(-50%); margin: 0; padding: 7px 12px; color: #a85143; background: #fff2f0; border: 1px solid #f2b7ae; border-radius: 4px; font-size: 12px; }
.overview-main { display: contents; }.route-panel { grid-column: 1; grid-row: 1 / 3; }.map-panel { grid-column: 2; grid-row: 1; }.device-panel { grid-column: 3; grid-row: 1; }.video-wall-panel { grid-column: 2 / 4; grid-row: 2; }
.overview-panel { overflow: hidden; border: 1px solid #d5e0e8; border-radius: 6px; background: #fff; box-shadow: 0 2px 8px #1c3b5210; }.device-panel, .route-panel { display: flex; flex-direction: column; min-height: 0; }.map-panel { position: relative; display: flex; flex-direction: column; min-height: 0; }
.panel-title { height: 34px; flex: 0 0 34px; display: flex; align-items: center; justify-content: space-between; padding: 0 10px; color: #1f3d52; border-bottom: 1px solid #e6eef3; font-size: 14px; font-weight: 700; }.panel-title span { color: #7a8f9e; font-size: 12px; font-weight: 500; }
.playback-fullscreen-toggle { position: absolute; z-index: 6; top: 10px; right: 10px; min-height: 34px; padding: 0 13px; color: #eefaff; background: #10445fe8; border: 1px solid #54b6d8; border-radius: 5px; box-shadow: 0 4px 14px #00142199; cursor: pointer; font-size: 13px; font-weight: 700; }.playback-fullscreen-toggle:hover,.playback-fullscreen-toggle:focus-visible { color: #fff; background: #168fc2; outline: 2px solid #a2efff; outline-offset: 2px; }
.route-panel-title { height: 48px; flex-basis: 48px; padding-inline: 13px; }.route-panel-title b { color: #123b54; font-size: 18px; letter-spacing: .2px; }.route-panel-title button { min-height: 32px; padding: 0 12px; color: #fff; background: #168fc2; border: 1px solid #34acd5; border-radius: 5px; box-shadow: 0 2px 7px #168fc22c; cursor: pointer; font-size: 13px; font-weight: 600; }.route-panel-title button:hover { background: #0879aa; }.route-panel-title button:disabled { cursor: wait; opacity: .65; }
.panel-tip { margin: 0; padding: 8px 10px; color: #7a8f9e; border-bottom: 1px solid #eef3f6; font-size: 12px; }
.flight-task-search-wrap { flex: 0 0 auto; box-sizing: border-box; width: 100%; min-width: 0; padding: 10px 11px; }.flight-task-search { width: 100%; margin: 0; }.flight-task-search:hover,.flight-task-search:focus { border-color: #168fc2; box-shadow: 0 0 0 2px #168fc21c; }.flight-task-search:focus::placeholder { color: transparent; }
.route-panel-title { flex-shrink: 0; }
.device-row, .route-row { width: 100%; display: flex; align-items: center; gap: 8px; padding: 9px 10px; border: 0; border-bottom: 1px solid #eef3f6; color: #385669; background: #fff; text-align: left; cursor: pointer; }.device-row:hover, .route-row:hover, .device-row.active, .route-row.active { background: #e9f7ff; }.device-row > span, .route-row > span { min-width: 0; flex: 1; }.device-row b, .route-row b, .device-row small, .route-row small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.device-row b, .route-row b { color: #1f3d52; font-size: 14px; }.device-row small, .route-row small { margin-top: 3px; color: #7a8f9e; font-size: 12px; }.device-row em, .route-row em { color: #0b81bd; font-style: normal; font-size: 12px; }.device-row i { width: 8px; height: 8px; flex: 0 0 8px; border-radius: 50%; background: #98a8b4; }.device-row i.online { background: #20bd70; box-shadow: 0 0 7px #20bd7090; }.device-row i.starting { background: #e6a72c; }.selected-device { margin: auto 8px 8px; padding: 9px; border-radius: 4px; color: #427084; background: #f0f8fc; font-size: 12px; }.selected-device b, .selected-device span, .selected-device small { display: block; }.selected-device span { margin: 3px 0; color: #0b6f9a; font-size: 12px; font-weight: 700; }
.playback-frame { width: 100%; min-height: 0; flex: 1; border: 0; background: #51585d; }.playback-state { min-height: 0; flex: 1; display: grid; place-content: center; justify-items: center; gap: 8px; padding: 28px; color: #eef3f5; background: #666d72; text-align: center; }.playback-state i { width: 48px; height: 48px; display: grid; place-items: center; color: #eef4f6; border: 1px solid #aab3b8; border-radius: 50%; font-size: 25px; font-style: normal; }.playback-state b { font-size: 16px; }.playback-state span { max-width: none; color: #d5dcdf; font-size: 12px; line-height: 1.7; white-space: nowrap; }.playback-state.error { background: #69686a; }.playback-state.error i { color: #ffd0d0; border-color: #d7abab; }.map-panel:fullscreen { width: 100vw; height: 100vh; border: 0; border-radius: 0; background: #20272c; }.map-panel:fullscreen .playback-viewport { width: 100vw; height: 100vh; flex: none; }.fullscreen-hint { position: absolute; z-index: 5; top: 18px; left: 50%; padding: 10px 18px; color: #fff; background: #092d46e8; border: 1px solid #54d5ee; border-radius: 5px; box-shadow: 0 7px 22px #0007; font-size: 14px; transform: translateX(-50%); pointer-events: none; }.fullscreen-hint-enter-active,.fullscreen-hint-leave-active { transition: opacity .2s, transform .2s; }.fullscreen-hint-enter-from,.fullscreen-hint-leave-to { opacity: 0; transform: translate(-50%,-7px); }
.playback-fullscreen-exit { position: absolute; z-index: 6; top: 58px; right: 18px; min-height: 34px; padding: 0 13px; color: #eefaff; background: #10445fe8; border: 1px solid #54b6d8; border-radius: 5px; box-shadow: 0 4px 14px #00142199; cursor: pointer; font-size: 13px; font-weight: 700; }
.playback-fullscreen-exit:hover,.playback-fullscreen-exit:focus-visible { color: #fff; background: #168fc2; outline: 2px solid #a2efff; outline-offset: 2px; }
.route-panel { overflow: hidden; }.flight-task-list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }.route-row { flex: 0 0 auto; }.route-row em { min-width: 20px; height: 20px; display: grid; place-items: center; border-radius: 10px; color: #0876b6; background: #e3f3fc; font-weight: 700; }.flight-task-row { align-items: flex-start; }.flight-task-row span small+small { margin-top: 2px; color: #4c91ad; }.flight-task-row em { width: auto; min-width: 44px; height: auto; min-height: 22px; padding: 2px 6px; border-radius: 11px; text-align: center; white-space: nowrap; }.flight-task-row.checking,.flight-task-row.unavailable,.flight-task-row.checking:hover,.flight-task-row.unavailable:hover { box-shadow: none; cursor: not-allowed; }.flight-task-row.checking { background: #f5f8fa; opacity: .72; }.flight-task-row.unavailable { background: #f5f5f5; opacity: .62; }.flight-task-row.unavailable b,.flight-task-row.unavailable small { color: #89979e; }.flight-task-row.unavailable em { color: #a85b61; background: #f5e5e7; }.flight-task-row.checking em { color: #728a96; background: #e8eef1; }.flight-task-row .unavailable-reason { color: #b06a6f!important; white-space: normal; line-height: 1.35; }.empty-state { padding: 24px 10px; color: #91a4b0; text-align: center; font-size: 12px; }
.video-wall-panel { min-height: 0; display: flex; flex-direction: column; }.video-wall-title { justify-content: flex-start; gap: 18px; }.video-wall-title > span { margin-left: auto; }.video-wall { min-height: 0; flex: 1; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 8px; overflow: auto; }.video-screen { position: relative; min-height: 125px; overflow: hidden; padding: 0; border: 2px solid transparent; border-radius: 5px; background: #082e47; cursor: pointer; transform: translateY(0); transition: transform .18s, border-color .18s, box-shadow .18s; }.video-screen:hover,.video-screen:focus-visible { z-index: 2; border-color: #49d9f2; box-shadow: 0 10px 22px #06304b55, 0 0 0 2px #11baf038; outline: none; transform: translateY(-5px); }.video-screen.active { border-color: #11baf0; box-shadow: 0 0 0 2px #11baf040; }.video-screen video, .video-screen iframe { width: 100%; height: 100%; border: 0; background: #061724; object-fit: cover; pointer-events: none; }.video-placeholder { height: 100%; min-height: 121px; display: grid; place-content: center; gap: 5px; color: #9fd7e8; background: linear-gradient(145deg, #154764, #06243a); }.video-placeholder i { color: #39cde1; font-size: 28px; font-style: normal; }.video-placeholder span { color: #f2d86d; font-size: 12px; }.video-placeholder small { color: #74b6ca; font-size: 12px; }.video-screen footer { position: absolute; right: 0; bottom: 0; left: 0; display: flex; justify-content: space-between; padding: 6px 8px; color: #fff; background: #061724bf; font-size: 12px; pointer-events: none; }.video-screen footer span.online { color: #55ecae; }.video-screen footer span.starting { color: #f3cb5d; }.video-empty { flex: 1; display: grid; place-items: center; color: #91a4b0; font-size: 12px; }
.video-screen.live-preview-stage {
  position: fixed; inset: 0; z-index: 5000; width: 100vw; height: 100vh; margin: 0;
  border: 0; border-radius: 0; background: #02080d; color: #fff; cursor: default;
  transform: none; transition: none; box-shadow: none;
}
.video-screen.live-preview-stage > :is(video, iframe) { display: block; object-fit: contain; pointer-events: auto; }
.video-screen.live-preview-stage > footer { justify-content: flex-start; align-items: center; gap: 16px; padding: 14px 20px; font-size: 14px; }
.live-preview-stage>footer small{margin-left:auto;color:#a9c4d0;font-size:12px}.live-preview-close { position:absolute; z-index:6; top:58px; right:24px; height:38px; padding:0 16px; color:#fff; background:#073a58e8; border:1px solid #76e9fb; border-radius:5px; box-shadow:0 5px 18px #0007; font-size:14px; font-weight:700; cursor:pointer }.live-preview-close:hover,.live-preview-close:focus-visible{background:#09618a;outline:2px solid #a2efff;outline-offset:2px}.live-preview-nav { position:absolute; z-index:5; top:50%; width:52px; height:78px; padding:0; color:#fff; background:#092c46b8; border:1px solid #ffffff55; border-radius:8px; box-shadow:0 8px 22px #0006; font-size:48px; line-height:1; cursor:pointer; transform:translateY(-50%); transition:background .16s,transform .16s }.live-preview-nav:hover,.live-preview-nav:focus-visible{background:#0b749c;outline:none;transform:translateY(-50%) scale(1.05)}.live-preview-nav--prev{left:22px}.live-preview-nav--next{right:22px}
.global-live-cruise:not(.is-fullscreen) { gap: 10px; padding: 10px; }.overview-panel { border-color: #bfd3df; border-radius: 8px; box-shadow: 0 3px 12px #1c3b5218; }.panel-title { height: 42px; flex-basis: 42px; padding: 0 14px; color: #123b54; background: linear-gradient(90deg, #fbfdff, #f3f9fc); font-size: 18px; }.panel-title span { font-size: 12px; }.panel-tip { padding: 11px 14px; font-size: 13px; line-height: 1.45; }.device-row,.route-row { gap: 10px; padding: 12px 14px; }.device-row b,.route-row b { font-size: 14px; }.device-row small,.route-row small { margin-top: 4px; font-size: 12px; }.device-row em,.route-row em { font-size: 12px; }.device-row i { width: 10px; height: 10px; flex-basis: 10px; }.selected-device { margin: auto 10px 10px; padding: 12px; border: 1px solid #cfe5ef; font-size: 12px; }.selected-device span { font-size: 14px; }.map-legend { left: 14px; bottom: 14px; padding: 8px 12px; font-size: 12px; }.route-row em { min-width: 24px; height: 24px; border-radius: 12px; }.empty-state { padding: 30px 14px; font-size: 14px; }.video-wall { gap: 10px; padding: 10px; }.video-screen { min-height: 156px; border-radius: 7px; }.video-placeholder { min-height: 152px; gap: 7px; }.video-placeholder span { font-size: 13px; }.video-placeholder small { font-size: 12px; }.video-screen footer { padding: 9px 11px; font-size: 13px; }.video-empty { font-size: 14px; }.overview-actions { gap: 10px; font-size: 12px; }.overview-actions button { padding: 6px 13px; font-size: 13px; }
@media (max-width: 1350px) { .global-live-cruise:not(.is-fullscreen) { grid-template-columns: 230px minmax(360px, 1fr) 220px; }.video-wall { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 1120px) { .global-live-cruise:not(.is-fullscreen) { grid-template-columns: clamp(205px,22vw,230px) minmax(330px,1fr) clamp(190px,21vw,220px); gap: 7px; padding: 7px; }.panel-title { padding-inline: 9px; font-size: 16px; }.video-wall { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 7px; padding: 7px; } }

/* 多屏直播：标题栏右侧入口与全屏播放墙。墙内仅切换同一批视频节点的显隐和位置，不重建 iframe。 */
.video-wall-tools {
  flex: 0 0 auto;
  min-width: 0;
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 12px;
}
.video-wall-hint {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.video-wall-fullscreen {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  gap: 6px;
  height: 32px;
  padding: 0 13px;
  color: #eefbff;
  background: linear-gradient(135deg, #13658b, #168fbd);
  border: 1px solid #3aa5d0;
  border-radius: 7px;
  box-shadow: 0 2px 9px #08304755;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background .16s ease, border-color .16s ease, box-shadow .16s ease, transform .16s ease;
}
.video-wall-fullscreen svg { width: 15px; height: 15px; flex: none; }
.video-wall-fullscreen:hover:not(:disabled) {
  background: linear-gradient(135deg, #1678a2, #1ba5cf);
  border-color: #67dcf4;
  box-shadow: 0 3px 13px #168fbd66;
  transform: translateY(-1px);
}
.video-wall-fullscreen:disabled { opacity: .5; cursor: not-allowed; }
.video-wall-fullscreen:focus-visible { outline: 2px solid #8eeeff; outline-offset: 2px; }

#app .global-live-cruise .video-wall-panel.wall-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 4400;
  width: 100vw;
  height: 100dvh;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: #03121e;
  box-shadow: none;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
#app .global-live-cruise .video-wall-panel.wall-fullscreen .video-wall-title {
  flex: 0 0 64px;
  height: 64px;
  box-sizing: border-box;
  padding: 0 22px;
  gap: 18px;
  justify-content: flex-start;
  color: #eaf9ff;
  background: linear-gradient(90deg, #072a42 0%, #0a344d 48%, #061f33 100%);
  border-bottom: 1px solid #1e536e;
  box-shadow: 0 6px 20px #00101966;
}
.wall-toolbar-heading { display: flex; align-items: center; gap: 12px; min-width: 0; flex: none; }
.wall-toolbar-title {
  margin: 0;
  color: #effbff;
  font-size: 20px;
  font-weight: 650;
  letter-spacing: 1.5px;
  line-height: 1;
  white-space: nowrap;
}
.wall-toolbar-live {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px 3px 8px;
  color: #7fdfee;
  background: #0a3a50;
  border: 1px solid #1c5f7b;
  border-radius: 999px;
  font-size: 12px;
  font-style: normal;
  font-weight: 500;
  line-height: 1.4;
  white-space: nowrap;
}
.wall-toolbar-live::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #3ddc97;
  box-shadow: 0 0 8px #3ddc97cc;
}
.video-wall-title { position: relative; }
.wall-page-sizes {
  position: absolute;
  top: 50%;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  padding: 4px;
  background: rgb(6 32 51 / 50%);
  border: 1px solid #1d5068;
  border-radius: 9px;
  flex: none;
  transform: translate(-50%, -50%);
}
.wall-page-size {
  height: 30px;
  padding: 0 12px;
  color: #a7c9d8;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: color .16s ease, background .16s ease, border-color .16s ease, box-shadow .16s ease;
}
.wall-page-size:hover { color: #ecfbff; background: #12445c; }
.wall-page-size.active {
  color: #fff;
  font-weight: 600;
  background: linear-gradient(135deg, #137fa6, #18abc6);
  border-color: #4dc9df;
  box-shadow: 0 2px 10px #0b90b055;
}
.wall-page-size:focus-visible { outline: 2px solid #66e0f6; outline-offset: 1px; }
.wall-toolbar-pager {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex: none;
  color: #a4c9d9;
  font-size: 13px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.wall-toolbar-pager button {
  width: 30px;
  height: 30px;
  padding: 0;
  display: grid;
  place-items: center;
  color: #c7eefb;
  background: #0a3045;
  border: 1px solid #205b75;
  border-radius: 6px;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
  transition: color .16s ease, background .16s ease, border-color .16s ease;
}
.wall-toolbar-pager button:hover:not(:disabled) { color: #fff; background: #125069; border-color: #4dc9df; }
.wall-toolbar-pager button:disabled { opacity: .32; cursor: not-allowed; }
.wall-toolbar-pager button:focus-visible { outline: 2px solid #66e0f6; outline-offset: 2px; }
.wall-toolbar-page { display: inline-flex; align-items: center; gap: 4px; font-style: normal; }
.wall-toolbar-page strong { color: #f0fcff; font-size: 14px; font-weight: 600; }
.wall-exit {
  flex: none;
  height: 34px;
  margin-left: 8px;
  padding: 0 16px;
  color: #d6eff9;
  background: #0b2c3f;
  border: 1px solid #2a637c;
  border-radius: 7px;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: color .16s ease, background .16s ease, border-color .16s ease;
}
.wall-exit:hover { color: #fff; background: #16465e; border-color: #56c1da; }
.wall-exit:focus-visible { outline: 2px solid #67dff4; outline-offset: 2px; }

.video-wall.wall-grid {
  min-height: 0;
  padding: 10px;
  gap: 8px;
  overflow: hidden;
  grid-auto-rows: minmax(0, 1fr);
  background: radial-gradient(ellipse at 50% 0%, #0a3248 0%, #04131f 68%);
}
.video-wall.wall-grid .video-screen {
  min-height: 0;
  height: auto;
  border: 1px solid #18445c;
  border-radius: 8px;
  background: #020c15;
  box-shadow: 0 2px 10px #0006;
  transform: none;
}
.video-wall.wall-grid .video-screen:hover,
.video-wall.wall-grid .video-screen:focus-visible {
  z-index: 2;
  border-color: #54d8f2;
  box-shadow: 0 0 0 1px #54d8f2a6, 0 8px 26px #000b;
  transform: none;
}
.video-wall.wall-grid .video-screen.active { border-color: #2fb4d2; box-shadow: 0 0 0 1px #2fb4d266; }
.video-wall.wall-grid .video-screen video,
.video-wall.wall-grid .video-screen iframe { object-fit: contain; background: #01070c; }
.video-wall.wall-grid .video-screen.wall-offpage { display: none; }
.wall-empty-slot {
  min-height: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  color: #5f8ca0;
  background: radial-gradient(ellipse at center, #08263a 0%, #041826 76%);
  border: 1px dashed #1d465c;
  border-radius: 8px;
  font-size: 13px;
  letter-spacing: .5px;
}
.wall-empty-slot i {
  position: relative;
  width: 34px;
  height: 22px;
  display: block;
  border: 1.5px solid #2b5a71;
  border-radius: 4px;
}
.wall-empty-slot i::before {
  position: absolute;
  inset: 4px 6px;
  border-top: 1.5px solid #2b5a71;
  border-bottom: 1.5px solid #2b5a71;
  content: '';
}
@media (max-width: 1180px) { .video-wall-tools .video-wall-hint { display: none; } }
@media (max-width: 1000px) {
  #app .global-live-cruise .video-wall-panel.wall-fullscreen .video-wall-title { gap: 10px; padding-inline: 12px; }
  .wall-toolbar-live { display: none; }
  .wall-page-sizes { margin-left: 0; }
  .wall-page-size { padding-inline: 8px; }
}
@media (prefers-reduced-motion: reduce) {
  .video-wall-fullscreen, .wall-page-size, .wall-toolbar-pager button, .wall-exit { transition: none; }
}
</style>
