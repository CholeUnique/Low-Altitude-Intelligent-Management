<script setup lang="ts">
import { Aim, ArrowDown, Calendar, Clock, Close, Delete, Document, EditPen, Files, InfoFilled, MapLocation, Picture, Plus, Refresh, VideoPause, VideoPlay } from '@element-plus/icons-vue'
import WorkbenchRequiredMark from '@/workspace-components/shared/WorkbenchRequiredMark.vue'
import { cgcs2000Coordinate } from '@/utils/location-coordinate'
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getGovernanceTaskGeometry, type TaskGeometryFeatureCollection } from '@/api/governance-task'
import TaskRangeMap from '@/components/TaskRangeMap.vue'
import WorkbenchHeader from '@/workspace-components/shared/WorkbenchHeader.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import { useUserStore } from '@/stores/user'
import { monitorDetail, monitorRange, updateMonitorNodes, setMonitorStatus, fetchMonitor, deleteMonitor, type MonitorNode } from '@/api/monitor'
import MonitorPhotos from './MonitorPhotos.vue'
import { geometryLocation } from '@/utils/geometry-location'
import { workspaceReturnPath } from '@/utils/workspace-navigation'
import { firstAccessiblePath } from '@/utils/access-control'
import { defaultMonitorNodes, nextMonitorNodeName } from '@/utils/monitor-node-defaults'
import { monitorErrorMessage, monitorNodeTime } from '@/utils/monitor-time'
import { isMonitorScene, monitorSceneName, monitorWorkbenchTitle, type MonitorSceneCode } from '@/utils/monitor-scene'
import { listEnabledMapServices, type MapServiceItem } from '@/api/map-service'
import { topicRole } from '@/utils/geographic-topic'
import { topicImages, topicImageLabel, type TopicImage } from '@/utils/topic-imagery'
import { applyMapPeriodNames, loadMapPeriodNames } from '@/utils/map-service-periods'

