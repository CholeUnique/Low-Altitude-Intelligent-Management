import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(path, deps) {
  const output = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', output)(id => { if (!(id in deps)) throw new Error(id); return deps[id] }, module, module.exports)
  return module.exports
}
const tasks = [
  { id: '1', taskNo: 'legacy', name: '旧流程', sceneCode: 'LAND_SUPPLY_POST_SUPERVISE' },
  { id: '2', taskNo: 'monitor', name: '监测', sceneCode: 'LAND_SUPPLY_POST_SUPERVISE' },
  { id: '3', taskNo: 'forest', name: '林业', sceneCode: 'FOREST_LAW_ENFORCE' },
]
const node = id => ({ id: `node-${id}`, bizTaskId: id, status: 'PROCESSING', assigneeId: 'user' })
const api = load('src/api/my-workflow-tasks.ts', {
  './governance-task': { getMyTodoTaskPage: async () => ({ records: [], total: 0 }), getGovernanceTaskPage: async () => ({ records: tasks, total: tasks.length }), getGovernanceTaskDetail: async id => ({ task: tasks.find(t => t.id === id) }) },
  './task-workflow': { getWorkflowTodos: async () => [node('1'), node('3')], getTaskWorkflow: async id => id === '2' ? undefined : ({ status: 'RUNNING', currentNode: node(id), timeline: [node(id)] }) },
  './pagination': load('src/api/pagination.ts', {}),
  '@/utils/task-workflow-state': { myTaskWorkState: flow => flow ? 'pending' : undefined },
  './scene': { getBizSceneAssignees: async () => [{ sceneCode: 'LAND_SUPPLY_POST_SUPERVISE', assigneeId: 'user', deptId: '2' }] },
  '@/utils/task-list-workflow': { projectTaskListWorkflow: task => task },
  '@/workspace/config/registry': { resolveWorkspaceSceneId: code => code === 'LAND_SUPPLY_POST_SUPERVISE' ? 'land-supply-inspection' : 'forestry-enforcement' },
})
const result = await api.getMyWorkflowTasks('user', '2')
assert.equal(result.records.find(t => t.id === '1')?.myWorkState, 'legacy')
assert.equal(result.records.find(t => t.id === '2'), undefined, '无流程监测任务不出现在人工待办')
assert.equal(result.records.find(t => t.id === '3')?.myWorkState, 'pending', '其他场景待办保持不变')
assert.deepEqual(result.warnings, [])
console.log('PASS: supply monitoring is separated from manual workflow todos')
