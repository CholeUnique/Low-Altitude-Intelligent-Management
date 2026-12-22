import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

function loadTs(path, deps = {}) {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText)(id => {
    assert(id in deps, `Unexpected dependency: ${id}`)
    return deps[id]
  }, module, module.exports)
  return module.exports
}

// 1) 部门下拉整理：按父级分组并缩进，保持同级顺序；缺父级/成环时也不丢部门、不死循环。
const departmentOptions = loadTs('src/utils/department-options.ts')
const hierarchy = departmentOptions.flattenDepartmentOptions([
  { deptId: '2', deptName: '自然资源和规划局' },
  { deptId: '22', deptName: '管理员辖内子部门', parentId: '2' },
  { deptId: '221', deptName: '三级子部门', parentId: '22' },
  { deptId: '1', deptName: '农业农村局' },
  { deptId: '21', deptName: '辖内子部门', parentId: '2' },
  { deptId: 'orphan', deptName: '父级已停用的子部门', parentId: '999' },
])
assert.deepEqual(hierarchy.map(item => item.deptId), ['2', '22', '221', '21', '1', 'orphan'], '子部门应紧跟父部门，同级保持接口顺序；父级不可用时不丢部门')
assert.deepEqual(hierarchy.map(item => item.depth), [0, 1, 2, 1, 0, 0], '按层级给出缩进深度')
assert.equal(hierarchy[0].hasChildren, true)
assert.equal(hierarchy[2].hasChildren, false)
assert.equal(hierarchy[4].depth, 0, '不同一级部门重新从零缩进')
assert.equal(hierarchy[5].depth, 0, '父级已停用的部门提升为可选根节点')
const flat = departmentOptions.flattenDepartmentOptions([{ deptId: '1', deptName: '农业农村局' }, { deptId: '2', deptName: '自然资源和规划局' }])
assert.deepEqual(flat.map(item => [item.deptId, item.depth]), [['1', 0], ['2', 0]], '旧接口无 parentId 时保持平铺顺序')
const cyclic = departmentOptions.flattenDepartmentOptions([{ deptId: 'a', deptName: 'A', parentId: 'b' }, { deptId: 'b', deptName: 'B', parentId: 'a' }])
assert.deepEqual(cyclic.map(item => item.deptId).sort(), ['a', 'b'], '异常环引用不能导致部门消失或死循环')
assert.equal(new Set(cyclic.map(item => item.deptId)).size, 2)

// 2) 公开部门选项接口：兼容平铺 parentId 和嵌套 children，保留层级字段且不丢旧数据。
const nestedOptions = [
  { id: 2, name: '自然资源和规划局', code: 'DEPT_ZRZY', children: [
    { id: 22, name: '管理员辖内子部门' },
    { id: 23, name: '辖内子部门', parentId: 2 },
  ] },
  { id: 1, name: '农业农村局', code: 'DEPT_NYNCJ' },
]
let optionResponse = nestedOptions
const auth = loadTs('src/api/auth.ts', {
  './client': { apiClient: { post: async (path, body) => { assert.equal(path, '/v1/dept/options'); assert.deepEqual(body, {}); return optionResponse } } },
  '@/utils/authCrypto': { encryptLoginPassword: async password => password },
})
const mapped = await auth.getDepartmentOptions()
assert.deepEqual(mapped, [
  { deptId: '2', deptName: '自然资源和规划局', deptCode: 'DEPT_ZRZY' },
  { deptId: '22', deptName: '管理员辖内子部门', deptCode: undefined, parentId: '2' },
  { deptId: '23', deptName: '辖内子部门', deptCode: undefined, parentId: '2' },
  { deptId: '1', deptName: '农业农村局', deptCode: 'DEPT_NYNCJ' },
], '部门选项需保留 parentId，嵌套 children 也需展开并继承父部门 ID')
assert.deepEqual(departmentOptions.flattenDepartmentOptions(mapped).map(item => item.deptId), ['2', '22', '23', '1'])

