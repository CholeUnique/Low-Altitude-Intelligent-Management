import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const normalize = value => value.replace(/\r\n/g, '\n')
const general = normalize(readFileSync('src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue', 'utf8'))
const scene = normalize(readFileSync('src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'utf8'))
const theme = normalize(readFileSync('src/styles/system/_operations.scss', 'utf8'))

// 核查任务研判：详情面板跨两行拉高，多期影像/变化分析只留在中间列，因此横向缩短。
assert.match(general, /\.analysis \{\n  grid-column: 2;\n  grid-row: 2;\n\}/, '多期影像/变化分析面板只占中间一列')
assert.doesNotMatch(general, /\.analysis \{\n  grid-column: 2 \/ 4;/, '多期影像/变化分析面板不再横跨右侧详情列')
assert.match(general, /\.right-column \{\n  grid-column: 3;\n  grid-row: 1 \/ 3;\n\}/, '异常图斑详细信息列跨上下两行')
assert.match(general, /\.right-column \.spot-detail \{\n  flex: 1 1 0;\n  min-height: 0;\n  overflow: hidden;\n\}/, '任务研判详情面板自身不滚动')
assert.match(general, /\.spot-detail-body \{\n  flex: 1;\n  min-height: 0;\n  overflow-x: hidden;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n\}/, '只有详情内容区域内部滚动')
assert.match(general, /<section class="spot-detail panel">\s*<header><div class="spot-detail-heading">[\s\S]*?<b>异常图斑详细信息<\/b>[\s\S]*?<\/header>\s*<div class="spot-detail-body">/, '任务研判标题留在滚动区之外')
assert.doesNotMatch(general, /\.spot-detail\s*>\s*p\b/, '任务研判详情段落样式需跟随内部滚动区')

// 场景异常识别：同样将标题固定在滚动区之外。
assert.match(scene, /<section v-else class="panel detail">\s*<div class="panel-title detail-title">[\s\S]*?<\/div>\s*<div class="detail-body">/, '场景异常识别标题留在滚动区之外')
assert.match(scene, /\.detail \{ min-height:0; display:flex; flex-direction:column; overflow:hidden; \}/, '场景异常识别详情面板自身不滚动')
assert.match(scene, /\.detail-body \{ flex:1; min-height:0; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain; \}/, '场景异常识别仅内部信息区域滚动')
assert.match(scene, /<div class="panel-title"><span>多期影像 \/ 变化分析[\s\S]*?<section class="analysis-actions create-spot-bar">[\s\S]*?审核通过[\s\S]*?编辑边界[\s\S]*?<\/section><\/div>/, '审核、删除、新增和编辑边界按钮移到分析面板标题右侧并排排列')
assert.doesNotMatch(scene, /<section class="panel create-spot-bar">/, '右侧详情上方不再单独占用一行操作栏')
assert.match(scene, /\.right-column \{ grid-template-rows: minmax\(0, 1fr\); \}/, '异常图斑详细信息面板拉高占满右栏')
assert.doesNotMatch(scene, /\.detail \{\n  overflow-x: hidden;\n  overflow-y: auto;\n\}/, '场景异常识别外层不再整体滚动')
assert.match(scene, /\.detail-body > p\.review-feedback/, '场景异常识别顶部提示跟随内部滚动区')
assert.match(scene, /\.detail-body > p \{/, '场景异常识别描述段落样式跟随内部滚动区')
assert.match(theme, /\.detail-body > p, \.spot-detail-body > p \{ color: var\(--ui-body\); background: var\(--ui-input\); \}/, '两个详情面板的说明段落需使用统一的深色主题填充')
assert.match(theme, /\.detail-body > p\.review-feedback--error, \.spot-detail-body > \.detail-load-error,/, '两个详情面板的错误提示需使用统一的深色主题填充')
assert.doesNotMatch(theme, /\.detail > p, \.spot-detail > p/, '主题样式不能再指向旧的直接子元素结构')

console.log('PASS: review detail panel spans both rows, analysis narrows, and both detail headers stay outside the internal scroll area')
