import { apiClient } from './client'

export type AdminResourceKind = 'task' | 'abnormal'
export interface AdminResource {
  id: string | number; deptId?: string | number; deptName?: string; sceneCode?: string; sceneName?: string
  taskNo?: string; spotNo?: string; name?: string; title?: string; description?: string
  taskStatus?: number; taskStatusDesc?: string; handleStatus?: number; handleStatusName?: string
  abnormalTypeDesc?: string; taskId?: string | number; area?: number; rangeArea?: number
  createTime?: string; foundTime?: string; deleted?: number; deletedTime?: string; deletedByName?: string; recoverable?: boolean
}
export interface AdminResourcePage { records: AdminResource[]; total: number }
const endpoint = (kind: AdminResourceKind) => `/v1/biz/${kind}/admin`
export function adminResourcePage(kind: AdminResourceKind, input: { deptId: string; pageNum: number; pageSize: number; keyword?: string; sceneCode?: string; taskStatus?: number; handleStatus?: number; deletedFilter?: number }) {
  return apiClient.post<never, AdminResourcePage>(`${endpoint(kind)}/page`, input)
}
export async function adminResourceDetail(kind: AdminResourceKind, id: string, deptId: string): Promise<AdminResource> {
  const data = await apiClient.post<never, AdminResource | { task: AdminResource }>(`${endpoint(kind)}/detail`, { id, deptId })
  return 'task' in data && data.task && typeof data.task === 'object' ? data.task : data as AdminResource
}
export function deleteAdminResource(kind: AdminResourceKind, id: string, deptId: string) { return apiClient.post(`${endpoint(kind)}/delete`, { id, deptId }) }
export function batchDeleteAdminResources(kind: AdminResourceKind, ids: Array<string | number>, deptId: string) {
  return apiClient.post(`${endpoint(kind)}/batch-delete`, { deptId, ids })
}
export function restoreAdminResource(kind: AdminResourceKind, id: string, deptId: string) { return apiClient.post(`${endpoint(kind)}/restore`, { id, deptId }) }
export function forceAdminTaskStatus(taskId: string, deptId: string, targetStatus: number, reason: string) { return apiClient.post('/v1/biz/task/admin/force-status', { taskId, deptId, targetStatus, reason }) }
