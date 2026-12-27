<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { getCurrentUser, getDepartmentOptions, getMyDepartments, loginWithPassword, registerUser, switchDepartment, type DepartmentOption } from '@/api/auth'
import { ApiBusinessError } from '@/api/client'
import { firstAccessiblePath } from '@/utils/access-control'
import { departmentAdminFlag } from '@/utils/user-role'
import { departmentPreferenceKey, resolveLoginDepartment } from '@/utils/department-preference'
import { flattenDepartmentOptions, type DepartmentOptionRow } from '@/utils/department-options'

const router = useRouter()
const route = useRoute()
const user = useUserStore()
const loading = ref(false)
const username = ref('')
const password = ref('')
const loginError = ref('')
const registering=ref(false),registerBusy=ref(false),registerError=ref(''),registerSuccess=ref('')
const registerDepartments=ref<DepartmentOption[]>([]),departmentOptionsBusy=ref(false),departmentOptionsError=ref('')
const registerForm=ref({username:'',password:'',confirmPassword:'',realName:'',phone:'',deptId:''})
const registerDepartmentOptions=computed(()=>flattenDepartmentOptions(registerDepartments.value))
function registrationDepartmentName(dept:DepartmentOption){
  return `${dept.deptName}${dept.deptCode?`（${dept.deptCode}）`:''}`
}
function registrationDepartmentLabel(dept:DepartmentOptionRow){
  const indent=dept.depth>0?'　'.repeat(dept.depth)+'└─ ':''
  return `${indent}${registrationDepartmentName(dept)}`
}
const selectedRegistrationDepartment=computed(()=>registerDepartments.value.find(dept=>dept.deptId===registerForm.value.deptId))
const registrationDepartmentDisplay=computed(()=>selectedRegistrationDepartment.value?registrationDepartmentName(selectedRegistrationDepartment.value):'')
async function loadRegistrationDepartments(){
  if(departmentOptionsBusy.value)return
  departmentOptionsBusy.value=true;departmentOptionsError.value=''
  registerDepartments.value=[]
  try{
    registerDepartments.value=await getDepartmentOptions()
    if(!registerDepartments.value.length)departmentOptionsError.value='当前没有可申请的启用部门。'
    if(registerForm.value.deptId&&!registerDepartments.value.some(item=>item.deptId===registerForm.value.deptId))registerForm.value.deptId=''
  }catch(error){departmentOptionsError.value=error instanceof Error?error.message:'部门选项加载失败，请重试。'}
  finally{departmentOptionsBusy.value=false}
}
async function openRegistration(){registering.value=true;registerError.value='';registerSuccess.value='';await loadRegistrationDepartments()}
async function submitRegistration(){
  if(registerBusy.value)return
  const data=registerForm.value,account=data.username.trim()
  registerError.value='';registerSuccess.value=''
  if(!/^[a-zA-Z0-9_]{3,50}$/.test(account)){registerError.value='账号须为 3 至 50 位字母、数字或下划线。';return}
  if(data.password.length<8||data.password.length>64||!/[A-Za-z]/.test(data.password)||!/\d/.test(data.password)||! /[^A-Za-z0-9]/.test(data.password)){registerError.value='密码须为 8 至 64 位，包含字母、数字和特殊字符。';return}
  if(data.password!==data.confirmPassword){registerError.value='两次输入的密码不一致。';return}
  if(data.phone&&!/^1[3-9]\d{9}$/.test(data.phone)){registerError.value='请输入有效的 11 位手机号。';return}
  if(!registerDepartments.value.some(item=>item.deptId===data.deptId)){registerError.value='请选择一个有效的所属部门。';return}
  registerBusy.value=true
  try{
    const result=await registerUser({username:account,password:data.password,confirmPassword:data.confirmPassword,realName:data.realName.trim()||undefined,phone:data.phone||undefined,deptIdList:[{deptId:data.deptId}],defaultDeptId:data.deptId})
    username.value=account
    registerForm.value={username:'',password:'',confirmPassword:'',realName:'',phone:'',deptId:''}
    registerSuccess.value=Number(result?.status)===0?'你的申请已提交，请联系管理员为您激活。':'注册成功，请使用注册账号登录。'
    registering.value=false
  }
  catch(error){registerError.value=error instanceof Error?error.message:'注册失败，请稍后重试。'}finally{registerBusy.value=false}
}

