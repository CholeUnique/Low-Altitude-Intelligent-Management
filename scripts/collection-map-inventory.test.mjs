import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import proj4 from 'proj4'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
function load(source,deps={}){const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(id=>{assert(id in deps,`Unexpected ${id}`);return deps[id]},mod,mod.exports);return mod.exports}
const utils=load(readFileSync('src/utils/collection-photo-map.ts','utf8'),{proj4})
const markers=[],mapEvents=new Map()
function node(type,text=''){return {type,text,children:[],props:{},style:{},parent:null,appendChild(child){this.children.push(child)},addEventListener(){},removeAttribute(name){delete this.props[name]},setAttribute(name,value){this.props[name]=value},classList:{toggle(){}},getBoundingClientRect:()=>({width:100,height:100})}}
globalThis.document={createElement:node};globalThis.window={matchMedia:()=>({matches:true})}
globalThis.ResizeObserver=class{observe(){}disconnect(){}}
globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{}
const map={zoom:11,center:{lat:32.45,lng:119.92},getZoom(){return this.zoom},getCenter(){return this.center},setView(center,zoom){this.center={lat:center[0],lng:center[1]};this.zoom=zoom;return this},setZoom(zoom){this.zoom=zoom;mapEvents.get('moveend')?.();return this},createPane:()=>({style:{}}),getPane:()=>({style:{}}),project:([lat,lng])=>({x:lng*100,y:lat*100}),getBounds:()=>({getWest:()=>119.8,getEast:()=>120,getSouth:()=>32.4,getNorth:()=>32.6}),on(name,handler){mapEvents.set(name,handler);return this},fitBounds(_bounds,options){this.zoom=options.maxZoom;mapEvents.get('moveend')?.()},invalidateSize(){},remove(){this.removed=true}}
const layers={addTo(){return this},removeLayer(marker){marker.active=false}}
const L={map:()=>map,layerGroup:()=>layers,latLngBounds:points=>points,divIcon:options=>options,control:{zoom:()=>({addTo(){}}),scale:()=>({addTo(){}})},marker(position,options){const element=node('marker'),marker={position,options,element,active:false,addTo(){this.active=true;return this},getElement:()=>element,on(name,handler){this[name]=handler;return this},setLatLng(position){this.position=position;return this},setZIndexOffset(){}};markers.push(marker);return marker}}
const renderer=Vue.createRenderer({createElement:node,createText:text=>node('text',text),createComment:text=>node('comment',text),setText(n,t){n.text=t},setElementText(n,t){n.text=t;n.children=[]},insert(child,parent,anchor){if(child.parent)this.remove(child);child.parent=parent;const i=parent.children.indexOf(anchor);if(i<0)parent.children.push(child);else parent.children.splice(i,0,child)},remove(child){const i=child.parent?.children.indexOf(child);if(i>=0)child.parent.children.splice(i,1);child.parent=null},parentNode:n=>n.parent,nextSibling:n=>n.parent?.children[n.parent.children.indexOf(n)+1],patchProp(n,key,_old,value){n.props[key]=value}})
let source=readFileSync('src/components/collection/CollectionPhotoMap.vue','utf8').replace('import.meta.env.VITE_TIANDITU_TOKEN','undefined').replace('</script>','defineExpose({detailsOpen,hasDetails,render});\n</script>')
const component=load(compileScript(parse(source).descriptor,{id:'inventory-test',inlineTemplate:true}).content,{vue:Vue,leaflet:L,'@element-plus/icons-vue':{FullScreen:Vue.defineComponent({render:()=>null}),ArrowLeft:Vue.defineComponent({render:()=>null}),ArrowRight:Vue.defineComponent({render:()=>null})},'@/composables/useMapFullscreen':{useMapFullscreen:()=>({fullscreen:Vue.ref(false),toggle(){}})},'@/components/OverviewMapScale.vue':{__esModule:true,default:Vue.defineComponent({props:['map'],render:()=>null})},'leaflet/dist/leaflet.css':{},'./CollectionBasemapControl.vue':{__esModule:true,default:Vue.defineComponent({props:['map'],setup:()=>()=>null})},'@/utils/collection-thumbnails':load(readFileSync('src/utils/collection-thumbnails.ts','utf8')),'@/utils/collection-photo-map':utils}).default
const entry=(id,extra={})=>({task:{id:'task',name:'task'},media:{id,name:`${id}.jpg`,capturedAt:'2026-12-01 12:00',longitude:119.92,latitude:32.45,...extra}})
const cluster={clusterId:'2000_100_200',longitude:119.92,latitude:32.45,count:800,latestMediaId:'123'}
const viewports=[],scopes=[],pages=[]
const props=Vue.reactive({total:72858,scope:'',mediaType:'',page:1,pageSize:20,selectedIndex:0,entries:[entry('one')],loading:false,clusterLoading:false,clusters:{clusters:[cluster],visibleCount:800,unlocatedCount:10,cellMeters:2000},source:()=>'',thumbnail:()=>'/thumb/123'}),root=node('root'),previews=[]
let vm;const app=renderer.createApp({render:()=>Vue.h(component,{...props,ref:value=>{if(value)vm=value},onViewport:v=>viewports.push(v),onScope:id=>scopes.push(id),onPage:n=>pages.push(n),onPreview:entry=>previews.push(entry)},{overlay:()=>Vue.h('div',{class:'fullscreen-overlay-probe'})})});app.mount(root)
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();await Vue.nextTick();await new Promise(resolve=>setTimeout(resolve,5))}
await flush()
const active=()=>markers.filter(marker=>marker.active)
const badge=marker=>marker.options.icon.html.children.at(-1).textContent
assert.equal(active().length,1)
assert.equal(badge(active()[0]),'800','Only the server count belongs on a marker')
assert.deepEqual(viewports[0],{minLongitude:119.8,maxLongitude:120,minLatitude:32.4,maxLatitude:32.6,zoom:11})
active()[0].click()
assert.deepEqual(scopes,['2000_100_200'])
all(root).find(n=>n.text==='下一页').props.onClick()
assert.deepEqual(pages,[2])
const jumpInput=all(root).find(n=>n.props['aria-label']==='跳转页码')
const form=all(root).find(n=>n.type==='form')
function submitPage(value){
  jumpInput.props.onInput({target:{value}})
  form.props.onSubmit({preventDefault(){}})
}
submitPage('0');submitPage('99999');submitPage('7')
assert.deepEqual(pages,[2,7],'Only valid pages trigger a request')
map.setZoom(16);await flush()
assert.equal(viewports.at(-1).zoom,16)
props.clusters={clusters:[{...cluster,clusterId:'200_1_2',count:45},{...cluster,clusterId:'200_2_3',count:755}],visibleCount:800}
await flush()
assert.deepEqual(active().map(badge),['45','755'])
function all(n){return [n,...n.children.flatMap(all)]}
const fullscreenRoot=all(root).find(n=>n.props['aria-label']==='采集成果地图')
assert(all(fullscreenRoot).some(n=>n.props.class==='fullscreen-overlay-probe'),'Media previews must belong to the native fullscreen map subtree')
assert.equal(all(root).filter(n=>n.props.class==='map-status').length,0,'Requested status bar is removed')
vm.detailsOpen=false;await flush();assert.equal(vm.hasDetails,false);assert(!all(root).some(n=>n.type==='aside'))
props.mediaType='video';props.total=2;props.complete=false;props.entries=[entry('movie',{name:'movie.mp4',mediaType:'10',longitude:undefined,latitude:undefined})];await flush()
assert.equal(vm.hasDetails,true,'Video filtering opens its list even with no GPS at all')
const play=all(root).find(n=>n.type==='button'&&n.text==='播放视频');assert(play,'Playback is directly discoverable without opening an unlocated drawer')
play.props.onClick();assert.equal(previews[0].media.id,'movie')
props.clusters={clusters:[],visibleCount:0,locatedCount:0,totalCount:2};await flush();assert.equal(active().length,0,'No invented global pin for unlocated video')
props.entries=[];props.total=0;props.complete=true;await flush();assert.equal(active().length,0,'Empty filters must remove the previous global album and count')
app.unmount();assert(map.removed)
console.log('PASS: viewport changes, real server grid counts, paging, drilldown, fullscreen and video without GPS')

