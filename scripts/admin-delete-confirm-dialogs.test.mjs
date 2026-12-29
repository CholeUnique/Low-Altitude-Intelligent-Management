import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

/** 后台各删除入口统一复用 StatusConfirmDialog，且先确认后请求、错误有反馈。 */
const read = path => readFileSync(`src/${path}`, 'utf8').replace(/\r\n/g, '\n')
const files = {
  mapService: read('components/MapServiceManagementPanel.vue'),
  metadata: read('components/MetadataManagementPanel.vue'),
  scene: read('components/SceneManagementPanel.vue'),
  ledger: read('views/EngineeringFacilityLedger.vue'),
  requestTicket: read('workspace-components/request-ticket/RequestTicketPanel.vue'),
  forestry: read('views/ForestryScopeView.vue'),
  landShp: read('components/land-supervision/LandShpUploadDialog.vue'),
  account: read('views/AccountManagementView.vue'),
  taskList: read('views/TaskListsView.vue'),
  shared: read('components/StatusConfirmDialog.vue'),
}

for (const [name, source] of Object.entries(files)) {
  if (name === 'shared') continue
  assert.match(source, /import StatusConfirmDialog from '@\/components\/StatusConfirmDialog\.vue'/, `${name} 应复用任务列表的 StatusConfirmDialog`)
  assert.match(source, /<StatusConfirmDialog[^>]*\baction="delete"/, `${name} 的删除确认应使用 delete 动作`)
}
assert.match(files.taskList, /<StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="任务"/, '任务列表是确认样式基准')
assert.match(files.account, /<StatusConfirmDialog :open="!!deleteDepartmentTarget" action="delete" subject="部门"/, '部门删除已复用统一确认面板')
assert.match(files.account, /<StatusConfirmDialog :open="!!deleteUserTarget" action="delete" subject="用户"/, '用户删除已复用统一确认面板')

assert.match(files.mapService, /<StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="地图服务"[^>]*:target="deleteTarget\?\.name \|\| ''"/, '地图服务确认展示服务名')
assert.match(files.mapService, /function removeService\(row: MapServiceItem\) \{[\s\S]*?deleteTarget\.value = row[\s\S]*?\}\n(?:async function confirmDeleteService\(\))/, '地图服务删除入口只打开确认框')
assert.doesNotMatch(files.mapService, /window\.confirm/, '地图服务删除不再使用浏览器 confirm')
assert.match(files.metadata, /<StatusConfirmDialog :open="!!deleteTarget" action="delete"/, '元数据类型与条目共用删除确认组件')
assert.doesNotMatch(files.metadata, /window\.confirm/, '元数据删除不再使用浏览器 confirm')
assert.match(files.scene, /<StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="场景"/, '场景删除复用统一确认组件')
assert.doesNotMatch(files.scene, /window\.confirm/, '场景删除不再使用浏览器 confirm')
assert.match(files.requestTicket, /<StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="需求工单"/, '需求工单删除复用统一确认组件')
assert.doesNotMatch(files.requestTicket, /window\.confirm/, '需求工单删除不再使用浏览器 confirm')
assert.match(files.ledger, /<StatusConfirmDialog :open="!!pendingDelete" action="delete" subject="设施"/, '设施台账删除复用统一确认组件')
assert.doesNotMatch(files.ledger, /class="delete-backdrop"|class="delete-dialog"/, '设施台账旧自定义删除弹窗需移除')
assert.match(files.forestry, /<StatusConfirmDialog :open="!!deleteCandidate" action="delete" subject="监管对象"/, '林业监管对象删除复用统一确认组件')
assert.doesNotMatch(files.forestry, /aria-label="删除林业监管对象"|<h2>删除监管对象<\/h2>/, '林业监管对象旧自定义删除弹窗需移除')
assert.match(files.landShp, /<StatusConfirmDialog :open="!!deleteCandidate" action="delete" subject="上传数据集"/, '上传数据集删除复用统一确认组件')
assert.doesNotMatch(files.landShp, /<section v-if="deleteCandidate" class="land-error"/, '上传数据集旧内嵌删除确认需移除')

const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.MutationObserver = class { observe() {} disconnect() {} }
globalThis.requestAnimationFrame = () => 0
globalThis.cancelAnimationFrame = () => {}
globalThis.window = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) }
globalThis.document = { addEventListener() {}, removeEventListener() {}, body: { clientWidth: 0, clientHeight: 0 }, fonts: { ready: Promise.resolve() } }
function compile(name, source, deps, exposed, props = {}) {
  const code = compileScript(parse(source.replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor, { id: name }).content
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, esModuleInterop: true }).outputText)(id => {
    assert(id in deps, `Unexpected dependency for ${name}: ${id}`)
    return deps[id]
  }, module, module.exports)
  const component = module.exports.default
  component.render = () => null
  let vm
  const app = renderer.createApp({ render: () => Vue.h(component, { ...props, ref: value => { vm = value } }) })
  app.mount({})
  return { app, get vm() { return vm } }
}
const flush = async (times = 14) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }

