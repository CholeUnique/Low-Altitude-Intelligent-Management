import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'

function load(source, deps) {
  const module = { exports: {} }
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  new Function('require', 'module', 'exports', js)(id => { assert.ok(id in deps, id); return deps[id] }, module, module.exports)
  return module.exports
}
const user = Vue.reactive({ currentUser: { id: 'u1' } })
const dispatcher = { id: 'dispatch', nodeKey: 'SECTION_DISPATCH', status: 'COMPLETED', assigneeId: 'u2' }
const current = { id: 'n1', nodeKey: 'FIELD_COLLECT', status: 'PROCESSING', assigneeId: 'u1', prevNodeInstId: 'dispatch', files: [] }
const flow = Vue.ref({ currentNode: current, timeline: [dispatcher, current] })
const selectedNode = Vue.ref(current)
const spot = { id: 's1', title: '图斑一', boundaryGeoJson: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[119,32],[121,32],[121,34],[119,32]]] } }] } }
const abnormals = Vue.ref([spot])
const uploads = []; let submitted; let allow = true
const deps = {
  vue: Vue,
  '@/workspace-components/shared/use-backend-task': { useBackendTaskData: () => ({ task: Vue.ref({ name: '测试' }), flow, selectedNode, abnormals, logs: Vue.ref([]), loading: Vue.ref(false), errors: Vue.ref([]), load: async () => { current.files = uploads.map((_, index) => ({ id: `f${index+1}`, fileName: '航拍.jpg' })) } }) },
  '@/api/task-workflow': { getTaskWorkflow: async () => allow ? flow.value : { currentNode: { ...current, assigneeId: 'other' } }, uploadWorkflowFiles: async (nodeId, files) => uploads.push({ nodeId, files }), submitWorkflowNode: async data => { submitted = data } },
  '@/utils/task-workflow-state': { canOperateWorkflowNode: (node, id) => node?.status === 'PROCESSING' && node.assigneeId === id },
  '@/utils/geometry-location': load(readFileSync('src/utils/geometry-location.ts', 'utf8'), {}),
  '@/api/workbench-users': { getWorkbenchUsers: async () => ({ users: [{ id: 'u2', deptId: '2', username: 'handler' }] }) },
  '@/utils/forestry-workflow': { forestrySectionDispatcher: value => value?.timeline?.find(node => node.nodeKey === 'SECTION_DISPATCH'), forestryFieldForAudit: () => undefined },
  '@/stores/user': { useUserStore: () => user },
  ...Object.fromEntries(['@/workspace-components/shared/WorkflowAssigneePicker.vue','@/workspace-components/shared/WorkbenchRequiredMark.vue','@/workspace-components/shared/DeadlinePicker.vue','@/components/task-center/TaskHistory.vue','@/workspace-components/non-grain/UavReviewPhotoPicker.vue','@/workspace-components/spot-identification/SpotDateTimePicker.vue','./ForestryFieldMaterials.vue'].map(id => [id, {}])),
}
const source = readFileSync('src/workspace-components/forestry/ForestryWorkflowPanel.vue', 'utf8').replace('</script>', 'defineExpose({ spotCenter, openMediaMatch, useMatchedPhoto, pendingMatch, matchError, submit, recipient, description, checker, checkTime, spotResults })\n</script>')
const component = load(compileScript(parse(source).descriptor, { id: 'forestry-photo-test' }).content, deps).default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
let vm; const app = renderer.createApp({ render: () => Vue.h(component, { taskId: 'task1', nodeKey: 'FIELD_COLLECT', ref: value => { vm = value } }) })
app.mount({}); await Vue.nextTick(); await Promise.resolve(); await Vue.nextTick()
assert.deepEqual(vm.spotCenter(spot), { longitude: 120, latitude: 33 })
assert.equal(vm.spotCenter({ id: 's2', title: '无位置' }), undefined)
vm.openMediaMatch(spot); assert.equal(vm.pendingMatch.spotId, 's1')
const file = new File(['photo'], '航拍.jpg', { type: 'image/jpeg' })
allow = false; await vm.useMatchedPhoto({ file, match: { mediaId: 'm1' } }); assert.equal(uploads.length, 0); assert.match(vm.matchError, /节点已变化/)
allow = true; await vm.useMatchedPhoto({ file, match: { mediaId: 'm1' } }); await Vue.nextTick()
assert.equal(uploads.length, 1); assert.equal(uploads[0].nodeId, 'n1'); assert.equal(vm.pendingMatch, undefined)
vm.recipient = { id: 'u2', deptId: '2', username: 'handler' }; vm.description = '现场情况'; vm.checker = '核查人'; vm.checkTime = '2026-12-01'
vm.spotResults = [{ abnormalId: 's1', conclusion: 'CONFIRMED', remark: '现场说明' }]
globalThis.window = { dispatchEvent() {} }
await vm.submit(); assert.deepEqual(submitted.resultData.attachment, ['f1'], 'uploaded photo is submitted as node evidence'); assert.equal(submitted.targetAssigneeId, 'u2', '审核人使用科室派发办理人')
app.unmount()
console.log('PASS: forestry photo matching uses plot location, checks node permissions and submits uploaded evidence')
