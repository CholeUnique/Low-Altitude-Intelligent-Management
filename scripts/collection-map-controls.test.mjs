import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

function load(source,deps={}){
  const module={exports:{}}
  const output=ts.transpileModule(source.replaceAll('import.meta.env.VITE_TIANDITU_TOKEN',"'test-map-key'"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText
  new Function('require','module','exports',output)(name=>{assert(name in deps,`Unexpected dependency ${name}`);return deps[name]},module,module.exports)
  return module.exports
}
function component(path,deps){return load(compileScript(parse(readFileSync(path,'utf8')).descriptor,{id:'controls-test',inlineTemplate:true}).content,{vue:Vue,...deps}).default}
const tick=async()=>{for(let i=0;i<20;i++)await Promise.resolve();await Vue.nextTick()}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
const square=(x,y,size=1)=>[[x,y],[x+size,y],[x+size,y+size],[x,y+size],[x,y]]
const village=load(readFileSync('src/utils/playback-village.ts','utf8'))
assert.equal(village.findPlaybackVillage([{name:'甲村',rings:[square(0,0),square(3,0),square(.2,.2,.2)]}],{longitude:3.5,latitude:.5}),'甲村','Detached village islands retain their identity')
assert.equal(village.findPlaybackVillage([{name:'甲村',rings:[square(0,0),square(.2,.2,.2)]}],{longitude:.3,latitude:.3}),undefined,'A hole is not part of a village')
assert.equal(village.findPlaybackVillage([{name:'甲村',rings:[square(0,0)]},{name:'乙村',rings:[square(0,0)]}],{longitude:.5,latitude:.5}),undefined,'Conflicting overlapping village names cannot be guessed')
let boundaryLoads=0,geocoder='江苏省某市某区某镇',failGeocoder=false
const lookup=load(readFileSync('src/api/playback-address.ts','utf8'),{
  './geocoding':{getTiandituAddress:async()=>{if(failGeocoder)throw Error('offline');return geocoder}},
  './map-service':{listEnabledMapServices:async dept=>{assert.equal(dept,'dept-A');boundaryLoads++;return [{name:'行政区划',type:'ARCGIS_MAPSERVER',serviceUrl:'https://test/MapServer'}]}},
  '@/utils/map-service-layer':{expandMapServiceSublayers:async()=>[{name:'村级行政区划'}],getMapServiceLayerMetadata:async()=>({fields:[]}),administrativeNameField:()=> 'ZLDWMC',queryMapServiceFeatures:async()=>({features:[{attributes:{ZLDWMC:'甲村'},geometry:{rings:[square(0,0)]}}]})},
  '@/utils/playback-village':village,
}).createPlaybackAddressLookup('dept-A','key')
assert.match(await lookup({longitude:.5,latitude:.5},new AbortController().signal),/甲村/)
failGeocoder=true;assert.equal(await lookup({longitude:.6,latitude:.6},new AbortController().signal),'甲村','Village containment still works if reverse geocoding is offline')
failGeocoder=false;geocoder='江苏省扬州市江都区郭村镇'
assert.match(await lookup({longitude:10,latitude:10},new AbortController().signal),/村级区划未匹配/,'郭村镇 is a town, not a village')
assert.equal(boundaryLoads,1,'Boundary data is loaded once per player, not once per frame')

function node(type,text=''){return {type,text,props:{},children:[],parent:null,contains(target){for(let current=target;current;current=current.parent)if(Vue.toRaw(current)===Vue.toRaw(this))return true;return false}}}
const renderer=Vue.createRenderer({createElement:node,createText:text=>node('text',text),createComment:text=>node('comment',text),insert(child,parent,anchor){if(child.parent)this.remove(child);child.parent=parent;const index=parent.children.indexOf(anchor);if(index<0)parent.children.push(child);else parent.children.splice(index,0,child)},remove(child){const index=child.parent?.children.indexOf(child);if(index>=0)child.parent.children.splice(index,1);child.parent=null},setText(item,text){item.text=text},setElementText(item,text){item.text=text;item.children=[]},parentNode:item=>item.parent,nextSibling:item=>item.parent?.children[item.parent.children.indexOf(item)+1],patchProp(item,name,_old,value){item.props[name]=value},insertStaticContent(content,parent){const child=node('static',content);child.parent=parent;parent.children.push(child);return [child,child]}})
const all=(item,predicate)=>[...(predicate(item)?[item]:[]),...item.children.flatMap(child=>all(child,predicate))]
const text=item=>item.text+item.children.map(text).join('')
const user=Vue.reactive({activeDeptId:'dept-A'})
let now=0
const resolvers=load(readFileSync('src/utils/telemetry-location.ts','utf8'))
const Navigation=Vue.defineComponent({props:['target'],setup:props=>()=>Vue.h('nav',{},`${props.target.longitude}|${props.target.latitude}`)})
const Position=component('src/components/collection/VideoPlaybackLocation.vue',{
  '@/stores/user':{useUserStore:()=>user},'@/api/playback-address':{createPlaybackAddressLookup:dept=>async point=>`${dept} ${point.longitude} 甲村`},
  '@/utils/telemetry-location':{createTelemetryLocationResolver:(read,publish)=>resolvers.createTelemetryLocationResolver(read,publish,{now:()=>now})},
  '@/utils/video-telemetry':{formatTelemetryCoordinates:point=>point?`${point.longitude},${point.latitude}`:'—'},
  '@/workspace-components/spot-identification/NavigationQrDialog.vue':{__esModule:true,default:Navigation},
})
const point=Vue.ref({longitude:119,latitude:32,relativeAltitude:0}),root=node('root')
const app=renderer.createApp({setup:()=>()=>Vue.h(Position,{point:point.value})});app.mount(root);await tick()
assert.match(text(root),/相对高度 0.0 m/,'Zero altitude must not be treated as missing')
assert.match(text(root),/119 甲村/)
now=4000;point.value={longitude:120,latitude:33,relativeAltitude:95.6};await tick();assert.match(text(root),/120 甲村/);assert.match(text(root),/95.6 m/)
all(root,item=>item.type==='button')[0].props.onClick();await tick();assert.match(text(root),/120\|33/)
now=8000;point.value={longitude:121,latitude:34,absoluteAltitude:120};await tick();assert.match(text(root),/海拔高度 120.0 m/);assert.match(text(root),/120\|33/,'The open navigation destination remains the position clicked, not a moving target')
point.value=undefined;await tick();assert.match(text(root),/当前时刻无有效定位/);assert.equal(all(root,item=>item.type==='button')[0].props.disabled,true)
app.unmount()

let catalogCalls=0
const popupHost=node('body'),fullscreenHost=node('fullscreen'),documentEvents=new Map(),popoverProps=[]
globalThis.document={fullscreenElement:null,addEventListener:(name,fn)=>documentEvents.set(name,fn),removeEventListener:name=>documentEvents.delete(name)}
// Use a real Vue Teleport in the popover double: the menu must leave the clipped
// map subtree and remain inside the active native-fullscreen root when present.
const Popover=Vue.defineComponent({props:['visible','width','persistent','teleported','appendTo','placement','showArrow','popperOptions','zIndex','popperClass'],setup(props,{slots}){popoverProps.push(props);return()=>Vue.h(Vue.Fragment,[slots.reference?.(),props.visible?Vue.h(Vue.Teleport,{to:props.appendTo==='body'?popupHost:props.appendTo},slots.default?.()):null])}})
const layers=[],pending=new Map()
const layer=name=>{const value={name,removed:false,addTo(){value.added=true;return value},remove(){value.removed=true;return value}};layers.push(value);return value}
const map={getPane:()=>({style:{}}),createPane:()=>({style:{}}),getBounds:()=> 'current-viewport'}
const Basemap=component('src/components/collection/CollectionBasemapControl.vue',{
  'element-plus':{ElPopover:Popover},
  '@/utils/map-overlay-style':load(readFileSync('src/utils/map-overlay-style.ts','utf8')),
  leaflet:{__esModule:true,default:{layerGroup:()=>layer('basic'),tileLayer:()=>layer('tile')}},'@/stores/user':{useUserStore:()=>user},
  '@/api/map-service':{listEnabledMapServices:async dept=>{catalogCalls++;assert.equal(dept,'dept-A');return [{id:'a',name:'影像A',type:'WMTS'},{id:'b',name:'影像B',type:'XYZ'},{id:'vector',name:'行政区划',type:'ARCGIS_MAPSERVER'}]}},
  '@/utils/map-service-layer':{MAP_SERVICE_IMAGERY_PANE:'imagery',inspectMapService:async service=>{if(service.id==='b')throw Error('temporary metadata error');return {isImagery:service.id!=='vector'}},createMapServiceLayer:async service=>{const request=deferred();pending.set(service.id,request);return request.promise}},
})
const mapRoot=node('root'),mapApp=renderer.createApp(Basemap,{map});mapApp.mount(mapRoot);await tick();assert.equal(catalogCalls,0,'Do not fetch the imagery catalog on every page visit')
const button=name=>[mapRoot,popupHost,fullscreenHost].flatMap(root=>all(root,item=>item.type==='button'&&text(item)===name))[0]
button('▧ 切换底图').props.onClick();await tick();assert.equal(catalogCalls,0,'Switching basic maps does not fetch the imagery catalog')
assert.equal(popoverProps[0].width,120,'Two basemap choices use a compact menu')
assert.equal(popoverProps[0].teleported,true)
assert.equal(popoverProps[0].placement,'bottom-end')
assert.equal(popoverProps[0].popperOptions.strategy,'fixed')
assert.equal(all(mapRoot,item=>item.props['aria-label']==='底图选择').length,0,'The map overflow container cannot clip a teleported menu')
assert.equal(all(popupHost,item=>item.props['aria-label']==='底图选择').length,1)
documentEvents.get('pointerdown')({target:button('电子底图')});await tick();assert(button('电子底图'),'Clicking inside the menu must not close it before selection')
button('电子底图').props.onClick();await tick()
assert.equal(all(popupHost,item=>item.props['aria-label']==='底图选择').length,0)
document.fullscreenElement=fullscreenHost;documentEvents.get('fullscreenchange')();await tick()
button('▧ 切换底图').props.onClick();await tick()
assert.equal(all(fullscreenHost,item=>item.props['aria-label']==='底图选择').length,1,'Fullscreen menus stay in the fullscreen tree')
assert.equal(all(popupHost,item=>item.props['aria-label']==='底图选择').length,0)
documentEvents.get('pointerdown')({target:node('outside')});await tick();assert.equal(all(fullscreenHost,item=>item.props['aria-label']==='底图选择').length,0,'Outside clicks close the popover')
document.fullscreenElement=null;documentEvents.get('fullscreenchange')();await tick()
const imageryButton=()=>all(mapRoot,item=>item.type==='button'&&item.props['aria-label']==='增加影像')[0]
imageryButton().props.onClick();await tick();assert.equal(catalogCalls,1)
const checkbox=name=>{const label=all(popupHost,item=>item.type==='label'&&text(item)===name)[0];return all(label,item=>item.type==='input')[0]}
assert(checkbox('影像B'),'Explicit imagery remains available when metadata probing fails')
checkbox('影像A').props.onChange();checkbox('影像B').props.onChange();await tick()
const a=layer('A'),b=layer('B');pending.get('b').resolve({layer:b});await tick();pending.get('a').resolve({layer:a});await tick()
assert(b.added&&!b.removed);assert(a.added&&!a.removed,'Independent imagery requests keep both selected layers')
button('▧ 切换底图').props.onClick();await tick();button('卫星底图').props.onClick();await tick()
assert(!a.removed&&!b.removed,'Changing the basemap must preserve all imagery overlays')
imageryButton().props.onClick();await tick();assert.equal(checkbox('影像A').props.checked,true);assert.equal(checkbox('影像B').props.checked,true)
checkbox('影像A').props.onChange();await tick();assert(a.removed&&!b.removed,'Removing one overlay preserves other layers')
checkbox('影像A').props.onChange();await tick();checkbox('影像A').props.onChange();await tick()
const late=layer('late-A');pending.get('a').resolve({layer:late});await tick();assert(late.removed&&!late.added,'A removed pending layer cannot return after its request completes')
assert.equal(catalogCalls,1)
mapApp.unmount();assert(b.removed,'Owned map layers are removed on teardown')
assert.equal(documentEvents.size,0,'Document listeners are removed on teardown')
assert.equal(all(popupHost,item=>item.type==='section').length,0,'No orphaned teleported menu remains after navigation')
console.log('PASS: live village/altitude/navigation, separate basemaps, concurrent imagery overlays, independent removal and stale-load protection')
