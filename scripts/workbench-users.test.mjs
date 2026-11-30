import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
function load(file,deps={}){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,`Unexpected dependency ${name}`);return deps[name]},module,module.exports);return module.exports}
const pagination=load('src/api/pagination.ts')
const self={id:'me',username:'owner',role:'USER',deptList:[{deptId:'one',deptName:'本部门',isDeptAdmin:true},{deptId:'two',deptName:'其他身份',isDeptAdmin:true}]}
const person=(id,extra={})=>({id,username:id,deptId:'one',role:'USER',isDeptAdmin:false,...extra})
let records=[person('me',{isDeptAdmin:true}),person('staff'),person('peer',{isDeptAdmin:true}),person('admin',{role:'ADMIN'}),person('foreign',{deptId:'two'})]
const requests=[]
const api=load('src/api/workbench-users.ts',{'./client':{apiClient:{post:async(path,body)=>{requests.push({path,body});assert.equal(path,'/v1/workflow/assignee/options');const start=(body.pageNum-1)*body.pageSize;return {records:records.slice(start,start+body.pageSize),total:records.length}}}},'./pagination':pagination})
let result=await api.getWorkbenchUsers('two',self,'one')
assert.deepEqual(result.users.map(p=>p.id),['me','staff','peer'],'下发仅限当前部门，排除超级管理员')
assert(requests.every(r=>r.body.deptId==='one'),'以当前进入部门为准，不扫描账号其他部门')
result=await api.getWorkbenchUsers('one',{...self,deptList:[{deptId:'one',isDeptAdmin:false}]},'one')
assert.deepEqual(result.users.map(p=>p.id),['me','staff','peer'],'普通用户也只看到后端授权的本部门候选人')
records=[person('staff')]
result=await api.getWorkbenchUsers('one',self,'one')
assert.deepEqual(result.users.map(p=>p.id),['staff'],'不自行补入后端未授权或禁用的本人')
await assert.rejects(()=>api.getWorkbenchUsers('foreign',self,'foreign'),/不属于/)
await assert.rejects(()=>api.getWorkbenchUsers('one',null,'one'),/登录/)
records=Array.from({length:205},(_,i)=>person(String(i)))
requests.length=0;result=await api.getWorkbenchUsers('one',self,'one')
assert.equal(result.users.length,205);assert.equal(requests.length,2,'完整读取候选分页')
assert.equal(api.prioritizeWorkbenchUsers(result.users,{ids:['204']})[0].id,'204')
console.log('PASS: department-scoped workflow candidates, authorized department members, administrator exclusion, self authorization, pagination and review candidates')
