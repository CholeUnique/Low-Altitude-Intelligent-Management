import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(path, deps = {}) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(id => { if (!(id in deps)) throw new Error(id); return deps[id] }, module, module.exports)
  return module.exports
}
const calls = []
let response = async (_url, q) => ({ records: q.pageNum === 1 ? [{ id: 1365, username: 'member', deptId: 2, role: 'USER', isDeptAdmin: false }] : [{ id: '9007199254740993', username: 'manager', deptId: '2', role: 'USER', isDeptAdmin: true }], total: 2 })
const api = load('src/api/workbench-users.ts', {
  './client': { apiClient: { post: async (url, q) => { calls.push({ url, ...q }); return response(url, q) } } },
  './pagination': load('src/api/pagination.ts'),
})
const actor = { id: 'self', username: 'self', role: 'USER', deptList: [{ deptId: '2', deptName: '自规局' }] }
let result = await api.getWorkbenchUsers('1', actor, '2')
assert.deepEqual(calls.map(c => [c.url, c.deptId, c.pageNum, c.pageSize]), [['/v1/workflow/assignee/options', '2', 1, 200], ['/v1/workflow/assignee/options', '2', 2, 200]])
assert.deepEqual(result.users.map(x => x.id), ['1365', '9007199254740993'])
assert.equal(result.users[0].deptId, '2'); assert.equal(result.users[0].deptName, '自规局')
assert.equal(result.users[1].isDeptAdmin, true)
calls.length = 0
await api.getWorkbenchUsers('2', { ...actor, role: 'ADMIN' }, undefined)
assert.equal(calls[0].deptId, '2', '管理员全部部门视角使用任务部门')
await assert.rejects(() => api.getWorkbenchUsers('2', actor, undefined), /当前部门/)
response = async () => { throw new Error('接口无权访问') }
await assert.rejects(() => api.getWorkbenchUsers('2', actor, '2'), /接口无权访问/)
response = async () => ({ records: [{ id: 1, username: 'invalid' }], total: 1 })
await assert.rejects(() => api.getWorkbenchUsers('2', actor, '2'), /部门 ID/)
console.log('PASS: backend workflow candidates, pagination, department scope and errors')
