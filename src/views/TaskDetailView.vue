<script setup lang="ts">
import FacilityGeometryMap from '@/workspace-components/farmland-facilities/FacilityGeometryMap.vue'
import { useFacilityContext } from '@/workspace-components/farmland-facilities/use-facility-context'
import { isFacilityTask } from '@/utils/facility-task'
import TaskHistory from '@/components/task-center/TaskHistory.vue'
import TaskLinkedMedia from '@/components/task-center/TaskLinkedMedia.vue'
import FacilityReportImageGallery from '@/components/FacilityReportImageGallery.vue'
import { projectTaskListWorkflow } from '@/utils/task-list-workflow'
import { myTaskWorkState } from '@/utils/task-workflow-state'
import { useTaskWorkbenchAccess } from '@/composables/useTaskWorkbenchAccess'
import { getTaskWorkflow, type TaskWorkflow } from '@/api/task-workflow'
import { taskImageryService } from '@/utils/task-imagery'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { workspaceReturnPath } from '@/utils/workspace-navigation'
import { useUserStore } from '@/stores/user'
import CockpitPageLayout from '@/layouts/CockpitPageLayout.vue'
import TaskRangeMap from '@/components/TaskRangeMap.vue'
import WorkspaceToolBall from '@/workspace-components/shared/WorkspaceToolBall.vue'
import MonitorPhotos from '@/workspace-components/land-supply/MonitorPhotos.vue'
import { monitorDetail, monitorRange, type MonitorNode } from '@/api/monitor'
import { reclamationMonitorState } from '@/utils/reclamation-monitor-status'
import { isMonitorScene } from '@/utils/monitor-scene'
import { listAnalysisMapServices, type MapServiceItem } from '@/api/map-service'
import { inspectMapService } from '@/utils/map-service-layer'
import { getLandTask } from '@/api/land-supervision'
import { getBizSceneAssignees } from '@/api/scene'
import { getGovernanceTaskDetail, getGovernanceTaskOperateLogs, getGovernanceTaskGeometry, getTaskAbnormalPage, taskPriorityLabel } from '@/api/governance-task'
import type { GovernanceTaskDetail, GovernanceTaskOperateLog, TaskAbnormal, TaskGeometryFeatureCollection } from '@/api/governance-task'

