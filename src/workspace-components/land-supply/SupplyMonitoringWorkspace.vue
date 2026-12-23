<script setup lang="ts">
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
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
import { isMonitorScene, monitorWorkbenchTitle, type MonitorSceneCode } from '@/utils/monitor-scene'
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
const location = computed(() => geometryLocation(geometry.value))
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
async function load() {
  loading.value = true; error.value = ''
  try {
    const [task, range] = await Promise.all([monitorDetail(props.taskId), getGovernanceTaskGeometry(props.taskId, undefined, false, props.deptId).catch(() => ({ type: 'FeatureCollection' as const, features: [] }))])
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
      <div class="layout">
        <section class="card map-card"><div class="card-head"><div><h2>监测范围</h2></div><div class="map-head-tools"><div ref="imageryControl" class="imagery-control" @keydown.esc.stop="imageryOpen=false"><button type="button" class="imagery-toggle" :class="{active:!!selectedImagery}" :aria-expanded="imageryOpen" aria-controls="monitor-imagery-list" :aria-label="selectedImagery?`叠加监管影像，当前为${selectedImagery.name}`:'叠加监管影像'" @click="imageryOpen=!imageryOpen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/></svg><span>叠加监管影像</span><em v-if="selectedImagery" aria-hidden="true">1</em></button><section v-if="imageryOpen" id="monitor-imagery-list" class="imagery-menu" aria-label="叠加监管影像"><header><b>监管影像</b><button type="button" aria-label="关闭影像选择" @click="imageryOpen=false">×</button></header><p v-if="imageryLoading">正在读取监管影像…</p><p v-else-if="imageryError" role="alert">{{ imageryError }}</p><p v-else-if="!imageryServices.length">暂无可用监管影像。</p><template v-else><div v-for="option in imageryOptions" :key="option.id" class="imagery-option" :class="{picked:String(option.id)===imageryId}"><label :title="option.name"><input type="radio" name="monitor-imagery" :checked="String(option.id)===imageryId" @change="chooseImagery(String(option.id))"/><span>{{ imageryLabel(option) }}</span></label><button v-if="hasGroupMembers(option)" type="button" class="imagery-group-toggle" :aria-expanded="isImageryExpanded(String(option.id))" :aria-label="`${isImageryExpanded(String(option.id))?'收起':'展开'}${imageryLabel(option)}的成员影像`" @click="toggleImageryGroup(String(option.id))">{{ isImageryExpanded(String(option.id))?'收起':'展开' }}<span aria-hidden="true">⌄</span></button><ul v-if="hasGroupMembers(option) && isImageryExpanded(String(option.id))" class="imagery-members" :aria-label="`${imageryLabel(option)}包含的影像`"><li v-for="member in option.periodServices || []" :key="member.id">{{ member.name }}</li></ul></div><button v-if="imageryId" type="button" class="clear-imagery" @click="chooseImagery('')">取消叠加</button></template></section></div><span class="map-tag"><i></i>影像地图</span></div></div><div class="map-frame"><TaskRangeMap v-if="geometry.features.length" :geo-json="geometry" show-dom-imagery :imagery-service="selectedImagery" show-scale :show-zoom-controls="false" /><div v-else class="map-empty">{{ loading ? '正在读取监测范围…' : error || '该任务暂无监测范围' }}</div></div><div class="map-caption"><span><i></i>青色边界表示监测范围</span><span v-if="location">范围中心 {{ location.lng.toFixed(6) }}, {{ location.lat.toFixed(6) }}</span></div></section>
        <section class="card nodes"><div class="card-head"><div><h2>监测时间节点</h2><p>查看各期拉取状态及影像记录</p></div><span class="node-count">{{ original.length }} 个节点</span></div>
          <div class="summary"><div><span>监测节点</span><strong>{{ original.length }} <small>个</small></strong></div><div><span>关联照片</span><strong>{{ photoCount }} <small>张</small></strong></div><div><span>数据来源</span><b>无人机照片</b></div></div>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <div class="nodes-content" tabindex="0" aria-label="监测节点及照片列表">
          <template v-if="editing"><div class="section-title"><b>编辑监测节点</b><span>相邻时间须超过 7 天</span></div><div v-for="(node, index) in nodes" :key="node.id || `new-${index}`" class="node"><span class="node-index">{{ String(index + 1).padStart(2, '0') }}</span><label>节点名称<input v-model.trim="node.name" :aria-label="`第 ${index + 1} 个节点名称`" maxlength="40" /></label><label>监测时间<SpotDateTimePicker v-model="node.time" :aria-label="`第 ${index + 1} 个节点时间`" /></label><button type="button" class="text-button" :disabled="nodes.length <= 1" @click="nodes.splice(index, 1)">移除</button></div><p v-if="invalidInterval" class="error">节点时间须按顺序排列，且相邻节点间隔超过 7 天。</p><div class="actions"><button type="button" class="secondary" @click="nodes.push({ name: nextMonitorNodeName(sceneCode, nodes.length), time: '' })">＋ 添加节点</button><button type="button" class="primary" :disabled="busy" @click="save">保存修改</button><button type="button" class="secondary" :disabled="busy" @click="load">取消</button></div></template>
          <template v-else><div class="actions"><button type="button" class="primary" :disabled="busy || loading" @click="editing = true">编辑节点</button><button type="button" class="secondary" :disabled="busy || loading || !original.length" @click="action(() => setMonitorStatus(taskId, paused ? 'RESUME' : 'PAUSE'))">{{ paused ? '恢复监测' : '暂停监测' }}</button><button type="button" class="secondary" :disabled="busy || loading || paused || !original.length" @click="action(() => fetchMonitor(taskId))">手动补拉</button><button type="button" class="danger" :disabled="busy || loading" @click="remove">删除任务</button></div><div class="section-title"><b>监测记录</b><span>按节点查看各期照片</span></div><div v-if="loading" class="empty-state">正在读取监测节点…</div><div v-else-if="!original.length && !error" class="empty-state"><div class="empty-icon">◷</div><b>暂无监测节点</b><p>添加时间节点后，可按期查看监测影像。</p><button type="button" class="secondary" @click="editing = true">＋ 添加节点</button></div><div v-else class="timeline"><article v-for="(node, index) in original" :key="node.id" class="monitor-node"><div class="timeline-marker"><i></i></div><div class="node-card"><div class="node-head"><div><small>第 {{ index + 1 }} 期</small><h3>{{ node.nodeName }}</h3></div><span class="status" :class="`status-${node.fetchStatus}`">{{ labels[node.fetchStatus] || node.fetchStatus }}</span></div><div class="node-meta"><span>◷　{{ node.nodeTime?.replace('T', ' ') || '未设置时间' }}</span><span>▧　{{ node.fetchCount || 0 }} 张照片</span></div><p v-if="node.fetchRemark && !node.photos?.length" class="remark">{{ node.fetchRemark }}</p><MonitorPhotos v-if="node.photos?.length" :photos="node.photos" :token="user.token" /></div></article></div></template>
          </div><div class="data-note"><b>ⓘ</b><span>照片来自已入库的无人机素材，系统按节点时间自动匹配范围内的照片。</span></div>
        </section>
      </div>
    </main>
  </div>
</template>

<style scoped>
.supply-monitor{height:100%;display:flex;flex-direction:column;background:#eef3f7;color:#193b50}.supply-monitor main{flex:1;min-height:0;overflow:auto;padding:14px 18px 16px}.page-heading{display:flex;justify-content:space-between;align-items:center;gap:16px;max-width:1900px;margin:0 auto 20px}.page-heading h1{margin:3px 0 5px;font-size:22px;letter-spacing:.02em}.page-heading p{margin:0;color:#718b9b;font-size:13px}.page-heading .eyebrow{color:#178ba9;letter-spacing:.16em;font-size:10px;font-weight:700}.heading-status,.map-tag,.node-count{display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border:1px solid #cce8e3;border-radius:20px;background:#effaf7;color:#328b7d;font-size:12px;white-space:nowrap}.heading-status i,.map-tag i,.map-caption i{width:7px;height:7px;border-radius:50%;background:#31bca5}.heading-status.paused{color:#9c772c;background:#fff8e9;border-color:#f1e1bc}.heading-status.paused i{background:#d6a742}.layout{display:grid;grid-template-columns:minmax(480px,1.6fr) minmax(420px,1fr);gap:14px;max-width:1900px;min-height:calc(100% - 76px);margin:auto}.card{min-width:0;padding:20px;background:#fff;border:1px solid #dce7ed;border-radius:10px;box-shadow:0 4px 18px #183f5710}.card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}.card-head h2{margin:0 0 5px;font-size:16px}.map-card .card-head h2{margin:0}.card-head p{margin:0;color:#8ba0ad;font-size:12px}.map-tag{border-color:#d8e8ef;background:#f6fafc;color:#628294}.map-tag i{background:#24aace}.map-head-tools{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;min-width:0}.imagery-control{position:relative}.imagery-toggle{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border:1px solid #d3e3ea;border-radius:20px;background:#f7fbfc;color:#416f82;font:inherit;font-size:12px;white-space:nowrap;cursor:pointer;transition:background 160ms ease,border-color 160ms ease,color 160ms ease}.imagery-toggle:hover{border-color:#9fcbd8;background:#f0f9fb;color:#14738c}.imagery-toggle.active{border-color:#8bd0dd;background:#e9f8fa;color:#0d718a}.imagery-toggle svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.imagery-toggle em{display:grid;place-items:center;min-width:17px;height:17px;padding:0 4px;border-radius:9px;background:#168bad;color:#fff;font-style:normal;font-size:11px;line-height:1}.imagery-menu{position:absolute;z-index:720;top:calc(100% + 8px);right:0;width:min(300px,72vw);max-height:min(340px,55vh);overflow:auto;overscroll-behavior:contain;padding:10px;border:1px solid #d4e4ea;border-radius:10px;background:#fff;box-shadow:0 14px 34px #173f5626;color:#31586b;text-align:left}.imagery-menu header{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 4px 8px;border-bottom:1px solid #edf3f5}.imagery-menu header b{font-size:13px}.imagery-menu header button{padding:0 4px;border:0;background:transparent;color:#7a96a4;font-size:18px;line-height:1;cursor:pointer}.imagery-menu>p{margin:10px 4px;color:#8ba0ad;font-size:12px;line-height:1.5}.imagery-option{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px;padding:7px 6px;border-radius:6px}.imagery-option:hover{background:#f2f9fb}.imagery-option.picked{background:#e9f7fa;color:#0e6d85}.imagery-option>label{display:flex;align-items:flex-start;gap:8px;min-width:0;font-size:12px;line-height:1.5;cursor:pointer;overflow-wrap:anywhere}.imagery-option input{margin:2px 0 0;accent-color:#168bad}.imagery-group-toggle{display:inline-flex;align-items:center;gap:2px;padding:2px 4px;border:0;border-radius:4px;background:transparent;color:#3f8da3;font:inherit;font-size:11px;white-space:nowrap;cursor:pointer}.imagery-group-toggle:hover{background:#dff2f6;color:#0d718a}.imagery-group-toggle span{transition:transform 160ms ease}.imagery-group-toggle[aria-expanded=true] span{transform:rotate(180deg)}.imagery-members{grid-column:1/-1;display:grid;gap:4px;margin:2px 0;padding:0 0 0 22px;list-style:none;color:#607f8f;font-size:12px;line-height:1.5}.imagery-members li{position:relative;padding-left:10px;overflow-wrap:anywhere}.imagery-members li::before{position:absolute;top:.62em;left:0;width:4px;height:4px;border-radius:50%;background:#46a9c0;content:''}.clear-imagery{width:100%;margin-top:6px;padding:7px;border:1px solid #d7e6ec;border-radius:6px;background:#f8fbfc;color:#527b8c;font:inherit;font-size:12px;cursor:pointer}@media(prefers-reduced-motion:reduce){.imagery-toggle{transition:none}.imagery-group-toggle span{transition:none}}.map-card{display:flex;flex-direction:column}.map-frame{position:relative;flex:1;min-height:430px;overflow:hidden;border:1px solid #d7e4e9;border-radius:7px;background:#dae6ec}.map-frame :deep(.task-range-map){height:100%;min-height:430px}.map-empty{position:absolute;inset:0;display:grid;place-items:center;color:#668697}.map-caption{display:flex;justify-content:space-between;gap:8px;margin-top:12px;color:#8ca1ad;font-size:12px}.map-caption span{display:flex;align-items:center;gap:7px}.map-caption i{background:#19d8df}.nodes{display:flex;flex-direction:column}.node-count{border-color:#d6e9f1;background:#f2f9fc;color:#4e879d}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;overflow:hidden;border:1px solid #e5eef2;border-radius:7px;background:#e5eef2}.summary>div{display:grid;gap:8px;padding:14px 16px;background:#f8fbfc}.summary span{color:#88a0ac;font-size:12px}.summary strong{color:#1d7894;font-size:23px;font-weight:700}.summary strong small{color:#89a0ac;font-size:12px;font-weight:400}.summary b{padding-top:5px;color:#35627a;font-size:14px}.actions{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.actions button,.empty-state button,.text-button{padding:8px 14px;border-radius:5px;font:inherit;font-size:12px;cursor:pointer}.primary{border:1px solid #168bad;background:#168bad;color:#fff}.secondary{border:1px solid #c5dde6;background:#fff;color:#39768d}.danger{margin-left:auto;border:1px solid #efd5d2;background:#fff;color:#b66961}.actions button:disabled,.text-button:disabled{opacity:.45;cursor:not-allowed}.section-title{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:4px 0 14px;padding-top:17px;border-top:1px solid #e8f0f3;font-size:14px}.section-title span{color:#a0b1bb;font-size:12px}.empty-state{display:grid;justify-items:center;align-content:center;min-height:220px;padding:24px;border:1px dashed #dbe9ef;border-radius:7px;background:#fbfdfe;text-align:center}.empty-icon{display:grid;place-items:center;width:48px;height:48px;margin-bottom:12px;border-radius:50%;background:#eaf6f9;color:#50a6b9;font-size:26px}.empty-state b{font-size:14px}.empty-state p{margin:8px 0 16px;color:#96aab5;font-size:12px}.timeline{padding-left:5px}.monitor-node{display:flex;gap:12px}.timeline-marker{display:flex;justify-content:center;width:16px;flex:none;border-left:1px solid #c9e4eb}.timeline-marker i{width:9px;height:9px;margin:15px 0 0 -1px;border:3px solid #d7f1f5;border-radius:50%;background:#35a8bd}.node-card{flex:1;min-width:0;margin-bottom:12px;padding:14px;border:1px solid #e2edf1;border-radius:7px;background:#fbfdfe}.node-head,.node-meta{display:flex;justify-content:space-between;gap:12px}.node-head small{color:#9baeb8;font-size:11px}.node-head h3{margin:4px 0 0;font-size:14px}.status{align-self:start;padding:4px 8px;border-radius:4px;background:#edf5f8;color:#6790a3;font-size:12px}.status-FETCHED{background:#e8f8f2;color:#279678}.status-NO_DATA{background:#fff6e7;color:#b88633}.node-meta{margin-top:12px;color:#819aa8;font-size:12px}.remark{margin:10px 0 0;color:#9aabb4;font-size:12px}.photos{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.photos a{display:grid;gap:4px;color:#6d8a98;text-decoration:none;font-size:11px}.photos img{width:110px;height:80px;object-fit:cover;border-radius:4px}.data-note{display:flex;gap:8px;margin-top:auto;padding:13px;color:#7794a3;background:#f4f9fb;border-radius:6px;font-size:12px;line-height:1.6}.data-note b{color:#48a7b9}.node{display:grid;grid-template-columns:30px minmax(100px,1fr) minmax(150px,1fr) auto;gap:10px;align-items:end;margin:10px 0}.node-index{align-self:center;color:#58a9bb;font-size:12px;font-weight:700}.node label{display:grid;gap:6px;color:#7894a2;font-size:12px}.node input{box-sizing:border-box;width:100%;min-width:0;height:36px;padding:8px;border:1px solid #d3e3ea;border-radius:4px;color:#31586b;font:inherit}.text-button{border:0;background:none;color:#b57670}.error{padding:10px;border-radius:5px;color:#b34e48;background:#fff1f0;font-size:12px}@media(max-width:1050px){.layout{grid-template-columns:1fr}.map-frame,.map-frame :deep(.task-range-map){min-height:380px}.data-note{margin-top:24px}}@media(max-width:600px){.supply-monitor main{padding:14px}.page-heading{align-items:flex-start}.node{grid-template-columns:24px 1fr}.node label{grid-column:2}.node .text-button{grid-column:2;justify-self:start}.summary>div{padding:12px 8px}}
.supply-monitor main{padding:12px}.layout{max-width:none;min-height:100%;margin:0}
@media(min-width:1051px) and (min-height:601px){
  .supply-monitor main{box-sizing:border-box;overflow:hidden}
  .layout{height:100%;min-height:0;grid-template-rows:minmax(0,1fr)}
  .card{box-sizing:border-box;min-height:0}
  .map-frame{min-height:0}
  .map-frame :deep(.task-range-map){min-height:0}
  .nodes{overflow:hidden}
  .nodes-content{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding-right:4px}
  .data-note{flex:none;margin-top:12px}
}
@media(max-width:1050px), (max-height:600px){
  .layout{height:auto;min-height:100%}
  .nodes-content{overflow:visible}
}
@media(max-width:1500px) and (min-width:1051px){
  .layout{grid-template-columns:minmax(420px,1.45fr) minmax(400px,1fr)}
}
</style>
