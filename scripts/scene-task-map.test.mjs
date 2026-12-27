import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileScript } from '@vue/compiler-sfc'
import ts from 'typescript'
import * as Vue from 'vue'

function loadTs(path) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const m = { exports: {} }
  new Function('require', 'module', 'exports', code)(() => {}, m, m.exports)
  return m.exports
}

const calls = []
let monitorRead = async (_page, _dept, scene) => ({ records: [{ id: '2', name: '监测', sceneCode: scene }], total: 1 })

// 监测任务的范围保存在关联专题对象上；任务自身几何接口通常为空。
let taskGeometryAnyway = true
let allowEntry = true
let rangeCalls = []
let detailCalls = []
const emptyCollection = { type: 'FeatureCollection', features: [] }
const rangeGeometry = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[119.8, 32.4], [119.9, 32.4], [119.9, 32.5], [119.8, 32.4]]] }, properties: {} }],
}

const deps = {
  vue: Vue,'@/composables/useFillPage':{useFillPage(){}},
  'vue-router': { useRouter: () => ({ push: value => calls.push(value) }) },
  '@element-plus/icons-vue': {},
  '@/components/land-supervision/LandOverviewFrame.vue':{},
  '@/components/collection/CollectionBasemapControl.vue': {},
  '@/components/land-supervision/LandSceneMap.vue': {},
  '@/components/land-supervision/LandImageComparison.vue': {},
  '@/api/forestry-scopes': { listForestryScopes: async () => [] },
  '@/api/governance-task': {
    getGovernanceTaskPage: async q => ({ records: [{ id: '1', name: '执法任务', sceneCode: q.sceneCode, taskNo: 'A', taskStatus: 1, taskStatusDesc: '执行中' }], total: 1 }),
    getGovernanceTaskDetail: async id => ({ task: { sceneCode: id === '4' ? 'LAND_RECLAMATION_SUPERVISE' : '' } }),
    getGovernanceTaskGeometry: async id => (taskGeometryAnyway ? { type: 'Polygon', coordinates: [[[119.8, 32.4], [119.9, 32.4], [119.9, 32.5], [119.8, 32.4]]] } : emptyCollection),
  },
  '@/api/monitor': {
    monitorPage: (...args) => monitorRead(...args),
    monitorDetail: async id => {
      detailCalls.push(id)
      return {
        taskStatus: 0,
        taskStatusDesc: undefined,
        monitorNodes: [{ id: 'n1', nodeName: '立项前', nodeTime: '2026-01-01T10:00:00', fetchStatus: 'PENDING' }],
        topicObjectId: `range-${id}`,
      }
    },
    monitorRange: async id => { rangeCalls.push(id); return { geometry: rangeGeometry } },
  },
  '@/api/map-service': { listEnabledMapServices: async () => [] },
  '@/utils/geographic-topic': { topicRole: () => '' },
  '@/utils/land-supervision-adapter': {
    // 与真实实现一致：没有任何有效面时返回 undefined，不能返回空坐标的假几何。
    landPolygons: value => {
      if (value?.features) {
        const polygons = value.features.filter(f => f?.geometry?.coordinates?.length).map(f => f.geometry.coordinates)
        return polygons.length ? { type: 'MultiPolygon', coordinates: polygons } : undefined
      }
      return value?.coordinates ? value : undefined
    },
  },
  '@/stores/user': { useUserStore: () => ({ activeDeptId: '2' }) },
  '@/styles/land-supervision.scss': {},
}

deps['@/composables/useTaskWorkbenchAccess'] = {
  useTaskWorkbenchAccess: () => Vue.computed(() => true),
  useMonitorSceneWorkbenchAccess: () => Vue.computed(() => true),
  canManageMonitorTask: async id => allowEntry && id !== 'denied',
}
deps['@/utils/monitor-scene'] = loadTs('src/utils/monitor-scene.ts')
deps['@/utils/reclamation-monitor-status'] = loadTs('src/utils/reclamation-monitor-status.ts')

const source = readFileSync('src/views/SceneTaskMapView.vue', 'utf8')
  .replace('</script>', 'defineExpose({ tasks, error, entryError, openingTaskId, geometryWarning, choose, selected, focus, openTask, comparison, beforeId, afterId, compareChosen })\n</script>')
const code = ts.transpileModule(compileScript(parse(source).descriptor, { id: 'map-test' }).content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const mod = { exports: {} }
new Function('require', 'module', 'exports', code)(id => { if (!(id in deps)) throw Error(id); return deps[id] }, mod, mod.exports)
const component = mod.exports.default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
const settle = async (times = 15) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }

