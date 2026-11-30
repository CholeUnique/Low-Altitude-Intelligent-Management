import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { getOrganization, getRole, portalData } from '@/mocks/portal'
import type { CurrentUser, OrganizationId, RoleId } from '@/types'
import { getUserDepartmentPermissions, type PermissionMenuItem } from '@/api/permission-management'
import { normalizePermissionToken, permissionAliases, type AppPermissionKey } from '@/utils/access-control'
import { departmentPreferenceKey } from '@/utils/department-preference'
import { isDepartmentAdmin } from '@/utils/user-role'

export const useUserStore = defineStore('user', () => {
  // 用户不再可选择 Mock 身份。升级前遗留的 Mock 会话一律清理，避免它绕过真实登录。
  if (localStorage.getItem('auth_mode') === 'mock') {
    ;['access_token', 'current_user', 'active_dept_id', 'token_expires_at'].forEach((key) => localStorage.removeItem(key))
    localStorage.setItem('auth_mode', 'real')
  }
  const token = ref(localStorage.getItem('access_token') || '')
  const storedUser = localStorage.getItem('current_user')
  let restoredUser: CurrentUser | null = null
  try {
    restoredUser = storedUser ? JSON.parse(storedUser) as CurrentUser : null
  } catch {
    // 本地缓存损坏不能阻止进入登录页；下次真实登录会重新写入用户信息。
    localStorage.removeItem('current_user')
  }
  const currentUser = ref<CurrentUser | null>(restoredUser)
  const activeDeptId = ref<string | undefined>(localStorage.getItem('active_dept_id') || undefined)
  const expiresAt = ref(Number(localStorage.getItem('token_expires_at') || 0))
  const menuPermissions = ref<PermissionMenuItem[]>([])
  const permissionsLoaded = ref(false)
  const permissionsError = ref('')
  let permissionsRequest: Promise<void> | undefined
  const authMode = ref<'real'>('real')
  const organizationId = ref<OrganizationId>((localStorage.getItem('organization_id') as OrganizationId) || 'natural-resources')
  const roleId = ref<RoleId>((localStorage.getItem('role_id') as RoleId) || 'admin')
  const isLoggedIn = computed(() => Boolean(token.value))
  const organization = computed(() => getOrganization(organizationId.value))
  const availableOrganizations = computed(() => {
    if (currentUser.value?.role === 'ADMIN') return portalData.organizations

    const departmentNames = currentUser.value?.deptList?.map((department) => department.deptName) || []
    const matched = portalData.organizations.filter((item) => departmentNames.some((name) => (
      item.id === 'agriculture-rural'
        ? /\u519c\u4e1a\u519c\u6751/.test(name)
        : /\u81ea\u7136\u8d44\u6e90.*\u89c4\u5212|\u81ea\u7136\u8d44\u6e90/.test(name)
    )))

    // 兼容旧会话或后端未返回 deptList 的情况，至少保留当前部门。
    return matched.length ? matched : [organization.value]
  })
  const isActiveDepartmentAdmin = computed(() => isDepartmentAdmin(currentUser.value, activeDeptId.value))
  const canSwitchDepartment = computed(() => currentUser.value?.role === 'ADMIN' || availableOrganizations.value.length > 1)
  const role = computed(() => getRole(roleId.value))
  const name = computed(() => currentUser.value?.realName || currentUser.value?.nickname || currentUser.value?.username || `${organization.value.shortName}${role.value.name}`)
  const permissions = computed(() => role.value.permissions)

  function organizationFromDepartmentName(deptName?: string): OrganizationId | undefined {
    if (!deptName) return undefined
    if (deptName.includes('农业农村')) return 'agriculture-rural'
    if (deptName.includes('自然资源')) return 'natural-resources'
    return undefined
  }

  function setRealSession(accessToken: string, userInfo: CurrentUser, expiresIn: number, deptId?: string) {
    token.value = accessToken
    currentUser.value = userInfo
    activeDeptId.value = deptId
    expiresAt.value = Date.now() + expiresIn * 1000
    authMode.value = 'real'
    clearMenuPermissions()
    roleId.value = userInfo.role === 'ADMIN' || isDepartmentAdmin(userInfo, deptId) ? 'admin' : 'staff'
    const initialOrganization = organizationFromDepartmentName(
      userInfo.deptList?.find((department) => String(department.deptId) === String(deptId))?.deptName || userInfo.deptName,
    )
    if (initialOrganization) organizationId.value = initialOrganization
    localStorage.setItem('access_token', accessToken)
    localStorage.setItem('current_user', JSON.stringify(userInfo))
    localStorage.setItem('token_expires_at', String(expiresAt.value))
    localStorage.setItem('auth_mode', 'real')
    localStorage.setItem('role_id', roleId.value)
    if (initialOrganization) localStorage.setItem('organization_id', initialOrganization)
    if (deptId) localStorage.setItem('active_dept_id', deptId)
    else localStorage.removeItem('active_dept_id')
  }

  /** 部门切换接口会重新签发 token，但不会重复返回用户资料。 */
  function setDepartmentSession(accessToken: string, expiresIn: number, deptId?: string, deptName?: string) {
    token.value = accessToken
    activeDeptId.value = deptId
    expiresAt.value = Date.now() + expiresIn * 1000
    authMode.value = 'real'
    clearMenuPermissions()
    roleId.value = currentUser.value?.role === 'ADMIN' || isDepartmentAdmin(currentUser.value, deptId) ? 'admin' : 'staff'
    const nextDepartment = currentUser.value?.deptList?.find((department) => String(department.deptId) === String(deptId))
    const nextOrganization = organizationFromDepartmentName(deptName || nextDepartment?.deptName)
    if (nextOrganization) organizationId.value = nextOrganization
    localStorage.setItem('access_token', accessToken)
    localStorage.setItem('token_expires_at', String(expiresAt.value))
    localStorage.setItem('auth_mode', 'real')
    localStorage.setItem('role_id', roleId.value)
    if (nextOrganization) localStorage.setItem('organization_id', nextOrganization)
    if (deptId) {
      localStorage.setItem('active_dept_id', deptId)
      if (currentUser.value?.id) localStorage.setItem(departmentPreferenceKey(String(currentUser.value.id)), deptId)
    } else localStorage.removeItem('active_dept_id')
  }

  function setCurrentUser(userInfo: CurrentUser) {
    currentUser.value = userInfo
    clearMenuPermissions()
    roleId.value = userInfo.role === 'ADMIN' || isDepartmentAdmin(userInfo, activeDeptId.value) ? 'admin' : 'staff'
    localStorage.setItem('current_user', JSON.stringify(userInfo))
    localStorage.setItem('role_id', roleId.value)
  }

  function switchOrganization(nextOrganizationId: OrganizationId) {
    if (!availableOrganizations.value.some((item) => item.id === nextOrganizationId)) return
    organizationId.value = nextOrganizationId
    localStorage.setItem('organization_id', nextOrganizationId)
  }

  function logout(rememberDepartment = true) {
    if (rememberDepartment && currentUser.value?.id && activeDeptId.value) localStorage.setItem(departmentPreferenceKey(String(currentUser.value.id)), activeDeptId.value)
    token.value = ''
    currentUser.value = null
    activeDeptId.value = undefined
    expiresAt.value = 0
    clearMenuPermissions()
    localStorage.removeItem('access_token')
    localStorage.removeItem('current_user')
    localStorage.removeItem('active_dept_id')
    localStorage.removeItem('token_expires_at')
  }

  function clearMenuPermissions() {
    menuPermissions.value = []
    permissionsLoaded.value = currentUser.value?.role === 'ADMIN'
    permissionsError.value = ''
    permissionsRequest = undefined
  }

  async function ensureMenuPermissions(force = false) {
    if (currentUser.value?.role === 'ADMIN') {
      permissionsLoaded.value = true
      permissionsError.value = ''
      return
    }
    if (!force && permissionsLoaded.value) return
    if (!force && permissionsRequest) return permissionsRequest
    const userId = String(currentUser.value?.id || '')
    const deptId = activeDeptId.value
    permissionsRequest = (async () => {
      try {
        if (!userId || !deptId) throw new Error('当前账号缺少用户或部门信息，无法读取功能权限。')
        // 本人权限查询不传 userId；部门管理员也按当前部门实际授权菜单展示入口。
        const result = await getUserDepartmentPermissions(undefined, deptId)
        const current = result.find((item) => item.deptId === String(deptId))
        menuPermissions.value = current?.menus || []
        permissionsError.value = ''
      } catch (error) {
        menuPermissions.value = []
        permissionsError.value = error instanceof Error ? error.message : '功能权限读取失败。'
      } finally {
        permissionsLoaded.value = true
        permissionsRequest = undefined
      }
    })()
    return permissionsRequest
  }

  function hasPermission(key: AppPermissionKey) {
    if (currentUser.value?.role === 'ADMIN') return true
    const aliases = new Set(permissionAliases[key].map(normalizePermissionToken))
    return menuPermissions.value.some((menu) => aliases.has(normalizePermissionToken(menu.code)) || aliases.has(normalizePermissionToken(menu.name)))
  }

  function hasAnyPermission(keys: AppPermissionKey[]) {
    return keys.some(hasPermission)
  }

  return {
    token,
    currentUser,
    activeDeptId,
    expiresAt,
    authMode,
    organizationId,
    roleId,
    organization,
    canSwitchDepartment,
    isActiveDepartmentAdmin,
    availableOrganizations,
    role,
    name,
    permissions,
    menuPermissions,
    permissionsLoaded,
    permissionsError,
    isLoggedIn,
    setRealSession,
    setDepartmentSession,
    setCurrentUser,
    switchOrganization,
    logout,
    hasPermission,
    hasAnyPermission,
    ensureMenuPermissions,
    clearMenuPermissions,
  }
})
