import { apiClient } from './client'
import { collectPages } from './pagination'
import type { CurrentUser } from '@/types'

export interface WorkbenchUser { id: string; username: string; realName?: string; nickname?: string; deptId: string; deptName?: string; role?: string; isDeptAdmin?: boolean }
export interface UserPreference { ids?: string[]; usernames?: string[]; gridUsers?: boolean }
export function prioritizeWorkbenchUsers(users: WorkbenchUser[], preference: UserPreference = {}) {
  const rank = (person: WorkbenchUser) => preference.ids?.includes(person.id) ? preference.ids.indexOf(person.id) / (preference.ids.length + 1) : preference.usernames?.includes(person.username) ? 1 + preference.usernames.indexOf(person.username) / (preference.usernames.length + 1) : preference.gridUsers && (/网格员/.test(`${person.realName || ''} ${person.nickname || ''}`) || /^wgy/i.test(person.username)) ? 2 : 3
  return users.map((person, index) => ({ person, index })).sort((a, b) => rank(a.person) - rank(b.person) || a.index - b.index).map(item => item.person)
}
/** 使用专用工作流候选接口；不再聚合账号所属的多个部门，也不退回管理员用户目录。 */
export async function getWorkbenchUsers(deptId?: string, self?: CurrentUser | null, activeDeptId?: string) {
  if (!self) throw new Error('缺少登录用户信息，请重新登录。')
  const scope = String(activeDeptId || deptId || '')
  if (!scope) throw new Error('请先选择当前办理部门。')
  if (self.role !== 'ADMIN' && !(self.deptList || []).some(item => String(item.deptId) === scope)
    && String(self.deptId || self.defaultDeptId || '') !== scope) throw new Error('当前账号不属于该办理部门。')
  const name = self.deptList?.find(item => String(item.deptId) === scope)?.deptName
  const records = await collectPages(async (pageNum, pageSize) => {
    const page = await apiClient.post<never, { records: WorkbenchUser[]; total: number }>('/v1/workflow/assignee/options', { deptId: scope, pageNum, pageSize })
    return { ...page, total: Number(page.total), records: page.records || [] }
  })
  const users = [...new Map(records.map(person => ({ ...person, id: String(person.id), deptId: String(person.deptId), deptName: name }))
    .filter(person => person.deptId === scope && person.role !== 'ADMIN')
    .map(person => [person.id, person])).values()]
  // 本人也必须在后端候选中，不能绕过启用状态或后端授权自行补入。
  return { users, departments: [{ id: scope, name }], warnings: [] as string[] }
}
