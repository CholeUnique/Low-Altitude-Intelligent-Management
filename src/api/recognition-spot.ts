import { apiClient, ApiBusinessError } from './client'
import type { MonitorSceneCode } from '@/utils/monitor-scene'
import type { MapServiceItem } from './map-service'
import type { TaskGeometryFeatureCollection } from './governance-task'
import { landShpFiles } from './land-shp-upload'
import { parseTopicShapefile } from '@/utils/topic-upload'
import { projectedLandShp } from '@/utils/land-shp-coordinate'
import { geometryLocation } from '@/utils/geometry-location'

/** 保留后端错误内容，补充服务关联失败的排查信息；兼容未更新的后端。 */
export function recognitionSpotServiceError(reason: unknown, fallback: string) {
  const message = reason instanceof Error ? reason.message : fallback
  if (!(reason instanceof ApiBusinessError)) return message
  if (reason.code === '10603') return `${message}。请确认后端已部署支持停用服务的版本，并检查请求是否发往正确的后端。`
  if (reason.code === '10601') return `${message}。请刷新参考影像列表并重新选择。`
  if (reason.code === '10605') return `${message}。请检查当前部门与所选服务的适用部门。`
  return message
}

/** 异常类型由后端按场景动态配置，不在前端限定固定枚举。 */
export type RecognitionAbnormalType = string

export interface RecognitionAbnormalTypeOption {
  code: string
  name: string
}

export interface RecognitionSpotAddInput {
  deptId?: string
  mapServiceIds: Array<string | number>
  sceneCode: string
  abnormalType: RecognitionAbnormalType
  geometryGeojson: string
  title?: string
  description?: string
  foundTime?: string
}

export interface RecognitionSpotCreateResult {
  count: number
  spotNos: string[]
  taskId?: string
}

export interface ReclamationSpotCreateInput extends RecognitionSpotAddInput {
  nodes: Array<{ name: string; nodeTime: string }>
  idempotencyKey: string
}

export async function createReclamationSpot(input: ReclamationSpotCreateInput): Promise<RecognitionSpotCreateResult> {
  const result = await apiClient.post<never, { spotId?: string | number; spotNo?: string; taskId?: string | number }>('/v1/biz/recognition/spot/reclamation/create', input)
  if (!result || result.spotId == null || !result.spotNo || result.taskId == null) throw new Error('创建结果不完整，请使用相同请求重试并核对任务。')
  return { count: 1, spotNos: [result.spotNo], taskId: String(result.taskId) }
}

export async function createMonitorForSpot(deptId: string, abnormalId: string, nodes: ReclamationSpotCreateInput['nodes'], sceneCode: MonitorSceneCode) {
  const result = await apiClient.post<never, { spotId?: string | number; taskId?: string | number }>(
    '/v1/biz/recognition/spot/reclamation/monitor/create',
    { deptId, abnormalId, sceneCode, nodes, idempotencyKey: (sceneCode === 'LAND_SUPPLY_POST_SUPERVISE' ? 'supply-monitor-' : 'reclamation-monitor-') + abnormalId },
  ).catch((error: unknown) => {
    if ((error as { response?: { status?: number } })?.response?.status === 404) {
      throw new Error('未找到监测任务创建接口（HTTP 404），请联系管理员核对后端部署和网关转发。')
    }
    throw error
  })
  if (String(result?.spotId) !== abnormalId || !result?.taskId) throw new Error('监测任务返回信息不完整，请刷新核对或重试。')
  return String(result.taskId)
}

export interface RecognitionSpotBatchInput {
  deptId: string
  ids: string[]
}

export interface RecognitionSpotBatchResult {
  count: number
}

export interface RecognitionSpotUploadPreviewInput {
  files: File[]
  sceneCode: string
  deptId?: string
}

export interface RecognitionSpotUploadPreviewField {
  name: string
  type?: string
  distinctValues: string[]
}

export interface RecognitionSpotUploadPreviewItem {
  seq: number
  geometryType?: string
  areaSqm?: number | null
  center?: number[]
  properties?: Record<string, unknown>
}

export interface RecognitionSpotUploadPreviewResult {
  batchNo: string
  featureCount: number
  fields: RecognitionSpotUploadPreviewField[]
  preview: RecognitionSpotUploadPreviewItem[]
}

export interface RecognitionSpotUploadConfirmInput {
  batchNo: string
  typeField: string
  /** 异常类型编码取自当前场景启用的元数据选项。 */
  typeMappings: Array<{ value: string; abnormalType: string }>
  mapServiceIds: Array<string | number>
  title?: string
  description?: string
  foundTime?: string
}

