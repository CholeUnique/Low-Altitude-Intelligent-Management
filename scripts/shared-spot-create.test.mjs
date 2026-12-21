import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'
const saved=[],events=[]
class ApiBusinessError extends Error {}
let failOnce=false
const api={addRecognitionSpot:async input=>{saved.push({route:'generic',input});return {count:1,spotNos:['generic-1']}},createReclamationSpot:async input=>{saved.push({route:'reclamation',input:JSON.parse(JSON.stringify(input))});if(failOnce){failOnce=false;throw new Error('timeout')}return {count:1,spotNos:['rec-1'],taskId:'task-1'}},getRecognitionSpotTypes:async()=>[{code:'ILLEGAL',name:'异常'}],recognitionSpotServiceError:error=>error.message}
function loadUtil(path){const m={exports:{}};new Function('module','exports',ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(m,m.exports);return m.exports}
const dependencies={vue:Vue,'@/api/client':{ApiBusinessError},'@/utils/monitor-node-defaults':loadUtil('src/utils/monitor-node-defaults.ts'),'@/utils/monitor-time':loadUtil('src/utils/monitor-time.ts'),'@/api/recognition-spot':api,'./SpotDateTimePicker.vue':{},'@/components/TaskLocationPreview.vue':{},'@/workspace-components/shared/WorkbenchRequiredMark.vue':{}}
const source=readFileSync('src/workspace-components/spot-identification/ManualSpotCreatePanel.vue','utf8').replace('</script>','defineExpose({panelTitle,titleLabel,drawStatus,drawButton,submitSpot,title,abnormalType,canSubmit,selectedMapServiceIds,submitError,toggleMapServiceSelection,monitorNodes,invalidMonitorIntervals,pendingReclamation});\n</script>')
const compiled=compileScript(parse(source).descriptor,{id:'shared-create'}).content
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(compiled,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>{assert(id in dependencies,`Unexpected ${id}`);return dependencies[id]},module,module.exports)
const component=module.exports.default;component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
async function mount(custom){let vm;const props=Vue.reactive({sceneCode:'TEST',fixedScene:true,scenes:[{code:'TEST',id:'TEST',name:'测试'}],mapServices:[{id:'before'},{id:'after'}],initialMapServiceIds:['before','after'],coordinates:[[120,32],[120.1,32],[120.1,32.1]],minMapServices:2,...custom});const app=renderer.createApp({render:()=>Vue.h(component,{...props,ref:value=>vm=value,onCreated:result=>events.push(result)})});app.mount({});await flush();vm.title=' 图斑 ';vm.abnormalType='ILLEGAL';return {vm,app,props}}
const custom=await mount({submitHandler:async input=>{saved.push({route:'topic-object',input});return {count:1,spotNos:['topic-1']}}})
assert.equal(custom.vm.canSubmit,true);custom.vm.selectedMapServiceIds=['before'];assert.equal(custom.vm.canSubmit,false);await custom.vm.submitSpot();assert.equal(saved.length,0,'Missing comparison imagery must stop submission');custom.vm.selectedMapServiceIds=['before','after'];await custom.vm.submitSpot();assert.equal(saved[0].route,'topic-object','Warning creation must retain the topic-object endpoint');assert.equal(saved[0].input.title,'图斑');assert.deepEqual(JSON.parse(saved[0].input.geometryGeojson).coordinates[0][3],[120,32],'Geometry is closed before persistence');assert.equal(events[0].spotNos[0],'topic-1');custom.app.unmount()
const generic=await mount({})
assert.equal(generic.vm.panelTitle,'新增异常图斑')
assert.equal(generic.vm.titleLabel,'图斑标题')
assert.equal(generic.vm.drawButton,'重绘')
await generic.vm.submitSpot();assert.equal(saved[1].route,'generic','Forestry and reclamation keep the existing recognition endpoint');generic.app.unmount()
const single=await mount({singleMapService:true,minMapServices:1});assert.deepEqual(single.vm.selectedMapServiceIds,['before']);single.vm.toggleMapServiceSelection('after',true);assert.deepEqual(single.vm.selectedMapServiceIds,['after']);await single.vm.submitSpot();assert.deepEqual(saved[2].input.mapServiceIds,['after']);single.app.unmount()
const reclamation=await mount({sceneCode:'LAND_RECLAMATION_SUPERVISE',scenes:[{code:'LAND_RECLAMATION_SUPERVISE',id:'r',name:'复垦'}],singleMapService:true,minMapServices:1,reclamationMonitor:true})
assert.equal(reclamation.vm.panelTitle,'新增复垦监测任务')
assert.equal(reclamation.vm.drawStatus,'监测范围已绘制')
assert.equal(reclamation.vm.drawButton,'重新绘制')
assert.deepEqual(reclamation.vm.monitorNodes.map(n=>n.name),['立项前','施工中','验收','维护'])
reclamation.props.initialMapServiceIds=['after'];await flush();assert.deepEqual(reclamation.vm.selectedMapServiceIds,['after'],'地图选择变化同步表单单选项')
reclamation.props.drawing=true;reclamation.vm.toggleMapServiceSelection('before',true);assert.deepEqual(reclamation.vm.selectedMapServiceIds,['before'],'绘制中允许切换单期影像');reclamation.props.drawing=false;await flush()
assert.equal(reclamation.vm.canSubmit,false,'Missing monitoring dates block creation')
for(const [i,n] of reclamation.vm.monitorNodes.entries())n.time=['2027-01-01T10:00','2027-01-08T10:00','2027-02-01T10:00','2027-03-01T10:00'][i]
assert.equal(reclamation.vm.canSubmit,false,'Exactly seven days is invalid');assert.deepEqual(reclamation.vm.invalidMonitorIntervals,[false,true,false,false],'Identifies the two nodes responsible for the invalid interval')
reclamation.vm.monitorNodes[1].time='2027-01-08T10:01';assert.equal(reclamation.vm.canSubmit,true);assert.deepEqual(reclamation.vm.invalidMonitorIntervals,[false,false,false,false],'More than seven days clears the warning')
failOnce=true;await reclamation.vm.submitSpot();assert(reclamation.vm.pendingReclamation,'Uncertain result keeps the exact request')
const first=saved.at(-1).input;assert.equal(first.nodes[0].nodeTime,'2027-01-01T10:00:00');assert.equal(first.mapServiceIds.length,1)
await reclamation.vm.submitSpot();assert.deepEqual(saved.at(-1).input,first,'Retry uses the same payload and idempotency key');assert.equal(events.at(-1).taskId,'task-1');reclamation.app.unmount()
const supply=await mount({sceneCode:'LAND_SUPPLY_POST_SUPERVISE',scenes:[{code:'LAND_SUPPLY_POST_SUPERVISE',id:'s',name:'供后'}],singleMapService:true,minMapServices:1,reclamationMonitor:true,coordinates:[]})
assert.equal(supply.vm.panelTitle,'新增供后监测任务')
assert.equal(supply.vm.titleLabel,'监测任务名称')
assert.equal(supply.vm.drawStatus,'请绘制监测范围')
assert.equal(supply.vm.drawButton,'绘制范围')
supply.props.drawing=true
await flush()
assert.match(supply.vm.drawStatus,/正在绘制监测范围/)
supply.app.unmount()
console.log('PASS: shared creation form validates imagery and closed geometry while keeping scene-specific persistence and success events')