const route = useRoute()
const router = useRouter()
const user = useUserStore()
function returnToPrevious(){void router.push(workspaceReturnPath(route.query.returnTo,'/tasks/list'))}
const detail = ref<GovernanceTaskDetail>()
const geometry = ref<TaskGeometryFeatureCollection>({ type: 'FeatureCollection', features: [] })
const loading = ref(false)
const error = ref('')
// 表格只保留当前页；地图单独保存当前任务的全部异常点，翻页不改变地图内容。
const mapAbnormalRecords = ref<TaskAbnormal[]>([])
const activeAbnormalId = ref('')
const taskMapView = ref<{ center: [number, number]; zoom: number }>()
// 只有任务范围和全部异常图斑均完成加载后才递增，作为地图联合缩放的明确触发信号。
const taskMapFitRequest = ref(0)
let mapAbnormalRequestVersion = 0
let taskRequestVersion = 0
const task = computed(() => detail.value?.task)
const monitorNodes = shallowRef<MonitorNode[]>([]), monitorLoading = ref(false), monitorError = ref('')
const monitorRangeArea = ref<number>(), monitorRangeName = ref(''), monitorTaskStatus = ref<number>()
const expandedMonitorNodes = ref(new Set<string>())
function toggleMonitorNode(id: string) {
  const next = new Set(expandedMonitorNodes.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedMonitorNodes.value = next
}
const detailLayout = ref<HTMLElement>()
let repaintFrame: number | undefined
function refreshDetailPaint() {
  if (repaintFrame !== undefined) cancelAnimationFrame(repaintFrame)
  const element = detailLayout.value
  if (!element) return
  // 仅重绘现有页面，不重新挂载地图或改变当前地图视野。
  element.style.opacity = '0.999'
  repaintFrame = requestAnimationFrame(() => {
    repaintFrame = requestAnimationFrame(() => {
      element.style.removeProperty('opacity')
      repaintFrame = undefined
    })
  })
}
watch(expandedMonitorNodes, refreshDetailPaint, { flush: 'post' })
onBeforeUnmount(() => {
  if (repaintFrame !== undefined) cancelAnimationFrame(repaintFrame)
  detailLayout.value?.style.removeProperty('opacity')
})
const monitorServices = ref<MapServiceItem[]>([]), monitorServiceId = ref(''), monitorServiceLoading = ref(false), monitorServiceError = ref('')
const selectedMonitorService = computed(() => monitorServices.value.find(item => String(item.id) === monitorServiceId.value))
const sceneOwner=ref(''),contextIssue=ref(''),savedBeforeId=ref(''),savedAfterId=ref('')
const landContext=ref<Awaited<ReturnType<typeof getLandTask>>>()
const beforeService=computed(()=>savedBeforeId.value?task.value?.comparisonImages?.find(image=>String(image.mapService?.id)===savedBeforeId.value)?.mapService:taskImageryService(task.value?.comparisonImages,'history'))
const afterService=computed(()=>savedAfterId.value?task.value?.comparisonImages?.find(image=>String(image.mapService?.id)===savedAfterId.value)?.mapService:taskImageryService(task.value?.comparisonImages))
function openWorkspace() {
  if (canOpenWorkspace.value && task.value) router.push({ name:'workspace', params:{sceneId:task.value.sceneCode,taskId:task.value.id} })
}
const facilityTask = computed(()=>isFacilityTask(task.value))
// 复垦与供后共用监测详情（时间节点、监管影像、范围对象），按监测场景统一判定。
const reclamationTask = computed(() => isMonitorScene(task.value?.sceneCode))
const { facility, facts: facilityFacts, contextErrors, displayGeometry: facilityGeometry, reference: facilityReference } = useFacilityContext(detail, geometry)
const logs = ref<GovernanceTaskOperateLog[]>([])
const logsLoading = ref(false)
const logsError = ref('')
let logsRequestVersion = 0
const flow = ref<TaskWorkflow>()
// 查看任务不等于参与办理；只认本人已办/正在办理的真实节点，不按部门、角色或任务负责人推断。
const reclamationAccess = useTaskWorkbenchAccess(computed(() => reclamationTask.value ? task.value?.id : undefined), computed(() => reclamationTask.value ? task.value?.sceneCode : undefined))
const canOpenWorkspace = computed(() => !!task.value?.id && !!task.value.sceneCode && (user.hasPermission('task-list') || (isMonitorScene(task.value.sceneCode) && user.isActiveDepartmentAdmin)) && (reclamationTask.value ? reclamationAccess.value : !!myTaskWorkState(flow.value, String(user.currentUser?.id || ''))))
const displayedTask = computed(() => {
  if(!task.value)return undefined
  if (reclamationTask.value) {
    const state = reclamationMonitorState({ taskStatus: monitorTaskStatus.value ?? task.value.taskStatus }, monitorNodes.value)
    return { ...task.value, taskStatusDesc: monitorLoading.value ? '读取中' : ({ pending: '待执行', monitoring: '监测中', paused: '暂停监测', completed: '已完成', unavailable: '暂无监测状态' } as const)[state] }
  }
  const projected=projectTaskListWorkflow(task.value,flow.value)
  return landContext.value?.stage==='TRANSFERRED'?{...projected,taskStatusDesc:'已转整改'}:projected
})
const keyFields=computed(()=>[
  {label:'任务编号',value:task.value?.taskNo,kind:'number'},
  {label:'所属部门',value:task.value?.deptName,kind:'department'},
  {label:'业务场景',value:task.value?.sceneName,kind:'scene'},
  {label:sceneOwner.value?'场景负责人':'任务负责人',value:sceneOwner.value||task.value?.assigneeName,kind:'owner'},
  {label:'范围面积',value:(task.value?.rangeArea ?? monitorRangeArea.value)==null?undefined:((task.value?.rangeArea ?? monitorRangeArea.value)!/(2000/3)).toLocaleString('zh-CN',{maximumFractionDigits:2})+' 亩',kind:'area'},
  {label:'办理期限',value:formatTime(flow.value?.currentNode?.deadline||task.value?.rectifyDeadline),kind:'deadline'},
  {label:'创建时间',value:formatTime(task.value?.createTime),kind:'time'},
  {label:'更新时间',value:formatTime(task.value?.updateTime),kind:'time'},
])
const basicFields = computed<Array<[string,unknown]>>(()=>[
  ['任务说明',task.value?.description?.replace(/\[专题对象:\d+\]\s*/,'')],
  ['范围名称',task.value?.rangeName || monitorRangeName.value],['联系人',task.value?.contactName],['联系电话',task.value?.contactPhone],
  ['成果要求',task.value?.resultRequirements?.join('、')],['内部备注',detail.value?.process?.remark],
].filter(([,value])=>value!=null&&value!=='') as Array<[string,unknown]>)

function formatTime(value?: string) {
  return value ? value.replace('T', ' ').replace(/\.\d{3}Z?$/, '') : '-'
}

async function loadTask() {
  const taskId = String(route.params.taskId || '')
  if (!taskId) return
  const version = ++taskRequestVersion
  detail.value = undefined
  monitorNodes.value = []; monitorError.value = ''; monitorLoading.value = false; expandedMonitorNodes.value = new Set()
  monitorRangeArea.value = undefined; monitorRangeName.value = ''; monitorTaskStatus.value = undefined
  monitorServices.value = []; monitorServiceId.value = ''; monitorServiceLoading.value = false; monitorServiceError.value = ''
  geometry.value = { type: 'FeatureCollection', features: [] }
  activeAbnormalId.value = ''
  flow.value = undefined
  sceneOwner.value='';contextIssue.value='';savedBeforeId.value='';savedAfterId.value='';landContext.value=undefined
  const logVersion = ++logsRequestVersion
  logs.value = []
  logsError.value = ''
  logsLoading.value = false
  mapAbnormalRequestVersion += 1
  mapAbnormalRecords.value = []
  // 从任务列表进入、或从工作台返回另一任务时，不能沿用上一任务的地图视野。
  taskMapView.value = undefined
  loading.value = true
  error.value = ''
  try {
    // 任务范围属于辅助地图数据，不能因其响应变慢而使整个任务详情页不可用。
    const [detailResult, geometryResult] = await Promise.allSettled([
      getGovernanceTaskDetail(taskId),
      getGovernanceTaskGeometry(taskId, undefined, false),
    ])
    if (version !== taskRequestVersion) return
    if (detailResult.status === 'rejected') throw detailResult.reason
    const nextDetail = detailResult.value
    detail.value = nextDetail
    geometry.value = geometryResult.status === 'fulfilled'
      ? geometryResult.value
      : { type: 'FeatureCollection', features: [] }
    if (!nextDetail) error.value = '未找到该任务或当前账号无查看权限。'
    else {
      if (isMonitorScene(nextDetail.task.sceneCode)) {
        monitorServiceLoading.value = true
        void listAnalysisMapServices(user.activeDeptId).then(async services => {
          const checks = await Promise.allSettled(services.map(service => inspectMapService(service)))
          if (version !== taskRequestVersion) return
          monitorServices.value = services.filter((service, index) => {
            const result = checks[index]
            return result?.status === 'fulfilled' ? result.value.isImagery : /IMAGE_SERVER|IMAGESERVER|WMTS|WMS|XYZ|TMS/.test(String(service.type || '').toUpperCase())
          })
          const preferred = afterService.value
          if (preferred && monitorServices.value.some(service => String(service.id) === String(preferred.id))) monitorServiceId.value = String(preferred.id)
        }).catch(reason => { if (version === taskRequestVersion) monitorServiceError.value = reason instanceof Error ? reason.message : '影像服务读取失败' }).finally(() => { if (version === taskRequestVersion) monitorServiceLoading.value = false })
        monitorLoading.value = true
        void monitorDetail(taskId).then(async result => {
          if (version !== taskRequestVersion) return
          monitorNodes.value = result.monitorNodes || []; monitorTaskStatus.value = result.taskStatus
          if (result.topicObjectId != null && !geometry.value.features.length) {
            try {
              // 范围对象按任务自身监测场景校验，复垦与供后各读各的地块。
              const sceneCode = String(nextDetail.task.sceneCode || '').trim().toUpperCase() as 'LAND_RECLAMATION_SUPERVISE' | 'LAND_SUPPLY_POST_SUPERVISE'
              const range = await monitorRange(result.topicObjectId, nextDetail.task.deptId, sceneCode)
              if (version !== taskRequestVersion) return
              geometry.value = range.geometry; monitorRangeArea.value = range.area; monitorRangeName.value = range.name || result.topicObjectName || ''; taskMapFitRequest.value++
            } catch (reason) { if (version === taskRequestVersion) contextIssue.value = reason instanceof Error ? `监测范围读取失败：${reason.message}` : '监测范围读取失败。' }
          }
        }).catch(reason => { if (version === taskRequestVersion) monitorError.value = reason instanceof Error ? reason.message : '监测节点读取失败' }).finally(() => { if (version === taskRequestVersion) monitorLoading.value = false })
      }
      if (logVersion === logsRequestVersion) void loadOperateLogs(taskId, nextDetail.task.deptId, logVersion)
      if(!isFacilityTask(nextDetail.task))void loadAllMapAbnormals(taskId)
      void getBizSceneAssignees(nextDetail.task.deptId,nextDetail.task.sceneCode).then(items=>{if(version===taskRequestVersion)sceneOwner.value=items.find(item=>item.sceneCode===nextDetail.task.sceneCode)?.assigneeName||''}).catch(()=>{})
      if(['ILLEGAL_LAND_EARLY_WARN','STOCK_ILLEGAL_LAND_RECTIFY'].includes(nextDetail.task.sceneCode))void getLandTask(nextDetail.task.deptId||'',taskId).then(context=>{if(version===taskRequestVersion){landContext.value=context;savedBeforeId.value=context.beforeImageId||'';savedAfterId.value=context.afterImageId||'';contextIssue.value=context.topicObjectIssue||''}}).catch(reason=>{if(version===taskRequestVersion)contextIssue.value=reason instanceof Error?reason.message:'任务影像来源读取失败'})
    }
  } catch (reason) {
    if (version !== taskRequestVersion) return
    detail.value = undefined
    geometry.value = { type: 'FeatureCollection', features: [] }
    error.value = reason instanceof Error ? reason.message : '任务详情加载失败，请稍后重试。'
  } finally {
    if (version === taskRequestVersion) loading.value = false
  }
}

async function loadOperateLogs(taskId: string, deptId: string | undefined, version: number) {
  logsLoading.value = true
  try {
    const results = await Promise.allSettled([getGovernanceTaskOperateLogs(taskId, deptId), getTaskWorkflow(taskId)])
    if (version !== logsRequestVersion) return
    const [logResult, flowResult] = results
    if (logResult.status === 'fulfilled') logs.value = logResult.value
    if (flowResult.status === 'fulfilled') flow.value = flowResult.value
    logsError.value = results.flatMap((result, index) => result.status === 'rejected' ? [`${index ? '节点办理结果' : '操作留痕'}加载失败：${result.reason instanceof Error ? result.reason.message : '请稍后重试'}`] : []).join('；')
  } finally {
    if (version === logsRequestVersion) logsLoading.value = false
  }
}

/**
 * 地图不受下方表格分页限制：分批读取此任务的全部异常记录并合并点位。
 * 使用较小批次兼容后端可能存在的 pageSize 上限。
 */
async function loadAllMapAbnormals(taskId: string) {
  const requestVersion = ++mapAbnormalRequestVersion
  // 当前后端对该接口单次最多返回 10 条；按限制逐页拉取，避免整页请求失败导致地图没有图斑。
  const mapPageSize = 10
  try {
    const firstPage = await getTaskAbnormalPage({ bizTaskId: taskId, pageNum: 1, pageSize: mapPageSize })
    const pageCount = Math.ceil(firstPage.total / mapPageSize)
    const allRecords = [...firstPage.records]
    // 逐页而非并发拉取：部分后端对同一任务的连续分页查询会串行执行。
    // 某页异常不能丢弃此前已成功读取的异常图斑与地图点位。
    for (let pageNum = 2; pageNum <= pageCount; pageNum += 1) {
      if (requestVersion !== mapAbnormalRequestVersion) return
      try {
        const page = await getTaskAbnormalPage({ bizTaskId: taskId, pageNum, pageSize: mapPageSize })
        allRecords.push(...page.records)
      } catch {
        // 保留已加载页；下次进入任务或刷新时会再次尝试该页。
      }
    }
    if (requestVersion !== mapAbnormalRequestVersion) return
    mapAbnormalRecords.value = allRecords
  } catch {
    if (requestVersion === mapAbnormalRequestVersion) mapAbnormalRecords.value = []
  } finally {
    // 先加载到任务范围是正常的；异常分页全部结束后，再以当前地图图层的真实边界强制重算。
    if (requestVersion === mapAbnormalRequestVersion) taskMapFitRequest.value += 1
  }
}

function syncTaskMapView(view: { center: [number, number]; zoom: number }) {
  taskMapView.value = view
}

watch(() => route.params.taskId, () => {
  void loadTask()
})
onMounted(() => void loadTask())
</script>

<template>
  <CockpitPageLayout title="任务详情">
    <div v-if="loading" class="task-not-found"><h2>正在加载真实任务详情…</h2></div>
    <div v-else-if="error || !task" class="task-not-found"><h2>{{ error || '未找到任务' }}</h2><button @click="returnToPrevious">返回</button></div>
    <div v-else ref="detailLayout" class="detail-layout">
      <aside class="detail-left">
        <section class="detail-panel basic-info">
          <div class="detail-title"><span class="detail-heading">任务基本信息</span><button class="detail-back" type="button" aria-label="返回" @click="returnToPrevious"><span aria-hidden="true">←</span> 返回</button></div>
          <div class="basic-scroll" tabindex="0" aria-label="任务基本信息，可滚动查看"><h2>{{ task.name }}</h2><div class="basic-badges"><em>{{ taskPriorityLabel(task.priority) }}优先级</em></div>
          <button v-if="canOpenWorkspace" class="detail-workspace-button" type="button" @click="openWorkspace">进入工作台 <span aria-hidden="true">→</span></button>
          <div class="basic-key-fields"><article v-for="field in keyFields" :key="field.label" :class="field.kind"><span>{{ field.label }}</span><strong>{{ field.value||'未填写' }}</strong></article></div>
          <template v-if="facilityTask">
            <h3 class="basic-section-title">{{ facilityReference ? '关联设施与处置需求' : '工程任务与建设需求' }}</h3>
            <p v-for="message in contextErrors" :key="message" class="context-error" role="alert">{{ message }}</p>
            <dl><template v-for="[label, value] in facilityFacts" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></template></dl>
            <p v-if="!facilityReference" class="detail-empty">此任务未关联现有设施，建设位置以任务范围为准。</p>
            <h3 class="basic-section-title">任务信息</h3>
          </template>
          <dl><template v-for="[label, value] in basicFields" :key="label"><dt>{{ label }}</dt><dd>{{ value == null || value === '' ? '暂无数据' : value }}</dd></template></dl><FacilityReportImageGallery v-if="detail?.reportImages.length" :images="detail.reportImages" :dept-id="task.deptId" /><TaskLinkedMedia v-if="task.imageCount" :task-id="task.id" :dept-id="task.deptId" :image-count="task.imageCount" :editable="false" /></div>
        </section>
      </aside>

      <main class="detail-main">
        <div class="detail-summary-row">
          <section class="metric-grid">
            <article class="task-status-metric"><i>◷</i><span>任务状态<b>{{ displayedTask?.taskStatusDesc }}</b></span></article>
            <article v-if="facilityTask"><i>⌂</i><span>关联设施<b :title="facility?.name || '未关联'">{{ facility?.name || (facilityReference ? '资料不可用' : '未关联') }}</b></span></article>
            <article v-else><i>!</i><span>{{ reclamationTask?'监测范围':landContext?.topicObject?'专题图斑':'异常 / 图斑' }}<b>{{ reclamationTask ? geometry.features.length : landContext?.topicObject?1:detail?.abnormalCount ?? 0 }}<small>个</small></b></span></article>
            <article v-if="facilityTask"><i>▧</i><span>上报照片<b>{{ detail?.reportImages.length ?? 0 }}<small>张</small></b></span></article>
            <article v-else><i>△</i><span>{{ reclamationTask?'监测面积':landContext?.topicObject?'图斑面积':'异常面积' }}<b>{{ (reclamationTask ? (task.rangeArea ?? monitorRangeArea) : (landContext?.topicObject?.areaSqm ?? detail?.abnormalArea))?.toLocaleString('zh-CN',{maximumFractionDigits:2}) ?? '—' }}<small>㎡</small></b></span></article>
            <article><i>⌖</i><span>范围要素<b>{{ (facilityTask ? facilityGeometry : geometry).features.length }}<small>个</small></b></span></article>
          </section>
        </div>
        <section class="map-info-grid"><p v-if="contextIssue" class="context-error" role="alert">{{ contextIssue }}</p>
          <article class="detail-panel task-map-panel">
            <section v-if="facilityTask" class="task-map-compare__pane facility-location"><header>建设 / 检修位置</header><FacilityGeometryMap :geometry="facilityGeometry" :editable="false" /></section>
            <div v-else-if="reclamationTask" class="task-map-compare reclamation-map"><section class="task-map-compare__pane monitor-imagery"><header class="monitor-imagery-header"><span>监管影像</span><ElSelect v-model="monitorServiceId" class="system-select monitor-imagery-select" popper-class="system-select-options" :disabled="monitorServiceLoading" :placeholder="monitorServiceLoading ? '影像加载中…' : '选择监管影像'" aria-label="选择监管影像"><ElOption value="" label="地理底图" /><ElOption v-for="service in monitorServices" :key="String(service.id)" :value="String(service.id)" :label="service.name" /></ElSelect><span v-if="monitorServiceError" class="monitor-service-error" :title="monitorServiceError">影像列表读取失败</span></header><TaskRangeMap :geo-json="geometry" :abnormal-points="mapAbnormalRecords" :active-abnormal-id="activeAbnormalId" :fit-abnormal-points="true" :auto-fit="false" :fit-request="taskMapFitRequest" show-dom-imagery show-scale :imagery-service="selectedMonitorService" /></section></div>
            <div v-else class="task-map-compare"><section class="task-map-compare__pane"><header>前期影像 · {{ beforeService?.name||'地理底图' }}</header><TaskRangeMap :geo-json="geometry" :abnormal-points="mapAbnormalRecords" :active-abnormal-id="activeAbnormalId" :fit-abnormal-points="true" :auto-fit="false" :fit-request="taskMapFitRequest" show-dom-imagery :imagery-service="beforeService" :view="taskMapView" @view-change="syncTaskMapView" /></section><section class="task-map-compare__pane"><header>后期影像 · {{ afterService?.name||'地理底图' }}</header><TaskRangeMap :geo-json="geometry" :abnormal-points="mapAbnormalRecords" :active-abnormal-id="activeAbnormalId" :show-task-range="true" :abnormal-fill-opacity="0" :show-dom-imagery="true" :imagery-service="afterService" :auto-fit="false" :view="taskMapView" @view-change="syncTaskMapView" /></section></div></article>
        </section>
        <section class="detail-bottom"><section v-if="reclamationTask" class="detail-panel task-map-compare__pane monitor-records"><header>监测时间节点照片</header><div class="monitor-records-body"><p v-if="monitorLoading">正在读取监测节点…</p><p v-else-if="monitorError" role="alert">监测节点读取失败：{{ monitorError }}</p><p v-else-if="!monitorNodes.length">暂无监测节点。</p><article v-for="(node,index) in monitorNodes" :key="node.id"><h3>第 {{ index + 1 }} 期 · {{ node.nodeName }}</h3><p>{{ formatTime(node.nodeTime) }} · {{ node.fetchCount ?? node.photos?.length ?? 0 }} 张照片</p><template v-if="node.photos?.length"><button type="button" class="monitor-toggle" :aria-expanded="expandedMonitorNodes.has(String(node.id))" @click="toggleMonitorNode(String(node.id))">{{ expandedMonitorNodes.has(String(node.id)) ? '收起照片' : '查看照片' }}</button><MonitorPhotos v-if="expandedMonitorNodes.has(String(node.id))" :photos="node.photos" :token="user.token" @thumbnails-settled="refreshDetailPaint" /></template><p v-else>{{ node.fetchRemark || '暂无照片' }}</p></article></div></section><section v-else class="detail-panel records-panel"><TaskHistory :task="task" :logs="logs" :flow="flow" :spots="mapAbnormalRecords" :loading="logsLoading" :error="logsError" dark visual /></section></section>
      </main>
      <WorkspaceToolBall :task-id="task.id" :dept-id="task.deptId" :task-name="task.name" :geometry="facilityTask?facilityGeometry:geometry" />
    </div>
  </CockpitPageLayout>
</template>

<style scoped lang="scss">
.reclamation-map{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr)!important}.monitor-imagery :deep(.range-tools){display:none}.monitor-imagery{grid-template-rows:42px minmax(0,1fr)!important}.monitor-imagery-header{gap:8px}.monitor-imagery-header>span:first-child{flex:none}.monitor-imagery-select{flex:1;min-width:0}.monitor-service-error{flex:none;color:#ffb0a8;font-size:12px}.monitor-toggle{padding:5px 9px;border:1px solid #54889c;border-radius:4px;color:#cceaf4;background:#16445a;cursor:pointer}.monitor-records-body{min-height:0;overflow:auto;padding:0;color:#c6e5ef;overscroll-behavior:contain}.monitor-records-body article{padding:10px 12px;margin:0;border:0;border-bottom:1px solid #37677c;border-radius:0;background:#15394d}.monitor-records-body h3{margin:0;font-size:14px;color:#e2f5ff}.monitor-records-body p{margin:6px 0;color:#a8c6d5;font-size:12px;line-height:1.5}
.detail-layout{position:relative}.detail-bottom{grid-template-columns:minmax(0,1fr)!important}.basic-key-fields{display:grid;gap:8px;margin:12px}.basic-key-fields article{display:grid;gap:5px;padding:9px 11px;border:1px solid #25647e60;border-radius:6px;background:#12516a30}.basic-key-fields span{font-size:11px;color:#8db4c5}.basic-key-fields strong{font-size:13px;line-height:1.6;color:#dbf2fa;overflow-wrap:anywhere}.basic-key-fields .number{border-left:3px solid #ffd34d;background:#62521924}.basic-key-fields .number strong{font-size:16px;color:#ffe481;letter-spacing:.3px}.basic-key-fields .area strong{font-size:19px;color:#6fe1dc}.basic-key-fields .deadline strong{color:#ffcb81}.basic-key-fields .time{padding-block:6px}.basic-key-fields .time strong{font-size:12px;color:#a9c8d7}.detail-main .context-error{grid-column:1/-1;margin:0}.task-map-compare__pane>header{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}

.detail-workspace-button{display:flex;align-items:center;justify-content:space-between;gap:8px;width:calc(100% - 24px);margin:12px;padding:9px 12px;border:1px solid #53cddd70;border-radius:7px;background:#16889e35;color:#8cecf3;font-size:14px;font-weight:600;cursor:pointer;transition:background .15s,border-color .15s}.detail-workspace-button:hover{background:#16889e60;border-color:#75e2ee}.detail-workspace-button:focus-visible{outline:2px solid #75e2ee;outline-offset:2px}
.detail-layout { height: 100%; min-height: 0; display: grid; grid-template-columns: clamp(240px, 22vw, 310px) minmax(0,1fr); gap: 7px; overflow: hidden; }.detail-left { display: grid; align-content: stretch; grid-template-rows: minmax(0,1fr); gap: 7px; min-height: 0; }.detail-main { min-width: 0; min-height: 0; display: grid; grid-template-rows: clamp(62px, 8vh, 76px) minmax(220px,1fr) minmax(260px,.85fr); gap: 7px; }
.detail-panel { min-width: 0; min-height: 0; overflow: hidden; background: linear-gradient(145deg,#042440,#03182d); border: 1px solid #0c557b; }.detail-title { height: 34px; display: flex; align-items: center; justify-content: space-between; padding: 0 10px; color: #bce7f2; background: #06385a; border-bottom: 1px solid #0b5477; font-size: 17px; font-weight: bold; }.detail-title button,.detail-title select { padding: 3px 8px; color: #74dcef; background: #052842; border: 1px solid #146284; font-size: 12px; }.detail-title span { color: #278db0; font-size: 12px; }
.basic-info { display:flex;flex-direction:column; }.basic-info>.detail-title{flex-shrink:0}.basic-scroll{flex:1;min-height:0;overflow:auto;scrollbar-width:thin;padding-bottom:12px}.basic-badges{margin:0 12px 9px}.basic-info h2,.basic-info dd{overflow-wrap:anywhere;white-space:pre-wrap;min-width:0}.basic-info dl{grid-template-columns:75px minmax(0,1fr)!important;gap:0 8px}.basic-info h2 { margin: 13px 12px 7px; font-size: 17px; }.basic-info em { margin-right: 5px; padding: 3px 6px; color: #65dded; background: #07516c; border: 1px solid #14718e; font-size: 12px; font-style: normal; }.basic-info dl { display: grid; grid-template-columns: 65px 1fr; margin: 0 12px; }.basic-info dt,.basic-info dd { margin: 0; padding: 5px 0; border-bottom: 1px solid #0a3b56; font-size: 14px; line-height: 1.5; }.basic-info dt { color: #628b9d; }.basic-info dd { color: #b6d7e1; }
.detail-summary-row { min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0,1fr); gap: 7px; }.metric-grid { min-width: 0; display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 7px; }.metric-grid article { min-width: 0; display: flex; align-items: center; gap: 8px; padding: 8px 9px; background: linear-gradient(120deg,#07385a,#04243e); border: 1px solid #0b5982; }.metric-grid i { flex: 0 0 34px; width: 34px; height: 34px; display: grid; place-items: center; color: #58e7f1; background: #075274; border-radius: 50%; font-style: normal; }.metric-grid span,.metric-grid b { min-width: 0; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.metric-grid span { color: #78a4b5; font-size: 14px; }.metric-grid b { margin-top: 4px; color: #a4f4fb; font-size: 18px; }.metric-grid small { margin-left: 4px; color: #648d9d; font-size: 12px; }
.map-info-grid { min-height: 0; display: grid; grid-template-columns: 1fr; gap: 7px; }.task-map-panel { display: grid; grid-template-rows: minmax(0,1fr); }.task-map-compare { min-height: 0; display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 2px; background: #0b6389; }.task-map-compare__pane { min-width: 0; min-height: 0; display: grid; grid-template-rows: 28px minmax(0,1fr); background: #031a31; }.task-map-compare__pane>header { display: flex; align-items: center; padding: 0 10px; color: #9bddea; background: #052d49; border-bottom: 1px solid #0d6287; font-size: 14px; font-weight: bold; }.task-map-compare__pane :deep(.task-range-map) { min-height: 0; }
.detail-bottom { min-height: 0; display: grid; grid-template-columns: minmax(0,2.2fr) minmax(300px,.85fr); gap: 7px; }.table-error { color: #ffb0a8!important; }
.task-not-found { padding: 100px; text-align: center; }.task-not-found button { padding: 8px 16px; color: white; background: #087ee0; border: 1px solid #24a4ed; }
.evidence-preview { position: fixed; z-index: 3000; inset: 0; display: grid; place-items: center; padding: 30px; background: #00121ae8; }.evidence-preview article { position: relative; width: min(900px, 90vw); max-height: 90vh; overflow: auto; padding: 14px; background: #05233d; border: 1px solid #2495c5; box-shadow: 0 0 30px #008dd766; }.evidence-preview img { width: 100%; max-height: calc(90vh - 90px); object-fit: contain; background: #031426; }.evidence-preview b,.evidence-preview small { display: block; }.evidence-preview b { margin-top: 9px; color: #d8f6ff; }.evidence-preview small { margin-top: 4px; color: #85aebe; }.preview-close { position: absolute; z-index: 1; right: 20px; top: 20px; width: 32px; height: 32px; color: white; background: #051b30cc; border: 1px solid #4eb8e2; border-radius: 50%; font-size: 22px; cursor: pointer; }
.abnormal-panel { display: grid; grid-template-rows: 42px minmax(0,1fr) 38px; min-height: 0; }.abnormal-panel .detail-title span { color: #c6effa; }.abnormal-filters { display: flex; gap: 7px; align-items: center; padding: 6px 9px; border-bottom: 1px solid #0a425f; }.abnormal-filters select,.abnormal-filters input { height: 28px; padding: 0 8px; color: #bfe4ef; background: #031a30; border: 1px solid #155a7e; font-size: 12px; outline: none; }.abnormal-filters input { flex: 1; }.abnormal-filters button,.abnormal-pagination button { padding: 5px 10px; color: #c9effa; background: #075177; border: 1px solid #1683aa; cursor: pointer; }.abnormal-table { min-height: 0; overflow: auto; }.abnormal-row { width: 100%; display: grid; grid-template-columns: 2fr 1fr .65fr .8fr .9fr .8fr; align-items: center; min-height: 46px; color: #b6d9e4; background: transparent; border: 0; border-bottom: 1px solid #0a3b55; text-align: left; cursor: pointer; }.abnormal-row>span { min-width: 0; padding: 6px 9px; font-size: 12px; }.abnormal-row b,.abnormal-row small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.abnormal-row b { color: #d1eff7; font-size: 14px; }.abnormal-row small { margin-top: 3px; color: #7699ac; }.abnormal-head { min-height: 29px; color: #b9e0eb; background: #063452; cursor: default; }.abnormal-head>span { font-size: 12px; }.abnormal-row:hover,.abnormal-row.active { background: #0875aa2e; }.abnormal-row em { display: inline-block; padding: 2px 5px; border: 1px solid #2b9dc1; color: #8de7f7; font-style: normal; }.abnormal-row em.level-2 { color: #ffd06b; border-color: #a97b21; }.abnormal-row em.level-3 { color: #ff9aa4; border-color: #b94a57; }.abnormal-row img { width: 46px; height: 29px; object-fit: cover; border: 1px solid #1b7095; cursor: zoom-in; }.abnormal-empty { display: grid; min-height: 110px; place-items: center; color: #7298aa; font-size: 13px; }.abnormal-pagination { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 0 10px; color: #8cacbc; font-size: 12px; }.abnormal-pagination span { margin-right: auto; }.abnormal-pagination button:disabled { opacity: .4; cursor: not-allowed; }
@media (max-width: 1100px) { .detail-layout { grid-template-columns: 205px minmax(0,1fr); }.detail-title { font-size: 16px; }.basic-info h2 { font-size: 16px; }}

.detail-layout{font-family:inherit;font-size:13px;min-height:560px}.detail-layout input,.detail-layout select,.detail-layout button{font-family:inherit}.basic-info dt,.basic-info dd,.abnormal-row>span,.metric-grid span{font-size:13px}.detail-title{font-size:17px}.abnormal-row b,.abnormal-row small{white-space:normal;overflow-wrap:anywhere}.abnormal-filters{flex-wrap:wrap;height:auto}.abnormal-filters input{min-width:100px;width:100px}.abnormal-panel{grid-template-rows:auto minmax(0,1fr) 38px}.abnormal-table{overflow:auto;scrollbar-width:thin}.abnormal-row{min-width:660px}.records-panel{overflow:hidden}.basic-info .basic-scroll h2{font-size:17px}
@media(max-width:900px){.detail-layout{height:auto;grid-template-columns:minmax(0,1fr);overflow:visible}.detail-left{height:360px}.detail-main{grid-template-rows:auto 360px auto}.detail-bottom{grid-template-columns:minmax(0,1fr)}.abnormal-panel,.records-panel{height:360px}.detail-summary-row{grid-template-columns:minmax(0,1fr)}}

.detail-title .detail-heading { color: inherit; font-size: inherit; }
.detail-title .detail-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  height: 28px;
  padding: 0 9px 0 7px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: #0a4b6326;
  color: #a8dcea;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .02em;
  line-height: 1;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  cursor: pointer;
  transition: color .16s ease, background .16s ease, border-color .16s ease;
}
.detail-title .detail-back span {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
  color: currentColor;
  font-size: 14px;
  line-height: 1;
}
.detail-title .detail-back:hover {
  border-color: #3c9db466;
  background: #0f647c66;
  color: #e8fdff;
}
.detail-title .detail-back:active { background: #0a4057; color: #fff; }
.detail-back:focus-visible { border-color: #3c9db4; background: #0f647c66; color: #e8fdff; outline: 2px solid var(--ui-accent, #74dcef); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .detail-title .detail-back { transition: none; }
}
.basic-section-title { margin: 18px 12px 6px; padding-bottom: 8px; border-bottom: 1px solid var(--ui-divider, #0a3b56); color: var(--ui-text, #d1eff7); font-size: 16px; }
.context-error { margin: 8px 12px; padding: 8px; background: #5a382c; color: #ffceac; font-size: 12px; line-height: 1.6; }
.detail-empty { padding: 0 12px; color: var(--ui-muted, #8cacbc); font-size: 13px; line-height: 1.7; }
.facility-location :deep(.facility-map) { height: 100%; min-height: 0; border: 0; border-radius: 0; }
.facility-location :deep(.facility-map-legend) { display: none; }
.facility-evidence-panel { overflow: auto; scrollbar-width: thin; }
.facility-evidence-panel :deep(.report-gallery) { min-height: 100%; box-sizing: border-box; border: 0; border-radius: 0; background: transparent; }
.metric-grid article:first-child b { white-space: normal; font-size: max(12px, clamp(16px, 1.4vw, 24px)); line-height: 1.25; }
@media (max-width: 900px) { .facility-evidence-panel { height: 360px; } .metric-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .task-map-compare { grid-template-columns: minmax(0, 1fr); grid-template-rows: repeat(2, minmax(0, 1fr)); } }
</style>
