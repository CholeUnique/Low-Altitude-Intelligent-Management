import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

/**
 * 任务列表的“所属部门”筛选：
 * - 一级部门由当前登录身份决定，不再让用户选；
 * - 下拉只列二级部门（一级部门下的直接子部门），三级及以下不进入选项；
 * - 默认值必须沿 parentId 回溯到登录部门所属的一级部门，不能取“列表里没有父节点的那条”。
 */
function loadTs(path, deps = {}) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const m = { exports: {} }
  new Function('require', 'module', 'exports', code)(id => {
    if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`)
    return deps[id]
  }, m, m.exports)
  return m.exports
}

// 部门树：一级“农业农村局”(1) 下挂 2/3（二级），2 下挂 4（三级）；另一棵一级树“自然资源”(9)。
const departments = [
  { id: '1', name: '农业农村局', parentId: undefined, status: 1 },
  { id: '2', name: '农田建设科', parentId: '1', status: 1 },
  { id: '3', name: '种植业科', parentId: '1', status: 1 },
  { id: '4', name: '农田建设科一组', parentId: '2', status: 1 },
  { id: '9', name: '自然资源和规划局', parentId: undefined, status: 1 },
  { id: '10', name: '规划科', parentId: '9', status: 1 },
]

let deptListCalls = []
const user = Vue.reactive({
  activeDeptId: '2',
  organization: { name: '农业农村局', scenes: [] },
  currentUser: { id: 'u1', role: 'USER', deptName: '农田建设科', deptList: [] },
  hasPermission: () => true,
})

const taskPage = { records: [], total: 0 }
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
  '@/api/admin-resources': { deleteAdminResource: async () => undefined },
  '@/api/pagination': { collectPages: async () => [] },
  '@/api/task-workflow': { getTaskWorkflow: async () => undefined },
  '@/api/monitor': { monitorDetail: async () => ({ monitorNodes: [] }) },
  '@/utils/task-list-workflow': { projectTaskListWorkflow: task => task },
  '@/utils/reclamation-monitor-status': loadTs('src/utils/reclamation-monitor-status.ts'),
  '@/utils/monitor-scene': loadTs('src/utils/monitor-scene.ts'),
  '@/api/governance-task': {
    getGovernanceTaskPage: async () => taskPage,
    getGovernanceTaskDetail: async () => undefined,
    getGovernanceTaskGeometry: async () => ({ type: 'FeatureCollection', features: [] }),
  },
  '@/api/account-management': {
    getDepartmentList: async query => {
      deptListCalls.push(query || {})
      // 模拟后端：带 deptId 时只返回该部门子树，祖先不可得。
      if (query?.deptId) {
        const root = departments.find(item => item.id === String(query.deptId))
        if (!root) return []
        const out = [root]
        for (let i = 0; i < out.length; i++) out.push(...departments.filter(item => item.parentId === out[i].id))
        return out.map(item => ({ ...item }))
      }
      return departments.map(item => ({ ...item }))
    },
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

const source = readFileSync('src/views/TaskListsView.vue', 'utf8')
  .replace('</script>', 'defineExpose({ draftFilters, childDepartments, rootDepartments, loginParentDeptId, loginChildDeptId, loadDepartments, resetFilters, departments })\n</script>')
const code = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'task-list-dept-test' }).content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText
const mod = { exports: {} }
new Function('require', 'module', 'exports', code)(id => {
  if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`)
  return deps[id]
}, mod, mod.exports)
const component = mod.exports.default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const settle = async (times = 12) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }

let vm
const app = renderer.createApp({ render: () => Vue.h(component, { ref: value => { vm = value } }) })
app.mount({})
await settle()

// 取完整部门树，而不是按 activeDeptId 取子树（否则找不到祖先）。
assert.ok(deptListCalls.some(call => !call.deptId), '必须不带 deptId 拉一次完整部门树')
assert.equal(vm.loginParentDeptId, '1', '登录部门 2 的一级部门应为 1，而不是它自己')
assert.equal(vm.loginChildDeptId, '2', '登录部门本身是二级部门时默认选中它')
assert.equal(vm.draftFilters.childDeptId, '2')

// 只列二级部门：2、3 在列；4 是三级，9/10 属于另一棵树。
const childIds = vm.childDepartments.map(item => item.id).sort()
assert.deepEqual(childIds, ['2', '3'], '所属部门只列二级部门，不含三级与其他一级部门')
assert.ok(!vm.childDepartments.some(item => item.id === '4'), '三级部门不能出现在二级筛选里')

// 切换登录部门到三级部门，应归到其所属二级部门。
user.activeDeptId = '4'
user.currentUser.deptName = '农田建设科一组'
await vm.loadDepartments()
await settle()
assert.equal(vm.loginParentDeptId, '1')
assert.equal(vm.draftFilters.childDeptId, '2', '三级部门归入其所属二级部门')

// 登录的是一级部门本身：一级部门不变，二级筛选不限。
user.activeDeptId = '1'
user.currentUser.deptName = '农业农村局'
await vm.loadDepartments()
await settle()
assert.equal(vm.loginParentDeptId, '1')
assert.equal(vm.draftFilters.childDeptId, '', '一级部门视角下二级部门默认不限')

// 换到另一棵树后，前一次选中的二级部门必须被清掉。
user.activeDeptId = '2'
user.currentUser.deptName = '农田建设科'
await vm.loadDepartments()
await settle()
vm.draftFilters.childDeptId = '3'
user.activeDeptId = '10'
user.currentUser.deptName = '规划科'
await vm.loadDepartments()
await settle()
assert.equal(vm.loginParentDeptId, '9', '自然资源视角一级部门为 9')
assert.deepEqual(vm.childDepartments.map(item => item.id), ['10'], '只列该一级部门下的二级部门')
assert.equal(vm.draftFilters.childDeptId, '10', '登录部门本身即二级部门时默认选中')

// 模板：一级部门完全不显示，只保留二级部门下拉。
const template = source
assert.match(template, /aria-label="所属二级部门"/, '二级部门筛选需有明确标签')
assert.match(template, /全部二级部门/, '需有“全部二级部门”选项')
assert.doesNotMatch(template, /v-model="draftFilters\.parentDeptId"/, '不应存在一级部门选择器')
assert.doesNotMatch(template, /department-login-root/, '一级部门名称不应显示在筛选栏')
assert.doesNotMatch(template, /loginRootDeptName/, '一级部门展示变量应已移除')

app.unmount()
console.log('PASS: task list department filter defaults to the login department and only offers second-level departments')
