<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { init, use, type EChartsType } from 'echarts/core'
import { LineChart, PieChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import TaskCenterLayout from '@/layouts/TaskCenterLayout.vue'
import { getBusinessDashboardStatisticsResults, type BusinessDashboardStatistics } from '@/api/business-statistics'
import { getGovernanceTaskPage, type GovernanceTask } from '@/api/governance-task'
import { collectPages } from '@/api/pagination'
import { useUserStore } from '@/stores/user'
import { isTaskVisibleForOrganization } from '@/utils/scene-visibility'
import { getDepartmentOptions, type DepartmentOption } from '@/api/auth'
import { getSceneDictionary, type SceneDictionaryItem } from '@/api/scene'
import { overviewStatisticsQueries, overviewPresetRange, mergeOverviewStatistics, overviewTrend, type TaskOverviewFilters } from '@/utils/task-overview-filters'

use([LineChart, PieChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const user = useUserStore()
const isSuperAdmin=computed(()=>user.currentUser?.role==='ADMIN')
const filters=reactive<TaskOverviewFilters>({deptId:String(user.activeDeptId||''),sceneCodes:[],range:[]})
const appliedFilters=ref<TaskOverviewFilters>({...filters,range:[]})
const departments=ref<DepartmentOption[]>([]),scenes=ref<SceneDictionaryItem[]>([]),sceneLoading=ref(false),filterError=ref('')
const currentDeptName=computed(()=>{
  const id=String(user.activeDeptId||'')
  if(!id)return '未选择部门'
  return user.currentUser?.deptList?.find(item=>String(item.deptId)===id)?.deptName
    || (String(user.currentUser?.deptId||'')===id ? user.currentUser?.deptName : undefined)
    || user.availableOrganizations.find(item=>item.id===user.organizationId)?.name
    || `部门 ${id}`
})
const departmentChoices=computed(()=>['自然资源和规划局','农业农村局'].map(name=>({name:name.includes('自然资源')?'自规局':name,deptId:departments.value.find(item=>item.deptName===name||name.includes('自然资源')&&item.deptCode==='DEPT_ZRZY'||name.includes('农业')&&item.deptCode==='DEPT_NYNCJ')?.deptId||''})))
let sceneRequest=0,departmentRequest=0, applyTimer:ReturnType<typeof setTimeout>|undefined
const period=ref('all')
const periods=[{key:'all',name:'全部时间',months:0},{key:'1',name:'近1月',months:1},{key:'3',name:'近3月',months:3},{key:'6',name:'近半年',months:6},{key:'12',name:'近1年',months:12},{key:'custom',name:'自定义',months:0}]
const trendCaption=computed(()=>appliedFilters.value.range.length?`${appliedFilters.value.range.join(' 至 ')} · 按计划开始时间${trendItems.value[0]?.date.length===7?'（按月汇总）':''}`:'近 7 日任务与异常变化')
const statistics = ref<Partial<BusinessDashboardStatistics>>()
const tasks = ref<GovernanceTask[]>([])
const statisticsLoading = ref(true)
const tasksLoading = ref(true)
const statisticsError = ref('')
const tasksError = ref('')
const trendContainer = ref<HTMLElement>()
const statusContainer = ref<HTMLElement>()
let trendChart: EChartsType | undefined
let statusChart: EChartsType | undefined
let requestVersion = 0
let resizeObserver: ResizeObserver | undefined

const taskSummary = computed(() => statistics.value?.taskSummary)
const kpis = computed(() => [
  { label: '任务总数', value: taskSummary.value?.total, icon: '▣', tone: 'blue', note: '当前筛选范围内任务' },
  { label: '执行中', value: taskSummary.value?.executing, icon: '▶', tone: 'cyan', note: '正在办理任务' },
  { label: '待执行', value: taskSummary.value?.pending, icon: '◷', tone: 'orange', note: '等待启动任务' },
  { label: '待核查', value: taskSummary.value?.pendingVerify, icon: '⌕', tone: 'purple', note: '等待核查确认' },
  { label: '已完成', value: taskSummary.value?.finished, icon: '✓', tone: 'green', note: '已办结任务' },
])
const trendItems = computed(() => overviewTrend(tasks.value,statistics.value?.trend?.items??[],appliedFilters.value.range))
const statusItems = computed(() => {
  const summary = taskSummary.value
  if (!summary) return []
  return [
    { name: '待执行', value: summary.pending, itemStyle: { color: '#f6a548' } },
    { name: '执行中', value: summary.executing, itemStyle: { color: '#2e92df' } },
    { name: '待核查', value: summary.pendingVerify, itemStyle: { color: '#7a6de3' } },
    { name: '已完成', value: summary.finished, itemStyle: { color: '#39b889' } },
    { name: '已失败', value: summary.failed, itemStyle: { color: '#e6606a' } },
    { name: '已取消', value: summary.canceled, itemStyle: { color: '#9ba8b4' } },
  ].filter((item) => item.value > 0)
})
const sceneRanking = computed(() => {
  return [...(statistics.value?.sceneStats || [])].filter(scene => scene.taskCount > 0)
    .sort((left, right) => right.taskCount - left.taskCount).slice(0, 5)
})
const maxSceneTasks = computed(() => Math.max(1, ...sceneRanking.value.map((item) => item.taskCount)))

const completedTasks = computed(() => tasks.value.filter((task) => task.taskStatus === 5))
const timedCompletedTasks = computed(() => completedTasks.value.filter((task) => task.actualEndTime && task.planEndTime))
const onTimeTasks = computed(() => timedCompletedTasks.value.filter((task) =>
  new Date(task.actualEndTime!).getTime() <= new Date(task.planEndTime!).getTime()))
const durations = computed(() => completedTasks.value.flatMap((task) => {
  if (!task.actualStartTime || !task.actualEndTime) return []
  const hours = (new Date(task.actualEndTime).getTime() - new Date(task.actualStartTime).getTime()) / 3_600_000
  return Number.isFinite(hours) && hours >= 0 ? [hours] : []
}))
const overdueCount = computed(() => tasks.value.filter((task) =>
  task.taskStatus !== 5
  && task.taskStatus !== 4
  && task.planEndTime
  && new Date(task.planEndTime).getTime() < Date.now()).length)
const efficiencyItems = computed(() => [
  {
    label: '任务办结率',
    value: taskSummary.value ? percent(taskSummary.value.finished, taskSummary.value.total) : '—',
    note: taskSummary.value ? `${taskSummary.value.finished} / ${taskSummary.value.total} 个` : '统计数据暂不可用',
    tone: 'blue',
  },
  {
    label: '按时完成率',
    value: timedCompletedTasks.value.length ? percent(onTimeTasks.value.length, timedCompletedTasks.value.length) : '—',
    note: timedCompletedTasks.value.length ? `${onTimeTasks.value.length} / ${timedCompletedTasks.value.length} 个` : '暂无完整计划时间',
    tone: 'green',
  },
  {
    label: '平均办理时长',
    value: durations.value.length
      ? `${(durations.value.reduce((sum, value) => sum + value, 0) / durations.value.length).toFixed(1)}h`
      : '—',
    note: `基于 ${durations.value.length} 个完整样本`,
    tone: 'purple',
  },
  {
    label: '当前逾期任务',
    value: String(overdueCount.value),
    note: `基于筛选结果 ${tasks.value.length} 条任务`,
    tone: overdueCount.value ? 'orange' : 'green',
  },
])

function percent(value = 0, total = 0) {
  return total > 0 ? `${Math.round(value / total * 100)}%` : '0%'
}

function renderTrendChart() {
  if (!trendChart || !trendItems.value.length) {
    trendChart?.clear()
    return
  }
  trendChart.setOption({
    textStyle: { fontFamily: getComputedStyle(trendContainer.value!).getPropertyValue('--ui-font').trim() },
    animationDuration: 450,
    grid: { top: 28, right: 24, bottom: 30, left: 42 },
    tooltip: { trigger: 'axis', backgroundColor: '#072941', borderColor: '#38617b', textStyle: { color: '#e6f1ff', fontSize: 13 } },
    legend: { top: 0, right: 14, itemWidth: 18, itemHeight: 8, textStyle: { color: '#a8c0d2', fontSize: 14 }, data: appliedFilters.value.range.length?['任务数']:['任务数', '异常图斑'] },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: trendItems.value.map((item) => appliedFilters.value.range.length?item.date:item.date.slice(5).replace('-', '/')),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#38617b' } },
      axisLabel: { color: '#a8c0d2', fontSize: 12 },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: { color: '#a8c0d2', fontSize: 12 },
      splitLine: { lineStyle: { color: '#28506a', type: 'dashed' } },
    },
    series: [
      {
        name: '任务数',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 7,
        data: trendItems.value.map((item) => item.taskCount),
        lineStyle: { width: 3, color: '#2d8ed9' },
        itemStyle: { color: '#2d8ed9', borderColor: '#0b324d', borderWidth: 2 },
        areaStyle: { color: '#2d8ed918' },
      },
      ...(!appliedFilters.value.range.length?[{
        name: '异常图斑',
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 6,
        data: trendItems.value.map((item) => item.abnormalCount),
        lineStyle: { width: 2, color: '#f2a24c' },
        itemStyle: { color: '#f2a24c' },
      }]:[]),
    ],
  }, true)
}

function renderStatusChart() {
  if (!statusChart || !statusItems.value.length) {
    statusChart?.clear()
    return
  }
  statusChart.setOption({
    textStyle: { fontFamily: getComputedStyle(statusContainer.value!).getPropertyValue('--ui-font').trim() },
    animationDuration: 450,
    tooltip: { trigger: 'item', formatter: '{b}<br/>{c} 个（{d}%）', backgroundColor: '#072941', borderColor: '#38617b', textStyle: { color: '#e6f1ff', fontSize: 13 } },
    legend: { orient: 'vertical', right: 8, top: 'middle', itemWidth: 10, itemHeight: 10, textStyle: { color: '#a8c0d2', fontSize: 14 } },
    series: [{
      name: '任务状态',
      type: 'pie',
      radius: ['53%', '73%'],
      center: ['38%', '51%'],
      avoidLabelOverlap: true,
      label: { show: false },
      emphasis: { label: { show: true, fontSize: 13, fontWeight: 'bold' } },
      data: statusItems.value,
    }],
  }, true)
}

async function loadData() {
  const version = ++requestVersion
  statisticsLoading.value = true
  tasksLoading.value = true
  statistics.value = undefined
  tasks.value = []
  statisticsError.value = ''
  tasksError.value = ''
  let queries:ReturnType<typeof overviewStatisticsQueries>
  try{queries=overviewStatisticsQueries(appliedFilters.value)}catch(error){statisticsError.value=error instanceof Error?error.message:'筛选条件无效';statisticsLoading.value=false;tasksLoading.value=false;return}
  const deptId=appliedFilters.value.deptId
  const department=departments.value.find(item=>item.deptId===deptId)
  const departmentName=department?.deptName||(deptId===String(user.activeDeptId||'')?currentDeptName.value:'')
  const organization=user.availableOrganizations.find(item=>departmentName.includes(item.shortName)||departmentName.includes(item.name))
  const groups:Awaited<ReturnType<typeof getBusinessDashboardStatisticsResults>>[]=[]
  const detailRows:GovernanceTask[]=[]
  // Limit scene batches to avoid flooding the server while keeping every metric on the same filter.
  let statisticsFailure=false, detailFailure=false
  for(let index=0;index<queries.length;index+=2){
    const batch=await Promise.all(queries.slice(index,index+2).map(async query=>{
      const [stats,details]=await Promise.allSettled([
        getBusinessDashboardStatisticsResults(query),
        collectPages((pageNum,pageSize)=>getGovernanceTaskPage({pageNum,pageSize,deptId:query.deptId,...(query.sceneCode?{sceneCode:query.sceneCode}:{}),startTime:query.startTime,endTime:query.endTime})),
      ])
      return {stats,details}
    }))
    if(version!==requestVersion)return
    for(const {stats,details} of batch){
      if(stats.status==='fulfilled')groups.push(stats.value);else statisticsFailure=true
      if(details.status==='fulfilled')detailRows.push(...details.value);else detailFailure=true
    }
  }
  if (version !== requestVersion) return

  statistics.value=statisticsFailure?undefined:mergeOverviewStatistics(groups)
  if(statisticsFailure||groups.some(group=>['taskSummary','sceneStats','trend'].some(key=>group[key as keyof typeof group].status==='rejected')))statisticsError.value='部分统计接口读取失败，请重试'
  statisticsLoading.value=false
  if(detailFailure){tasks.value=[];tasksError.value='部分场景任务明细加载失败，请重试'}
  else tasks.value=[...new Map(detailRows.map(task=>[task.id,task])).values()].filter(task=>organization?isTaskVisibleForOrganization(organization,task,deptId):!task.deptId||String(task.deptId)===deptId)
  tasksLoading.value = false
  await nextTick()
  renderTrendChart()
  renderStatusChart()
}

async function loadScenes(){
  const request=++sceneRequest,deptId=filters.deptId
  scenes.value=[];sceneLoading.value=true
  if(!deptId){sceneLoading.value=false;return}
  try{const result=await getSceneDictionary([],deptId);if(request===sceneRequest)scenes.value=result}
  catch(error){if(request===sceneRequest)filterError.value=error instanceof Error?error.message:'场景列表读取失败'}
  finally{if(request===sceneRequest)sceneLoading.value=false}
}
async function loadDepartments(){
  const request=++departmentRequest
  try{
    const result=isSuperAdmin.value?await getDepartmentOptions():user.currentUser?.deptList||[]
    if(request===departmentRequest){
      departments.value=result.map(item=>({...item,deptId:String(item.deptId)})).filter(item=>isSuperAdmin.value
        ?['DEPT_NYNCJ','DEPT_ZRZY'].includes(item.deptCode||'')||['农业农村局','自然资源和规划局'].includes(item.deptName)
        :item.deptId===String(user.activeDeptId||''))
      if(!isSuperAdmin.value&&!departments.value.length&&user.activeDeptId)departments.value=[{deptId:String(user.activeDeptId),deptName:currentDeptName.value}]
    }
  }catch(error){if(request===departmentRequest)filterError.value=error instanceof Error?error.message:'部门列表读取失败'}
}
function applyFilters(){
  clearTimeout(applyTimer)
  filterError.value=''
  if(!isSuperAdmin.value)filters.deptId=String(user.activeDeptId||'')
  else if(!departments.value.some(item=>item.deptId===filters.deptId)){filterError.value='请选择有权限查看的统计部门。';return}
  try{overviewStatisticsQueries(filters)}catch(error){filterError.value=error instanceof Error?error.message:'筛选条件无效';return}
  appliedFilters.value={...filters,sceneCodes:[...(filters.sceneCodes||[])],range:[...(filters.range||[])]};void loadData()
}
function resetFilters(){filters.deptId=String(user.activeDeptId||'');filters.sceneCodes=[];filters.range=[];period.value='all';applyFilters()}
function scheduleApply(){clearTimeout(applyTimer);applyTimer=setTimeout(applyFilters,250)}
function chooseDepartment(id:string){if(!isSuperAdmin.value||id===filters.deptId)return;filters.deptId=id;filters.sceneCodes=[];scheduleApply()}
function toggleScene(code:string){filters.sceneCodes=code?(filters.sceneCodes?.includes(code)?filters.sceneCodes.filter(item=>item!==code):[...(filters.sceneCodes||[]),code]):[];scheduleApply()}
function choosePeriod(key:string){clearTimeout(applyTimer);period.value=key;const item=periods.find(item=>item.key===key);if(key==='custom')return;filters.range=item?.months?overviewPresetRange(item.months):[];scheduleApply()}
function customRange(value:unknown){filters.range=Array.isArray(value)?value:[];if(!filters.range.length)period.value='all';if(!filters.range.length||filters.range.length===2)scheduleApply()}


function initializeCharts() {
  if (trendContainer.value) trendChart = init(trendContainer.value)
  if (statusContainer.value) statusChart = init(statusContainer.value)
  resizeObserver = new ResizeObserver(() => {
    trendChart?.resize()
    statusChart?.resize()
  })
  if (trendContainer.value) resizeObserver.observe(trendContainer.value)
  if (statusContainer.value) resizeObserver.observe(statusContainer.value)
}

watch(()=>filters.deptId,()=>{filters.sceneCodes=[];filterError.value='';void loadScenes()})
watch([() => user.organizationId, () => user.activeDeptId,()=>user.currentUser?.id,()=>user.currentUser?.role], async (_value,_old,cleanup) => {
  let stale=false
  cleanup(()=>{stale=true})
  requestVersion++;clearTimeout(applyTimer)
  statistics.value=undefined;tasks.value=[];statisticsLoading.value=true;tasksLoading.value=true
  await loadDepartments()
  if(stale)return
  resetFilters();void loadScenes()
})
watch([trendItems, statusItems], () => {
  renderTrendChart()
  renderStatusChart()
}, { deep: true })
onMounted(() => {
  initializeCharts()
  void loadDepartments()
  void loadScenes()
  void loadData()
})
onBeforeUnmount(() => {
  clearTimeout(applyTimer)
  requestVersion++
  sceneRequest++;departmentRequest++
  resizeObserver?.disconnect()
  trendChart?.dispose()
  statusChart?.dispose()
})
</script>

<template>
  <TaskCenterLayout class="task-overview-page" title="任务总览" hide-heading>
    <div class="overview-filters" aria-label="任务总览筛选">
      <div class="filter-row"><b>部门</b><div class="filter-options" aria-label="统计部门"><button v-for="item in departmentChoices" :key="item.name" type="button" :aria-pressed="!!item.deptId && filters.deptId===item.deptId" :disabled="!isSuperAdmin || !item.deptId" @click="chooseDepartment(item.deptId)">{{ item.name }}</button></div><button type="button" class="filter-reset" @click="resetFilters">重置</button></div>
      <div class="filter-row"><b>场景</b><div class="filter-options scene-options" aria-label="业务场景（可多选）"><button type="button" :aria-pressed="!filters.sceneCodes?.length" @click="toggleScene('')">全部</button><button v-for="item in scenes" :key="item.code" type="button" :aria-pressed="filters.sceneCodes?.includes(item.code)" @click="toggleScene(item.code)">{{ item.name }}</button><span v-if="sceneLoading" role="status">读取中…</span></div></div>
      <div class="filter-row"><b>时间</b><div class="filter-options" aria-label="计划开始时间"><button v-for="item in periods" :key="item.key" type="button" :aria-pressed="period===item.key" @click="choosePeriod(item.key)">{{ item.name }}</button><ElDatePicker v-if="period==='custom'" :model-value="filters.range" @update:model-value="customRange" type="daterange" value-format="YYYY-MM-DD" format="YYYY/MM/DD" start-placeholder="开始日期" end-placeholder="结束日期" range-separator="至" unlink-panels popper-class="overview-date-popper" aria-label="计划开始时间范围" /></div></div>
    </div>
    <p v-if="filterError" class="overview-filter-error" role="alert">{{ filterError }}</p>
    <div v-if="statisticsError || tasksError" class="error-banner" role="alert">
      <span>部分数据加载失败：{{ [statisticsError, tasksError].filter(Boolean).join('；') }}</span>
      <button type="button" @click="loadData">重新加载</button>
    </div>

    <section class="kpi-grid" aria-label="任务关键指标">
      <article v-for="kpi in kpis" :key="kpi.label" class="kpi-card" :class="`is-${kpi.tone}`">
        <i>{{ kpi.icon }}</i>
        <div><span>{{ kpi.label }}</span><strong>{{ statisticsLoading ? '—' : (kpi.value ?? '—') }}</strong><small>{{ kpi.note }}</small></div>
      </article>
    </section>

    <section class="overview-grid">
      <article class="panel trend-panel">
        <header><div><h2>任务趋势</h2><p>{{ trendCaption }}</p></div><em>单位：个</em></header>
        <div class="chart-wrap">
          <div ref="trendContainer" class="chart"></div>
          <div v-if="statisticsLoading" class="panel-state">正在加载趋势数据…</div>
          <div v-else-if="appliedFilters.range.length?!!tasksError:!statistics?.trend" class="panel-state error">趋势数据暂不可用</div>
          <div v-else-if="!trendItems.length" class="panel-state">暂无任务趋势数据</div>
        </div>
      </article>

      <article class="panel status-panel">
        <header><div><h2>任务状态分布</h2><p>当前任务全生命周期状态</p></div></header>
        <div class="chart-wrap">
          <div ref="statusContainer" class="chart"></div>
          <div v-if="statisticsLoading" class="panel-state">正在加载状态统计…</div>
          <div v-else-if="!statistics?.taskSummary" class="panel-state error">状态统计暂不可用</div>
          <div v-else-if="!statusItems.length" class="panel-state">暂无任务状态数据</div>
        </div>
      </article>

      <article class="panel ranking-panel">
        <header><div><h2>场景任务排行</h2><p>按任务总数由高到低排列</p></div></header>
        <div v-if="statisticsLoading" class="panel-state standalone">正在加载场景数据…</div>
        <div v-else-if="!statistics?.sceneStats" class="panel-state standalone error">场景排行暂不可用</div>
        <div v-else-if="!sceneRanking.length" class="panel-state standalone">暂无场景任务数据</div>
        <ol v-else class="ranking-list">
          <li v-for="(scene, index) in sceneRanking" :key="scene.sceneId || scene.sceneCode">
            <b>{{ index + 1 }}</b>
            <div>
              <span><strong>{{ scene.sceneName }}</strong><em>{{ scene.taskCount }} 个任务</em></span>
              <i><u :style="{ width: `${scene.taskCount / maxSceneTasks * 100}%` }"></u></i>
              <small v-if="scene.taskStatusCounts?.length" class="scene-statuses">
                <span v-for="item in scene.taskStatusCounts" :key="item.status">{{ item.desc }} {{ item.count }}</span>
              </small>
              <small v-else class="scene-statuses">状态统计暂不可用</small>
            </div>
          </li>
        </ol>
      </article>

      <article class="panel efficiency-panel">
        <header><div><h2>办理效能</h2><p>根据当前筛选的任务明细计算</p></div></header>
        <div v-if="tasksLoading && !statistics" class="panel-state standalone">正在计算办理效能…</div>
        <div v-else-if="tasksError && statisticsError" class="panel-state standalone error">办理效能暂不可用</div>
        <div v-else-if="!tasksLoading && !tasks.length && !taskSummary?.total" class="panel-state standalone">暂无可统计的任务</div>
        <div v-else class="efficiency-grid">
          <div v-for="item in efficiencyItems" :key="item.label" :class="`is-${item.tone}`">
            <span>{{ item.label }}</span><strong>{{ tasksLoading ? '—' : item.value }}</strong><small>{{ tasksLoading ? '任务明细加载中' : item.note }}</small>
          </div>
        </div>
      </article>
    </section>
  </TaskCenterLayout>
</template>

<style scoped lang="scss">
.overview-filters{flex:none;display:grid;gap:5px;margin-bottom:8px;padding:8px 10px;border:1px solid var(--ui-border);border-radius:8px;background:var(--ui-panel-background)}
.filter-row{display:flex;align-items:center;gap:8px;min-width:0}.filter-row>b{flex:none;width:30px;font-size:12px;font-weight:500;color:var(--ui-muted)}.filter-options{display:flex;align-items:center;flex:1;min-width:0;gap:4px;flex-wrap:wrap}.filter-options button,.filter-reset{flex:none;border:1px solid transparent;border-radius:4px;background:transparent;color:var(--ui-text);font:inherit;font-size:12px;line-height:20px;padding:2px 9px;cursor:pointer;white-space:nowrap}.filter-options button:hover{background:var(--ui-hover)}.filter-options button[aria-pressed=true]{color:#ffb45d;border-color:#f59a454d;background:#f59a4525;font-weight:600}.filter-options button:disabled{cursor:not-allowed;opacity:.65}.filter-reset{color:var(--ui-muted);border-color:var(--ui-border)}.scene-options{max-height:66px;overflow:auto;align-content:flex-start}.filter-options>span{font-size:12px;color:var(--ui-muted)}
.filter-options :deep(.el-date-editor){flex:none;width:240px;height:28px;background:var(--ui-input);box-shadow:0 0 0 1px var(--ui-border) inset;--el-input-text-color:var(--ui-text);--el-text-color-regular:var(--ui-text)}.filter-options :deep(input),.filter-options :deep(.el-range-separator){color:var(--ui-text)}.overview-filter-error{flex:none;color:#ffb39e;font-size:12px;margin:0 0 5px}
:global(.overview-date-popper){--el-bg-color-overlay:var(--ui-modal-background);--el-text-color-regular:var(--ui-text);--el-text-color-primary:var(--ui-text);--el-border-color-lighter:var(--ui-border);--el-fill-color-blank:var(--ui-modal-background);--el-datepicker-inrange-bg-color:#1a607480;background:var(--ui-modal-background)!important;color:var(--ui-text)}
.overview-actions { display: flex; align-items: center; gap: 14px; }
.overview-actions span { color: #8997a7; font-size: 12px; }
.overview-actions button, .error-banner button {
  height: 34px;
  padding: 0 15px;
  color: #fff;
  background: #2389d3;
  border: 1px solid #1880c8;
  border-radius: 4px;
  cursor: pointer;
}
.overview-actions button:disabled { opacity: .6; cursor: wait; }
.error-banner {
  min-height: 42px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  margin-bottom: 14px;
  padding: 8px 13px;
  color: #a74e4e;
  background: #fff4f3;
  border: 1px solid #f0cfcb;
  border-radius: 5px;
  font-size: 13px;
}
.error-banner button { height: 28px; color: #b04b4b; background: #fff; border-color: #e1aaa5; }
.kpi-grid { display: grid; grid-template-columns: repeat(5, minmax(150px, 1fr)); gap: 14px; }
.kpi-card {
  min-height: 112px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px;
  background: #fff;
  border: 1px solid #e3e9ef;
  border-radius: 6px;
  box-shadow: 0 3px 12px #2449690b;
}
.kpi-card > i {
  width: 46px;
  height: 46px;
  flex: 0 0 46px;
  display: grid;
  place-items: center;
  color: #2f8bd1;
  background: #e9f5fd;
  border-radius: 50%;
  font-size: 20px;
  font-style: normal;
}
.kpi-card span, .kpi-card strong, .kpi-card small { display: block; }
.kpi-card span { color: #758598; font-size: 13px; }
.kpi-card strong { margin: 3px 0 2px; color: #263b52; font-size: 27px; line-height: 1.15; }
.kpi-card small { color: #a2aebb; font-size: 12px; }
.kpi-card.is-cyan > i { color: #1a9daf; background: #e5f7f7; }
.kpi-card.is-orange > i { color: #dc8a2f; background: #fff3e4; }
.kpi-card.is-purple > i { color: #7264d6; background: #f0edff; }
.kpi-card.is-green > i { color: #2eaa7c; background: #e6f7f0; }
.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(320px, .85fr);
  gap: 14px;
  margin-top: 14px;
}
.panel {
  min-height: 300px;
  overflow: hidden;
  background: #fff;
  border: 1px solid #e3e9ef;
  border-radius: 6px;
  box-shadow: 0 3px 12px #2449690b;
}
.panel > header {
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 18px;
  border-bottom: 1px solid #edf1f4;
}
.panel h2, .panel p { margin: 0; }
.panel h2 { color: #2a3d52; font-size: 18px; font-weight: 600; }
.panel p { margin-top: 5px; color: #99a5b2; font-size: 12px; }
.panel header > em { color: #a3afba; font-size: 12px; font-style: normal; }
.chart-wrap { position: relative; height: 246px; }
.chart { width: 100%; height: 100%; }
.panel-state {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #9aa7b4;
  background: #fff;
  font-size: 13px;
}
.panel-state.error { color: #bd6565; }
.panel-state.standalone { position: static; min-height: 220px; }
.ranking-list { margin: 0; padding: 15px 20px 10px; list-style: none; }
.ranking-list li { display: flex; align-items: center; gap: 11px; min-height: 42px; }
.ranking-list li > b {
  width: 23px;
  height: 23px;
  flex: 0 0 23px;
  display: grid;
  place-items: center;
  color: #7e8d9d;
  background: #eef2f5;
  border-radius: 50%;
  font-size: 12px;
}
.ranking-list li:nth-child(-n+3) > b { color: #fff; background: #318ed3; }
.ranking-list li > div { min-width: 0; flex: 1; }
.ranking-list span { display: flex; justify-content: space-between; gap: 8px; }
.ranking-list strong { overflow: hidden; color: #526477; font-size: 14px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.ranking-list em { color: #8f9dac; font-size: 12px; font-style: normal; white-space: nowrap; }
.ranking-list i { height: 5px; display: block; margin-top: 6px; overflow: hidden; background: #eef2f5; border-radius: 3px; }
.ranking-list u { height: 100%; display: block; min-width: 3px; background: linear-gradient(90deg, #46a9df, #2684cb); border-radius: 3px; }
.scene-statuses { display: flex!important; flex-wrap: wrap; gap: 4px 9px; margin-top: 5px; color: #8b99a7; font-size: 12px; }
.scene-statuses span { display: inline; }
.efficiency-grid { min-height: 220px; display: grid; grid-template-columns: repeat(4, 1fr); align-items: center; padding: 20px 18px; }
.efficiency-grid > div { min-width: 0; padding: 12px 18px; text-align: center; border-right: 1px solid #edf1f4; }
.efficiency-grid > div:last-child { border-right: 0; }
.efficiency-grid span, .efficiency-grid strong, .efficiency-grid small { display: block; }
.efficiency-grid span { color: #77889a; font-size: 12px; }
.efficiency-grid strong { margin: 10px 0 8px; color: #2f8bd1; font-size: 27px; }
.efficiency-grid small { overflow: hidden; color: #a0acb8; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.efficiency-grid .is-green strong { color: #31a779; }
.efficiency-grid .is-purple strong { color: #7467d4; }
.efficiency-grid .is-orange strong { color: #df8b31; }
@media (max-width: 1280px) {
  .kpi-grid { gap: 9px; }
  .kpi-card { gap: 9px; padding: 14px 11px; }
  .kpi-card > i { width: 38px; height: 38px; flex-basis: 38px; }
  .overview-grid { grid-template-columns: minmax(0, 1.4fr) minmax(290px, .8fr); }
}
@media (max-height: 820px) {
  .kpi-card { min-height: 92px; }
  .panel { min-height: 265px; }
  .chart-wrap { height: 210px; }
  .panel-state.standalone, .efficiency-grid { min-height: 185px; }
}

/* Keep the page inside the viewport; only lower panels may scroll. */
.task-overview-page{min-width:0;overflow:hidden;}
.task-overview-page :deep(.task-center-content) { display: flex; flex-direction: column; overflow: hidden; }
.task-overview-page :deep(.content-heading) { flex: none; }
.task-overview-page :deep(.content-body) { display: flex; flex: 1; min-height: 0; flex-direction: column; overflow: hidden; box-sizing:border-box; }
.kpi-grid { flex: none; }
.kpi-card { border-radius: 8px; box-shadow: 0 4px 16px #2449690d; }
.kpi-card strong { font-variant-numeric: tabular-nums; }
.overview-grid { flex: 1; min-height: 0; overflow:auto; grid-template-rows: minmax(170px, 1fr) minmax(170px, 1fr); }
.panel { min-height: 0; display: flex; flex-direction: column; border-radius: 8px; box-shadow: 0 4px 16px #2449690d; }
.panel > header { flex: none; }
.chart-wrap { flex: 1; min-height: 0; height: auto; }
.ranking-list { flex: 1; display: flex; flex-direction: column; justify-content: space-evenly; gap: 8px; overflow: auto; }
.ranking-list li { min-height: 46px; }
.ranking-list i { height: 7px; }
.ranking-list strong { font-size: 14px; }
.scene-statuses { font-size: 12px; }
.efficiency-grid { flex: 1; min-height: 0; overflow:auto; }
.panel-state.standalone { flex: 1; min-height: 0; }
@media (max-width: 900px) {
  .overview-grid { grid-template-columns: 1fr; grid-template-rows: repeat(4, minmax(260px, auto)); }
}
</style>
