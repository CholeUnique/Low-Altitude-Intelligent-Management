import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'

const user = Vue.reactive({ currentUser: { id: 'u1', role: 'USER' }, activeDeptId: '2' })
const task = Vue.ref('pending')
let resolveSlow
const requests = []
let owner='u1', taskDept='2', taskScene='LAND_RECLAMATION_SUPERVISE', failAssignees=false
const scene=Vue.ref(undefined)
const deps = {
  vue: Vue,
  '@/api/governance-task': { getGovernanceTaskDetail: async id => ({task:{id,deptId:taskDept,sceneCode:taskScene}}) },
  '@/api/scene': { getBizSceneAssignees: async deptId => { if(failAssignees) throw new Error('denied'); return [{sceneCode:taskScene,deptId,assigneeId:owner}] } },
  '@/stores/user': { useUserStore: () => user },
  '@/utils/monitor-scene': (() => {
    const code = ts.transpileModule(readFileSync('src/utils/monitor-scene.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
    const m = { exports: {} }
    new Function('require', 'module', 'exports', code)(() => {}, m, m.exports)
    return m.exports
  })(),
  '@/api/task-workflow': { getTaskWorkflow: id => {
    requests.push(id)
    if (id === 'slow') return new Promise(resolve => { resolveSlow = resolve })
    if (id === 'error') return Promise.reject(new Error('denied'))
    return Promise.resolve(id === 'empty' ? undefined : { owner: id === 'other' ? 'u2' : 'u1' })
  } },
  '@/utils/task-workflow-state': { myTaskWorkState: (flow, id) => flow?.owner === id ? 'pending' : undefined },
}
const module = { exports: {} }
const code = ts.transpileModule(readFileSync('src/composables/useTaskWorkbenchAccess.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
new Function('require', 'module', 'exports', code)(id => deps[id], module, module.exports)
const scope = Vue.effectScope()
const allowed = scope.run(() => module.exports.useTaskWorkbenchAccess(Vue.computed(() => task.value), Vue.computed(() => scene.value)))
const flush = async () => { for (let i = 0; i < 4; i++) { await Vue.nextTick(); await Promise.resolve() } }
await flush(); assert.equal(allowed.value, true, 'assigned user can open')
task.value = 'other'; await flush(); assert.equal(allowed.value, false, 'other user cannot open')
task.value = 'empty'; await flush(); assert.equal(allowed.value, false, 'missing workflow cannot grant access')
task.value = 'error'; await flush(); assert.equal(allowed.value, false, 'failed verification cannot grant access')
task.value = 'slow'; await flush(); task.value = 'other'; await flush(); resolveSlow({ owner: 'u1' }); await flush(); assert.equal(allowed.value, false, 'stale task response cannot grant access')
user.currentUser.role = 'ADMIN'; task.value = 'pending'; await flush(); assert.equal(allowed.value, false, 'system administrator cannot open')
assert.equal(requests.at(-1), 'other', 'administrator does not request workflow access')
user.currentUser.role='USER';scene.value='LAND_RECLAMATION_SUPERVISE';task.value='monitor';await flush();assert.equal(allowed.value,true,'当前部门复垦负责人允许进入无工作流任务')
owner='u2';task.value='monitor-other';await flush();assert.equal(allowed.value,false,'非负责人不能进入')
owner='u1';taskDept='3';task.value='monitor-cross-dept';await flush();assert.equal(allowed.value,false,'其他部门的任务不能进入')
taskDept='2';taskScene='FOREST_LAW_ENFORCE';task.value='monitor-wrong-scene';await flush();assert.equal(allowed.value,false,'场景不匹配时不能进入')
taskScene='LAND_RECLAMATION_SUPERVISE';failAssignees=true;task.value='monitor-error';await flush();assert.equal(allowed.value,false,'负责人核验失败不得放行')
user.currentUser.role='ADMIN';await flush();assert.equal(allowed.value,true,'系统管理员可进入复垦工作台')
taskScene='FOREST_LAW_ENFORCE';task.value='wrong-admin';await flush();assert.equal(allowed.value,false,'管理员也要匹配任务场景')
taskScene='LAND_RECLAMATION_SUPERVISE';user.currentUser.role='USER';user.isActiveDepartmentAdmin=true;await flush()
assert.equal(allowed.value,true,'本部门管理员即使未配置负责人也可进入复垦工作台')
user.activeDeptId='3';await flush();assert.equal(allowed.value,false,'部门管理员不可跨部门')
user.activeDeptId='2';await flush();assert.equal(allowed.value,true)
user.isActiveDepartmentAdmin=false;await flush();assert.equal(allowed.value,false,'权限被撤销后立即失效')
failAssignees=false
// 供后与复垦使用同一套监测权限规则，只有场景编码不同。
scene.value='LAND_SUPPLY_POST_SUPERVISE'
taskScene='LAND_SUPPLY_POST_SUPERVISE';owner='u1';task.value='supply-monitor';await flush();assert.equal(allowed.value,true,'当前部门供后负责人允许进入无工作流监测任务')
taskScene='LAND_SUPPLY_POST_SUPERVISE';owner='u2';task.value='supply-monitor-other';await flush();assert.equal(allowed.value,false,'供后非负责人不能进入')
taskScene='LAND_SUPPLY_POST_SUPERVISE';owner='u1';taskDept='3';task.value='supply-cross-dept';await flush();assert.equal(allowed.value,false,'供后其他部门任务不能进入')
user.isActiveDepartmentAdmin=true;await flush();assert.equal(allowed.value,false,'供后部门管理员不能跨部门')
taskDept='2';owner='u2';task.value='supply-admin';await flush();assert.equal(allowed.value,true,'供后所属部门管理员可进入')
user.isActiveDepartmentAdmin=false;user.currentUser.role='ADMIN';await flush();assert.equal(allowed.value,true,'供后系统管理员可进入')
scope.stop()

// 监测专题总览的任务行入口按部门和场景判定一次，点击时再逐任务复核。
const entryScope=Vue.effectScope()
const entryScene=Vue.ref('LAND_RECLAMATION_SUPERVISE')
user.currentUser.role='USER';user.isActiveDepartmentAdmin=false;user.activeDeptId='2';taskScene='LAND_RECLAMATION_SUPERVISE';taskDept='2';owner='u1'
const entryAllowed=entryScope.run(()=>module.exports.useMonitorSceneWorkbenchAccess(Vue.computed(()=>entryScene.value)))
await flush();assert.equal(entryAllowed.value,true,'当前部门复垦负责人应看到每条任务的工作台入口')
owner='u2';entryScene.value='LAND_SUPPLY_POST_SUPERVISE';taskScene='LAND_SUPPLY_POST_SUPERVISE';await flush();assert.equal(entryAllowed.value,false,'非负责人不显示任务入口')
owner='u1';entryScene.value='LAND_RECLAMATION_SUPERVISE';taskScene='LAND_RECLAMATION_SUPERVISE';await flush();assert.equal(entryAllowed.value,true,'供后与复垦共用同一套入口判定')
entryScene.value='FOREST_LAW_ENFORCE';await flush();assert.equal(entryAllowed.value,false,'非监测场景不使用监测入口权限')
user.currentUser.role='ADMIN';entryScene.value='LAND_RECLAMATION_SUPERVISE';await flush();assert.equal(entryAllowed.value,true,'系统管理员可使用监测任务入口')
user.currentUser.role='USER';user.isActiveDepartmentAdmin=true;await flush();assert.equal(entryAllowed.value,true,'所属部门管理员可使用监测任务入口')
user.isActiveDepartmentAdmin=false;user.activeDeptId='';await flush();assert.equal(entryAllowed.value,false,'没有部门归属的普通账号不能使用监测入口')
entryScope.stop()
console.log('PASS: workflow participation, scoped reclamation administrator access and monitor row entry permission')
