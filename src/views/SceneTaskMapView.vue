<script setup lang="ts">
import { useFillPage } from '@/composables/useFillPage'
import MapBackgroundControl from '@/components/collection/CollectionBasemapControl.vue'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Picture } from '@element-plus/icons-vue'
import LandSceneMap from '@/components/land-supervision/LandSceneMap.vue'
import LandOverviewFrame from '@/components/land-supervision/LandOverviewFrame.vue'
import LandImageComparison from '@/components/land-supervision/LandImageComparison.vue'
import { getGovernanceTaskDetail, getGovernanceTaskGeometry, getGovernanceTaskPage, type GovernanceTask } from '@/api/governance-task'
import { monitorPage, monitorDetail, monitorRange, type MonitorTask } from '@/api/monitor'
import { listEnabledMapServices, type MapServiceItem } from '@/api/map-service'
import { topicRole } from '@/utils/geographic-topic'
import { landPolygons } from '@/utils/land-supervision-adapter'
import { listForestryScopes } from '@/api/forestry-scopes'
import type { LandGeometry, LandStage, LandTopicObject } from '@/types/land-supervision'
import { useUserStore } from '@/stores/user'
import { canManageMonitorTask, useMonitorSceneWorkbenchAccess, useTaskWorkbenchAccess } from '@/composables/useTaskWorkbenchAccess'
import { isMonitorScene, monitorSceneName } from '@/utils/monitor-scene'
import { monitorTaskStatusLabel } from '@/utils/reclamation-monitor-status'
import '@/styles/land-supervision.scss'

