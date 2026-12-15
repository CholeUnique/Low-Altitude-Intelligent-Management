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
const deps = {
  vue: Vue,
  '@element-plus/icons-vue': { Refresh: {}, Upload: {} },
  'vue-router': { useRouter: () => ({ push: route => routes.push(route), currentRoute: { value: { fullPath: origin } } }) },
  '@/stores/user': { useUserStore: () => user },
  '@/api/governance-task': { getTaskAbnormalPage: async ({ bizTaskId }) => ({ records: [spot(`task-${bizTaskId}`, 'FOREST_LAW_ENFORCE')], total: 1 }), createTasksFromAbnormals:async input=>{createdCalls.push(input);return [{id:'new-task',deptId:'2',name:'森林核查',sourceAbnormalId:'forest'}]},updateGovernanceTask:async input=>createdCalls.push(input) },
  '@/api/recognition-spot': { getRecognitionSpotPage: async query => { requests.push(query); return { records: [spot('forest', 'FOREST_LAW_ENFORCE'), spot('other', 'LAND_SUPPLY_POST_SUPERVISE'), spot('reclamation', 'LAND_RECLAMATION_SUPERVISE')], total: 3, pageSize: 200 } }, getRecognitionSpotDetail: async ({ id }) => ({...spot(id, id === 'reclamation' ? 'LAND_RECLAMATION_SUPERVISE' : 'FOREST_LAW_ENFORCE'),taskId:latestTaskId,handleStatus:latestStatus}), updateRecognitionSpotGeometry:async()=>{boundaryWrites++;throw new Error('unexpected write')} },
  '@/api/monitor': { monitorDetail: async () => ({taskStatus:1,monitorNodes:[{fetchStatus:'FETCHED'}]}) },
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
  './SpotDistributionMap.vue': {}, './ManualSpotCreatePanel.vue': {}, './SpotUploadDialog.vue': {}, '@/components/TaskLocationPreview.vue': {}, '@/components/NewTaskDialog.vue': {}, '@/styles/land-supervision.scss': {}, '@/styles/land-recognition.scss': {}, '@/workspace-components/shared/WorkbenchRequiredMark.vue': {}, '@/workspace-components/land-supply/MonitorPhotos.vue': {}, '@element-plus/icons-vue': {},
}
const source = readFileSync('src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'utf8').replace('</script>', 'defineExpose({ records, filtered, active, creatingSpot, creationMapServiceIds, startSpotDrawing, spotDrawing, scopedBeforeId, scopedAfterId, scopedSelectSpot, openForestTaskDialog, createForestTask, forestTaskDialog, forestTaskName, forestTaskError, scopedSpotLabel, selectScopedMonitorImage, openScopedTaskDetail, canEditBoundary, boundaryDraft, boundarySpotId, boundaryDeptId, boundaryError, saveBoundary, synchronizeMapServiceSelection, cancelSpotCreation, addSpotDrawingPoint, draftCoordinates, drawingPeriod, finishSpotDrawing })\n</script>')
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
vm.scopedSelectSpot(vm.active.id === 'forest' ? 'task-1' : 'forest');await Vue.nextTick();assert.equal(vm.scopedBeforeId,'','切换图斑时仍按新图斑重新选择影像')
vm.scopedSelectSpot('task-1');await Vue.nextTick();vm.openScopedTaskDetail();assert.deepEqual(routes.pop(),{name:'task-detail',params:{taskId:'1'},query:{returnTo:origin}},'任务详情入口保留专题来源')
vm.scopedSelectSpot('forest');await Vue.nextTick();await Promise.resolve();await Vue.nextTick();vm.records.find(item=>item.id==='forest').handleStatus=0;vm.records.find(item=>item.id==='forest').taskId='existing';vm.openForestTaskDialog();assert.equal(vm.forestTaskDialog,false,'已关联任务的图斑不能再次创建');vm.records.find(item=>item.id==='forest').taskId=undefined;latestStatus=0;vm.openForestTaskDialog();assert.equal(vm.forestTaskDialog,true);vm.forestTaskName='森林核查';await vm.createForestTask();assert.deepEqual(createdCalls[0],{deptId:'2',abnormalIds:['forest'],merge:false,priority:1,startFlow:false});assert.deepEqual(createdCalls[1],{started:'new-task'});assert.equal(vm.forestTaskDialog,false);latestStatus=-1
vm.scopedBeforeId='old';vm.scopedAfterId='new';const previous=JSON.stringify(vm.active);vm.startSpotDrawing();assert.equal(vm.creatingSpot,true);assert.equal(vm.spotDrawing,false,'Open the form before drawing');vm.synchronizeMapServiceSelection(['before','after']);assert.equal(vm.scopedBeforeId,'before');assert.equal(vm.scopedAfterId,'after');assert.equal(JSON.stringify(vm.active),previous,'New imagery selection must not change the existing patch');vm.startSpotDrawing();vm.addSpotDrawingPoint(2,[120,32]);vm.addSpotDrawingPoint(1,[121,33]);assert.equal(vm.draftCoordinates.length,1);vm.addSpotDrawingPoint(2,[120.1,32]);vm.addSpotDrawingPoint(2,[120.1,32.1]);vm.finishSpotDrawing();assert.equal(vm.spotDrawing,false);vm.cancelSpotCreation();assert.equal(vm.creatingSpot,false)
app.unmount()
requests.length = 0
let supplyVm
const supplyApp = renderer.createApp({ render: () => Vue.h(component, { scopedSceneCode: 'LAND_SUPPLY_POST_SUPERVISE', tasks: [], ref: value => { supplyVm = value } }) })
supplyApp.mount({})
for (let i = 0; i < 15; i++) { await Promise.resolve(); await Vue.nextTick() }
assert.equal(requests[0].sceneCode, 'LAND_SUPPLY_POST_SUPERVISE')
assert.deepEqual(supplyVm.records.map(item => item.id), ['other'], '供后专题不显示林业图斑')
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
reclamationApp.unmount()
console.log('PASS: scoped topic recognition request and merged scene isolation')
