import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

/** 监控回放：历史飞行任务靠左并跨两行，开放组件回放居中，直播设备靠右，多屏直播占中右两列。 */
function loadTs(path, deps = {}) {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(id => deps[id], module, module.exports)
  return module.exports
}
// usePanelList/useFillPage only need the reactive part here; without rendered DOM, their resize observers never start.
const useFillPage = loadTs('src/composables/useFillPage.ts', { vue: Vue })
const usePanelList = loadTs('src/composables/usePanelList.ts', { vue: Vue, './useFillPage': useFillPage })
const capabilities = loadTs('src/utils/uav-component-capabilities.ts')

const tasks = Array.from({ length: 25 }, (_, index) => {
  const id = `task-${index + 1}`
  const available = index % 5 !== 4
  return {
    id, name: `历史任务 ${index + 1}`, waylineId: `way-${index + 1}`, waylineName: `航线 ${index + 1}`,
    deviceName: `设备 ${index + 1}`, status: '已完成', createTime: '2026-12-20 10:00',
    componentCapabilities: { trajectoryPlayback: { available, targetId: available ? String(1000 + index) : undefined, reason: available ? '' : '任务不可回放' } },
  }
})
let getFlightTaskCalls = 0
const deps = {
  vue: Vue,
  'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ query: {} }) },
  '@/stores/user': { useUserStore: () => Vue.reactive({ activeDeptId: 'dept-a' }) },
  '@/utils/uav-component-capabilities': capabilities,
  '@/workspace-components/shared/component-feedback': { useComponentFeedback: () => () => undefined },
  '@element-plus/icons-vue': { FullScreen: {} },
  '@/components/PanelListPager.vue': {},
  '@/composables/usePanelList': usePanelList,
  '@/api/pagination': loadTs('src/api/pagination.ts'),
  '@/api/patrol': {
    getRoutes: async () => ({ list: [] }),
    getLiveStreams: async () => ({ list: [], onlineDeviceCount: 0 }),
    getUavFlightTaskOptions: async ({ pageNum, pageSize }) => {
      getFlightTaskCalls++
      return { list: pageNum === 1 ? tasks.slice(0, pageSize) : [], total: tasks.length }
    },
    getUavComponentUrl: async () => '',
  },
}
const source = readFileSync('src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue', 'utf8')
assert.match(source, /grid-template-rows: minmax\(300px, 1fr\) minmax\(190px, \.56fr\)/, '上方三块面板与多屏直播保持原来的上下比例，不再整体压矮多屏直播')
assert.match(source, /grid-template-columns: 290px minmax\(460px, 1fr\) 270px; grid-template-rows: minmax\(300px, 1fr\) minmax\(190px, \.56fr\)/, '历史飞行任务占最左列，开放组件回放居中并占据剩余宽度，直播设备位于最右列')
assert.match(source, /\.overview-main \{ display: contents; \}/, '让三个上方区块参与同一套网格布局')
assert.match(source, /\.route-panel \{ grid-column: 1; grid-row: 1 \/ 3; \}\.map-panel \{ grid-column: 2; grid-row: 1; \}\.device-panel \{ grid-column: 3; grid-row: 1; \}\.video-wall-panel \{ grid-column: 2 \/ 4; grid-row: 2; \}/, '历史任务跨两行居左，开放组件回放居中，直播设备在右侧，多屏直播横跨中右两列')
assert.match(source, /@media \(max-width: 1350px\)[^\n]*grid-template-columns: 230px minmax\(360px, 1fr\) 220px/, '中等宽度下历史任务、回放、设备的顺序保持')
assert.match(source, /@media \(max-width: 1120px\)[^\n]*grid-template-columns: clamp\(205px,22vw,230px\) minmax\(330px,1fr\) clamp\(190px,21vw,220px\)/, '窄屏下保持历史任务、回放、设备的顺序和可用宽度')
assert.doesNotMatch(source, /\.overview-main \{[^}]*grid-template-columns/, '三列网格由外层控制，历史任务在左侧跨两行')
assert.match(source, /<div ref="flightTaskList" class="flight-task-list" :aria-busy="tasksLoading">/, '历史任务列表容器需供分页器测量可用行数')
assert.match(source, /v-for="task in pagedFlightTasks"/, '列表只渲染当前页飞行任务')
assert.match(source, /<PanelListPager v-model="flightTaskPage" :total="filteredFlightTasks\.length" :size="flightTaskPageSize" aria-label="历史飞行任务分页" \/>/, '使用统一分页组件与文案')
assert.match(source, /<div class="flight-task-search-wrap">\s*<input v-model="flightTaskKeyword" class="ui-filter-search flight-task-search" placeholder="搜索任务名称、航线、设备或 ID" \/>\s*<\/div>/, '搜索框放进自带左右留白的容器，宽度 100% 不再加外边距导致溢出')
assert.match(source, /\.flight-task-search-wrap \{ flex: 0 0 auto; box-sizing: border-box; width: 100%; min-width: 0; padding: 10px 11px; \}/, '搜索框外层留白由容器承担')
assert.doesNotMatch(source, /\.flight-task-search \{[^}]*margin: 10px 11px/, '搜索框自身不能同时占 100% 宽又加左右外边距')

