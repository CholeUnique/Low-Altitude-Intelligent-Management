import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

/** 多屏直播全屏展示：每页 4/8/12/16 个窗口、分页、单击进入单画面与 Esc 返回。 */
function loadTs(path, deps = {}) {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(id => deps[id], module, module.exports)
  return module.exports
}
const useFillPage = loadTs('src/composables/useFillPage.ts', { vue: Vue })
const usePanelList = loadTs('src/composables/usePanelList.ts', { vue: Vue, './useFillPage': useFillPage })
const capabilities = loadTs('src/utils/uav-component-capabilities.ts')

const source = readFileSync('src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue', 'utf8')

// 面板右上角入口、顶部工具栏与全屏网格结构。
assert.match(source, /<div class="video-wall-tools">\s*<span class="video-wall-hint">[\s\S]*?<button type="button" class="video-wall-fullscreen"[^>]*@click="openVideoWallFullscreen"><FullScreen[^>]*\/>全屏展示<\/button>/, '多屏直播面板右上角需要全屏展示按钮')
assert.match(source, /const wallPageSizes: WallPageSize\[\] = \[1, 4, 8, 12, 16\]/, '每页可选 1/4/8/12/16 个窗口')
assert.match(source, /const wallPageSize = ref<WallPageSize>\(4\)/, '默认每页展示 4 个窗口')
assert.match(source, /<div class="wall-page-sizes" role="group" aria-label="每页直播窗口数量">/, '顶部菜单栏需要每页窗口数量选项')
assert.match(source, /<button v-for="size in wallPageSizes"[^>]*:aria-pressed="wallPageSize === size"/, '数量选项需反映当前选中状态')
assert.match(source, /<div class="wall-toolbar-pager" aria-label="直播窗口分页">/, '窗口总数多于一页时需可翻页')
assert.match(source, /<button type="button" class="wall-exit" title="退出全屏（Esc）" @click="closeVideoWallFullscreen">退出全屏<\/button>/, '顶部工具栏需有退出全屏按钮')
assert.match(source, /<div v-else class="video-wall" :class="\{ 'wall-grid': wallFullscreen \}" :style="wallGridStyle">/, '同一个多屏容器在普通/全屏模式间复用，仅切类名与网格样式')
assert.match(source, /<article v-for="stream in streams" :key="stream\.id" class="video-screen"/, '直播节点仍按 stream.id 保持同一套节点')
assert.match(source, /'wall-offpage': wallFullscreen && !streamOnWallPage\(stream\) && previewDeviceId !== stream\.id/, '非当前页窗口仅通过样式类隐藏，不能用 v-if/v-show 销毁重建')
assert.doesNotMatch(source, /wall-tile-number|wall-page-sizes-label|>每页窗口</, '全屏墙上不显示窗口序号，也不显示“每页窗口”文字标签')
assert.match(source, /<div class="wall-page-sizes" role="group" aria-label="每页直播窗口数量">\s*<button v-for="size in wallPageSizes"/, '数量选项组保留，但不再显示多余的字段标签')
assert.match(source, /\.wall-page-sizes \{[^}]*position: absolute;[^}]*top: 50%;[^}]*left: 50%;[^}]*transform: translate\(-50%, -50%\);/, '每页窗口数量选项在顶栏水平居中')
assert.match(source, /class="live-preview-close" :aria-label="wallFullscreen \? '返回多屏直播' : '退出全屏'"/, '全屏墙进入单画面后返回多屏，普通视图进入时仍为退出全屏')
assert.equal((source.match(/:src="stream\.embedUrl"/g) || []).length, 1, '壁纸/单画面共用唯一的一套直播 iframe，不能复制第二套')
assert.doesNotMatch(source, /v-show[^>]*streamOnWallPage|v-if="[^"]*streamOnWallPage/, '翻页和单画面切换不能以条件渲染重建 iframe')

