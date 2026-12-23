import { apiClient } from './client'

import { FORESTRY_TOPIC, invalidateForestryScopes } from './forestry-scopes'

export type AdminResourceKind = 'task' | 'abnormal' | 'scope'
export interface AdminResource {
  id: string | number; deptId?: string | number; deptName?: string; sceneCode?: string; sceneName?: string
  taskNo?: string; spotNo?: string; name?: string; title?: string; description?: string
  taskStatus?: number; taskStatusDesc?: string; handleStatus?: number; handleStatusName?: string
  abnormalTypeDesc?: string; taskId?: string | number; area?: number; rangeArea?: number
  regionCode?: string; sourceDesc?: string; createTime?: string; foundTime?: string; deleted?: number; deletedTime?: string; deletedByName?: string; recoverable?: boolean
}
export interface AdminResourcePage { records: AdminResource[]; total: number }
type ScopeResource = AdminResource & {
  topicCode: string; objectType: string; objectNo?: string; objectStatus?: string; remark?: string
  sourceDesc?: string; regionCode?: string
}
function scopeRow(item: ScopeResource, deptId: string): AdminResource {
  if (item.topicCode !== FORESTRY_TOPIC || item.objectType !== 'SCOPE' || String(item.deptId) !== deptId)
    throw new Error('监测范围所属部门或专题不一致，请刷新后重试。')
  return {
    ...item, sceneName: '林业执法监管', sceneCode: FORESTRY_TOPIC, spotNo: item.objectNo,
    description: item.remark, handleStatusName: item.objectStatus === 'ARCHIVED' ? '已归档' : item.objectStatus === 'NORMAL' ? '正常' : '—',
  }
}
const scopeEndpoint = '/v1/biz/topic/object'
const endpoint = (kind: Exclude<AdminResourceKind, 'scope'>) => `/v1/biz/${kind}/admin`
export async function adminResourcePage(kind: AdminResourceKind, input: { deptId: string; pageNum: number; pageSize: number; keyword?: string; sceneCode?: string; taskStatus?: number; handleStatus?: number; deletedFilter?: number }) {
  if (kind === 'scope') {
    // 专题对象分页：-1 = 正常 + 回收站全部；缺省/0 = 仅正常；1 = 仅回收站（缺省语义保持兼容）。
    const { deptId, pageNum, pageSize, keyword, deletedFilter } = input
    const data = await apiClient.post<never, { records: ScopeResource[]; total: number }>(scopeEndpoint + '/page', {
      deptId, pageNum, pageSize, keyword, deletedFilter: deletedFilter ?? 0, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE',
    })
    return { total: data.total, records: data.records.map(item => scopeRow(item, deptId)) }
  }
  return apiClient.post<never, AdminResourcePage>(`${endpoint(kind)}/page`, input)
}
export async function adminResourceDetail(kind: AdminResourceKind, id: string, deptId: string): Promise<AdminResource> {
  if (kind === 'scope') return scopeRow(await apiClient.post<never, ScopeResource>(scopeEndpoint + '/detail', { id, deptId }), deptId)
  const data = await apiClient.post<never, AdminResource | { task: AdminResource }>(`${endpoint(kind)}/detail`, { id, deptId })
  return 'task' in data && data.task && typeof data.task === 'object' ? data.task : data as AdminResource
}
export function deleteAdminResource(kind: AdminResourceKind, id: string, deptId: string) { if (kind === 'scope') return batchDeleteAdminResources(kind, [id], deptId); return apiClient.post(`${endpoint(kind)}/delete`, { id, deptId }) }
export async function batchDeleteAdminResources(kind: AdminResourceKind, ids: Array<string | number>, deptId: string) {
  if (kind === 'scope') {
    const result = await apiClient.post(scopeEndpoint + '/delete', { ids })
    invalidateForestryScopes(deptId)
    return result
  }
  return apiClient.post(`${endpoint(kind)}/batch-delete`, { deptId, ids })
}
export function purgeAdminResource(kind: AdminResourceKind, id: string, deptId: string) {
  if (kind === 'scope') throw new Error('监测范围暂不支持彻底删除。')
  return apiClient.post(`${endpoint(kind)}/purge`, { id, deptId })
}
/** 仅更新标题和描述；缺省字段不修改，空串表示清空。 */
export function updateAdminAbnormal(input: { id: string | number; deptId: string; title: string; description: string }): Promise<AdminResource> {
  return apiClient.post<never, AdminResource>('/v1/biz/abnormal/admin/update', input)
}
/** 批量彻底删除仅接受回收站数据；后端 fail-fast，整批成功或全部回滚。 */
export function batchPurgeAdminResources(kind: AdminResourceKind, ids: Array<string | number>, deptId: string) {
  if (kind === 'scope') throw new Error('监测范围暂不支持彻底删除。')
  if (!ids.length) throw new Error('请选择需要彻底删除的记录。')
  if (ids.length > 200) throw new Error('单次最多彻底删除 200 条记录，请分批操作。')
  return apiClient.post<never, number>(`${endpoint(kind)}/batch-purge`, { deptId, ids })
}
export async function restoreAdminResource(kind: AdminResourceKind, id: string, deptId: string) {
  if (kind !== 'scope') return apiClient.post(`${endpoint(kind)}/restore`, { id, deptId })
  const result = await apiClient.post(scopeEndpoint + '/restore', { id, deptId })
  invalidateForestryScopes(deptId)
  return result
}
export function forceAdminTaskStatus(taskId: string, deptId: string, targetStatus: number, reason: string) { return apiClient.post('/v1/biz/task/admin/force-status', { taskId, deptId, targetStatus, reason }) }
