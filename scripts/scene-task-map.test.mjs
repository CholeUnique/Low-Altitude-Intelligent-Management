import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'
const calls=[]
let monitorRead=async(_page,_dept,scene)=>({records:[{id:'2',name:'监测',sceneCode:scene}],total:1})
const deps={vue:Vue,'vue-router':{useRouter:()=>({push:value=>calls.push(value)})},'@element-plus/icons-vue':{},'@/components/collection/CollectionBasemapControl.vue':{},'@/components/land-supervision/LandSceneMap.vue':{},'@/api/governance-task':{getGovernanceTaskPage:async q=>({records:[{id:'1',name:'执法任务',sceneCode:q.sceneCode,taskNo:'A',taskStatus:1,taskStatusDesc:'执行中'}],total:1}),getGovernanceTaskDetail:async id=>({task:{sceneCode:id==='4'?'LAND_RECLAMATION_SUPERVISE':''}}),getGovernanceTaskGeometry:async id=>({id})},'@/api/monitor':{monitorPage:(...args)=>monitorRead(...args)},'@/api/map-service':{listEnabledMapServices:async()=>[]},'@/utils/geographic-topic':{topicRole:()=>''},'@/utils/land-supervision-adapter':{landPolygons:()=>({type:'Polygon',coordinates:[]})},'@/stores/user':{useUserStore:()=>({activeDeptId:'2'})},'@/styles/land-supervision.scss':{}}
deps['@/composables/useTaskWorkbenchAccess']={useTaskWorkbenchAccess:()=>Vue.computed(()=>true)}
deps['@/components/land-supervision/LandImageComparison.vue']={}
const source=readFileSync('src/views/SceneTaskMapView.vue','utf8').replace('</script>','defineExpose({ tasks, error, geometryWarning, choose, selected, focus, openTask, comparison, beforeId, afterId, compareChosen })\n</script>')
const code=ts.transpileModule(compileScript(parse(source).descriptor,{id:'map-test'}).content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const mod={exports:{}};new Function('require','module','exports',code)(id=>{if(!(id in deps))throw Error(id);return deps[id]},mod,mod.exports)
const component=mod.exports.default;component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
for(const [scene,id] of [['FOREST_LAW_ENFORCE','1'],['LAND_SUPPLY_POST_SUPERVISE','2'],['LAND_RECLAMATION_SUPERVISE','2']]){
 let vm;const app=renderer.createApp({render:()=>Vue.h(component,{sceneCode:scene,ref:value=>{vm=value}})});app.mount({})
 for(let i=0;i<15;i++){await Promise.resolve();await Vue.nextTick()}
 assert.equal(vm.error,'');assert.equal(vm.tasks[0].id,id);assert.ok(vm.tasks[0].geometry)
 vm.choose(id);assert.deepEqual(vm.focus,vm.tasks[0].geometry);const firstFocus=vm.focus
 vm.choose(id);assert.notEqual(vm.focus,firstFocus,'reselecting a task requests map zoom again')
 vm.openTask(vm.selected);assert.equal(calls.at(-1).params.taskId,id);app.unmount()
}
const pages=[]
monitorRead=async page=>{pages.push(page);return page===1?{records:[{id:'3',name:'其他',sceneCode:'LAND_RECLAMATION_SUPERVISE'},{id:'4',name:'缺少场景',sceneCode:null}],total:3}:{records:[{id:'2',name:'供后监测',sceneCode:'LAND_SUPPLY_POST_SUPERVISE'}],total:3}}
let mixedVm;const mixedApp=renderer.createApp({render:()=>Vue.h(component,{sceneCode:'LAND_SUPPLY_POST_SUPERVISE',ref:value=>{mixedVm=value}})});mixedApp.mount({})
for(let i=0;i<15;i++){await Promise.resolve();await Vue.nextTick()}
assert.deepEqual(pages,[1,2]);assert.equal(mixedVm.error,'');assert.deepEqual(mixedVm.tasks.map(t=>t.id),['2']);assert.match(mixedVm.geometryWarning,/2 条任务/,'无场景编码的任务需根据详情确认，不得显示到错误专题')
mixedVm.choose('2');mixedVm.compareChosen('old','new');assert.equal(mixedVm.beforeId,'old');assert.equal(mixedVm.afterId,'new')
mixedApp.unmount()
console.log('PASS: forestry and supply scene task maps load ranges and open the selected workbench')