const streams = Array.from({ length: 16 }, (_, index) => ({
  id: `cam-${index + 1}`, aircraftId: `DEV-${index + 1}`, aircraftName: `设备${index + 1}`,
  status: 'ONLINE', protocol: 'OTHER', embedUrl: `https://live.example/embed/${index + 1}`,
}))
let liveResponses = streams.map(item => ({ ...item }))
const deps = {
  vue: Vue,
  'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ query: {} }) },
  '@/stores/user': { useUserStore: () => Vue.reactive({ activeDeptId: 'dept-a' }) },
  '@/utils/uav-component-capabilities': capabilities,
  '@/workspace-components/shared/component-feedback': { useComponentFeedback: () => () => undefined },
  '@element-plus/icons-vue': { FullScreen: { render: () => Vue.h('span') } },
  '@/components/PanelListPager.vue': { render: () => Vue.h('div') },
  '@/composables/usePanelList': usePanelList,
  '@/api/pagination': loadTs('src/api/pagination.ts'),
  '@/api/patrol': {
    getRoutes: async () => ({ list: [] }),
    getLiveStreams: async publish => {
      const list = liveResponses.map(item => ({ ...item }))
      for (const item of list) publish(item)
      return { list, onlineDeviceCount: list.length }
    },
    getUavFlightTaskOptions: async () => ({ list: [], total: 0 }),
    getUavComponentUrl: async () => '',
  },
}
const exposed = 'streams,wallFullscreen,wallPage,wallPageSize,wallPageSizes,wallPageCount,wallPageStart,wallVisibleIds,wallColumns,wallRows,wallGridStyle,previewDeviceId,activeDeviceId,openVideoWallFullscreen,closeVideoWallFullscreen,setWallPageSize,changeWallPage,openPreview,closePreview,switchPreview,handlePreviewKeydown,loadOverview'
const compiled = compileScript(parse(source.replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor, { id: 'video-wall-fullscreen-test' }).content
const module = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(compiled, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(id => {
  assert(id in deps, `Unexpected dependency: ${id}`)
  return deps[id]
}, module, module.exports)
const component = module.exports.default
component.render = () => null
globalThis.window = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout }
globalThis.document = { addEventListener() {}, removeEventListener() {}, fullscreenElement: null, body: {} }
const renderer = Vue.createRenderer({ createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null })
let vm
const app = renderer.createApp({ render: () => Vue.h(component, { ref: value => { vm = value } }) })
app.mount({})
const settle = async (times = 20) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }
await settle()
assert.equal(vm.streams.length, 16)
assert.equal(vm.wallFullscreen, false, '普通视图默认不进入全屏墙')
assert.equal(vm.wallPageSize, 4)
const originalStreams = vm.streams
const originalFirst = vm.streams[0]
const originalArray = [...vm.streams]

// 进入全屏墙：默认 4 个、2x2 网格，只有第一批可见。
vm.openVideoWallFullscreen()
await settle()
assert.equal(vm.wallFullscreen, true)
assert.equal(vm.wallPageSize, 4)
assert.equal(vm.wallPage, 1)
assert.equal(vm.wallPageCount, 4)
assert.deepEqual([...vm.wallVisibleIds].sort(), ['cam-1', 'cam-2', 'cam-3', 'cam-4'])
assert.equal(vm.wallColumns, 2)
assert.equal(vm.wallRows, 2)
assert.deepEqual(vm.wallGridStyle, { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: 'repeat(2, minmax(0, 1fr))' })
assert.equal(vm.streams, originalStreams, '进入全屏不重建直播数组')
assert.equal(vm.streams[0], originalFirst, '直播对象引用保持稳定')
assert.deepEqual(vm.streams.map(item => item.id), originalArray.map(item => item.id), '窗口顺序不变')

// 1 画面：单列单行，每页只看一路。
vm.setWallPageSize(1)
await settle()
assert.equal(vm.wallPageSize, 1)
assert.equal(vm.wallPageCount, 16)
assert.equal(vm.wallColumns, 1)
assert.equal(vm.wallRows, 1)
assert.deepEqual([...vm.wallVisibleIds], ['cam-1'])
assert.deepEqual(vm.wallGridStyle, { gridTemplateColumns: 'repeat(1, minmax(0, 1fr))', gridTemplateRows: 'repeat(1, minmax(0, 1fr))' })
vm.changeWallPage(1)
await settle()
assert.deepEqual([...vm.wallVisibleIds], ['cam-2'], '1 画面时翻页只切换当前这一路')
vm.setWallPageSize(4)
await settle()
assert.equal(vm.wallPage, 1, '从 1 画面切回 4 画面时回到当前画面所在页')
assert.ok(vm.wallVisibleIds.has('cam-2'))

