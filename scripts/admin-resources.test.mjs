import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
function compile(file,deps,expose){const module={exports:{}};const source=readFileSync(file,'utf8').replace('</script>',`defineExpose({${expose}})\n</script>`);const code=compileScript(parse(source).descriptor,{id:file}).content;new Function('require','module','exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,name);return deps[name]},module,module.exports);return module.exports.default}
const user=Vue.reactive({activeDeptId:'2',currentUser:{id:'u',role:'USER',deptList:[{deptId:'2',deptName:'本部门'}]}}),calls=[]
const resource={id:'123',deptId:'2',title:'图斑',deleted:0,handleStatus:0}
const deps={vue:Vue,'@/stores/user':{useUserStore:()=>user},'@/api/account-management':{getDepartmentList:async()=>[{id:'2',name:'本部门'},{id:'3',name:'其他部门',status:0}]},'@/api/admin-resources':{adminResourcePage:async(kind,input)=>{calls.push({kind,input});return {records:[resource],total:22}},adminResourceDetail:async(kind,id,dept)=>({id,deptId:dept,title:'图斑'}),deleteAdminResource:async(kind,id,dept)=>calls.push({action:'delete',kind,id,dept}),restoreAdminResource:async(kind,id,dept)=>calls.push({action:'restore',kind,id,dept}),forceAdminTaskStatus:async(id,dept,status,reason)=>calls.push({action:'status',id,dept,status,reason})}}
deps['@/components/StatusConfirmDialog.vue']={default:{}}
const component=compile('src/components/AdminResourceManagementPanel.vue',deps,'deptId,rows,load,mutate,openStatus,saveStatus,targetStatus,reason,statusTarget,departments,error,page,changePage');component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null});let vm;const resourceKind=Vue.ref('abnormal');const app=renderer.createApp({render:()=>Vue.h(component,{kind:resourceKind.value,ref:x=>vm=x})});globalThis.window={confirm:()=>true};app.mount({});const flush=async()=>{for(let i=0;i<10;i++){await Promise.resolve();await Vue.nextTick()}};await flush()
assert.equal(calls[0].input.deptId,'2');assert.equal(calls[0].input.pageSize,10);vm.changePage(1);await flush();assert.equal(calls.at(-1).input.pageNum,2);assert.equal(calls.at(-1).input.pageSize,10);vm.changePage(1);await flush();vm.changePage(1);await flush();assert.equal(vm.page,3,'不可超过最后一页');vm.changePage(-1);await flush();assert.equal(vm.page,2);await vm.mutate(resource,false);assert.deepEqual(calls.find(x=>x.action==='delete'),{action:'delete',kind:'abnormal',id:'123',dept:'2'})
vm.deptId='3';await vm.load();assert.match(vm.error,/部门身份已变化/);assert(!calls.some(x=>x.input?.deptId==='3'))
user.currentUser.role='ADMIN';await flush();assert.deepEqual(vm.departments.map(x=>x.deptId),['2','3'],'管理员可选择全部部门，包括停用部门');vm.deptId='3';await vm.load();assert.equal(calls.at(-1).input.deptId,'3')
await vm.mutate({...resource,deptId:'3',deleted:1,deletedTime:'2026-12-01',recoverable:false},true);assert(!calls.some(x=>x.action==='restore'),'历史不可恢复数据不能提交恢复')
resourceKind.value='task';await flush();vm.openStatus({id:'123',deptId:'2',taskStatus:0,name:'测试任务'});vm.targetStatus=1;vm.reason='修正状态';await vm.saveStatus();assert.deepEqual(calls.find(x=>x.action==='status'),{action:'status',id:'123',dept:'2',status:1,reason:'修正状态'})
app.unmount();console.log('PASS: admin resource requests enforce department scope and recovery conditions')
