import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
function compile(file,deps,expose){const module={exports:{}};const source=readFileSync(file,'utf8').replace('</script>',`defineExpose({${expose}})\n</script>`);const code=compileScript(parse(source).descriptor,{id:file}).content;new Function('require','module','exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,name);return deps[name]},module,module.exports);return module.exports.default}
const user=Vue.reactive({activeDeptId:'2',currentUser:{id:'u',role:'USER',deptList:[{deptId:'2',deptName:'本部门'}]}}),calls=[]
const resource={id:'123',deptId:'2',title:'图斑',deleted:0,handleStatus:0}
const departmentOptionsModule=(()=>{const m={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync('src/utils/department-options.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(()=>{},m,m.exports);return m.exports})()
const deps={vue:Vue,'@/utils/department-options':departmentOptionsModule,'@/api/forestry-scopes':{FORESTRY_TOPIC:'FOREST_LAW_ENFORCE'},'@/composables/useFillPage':{useFillPage(){}},'@/stores/user':{useUserStore:()=>user},'@/api/account-management':{getDepartmentList:async()=>[{id:'2',name:'本部门'},{id:'3',name:'其他部门',status:0}]},'@/api/admin-resources':{adminResourcePage:async(kind,input)=>{calls.push({kind,input});return {records:[resource],total:22}},adminResourceDetail:async(kind,id,dept)=>({id,deptId:dept,title:'图斑'}),deleteAdminResource:async(kind,id,dept)=>calls.push({action:'delete',kind,id,dept}),restoreAdminResource:async(kind,id,dept)=>calls.push({action:'restore',kind,id,dept}),batchDeleteAdminResources:async(kind,ids,dept)=>{calls.push({action:'batchDelete',kind,ids,dept});return ids.length},batchPurgeAdminResources:async(kind,ids,dept)=>{calls.push({action:'batchPurge',kind,ids,dept});return ids.length},forceAdminTaskStatus:async(id,dept,status,reason)=>calls.push({action:'status',id,dept,status,reason})}}
deps['@/components/StatusConfirmDialog.vue']={default:{}}
Object.assign(deps, {
  '@/api/client': { ApiBusinessError: class extends Error {} },
  '@/api/scene': { getBizSceneList: async () => [] },
  '@/api/task-workflow': { getTaskWorkflow: async () => ({}) },
  '@/api/monitor': {},
  '@/utils/task-list-workflow': { projectTaskListWorkflow: task => task },
  '@/utils/reclamation-monitor-status': {},
  '@/utils/monitor-scene': { isMonitorScene: () => false },
})
const purgeCalls=[]
const adapter={exports:{}}
const code=ts.transpileModule(readFileSync('src/api/admin-resources.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
new Function('require','exports',code)(()=>({apiClient:{post:async(path,body)=>{purgeCalls.push({path,body})}}}),adapter.exports)
deps['@/api/admin-resources'].purgeAdminResource=adapter.exports.purgeAdminResource
await adapter.exports.updateAdminAbnormal({id:'9223372036854775801',deptId:'2',title:'修改后的图斑',description:''})
assert.deepEqual(purgeCalls.at(-1),{path:'/v1/biz/abnormal/admin/update',body:{id:'9223372036854775801',deptId:'2',title:'修改后的图斑',description:''}},'图斑信息修改按后端契约提交标题、描述和部门')
purgeCalls.length=0
const component=compile('src/components/AdminResourceManagementPanel.vue',deps,'category,switchCategory,sceneCode,changeDept,resetFilters,statusFilter,deletedFilter,selectedIds,selectedResourceIds,allSelectableSelected,someSelectableSelected,toggleAllSelection,recycleMode,canBatchPurge,batchPurgeOpen,confirmBatchPurge,keyword,purgeTarget,confirmPurge,notice,deptId,rows,load,mutate,openStatus,saveStatus,targetStatus,reason,statusTarget,departments,departmentOptions,error,page,changePage');component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null});let vm;const resourceKind=Vue.ref('abnormal');const app=renderer.createApp({render:()=>Vue.h(component,{kind:resourceKind.value,ref:x=>vm=x})});globalThis.window={confirm:()=>true};app.mount({});const flush=async()=>{for(let i=0;i<10;i++){await Promise.resolve();await Vue.nextTick()}};await flush()
assert.equal(calls[0].input.deptId,'2');assert.equal(calls[0].input.pageSize,10);vm.changePage(1);await flush();assert.equal(calls.at(-1).input.pageNum,2);assert.equal(calls.at(-1).input.pageSize,10);vm.changePage(1);await flush();vm.changePage(1);await flush();assert.equal(vm.page,3,'不可超过最后一页');vm.changePage(-1);await flush();assert.equal(vm.page,2);await vm.mutate(resource,false);assert.deepEqual(calls.find(x=>x.action==='delete'),{action:'delete',kind:'abnormal',id:'123',dept:'2'})
vm.deptId='3';await vm.load();assert.match(vm.error,/部门身份已变化/);assert(!calls.some(x=>x.input?.deptId==='3'))
user.currentUser.role='ADMIN';await flush();assert.deepEqual(vm.departments.map(x=>x.deptId),['2','3'],'管理员可选择全部部门，包括停用部门');vm.deptId='3';await vm.load();assert.equal(calls.at(-1).input.deptId,'3')
await vm.mutate({...resource,deptId:'3',deleted:1,deletedTime:'2026-12-01',recoverable:false},true);assert(!calls.some(x=>x.action==='restore'),'历史不可恢复数据不能提交恢复')
resourceKind.value='task';await flush();vm.openStatus({id:'123',deptId:'2',taskStatus:0,name:'测试任务'});vm.targetStatus=1;vm.reason='修正状态';await vm.saveStatus();assert.deepEqual(calls.find(x=>x.action==='status'),{action:'status',id:'123',dept:'2',status:1,reason:'修正状态'})
vm.purgeTarget=vm.rows[0]
await vm.confirmPurge()
assert.equal(purgeCalls.length,0,'正常记录不能彻底删除')
// 表头全选：只勾选当前页可选记录，取消时同样只影响这些记录。
vm.selectedIds=[]
vm.toggleAllSelection({target:{checked:true}})
assert.deepEqual(vm.selectedIds.map(String).sort(),vm.rows.filter(row=>Number(row.deleted)!==1).map(row=>String(row.id)).sort(),'全选只勾选当前页可批量删除的记录')
assert.equal(vm.allSelectableSelected,true,'全部可选记录选中后全选框为选中态')
vm.toggleAllSelection({target:{checked:false}})
assert.deepEqual(vm.selectedIds,[],'取消全选清空当前页选择')
assert.equal(vm.someSelectableSelected,false,'取消全选后不再显示半选态')
// 部门筛选只列一级部门；当前视角若是二级部门仍保留该选项，避免下拉显示原始 ID。
vm.departments=[{deptId:'2',deptName:'本部门'},{deptId:'3',deptName:'其他部门',status:0},{deptId:'4',deptName:'二级部门',parentId:'2'},{deptId:'5',deptName:'另一二级',parentId:'3'}]
vm.deptId='2'
await Vue.nextTick()
assert.deepEqual(vm.departmentOptions.map(item=>item.deptId),['2','3'],'部门筛选下拉只显示一级部门')
vm.deptId='4'
await Vue.nextTick()
assert.deepEqual(vm.departmentOptions.map(item=>item.deptId),['2','3','4'],'当前视角为二级部门时保留该选项')
vm.deptId='2'
for(const kind of ['task','abnormal']){
  resourceKind.value=kind
  await flush()
  const id='9223372036854775801'
  vm.rows=[{...resource,id,deleted:1,recoverable:false,deptId:'3'}]
  vm.purgeTarget=vm.rows[0]
  const previous=purgeCalls.length
  await vm.confirmPurge()
  assert.equal(purgeCalls.length,previous,'禁止跨部门提交')
  vm.rows=[{...resource,id,deleted:1,recoverable:false}]
  vm.purgeTarget=vm.rows[0]
  await Promise.all([vm.confirmPurge(),vm.confirmPurge()])
  assert.equal(purgeCalls.length,previous+1,'避免重复提交')
  assert.deepEqual(purgeCalls.at(-1),{path:'/v1/biz/'+kind+'/admin/purge',body:{id,deptId:'2'}})
  assert.equal(vm.purgeTarget,undefined)
  assert.match(vm.notice,/已彻底删除/)
}
resourceKind.value='abnormal'
await flush()
vm.selectedIds=['123']
vm.keyword='旧关键词'
vm.sceneCode='LAND_SUPPLY_POST_SUPERVISE'
vm.statusFilter=1
vm.category='scope'
vm.switchCategory()
await flush()
assert.equal(calls.at(-1).kind,'scope')
assert.equal(calls.at(-1).input.deletedFilter,-1,'监测范围图斑默认全部删除状态，传后端新增的 -1')
assert.equal(vm.sceneCode,'FOREST_LAW_ENFORCE')
assert.equal(vm.statusFilter,'')
vm.resetFilters()
await flush()
assert.equal(calls.at(-1).input.sceneCode,'FOREST_LAW_ENFORCE')
assert.equal(calls.at(-1).input.deletedFilter,-1)
vm.changeDept()
await flush()
assert.equal(vm.sceneCode,'FOREST_LAW_ENFORCE')
assert.deepEqual(vm.selectedIds,[])
assert.equal(vm.keyword,'')
assert.equal(vm.deletedFilter,-1)
assert.equal(vm.page,1)
vm.category='abnormal'
vm.switchCategory()
await flush()
assert.equal(calls.at(-1).kind,'abnormal')
assert.equal(vm.sceneCode,'')
assert.equal(vm.deletedFilter,'')
const scopeApi={},scopeCalls=[],invalidations=[]
const scopeRow={id:'55',deptId:'2',topicCode:'FOREST_LAW_ENFORCE',objectType:'SCOPE',name:'林地',objectNo:'F-1',objectStatus:'NORMAL'}
new Function('require','exports',code)(id=>id==='./forestry-scopes'?{
  FORESTRY_TOPIC:scopeRow.topicCode,invalidateForestryScopes:dept=>invalidations.push(dept)
}:{apiClient:{post:async(path,body)=>{
  scopeCalls.push({path,body})
  return path.endsWith('/batch-purge')?2:path.endsWith('/page')?{records:[scopeRow],total:1}:scopeRow
}}},scopeApi)
const input={deptId:'2',pageNum:1,pageSize:10,deletedFilter:1,keyword:'林',handleStatus:-1}
const page=await scopeApi.adminResourcePage('scope',input)
assert.equal(page.records[0].spotNo,'F-1')
assert.equal(page.records[0].handleStatusName,'正常')
assert.deepEqual(scopeCalls[0],{path:'/v1/biz/topic/object/page',body:{
  deptId:'2',pageNum:1,pageSize:10,keyword:'林',topicCode:scopeRow.topicCode,objectType:'SCOPE',deletedFilter:1,
}})
await scopeApi.adminResourcePage('scope',{...input,deletedFilter:-1})
assert.equal(scopeCalls.at(-1).body.deletedFilter,-1,'全部删除状态透传 -1')
await scopeApi.adminResourcePage('scope',{deptId:'2',pageNum:1,pageSize:10})
assert.equal(scopeCalls.at(-1).body.deletedFilter,0,'不传 deletedFilter 时保持仅正常，兼容旧调用方')
await scopeApi.deleteAdminResource('scope','55','2')
await scopeApi.restoreAdminResource('scope','55','2')
assert.deepEqual(scopeCalls.slice(-2),[
  {path:'/v1/biz/topic/object/delete',body:{ids:['55']}},
  {path:'/v1/biz/topic/object/restore',body:{deptId:'2',id:'55'}}
])
assert.deepEqual(invalidations,['2','2'])
assert.throws(()=>scopeApi.purgeAdminResource('scope','55','2'),/不支持/)
scopeCalls.length=0
assert.equal(await scopeApi.batchPurgeAdminResources('abnormal',['11','12'],'2'),2,'批量彻底删除返回成功条数')
assert.deepEqual(scopeCalls.at(-1),{path:'/v1/biz/abnormal/admin/batch-purge',body:{deptId:'2',ids:['11','12']}}, '批量彻底删除按后端契约提交部门与 ID 列表')
await scopeApi.batchPurgeAdminResources('task',['21'],'2')
assert.deepEqual(scopeCalls.at(-1),{path:'/v1/biz/task/admin/batch-purge',body:{deptId:'2',ids:['21']}}, '任务批量彻底删除使用任务管理后台接口')
assert.throws(()=>scopeApi.batchPurgeAdminResources('abnormal',[],'2'),/请选择/)
assert.throws(()=>scopeApi.batchPurgeAdminResources('abnormal',Array.from({length:201},(_,i)=>String(i)),'2'),/最多/)
assert.throws(()=>scopeApi.batchPurgeAdminResources('scope',['55'],'2'),/不支持/)
await assert.rejects(scopeApi.adminResourceDetail('scope','55','3'),/不一致/)
scopeRow.objectType='PLOT'
await assert.rejects(scopeApi.adminResourcePage('scope',input),/不一致/)
const panelSource=readFileSync('src/components/AdminResourceManagementPanel.vue','utf8')
assert.match(panelSource,/deletedFilter\.value = isScope\.value \? -1 : ''/,'监测范围重置后默认全部删除状态')
assert.match(panelSource,/<ElOption :value="isScope \? -1 : ''" label="全部删除状态" \/>/,'监测范围需提供全部删除状态，普通图斑仍用空值表示全部')
assert.equal((panelSource.match(/class="system-select"/g)||[]).length,5,'筛选栏五个下拉统一使用公共下拉控件')
assert.match(panelSource,/v-else-if="canBatchPurge"[^>]*@click="batchPurgeOpen=true">批量彻底删除/,'回收站中的图斑提供批量彻底删除入口')
assert.match(panelSource,/:open="batchPurgeOpen" action="purge" :subject="kind==='task'\?'所选任务':'所选图斑'"/,'任务与图斑的批量彻底删除都使用不可恢复的 purge 确认框')
assert.match(panelSource,/await batchPurgeAdminResources\(kind,ids,scopedDept\(\)\)/,'批量彻底删除按当前资源类型调用对应接口')
resourceKind.value='abnormal';user.currentUser.role='ADMIN';user.activeDeptId='2';vm.deptId='2';vm.deletedFilter=1
vm.rows=[{...resource,id:'r1',deleted:1,deletedTime:'2026-12-01T00:00:00'},{...resource,id:'r2',deleted:1,deletedTime:'2026-12-02T00:00:00'}]
vm.selectedIds=['r1','r2'];await Vue.nextTick()
assert.equal(vm.recycleMode,true);assert.equal(vm.canBatchPurge,true,'图斑回收站支持批量彻底删除')
assert.deepEqual(vm.selectedResourceIds,['r1','r2'],'回收站图斑可以勾选')
vm.batchPurgeOpen=true;await vm.confirmBatchPurge();await flush()
assert.deepEqual(calls.find(item=>item.action==='batchPurge'),{action:'batchPurge',kind:'abnormal',ids:['r1','r2'],dept:'2'},'按当前部门批量提交图斑 ID')
resourceKind.value='task';await flush()
vm.deletedFilter=1
vm.rows=[{...resource,id:'t1',deleted:1,deletedTime:'2026-12-03T00:00:00'}]
vm.selectedIds=['t1'];await Vue.nextTick()
assert.equal(vm.canBatchPurge,true,'任务回收站同样支持批量彻底删除')
vm.batchPurgeOpen=true;await vm.confirmBatchPurge();await flush()
assert.deepEqual(calls.filter(item=>item.action==='batchPurge').at(-1),{action:'batchPurge',kind:'task',ids:['t1'],dept:'2'},'任务批量彻底删除走任务后台接口')
app.unmount();console.log('PASS: admin resource requests enforce department scope and recovery conditions; scope supports all deletion states')
