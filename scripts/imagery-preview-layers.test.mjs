import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as vue from 'vue'

const source=readFileSync(new URL('../src/components/imagery/usePreviewLayers.ts',import.meta.url),'utf8')
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
const modules={
  vue,
  leaflet:{default:{
    GridLayer:class {},
    LayerGroup:class {
      setZIndex(value){this.order=value}
      addTo(map){this.map=map;map.add(this)}
      remove(){this.map?.delete(this)}
    },
    latLngBounds:()=>({
      ids:new Set(),
      extend(bounds){this.ids.add(bounds.id)},
      isValid(){return this.ids.size>0}
    })
  }},
  '@/utils/dom-preview':{isDomDescriptor:()=>false,DomPreviewError:class extends Error{}},
  '@/utils/map-service-layer':{createMapServiceLayer:service=>new Promise(resolve=>{
    requests.push({id:service.id,finish:()=>resolve({
      layer:Object.assign(new modules.leaflet.default.LayerGroup(),{id:service.id}),
      bounds:{id:service.id,isValid:()=>true}
    })})
  })},
  '@/utils/imagery-boundary':{}
}
const exports={}
new Function('exports','require',outputText)(exports,key=>modules[key])
const {syncLayers,sourceBounds,clearLayers,issues}=exports.usePreviewLayers()
const requests=[],map=new Set()
const select=(...ids)=>syncLayers(map,ids.map(id=>({id,name:'DOM '+id,serviceUrl:id?'tiles/'+id:''})),()=>{})
const visible=()=>[...map].sort((a,b)=>a.order-b.order).map(l=>l.id)
const settle=()=>new Promise(resolve=>setImmediate(resolve))

select(1,2,3)
requests[2].finish()
requests[0].finish()
requests[1].finish()
await settle()
assert.deepEqual(visible(),[1,2,3])
assert.deepEqual(sourceBounds.value.ids,new Set([1,2,3]))
select(1,3,4,0)
assert.deepEqual(visible(),[1,3])
assert.equal(issues.value.length,1)
assert.equal(requests.length,4)
select(1,3)
requests[3].finish()
await settle()
assert.deepEqual(visible(),[1,3])
assert.deepEqual(sourceBounds.value.ids,new Set([1,3]))
assert.equal(issues.value.length,0)
clearLayers()
assert.equal(map.size,0)
assert.equal(sourceBounds.value,undefined)
console.log('Imagery preview layer checks passed')
