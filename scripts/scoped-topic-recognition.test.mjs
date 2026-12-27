import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'

let latestTaskId
let boundaryWrites=0, latestStatus=-1
const createdCalls=[]
const requests = []
const routes = []
const origin = '/recognition/topics?topic=FOREST_LAW_ENFORCE&view=recognition'
const user = Vue.reactive({ activeDeptId: '2', organization: { scenes: [] }, hasPermission: () => true })
const spot = (id, sceneCode) => ({ id, spotNo: id, title: id, sceneCode, mapServices: [], handleStatus: -1, abnormalTypeDesc: '测试' })
globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {} } }
const imageModule={exports:{}}
new Function('exports',ts.transpileModule(readFileSync('src/utils/topic-imagery.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(imageModule.exports)
const deps = {
  './SpotDateTimePicker.vue': {},
  '@/utils/topic-imagery':imageModule.exports,
  '@/utils/map-service-periods': { applyMapPeriodNames: items => items, loadMapPeriodNames: async () => new Map() },
  '@/components/PanelListPager.vue': {},
  '@/composables/usePanelList': {
    usePanelList: () => ({ reset() {}, reveal() {} }),
  },
  vue: Vue,'@/composables/useFillPage':{useFillPage(){}},
  '@element-plus/icons-vue': { Refresh: {}, Upload: {} },
  'vue-router': { useRouter: () => ({ push: route => routes.push(route), currentRoute: { value: { fullPath: origin } } }) },
  '@/stores/user': { useUserStore: () => user },
  '@/api/governance-task': { getTaskAbnormalPage: async ({ bizTaskId }) => ({ records: [spot(`task-${bizTaskId}`, 'FOREST_LAW_ENFORCE')], total: 1 }), createTasksFromAbnormals:async input=>{createdCalls.push(input);return [{id:'new-task',deptId:'2',name:'森林核查',sourceAbnormalId:'forest'}]},updateGovernanceTask:async input=>createdCalls.push(input) },
  '@/api/recognition-spot': { getRecognitionSpotPage: async query => { requests.push(query); return { records: [spot('forest', 'FOREST_LAW_ENFORCE'), spot('other', 'LAND_SUPPLY_POST_SUPERVISE'), spot('reclamation', 'LAND_RECLAMATION_SUPERVISE')], total: 3, pageSize: 200 } }, getRecognitionSpotDetail: async ({ id }) => ({...spot(id, id === 'reclamation' ? 'LAND_RECLAMATION_SUPERVISE' : 'FOREST_LAW_ENFORCE'),taskId:latestTaskId,handleStatus:latestStatus}), updateRecognitionSpotGeometry:async()=>{boundaryWrites++;throw new Error('unexpected write')} },
  '@/api/monitor': { monitorDetail: async () => ({taskStatus:1,monitorNodes:[{fetchStatus:'FETCHED'}]}) },
  '@/api/admin-resources': { deleteAdminResource: async () => undefined, updateAdminAbnormal: async () => ({}) },
  '@/utils/reclamation-monitor-status': { reclamationMonitorState: (_task,nodes) => nodes.length ? 'monitoring' : 'unavailable' },
  '@/api/client': { ApiBusinessError: class extends Error {} },
  '@/api/map-service': { listAnalysisMapServices: async () => [] },
  '@/api/scene': { getSceneDictionary: async () => [] },
  '@/utils/map-service-layer': {},
  '@/utils/start-created-spot-task': {startCreatedSpotTask:async task=>createdCalls.push({started:task.id})},
  '@/utils/land-supervision-adapter': { landPolygons: value => value?.geometry || value },
  '@/composables/useSpotAddress': { useSpotAddress: () => ({ spotAddress: Vue.ref(''), spotAddressLoading: Vue.ref(false), spotAddressError: Vue.ref('') }) },
  '@/composables/useTaskWorkbenchAccess': { useTaskWorkbenchAccess: () => Vue.computed(() => false) },
  '@/utils/monitor-scene': (() => { const code = ts.transpileModule(readFileSync('src/utils/monitor-scene.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText; const m = { exports: {} }; new Function('require', 'module', 'exports', code)(() => {}, m, m.exports); return m.exports })(),
  '@/composables/useMapFullscreen': { useMapFullscreen: () => ({ fullscreen: Vue.ref(false) }) },
  '@/components/StatusConfirmDialog.vue': {},
  '@/components/SpotInfoEditDialog.vue': {},
  '@/components/PanelCollapseToggle.vue': {},
  '@/components/land-supervision/RecognitionMapWindow.vue': {}, './SpotDistributionMap.vue': {}, './TopicImageryDialog.vue': {}, './ManualSpotCreatePanel.vue': {}, './SpotUploadDialog.vue': {}, '@/components/TaskLocationPreview.vue': {}, '@/components/NewTaskDialog.vue': {}, '@/styles/land-supervision.scss': {}, '@/styles/land-recognition.scss': {}, '@/workspace-components/shared/WorkbenchRequiredMark.vue': {}, '@/workspace-components/land-supply/MonitorPhotos.vue': {}, '@element-plus/icons-vue': {},
}
for (const name of ['monitor-node-defaults', 'monitor-time', 'api-error-message']) {
  const mod = {exports:{}}
  const code = ts.transpileModule(readFileSync('src/utils/'+name+'.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  new Function('exports',code)(mod.exports)
  deps['@/utils/'+name] = mod.exports
}
const source = readFileSync('src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'utf8').replace('</script>', 'defineExpose({ reviewNodes, openReview, confirmReview, reviewError, reviewMessage, scopedStatusOptions, handleStatus, records, filtered, listCollapsed, detailCollapsed, active, creatingSpot, creationMapServiceIds, startSpotDrawing, spotDrawing, scopedBeforeId, scopedAfterId, scopedSelectSpot, openForestTaskDialog, createForestTask, forestTaskDialog, forestTaskName, forestTaskError, scopedSpotLabel, selectScopedMonitorImage, openScopedTaskDetail, canEditBoundary, boundaryDraft, boundarySpotId, boundaryDeptId, boundaryError, saveBoundary, synchronizeMapServiceSelection, cancelSpotCreation, addSpotDrawingPoint, draftCoordinates, drawingPeriod, finishSpotDrawing })\n</script>')
assert.doesNotMatch(source, /上传图斑 SHP/, '分析管理上传按钮不再显示 SHP 字样')
assert.match(source, /上传图斑<\/button>/, '分析管理上传按钮保留明确的图斑含义')
assert.match(source, /当前后端没有“更新图斑参考影像”的保存接口/, '新增影像会提示仅本页会话生效，避免用户误以为已保存')
assert.match(source, /<button v-if="canEditSpotInfo && !detailLoading"[^>]*@click="openSpotInfoEditor">编辑信息<\/button>/, '专题分析图斑详情为管理员提供编辑信息入口')
assert.match(source, /updateAdminAbnormal\(\{ id: spot\.id, deptId, title: value\.title, description: value\.description \}\)/, '编辑信息调用图斑管理后台修改接口')
assert.match(source, /user\.currentUser\?\.role === 'ADMIN' \|\| user\.isActiveDepartmentAdmin/, '只有系统管理员和当前部门管理员可编辑图斑信息')
assert.match(source, /\.detail-edit-button \{ flex:none; display:inline-flex; align-items:center; justify-content:center; height:36px; padding:0 15px; border:1px solid #b9d2dc; border-radius:6px; background:#fff; color:#3b6779;/, '场景异常识别的编辑信息按钮与核查任务研判保持一致')
assert.match(source, /\.scoped-recognition \.land-recognition-details > header \{ margin-right:-10px; \}/, '编辑信息按钮更贴近详情面板右边界')
assert.match(source, /\.detail-title-actions \{ display: flex; align-items: center; gap: 6px; flex: none; margin-left: auto; \}/, '编辑信息按钮固定在异常图斑详细信息面板右上角')
assert.match(source, /#app \.governance-page \.detail > \.panel-title\.detail-title \{ padding-inline: 14px 4px; \}/, '详情标题右内边距收紧，按钮贴近面板右侧边界')
const darkTheme = readFileSync('src/styles/system/_operations.scss', 'utf8')
assert.match(darkTheme, /\.spot-action-button, \.detail-edit-button, \.detail-action, \.review-button, \.image-card--add \{ color: var\(--ui-link\); background: var\(--ui-input\); border-color: var\(--ui-border\); \}/, '深色页面上编辑信息与核查任务研判共用同一套按钮配色')
assert.match(darkTheme, /\.spot-action-button:hover:not\(:disabled\), \.detail-edit-button:hover:not\(:disabled\)/, '深色页面上编辑信息与核查任务研判悬停态一致')
assert.match(darkTheme, /#app \.recognition-content :is\(\.land-recognition, \.land-topic\) \.detail-edit-button \{\s*color: var\(--ui-link\);\s*background: var\(--ui-input\);\s*border-color: var\(--ui-border\);/, '专题分析分析管理的编辑信息按钮沿用深色按钮配色')
const compiled = compileScript(parse(source).descriptor, { id: 'scoped-spot-test' }).content
const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const mod = { exports: {} }
new Function('require', 'module', 'exports', code)(id => { if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`); return deps[id] }, mod, mod.exports)
const component = mod.exports.default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
let vm
const app = renderer.createApp({ render: () => Vue.h(component, { scopedSceneCode: 'FOREST_LAW_ENFORCE', tasks: [{ id: '1', sceneCode: 'FOREST_LAW_ENFORCE' }, { id: '2', sceneCode: 'LAND_SUPPLY_POST_SUPERVISE' }], ref: value => { vm = value } }) })
app.mount({})
for (let i = 0; i < 15; i++) { await Promise.resolve(); await Vue.nextTick() }
assert.equal(requests[0].sceneCode, 'FOREST_LAW_ENFORCE')
assert.deepEqual(vm.records.map(item => item.id).sort(), ['forest', 'task-1'], '拒绝跨场景图斑且保留本场景任务图斑')
vm.scopedBeforeId='before';vm.scopedAfterId='after';vm.scopedSelectSpot(vm.active.id);await Vue.nextTick();assert.equal(vm.scopedBeforeId,'before','重复选择林业图斑时保留前期影像');assert.equal(vm.scopedAfterId,'after','重复选择林业图斑时保留后期影像')
assert.equal(vm.listCollapsed,false,'识别图斑面板默认展开')
assert.equal(vm.detailCollapsed,false,'图斑详情面板默认展开')
vm.listCollapsed=true;vm.detailCollapsed=true
vm.scopedSelectSpot(vm.active.id === 'forest' ? 'task-1' : 'forest');await Vue.nextTick();assert.equal(vm.scopedBeforeId,'','切换图斑时仍按新图斑重新选择影像');assert.equal(vm.detailCollapsed,false,'选择识别图斑后自动展开图斑详情');assert.equal(vm.listCollapsed,true,'展开详情不改变列表收起状态')
vm.scopedSelectSpot('task-1');await Vue.nextTick();vm.openScopedTaskDetail();assert.deepEqual(routes.pop(),{name:'task-detail',params:{taskId:'1'},query:{returnTo:origin}},'任务详情入口保留专题来源')
vm.scopedSelectSpot('forest');await Vue.nextTick();await Promise.resolve();await Vue.nextTick();vm.records.find(item=>item.id==='forest').handleStatus=0;vm.records.find(item=>item.id==='forest').taskId='existing';vm.openForestTaskDialog();assert.equal(vm.forestTaskDialog,false,'已关联任务的图斑不能再次创建');vm.records.find(item=>item.id==='forest').taskId=undefined;latestStatus=0;vm.openForestTaskDialog();assert.equal(vm.forestTaskDialog,true);vm.forestTaskName='森林核查';await vm.createForestTask();assert.deepEqual(createdCalls[0],{deptId:'2',abnormalIds:['forest'],merge:false,priority:1,startFlow:false});assert.deepEqual(createdCalls[1],{started:'new-task'});assert.equal(vm.forestTaskDialog,false);latestStatus=-1
vm.scopedBeforeId='old';vm.scopedAfterId='new';const previous=JSON.stringify(vm.active);vm.detailCollapsed=true;vm.startSpotDrawing();assert.equal(vm.detailCollapsed,false,'开始新增图斑时自动展开详情表单');assert.equal(vm.creatingSpot,true);assert.equal(vm.spotDrawing,false,'Open the form before drawing');vm.synchronizeMapServiceSelection(['before','after']);assert.equal(vm.scopedBeforeId,'before');assert.equal(vm.scopedAfterId,'after');assert.equal(JSON.stringify(vm.active),previous,'New imagery selection must not change the existing patch');vm.startSpotDrawing();vm.addSpotDrawingPoint(2,[120,32]);vm.addSpotDrawingPoint(1,[121,33]);assert.equal(vm.draftCoordinates.length,1);vm.addSpotDrawingPoint(2,[120.1,32]);vm.addSpotDrawingPoint(2,[120.1,32.1]);vm.finishSpotDrawing();assert.equal(vm.spotDrawing,false);vm.cancelSpotCreation();assert.equal(vm.creatingSpot,false)
for(const item of vm.records)assert(vm.scopedStatusOptions.some(option=>option.value===item.handleStatus&&option.label===vm.scopedSpotLabel(item)))
app.unmount()
requests.length = 0
let supplyVm
const supplyApp = renderer.createApp({ render: () => Vue.h(component, { scopedSceneCode: 'LAND_SUPPLY_POST_SUPERVISE', tasks: [], ref: value => { supplyVm = value } }) })
supplyApp.mount({})
for (let i = 0; i < 15; i++) { await Promise.resolve(); await Vue.nextTick() }
assert.equal(requests[0].sceneCode, 'LAND_SUPPLY_POST_SUPERVISE')
assert.deepEqual(supplyVm.records.map(item => item.id), ['other'], '供后专题不显示林业图斑')
assert.deepEqual(supplyVm.scopedStatusOptions.map(o=>o.label),['未创建监测任务'])
supplyVm.handleStatus='unlinked'
assert.equal(supplyVm.filtered.length,1)
supplyApp.unmount()
let reclamationVm
const reclamationApp = renderer.createApp({ render: () => Vue.h(component, { scopedSceneCode: 'LAND_RECLAMATION_SUPERVISE', tasks: [], ref: value => { reclamationVm = value } }) })
reclamationApp.mount({})
for (let i = 0; i < 15; i++) { await Promise.resolve(); await Vue.nextTick() }
assert.equal(reclamationVm.active.id, 'reclamation')
const geometry={type:'Polygon',coordinates:[[[120,32],[121,32],[121,33],[120,32]]]}
reclamationVm.records[0].boundaryGeoJson={type:'FeatureCollection',features:[{type:'Feature',geometry,properties:{}}]}
assert.equal(reclamationVm.canEditBoundary,true,'未关联任务的图斑可编辑')
reclamationVm.records[0].taskId='associated';assert.notEqual(reclamationVm.scopedSpotLabel(reclamationVm.records[0]),'待核查','复垦任务不显示核查状态');assert.equal(reclamationVm.canEditBoundary,false,'已关联任务的图斑不可编辑')
reclamationVm.records[0].taskId=undefined;reclamationVm.boundaryDraft=geometry;reclamationVm.boundarySpotId='reclamation';reclamationVm.boundaryDeptId='2';latestTaskId='created-elsewhere'
await reclamationVm.saveBoundary();assert.equal(boundaryWrites,0,'提交前发现新建任务时不发送边界修改');assert.match(reclamationVm.boundaryError,/已关联任务/);latestTaskId=undefined
reclamationVm.boundaryDraft=undefined
reclamationVm.startSpotDrawing();reclamationVm.scopedAfterId='image-a';reclamationVm.selectScopedMonitorImage('image-a');assert.deepEqual(reclamationVm.creationMapServiceIds,['image-a'],'地图下拉选择同步表单影像')
reclamationVm.startSpotDrawing();reclamationVm.addSpotDrawingPoint(1,[120,32]);reclamationVm.synchronizeMapServiceSelection(['image-b']);assert.equal(reclamationVm.scopedAfterId,'image-b','右侧选择同步地图影像');assert.equal(reclamationVm.draftCoordinates.length,1,'切换影像保留绘制顶点')
reclamationVm.cancelSpotCreation()

reclamationVm.scopedAfterId='monitor-image';reclamationVm.scopedSelectSpot('reclamation');await Vue.nextTick();assert.equal(reclamationVm.scopedAfterId,'monitor-image','重复选择复垦图斑时保留监管影像')
let linkedTask, reviews=0, creates=0
user.isActiveDepartmentAdmin=true
deps['@/api/recognition-spot'].reviewRecognitionSpots = async input => {
  reviews++
  assert.deepEqual(input, {deptId:'2',ids:['reclamation']})
  return {count:1}
}
deps['@/api/recognition-spot'].getRecognitionSpotPage = async () => ({
  records:[{ ...spot('reclamation','LAND_RECLAMATION_SUPERVISE'), taskId:linkedTask, handleStatus:0 }], total:1, pageSize:200,
})
deps['@/api/recognition-spot'].createMonitorForSpot = async (dept,id,nodes) => {
  assert.equal(dept,'2')
  assert.equal(id,'reclamation')
  assert.deepEqual(nodes.map(n=>n.name),['立项前','施工中','验收','维护'])
  assert.equal(nodes[0].nodeTime,'2026-12-01T08:00:00')
  if (++creates === 1) throw new Error('超时')
  return linkedTask = latestTaskId = 'monitor-1'
}
Object.assign(reclamationVm.records[0], { handleStatus:-1, taskId:undefined, bizTaskId:'' })
reclamationVm.openReview()
await reclamationVm.confirmReview()
assert.equal(reviews,0)
reclamationVm.reviewNodes.forEach((node,i)=>node.time='2026-12-'+['01','08','18','27'][i]+'T08:00')
await reclamationVm.confirmReview()
assert.equal(reviews,0)
reclamationVm.reviewNodes[1].time='2026-12-09T08:00'
await reclamationVm.confirmReview()
assert.match(reclamationVm.reviewError,/超时/)
await reclamationVm.confirmReview()
assert.equal(reviews,1)
assert.equal(creates,2)
assert.match(reclamationVm.reviewMessage,/已关联监测任务/)
assert.equal(reclamationVm.records[0].taskId,'monitor-1')
reclamationApp.unmount()

const supplyScene='LAND_SUPPLY_POST_SUPERVISE'
const supplyCalls=[]
latestTaskId=undefined
deps['@/api/recognition-spot'].getRecognitionSpotPage = async () => ({
  records:[{...spot('post',supplyScene), taskId:latestTaskId}], total:1, pageSize:200,
})
deps['@/api/recognition-spot'].reviewRecognitionSpots = async input => {
  supplyCalls.push(input)
  return {count:1}
}
deps['@/api/recognition-spot'].createMonitorForSpot = async (dept,id,nodes,scene) => {
  supplyCalls.push({dept,id,scene,names:nodes.map(n=>n.name)})
  if (supplyCalls.length===2) throw new Error('供后创建超时')
  return latestTaskId='post-monitor'
}
const postApp=renderer.createApp({render:()=>Vue.h(component,{scopedSceneCode:supplyScene,tasks:[],ref:value=>{supplyVm=value}})})
postApp.mount({})
for(let i=0;i<15;i++) await Vue.nextTick()
supplyVm.openReview()
supplyVm.reviewNodes.forEach((node,i)=>node.time='2026-12-'+['01','09','18','27'][i]+'T08:00')
await supplyVm.confirmReview()
assert.match(supplyVm.reviewError,/供后创建超时/)
await supplyVm.confirmReview()
assert.deepEqual(supplyCalls[0],{deptId:'2',ids:['post']})
assert.deepEqual(supplyCalls[1],{dept:'2',id:'post',scene:supplyScene,names:['供地前','开工阶段','竣工验收','达产履约']})
assert.deepEqual(supplyCalls[2],supplyCalls[1])
assert.equal(supplyVm.records[0].taskId,'post-monitor')
assert.match(supplyVm.reviewMessage,/供后图斑已关联监测任务/)
postApp.unmount()
console.log('PASS: scoped topic recognition request and merged scene isolation')

const services = [
  { id: 1, regionCode: 'A', mapPeriod: '202611' },
  { id: 2, regionCode: 'A', mapPeriod: '202611' },
  { id: 3, regionCode: 'A', mapPeriod: '202612' },
  { id: 4, regionCode: 'B', mapPeriod: '202611' },
  { id: 5 }, { id: 6 },
]
const options = imageModule.exports.topicImages(services)
assert.deepEqual(options.map(item => item.id), [1,3,4,5,6])
assert.deepEqual(imageModule.exports.selectedPeriods(options, [3,2,1]), ['3','1'])
const dialogSource = readFileSync('src/workspace-components/spot-identification/SpotUploadDialog.vue', 'utf8')
  .replace('</script>', 'defineExpose({ form, before, after, referenceIds, files, validatePreview })\n</script>')
const dialogCode = compileScript(parse(dialogSource).descriptor, { id: 'topic-upload' }).content
const dialog = { exports: {} }
const dialogDeps = {
  ...deps,
  '@/api/map-service': { listAnalysisMapServices: async () => services },
  '@/utils/map-service-layer': { inspectMapService: async () => ({ isImagery: true }) },
  '@/api/scene': { getSceneDictionary: async () => ['FOREST_LAW_ENFORCE','LAND_RECLAMATION_SUPERVISE','LAND_SUPPLY_POST_SUPERVISE'].map(code => ({ code, enabled: true })) },
}
new Function('require','exports',ts.transpileModule(dialogCode, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id => dialogDeps[id] || {}, dialog.exports)
for (const fixedSceneCode of ['FOREST_LAW_ENFORCE','LAND_RECLAMATION_SUPERVISE','LAND_SUPPLY_POST_SUPERVISE',undefined]) {
  const scope = Vue.effectScope()
  let fields
  scope.run(() => dialog.exports.default.setup({ fixedSceneCode }, { expose: value => { fields = Vue.proxyRefs(value) }, emit() {} }))
  await new Promise(resolve => setImmediate(resolve))
  fields.files = ['a.shp','a.dbf','a.prj'].map(name => ({name}))
  if (fixedSceneCode) assert.match(fields.validatePreview(), /影像/)
  fields.form.mapServiceIds = [5,6]
  fields.before = fields.after = '1'
  if (fixedSceneCode === 'FOREST_LAW_ENFORCE') {
    assert.match(fields.validatePreview(), /不同/)
    fields.before = '3'
    assert.deepEqual(fields.referenceIds, ['3','1','2'])
    fields.before = '1'
    fields.after = '3'
    assert.deepEqual(fields.referenceIds, ['1','3','2'])
  } else {
    assert.deepEqual(fields.referenceIds, fixedSceneCode ? ['1','2'] : [5,6])
  }
  assert.equal(fields.validatePreview(), '')
  scope.stop()
}
