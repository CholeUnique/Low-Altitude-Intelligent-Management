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
assert.deepEqual(overviewTrend(historical,[{date:'2026-12-07',taskCount:99,abnormalCount:5}],['2026-10-01','2026-10-02']),[{date:'2026-10-01',taskCount:1},{date:'2026-10-02',taskCount:0}],'Historical periods use creation dates and cannot be replaced by the current seven-day chart')
const months=overviewTrend(historical,[],['2026-01-01','2026-12-31']);assert.equal(months.length,12);assert.equal(months[9].taskCount,1)
assert.deepEqual(overviewTrend(historical,[{date:'2026-11-05',taskCount:0,abnormalCount:2}],[]),[{date:'2026-11-05',taskCount:1,abnormalCount:2}])
const calls=[],taskCalls=[],statCalls=[],delayed=[]
const user=Vue.reactive({activeDeptId:1,organizationId:'agriculture-rural',currentUser:{role:'ADMIN',deptList:[{deptId:'1',deptName:'农业农村局'},{deptId:'2',deptName:'自然资源和规划局'}]},availableOrganizations:[{id:'agriculture-rural',name:'农业农村局',shortName:'农业农村局'},{id:'natural-resources',name:'自然资源和规划局',shortName:'自规局'}]})
const stats=query=>{statCalls.push(query);const r={overview:{},sceneStats:[],taskSummary:{total:1,pending:1,executing:0,pendingVerify:0,finished:0,canceled:0,failed:0},abnormalSummary:{},trend:{days:7,items:[]}};return Object.fromEntries(Object.entries(r).map(([k,value])=>[k,{status:'fulfilled',value}]))}
const task=query=>({id:query.deptId+'-'+(query.sceneCode||'all'),deptId:query.deptId,taskStatus:0,sceneCode:query.sceneCode||'TEST',createTime:'2026-11-15T10:00:00',planStartTime:undefined})
const source=fs.readFileSync('src/views/TaskOverviewView.vue','utf8').replace('</script>','defineExpose({filters,appliedFilters,applyFilters,resetFilters,tasks,loadData,toggleScene,choosePeriod,period,currentDeptName});\n</script>')
const component=load(compileScript(parse(source).descriptor,{id:'overview'}).content,{
 vue:Vue,'@/components/FilterDateRange.vue':{},'echarts/core':{init(){},use(){}},'echarts/charts':{LineChart:{},PieChart:{}},'echarts/components':{GridComponent:{},LegendComponent:{},TooltipComponent:{}},'echarts/renderers':{CanvasRenderer:{}},'@/layouts/TaskCenterLayout.vue':{},
 '@/api/business-statistics':{getBusinessDashboardStatisticsResults:async q=>stats({...q})},
 '@/api/governance-task':{getGovernanceTaskPage:async q=>{taskCalls.push({...q});if(q.sceneCode==='SLOW')await new Promise(resolve=>delayed.push(resolve));return {records:[task(q)],total:1}}},
 '@/api/pagination':{collectPages:async fn=>(await fn(1,100)).records},'@/stores/user':{useUserStore:()=>user},'@/utils/scene-visibility':{isTaskVisibleForOrganization:(_o,t,id)=>t.deptId===id},
 '@/api/task-workflow':{getTaskWorkflow:async()=>({status:'RUNNING'})},'@/utils/task-list-workflow':{projectTaskListWorkflow:(task,flow)=>({...task,taskStatus:flow.status==='RUNNING'?1:task.taskStatus})},
 '@/api/auth':{getDepartmentOptions:async()=>[{deptId:'1',deptName:'农业农村局'},{deptId:'2',deptName:'自然资源和规划局'},{deptId:'999',deptName:'辖内测试科室'}]},
 '@/api/scene':{getSceneDictionary:async(_scenes,deptId)=>{calls.push(deptId);return []}},'@/utils/task-overview-filters':helper,
}).default
globalThis.ResizeObserver=class{observe(){}disconnect(){}}
component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}}),app=renderer.createApp(component),vm=app.mount({})
const flush=async()=>{for(let i=0;i<15;i++)await Promise.resolve();await Vue.nextTick()}
await flush();assert.equal(vm.currentDeptName,'农业农村局')
vm.filters.deptId='2';vm.filters.sceneCodes=['A','B'];vm.filters.range=['2026-11-01','2026-11-30'];vm.applyFilters();await flush()
assert.equal(vm.appliedFilters.deptId,'1','Even an administrator remains in the signed-in department')
assert.equal(user.activeDeptId,1)
assert.equal(vm.tasks.length,2,'Both selected scenes with null plan dates are included by creation date')
assert.equal(taskCalls.at(-1).startTime,undefined,'Do not send creation dates through backend planStartTime filters')
assert.equal(taskCalls.at(-1).endTime,undefined)
assert(vm.tasks.every(task=>task.taskStatus===1),'Running workflows project pending task states consistently with the task list')
vm.filters.sceneCodes=['SLOW'];vm.applyFilters();await flush();vm.filters.sceneCodes=['LATEST'];vm.applyFilters();await flush();delayed.forEach(resolve=>resolve());await flush()
assert.equal(vm.tasks[0].sceneCode,'LATEST','An old slow query must not overwrite the latest filter')
vm.resetFilters();await flush();assert.equal(vm.appliedFilters.deptId,'1');assert.deepEqual(vm.appliedFilters.range,[]);assert.deepEqual(vm.appliedFilters.sceneCodes,[])
user.currentUser.role='USER';await flush();vm.filters.deptId='2';vm.applyFilters();await flush();assert.equal(taskCalls.at(-1).deptId,'1')
vm.choosePeriod('3');assert.equal(vm.period,'3');assert.equal(vm.filters.range.length,2)
vm.choosePeriod('custom');assert.equal(vm.period,'custom')
assert.deepEqual(helper.overviewPresetRange(1,new Date(2026,2,31)),['2026-02-28','2026-03-31'])
assert.deepEqual(helper.overviewStatisticsQueries({deptId:'1',sceneCodes:['A','B','A'],range:[]}).map(query=>query.sceneCode),['A','B'])
const noPlan=[{id:'new',sceneCode:'A',sceneName:'场景A',taskStatus:1,createTime:'2026-11-15T10:00:00',planStartTime:null},{id:'old',sceneCode:'B',taskStatus:5,createTime:'2026-01-01T10:00:00',planStartTime:'2026-11-15'}]
const ranged=helper.overviewTasksInRange(noPlan,['2026-11-01','2026-11-30']);assert.deepEqual(ranged.map(task=>task.id),['new'])
assert.equal(helper.overviewTaskStatistics(ranged).taskSummary.executing,1)
assert.equal(helper.overviewTaskStatistics(ranged).sceneStats[0].taskCount,1)
user.activeDeptId=2;user.organizationId='natural-resources';await flush();assert.equal(vm.currentDeptName,'自然资源和规划局');assert.equal(vm.appliedFilters.deptId,'2');assert.equal(taskCalls.at(-1).deptId,'2')
assert(!source.includes('chooseDepartment'),'Department filtering has been removed')
app.unmount()
console.log('PASS: consistent API filters, historical creation-date trend, long periods, local department selection, reset and stale response isolation')