async function submitReal() {
  if (!username.value.trim() || !password.value) {
    loginError.value = '请输入账号和密码'
    return
  }
  loading.value = true
  loginError.value = ''
  try {
    const result = await loginWithPassword(username.value.trim(), password.value)
    const rememberedDeptId = localStorage.getItem(departmentPreferenceKey(String(result.userInfo.id)))
    // 部分后端部署会在登录响应中给出部门 ID，但只有 /user/dept/switch 换签后的
    // token 才真正携带当前部门的数据权限。手动切换单位本来就走此流程，因此首次
    // 登录也在进入首页前完成同样的部门确认，避免首页首批统计请求处于无部门上下文。
    const initialDeptId = result.userInfo.defaultDeptId
      || result.activeDeptId
      || result.userInfo.deptId
      || result.userInfo.deptList.find((department) => department.isDefault)?.deptId
    user.setRealSession(result.accessToken, result.userInfo, result.expiresIn, initialDeptId)
    // 登录响应可能只有基础用户字段，先取完整个人信息再确认部门管理员标志。
    let resolvedUser = result.userInfo
    try {
      const profile = await getCurrentUser()
      const profileDepartments = profile.deptList?.length ? profile.deptList : result.userInfo.deptList
      resolvedUser = { ...result.userInfo, ...profile, deptList: profileDepartments.map((department) => ({
        ...department,
        isDeptAdmin: departmentAdminFlag(department.isDeptAdmin) ?? departmentAdminFlag(result.userInfo.deptList.find((item) => String(item.deptId) === String(department.deptId))?.isDeptAdmin),
      })) }
      user.setCurrentUser(resolvedUser)
    } catch {
      // 个人信息接口暂不可用时，仍可沿用登录响应。
    }
    // 补齐当前用户的全部所属部门：普通用户若归属多个部门，登录后也可切换部门身份。
    let memberships = resolvedUser.deptList
    try {
      const loadedMemberships = await getMyDepartments()
      if (loadedMemberships.length) {
        memberships = loadedMemberships.map((department) => ({
          ...department,
          isDeptAdmin: departmentAdminFlag(department.isDeptAdmin) ?? departmentAdminFlag(resolvedUser.deptList.find((item) => String(item.deptId) === String(department.deptId))?.isDeptAdmin),
        }))
        user.setCurrentUser({ ...resolvedUser, deptList: memberships })
      }
    } catch {
      // 部门列表暂不可用时，继续使用登录响应中的 deptList。
    }

    // 只恢复仍有权进入的部门；不再按固定单位或管理员身份覆盖上次选择。
    let allowedDepartments = memberships
    if (resolvedUser.role === 'ADMIN') {
      try {
        const departments = await getDepartmentOptions()
        if (departments.length) allowedDepartments = departments
      } catch (error) {
        // 部门目录故障时仅回退到本人已返回的所属部门，仍由换签接口验证。
        if (!memberships.length) {
          const message = error instanceof Error ? error.message : '部门目录读取失败'
          throw new Error(`无法获取可进入的部门：${message}`)
        }
      }
    }
    const scopedDeptId = resolveLoginDepartment(allowedDepartments, rememberedDeptId, resolvedUser.defaultDeptId || initialDeptId || resolvedUser.deptId)
    if (!scopedDeptId) throw new Error(`当前账号未配置“${user.organization.name}”部门身份。`)

    try {
      const scopedSession = await switchDepartment(scopedDeptId)
      user.setDepartmentSession(
        scopedSession.accessToken,
        scopedSession.expiresIn,
        scopedSession.activeDeptId || scopedDeptId,
        allowedDepartments.find(department => String(department.deptId) === String(scopedSession.activeDeptId || scopedDeptId))?.deptName,
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : '部门切换接口请求失败'
      throw new Error(`部门身份初始化失败：${message}`)
    }
    await user.ensureMenuPermissions()
    const target = typeof route.query.redirect === 'string'
      ? route.query.redirect
      : firstAccessiblePath(user.hasPermission)
    await router.replace(target)
  } catch (error) {
    user.logout(false)
    loginError.value = error instanceof ApiBusinessError || error instanceof Error
      ? error.message
      : '登录失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

</script>

<template>
  <div class="login-page">
    <div class="login-visual">
      <div class="login-brand"><span class="brand-mark">翼</span><b>海陵区自然资源综合监管平台</b></div>
      <div class="radar radar-one"></div><div class="radar radar-two"></div>
      <div class="login-copy">
        <span class="eyebrow">LOW-ALTITUDE GOVERNANCE</span>
        <h1>以数字之翼<br>守护每一寸绿水青山</h1>
        <p>融合无人机巡查、智能识别与闭环处置能力，构建全域感知、协同高效的低空智慧治理体系。</p>
        <div class="feature-row"><span>全域感知</span><span>智能研判</span><span>闭环监管</span></div>
      </div>
    </div>
    <div class="login-panel">
      <div class="login-box">
        <template v-if="!registering">
        <span class="login-badge">账号密码登录</span>
        <h2>登录低空智慧服务</h2><p>密码通过一次性 RSA 公钥加密后传输</p>
        <label class="identity-label">登录账号</label>
        <input v-model="username" class="login-input" autocomplete="username" placeholder="请输入账号" @keyup.enter="submitReal" />
        <label class="identity-label">登录密码</label>
        <input v-model="password" class="login-input" type="password" autocomplete="current-password" placeholder="请输入密码" @keyup.enter="submitReal" />
        <p v-if="loginError" class="login-error">{{ loginError }}</p>
        <el-button type="primary" size="large" :loading="loading" class="login-button" @click="submitReal">安全登录</el-button>
        <p v-if="registerSuccess" class="registration-success" role="status">{{ registerSuccess }}</p>
        <button type="button" class="registration-link" @click="openRegistration">注册账号</button>
        </template>
        <form v-else @submit.prevent="submitRegistration">
          <span class="login-badge">账号注册</span><h2>注册平台账号</h2><p>选择所属部门，提交后由管理员审核激活。</p>
          <label class="identity-label" for="register-account">登录账号 *</label><input id="register-account" v-model.trim="registerForm.username" class="login-input" autocomplete="username" maxlength="50" placeholder="3 至 50 位字母、数字或下划线" />
          <label class="identity-label" for="register-department">所属部门 *</label>
          <div class="login-input register-department-select" :class="{ 'is-disabled': departmentOptionsBusy || !registerDepartments.length }">
            <span class="register-department-display" :class="{ 'is-placeholder': !registrationDepartmentDisplay }">{{ registrationDepartmentDisplay || (departmentOptionsBusy ? '正在加载部门…' : '请选择所属部门') }}</span>
            <span class="register-department-arrow" aria-hidden="true"></span>
            <select id="register-department" v-model="registerForm.deptId" class="register-department-native" :disabled="departmentOptionsBusy || !registerDepartments.length" required><option value="" disabled>{{ departmentOptionsBusy ? '正在加载部门…' : '请选择所属部门' }}</option><option v-for="dept in registerDepartmentOptions" :key="dept.deptId" :value="dept.deptId" :title="registrationDepartmentLabel(dept)">{{ registrationDepartmentLabel(dept) }}</option></select>
          </div>
          <p v-if="departmentOptionsError" class="login-error department-options-error" role="alert">{{ departmentOptionsError }}<button type="button" :disabled="departmentOptionsBusy" @click="loadRegistrationDepartments">重试</button></p>
          <label class="identity-label" for="register-name">真实姓名</label><input id="register-name" v-model.trim="registerForm.realName" class="login-input" autocomplete="name" maxlength="50" />
          <label class="identity-label" for="register-phone">手机号</label><input id="register-phone" v-model.trim="registerForm.phone" class="login-input" autocomplete="tel" maxlength="11" />
          <label class="identity-label" for="register-password">登录密码 *</label><input id="register-password" v-model="registerForm.password" type="password" class="login-input" autocomplete="new-password" maxlength="64" placeholder="至少 8 位，包含字母、数字和特殊字符" />
          <label class="identity-label" for="register-confirm">确认密码 *</label><input id="register-confirm" v-model="registerForm.confirmPassword" type="password" class="login-input" autocomplete="new-password" maxlength="64" />
          <p v-if="registerError" class="login-error" role="alert">{{ registerError }}</p>
          <el-button type="primary" size="large" :loading="registerBusy" :disabled="departmentOptionsBusy || !registerDepartments.length" class="login-button" native-type="submit">提交注册</el-button>
          <button type="button" class="registration-link" :disabled="registerBusy" @click="registering=false;registerError=''">返回登录</button>
        </form>
      </div>
      <footer>低空智慧服务平台 v0.4 · 技术支持中心</footer>
    </div>
  </div>
</template>

<style scoped lang="scss">
.login-box { width: min(500px, 94%); }
.login-input { width: 100%; height: 44px; box-sizing: border-box; padding: 0 13px; color: #243e52; border: 1px solid #cddde7; border-radius: 6px; outline: 0; font-size: 14px; }
.login-input:disabled { color: #91a5b3; background: #edf2f5; cursor: wait; }
.login-input:focus { border-color: #1597b7; box-shadow: 0 0 0 3px #159bc015; }
.register-department-select { position: relative; display: flex; align-items: center; padding-right: 40px; cursor: pointer; }
.register-department-select:focus-within { border-color: #1597b7; box-shadow: 0 0 0 3px #159bc015; }
.register-department-select.is-disabled { color: #91a5b3; background: #edf2f5; cursor: wait; }
.register-department-display { display: block; min-width: 0; width: 100%; overflow: hidden; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.register-department-display.is-placeholder { color: #728598; }
.register-department-arrow { position: absolute; top: 50%; right: 17px; width: 8px; height: 8px; margin-top: -4px; border-right: 1.6px solid #6e879b; border-bottom: 1.6px solid #6e879b; transform: rotate(45deg); pointer-events: none; }
.register-department-select.is-disabled .register-department-arrow { opacity: .5; }
.register-department-native { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; font-size: 14px; }
.register-department-select.is-disabled .register-department-native { cursor: wait; }
.login-error { margin: 10px 0 0!important; color: #d94b5d!important; font-size: 12px!important; }
.department-options-error { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.department-options-error button { border:0; color:#1386aa; background:transparent; cursor:pointer; }
.identity-label { display: block; margin: 20px 0 9px; color: #344b5f; font-size: 13px; font-weight: bold; }
.registration-link { display:block; margin:14px auto 0; border:0; background:transparent; color:#1386aa; cursor:pointer; font-size:13px; }
.registration-success { margin:10px 0 0!important; color:#168260!important; font-size:13px!important; }
.login-box form .identity-label { margin:10px 0 5px; }
</style>
