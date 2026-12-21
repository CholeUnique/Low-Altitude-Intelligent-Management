import assert from'node:assert/strict'
import{readFileSync}from'node:fs'
import ts from'typescript'
import*as Vue from'vue'
import{parse,compileScript}from'@vue/compiler-sfc'
const events=[],listeners=new Set()
globalThis.document={addEventListener:name=>listeners.add(name),removeEventListener:name=>listeners.delete(name)}
globalThis.window={addEventListener(){},removeEventListener(){}}
const source=readFileSync('src/workspace-components/spot-identification/SpotDateTimePicker.vue','utf8').replace('</script>','defineExpose({draft,open,showPanel,confirm,selectDate,setHour,setMinute});</script>')
const module={exports:{}}
new Function('require','module','exports',ts.transpileModule(compileScript(parse(source).descriptor,{id:'calendar'}).content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(()=>Vue,module,module.exports)
const component=module.exports.default;component.render=()=>null
const props=Vue.reactive({modelValue:'2026-12-01',dateOnly:true,disabled:false,min:undefined})
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
let vm
const app=renderer.createApp({render:()=>Vue.h(component,{...props,'onUpdate:modelValue':value=>events.push(value),ref:value=>vm=value})})
app.mount({});await vm.showPanel();vm.selectDate(new Date(2026,11,8))
assert.equal(events.length,0,'Selecting a calendar cell does not commit before confirmation')
vm.confirm();assert.deepEqual(events,['2026-12-08']);assert.equal(vm.open,false)
props.dateOnly=false;await Vue.nextTick();await vm.showPanel()
vm.selectDate(new Date(2026,11,15));vm.setHour(18);vm.open=false
assert.equal(events.length,1,'取消未确认的节点时间不修改表单')
await vm.showPanel();vm.setHour(14);vm.setMinute(30);vm.confirm()
assert.equal(events.at(-1),'2026-12-01T14:30:00')
props.min='2026-12-10T00:00:00';await Vue.nextTick();await vm.showPanel();vm.confirm()
assert.equal(events.length,2,'A date below the configured minimum cannot be committed')
vm.open=false;props.disabled=true;await Vue.nextTick();await vm.showPanel();assert.equal(vm.open,false)
app.unmount();assert.equal(listeners.size,0)
console.log('PASS: explicit calendar confirmation, date-only/time formats, minimums, disabled state and cleanup')