// ---- 地图服务 ----
{
  const calls = []
  let fail = false
  const deps = {
    vue: Vue,
    '@/api/auth': { getMyDepartments: async () => [] },
    '@/api/account-management': { getDepartmentList: async () => [] },
    '@/stores/user': { useUserStore: () => Vue.reactive({ activeDeptId: '2', currentUser: { role: 'USER' } }) },
    '@/utils/date-time': { formatBeijingDateTime: value => value || '' },
    '@/api/metadata': { getMetadataOptions: async () => [] },
    '@/components/StatusConfirmDialog.vue': {},
    './imagery/BoundaryBackfillDialog.vue': {},
    '@/utils/service-boundary': {},
    '@/api/map-service': {
      addMapService: async () => undefined, getMapServiceDetail: async () => ({}),
      getMapServiceTypeOptions: async () => ({ serviceTypes: [], dataTypes: [] }),
      listMapServices: async () => [], listMapServicesForDepartments: async () => [],
      updateMapService: async () => undefined, updateMapServiceMasterStatus: async () => undefined,
      updateMapServiceStatus: async () => undefined,
      deleteMapService: async id => { calls.push(id); if (fail) throw new Error('该地图服务已被业务关联') },
    },
  }
  const mounted = compile('map-service-delete', files.mapService, deps, 'busy,deleteTarget,deleteBusy,removeService,confirmDeleteService,errorMessage,notice')
  const vm = mounted.vm
  await flush()
  const row = { id: 7, name: '示范地图服务' }
  vm.removeService(row)
  await Vue.nextTick()
  assert.deepEqual(vm.deleteTarget, row, '点击删除只打开确认框并展示地图服务名称')
  assert.equal(calls.length, 0, '未确认前不发删除请求')
  await vm.confirmDeleteService()
  await flush()
  assert.deepEqual(calls, [7], '确认后按 ID 删除地图服务')
  assert.equal(vm.deleteTarget, undefined)
  assert.equal(vm.deleteBusy, false)
  assert.match(vm.notice, /地图服务已删除/)

  fail = true
  vm.removeService(row)
  await Vue.nextTick()
  await vm.confirmDeleteService()
  await flush()
  assert.equal(vm.deleteTarget, undefined, '删除失败后关闭确认框')
  assert.equal(vm.deleteBusy, false)
  assert.match(vm.errorMessage, /已被业务关联/, '失败原因继续使用页面提示')
  mounted.app.unmount()
}

