import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'

function load(source,deps={}){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,`Unexpected dependency ${name}`);return deps[name]},module,module.exports);return module.exports}
const types=load(readFileSync('src/types/land-supervision.ts','utf8'))
const workflow=load(readFileSync('src/utils/land-workflow.ts','utf8'),{'@/types/land-supervision':types})
const dispatcher={id:'192',nodeKey:'SECTION_DISPATCH',status:'COMPLETED',assigneeId:'section-owner',assigneeName:'本科室派发人',deptId:'2'}
const current={id:'193',bizTaskId:'2726',nodeKey:'FIELD_COLLECT',status:'PROCESSING',assigneeId:'collector',prevNodeInstId:'192',files:[]}
const uav={id:'32',fileName:'DJI_20261111094859_1263_V.jpg',nodeInstId:'193'}
const local={id:'33',fileName:'PixPin_2026-10-09_11-22-27.png',nodeInstId:'193'}
let files=[uav,local]
const flow=()=>({flowKey:'ILLEGAL_LAND_EARLY_WARN_FLOW',status:'RUNNING',currentNode:{...current},timeline:[dispatcher,{...current,files}]})
const draft={checkTime:'2026-12-01',checker:'采集人',description:'现场情况',attachment:['32','33'],target:{id:'unrelated-reviewer',deptId:'other-dept'}}
let input=workflow.landNodeSubmission(types.LAND_WARNING_SCENE,flow(),'193','collector',draft)
assert.deepEqual(input.resultData.attachment,['32','33'],'摘要没有附件时，从同一实例详情校验已保存图片')
assert.equal(input.targetAssigneeId,'section-owner','不能用草稿中的其他审核人覆盖科室派发人')
assert.equal(input.targetDeptId,'2')
assert.equal(input.deadline,undefined,'提交审核不设置下发期限')
files=[uav]
input=workflow.landNodeSubmission(types.LAND_WARNING_SCENE,flow(),'193','collector',{...draft,attachment:['32'],target:undefined,evidence:[{id:'32',kind:'UAV_PHOTO',mediaId:'media-1'}]})
assert.deepEqual(input.resultData.attachment,['32'],'一张已保存无人机照片即满足凭证要求')
assert.equal(input.resultData.evidence[0].kind,'UAV_PHOTO')
files=[]
assert.throws(()=>workflow.landNodeSubmission(types.LAND_WARNING_SCENE,flow(),'193','collector',{...draft,attachment:[]}),/图片凭证/)
const foreign=flow();foreign.timeline.push({...current,id:'old-instance',files:[uav]})
assert.throws(()=>workflow.landNodeSubmission(types.LAND_WARNING_SCENE,foreign,'193','collector',{...draft,attachment:['32']}),/附件须属于当前节点/,'同名旧实例的附件不能借给本轮')
assert.throws(()=>workflow.landNodeSubmission(types.LAND_WARNING_SCENE,{...flow(),timeline:[]},'193','collector',{...draft,attachment:['32']}),/图片凭证/)
files=[uav]
const missing=flow();missing.timeline=missing.timeline.filter(node=>node.id!==dispatcher.id)
assert.throws(()=>workflow.landNodeSubmission(types.LAND_WARNING_SCENE,missing,'193','collector',{...draft,attachment:['32']}),/本轮科室派发人/)
const repeated=flow();repeated.timeline.push({...dispatcher,id:'unrelated-round',assigneeId:'wrong-reviewer'})
assert.equal(workflow.landSectionReviewer(repeated).id,'192','按实例链选取本轮派发人，不能取时间线最后一条同名记录')
const cyclic=flow();cyclic.currentNode.prevNodeInstId='193'
assert.equal(workflow.landSectionReviewer(cyclic),undefined,'损坏的循环链不会死循环或猜测审核人')

