import { apiClient } from './client'
import { encryptLoginPassword } from '@/utils/authCrypto'
import type { CurrentUser, UserDepartment } from '@/types'

export interface LoginPublicKey {
  keyId: string
  publicKey: string
  algorithm: string
}

export interface LoginResult {
  accessToken: string
  tokenType: string
  expiresIn: number
  activeDeptId?: string
  userInfo: CurrentUser
}

export function registerUser(input: {
  username: string
  password: string
  confirmPassword: string
  realName?: string
  phone?: string
  deptIdList: Array<{ deptId: string; deptRole?: string }>
  defaultDeptId: string
}) {
  return apiClient.post<never, CurrentUser>('/v1/user/register', input)
}

/** 后端部门下拉接口的最小返回模型。 */
export interface DepartmentOption {
  deptId: string
  deptName: string
  deptCode?: string
  /** 部门层级信息。接口未提供时按平铺部门展示。 */
  parentId?: string
}

export async function getLoginPublicKey() {
  return apiClient.post<never, LoginPublicKey>('/v1/user/login/public-key', {})
}

export async function loginWithPassword(username: string, password: string, deptId?: string) {
  const key = await getLoginPublicKey()
  const encryptedPassword = encryptLoginPassword(password, key.publicKey)
  return apiClient.post<never, LoginResult>('/v1/user/login', {
    username,
    password: encryptedPassword,
    keyId: key.keyId,
    loginType: 'PASSWORD',
    deptId,
  })
}

export async function getCurrentUser() {
  return apiClient.post<never, CurrentUser>('/v1/user/info', {})
}

export async function logoutFromServer() {
  return apiClient.post('/v1/user/logout', {})
}

export async function getMyDepartments() {
  return apiClient.post<never, UserDepartment[]>('/v1/user/dept/list', {})
}

/**
 * ADMIN 可读取全部已启用部门，用于把前端的两个业务入口映射到真实部门 ID。
 * 不在前端写死部门 ID，避免测试、生产环境的主键不一致。
 */
interface RawDepartmentOption {
  id: string | number
  name: string
  code?: string | null
  parentId?: string | number | null
  children?: RawDepartmentOption[]
}

/** 兼容平铺 parentId 和嵌套 children 两种部门层级返回，并统一为字符串 ID。 */
function normalizeDepartmentOptions(items: RawDepartmentOption[], inheritedParentId = ''): DepartmentOption[] {
  return items.flatMap((item) => {
    const deptId = String(item.id)
    const rawParentId = item.parentId != null && String(item.parentId) !== '' && String(item.parentId) !== '0'
      ? String(item.parentId)
      : inheritedParentId
    const normalized: DepartmentOption = {
      deptId,
      deptName: item.name,
      deptCode: item.code ?? undefined,
      ...(rawParentId && rawParentId !== '0' ? { parentId: rawParentId } : {}),
    }
    return [normalized, ...normalizeDepartmentOptions(item.children || [], deptId)]
  })
}

export async function getDepartmentOptions(): Promise<DepartmentOption[]> {
  const options = await apiClient.post<never, RawDepartmentOption[]>('/v1/dept/options', {})
  return normalizeDepartmentOptions(Array.isArray(options) ? options : [])
}

export async function switchDepartment(targetDeptId?: string) {
  return apiClient.post<never, Omit<LoginResult, 'userInfo'>>('/v1/user/dept/switch', {
    targetDeptId,
  })
}
