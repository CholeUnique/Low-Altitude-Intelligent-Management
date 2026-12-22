import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function load(path) {
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(() => {}, module, module.exports)
  return module.exports
}

const labels = load('src/utils/operation-log-labels.ts')
const moduleLabel = labels.operationLogModuleLabel
const operationLabel = labels.operationLogOperationLabel

// 截图里的两个漏翻译：模块 BIZ_ABNORMAL、操作 SPOT_COMPARE。
assert.equal(moduleLabel({ module: 'BIZ_ABNORMAL' }), '图斑管理')
assert.equal(operationLabel({ operateType: 'SPOT_COMPARE' }), '图斑对比分析')

// 之前加入的总状态与其它常见模块/操作。
assert.equal(operationLabel({ operateType: 'MASTER_STATUS' }), '总状态启停')
assert.equal(operationLabel({ operateType: 'SET_DEPT_ADMIN' }), '设置部门管理员')
assert.equal(operationLabel({ operateType: 'REGION_CLIP' }), '行政区裁切')
assert.equal(operationLabel({ operateType: 'BATCH_DELETE' }), '批量删除')
assert.equal(operationLabel({ operateType: 'FORCE_STATUS' }), '强制变更任务状态')
assert.equal(operationLabel({ operateType: 'TASK_DELETE' }), '删除任务')
assert.equal(operationLabel({ operateType: 'RESULT_UPLOAD' }), '上传成果')
assert.equal(operationLabel({ operateType: 'ABNORMAL_UPDATE' }), '更新图斑边界')
assert.equal(moduleLabel({ module: 'BIZ_TASK' }), '任务管理')
assert.equal(moduleLabel({ module: 'SPATIAL_ANALYSIS' }), '空间分析')
assert.equal(moduleLabel({ module: 'MAP_SERVICE' }), '地图服务')
assert.equal(moduleLabel({ module: 'METADATA' }), '元数据管理')

// 带模块前缀的操作编码会翻译成“模块 · 操作”。
assert.equal(operationLabel({ operateType: 'MAP_SERVICE_MASTER_STATUS' }), '地图服务 · 总状态启停')

// 后端返回中文说明时优先使用；若只返回全大写编码则不被绕过字典。
assert.equal(operationLabel({ operateType: 'SPOT_COMPARE', operateTypeDesc: '图斑对比' }), '图斑对比')
assert.equal(operationLabel({ operateType: 'SPOT_COMPARE', operateTypeDesc: 'SPOT_COMPARE' }), '图斑对比分析')
assert.equal(moduleLabel({ module: 'BIZ_ABNORMAL', moduleDesc: '图斑管理' }), '图斑管理')
assert.equal(moduleLabel({ module: 'BIZ_ABNORMAL', moduleDesc: 'BIZ_ABNORMAL' }), '图斑管理')

// 组合编码可按词段翻译。
assert.equal(operationLabel({ operateType: 'TASK_CANCEL' }), '取消任务')
assert.equal(operationLabel({ operateType: 'WORKFLOW_FILE_UPLOAD' }), '上传节点附件')
assert.equal(operationLabel({ operateType: 'PAUSE' }), '暂停')
assert.equal(operationLabel({ operateType: 'RESUME' }), '恢复')

// 空值兜底。
assert.equal(operationLabel({}), '—')
assert.equal(moduleLabel({}), '—')
assert.equal(operationLabel({ operateType: 'UNKNOWN_SOMETHING' }), 'UNKNOWN_SOMETHING', '真正未知的编码保留原值，便于继续补字典')

// 操作日志面板已改为复用统一字典，不再各自维护一份翻译。
const panel = readFileSync('src/components/OperationLogPanel.vue', 'utf8')
assert.match(panel, /operationLogModuleLabel/, '面板需复用统一模块翻译')
assert.match(panel, /operationLogOperationLabel/, '面板需复用统一操作类型翻译')
assert.doesNotMatch(panel, /const operationNames/, '面板内不应再保留第二份操作字典')
assert.doesNotMatch(panel, /logs-options-hint/, '旧的占位加载提示已移除')
assert.match(panel, /<Transition name="logs-options-toast">\s*<div v-if="optionsLoading" class="logs-options-toast" role="status">/, '筛选选项加载提示改为小弹窗条')
assert.match(panel, /\.logs-options-toast\{position:fixed;/, '加载提示不占布局空间，而是浮在页面上的小弹窗')
assert.match(panel, /\.logs-options-toast\{[^}]*pointer-events:none/, '加载中的提示条不应阻挡下方筛选与表格操作')

console.log('PASS: operation log module and operation codes are translated consistently')