// ---- 元数据：类型 / 条目 / 场景异常类型 ----
{
  const calls = []
  let fail = false
  const empty = async () => []
  const deps = {
    vue: Vue,
    '@/components/PanelListPager.vue': {},
    '@/composables/usePanelList': { usePanelList: () => ({ page: Vue.ref(1), size: Vue.ref(10), rows: Vue.computed(() => []), offset: Vue.computed(() => 0), reset() {}, reveal() {} }) },
    '@/components/StatusConfirmDialog.vue': {},
    '@/api/metadata': {
      getMetadataTypes: empty, getMetadataItems: empty, getMetadataTree: empty, getMetadataOptions: empty,
      getMetadataTypeDetail: async id => ({ id, code: 'ABNORMAL_TYPE_ALPHA' }),
      deleteMetadataType: async id => { calls.push(['type', id]); if (fail) throw new Error('该类型下存在条目') },
      deleteMetadataItem: async id => { calls.push(['item', id]); if (fail) throw new Error('该条目下存在子项') },
      deleteSceneAbnormalType: async id => { calls.push(['scene-item', id]); if (fail) throw new Error('异常类型删除失败') },
      getSceneAbnormalTypes: async () => ({ typeExists: true, typeCode: 'ABNORMAL_TYPE_ALPHA', items: [], effectiveOptions: [] }),
      addMetadataItem: async () => undefined, addMetadataType: async () => undefined, addSceneAbnormalType: async () => undefined,
      getMetadataItemDetail: async () => ({}), updateMetadataItem: async () => undefined, updateMetadataItemStatus: async () => undefined,
      updateMetadataType: async () => undefined, updateMetadataTypeStatus: async () => undefined,
      updateSceneAbnormalType: async () => undefined, updateSceneAbnormalTypeStatus: async () => undefined,
    },
  }
  const exposed = 'removeType,removeItem,confirmDelete,deleteTarget,deleteBusy,deleteSubject,deleteDescription,errorMessage,notice'
  const mounted = compile('metadata-delete', files.metadata, deps, exposed)
  const vm = mounted.vm
  await flush()
  const type = { id: '10', name: '用地类型', code: 'LAND_USE' }
  vm.removeType(type)
  await Vue.nextTick()
  assert.equal(vm.deleteTarget.kind, 'type')
  assert.equal(vm.deleteSubject, '元数据类型', '元数据类型确认标题使用元数据类型')
  assert.match(vm.deleteDescription, /存在条目/)
  assert.equal(calls.length, 0, '打开元数据类型确认框时不删除')
  await vm.confirmDelete()
  await flush()
  assert.deepEqual(calls, [['type', '10']], '确认后调用元数据类型删除接口')
  assert.equal(vm.deleteTarget, null)
  assert.match(vm.notice, /元数据类型已删除/)

  fail = true
  vm.removeType(type)
  await Vue.nextTick()
  await vm.confirmDelete()
  await flush()
  assert.equal(vm.deleteTarget, null, '删除失败关闭确认框')
  assert.match(vm.errorMessage, /存在条目/)
  fail = false
  calls.length = 0
  const item = { id: '100', name: '耕地', typeId: '10' }
  vm.removeItem(item)
  await Vue.nextTick()
  assert.equal(vm.deleteSubject, '元数据条目')
  assert.match(vm.deleteDescription, /存在子项/)
  assert.equal(calls.length, 0, '打开元数据条目确认框时不删除')
  await vm.confirmDelete()
  await flush()
  assert.deepEqual(calls, [['item', '100']])
  assert.match(vm.notice, /元数据条目已删除/)
  mounted.app.unmount()

  const scoped = compile('metadata-delete-scene', files.metadata, deps, exposed, { sceneCode: 'ALPHA', sceneName: '场景甲' })
  const svm = scoped.vm
  await flush()
  calls.length = 0
  svm.removeItem(item)
  await Vue.nextTick()
  assert.equal(svm.deleteSubject, '异常类型', '场景内条目使用异常类型标题')
  assert.match(svm.deleteDescription, /历史数据/)
  await svm.confirmDelete()
  await flush()
  assert.deepEqual(calls, [['scene-item', '100']], '场景异常类型删除走专属接口')
  assert.match(svm.notice, /异常类型已删除/)
  scoped.app.unmount()
}

// ---- 场景 ----
{
  const calls = []
  let fail = false
  const empty = async () => []
  const deps = {
    vue: Vue,
    '@/components/StatusConfirmDialog.vue': {},
    '@/components/MetadataManagementPanel.vue': {},
    '@/api/account-management': { getDepartmentList: async () => [{ id: '2', name: '本部门', status: 1 }], getUserPage: async () => ({ records: [], total: 0 }) },
    '@/api/scene': {
      getBizSceneList: empty, getBizSceneAssignees: empty, getBizSceneDetail: async () => ({}),
      deleteBizScene: async (id, deptId) => { calls.push([id, deptId]); if (fail) throw new Error('该场景下仍存在业务任务') },
      addBizScene: async () => undefined, addBizSceneAssignee: async () => undefined, updateBizScene: async () => undefined,
      updateBizSceneAssignee: async () => undefined, updateBizSceneStatus: async () => undefined,
    },
    '@/stores/user': { useUserStore: () => Vue.reactive({ activeDeptId: '2', currentUser: { role: 'USER', deptId: '2' }, isActiveDepartmentAdmin: false }) },
    '@/utils/date-time': { formatBeijingDateTime: value => value || '' },
  }
  const mounted = compile('scene-delete', files.scene, deps, 'removeScene,confirmDeleteScene,deleteTarget,deleteBusy,notice,errorMessage,selectedDeptId', {})
  const vm = mounted.vm
  await flush()
  assert.equal(vm.selectedDeptId, '2')
  const row = { id: 's1', sceneName: '场景甲', sceneCode: 'ALPHA', status: 1 }
  vm.removeScene(row)
  await Vue.nextTick()
  assert.deepEqual(vm.deleteTarget.row, row)
  assert.equal(vm.deleteTarget.deptId, '2')
  assert.equal(calls.length, 0, '打开场景删除确认框时不调用删除接口')
  await vm.confirmDeleteScene()
  await flush()
  assert.deepEqual(calls, [['s1', '2']], '确认后按当前部门删除场景')
  assert.equal(vm.deleteTarget, null)
  assert.match(vm.notice, /场景已删除/)
  fail = true
  vm.removeScene(row)
  await Vue.nextTick()
  await vm.confirmDeleteScene()
  await flush()
  assert.equal(vm.deleteTarget, null)
  assert.match(vm.errorMessage, /业务任务/)
  mounted.app.unmount()
}

