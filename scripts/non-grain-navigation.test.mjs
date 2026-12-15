import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'

function load(source,deps){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,`Unexpected dependency ${name}`);return deps[name]},module,module.exports);return module.exports}
const config=load(readFileSync('src/workspace/config/non-grain-workflow.ts','utf8'),{})
const states=load(readFileSync('src/utils/task-workflow-state.ts','utf8'),{'../workspace/config/non-grain-workflow':config})
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}}
const flowRequests=[],noticeRequests=[],routes=[]
const route=Vue.reactive({query:{node:'department-confirmation',returnTo:'/tasks/todo'}})
const user=Vue.reactive({currentUser:{id:'handler'},activeDeptId:'1',hasPermission:()=>true})
const node=(key,status='PROCESSING')=>({id:key,nodeKey:key,nodeName:key,status,assigneeId:'handler'})
const flow=(key,previous=[])=>({flowInstanceId:'flow',currentNode:node(key),timeline:[...previous.map(key=>node(key,'COMPLETED')),node(key)]})
const source=readFileSync('src/workspace-components/non-grain/NonGrainWorkspace.vue','utf8').replace('</script>','defineExpose({flow,flowLoading,flowError,selectedKey,canOperate,inspectionSubmitted,loadHeader});\n</script>')
const deps={vue:Vue,'vue-router':{useRoute:()=>route,useRouter:()=>({replace:async value=>{routes.push(value);route.query=value.query},push(){}})},'@/stores/user':{useUserStore:()=>user},'@/utils/task-workflow-state':states,'@/utils/default-workflow':{defaultWorkflow:()=>[]},'@/utils/task-todo-state':{pendingWorkbenchTasks:()=>[]},'@/api/task-workflow':{getTaskWorkflow:id=>{const request=deferred();flowRequests.push({...request,id});return request.promise}},'@/api/my-workflow-tasks':{getMyWorkflowTasks:()=>{const request=deferred();noticeRequests.push(request);return request.promise}}}
for(const path of ['@/workspace-components/shared/WorkbenchHeader.vue','@/workspace-components/shared/DefaultWorkflowPanel.vue','@/workspace-components/shared/TaskAcceptancePanel.vue','@/workspace-components/shared/WorkbenchReadonlyHint.vue','./NonGrainNodePanel.vue','./NonGrainPreliminaryReviewPanel.vue','./NonGrainInspectionPanel.vue','./NonGrainArchivePanel.vue','./NonGrainRectificationPanel.vue','./NonGrainDroneReviewPanel.vue'])deps[path]={}
const component=load(compileScript(parse(source).descriptor,{id:'non-grain-navigation'}).content,deps).default
component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}})
let vm
const app=renderer.createApp({render:()=>Vue.h(component,{taskId:'task-a',ref:value=>{if(value)vm=value}})})
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
const notices=index=>noticeRequests[index].resolve({records:[],warnings:[]})
app.mount({});await flush()
flowRequests[0].resolve(flow('REVIEW_COUNTY',['REVIEW_CITY']));notices(0);await flush()
assert.equal(vm.selectedKey,'department-confirmation')
const visited=[];const stop=Vue.watch(()=>vm.selectedKey,key=>visited.push(key),{flush:'sync'})
const dispatch=vm.inspectionSubmitted()
assert.equal(vm.flowLoading,true);assert.equal(vm.canOperate,false)
assert.equal(vm.selectedKey,'department-confirmation','Retain the actual dispatch page while the next flow is pending')
assert(vm.flow.currentNode,'Never erase a known flow during a same-task refresh')
flowRequests[1].resolve(flow('IMPLEMENT',['REVIEW_CITY','REVIEW_COUNTY']));await flush()
assert.equal(vm.selectedKey,'department-confirmation','A slow notice request cannot force task acceptance')
notices(1);await dispatch;await flush()
assert.equal(vm.selectedKey,'on-site-verification')
assert.equal(route.query.returnTo,'/tasks/todo')
assert(!visited.includes('task-acceptance'))
assert(visited.every(key=>['department-confirmation','on-site-verification'].includes(key)))

const calls=routes.length,inspection=vm.inspectionSubmitted()
flowRequests[2].reject(Error('refresh timeout'));notices(2);await inspection;await flush()
assert.equal(vm.selectedKey,'on-site-verification');assert.match(vm.flowError,/timeout/)
assert.equal(routes.length,calls,'A failed refresh must not navigate with missing or stale workflow data')
assert.equal(vm.canOperate,false,'Do not resubmit against a failed workflow refresh')
const retry=vm.inspectionSubmitted()
flowRequests[3].resolve(flow('RECTIFY',['REVIEW_CITY','REVIEW_COUNTY','IMPLEMENT']));notices(3);await retry;await flush()
assert.equal(vm.selectedKey,'rectification-disposal')
assert(!visited.includes('task-acceptance'))

const stale=vm.inspectionSubmitted();user.activeDeptId='2';await flush()
flowRequests[4].resolve(flow('UAV_RECHECK',['RECTIFY']));notices(4);await stale;await flush()
assert.equal(routes.length,calls+1,'A submission from the previous department cannot navigate the new context')
assert.equal(vm.flow,undefined,'Never retain the previous department workflow')
flowRequests[5].resolve(flow('REVIEW_CITY'));notices(5);await flush()
assert.equal(vm.flow.currentNode.nodeKey,'REVIEW_CITY')
const pending=vm.loadHeader(),snapshot=vm.flow
app.unmount();flowRequests[6].resolve(flow('FINISH'));notices(6)
assert.equal(await pending,false);assert.equal(vm.flow,snapshot,'Responses after unmount are ignored')
stop()
console.log('PASS: direct dispatch/inspection transitions, slow requests, no acceptance flash, refresh failure/retry, department races and unmount cleanup')
