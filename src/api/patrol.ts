import type { LiveStream } from '@/adapters/dasFly'
import type { FlightRoute } from '@/mocks/route-planning'
import { apiClient } from '@/api/client'
import {
  toFlightPlanList,
  toFlightTaskDetail,
  toFlightTaskOptionList,
  toMediaList,
  toProjectOptions,
  toRouteList,
} from '@/adapters/dasFly'
import type { MediaFilter, OptionalBounds } from './collection-media'
import type { PatrolProjectOption, UavFlightTaskOption } from '@/adapters/dasFly'

export interface PageQuery {
  pageNum?: number
  pageSize?: number
  deptId?: string
  keyword?: string
  projectId?: string
  taskId?: string
  planId?: string
  droneSn?: string
  gatewaySn?: string
  mediaType?: 'VIDEO' | 'PHOTO'
  flightTaskId?: string
  status?: number
  waylineId?: string
  sn?: string
  startTime?: string
  endTime?: string
}

export interface UavDeviceOption {
  id: string
  label: string
  sn?: string
  callsign?: string
  online?: boolean
  model?: string
  cameraList?: string
  cameraSummary?: string
  longitude?: number
  latitude?: number
  kind?: 'dock' | 'aircraft' | 'device'
  children?: UavDeviceOption[]
}

export interface UavDeviceFlightStatistic {
  id?: string
  sn: string
  taskType?: string
  waylineType?: string
  flightCount?: number
  flightDistance?: number
  flightTime?: number
  statStartDate?: string
  statEndDate?: string
}

export interface UavDroneSummary {
  sn: string
  droneName?: string
  droneType?: string
  flightCount?: number
  flightDistance?: number
  flightTime?: number
  executingCount?: number
  noEndTimeCount?: number
}

export interface UavDeviceState {
  deviceSn: string
  longitude?: number
  latitude?: number
  height?: number
  elevation?: number
  horizontalSpeed?: number
  verticalSpeed?: number
  batteryPercent?: number
  modeCode?: string
  receiveTime?: string
}

export interface UavDeviceAlarm {
  id: string
  sn: string
  level?: number
  module?: number
  code?: string
  message?: string
  imminent?: boolean
  inTheSky?: boolean
  createTime?: string
  recoverTime?: string
}

export interface UavFlightSummary {
  flightCount?: number
  flightDistance?: number
  flightTime?: number
  completedTaskCount?: number
  notStartedTaskCount?: number
}

export interface UavMediaSummary {
  locatedCount?: number
  unlocatedCount?: number
  taskCount?: number
  deviceCount?: number
  totalCount?: number
  photoCount?: number
  videoCount?: number
  otherCount?: number
  downloadedCount?: number
  downloadFailedCount?: number
  cleanedCount?: number
  totalFileSize?: number
}

export interface UavDeviceSummary {
  totalCount?: number
  onlineCount?: number
  offlineCount?: number
  hmsCount?: number
  activeHmsCount?: number
}

export type { PatrolProjectOption }
export type { UavFlightTaskOption }

/** 低空云开放组件类型，与后端 UavComponentUrlReq 的 type 枚举保持一致。 */
export type UavOpenComponentType =
  | 'WAYLINE_CREATE'
  | 'WAYLINE_EDIT'
  | 'FLIGHT_CREATE'
  | 'COCKPIT'
  | 'TRAJECTORY_PLAYBACK'

/**
 * 获取低空大师开放组件的短时效访问地址。
 * 后端会代为向低空大师换取分享码，并将完整组件 URL 作为 data 返回。
 */
export interface UavComponentTarget {
  flightTaskId?: string | number
  waylineId?: string | number
}

