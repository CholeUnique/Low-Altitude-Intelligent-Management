import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

/** 核查任务研判：“忽略图斑”改为右上角“删除”，图斑移入回收站。 */
class ApiBusinessError extends Error {
  code
  constructor(code, message) { super(message); this.code = code }
}
const source = readFileSync('src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue', 'utf8')
assert.doesNotMatch(source, /ignoreRecognitionSpots|ignoreSpotActionCopy|openSpotAction|spotActionTitle/, '原忽略图斑逻辑应从本页面移除')
assert.match(source, /<header><b>多期影像 \/ 变化分析[\s\S]*?<div class="analysis-actions"><button v-if="canDeleteSpot"[^>]*class="spot-action-button spot-action-button--delete"[\s\S]*?@click="openSpotDeletion">删除<\/button><\/div><\/header>/, '删除按钮位于多期影像 / 变化分析标题栏右上角')
assert.doesNotMatch(source, /spot-detail-actions">[\s\S]{0,400}?openSpotDeletion/, '详情标题栏不再放删除按钮')
assert.match(source, /deleteAdminResource\('abnormal'/, '删除调用管理后台图斑删除接口')
assert.match(source, /<StatusConfirmDialog :open="!!pendingSpotDeletion" action="delete" subject="图斑"[\s\S]*?移入回收站[\s\S]*?图斑管理[\s\S]*?@cancel="closeSpotDeletion" @confirm="confirmSpotDeletion" \/>/, '确认弹窗需复用统一组件并说明移入回收站与恢复入口')

assert.doesNotMatch(source, /勾选图斑创建任务|<input type="checkbox"/, '图斑列表不再通过勾选批量创建任务')
assert.match(source, /class="spot-row-create"[^>]*@click\.stop="createTaskFor\(item\)">创建任务<\/button>/, '每条可创建图斑的信息行内提供创建任务按钮')
assert.match(source, /grid-template-columns: repeat\(4, minmax\(135px, 1fr\)\);/, '右上角按钮删除后四条统计面板拉长占满整行')
assert.match(source, /#app \.general-review \.spot-list > header \{ padding-inline: 8px; \}/, '列表标题栏控件贴近面板边界')
assert.match(source, /#app \.general-review \.spot-detail > header \{ flex: 0 0 46px; height: 46px; min-height: 46px; padding: 0 4px 0 8px; color: var\(--ui-text\); \}/, '详情标题与编辑按钮贴近面板边界且标题使用主题文字色')
assert.match(source, /#app \.general-review \.spot-detail > header \.spot-detail-heading b \{ color: var\(--ui-text\); \}/, '详情标题文字在深色主题下必须可见')
assert.match(source, /<button v-if="canEditSpotInfo" class="spot-action-button"[^>]*@click="openSpotInfoEditor">修改名称<\/button>/, '管理员可在图斑详情中通过“修改名称”编辑图斑名称和描述')
assert.match(readFileSync('src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'utf8'), /<div class="detail-title-actions"><button v-if="canEditSpotInfo"[^>]*@click="openSpotInfoEditor">修改名称<\/button>/, '场景异常识别的按钮同样显示为“修改名称”')
assert.match(source, /spot\.sourceTaskId \|\| spot\.derivedTaskId \|\| !\[-1, 0, 1\]\.includes\(spot\.handleStatus\)/, '已派生任务或处置完成图斑不显示编辑入口')
assert.match(source, /updateAdminAbnormal\(\{ id: spot\.id, deptId, title: value\.title, description: value\.description \}\)/, '编辑信息调用管理后台图斑修改接口')

let recognitionSpots = []
const deleteCalls = []
let deleteFailure
const user = Vue.reactive({
  activeDeptId: '2',
  organization: { scenes: [] },
  currentUser: { id: 'u1', role: 'USER' },
  isActiveDepartmentAdmin: false,
  hasPermission: () => true,
})
const spot = {
  id: 'spot-1', spotNo: 'NO-spot-1', title: '识别图斑-违法占用', sceneCode: 'ILLEGAL_LAND_EARLY_WARN',
  deptId: '2', handleStatus: 0, mapServices: [], abnormalTypeDesc: '违法占用',
}
const deleteAdminResource = async (kind, id, deptId) => {
  deleteCalls.push({ kind, id, deptId })
  if (deleteFailure) throw deleteFailure
  recognitionSpots = recognitionSpots.filter(item => item.id !== String(id))
}
globalThis.window = { addEventListener() {}, removeEventListener() {} }
const monitorScene = (() => {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/monitor-scene.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(() => {}, module, module.exports)
  return module.exports
})()
const apiErrorModule = (() => {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/api-error-message.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(() => {}, module, module.exports)
  return module.exports
})()
const deps = {
  vue: Vue,
  '@/utils/api-error-message': apiErrorModule,
  '@/components/PanelListPager.vue': {},
  '@/components/StatusConfirmDialog.vue': {},
  '@/components/SpotInfoEditDialog.vue': {},
  '@/components/PanelCollapseToggle.vue': {},
  '@/composables/usePanelList': { usePanelList: () => ({ page: Vue.ref(1), size: Vue.ref(10), rows: Vue.computed(() => []), offset: Vue.computed(() => 0), reset() {}, reveal() {} }) },
  '@/api/governance-task': {
    createTasksFromAbnormals: async () => [],
    getGovernanceTaskPage: async () => ({ records: [], total: 0, pageSize: 100 }),
    getTaskAbnormalPage: async () => ({ records: [], total: 0, pageSize: 200 }),
    updateGovernanceTask: async () => undefined,
  },
  '@/api/recognition-spot': {
    getRecognitionSpotPage: async ({ pageNum = 1 }) => pageNum === 1
      ? { records: [...recognitionSpots], total: recognitionSpots.length, pageSize: 200 }
      : { records: [], total: recognitionSpots.length, pageSize: 200 },
    getRecognitionSpotDetail: async ({ id }) => ({ ...(recognitionSpots.find(item => item.id === id) || spot) }),
  },
  '@/api/client': { ApiBusinessError },
  '@/api/admin-resources': { deleteAdminResource, updateAdminAbnormal: async () => ({}) },
  '@/utils/start-created-spot-task': { startCreatedSpotTask: async () => undefined },
  '@/api/auth': { getDepartmentOptions: async () => [] },
  '@/api/scene': { getSceneDictionary: async () => [] },
  '@/api/non-grain-assignment': { getNonGrainReviewerId: async () => undefined, isNonGrainScene: () => false },
  '@/stores/user': { useUserStore: () => user },
  '@/composables/useSpotAddress': { useSpotAddress: () => ({ spotAddress: Vue.ref(''), spotAddressLoading: Vue.ref(false), spotAddressError: Vue.ref(false) }) },
  '@/utils/monitor-scene': monitorScene,
  './SpotDistributionMap.vue': {},
}

const exposed = 'canDeleteSpot,canEditSpotInfo,infoEditOpen,openSpotInfoEditor,saveSpotInfo,records,active,activeId,pendingSpotDeletion,spotDeletionBusy,openSpotDeletion,closeSpotDeletion,confirmSpotDeletion,operationError,operationMessage,loadSpots,canCreateTask,createTaskFor,selectedIds,taskCreateVisible'
const compiled = compileScript(parse(source.replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor, { id: 'task-review-delete-test' }).content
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
recognitionSpots = [{ ...spot }]
app.mount({})
const settle = async (times = 20) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }
await settle()
assert.equal(vm.records.length, 1)
assert.equal(vm.active?.fromRecognitionApi, true)
assert.equal(vm.active?.handleStatus, 0)
assert.equal(vm.canEditSpotInfo, false, '普通用户不能看到编辑信息入口')
user.isActiveDepartmentAdmin = true
await Vue.nextTick()
assert.equal(vm.canEditSpotInfo, true, '部门管理员可编辑待核查且未派生任务的图斑')
user.isActiveDepartmentAdmin = false
await Vue.nextTick()
assert.equal(vm.canCreateTask(vm.active), true, '待核查且未派生任务的图斑可在行内创建任务')
assert.equal(vm.canCreateTask({ ...vm.active, handleStatus: 1 }), false, '非待核查图斑不显示创建入口')
vm.createTaskFor(vm.active)
await Vue.nextTick()
assert.deepEqual(vm.selectedIds, ['spot-1'], '行内创建只针对当前图斑')
assert.equal(vm.taskCreateVisible, true, '点击行内创建按钮直接打开创建任务弹窗')
vm.taskCreateVisible = false

// 普通用户：不显示删除入口，也不能通过直接调用删除函数绕过。
assert.equal(vm.canDeleteSpot, false)
vm.openSpotDeletion()
await Vue.nextTick()
assert.equal(vm.pendingSpotDeletion, undefined)
vm.pendingSpotDeletion = { id: 'spot-1', spotNo: 'NO-spot-1', title: '识别图斑-违法占用', deptId: '2', handleStatus: 0 }
await vm.confirmSpotDeletion()
assert.equal(deleteCalls.length, 0, '普通用户不能删除图斑')
vm.closeSpotDeletion()

// 当前部门管理员：确认后调用管理后台接口，刷新列表并提示进入回收站。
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
assert.equal(vm.records.length, 0, '删除成功后刷新列表')
assert.equal(vm.pendingSpotDeletion, undefined)
assert.equal(vm.spotDeletionBusy, false)
assert.match(vm.operationMessage, /已移入回收站/, '成功后提示已移入回收站')

// 系统管理员可删除其他部门图斑。
user.isActiveDepartmentAdmin = false
user.currentUser.role = 'ADMIN'
recognitionSpots = [{ ...spot, id: 'spot-2', deptId: '7' }]
deleteCalls.length = 0
await vm.loadSpots()
await settle()
assert.equal(vm.canDeleteSpot, true)
vm.openSpotDeletion()
await Vue.nextTick()
await vm.confirmSpotDeletion()
await settle()
assert.deepEqual(deleteCalls, [{ kind: 'abnormal', id: 'spot-2', deptId: '7' }])

// 后端因存在未删除的派生任务拒绝删除时，关闭确认框并展示失败原因。
recognitionSpots = [{ ...spot, id: 'spot-3', deptId: '7' }]
deleteCalls.length = 0
deleteFailure = new ApiBusinessError('10220', '图斑已派生未删除的核查任务，请先删除任务')
await vm.loadSpots()
await settle()
vm.openSpotDeletion()
await Vue.nextTick()
await vm.confirmSpotDeletion()
await settle()
assert.equal(deleteCalls.length, 1)
assert.match(vm.operationError, /已派生未删除的核查任务/)
assert.equal(vm.pendingSpotDeletion, undefined)
assert.equal(vm.spotDeletionBusy, false)

app.unmount()
// 图斑信息保存失败时不能把 axios 的英文状态码文案直接抛给用户。
const { apiErrorMessage } = apiErrorModule
assert.match(apiErrorMessage({ response: { status: 404 } }, '兜底'), /接口不存在（404）/, '404 需提示接口不存在而不是英文状态码')
assert.match(apiErrorMessage({ response: { status: 500 } }, '兜底'), /服务暂不可用（500）/, '5xx 需给出可读提示')
assert.match(apiErrorMessage({ code: 'ECONNABORTED' }, '兜底'), /请求超时/, '超时需给出可读提示')
assert.equal(apiErrorMessage(new Error('图斑已派生未删除的核查任务'), '兜底'), '图斑已派生未删除的核查任务', '业务错误保留后端中文说明')
assert.equal(apiErrorMessage(undefined, '兜底'), '兜底', '未知错误使用兜底文案')
console.log('PASS: task review delete replaces ignore, sits in detail header, is admin-only, removes to recycle bin and refreshes')
