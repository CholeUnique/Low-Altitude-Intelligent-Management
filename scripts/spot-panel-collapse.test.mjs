import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/** 场景异常识别与核查任务研判：问题图斑列表/异常图斑详情各自可向左或向右收起。 */
const normalize = value => value.replace(/\r\n/g, '\n')
const general = normalize(readFileSync('src/workspace-components/spot-identification/GeneralSpotReviewPanel.vue', 'utf8'))
const scene = normalize(readFileSync('src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'utf8'))
const land = normalize(readFileSync('src/views/LandRecognitionView.vue', 'utf8'))
const landStyles = normalize(readFileSync('src/styles/land-recognition.scss', 'utf8'))
const button = normalize(readFileSync('src/components/PanelCollapseToggle.vue', 'utf8'))
const theme = normalize(readFileSync('src/styles/system/_operations.scss', 'utf8'))

for (const [name, source, layoutClass, listClass, detailClass] of [
  ['核查任务研判', general, 'review-layout', 'is-list-collapsed', 'is-detail-collapsed'],
  ['场景异常识别', scene, 'governance-page', 'spot-list-collapsed', 'spot-detail-collapsed'],
]) {
  assert.match(source, /import PanelCollapseToggle from '@\/components\/PanelCollapseToggle\.vue'/, `${name} 复用统一的收起按钮`)
  assert.match(source, /const listCollapsed = ref\(false\)/, `${name} 的列表默认展开`)
  assert.match(source, /const detailCollapsed = ref\(false\)/, `${name} 的详情默认展开`)
  assert.ok(source.includes(`'${listClass}': listCollapsed`), `${name} 的列表收起状态控制外层布局`)
  assert.ok(source.includes(`'${detailClass}': detailCollapsed`), `${name} 的详情收起状态控制外层布局`)
  assert.match(source, /<PanelCollapseToggle side="left" label="问题图斑列表" :collapsed="listCollapsed" @toggle="listCollapsed = !listCollapsed" \/>/, `${name} 列表右上角的按钮绑定左侧收起`)
  assert.match(source, /<PanelCollapseToggle side="right" label="异常图斑详细信息" :collapsed="detailCollapsed" @toggle="detailCollapsed = !detailCollapsed" \/>/, `${name} 详情左上角的按钮绑定右侧收起`)
  assert.match(source, new RegExp(`\\.${layoutClass}\\.${listClass} \\{ --spot-list-width: 48px; \\}`), `${name} 的列表收起后保留窄条空间`)
  assert.match(source, new RegExp(`\\.${layoutClass}\\.${detailClass} \\{ --spot-detail-width: 48px; \\}`), `${name} 的详情收起后保留窄条空间`)
  assert.match(source, /transition: grid-template-columns \.28s cubic-bezier\(\.22, 1, \.36, 1\);/, `${name} 的列宽变化使用与侧栏一致的缓动`)
  assert.match(source, /prefers-reduced-motion: reduce/, `${name} 尊重减少动画设置`)
}
assert.match(general, /<div class="spot-list-header-tools"><span>[\s\S]*?<PanelCollapseToggle side="left" label="问题图斑列表"/, '列表按钮位于问题图斑列表标题栏右侧')
assert.match(general, /<div class="spot-detail-heading"><PanelCollapseToggle side="right" label="异常图斑详细信息"[\s\S]*?<b>异常图斑详细信息<\/b><\/div>/, '详情按钮位于异常图斑详细信息标题左侧')
assert.match(general, /#app \.general-review \.review-layout\.is-list-collapsed \.spot-list > :not\(header\) \{\s*display: none;/, '列表收起只留下标题栏窄条')
assert.match(general, /#app \.general-review \.review-layout\.is-list-collapsed \.spot-list > header > b,\s*#app \.general-review \.review-layout\.is-list-collapsed \.spot-list-header-tools > span \{\s*display: none;/, '列表收起后隐藏数量与标题')
assert.match(general, /#app \.general-review \.review-layout\.is-detail-collapsed \.spot-detail-heading b,[\s\S]*?\.spot-detail-actions,?[\s\S]*?\.spot-detail-body \{\s*display: none;/, '详情收起后隐藏标题、操作和正文')
assert.match(general, /grid-template-columns: var\(--spot-list-width, 350px\) minmax\(500px, 1fr\) var\(--spot-detail-width, 300px\);/, '任务研判三列轨道随收起状态伸缩')
assert.match(general, /grid-template-columns: var\(--spot-list-width, 310px\) minmax\(430px, 1fr\) var\(--spot-detail-width, 260px\);/, '中等断点仍响应列表/详情宽度')
assert.match(general, /grid-template-columns: var\(--spot-list-width, 300px\) minmax\(0, 1fr\);/, '窄断点的列表宽度也可收起')

assert.match(scene, /<div class="panel-title"><span>问题图斑列表<\/span><div class="spot-list-actions">[\s\S]*?<\/div><PanelCollapseToggle side="left" label="问题图斑列表"/, '列表按钮位于问题图斑标题栏最右侧')
assert.match(scene, /<div class="spot-list-actions">[\s\S]*?<button class="create-spot-button detail-edit-button"[\s\S]*?@click="startSpotDrawing">新增图斑<\/button>[\s\S]*?<\/div><PanelCollapseToggle side="left" label="问题图斑列表"/, '新增图斑按钮位于问题图斑列表标题栏收起按钮左侧且复用编辑信息按钮样式')
assert.match(scene, /\.spot-list > \.panel-title > \.spot-list-actions \.create-spot-button \{\s*height:36px;\s*min-height:36px;\s*padding:0 15px;\s*border:1px solid #b9d2dc;\s*border-radius:6px;[\s\S]*?font-size:14px;\s*font-weight:700;/, '新增图斑按钮尺寸与编辑信息一致')
assert.doesNotMatch(scene, /\{\{ filtered\.length \}\} \/ \{\{ records\.length \}\} 处/, '列表标题栏不再显示筛选项与总数文字')
assert.doesNotMatch(scene, /spot-primary-actions"><button class="review-button"[\s\S]{0,600}?startSpotDrawing/, '多期影像工具栏不再保留新增按钮')
assert.match(scene, /<div class="panel-title detail-title"><PanelCollapseToggle side="right" label="异常图斑详细信息"[\s\S]*?<span>异常图斑详细信息/, '详情按钮位于异常图斑详细信息标题左侧')
assert.match(scene, /#app \.governance-page\.spot-list-collapsed \.spot-list > :not\(\.panel-title\) \{\s*display: none;/, '列表收起只留下标题栏窄条')
assert.match(scene, /#app \.governance-page\.spot-list-collapsed \.spot-list > \.panel-title > span,[\s\S]*?display: none;/, '列表收起后隐藏标题与操作')
assert.match(scene, /#app \.governance-page\.spot-detail-collapsed \.detail > \.panel-title > span,[\s\S]*?\.detail > \.detail-body \{\s*display: none;/, '详情收起后隐藏标题和正文')
assert.doesNotMatch(scene, /spot-detail-collapsed \.create-spot-bar \{ display: none;/, '操作按钮已移到分析面板，详情收起时不能隐藏操作栏')
assert.match(scene, /spot-detail-collapsed \.right-column \{\s*grid-template-rows: minmax\(0, 1fr\);/, '详情收起后右栏仍保留单行占位')
assert.match(scene, /grid-template-columns: var\(--spot-list-width, 300px\) minmax\(0, 1fr\) var\(--spot-detail-width, 330px\);/, '场景异常识别的三列轨道随收起状态伸缩')
assert.match(scene, /grid-template-columns: var\(--spot-list-width, clamp\(215px, 23vw, 270px\)\) minmax\(400px, 1fr\) var\(--spot-detail-width, clamp\(235px, 24vw, 280px\)\);/, '场景异常识别的中等断点同样使用可变列宽')
assert.match(theme, /#app \.general-review \.review-layout \{ grid-template-columns: var\(--spot-list-width, 260px\) minmax\(0, 1fr\); \}/, '全局 1350 断点用回退宽度且不覆盖收起后的宽度')
assert.match(theme, /#app \.governance-page \{ grid-template-columns: var\(--spot-list-width, 260px\) minmax\(0, 1fr\); overflow: auto; \}/, '场景异常识别的全局断点不覆盖收起后的列表宽度')

// 专题分析各专题的分析管理：非法用地识别与专题范围识别共用 land-recognition-layout。
for (const [name, source, layout] of [
  ['违法违规用地识别', land, '<div class="land-recognition-layout"'],
  ['专题范围识别管理', scene, '<div v-if="scopedSceneCode" class="land-recognition-layout scoped-recognition"'],
]) {
  assert.match(source, /import PanelCollapseToggle from '@\/components\/PanelCollapseToggle\.vue'/, `${name} 复用统一收起按钮`)
  assert.match(source, /const listCollapsed=ref\(false\),detailCollapsed=ref\(false\)|const listCollapsed = ref\(false\)\nconst detailCollapsed = ref\(false\)/, `${name} 的列表与详情默认展开`)
  assert.ok(source.includes(`${layout}`), `${name} 使用 land-recognition-layout 三列布局`)
  assert.ok(source.includes(`'is-list-collapsed': listCollapsed`), `${name} 的列表收起状态绑定布局`)
  assert.ok(source.includes(`'is-detail-collapsed': detailCollapsed && !creatingSpot`), `${name} 的详情收起状态绑定布局，新增时自动展开`)
  assert.match(source, /<div class="land-recognition-header-tools"><span>[\s\S]*?<PanelCollapseToggle side="left" label="识别图斑" :collapsed="listCollapsed" @toggle="listCollapsed = !listCollapsed" \/>/, `${name} 识别图斑 header 右上角收起按钮`)
  assert.match(source, /<div class="land-recognition-detail-heading"><PanelCollapseToggle side="right" label="图斑详情" :collapsed="detailCollapsed" @toggle="detailCollapsed = !detailCollapsed" \/><h2>/, `${name} 图斑详情 header 左上角收起按钮`)
  assert.match(source, /detailCollapsed\.value\s*=\s*false/, `${name} 选择图斑或开始新增时自动展开详情`)
}
assert.match(landStyles, /\.land-recognition-layout\{display:grid;grid-template-columns:var\(--land-recognition-list-width,220px\) minmax\(0,1fr\) var\(--land-recognition-detail-width,290px\);gap:12px;flex:1;min-height:0;transition:grid-template-columns \.28s cubic-bezier\(\.22,1,\.36,1\)\}/, '专题分析三列宽度通过变量伸缩并带缓动')
assert.match(landStyles, /@media\(max-width:1350px\)\{\.land-recognition-layout\{grid-template-columns:var\(--land-recognition-list-width,185px\) minmax\(0,1fr\) var\(--land-recognition-detail-width,250px\)/, '中等宽度保留收起重置后的轨道宽度')
assert.match(landStyles, /@media\(max-width:950px\)\{\.land-recognition-layout\{grid-template-columns:var\(--land-recognition-list-width,170px\) minmax\(0,1fr\)/, '较窄断点只保留列表收起后的列宽')
assert.match(landStyles, /\.land-recognition-layout\.is-list-collapsed\{--land-recognition-list-width:48px\}/, '识别图斑列表收起后保留 48px 窄条')
assert.match(landStyles, /\.land-recognition-layout\.is-detail-collapsed\{--land-recognition-detail-width:48px\}/, '图斑详情收起后保留 48px 窄条')
assert.match(landStyles, /\.land-recognition-layout\.is-list-collapsed \.land-recognition-list>:not\(header\)\{display:none\}/, '列表收起只留下 header')
assert.match(landStyles, /\.land-recognition-layout\.is-detail-collapsed \.land-recognition-details>:not\(header\)\{display:none\}/, '详情收起只留下 header')
assert.match(landStyles, /\.land-recognition-layout\.is-detail-collapsed \.land-recognition-details>header \.land-recognition-detail-heading>h2\{display:none\}/, '详情收起隐藏标题，只留折叠按钮')
assert.match(landStyles, /\.land-recognition-layout\.is-list-collapsed \.land-recognition-list>header>h2,/, '列表收起隐藏标题')
assert.match(landStyles, /@media\(max-width:950px\)\{\.land-recognition-layout\.is-detail-collapsed \.land-recognition-details\{grid-column:1\/-1;justify-self:end/, '窄屏断点的详情条仍靠右显示')
assert.match(landStyles, /@media\(prefers-reduced-motion:reduce\)\{\.land-recognition-layout\{transition:none\}\}/, '专题分析收起效果尊重减少动画设置')
assert.match(landStyles, /\.land-recognition-header-tools\{display:flex;align-items:center;gap:2px;margin-left:auto;min-width:0;flex:none\}/, '列表 header 工具靠右排列')
assert.match(landStyles, /\.land-recognition-header-tools>span\{flex:none;font-size:12px;color:#abc8d8;white-space:nowrap\}/, '数量文字保持原有字号和颜色')
assert.match(landStyles, /\.land-recognition-detail-heading\{display:flex;align-items:center;gap:6px;min-width:0;flex:1\}/, '详情 header 标题行与按钮组合对齐')

assert.match(button, /const actionLabel = computed\(\(\) => `\$\{props\.collapsed \? '展开' : '收起'\}\$\{props\.label\}`\)/, '按钮无障碍名称随展开/收起状态切换')
assert.match(button, /:aria-label="actionLabel"[\s\S]*?:title="actionLabel"[\s\S]*?:aria-expanded="!collapsed"/, '按钮同时提供 title、aria-label 和 aria-expanded')
assert.match(button, /:class="\[`panel-collapse-toggle--\$\{side\}`, \{ 'is-collapsed': collapsed \}\]"/, '左右两侧复用同一按钮并按侧边翻转')
assert.match(button, /<Fold aria-hidden="true" \/>/, '复用侧栏的 Fold 图标')
assert.match(button, /\.panel-collapse-toggle--right:not\(\.is-collapsed\) svg,\s*\.panel-collapse-toggle--left\.is-collapsed svg \{\s*transform: rotateY\(180deg\);/, '右侧详情与收起后的左侧列表箭头朝外/朝内方向正确')
assert.match(button, /width: 34px;[\s\S]*?height: 34px;[\s\S]*?min-height: 34px;[\s\S]*?border-radius: 8px;/, '按钮尺寸与侧栏收起按钮一致')

console.log('PASS: review and topic analysis-management pages collapse their list to the left and detail to the right with rail toggles and responsive grid variables')