// 后端修正后的真实返回形态：平铺列表，每项带数字 parentId；顶级部门的 parentId 为 0。
optionResponse = [
  { code: null, id: 514, name: '辖内子部门cfe7f37d38', parentId: 1 },
  { code: null, id: 515, name: '管理员辖内子部门79d1c84988', parentId: 1 },
  { code: null, id: 525, name: '辖内子部门61db726195', parentId: 1 },
  { code: null, id: 526, name: '管理员辖内子部门c966a61a9c', parentId: 1 },
  { code: 'DEPT_NYNCJ', id: 1, name: '农业农村局', parentId: 0 },
  { code: 'DEPT_ZRZY', id: 2, name: '自然资源和规划局', parentId: 0 },
]
const liveMapped = await auth.getDepartmentOptions()
assert.deepEqual(liveMapped, [
  { deptId: '514', deptName: '辖内子部门cfe7f37d38', deptCode: undefined, parentId: '1' },
  { deptId: '515', deptName: '管理员辖内子部门79d1c84988', deptCode: undefined, parentId: '1' },
  { deptId: '525', deptName: '辖内子部门61db726195', deptCode: undefined, parentId: '1' },
  { deptId: '526', deptName: '管理员辖内子部门c966a61a9c', deptCode: undefined, parentId: '1' },
  { deptId: '1', deptName: '农业农村局', deptCode: 'DEPT_NYNCJ' },
  { deptId: '2', deptName: '自然资源和规划局', deptCode: 'DEPT_ZRZY' },
], '真实接口的 parentId 应保留；顶级部门 parentId 为 0 时视为根节点')
assert.deepEqual(departmentOptions.flattenDepartmentOptions(liveMapped).map(item => [item.deptId, item.depth]), [
  ['1', 0], ['514', 1], ['515', 1], ['525', 1], ['526', 1], ['2', 0],
], '四个子部门应出现在各自父部门下并缩进一级，再接下一个顶级部门')

// 3) 注册页：下拉按层级排序/缩进，提交部门 ID，仍不提交角色或状态。
const registrationDepartments = liveMapped
const requests = []
let optionCalls = 0
const roles = loadTs('src/utils/user-role.ts')
const preference = loadTs('src/utils/department-preference.ts')
const deps = {
  vue: Vue,
  'vue-router': { useRouter: () => ({ replace() {} }), useRoute: () => ({ query: {} }) },
  '@/stores/user': { useUserStore: () => ({}) },
  '@/api/auth': {
    getDepartmentOptions: async () => { optionCalls++; return registrationDepartments },
    registerUser: async input => { requests.push(input); return { status: 0 } },
    loginWithPassword: async () => ({}), getCurrentUser: async () => ({}), getMyDepartments: async () => [], switchDepartment: async () => ({}),
  },
  '@/api/client': { ApiBusinessError: class extends Error {} },
  '@/utils/access-control': { firstAccessiblePath: () => '/dashboard' },
  '@/utils/user-role': roles,
  '@/utils/department-preference': preference,
  '@/utils/department-options': departmentOptions,
}
const exposed = 'registerForm,registering,registerError,registerSuccess,submitRegistration,openRegistration,registerDepartmentOptions,registrationDepartmentLabel,registrationDepartmentDisplay,selectedRegistrationDepartment,departmentOptionsError'
const source = readFileSync('src/views/LoginView.vue', 'utf8').replace('</script>', `defineExpose({ ${exposed} })\n</script>`)
const compiled = compileScript(parse(source).descriptor, { id: 'register' }).content
const module = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, esModuleInterop: true }).outputText)(name => {
  assert(name in deps, `Unexpected dependency: ${name}`)
  return deps[name]
}, module, module.exports)
const component = module.exports.default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const app = renderer.createApp(component)
const vm = app.mount({})

