<script setup lang="ts">
import { useFillPage } from '@/composables/useFillPage'
import { firstLevelDepartmentOptions } from '@/utils/department-options'
import { computed, ref, watch } from 'vue'
import { ApiBusinessError } from '@/api/client'
import type { DepartmentOption } from '@/api/auth'
import { getDepartmentList } from '@/api/account-management'
import { FORESTRY_TOPIC } from '@/api/forestry-scopes'
import { getBizSceneList } from '@/api/scene'
import { adminResourcePage, adminResourceDetail, deleteAdminResource, purgeAdminResource, batchPurgeAdminResources, batchDeleteAdminResources, restoreAdminResource, forceAdminTaskStatus, type AdminResource, type AdminResourceKind } from '@/api/admin-resources'
import { getTaskWorkflow } from '@/api/task-workflow'
import { monitorDetail } from '@/api/monitor'
import type { GovernanceTask, GovernanceTaskStatus } from '@/api/governance-task'
import { projectTaskListWorkflow } from '@/utils/task-list-workflow'
import { reclamationMonitorState } from '@/utils/reclamation-monitor-status'
import { isMonitorScene } from '@/utils/monitor-scene'
import { useUserStore } from '@/stores/user'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'

type AdminResourceRow = AdminResource & { displayTaskStatusDesc?: string }
const props=defineProps<{kind:'task'|'abnormal'}>()
const category = ref<'abnormal' | 'scope'>('abnormal')
const resourceKind = computed<AdminResourceKind>(() => props.kind === 'task' ? 'task' : category.value)
const isScope = computed(() => resourceKind.value === 'scope')
const user=useUserStore(), isAdmin=computed(()=>user.currentUser?.role==='ADMIN')
const title=computed(()=>props.kind==='task'?'任务管理':'图斑管理')
const departments=ref<DepartmentOption[]>([]),deptId=ref(''),keyword=ref(''),deletedFilter=ref<number|''>(''),page=ref(1),total=ref(0)
const rows=ref<AdminResourceRow[]>([]),loading=ref(false),busy=ref(false),error=ref(''),notice=ref(''),workflowWarning=ref(''),selected=ref<AdminResourceRow>(),detailLoading=ref(false)
const statusTarget=ref<AdminResourceRow>(),targetStatus=ref<number|''>(''),reason=ref('')
const purgeTarget = ref<AdminResourceRow>()
const deleteTarget=ref<AdminResourceRow>(),restoreTarget=ref<AdminResourceRow>()
const selectedIds=ref<string[]>([]),batchDeleteOpen=ref(false)
const batchPurgeOpen=ref(false)
let requestVersion=0,detailVersion=0,deptVersion=0
const pageSize=ref(10), resourceTable=ref<HTMLElement>()
useFillPage(resourceTable, page, pageSize, () => total.value, load)
const sceneCode=ref(''),statusFilter=ref<number|''>(''),sceneOptions=ref<Array<{code:string;name:string}>>([])
let sceneRequestVersion=0
const statusNames=['待执行','执行中','待核查','已失败','已取消','已完成']
const abnormalStatuses:Record<number,string>={[-1]:'待人工审核',0:'待核查',1:'核查中',2:'已处置',3:'已销号',4:'已忽略'}
const abnormalStatusOptions=[{value:-1,label:'待人工审核'},{value:0,label:'待核查'},{value:1,label:'核查中'},{value:2,label:'已处置'},{value:3,label:'已销号'},{value:4,label:'已忽略'}]
const resourceStatusOptions=computed(()=>props.kind==='task'?statusNames.map((label,value)=>({value,label})):abnormalStatusOptions)
async function loadSceneOptions(){const request=++sceneRequestVersion;const scope=deptId.value;sceneOptions.value=[];if(!scope)return;try{const result=await getBizSceneList({deptId:scope});if(request!==sceneRequestVersion)return;sceneOptions.value=[...new Map(result.filter(item=>item.sceneCode).map(item=>[item.sceneCode,{code:item.sceneCode,name:item.sceneName||item.sceneCode}])).values()]}catch{if(request===sceneRequestVersion)sceneOptions.value=[]}}
const selectedDeptName=computed(()=>departments.value.find(d=>d.deptId===deptId.value)?.deptName||user.currentUser?.deptList?.find(d=>String(d.deptId)===deptId.value)?.deptName|| (deptId.value?`部门 ${deptId.value}`:'未选择部门'))
/** 筛选只列一级部门；若当前视角本身是二级部门，仍保留它以免下拉显示为空。 */
const departmentOptions=computed(()=>{
  const roots=firstLevelDepartmentOptions(departments.value)
  const current=departments.value.find(item=>item.deptId===deptId.value)
  return current&&!roots.some(item=>item.deptId===current.deptId)?[...roots,current]:roots
})
const recycleMode=computed(()=>Number(deletedFilter.value)===1)
const canBatchPurge=computed(()=>resourceKind.value!=='scope'&&recycleMode.value)
const selectableRows=computed(()=>rows.value.filter(item=>canBatchPurge.value?Number(item.deleted)===1:Number(item.deleted)!==1))
const selectedResourceIds=computed(()=>selectableRows.value.filter(item=>selectedIds.value.includes(String(item.id))).map(item=>item.id))
const allSelectableSelected=computed(()=>selectableRows.value.length>0&&selectableRows.value.every(item=>selectedIds.value.includes(String(item.id))))
const someSelectableSelected=computed(()=>selectableRows.value.some(item=>selectedIds.value.includes(String(item.id))))
function isSelectableRow(item:AdminResource){return canBatchPurge.value?Number(item.deleted)===1:Number(item.deleted)!==1}
function toggleAllSelection(event:Event){
  const checked=(event.target as HTMLInputElement).checked
  const ids=selectableRows.value.map(item=>String(item.id))
  if(!checked){selectedIds.value=selectedIds.value.filter(value=>!ids.includes(value));return}
  selectedIds.value=[...new Set([...selectedIds.value,...ids])]
}
function itemName(item:AdminResource){return item.name||item.title||'未命名'}
function itemStatus(item:AdminResourceRow){if(isScope.value)return item.handleStatusName||'—';if(props.kind==='task'){const status=Number(item.taskStatus);return (Number.isInteger(status)&&statusNames[status])||item.taskStatusDesc||'未知'}const status=Number(item.handleStatus);return (Number.isInteger(status)&&abnormalStatuses[status])||item.handleStatusName||'未知'}
function taskStatusProjectionLabel(item:AdminResourceRow){return item.displayTaskStatusDesc&&item.displayTaskStatusDesc!==itemStatus(item)?isMonitorScene(item.sceneCode)?'监测状态':'流程状态':''}
function toggleRowSelection(id:string,event:Event){const checked=(event.target as HTMLInputElement).checked;selectedIds.value=checked?[...new Set([...selectedIds.value,id])]:selectedIds.value.filter(value=>value!==id)}
function toggleRowSelectionFromRow(item:AdminResourceRow,event:MouseEvent){if(!isSelectableRow(item)||busy.value||loading.value)return;const target=event.target;if(target instanceof Element&&target.closest('button,input,select,textarea,a,[role="button"]'))return;const id=String(item.id);selectedIds.value=selectedIds.value.includes(id)?selectedIds.value.filter(value=>value!==id):[...selectedIds.value,id]}
function toGovernanceTask(item:AdminResource):GovernanceTask{
  const status=Number(item.taskStatus)
  const hasKnownStatus=Number.isInteger(status)&&status>=0&&status<statusNames.length
  const taskStatus=(hasKnownStatus?status:0) as GovernanceTaskStatus
  return {id:String(item.id),taskNo:item.taskNo||'',sceneCode:item.sceneCode||'',sceneName:item.sceneName||'',name:item.name||item.title||'',deptName:item.deptName||'',refType:'NONE',executeMode:'MANUAL',taskStatus,taskStatusDesc:(hasKnownStatus?statusNames[taskStatus]:undefined)||item.taskStatusDesc||'未知',priority:0,createTime:item.createTime}
}
async function withEffectiveTaskStatus(item:AdminResource):Promise<{row:AdminResourceRow;warning?:string}>{
  const status=Number(item.taskStatus)
  const numericLabel=Number.isInteger(status)?statusNames[status]||item.taskStatusDesc||'未知':item.taskStatusDesc||'未知'
  // 回收站中的任务不再参与工作流/监测状态投影；相关详情接口可能已不可用。
  if(props.kind!=='task'||Number(item.deleted)===1)return {row:{...item,displayTaskStatusDesc:numericLabel}}
  if(isMonitorScene(item.sceneCode)){
    try{
      const detail=await monitorDetail(String(item.id))
      const state=reclamationMonitorState({taskStatus:Number.isInteger(status)?status:0},detail.monitorNodes||[])
      const label=({pending:'待执行',monitoring:'监测中',paused:'暂停监测',completed:'已完成',unavailable:'暂无监测状态'} as const)[state]
      return {row:{...item,displayTaskStatusDesc:label}}
    }catch(reason){
      const detail=reason instanceof ApiBusinessError?`${reason.message}（业务码 ${reason.code}）`:reason instanceof Error?reason.message:'请求异常'
      return {row:{...item,displayTaskStatusDesc:'监测状态读取失败'},warning:`${item.taskNo||itemName(item)}：监测状态读取失败（${detail}）。`}
    }
  }
  try{
    const projected=projectTaskListWorkflow(toGovernanceTask(item),await getTaskWorkflow(String(item.id)))
    return {row:{...item,displayTaskStatusDesc:projected.taskStatusDesc||numericLabel}}
  }catch{
    return {row:{...item,displayTaskStatusDesc:numericLabel},warning:`${item.taskNo||itemName(item)}：工作流状态读取失败，当前按任务状态字段展示。`}
  }
}
function scopedDept(item?:AdminResource){const current=String(user.activeDeptId||'');if(!isAdmin.value&&(!current||deptId.value!==current))throw new Error('当前部门身份已变化，请刷新后重试。');const actual=String(item?.deptId||deptId.value);if(!deptId.value||actual!==deptId.value)throw new Error('记录所属部门与当前管理范围不一致，请刷新后重试。');return actual}
async function load(){const request=++requestVersion;loading.value=true;error.value='';workflowWarning.value='';selectedIds.value=[];try{const scope=scopedDept();const result=await adminResourcePage(resourceKind.value,{deptId:scope,pageNum:page.value,pageSize:pageSize.value,keyword:keyword.value.trim()||undefined,sceneCode:sceneCode.value||undefined,...(statusFilter.value===''?{}:props.kind==='task'?{taskStatus:statusFilter.value}:{handleStatus:statusFilter.value}),...(deletedFilter.value===''?{}:{deletedFilter:deletedFilter.value})});if(request!==requestVersion)return;total.value=Number(result.total)||0;const lastPage=Math.max(1,Math.ceil(total.value/pageSize.value));if(page.value>lastPage){page.value=lastPage;await load();return}const records=result.records||[];if(props.kind!=='task'){rows.value=records;return}const projected=[...records] as AdminResourceRow[];const warnings:string[]=[];let next=0;const hasReclamationTasks=records.some(item=>isMonitorScene(item.sceneCode)&&Number(item.deleted)!==1);const concurrency=hasReclamationTasks?2:6;await Promise.all(Array.from({length:Math.min(concurrency,records.length)},async()=>{while(next<records.length&&request===requestVersion){const index=next++,item=records[index]!;const outcome=await withEffectiveTaskStatus(item);projected[index]=outcome.row;if(outcome.warning)warnings.push(outcome.warning)}}));if(request!==requestVersion)return;rows.value=projected;workflowWarning.value=warnings.length?`部分任务状态读取失败：${warnings.join('；')}`:''}catch(e){if(request===requestVersion){rows.value=[];total.value=0;error.value=e instanceof Error?e.message:'读取失败'}}finally{if(request===requestVersion)loading.value=false}}
async function showDetail(item:AdminResourceRow){const request=++detailVersion;detailLoading.value=true;selected.value=undefined;error.value='';try{const result=await adminResourceDetail(resourceKind.value,String(item.id),scopedDept(item));if(request===detailVersion){if(String(result.id)!==String(item.id))throw new Error('返回记录不一致');const outcome=await withEffectiveTaskStatus(result);if(request===detailVersion){selected.value=outcome.row;if(outcome.warning)workflowWarning.value=outcome.warning}}}catch(e){if(request===detailVersion)error.value=e instanceof Error?e.message:'详情读取失败'}finally{if(request===detailVersion)detailLoading.value=false}}
async function mutate(item:AdminResource,restore:boolean){if(busy.value)return;const label=props.kind==='task'?'任务':'图斑';if(restore&&(!item.deletedTime||item.recoverable===false))return;if(restore&&resourceKind.value==='abnormal'&&!window.confirm(`确认恢复${label}“${itemName(item)}”？`))return;busy.value=true;error.value='';notice.value='';try{const scope=scopedDept(item);await (restore?restoreAdminResource:deleteAdminResource)(resourceKind.value,String(item.id),scope);selected.value=undefined;notice.value=`${label}已${restore?'恢复':'删除'}`;await load()}catch(e){error.value=e instanceof Error?e.message:'操作失败'}finally{deleteTarget.value=undefined;restoreTarget.value=undefined;busy.value=false}}
async function confirmPurge() {
  const item = purgeTarget.value
  if (!item || busy.value || loading.value) return
  const version = deptVersion
  const kind = resourceKind.value
  busy.value = true
  error.value = notice.value = ''
  try {
    if (Number(item.deleted) !== 1 || !rows.value.includes(item)) throw new Error('记录状态已变化，请刷新回收站后重试。')
    await purgeAdminResource(kind, String(item.id), scopedDept(item))
    if (version !== deptVersion) return
    notice.value = (kind === 'task' ? '任务' : '图斑') + '已彻底删除'
    await load()
  } catch (reason) {
    if (version !== deptVersion) return
    error.value = reason instanceof Error ? reason.message : '彻底删除失败，请刷新回收站核对。'
    if (reason instanceof ApiBusinessError && ['10201','10230'].includes(reason.code)) {
      await load()
      if (version === deptVersion && !error.value) error.value = '该记录已不存在或已移出回收站，列表已刷新。'
    }
  } finally {
    purgeTarget.value = undefined
    busy.value = false
  }
}
async function confirmBatchDelete(){const ids=selectedResourceIds.value;if(!ids.length||busy.value)return;const label=props.kind==='task'?'任务':'图斑';busy.value=true;error.value='';notice.value='';try{await batchDeleteAdminResources(resourceKind.value,ids,scopedDept());batchDeleteOpen.value=false;selected.value=undefined;notice.value=`已批量删除 ${ids.length} 个${label}`;await load()}catch(e){batchDeleteOpen.value=false;error.value=e instanceof Error?e.message:'批量删除失败'}finally{busy.value=false}}
async function confirmBatchPurge(){
  const ids=[...selectedResourceIds.value]
  if(!canBatchPurge.value||!ids.length||busy.value||loading.value)return
  const kind=resourceKind.value
  if(kind==='scope')return
  const version=deptVersion
  const selectedIdSet=new Set(ids.map(String))
  const targets=rows.value.filter(item=>selectedIdSet.has(String(item.id))&&Number(item.deleted)===1)
  if(targets.length!==ids.length){
    batchPurgeOpen.value=false;selectedIds.value=[];error.value='所选记录已不在回收站，请刷新后重试。';return
  }
  busy.value=true;error.value=notice.value=''
  try{
    await batchPurgeAdminResources(kind,ids,scopedDept())
    if(version!==deptVersion)return
    batchPurgeOpen.value=false;selected.value=undefined;selectedIds.value=[]
    notice.value=`已彻底删除 ${ids.length} 个${kind==='task'?'任务':'图斑'}`
    await load()
  }catch(reason){
    if(version!==deptVersion)return
    batchPurgeOpen.value=false
    const message=reason instanceof Error?reason.message:'批量彻底删除失败，请刷新回收站核对。'
    // 失败时后端整批回滚，不删除任何记录；状态类错误刷新列表后保留可读失败原因。
    if(reason instanceof ApiBusinessError&&['10201','10230','10220','10107'].includes(reason.code)){
      await load()
      if(version===deptVersion)error.value=message
    }else error.value=message
  }finally{
    busy.value=false
  }
}
function openStatus(item:AdminResource){statusTarget.value=item;targetStatus.value='';reason.value='';error.value=''}
async function saveStatus(){const item=statusTarget.value;if(!item||busy.value||targetStatus.value===''||!reason.value.trim()||targetStatus.value===item.taskStatus)return;busy.value=true;error.value='';try{await forceAdminTaskStatus(String(item.id),scopedDept(item),targetStatus.value,reason.value.trim());statusTarget.value=undefined;selected.value=undefined;notice.value='任务状态已变更';await load()}catch(e){error.value=e instanceof Error?e.message:'状态变更失败'}finally{busy.value=false}}
async function init(){category.value='abnormal';purgeTarget.value=undefined;const v=++deptVersion;requestVersion++;detailVersion++;rows.value=[];selectedIds.value=[];batchDeleteOpen.value=false;batchPurgeOpen.value=false;selected.value=undefined;statusTarget.value=undefined;deleteTarget.value=undefined;restoreTarget.value=undefined;page.value=1;keyword.value='';deletedFilter.value='';sceneCode.value='';statusFilter.value='';error.value='';deptId.value=String(user.activeDeptId||'');departments.value=[];if(isAdmin.value){try{const items=await getDepartmentList();if(v!==deptVersion)return;departments.value=items.map(item=>({deptId:String(item.id),deptName:item.name,deptCode:item.code,parentId:item.parentId==null?undefined:String(item.parentId)}))}catch(e){if(v===deptVersion)error.value=e instanceof Error?e.message:'部门列表读取失败'}}if(v===deptVersion){void loadSceneOptions();await load()}}
function changeDept(){purgeTarget.value=undefined;requestVersion++;detailVersion++;selectedIds.value=[];batchDeleteOpen.value=false;batchPurgeOpen.value=false;rows.value=[];selected.value=undefined;page.value=1;sceneCode.value=isScope.value ? FORESTRY_TOPIC : '';void loadSceneOptions();void load()}
function resetFilters(){
  keyword.value = ''
  sceneCode.value = isScope.value ? FORESTRY_TOPIC : ''
  statusFilter.value = ''
  deletedFilter.value = isScope.value ? -1 : ''
  search()
}
function switchCategory() {
  detailVersion++
  detailLoading.value = batchDeleteOpen.value = false
  selected.value = purgeTarget.value = deleteTarget.value = restoreTarget.value = undefined
  batchPurgeOpen.value = false
  rows.value = []
  total.value = 0
  resetFilters()
}
function setCategory(value:unknown){category.value=value==='scope'?'scope':'abnormal'}
function search(){page.value=1;void load()}
function changePage(delta:number){const next=page.value+delta;if(loading.value||busy.value||next<1||next>Math.max(1,Math.ceil(total.value/pageSize.value)))return;page.value=next;void load()}
watch([()=>props.kind,()=>user.activeDeptId,()=>user.currentUser?.id,()=>user.currentUser?.role],()=>void init(),{immediate:true})
</script>
<template>
  <div class="admin-resources">
    <OperationToast v-model="error" type="error" />
    <OperationToast v-model="notice" type="success" />
    <OperationToast v-model="workflowWarning" type="warning" />
    <form class="filters" @submit.prevent="search">
      <label class="category-field" v-if="kind==='abnormal'">
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" aria-label="图斑类别" :model-value="category" :disabled="busy" @update:model-value="setCategory" @change="switchCategory">
          <ElOption value="abnormal" label="异常图斑" />
          <ElOption value="scope" label="监测范围图斑" />
        </ElSelect>
      </label>
      <label>
        <ElSelect v-if="isAdmin" :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" aria-label="所属部门" v-model="deptId" :disabled="busy" @change="changeDept">
          <ElOption v-if="!deptId" value="" label="请选择部门" />
          <ElOption v-for="d in departmentOptions" :key="d.deptId" :value="d.deptId" :label="d.deptName" />
        </ElSelect>
        <span v-else class="locked">{{ selectedDeptName }}</span>
      </label>
      <label><input class="ui-filter-search" aria-label="关键词" v-model.trim="keyword" :disabled="busy" :placeholder="kind==='task'?'任务名称、编号':isScope?'范围名称、编号':'图斑标题、编号、描述'" /></label>
      <label>
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" aria-label="所属场景" v-model="sceneCode" :disabled="isScope || loading || busy">
          <ElOption v-if="isScope" :value="FORESTRY_TOPIC" label="林业执法监管" />
          <template v-else>
            <ElOption value="" label="全部场景" />
            <ElOption v-for="option in sceneOptions" :key="option.code" :value="option.code" :label="option.name" />
          </template>
        </ElSelect>
      </label>
      <label>
        <ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" :aria-label="kind==='task'?'任务状态':'图斑状态'" v-model="statusFilter" :disabled="isScope || loading || busy">
          <ElOption value="" label="全部状态" />
          <template v-if="!isScope">
            <ElOption v-for="option in resourceStatusOptions" :key="option.value" :value="option.value" :label="option.label" />
          </template>
        </ElSelect>
      </label>
      <label><ElSelect :empty-values="[null, undefined]" class="system-select" popper-class="system-select-options" aria-label="删除状态" v-model="deletedFilter" :disabled="busy"><ElOption :value="isScope ? -1 : ''" label="全部删除状态" /><ElOption :value="0" label="正常" /><ElOption :value="1" label="回收站" /></ElSelect></label>
      <div class="header-actions">
        <button class="service-button service-button--primary" type="submit" :disabled="loading||busy">查询</button>
        <button class="service-button" type="button" @click="resetFilters" :disabled="loading||busy">重置</button>
        <button v-if="!recycleMode" class="service-button batch-delete" type="button" :disabled="loading||busy||!selectedResourceIds.length" @click="batchDeleteOpen=true">批量删除<span v-if="selectedResourceIds.length">（{{ selectedResourceIds.length }}）</span></button>
        <button v-else-if="canBatchPurge" class="service-button batch-delete" type="button" :disabled="loading||busy||!selectedResourceIds.length" @click="batchPurgeOpen=true">批量彻底删除<span v-if="selectedResourceIds.length">（{{ selectedResourceIds.length }}）</span></button>
        <button class="service-button" type="button" @click="load" :disabled="loading||busy">刷新</button></div>
    </form>
    <div ref="resourceTable" :aria-busy="loading" class="table-wrap" tabindex="0" :aria-label="`${title}列表，可滚动查看`"><table data-record-table="resources"><thead><tr><th class="selection-cell"><input v-if="selectableRows.length" type="checkbox" class="select-all" :checked="allSelectableSelected" :indeterminate="someSelectableSelected&&!allSelectableSelected" :disabled="busy||loading" aria-label="全选当前页可选记录" :title="allSelectableSelected?'取消全选当前页':'全选当前页'" @change="toggleAllSelection" /></th><th>{{ kind==='task'?'任务名称 / 编号':'图斑名称 / 编号' }}</th><th>所属部门</th><th>业务场景</th><th>{{ kind=='task'?'任务状态':'状态' }}</th><th>删除状态</th><th>操作</th></tr></thead><tbody><tr v-if="loading"><td colspan="7">正在读取…</td></tr><tr v-else-if="!rows.length"><td colspan="7">暂无数据</td></tr><tr v-for="item in rows" v-else :key="String(item.id)" :class="{'is-selectable':isSelectableRow(item),'is-selected':selectedIds.includes(String(item.id))}" :aria-selected="selectedIds.includes(String(item.id))" @click="toggleRowSelectionFromRow(item,$event)"><td class="selection-cell"><input v-if="isSelectableRow(item)" type="checkbox" :checked="selectedIds.includes(String(item.id))" :disabled="busy||loading" :aria-label="`选择${itemName(item)}`" @change="toggleRowSelection(String(item.id),$event)" /></td><td><b>{{ itemName(item) }}</b><small>{{ item.taskNo||item.spotNo||item.id }}</small></td><td>{{ item.deptName||selectedDeptName }}</td><td>{{ item.sceneName||item.sceneCode||'—' }}</td><td>{{ itemStatus(item) }}<small v-if="kind=='task' && taskStatusProjectionLabel(item)">{{ taskStatusProjectionLabel(item) }}：{{ item.displayTaskStatusDesc }}</small></td><td><span class="deletion-status" :class="{ 'is-deleted': Number(item.deleted)===1 }">{{ Number(item.deleted)===1?'回收站':'正常' }}</span><small v-if="item.deletedTime">{{ item.deletedTime.replace('T',' ') }}</small></td><td class="actions"><button type="button" @click="showDetail(item)">详情</button><button v-if="Number(item.deleted)!==1 && kind==='task'" :disabled="true" title="暂不支持变更任务状态" @click="openStatus(item)">变更状态</button><button v-if="Number(item.deleted)!==1" class="danger" :disabled="busy" @click="deleteTarget=item">删除</button><button v-else :disabled="busy||!item.deletedTime||item.recoverable===false" :title="!item.deletedTime||item.recoverable===false?'历史删除数据不可恢复':''" @click="kind==='task' || isScope ? restoreTarget=item : mutate(item,true)">恢复</button><button v-if="!isScope && Number(item.deleted)===1" type="button" class="danger" :disabled="busy||loading" @click="purgeTarget=item">彻底删除</button></td></tr></tbody></table></div>
    <footer><span class="page-record-count">共 <b>{{ total }}</b> 条记录　每页显示 <b>{{ pageSize }}</b> 条</span><button :disabled="page<=1||loading" @click="changePage(-1)">上一页</button><span>第 {{ page }} / {{ Math.max(1,Math.ceil(total/pageSize)) }} 页</span><button :disabled="page*pageSize>=total||loading" @click="changePage(1)">下一页</button></footer>
    <div v-if="selected||detailLoading" class="mask" @click.self="selected=undefined;detailVersion++"><section class="dialog" role="dialog" aria-modal="true" :aria-label="`${title}详情`"><header><h3>详情</h3><button @click="selected=undefined;detailVersion++;detailLoading=false">关闭</button></header><p v-if="detailLoading">正在读取…</p><dl v-else-if="selected"><dt>名称</dt><dd>{{ itemName(selected) }}</dd><dt>编号</dt><dd>{{ selected.taskNo||selected.spotNo||selected.id }}</dd><dt>所属部门</dt><dd>{{ selected.deptName||selectedDeptName }}</dd><dt>所属场景</dt><dd>{{ selected.sceneName||selected.sceneCode||'—' }}</dd><dt>{{ kind=='task'?'任务状态':'状态' }}</dt><dd>{{ itemStatus(selected) }}</dd><dt v-if="kind=='task' && taskStatusProjectionLabel(selected)">{{ taskStatusProjectionLabel(selected) }}</dt><dd v-if="kind=='task' && taskStatusProjectionLabel(selected)">{{ selected.displayTaskStatusDesc }}</dd><dt v-if="selected.taskId">关联任务</dt><dd v-if="selected.taskId">{{ selected.taskId }}</dd><template v-if="isScope"><dt>所属区划</dt><dd>{{ selected.regionCode || '—' }}</dd><dt>面积</dt><dd>{{ selected.area == null ? '—' : (selected.area / (2000/3)).toFixed(2) + ' 亩' }}</dd><dt>数据来源</dt><dd>{{ selected.sourceDesc || '—' }}</dd></template><dt>描述</dt><dd>{{ selected.description||'—' }}</dd><dt>删除状态</dt><dd><span class="deletion-status" :class="{ 'is-deleted': Number(selected.deleted)===1 }">{{ Number(selected.deleted)===1?'回收站':'正常' }}</span> {{ selected.deletedTime?.replace('T',' ')||'' }}</dd></dl></section></div>
    <div v-if="statusTarget" class="mask" @click.self="!busy && (statusTarget=undefined)"><section class="dialog" role="dialog" aria-modal="true" aria-label="强制变更任务状态"><header><h3>强制变更任务状态</h3><button :disabled="busy" @click="statusTarget=undefined">关闭</button></header><p>此操作只修改任务状态，不改变工作流或图斑状态。</p><label>目标状态<select v-model="targetStatus"><option value="">请选择</option><option v-for="(name,index) in statusNames" :key="index" :value="index" :disabled="index===statusTarget.taskStatus">{{ name }}</option></select></label><label>变更原因<textarea v-model.trim="reason" maxlength="500" rows="3" /></label><button :disabled="busy||targetStatus===''||!reason.trim()||targetStatus===statusTarget.taskStatus" @click="saveStatus">{{ busy?'正在提交…':'确认变更' }}</button></section></div>
    <StatusConfirmDialog :open="!!purgeTarget" action="purge" :subject="kind==='task'?'任务':'图斑'"
      :target="purgeTarget ? itemName(purgeTarget) + '（ID：' + purgeTarget.id + '）' : ''"
      :description="kind==='task'?'任务及关联的成果文件、工作流记录和附件、影像关联、几何与留痕将永久删除，无法恢复。':'图斑及其边界几何、参考影像关联将永久删除，无法恢复。原始影像文件保留。'"
      :busy="busy" @cancel="purgeTarget=undefined" @confirm="confirmPurge" />
    <StatusConfirmDialog :open="!!restoreTarget" action="restore" :subject="isScope?'监测范围':'任务'" :target="restoreTarget ? itemName(restoreTarget) : ''" :description="isScope?'确认恢复该监测范围？':'确认恢复该任务？'" :busy="busy" @cancel="restoreTarget=undefined" @confirm="restoreTarget && mutate(restoreTarget,true)" />
    <StatusConfirmDialog :open="!!deleteTarget" action="delete" :subject="kind==='task'?'任务':'图斑'" :target="deleteTarget ? itemName(deleteTarget) : ''" :description="kind==='task'?'任务影像关联和范围将随之删除，关联图斑状态可能变化。':isScope?'该监测范围将移入回收站。':'删除会清除参考影像关联，恢复时不会自动补回。'" :busy="busy" @cancel="deleteTarget=undefined" @confirm="deleteTarget && mutate(deleteTarget,false)" />
    <StatusConfirmDialog :open="batchDeleteOpen" action="delete" :subject="kind==='task'?'所选任务':'所选图斑'" :target="`${selectedResourceIds.length} 条记录`" description="所选记录将批量移入回收站；任一条不符合删除条件时，本次批量删除将整体回滚。" :busy="busy" @cancel="batchDeleteOpen=false" @confirm="confirmBatchDelete" />
    <StatusConfirmDialog :open="batchPurgeOpen" action="purge" :subject="kind==='task'?'所选任务':'所选图斑'" :target="`${selectedResourceIds.length} 条回收站${kind==='task'?'任务':'图斑'}`" :description="kind==='task'?'任务及关联的成果文件、工作流记录和附件、影像关联、几何与留痕将永久删除，并同步删除磁盘附件；关联图斑仅解绑不删除。任一条不满足彻底删除条件时整批回滚，删除后无法恢复。':'所选图斑及其边界几何、参考影像关联将永久删除，原始影像文件保留。任一条不满足彻底删除条件时整批回滚，删除后无法恢复。'" :busy="busy" @cancel="batchPurgeOpen=false" @confirm="confirmBatchPurge" />
  </div>