const props=Vue.reactive({task:{id:'2726',name:'采集任务',sceneCode:types.LAND_WARNING_SCENE,history:[],workflow:flow(),currentNode:{id:'193',key:'FIELD_COLLECT',canOperate:true},workflowNodes:[{key:'FIELD_COLLECT',instance:{...current,files:[]}}]},nodeKey:'FIELD_COLLECT'})
const submitted=[]
let latestFlow=flow
let owners=[{sceneCode:types.LAND_RECTIFICATION_SCENE,deptId:2,assigneeId:1364,assigneeName:'已配置整改负责人',deptName:'自然资源和规划局'}]
const ownerQueries=[]
const deps={'@/workspace-components/spot-identification/SpotDateTimePicker.vue':{},vue:Vue,'@/stores/user':{useUserStore:()=>({currentUser:{id:'collector'},name:'采集人'})},'@/stores/land-supervision':{useLandSupervisionStore:()=>({upload:async(_task,file,kind,mediaId)=>{files=[uav];return {id:'32',name:file.name,kind,mediaId,url:'blob:preview'}}})},'@/api/task-workflow':{getTaskWorkflow:async()=>latestFlow(),submitWorkflowNode:async value=>submitted.push(value)},'@/utils/land-workflow':workflow,'@/utils/inspection-files':{inspectionFileError:()=>''},'@/utils/land-supervision':{landGeometryCenter:()=>[119.9,32.5]}}
deps['@/api/scene']={getBizSceneAssignees:async(...args)=>{ownerQueries.push(args);return owners}}
deps['@/api/workbench-users']={getWorkbenchUsers:async()=>({users:[{id:'section-owner',deptId:'2',username:'reviewer'}]})}
for(const key of ['@/workspace-components/forestry/ForestryFieldMaterials.vue','@/workspace-components/shared/WorkbenchRequiredMark.vue','@/workspace-components/shared/WorkflowAssigneePicker.vue','@/workspace-components/non-grain/UavReviewPhotoPicker.vue','@/workspace-components/non-grain/ReviewPhotoViewport.vue'])deps[key]={}
const source=readFileSync('src/workspace-components/land-supervision/LandWorkflowNodePanel.vue','utf8').replace('</script>','defineExpose({useUav,submit,description,checker,checkTime,uploads,error,result});\n</script>')
const component=load(compileScript(parse(source).descriptor,{id:'field-collection'}).content,deps).default
component.render=()=>null
let vm
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
const app=renderer.createApp({render:()=>Vue.h(component,{...props,ref:value=>vm=value})});app.mount({})
const flush=async()=>{for(let i=0;i<8;i++){await Promise.resolve();await Vue.nextTick()}}
files=[]
vm.useUav({file:new File(['image'],'DJI_20261111094859_1263_V.jpg'),match:{mediaId:'media-1'}})
await flush();assert.equal(vm.uploads.length,1)
vm.description='实地采集说明';vm.checkTime='2026-12-01'
await vm.submit()
assert.equal(vm.error,'');assert.equal(submitted.length,1)
assert.deepEqual(submitted[0].resultData.attachment,['32'])
assert.equal(submitted[0].targetAssigneeId,'section-owner','提取无人机照片后可直接提交给本科室派发人')
assert.equal(submitted[0].resultData.evidence[0].mediaId,'media-1')
assert.equal(ownerQueries.length,0,'实地采集回本科室审核，不读取整改场景负责人')
const audit={...current,id:'197',nodeKey:'SECTION_AUDIT',deptId:'2',files:[]}
latestFlow=()=>({...flow(),currentNode:audit,timeline:[audit]})
props.task={...props.task,workflow:latestFlow(),currentNode:{id:'197',key:'SECTION_AUDIT',canOperate:true},workflowNodes:[{key:'SECTION_AUDIT',instance:audit}]};props.nodeKey='SECTION_AUDIT'
await flush();vm.result='PROBLEM';await vm.submit()
assert.equal(vm.error,'');assert.equal(submitted.length,2)
assert.deepEqual(ownerQueries,[['2',types.LAND_RECTIFICATION_SCENE]])
assert.equal(submitted[1].resultData.result,'PROBLEM');assert.equal(submitted[1].targetAssigneeId,'1364');assert.equal(submitted[1].targetDeptId,'2')
assert.equal(submitted[1].resultData.targetAssigneeId,'1364','请求及表单同时携带后台配置负责人，兼容通用审核处理器的处理人必填校验')
vm.result='NO_PROBLEM';await vm.submit();assert.equal(ownerQueries.length,1);assert.equal(submitted[2].targetAssigneeId,undefined,'不是问题时不能转派给整改负责人')
owners=[{...owners[0],deptId:99}];vm.result='PROBLEM';await vm.submit()
assert.match(vm.error,/配置唯一的整改场景负责人/);assert.equal(submitted.length,3,'其他部门的配置不能作为当前部门整改负责人')
const rectifyAudit={...audit,id:'rectify-audit',assigneeName:'本轮整改审核人'}
latestFlow=()=>({flowKey:'STOCK_ILLEGAL_LAND_RECTIFY_FLOW',status:'RUNNING',currentNode:rectifyAudit,timeline:[rectifyAudit]})
props.task={...props.task,sceneCode:types.LAND_RECTIFICATION_SCENE,workflow:latestFlow(),currentNode:{id:rectifyAudit.id,key:'SECTION_AUDIT',canOperate:true},workflowNodes:[{key:'SECTION_AUDIT',instance:rectifyAudit}]}
await flush();vm.result='NO_PROBLEM';await vm.submit()
assert.equal(vm.error,'');assert.equal(submitted.length,4,'达标无需手选处理人即可提交结案')
assert.equal(submitted[3].targetAssigneeId,'collector');assert.equal(submitted[3].resultData.targetAssigneeId,'collector');assert.equal(submitted[3].targetDeptId,'2');assert.equal(submitted[3].resultData.result,'NO_PROBLEM');assert.equal(ownerQueries.length,2,'整改结案不查询或转派给场景负责人')
const closing=workflow.landNodeSubmission(types.LAND_RECTIFICATION_SCENE,latestFlow(),rectifyAudit.id,'collector',{result:'NO_PROBLEM',target:{id:'foreign-user',deptId:'99'},deadline:'2099-01-01T12:00'})
assert.equal(closing.targetAssigneeId,'collector','不使用残留选人值派发结案');assert.equal(closing.deadline,undefined)
const rejected=workflow.landNodeSubmission(types.LAND_RECTIFICATION_SCENE,latestFlow(),rectifyAudit.id,'collector',{result:'PROBLEM',target:{id:'foreign-user',deptId:'99'}})
assert.equal(rejected.targetAssigneeId,undefined,'未达标仍由后端退回上次整改人')
assert.throws(()=>workflow.landNodeSubmission(types.LAND_RECTIFICATION_SCENE,latestFlow(),'stale','collector',{result:'NO_PROBLEM'}),/节点已变化/)
assert.throws(()=>workflow.landNodeSubmission(types.LAND_RECTIFICATION_SCENE,latestFlow(),rectifyAudit.id,'other-user',{result:'NO_PROBLEM'}),/指定办理人/)
app.unmount()
console.log('PASS: saved timeline attachments, UAV-only evidence, node isolation, dispatch-owner audit routing and photo-to-submit component integration')
