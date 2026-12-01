import { apiClient } from './client'

export interface MonitorPhoto { mediaId: string | number; shootTime?: string; fileUrl?: string; fileName?: string; longitude?: number | null; latitude?: number | null }
export interface MonitorNode { id: string | number; nodeName: string; nodeTime: string; fetchStatus: string; fetchCount?: number; fetchRemark?: string; photos?: MonitorPhoto[] }
export interface MonitorTask { id: string | number; name: string; sceneCode?: string | null; taskNo?: string; taskStatus?: number; taskStatusDesc?: string; description?: string; topicObjectName?: string; geometryAvailable?: boolean; createTime?: string; monitorNodes?: MonitorNode[] }
export function monitorDetail(id: string) { return apiClient.post<never, MonitorTask>(`/v1/biz/monitor/task/detail/${encodeURIComponent(id)}`) }
export function updateMonitorNodes(taskId: string, nodes: Array<{ id?: string | number; name: string; nodeTime: string }>) { return apiClient.post('/v1/biz/monitor/task/update-nodes', { taskId, nodes }) }
export function setMonitorStatus(id: string, action: 'PAUSE' | 'RESUME') { return apiClient.post('/v1/biz/monitor/task/status', { ids: [id], action }) }
export function fetchMonitor(id: string) { return apiClient.post(`/v1/biz/monitor/task/${encodeURIComponent(id)}/fetch`) }
export function deleteMonitor(id: string) { return apiClient.post('/v1/biz/monitor/task/delete', { ids: [id] }) }
export type MonitorSceneCode = 'LAND_RECLAMATION_SUPERVISE' | 'LAND_SUPPLY_POST_SUPERVISE'
export function monitorPage(pageNum: number, deptId?: string, sceneCode: MonitorSceneCode = 'LAND_RECLAMATION_SUPERVISE') { return apiClient.post<never, { records: MonitorTask[]; total: number }>('/v1/biz/monitor/task/page', { pageNum, pageSize: 20, deptId, sceneCode }) }
export function monitorCreate(input: { deptId?: string; sceneCode: MonitorSceneCode; name: string; topicObjectId: string | number; nodes: Array<{ name: string; nodeTime: string }> }) { return apiClient.post('/v1/biz/monitor/task/create', input) }
export function monitorRanges(pageNum: number, deptId: string | undefined, sceneCode: MonitorSceneCode) { return apiClient.post<never, { records: Array<{ id: string | number; name: string; objectNo?: string }>; total: number }>('/v1/biz/topic/object/page', { pageNum, pageSize: 200, deptId, topicCode: sceneCode, objectType: 'PLOT' }) }
export function saveMonitorRange(name: string, geometryGeojson: string, deptId: string | undefined, sceneCode: MonitorSceneCode) { return apiClient.post<never, { id: string | number }>('/v1/biz/topic/object/draw', { name, geometryGeojson, deptId, topicCode: sceneCode, objectType: 'PLOT' }) }