export async function getUavComponentUrl(type: UavOpenComponentType, target: UavComponentTarget = {}): Promise<string> {
  const request: Record<string, string | number> = { type }
  if (type === 'WAYLINE_EDIT') {
    if (target.waylineId === undefined || target.waylineId === '') throw new Error('编辑航线必须选择有效航线。')
    // 以当前 Swagger 和已验证成功的请求为准，开放接口使用 camelCase 字段名。
    request.waylineId = target.waylineId
  }
  if (type === 'COCKPIT' || type === 'TRAJECTORY_PLAYBACK') {
    if (target.flightTaskId === undefined || target.flightTaskId === '') throw new Error(`${type === 'COCKPIT' ? '虚拟座舱' : '轨迹回放'}必须选择有效飞行任务。`)
    request.flightTaskId = target.flightTaskId
  }
  const data = await apiClient.post<never, unknown>('/v1/uav/component/url', request)
  if (typeof data !== 'string' || !data.trim()) throw new Error('开放组件接口未返回有效访问地址。')
  return data.trim()
}

/** 航线规划的项目下拉选项。 */
export async function getUavProjectOptions(): Promise<PatrolProjectOption[]> {
  const data = await apiClient.post('/v1/uav/project/options', {})
  return toProjectOptions(data)
}

export async function getRoutes(params: PageQuery = {}) {
  const data = await apiClient.post('/v1/uav/wayline/page', params)
  return toRouteList(data)
}

/** 航线规划弹窗使用的真实飞行器选项。 */
function cameraDisplayName(value: string) {
  const normalized = value.trim().toUpperCase()
  const knownNames: Record<string, string> = {
    DOCK_CAMERA: '机场相机',
    CAMERA: '可见光相机',
    ZOOM_CAMERA: '变焦相机',
    WIDE_CAMERA: '广角相机',
    THERMAL_CAMERA: '热成像相机',
    INFRARED_CAMERA: '红外相机',
  }
  return knownNames[normalized] || value.trim().replace(/_/g, ' ')
}

function summarizeDeviceCameras(value: unknown) {
  if (value == null || value === '') return undefined
  let entries: unknown[] = []
  let rawText = ''
  if (Array.isArray(value)) entries = value
  else if (typeof value === 'object') entries = [value]
  else {
    rawText = String(value)
    try {
      const parsed = JSON.parse(rawText) as unknown
      entries = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? [parsed] : []
    } catch {
      entries = []
    }
  }
  const names = entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const item = entry as Record<string, unknown>
    const name = item.name ?? item.deviceName ?? item.payloadName ?? item.typeName ?? item.type
    return name == null ? [] : [String(name)]
  })
  if (!names.length && rawText) {
    const matches = [...rawText.matchAll(/(?:name|deviceName|payloadName|typeName)\s*[:=]\s*['"]([^'"]+)['"]/gi)]
    names.push(...matches.map((match) => match[1] || '').filter(Boolean))
  }
  const displayNames = [...new Set(names.map(cameraDisplayName).filter(Boolean))]
  const count = entries.length || Math.max(names.length, (rawText.match(/\bindex\s*[:=]/gi) || []).length)
  if (!displayNames.length) return count ? `共 ${count} 个负载` : undefined
  return `${displayNames.slice(0, 2).join('、')}${displayNames.length > 2 ? '等' : ''}（${count || displayNames.length}个）`
}

export async function getUavDeviceOptions(): Promise<UavDeviceOption[]> {
  const data = await apiClient.post<never, { records?: Array<Record<string, unknown>> }>('/v1/uav/device/page', {
    pageNum: 1,
    pageSize: 200,
  })
  return (data.records || []).map((item, index) => {
    const id = String(item.id ?? item.deviceId ?? item.sn ?? index + 1)
    const sn = item.sn ? String(item.sn) : undefined
    const name = String(item.callsign ?? item.nickname ?? item.deviceName ?? item.name ?? item.deviceModelName ?? sn ?? `飞行器 ${index + 1}`)
    const model = item.deviceModelName && item.deviceModelName !== item.nickname && item.deviceModelName !== item.deviceName
      ? ` · ${String(item.deviceModelName)}`
      : ''
    const longitude = Number(item.longitude ?? item.lng ?? item.lon)
    const latitude = Number(item.latitude ?? item.lat)
    const modelType = String(item.deviceModelType ?? item.deviceModelName ?? '').toUpperCase()
    const children = parseDeviceChildren(item.childJson ?? item.child_json, id)
    return {
      id,
      label: `${name}${model}`,
      sn,
      callsign: item.callsign == null ? undefined : String(item.callsign),
      online: Number(item.deviceOnlineStatus ?? item.onlineStatus ?? item.online ?? 0) === 1,
      model: item.deviceModelName ? String(item.deviceModelName) : undefined,
      cameraList: item.cameraList == null ? undefined : String(item.cameraList),
      cameraSummary: summarizeDeviceCameras(item.cameraList),
      longitude: Number.isFinite(longitude) && Math.abs(longitude) <= 180 ? longitude : undefined,
      latitude: Number.isFinite(latitude) && Math.abs(latitude) <= 90 ? latitude : undefined,
      kind: modelType.includes('DOCK') || children.length ? 'dock' : 'device',
      children,
    }
  })
}

