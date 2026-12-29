<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { matchesBoundary, verifyServiceBoundary } from '@/utils/service-boundary'
import { createBoundaryCache, parseBoundary, type Boundary } from '@/utils/imagery-boundary'
import { Picture, Upload, Plus, Refresh, Clock, FolderOpened } from '@element-plus/icons-vue'
import { imageryApi, type ImageRecord,type ImageFilter,type Job } from '@/api/imagery'
import { useUserStore } from '@/stores/user'
import PanelListPager from '@/components/PanelListPager.vue'
import FilterDateRange from '@/components/FilterDateRange.vue'
import OperationToast from '@/components/OperationToast.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import ImageryEditor from './ImageryEditor.vue'
import ImageryDetail from './ImageryDetail.vue'
import { useImageryCatalog } from './useImageryCatalog'
import ImageryThumbnail from './ImageryThumbnail.vue'
import './imagery.scss'

const user=useUserStore()
const boundaryCache=createBoundaryCache()
const storeKey='imagery-job:'+user.currentUser?.id+':'+user.activeDeptId
const {history,remember,deleted,storageError,flags,metrics,available,counting,refreshCounts,refreshStats}=useImageryCatalog(storeKey,user.activeDeptId)
const historyOpen=ref(false)
const filtered=ref(false)
const sourceLabels={SINGLE:'单幅发布',MERGE:'多幅合并',MANUAL:'手工登记'}
const mode=ref<'add'|'import'|'edit'|'publish'|'detail'>(),focused=shallowRef<ImageRecord>()
const notice=ref(''),error=ref(''),keyword=ref(''),dates=ref<string[]>([])
const status=ref<0|1|''>(''),sourceType=ref<keyof typeof sourceLabels|''>('')
const rows=shallowRef<ImageRecord[]>([]),total=ref(0),page=ref(1),pageSize=12
const loading=ref(false),busy=ref(false),listFailed=ref(false)
const target=shallowRef<ImageRecord>(),action=ref<'enable'|'disable'|'delete'>('delete')
const job=ref<Job>(),jobName=ref(''),interrupted=ref(false),completed=shallowRef<ImageRecord>()
const publishDisabled=computed(()=>busy.value || !!job.value && !completed.value && job.value.status!=='FAILED')
function refresh(){void list(page.value);refreshStats()}
let query:ImageFilter & {keyword?:string}={}
let listRequest:AbortController|undefined
const lifetime=new AbortController()
let timer:number|undefined
function report(reason:unknown){error.value=reason instanceof Error?reason.message:'操作失败，请重试'}
async function list(next=1){
  listRequest?.abort()
  const controller=listRequest=new AbortController()
  loading.value=true;listFailed.value=false
  try{
    const data=await imageryApi.page({...query,deptId:user.activeDeptId,pageNum:next,pageSize},controller.signal)
    if(controller.signal.aborted)return
    if(!Array.isArray(data.records))throw new Error('影像列表响应异常')
    if(!data.records.length && next>1){void list(Math.min(next-1,Math.max(1,Math.ceil(data.total/pageSize))));return}
    rows.value=data.records;total.value=Number(data.total);page.value=next
  }catch(e){
    if(!controller.signal.aborted){rows.value=[];total.value=0;listFailed.value=true;report(e)}
  }finally{if(!controller.signal.aborted)loading.value=false}
}
function search(){
  query={keyword:keyword.value.trim()||undefined,sourceType:sourceType.value||undefined,
    status:status.value===''?undefined:status.value,startTime:dates.value[0],endTime:dates.value[1]}
  filtered.value=Object.values(query).some(v=>v!=null&&v!=='')
  void list()
}
function reset(){keyword.value='';dates.value=[];sourceType.value='';status.value='';search()}
async function open(next:'add'|'import'|'edit'|'publish'|'detail',row?:Pick<ImageRecord,'id'>) {
  if(busy.value)return
  busy.value=true
  try{
    focused.value=row?await imageryApi.detail(row.id,lifetime.signal):undefined
    if(row && String(focused.value?.id)!==String(row.id)) throw new Error('影像详情不匹配，请刷新后重试')
    mode.value=next
  }catch(e){if(!lifetime.signal.aborted)report(e)}finally{busy.value=false}
}
async function saved(id:ImageRecord['id']|undefined,expected?:Boundary){
  const editing=mode.value==='edit'
  const message=editing?'影像已更新':'影像已登记'
  mode.value=undefined
  void refreshCounts()
  if(editing)void list(page.value)
  else reset()
  if(!expected){notice.value=message;return}
  // 保存成功后再核对最新关联 ID，服务被补建时旧 ID 可能已失效。
  try{
    const image=id==null?undefined:await imageryApi.detail(id,lifetime.signal)
    if(!image || String(image.id)!==String(id) || !matchesBoundary(expected,image))
      throw new Error('影像详情未能确认提交的边界')
    const issue=await verifyServiceBoundary(image.mapServiceId,expected)
    if(lifetime.signal.aborted)return
    if(issue)error.value=message+'，'+issue
    else notice.value=message+'，已核对关联地图服务边界'
  }catch{if(!lifetime.signal.aborted)error.value=message+'，未能确认边界同步结果，请查看影像详情'}
}
function confirm(row:ImageRecord,remove=false){
  target.value=row
  action.value=remove?'delete':row.status===1?'disable':'enable'
}
async function apply(){
  if(!target.value||busy.value)return
  busy.value=true
  try{
    const id=target.value.id
    if(action.value==='delete')await imageryApi.remove(id)
    else await imageryApi.status(id,action.value==='enable'?1:0)
    if (lifetime.signal.aborted) return
    notice.value=action.value==='delete'?'影像已删除':action.value==='enable'?'影像已展示':'影像已隐藏'
    if(completed.value && String(completed.value.id)===String(id))clearJob()
    if(action.value==='delete')deleted(id)
    void refreshCounts()
    target.value=undefined
    void list(page.value)
  }catch(e){report(e)}finally{busy.value=false}
}
function clearJob(){
  window.clearTimeout(timer)
  try{sessionStorage.removeItem(storeKey)}catch{storageError.value=true}
  job.value=undefined;interrupted.value=false;completed.value=undefined
}
async function track(){
  if(!job.value)return
  const id=job.value.jobId
  interrupted.value=false
  try{
    const state=await imageryApi.progress(id,lifetime.signal)
    if(lifetime.signal.aborted)return
    if(String(state.jobId)!==String(id)) throw new Error('发布任务编号不一致')
    if(String(job.value?.jobId)!==String(id))return
    job.value=state
    remember(state,jobName.value)
    if(state.status==='RUNNING'){
      timer=window.setTimeout(track,2500)
      return
    }
    if(state.status==='FAILED'){
      try{sessionStorage.removeItem(storeKey)}catch{storageError.value=true}
      error.value=state.error||'发布失败'
      return
    }
    if(state.status!=='SUCCEEDED')throw new Error('未知发布状态')
    const result=await imageryApi.result(id,lifetime.signal)
    if(!result.imagery?.id)throw new Error('发布成功，成果详情暂不可用')
    if(lifetime.signal.aborted)return
    completed.value={...result.imagery,mapServiceId:result.mapServiceId??result.imagery.mapServiceId}
    try{sessionStorage.removeItem(storeKey)}catch{storageError.value=true}
    remember({...state,imageryId:completed.value.id},jobName.value)
    void refreshCounts()
    void list()
    let issue='发布结果未提供有效边界，请查看影像详情'
    try {
      issue=await verifyServiceBoundary(completed.value.mapServiceId,parseBoundary(completed.value.boundaryGeojson))
    }catch { /* 保留发布成功状态 */ }
    if(lifetime.signal.aborted||String(job.value?.jobId)!==String(id))return
    if(issue)error.value='影像已发布，'+issue
    else notice.value='影像已发布，已核对关联地图服务边界'
  }catch(e){if(!lifetime.signal.aborted&&String(job.value?.jobId)===String(id)){interrupted.value=true;report(e)}}
}
function accepted(data:Job,name:string,ids:string[]) {
  remember(data,name,ids)
  mode.value=undefined
  job.value=data;jobName.value=name
  try{sessionStorage.setItem(storeKey,JSON.stringify({id:String(data.jobId),name}))}catch{storageError.value=true}
  notice.value=data.cached?'已复用现有发布任务':'发布任务已受理'
  void track()
}
onMounted(()=>{
  void list()
  const running=history.value.find(entry=>entry.status==='RUNNING')
  let stored:string|null=null
  try{stored=sessionStorage.getItem(storeKey)}catch{storageError.value=true}
  if(!stored&&running)stored=JSON.stringify({id:running.jobId,name:running.name})
  if(!stored)return
  try{
    const {id,name}=JSON.parse(stored)
    if(!/^\d+$/.test(id))throw new Error()
    job.value={jobId:id,status:'RUNNING',progress:0};jobName.value=name
    void track()
  }catch{clearJob()}
})
onBeforeUnmount(()=>{listRequest?.abort();lifetime.abort();window.clearTimeout(timer)})
</script>
<template>
  <div class="im-panel">
    <OperationToast v-model="notice" type="success"/><OperationToast v-model="error" type="error"/>
    <section class="summary-cards im-metrics" aria-label="影像统计">
      <article v-for="m in metrics" :key="m.title" :class="m.color" :title="m.tip || (m.value==null?'统计暂不可用，请刷新':'')">
        <i><component :is="m.icon"/></i><div><span>{{m.title}}</span><strong>{{m.value?.toLocaleString() ?? '—'}}<small>{{m.unit}}</small></strong></div>
      </article>
    </section>
    <form class="im-filter" @submit.prevent="search">
      <input v-model="keyword" aria-label="影像名称" class="ui-filter-search" placeholder="搜索影像名称" maxlength="100">
      <ElSelect v-model="sourceType" class="system-select" popper-class="system-select-options" aria-label="影像来源" :empty-values="[null,undefined]">
        <ElOption label="全部来源" value=""/><ElOption v-for="(name,code) in sourceLabels" :key="code" :value="code" :label="name"/>
      </ElSelect>
      <ElSelect v-model="status" class="system-select" popper-class="system-select-options" aria-label="展示状态" :empty-values="[null,undefined]">
        <ElOption label="全部展示状态" value=""/><ElOption label="展示中" :value="1"/><ElOption label="已隐藏" :value="0"/>
      </ElSelect>
      <FilterDateRange v-model="dates"/>
      <div class="im-line">
        <button type="submit" class="primary">查询</button><button type="button" @click="reset">重置</button>
        <button type="button" @click="open('import')"><FolderOpened/>从地图服务导入</button>
        <button type="button" @click="open('add')"><Plus/>登记影像</button>
        <button type="button" class="primary" :disabled="publishDisabled" @click="clearJob();open('publish')"><Upload/>发布本地影像</button>
      </div>
    </form>
    <section v-if="job" class="im-job" aria-live="polite">
      <div><strong>{{jobName}}</strong><small>发布任务 {{job.jobId}}</small></div>
      <template v-if="interrupted"><span>进度查询中断，任务可能仍在执行</span><button @click="track">重试查询</button></template>
      <span v-else-if="job.status==='FAILED'" class="bad">{{job.error || '发布失败'}}</span>
      <template v-else-if="completed"><span>已发布 · 地图服务 {{completed.mapServiceId}}</span><button @click="open('detail',completed)">查看成果</button></template>
      <template v-else><progress :value="job.progress" max="100"/><span>{{job.stage || '正在发布'}} · {{job.progress}}%</span></template>
      <button v-if="interrupted||completed||job.status==='FAILED'" @click="clearJob">{{interrupted?'停止跟踪':'关闭'}}</button>
    </section>
    <section class="im-catalog">
      <header><Picture/><strong>影像目录</strong><small>共 {{total}} 幅</small><div class="im-line"><button @click="historyOpen=true"><Clock/>发布记录</button><button :disabled="loading" @click="refresh"><Refresh/>刷新</button></div></header>
      <div class="im-scroll">
        <table>
          <thead><tr><th>影像名称 / 编号</th><th>影像日期</th><th>来源</th><th>覆盖面积（㎡）</th><th>地图服务</th><th>展示状态</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td><div class="im-name"><ImageryThumbnail :key="[row.serviceUrl,row.serviceType,row.boundaryGeojson,row.remark].join('|')" :record="row" @open="open('detail',row)"/><div><strong>{{row.name}}</strong><small>{{row.id}}</small></div></div></td>
              <td>{{row.imageryTime || '未标注'}}</td><td>{{sourceLabels[row.sourceType] || row.sourceType}}</td>
              <td>{{row.area==null?'—':Number(row.area).toLocaleString('zh-CN',{maximumFractionDigits:2})}}</td>
              <td>{{row.serviceType}}<small>{{row.mapServiceId??'未关联'}}</small></td>
              <td><span class="im-state" :class="{online:row.status===1}">{{row.status===1?'展示中':'已隐藏'}}</span></td>
              <td><button @click="open('detail',row)">详情</button><button @click="open('edit',row)">编辑</button><button @click="confirm(row)">{{row.status===1?'隐藏':'展示'}}</button><button class="bad" @click="confirm(row,true)">删除</button></td>
            </tr>
          </tbody>
        </table>
        <div v-if="!loading&&!listFailed&&!rows.length&&!filtered" class="im-empty">
          <Picture/><strong>影像目录还是空的</strong>
          <span v-if="counting">正在检查服务器上的建模成果…</span>
          <span v-else-if="available==null">可发布数量暂时无法获取，请刷新或打开本地影像列表查看。</span>
          <span v-else>当前有 <b>{{available}}</b> 份可发布的 DOM 建模成果{{available?'，可选择单幅发布或合并多幅。':'，请检查服务器文件及本机发布记录。'}}</span>
          <small>已有在线影像可从地图服务导入，也可通过服务地址手动登记。</small>
          <div class="im-line">
            <button v-if="available" class="primary" :disabled="publishDisabled" @click="clearJob();open('publish')"><Upload/>选择建模成果</button>
            <button :class="{primary:!available}" @click="open('import')"><FolderOpened/>从地图服务导入</button>
            <button @click="open('add')">登记影像</button>
          </div>
        </div>
        <p v-else-if="!rows.length">{{loading?'正在读取影像…':listFailed?'影像目录暂时无法加载，请刷新重试':'暂无符合条件的影像'}}</p>
      </div>
      <PanelListPager :model-value="page" :size="pageSize" :total="total" @update:model-value="list"/>
    </section>
    <ElDialog v-model="historyOpen" class="im-dialog" title="发布记录" width="min(680px,94vw)" append-to-body>
      <section class="im-form im-history">
        <small>仅显示本浏览器当前账号和部门最近 50 条发布任务。{{storageError?'本机存储不可用，记录可能无法保留。':''}}</small>
        <p v-if="!history.length">暂无本机发布记录</p>
        <article v-for="entry in history" :key="entry.jobId">
          <div class="im-line"><strong>{{entry.name}}</strong><b :class="{bad:entry.status==='FAILED'}">{{entry.deleted?'已删除':entry.status==='SUCCEEDED'?'已发布':entry.status==='FAILED'?'发布失败':'发布中'}} · {{entry.progress??0}}%</b></div>
          <small>{{new Date(entry.created).toLocaleString()}}　任务 {{entry.jobId}}</small>
          <small v-if="entry.sourceIds.length">来源文件 {{entry.sourceIds.join('、')}}</small>
          <span v-if="entry.error" class="bad">{{entry.error}}</span>
          <span v-else-if="entry.stage">{{entry.stage}}</span>
          <button v-if="entry.status==='RUNNING' && String(job?.jobId)!==String(entry.jobId)" :disabled="publishDisabled" @click="clearJob();accepted(entry,entry.name,entry.sourceIds);historyOpen=false">继续跟踪</button>
          <button v-if="entry.imageryId && !entry.deleted" @click="historyOpen=false;open('detail',{id:entry.imageryId})">查看成果</button>
        </article>
      </section>
    </ElDialog>
    <ImageryDetail v-if="mode==='detail' && focused" :record="focused" :dept-id="user.activeDeptId" @close="mode=undefined" @error="error=$event"/>
    <ImageryEditor v-else-if="mode && mode!=='detail'" :record="focused" :importing="mode==='import'" :boundary-cache="boundaryCache" :flags="flags" :dept-id="user.activeDeptId" :publish="mode==='publish'" @close="mode=undefined" @error="error=$event" @saved="saved" @accepted="accepted"/>
    <StatusConfirmDialog :open="!!target" :action="action" subject="影像" :target="target?.name||''" :busy="busy" disable-label="隐藏"
      :description="action==='delete'?'将同时删除关联的地图服务及其部门授权关系。':action==='disable'?'普通用户将无法查询此影像，关联地图服务也会同步隐藏。':'普通用户将可以查询此影像，关联地图服务会同步展示。'"
      @cancel="target=undefined" @confirm="apply"/>
  </div>
</template>
