import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

/** 部门筛选栏只列一级部门：后端 /v1/dept/list 返回完整树，前端收窄筛选项，不改表单与部门管理页。 */
const module = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/department-options.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(() => undefined, module, module.exports)
const { firstLevelDepartmentOptions } = module.exports

const rows = [
  { deptId: '1', deptName: '农业农村局' },
  { deptId: '2', deptName: '农田建设科', parentId: '1' },
  { deptId: '3', deptName: '自然资源和规划局', parentId: '0' },
  { deptId: '4', deptName: '自然资源所', parentId: '3' },
  { deptId: '5', deptName: '三级部门', parentId: '2' },
  { deptId: '6', deptName: '孤立部门', parentId: '999' },
]
assert.deepEqual(firstLevelDepartmentOptions(rows).map(item => item.deptId), ['1', '3', '6'], '筛选只保留一级部门（含父级已不存在的根节点）')

const admin = readFileSync('src/components/AdminResourceManagementPanel.vue', 'utf8')
assert.match(admin, /firstLevelDepartmentOptions\(departments\.value\)/, '后台任务/图斑管理筛选使用一级部门选项')
assert.match(admin, /<ElOption v-for="d in departmentOptions"/, '后台任务/图斑管理部门下拉只遍历一级部门')
assert.match(admin, /parentId:item\.parentId==null\?undefined:String\(item\.parentId\)/, '部门选项保留父级信息')

const scene = readFileSync('src/components/SceneManagementPanel.vue', 'utf8')
assert.match(scene, /const departmentFilterOptions = computed/, '场景管理管理部门筛选只列一级部门')
assert.match(scene, /<ElOption v-for="item in departmentFilterOptions"/, '场景管理部门下拉使用一级部门选项')

const account = readFileSync('src/views/AccountManagementView.vue', 'utf8')
assert.match(account, /const userFilterDepartmentOptions = computed/, '用户管理部门筛选只列一级部门')
assert.match(account, /<ElOption v-for="dept in userFilterDepartmentOptions"/, '用户管理部门下拉使用一级部门选项')
assert.doesNotMatch(account, /includeChild: isAdmin\.value && userFilters\.deptId \? false : undefined/, '按一级部门筛选用户时包含其下二级部门成员')
assert.match(account, /v-for="dept in filteredUserDepartments"/, '用户编辑表单仍可选择全部部门')

console.log('PASS: department filter dropdowns list first-level departments only')
