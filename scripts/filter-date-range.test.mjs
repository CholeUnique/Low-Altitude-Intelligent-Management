import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

// runtime-dom 的指令钩子会读取这些全局对象。
globalThis.Document = class {}
globalThis.ShadowRoot = class {}
globalThis.window = { innerWidth: 1600, innerHeight: 900, location: { origin: 'http://localhost' }, addEventListener() {}, removeEventListener() {} }
globalThis.document = { activeElement: null }

/**
 * 筛选栏的时间范围面板统一行为：
 * - 清空只清掉面板内草稿选区，不收起面板、不立即提交，方便继续选择；
 * - 取消/关闭不提交；
 * - 只有点击“确认”才提交时间范围（或提交清空后的空范围）并收起面板。
 */
function load(source, deps = {}) {
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(id => {
    if (!(id in deps)) throw new Error(`Unexpected dependency: ${id}`)
    return deps[id]
  }, module, module.exports)
  return module.exports
}

const icon = name => Vue.defineComponent({ name, setup: () => () => Vue.h('svg') })
let hideCalls = 0
let enterValue = undefined
const Popover = Vue.defineComponent({
  name: 'ElPopover',
  inheritAttrs: false,
  props: ['width'],
  emits: ['before-enter', 'before-leave'],
  setup(props, { slots, emit, expose }) {
    expose({ hide: () => { hideCalls += 1 } })
    return () => Vue.h(Vue.Fragment, [slots.reference?.(), slots.default?.()])
  },
})

// 组件模板里 ElPopover 由 unplugin 全局注册；测试中通过 app 全局组件提供。
const source = readFileSync('src/components/FilterDateRange.vue', 'utf8').replace('</script>',
  'defineExpose({ first, last, incomplete, begin, pick, clear, confirmRange, close });\n</script>')
const { descriptor } = parse(source)
const compiled = compileScript(descriptor, { id: 'filter-date-range', inlineTemplate: true }).content

function node(type, text = '') {
  const listeners = new Map()
  return { type, text, tagName: type.toUpperCase(), children: [], props: {}, parent: null,
    addEventListener(name, handler, options) { const entries = listeners.get(name) || []; entries.push({ handler, options }); listeners.set(name, entries) },
    removeEventListener(name, handler) { listeners.set(name, (listeners.get(name) || []).filter(item => item.handler !== handler)) },
    dispatch(name) { for (const item of [...(listeners.get(name) || [])]) { item.handler({ type: name }); if (item.options?.once) this.removeEventListener(name, item.handler) } },
    setAttribute() {}, removeAttribute() {}, getRootNode: () => ({}), focus() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 0, width: 0, height: 0 }),
  }
}
const renderer = Vue.createRenderer({
  createElement: type => node(type), createText: text => node('text', text), createComment: text => node('comment', text),
  insertStaticContent(content, parent, anchor) { const child = node('static', content); child.parent = parent; const i = parent.children.indexOf(anchor); if (i < 0) parent.children.push(child); else parent.children.splice(i, 0, child); return [child, child] },
  insert(child, parent, anchor) { if (child.parent) this.remove(child); child.parent = parent; const i = parent.children.indexOf(anchor); if (i < 0) parent.children.push(child); else parent.children.splice(i, 0, child) },
  remove(child) { const i = child.parent?.children.indexOf(child); if (i >= 0) child.parent.children.splice(i, 1); child.parent = null },
  setText(item, text) { item.text = text }, setElementText(item, text) { item.text = text; item.children = [] },
  parentNode: item => item.parent, nextSibling: item => item.parent?.children[item.parent.children.indexOf(item) + 1],
  patchProp(item, name, before, after) { item.props[name] = after },
})

function mount(props) {
  const updates = []
  const deps = {
    vue: Vue,
    '@element-plus/icons-vue': { Calendar: icon('Calendar'), ArrowLeft: icon('ArrowLeft'), ArrowRight: icon('ArrowRight'), DArrowLeft: icon('DArrowLeft'), DArrowRight: icon('DArrowRight') },
    'element-plus': { ElPopover: Popover },
  }
  const mod = load(compiled, deps)
  const component = mod.default
  const root = node('root')
  let vm
  const app = renderer.createApp({ render: () => Vue.h(component, { ...props, 'onUpdate:modelValue': value => updates.push(value), ref: value => { vm = value } }) })
  app.component('ElPopover', Popover)
  app.mount(root)
  return { vm, updates, app }
}

