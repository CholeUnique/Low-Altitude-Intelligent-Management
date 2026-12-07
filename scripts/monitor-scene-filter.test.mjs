import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { resolve } from 'node:path'

const result = await build({ entryPoints: ['src/utils/scene-visibility.ts'], bundle: true, platform: 'node', format: 'esm', write: false, alias: { '@': resolve('src') } })
const { distinctMonitorScenes } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`)
for (const reclamation of ['LAND_RECLAMATION', 'LAND_RECLAMATION_SUPERVISE']) {
  for (const supply of ['LAND_SUPPLY_INSPECTION', 'LAND_SUPPLY_POST_SUPERVISE']) {
    assert.equal(distinctMonitorScenes(reclamation, supply), true)
    assert.equal(distinctMonitorScenes(supply, reclamation), true)
  }
}
assert.equal(distinctMonitorScenes('LAND_RECLAMATION', 'LAND_RECLAMATION_SUPERVISE'), false)
assert.equal(distinctMonitorScenes('LAND_SUPPLY_INSPECTION', 'LAND_SUPPLY_POST_SUPERVISE'), false)
assert.equal(distinctMonitorScenes('FOREST_LAW_ENFORCE', 'LAND_RECLAMATION_SUPERVISE'), false)
console.log('PASS: reclamation and land supply scene filters remain distinct')
