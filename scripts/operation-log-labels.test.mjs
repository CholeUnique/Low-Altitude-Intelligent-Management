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
// 操作日志里实际出现过的未映射编码：区域重算与图斑几何模块。
assert.equal(operationLabel({ operateType: 'REGION_RECALC' }), '行政区重算')
assert.equal(moduleLabel({ module: 'BIZ_GEOMETRY' }), '图斑几何')
assert.equal(moduleLabel({ module: 'SYS_OPER_LOG' }), '操作日志')
assert.equal(operationLabel({ operateType: 'SPOT_UPLOAD' }), '上传识别图斑')
assert.equal(operationLabel({ operateType: 'MONITOR_FETCH' }), '拉取监测影像')
assert.equal(operationLabel({ operateType: 'TOPIC_AUDIT' }), '审核专题对象')
assert.equal(operationLabel({ operateType: 'TICKET_REPLY' }), '回复需求工单')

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
assert.equal((panel.match(/<el-select/g) || []).length, 4, '操作日志四个筛选均为下拉框')
assert.equal((panel.match(/class="system-select"/g) || []).length, 4, '四个筛选下拉统一使用公共样式')
assert.doesNotMatch(panel, /<el-select[^>]*:empty-values=/, '清空值必须继续显示为占位提示，不能渲染成空白下拉')
assert.match(panel, /#app \.logs-filters :deep\(\.el-select\.system-select\)\{flex:1 1 135px;width:auto;min-width:110px\}/, '筛选下拉保持一行自适应宽度，不能各占整行')
assert.equal((panel.match(/fit-input-width/g) || []).length, 4, '筛选下拉的弹层宽度与输入框一致')
assert.match(panel, /#app \.logs-filters :deep\(\.el-select__selected-item\)\{display:flex;min-width:0;align-items:center;line-height:22px\}/, '已选内容与筛选项垂直居中')
assert.match(panel, /#app \.logs-filters :deep\(\.el-select__input\)\{min-height:0;height:22px;line-height:22px;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;outline:none\}/, '下拉内部搜索输入不能出现额外边框或椭圆轮廓')
assert.match(readFileSync('src/styles/system/_resources.scss', 'utf8'), /:is\(input, select\):not\(\.el-select__input, \.el-input__inner\)/, '筛选栏的输入框样式不能误作用于下拉内部 input')
assert.match(readFileSync('src/styles/system/_controls.scss', 'utf8'), /#app \.logs-filters :is\(\.el-select__input, \.el-select__input-wrapper, \.el-select__selection\) \{\s*outline: none !important;/, '下拉内部 input、包装层和选中区都不能出现聚焦轮廓')

console.log('PASS: operation log module and operation codes are translated consistently')