const tick = async () => { for (let i = 0; i < 10; i++) { await Promise.resolve(); await Vue.nextTick() } }

// ---- 日期模式（筛选栏默认用法）----
hideCalls = 0
const { vm, updates } = mount({ modelValue: [] })
await tick()
vm.begin()
await tick()
assert.match(compileScript(descriptor, { id: 'tpl', inlineTemplate: true }).content, /确认/, '面板必须有确认按钮')

// 选完起止日期不自动提交、不收起
vm.pick('2026-12-02')
vm.pick('2026-12-10')
await tick()
assert.deepEqual(updates, [], '选完日期后不应自动提交')
assert.equal(hideCalls, 0, '选完日期后不应自动收起')
assert.equal(vm.first, '2026-12-02')
assert.equal(vm.last, '2026-12-10')

// 只选开始日期：确认按钮禁用
vm.pick('2026-12-05')
await tick()
assert.equal(vm.incomplete, true, '只选开始日期时未选完，应禁用确认')
vm.confirmRange()
assert.deepEqual(updates, [], '未选完日期时确认不应提交')

// 清空：只清草稿，不提交、不收起
vm.pick('2026-12-12')
await tick()
vm.clear()
await tick()
assert.deepEqual(updates, [], '点击清空不应立即提交')
assert.equal(hideCalls, 0, '点击清空不应收起面板')
assert.equal(vm.first, '', '清空后草稿选区的开始日期应为空')
assert.equal(vm.last, '', '清空后草稿选区的结束日期应为空')

// 清空后继续选择，点确认才提交并收起
vm.pick('2026-12-03')
vm.pick('2026-12-08')
await tick()
assert.deepEqual(updates, [], '继续选择时仍不提交')
vm.confirmRange()
await tick()
assert.deepEqual(updates, [['2026-12-03', '2026-12-08']], '确认后提交所选范围')
assert.ok(hideCalls > 0, '确认后应收起面板')

// 取消不提交
hideCalls = 0
vm.pick('2026-12-04')
vm.close()
await tick()
assert.deepEqual(updates, [['2026-12-03', '2026-12-08']], '取消/关闭不应提交新选择')
assert.ok(hideCalls > 0, '取消应关闭面板')

// 清空后直接确认：提交空范围（清除已应用的筛选）
hideCalls = 0
vm.clear()
await tick()
vm.confirmRange()
await tick()
assert.deepEqual(updates.at(-1), [], '清空后确认应提交清空条件')
assert.ok(hideCalls > 0)

// ---- 带时间输出模式（操作日志）----
// 时间筛选面板不再提供起止时间点输入，固定为开始日 00:00:00、结束日 23:59:59。
const template = compileScript(descriptor, { id: 'tpl', inlineTemplate: true }).content
assert.doesNotMatch(template, /type="time"/, '面板不应再有起止时间点输入框')
assert.doesNotMatch(template, /aria-label="开始时间"/, '面板不应再有开始时间选择')
assert.doesNotMatch(template, /aria-label="结束时间"/, '面板不应再有结束时间选择')

hideCalls = 0
const timed = mount({ modelValue: [], withTime: true })
await tick()
timed.vm.begin()
await tick()
timed.vm.pick('2026-12-01')
timed.vm.pick('2026-12-02')
await tick()
// 选完两个日期也不会自动提交
assert.deepEqual(timed.updates, [], '带时间输出模式也不能自动提交')
timed.vm.confirmRange()
await tick()
assert.deepEqual(timed.updates, [['2026-12-01T00:00:00', '2026-12-02T23:59:59']], '时间模式确认后固定提交 00:00:00 至 23:59:59 的整日范围')

// 旧数据带具体时间：重新打开面板后只保留日期，确认后仍按整日范围提交
const legacy = mount({ modelValue: ['2026-12-01T19:00', '2026-12-02T08:00'], withTime: true })
await tick()
legacy.vm.begin()
await tick()
assert.equal(legacy.vm.first, '2026-12-01')
assert.equal(legacy.vm.last, '2026-12-02')
legacy.vm.confirmRange()
await tick()
assert.deepEqual(legacy.updates, [['2026-12-01T00:00:00', '2026-12-02T23:59:59']], '已有时间点被统一为整日默认时间')

console.log('PASS: filter date range requires confirm, clear keeps panel open, and cancel discards changes')
