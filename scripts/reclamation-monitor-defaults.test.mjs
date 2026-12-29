import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript,compileTemplate} from '@vue/compiler-sfc'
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
const deps={vue:Vue,'vue-router':{useRoute:()=>({query:{}}),useRouter:()=>({push:async()=>{}})},'@/stores/user':{useUserStore:()=>({currentUser:{id:'1'},hasPermission:()=>true})},'@/api/governance-task':{getGovernanceTaskGeometry:async()=>({type:'FeatureCollection',features:[]})},'@/api/monitor':{monitorDetail:async()=>({taskNo:"ZRZY-001",name:"项目",monitorNodes:serverNodes,topicObjectId:rangeId}),monitorRange:async id=>({geometry:{type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'Polygon',coordinates:[[[1,1],[2,1],[2,2],[1,1]]]},properties:{id}}]}}),updateMonitorNodes:async(_id,nodes)=>{saved=nodes}},'@/api/map-service':{listEnabledMapServices:async()=>[{id:'imagery-a',name:'监测正射1',dataType:'IMAGERY',regionCode:'320102',mapPeriod:'202611'},{id:'imagery-a2',name:'监测正射2',dataType:'IMAGERY',regionCode:'320102',mapPeriod:'202611'},{id:'imagery-b',name:'监测正射3',dataType:'IMAGERY',regionCode:'320103',mapPeriod:'202611'}]},'@/utils/geographic-topic':{topicRole:service=>service.dataType==='IMAGERY'?'imagery':'unconfigured'},'@/utils/topic-imagery':load(readFileSync('src/utils/topic-imagery.ts','utf8')),'@/utils/map-service-periods':{applyMapPeriodNames:items=>items,loadMapPeriodNames:async()=>new Map()},'@/utils/monitor-node-defaults':defaults,'@/utils/monitor-time':monitorTime,'@/utils/monitor-scene':load(readFileSync('src/utils/monitor-scene.ts','utf8')),'@/utils/geometry-location':{geometryLocation:()=>undefined},'@/utils/workspace-navigation':{},'@/utils/access-control':{}}
deps['@/components/StatusConfirmDialog.vue']={default:{}}
deps['@element-plus/icons-vue']={}
deps['@/workspace-components/shared/WorkbenchRequiredMark.vue']={default:{}}
deps['@/utils/location-coordinate']=load(readFileSync('src/utils/location-coordinate.ts','utf8'),{proj4:{default:(await import('proj4')).default}})
for(const key of ['@/components/TaskRangeMap.vue','@/workspace-components/shared/WorkbenchHeader.vue','@/workspace-components/spot-identification/SpotLocationPanel.vue','@/workspace-components/spot-identification/SpotDateTimePicker.vue','./MonitorPhotos.vue'])deps[key]={default:{}}
const source=readFileSync('src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue','utf8').replace('</script>','defineExpose({taskInfo,photoCount,addNode,nodes,original,geometry,load,save,error,imageryServices,imageryOptions,expandedImageryIds,imageryId,selectedImagery,chooseImagery,loadImagery,toggleImageryGroup,imageryLabel});\n</script>')
assert.match(source, /叠加监管影像/, '监测工作台地图需要提供叠加监管影像入口')
assert.doesNotMatch(source, /地块位置与边界/, '监测范围标题下不再显示辅助小字')
assert.match(source.replace(/\s/g,''), /grid-template-columns:minmax\(480px,1\.6fr\)minmax\(420px,1fr\)/, '监测地图在主布局中占据更宽的空间')
assert.match(source, /items\.filter\(item => topicRole\(item, \[\]\) === 'imagery'\)/, '影像选项只取影像地图服务')
assert.match(source, /:imagery-service="selectedImagery"/, '选中的监管影像传给地图窗口叠加')
assert.doesNotMatch(source, /位置信息|location-button/, '监测地图不再显示单独的位置信息按钮')
assert.match(source, /show-scale :show-zoom-controls="false"/, '监测地图隐藏内部缩放按钮并显示比例尺')
assert.match(source, /class="imagery-group-toggle"/, '分组的监管影像提供展开按钮')
assert.match(source, /class="imagery-members"/, '展开后列出分组内的各幅影像')
assert.match(readFileSync('src/components/TaskRangeMap.vue','utf8'), /createTopicImageLayer\(props\.imageryService\)/, '地图窗口按分组整体叠加监管影像')
const rangeMap=readFileSync('src/components/TaskRangeMap.vue','utf8')
assert.match(rangeMap, /<OverviewMapScale v-if="showScale"/, '比例尺由地图组件的 show-scale 控制')
assert.match(rangeMap, /v-if="editable \|\| showZoomControls"/, '工作台地图可按需隐藏缩放按钮')
assert.match(source, /emit\('location'/, '监测范围同步给公共工具球，避免重复读取')
const template=compileTemplate({source:parse(source).descriptor.template.content,filename:'SupplyMonitoringWorkspace.vue',id:'reclamation-defaults'})
assert.deepEqual(template.errors,[],'监测工作台模板标签必须完整闭合')
const component=load(compileScript(parse(source).descriptor,{id:'reclamation-defaults'}).content,deps).default;component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
let vm;const locations=[];const app=renderer.createApp({render:()=>Vue.h(component,{taskId:'1',sceneCode:'LAND_RECLAMATION_SUPERVISE',onLocation:value=>locations.push(value),ref:value=>vm=value})});app.mount({})
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
await flush();assert.equal(vm.original.length,0,'默认草稿不能冒充后端已保存节点');assert.deepEqual(vm.nodes.map(n=>n.name),['立项前','施工中','验收','维护'])
assert.deepEqual(vm.imageryOptions.map(item=>item.id),['imagery-a','imagery-b'],'同一区划和所属期的监管影像合并成一个选项')
assert.equal(vm.imageryOptions[0].periodServices.length,2,'分组选项包含组内全部影像')
assert.equal(vm.selectedImagery,undefined,'默认不自动叠加监管影像')
vm.chooseImagery('imagery-a');assert.equal(vm.selectedImagery.periodServices.length,2,'选择分组后整组影像传给地图窗口')
assert.deepEqual(vm.imageryOptions.map(item=>vm.imageryLabel(item)),['202611 · 共2幅','监测正射3'],'分组标题显示所属期与幅数，单幅保留服务名')
vm.toggleImageryGroup('imagery-a');assert.deepEqual(vm.expandedImageryIds,['imagery-a'],'展开分组查看成员影像')
vm.toggleImageryGroup('imagery-a');assert.deepEqual(vm.expandedImageryIds,[],'再次点击收起分组')
vm.chooseImagery('');assert.equal(vm.selectedImagery,undefined,'取消叠加后不再向地图窗口传影像')
assert.equal(locations.at(-1).taskId,'1','工作台把真实范围交给公共工具球')
for(const [i,node] of vm.nodes.entries())node.time=`2026-0${i+1}-01T10:00${i%2?':00':''}`
await vm.save();assert.deepEqual(saved.map(n=>n.name),['立项前','施工中','验收','维护'])
assert.deepEqual(saved.map(n=>n.nodeTime),['2026-01-01T10:00:00','2026-02-01T10:00:00','2026-03-01T10:00:00','2026-04-01T10:00:00'])
assert.equal(monitorTime.monitorErrorMessage({response:{data:{msg:'时间格式错误'}}},'失败'),'时间格式错误')
serverNodes=[{id:'9',nodeName:'已有节点',nodeTime:'2026-01-01T10:00:00',fetchStatus:'FETCHED',fetchCount:3}]
await vm.load();assert.deepEqual(vm.nodes.map(n=>n.name),['已有节点'],'已有节点不能被默认节点覆盖')
globalThis.window={confirm:()=>{throw new Error('相同时间不应提示照片重拉')}}
vm.nodes[0].time='2026-01-01T10:00';await vm.save();assert.equal(saved[0].nodeTime,'2026-01-01T10:00:00')
rangeId='monitor-range';await vm.load();assert.equal(vm.geometry.features[0].properties.id,'monitor-range','复垦工作台从关联监测范围获取边界')
assert.equal(vm.taskInfo.taskNo,'ZRZY-001','摘要显示任务编号')
assert.equal(vm.photoCount,3,'摘要显示已保存节点关联的照片总数')
await vm.addNode()
assert.equal(vm.nodes.length,2)
assert.equal(vm.original.length,1,'新增草稿不得改变已保存的节点总数')
app.unmount();console.log('PASS: reclamation defaults, editable dates, server persistence and existing-node preservation')
