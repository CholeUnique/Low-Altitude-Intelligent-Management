import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

const source=readFileSync('src/workspace-components/land-supply/MonitorPhotos.vue','utf8').replace('</script>','defineExpose({jumpTarget,jumpToPage,visiblePhotos,pageCount,open,close,navigatePhoto,photosPerRow,selectedIndex,page,pageSize,selected,image,error,loading,locationMedia,failedThumbs});\n</script>')
const code=compileScript(parse(source).descriptor,{id:'monitor-photos'}).content
let mode='ok', resolveSlow, revoked=[]
const api=async id=>{if(mode==='error')throw new Error('后端本地无副本、三方签名已不可用');if(mode==='slow')return new Promise(resolve=>resolveSlow=resolve);return new Blob([String(id)],{type:'image/jpeg'})}
const deps={vue:Vue,'@/api/uav-media-match':{getMatchedUavMediaImage:api},'@/workspace-components/spot-identification/PhotoLocationControl.vue':{default:{}}}
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>{assert(id in deps,id);return deps[id]},module,module.exports)
globalThis.window={addEventListener(){},removeEventListener(){}}
URL.createObjectURL=()=> 'blob:test';URL.revokeObjectURL=url=>revoked.push(url)
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
const component=module.exports.default;component.render=()=>null
const photos=Vue.reactive([])
let vm;const app=renderer.createApp({render:()=>Vue.h(component,{photos,token:'token',ref:value=>vm=value})});app.mount({})
assert.equal(vm.photosPerRow(639),5)
assert.equal(vm.photosPerRow(640),6)
assert.equal(vm.photosPerRow(1500),13)
assert.equal(vm.photosPerRow(40),1)
await vm.open({mediaId:'1',longitude:119.8,latitude:32.5});assert.equal(vm.image,'blob:test');assert.equal(vm.locationMedia.longitude,119.8)
await vm.open({mediaId:'2'});assert.equal(vm.locationMedia.longitude,undefined);assert(revoked.includes('blob:test'))
mode='error';await vm.open({mediaId:'3'});assert.match(vm.error,/三方签名已不可用/);assert.equal(vm.image,'')
mode='slow';const pending=vm.open({mediaId:'4'});vm.close();resolveSlow(new Blob(['image'],{type:'image/jpeg'}));await pending;assert.equal(vm.image,'');assert.equal(vm.selected,undefined)
mode='ok';photos.push(...Array.from({length:8},(_,i)=>({mediaId:String(i+10)})));await vm.open(photos[5]);assert.equal(vm.selectedIndex,5)
vm.navigatePhoto(1);assert.equal(vm.selectedIndex,6);assert.equal(vm.page,2,'切换到下一页的照片时同步分页')
vm.navigatePhoto(-1);assert.equal(vm.selectedIndex,5);assert.equal(vm.page,1)
await vm.open(photos[0]);vm.navigatePhoto(-1);assert.equal(vm.selectedIndex,0,'第一张不能继续向前切换')
await vm.open(photos[7]);vm.navigatePhoto(1);assert.equal(vm.selectedIndex,7,'最后一张不能继续向后切换')
vm.close()
photos.push(...Array.from({length:629},(_,i)=>({mediaId:String(i+18)})))
vm.pageSize=2
await Vue.nextTick()
assert.equal(vm.pageCount,319)
vm.jumpTarget=319
vm.jumpToPage()
assert.equal(vm.page,319)
assert.equal(vm.visiblePhotos.length,1)
assert.equal(vm.jumpTarget,'')
for(const invalid of ['',0,-1,1.5,320]){
  vm.jumpTarget=invalid
  vm.jumpToPage()
  assert.equal(vm.page,319)
}
vm.jumpTarget=1
vm.jumpToPage()
assert.equal(vm.page,1)
assert.equal(vm.visiblePhotos.length,2)
app.unmount();console.log('PASS: monitor photo preview, missing coordinates, unavailable originals, and closing during loading')
