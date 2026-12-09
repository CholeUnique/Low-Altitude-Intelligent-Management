import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
const source=readFileSync('src/views/RecognitionCenterView.vue','utf8').replace('</script>','defineExpose({visibleTopics,selectedTopic,sceneStatusError});\n</script>')
const compiled=compileScript(parse(source).descriptor,{id:'topic-status'}).content
const user=Vue.reactive({organizationId:'natural-resources',activeDeptId:'2',currentUser:{id:'user'},hasPermission:()=>true})
const route=Vue.reactive({params:{tab:'topics'},query:{topic:'LAND_RECLAMATION_SUPERVISE'}})
const topics=[{id:'LAND_RECLAMATION_SUPERVISE',name:'复垦'},{id:'LAND_SUPPLY_POST_SUPERVISE',name:'供后'},{id:'topic-custom',name:'自建'}]
let responses={2:[{sceneCode:'LAND_RECLAMATION_SUPERVISE',status:0},{sceneCode:'LAND_SUPPLY_POST_SUPERVISE',status:1}],3:[{sceneCode:'LAND_RECLAMATION_SUPERVISE',status:1}]}
const deps={'@/composables/useSidebarCollapse':{useSidebarCollapse:()=>Vue.ref(false)},vue:Vue,'vue-router':{useRoute:()=>route,useRouter:()=>({push:async()=>{},replace:async()=>{}})},'@element-plus/icons-vue':{},'@/stores/user':{useUserStore:()=>user},'@/stores/geographic-topics':{FACILITIES_TOPIC_ID:'FACILITY',useGeographicTopicsStore:()=>({topics})},'@/api/scene':{getBizSceneList:async({deptId})=>{if(deptId==='4')throw Error('接口异常');return responses[deptId]}},'@/api/governance-task':{},'@/types/land-supervision':{},'@/utils/topic-access':{isAgricultureTopicDepartment:()=>false,isNaturalResourcesTopicDepartment:()=>true,isLandSupervisionTopic:()=>false,resolveLandSceneCode:()=>undefined}}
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
app.unmount();console.log('PASS: disabled topics hidden, deep links blocked, department changes and failures')
