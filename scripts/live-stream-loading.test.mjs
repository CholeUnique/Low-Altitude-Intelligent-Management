import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { parse } from '@vue/compiler-sfc'

test('same live screen can reopen after Vue removes its popover attribute', () => {
  const panel = readFileSync('src/workspace-components/realtime-cruise/GlobalLiveCruisePanel.vue', 'utf8')
  const script = parse(panel).descriptor.scriptSetup.content
  const ast = ts.createSourceFile('panel.ts', script, ts.ScriptTarget.Latest, true)
  const directive = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'vPreview')
  const update = new Function(ts.transpile(directive.getText(ast)) + '\nreturn vPreview')()
  let opens = 0
  const screen = {
    showPopover() { opens++ },
    hidePopover() { throw new Error('popover attribute already removed') },
    querySelector() { return null },
  }
  for (let i = 0; i < 3; i++) {
    update(screen, { value: true, oldValue: false })
    update(screen, { value: true, oldValue: true })
    update(screen, { value: false, oldValue: true })
  }
  assert.equal(opens, 3)
})

const source = readFileSync('src/api/patrol.ts', 'utf8')
  .replace('import.meta.env.VITE_DAS_FLY_LIVE_EMBED_URL', 'undefined')
const compiled = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })

function setup(devices, share) {
  const session = { access_token: 'a', active_dept_id: '1' }
  const api = {}
  const apiClient = {
    async post(path, { sn }) {
      if (path === '/v1/uav/device/page') return { records: devices.map(sn => ({ sn, online: 1 })) }
      assert.equal(path, '/v1/uav/live/share-code')
      return share(sn)
    },
  }
  new Function('require', 'exports', 'localStorage', compiled)(
    () => ({ apiClient }), api, { getItem: key => session[key] },
  )
  return { session, load: api.getLiveStreams }
}

test('fast feed publishes first and concurrent callers share pending requests', async () => {
  let release
  const slow = new Promise(resolve => { release = resolve })
  const calls = [], ready = []
  const { load } = setup(['slow', 'fast'], async sn => {
    calls.push(sn)
    if (sn === 'slow') await slow
    return { code: sn, expireTime: Date.now() + 60000 }
  })
  const first = load(stream => ready.push(stream.id))
  const second = load()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(ready, ['fast'])
  release()
  await Promise.all([first, second])
  assert.deepEqual(ready, ['fast', 'slow'])
  assert.deepEqual(calls, ['slow', 'fast'])
})

test('reuse only valid shares within the same department and session', async () => {
  let count = 0
  const { session, load } = setup(['a'], () => ({
    code: String(++count), expireTime: Math.floor(Date.now() / 1000) + 300,
  }))
  await load()
  await load()
  assert.equal(count, 1)
  session.active_dept_id = '2'
  await load()
  session.access_token = 'b'
  await load()
  assert.equal(count, 3)
})

test('retry errors and avoid caching expired, near-expiry or undated shares', async () => {
  let count = 0
  const { load } = setup(['a'], () => {
    if (++count === 1) throw new Error('unavailable')
    return { code: 'ok', expireTime: [undefined, undefined, Date.now() - 1000, Date.now() + 5000][count] }
  })
  assert.equal((await load()).total, 0)
  for (let i = 0; i < 4; i++) assert.equal((await load()).total, 1)
  assert.equal(count, 5)
})
