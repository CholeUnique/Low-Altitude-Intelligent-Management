import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

/**
 * 供后专题与复垦专题必须“一套流程、两个数据对象”。
 * 本测试锁住：所有监测相关的分支都走统一判定，不允许再出现只认复垦的硬编码。
 */
const center = readFileSync('src/views/RecognitionCenterView.vue', 'utf8')
const map = readFileSync('src/views/SceneTaskMapView.vue', 'utf8')
assert.doesNotMatch(center, /SupplyMonitorTopic|@monitor=|view\s*===\s*['"]monitor['"]/)
assert.doesNotMatch(map, /emit\(['"]monitor['"]\)|>监测任务<\/button>/)
assert.match(map, /land-task-panel[\s\S]*监测任务/)

const files = [
  'src/views/WorkspaceView.vue',
  'src/views/TaskDetailView.vue',
  'src/views/TaskListsView.vue',
  'src/views/SceneTaskMapView.vue',
  'src/components/AdminResourceManagementPanel.vue',
  'src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue',
  'src/composables/useTaskWorkbenchAccess.ts',
  'src/workspace-components/spot-identification/SpotIdentificationPanel.vue',
  'src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue',
]

for (const file of files) {
  const source = readFileSync(file, 'utf8')
  const offending = source
    .split('\n')
    .map((line, index) => ({ line, index }))
    // 允许出现在类型注释、类型导入与 scene 常量定义里；不允许用作分支判断。
    .filter(({ line }) => /LAND_RECLAMATION_SUPERVISE/.test(line))
    .filter(({ line }) => /(?:===|!==)\s*['"]LAND_RECLAMATION_SUPERVISE['"]|['"]LAND_RECLAMATION_SUPERVISE['"]\s*(?:===|!==)/.test(line))
  assert.equal(offending.length, 0, `${file} 仍在用硬编码复垦编码做场景分支：\n${offending.map(item => `${item.index + 1}: ${item.line.trim()}`).join('\n')}`)
}

// 统一判定工具必须覆盖两个监测场景。
const sceneModule = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/monitor-scene.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(() => {}, sceneModule, sceneModule.exports)
const { isMonitorScene, monitorSceneName, monitorWorkbenchTitle, MONITOR_SCENE_CODES } = sceneModule.exports

assert.deepEqual([...MONITOR_SCENE_CODES], ['LAND_RECLAMATION_SUPERVISE', 'LAND_SUPPLY_POST_SUPERVISE'])
for (const code of MONITOR_SCENE_CODES) {
  assert.equal(isMonitorScene(code), true, `${code} 必须被识别为监测场景`)
  assert.equal(isMonitorScene(code.toLowerCase()), true, '小写编码同样识别')
  assert.ok(monitorSceneName(code), `${code} 必须有场景名称`)
  assert.ok(monitorWorkbenchTitle(code), `${code} 必须有工作台标题`)
}
assert.equal(isMonitorScene('FOREST_LAW_ENFORCE'), false, '非监测场景不能被误认')
assert.equal(isMonitorScene(undefined), false)
assert.equal(monitorSceneName('UNKNOWN'), '', '未知编码不猜测名称')

// 两个专题的名称必须各自正确，不能互换。
assert.equal(monitorSceneName('LAND_RECLAMATION_SUPERVISE'), '土地复垦全流程监管')
assert.equal(monitorSceneName('LAND_SUPPLY_POST_SUPERVISE'), '土地供后巡查与履约分析')

// 场景注册：两个监测场景必须映射到各自独立的场景配置。
const registry = readFileSync('src/workspace/config/registry.ts', 'utf8')
assert.match(registry, /LAND_RECLAMATION_SUPERVISE:\s*'land-reclamation'/, '复垦必须映射到复垦场景配置')
assert.match(registry, /LAND_SUPPLY_POST_SUPERVISE:\s*'land-supply-inspection'/, '供后必须映射到供后场景配置')
assert.match(registry, /landReclamationConfig\.sceneId\]:\s*landReclamationConfig/, '复垦场景配置需注册')
const reclamationConfig = readFileSync('src/workspace/config/land-reclamation.ts', 'utf8')
const supplyConfig = readFileSync('src/workspace/config/land-supply-inspection.ts', 'utf8')
assert.match(reclamationConfig, /'土地复垦全流程监管'/, '复垦配置名称正确')
assert.match(supplyConfig, /'土地供后巡查与履约分析'/, '供后配置名称正确')
assert.doesNotMatch(reclamationConfig, /土地供后巡查与履约分析/, '复垦配置不能使用供后名称')
assert.doesNotMatch(supplyConfig, /土地复垦全流程监管/, '供后配置不能使用复垦名称')

// 监测接口按传入 sceneCode 请求，两个场景共用同一套接口契约。
const api = readFileSync('src/api/monitor.ts', 'utf8')
for (const path of ['/v1/biz/monitor/task/page', '/v1/biz/monitor/task/create', '/v1/biz/monitor/task/detail/', '/v1/biz/monitor/task/update-nodes', '/v1/biz/monitor/task/status', '/v1/biz/monitor/task/delete', '/v1/biz/monitor/task/']) {
  assert.ok(api.includes(path), `监测接口缺少 ${path}`)
}
assert.doesNotMatch(api, /=== 'LAND_RECLAMATION_SUPERVISE'/, '监测 API 层不得对复垦单独分支')

// 权限：两种监测场景共用同一个负责人校验函数。
const access = readFileSync('src/composables/useTaskWorkbenchAccess.ts', 'utf8')
assert.match(access, /export async function canManageMonitorTask\([^)]*sceneCode: string[^)]*\)/, '需提供通用的监测负责人校验')
assert.match(access, /isMonitorScene\(scene\)/, '监测权限判定需走统一入口')

console.log('PASS: land supply reuses the exact reclamation monitoring flow, differing only in the supervised object')
