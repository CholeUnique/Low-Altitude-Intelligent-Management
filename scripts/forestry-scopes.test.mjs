import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import path from 'node:path'
import {build} from 'esbuild'
const bundled=await build({entryPoints:['src/utils/land-supervision-adapter.ts'],bundle:true,platform:'node',format:'esm',write:false,alias:{'@':path.resolve('src')}})
const adapter=await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
const scene='FOREST_LAW_ENFORCE',shape={type:'Polygon',coordinates:[[[119.9,32.5],[119.91,32.5],[119.9,32.51],[119.9,32.5]]]}
const rows=Array.from({length:205},(_,i)=>({id:String(i+1),name:`范围${i+1}`,topicCode:scene,objectType:'SCOPE',propsJson:'{"林班":"示例"}'}))
const calls=[];let wrongScene=false,duplicate=false
const client={apiClient:{post:async(path,body)=>{
  calls.push({path,body})
  if(path.endsWith('/geojson'))return {type:'FeatureCollection',features:rows.map(row=>({type:'Feature',geometry:shape,properties:row}))}
  if(path.endsWith('/page'))return {records:duplicate?[rows[0],rows[0]]:rows.slice((body.pageNum-1)*200,body.pageNum*200),total:duplicate?2:rows.length}
  if(path.endsWith('/detail'))return {...rows.find(row=>row.id===body.id),topicCode:wrongScene?'ILLEGAL_LAND_EARLY_WARN':scene,geometryJson:JSON.stringify(shape)}
  if(path.endsWith('/delete'))return null
  throw Error(path)
}}}
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(readFileSync('src/api/forestry-scopes.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>({'./client':client,'@/utils/land-supervision-adapter':adapter})[name],module,module.exports)
const api=module.exports
const scopes=await api.listForestryScopes('2')
assert.equal(scopes.length,205,'Map/list must cover all objects beyond the first page')
assert(scopes.every(item=>item.geometry?.type==='Polygon'))
assert(calls.filter(c=>/geojson|page/.test(c.path)).every(c=>c.body.deptId==='2'&&c.body.topicCode===scene&&c.body.objectType==='SCOPE'))
assert.equal((await api.getForestryScope('2','205')).propsJson,'{"林班":"示例"}','Preserve SHP attributes for the property panel')
await api.deleteForestryScope('2','205');assert.deepEqual(calls.at(-1).body,{ids:['205']})
const deletions=calls.filter(c=>c.path.endsWith('/delete')).length
wrongScene=true;await assert.rejects(api.deleteForestryScope('2','1'),/不是本专题/)
assert.equal(calls.filter(c=>c.path.endsWith('/delete')).length,deletions,'Reject foreign objects before mutation')
wrongScene=false;duplicate=true;await assert.rejects(api.listForestryScopes('2'),/分页重复/)
console.log('PASS: complete forestry scope catalog, real geometry/attributes, department/topic isolation and guarded deletion')
