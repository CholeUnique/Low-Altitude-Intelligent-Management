import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import axios, { AxiosError } from 'axios'
import ts from 'typescript'

function loadApi(name, dependencies) {
  const source = readFileSync('src/api/' + name + '.ts', 'utf8').replaceAll('import.meta.env.', 'env.')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  new Function('exports', 'require', 'localStorage', 'env', outputText)(
    exports, id => dependencies[id] ?? {}, { getItem: () => null }, {},
  )
  return exports
}

test('已审核图斑创建监测任务保留网关 404，重试沿用原图斑和幂等键', async () => {
  const client = loadApi('client', { axios: { default: axios } })
  const api = loadApi('recognition-spot', { './client': client })
  const requests = []
  client.apiClient.defaults.adapter = async config => {
    requests.push({ path: config.url, body: JSON.parse(config.data) })
    if (requests.length === 1) {
      throw new AxiosError('Not found', 'ERR_BAD_REQUEST', config, null, {
        config, status: 404, headers: { 'content-type': 'text/html' }, data: 'Sorry, Page Not Found',
      })
    }
    return { config, status: 200, headers: {}, data: '{"code":"0","data":{"spotId":25,"taskId":1234567890123456789}}' }
  }
  const nodes = ['立项前', '施工中', '验收', '维护'].map((name, i) => ({
    name, nodeTime: '2026-11-' + String(1 + i * 8).padStart(2, '0') + 'T12:00:00',
  }))
  const create = () => api.createMonitorForSpot('3', '25', nodes, 'LAND_RECLAMATION_SUPERVISE')
  await assert.rejects(create(), /HTTP 404/)
  assert.equal(await create(), '1234567890123456789')
  assert.deepEqual(requests[0], {
    path: '/v1/biz/recognition/spot/reclamation/monitor/create',
    body: { deptId: '3', abnormalId: '25', sceneCode: 'LAND_RECLAMATION_SUPERVISE', nodes, idempotencyKey: 'reclamation-monitor-25' },
  })
  assert.deepEqual(requests[1], requests[0])
  await api.createMonitorForSpot('3', '25', nodes, 'LAND_SUPPLY_POST_SUPERVISE')
  assert.equal(requests[2].path, requests[0].path)
  assert.equal(requests[2].body.sceneCode, 'LAND_SUPPLY_POST_SUPERVISE')
  assert.equal(requests[2].body.idempotencyKey, 'supply-monitor-25')
})
