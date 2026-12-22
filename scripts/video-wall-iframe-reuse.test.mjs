import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'

/**
 * 用最小的自定义渲染器挂载真实模板，确认进入全屏墙、切换每页数量、翻页、
 * 点击单画面并通过方向键跨页时，直播 iframe 节点始终是同一批，没有被销毁重建。
 */
function transpile(source) {
  return ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
}
function loadTs(path, deps = {}) {
  const module = { exports: {} }
  new Function('require', 'module', 'exports', transpile(readFileSync(path, 'utf8')))(name => deps[name], module, module.exports)
  return module.exports
}

let sequence = 0
class TestNode {
  constructor(tag = '#text', text = '') {
    this.id = ++sequence
    this.tag = tag
    this.text = text
    this.children = []
    this.parentNode = null
    this.props = {}
    this.style = {}
    this.className = ''
    this.popoverOpen = false
    this.clientHeight = 0
    this.clientWidth = 0
    this.nodeType = tag === '#text' ? 3 : tag === '#comment' ? 8 : 1
  }
  get nextSibling() {
    const parent = this.parentNode
    if (!parent) return null
    return parent.children[parent.children.indexOf(this) + 1] || null
  }
  get textContent() { return this.tag === '#text' ? this.text : this.children.map(child => child.textContent).join('') }
  set textContent(value) { this.text = String(value ?? '') }
  querySelector() { return null }
  querySelectorAll() { return [] }
  addEventListener() {}
  removeEventListener() {}
  focus() {}
  showPopover() { this.popoverOpen = true }
  hidePopover() { this.popoverOpen = false }
  getAttribute(name) { return this.props[name] ?? null }
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 } }
}

const removedIframes = []
const createdByTag = new Map()
const nodeOps = {
  createElement: tag => {
    const node = new TestNode(tag)
    createdByTag.set(tag, (createdByTag.get(tag) || 0) + 1)
    return node
  },
  createText: text => new TestNode('#text', text),
  createComment: text => new TestNode('#comment', text),
  setText(node, text) { node.text = text },
  setElementText(node, text) { node.children = text ? [new TestNode('#text', text)] : [] },
  insert(child, parent, anchor) {
    if (child.parentNode) nodeOps.remove(child)
    const index = anchor ? parent.children.indexOf(anchor) : parent.children.length
    if (index < 0) throw new Error('anchor not found')
    parent.children.splice(index, 0, child)
    child.parentNode = parent
  },
  remove(child) {
    if (child.tag === 'iframe') removedIframes.push(child.id)
    const parent = child.parentNode
    if (!parent) return
    const index = parent.children.indexOf(child)
    if (index >= 0) parent.children.splice(index, 1)
    child.parentNode = null
  },
  parentNode: node => node.parentNode,
  nextSibling: node => node.nextSibling,
  setScopeId(node, id) { node.scopeId = id },
  cloneNode: node => {
    const copy = new TestNode(node.tag, node.text)
    Object.assign(copy, { className: node.className, style: { ...node.style }, props: { ...node.props } })
    return copy
  },
  insertStaticContent() {
    throw new Error('Unexpected static hoisted content in the live wall template')
  },
}
function patchProp(node, key, previous, next) {
  if (key === 'class') { node.className = next || ''; node.props[key] = next; return }
  if (key === 'style') { node.style = next || {}; node.props[key] = next; return }
  if (key === 'popover') { node.popover = next; node.props[key] = next; return }
  node.props[key] = next
  if (key === 'value' || key === 'disabled' || key === 'tabindex' || key === 'title' || key === 'role' || key === 'inert') node[key] = next
}
const renderer = Vue.createRenderer({ ...nodeOps, patchProp })

globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.MutationObserver = class { observe() {} disconnect() {} }
globalThis.requestAnimationFrame = () => 0
globalThis.cancelAnimationFrame = () => {}
globalThis.getComputedStyle = () => ({ display: 'block', gridTemplateColumns: '', rowGap: '' })
globalThis.window = { addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout }
globalThis.document = { addEventListener() {}, removeEventListener() {}, fullscreenElement: null, body: {} }

