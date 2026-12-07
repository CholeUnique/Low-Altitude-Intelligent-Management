import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'
const saved=[],events=[]
const api={addRecognitionSpot:async input=>{saved.push({route:'generic',input});return {count:1,spotNos:['generic-1']}},getRecognitionSpotTypes:async()=>[{code:'ILLEGAL',name:'异常'}],recognitionSpotServiceError:error=>error.message}
const dependencies={vue:Vue,'@/api/recognition-spot':api,'./SpotDateTimePicker.vue':{},'@/components/TaskLocationPreview.vue':{},'@/workspace-components/shared/WorkbenchRequiredMark.vue':{}}
const source=readFileSync('src/workspace-components/spot-identification/ManualSpotCreatePanel.vue','utf8').replace('</script>','defineExpose({submitSpot,title,abnormalType,canSubmit,selectedMapServiceIds,submitError,toggleMapServiceSelection});\n</script>')
const compiled=compileScript(parse(source).descriptor,{id:'shared-create'}).content
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(compiled,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>{assert(id in dependencies,`Unexpected ${id}`);return dependencies[id]},module,module.exports)
const component=module.exports.default;component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
async function mount(custom){let vm;const props=Vue.reactive({sceneCode:'TEST',fixedScene:true,scenes:[{code:'TEST',id:'TEST',name:'测试'}],mapServices:[{id:'before'},{id:'after'}],initialMapServiceIds:['before','after'],coordinates:[[120,32],[120.1,32],[120.1,32.1]],minMapServices:2,...custom});const app=renderer.createApp({render:()=>Vue.h(component,{...props,ref:value=>vm=value,onCreated:result=>events.push(result)})});app.mount({});await flush();vm.title=' 图斑 ';vm.abnormalType='ILLEGAL';return {vm,app,props}}
const custom=await mount({submitHandler:async input=>{saved.push({route:'topic-object',input});return {count:1,spotNos:['topic-1']}}})
assert.equal(custom.vm.canSubmit,true);custom.vm.selectedMapServiceIds=['before'];assert.equal(custom.vm.canSubmit,false);await custom.vm.submitSpot();assert.equal(saved.length,0,'Missing comparison imagery must stop submission');custom.vm.selectedMapServiceIds=['before','after'];await custom.vm.submitSpot();assert.equal(saved[0].route,'topic-object','Warning creation must retain the topic-object endpoint');assert.equal(saved[0].input.title,'图斑');assert.deepEqual(JSON.parse(saved[0].input.geometryGeojson).coordinates[0][3],[120,32],'Geometry is closed before persistence');assert.equal(events[0].spotNos[0],'topic-1');custom.app.unmount()
const generic=await mount({});await generic.vm.submitSpot();assert.equal(saved[1].route,'generic','Forestry and reclamation keep the existing recognition endpoint');generic.app.unmount()
const single=await mount({singleMapService:true,minMapServices:1});assert.deepEqual(single.vm.selectedMapServiceIds,['before']);single.vm.toggleMapServiceSelection('after',true);assert.deepEqual(single.vm.selectedMapServiceIds,['after']);await single.vm.submitSpot();assert.deepEqual(saved[2].input.mapServiceIds,['after']);single.app.unmount()
console.log('PASS: shared creation form validates imagery and closed geometry while keeping scene-specific persistence and success events')
