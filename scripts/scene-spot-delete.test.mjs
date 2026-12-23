import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'

/** 场景异常识别的“忽略”已改为“删除”：调用管理后台图斑删除接口，图斑进入回收站。 */
let spotPageRecords = []
const deleteCalls = []
let deleteFailure
class ApiBusinessError extends Error {
  code
  constructor(code, message) { super(message); this.code = code }
}
const user = Vue.reactive({
  activeDeptId: '2',
  organization: { scenes: [] },
  currentUser: { id: 'u1', role: 'USER' },
  isActiveDepartmentAdmin: false,
  hasPermission: () => true,
})
const spot = (id, deptId) => ({
  id, spotNo: `NO-${id}`, title: `测试图斑-${id}`, sceneCode: 'ILLEGAL_LAND_EARLY_WARN',
  deptId, mapServices: [], handleStatus: -1, abnormalTypeDesc: '违法占用',
})
const deleteAdminResource = async (kind, id, deptId) => {
  deleteCalls.push({ kind, id, deptId })
  if (deleteFailure) throw deleteFailure
  spotPageRecords = spotPageRecords.filter(item => item.id !== String(id))
}

globalThis.window = {
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, setTimeout, clearTimeout,
  localStorage: { getItem: () => null, setItem() {} },
}
const imageModule = { exports: {} }
new Function('exports', ts.transpileModule(readFileSync('src/utils/topic-imagery.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(imageModule.exports)
const monitorScene = (() => {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/monitor-scene.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(() => {}, module, module.exports)
  return module.exports
})()
const deps = {
  './SpotDateTimePicker.vue': {},
  '@/utils/topic-imagery': imageModule.exports,
  '@/utils/map-service-periods': { applyMapPeriodNames: items => items, loadMapPeriodNames: async () => new Map() },
  '@/components/PanelListPager.vue': {},
  '@/composables/usePanelList': { usePanelList: () => ({ reset() {}, reveal() {} }) },
  vue: Vue,
  '@/composables/useFillPage': { useFillPage() {} },
  '@element-plus/icons-vue': { Refresh: {}, Upload: {} },
  'vue-router': { useRouter: () => ({ push() {}, currentRoute: { value: { fullPath: '/' } } }) },
  '@/stores/user': { useUserStore: () => user },
  '@/api/governance-task': { getTaskAbnormalPage: async () => ({ records: [], total: 0 }), createTasksFromAbnormals: async () => [], updateGovernanceTask: async () => undefined },
  '@/api/recognition-spot': {
    getRecognitionSpotPage: async query => ({ records: [...spotPageRecords], total: spotPageRecords.length, pageSize: 200, pageNum: query.pageNum }),
    getRecognitionSpotDetail: async ({ id }) => ({ ...(spotPageRecords.find(item => item.id === id) || spot(id, '2')) }),
    updateRecognitionSpotGeometry: async () => undefined,
  },
  '@/api/admin-resources': { deleteAdminResource, updateAdminAbnormal: async () => ({}) },
  '@/api/monitor': { monitorDetail: async () => ({ taskStatus: 1, monitorNodes: [] }) },
  '@/utils/reclamation-monitor-status': { reclamationMonitorState: () => 'unavailable' },
  '@/api/client': { ApiBusinessError },
  '@/api/map-service': { listAnalysisMapServices: async () => [] },
  '@/api/scene': { getSceneDictionary: async () => [] },
  '@/utils/map-service-layer': {},
  '@/utils/start-created-spot-task': { startCreatedSpotTask: async () => undefined },
  '@/utils/land-supervision-adapter': { landPolygons: value => value?.geometry || value },
  '@/composables/useSpotAddress': { useSpotAddress: () => ({ spotAddress: Vue.ref(''), spotAddressLoading: Vue.ref(false), spotAddressError: Vue.ref('') }) },
  '@/composables/useTaskWorkbenchAccess': { useTaskWorkbenchAccess: () => Vue.computed(() => false) },
  '@/utils/monitor-scene': monitorScene,
  '@/composables/useMapFullscreen': { useMapFullscreen: () => ({ fullscreen: Vue.ref(false) }) },
  '@/components/land-supervision/RecognitionMapWindow.vue': {},
  './SpotDistributionMap.vue': {},
  './TopicImageryDialog.vue': {},
  './ManualSpotCreatePanel.vue': {},
  './SpotUploadDialog.vue': {},
  '@/components/StatusConfirmDialog.vue': {},
  '@/components/SpotInfoEditDialog.vue': {},
  '@/components/PanelCollapseToggle.vue': {},
  '@/components/TaskLocationPreview.vue': {},
  '@/components/NewTaskDialog.vue': {},
  '@/styles/land-supervision.scss': {},
  '@/styles/land-recognition.scss': {},
  '@/workspace-components/shared/WorkbenchRequiredMark.vue': {},
  '@/workspace-components/land-supply/MonitorPhotos.vue': {},
}
for (const name of ['monitor-node-defaults', 'monitor-time', 'api-error-message']) {
  const module = { exports: {} }
  const code = ts.transpileModule(readFileSync('src/utils/' + name + '.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  new Function('exports', code)(module.exports)
  deps['@/utils/' + name] = module.exports
}

const source = readFileSync('src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'utf8')
assert.doesNotMatch(source, /title="忽略当前异常图斑"/, '场景异常识别的忽略按钮应移除')
assert.match(source, /<button v-if="canDeleteSpot" class="detail-action detail-action--delete"[^>]*@click="openSpotDeletion">删除<\/button>/, '管理员应看到删除按钮')
assert.match(source, /deleteAdminResource\('abnormal'/, '删除应调用管理后台图斑删除接口')
assert.match(source, /<StatusConfirmDialog :open="!!pendingSpotDeletion" action="delete" subject="图斑"[\s\S]*?@cancel="closeSpotDeletion" @confirm="confirmSpotDeletion" \/>/, '删除确认需复用统一的 StatusConfirmDialog')
assert.match(source, /移入回收站[^<]*图斑管理[^<]*恢复/, '删除弹窗需说明进入回收站并可恢复')
assert.match(source, /忽略图斑<\/button>/, '专题分析中的原忽略图斑按钮不受此次场景异常识别改动影响')

const exposed = 'canDeleteSpot,records,active,activeId,pendingSpotDeletion,spotDeletionBusy,openSpotDeletion,closeSpotDeletion,confirmSpotDeletion,reviewError,reviewMessage,loadSpots'
const compiled = compileScript(parse(source.replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor, { id: 'scene-spot-delete-test' }).content
const code = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const module = { exports: {} }
new Function('require', 'module', 'exports', code)(id => {
  assert(id in deps, `Unexpected dependency: ${id}`)
  return deps[id]
}, module, module.exports)
const component = module.exports.default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
let vm
const app = renderer.createApp({ render: () => Vue.h(component, { ref: value => { vm = value } }) })
app.mount({})
const settle = async (times = 20) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }

// 初始数据：一条待人工审核、无关联任务的场景异常图斑。
spotPageRecords = [spot('spot-1', '2')]
await vm.loadSpots()
await settle()
assert.equal(vm.records.length, 1)
assert.equal(vm.active?.fromRecognitionApi, true)
assert.equal(vm.active?.handleStatus, -1)

// 普通用户看不到删除入口；即使绕过按钮直接调用也不会调用后端。
assert.equal(vm.canDeleteSpot, false)
vm.openSpotDeletion()
await Vue.nextTick()
assert.equal(vm.pendingSpotDeletion, undefined)
vm.pendingSpotDeletion = { id: 'spot-1', spotNo: 'NO-spot-1', title: '测试图斑-spot-1', deptId: '2', handleStatus: -1 }
await vm.confirmSpotDeletion()
assert.equal(deleteCalls.length, 0, '普通用户不能删除图斑')
vm.closeSpotDeletion()
assert.equal(vm.pendingSpotDeletion, undefined)

// 当前部门管理员：确认弹窗、调用管理后台删除接口、刷新列表、提示已移入回收站。
user.isActiveDepartmentAdmin = true
await Vue.nextTick()
assert.equal(vm.canDeleteSpot, true)
vm.openSpotDeletion()
await Vue.nextTick()
assert.equal(vm.pendingSpotDeletion?.id, 'spot-1')
vm.closeSpotDeletion()
assert.equal(vm.pendingSpotDeletion, undefined, '取消后不删除')
vm.openSpotDeletion()
await Vue.nextTick()
await vm.confirmSpotDeletion()
await settle()
assert.deepEqual(deleteCalls, [{ kind: 'abnormal', id: 'spot-1', deptId: '2' }], '按图斑所属部门调用管理后台删除接口')
assert.equal(vm.records.length, 0, '删除成功后列表刷新')
assert.equal(vm.pendingSpotDeletion, undefined)
assert.equal(vm.spotDeletionBusy, false)
assert.match(vm.reviewMessage, /已移入回收站/, '成功后提示已移入回收站')

// 系统管理员也可以删除其他部门图斑。
user.isActiveDepartmentAdmin = false
user.currentUser.role = 'ADMIN'
await Vue.nextTick()
assert.equal(vm.canDeleteSpot, true)
spotPageRecords = [spot('spot-2', '7')]
deleteCalls.length = 0
await vm.loadSpots()
await settle()
vm.openSpotDeletion()
await Vue.nextTick()
await vm.confirmSpotDeletion()
await settle()
assert.deepEqual(deleteCalls, [{ kind: 'abnormal', id: 'spot-2', deptId: '7' }])

// 后端拒绝（存在未删除的派生任务）时关闭确认框并展示原因。
spotPageRecords = [spot('spot-3', '7')]
deleteCalls.length = 0
deleteFailure = new ApiBusinessError('10220', '图斑已派生未删除的核查任务，请先删除任务')
await vm.loadSpots()
await settle()
vm.openSpotDeletion()
await Vue.nextTick()
await vm.confirmSpotDeletion()
await settle()
assert.equal(deleteCalls.length, 1)
assert.match(vm.reviewError, /已派生未删除的核查任务/)
assert.equal(vm.pendingSpotDeletion, undefined)
assert.equal(vm.spotDeletionBusy, false)

app.unmount()
console.log('PASS: scene anomaly recognition delete is admin-only, confirms, removes to recycle bin and refreshes')
