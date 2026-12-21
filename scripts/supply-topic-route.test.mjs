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
  '@/utils/monitor-scene': load(readFileSync('src/utils/monitor-scene.ts','utf8')),
  '@/composables/useTaskWorkbenchAccess': { canManageMonitorTask: async (id,account,role,dept,scene,admin) =>
    id==='12' && account==='owner' && dept==='2' && scene==='LAND_SUPPLY_POST_SUPERVISE' && admin },
  '@/workspace/config/registry': { resolveWorkspaceSceneId: id => ({ LAND_SUPPLY_POST_SUPERVISE: 'land-supply-inspection', LAND_RECLAMATION_SUPERVISE: 'land-reclamation', LAND_SUPPLY_INSPECTION: 'land-supply-inspection', FOREST_LAW_ENFORCE: 'forestry-enforcement', ILLEGAL_LAND_EARLY_WARN: 'new-illegal-land-warning', STOCK_ILLEGAL_LAND_RECTIFY: 'existing-illegal-land-rectification' })[id] || '' },
  '@/utils/access-control': permissions,
  '@/utils/workspace-navigation': load(readFileSync('src/utils/workspace-navigation.ts', 'utf8')),
})
const topic = { name: 'recognition', params: { tab: 'topics' }, query: { topic: 'LAND_SUPPLY_POST_SUPERVISE' }, meta: {}, fullPath: '/recognition/topics?topic=LAND_SUPPLY_POST_SUPERVISE' }
assert.equal(await guard(topic), undefined, '自规局拥有专题分析权限时可进入供后专题')
assert.equal(await guard({ ...topic, query: { topic: 'FOREST_LAW_ENFORCE' } }), undefined, '林业执法专题可在自规局访问')
user.hasPermission = () => false
assert.equal((await guard(topic)).name, 'forbidden', '专题权限仍然生效')
user.currentUser.id='owner'
user.isActiveDepartmentAdmin=true
const monitor = {name:'workspace',params:{sceneId:'LAND_SUPPLY_POST_SUPERVISE',taskId:'12'},query:{},meta:{},fullPath:'/workspace/LAND_SUPPLY_POST_SUPERVISE/12'}
assert.equal(await guard(monitor,{name:'login',query:{}}),undefined)
assert.equal((await guard({...monitor,params:{...monitor.params,taskId:'99'}})).name,'forbidden')
user.isActiveDepartmentAdmin=false
assert.equal((await guard(monitor)).name,'forbidden')
user.hasPermission = () => true
const workspace = { name: 'workspace', params: { sceneId: 'ILLEGAL_LAND_EARLY_WARN', taskId: '1' }, query: {}, meta: {}, fullPath: '/workspace/ILLEGAL_LAND_EARLY_WARN/1' }
const todoOrigin = { name: 'task-todo', fullPath: '/tasks/todo?status=pending', query: {} }
const entry = await guard(workspace, todoOrigin)
assert.equal(entry.query.returnTo, todoOrigin.fullPath, '工作台记录实际待办入口')
assert.equal(await guard({ ...workspace, query: entry.query }, todoOrigin), undefined, '入口记录不会造成重复导航')
const nested = await guard(workspace, { name: 'workspace', fullPath: workspace.fullPath, query: entry.query })
assert.equal(nested.query.returnTo, todoOrigin.fullPath, '关联工作台保留原始入口')
for (const scene of ['LAND_SUPPLY_POST_SUPERVISE', 'LAND_RECLAMATION_SUPERVISE', 'FOREST_LAW_ENFORCE']) {
  const origin = { name: 'recognition', fullPath: `/recognition/topics?topic=${scene}&view=recognition`, query: { topic: scene, view: 'recognition' } }
  const target = { ...workspace, params: { sceneId: scene, taskId: '1' } }
  const result = await guard(target, origin)
  assert.equal(result.query.returnTo, origin.fullPath, '专题入口保留场景和子界面')
  const node = await guard({ ...target, query: { node: 'review' } }, { ...target, query: result.query })
  assert.equal(node.query.returnTo, origin.fullPath, '切换节点仍保留专题入口')
}
user.currentUser.role = 'ADMIN'
for (const scene of ['LAND_SUPPLY_POST_SUPERVISE', 'LAND_RECLAMATION_SUPERVISE']) {
  const target = { ...workspace, params: { sceneId: scene, taskId: '2727' }, fullPath: '/workspace/' + scene + '/2727' }
  const origin = { name: 'recognition', fullPath: '/recognition/topics?topic=' + scene + '&view=recognition', query: { topic: scene, view: 'recognition' } }
  const result = await guard(target, origin)
  assert.equal(result.name,'workspace')
  assert.equal(result.query.returnTo,origin.fullPath)
  assert.equal(await guard({...target,query:result.query},origin),undefined,'携带返回地址再次进入时允许通过')
  assert.equal((await guard({...target,params:{sceneId:scene}},origin)).name,'forbidden')
}
for (const scene of ['LAND_SUPPLY_INSPECTION', 'FOREST_LAW_ENFORCE', 'ILLEGAL_LAND_EARLY_WARN', 'STOCK_ILLEGAL_LAND_RECTIFY']) {
  const result = await guard({ ...workspace, params: { sceneId: scene, taskId: '1' } }, todoOrigin)
  assert.equal(result.name, 'forbidden', '系统管理员不能通过直接链接进入四个场景工作台')
}
user.currentUser.role = 'USER'
user.organizationId = 'agriculture-rural'; user.activeDeptId = '1'; user.currentUser.deptList = [{ deptId: '1', deptName: '农业农村局' }]
const denied = await guard(topic)
assert.equal(denied.name, 'forbidden'); assert.equal(denied.query.reason, 'topic-department')
assert.equal((await guard({ ...topic, query: { topic: 'FOREST_LAW_ENFORCE' } })).query.reason, 'topic-department', '林业执法专题不开放给农业农村局视角')
assert.equal(access.isNaturalResourcesTopic('ILLEGAL_LAND_EARLY_WARN'), true)
assert.equal(access.isNaturalResourcesTopic('LAND_RECLAMATION_SUPERVISE'), true)
assert.equal(access.isNaturalResourcesTopic('HIGH_STANDARD_FARMLAND'), false)
console.log('PASS: supply topic department routing and SPECIAL_ANALYSIS permission')
