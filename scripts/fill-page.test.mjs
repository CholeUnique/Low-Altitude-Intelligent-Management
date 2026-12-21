import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import * as Vue from 'vue'

test('panel pagination keeps the complete dataset and follows selection or filtering', async () => {
  const api = {}
  const code = ts.transpile(readFileSync('src/composables/usePanelList.ts', 'utf8'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  })
  new Function('exports', 'require', code)(api, name => name === 'vue' ? Vue : { useFillPage() {} })
  const items = Vue.ref(Array.from({ length: 42 }, (_, i) => ({ id: i + 1 })))
  const panel = Vue.ref({ scrollTop: 15 })
  const list = api.usePanelList(panel, items, '.spot-row')
  list.size.value = 9
  list.reveal(30)
  assert.equal(list.page.value, 4)
  assert.equal(list.offset.value, 27)
  assert.equal(list.rows.value[3].id, 31)
  assert.equal(items.value.length, 42)
  items.value = items.value.slice(0, 12)
  await Vue.nextTick()
  assert.equal(list.page.value, 2)
  assert.equal(list.rows.value.length, 3)
  list.reset()
  assert.equal(list.page.value, 1)
  assert.equal(panel.value.scrollTop, 0)
  items.value = []
  await Vue.nextTick()
  assert.equal(list.page.value, 1)
  assert.equal(list.rows.value.length, 0)
})

test('size follows the scroll viewport, including a partial last row', async () => {
  const code = ts.transpile(readFileSync('src/composables/useFillPage.ts', 'utf8'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  })
  let resize, requests = 0
  const api = {}
  class Observer {
    constructor(callback) { this.observe = () => { resize = callback } }
    disconnect() {}
  }
  new Function('exports', 'require', 'ResizeObserver', 'MutationObserver', 'requestAnimationFrame',
    'cancelAnimationFrame', 'getComputedStyle', code)(
    api, () => Vue, Observer, Observer, fn => fn(), () => {}, el => el.style || {},
  )
  const page = Vue.ref(1), size = Vue.ref(10), panel = Vue.shallowRef()
  const scope = Vue.effectScope()
  scope.run(() => api.useFillPage(panel, page, size, () => 51, () => requests++))
  const row = { getBoundingClientRect: () => ({ top: 43, height: 65 }) }
  panel.value = {
    offsetWidth: 1600, clientWidth: 1600, clientHeight: 748, clientTop: 0, scrollTop: 0,
    getAttribute: () => null,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelector: () => null,
    querySelectorAll: () => Array(size.value).fill(row),
  }
  await Vue.nextTick()
  resize()
  assert.equal(size.value, 11)
  resize()
  assert.equal(requests, 1)
  panel.value.scrollTop = 10
  page.value = 2
  await Vue.nextTick()
  assert.equal(panel.value.scrollTop, 0)
  panel.value.clientHeight = 43 + 8 * 65
  resize()
  assert.equal(size.value, 8)
  assert.equal(page.value, 2)
  panel.value.clientHeight++
  resize()
  assert.equal(size.value, 9)
  panel.value.style = { display: 'grid', gridTemplateColumns: '250px 250px 250px', rowGap: '8px' }
  panel.value.clientHeight = 43 + 65 + 8 + 20
  resize()
  assert.equal(size.value, 6)
  // Only the tbody scrolls. Its height already excludes the frozen header.
  const body = { clientWidth: 1000, clientHeight: 300, scrollTop: 0, clientTop: 0, getBoundingClientRect: () => ({ top: 43 }) }
  panel.value.style = {}
  panel.value.querySelector = selector => selector.endsWith('> tbody') ? body : null
  resize()
  assert.equal(size.value, 5)
  await Vue.nextTick()
  body.scrollTop = 25
  page.value++
  await Vue.nextTick()
  assert.equal(body.scrollTop, 0)
  scope.stop()
})

test('loading a fixed set of 10 spots cannot alternate between 6 and 7 rows', async () => {
  const code = ts.transpile(readFileSync('src/composables/useFillPage.ts', 'utf8'), {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  })
  const api = {}, events = {}, requests = []
  class Observer {
    constructor(callback) {
      this.observe = (_, options) => {
        if (!options) events.resize = callback
        if (options?.attributeFilter?.includes('aria-busy')) events.busy = callback
      }
    }
    disconnect() {}
  }
  new Function('exports', 'require', 'ResizeObserver', 'MutationObserver', 'requestAnimationFrame',
    'cancelAnimationFrame', 'getComputedStyle', code)(
    api, () => Vue, Observer, Observer, fn => fn(), () => {}, () => ({ marginBottom: '8px' }),
  )
  let busy = true
  const panel = Vue.shallowRef(), size = Vue.ref(10), scope = Vue.effectScope()
  scope.run(() => api.useFillPage(panel, Vue.ref(1), size, () => 10, () => requests.push(size.value), ':scope > button'))
  panel.value = {
    offsetWidth: 190, clientWidth: 175, clientHeight: 580, clientTop: 0, scrollTop: 0,
    getAttribute: name => name === 'aria-busy' ? String(busy) : null,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelector: () => null,
    querySelectorAll: () => [{ getBoundingClientRect: () => ({ top: busy ? 30 : 0, height: 86 }) }],
  }
  await Vue.nextTick()
  events.resize()
  assert.deepEqual(requests, [])
  for (let i = 0; i < 5; i++) {
    busy = false
    panel.value.clientWidth = 190
    events.busy()
    busy = true
    panel.value.clientWidth = 175
    events.resize()
  }
  assert.deepEqual(requests, [7])
  panel.value.clientHeight = 550
  events.resize()
  busy = false
  events.busy()
  assert.deepEqual(requests, [7, 6])
  scope.stop()
})