const backdropMap=ref<InstanceType<typeof LandSceneMap>>()
const props = defineProps<{ sceneCode: string }>()
const user = useUserStore(), router = useRouter()
const supply = computed(() => isMonitorScene(props.sceneCode))
const forestry = computed(() => props.sceneCode === 'FOREST_LAW_ENFORCE')
type Item = { id:string; name:string; taskNo?:string; status?:number; statusName?:string; description?:string; geometry?:LandGeometry; geometryError?:string; stage:LandStage; topicObjectId?:string|number }
/** 监测任务与业务任务的公共字段子集，供列表统一使用。 */
type TaskListRow = { id:string|number; name:string; taskNo?:string; taskStatus?:number; taskStatusDesc?:string; description?:string; sceneCode?:string|null; topicObjectId?:string|number }
/** topicObjectId 只存在于监测任务上，业务任务没有该字段，读取前先判断。 */
function toTaskListRow(item: MonitorTask | GovernanceTask): TaskListRow {
  return {
    id: item.id,
    name: item.name,
    taskNo: item.taskNo,
    taskStatus: item.taskStatus,
    taskStatusDesc: item.taskStatusDesc,
    description: item.description,
    sceneCode: item.sceneCode ?? undefined,
    topicObjectId: 'topicObjectId' in item ? item.topicObjectId : undefined,
  }
}
const tasks=ref<Item[]>([]), services=ref<MapServiceItem[]>([]), imageryId=ref(''), selected=ref<Item>(), focus=ref<LandGeometry>()
const scopes=shallowRef<LandTopicObject[]>([]),scopeError=ref('')
const comparison=ref(false), beforeId=ref(''), afterId=ref('')
// 监测专题的入口已放到任务行内，选中卡片不再需要逐任务校验，避免重复请求。
const canOpenTask=useTaskWorkbenchAccess(computed(()=>supply.value?undefined:selected.value?.id),computed(()=>supply.value?undefined:props.sceneCode))
const canEnterTasks=useMonitorSceneWorkbenchAccess(computed(()=>supply.value?props.sceneCode:undefined))
const keyword=ref(''), status=ref(''), page=ref(1), busy=ref(false), error=ref(''), geometryWarning=ref(''), imageError=ref('')
const entryError=ref(''), openingTaskId=ref('')
const statsCollapsed=ref(false), tasksCollapsed=ref(false)
const imagery=computed(()=>services.value.find(item=>String(item.id)===imageryId.value))
const mapScopes=computed(()=>forestry.value?scopes.value:[])
const mapNotice=computed(()=>[error.value,entryError.value,geometryWarning.value,scopeError.value].filter(Boolean).join(' '))
const filtered=computed(()=>tasks.value.filter(item=>(!keyword.value.trim()||`${item.name} ${item.taskNo||''}`.toLowerCase().includes(keyword.value.trim().toLowerCase()))&&(!status.value||String(item.status)===status.value)))
const taskItems=ref<HTMLElement>(),pageSize=ref(10)
useFillPage(taskItems, page, pageSize, () => filtered.value.length, undefined, '.land-task-item')
const pages=computed(()=>Math.max(1,Math.ceil(filtered.value.length/pageSize.value)))
const visible=computed(()=>filtered.value.slice((page.value-1)*pageSize.value,page.value*pageSize.value))
const statuses=computed(()=>[...new Map(tasks.value.filter(item=>item.status!=null).map(item=>[String(item.status),item.statusName||`状态 ${item.status}`])).entries()])
let version=0
watch([keyword,status],()=>{page.value=1})
async function load(refresh = false){
  const request=++version, deptId=user.activeDeptId, scene=props.sceneCode
  busy.value=true;error.value='';entryError.value='';geometryWarning.value='';imageError.value='';scopeError.value='';scopes.value=[];selected.value=undefined;focus.value=undefined;tasks.value=[];comparison.value=false;beforeId.value='';afterId.value='';services.value=[]
  const imageJob=supply.value ? Promise.resolve() : listEnabledMapServices(deptId).then(items=>{if(request===version)services.value=items.filter(item=>topicRole(item,[])==='imagery')}).catch(reason=>{if(request===version)imageError.value=reason instanceof Error?reason.message:'影像读取失败'})
  let shown: Awaited<ReturnType<typeof listForestryScopes>> | undefined
  function showScopes(items: Awaited<ReturnType<typeof listForestryScopes>>) {
    if (request !== version || items === shown) return
    shown = items
    scopes.value = items.flatMap(item => item.geometry
      ? [{id:item.id, name:item.name, geometry:item.geometry, objectType:'SCOPE' as const}] : [])
  }
  const scopeJob = forestry.value && deptId
    ? listForestryScopes(deptId, {account:user.currentUser, refresh, onPreview:showScopes}).then(items => {
        if (request !== version) return
        showScopes(items)
        const missing = items.length - scopes.value.length
        if (missing) scopeError.value = '有 '+missing+' 个监管范围缺少有效边界，无法显示。'
      }).catch(reason => {
        if (request === version) scopeError.value = reason instanceof Error ? reason.message : '监管范围读取失败'
      })
    : Promise.resolve()
  try {
    const rows:Item[]=[];let number=1, received=0, excluded=0
    const seen=new Set<string>()
    for(;;number++){
      // 监测任务与业务任务来自不同接口，字段并不完全一致；
      // 统一归一化成列表所需字段后再使用，避免把联合类型当成单一类型访问。
      let records: TaskListRow[], total: number
      if(supply.value){
        const page=await monitorPage(number,deptId,scene as 'LAND_RECLAMATION_SUPERVISE' | 'LAND_SUPPLY_POST_SUPERVISE')
        records=page.records.map(toTaskListRow); total=page.total
      }else{
        const page=await getGovernanceTaskPage({pageNum:number,pageSize:100,deptId,sceneCode:scene})
        records=page.records.map(toTaskListRow); total=page.total
      }
      if(request!==version)return
      if(!Number.isInteger(Number(total))||Number(total)<0)throw new Error('任务列表未返回有效总数，请重试。')
      if(!records.length&&received<Number(total))throw new Error('任务列表分页不完整，请重试。')
      // A missing sceneCode cannot establish which monitoring topic owns the task.
      const missingScenes = await Promise.all(records.map(async item => {
        if (!supply.value || item.sceneCode) return item.sceneCode
        try { return (await getGovernanceTaskDetail(String(item.id)))?.task.sceneCode || '' }
        catch { return '' }
      }))
      if(request!==version)return
      for(const [index,item] of records.entries()){
        const id=String(item.id)
        if(seen.has(id))throw new Error('任务列表包含重复记录，请重试。')
        seen.add(id);received++
        if(missingScenes[index]!==scene){excluded++;continue}
        rows.push({id,name:item.name,taskNo:item.taskNo,status:item.taskStatus,statusName:item.taskStatusDesc,description:item.description,stage:(item.taskStatus===5?'CLOSED':'NOT_STARTED') as LandStage,topicObjectId:item.topicObjectId})
      }
      if(received>=Number(total))break
    }
    tasks.value=rows
    let next=0, failures=0
    // 监测任务的范围在关联专题对象上、状态在监测详情里，两者都需要额外请求；
    // 用同一个并发池串行补齐，避免按任务数成倍放大并发。
    const concurrency=supply.value?3:4
    await Promise.all(Array.from({length:Math.min(concurrency,rows.length)},async()=>{for(let i=next++;i<rows.length;i=next++){
      const item=rows[i]!
      try{item.geometry=landPolygons(await getGovernanceTaskGeometry(item.id,undefined,false,deptId))}catch(reason){item.geometryError=reason instanceof Error?reason.message:'范围读取失败';failures++}
      // 监测任务列表不返回 topicObjectId 与状态，二者都在监测详情里；先取一次详情，
      // 再用详情里的 topicObjectId 回退读取监测范围，避免明明有范围却显示“暂无任务范围”。
      if(supply.value&&(!item.geometry||!item.statusName||item.topicObjectId==null)){
        try{
          const detail=await monitorDetail(item.id)
          if(detail.topicObjectId!=null)item.topicObjectId=detail.topicObjectId
          if(!item.statusName)item.statusName=monitorTaskStatusLabel(detail)
        }catch{ /* 详情读取失败时保持原状，不推测状态或范围 */ }
      }
      // 与工作台、任务详情保持一致：任务几何读不到时回退到监测范围对象，
      // 否则统计里的“已显示范围”会偏小，地图上也缺少对应色块。
      if(!item.geometry&&item.topicObjectId!=null){
        try{
          const range=await monitorRange(item.topicObjectId,deptId,scene as 'LAND_RECLAMATION_SUPERVISE'|'LAND_SUPPLY_POST_SUPERVISE')
          item.geometry=landPolygons(range.geometry)
          if(item.geometry)item.geometryError=undefined
        }catch(reason){ if(!item.geometryError)item.geometryError=reason instanceof Error?reason.message:'监测范围读取失败' }
      }
    }}))
    if(request!==version)return
    tasks.value=[...rows]
    if(selected.value){
      const current=tasks.value.find(item=>item.id===selected.value?.id)
      if(current){selected.value=current;focus.value=current.geometry?{...current.geometry}:undefined}
    }
    geometryWarning.value=[excluded?`${excluded} 条任务的场景不匹配或未返回场景编码，未显示；请核对后端分页接口。`:'',failures?`${failures} 个任务的范围读取失败，地图可能不完整。`:''].filter(Boolean).join(' ')
  } catch(reason){if(request===version)error.value=reason instanceof Error?reason.message:'任务读取失败'}
  finally{await Promise.all([imageJob,scopeJob]);if(request===version)busy.value=false}
}
function choose(id:string){const item=tasks.value.find(row=>row.id===id);if(!item)return;entryError.value='';if(selected.value?.id!==id){comparison.value=false;beforeId.value='';afterId.value=''}selected.value=item;focus.value=item.geometry?{...item.geometry}:undefined}
function compareChosen(before:string,after:string){beforeId.value=before;afterId.value=after;comparison.value=false}
async function openTask(item:Item){
  if(!item)return
  if(supply.value){
    if(!canEnterTasks.value||openingTaskId.value)return
    const id=String(item.id),scene=props.sceneCode
    openingTaskId.value=id;entryError.value=''
    try{
      const allowed=await canManageMonitorTask(id,String(user.currentUser?.id||''),user.currentUser?.role,user.activeDeptId,scene,user.isActiveDepartmentAdmin)
      if(scene!==props.sceneCode||!canEnterTasks.value)return
      if(!allowed){entryError.value='当前账号无权进入该任务工作台，请联系场景负责人。';return}
      void router.push({name:'workspace',params:{sceneId:scene,taskId:id}})
    }catch{entryError.value='工作台入口校验失败，请稍后重试。'}
    finally{if(openingTaskId.value===id)openingTaskId.value=''}
    return
  }
  if(canOpenTask.value&&selected.value?.id===item.id)void router.push({name:'workspace',params:{sceneId:props.sceneCode,taskId:item.id}})
}
watch([()=>props.sceneCode,()=>user.activeDeptId],()=>void load(),{immediate:true})
onBeforeUnmount(()=>{version++})
</script>

