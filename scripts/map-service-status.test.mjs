import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

/**
 * 地图服务两级状态：
 * - status（首页展示开关）只影响首页/列表展示，不拦截业务调用；
 * - masterStatus（总状态）停用后所有业务下拉与业务接口都不可见，仅后台管理可见。
 *
 * 本测试锁住两件事：两个接口各自独立调用；业务侧下拉只接受总启用的服务。
 */
function loadTs(path, deps = {}) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const m = { exports: {} }
  new Function('require', 'module', 'exports', code)(id => {
    if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`)
    return deps[id]
  }, m, m.exports)
  return m.exports
}

const calls = []
let services = []
const apiClient = {
  defaults: { baseURL: '/api' },
  post: async (path, body) => { calls.push({ path, body }); return path === '/v1/map/service/list' ? services : undefined },
}
const api = loadTs('src/api/map-service.ts', {
  './client': { apiClient, isMockMode: () => false },
})

// ---- 接口契约：两个状态接口互相独立 ----
assert.equal(typeof api.updateMapServiceMasterStatus, 'function', '需提供总状态接口封装')

await api.updateMapServiceStatus('7', 0)
assert.deepEqual(calls.at(-1), { path: '/v1/map/service/status', body: { id: '7', status: 0 } }, '首页展示开关走 /status')

await api.updateMapServiceMasterStatus('7', 0)
assert.deepEqual(calls.at(-1), { path: '/v1/map/service/master/status', body: { id: '7', status: 0 } }, '总状态走 /master/status')

await api.updateMapServiceMasterStatus('8', 1)
assert.deepEqual(calls.at(-1), { path: '/v1/map/service/master/status', body: { id: '8', status: 1 } }, '总状态可重新启用')

// ---- 业务下拉过滤：总停用的服务必须消失 ----
const base = { serviceUrl: 'https://example.test/MapServer', type: 'ARCGIS_MAPSERVER', status: 1 }
services = [
  { ...base, id: '1', name: '正常影像', status: 1, masterStatus: 1 },
  { ...base, id: '2', name: '首页隐藏但总启用', status: 0, masterStatus: 1 },
  { ...base, id: '3', name: '总停用', status: 1, masterStatus: 0 },
  { ...base, id: '4', name: '总停用且首页隐藏', status: 0, masterStatus: 0 },
  { ...base, id: '5', name: '旧后端未返回总状态', status: 1 },
]

const enabled = await api.listEnabledMapServices('2')
assert.deepEqual(enabled.map(i => i.id), ['1', '5'],
  '首页下拉只保留首页展示且总启用的服务；缺 masterStatus 的旧数据按启用兼容')

const analysis = await api.listAnalysisMapServices('2')
assert.deepEqual(analysis.map(i => i.id).sort(), ['1', '2', '5'],
  '智能研判保留首页隐藏的总启用服务，但排除总停用')

assert.equal(api.isMapServiceEnabled({ masterStatus: 1 }), true)
assert.equal(api.isMapServiceEnabled({ masterStatus: 0 }), false)
assert.equal(api.isMapServiceEnabled({}), true, '缺失总状态视为启用，兼容旧后端')
assert.equal(api.isMapServiceEnabled({ masterStatus: null }), true)

// ---- 后台管理列表必须能看到总停用服务（不然无法重新启用）----
await api.listMapServices({ deptId: '2', masterStatus: 0 })
assert.equal(calls.at(-1).body.masterStatus, 0, '管理列表可按总状态筛选')
services = [{ ...base, id: '3', name: '总停用', masterStatus: 0 }]
const adminList = await api.listMapServices({ deptId: '2' })
assert.deepEqual(adminList.map(i => i.id), ['3'], '管理列表不过滤总停用，保证可重新启用')

// ---- 管理页接线 ----
const panel = readFileSync('src/components/MapServiceManagementPanel.vue', 'utf8')
assert.match(panel, /updateMapServiceMasterStatus/, '管理页需调用总状态接口')
assert.match(panel, /toggleMasterStatus/, '管理页需提供总状态操作')
assert.match(panel, /masterStatus: filters\.masterStatus === '' \? undefined : filters\.masterStatus/, '筛选需把总状态下发到列表接口')
assert.match(panel, /全部总状态/, '需有总状态筛选下拉')
assert.match(panel, /masterDisabledCount/, '统计需区分总停用数量')
// 两个操作不能混淆：首页隐藏不得提示“业务下拉不可见”。
assert.match(panel, /从首页隐藏后，该服务不再出现在首页图层管理中/, '首页隐藏的确认文案要说清不影响业务')
assert.match(panel, /总停用后，该服务将从区划树、空间分析/, '总停用的确认文案要说清业务影响')

console.log('PASS: map service home visibility and master status are separate, and业务下拉只显示总启用服务')
