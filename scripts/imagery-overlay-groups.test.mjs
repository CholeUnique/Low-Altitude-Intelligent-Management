import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

/** 叠加影像的分组规则复用“同一区划 + 同一所属期”口径，组内影像作为一套图层加载。 */
const module = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/topic-imagery.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(() => undefined, module, module.exports)
const { topicImages, topicImageIds, topicImageLabel } = module.exports
const periodModule = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/map-service-periods.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(id => {
  if (id === '@/api/metadata') return { getMetadataOptions: async () => [{ code: '202601', name: '2026年1月' }] }
  if (id === '@/api/map-service') return {}
  throw new Error(`Unexpected dependency: ${id}`)
}, periodModule, periodModule.exports)
const { applyMapPeriodNames, loadMapPeriodNames } = periodModule.exports

const rows = topicImages([
  { id: 'a1', name: '甲影像1', regionCode: '320102', mapPeriod: '202601' },
  { id: 'a2', name: '甲影像2', regionCode: '320102', mapPeriod: '202601' },
  { id: 'b1', name: '乙影像', regionCode: '320102', mapPeriod: '202602' },
  { id: 'c1', name: '丙影像', regionCode: '320103', mapPeriod: '202601' },
  { id: 'single', name: '未分组影像' },
  { id: 'no-region', name: '缺区划', mapPeriod: '202601' },
])
assert.deepEqual(rows.map(item => item.id), ['a1', 'b1', 'c1', 'single', 'no-region'], '只有区划与所属期都相同的影像才合并')
assert.deepEqual(topicImageIds(rows[0]), ['a1', 'a2'], '一组包含全部成员服务')
assert.deepEqual(topicImageIds(rows[1]), ['b1'])
assert.equal(rows[0].name, '320102 · 202601 · 甲影像1 · 共2幅', '沿用现有分组名称，明确展示数量和归属')
assert.equal(topicImageLabel(rows[0]), '202601 · 共2幅', '叠加列表的分组标题只显示所属期与幅数')
assert.equal(topicImageLabel(rows[3]), '未分组影像', '未分组影像沿用服务名称')
assert.equal(rows[3].periodServices, undefined, '没有完整分组字段时仍按单项提供')
const periodNames = await loadMapPeriodNames()
assert.equal(periodNames.get('202601'), '2026年1月', '所属期名称来自元数据选项')
const namedRows = topicImages(applyMapPeriodNames([
  { id: 'n1', name: '甲影像1', regionCode: '320102', mapPeriod: '202601' },
  { id: 'n2', name: '甲影像2', regionCode: '320102', mapPeriod: '202601' },
], periodNames))
assert.equal(topicImageLabel(namedRows[0]), '2026年1月 · 共2幅', '分组下拉显示所属期名称而不是编码')

// 组内每个服务都要创建图层；组外单项保持原有创建路径，并沿用视口回退范围。
const layerSource = readFileSync('src/utils/map-service-layer.ts', 'utf8')
const ast = ts.createSourceFile('map-service-layer.ts', layerSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
const fn = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'createTopicImageLayer')
assert.ok(fn, '应存在已分组影像的统一图层构建函数')
const js = ts.transpileModule(fn.getText(ast).replace(/^export\s+/, ''), {
  compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
}).outputText
const calls = []
const boundsValues = []
const L = {
  latLngBounds(initial) {
    return { values: [...initial], extend(value) { this.values.push(value) }, isValid() { return this.values.length > 0 } }
  },
  layerGroup(layers) { return { layers } },
}
const createMapServiceLayer = async (service, color, options) => {
  calls.push({ id: service.id, color, options })
  return { layer: { id: service.id }, bounds: { isValid: () => true, id: service.id } }
}
const createTopicImageLayer = new Function('createMapServiceLayer', 'L', `${js}; return createTopicImageLayer`)(createMapServiceLayer, L)
const options = { fallbackRequestBounds: { isValid: () => true, id: 'viewport' } }
const grouped = await createTopicImageLayer(rows[0], options)
assert.deepEqual(calls.map(call => call.id), ['a1', 'a2'], '分组选项需要并发创建组内每幅影像的图层')
assert.ok(calls.every(call => call.options === options && call.color === undefined), '组内成员沿用同一个视口回退范围与原始颜色参数')
assert.deepEqual(grouped.layer.layers.map(layer => layer.id), ['a1', 'a2'], '返回的组合图层包含组内全部成员')
assert.equal(grouped.bounds.values.length, 2, '组合图层范围合并组内每幅影像的范围')
calls.length = 0
const single = await createTopicImageLayer(rows[1], options)
assert.deepEqual(calls.map(call => [call.id, call.options === options]), [['b1', true]], '未分组影像继续走单项图层路径')
assert.equal(single.layer.id, 'b1')

// 控件只根据服务列表决定分类，分组不得影响是否属于影像；分组后的选项通过统一图层函数加载。
const control = readFileSync('src/components/collection/CollectionBasemapControl.vue', 'utf8')
assert.match(control, /import \{ topicImages, topicImageLabel, topicImageSearchText, type TopicImage \} from '@\/utils\/topic-imagery'/, '叠加影像控件复用统一分组与标题规则')
assert.match(control, /services\.value=topicImages\(applyMapPeriodNames\(imagery,periodNames\)\)/, '先补齐所属期名称，再按区划和所属期分组')
assert.match(control, /createTopicImageLayer\(service,\{fallbackRequestBounds:props\.map\.getBounds\(\)\}\)/, '勾选分组后调用组合图层构建函数')
assert.doesNotMatch(control, /createMapServiceLayer\(service,undefined,/, '控件不能绕过分组直接只叠加组内第一幅影像')
assert.match(control, /已选 \{\{ selectedIds\.length \}\} 组/, '已选数量按分组统计')
const recognitionWindow = readFileSync('src/components/land-supervision/RecognitionMapWindow.vue', 'utf8')
assert.match(recognitionWindow, /:label="topicImageLabel\(item\)"/, '分析管理的地图影像下拉显示统一分组标题')
const imageryDialog = readFileSync('src/workspace-components/spot-identification/TopicImageryDialog.vue', 'utf8')
assert.equal((imageryDialog.match(/:label="topicImageLabel\(service\)"/g) || []).length, 2, '前后期影像选择框都使用统一分组标题')
for (const file of ['src/components/collection/CollectionBasemapControl.vue', 'src/workspace-components/spot-identification/SpotIdentificationPanel.vue', 'src/workspace-components/land-supply/SupplyMonitoringWorkspace.vue', 'src/views/LandRecognitionView.vue']) {
  assert.match(readFileSync(file, 'utf8'), /map-service-periods/, `${file} 需要补齐所属期显示名称`)
}

console.log('PASS: topic imagery groups overlay together as one set, keep ungrouped items single, and still receive viewport bounds')
