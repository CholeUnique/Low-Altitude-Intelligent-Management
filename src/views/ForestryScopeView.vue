<script setup lang="ts">
import MapBackgroundControl from '@/components/collection/CollectionBasemapControl.vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Upload, Refresh, Location, Delete, Plus } from '@element-plus/icons-vue'
import { useUserStore } from '@/stores/user'
import { listForestryScopes, getForestryScope, deleteForestryScope, type ForestryScope } from '@/api/forestry-scopes'
import { listEnabledMapServices, type MapServiceItem } from '@/api/map-service'
import { topicRole } from '@/utils/geographic-topic'
import type { LandGeometry, LandTopicObject } from '@/types/land-supervision'
import LandSceneMap from '@/components/land-supervision/LandSceneMap.vue'
import LandShpUploadDialog from '@/components/land-supervision/LandShpUploadDialog.vue'
import ManualSpotCreatePanel from '@/workspace-components/spot-identification/ManualSpotCreatePanel.vue'
import { getSceneDictionary, type SceneDictionaryItem } from '@/api/scene'
import { getRecognitionSpotPage, reviewRecognitionSpots, type RecognitionSpotCreateResult, type RecognitionSpotItem } from '@/api/recognition-spot'
import { createTasksFromAbnormals, updateGovernanceTask } from '@/api/governance-task'
import { startCreatedSpotTask } from '@/utils/start-created-spot-task'
import { ApiBusinessError } from '@/api/client'
import '@/styles/land-supervision.scss'
import '@/styles/land-recognition.scss'

