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
  if(path.endsWith('/draw'))return {...body,id:206,geometryJson:body.geometryGeojson}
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
duplicate=false
const account = {}
const originalPost = client.apiClient.post
let release
const waiting = new Promise(resolve => { release = resolve })
let revision = 'v1'
let truncated = false
client.apiClient.post = async (url, body) => {
  const response = await originalPost(url, body)
  if (!url.endsWith('/geojson')) return response
  await waiting
  if (body.knownVersion === revision) return {features:[],meta:{notModified:true}}
  return {...response,meta:{dataVersion:revision,truncated}}
}
calls.length = 0
const previews = []
const first = api.listForestryScopes('2',{account,onPreview:items=>previews.push(items.length)})
const second = api.listForestryScopes('2',{account})
await new Promise(resolve=>setImmediate(resolve))
assert.deepEqual(previews,[200], 'first page available before geometry finishes')
assert.deepEqual(calls.map(c=>c.body.pageNum||'geo'),['geo',1,2], 'two views share one request batch')
release()
const loaded = await first
assert.equal(await second, loaded)
calls.length = 0
assert.equal(await api.listForestryScopes('2',{account}), loaded)
assert.equal(calls.length,1)
assert.equal(calls[0].body.knownVersion,'v1')
revision='v2'
assert.notEqual(await api.listForestryScopes('2',{account}),loaded)
assert.equal(calls.length,4)
for (const options of [{account,refresh:true},{account:{}},{account}]) {
  calls.length=0
  await api.listForestryScopes('2',options)
  assert.equal(calls[0].body.knownVersion,undefined)
  assert.equal(calls.length,3)
}
truncated=true
await assert.rejects(api.listForestryScopes('3',{account}),/部分范围/)
assert.equal(calls.at(-1).body.deptId,'3')
truncated=false
assert.equal((await api.listForestryScopes('3',{account})).length,205)
calls.length=0
const created=await api.drawForestryScope('3',' 测试范围 ',shape,' 林区 ')
assert.equal(created.id,'206')
assert.deepEqual(created.geometry,shape)
assert.deepEqual(calls,[{path:'/v1/biz/topic/object/draw',body:{
  deptId:'3',topicCode:scene,objectType:'SCOPE',name:'测试范围',remark:'林区',geometryGeojson:JSON.stringify(shape),
}}])
await api.listForestryScopes('3',{account})
assert(calls.some(call=>call.path.endsWith('/page')), '新增范围后重新拉取目录')
console.log('PASS: complete forestry scope catalog, real geometry/attributes, department/topic isolation and guarded deletion')