assert.match(source, /<label class="identity-label" for="register-department">所属部门 \*<\/label>\s*<div class="login-input register-department-select"[\s\S]*?<select id="register-department" v-model="registerForm\.deptId" class="register-department-native"/, '注册页保留所属部门下拉并保留可访问标签关联')
assert.match(source, /v-for="dept in registerDepartmentOptions"[^>]*:value="dept\.deptId"[^>]*:title="registrationDepartmentLabel\(dept\)"/, '选项应使用按层级排序后的部门并带完整层级提示')
assert.match(source, />\{\{ registrationDepartmentLabel\(dept\) \}\}<\/option><\/select>/, '选项文字按层级缩进显示')
assert.match(source, /class="register-department-display"[^>]*>\{\{ registrationDepartmentDisplay \|\|/, '收起状态的输入框由独立文本显示选中部门，不能显示带层级的选项文本')
assert.ok(!source.includes('window.confirm'), '注册页不应使用浏览器原生确认')

await vm.openRegistration()
assert.equal(optionCalls, 1, '进入注册时加载启用部门选项')
assert.deepEqual(vm.registerDepartmentOptions.map(item => [item.deptId, item.depth]), [['1', 0], ['514', 1], ['515', 1], ['525', 1], ['526', 1], ['2', 0]], '真实接口数据在界面中按根部门分组并生成层级')
assert.equal(vm.registrationDepartmentLabel(vm.registerDepartmentOptions[0]), '农业农村局（DEPT_NYNCJ）', '一级部门保持原标签')
assert.equal(vm.registrationDepartmentLabel(vm.registerDepartmentOptions[1]), '　└─ 辖内子部门cfe7f37d38', '二级部门带一整级缩进和分支符号')
assert.notEqual(vm.registrationDepartmentLabel(vm.registerDepartmentOptions[1]), vm.registrationDepartmentLabel(vm.registerDepartmentOptions[0]))
assert.equal(vm.registrationDepartmentDisplay, '', '未选择时输入框显示占位文案')
vm.registerForm.deptId = '515'
await Vue.nextTick()
assert.equal(vm.registrationDepartmentDisplay, '管理员辖内子部门79d1c84988', '选择子部门后输入框只显示部门名称，不带折线符号或缩进空格')
assert.doesNotMatch(vm.registrationDepartmentDisplay, /└|─/)
vm.registerForm.deptId = '1'
await Vue.nextTick()
assert.equal(vm.registrationDepartmentDisplay, '农业农村局（DEPT_NYNCJ）', '选择顶级部门时仍显示部门名称及编码')
vm.registerForm.deptId = ''
await Vue.nextTick()

// 原有输入校验与不提交角色/状态的行为保持。
await vm.submitRegistration()
assert.equal(requests.length, 0, '缺少有效账号时不提交')
assert.match(vm.registerError, /账号|部门/)
vm.registerForm = { username: 'u1', password: 'abc123!', confirmPassword: 'abc123!', realName: '', phone: '' }
await vm.submitRegistration()
assert.equal(requests.length, 0)
assert.match(vm.registerError, /账号/)
vm.registerForm = { username: 'user1', password: 'abc12345!', confirmPassword: 'mismatch', realName: '某人', phone: '', deptId: '' }
await vm.submitRegistration()
assert.equal(requests.length, 0)
assert.match(vm.registerError, /不一致|部门/)
vm.registerForm = { username: 'user1', password: 'abc12345!', confirmPassword: 'abc12345!', realName: '某人', phone: '', deptId: '999' }
await vm.submitRegistration()
assert.equal(requests.length, 0, '部门不在可申请选项中时必须拦截')
assert.match(vm.registerError, /有效的所属部门/)

vm.registerForm = { username: 'user1', password: 'abc12345!', confirmPassword: 'abc12345!', realName: '某人', phone: '', deptId: '515' }
await vm.submitRegistration()
assert.deepEqual(requests[0], {
  username: 'user1', password: 'abc12345!', confirmPassword: 'abc12345!', realName: '某人', phone: undefined,
  deptIdList: [{ deptId: '515' }], defaultDeptId: '515',
}, '提交选中的子部门 ID')
assert.ok(!('role' in requests[0]) && !('status' in requests[0]), '不能自选角色或状态')
assert.match(vm.registerSuccess, /申请已提交|激活|默认禁用|审核/, '注册后说明需要管理员审核激活')
assert.equal(vm.registering, false)
assert.equal(vm.registerForm.deptId, '')
assert.equal(vm.registerForm.password, '')

app.unmount()
console.log('PASS: registration departments render in hierarchy (flat parentId or nested children) and keep safe registration behavior')
