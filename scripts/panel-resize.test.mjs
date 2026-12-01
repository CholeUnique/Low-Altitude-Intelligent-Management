import assert from 'node:assert/strict'
import{readFileSync}from'node:fs'
import ts from'typescript'
const module={exports:{}}
new Function('module','exports',ts.transpileModule(readFileSync('src/utils/panel-resize.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(module,module.exports)
const listeners=new Map()
globalThis.window={innerHeight:1000,addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)}
globalThis.HTMLElement=class{style={};matches(){return true}}
globalThis.getComputedStyle=element=>element.computed
const lower=new HTMLElement(),panel=new HTMLElement(),parent={computed:{display:'grid',gridTemplateRows:'240px 300px',rowGap:'10px'},style:{},getBoundingClientRect:()=>({top:0}),offsetTop:0,clientHeight:550,children:[panel,lower]}
Object.assign(panel,{parentElement:parent,offsetTop:0,getBoundingClientRect:()=>({height:240,top:0})})
const event={button:0,pointerId:1,clientY:200,preventDefault(){}}
let cleanup=module.exports.beginPanelResize(event,panel)
listeners.get('pointermove')({pointerId:1,clientY:320})
assert.equal(parent.style.gridTemplateRows,'360px 180px','Growing the comparison shrinks the following grid row without changing the total')
listeners.get('pointermove')({pointerId:1,clientY:2000})
assert.equal(parent.style.gridTemplateRows,'400px 140px','The form below retains its minimum usable height')
cleanup();assert.equal(listeners.size,0,'Unmount/end releases pointer listeners')
parent.computed={display:'flex',rowGap:'10px'}
cleanup=module.exports.beginPanelResize(event,panel)
listeners.get('pointermove')({pointerId:1,clientY:290})
assert.equal(panel.style.height,'330px');assert.equal(lower.style.overflow,'auto')
cleanup()
module.exports.beginPanelResize({...event,button:2},panel);assert.equal(listeners.size,0)
console.log('PASS: grid/flex comparison resizing, preserved form height, bounds and listener cleanup')