/** 子机保留独立身份和状态，不用机巢信息填充缺失字段。 */
export function parseDeviceChildren(raw: unknown, parentId: string): UavDeviceOption[] {
  let value = raw
  if (typeof value === 'string') {
    try { value = JSON.parse(value) as unknown } catch { return [] }
  }
  const entries = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : []
  const seen = new Set<string>()
  return entries.flatMap((entry): UavDeviceOption[] => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return []
    const child = entry as Record<string, unknown>
    const sn = valueOf(child, 'sn', 'droneSn', 'aircraftSn')
    if (!sn || seen.has(sn)) return []
    seen.add(sn)
    const modelInfo = child.device_model ?? child.deviceModel
    const modelRecord = modelInfo && typeof modelInfo === 'object' && !Array.isArray(modelInfo) ? modelInfo as Record<string, unknown> : {}
    const model = valueOf(modelRecord, 'name', 'type') || valueOf(child, 'deviceModelName', 'droneType')
    const name = valueOf(child, 'callsign', 'nickname', 'deviceName', 'name') || sn
    const onlineRaw = child.device_online_status ?? child.deviceOnlineStatus ?? child.onlineStatus ?? child.online
    const online = onlineRaw === undefined || onlineRaw === null ? undefined : onlineRaw === true || onlineRaw === 1 || onlineRaw === '1' || onlineRaw === 'true'
    const camera = child.camera_list ?? child.cameraList
    return [{ id: `${parentId}:aircraft:${sn}`, kind: 'aircraft', sn, label: name, callsign: valueOf(child, 'callsign') || undefined, model: model || undefined, online,
      cameraList: camera == null ? undefined : typeof camera === 'string' ? camera : JSON.stringify(camera),
      cameraSummary: camera == null ? undefined : summarizeDeviceCameras(typeof camera === 'string' ? camera : JSON.stringify(camera)),
    }]
  })
}

/** 单架设备的真实飞行统计，距离和时长沿用后端的米、秒单位。 */
export async function getUavDeviceFlightStatistics(sn: string): Promise<UavDeviceFlightStatistic[]> {
  const data = await apiClient.post<never, Array<Record<string, unknown>> | null>('/v1/uav/device/statistics', { sn })
  return (Array.isArray(data) ? data : []).map((item) => ({
    id: item.id == null ? undefined : String(item.id),
    sn: String(item.sn ?? sn),
    taskType: item.taskType == null ? undefined : String(item.taskType),
    waylineType: item.waylineType == null ? undefined : String(item.waylineType),
    flightCount: optionalNumber(item.flightCount),
    flightDistance: optionalNumber(item.flightDistance),
    flightTime: optionalNumber(item.flightTime),
    statStartDate: item.statStartDate == null ? undefined : String(item.statStartDate),
    statEndDate: item.statEndDate == null ? undefined : String(item.statEndDate),
  }))
}

/** 按实际执行飞行器汇总任务；距离为米，时长为秒。 */
export async function getUavDroneSummary(sn: string): Promise<UavDroneSummary[]> {
  const data = await apiClient.post<never, Array<Record<string, unknown>> | null>('/v1/uav/device/drone-summary', { sn })
  if (!Array.isArray(data)) throw new Error('飞行器统计接口返回的数据格式无效。')
  return data.map(item => ({
    sn: String(item.sn ?? ''),
    droneName: item.droneName == null ? undefined : String(item.droneName),
    droneType: item.droneType == null ? undefined : String(item.droneType),
    flightCount: optionalNumber(item.flightCount),
    flightDistance: optionalNumber(item.flightDistance),
    flightTime: optionalNumber(item.flightTime),
    executingCount: optionalNumber(item.executingCount),
    noEndTimeCount: optionalNumber(item.noEndTimeCount),
  }))
}

