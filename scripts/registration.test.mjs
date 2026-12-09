import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import * as Vue from 'vue'
import {parse,compileScript} from '@vue/compiler-sfc'
const requests=[]
const deps={vue:Vue,'vue-router':{useRouter:()=>({replace(){}}),useRoute:()=>({query:{}})},'@/stores/user':{useUserStore:()=>({})},'@/api/auth':{registerUser:async input=>{requests.push(input);return {status:0}}},'@/api/client':{ApiBusinessError:class extends Error{}},'@/utils/access-control':{},'@/utils/user-role':{},'@/utils/department-preference':{}}
const source=readFileSync('src/views/LoginView.vue','utf8').replace('</script>','defineExpose({registerForm,registering,registerError,registerSuccess,submitRegistration})\n</script>');const module={exports:{}};const code=compileScript(parse(source).descriptor,{id:'register'}).content
new Function('require','module','exports',ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(name=>{assert(name in deps,name);return deps[name]},module,module.exports)
const component=module.exports.default;component.render=()=>null;const renderer=Vue.createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode:()=>null,nextSibling:()=>null});const app=renderer.createApp(component),vm=app.mount({})
vm.registering=true;vm.registerForm={username:'u1',password:'abc123!',confirmPassword:'abc123!',realName:'',phone:''};await vm.submitRegistration();assert.equal(requests.length,0);assert.match(vm.registerError,/账号/)
vm.registerForm={username:'user1',password:'abc12345!',confirmPassword:'mismatch',realName:'某人',phone:''};await vm.submitRegistration();assert.equal(requests.length,0);assert.match(vm.registerError,/不一致/)
vm.registerForm.confirmPassword='abc12345!';await vm.submitRegistration();assert.deepEqual(requests[0],{username:'user1',password:'abc12345!',confirmPassword:'abc12345!',realName:'某人',phone:undefined});assert(!('role' in requests[0])&&!('status' in requests[0]));assert.match(vm.registerSuccess,/默认禁用/);assert.equal(vm.registering,false);assert.equal(vm.registerForm.password,'')
app.unmount();console.log('PASS: registration validates input, submits no role or status and explains disabled account')
