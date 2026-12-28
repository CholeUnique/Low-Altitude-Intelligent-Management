<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { Picture, Upload, Plus, Refresh } from '@element-plus/icons-vue'
import { imageryApi, type ImageRecord,type ImageFilter,type Job } from '@/api/imagery'
import { useUserStore } from '@/stores/user'
import PanelListPager from '@/components/PanelListPager.vue'
import FilterDateRange from '@/components/FilterDateRange.vue'
import OperationToast from '@/components/OperationToast.vue'
import StatusConfirmDialog from '@/components/StatusConfirmDialog.vue'
import ImageryEditor from './ImageryEditor.vue'
import ImageryDetail from './ImageryDetail.vue'
import './imagery.scss'

const user=useUserStore()
const storeKey='imagery-job:'+user.currentUser?.id+':'+user.activeDeptId
const sourceLabels={SINGLE:'单幅发布',MERGE:'多幅合并',MANUAL:'手工登记'}
const mode=ref<'add'|'edit'|'publish'|'detail'>(),focused=shallowRef<ImageRecord>()
const notice=ref(''),error=ref(''),keyword=ref(''),dates=ref<string[]>([])
const status=ref<0|1|''>(''),sourceType=ref<keyof typeof sourceLabels|''>('')
const rows=shallowRef<ImageRecord[]>([]),total=ref(0),page=ref(1),pageSize=12
const loading=ref(false),busy=ref(false),listFailed=ref(false)
const target=shallowRef<ImageRecord>(),action=ref<'enable'|'disable'|'delete'>('delete')
const job=ref<Job>(),jobName=ref(''),interrupted=ref(false),completed=shallowRef<ImageRecord>()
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
  void list()
}
function reset(){keyword.value='';dates.value=[];sourceType.value='';status.value='';search()}
async function open(next:'add'|'edit'|'publish'|'detail',row?:ImageRecord) {
  if(busy.value)return
  busy.value=true
  try{
    focused.value=row?await imageryApi.detail(row.id,lifetime.signal):undefined
    if(row && String(focused.value?.id)!==String(row.id)) throw new Error('影像详情不匹配，请刷新后重试')
    mode.value=next
  }catch(e){if(!lifetime.signal.aborted)report(e)}finally{busy.value=false}
}
function saved(){
  const editing=mode.value==='edit'
  notice.value=editing?'影像已更新':'影像已登记'
  mode.value=undefined
  if(editing)void list(page.value)
  else reset()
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
    target.value=undefined
    void list(page.value)
  }catch(e){report(e)}finally{busy.value=false}
}
function clearJob(){
  window.clearTimeout(timer)
  sessionStorage.removeItem(storeKey)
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
    job.value=state
    if(state.status==='RUNNING'){
      timer=window.setTimeout(track,2500)
      return
    }
    if(state.status==='FAILED'){
      sessionStorage.removeItem(storeKey)
      error.value=state.error||'发布失败'
      return
    }
    if(state.status!=='SUCCEEDED')throw new Error('未知发布状态')
    const result=await imageryApi.result(id,lifetime.signal)
    if(!result.imagery?.id)throw new Error('发布成功，成果详情暂不可用')
    if(lifetime.signal.aborted)return
    completed.value={...result.imagery,mapServiceId:result.mapServiceId??result.imagery.mapServiceId}
    sessionStorage.removeItem(storeKey)
    notice.value='影像已发布，地图服务已注册'
    void list()
  }catch(e){if(!lifetime.signal.aborted){interrupted.value=true;report(e)}}
}
function accepted(data:Job,name:string) {
  mode.value=undefined
  job.value=data;jobName.value=name
  sessionStorage.setItem(storeKey,JSON.stringify({id:String(data.jobId),name}))
  notice.value=data.cached?'已复用现有发布任务':'发布任务已受理'
  void track()
}
onMounted(()=>{
  void list()
  const stored=sessionStorage.getItem(storeKey)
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
        <button type="button" @click="open('add')"><Plus/>登记影像</button>
        <button type="button" class="primary" :disabled="busy || !!job && !completed && job.status!=='FAILED'" @click="clearJob();open('publish')"><Upload/>发布本地影像</button>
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
      <header><Picture/><strong>影像目录</strong><small>共 {{total}} 幅</small><button @click="list(page)"><Refresh/>刷新</button></header>
      <div class="im-scroll">
        <table>
          <thead><tr><th>影像名称 / 编号</th><th>影像日期</th><th>来源</th><th>覆盖面积（㎡）</th><th>地图服务</th><th>展示状态</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td><strong>{{row.name}}</strong><small>{{row.id}}</small></td>
              <td>{{row.imageryTime || '未标注'}}</td><td>{{sourceLabels[row.sourceType] || row.sourceType}}</td>
              <td>{{row.area==null?'—':Number(row.area).toLocaleString('zh-CN',{maximumFractionDigits:2})}}</td>
              <td>{{row.serviceType}}<small>{{row.mapServiceId??'未关联'}}</small></td>
              <td><span class="im-state" :class="{online:row.status===1}">{{row.status===1?'展示中':'已隐藏'}}</span></td>
              <td><button @click="open('detail',row)">详情</button><button @click="open('edit',row)">编辑</button><button @click="confirm(row)">{{row.status===1?'隐藏':'展示'}}</button><button class="bad" @click="confirm(row,true)">删除</button></td>
            </tr>
          </tbody>
        </table>
        <p v-if="!rows.length">{{loading?'正在读取影像…':listFailed?'影像目录暂时无法加载，请刷新重试':'暂无符合条件的影像'}}</p>
      </div>
      <PanelListPager :model-value="page" :size="pageSize" :total="total" @update:model-value="list"/>
    </section>
    <ImageryDetail v-if="mode==='detail' && focused" :record="focused" :dept-id="user.activeDeptId" @close="mode=undefined" @error="error=$event"/>
    <ImageryEditor v-else-if="mode && mode!=='detail'" :record="focused" :publish="mode==='publish'" @close="mode=undefined" @error="error=$event" @saved="saved" @accepted="accepted"/>
    <StatusConfirmDialog :open="!!target" :action="action" subject="影像" :target="target?.name||''" :busy="busy" disable-label="隐藏"
      :description="action==='delete'?'将同时删除关联的地图服务及其部门授权关系。':action==='disable'?'普通用户将无法查询此影像，关联地图服务也会同步隐藏。':'普通用户将可以查询此影像，关联地图服务会同步展示。'"
      @cancel="target=undefined" @confirm="apply"/>
  </div>
</template>