const props = defineProps<{ taskId: string; taskName?: string; deptId?: string; sceneCode?: string }>()
const emit = defineEmits<{ location: [{ taskId: string; taskName: string; geometry?: TaskGeometryFeatureCollection }] }>()
const router = useRouter()
const route = useRoute()
const user = useUserStore()
function returnToPrevious() {
  const fallback = user.hasPermission('task-todo') ? '/tasks/todo' : firstAccessiblePath(user.hasPermission)
  void router.push(workspaceReturnPath(route.query.returnTo, fallback))
}
const geometry = ref<TaskGeometryFeatureCollection>({ type: 'FeatureCollection', features: [] })
const imageryServices = ref<MapServiceItem[]>([]), imageryId = ref(''), imageryOpen = ref(false), imageryLoading = ref(false), imageryError = ref('')
const expandedImageryIds = ref<string[]>([])
const imageryControl = ref<HTMLElement>()
const imageryOptions = computed(() => topicImages(imageryServices.value))
const selectedImagery = computed<TopicImage | undefined>(() => imageryOptions.value.find(item => String(item.id) === imageryId.value))
const imageryLabel = topicImageLabel
const hasGroupMembers = (item: TopicImage) => Boolean(item.periodServices?.length)
const isImageryExpanded = (id: string) => expandedImageryIds.value.includes(id)
function toggleImageryGroup(id: string) {
  expandedImageryIds.value = isImageryExpanded(id) ? expandedImageryIds.value.filter(value => value !== id) : [...expandedImageryIds.value, id]
}
const error = ref(''), loading = ref(false), busy = ref(false), editing = ref(false)
const deleteOpen = ref(false)
const original = ref<MonitorNode[]>([])
const taskInfo = ref<{ taskNo?: string; name: string }>()
const fitRequest = ref(0)
const nodeList = ref<HTMLElement>()
const center = computed(() => {
  const location = geometryLocation(geometry.value)
  return location && cgcs2000Coordinate(location.lng, location.lat)
})
const photoCount = computed(() => original.value.reduce((sum, node) => sum + (Number(node.fetchCount) || 0), 0))
const nodes = ref<Array<{ id?: string | number; name: string; time: string }>>([])
/** 当前场景编码：只接受监测类场景，其余编码不读取监测范围、不套用默认节点。 */
const monitorSceneCode = (): MonitorSceneCode | undefined => {
  const code = props.sceneCode
  if (!code || !isMonitorScene(code)) return undefined
  return code.trim().toUpperCase() as MonitorSceneCode
}
const paused = computed(() => original.value.length > 0 && original.value.every(node => node.fetchStatus === 'PAUSED'))
const invalidInterval = computed(() => {
  const dates = nodes.value.map(node => node.time ? new Date(node.time).getTime() : NaN)
  return dates.some((date, index) => index > 0 && Number.isFinite(date) && Number.isFinite(dates[index - 1]) && date - dates[index - 1]! <= 7 * 86400000)
})
async function addNode() {
  nodes.value.push({ name: nextMonitorNodeName(props.sceneCode, nodes.value.length), time: '' })
  await nextTick()
  nodeList.value?.querySelector<HTMLInputElement>('.edit-node:last-child input')?.focus()
}
async function load() {
  loading.value = true; error.value = ''
  try {
    const [task, range] = await Promise.all([monitorDetail(props.taskId), getGovernanceTaskGeometry(props.taskId, undefined, false, props.deptId).catch(() => ({ type: 'FeatureCollection' as const, features: [] }))])
    taskInfo.value = { taskNo: task.taskNo, name: task.name }
    geometry.value = range; original.value = task.monitorNodes || []
    // 复垦与供后共用监测范围读取：范围对象按各自 sceneCode 校验，避免串用另一个专题的地块。
    const sceneCode = monitorSceneCode()
    if (!range.features.length && task.topicObjectId != null && sceneCode) {
      try { geometry.value = (await monitorRange(task.topicObjectId, props.deptId, sceneCode)).geometry }
      catch (reason) { error.value = reason instanceof Error ? `监测范围读取失败：${reason.message}` : '监测范围读取失败。' }
    }
    nodes.value = original.value.length ? original.value.map(node => ({ id: node.id, name: node.nodeName, time: node.nodeTime || '' })) : (sceneCode ? defaultMonitorNodes(sceneCode) : [])
    editing.value = false
  }
  catch (e) { error.value = e instanceof Error ? e.message : '监测范围读取失败' }
  finally {
    loading.value = false
    emit('location', { taskId: props.taskId, taskName: props.taskName || '', geometry: geometry.value })
  }
}
/** 清单只保留影像地图服务；叠加不改变监测范围或节点数据。 */
async function loadImagery() {
  imageryLoading.value = true; imageryError.value = ''
  try {
    const [items, periodNames] = await Promise.all([listEnabledMapServices(props.deptId), loadMapPeriodNames()])
    imageryServices.value = applyMapPeriodNames(items.filter(item => topicRole(item, []) === 'imagery'), periodNames)
  } catch (reason) { imageryError.value = reason instanceof Error ? reason.message : '监管影像读取失败' }
  finally { imageryLoading.value = false }
}
function chooseImagery(id: string) {
  imageryId.value = id
  imageryOpen.value = false
}
function closeImagery(event: PointerEvent) {
  if (imageryOpen.value && !imageryControl.value?.contains(event.target as Node)) imageryOpen.value = false
}
async function action(run: () => Promise<unknown>) {
  busy.value = true; error.value = ''
  try { await run(); await load() } catch (e) { error.value = monitorErrorMessage(e, '操作失败') } finally { busy.value = false }
}
async function save() {
  if (!nodes.value.length || nodes.value.some(node => !node.name.trim() || !monitorNodeTime(node.time)) || invalidInterval.value) { error.value = '请填写有效的节点名称与时间，相邻节点间隔须超过 7 天。'; return }
  const changed = nodes.value.some(node => node.id && original.value.some(old => String(old.id) === String(node.id) && monitorNodeTime(old.nodeTime) !== monitorNodeTime(node.time)))
  if (changed && !window.confirm('修改节点时间将清除该节点已关联照片并按新时间重新拉取，确定保存吗？')) return
  await action(() => updateMonitorNodes(props.taskId, nodes.value.map(node => ({ ...(node.id ? { id: node.id } : {}), name: node.name.trim(), nodeTime: monitorNodeTime(node.time)! }))))
}
function remove() {
  if (busy.value || loading.value) return
  deleteOpen.value = true
}
async function confirmRemove() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await deleteMonitor(props.taskId)
    deleteOpen.value = false
    await router.push('/tasks/list')
  } catch (e) {
    deleteOpen.value = false
    error.value = e instanceof Error ? e.message : '删除失败'
  } finally {
    busy.value = false
  }
}
const labels: Record<string, string> = { PENDING: '未到期', DUE: '待拉取', FETCHED: '已拉取', NO_DATA: '暂无照片', PAUSED: '已暂停' }
onMounted(() => {
  void load()
  void loadImagery()
  if (typeof document !== 'undefined') document.addEventListener('pointerdown', closeImagery)
})
onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.removeEventListener('pointerdown', closeImagery)
})
</script>

