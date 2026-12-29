import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { parse, compileTemplate } from '@vue/compiler-sfc'
import { parse as parseTemplate } from '@vue/compiler-dom'
import { createSSRApp, h, provide, inject } from 'vue'
// Element Plus builds its option cache on mount. Keep this template-binding test
// deterministic in SSR; actual popup styling and selection are checked in the browser.
const selectedValue = Symbol('selected service')
const ElSelect = { props: ['modelValue'], setup(props, { attrs, slots }) { provide(selectedValue, props.modelValue); return () => h('select', attrs, slots.default?.()) } }
const ElOption = { props: ['value', 'label', 'disabled'], setup(props) { const selected = inject(selectedValue); return () => h('option', { value: props.value, disabled: props.disabled, selected: props.value === selected }, props.label) } }
import { renderToString } from 'vue/server-renderer'

const component = readFileSync('src/components/MapServiceManagementPanel.vue', 'utf8')
const { descriptor } = parse(component)
const ast = ts.createSourceFile('editor.ts', descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
const names = ['submitService', 'getServiceUrlWarnings', 'serviceTypeLabel', 'fillForm', 'toDateTimeLocal', 'toServiceTime']
const functions = ast.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text))
assert.equal(functions.length, names.length)
const options = ast.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations]).find(node => node.name.getText(ast) === 'serviceTypeOptions')
const executable = ts.transpileModule(`const ${options.getText(ast)};\n${functions.map(node => node.getText(ast)).join('\n')}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
function loadUtil(file, deps={}) {
  const module={exports:{}}
  const js=ts.transpileModule(readFileSync('src/utils/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  new Function('require','module','exports',js)(id=>deps[id],module,module.exports)
  return module.exports
}
const polygon = {type:'Polygon',coordinates:[[[119,32],[120,32],[120,33],[119,32]]]}
let detail = {id:9,boundaryGeojson:JSON.stringify(polygon)}
const boundaries=loadUtil('service-boundary',{
  './imagery-boundary':loadUtil('imagery-boundary'),
  '@/api/map-service':{getMapServiceDetail:async()=>detail},
  'polygon-clipping':{default:createRequire(import.meta.url)('polygon-clipping')},
})
const calls = [], errors = [], successes = []
const state = { form: {}, editorMode: { value: 'edit' }, editorOpen: { value: true }, busy: { value: false }, departments: { value: [] }, dataTypeOptions: { value: [{ value: 'IMAGE', label: '影像' }] }, metadataError: { value: '' }, originalTopicCode: { value: '' }, originalRegionCode: { value: '' } }
let savedTopic = '', savedPeriod = ''
const api = new Function('context', `const {boundaryChange, verifyServiceBoundary, matchesBoundary, errorMessage, services, form, editorMode, editorOpen, busy, departments, dataTypeOptions, metadataError, originalTopicCode, originalRegionCode, showError, showSuccess, addMapService, updateMapService, getMapServiceDetail, loadServices} = context;
  const ref = value => ({ value });
  ${executable}; return {${names.join(',')}, serviceTypeOptions};`)(
  { ...state, ...boundaries, errorMessage:{value:''}, services:{value:[]}, showError: error => errors.push(error.message), showSuccess: message => successes.push(message),
    addMapService: async payload => calls.push({ mode: 'add', payload }), updateMapService: async payload => calls.push({ mode: 'edit', payload }), getMapServiceDetail: async () => ({ topicCode: savedTopic, ...(savedPeriod === undefined ? {} : { mapPeriod: savedPeriod }) }), loadServices: async () => {} })

api.serviceTypeOptions.value = [{ value: 'ARCGIS_MAPSERVER', label: 'ArcGIS MapServer' }, { value: 'WMS', label: 'WMS' }, { value: 'WMTS', label: 'WMTS' }]
api.fillForm({ id: 9, name: '测试图层', type: 'ARCGIS_MAPSERVER', dataType: 'IMAGE', topicCode: '', serviceUrl: 'https://maps.example.com/geoserver/wms?layers=workspace:plots', status: 1, sort: 3, serviceTime: '2026-10-21T07:06:17.529Z', deptIds: [2], deptNames: ['农业农村局'] })
assert.equal(state.form.type, 'ARCGIS_MAPSERVER', 'Opening the editor retains the saved type until explicitly changed')
assert.equal(api.toServiceTime(state.form.serviceTime), '2026-10-21T07:06:00.000Z', 'Service time round-trips through the local datetime control')
state.form.type = 'WMS'
await api.submitService()
assert.equal(calls[0].mode, 'edit')
assert.deepEqual(calls[0].payload, { id: 9, name: '测试图层', type: 'WMS', dataType: 'IMAGE', topicCode: '', regionCode: undefined, serviceUrl: state.form.serviceUrl, sort: 3, serviceTime: '2026-10-21T07:06:00.000Z', remark: undefined, deptIds: ['2'] })
assert.equal(state.editorOpen.value, false)
assert.equal(state.busy.value, false)

state.form.type = ''
await api.submitService()
assert.equal(calls.length, 1, 'Editing cannot silently drop the required type')
assert.equal(errors.at(-1), '请选择服务类型')
state.form.type = 'WMTS'
state.editorMode.value = 'view'
await api.submitService()
assert.equal(calls.length, 1, 'Viewing details never submits a service mutation')
state.editorMode.value = 'add'
await api.submitService()
assert.equal(calls[1].mode, 'add')
assert.equal(calls[1].payload.type, 'WMTS')
assert.equal(calls[1].payload.id, undefined)
state.busy.value = true
await api.submitService()
assert.equal(calls.length, 2, 'Repeated clicks during save cannot duplicate the request')
state.busy.value = false
state.editorMode.value = 'edit'
state.originalTopicCode.value = 'TOPIC'
state.editorOpen.value = true
savedTopic = 'TOPIC'
await api.submitService()
assert.equal(calls.at(-1).payload.topicCode, '')
assert.match(errors.at(-1), /适用专题未清空/)
assert.equal(state.editorOpen.value, true)
savedTopic = ''
await api.submitService()
assert.equal(state.editorOpen.value, false)

api.fillForm({ ...calls[0].payload, mapPeriod: 'P1', serviceTime: '2026-11-11' })
assert.equal(state.form.mapPeriod, 'P1')
await api.submitService()
assert.equal('mapPeriod' in calls.at(-1).payload, false)
assert.equal(calls.at(-1).payload.serviceTime, '2026-11-11')
state.form.mapPeriod = 'P2'
state.editorOpen.value = true
await api.submitService()
assert.match(errors.at(-1), /所属期与保存结果不一致/)
assert.equal(state.editorOpen.value, true)
savedPeriod = undefined
await api.submitService()
assert.match(errors.at(-1), /未返回 mapPeriod/)
assert.equal(state.editorOpen.value, true)
savedPeriod = 'P2'
await api.submitService()
assert.equal(calls.at(-1).payload.mapPeriod, 'P2')
assert.equal(state.editorOpen.value, false)
state.form.mapPeriod = savedPeriod = ''
await api.submitService()
assert.equal(calls.at(-1).payload.mapPeriod, '')

const address = 'http://localhost:9090/geoserver/mygeoserver/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=workspace:plots&maxFeatures=50'
assert.equal(api.getServiceUrlWarnings(address).length, 2, 'The screenshot configuration has both WFS and localhost problems')
assert.match(api.getServiceUrlWarnings(address)[0], /只改类型不能转换协议/)
assert.equal(api.getServiceUrlWarnings('https://maps.example.com/geoserver/wms?service=WMS').length, 0)
assert.equal(api.getServiceUrlWarnings('https://maps.example.com/geoserver/wfs').length, 1)
assert.equal(api.getServiceUrlWarnings('http://127.0.0.1:9090/wms').length, 1)
assert.equal(api.getServiceUrlWarnings('http://[::1]:9090/wms').length, 1)
assert.equal(api.getServiceUrlWarnings('https://demo.localhost/wms').length, 1)
assert.deepEqual(api.getServiceUrlWarnings('unfinished address'), [], 'Typing an incomplete address does not interrupt editing')

api.fillForm({ ...calls[0].payload, boundaryGeojson:detail.boundaryGeojson })
await api.submitService()
assert.ok(!('boundary' in calls.at(-1).payload))
const before=calls.length
state.form.boundaryText=''
await api.submitService()
assert.equal(calls.length,before)
state.form.clearBoundary=true
await api.submitService()
assert.equal(calls.at(-1).payload.boundary,'')
assert.match(errors.at(-1),/已更新.*边界不一致/)
state.form.clearBoundary=false
state.form.boundaryText=JSON.stringify({type:'Feature',geometry:polygon})
await api.submitService()
assert.deepEqual(calls.at(-1).payload.boundary,polygon)
assert.match(successes.at(-1),/覆盖边界已核对/)
assert.equal(boundaries.matchesBoundary(polygon,{boundaryGeojson:JSON.stringify({type:'MultiPolygon',coordinates:[[[...polygon.coordinates[0]].reverse()]]})}),true)
assert.equal(boundaries.matchesBoundary('',{}),false)
assert.equal(boundaries.matchesBoundary('',{boundaryGeojson:null}),true)
state.form.boundaryText='not JSON'
await api.submitService()
assert.equal(calls.length,before+2)
assert.match(errors.at(-1),/JSON/)

// Render the actual service-type branches in add/edit/view modes (not a hand-written replacement).
const template = parseTemplate(descriptor.template.content)
let labels
function findTypeBranches(node) {
  if (node.children) {
    const children = node.children.filter(child => child.type === 1)
    const index = children.findIndex(child => child.tag === 'label' && child.loc.source.includes('v-model="form.type"'))
    if (index >= 0) labels = children.slice(index, index + 2).map(child => child.loc.source).join('\n')
    node.children.forEach(findTypeBranches)
  }
}
findTypeBranches(template)
assert(labels)
const compiled = compileTemplate({ source: `<form>${labels}</form>`, filename: 'service-type.vue', id: 'service-type', ssr: true, ssrCssVars: [] })
assert.deepEqual(compiled.errors, [])
const ssrModule = { exports: {} }
const js = ts.transpileModule(compiled.code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
new Function('module', 'exports', 'require', js)(ssrModule, ssrModule.exports, createRequire(import.meta.url))
async function render(mode, type = 'WMS') {
  return renderToString(createSSRApp({ data: () => ({ editorMode: mode, form: { type }, serviceTypeOptions: api.serviceTypeOptions.value, serviceTypeLabel: api.serviceTypeLabel }), ssrRender: ssrModule.exports.ssrRender }).component('ElSelect', ElSelect).component('ElOption', ElOption))
}
for (const mode of ['add', 'edit']) {
  const html = await render(mode)
  assert.match(html, /<select[^>]*required[^>]*aria-label="服务类型"/)
  assert.match(html, /aria-label="服务类型"/)
  assert.match(html, /value="WMS" selected/)
  assert.doesNotMatch(html, /readonly|只读/)
}
const details = await render('view')
assert.doesNotMatch(details, /<select/)
assert.match(details, /readonly/)
assert.match(await render('edit', 'LEGACY_SERVICE'), /LEGACY_SERVICE（原配置）/, 'Legacy types are preserved instead of silently being overwritten')

// The adapter must actually forward the changed type to the supported update endpoint.
const serviceAst = ts.createSourceFile('map-service.ts', readFileSync('src/api/map-service.ts', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
const update = serviceAst.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'updateMapService')
const adapterModule = { exports: {} }, adapterCalls = []
new Function('module', 'exports', 'apiClient', ts.transpileModule(update.getText(serviceAst), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(adapterModule, adapterModule.exports,
  { post: async (path, payload) => adapterCalls.push({ path, payload }) })
await adapterModule.exports.updateMapService(calls[0].payload)
assert.deepEqual(adapterCalls, [{ path: '/v1/map/service/update', payload: calls[0].payload }])
const backfill = serviceAst.statements.find(node=>ts.isFunctionDeclaration(node) && node.name?.text==='backfillMapServiceBoundaries')
new Function('module','exports','apiClient',ts.transpileModule(backfill.getText(serviceAst),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(adapterModule,adapterModule.exports,
  {post:async(path,payload)=>adapterCalls.push({path,payload})})
const run=adapterModule.exports.backfillMapServiceBoundaries
for (const invalid of [[],[''],[null],[0],Array.from({length:101},(_,i)=>i+1)]) assert.throws(()=>run(invalid))
assert.equal(adapterCalls.length,1)
await run([1,'1','2133011164192911360'])
assert.deepEqual(adapterCalls.at(-1),{path:'/v1/map/service/boundary/backfill',payload:{ids:['1','2133011164192911360'],overwrite:false}})
console.log('map-service-editor: editable add/edit types, read-only detail, update payload, required validation, legacy values and WFS/localhost warnings passed')