function optionalNumber(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

/** 设备最新物模型；位置、电量和速度均来自后端真实状态接口。 */
export async function getUavDeviceState(sn: string): Promise<UavDeviceState> {
  const data = await apiClient.post<never, Record<string, unknown> | null>('/v1/uav/device/state', { sn })
  const item = data || {}
  const longitude = optionalNumber(item.longitude ?? item.lng ?? item.lon)
  const latitude = optionalNumber(item.latitude ?? item.lat)
  return {
    deviceSn: String(item.deviceSn ?? item.sn ?? sn),
    longitude: longitude !== undefined && Math.abs(longitude) <= 180 ? longitude : undefined,
    latitude: latitude !== undefined && Math.abs(latitude) <= 90 ? latitude : undefined,
    height: optionalNumber(item.height),
    elevation: optionalNumber(item.elevation),
    horizontalSpeed: optionalNumber(item.horizontalSpeed),
    verticalSpeed: optionalNumber(item.verticalSpeed),
    batteryPercent: optionalNumber(item.batteryPercent),
    modeCode: item.modeCode == null ? undefined : String(item.modeCode),
    receiveTime: item.receiveTime == null ? undefined : String(item.receiveTime),
  }
}

/** 设备 HMS 告警；维保字段后端未提供，页面保持 --。 */
export async function getUavDeviceAlarms(sn: string): Promise<{ list: UavDeviceAlarm[]; total: number }> {
  const data = await apiClient.post<never, { records?: Array<Record<string, unknown>>; total?: number | string }>('/v1/uav/device/hms/page', {
    sn,
    pageNum: 1,
    pageSize: 200,
  })
  const list = (data.records || []).filter(item => String(item.sn ?? '') === sn).map((item, index) => ({
    id: String(item.id ?? `${sn}-${index}`),
    sn: String(item.sn),
    level: optionalNumber(item.level),
    module: optionalNumber(item.module),
    code: item.hmsKey == null ? undefined : String(item.hmsKey),
    message: item.messageZh == null ? (item.messageEn == null ? undefined : String(item.messageEn)) : String(item.messageZh),
    imminent: optionalNumber(item.imminent) === 1,
    inTheSky: optionalNumber(item.inTheSky) === 1,
    createTime: item.createTime == null ? undefined : String(item.createTime),
    recoverTime: item.recoverTime == null ? undefined : String(item.recoverTime),
  }))
  return { list, total: optionalNumber(data.total) ?? list.length }
}

export async function getUavFlightSummary(): Promise<UavFlightSummary> {
  const data = await apiClient.post<never, Record<string, unknown> | null>('/v1/uav/statistics/flight-summary', {})
  const item = data || {}
  return {
    flightCount: optionalNumber(item.flightCount),
    flightDistance: optionalNumber(item.flightDistance),
    flightTime: optionalNumber(item.flightTime),
    completedTaskCount: optionalNumber(item.completedTaskCount),
    notStartedTaskCount: optionalNumber(item.notStartedTaskCount),
  }
}

export async function getUavMediaSummary(deptId?: string, filter?: Omit<MediaFilter, 'deptId'> & OptionalBounds, signal?: AbortSignal): Promise<UavMediaSummary> {
  const data = await apiClient.post<never, Record<string, unknown> | null>('/v1/uav/statistics/media-summary', { ...filter, deptId }, { signal })
  const item = data || {}
  return {
    totalCount: optionalNumber(item.totalCount),
    locatedCount: optionalNumber(item.locatedCount),
    unlocatedCount: optionalNumber(item.unlocatedCount),
    taskCount: optionalNumber(item.taskCount),
    deviceCount: optionalNumber(item.deviceCount),
    photoCount: optionalNumber(item.photoCount),
    videoCount: optionalNumber(item.videoCount),
    otherCount: optionalNumber(item.otherCount),
    downloadedCount: optionalNumber(item.downloadedCount),
    downloadFailedCount: optionalNumber(item.downloadFailedCount),
    cleanedCount: optionalNumber(item.cleanedCount),
    totalFileSize: optionalNumber(item.totalFileSize),
  }
}

export async function getUavDeviceSummary(): Promise<UavDeviceSummary> {
  const data = await apiClient.post<never, Record<string, unknown> | null>('/v1/uav/statistics/device-summary', {})
  const item = data || {}
  return {
    totalCount: optionalNumber(item.totalCount),
    onlineCount: optionalNumber(item.onlineCount),
    offlineCount: optionalNumber(item.offlineCount),
    hmsCount: optionalNumber(item.hmsCount),
    activeHmsCount: optionalNumber(item.activeHmsCount),
  }
}

export async function getRouteDetail(id: string) {
  const data = await apiClient.post('/v1/uav/wayline/detail', { id })
  return toRouteList({ records: [data] }).list[0]
}

export async function getFlightPlans(params: PageQuery = {}) {
  const data = await apiClient.post('/v1/uav/flight-plan/page', params)
  return toFlightPlanList(data)
}

export async function getFlightPlanDetail(id: string) {
  const data = await apiClient.post('/v1/uav/flight-plan/detail', { id })
  return toFlightPlanList({ records: [data] }).list[0]
}

export async function getProgressingFlight() {
  const data = await apiClient.post('/v1/uav/flight-task/progressing', {})
  if (!Array.isArray(data) || !data.length) return undefined
  return toFlightTaskDetail(data[0])
}

export async function getFlightTaskPage(params: PageQuery = {}) {
  return apiClient.post('/v1/uav/flight-task/page', params)
}

export async function getFlightTaskDetail(id: string) {
  const data = await apiClient.post('/v1/uav/flight-task/detail', { id })
  return toFlightTaskDetail(data)
}

export async function getFlightTaskTrace(flightTaskId: string) {
  return apiClient.post('/v1/uav/flight-task/trace', { id: flightTaskId })
}

export async function getFlightTaskMedia(params: PageQuery, signal?: AbortSignal) {
  const data = await apiClient.post('/v1/uav/flight-task/media/page', params, { signal })
  return toMediaList(data)
}

/** 从机巢记录的 child_json 里解析子机（飞机）信息；顶层 sn 是机巢的，直播要用飞机的 SN。 */
function droneInfoOf(device: Record<string, unknown>): { sn: string; callsign?: string; nickname?: string; online?: boolean } {
  const raw = device.childJson ?? device.child_json
  const parseEntries = (text: string): Array<Record<string, unknown>> => {
    try {
      const parsed: unknown = JSON.parse(text)
      if (Array.isArray(parsed)) return parsed.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object' && !Array.isArray(entry))
      // 单个子机对象（实测 DOCK3 的 childJson 是 {"sn":...} 形式）。
      return parsed && typeof parsed === 'object' ? [parsed as Record<string, unknown>] : []
    } catch { return [] }
  }
  let entries: Array<Record<string, unknown>> = []
  if (Array.isArray(raw)) {
    entries = raw.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === 'object' && !Array.isArray(entry))
  } else if (typeof raw === 'string' && raw.trim()) {
    entries = parseEntries(raw)
  } else if (raw && typeof raw === 'object') {
    entries = [raw as Record<string, unknown>]
  }
  for (const entry of entries) {
    const sn = valueOf(entry, 'sn', 'droneSn', 'aircraftSn')
    if (sn) {
      const onlineRaw = entry.device_online_status ?? entry.deviceOnlineStatus
      return {
        sn,
        callsign: valueOf(entry, 'callsign') || undefined,
        nickname: valueOf(entry, 'nickname', 'deviceName', 'name') || undefined,
        online: onlineRaw == null ? undefined : (onlineRaw === true || onlineRaw === 1 || onlineRaw === '1'),
      }
    }
  }
  // 兜底：记录本身已是飞机（无 child_json）时沿用顶层 sn。
  return { sn: valueOf(device, 'sn', 'droneSn', 'aircraftSn') }
}

