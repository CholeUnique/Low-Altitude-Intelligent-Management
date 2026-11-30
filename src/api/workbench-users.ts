import { apiClient } from './client'
import { collectPages } from './pagination'
import type { CurrentUser } from '@/types'

export interface WorkbenchUser {
  id: string
  username: string
  realName?: string
  nickname?: string
  deptId: string
  deptName?: string
  role?: string
  isDeptAdmin?: boolean
}
export interface UserPreference { ids?: string[]; usernames?: string[]; gridUsers?: boolean }
export function prioritizeWorkbenchUsers(users: WorkbenchUser[], preference: UserPreference = {}) {
  const rank = (person: WorkbenchUser) => preference.ids?.includes(person.id) ? preference.ids.indexOf(person.id) / (preference.ids.length + 1) : preference.usernames?.includes(person.username) ? 1 + preference.usernames.indexOf(person.username) / (preference.usernames.length + 1) : preference.gridUsers && (/网格员/.test(`${person.realName || ''} ${person.nickname || ''}`) || /^wgy/i.test(person.username)) ? 2 : 3
  return users.map((person, index) => ({ person, index })).sort((a, b) => rank(a.person) - rank(b.person) || a.index - b.index).map(item => item.person)
}

/** 候选范围和角色由工作流接口统一校验，提交时后端仍会再次检查。 */
export async function getWorkbenchUsers(taskDeptId?: string, self?: CurrentUser | null, activeDeptId?: string) {
  if (!self) throw new Error('无法确定当前用户，不能读取办理人。')
  const deptId = activeDeptId || (self.role === 'ADMIN' ? taskDeptId : undefined)
  if (!deptId) throw new Error('无法确定当前部门，请先切换部门后再选择办理人。')
  const deptName = self.deptList?.find(item => String(item.deptId) === String(deptId))?.deptName
  type RawOption = Omit<WorkbenchUser, 'id' | 'deptId'> & { id: string | number; deptId: string | number }
  const records = await collectPages((pageNum, pageSize) => apiClient.post<never, { records: RawOption[]; total: number }>('/v1/workflow/assignee/options', { deptId, pageNum, pageSize }))
  const users = records.map(person => {
    if (person.id == null || person.deptId == null) throw new Error('办理人接口未返回用户或部门 ID，请联系后端检查。')
    return { ...person, id: String(person.id), deptId: String(person.deptId), deptName: person.deptName || (String(person.deptId) === String(deptId) ? deptName : undefined) }
  })
  return { users, departments: [{ id: String(deptId), name: deptName }], warnings: [] as string[] }
}
