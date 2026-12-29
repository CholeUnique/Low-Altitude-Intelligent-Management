import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'

async function load(name){
  const source=readFileSync(new URL('../src/utils/'+name+'.ts',import.meta.url),'utf8')
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}})
  return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'))
}
const {updateHistory,publicationFlags,availableFiles,serviceHint,importDefaults}=await load('imagery-catalog')
const {parseBoundary,extractionKey,createBoundaryCache}=await load('imagery-boundary')
const {createDrawingFeature}=await load('map-drawing')

const id='9007199254740993'
const job={jobId:id,status:'RUNNING',progress:20}
let history=updateHistory([],job,'第一期',['1','2'])
assert.equal(publicationFlags(history).get('2'),'RUNNING')
history=updateHistory(history,{...job,status:'SUCCEEDED',imageryId:3,progress:100},'第一期')
assert.equal(history.length,1)
assert.deepEqual(history[0].sourceIds,['1','2'])
assert.equal(publicationFlags(history).get('1'),'SUCCEEDED')
history=updateHistory(history,{...job,jobId:2,status:'FAILED',error:'缺失文件'},'第二期',['1','4'])
assert.equal(history.find(x=>x.jobId==='2').error,'缺失文件')
assert.equal(publicationFlags(history).has('4'),false)
assert.equal(publicationFlags(history).get('1'),'SUCCEEDED')
assert.equal(publicationFlags(history.map(item=>({...item,deleted:true}))).size,0)
for(let i=3;i<=80;i++)history=updateHistory(history,{...job,jobId:i},'测试',['5'])
assert.equal(history.length,50)

const signal=new AbortController().signal
const pages=[[{assetFileId:id,localExists:true},{assetFileId:2,localExists:false}],
  [{assetFileId:3,localExists:true},{assetFileId:id,localExists:true}]]
const files=await availableFiles(async({pageNum,pageSize})=>{
  assert.equal(pageSize,200)
  return {records:pages[pageNum-1],total:4}
},signal)
assert.deepEqual([...files],[id,'3'])
await assert.rejects(availableFiles(async()=>({records:[],total:1}),signal),/统计不完整/)
await assert.rejects(availableFiles(()=>assert.fail('aborted read'),AbortSignal.abort()),{name:'AbortError'})

const service={id:17,type:'TMS',serviceTime:'2026-07-01T00:00:00',name:'九龙镇',serviceUrl:'https://example.test/{z}/{x}/{y}.png',status:1}
const draft=importDefaults(service)
assert.equal(draft.status,0)
assert.equal(draft.imageryTime,'2026-07-01')
assert.equal(draft.serviceUrl,service.serviceUrl)
assert.equal(draft.serviceType,'TMS')
assert.notEqual(draft.mapServiceName,service.name)
assert.equal('id' in draft,false)
assert.equal(serviceHint({assetName:'九龙镇'},[service]),'已有同名服务')
assert.equal(serviceHint({serviceUrl:service.serviceUrl},[service]),'已有同址服务')
const boundary=parseBoundary(createDrawingFeature('polygon',[[119,32],[119,33],[120,33]],1).geometry)
assert.deepEqual(boundary.coordinates[0].at(-1),[119,32])
assert.throws(()=>createDrawingFeature('polygon',[[119,32],[120,33],[119,33],[120,32]],1),/交叉/)
const first={assetFileId:id,fileSize:999,downloadTime:'2026-11-01'},second={assetFileId:2}
const pair=[first,second]
const key=extractionKey(pair)
assert.equal(key,extractionKey([second,first]))
assert.equal(pair[0],first)
assert.notEqual(key,extractionKey([second,{...first,fileSize:1000}]))
assert.notEqual(key,extractionKey([second,{...first,downloadTime:'2026-11-02'}]))
const cache=createBoundaryCache()
const verified={geometry:boundary,manualBoundary:false}
cache.set(key,{...verified,manualBoundary:true})
assert.equal(cache.get(key),undefined)
cache.set(key,verified)
assert.equal(cache.get(key),verified)
assert.equal(cache.get(extractionKey([first])),undefined)
assert.equal(createBoundaryCache().get(key),undefined)
cache.invalidate(key)
assert.equal(cache.get(key),undefined)
cache.set(key,verified)
const now=Date.now
try{
  Date.now=()=>now()+300001
  assert.equal(cache.get(key),undefined)
}finally{Date.now=now}
for(let i=0;i<11;i++)cache.set(String(i),verified)
assert.equal(cache.get('0'),undefined)
assert.equal(cache.get('10'),verified)
console.log('Imagery catalog checks passed')
