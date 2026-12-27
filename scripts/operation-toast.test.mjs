import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import * as Vue from 'vue'
import ts from 'typescript'

const source = readFileSync('src/components/OperationToast.vue', 'utf8')
const script = compileScript(parse(source).descriptor, { id: 'toast' })
const { outputText } = ts.transpileModule(script.content, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const messages = []
const exports = {}
globalThis.document = { body: {} }
const ElMessage = options => {
  messages.push(options)
  return { close: options.onClose }
}
new Function('exports', 'require', outputText)(exports, id => id === 'vue' ? Vue : { ElMessage })
const state = Vue.reactive({ modelValue: '', type: 'success' })
const renderer = Vue.createRenderer({
  createComment: () => ({}), insert() {}, remove() {}, parentNode: () => null, nextSibling: () => null,
})
exports.default.render = () => null
const app = renderer.createApp({
  render: () => Vue.h(exports.default, { ...state, 'onUpdate:modelValue': value => { state.modelValue = value } }),
})
app.mount({})
assert.equal(messages.length, 0)
state.modelValue = '图斑已彻底删除'
await Vue.nextTick()
assert.equal(messages[0].appendTo, document.body)
assert.equal(messages[0].duration, 3000)
assert.equal(messages[0].type, 'success')
state.type = 'error'
state.modelValue = '创建失败'
await Vue.nextTick()
assert.equal(state.modelValue, '创建失败', '上条消息关闭不应清空新消息')
assert.equal(messages[1].duration, 6000)
assert.equal(messages[1].showClose, true)
messages[1].onClose()
await Vue.nextTick()
assert.equal(state.modelValue, '')
state.modelValue = '创建失败'
await Vue.nextTick()
assert.equal(messages.length, 3, '同一操作再次失败时仍可提示')
app.unmount()