export interface RecognitionSpotPageQuery {
  deptId?: string
  mapServiceIds?: Array<string | number>
  sceneCode?: string
  abnormalType?: RecognitionAbnormalType
  spotSource?: 'MANUAL_UPLOAD' | 'MANUAL_DRAW' | 'API_IMPORT'
  handleStatus?: number
  keyword?: string
  pageNum: number
  pageSize: number
}

export interface RecognitionSpotItem {
  id: string
  spotNo: string
  spotSource: string
  mapServices: MapServiceItem[]
  taskId?: string
  sceneCode: string
  deptId?: string
  abnormalType: string
  abnormalTypeDesc: string
  title: string
  description: string
  area?: number
  longitude?: number
  latitude?: number
  handleStatus: number
  boundaryGeoJson?: TaskGeometryFeatureCollection
  foundTime?: string
  createTime?: string
  updateTime?: string
}

export interface RecognitionSpotDetailQuery {
  id: string
  deptId?: string
}

/** 更新单个识别图斑，而不是覆盖整个任务范围。 */
export function updateRecognitionSpotGeometry(input: { deptId?: string; abnormalId: string; geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon }) {
  return apiClient.post<never, { geojson: string; area?: number; abnormal?: { id: string | number; lng?: number; lat?: number; area?: number; handleStatus?: number; updateTime?: string }; skippedTerminalTaskIds?: Array<string | number> }>('/v1/biz/task/geometry/abnormal-update', { ...input, coordinateSystem: 'EPSG:4326' })
}

export interface RecognitionSpotPage {
  records: RecognitionSpotItem[]
  total: number
  pageNum: number
  pageSize: number
}

interface RecognitionSpotDto {
  id: string | number
  spotNo?: string
  spotSource?: string
  mapServices?: MapServiceItem[]
  taskId?: string | number
  sceneCode?: string
  deptId?: string | number
  abnormalType?: string
  abnormalTypeDesc?: string
  title?: string
  description?: string
  area?: number
  lng?: number | string
  lat?: number | string
  handleStatus?: number
  boundaryGeojson?: string | Record<string, unknown>
  foundTime?: string
  createTime?: string
  updateTime?: string
}

interface RecognitionSpotPageDto {
  records?: RecognitionSpotDto[]
  total?: number
  pageNum?: number
  pageSize?: number
}

function normalizeBoundary(value: RecognitionSpotDto['boundaryGeojson']): TaskGeometryFeatureCollection | undefined {
  if (!value) return
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) as Record<string, unknown> : value
    if (parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)) return parsed as unknown as TaskGeometryFeatureCollection
    if (parsed.type === 'Feature') return { type: 'FeatureCollection', features: [parsed as never] }
    if (typeof parsed.type === 'string' && 'coordinates' in parsed) {
      return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: parsed as never, properties: {} }] }
    }
  } catch {
    return
  }
}

function normalizeSpot(item: RecognitionSpotDto): RecognitionSpotItem {
  const longitude = Number(item.lng)
  const latitude = Number(item.lat)
  return {
    id: String(item.id),
    spotNo: item.spotNo || String(item.id),
    spotSource: item.spotSource || '',
    mapServices: Array.isArray(item.mapServices) ? item.mapServices : [],
    taskId: item.taskId === undefined || item.taskId === null ? undefined : String(item.taskId),
    sceneCode: item.sceneCode || '',
    deptId: item.deptId === undefined || item.deptId === null ? undefined : String(item.deptId),
    abnormalType: item.abnormalType || 'OTHER',
    abnormalTypeDesc: item.abnormalTypeDesc || item.abnormalType || '其他',
    title: item.title || '识别图斑',
    description: item.description || '',
    area: item.area,
    longitude: Number.isFinite(longitude) ? longitude : undefined,
    latitude: Number.isFinite(latitude) ? latitude : undefined,
    handleStatus: Number(item.handleStatus) || 0,
    boundaryGeoJson: normalizeBoundary(item.boundaryGeojson),
    foundTime: item.foundTime,
    createTime: item.createTime,
    updateTime: item.updateTime,
  }
}

/** 读取指定启用场景当前可用的异常类型，供手工圈画、核查筛选和线下上传使用。 */
export function getRecognitionSpotTypes(sceneCode: string) {
  return apiClient.post<never, RecognitionAbnormalTypeOption[]>('/v1/biz/recognition/spot/type/list', { sceneCode })
}