for (const [scene, id] of [['FOREST_LAW_ENFORCE', '1'], ['LAND_SUPPLY_POST_SUPERVISE', '2'], ['LAND_RECLAMATION_SUPERVISE', '2']]) {
  let vm
  const app = renderer.createApp({ render: () => Vue.h(component, { sceneCode: scene, ref: value => { vm = value } }) })
  app.mount({})
  await settle()
  assert.equal(vm.error, '')
  assert.equal(vm.tasks[0].id, id)
  assert.ok(vm.tasks[0].geometry)
  vm.choose(id)
  assert.deepEqual(vm.focus, vm.tasks[0].geometry)
  const firstFocus = vm.focus
  vm.choose(id)
  assert.notEqual(vm.focus, firstFocus, 'reselecting a task requests map zoom again')
  await vm.openTask(vm.selected)
  assert.equal(calls.at(-1).params.taskId, id)
  app.unmount()
}

assert.match(source, /<div v-for="item in visible" :key="item\.id" class="land-task-item"[\s\S]*?class="land-task-select"[\s\S]*?v-if="supply&&canEnterTasks"[\s\S]*?class="land-task-enter"[\s\S]*?进入工作台/, '监测任务把进入工作台放在每条任务信息行内')
assert.match(source, /<footer v-if="!supply">/, '复垦和供后不再在选中卡片中保留工作台按钮')
assert.match(source, /await canManageMonitorTask\(id,String\(user\.currentUser\?\.id\|\|''\),user\.currentUser\?\.role,user\.activeDeptId,scene,user\.isActiveDepartmentAdmin\)/, '点击行内入口时仍逐任务校验权限')

const pages = []
monitorRead = async page => {
  pages.push(page)
  return page === 1
    ? { records: [{ id: '3', name: '其他', sceneCode: 'LAND_RECLAMATION_SUPERVISE' }, { id: '4', name: '缺少场景', sceneCode: null }], total: 3 }
    : { records: [{ id: '2', name: '供后监测', sceneCode: 'LAND_SUPPLY_POST_SUPERVISE' }], total: 3 }
}
let mixedVm
const mixedApp = renderer.createApp({ render: () => Vue.h(component, { sceneCode: 'LAND_SUPPLY_POST_SUPERVISE', ref: value => { mixedVm = value } }) })
mixedApp.mount({})
await settle()
assert.deepEqual(pages, [1, 2])
assert.equal(mixedVm.error, '')
assert.deepEqual(mixedVm.tasks.map(t => t.id), ['2'])
assert.match(mixedVm.geometryWarning, /2 条任务/, '无场景编码的任务需根据详情确认，不得显示到错误专题')
mixedVm.choose('2'); mixedVm.compareChosen('old', 'new')
assert.equal(mixedVm.beforeId, 'old')
assert.equal(mixedVm.afterId, 'new')
mixedApp.unmount()

// 关键回归：监测任务列表既不返回 topicObjectId 也不返回状态，二者都要从监测详情取，
// 再用详情里的 topicObjectId 回退读取范围；否则明明有范围也显示“暂无任务范围 / 状态未返回”。
taskGeometryAnyway = false
rangeCalls = []
detailCalls = []
monitorRead = async (_page, _dept, scene) => ({ records: [{ id: '9', name: '复垦测试2', sceneCode: scene, taskNo: 'RECL-1' }], total: 1 })
let fallbackVm
const fallbackApp = renderer.createApp({ render: () => Vue.h(component, { sceneCode: 'LAND_RECLAMATION_SUPERVISE', ref: value => { fallbackVm = value } }) })
fallbackApp.mount({})
await settle(20)
assert.equal(fallbackVm.error, '')
assert.deepEqual(rangeCalls, ['range-9'], '列表不带 topicObjectId 时也必须用详情里的关联对象读取监测范围')
assert.ok(fallbackVm.tasks[0].geometry, '有监测范围的任务必须显示范围')
assert.equal(fallbackVm.tasks[0].geometryError, undefined, '回退成功后不应再报范围错误')
assert.deepEqual(detailCalls, ['9'], '列表未返回状态与关联对象时读取监测详情补齐')
assert.equal(fallbackVm.tasks[0].statusName, '待执行', '状态由监测详情换算，不得停留在“状态未返回”')
assert.equal(fallbackVm.tasks[0].topicObjectId, 'range-9', '关联对象由监测详情回填')
fallbackVm.choose('9')
assert.ok(fallbackVm.focus, '选中后应能定位到回退得到的范围')
allowEntry = false
const beforeDenied = calls.length
await fallbackVm.openTask(fallbackVm.tasks[0])
assert.equal(calls.length, beforeDenied, '入口复核不通过时不能进入工作台')
assert.match(fallbackVm.entryError, /无权进入/)
allowEntry = true
await fallbackVm.openTask(fallbackVm.tasks[0])
assert.equal(calls.at(-1).params.taskId, '9', '入口复核通过后进入对应任务的工作台')
fallbackApp.unmount()

console.log('PASS: forestry and supply scene task maps load ranges and open the selected workbench')
console.log('PASS: supply monitor tasks fall back to the linked range object and monitoring status')
