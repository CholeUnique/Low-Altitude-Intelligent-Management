import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync('src/utils/reclamation-monitor-status.ts', 'utf8')
const module = { exports: {} }
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(module, module.exports)
const { reclamationMonitorState: state, reclamationMonitorProgress: progress } = module.exports
const task = { taskStatus: 1, workflow: [{ key: 'review', name: '场景负责人审核', status: 'active' }] }
const nodes = [{ fetchStatus: 'PENDING' }, { fetchStatus: 'FETCHED' }]
assert.equal(state(task, nodes), 'monitoring')
assert.equal(state(task, nodes.map(() => ({ fetchStatus: 'PAUSED' }))), 'paused')
assert.equal(state({ ...task, taskStatus: 0 }, [{ fetchStatus: 'PENDING' }]), 'pending')
assert.equal(state({ ...task, taskStatus: 0 }, nodes), 'monitoring')
assert.equal(state({ ...task, taskStatus: 5 }, nodes), 'monitoring', '历史业务任务完成不能覆盖正在运行的监测节点')
assert.equal(state({ ...task, taskStatus: 5 }, [{ fetchStatus: 'PAUSED' }]), 'paused')
assert.equal(state(task, []), 'unavailable')
// 首节点表示任务已创建；监测未开始时第二个节点才显示“待执行”。
assert.deepEqual(progress(task, 'monitoring').workflow.map(step => step.name), ['任务创建', '监测中'])
assert.deepEqual(progress(task, 'paused').workflow.map(step => step.name), ['任务创建', '暂停监测'])
assert.deepEqual(progress(task, 'pending').workflow.map(step => step.name), ['任务创建', '待执行'])
assert.deepEqual(progress(task, 'pending').workflow.map(step => step.status), ['active', 'pending'])
console.log('PASS: reclamation monitor states and progress')
