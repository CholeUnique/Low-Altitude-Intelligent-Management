import type { Boundary } from '@/utils/imagery-boundary'
import { apiClient, isMockMode } from './client'

export interface MapServiceItem {
  id: string | number
  name: string
  serviceUrl: string
  type: string
  topicCode?: string | null
  dataType?: string | null
  regionCode?: string | null
  mapPeriod?: string | null
  /** 所属期显示名；由前端按 MAP_SERVICE_PERIOD 元数据补齐，仅用于展示。 */
  mapPeriodName?: string | null
  boundaryGeojson?: string | null
  sort?: number
  /** 服务时间（精确到天），兼容旧版 ISO 日期时间，独立于创建时间。 */
  serviceTime?: string | null
  /** 首页展示开关：1 展示，0 不展示（仅控制首页/列表展示，不拦截业务调用）。 */
  status: number
  /** 总状态：1 启用，0 停用。停用后所有业务接口与下拉列表均不可见，仅后台管理可见。 */
  masterStatus?: number
  preset?: number
  remark?: string
  deptIds?: Array<string | number> | null
  deptNames?: string[]
  createTime?: string
  updateTime?: string
  /** 前端展开 ArcGIS MapServer 时使用的子图层信息，不参与后端接口提交。 */
  sourceServiceId?: string | number
  arcGisLayerId?: number
  arcGisGeometryType?: string
}

export interface MapServiceListQuery {
  deptId?: string | number
  keyword?: string
  status?: 0 | 1
  /** 总状态筛选：仅管理员生效；不传时管理员含总停用、非管理员强制仅返回启用。 */
  masterStatus?: 0 | 1
  topicCode?: string
  dataType?: string
  regionCode?: string
  mapPeriod?: string
}

export interface MapServiceTypeOption {
  id: string | number
  code: string
  name: string
  children?: string[]
}

export interface MapServiceTypeOptions {
  serviceTypes: MapServiceTypeOption[]
  dataTypes: MapServiceTypeOption[]
}

export interface MapServiceRegionNode {
  code: string | null
  name: string
  level: number
  serviceCount: number
  children?: MapServiceRegionNode[]
  periods?: Array<{
    mapPeriod: string | null
    mapPeriodName: string
    serviceCount: number
    services: MapServiceItem[]
  }>
}
export interface MapServiceRegionGroup {
  dataType: string
  dataTypeName: string
  totalCount: number
  roots: MapServiceRegionNode[]
}
export function getMapServiceRegionTree(query: { deptId?: string | number; dataType?: string; status?: 0 | 1 } = {}) {
  return apiClient.post<never, MapServiceRegionGroup[]>('/v1/map/service/region/tree', query)
}

export function getMapServiceTypeOptions() {
  return apiClient.post<never, MapServiceTypeOptions>('/v1/map/service/type/options', {})
}

export interface MapServiceCreateInput {
  boundary?: Boundary
  name: string
  serviceUrl: string
  type?: string
  topicCode?: string
  dataType?: string
  regionCode?: string
  mapPeriod?: string
  serviceTime?: string
  sort?: number
  remark?: string
  /** 空数组表示所有部门均可使用。 */
  deptIds?: Array<string | number>
}

export interface MapServiceUpdateInput extends Partial<Omit<MapServiceCreateInput, 'boundary'>> {
  id: string | number
  /** 省略保留原值，只有显式清空才提交空字符串。 */
  boundary?: Boundary | ''
}

export interface BoundaryBackfillResult {
  total: number
  updated: number
  skipped: number
  failed: number
  items: Array<{
    id: string | number
    name: string
    updated: boolean
    source?: 'UAV_ASSET' | 'ARCGIS_FULL_EXTENT' | null
    boundaryGeojson?: string | null
    message?: string
  }>
}

export function backfillMapServiceBoundaries(ids: Array<string | number>) {
  // 后端将空数组解释为全库处理，调用方和请求层均需限制范围。
  const unique = [...new Set(ids.map(String))]
  if (!unique.length || unique.length > 100 || unique.some(id => !/^[1-9]\d*$/.test(id)))
    throw new Error('请选择 1 至 100 个有效的地图服务')
  return apiClient.post<never, BoundaryBackfillResult>('/v1/map/service/boundary/backfill',
    { ids: unique, overwrite: false }, { timeout: 120000 })
}