const streams = Array.from({ length: 16 }, (_, index) => ({
  id: `cam-${index + 1}`, aircraftId: `DEV-${index + 1}`, aircraftName: `设备${index + 1}`,
  status: 'ONLINE', protocol: 'OTHER', embedUrl: `https://live.example/embed/${index + 1}`,
}))
let liveResponses = streams.map(item => ({ ...item }))
const useFillPage = loadTs('src/composables/useFillPage.ts', { vue: Vue })
const usePanelList = loadTs('src/composables/usePanelList.ts', { vue: Vue, './useFillPage': useFillPage })
const capabilities = loadTs('src/utils/uav-component-capabilities.ts')
const deps = {
  vue: Vue,
  'vue-router': { useRouter: () => ({ push() {} }), useRoute: () => ({ query: {} }) },
  '@/stores/user': { useUserStore: () => Vue.reactive({ activeDeptId: 'dept-a' }) },
  '@/utils/uav-component-capabilities': capabilities,
  '@/workspace-components/shared/component-feedback': { useComponentFeedback: () => () => undefined },
  '@element-plus/icons-vue': { FullScreen: { name: 'FullScreen', render: () => Vue.h('span') } },
  '@/components/PanelListPager.vue': { name: 'PanelListPager', props: ['modelValue', 'total', 'size'], emits: ['update:modelValue'], render: () => Vue.h('div') },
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

const filename = 'src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue'
const exposed = 'streams,wallFullscreen,wallPage,wallPageSize,previewDeviceId,openVideoWallFullscreen,closeVideoWallFullscreen,setWallPageSize,changeWallPage,openPreview,closePreview,switchPreview,handlePreviewKeydown'
const descriptor = parse(readFileSync(filename, 'utf8').replace('</script>', `defineExpose({ ${exposed} })\n</script>`)).descriptor
const script = compileScript(descriptor, { id: 'video-wall-dom' })
const scriptModule = { exports: {} }
new Function('require', 'module', 'exports', transpile(script.content))(name => {
  assert(name in deps, `Unexpected script dependency: ${name}`)
  return deps[name]
}, scriptModule, scriptModule.exports)
const component = scriptModule.exports.default
const template = compileTemplate({
  source: descriptor.template.content, filename, id: 'video-wall-dom',
  compilerOptions: { bindingMetadata: script.bindings },
})
assert.deepEqual(template.errors, [], '模板应无编译错误')
const templateModule = { exports: {} }
new Function('require', 'module', 'exports', transpile(template.code))(name => {
  assert.equal(name, 'vue')
  return Vue
}, templateModule, templateModule.exports)
component.render = templateModule.exports.render
component.__file = filename

let vm
const root = new TestNode('div')
const app = renderer.createApp({ render: () => Vue.h(component, { ref: value => { vm = value } }) })
// 自定义渲染器测试中未挂载的第三方图标/分页占位组件会产生该提示；本测试关注的是 iframe 节点身份。
app.config.warnHandler = (message) => {
  if (String(message).includes('Invalid vnode type when creating vnode')) return
  console.warn(message)
}
app.mount(root)
const settle = async (times = 25) => { for (let i = 0; i < times; i++) { await Promise.resolve(); await Vue.nextTick() } }
await settle()

const find = (node, predicate, found = []) => {
  if (predicate(node)) found.push(node)
  for (const child of node.children || []) find(child, predicate, found)
  return found
}
const iframes = () => find(root, node => node.tag === 'iframe')
assert.equal(vm.streams.length, 16)
assert.equal(iframes().length, 16, '初始普通视图渲染 16 个直播 iframe')
const initialIframes = iframes()
const initialIds = initialIframes.map(frame => frame.id)
assert.equal(removedIframes.length, 0)

// 进入全屏墙：只有同一批 iframe 节点切换 CSS 类与网格样式。
vm.openVideoWallFullscreen()
await settle()
assert.equal(vm.wallFullscreen, true)
assert.deepEqual(iframes().map(frame => frame.id), initialIds, '进入全屏墙不替换 iframe')
assert.equal(removedIframes.length, 0)
const wall = find(root, node => node.className.includes('wall-fullscreen'))
assert.ok(wall.length > 0, '全屏墙类已应用')
assert.ok(find(root, node => node.className.includes('wall-grid')).length > 0)
const grid = find(root, node => node.className.includes('wall-grid'))[0]
assert.equal(grid.style.gridTemplateColumns, 'repeat(2, minmax(0, 1fr))')
assert.equal(grid.style.gridTemplateRows, 'repeat(2, minmax(0, 1fr))')
assert.equal(find(root, node => node.className.includes('wall-offpage')).length, 12, '其余 12 个窗口只是隐藏，节点仍在')
assert.ok(initialIframes.every(frame => frame.parentNode && find(root, node => node === frame).length === 1), '全屏后 iframe 仍在原树中')

// 逐个切换容量与页码（虚拟样式类由状态驱动，节点不应增删）。
for (const size of [1, 8, 12, 16, 4]) {
  vm.setWallPageSize(size)
  await settle()
  assert.deepEqual(iframes().map(frame => frame.id), initialIds, `切换每页 ${size} 路后仍复用原 iframe`)
  assert.equal(removedIframes.length, 0)
}
vm.setWallPageSize(8)
await settle()
vm.changeWallPage(1)
await settle()
assert.equal(vm.wallPage, 2)
assert.deepEqual(iframes().map(frame => frame.id), initialIds, '翻页只隐藏非当前页窗口，不重建 iframe')
assert.equal(removedIframes.length, 0)

// 点击某一路进入单画面：使用同一 article/iframe（popover 固定层），关闭后返回墙。
const selected = iframes()[1]
vm.openPreview(vm.streams[1])
await settle()
assert.equal(vm.previewDeviceId, 'cam-2')
assert.ok(find(root, node => node.className.includes('live-preview-stage')).length === 1)
const previewArticle = find(root, node => node.className.includes('live-preview-stage'))
assert.equal(previewArticle.length, 1)
assert.equal(selected.parentNode, previewArticle[0], '进入单画面后原 iframe 仍在原 article 内')
assert.equal(iframes().length, 16)
assert.equal(removedIframes.length, 0)
assert.ok(previewArticle[0].popoverOpen, '复用节点通过 popover 进入顶层全屏')

// 方向键跨页切换，仍不重建。
vm.handlePreviewKeydown({ key: 'ArrowRight', preventDefault() {} })
await settle()
assert.equal(vm.previewDeviceId, 'cam-3')
assert.deepEqual(iframes().map(frame => frame.id), initialIds)
assert.equal(removedIframes.length, 0)
vm.closePreview()
await settle()
assert.equal(vm.previewDeviceId, '')
assert.equal(vm.wallFullscreen, true, '退出单画面返回多屏墙')
assert.deepEqual(iframes().map(frame => frame.id), initialIds)
assert.equal(removedIframes.length, 0)

// 退出全屏墙回到普通多屏直播，同样零重建。
vm.closeVideoWallFullscreen()
await settle()
assert.equal(vm.wallFullscreen, false)
assert.deepEqual(iframes().map(frame => frame.id), initialIds)
assert.equal(removedIframes.length, 0)

app.unmount()
console.log('PASS: the same iframe DOM nodes survive wall fullscreen, page-size changes, paging and single-stream preview')
