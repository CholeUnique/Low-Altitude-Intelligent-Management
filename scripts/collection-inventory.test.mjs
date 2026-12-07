import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(readFileSync('src/utils/collection-inventory.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(()=>{throw Error('No runtime imports expected')},module,module.exports)
const {loadCollectionInventory,collectionInventoryScope}=module.exports
const values=new Map(),storage={async get(store,key){return values.get(`${store}:${key}`)},async put(store,key,value){values.set(`${store}:${key}`,structuredClone(value))}}
const task=id=>({id,name:id,status:'SUCCEEDED',createTime:'2026-12-01 12:00'})
const rows=(prefix,count)=>Array.from({length:count},(_,i)=>({id:`${prefix}-${i}`,name:`${prefix}-${i}.jpg`,capturedAt:'2026-12-01 12:00',thumbnail:'',longitude:119.9+i*.000001,latitude:32.45}))
const records={A:rows('A',1001),B:rows('B',601),C:rows('C',17)},tasks=Object.keys(records).map(task),calls=[]
let active=0,peak=0
const request=async params=>{calls.push(params);peak=Math.max(peak,++active);await new Promise(resolve=>setTimeout(resolve,1));active--;const all=records[params.taskId];assert.equal(params.pageSize,500);return {list:all.slice((params.pageNum-1)*500,params.pageNum*500),total:all.length}}
const options={scope:'["api","user","dept","token-1"]',tasks,total:1619,signal:new AbortController().signal,request,storage}
const entries=await loadCollectionInventory(options)
assert.equal(entries.length,1619);assert.equal(new Set(entries.map(e=>e.media.id)).size,1619);assert(peak<=3);assert.equal(calls.length,6,'Full metadata reads are bounded at 500 per page and three concurrent workers')
calls.length=0
await loadCollectionInventory({...options,scope:'["api","user","dept","renewed-token"]'})
assert.equal(calls.length,0,'Refreshing/re-entering after token renewal reuses the completed position index')
assert.equal(collectionInventoryScope(options.scope),collectionInventoryScope('["api","user","dept","renewed-token"]'))
records.A.push(...rows('new',2));calls.length=0
const updated=await loadCollectionInventory({...options,total:1621})
assert.equal(updated.length,1621);assert.equal(calls.filter(c=>c.taskId==='B').length,1,'Unchanged large tasks only need a count probe after inventory updates')
assert.equal(calls.filter(c=>c.taskId==='A').length,3)
calls.length=0
await loadCollectionInventory({...options,total:1621,scope:'["api","other-user","dept","token"]'})
assert(calls.length>0,'Another user cannot reuse this user’s index')

// A failed build never marks partial locations complete; retry can reuse finished tasks.
const resumeValues=new Map(),resumeStorage={async get(s,k){return resumeValues.get(`${s}:${k}`)},async put(s,k,v){resumeValues.set(`${s}:${k}`,structuredClone(v))}}
let fail=true
const failing=async params=>{if(params.taskId==='B'&&params.pageNum===2&&fail)throw Error('offline');return request(params)}
await assert.rejects(loadCollectionInventory({...options,total:1621,storage:resumeStorage,request:failing}),/offline/)
assert(![...resumeValues.keys()].some(key=>key.startsWith('manifests:')),'Partial results cannot be published as complete counts')
await new Promise(resolve=>setTimeout(resolve,20));fail=false;calls.length=0
const resumed=await loadCollectionInventory({...options,total:1621,storage:resumeStorage,request:failing})
assert.equal(resumed.length,1621);assert.equal(calls.filter(c=>c.taskId==='A').length,1,'Completed task metadata survives an interrupted build')
const controller=new AbortController();controller.abort()
await assert.rejects(loadCollectionInventory({...options,signal:controller.signal}),error=>error.name==='AbortError')
console.log('PASS: complete inventory, 500-record pages/3 workers, zero-request cache reuse, delta probes, identity isolation, failure/resume and cancellation')