// 8 / 12 / 16 画面：4 列，分别 2 / 3 / 4 行；总数不足时一页装下全部。
vm.setWallPageSize(8)
await settle()
assert.equal(vm.wallPageSize, 8)
assert.equal(vm.wallPageCount, 2)
assert.equal(vm.wallColumns, 4)
assert.equal(vm.wallRows, 2)
assert.equal(vm.wallVisibleIds.size, 8)
assert.equal(vm.wallGridStyle.gridTemplateRows, 'repeat(2, minmax(0, 1fr))')
vm.changeWallPage(1)
await settle()
assert.equal(vm.wallPage, 2)
assert.deepEqual([...vm.wallVisibleIds].sort(), Array.from({ length: 8 }, (_, i) => `cam-${i + 9}`).sort())
vm.changeWallPage(1)
await settle()
assert.equal(vm.wallPage, 2, '最后一页继续下一页应被限制')
vm.changeWallPage(-1)
await settle()
assert.equal(vm.wallPage, 1)
vm.setWallPageSize(12)
await settle()
assert.equal(vm.wallPageCount, 2)
assert.equal(vm.wallRows, 3)
assert.equal(vm.wallVisibleIds.size, 12)
vm.changeWallPage(1)
await settle()
assert.equal(vm.wallVisibleIds.size, 4, '第二页只展示剩余 4 个窗口')
assert.deepEqual([...vm.wallVisibleIds].sort(), ['cam-13', 'cam-14', 'cam-15', 'cam-16'])
vm.setWallPageSize(16)
await settle()
assert.equal(vm.wallPageCount, 1)
assert.equal(vm.wallColumns, 4)
assert.equal(vm.wallRows, 4)
assert.equal(vm.wallVisibleIds.size, 16)
assert.equal(vm.streams, originalStreams)
assert.equal(vm.streams[0], originalFirst)

// 切换每页数量时，保持切换前正在看到的第一路直播仍在当前页。
vm.setWallPageSize(4)
await settle()
vm.changeWallPage(1) // 第 2 页：cam-5..8
await settle()
assert.equal(vm.wallPage, 2)
vm.setWallPageSize(8)
await settle()
assert.equal(vm.wallPage, 1, '4 -> 8 时第 2 页首个 cam-5 落在新第 1 页')
assert.ok(vm.wallVisibleIds.has('cam-5'), '切换数量后不丢失当前关注画面')

// 点击某个窗口进入单画面全屏：不改变直播数组或页面，单画面退出后仍回到多屏墙。
vm.openPreview(vm.streams[0])
await settle()
assert.equal(vm.previewDeviceId, 'cam-1')
assert.equal(vm.wallFullscreen, true, '点击窗口后仍隶属全屏墙')
assert.equal(vm.streams, originalStreams)
vm.closePreview()
await settle()
assert.equal(vm.previewDeviceId, '')
assert.equal(vm.wallFullscreen, true, '退出单画面应回到多屏墙')
assert.equal(vm.wallPage, 1)

// 单画面切换可跨页；目标窗口所在页同步，保证复用的节点处于可见状态。
vm.setWallPageSize(4)
await settle()
vm.openPreview(vm.streams[0])
await settle()
vm.handlePreviewKeydown({ key: 'ArrowLeft', preventDefault() {} })
await settle()
assert.equal(vm.previewDeviceId, 'cam-16', '方向键可循环切换')
assert.equal(vm.wallPage, 4, '切到其他页的窗口时同步翻页')
assert.ok(vm.wallVisibleIds.has('cam-16'), '单画面目标窗口在可见页中')
assert.equal(vm.wallFullscreen, true)

// Esc：先退出单画面，再退出全屏墙；不能一次越级关闭。
let prevented = 0
vm.handlePreviewKeydown({ key: 'Escape', preventDefault() { prevented++ } })
await settle()
assert.equal(prevented, 1)
assert.equal(vm.previewDeviceId, '', 'Esc 先退出单画面')
assert.equal(vm.wallFullscreen, true, '单画面退出后仍留在多屏墙')
vm.handlePreviewKeydown({ key: 'Escape', preventDefault() { prevented++ } })
await settle()
assert.equal(prevented, 2)
assert.equal(vm.wallFullscreen, false, '再次 Esc 退出全屏墙')
assert.equal(vm.wallPage, 4, '退出后保留翻页位置（下次打开重新回到第 1 页）')

// 再次进入重置默认 4 个窗口，退出按钮等价 Esc。
vm.openVideoWallFullscreen()
await settle()
assert.equal(vm.wallPageSize, 4)
assert.equal(vm.wallPage, 1)
vm.closeVideoWallFullscreen()
await settle()
assert.equal(vm.wallFullscreen, false)

// 刷新后无直播时自动退出全屏墙，避免空白遮罩。
vm.openVideoWallFullscreen()
await settle()
liveResponses = []
await vm.loadOverview()
await settle()
assert.equal(vm.wallFullscreen, false, '无直播可播时退出全屏墙')
assert.equal(vm.streams.length, 0)
vm.openVideoWallFullscreen()
await settle()
assert.equal(vm.wallFullscreen, false, '无直播时不能进入全屏墙')

app.unmount()
console.log('PASS: multi-screen wall fullscreen defaults to 4 windows, offers 1/4/8/12/16, previews one stream and preserves the single iframe set')