function compareMapServiceTime(left: MapServiceItem, right: MapServiceItem) {
  const leftTime = left.serviceTime ? Date.parse(left.serviceTime) : Number.NaN
  const rightTime = right.serviceTime ? Date.parse(right.serviceTime) : Number.NaN
  if (Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime !== rightTime) return leftTime - rightTime
  if (Number.isFinite(leftTime) !== Number.isFinite(rightTime)) return Number.isFinite(leftTime) ? -1 : 1
  return (Number(left.sort) || 0) - (Number(right.sort) || 0)
}

function sortMapServices(services: MapServiceItem[]) {
  return services.sort(compareMapServiceTime)
}

export async function listMapServices(query: MapServiceListQuery = {}) {
  if (isMockMode()) return []
  const services = await apiClient.post<never, MapServiceItem[]>('/v1/map/service/list', query)
  return sortMapServices(Array.isArray(services) ? services : [])
}

/** 后端只提供单部门视角列表；管理员管理页需逐部门汇总并按服务 ID 去重。 */
export async function listMapServicesForDepartments(
  deptIds: Array<string | number>,
  query: Omit<MapServiceListQuery, 'deptId'> = {},
) {
  const uniqueDeptIds = [...new Set(deptIds.map(String).filter(Boolean))]
  const services = new Map<string, MapServiceItem>()
  for (let index = 0; index < uniqueDeptIds.length; index += 4) {
    const batch = await Promise.all(uniqueDeptIds.slice(index, index + 4)
      .map((deptId) => listMapServices({ ...query, deptId })))
    batch.flat().forEach((service) => services.set(String(service.id), service))
  }
  return sortMapServices([...services.values()])
}

export async function getMapServiceDetail(id: string | number) {
  return apiClient.post<never, MapServiceItem>('/v1/map/service/detail', { id })
}

export async function addMapService(input: MapServiceCreateInput) {
  return apiClient.post<never, MapServiceItem>('/v1/map/service/add', input)
}

export async function updateMapService(input: MapServiceUpdateInput) {
  await apiClient.post('/v1/map/service/update', input)
}

export async function deleteMapService(id: string | number) {
  await apiClient.post('/v1/map/service/delete', { id })
}

export async function updateMapServiceStatus(id: string | number, status: 0 | 1) {
  await apiClient.post('/v1/map/service/status', { id, status })
}

/**
 * 总状态启停：停用后区划树、空间分析、识别/参考影像挂载、非管理员列表等
 * 所有业务接口都不再返回该服务，只保留在后台管理列表里可重新启用。
 */
export async function updateMapServiceMasterStatus(id: string | number, status: 0 | 1) {
  await apiClient.post('/v1/map/service/master/status', { id, status })
}

/** 业务下拉列表只接受总状态启用的服务；缺失字段按启用处理以兼容旧后端。 */
export function isMapServiceEnabled(service: { masterStatus?: number | null }) {
  return service.masterStatus == null || Number(service.masterStatus) === 1
}

/**
 * 首页只读取当前部门可用且已启用的地图服务。请求参数和前端二次过滤
 * 同时生效，避免后端忽略筛选条件时显示其他部门或已停用的服务。
 */
export async function listEnabledMapServices(deptId?: string | number, topicCode?: string) {
  if (isMockMode()) return []
  const services = await apiClient.post<never, MapServiceItem[]>('/v1/map/service/list', { deptId, status: 1 })
  return (Array.isArray(services) ? services : [])
    .filter((service) => Number(service.status) === 1
      // 总状态停用的服务不能再进入首页/图层下拉，即使首页展示开关仍为 1。
      && isMapServiceEnabled(service)
      && Boolean(service.serviceUrl?.trim())
      && (!topicCode || !service.topicCode?.trim() || service.topicCode === topicCode)
      && (!deptId || !service.deptIds?.length || service.deptIds.some((id) => String(id) === String(deptId))))
    .sort(compareMapServiceTime)
}

/** 智能研判使用当前部门除总停用外的全部服务，保留部门和专题范围。 */
export async function listAnalysisMapServices(deptId?: string | number, topicCode?: string) {
  const services = await listMapServices({ deptId })
  return services.filter((service) => isMapServiceEnabled(service)
    && Boolean(service.serviceUrl?.trim())
    && (!topicCode || !service.topicCode?.trim() || service.topicCode === topicCode)
    && (!deptId || !service.deptIds?.length || service.deptIds.some((id) => String(id) === String(deptId))))
}
