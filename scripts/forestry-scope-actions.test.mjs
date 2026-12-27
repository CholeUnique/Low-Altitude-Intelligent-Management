import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

function tsModule(file) {
  const module = { exports: {} }
  new Function('module', 'exports', ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(module, module.exports)
  return module.exports
}

const source = readFileSync('src/views/ForestryScopeView.vue', 'utf8')
assert.match(source, /上传监管范围<\/button>/, '上传监管范围按钮不显示文件格式')
assert.doesNotMatch(source, /上传监管范围 SHP/, '上传监管范围按钮不再带 SHP 字样')

// 模板关键约束：删除按钮带 danger 填充样式且仅管理员可见；定位改为导航；复用扫码导航弹窗。
assert.match(source, /button[^>]*v-if="canDelete"[^>]*class="danger"[^>]*@click="deleteCandidate=selected"/, '删除按钮仅管理员可见，并带危险配色类')
assert.match(source, /\.scope-properties footer button\.danger\{[^}]*background:#c2574e/, '删除按钮需要实色填充突出显示')
assert.match(source, /class="scope-navigate"[^>]*@click="navigate"><MapLocation aria-hidden="true"\/>导航/, '定位按钮应改为带定位图标的导航按钮')
assert.match(source, /import \{[^}]*MapLocation[^}]*\} from '@element-plus\/icons-vue'/, '导航复用专题分析的 MapLocation 图标')
assert.doesNotMatch(source, /<Guide\/>/, '导航图标已由路标换成 MapLocation')
assert.match(source, /class="scope-navigate"[^>]*@click="navigate"/, '导航按钮需带高亮样式类')
assert.match(source, /\.scope-properties footer button\.scope-navigate\{[^}]*background:linear-gradient/, '导航按钮需要实色渐变填充突出显示')
assert.doesNotMatch(source, /scope-navigate__icon/, '导航图标不再套圆形徽标，直接显示定位图标')
assert.match(source, /\.scope-properties footer button\.scope-navigate svg\{[^}]*width:16px[^}]*height:16px/, '导航定位图标尺寸')
assert.doesNotMatch(source, /focus=selected\.geometry"><Location\/>定位/, '旧的定位按钮应移除')
assert.match(source, /<NavigationQrDialog v-if="navigationTarget" :target="navigationTarget"/, '导航需复用图斑的扫码导航弹窗')
assert.match(source, /async function remove\(\)\{\s*if\(!deleteCandidate\.value\|\|busy\.value\|\|!canDelete\.value\)return/, '删除处理函数必须再次校验管理员身份')

const deleteCalls = []
const user = Vue.reactive({ activeDeptId: '2', currentUser: { role: 'USER', username: '普通用户' }, isActiveDepartmentAdmin: false, hasPermission: () => true })
const deps = {
  vue: Vue,
  'vue-router': { useRouter: () => ({}), useRoute: () => ({ query: {} }) },
  '@/composables/useFillPage': { useFillPage() {} },
  '@/components/collection/CollectionBasemapControl.vue': {},
  '@/components/land-supervision/LandOverviewFrame.vue': {},
  '@/components/land-supervision/LandSceneMap.vue': {},
  '@/components/land-supervision/LandShpUploadDialog.vue': {},
  '@/workspace-components/spot-identification/NavigationQrDialog.vue': {},
  '@/components/StatusConfirmDialog.vue': {},
  '@/styles/land-supervision.scss': {},
  '@element-plus/icons-vue': {},
  '@/stores/user': { useUserStore: () => user },
  '@/utils/geometry-location': tsModule('src/utils/geometry-location.ts'),
  '@/api/forestry-scopes': {
    drawForestryScope: async () => ({}),
    listForestryScopes: async () => [],
    getForestryScope: async (deptId, id) => ({ id, name: '返回值', topicCode: 'FOREST_LAW_ENFORCE', objectType: 'SCOPE' }),
    deleteForestryScope: async (deptId, id) => { deleteCalls.push({ deptId, id }); return null },
  },
  '@/api/scene': { getBizSceneList: async () => [] },
}

const exposed = 'canDelete, canWrite, selected, selectedLocation, navigationTarget, navigate, remove, deleteCandidate, detailError, busy, rows, load'
const compiled = compileScript(parse(source.replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor, { id: 'forestry-scope-actions-test' }).content
const module = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(name => {
  assert(name in deps, `Unexpected dependency: ${name}`)
  return deps[name]
}, module, module.exports)
const component = module.exports.default
component.render = () => null

const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
let vm
const app = renderer.createApp({ render: () => Vue.h(component, { ref: value => { vm = value } }) })
app.mount({})
const flush = async () => { for (let i = 0; i < 12; i++) { await Promise.resolve(); await Vue.nextTick() } }
await flush()

const scope = { id: 'f1', name: '审查范围', topicCode: 'FOREST_LAW_ENFORCE', objectType: 'SCOPE', geometry: { type: 'Polygon', coordinates: [[[120, 30], [120.02, 30], [120, 30.02], [120, 30]]] } }

// 普通用户即使拥有 special-analysis 权限，也不能删除。
assert.equal(vm.canWrite, true)
assert.equal(vm.canDelete, false, '普通用户不允许删除监管范围')
vm.selected = scope
vm.deleteCandidate = scope
await flush()
await vm.remove()
await flush()
assert.equal(deleteCalls.length, 0, '普通用户调用删除处理函数也不应发出删除请求')
assert.deepEqual(vm.deleteCandidate, scope, '被拒绝时不应清除删除确认对象')

// 当前部门管理员可以删除。
user.isActiveDepartmentAdmin = true
await flush()
assert.equal(vm.canDelete, true, '当前部门管理员允许删除')
await vm.remove()
await flush()
assert.deepEqual(deleteCalls, [{ deptId: '2', id: 'f1' }], '管理员确认后按当前部门删除对应范围')

// 系统管理员始终可以删除。
user.isActiveDepartmentAdmin = false
user.currentUser.role = 'ADMIN'
await flush()
assert.equal(vm.canDelete, true, '系统管理员允许删除')

// 导航：取范围几何的中心点，并复用扫码导航弹窗。
vm.selected = scope
vm.deleteCandidate = scope
await flush()
assert.equal(vm.selectedLocation.lng.toFixed(2), '120.01')
assert.equal(vm.selectedLocation.lat.toFixed(2), '30.01')
vm.navigate()
await flush()
assert.deepEqual(vm.navigationTarget, { longitude: 120.00999999999999, latitude: 30.009999999999998, address: '审查范围' })

// 没有几何时回退到对象自带经纬度。
vm.selected = { ...scope, id: 'f2', name: '', lng: 120.3, lat: 30.4, geometry: undefined }
await flush()
assert.equal(vm.navigationTarget, undefined, '切换对象后关闭旧的导航弹窗')
vm.navigate()
await flush()
assert.deepEqual(vm.navigationTarget, { longitude: 120.3, latitude: 30.4, address: '监管范围' })

// 无有效坐标时导航禁用且不弹窗。
vm.selected = { ...scope, id: 'f3', name: '无坐标', geometry: undefined, lng: undefined, lat: undefined }
await flush()
assert.equal(vm.selectedLocation, undefined)
vm.navigate()
await flush()
assert.equal(vm.navigationTarget, undefined)

app.unmount()
console.log('PASS: forestry scope delete requires department/system admin and navigation reuses the QR navigation flow')