// 只在当前登录和部门内复用临时分享码，不持久化直播凭据。
let liveScope = ''
const liveShares = new Map<string, { pending: Promise<unknown>; expires: number }>()

let recentDevices: { scope: string; time: number; records: Record<string, unknown>[] } | undefined
let deviceVersion = 0

export function clearLiveCache() {
  deviceVersion++
  recentDevices = undefined
  liveShares.clear()
  liveScope = ''
}

function liveSource(device: Record<string, unknown>) {
  const drone = droneInfoOf(device)
  const dockSn = valueOf(device, 'sn')
  const dock = drone.online === false && !!dockSn
  return { ...drone, sn: dock ? dockSn : drone.sn, dock }
}

function liveExpiry(raw: string) {
  if (/^\d{10}$/.test(raw)) return Number(raw) * 1000
  if (/^\d{13}$/.test(raw)) return Number(raw)
  return Date.parse(raw.replace(' ', 'T'))
}

function currentLiveScope() {
  return JSON.stringify([localStorage.getItem('access_token'), localStorage.getItem('active_dept_id')])
}

function cachedLiveShare(sn: string) {
  const scope = currentLiveScope()
  if (scope !== liveScope) {
    liveShares.clear()
    liveScope = scope
  }
  const cutoff = Date.now() + 30_000
  for (const [key, entry] of liveShares) {
    if (!(entry.expires > cutoff)) liveShares.delete(key)
  }
  const cached = liveShares.get(sn)
  if (cached) return cached.pending
  const entry = { pending: getLiveShareCode(sn), expires: Infinity }
  liveShares.set(sn, entry)
  entry.pending.then(response => {
    const share = unwrapLiveResponse(response)
    entry.expires = liveExpiry(valueOf(share, 'expiresAt', 'expireAt', 'expireTime'))
    if (liveShares.get(sn) === entry && (!(entry.expires > cutoff) || !valueOf(share, 'code', 'shareCode', 'share_code'))) {
      liveShares.delete(sn)
    }
  }, () => {
    if (liveShares.get(sn) === entry) liveShares.delete(sn)
  })
  return entry.pending
}