const {createPinQueue}=load(readFileSync('src/utils/collection-thumbnails.ts','utf8'))
const oldFetch = globalThis.fetch
const requests = []
globalThis.fetch = (url,{signal}) => new Promise((resolve,reject) => {
  requests.push({url,signal,resolve})
  signal.addEventListener('abort',()=>reject(signal.reason))
})
const queue = createPinQueue()
const makePin = distance => ({url:'/thumb/'+distance, distance, image:node('img')})
const pins = Array.from({length:12},(_,i)=>makePin(11-i))
try {
  queue.update(pins)
  assert.deepEqual(requests.map(r=>r.url),[0,1,2,3,4,5].map(i=>'/thumb/'+i))
  requests[0].resolve(new Response(new Blob(['cached'])))
  await flush()
  assert.equal(requests.length,7)
  const replacement = makePin(0)
  queue.pause()
  for (const pin of pins) queue.release(pin)
  queue.update([replacement])
  assert(requests.slice(1).every(r=>r.signal.aborted))
  assert.equal(requests.length,7,'A cached thumbnail should not start a download')
  assert.match(replacement.image.src,/^blob:/)
  queue.release(replacement)
  queue.prioritizeDetails(true)
  queue.update(pins)
  assert.equal(requests.length,9,'At most two new map downloads while reading records')
  queue.dispose(pins)
  assert(requests.slice(7).every(r=>r.signal.aborted))
} finally { globalThis.fetch = oldFetch }
