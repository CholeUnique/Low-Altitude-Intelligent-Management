import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'

const requests = []
const user = Vue.reactive({ activeDeptId: '2', organization: { scenes: [] } })
const spot = (id, sceneCode) => ({ id, spotNo: id, title: id, sceneCode, mapServices: [], handleStatus: -1, abnormalTypeDesc: '测试' })
globalThis.window = { addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {} } }
const deps = {
  vue: Vue,
  '@element-plus/icons-vue': { Refresh: {}, Upload: {} },
  'vue-router': { useRouter: () => ({ push() {} }) },
  '@/stores/user': { useUserStore: () => user },
  '@/api/governance-task': { getTaskAbnormalPage: async ({ bizTaskId }) => ({ records: [spot(`task-${bizTaskId}`, 'FOREST_LAW_ENFORCE')], total: 1 }) },
  '@/api/recognition-spot': { getRecognitionSpotPage: async query => { requests.push(query); return { records: [spot('forest', 'FOREST_LAW_ENFORCE'), spot('other', 'LAND_SUPPLY_POST_SUPERVISE')], total: 2, pageSize: 200 } }, getRecognitionSpotDetail: async ({ id }) => spot(id, 'FOREST_LAW_ENFORCE') },
  '@/api/client': { ApiBusinessError: class extends Error {} },
  '@/api/map-service': { listAnalysisMapServices: async () => [] },
  '@/api/scene': { getSceneDictionary: async () => [] },
  '@/utils/map-service-layer': {},
  '@/utils/start-created-spot-task': {},
  '@/utils/land-supervision-adapter': { landPolygons: () => undefined },
  '@/composables/useSpotAddress': { useSpotAddress: () => ({ spotAddress: Vue.ref(''), spotAddressLoading: Vue.ref(false), spotAddressError: Vue.ref('') }) },
  '@/composables/useTaskWorkbenchAccess': { useTaskWorkbenchAccess: () => Vue.computed(() => false) },
  './SpotDistributionMap.vue': {}, './ManualSpotCreatePanel.vue': {}, './SpotUploadDialog.vue': {}, '@/components/TaskLocationPreview.vue': {}, '@/components/NewTaskDialog.vue': {}, '@/styles/land-supervision.scss': {}, '@/styles/land-recognition.scss': {}, '@/workspace-components/shared/WorkbenchRequiredMark.vue': {},
}
const source = readFileSync('src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'utf8').replace('</script>', 'defineExpose({ records, filtered, active, creatingSpot, creationMapServiceIds, startSpotDrawing, spotDrawing, scopedBeforeId, scopedAfterId, synchronizeMapServiceSelection, cancelSpotCreation, addSpotDrawingPoint, draftCoordinates, drawingPeriod, finishSpotDrawing })\n</script>')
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
console.log('PASS: scoped topic recognition request and merged scene isolation')
