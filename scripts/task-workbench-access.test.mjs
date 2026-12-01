import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'

const user = Vue.reactive({ currentUser: { id: 'u1', role: 'USER' }, activeDeptId: '2' })
const task = Vue.ref('pending')
let resolveSlow
const requests = []
const deps = {
  vue: Vue,
  '@/stores/user': { useUserStore: () => user },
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
const allowed = scope.run(() => module.exports.useTaskWorkbenchAccess(Vue.computed(() => task.value)))
const flush = async () => { for (let i = 0; i < 4; i++) { await Vue.nextTick(); await Promise.resolve() } }
await flush(); assert.equal(allowed.value, true, 'assigned user can open')
task.value = 'other'; await flush(); assert.equal(allowed.value, false, 'other user cannot open')
task.value = 'empty'; await flush(); assert.equal(allowed.value, false, 'missing workflow cannot grant access')
task.value = 'error'; await flush(); assert.equal(allowed.value, false, 'failed verification cannot grant access')
task.value = 'slow'; await flush(); task.value = 'other'; await flush(); resolveSlow({ owner: 'u1' }); await flush(); assert.equal(allowed.value, false, 'stale task response cannot grant access')
user.currentUser.role = 'ADMIN'; task.value = 'pending'; await flush(); assert.equal(allowed.value, false, 'system administrator cannot open')
assert.equal(requests.at(-1), 'other', 'administrator does not request workflow access')
scope.stop()
console.log('PASS: workbench access requires matching workflow participant and excludes system administrators')