/** 手工圈画并新增识别图斑。 */
export async function addRecognitionSpot(input: RecognitionSpotAddInput) {
  return apiClient.post<never, RecognitionSpotCreateResult>('/v1/biz/recognition/spot/add', input)
}

/** 第一步：解析 Shapefile 并返回暂存 30 分钟的预览批次，不写入图斑。 */
export async function previewRecognitionSpotUpload(input: RecognitionSpotUploadPreviewInput) {
  const parts = landShpFiles(input.files)
  const shp = parts.get('shp')!, dbf = parts.get('dbf')!, prj = parts.get('prj')
  if (!prj) throw new Error('请同时选择同名的 .prj 坐标系文件，无法确定源坐标系时不能导入。')
  const payload = { shp: await shp.arrayBuffer(), dbf: await dbf.arrayBuffer(), prj: await prj.text(), cpg: await parts.get('cpg')?.text(), crs: 'prj', encoding: 'auto' }
  const source = parseTopicShapefile(payload)
  if (!source.analyzable) throw new Error('线下识别图斑仅支持面要素，请检查文件。')
  const bounds = geometryLocation(source.data)
  if (!bounds) throw new Error('无法读取图斑位置，请检查源文件。')
  const converted = projectedLandShp(payload)
  const base = shp.name.replace(/\.shp$/i, '')
  const form = new FormData()
  form.append('files', new File([converted.shp], `${base}.shp`))
  form.append('files', dbf)
  form.append('files', new File([converted.shx], `${base}.shx`))
  form.append('files', new File([converted.prj], `${base}.prj`))
  const cpg = parts.get('cpg')
  if (cpg) form.append('files', cpg)
  form.append('sceneCode', input.sceneCode)
  if (input.deptId) form.append('deptId', input.deptId)
  const result = await apiClient.post<never, RecognitionSpotUploadPreviewResult>('/v1/biz/recognition/spot/upload/preview', form)
  for (const item of result.preview || []) {
    if (!Array.isArray(item.center) || item.center.length < 2) continue
    const [lng, lat] = item.center.map(Number)
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng! < bounds.west - 0.0001 || lng! > bounds.east + 0.0001 || lat! < bounds.south - 0.0001 || lat! > bounds.north + 0.0001) throw new Error('后端预览中心坐标与原始图斑位置不一致，已停止导入，请检查后端坐标转换。')
  }
  return result
}

/** 第二步：提交完整的字段取值映射，确认后才正式落库。 */
export async function confirmRecognitionSpotUpload(input: RecognitionSpotUploadConfirmInput) {
  return apiClient.post<never, RecognitionSpotCreateResult>('/v1/biz/recognition/spot/upload/confirm', input)
}

/** 查询识别图斑，用于让手工新增结果立即进入问题图斑列表。 */
export async function getRecognitionSpotPage(query: RecognitionSpotPageQuery): Promise<RecognitionSpotPage> {
  const page = await apiClient.post<never, RecognitionSpotPageDto>('/v1/biz/recognition/spot/page', query)
  return {
    records: (page.records || []).map(normalizeSpot),
    total: Number(page.total) || 0,
    pageNum: Number(page.pageNum) || query.pageNum,
    pageSize: Number(page.pageSize) || query.pageSize,
  }
}

/** 按图斑 ID 读取完整详情；分页记录只用于列表摘要，详情面板应使用此接口的数据。 */
export async function getRecognitionSpotDetail(query: RecognitionSpotDetailQuery): Promise<RecognitionSpotItem> {
  const item = await apiClient.post<never, RecognitionSpotDto>('/v1/biz/recognition/spot/detail', query)
  return normalizeSpot(item)
}

/** 待人工审核（-1）的识别图斑审核通过后转为待核查（0）。 */
export async function reviewRecognitionSpots(input: RecognitionSpotBatchInput) {
  return apiClient.post<never, RecognitionSpotBatchResult>('/v1/biz/recognition/spot/review', input)
}

/** 将待人工审核（-1）或待核查（0）的识别图斑标记为已忽略（4）。 */
export async function ignoreRecognitionSpots(input: RecognitionSpotBatchInput) {
  return apiClient.post<never, RecognitionSpotBatchResult>('/v1/biz/recognition/spot/ignore', input)
}

/** 撤销未派生核查任务的识别图斑，并清理其业务边界及影像关联。 */
export async function revokeRecognitionSpots(input: RecognitionSpotBatchInput) {
  return apiClient.post<never, RecognitionSpotBatchResult>('/v1/biz/recognition/spot/revoke', input)
}
