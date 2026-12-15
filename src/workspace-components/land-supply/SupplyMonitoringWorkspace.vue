<script setup lang="ts">
import SpotDateTimePicker from '@/workspace-components/spot-identification/SpotDateTimePicker.vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getGovernanceTaskGeometry, type TaskGeometryFeatureCollection } from '@/api/governance-task'
import TaskRangeMap from '@/components/TaskRangeMap.vue'
import WorkbenchHeader from '@/workspace-components/shared/WorkbenchHeader.vue'
import { useUserStore } from '@/stores/user'
import { monitorDetail, monitorRange, updateMonitorNodes, setMonitorStatus, fetchMonitor, deleteMonitor, type MonitorNode } from '@/api/monitor'
import SpotLocationPanel from '@/workspace-components/spot-identification/SpotLocationPanel.vue'
import MonitorPhotos from './MonitorPhotos.vue'
import { geometryLocation } from '@/utils/geometry-location'
import { workspaceReturnPath } from '@/utils/workspace-navigation'
import { firstAccessiblePath } from '@/utils/access-control'
import { defaultMonitorNodes, nextMonitorNodeName } from '@/utils/monitor-node-defaults'
import { monitorErrorMessage, monitorNodeTime } from '@/utils/monitor-time'
import { isMonitorScene, monitorWorkbenchTitle, type MonitorSceneCode } from '@/utils/monitor-scene'

const props = defineProps<{ taskId: string; taskName?: string; deptId?: string; sceneCode?: string }>()
const router = useRouter()
const route = useRoute()
const user = useUserStore()
function returnToPrevious() {
  const fallback = user.hasPermission('task-todo') ? '/tasks/todo' : firstAccessiblePath(user.hasPermission)
  void router.push(workspaceReturnPath(route.query.returnTo, fallback))
}
const geometry = ref<TaskGeometryFeatureCollection>({ type: 'FeatureCollection', features: [] })
const error = ref(''), loading = ref(false), busy = ref(false), editing = ref(false)
const original = ref<MonitorNode[]>([])
const locationOpen = ref(false)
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
  finally { loading.value = false }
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
async function remove() { if (window.confirm('删除监测任务将移除节点及照片关联，确定删除吗？')) { try { await deleteMonitor(props.taskId); await router.push('/tasks/list') } catch (e) { error.value = e instanceof Error ? e.message : '删除失败' } } }
const labels: Record<string, string> = { PENDING: '未到期', DUE: '待拉取', FETCHED: '已拉取', NO_DATA: '暂无照片', PAUSED: '已暂停' }
onMounted(load)
</script>