export async function getLiveStreams(onReady?: (stream: LiveStream) => void): Promise<{ list: LiveStream[]; total: number; onlineDeviceCount: number }> {
  const scope = currentLiveScope()
  const version = ++deviceVersion
  // 只预显示已有有效凭据的设备，不为可能下线的旧设备额外开流。
  if (onReady && recentDevices?.scope === scope && Date.now() - recentDevices.time < 60_000) {
    for (const device of recentDevices.records) {
      const source = liveSource(device)
      const cached = liveShares.get(source.sn)
      if (!cached || !Number.isFinite(cached.expires) || cached.expires <= Date.now() + 30_000) continue
      void cached.pending.then(response => {
        if (version === deviceVersion && scope === currentLiveScope()) {
          onReady(toDeviceLiveStream(device, source, response, source.dock))
        }
      })
    }
  }
  // 直播由在线设备提供，与是否存在执行中的飞行任务无关。
  const devicePage = await apiClient.post<never, { records?: Array<Record<string, unknown>> }>('/v1/uav/device/page', {
    pageNum: 1,
    pageSize: 200,
  })
  if (scope !== currentLiveScope()) return { list: [], total: 0, onlineDeviceCount: 0 }
  const onlineDevices = (devicePage.records || []).filter((device) =>
    Number(device.deviceOnlineStatus ?? device.onlineStatus ?? device.online ?? 0) === 1,
  )
  if (version === deviceVersion) recentDevices = { scope, time: Date.now(), records: onlineDevices }
  const results = await Promise.allSettled(onlineDevices.map(async (device) => {
    // 设备分页返回的是机巢（机场）记录，顶层 sn 是机巢 SN；直播/分享码接口要求飞机 SN，取 child_json 里的子机 SN。
    // 飞机离线时其直播流不可用，回退到机巢摄像头（DOCK_CAMERA）。
    const source = liveSource(device)
    if (!source.sn) throw new Error('在线设备未返回飞机 SN')
    const stream = toDeviceLiveStream(device, source, await cachedLiveShare(source.sn), source.dock)
    if (!stream.playUrl && !stream.embedUrl) throw new Error('未返回可用直播地址')
    if (scope !== currentLiveScope()) throw new Error('直播会话已切换')
    onReady?.(stream)
    return stream
  }))
  const list = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
  return { list, total: list.length, onlineDeviceCount: onlineDevices.length }
}

