import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
function load(source,deps={}){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>{if(!(id in deps))throw Error(id);return deps[id]},module,module.exports);return module.exports}
const defaults=load(readFileSync('src/utils/monitor-node-defaults.ts','utf8'),{'./monitor-scene':load(readFileSync('src/utils/monitor-scene.ts','utf8'))})
const monitorTime=load(readFileSync('src/utils/monitor-time.ts','utf8'))
assert.equal(monitorTime.monitorNodeTime('2026-09-17T20:30:00'),'2026-09-17T20:30:00')
assert.equal(monitorTime.monitorNodeTime('2026-09-17T20:30'),'2026-09-17T20:30:00')
assert.equal(monitorTime.monitorNodeTime('2026-09-17T20:30:00:00'),undefined)
assert.equal(monitorTime.monitorNodeTime('2026-02-30T20:30:00'),undefined)
assert.deepEqual(defaults.defaultMonitorNodes('LAND_RECLAMATION_SUPERVISE').map(node=>node.name),['立项前','施工中','验收','维护'])
assert(defaults.defaultMonitorNodes('LAND_RECLAMATION_SUPERVISE').every(node=>node.time===''))
// 供后与复垦共用节点结构与间隔规则，只有节点名称按各自监管对象命名。
assert.deepEqual(defaults.defaultMonitorNodes('LAND_SUPPLY_POST_SUPERVISE').map(node=>node.name),['供地前','开工阶段','竣工验收','达产履约'])
assert.equal(defaults.nextMonitorNodeName('LAND_SUPPLY_POST_SUPERVISE',0),'供地前')
assert.equal(defaults.nextMonitorNodeName('LAND_SUPPLY_POST_SUPERVISE',9),'监测节点 10')
assert.equal(defaults.nextMonitorNodeName('LAND_RECLAMATION_SUPERVISE',0),'立项前')
let serverNodes=[],saved,rangeId
const deps={vue:Vue,'vue-router':{useRoute:()=>({query:{}}),useRouter:()=>({push:async()=>{}})},'@/stores/user':{useUserStore:()=>({currentUser:{id:'1'},hasPermission:()=>true})},'@/api/governance-task':{getGovernanceTaskGeometry:async()=>({type:'FeatureCollection',features:[]})},'@/api/monitor':{monitorDetail:async()=>({monitorNodes:serverNodes,topicObjectId:rangeId}),monitorRange:async id=>({geometry:{type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Polygon',coordinates:[[[1,1],[2,1],[2,2],[1,1]]]},properties:{id}}]}}),updateMonitorNodes:async(_id,nodes)=>{saved=nodes}},'@/utils/monitor-node-defaults':defaults,'@/utils/monitor-time':monitorTime,'@/utils/monitor-scene':load(readFileSync('src/utils/monitor-scene.ts','utf8')),'@/utils/geometry-location':{geometryLocation:()=>undefined},'@/utils/workspace-navigation':{},'@/utils/access-control':{}}
for(const key of ['@/components/TaskRangeMap.vue','@/workspace-components/shared/WorkbenchHeader.vue','@/workspace-components/spot-identification/SpotLocationPanel.vue','@/workspace-components/spot-identification/SpotDateTimePicker.vue','./MonitorPhotos.vue'])deps[key]={default:{}}
const source=readFileSync('src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue','utf8').replace('</script>','defineExpose({nodes,original,geometry,load,save,error});\n</script>')
const component=load(compileScript(parse(source).descriptor,{id:'reclamation-defaults'}).content,deps).default;component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
let vm;const app=renderer.createApp({render:()=>Vue.h(component,{taskId:'1',sceneCode:'LAND_RECLAMATION_SUPERVISE',ref:value=>vm=value})});app.mount({})
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
await flush();assert.equal(vm.original.length,0,'默认草稿不能冒充后端已保存节点');assert.deepEqual(vm.nodes.map(n=>n.name),['立项前','施工中','验收','维护'])
for(const [i,node] of vm.nodes.entries())node.time=`2026-0${i+1}-01T10:00${i%2?':00':''}`
await vm.save();assert.deepEqual(saved.map(n=>n.name),['立项前','施工中','验收','维护'])
assert.deepEqual(saved.map(n=>n.nodeTime),['2026-01-01T10:00:00','2026-02-01T10:00:00','2026-03-01T10:00:00','2026-04-01T10:00:00'])
assert.equal(monitorTime.monitorErrorMessage({response:{data:{msg:'时间格式错误'}}},'失败'),'时间格式错误')
serverNodes=[{id:'9',nodeName:'已有节点',nodeTime:'2026-01-01T10:00:00',fetchStatus:'FETCHED'}]
await vm.load();assert.deepEqual(vm.nodes.map(n=>n.name),['已有节点'],'已有节点不能被默认节点覆盖')
globalThis.window={confirm:()=>{throw new Error('相同时间不应提示照片重拉')}}
vm.nodes[0].time='2026-01-01T10:00';await vm.save();assert.equal(saved[0].nodeTime,'2026-01-01T10:00:00')
rangeId='monitor-range';await vm.load();assert.equal(vm.geometry.features[0].properties.id,'monitor-range','复垦工作台从关联监测范围获取边界')
app.unmount();console.log('PASS: reclamation defaults, editable dates, server persistence and existing-node preservation')
