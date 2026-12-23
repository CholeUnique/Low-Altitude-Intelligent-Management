import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

/** 任务列表的操作列删除：仅系统管理员和当前部门管理员显示，删除后进入回收站。 */
const source = readFileSync('src/views/TaskListsView.vue', 'utf8')
assert.match(source, /class="task-actions"><button type="button" @click="openTask\(task\)">查看<\/button><button v-if="canDeleteTasks" type="button" class="task-action-delete"[^>]*@click="requestDeleteTask\(task\)">删除<\/button>/, '操作列需按身份显示删除按钮')
assert.match(source, /<StatusConfirmDialog :open="!!deleteTarget" action="delete" subject="任务"/, '删除前需弹出确认框')
assert.match(source, /deleteAdminResource\('task'/, '删除需走管理后台的任务删除接口')
assert.match(source, /await loadTasks\(\)/, '删除成功后需刷新任务列表')
assert.match(source, /#app \.task-list-page \.task-table\{display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden\}/, '任务表格外层固定高度并裁切溢出')
assert.match(source, /#app \.task-list-page \.task-table-body\{flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;/, '任务表格内容区是实际纵向滚动容器')

const tasksCss = readFileSync('src/styles/system/_tasks.scss', 'utf8')
assert.match(tasksCss, /minmax\(190px, 2\.3fr\) 92px;/, '操作列需加宽以容纳查看和删除两个按钮')
assert.match(tasksCss, /\.task-actions \.task-action-delete \{ color: var\(--ui-danger\); \}/, '删除按钮需使用危险色区分')

const deleteCalls = []
let deleteFailure = ''
let listLoads = 0
const user = Vue.reactive({
  activeDeptId: '2',
  organization: { name: '自然资源和规划局', scenes: [] },
  currentUser: { id: 'u1', role: 'USER', deptName: '自然资源和规划局', deptList: [] },
  isActiveDepartmentAdmin: false,
  hasPermission: () => true,
})
const task = { id: 'task-1', name: '复垦测试', taskNo: 'RECL-1', deptId: '7', sceneCode: 'LAND_RECLAMATION_SUPERVISE', taskStatus: 0 }
const deps = {
  vue: Vue,
  'vue-router': { useRoute: () => ({ query: {} }), useRouter: () => ({ push() {} }) },
  '@/stores/user': { useUserStore: () => user },
  '@/components/FilterActions.vue': {},
  '@/layouts/TaskCenterLayout.vue': {},
  '@/components/TaskLocationPreview.vue': {},
  '@/components/TaskRangeThumbnail.vue': {},
  '@/components/task-center/TaskWorkflowProgress.vue': {},
  '@/components/OperationToast.vue': {},
  '@/components/StatusConfirmDialog.vue': {},
  '@/api/pagination': { collectPages: async () => { listLoads++; return [] } },
  '@/api/admin-resources': {
    deleteAdminResource: async (kind, id, deptId) => {
      deleteCalls.push({ kind, id, deptId })
      if (deleteFailure) throw new Error(deleteFailure)
    },
  },
  '@/api/task-workflow': { getTaskWorkflow: async () => undefined },
  '@/api/monitor': { monitorDetail: async () => ({ monitorNodes: [] }) },
  '@/utils/task-list-workflow': { projectTaskListWorkflow: value => value },
  '@/utils/reclamation-monitor-status': { reclamationMonitorProgress: value => value, reclamationMonitorState: () => 'pending' },
  '@/utils/monitor-scene': { isMonitorScene: () => true },
  '@/api/governance-task': {
    getGovernanceTaskPage: async () => ({ records: [], total: 0 }),
    getGovernanceTaskDetail: async () => undefined,
    getGovernanceTaskGeometry: async () => ({ type: 'FeatureCollection', features: [] }),
  },
  '@/api/account-management': {
    getDepartmentList: async () => [{ id: '7', name: '自然资源和规划局', parentId: undefined }],
    getDeptUserPage: async () => ({ records: [], total: 0 }),
  },
  '@/api/scene': { getSceneDictionary: async () => [] },
  '@/utils/scene-visibility': {
    distinctMonitorScenes: () => false,
    findOrganizationScene: () => undefined,
    isTaskVisibleForOrganization: () => true,
  },
  '@/utils/facility-task': { facilityTaskGeometry: () => undefined, isFacilityTask: () => false },
  '@/utils/region-path': { regionPaths: () => new Map() },
}

const exposed = 'canDeleteTasks,deleteTarget,deleteBusy,actionNotice,actionError,requestDeleteTask,cancelDeleteTask,confirmDeleteTask'
const compiled = compileScript(parse(source.replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor, { id: 'task-list-delete-test' }).content
const output = ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const module = { exports: {} }
new Function('require', 'module', 'exports', output)(id => {
  assert(id in deps, `Unexpected dependency: ${id}`)
  return deps[id]
}, module, module.exports)
const component = module.exports.default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
let vm
const app = renderer.createApp({ render: () => Vue.h(component, { ref: value => { vm = value } }) })
app.mount({})
const settle = async (times = 12) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }
await settle()

// 普通用户看不到删除入口，即使绕过界面直接调用处理函数也不会发出请求。
assert.equal(vm.canDeleteTasks, false)
vm.requestDeleteTask(task)
assert.equal(vm.deleteTarget, undefined)
vm.deleteTarget = task
await vm.confirmDeleteTask()
assert.equal(deleteCalls.length, 0, '普通用户不能删除任务')
vm.cancelDeleteTask()
assert.equal(vm.deleteTarget, undefined)

// 当前部门管理员：打开确认框，确认后调用管理后台任务删除接口并刷新列表。
user.isActiveDepartmentAdmin = true
await Vue.nextTick()
assert.equal(vm.canDeleteTasks, true)
vm.requestDeleteTask(task)
await Vue.nextTick()
assert.equal(vm.deleteTarget.id, 'task-1')
vm.cancelDeleteTask()
assert.equal(vm.deleteTarget, undefined, '取消后不删除')
vm.requestDeleteTask(task)
await Vue.nextTick()
const loadsBeforeDelete = listLoads
await vm.confirmDeleteTask()
await settle()
assert.deepEqual(deleteCalls, [{ kind: 'task', id: 'task-1', deptId: '7' }], '传递任务自身所属部门')
assert.equal(vm.deleteTarget, undefined)
assert.equal(vm.deleteBusy, false)
assert.equal(vm.actionError, '')
assert.match(vm.actionNotice, /已移入回收站/, '成功后提示已移入回收站')
assert.equal(listLoads, loadsBeforeDelete + 1, '删除成功后刷新任务列表')

// 系统管理员也可以删除，包括其他部门的任务。
user.isActiveDepartmentAdmin = false
user.currentUser.role = 'ADMIN'
await Vue.nextTick()
assert.equal(vm.canDeleteTasks, true)
deleteCalls.length = 0
const otherDeptTask = { ...task, id: 'task-2', name: '林业任务', deptId: '9' }
vm.requestDeleteTask(otherDeptTask)
await Vue.nextTick()
await vm.confirmDeleteTask()
await settle()
assert.deepEqual(deleteCalls, [{ kind: 'task', id: 'task-2', deptId: '9' }])

// 接口失败（例如有成果数据）时展示后端原因，关闭确认框并恢复按钮状态。
deleteFailure = '任务存在成果数据，无法删除'
deleteCalls.length = 0
vm.actionNotice = ''
vm.requestDeleteTask(task)
await Vue.nextTick()
await vm.confirmDeleteTask()
await settle()
assert.equal(deleteCalls.length, 1)
assert.equal(vm.actionError, deleteFailure)
assert.equal(vm.deleteTarget, undefined)
assert.equal(vm.deleteBusy, false)
assert.equal(vm.actionNotice, '')

app.unmount()
console.log('PASS: task list delete is limited to system/department admins, confirms, deletes to recycle bin and refreshes')
