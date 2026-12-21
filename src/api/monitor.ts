import { apiClient } from './client'
import { landPolygons } from '@/utils/land-supervision-adapter'
import type { MonitorSceneCode } from '@/utils/monitor-scene'
import type { TaskGeometryFeatureCollection } from './governance-task'

export interface MonitorPhoto { mediaId: string | number; shootTime?: string; fileUrl?: string; fileName?: string; longitude?: number | null; latitude?: number | null }
export interface MonitorNode { id: string | number; nodeName: string; nodeTime: string; fetchStatus: string; fetchCount?: number; fetchRemark?: string; photos?: MonitorPhoto[] }
export interface MonitorTask { id: string | number; name: string; sceneCode?: string | null; taskNo?: string; taskStatus?: number; taskStatusDesc?: string; description?: string; topicObjectId?: string | number; topicObjectName?: string; geometryAvailable?: boolean; createTime?: string; monitorNodes?: MonitorNode[] }
export function monitorDetail(id: string) { return apiClient.post<never, MonitorTask>(`/v1/biz/monitor/task/detail/${encodeURIComponent(id)}`) }
export async function monitorRange(id: string | number, deptId: string | undefined, sceneCode: MonitorSceneCode): Promise<{ geometry: TaskGeometryFeatureCollection; area?: number; name?: string }> {
  const item = await apiClient.post<never, { id: string | number; topicCode: string; objectType: string; geometryJson?: string; area?: number; name?: string }>('/v1/biz/topic/object/detail', { id, deptId })
  if (String(item.id) !== String(id) || item.topicCode !== sceneCode || item.objectType !== 'PLOT') throw new Error('监测范围对象与当前任务不一致。')
  const geometry = landPolygons(item.geometryJson)
  if (!geometry) throw new Error('监测范围缺少有效边界。')
  return { geometry: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry, properties: {} }] }, area: item.area, name: item.name }
}
export function updateMonitorNodes(taskId: string, nodes: Array<{ id?: string | number; name: string; nodeTime: string }>) { return apiClient.post('/v1/biz/monitor/task/update-nodes', { taskId, nodes }) }
export function setMonitorStatus(id: string, action: 'PAUSE' | 'RESUME') { return apiClient.post('/v1/biz/monitor/task/status', { ids: [id], action }) }
export function fetchMonitor(id: string) { return apiClient.post(`/v1/biz/monitor/task/${encodeURIComponent(id)}/fetch`) }
export function deleteMonitor(id: string) { return apiClient.post('/v1/biz/monitor/task/delete', { ids: [id] }) }
export type { MonitorSceneCode } from '@/utils/monitor-scene'
export function monitorPage(pageNum: number, deptId?: string, sceneCode: MonitorSceneCode = 'LAND_RECLAMATION_SUPERVISE', pageSize = 20) { return apiClient.post<never, { records: MonitorTask[]; total: number }>('/v1/biz/monitor/task/page', { pageNum, pageSize, deptId, sceneCode }) }
export function monitorCreate(input: { deptId?: string; sceneCode: MonitorSceneCode; name: string; topicObjectId: string | number; nodes: Array<{ name: string; nodeTime: string }> }) { return apiClient.post('/v1/biz/monitor/task/create', input) }
export function monitorRanges(pageNum: number, deptId: string | undefined, sceneCode: MonitorSceneCode) { return apiClient.post<never, { records: Array<{ id: string | number; name: string; objectNo?: string }>; total: number }>('/v1/biz/topic/object/page', { pageNum, pageSize: 200, deptId, topicCode: sceneCode, objectType: 'PLOT' }) }
export function saveMonitorRange(name: string, geometryGeojson: string, deptId: string | undefined, sceneCode: MonitorSceneCode) { return apiClient.post<never, { id: string | number }>('/v1/biz/topic/object/draw', { name, geometryGeojson, deptId, topicCode: sceneCode, objectType: 'PLOT' }) }
