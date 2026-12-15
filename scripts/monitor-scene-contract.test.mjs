import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const calls=[]
const apiClient={post:async(path,body)=>{calls.push({path,body});return {records:[],total:0}}}
const module={exports:{}}
const scene=ts.transpileModule(readFileSync('src/utils/monitor-scene.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const sceneModule={exports:{}}
new Function('require','module','exports',scene)(()=>{},sceneModule,sceneModule.exports)
const code=ts.transpileModule(readFileSync('src/api/monitor.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
new Function('require','module','exports',code)(id=>{
  if(id==='./client')return {apiClient}
  if(id==='@/utils/land-supervision-adapter')return {landPolygons:()=>null}
  if(id==='@/utils/monitor-scene')return sceneModule.exports
  throw new Error(`Unexpected dependency: ${id}`)
},module,module.exports)
for(const sceneCode of ['LAND_RECLAMATION_SUPERVISE','LAND_SUPPLY_POST_SUPERVISE']){
  await module.exports.monitorPage(1,'2',sceneCode)
  await module.exports.monitorCreate({deptId:'2',sceneCode,name:'监测',topicObjectId:'3',nodes:[]})
  await module.exports.monitorRanges(1,'2',sceneCode)
  await module.exports.saveMonitorRange('范围','{}','2',sceneCode)
  const requests=calls.slice(-4)
  assert.equal(requests[0].body.sceneCode,sceneCode)
  assert.equal(requests[1].body.sceneCode,sceneCode)
  assert.equal(requests[2].body.topicCode,sceneCode)
  assert.equal(requests[3].body.topicCode,sceneCode)
}
console.log('PASS: monitoring tasks and plot ranges use their own scene code')
console.log('PASS: reclamation and land supply share the monitor contract but keep separate scene codes')
