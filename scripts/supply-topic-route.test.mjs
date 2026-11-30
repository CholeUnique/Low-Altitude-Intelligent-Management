import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(source, deps = {}) {
  const code = ts.transpileModule(source.replace('import.meta.env.BASE_URL', "'/'"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(id => { if (!(id in deps)) throw new Error(id); return deps[id] }, module, module.exports)
  return module.exports
}
const access = load(readFileSync('src/utils/topic-access.ts', 'utf8'))
const permissions = load(readFileSync('src/utils/access-control.ts', 'utf8'))
const user = { organizationId: 'natural-resources', activeDeptId: '2', currentUser: { role: 'USER', deptList: [{ deptId: '2', deptName: '自然资源和规划局' }] }, ensureMenuPermissions: async () => {}, hasPermission: key => key === 'special-analysis' }
let guard
globalThis.localStorage = { getItem: key => key === 'access_token' ? 'token' : 'real' }
load(readFileSync('src/router/index.ts', 'utf8'), {
  'vue-router': { createRouter: () => ({ beforeEach: fn => { guard = fn } }), createWebHistory: () => ({}) },
  '@/stores/user': { useUserStore: () => user },
  '@/utils/topic-access': access,
  '@/workspace/config/registry': { resolveWorkspaceSceneId: () => '' },
  '@/utils/access-control': permissions,
  '@/utils/workspace-navigation': load(readFileSync('src/utils/workspace-navigation.ts', 'utf8')),
})
const topic = { name: 'recognition', params: { tab: 'topics' }, query: { topic: 'LAND_SUPPLY_POST_SUPERVISE' }, meta: {}, fullPath: '/recognition/topics?topic=LAND_SUPPLY_POST_SUPERVISE' }
assert.equal(await guard(topic), undefined, '自规局拥有专题分析权限时可进入供后专题')
assert.equal(await guard({ ...topic, query: { topic: 'FOREST_LAW_ENFORCE' } }), undefined, '林业执法专题可在自规局访问')
user.hasPermission = () => false
assert.equal((await guard(topic)).name, 'forbidden', '专题权限仍然生效')
user.hasPermission = () => true
const workspace = { name: 'workspace', params: { sceneId: 'ILLEGAL_LAND_EARLY_WARN', taskId: '1' }, query: {}, meta: {}, fullPath: '/workspace/ILLEGAL_LAND_EARLY_WARN/1' }
const todoOrigin = { name: 'task-todo', fullPath: '/tasks/todo?status=pending', query: {} }
const entry = await guard(workspace, todoOrigin)
assert.equal(entry.query.returnTo, todoOrigin.fullPath, '工作台记录实际待办入口')
assert.equal(await guard({ ...workspace, query: entry.query }, todoOrigin), undefined, '入口记录不会造成重复导航')
const nested = await guard(workspace, { name: 'workspace', fullPath: workspace.fullPath, query: entry.query })
assert.equal(nested.query.returnTo, todoOrigin.fullPath, '关联工作台保留原始入口')
user.organizationId = 'agriculture-rural'; user.activeDeptId = '1'; user.currentUser.deptList = [{ deptId: '1', deptName: '农业农村局' }]
const denied = await guard(topic)
assert.equal(denied.name, 'forbidden'); assert.equal(denied.query.reason, 'topic-department')
assert.equal((await guard({ ...topic, query: { topic: 'FOREST_LAW_ENFORCE' } })).query.reason, 'topic-department', '林业执法专题不开放给农业农村局视角')
assert.equal(access.isNaturalResourcesTopic('ILLEGAL_LAND_EARLY_WARN'), true)
assert.equal(access.isNaturalResourcesTopic('HIGH_STANDARD_FARMLAND'), false)
console.log('PASS: supply topic department routing and SPECIAL_ANALYSIS permission')
