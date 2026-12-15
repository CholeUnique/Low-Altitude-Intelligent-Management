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
const map={zoom:11,center:{lat:32.45,lng:119.92},getZoom(){return this.zoom},getCenter(){return this.center},setView(center,zoom){this.center={lat:center[0],lng:center[1]};this.zoom=zoom;return this},setZoom(zoom){this.zoom=zoom;mapEvents.get('moveend')?.();return this},createPane:()=>({style:{}}),getPane:()=>({style:{}}),project:([lat,lng])=>({x:lng*100,y:lat*100}),getBounds:()=>({pad:()=>({contains:()=>true})}),on(name,handler){mapEvents.set(name,handler);return this},fitBounds(_bounds,options){this.zoom=options.maxZoom;mapEvents.get('moveend')?.()},invalidateSize(){},remove(){this.removed=true}}
const layers={addTo(){return this},removeLayer(marker){marker.active=false}}
const L={map:()=>map,layerGroup:()=>layers,latLngBounds:points=>points,divIcon:options=>options,control:{zoom:()=>({addTo(){}}),scale:()=>({addTo(){}})},marker(position,options){const element=node('marker'),marker={position,options,element,active:false,addTo(){this.active=true;return this},getElement:()=>element,on(name,handler){this[name]=handler;return this},setLatLng(position){this.position=position;return this},setZIndexOffset(){}};markers.push(marker);return marker}}
const renderer=Vue.createRenderer({createElement:node,createText:text=>node('text',text),createComment:text=>node('comment',text),setText(n,t){n.text=t},setElementText(n,t){n.text=t;n.children=[]},insert(child,parent,anchor){if(child.parent)this.remove(child);child.parent=parent;const i=parent.children.indexOf(anchor);if(i<0)parent.children.push(child);else parent.children.splice(i,0,child)},remove(child){const i=child.parent?.children.indexOf(child);if(i>=0)child.parent.children.splice(i,1);child.parent=null},parentNode:n=>n.parent,nextSibling:n=>n.parent?.children[n.parent.children.indexOf(n)+1],patchProp(n,key,_old,value){n.props[key]=value}})
let source=readFileSync('src/components/collection/CollectionPhotoMap.vue','utf8').replace('import.meta.env.VITE_TIANDITU_TOKEN','undefined').replace('</script>','defineExpose({detailsOpen,hasDetails,render});\n</script>')
const component=load(compileScript(parse(source).descriptor,{id:'inventory-test',inlineTemplate:true}).content,{vue:Vue,leaflet:L,'@element-plus/icons-vue':{FullScreen:Vue.defineComponent({render:()=>null}),ArrowLeft:Vue.defineComponent({render:()=>null}),ArrowRight:Vue.defineComponent({render:()=>null})},'@/composables/useMapFullscreen':{useMapFullscreen:()=>({fullscreen:Vue.ref(false),toggle(){}})},'@/components/OverviewMapScale.vue':{__esModule:true,default:Vue.defineComponent({props:['map'],render:()=>null})},'leaflet/dist/leaflet.css':{},'./CollectionBasemapControl.vue':{__esModule:true,default:Vue.defineComponent({props:['map'],setup:()=>()=>null})},'@/utils/collection-photo-map':utils}).default
const entry=(id,extra={})=>({task:{id:'task',name:'task'},media:{id,name:`${id}.jpg`,capturedAt:'2026-12-01 12:00',longitude:119.92,latitude:32.45,...extra}})
const props=Vue.reactive({total:72858,entries:[entry('one')],loading:false,complete:false,source:()=>'',original:()=>''}),root=node('root'),previews=[]
let vm;const app=renderer.createApp({render:()=>Vue.h(component,{...props,ref:value=>{if(value)vm=value},onPreview:entry=>previews.push(entry)},{overlay:()=>Vue.h('div',{class:'fullscreen-overlay-probe'})})});app.mount(root)
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();await Vue.nextTick();await new Promise(resolve=>setTimeout(resolve,5))}
await flush()
const active=()=>markers.filter(marker=>marker.active)
const badge=marker=>marker.options.icon.html.children.at(-1).textContent
assert.equal(active().length,1);assert.equal(badge(active()[0]),'72858')
props.entries=[...props.entries,entry('two'),entry('three')];await flush()
assert.equal(active().length,1);assert.equal(badge(active()[0]),'72858','Global badge must remain the full inventory total as detail batches arrive')
map.setZoom(16);await flush()
assert.equal(active().length,1);assert.equal(badge(active()[0]),'72858','Before the full index is ready, zooming retains the exact global count instead of partial groups or ellipses')
props.complete=true;await flush();assert.equal(badge(active()[0]),'3','Complete spatial data can display its real group count, including repeated shots at the same site')
function all(n){return [n,...n.children.flatMap(all)]}
const fullscreenRoot=all(root).find(n=>n.props['aria-label']==='采集成果地图')
assert(all(fullscreenRoot).some(n=>n.props.class==='fullscreen-overlay-probe'),'Media previews must belong to the native fullscreen map subtree')
assert.equal(all(root).filter(n=>n.props.class==='map-status').length,0,'Requested status bar is removed')
vm.detailsOpen=false;await flush();assert.equal(vm.hasDetails,false);assert(!all(root).some(n=>n.type==='aside'))
props.mediaType='video';props.total=2;props.complete=false;props.entries=[entry('movie',{name:'movie.mp4',mediaType:'10',longitude:undefined,latitude:undefined})];await flush()
assert.equal(vm.hasDetails,true,'Video filtering opens its list even with no GPS at all')
const play=all(root).find(n=>n.type==='button'&&n.text==='播放视频');assert(play,'Playback is directly discoverable without opening an unlocated drawer')
play.props.onClick();assert.equal(previews[0].media.id,'movie')
map.setZoom(11);await flush();assert.equal(badge(active()[0]),'2','Video-only global album uses video inventory count')
props.entries=[];props.total=0;props.complete=true;await flush();assert.equal(active().length,0,'Empty filters must remove the previous global album and count')
app.unmount();assert(map.removed)
console.log('PASS: stable full-inventory root count, no invented child counts, history included, no-GPS video playback list, panel collapse and status-bar removal')