<template>
  <div class="supply-monitor">
    <WorkbenchHeader :title="monitorWorkbenchTitle(sceneCode)" :task-name="taskName" :user-id="String(user.currentUser?.id || '')" back-label="返回" @back="returnToPrevious" />
    <main>
      <div class="layout">
        <section class="card map-card"><div class="card-head"><div><h2>监测范围</h2><p>地块位置与边界</p></div><span class="map-tag"><i></i>影像地图</span></div><div class="map-frame"><TaskRangeMap v-if="geometry.features.length" :geo-json="geometry" show-dom-imagery /><div v-else class="map-empty">{{ loading ? '正在读取监测范围…' : error || '该任务暂无监测范围' }}</div><button v-if="location" class="location-button" type="button" :aria-expanded="locationOpen" @click="locationOpen = !locationOpen">⌖　位置信息</button><SpotLocationPanel v-if="locationOpen && location" :longitude="location.lng" :latitude="location.lat" @close="locationOpen = false" /></div><div class="map-caption"><span><i></i>青色边界表示监测范围</span><span v-if="location">范围中心 {{ location.lng.toFixed(6) }}, {{ location.lat.toFixed(6) }}</span></div></section>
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
.supply-monitor{height:100%;display:flex;flex-direction:column;background:#eef3f7;color:#193b50}.supply-monitor main{flex:1;min-height:0;overflow:auto;padding:22px 24px 24px}.page-heading{display:flex;justify-content:space-between;align-items:center;gap:16px;max-width:1900px;margin:0 auto 20px}.page-heading h1{margin:3px 0 5px;font-size:22px;letter-spacing:.02em}.page-heading p{margin:0;color:#718b9b;font-size:13px}.page-heading .eyebrow{color:#178ba9;letter-spacing:.16em;font-size:10px;font-weight:700}.heading-status,.map-tag,.node-count{display:inline-flex;align-items:center;gap:7px;padding:7px 11px;border:1px solid #cce8e3;border-radius:20px;background:#effaf7;color:#328b7d;font-size:12px;white-space:nowrap}.heading-status i,.map-tag i,.map-caption i{width:7px;height:7px;border-radius:50%;background:#31bca5}.heading-status.paused{color:#9c772c;background:#fff8e9;border-color:#f1e1bc}.heading-status.paused i{background:#d6a742}.layout{display:grid;grid-template-columns:minmax(400px,1.15fr) minmax(400px,.85fr);gap:16px;max-width:1900px;min-height:calc(100% - 76px);margin:auto}.card{min-width:0;padding:20px;background:#fff;border:1px solid #dce7ed;border-radius:10px;box-shadow:0 4px 18px #183f5710}.card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}.card-head h2{margin:0 0 5px;font-size:16px}.card-head p{margin:0;color:#8ba0ad;font-size:12px}.map-tag{border-color:#d8e8ef;background:#f6fafc;color:#628294}.map-tag i{background:#24aace}.map-card{display:flex;flex-direction:column}.map-frame{position:relative;flex:1;min-height:430px;overflow:hidden;border:1px solid #d7e4e9;border-radius:7px;background:#dae6ec}.map-frame :deep(.task-range-map){height:100%;min-height:430px}.map-empty{position:absolute;inset:0;display:grid;place-items:center;color:#668697}.location-button{position:absolute;z-index:700;top:14px;left:14px;padding:9px 12px;border:1px solid #78bed2;border-radius:5px;background:#0e3f55eF;color:white;cursor:pointer}.map-caption{display:flex;justify-content:space-between;gap:8px;margin-top:12px;color:#8ca1ad;font-size:12px}.map-caption span{display:flex;align-items:center;gap:7px}.map-caption i{background:#19d8df}.nodes{display:flex;flex-direction:column}.node-count{border-color:#d6e9f1;background:#f2f9fc;color:#4e879d}.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;overflow:hidden;border:1px solid #e5eef2;border-radius:7px;background:#e5eef2}.summary>div{display:grid;gap:8px;padding:14px 16px;background:#f8fbfc}.summary span{color:#88a0ac;font-size:12px}.summary strong{color:#1d7894;font-size:23px;font-weight:700}.summary strong small{color:#89a0ac;font-size:12px;font-weight:400}.summary b{padding-top:5px;color:#35627a;font-size:14px}.actions{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.actions button,.empty-state button,.text-button{padding:8px 14px;border-radius:5px;font:inherit;font-size:12px;cursor:pointer}.primary{border:1px solid #168bad;background:#168bad;color:#fff}.secondary{border:1px solid #c5dde6;background:#fff;color:#39768d}.danger{margin-left:auto;border:1px solid #efd5d2;background:#fff;color:#b66961}.actions button:disabled,.text-button:disabled{opacity:.45;cursor:not-allowed}.section-title{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:4px 0 14px;padding-top:17px;border-top:1px solid #e8f0f3;font-size:14px}.section-title span{color:#a0b1bb;font-size:12px}.empty-state{display:grid;justify-items:center;align-content:center;min-height:220px;padding:24px;border:1px dashed #dbe9ef;border-radius:7px;background:#fbfdfe;text-align:center}.empty-icon{display:grid;place-items:center;width:48px;height:48px;margin-bottom:12px;border-radius:50%;background:#eaf6f9;color:#50a6b9;font-size:26px}.empty-state b{font-size:14px}.empty-state p{margin:8px 0 16px;color:#96aab5;font-size:12px}.timeline{padding-left:5px}.monitor-node{display:flex;gap:12px}.timeline-marker{display:flex;justify-content:center;width:16px;flex:none;border-left:1px solid #c9e4eb}.timeline-marker i{width:9px;height:9px;margin:15px 0 0 -1px;border:3px solid #d7f1f5;border-radius:50%;background:#35a8bd}.node-card{flex:1;min-width:0;margin-bottom:12px;padding:14px;border:1px solid #e2edf1;border-radius:7px;background:#fbfdfe}.node-head,.node-meta{display:flex;justify-content:space-between;gap:12px}.node-head small{color:#9baeb8;font-size:11px}.node-head h3{margin:4px 0 0;font-size:14px}.status{align-self:start;padding:4px 8px;border-radius:4px;background:#edf5f8;color:#6790a3;font-size:12px}.status-FETCHED{background:#e8f8f2;color:#279678}.status-NO_DATA{background:#fff6e7;color:#b88633}.node-meta{margin-top:12px;color:#819aa8;font-size:12px}.remark{margin:10px 0 0;color:#9aabb4;font-size:12px}.photos{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.photos a{display:grid;gap:4px;color:#6d8a98;text-decoration:none;font-size:11px}.photos img{width:110px;height:80px;object-fit:cover;border-radius:4px}.data-note{display:flex;gap:8px;margin-top:auto;padding:13px;color:#7794a3;background:#f4f9fb;border-radius:6px;font-size:12px;line-height:1.6}.data-note b{color:#48a7b9}.node{display:grid;grid-template-columns:30px minmax(100px,1fr) minmax(150px,1fr) auto;gap:10px;align-items:end;margin:10px 0}.node-index{align-self:center;color:#58a9bb;font-size:12px;font-weight:700}.node label{display:grid;gap:6px;color:#7894a2;font-size:12px}.node input{box-sizing:border-box;width:100%;min-width:0;height:36px;padding:8px;border:1px solid #d3e3ea;border-radius:4px;color:#31586b;font:inherit}.text-button{border:0;background:none;color:#b57670}.error{padding:10px;border-radius:5px;color:#b34e48;background:#fff1f0;font-size:12px}@media(max-width:1050px){.layout{grid-template-columns:1fr}.map-frame,.map-frame :deep(.task-range-map){min-height:380px}.data-note{margin-top:24px}}@media(max-width:600px){.supply-monitor main{padding:14px}.page-heading{align-items:flex-start}.node{grid-template-columns:24px 1fr}.node label{grid-column:2}.node .text-button{grid-column:2;justify-self:start}.summary>div{padding:12px 8px}}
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
</style>
