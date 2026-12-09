import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'

function load(path){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert.equal(name,'vue');return Vue},module,module.exports);return module.exports}
const stored=new Map()
globalThis.localStorage={getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)}
const {useSidebarCollapse}=load('src/composables/useSidebarCollapse.ts')
const left=useSidebarCollapse(),nextRoute=useSidebarCollapse()
left.value=true;await Vue.nextTick();assert.equal(nextRoute.value,true);assert.equal(stored.get('navigation-collapsed'),'true','Navigation collapse persists across route layouts')

const docEvents=new Map(),windowEvents=new Map()
globalThis.document={fullscreenElement:undefined,addEventListener:(name,fn)=>docEvents.set(name,fn),removeEventListener:name=>docEvents.delete(name),async exitFullscreen(){this.fullscreenElement=undefined;docEvents.get('fullscreenchange')?.()}}
globalThis.window={addEventListener:(name,fn)=>windowEvents.set(name,fn),removeEventListener:name=>windowEvents.delete(name)}
const target={async requestFullscreen(){document.fullscreenElement=target;docEvents.get('fullscreenchange')?.()}}
const {useMapFullscreen}=load('src/composables/useMapFullscreen.ts')
let controls
const component=Vue.defineComponent({setup(){controls=useMapFullscreen(Vue.shallowRef(target));return ()=>null}})
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}}),app=renderer.createApp(component)
app.mount({})
await controls.toggle();assert.equal(controls.fullscreen.value,true,'Native fullscreen enters through the actual map element')
await controls.toggle();assert.equal(controls.fullscreen.value,false)
target.requestFullscreen=async()=>{throw Error('Fullscreen not supported in embedded browser')}
await controls.toggle();assert.equal(controls.fullscreen.value,true,'Embedded browsers retain a page-filling map fallback')
windowEvents.get('keydown')({key:'Escape'});assert.equal(controls.fullscreen.value,false,'Escape exits the fallback')
app.unmount();assert.equal(docEvents.size,0);assert.equal(windowEvents.size,0)

const {styleMapOverlay}=load('src/utils/map-overlay-style.ts')
const changes=[];const child={setOpacity:value=>changes.push(['opacity',value]),setZIndex:value=>changes.push(['order',value])}
styleMapOverlay({eachLayer:fn=>fn(child)},.4,3)
assert.deepEqual(changes,[['opacity',.4],['order',3]],'Grouped imagery applies opacity and order to its render layers')
console.log('PASS: shared navigation state, native/fullscreen fallback, Escape/cleanup, grouped imagery opacity and order')
