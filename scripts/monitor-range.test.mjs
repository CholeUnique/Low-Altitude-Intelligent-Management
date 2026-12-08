import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import ts from 'typescript'
const shape={type:'Polygon',coordinates:[[[119,32],[120,32],[120,33],[119,32]]]}
let item={id:'99',topicCode:'LAND_RECLAMATION_SUPERVISE',objectType:'PLOT',geometryJson:JSON.stringify(shape),area:6000,name:'监测地块'}
const requests=[]
const deps={'./client':{apiClient:{post:async(path,body)=>{requests.push({path,body});return item}}},'@/utils/land-supervision-adapter':{landPolygons:value=>{try{return JSON.parse(value)}catch{return undefined}}}}
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(readFileSync('src/api/monitor.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,name);return deps[name]},module,module.exports)
const {monitorRange}=module.exports
const result=await monitorRange('99','2','LAND_RECLAMATION_SUPERVISE')
assert.deepEqual(result.geometry.features[0].geometry,shape);assert.equal(result.area,6000);assert.deepEqual(requests[0].body,{id:'99',deptId:'2'})
item={...item,topicCode:'FOREST_LAW_ENFORCE'};await assert.rejects(monitorRange('99','2','LAND_RECLAMATION_SUPERVISE'),/不一致/)
item={...item,topicCode:'LAND_RECLAMATION_SUPERVISE',geometryJson:''};await assert.rejects(monitorRange('99','2','LAND_RECLAMATION_SUPERVISE'),/缺少有效边界/)
console.log('PASS: monitoring range is read from the linked scene object and validated')