const exposed = 'flightTasks,filteredFlightTasks,pagedFlightTasks,flightTaskPage,flightTaskPageSize,flightTaskKeyword,loadOverview'
const compiled = compileScript(parse(source.replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor, { id: 'live-cruise-pagination-test' }).content
const module = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(id => {
  assert(id in deps, `Unexpected dependency: ${id}`)
  return deps[id]
}, module, module.exports)
const component = module.exports.default
component.render = () => null
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
let vm
const app = renderer.createApp({ render: () => Vue.h(component, { ref: value => { vm = value } }) })
globalThis.window = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout }
globalThis.document = { addEventListener() {}, removeEventListener() {}, fullscreenElement: null, body: {} }
app.mount({})
const flush = async () => { for (let i = 0; i < 15; i++) { await Promise.resolve(); await Vue.nextTick() } }
await flush()

assert.equal(vm.flightTasks.length, 25, '仍读取完整任务用于跨页搜索和可用数量统计')
assert.equal(vm.filteredFlightTasks.length, 25)
assert.equal(vm.flightTaskPageSize, 10)
assert.equal(vm.flightTaskPage, 1)
assert.equal(vm.pagedFlightTasks.length, 10, '第一页只展示一页数量，而不是把 25 条一页到底')
assert.ok(vm.pagedFlightTasks.every(task => task.availability === 'available'), '可用任务排在前面')
assert.equal(new Set(vm.pagedFlightTasks.map(task => task.id)).size, 10)

vm.flightTaskPage = 2
await flush()
assert.equal(vm.pagedFlightTasks.length, 10)
assert.equal(vm.flightTaskPage, 2)
const page2Ids = vm.pagedFlightTasks.map(task => task.id)
assert.ok(!page2Ids.includes('task-1'), '翻页后展示不同任务')
assert.ok(page2Ids.includes('task-16'))

vm.flightTaskPage = 3
await flush()
assert.equal(vm.pagedFlightTasks.length, 5, '最后一页展示剩余记录')

// 搜索范围仍覆盖全部任务，改变关键词回到第一页。
vm.flightTaskKeyword = '历史任务 2'
await flush()
assert.equal(vm.flightTaskPage, 1)
assert.ok(vm.filteredFlightTasks.length > 0 && vm.filteredFlightTasks.length < 25)
assert.ok(vm.pagedFlightTasks.every(task => task.name.includes('历史任务 2')))

// 手动刷新后也回到第一页。
vm.flightTaskKeyword = ''
vm.flightTaskPage = 2
await flush()
await vm.loadOverview()
await flush()
assert.equal(vm.flightTaskPage, 1)
assert.equal(vm.pagedFlightTasks.length, 10)
assert.ok(getFlightTaskCalls >= 2)

app.unmount()
console.log('PASS: live cruise history tasks are paginated on the left, playback is centered, the device panel is on the right and the video wall spans both right columns')
