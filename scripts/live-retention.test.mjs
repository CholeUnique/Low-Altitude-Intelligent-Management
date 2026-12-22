import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as Vue from 'vue'
import * as Router from 'vue-router'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'

function compile(path, deps) {
  const { descriptor } = parse(readFileSync(path, 'utf8'), { filename: path })
  const { content } = compileScript(descriptor, { id: 'retention', inlineTemplate: true })
  const js = ts.transpile(content, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })
  const exports = {}
  new Function('require', 'exports', js)(id => deps[id] ?? {}, exports)
  return exports.default
}

test('live wall survives tab and top navigation, expires and resets on session change', async () => {
  const user = Vue.reactive({ token: 'test', activeDeptId: 'A', hasPermission: () => true })
  const timers = new Map()
  const players = new Set()
  let nextId = 0
  let resets = 0
  const deps = {
    vue: Vue, 'vue-router': Router,
    '@/stores/user': { useUserStore: () => user },
    '@/utils/platform-brand': { getPlatformBrand: () => ({ title: 'test' }) },
    '@/api/patrol': { clearLiveCache: () => resets++ },
    '@/layouts/BusinessLayout.vue': { default: (_, { slots }) => Vue.h('main', slots.default()) },
    '@/composables/useSidebarCollapse': { useSidebarCollapse: () => Vue.ref(false) },
    '@/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue': { default: {
      setup() {
        const id = ++nextId
        Vue.onMounted(() => players.add(id))
        Vue.onUnmounted(() => players.delete(id))
        return () => Vue.h('iframe')
      },
    } },
  }
  const stub = () => Vue.h('span')
  for (const name of ['SidebarCollapseButton', 'SidebarSubmenu']) deps['@/components/' + name + '.vue'] = { default: stub }
  deps['@/workspace-components/fleet-overview/FleetOverviewPanel.vue'] = { default: stub }
  deps['@element-plus/icons-vue'] = new Proxy({}, { get: () => stub })
  const router = Router.createRouter({ history: Router.createMemoryHistory(), routes: [
    { name: 'uav-tasks', path: '/uav/:tab', component: compile('src/views/UavTasksView.vue', deps) },
    { name: 'other', path: '/other', component: { render: stub } },
  ] })
  const node = type => ({ type, children: [], style: {}, parent: null })
  const renderer = Vue.createRenderer({
    createElement: node, createText: node, createComment: node,
    insertStaticContent(html, parent, anchor) {
      const n = node(html)
      n.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, n)
      return [n, n]
    },
    patchProp() {}, setElementText() {}, setText() {},
    parentNode: n => n.parent, nextSibling: n => n.parent?.children[n.parent.children.indexOf(n) + 1],
    insert(n, parent, anchor) {
      if (n.parent) {
        assert.notEqual(n.type, 'iframe', 'Moving a live iframe can reload the player')
        n.parent.children.splice(n.parent.children.indexOf(n), 1)
      }
      n.parent = parent
      parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, n)
    },
    remove(n) {
      if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1)
      n.parent = null
    },
  })
  const app = renderer.createApp(compile('src/App.vue', deps))
  app.component('el-config-provider', (_, { slots }) => slots.default())
  app.use(router)
  const go = async path => { await router.push(path); await Vue.nextTick() }
  await go('/uav/live')
  const previous = { document: globalThis.document, setTimeout, clearTimeout }
  globalThis.document = { documentElement: { dataset: {} } }
  globalThis.setTimeout = (fn, ms) => { timers.set(fn, ms); return fn }
  globalThis.clearTimeout = fn => timers.delete(fn)
  try {
    app.mount(node('root'))
    assert.deepEqual([...players], [1])
    await go('/uav/fleet')
    await go('/other')
    assert.deepEqual([...timers.values()], [30000])
    await go('/uav/live')
    assert.equal(timers.size, 0)
    assert.deepEqual([...players], [1])
    await go('/other')
    timers.keys().next().value()
    await Vue.nextTick()
    assert.equal(players.size, 0)
    await go('/uav/live')
    assert.deepEqual([...players], [2])
    user.activeDeptId = 'B'
    await Vue.nextTick()
    assert.deepEqual([...players], [3])
    await go('/uav/fleet')
    user.token = ''
    await Vue.nextTick()
    assert.equal(players.size, 0)
    assert.equal(resets, 2)
  } finally {
    app.unmount()
    Object.assign(globalThis, previous)
  }
})
