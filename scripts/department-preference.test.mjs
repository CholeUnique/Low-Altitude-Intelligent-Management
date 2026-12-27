import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import { parse, compileScript } from '@vue/compiler-sfc'

function load(source,deps={}){const module={exports:{}};new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,`Unexpected dependency ${name}`);return deps[name]},module,module.exports);return module.exports}
const preference=load(readFileSync('src/utils/department-preference.ts','utf8'))
const values=new Map()
globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)}
const roles=load(readFileSync('src/utils/user-role.ts','utf8'))
const {useUserStore}=load(readFileSync('src/stores/user.ts','utf8'),{
  vue:Vue,pinia:{defineStore:(_name,setup)=>()=>Vue.reactive(setup())},
  '@/mocks/portal':{getOrganization:id=>({id,name:id}),getRole:()=>({permissions:[]}),portalData:{organizations:[]}},
  '@/api/permission-management':{},'@/utils/access-control':{},'@/utils/user-role':roles,'@/utils/department-preference':preference,
})
const user=useUserStore()
const departments=[{deptId:'agri',deptName:'农业农村局',isDeptAdmin:true},{deptId:'land',deptName:'自然资源和规划局'}]
let profile={id:'first-user',username:'first',role:'USER',deptId:'agri',deptList:departments},rejectSwitch=false,rejectOptions=false
user.setRealSession('initial',profile,3600,'agri')
user.setDepartmentSession('switched',3600,'land')
user.logout()
assert.equal(values.get(preference.departmentPreferenceKey(profile.id)),'land','退出仍保留上次确认成功的部门')
assert.equal(values.get('active_dept_id'),undefined,'当前会话仍正常清除')
const switches=[]
const compiled=compileScript(parse(readFileSync('src/views/LoginView.vue','utf8').replace('</script>','defineExpose({username,password,submitReal,loginError});\n</script>')).descriptor,{id:'login-preference'}).content
const component=load(compiled,{
  vue:Vue,'vue-router':{useRouter:()=>({replace:async()=>{}}),useRoute:()=>({query:{}})},'@/stores/user':{useUserStore:()=>user},
  '@/api/auth':{loginWithPassword:async()=>({accessToken:'login-token',expiresIn:3600,activeDeptId:'agri',userInfo:profile}),getCurrentUser:async()=>profile,getMyDepartments:async()=>profile.deptList,getDepartmentOptions:async()=>{if(rejectOptions)throw Error('unknown error');return departments},switchDepartment:async id=>{switches.push(id);if(rejectSwitch)throw Error('暂不可用');return {accessToken:'scoped-token',expiresIn:3600,activeDeptId:id}}},
  '@/api/client':{ApiBusinessError:class extends Error{}},'@/utils/access-control':{firstAccessiblePath:()=>'/dashboard'},'@/utils/user-role':roles,'@/utils/department-preference':preference,'@/utils/department-options':load(readFileSync('src/utils/department-options.ts','utf8')),
}).default
component.render=()=>null
const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null})
let vm;const app=renderer.createApp({render:()=>Vue.h(component,{ref:instance=>vm=instance})});app.mount({})
user.ensureMenuPermissions=async()=>{}
vm.username='first';vm.password='test';await vm.submitReal()
assert.equal(switches.at(-1),'land','不按管理员身份或固定单位覆盖用户上次选择')
assert.equal(user.organizationId,'natural-resources')
values.set(preference.departmentPreferenceKey(profile.id),'revoked-department')
await vm.submitReal();assert.equal(switches.at(-1),'agri','失去权限的旧部门不能继续恢复')
profile={...profile,id:'second-user',username:'second'}
await vm.submitReal();assert.equal(switches.at(-1),'agri','不同账号的偏好相互隔离')
profile={...profile,id:'admin',role:'ADMIN',deptList:[]}
values.set(preference.departmentPreferenceKey('admin'),'land')
await vm.submitReal();assert.equal(switches.at(-1),'land','管理员在实际可用部门中恢复选择')
rejectOptions=true;profile={...profile,deptList:departments}
await vm.submitReal();assert.equal(vm.loginError,'');assert.equal(switches.at(-1),'land','管理员部门目录故障时回退到本人所属部门并重新换签')
profile={...profile,deptList:[]};await vm.submitReal();assert.match(vm.loginError,/无法获取可进入的部门/,'无所属部门时不能猜测部门')
rejectOptions=false
rejectSwitch=true
await vm.submitReal();assert.match(vm.loginError,/初始化失败/)
assert.equal(values.get(preference.departmentPreferenceKey('admin')),'land','初始化失败不能污染已保存的部门偏好')
app.unmount()
console.log('PASS: real login department restoration, membership validation, account isolation, admin options, logout persistence and failure handling')
