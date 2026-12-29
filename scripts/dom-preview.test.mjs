import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'

const source=readFileSync(new URL('../src/utils/dom-preview.ts',import.meta.url),'utf8')
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}})
const {parseDomDescriptor,loadDomDescriptor,isDomDescriptor}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'))

const root='https://das-fly-online-1301434080.cos.ap-guangzhou.myqcloud.com/assets/111/222/dom-tms/'
const url=root+'tile.json?sign=example'
const tileMap={
  SRS:'EPSG:3857',uri:'./{z}/{x}/{-y}.png',minZoom:16,maxZoom:21,
  boundingBox:{minx:'119.84',maxx:'119.86',miny:'32.47',maxy:'32.49'},
  tileFormat:{width:'256',height:'256',extension:'png'},
}
assert.equal(isDomDescriptor(url),true)
assert.equal(isDomDescriptor(root+'{z}/{x}/{y}.png'),false)
assert.equal(isDomDescriptor('https://example.org/tile.json'),false)
const parsed=parseDomDescriptor(url,{tileMap})
assert.deepEqual(parsed,{
  template:root+'{z}/{x}/{y}.png',tms:true,minNativeZoom:16,maxNativeZoom:21,
  bounds:[[32.47,119.84],[32.49,119.86]],
})
assert.equal(parseDomDescriptor(url,{tileMap:{...tileMap,uri:'./{z}/{x}/{y}.png'}}).tms,false)
for(const bad of [{maxZoom:12},{uri:'https://other.test/{z}/{x}/{y}.png'},{SRS:'EPSG:4326'},{boundingBox:{}}]){
  assert.throws(()=>parseDomDescriptor(url,{tileMap:{...tileMap,...bad}}))
}

globalThis.window={location:{href:'https://example.test/'}}
const signal=new AbortController().signal
const calls=[]
let message='Request has expired'
globalThis.fetch=async(target,options)=>{
  assert.equal(options.credentials,'omit')
  assert.equal(options.signal,signal)
  calls.push(target)
  if(target===root+'tile.json')return Response.json({tileMap})
  return new Response(message,{status:403})
}
assert.deepEqual(await loadDomDescriptor(url,signal),parsed)
assert.deepEqual(calls,[url,root+'tile.json'])
calls.length=0
const other='https://other.test/assets/111/222/dom-tms/tile.json?sign=example'
await assert.rejects(loadDomDescriptor(other,signal),/403/)
message='AccessDenied'
await assert.rejects(loadDomDescriptor(url,signal),/403/)
assert.deepEqual(calls,[other,url])
for(const name of ['ImageryPreview','ImageryThumbnail']){
  const vue=readFileSync(new URL('../src/components/imagery/'+name+'.vue',import.meta.url),'utf8')
  assert.match(vue,/import 'leaflet\/dist\/leaflet\.css'/)
}
console.log('DOM preview tests passed')