<template>
  <div class="supply-monitor">
    <WorkbenchHeader :title="monitorWorkbenchTitle(sceneCode)" :task-name="taskName" :user-id="String(user.currentUser?.id || '')" back-label="返回" @back="returnToPrevious" />
    <StatusConfirmDialog :open="deleteOpen" action="delete" subject="监测任务" :target="taskName || taskId"
      description="确认后该监测任务将被删除，节点及照片关联将随之移除。"
      :busy="busy" @cancel="deleteOpen=false" @confirm="confirmRemove" />
    <main>
      <section class="summary card" aria-label="监测任务摘要">
        <div class="task-info">
          <span class="task-icon"><Document aria-hidden="true" /></span>
          <div>
            <h1 :title="taskName || taskInfo?.name">{{ taskName || taskInfo?.name || '监测任务' }}</h1>
            <span>{{ taskInfo?.taskNo ? '任务编号' : '任务 ID' }}　{{ taskInfo?.taskNo || taskId }}</span>
          </div>
        </div>
        <div class="scene">
          <span>业务场景</span>
          <b>{{ monitorSceneName(sceneCode) || '专题监测' }}</b>
        </div>
        <div class="metric">
          <span><Calendar aria-hidden="true" />监测节点</span>
          <strong>{{ !taskInfo ? '—' : original.length }} <small>个</small></strong>
        </div>
        <div class="metric">
          <span><Picture aria-hidden="true" />关联照片</span>
          <strong>{{ !taskInfo ? '—' : photoCount }} <small>张</small></strong>
        </div>
      </section>

      <div class="layout">
        <section class="card map-card">
          <div class="card-head">
            <h2><MapLocation aria-hidden="true" />监测范围</h2>
            <span v-if="selectedImagery" class="active-layer" :title="imageryLabel(selectedImagery)">{{ imageryLabel(selectedImagery) }}</span>
            <div ref="imageryControl" class="imagery-control" @keydown.esc.stop="imageryOpen=false">
              <button type="button" class="control imagery-toggle" :class="{ active: selectedImagery || imageryOpen }"
                :aria-expanded="imageryOpen" aria-controls="monitor-imagery-list"
                :aria-label="selectedImagery ? `叠加监管影像，当前为${selectedImagery.name}` : '叠加监管影像'"
                @click="imageryOpen=!imageryOpen">
                <Files aria-hidden="true" />叠加监管影像<ArrowDown aria-hidden="true" />
              </button>
              <section v-if="imageryOpen" id="monitor-imagery-list" class="imagery-menu" aria-label="叠加监管影像">
                <header>
                  <b>监管影像</b>
                  <button type="button" aria-label="关闭影像选择" @click="imageryOpen=false"><Close /></button>
                </header>
                <p v-if="imageryLoading">正在读取监管影像…</p>
                <p v-else-if="imageryError" role="alert">{{ imageryError }}</p>
                <p v-else-if="!imageryServices.length">暂无可用监管影像。</p>
                <template v-else>
                  <div v-for="option in imageryOptions" :key="option.id" class="imagery-option" :class="{ picked: String(option.id)===imageryId }">
                    <label :title="option.name">
                      <input type="radio" name="monitor-imagery" :checked="String(option.id)===imageryId" @change="chooseImagery(String(option.id))" />
                      <span>{{ imageryLabel(option) }}</span>
                    </label>
                    <button v-if="hasGroupMembers(option)" type="button" class="imagery-group-toggle"
                      :aria-expanded="isImageryExpanded(String(option.id))"
                      :aria-label="`${isImageryExpanded(String(option.id))?'收起':'展开'}${imageryLabel(option)}的成员影像`"
                      @click="toggleImageryGroup(String(option.id))">
                      {{ isImageryExpanded(String(option.id)) ? '收起' : '展开' }}<ArrowDown aria-hidden="true" />
                    </button>
                    <ul v-if="hasGroupMembers(option) && isImageryExpanded(String(option.id))" class="imagery-members"
                      :aria-label="`${imageryLabel(option)}包含的影像`">
                      <li v-for="member in option.periodServices || []" :key="member.id">{{ member.name }}</li>
                    </ul>
                  </div>
                  <button v-if="imageryId" type="button" class="clear-imagery" @click="chooseImagery('')">取消叠加</button>
                </template>
              </section>
            </div>
          </div>
          <div class="map-frame">
            <TaskRangeMap v-if="geometry.features.length" :geo-json="geometry" :fit-request="fitRequest" show-dom-imagery
              :imagery-service="selectedImagery" show-scale :show-zoom-controls="false" />
            <div v-else class="empty-state">
              <MapLocation aria-hidden="true" />{{ loading ? '正在读取监测范围…' : '暂无监测范围' }}
            </div>
          </div>
          <div class="map-caption">
            <span><i aria-hidden="true"></i>监测范围</span>
            <button v-if="center" type="button" title="定位完整监测范围（CGCS2000 经纬度）" @click="fitRequest++">
              <Aim aria-hidden="true" />范围中心 <b>{{ center.lng.toFixed(6) }}°</b> / <b>{{ center.lat.toFixed(6) }}°</b>
            </button>
          </div>
        </section>

        <section class="card nodes" :aria-busy="loading || busy">
          <div class="card-head">
            <h2><Clock aria-hidden="true" />{{ editing ? '编辑监测节点' : '监测时间节点' }}</h2>
            <button v-if="!editing" type="button" class="control primary" :disabled="busy || loading" @click="editing = true">
              <EditPen aria-hidden="true" />编辑节点
            </button>
            <button v-else type="button" class="control" :disabled="busy" @click="addNode">
              <Plus aria-hidden="true" />添加节点
            </button>
          </div>
          <div v-if="!editing" class="actions">
            <button type="button" class="control" :disabled="busy || loading || !original.length"
              @click="action(() => setMonitorStatus(taskId, paused ? 'RESUME' : 'PAUSE'))">
              <component :is="paused ? VideoPlay : VideoPause" aria-hidden="true" />{{ paused ? '恢复监测' : '暂停监测' }}
            </button>
            <button type="button" class="control" :disabled="busy || loading || paused || !original.length" @click="action(() => fetchMonitor(taskId))">
              <Refresh aria-hidden="true" />手动补拉
            </button>
            <button type="button" class="control danger" :disabled="busy || loading" @click="remove">
              <Delete aria-hidden="true" />删除任务
            </button>
          </div>
          <p v-else class="edit-tip" :class="{ error: invalidInterval }">
            <InfoFilled aria-hidden="true" />请按时间先后设置节点，相邻节点间隔须超过 7 天。
          </p>
          <p v-if="error" class="error" role="alert">{{ error }}</p>

          <div ref="nodeList" class="nodes-content" tabindex="0" aria-label="监测节点及照片列表">
            <template v-if="editing">
              <div v-for="(node, index) in nodes" :key="node.id || `new-${index}`" class="edit-node">
                <div class="node-head">
                  <b>第 {{ index + 1 }} 期</b>
                  <button type="button" class="danger" :disabled="busy || nodes.length <= 1"
                    :aria-label="`移除第 ${index + 1} 期`" @click="nodes.splice(index, 1)">移除</button>
                </div>
                <label>
                  <span><WorkbenchRequiredMark />节点名称</span>
                  <input v-model.trim="node.name" :aria-label="`第 ${index + 1} 个节点名称`" maxlength="40" required :disabled="busy" />
                </label>
                <div class="date-field">
                  <span><WorkbenchRequiredMark />监测时间</span>
                  <SpotDateTimePicker v-model="node.time" :aria-label="`第 ${index + 1} 个节点时间`" required :disabled="busy" />
                </div>
              </div>
            </template>
            <div v-else-if="loading" class="empty-state" role="status">正在读取监测节点…</div>
            <div v-else-if="!original.length && !error" class="empty-state">
              <Calendar aria-hidden="true" />
              <b>暂无监测节点</b>
              <span>添加时间节点后，可按期查看监测照片。</span>
              <button type="button" class="control" @click="editing = true"><Plus aria-hidden="true" />添加节点</button>
            </div>
            <div v-else class="timeline">
              <article v-for="(node, index) in original" :key="node.id" class="monitor-node" :class="`status-${node.fetchStatus}`">
                <div class="timeline-marker" aria-hidden="true"></div>
                <div class="node-card">
                  <div class="node-head">
                    <span class="period">第 {{ index + 1 }} 期</span>
                    <h3>{{ node.nodeName }}</h3>
                    <span class="status">{{ labels[node.fetchStatus] || node.fetchStatus }}</span>
                  </div>
                  <div class="node-meta">
                    <span><Clock aria-hidden="true" />{{ node.nodeTime?.replace('T', ' ') || '未设置时间' }}</span>
                    <span><Picture aria-hidden="true" />{{ node.fetchCount || 0 }} 张照片</span>
                  </div>
                  <p v-if="node.fetchRemark && !node.photos?.length" class="remark">{{ node.fetchRemark }}</p>
                  <MonitorPhotos v-if="node.photos?.length" :photos="node.photos" :token="user.token" />
                </div>
              </article>
            </div>
          </div>
          <div v-if="editing" class="edit-actions">
            <button type="button" class="control" :disabled="busy" @click="load">取消</button>
            <button type="button" class="control primary" :disabled="busy" @click="save">{{ busy ? '正在保存…' : '保存修改' }}</button>
          </div>
          <div v-else class="data-note">
            <InfoFilled aria-hidden="true" />系统按监测时间和范围自动匹配已入库的无人机照片。
          </div>
        </section>
      </div>
    </main>
  </div>