<template>
  <section class="land-topic land-regulatory-topic" data-map-labels="layer" :aria-label="supply?(monitorSceneName(sceneCode)||'监测专题地图'):'林业执法专题地图'">
    <LandOverviewFrame v-slot="{ collapsed, host }">
      <main class="land-map-panel" :aria-busy="busy">
        <LandSceneMap ref="backdropMap" :background-controls="true" :regions="[]" :objects="mapScopes" :tasks="tasks" all-tasks :selected-id="selected?.id" :focus="focus" :imagery="imagery" @select="choose" />
        <nav class="land-map-toolbar" aria-label="场景地图操作"><MapBackgroundControl v-if="backdropMap?.map" :map="backdropMap.map"/></nav>
        <div v-if="mapNotice" class="land-map-notice" role="alert">{{ mapNotice }}<button v-if="error||scopeError" @click="load(true)">重试</button></div><div v-if="imageError" class="land-image-error">影像目录：{{ imageError }}</div>
        <article v-if="selected" class="land-selected-card"><header><h2>{{ selected.name }}</h2><button aria-label="关闭选中任务" @click="selected=undefined;comparison=false">×</button></header><p>{{ selected.taskNo||'暂无编号' }} · {{ selected.statusName||'状态未返回' }}</p><p v-if="selected.description">{{ selected.description }}</p><p v-if="!selected.geometry">{{ selected.geometryError||'暂无可显示的任务范围。' }}</p><footer v-if="!supply"><button :disabled="!selected.geometry" @click="comparison=true"><Picture />历史影像对比</button><button v-if="canOpenTask" class="primary" @click="openTask(selected)">进入工作台 →</button></footer></article>
      </main>
      <aside class="land-right-panel" :inert="collapsed" :aria-hidden="collapsed" :class="{'statistics-collapsed':statsCollapsed,'tasks-collapsed':tasksCollapsed}">
        <section class="land-statistics land-panel" :class="{'panel-collapsed':statsCollapsed}"><header><button class="land-panel-toggle" :aria-expanded="!statsCollapsed" @click="statsCollapsed=!statsCollapsed"><h2>场景统计</h2><span>{{ statsCollapsed?'＋':'−' }}</span></button></header><div class="land-stat-grid"><div><span>{{ supply?'监测任务数':'执法任务数' }}</span><div class="land-stat-value"><b>{{ error||busy?'—':tasks.length }}</b><small>个</small></div></div><div><span>已显示范围</span><div class="land-stat-value"><b>{{ error||busy?'—':tasks.filter(item=>item.geometry).length }}</b><small>个</small></div></div></div><p v-if="geometryWarning">范围数量可能不完整。</p></section>
        <section class="land-task-panel land-panel" :class="{'panel-collapsed':tasksCollapsed}"><header><button class="land-panel-toggle" :aria-expanded="!tasksCollapsed" @click="tasksCollapsed=!tasksCollapsed"><h2>{{ supply?'监测任务':'执法任务' }}</h2><span>{{ tasksCollapsed?'＋':'−' }}</span></button></header><div class="land-task-filters"><input v-model="keyword" placeholder="搜索任务名称、编号" aria-label="搜索场景任务"/><ElSelect :append-to="host" v-model="status" :empty-values="[null,undefined]" class="system-select" popper-class="system-select-options" aria-label="筛选任务状态"><ElOption value="" label="全部状态"/><ElOption v-for="[value,label] in statuses" :key="value" :value="value" :label="label"/></ElSelect></div><div ref="taskItems" class="land-task-items" :aria-busy="busy"><p v-if="busy">正在加载任务及范围…</p><p v-else-if="!visible.length">当前条件下暂无任务</p><div v-for="item in visible" :key="item.id" class="land-task-item" :class="{selected:selected?.id===item.id,'has-entry':supply&&canEnterTasks}"><button type="button" class="land-task-select" :aria-pressed="selected?.id===item.id" @click="choose(item.id)"><span class="land-task-title">{{ item.name }}</span><span class="land-task-stage">{{ item.statusName||'状态未返回' }}</span><small>{{ item.taskNo||'暂无编号' }}</small></button><button v-if="supply&&canEnterTasks" type="button" class="land-task-enter" :disabled="openingTaskId===String(item.id)" :aria-busy="openingTaskId===String(item.id)" :aria-label="`进入${item.name}的工作台`" @click="openTask(item)">进入工作台<span aria-hidden="true">→</span></button></div></div><footer class="land-pagination"><span class="page-record-count">共 <b>{{ filtered.length }}</b> 条记录　每页显示 <b>{{ pageSize }}</b> 条</span><button :disabled="page<=1||busy" @click="page--">上一页</button><span>{{ page }} / {{ pages }}</span><button :disabled="page>=pages||busy" @click="page++">下一页</button></footer></section>
      </aside>
      <LandImageComparison :host="host" v-if="!supply && comparison && selected?.geometry" :geometry="selected.geometry" :services="services" :before-id="beforeId" :after-id="afterId" @close="comparison=false" @choose="compareChosen" />
    </LandOverviewFrame>
  </section>
</template>
