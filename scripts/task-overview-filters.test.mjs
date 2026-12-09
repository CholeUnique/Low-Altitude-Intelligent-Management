import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
function load(source,deps={}){const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(id=>{assert(id in deps,`Unexpected ${id}`);return deps[id]},mod,mod.exports);return mod.exports}
const helper=load(fs.readFileSync('src/utils/task-overview-filters.ts','utf8'))
const {overviewStatisticsQuery,overviewTrend}=helper
assert.deepEqual(overviewStatisticsQuery({deptId:'2',sceneCode:'ILLEGAL_LAND_EARLY_WARN',range:['2026-11-01','2026-11-30']}),{deptId:'2',sceneCode:'ILLEGAL_LAND_EARLY_WARN',startTime:'2026-11-01T00:00:00',endTime:'2026-11-30T23:59:59',days:7})
assert.deepEqual(overviewStatisticsQuery({deptId:'1',sceneCode:'',range:[]}),{deptId:'1',days:7})
assert.throws(()=>overviewStatisticsQuery({deptId:'',sceneCode:'',range:[]}))
assert.throws(()=>overviewStatisticsQuery({deptId:'1',sceneCode:'',range:['2026-11-30','2026-11-01']}))
assert.throws(()=>overviewStatisticsQuery({deptId:'1',sceneCode:'',range:['2026-02-31','2026-03-01']}),'Invalid calendar dates cannot silently roll into the next month')
const historical=[{planStartTime:'2026-10-01T10:00:00',createTime:'2026-11-05T10:00:00'},{planStartTime:null,createTime:'2026-10-01T10:00:00'}]
assert.deepEqual(overviewTrend(historical,[{date:'2026-12-07',taskCount:99,abnormalCount:5}],['2026-10-01','2026-10-02']),[{date:'2026-10-01',taskCount:1},{date:'2026-10-02',taskCount:0}],'Historical periods use plan dates and cannot be replaced by the current seven-day chart')
const months=overviewTrend(historical,[],['2026-01-01','2026-12-31']);assert.equal(months.length,12);assert.equal(months[9].taskCount,1)
assert.deepEqual(overviewTrend(historical,[{date:'2026-11-05',taskCount:0,abnormalCount:2}],[]),[{date:'2026-11-05',taskCount:1,abnormalCount:2}])
const calls=[],taskCalls=[],statCalls=[],delayed=[]
const user=Vue.reactive({activeDeptId:1,organizationId:'agriculture-rural',currentUser:{role:'ADMIN',deptList:[{deptId:'1',deptName:'农业农村局'},{deptId:'2',deptName:'自然资源和规划局'}]},availableOrganizations:[{id:'agriculture-rural',name:'农业农村局',shortName:'农业农村局'},{id:'natural-resources',name:'自然资源和规划局',shortName:'自规局'}]})
const stats=query=>{statCalls.push(query);const r={overview:{},sceneStats:[],taskSummary:{total:1,pending:1,executing:0,pendingVerify:0,finished:0,canceled:0,failed:0},abnormalSummary:{},trend:{days:7,items:[]}};return Object.fromEntries(Object.entries(r).map(([k,value])=>[k,{status:'fulfilled',value}]))}
const task=query=>({id:query.deptId+'-'+(query.sceneCode||'all'),deptId:query.deptId,taskStatus:0,sceneCode:query.sceneCode||'TEST',planStartTime:query.startTime})
const source=fs.readFileSync('src/views/TaskOverviewView.vue','utf8').replace('</script>','defineExpose({filters,appliedFilters,applyFilters,resetFilters,tasks,loadData,departments,isSuperAdmin,chooseDepartment,toggleScene,choosePeriod,period,departmentChoices,currentDeptName});\n</script>')
const component=load(compileScript(parse(source).descriptor,{id:'overview'}).content,{
 vue:Vue,'echarts/core':{init(){},use(){}},'echarts/charts':{LineChart:{},PieChart:{}},'echarts/components':{GridComponent:{},LegendComponent:{},TooltipComponent:{}},'echarts/renderers':{CanvasRenderer:{}},'@/layouts/TaskCenterLayout.vue':{},
 '@/api/business-statistics':{getBusinessDashboardStatisticsResults:async q=>stats({...q})},
 '@/api/governance-task':{getGovernanceTaskPage:async q=>{taskCalls.push({...q});if(q.sceneCode==='SLOW')await new Promise(resolve=>delayed.push(resolve));return {records:[task(q)],total:1}}},
 '@/api/pagination':{collectPages:async fn=>(await fn(1,100)).records},'@/stores/user':{useUserStore:()=>user},'@/utils/scene-visibility':{isTaskVisibleForOrganization:(_o,t,id)=>t.deptId===id},
 '@/api/auth':{getDepartmentOptions:async()=>[{deptId:'1',deptName:'农业农村局'},{deptId:'2',deptName:'自然资源和规划局'},{deptId:'999',deptName:'辖内测试科室'}]},
 '@/api/scene':{getSceneDictionary:async(_scenes,deptId)=>{calls.push(deptId);return []}},'@/utils/task-overview-filters':helper,
}).default
globalThis.ResizeObserver=class{observe(){}disconnect(){}}
component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}}),app=renderer.createApp(component),vm=app.mount({})
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();await Vue.nextTick()}
await flush();assert.deepEqual(vm.departments.map(d=>d.deptId),['1','2'],'Super admin can filter only the two business departments');vm.filters.deptId='2';await flush();vm.filters.sceneCodes=['ILLEGAL_LAND_EARLY_WARN'];vm.filters.range=['2026-11-01','2026-11-30'];vm.applyFilters();await flush()
assert.equal(vm.tasks[0].deptId,'2','Selected department is independent of global department')
assert.equal(user.activeDeptId,1,'Filtering cannot switch the signed-in department')
const query=statCalls.at(-1),details=taskCalls.at(-1);for(const key of ['deptId','sceneCode','startTime','endTime'])assert.equal(details[key],query[key],`Same ${key} on all statistics and efficiency detail requests`)
vm.filters.sceneCodes=['SLOW'];vm.applyFilters();await flush();vm.filters.sceneCodes=['LATEST'];vm.applyFilters();await flush();delayed.forEach(resolve=>resolve());await flush()
assert.equal(vm.tasks[0].sceneCode,'LATEST','An old slow query must not overwrite the latest filter')
vm.resetFilters();await flush();assert.equal(vm.appliedFilters.deptId,'1');assert.deepEqual(vm.appliedFilters.range,[]);assert.deepEqual(vm.appliedFilters.sceneCodes,[]);assert.equal(vm.tasks[0].deptId,'1')
user.currentUser.role='USER';await flush();assert.equal(vm.isSuperAdmin,false,'Department admins and staff cannot change the department');vm.filters.deptId='2';vm.applyFilters();await flush();assert.equal(statCalls.at(-1).deptId,'1');assert.equal(taskCalls.at(-1).deptId,'1','A non-admin request is forced to the active department, even if a stale draft selected another one')
assert(source.includes(':disabled="!isSuperAdmin || !item.deptId"'));assert(!source.includes('class="filter-scope"'));assert(!source.includes('<label v-if="isSuperAdmin">'),'Keep the disabled department control in its original position')
assert.equal(vm.departmentChoices.length,2,'Both department choices stay visible to a normal user')
vm.chooseDepartment('2');assert.equal(vm.filters.deptId,'1','A disabled department cannot change via its action handler')
vm.filters.sceneCodes=['A','B'];vm.applyFilters();await flush()
assert.deepEqual(vm.tasks.map(task=>task.sceneCode).sort(),['A','B'],'Multi-selection returns both disjoint scene groups')
assert.equal(statCalls.at(-1).sceneCode,'B');assert.equal(statCalls.at(-2).sceneCode,'A')
vm.choosePeriod('3');assert.equal(vm.period,'3');assert.equal(vm.filters.range.length,2)
vm.choosePeriod('custom');assert.equal(vm.period,'custom')
const preset=helper.overviewPresetRange(1,new Date(2026,2,31));assert.deepEqual(preset,['2026-02-28','2026-03-31'],'Month-end dates clamp instead of overflowing')
assert.deepEqual(helper.overviewStatisticsQueries({deptId:'1',sceneCodes:['A','B','A'],range:[]}).map(query=>query.sceneCode),['A','B'])
const a=stats({deptId:'1'}),b=stats({deptId:'1'});assert.equal(helper.mergeOverviewStatistics([a,b]).taskSummary.total,2)
b.taskSummary={status:'rejected',reason:new Error('network')};assert.equal(helper.mergeOverviewStatistics([a,b]).taskSummary,undefined,'A failed scene cannot appear as a complete partial total')
user.activeDeptId=2;user.organizationId='natural-resources';await flush()
assert.equal(vm.currentDeptName,'自然资源和规划局');assert.equal(vm.appliedFilters.deptId,'2');assert.equal(statCalls.at(-1).deptId,'2');assert.equal(taskCalls.at(-1).deptId,'2','Switching the signed-in department refreshes both statistics and task details')
assert.deepEqual(vm.appliedFilters.sceneCodes,[],'A department switch clears selections from the previous department')
user.currentUser.role='ADMIN';await flush();user.activeDeptId=1;user.organizationId='agriculture-rural';await flush()
assert.equal(vm.appliedFilters.deptId,'1');assert.equal(statCalls.at(-1).deptId,'1','An admin department switch waits for the new permitted department options before applying')
app.unmount()
console.log('PASS: consistent API filters, historical plan-date trend, long periods, local department selection, reset and stale response isolation')