// ---- 需求工单 ----
{
  const calls = []
  let fail = false
  const deps = {
    vue: Vue,
    '@/composables/useFillPage': { useFillPage() {} },
    '@/workspace-components/shared/WorkbenchRequiredMark.vue': {}, '@/components/FilterActions.vue': {},
    '@/components/TaskRangeMap.vue': {}, '@/components/TaskSchedulePicker.vue': {}, '@/components/StatusConfirmDialog.vue': {},
    '@/api/auth': { getDepartmentOptions: async () => [], getMyDepartments: async () => [] },
    '@/stores/user': { useUserStore: () => Vue.reactive({ activeDeptId: '2', currentUser: { id: 'u1', deptList: [] } }) },
    '@/api/request-ticket': {
      getRequestTicketPage: async () => ({ records: [], total: 0 }), getRequestTicketTypes: async () => [],
      getRequestTicketDetail: async () => ({}), addRequestTicket: async () => undefined,
      deleteRequestTicket: async id => { calls.push(id); if (fail) throw new Error('工单删除失败') },
    },
  }
  const mounted = compile('ticket-delete', files.requestTicket, deps, 'removeTicket,confirmDeleteTicket,deleteTarget,deleteBusy,message,records,total')
  const vm = mounted.vm
  await flush()
  const ticket = { id: 't1', name: '需求工单一' }
  vm.removeTicket(ticket)
  await Vue.nextTick()
  assert.deepEqual(vm.deleteTarget, ticket, '需求工单删除先打开确认框')
  assert.equal(calls.length, 0)
  await vm.confirmDeleteTicket()
  await flush()
  assert.deepEqual(calls, ['t1'])
  assert.equal(vm.deleteTarget, undefined)
  assert.match(vm.message, /需求工单已删除/)
  fail = true
  vm.removeTicket(ticket)
  await Vue.nextTick()
  await vm.confirmDeleteTicket()
  await flush()
  assert.equal(vm.deleteTarget, undefined)
  assert.match(vm.message, /工单删除失败/)
  assert.equal(vm.deleteBusy, false)
  mounted.app.unmount()
}

// ---- 工程设施台账 ----
{
  const calls = []
  let fail = false
  const deps = {
    vue: Vue,
    '@/composables/useFillPage': { useFillPage() {} },
    '@/api/facility': {
      getFacilityPage: async () => ({ records: [], total: 0 }), getFacilityStatistics: async () => ({}), getFacilityTypes: async () => [],
      deleteFacility: async (deptId, id) => { calls.push([deptId, id]); if (fail) throw new Error('该设施存在未完结问题处置任务') },
    },
    '@/stores/user': { useUserStore: () => Vue.reactive({ activeDeptId: '2', currentUser: { role: 'ADMIN' }, isActiveDepartmentAdmin: false }) },
    '@/components/FacilityEditDialog.vue': {}, '@/components/FacilityReportDialog.vue': {}, '@/components/FacilityQrcodeDialog.vue': {},
    '@/components/FacilityDetailDialog.vue': {}, '@/components/StatusConfirmDialog.vue': {},
    'vue-router': { useRouter: () => ({ push() {} }) },
    '@/utils/facility-navigation': { facilityStatisticDestination: () => undefined },
    '@/stores/geographic-topics': { FACILITIES_TOPIC_ID: 'facilities' },
  }
  const mounted = compile('facility-delete', files.ledger, deps, 'pendingDelete,deleteBusy,deleteError,askDelete,confirmDelete,canManage')
  const vm = mounted.vm
  await flush()
  assert.equal(vm.canManage, true)
  const row = { id: 'f1', name: '泵站设施' }
  vm.askDelete(row)
  await Vue.nextTick()
  assert.deepEqual(vm.pendingDelete, row, '设施删除先打开确认框')
  assert.equal(calls.length, 0)
  await vm.confirmDelete()
  await flush()
  assert.deepEqual(calls, [['2', 'f1']])
  assert.equal(vm.pendingDelete, undefined)
  fail = true
  vm.askDelete(row)
  await Vue.nextTick()
  await vm.confirmDelete()
  await flush()
  assert.equal(vm.pendingDelete, undefined)
  assert.match(vm.deleteError, /未完结问题处置任务/)
  assert.equal(vm.deleteBusy, false)
  mounted.app.unmount()
}

console.log('PASS: map service, metadata (type/item/scene type), scene, request ticket and facility deletions all use the shared StatusConfirmDialog and keep confirm/error behavior')
