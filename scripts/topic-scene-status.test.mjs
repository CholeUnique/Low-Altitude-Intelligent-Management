import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
const source=readFileSync('src/views/RecognitionCenterView.vue','utf8').replace('</script>','defineExpose({visibleTopics,selectedTopic,sceneStatusError,sceneStatusLoading,enabledSceneCodes});\n</script>')
const compiled=compileScript(parse(source).descriptor,{id:'topic-status'}).content
const user=Vue.reactive({organizationId:'natural-resources',activeDeptId:'2',currentUser:{id:'user'},hasPermission:()=>true})
const route=Vue.reactive({params:{tab:'topics'},query:{topic:'LAND_RECLAMATION_SUPERVISE'}})
const topics=[{id:'LAND_RECLAMATION_SUPERVISE',name:'复垦'},{id:'LAND_SUPPLY_POST_SUPERVISE',name:'供后'},{id:'topic-custom',name:'自建'}]
let responses={2:[{sceneCode:'LAND_RECLAMATION_SUPERVISE',status:0},{sceneCode:'LAND_SUPPLY_POST_SUPERVISE',status:1}],3:[{sceneCode:'LAND_RECLAMATION_SUPERVISE',status:1}]}
const sidebar=Vue.ref(false)
let sceneCalls=0
const deps={'@/composables/useSidebarCollapse':{useSidebarCollapse:()=>sidebar},'vue':Vue,'vue-router':{useRoute:()=>route,useRouter:()=>({push:async()=>{},replace:async()=>{}})},'@element-plus/icons-vue':{},'@/stores/user':{useUserStore:()=>user},'@/stores/geographic-topics':{FACILITIES_TOPIC_ID:'FACILITY',useGeographicTopicsStore:()=>({topics})},'@/api/scene':{getBizSceneList:async({deptId})=>{sceneCalls++;if(deptId==='4')throw Error('接口异常');return responses[deptId]}},'@/api/governance-task':{},'@/types/land-supervision':{},'@/utils/topic-access':{isAgricultureTopicDepartment:()=>false,isNaturalResourcesTopicDepartment:()=>true,isLandSupervisionTopic:()=>false,resolveLandSceneCode:()=>undefined}}
const output=ts.transpileModule(compiled,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const module={exports:{}}
new Function('require','module','exports',output)(id=>deps[id]||{},module,module.exports)
const component=module.exports.default;component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
let vm;const app=renderer.createApp({render:()=>Vue.h(component,{ref:value=>vm=value})});app.mount({})
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
await flush();assert.deepEqual(vm.visibleTopics.map(x=>x.id),['LAND_SUPPLY_POST_SUPERVISE','topic-custom']);assert.equal(vm.selectedTopic,undefined,'停用场景深链接不能继续显示')
user.activeDeptId='3';await flush();assert.deepEqual(vm.visibleTopics.map(x=>x.id),['LAND_RECLAMATION_SUPERVISE','topic-custom']);assert.equal(vm.selectedTopic.id,'LAND_RECLAMATION_SUPERVISE')
user.activeDeptId='4';await flush();assert.deepEqual(vm.visibleTopics.map(x=>x.id),['topic-custom']);assert.match(vm.sceneStatusError,/接口异常/)

// 侧边栏收起后，其他一级入口（算法分析/任务研判等）也能打开专题浮层，必须提前读取并保留启用专题。
// 先回到正常部门，但收起前处于非专题页：旧逻辑不会读取场景状态，visibleTopics 为空，浮层看起来“没有弹出”。
user.activeDeptId='2';await flush()
assert.deepEqual(vm.visibleTopics.map(x=>x.id),['LAND_SUPPLY_POST_SUPERVISE','topic-custom'])
route.params.tab='algorithms';await flush();await flush()
assert.deepEqual(vm.visibleTopics.map(x=>x.id),['topic-custom'],'展开状态且不在专题页时，浮层不存在，不读取专题目录')
const callsBeforeCollapse=sceneCalls
sidebar.value=true;await flush();await flush()
assert.deepEqual(vm.visibleTopics.map(x=>x.id),['LAND_SUPPLY_POST_SUPERVISE','topic-custom'],'收起侧边栏后其他页面点开专题分析，浮层目录仍应有启用的专题')
assert.equal(vm.sceneStatusLoading,false)
assert.equal(sceneCalls,callsBeforeCollapse+1,'收起后应立即读取场景状态，仅读取一次')
assert.ok(vm.enabledSceneCodes instanceof Set)

// 在同一收起状态下切换到其他一级入口，不应清空目录或反复请求。
route.params.tab='spots';await flush();await flush()
assert.equal(sceneCalls,callsBeforeCollapse+1,'收起状态下切换其他入口不重复读取专题目录')
assert.deepEqual(vm.visibleTopics.map(x=>x.id),['LAND_SUPPLY_POST_SUPERVISE','topic-custom'],'收起状态下切到其他入口仍保留可用专题供浮层使用')

// 展开侧边栏且不在专题页时不需要目录；再次收起时恢复，原有内联菜单逻辑不受影响。
sidebar.value=false;await flush();assert.deepEqual(vm.visibleTopics.map(x=>x.id),['topic-custom'])
sidebar.value=true;await flush();await flush();assert.deepEqual(vm.visibleTopics.map(x=>x.id),['LAND_SUPPLY_POST_SUPERVISE','topic-custom'])
assert.equal(sceneCalls,callsBeforeCollapse+2,'再次收起恢复目录时重新读取场景状态')
route.params.tab='topics';await flush();assert.equal(vm.visibleTopics.length,2,'回到专题页仍显示启用专题')

app.unmount();console.log('PASS: disabled topics hidden, deep links blocked, department changes and failures; collapsed flyout keeps topic catalog on other tabs')