</template>

<style scoped lang="scss">
.supply-monitor {
  --ink: #15374e;
  --muted: #587285;
  --line: #dce7ee;
  --accent: #087d9e;
  --tint: #e9f6fa;
  --gap: var(--ui-panel-gap, 10px);
  height: 100%;
  display: flex;
  flex-direction: column;
  background: #edf3f7;
  color: var(--ink);
  font-size: 13px;
}
main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--gap);
  min-height: 0;
  padding: var(--gap);
  color-scheme: light;
  font-variant-numeric: tabular-nums;
  svg { flex: none; width: 16px; height: 16px; }
  button:focus-visible, .nodes-content:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
}
.card {
  min-width: 0;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: white;
  box-shadow: 0 2px 6px #193b5010;
}
.summary {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(225px, 1fr) repeat(2, minmax(130px, .6fr));
  align-items: center;
  min-height: var(--ui-metric-height, 77px);
  padding: 12px 0;
  color: var(--muted);
  font-size: 12px;
  background: linear-gradient(110deg, #f3fbfe, #fff 37%);
  > div { min-width: 0; padding-inline: clamp(16px, 2vw, 38px); }
  > div + div { border-left: 1px solid var(--line); }
  h1, b, strong { margin: 0; color: var(--ink); }
}
.task-info {
  display: flex;
  align-items: center;
  gap: 13px;
  > div { min-width: 0; overflow-wrap: anywhere; }
  h1 { font-size: 17px; line-height: 24px; margin-bottom: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}
.task-icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 12px;
  background: #d9f1f7;
  color: var(--accent);
  svg { width: 24px; height: 24px; }
}
.scene, .metric {
  display: grid;
  gap: 4px;
  > span { display: flex; align-items: center; gap: 6px; }
  b { line-height: 26px; font-size: 15px; }
  strong { font-size: 24px; line-height: 26px; color: var(--accent); }
  small { font-size: 12px; font-weight: 400; color: var(--muted); }
}
.layout {
  display: grid;
  grid-template-columns: minmax(480px, 1.6fr) minmax(420px, 1fr);
  grid-template-rows: minmax(0, 1fr);
  flex: 1;
  min-height: 0;
  gap: var(--gap);
}
.map-card, .nodes { display: flex; flex-direction: column; min-height: 0; }
.card-head, .actions, .edit-actions, .node-head, .map-caption, .node-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}
.card-head {
  min-height: 56px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--line);
  h2 { display: flex; align-items: center; gap: 8px; margin: 0 auto 0 0; font-size: 16px; white-space: nowrap; }
  h2 svg { color: var(--accent); width: 19px; height: 19px; }
}
.control, .edit-node button, .imagery-menu button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border: 1px solid #cbdde7;
  border-radius: 6px;
  background: #fff;
  color: #31536a;
  font-size: 13px;
  white-space: nowrap;
  &:enabled:hover, &.active { background: var(--tint); border-color: #86c7da; color: var(--accent); }
  &.primary { background: var(--accent); color: white; border-color: var(--accent); }
  &.primary:enabled:hover { background: #066782; border-color: #066782; color: white; }
  &.danger { color: #bb3c45; border-color: transparent; background: transparent; }
  &.danger:enabled:hover { color: #ad2933; border-color: #f6c3c6; background: #fff2f2; }
  &:disabled { opacity: .5; cursor: not-allowed; }
}
.active-layer { min-width: 0; color: var(--accent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.imagery-control { position: relative; }
.imagery-toggle svg:last-child, .imagery-group-toggle svg { width: 12px; }
button[aria-expanded="true"] > svg:last-child { transform: rotate(180deg); }
.imagery-menu {
  position: absolute;
  z-index: 5;
  top: calc(100% + 8px);
  right: 0;
  width: min(340px, 82vw);
  max-height: min(355px, 50vh);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: white;
  box-shadow: 0 12px 32px #102e4540;
  header { display: flex; align-items: center; justify-content: space-between; padding: 0 0 6px 8px; border-bottom: 1px solid var(--line); }
  button { height: 28px; padding: 0 6px; border-color: transparent; color: var(--accent); }
  p { margin: 12px 8px; color: var(--muted); }
  .clear-imagery { width: 100%; background: #f2f8fa; margin-top: 6px; }
}
.imagery-option {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  border-radius: 6px;
  margin-top: 4px;
  overflow-wrap: anywhere;
  label { display: flex; gap: 8px; flex: 1; min-width: 0; align-items: center; cursor: pointer; padding: 9px; }
  input { flex: none; accent-color: var(--accent); margin: 0; }
  &:hover { background: #f4f8fb; }
  &.picked { background: var(--tint); color: var(--accent); }
  .imagery-members { flex-basis: 100%; line-height: 1.8; margin: 0 8px 8px 0; padding-left: 42px; font-size: 12px; color: var(--muted); }
}
.map-frame {
  flex: 1;
  min-height: 0;
  isolation: isolate;
  background: #f2f7fa;
  margin: var(--gap) var(--gap) 0;
  border-radius: 8px;
  overflow: hidden;
  :deep(.task-range-map) { min-height: 0; }
}
.map-caption {
  justify-content: space-between;
  flex-wrap: wrap;
  padding: 11px 16px;
  font-size: 12px;
  color: var(--muted);
  span, button { display: inline-flex; align-items: center; gap: 7px; }
  button {
    border: 0;
    background: transparent;
    padding: 0;
    color: var(--accent);
    &:hover b { text-decoration: underline; text-underline-offset: 3px; }
  }
  i { width: 22px; height: 12px; border: 2px dashed #0daabc; background: #d0f7fa; }
  b { font-weight: 500; color: var(--ink); }
}
.nodes { container-type: inline-size; }
.actions, .edit-tip, .edit-actions, .data-note {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  padding: 10px 16px;
  gap: 8px;
  margin: 0;
}
.actions, .edit-tip { border-bottom: 1px solid var(--line); }
.actions .danger { margin-left: auto; }
.edit-tip, .data-note {
  font-size: 12px;
  color: var(--muted);
  flex-wrap: nowrap;
  line-height: 1.6;
  svg { color: #5598ae; }
}
.edit-actions, .data-note { border-top: 1px solid var(--line); }
.edit-actions { justify-content: flex-end; button { min-width: 80px; } }
.error {
  font-size: 13px;
  margin: 0;
  padding: 10px 16px;
  overflow-wrap: anywhere;
  background: #fff3f2;
  color: #ae303a;
  svg { color: inherit; }
}
.nodes-content {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  background: #f7fafc;
  /* 左侧时间线与右侧工具球各留一列，滚动时也不挡住照片、状态或编辑控件。 */
  padding: 14px 44px 14px 16px;
  scrollbar-width: thin;
  scrollbar-color: #bed1dc transparent;
}
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-height: 100%;
  padding: 36px 12px;
  gap: 10px;
  color: var(--muted);
  svg { color: #579db2; width: 34px; height: 34px; }
  b { color: var(--ink); font-size: 15px; }
  .control svg { width: 15px; height: 15px; }
}
.monitor-node {
  --state: #5e7080;
  --wash: #eef2f6;
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr);
  gap: 12px;
  &.status-FETCHED { --state: #097863; --wash: #e1f6ee; }
  &.status-DUE { --state: #146aa9; --wash: #e6f3ff; }
  &.status-NO_DATA { --state: #96610b; --wash: #fff3da; }
  &.status-PAUSED { --state: #7957a0; --wash: #f2ecfa; }
  &:not(:last-child) { padding-bottom: var(--gap); }
}
.timeline-marker {
  position: relative;
  &::before, &::after { content: ''; position: absolute; }
  &::before { inset: 26px 6px calc(-26px - var(--gap)); background: #d5e4ec; }
  &::after { top: 21px; left: 2px; width: 6px; height: 6px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 0 1px var(--state); background: var(--state); }
}
.monitor-node:last-child .timeline-marker::before { display: none; }
.node-card, .edit-node {
  background: white;
  border-radius: 9px;
  border: 1px solid var(--line);
  padding: 13px 15px;
  overflow-wrap: anywhere;
}
.node-head {
  h3 { line-height: 1.5; font-size: 15px; margin: 0; min-width: 0; }
  .period { color: var(--accent); font-weight: 600; white-space: nowrap; }
  .status { flex: none; margin-left: auto; padding: 3px 9px; border-radius: 5px; font-size: 12px; color: var(--state); background: var(--wash); }
}
.node-meta {
  flex-wrap: wrap;
  margin-top: 8px;
  color: var(--muted);
  font-size: 12px;
  gap: 6px 18px;
  span { display: inline-flex; gap: 5px; align-items: center; }
  svg { width: 14px; height: 14px; }
}
.remark { color: var(--muted); margin: 10px 0 0; line-height: 1.6; font-size: 12px; }

/* 照片组件也在深色专题页中使用，浅色分页只作用于监测记录。 */
.node-card {
  --ui-muted: var(--muted);
  --ui-body: var(--ink);
  :deep(.photo) { color: var(--muted); border-radius: 6px; text-align: center; }
  :deep(.thumbnail) { border-radius: 6px; color: var(--muted); height: 82px; }
  :deep(.photo:hover .thumbnail) { outline: 2px solid #159abd; }
  :deep(.photo small) { white-space: normal; line-height: 16px; }
  :deep(.photo-pages) { color: var(--muted); font-size: 12px; flex-wrap: wrap; gap: 8px; }
  :deep(.photo-pages span) { flex: auto; min-width: max-content; }
  :deep(.photo-page-actions) { gap: 6px; }
  :deep(.photo-pages button) { background: white; color: var(--accent); border-color: #cbdde7; padding: 4px 8px; font-size: 12px; }
  :deep(.photo-pages button:enabled:hover) { background: var(--tint); border-color: #86c7da; }
}
.edit-node {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(195px, 1.1fr);
  gap: 7px 12px;
  padding-top: 8px;
  & + & { margin-top: var(--gap); }
  .node-head { grid-column: 1 / -1; justify-content: space-between; color: var(--accent); }
  .danger { height: 28px; padding: 0 4px; font-size: 12px; }
  label, .date-field { min-width: 0; display: grid; gap: 6px; color: var(--muted); }
  input, :deep(.spot-datetime__input) {
    height: 36px;
    min-width: 0;
    padding: 0 9px;
    color: var(--ink);
    background: white;
    border: 1px solid #c5d7e2;
    border-radius: 6px;
    font-size: 13px;
    gap: 4px;
    &:focus, &.open { outline: none; border-color: #1498bb; box-shadow: 0 0 0 3px #1498bb18; }
  }
  :deep(.spot-datetime__input > span:nth-child(2)) { font-size: 13px; }
  :deep(.spot-datetime__clock), :deep(.spot-datetime__input.empty), :deep(.spot-datetime__input i) { color: var(--muted); }
}
@media (max-width: 1450px) {
  .layout { grid-template-columns: minmax(480px, 1.45fr) minmax(450px, 1fr); }
}
@media (max-width: 990px), (max-height: 600px) {
  main { display: block; overflow: auto; }
  .summary { margin-bottom: var(--gap); }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto; }
  .map-frame { flex: none; height: clamp(280px, 48vh, 480px); }
  .nodes-content { overflow: visible; }
}
@media (max-width: 790px) {
  .summary { grid-template-columns: minmax(0, 1fr) repeat(2, auto); gap: 12px 0; }
  .task-info { grid-column: 1 / -1; }
  .summary .scene { border-left: none; }
  .summary > div { padding-inline: 10px; }
  .scene b { font-size: 13px; line-height: 20px; }
  .metric strong { font-size: 20px; }
  .active-layer { display: none; }
}
@container (max-width: 460px) {
  .actions { padding: 10px; gap: 5px; }
  .nodes-content { padding: 10px 48px 10px 10px; }
  .actions .control { padding: 0 6px; font-size: 12px; }
  .monitor-node { gap: 7px; }
  .node-card { padding: 10px; }
  .edit-node { grid-template-columns: minmax(0, 1fr); }
  .node-card :deep(.photo-pages .page-record-count) { flex-basis: 100%; }
}
@container (max-width: 360px) {
  .node-head { gap: 6px; flex-wrap: wrap; }
  .node-head h3 { flex: 1; }
  .node-head .status { padding-inline: 6px; }
  .monitor-node { grid-template-columns: minmax(0, 1fr); }
  .timeline-marker { display: none; }
}
@media (max-width: 440px) {
  .task-icon, .metric svg { display: none; }
  .task-info h1 { white-space: normal; }
  .card-head { padding: 9px 10px; }
  .card-head h2 { font-size: 14px; gap: 5px; }
  .map-caption { padding: 10px; }
}
</style>