const user=useUserStore(),rows=ref<ForestryScope[]>([]),selected=ref<ForestryScope>(),checked=ref<string[]>([])
const mapRef=ref<InstanceType<typeof LandSceneMap>>()
const drawing=ref(false), draft=ref<LandGeometry>(), scenes=ref<SceneDictionaryItem[]>([])
const coordinates=computed<Array<[number,number]>>(()=>draft.value?.type==='Polygon' ? draft.value.coordinates[0]!.slice(0,-1).map(point=>[point[0]!,point[1]!]) : [])
const taskSpot=ref<RecognitionSpotItem>(), taskDialog=ref(false), taskBusy=ref(false), taskUncertain=ref(false), taskName=ref(''), taskPriority=ref(1), taskError=ref('')
function createForestTask(){draft.value=undefined;detailError.value='';mapRef.value?.start('plot')}
function cancelCreation(){mapRef.value?.stop();draft.value=undefined}
function drawn(kind:'region'|'plot',geometry:GeoJSON.Polygon){if(kind==='plot')draft.value=geometry as LandGeometry}
async function spotCreated(result:RecognitionSpotCreateResult){
  draft.value=undefined
  try{
    if(result.spotNos?.length!==1)throw new Error('图斑已保存，但未能唯一确认图斑编号，请在分析管理中核对。')
    const page=await getRecognitionSpotPage({deptId:user.activeDeptId,sceneCode:'FOREST_LAW_ENFORCE',keyword:result.spotNos[0],pageNum:1,pageSize:20})
    const matches=page.records.filter(item=>item.spotNo===result.spotNos[0])
    if(matches.length!==1)throw new Error('图斑已保存，但未能唯一查询到图斑，请在分析管理中核对。')
    taskSpot.value=matches[0];taskName.value=`${matches[0]!.title}核查`.slice(0,200);taskPriority.value=1;taskError.value='';taskUncertain.value=false;taskDialog.value=true
  }catch(reason){detailError.value=`图斑已保存，但无法确认任务创建信息：${reason instanceof Error?reason.message:'查询失败'}。请在分析管理中核对，勿重复新增。`}
}
async function confirmTask(){
  const spot=taskSpot.value;if(!spot||taskBusy.value||taskUncertain.value||!taskName.value.trim())return
  taskBusy.value=true;taskError.value='';let createdId=''
  try{
    const deptId=spot.deptId||user.activeDeptId;if(!deptId)throw new Error('图斑缺少所属部门。')
    if(spot.handleStatus===-1){const reviewed=await reviewRecognitionSpots({deptId,ids:[spot.id]});if(!reviewed.count)throw new Error('图斑审核未成功，请刷新后核对。');spot.handleStatus=0}
    if(spot.handleStatus!==0||spot.taskId)throw new Error('图斑状态已变化，请刷新后核对。')
    const tasks=await createTasksFromAbnormals({deptId,abnormalIds:[spot.id],merge:false,priority:taskPriority.value,startFlow:false})
    if(tasks.length!==1||!tasks[0]?.id){taskUncertain.value=true;throw new Error('任务创建结果无法确认，请到任务列表核对，勿重复提交。')}
    const task=tasks[0];createdId=task.id
    await updateGovernanceTask({id:task.id,deptId:task.deptId||deptId,name:taskName.value.trim()})
    await startCreatedSpotTask(task,spot.sceneCode,deptId)
    taskDialog.value=false;window.dispatchEvent(new Event('workflow-todos-changed'));detailError.value='核查任务已创建并启动。'
  }catch(reason){
    if(createdId){taskUncertain.value=true;taskError.value=`任务 ${createdId} 已创建，但后续处理失败：${reason instanceof Error?reason.message:'未知错误'}。请到任务列表核对，勿重复提交。`}
    else{if(!(reason instanceof ApiBusinessError))taskUncertain.value=true;taskError.value=`${reason instanceof Error?reason.message:'创建失败'}${taskUncertain.value?' 请刷新并核对任务，勿重复提交。':''}`}
  }finally{taskBusy.value=false}
}
const keyword=ref(''),loading=ref(false),busy=ref(false),error=ref(''),detailError=ref(''),uploadOpen=ref(false),deleteCandidate=ref<ForestryScope>()
const focus=ref<LandGeometry>(),services=ref<MapServiceItem[]>([]),imageId=ref('')
const imagery=computed(()=>services.value.find(item=>String(item.id)===imageId.value))
const canWrite=computed(()=>user.hasPermission('special-analysis'))
const filtered=computed(()=>rows.value.filter(item=>`${item.name} ${item.objectNo||''} ${item.regionCode||''}`.toLowerCase().includes(keyword.value.trim().toLowerCase())))
const pageNum=ref(1),pageSize=12
const pageCount=computed(()=>Math.max(1,Math.ceil(filtered.value.length/pageSize)))
const pageRows=computed(()=>filtered.value.slice((pageNum.value-1)*pageSize,pageNum.value*pageSize))
watch(keyword,()=>{pageNum.value=1})
watch(pageCount,count=>{if(pageNum.value>count)pageNum.value=count})
const checkedSet=computed(()=>new Set(checked.value))
const mapObjects=computed<LandTopicObject[]>(()=>rows.value.flatMap(item=>item.geometry&&checkedSet.value.has(item.id)?[{id:item.id,name:item.name,geometry:item.geometry,objectType:'SCOPE' as const}]:[]))
const missing=computed(()=>rows.value.filter(item=>!item.geometry).length)
const attributes=computed(()=>{try{const value=JSON.parse(selected.value?.propsJson||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?Object.entries(value):[]}catch{return []}})
let alive=true,version=0,selectionVersion=0
function fitAll(){const coordinates=mapObjects.value.flatMap(item=>item.geometry.type==='Polygon'?[item.geometry.coordinates]:item.geometry.coordinates);focus.value=coordinates.length?{type:'MultiPolygon',coordinates}:undefined}
async function choose(id:string){
  const item=rows.value.find(item=>item.id===id);if(!item||busy.value)return
  const request=++selectionVersion;selected.value=item;detailError.value='';if(item.geometry)focus.value=item.geometry
  try{const detail=await getForestryScope(user.activeDeptId||'',id);if(alive&&request===selectionVersion){selected.value={...item,...detail,geometry:detail.geometry||item.geometry};if(selected.value.geometry)focus.value=selected.value.geometry}}
  catch(reason){if(alive&&request===selectionVersion)detailError.value=reason instanceof Error?reason.message:'属性读取失败'}
}
async function load(){
  const request=++version;loading.value=true;error.value=''
  try{const result=await listForestryScopes(user.activeDeptId||'');if(!alive||request!==version)return;rows.value=result;checked.value=result.map(item=>item.id);if(selected.value&&!result.some(item=>item.id===selected.value?.id)){selectionVersion++;selected.value=undefined}fitAll();if(selected.value)await choose(selected.value.id)}
  catch(reason){if(alive&&request===version)error.value=reason instanceof Error?reason.message:'监管范围读取失败'}
  finally{if(alive&&request===version)loading.value=false}
}
async function remove(){
  if(!deleteCandidate.value||busy.value||!canWrite.value)return
  busy.value=true;detailError.value=''
  try{await deleteForestryScope(user.activeDeptId||'',deleteCandidate.value.id);selectionVersion++;selected.value=undefined;deleteCandidate.value=undefined;await load()}
  catch(reason){detailError.value=reason instanceof Error?reason.message:'删除失败'}finally{busy.value=false}
}
void load()
void getSceneDictionary(user.organization.scenes,user.activeDeptId).then(items=>{if(alive)scenes.value=items}).catch(reason=>{if(alive)detailError.value=reason instanceof Error?reason.message:'场景读取失败'})
void listEnabledMapServices(user.activeDeptId).then(items=>{if(alive)services.value=items.filter(item=>topicRole(item,[])==='imagery')}).catch(()=>{})
onBeforeUnmount(()=>{alive=false;version++;selectionVersion++})
</script>
<template>
  <section class="land-topic land-regulatory-topic forestry-scopes" aria-label="林业监管对象">
    <p v-if="error" class="land-error" role="alert">{{ error }}</p>
    <div class="scope-layout">
      <aside class="land-panel scope-list"><input v-model="keyword" placeholder="搜索名称、编号、区划" aria-label="搜索监管对象"/><label class="scope-all"><input type="checkbox" :checked="rows.length>0&&checked.length===rows.length" :indeterminate="checked.length>0&&checked.length<rows.length" @change="checked=($event.target as HTMLInputElement).checked?rows.map(item=>item.id):[]"/>显示全部范围<button @click="fitAll"><Location/>定位全部</button></label>
        <div class="scope-records" :aria-busy="loading"><p v-if="loading">正在读取监管范围…</p><p v-else-if="!rows.length">暂无监管范围</p><p v-else-if="!filtered.length">没有匹配的监管对象</p><article v-for="item in pageRows" :key="item.id" :class="{selected:selected?.id===item.id}"><input v-model="checked" type="checkbox" :value="item.id" :aria-label="`显示${item.name}`"/><button @click="choose(item.id)"><b>{{ item.name }}</b><small>{{ item.objectNo }} · {{ item.area==null?'面积未返回':(item.area/(2000/3)).toFixed(2)+'亩' }}</small></button></article></div>
        <footer v-if="!loading&&filtered.length" class="scope-pagination" aria-label="监管范围分页"><span>共 {{ filtered.length }} 条 · {{ pageNum }} / {{ pageCount }}</span><div><button type="button" :disabled="pageNum<=1" @click="pageNum=Math.max(1,pageNum-1)">上一页</button><button type="button" :disabled="pageNum>=pageCount" @click="pageNum=Math.min(pageCount,pageNum+1)">下一页</button></div></footer>
      </aside>
      <main class="scope-map"><LandSceneMap :background-controls="true" ref="mapRef" :draft="draft" :regions="[]" :objects="mapObjects" :tasks="[]" :selected-object-id="selected?.id" :focus="focus" :imagery="imagery" @select-object="choose" @drawing="drawing=$event" @drawn="drawn"/><nav class="land-map-toolbar" aria-label="监管对象地图工具栏"><MapBackgroundControl v-if="mapRef?.map" :map="mapRef.map" @imagery-change="imageId=$event[$event.length-1]||''"/><button class="primary" :disabled="!canWrite||busy||drawing||!!draft" @click="createForestTask"><Plus/>新增违法核查任务</button><button class="primary" :disabled="!canWrite||busy" @click="uploadOpen=true"><Upload/>上传监管范围 SHP</button><button :disabled="loading||busy" @click="load"><Refresh/>刷新</button></nav><p v-if="missing" class="scope-map-warning">{{ missing }} 个对象缺少有效边界，请检查源数据。</p></main>
      <aside class="land-panel scope-properties"><p v-if="draft && !imageId" class="land-error" role="status">保存图斑前，请在背景影像中选择一个地图服务。</p><ManualSpotCreatePanel v-if="draft" topic-mode fixed-scene scene-code="FOREST_LAW_ENFORCE" :scenes="scenes" :dept-id="user.activeDeptId" :map-services="services" :initial-map-service-ids="imageId ? [imageId] : []" :coordinates="coordinates" @cancel-drawing="cancelCreation" @created="spotCreated"/><template v-else><header><h2>对象属性</h2><button v-if="selected" aria-label="关闭对象属性" @click="selected=undefined;selectionVersion++">×</button></header><p v-if="detailError" class="land-error" role="alert">{{ detailError }}</p><template v-if="selected"><h3>{{ selected.name }}</h3><dl><dt>对象编号</dt><dd>{{ selected.objectNo||selected.id }}</dd><dt>面积</dt><dd>{{ selected.area==null?'—':(selected.area/(2000/3)).toFixed(2)+' 亩' }}</dd><dt>所属区划</dt><dd>{{ selected.regionCode||'—' }}</dd><dt>数据来源</dt><dd>{{ selected.sourceDesc||selected.sourceType||'—' }}</dd><dt>创建时间</dt><dd>{{ selected.createTime?.replace('T',' ')||'—' }}</dd><template v-for="[key,value] in attributes" :key="key"><dt>{{ key }}</dt><dd>{{ typeof value==='object'?JSON.stringify(value):value??'—' }}</dd></template></dl><p v-if="selected.remark">{{ selected.remark }}</p><footer><button :disabled="!selected.geometry" @click="focus=selected.geometry"><Location/>定位</button><button :disabled="!canWrite||busy" @click="deleteCandidate=selected"><Delete/>删除</button></footer></template><p v-else>请选择地图范围或列表中的监管对象。</p></template></aside>
    </div>
    <Teleport to="body"><div v-if="taskDialog" class="land-dialog-mask"><section class="land-dialog forest-task-dialog" role="dialog" aria-modal="true" aria-label="创建林业核查任务"><header><h2>创建核查任务</h2></header><p>图斑已保存。确认后将审核图斑并生成林业核查任务。</p><label>任务名称<input v-model.trim="taskName" maxlength="200" :disabled="taskBusy||taskUncertain"/></label><label>优先级<select v-model.number="taskPriority" :disabled="taskBusy||taskUncertain"><option :value="0">低</option><option :value="1">中</option><option :value="2">高</option></select></label><p v-if="taskError" class="land-error" role="alert">{{ taskError }}</p><footer><button :disabled="taskBusy" @click="taskDialog=false">取消</button><button :disabled="taskBusy||taskUncertain||!taskName.trim()" @click="confirmTask">{{ taskBusy?'正在创建…':'确认创建任务' }}</button></footer></section></div></Teleport>
    <LandShpUploadDialog :open="uploadOpen" scene-code="FOREST_LAW_ENFORCE" purpose="SCOPE" @close="uploadOpen=false" @imported="load"/>
    <Teleport to="body"><div v-if="deleteCandidate" class="land-dialog-mask"><section class="land-dialog" role="dialog" aria-modal="true" aria-label="删除林业监管对象"><header><h2>删除监管对象</h2></header><p>确认删除“{{ deleteCandidate.name }}”？删除该专题监管对象后将从地图和列表移除，原始上传数据集保留。</p><p v-if="detailError" class="land-error" role="alert">{{ detailError }}</p><footer><button :disabled="busy" @click="deleteCandidate=undefined">取消</button><button :disabled="busy" @click="remove">{{ busy?'正在删除…':'确认删除' }}</button></footer></section></div></Teleport>
  </section>
</template>
<style scoped>
.forest-task-dialog label{display:grid;gap:6px;margin:12px 0}.forest-task-dialog input,.forest-task-dialog select{padding:8px;background:#0b293b;color:#e3f3fa;border:1px solid #426d82;border-radius:5px}.forestry-scopes{display:flex;flex-direction:column;min-height:0;gap:12px;padding:12px}.scope-layout{display:grid;grid-template-columns:250px minmax(0,1fr) 280px;gap:12px;flex:1;min-height:0}.scope-list{display:flex;flex-direction:column;gap:12px;min-height:0}.scope-all{display:flex;align-items:center;gap:5px;font-size:12px}.scope-all button{margin-left:auto;padding:5px}.scope-records{flex:1;min-height:0;overflow:auto;scrollbar-width:none}.scope-records article{display:flex;align-items:center;gap:8px;border:1px solid #6cb6d337;border-radius:8px;margin-bottom:8px;padding:8px}.scope-records article.selected{border-color:#52d7e5;background:#18596a}.scope-records article>button{min-width:0;flex:1;display:grid;gap:5px;text-align:left;border:0;background:transparent;padding:2px;overflow-wrap:anywhere}.scope-records small{font-size:11px;color:#a3c5d5}.scope-map{position:relative;min-width:0;min-height:350px;overflow:hidden;border-radius:12px;border:1px solid #75b8d145}.scope-map-warning{position:absolute;left:12px;bottom:40px;z-index:500;background:#132e3eef;padding:8px;color:#ffc77e;font-size:12px}.scope-properties{overflow:auto;scrollbar-width:none}.scope-properties header{display:flex;justify-content:space-between;align-items:center}.scope-properties h2{font-size:15px;margin:0}.scope-properties h3{font-size:14px;overflow-wrap:anywhere}.scope-properties dl{display:grid;grid-template-columns:85px minmax(0,1fr);gap:10px 8px;font-size:12px}.scope-properties dt{color:#a5c9d5}.scope-properties dd{margin:0;overflow-wrap:anywhere;color:#e0f5fa}.scope-properties footer{display:flex;gap:8px}.scope-properties svg,.scope-all svg{width:15px;height:15px;vertical-align:middle;margin-right:4px}@media(max-width:1200px){.scope-layout{grid-template-columns:210px minmax(0,1fr)}.scope-properties{grid-column:1/-1;max-height:300px}}@media(max-width:700px){.forestry-scopes{overflow:auto}.scope-layout{display:flex;flex-direction:column}.scope-list{max-height:350px}.scope-map{min-height:450px}}
.scope-records{scrollbar-width:thin;scrollbar-color:#4c879c #0a2635;padding-right:3px}
.scope-records::-webkit-scrollbar{width:7px}
.scope-records::-webkit-scrollbar-track{background:#0a2635;border-radius:5px}
.scope-records::-webkit-scrollbar-thumb{background:#4c879c;border:1px solid #0a2635;border-radius:5px}
.scope-pagination{display:flex;align-items:center;justify-content:space-between;gap:6px;flex:none;color:#9dc5d4;font-size:11px}
.scope-pagination>div{display:flex;gap:5px}
.scope-pagination button{padding:5px 7px;border:1px solid #426d82;border-radius:5px;background:#0b293b;color:#d4edf5;font:inherit;cursor:pointer}.scope-pagination button:disabled{opacity:.4;cursor:default}
</style>