</template>
<style scoped>
.admin-resources{display:flex;flex-direction:column;min-height:0;height:100%}
.admin-resources>.filters,.admin-resources>footer,.admin-resources>.error,.admin-resources>.success,.admin-resources>.warning{flex:none}
.admin-resources .table-wrap{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.admin-resources .table-wrap thead{position:sticky;top:0;z-index:1;background:var(--ui-panel-background)}
.admin-resources .dialog{max-height:calc(100dvh - 40px);overflow:auto}
.admin-resources .header-actions{margin-left:auto;align-self:flex-start;display:flex;align-items:center;gap:8px}
.admin-resources .batch-delete:not(:disabled){color:#ffe9e6;background:#713d46;border-color:#a7616b}
.admin-resources .selection-cell{width:38px;text-align:center}
.admin-resources .selection-cell input{width:16px;height:16px;margin:0;accent-color:#26c5dc;cursor:pointer}
.admin-resources .selection-cell input:disabled{cursor:not-allowed}
.admin-resources .selection-cell .select-all{vertical-align:middle}
.admin-resources tbody tr.is-selectable{cursor:pointer}
.admin-resources tbody tr.is-selectable:hover{background:color-mix(in srgb,var(--ui-accent) 8%,transparent)}
.admin-resources tbody tr.is-selected{background:color-mix(in srgb,var(--ui-accent) 14%,transparent)}

.admin-resources{color:var(--ui-body)}header{display:flex;justify-content:space-between;align-items:center;gap:12px}h3,p{margin:0}button,input,select,textarea,.locked{box-sizing:border-box;color:var(--ui-text);background:var(--ui-input);border:1px solid var(--ui-border);border-radius:6px;padding:8px 10px;font:inherit}button{cursor:pointer}button:disabled{opacity:.45;cursor:not-allowed}.filters{display:flex;align-items:end;flex-wrap:wrap;gap:10px;margin:0 0 18px;padding:14px;background:var(--ui-panel-background);border:1px solid var(--ui-border);border-radius:8px}.filters label,.dialog label{display:grid;gap:6px;font-size:12px}.filters input{width:240px}.locked{min-width:160px}.table-wrap{overflow:auto;background:var(--ui-panel-background);border:1px solid var(--ui-border);border-radius:8px}table{width:100%;border-collapse:collapse;font-size:13px;text-align:left}th,td{padding:12px;border-bottom:1px solid var(--ui-divider)}th{color:var(--ui-muted)}td small{display:block;margin-top:4px;color:var(--ui-muted)}.actions{min-width:180px;white-space:nowrap}.actions button{padding:3px 5px;margin-right:0;color:#68c7e6;background:transparent;border:0;font-size:12px;line-height:1.4;cursor:pointer}.actions button:hover:not(:disabled){color:#fff;text-decoration:underline}.actions button.danger{color:#ef8794}.actions button:disabled{color:#7895a1;cursor:not-allowed}.actions button:focus-visible{outline:2px solid #68c7e6;outline-offset:1px}footer{display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:12px;font-size:12px}.error,.success,.warning{padding:9px;margin:12px 0;border-radius:5px;font-size:13px}.error{color:#ffb3b3;background:#a5425026}.success{color:#84e5c7;background:#16866226}.warning{color:#f5d99a;background:#8a672326;border:1px solid #8a67234d}.mask{position:fixed;inset:0;z-index:4000;display:grid;place-items:center;background:#071b2cb8}.dialog{width:min(520px,calc(100vw - 40px));box-sizing:border-box;display:grid;gap:14px;padding:20px;background:var(--ui-panel-background);border:1px solid var(--ui-border);border-radius:10px;box-shadow:var(--ui-shadow)}.dialog header h3{color:var(--ui-text)}.dialog p{font-size:13px;line-height:1.6}.dialog dl{display:grid;grid-template-columns:80px 1fr;gap:10px;margin:0;font-size:13px}.dialog dt{color:var(--ui-muted)}.dialog dd{margin:0;overflow-wrap:anywhere}.dialog label{font-size:13px}
.admin-resources .filters { align-items: center; gap: 12px; }
.admin-resources .filters > label { flex: 1 1 116px; min-width: 0; }
.admin-resources .filters > .category-field { min-width: 144px; }
.admin-resources .filters :is(input,select,.locked) { width: 100%; min-width: 0; height: 36px; text-overflow: ellipsis; }
.admin-resources .filters .header-actions { margin-left: auto; align-self: center; gap: 12px; flex-wrap: wrap; justify-content: flex-end; }
.admin-resources .filters .service-button { padding: 0 17px; height: 36px; }
.admin-resources .filters .service-button:not(.service-button--primary,.batch-delete) { color: #a9d3e2; background: #0b2b3e; border-color: #28657d; }
.deletion-status { color: var(--ui-success); font-weight: 600; }
.deletion-status.is-deleted { color: var(--ui-muted); font-weight: 500; }
</style>
