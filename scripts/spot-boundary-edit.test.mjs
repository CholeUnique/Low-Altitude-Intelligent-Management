import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'

const require = createRequire(import.meta.url), module = { exports: {} }
new Function('require', 'module', 'exports', ts.transpileModule(readFileSync('src/utils/spot-boundary-edit.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText)(require, module, module.exports)
const { moveBoundaryVertex } = module.exports
const geometry = { type: 'MultiPolygon', coordinates: [[[[1, 1, 8], [2, 1, 8], [2, 2, 8], [1, 1, 8]], [[1.1, 1.1], [1.2, 1.1], [1.2, 1.2], [1.1, 1.1]]], [[[4, 4], [5, 4], [5, 5], [4, 4]]]] }
const original = JSON.stringify(geometry)
const changed = moveBoundaryVertex(geometry, 0, 0, 0, 1.5, 1.6)
assert.deepEqual(changed.coordinates[0][0][0], [1.5, 1.6, 8])
assert.deepEqual(changed.coordinates[0][0].at(-1), [1.5, 1.6, 8])
assert.deepEqual(changed.coordinates[0][1], geometry.coordinates[0][1])
assert.deepEqual(changed.coordinates[1], geometry.coordinates[1])
assert.equal(JSON.stringify(geometry), original)
const holeChanged = moveBoundaryVertex(changed, 0, 1, 1, 1.3, 1.4)
assert.deepEqual(holeChanged.coordinates[0][1][1], [1.3, 1.4])
assert.deepEqual(holeChanged.coordinates[0][1].at(-1), [1.1, 1.1])
console.log('PASS: vertex edits preserve ring closure, holes, other polygons and original geometry')