/** 开放组件选择器使用；统一适配后端飞行任务分页记录。 */
export async function getUavFlightTaskOptions(params: PageQuery = {}): Promise<{ list: UavFlightTaskOption[]; total: number }> {
  const data = await getFlightTaskPage({ pageNum: 1, pageSize: 200, ...params })
  return toFlightTaskOptionList(data)
}

function valueOf(record: Record<string, unknown>, ...keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim()
  }
  return ''
}

function unwrapLiveResponse(payload: unknown): Record<string, unknown> {
  let current = payload
  for (let depth = 0; depth < 3; depth += 1) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) return {}
    const record = current as Record<string, unknown>
    if (!record.data || typeof record.data !== 'object' || Array.isArray(record.data)) return record
    current = record.data
  }
  return current && typeof current === 'object' && !Array.isArray(current) ? current as Record<string, unknown> : {}
}

function liveProtocol(url: string): LiveStream['protocol'] {
  const normalized = url.toLowerCase()
  if (normalized.includes('.m3u8')) return 'HLS'
  if (normalized.includes('.flv')) return 'FLV'
  if (normalized.includes('webrtc')) return 'WEBRTC'
  return 'OTHER'
}

function shareEmbedUrl(shareCode: string) {
  const endpoint = import.meta.env.VITE_DAS_FLY_LIVE_EMBED_URL?.trim()
    || 'https://fly.get3d.cn/share/live/{code}'
  if (!shareCode) return ''
  if (endpoint.includes('{code}')) return endpoint.replace('{code}', encodeURIComponent(shareCode))
  try {
    const url = new URL(endpoint)
    url.searchParams.set('share_code', shareCode)
    return url.toString()
  } catch {
    return endpoint
  }
}

function toDeviceLiveStream(device: Record<string, unknown>, drone: { sn: string; callsign?: string; nickname?: string }, response: unknown, useDockFeed = false): LiveStream {
  const share = unwrapLiveResponse(response)
  const sn = drone.sn
  const playUrl = valueOf(share, 'playUrl', 'play_url', 'streamUrl', 'stream_url', 'hlsUrl', 'hls_url', 'flvUrl', 'flv_url')
  // /v1/uav/live/share-code 的 data 约定为 { code, expireTime, sn }。
  // apiClient 已解包最外层业务响应，因此这里的 code 就是直播分享码。
  const shareCode = valueOf(share, 'shareCode', 'share_code', 'liveShareCode', 'live_share_code', 'shareId', 'share_id', 'code')
  const returnedEmbedUrl = valueOf(share, 'embedUrl', 'embed_url', 'shareLink', 'share_link', 'liveUrl', 'live_url')
  const dockName = valueOf(device, 'nickname', 'deviceName', 'name', 'deviceModelName') || sn
  return {
    id: String(device.id ?? sn),
    aircraftId: sn,
    callsign: useDockFeed ? undefined : (drone.callsign || valueOf(device, 'callsign') || undefined),
    aircraftName: useDockFeed ? `${dockName}（机巢画面）` : drone.callsign || drone.nickname || dockName || sn,
    // 设备在线与播放状态分开处理。
    status: 'ONLINE',
    protocol: playUrl ? liveProtocol(playUrl) : 'OTHER',
    playUrl,
    embedUrl: playUrl ? undefined : (returnedEmbedUrl || shareEmbedUrl(shareCode) || undefined),
    shareCode: shareCode || undefined,
    expiresAt: valueOf(share, 'expiresAt', 'expireAt', 'expireTime') || undefined,
  }
}

export async function getLiveShareCode(sn: string) {
  return apiClient.post('/v1/uav/live/share-code', { sn })
}

export async function getStatisticsOverview() {
  return apiClient.post('/v1/uav/statistics/overview', {})
}

/** 保留领域模型导出，便于页面后续接入 */
export type { FlightRoute }
