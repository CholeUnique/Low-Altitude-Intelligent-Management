import { apiClient } from './client'

type RawRecord = Record<string, unknown>

/** 手动补齐视频字幕，返回是否就绪。 */
export function generateFlightReviewSrt(mediaId: string, deptId?: string): Promise<boolean> {
  return apiClient.post<never, boolean>('/v1/uav/media/srt/generate', { mediaId, deptId })
}

interface RawPage {
  records?: RawRecord[]
  total?: number | string
  pageNum?: number
  pageSize?: number
}

export interface FlightReviewPlan {
  id: string
  name: string
  type: string
  waylineId: string
  waylineName: string
  waylineType: string
  sn: string
  deviceType: string
  /** 后端按航线轨迹自动判定的行政区划（6 位 adcode），未判定时为空。 */
  regionCode: string
  regionName: string
  /** 1=开启轨迹记录；为 0 时后端拿不到航点，区划无法判定。 */
  enableTrace: number
  mediaFileCount?: number
  finishTime?: string
  resultCount?: number
}

export interface FlightReviewResultQuery {
  deptId?: string
  pageNum: number
  pageSize: number
  keyword?: string
  regionCode?: string
  waylineType?: string
  type?: string
  droneSn?: string
  startTime?: string
  endTime?: string
  mediaType?: string
}

export interface FlightReviewTask {
  id: string
  planId: string
  name: string
  type: string
  waylineType: string
  sn: string
  deviceType: string
  startTime: string
  endTime: string
}

export interface FlightPlanDevice {
  droneSn: string
  droneName: string
  droneType: string
  gatewaySn: string
  gatewayName: string
  gatewayType: string
}

/** 后端每次最多接受 200 个计划 ID；保留字符串以避免大整数精度丢失。 */
export async function getFlightPlanDevices(planIds: string[], deptId?: string): Promise<Record<string, FlightPlanDevice[]>> {
  const result: Record<string, FlightPlanDevice[]> = {}
  for (let i = 0; i < planIds.length; i += 200) {
    const data = await apiClient.post<never, RawRecord[]>('/v1/uav/flight-plan/devices', { planIds: planIds.slice(i, i + 200), deptId })
    if (!Array.isArray(data)) throw new Error('计划关联设备接口未返回有效数据。')
    for (const item of data) {
      const planId = value(item, 'planId')
      if (!planId) continue
      const devices = Array.isArray(item.devices) ? item.devices : []
      result[planId] = devices.filter((device): device is RawRecord => !!device && typeof device === 'object').map(device => ({
        droneSn: value(device, 'droneSn'), droneName: value(device, 'droneName'), droneType: value(device, 'droneType'),
        gatewaySn: value(device, 'gatewaySn'), gatewayName: value(device, 'gatewayName'), gatewayType: value(device, 'gatewayType'),
      }))
    }
  }
  return result
}

export interface FlightReviewMedia {
  id: string
  taskId: string
  fileName: string
  type: string
  thumbnailUrl: string
  originalUrl: string
  localFileUrl: string
  transcodeStatus?: string | number
  transcodeFileUrl?: string
  fileSize?: number
  shootTime: string
  longitude?: number
  latitude?: number
  /** 后端本地是否已下载：0 未下载 / 1 下载中 / 2 已完成 / 3 失败；后端未返回时为 undefined。 */
  downloadStatus?: number
  /** 后端本地文件是否已被清理：0 未清理 / 1 已清理；清理后本地文件不可再读取。 */
  fileCleaned?: number
}

export interface FlightReviewPage<T> {
  records: T[]
  total: number
  pageSize: number
}

function value(record: RawRecord, key: string): string {
  const item = record[key]
  return item === null || item === undefined ? '' : String(item).trim()
}

function coordinate(record: RawRecord, keys: string[], limit: number): number | undefined {
  const raw = keys.map((key) => record[key]).find((item) => item !== null && item !== undefined && item !== '')
  const parsed = Number(raw)
  return Number.isFinite(parsed) && Math.abs(parsed) <= limit ? parsed : undefined
}

/** 小整数枚举字段（如 downloadStatus/fileCleaned）；缺省或非数字时返回 undefined，避免把 0 误判成缺失。 */
function integer(record: RawRecord, key: string): number | undefined {
  const raw = record[key]
  if (raw === null || raw === undefined || raw === '') return undefined
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : undefined
}

function page<T>(raw: RawPage, map: (record: RawRecord) => T): FlightReviewPage<T> {
  if (!Array.isArray(raw?.records)) throw new Error('接口未返回有效的分页记录。')
  return {
    records: raw.records.map(map),
    total: Number(raw.total ?? raw.records.length) || 0,
    pageSize: Math.max(1, Number(raw.pageSize) || raw.records.length || 200),
  }
}

export async function getFlightReviewResultPage(query: FlightReviewResultQuery) {
  const data = await apiClient.post<never, RawPage>('/v1/uav/flight-plan/result/page', query)
  return page(data, (item): FlightReviewPlan => {
    const mediaFileCount = Number(item.mediaFileCount)
    if (item.mediaFileCount === null || item.mediaFileCount === undefined || !Number.isSafeInteger(mediaFileCount) || mediaFileCount < 0) {
      throw new Error('飞行计划成果分页未返回有效的素材文件数量。')
    }
    return {
      id: value(item, 'id'), name: value(item, 'name'), type: value(item, 'type'),
      waylineId: value(item, 'waylineId'), waylineName: value(item, 'waylineName'), waylineType: value(item, 'waylineType'),
      sn: value(item, 'sn'), deviceType: value(item, 'deviceType'), regionCode: value(item, 'regionCode'),
      regionName: value(item, 'regionName'), enableTrace: Number(item.enableTrace ?? 0) || 0,
      mediaFileCount, finishTime: value(item, 'finishTime'),
      resultCount: item.resultCount == null ? undefined : Number(item.resultCount),
    }
  })
}

/** 研判页直接使用真实 UAV 分页接口，不读取演示数据。 */
export async function getFlightReviewPlans(deptId: string | undefined, pageNum: number) {
  const data = await apiClient.post<never, RawPage>('/v1/uav/flight-plan/page', { deptId, pageNum, pageSize: 200 })
  return page(data, (item): FlightReviewPlan => ({
    id: value(item, 'id'),
    name: value(item, 'name'),
    type: value(item, 'type'),
    waylineId: value(item, 'waylineId'),
    waylineName: value(item, 'waylineName'),
    waylineType: value(item, 'waylineType'),
    sn: value(item, 'sn'),
    deviceType: value(item, 'deviceType'),
    regionCode: value(item, 'regionCode'),
    regionName: value(item, 'regionName'),
    enableTrace: Number(item.enableTrace ?? 0) || 0,
  }))
}

/** 按航线航点轨迹强制重算计划所属区划（管理员）；返回重算后的 6 位 adcode，未判定为 null。 */
export function recalculateFlightPlanRegion(id: string, deptId?: string) {
  return apiClient.post<never, string | null>('/v1/uav/flight-plan/region/recalculate', { id, deptId })
}

/** 区县边界就绪状态（管理员）。未导入边界时后端不做区划判定，重算结果必然为空。 */
export async function getRegionBoundaryStatus() {
  const data = await apiClient.post<never, Record<string, unknown>>('/v1/uav/region-boundary/status', {})
  const raw = data || {}
  const count = Number(raw.count ?? raw.boundaryCount ?? 0) || 0
  const readyValue = raw.ready ?? raw.isReady
  const ready = readyValue === true || readyValue === 1 || String(readyValue).toLowerCase() === 'true'
  return { ready: ready || count > 0, count }
}

/** 重算后回读计划，取回区划名称用于即时刷新表格，避免整页重载。 */
export async function getFlightReviewPlanRegion(id: string, deptId?: string) {
  const data = await apiClient.post<never, RawRecord>('/v1/uav/flight-plan/detail', { id, deptId })
  return { regionCode: value(data, 'regionCode'), regionName: value(data, 'regionName') }
}

export async function getFlightReviewTasks(deptId: string | undefined, pageNum: number) {
  const data = await apiClient.post<never, RawPage>('/v1/uav/flight-task/page', { deptId, pageNum, pageSize: 200 })
  return page(data, (item): FlightReviewTask => ({
    id: value(item, 'id'),
    planId: value(item, 'planId'),
    name: value(item, 'name'),
    type: value(item, 'type'),
    waylineType: value(item, 'waylineType'),
    sn: value(item, 'droneSn'),
    deviceType: value(item, 'droneType'),
    startTime: value(item, 'startTime'),
    endTime: value(item, 'endTime'),
  }))
}

export async function getFlightReviewPlanMedia(query: {
  planId: string
  deptId?: string
  mediaType: 'PHOTO' | 'VIDEO'
  pageNum: number
  pageSize: number
}, signal: AbortSignal) {
  const data = await apiClient.post<never, RawPage>('/v1/uav/flight-task/media/page', query, { signal })
  return page(data, (item): FlightReviewMedia => ({
    id: value(item, 'id') || value(item, 'mediaId'),
    taskId: value(item, 'flightTaskId') || value(item, 'taskId'),
    fileName: value(item, 'fileName'),
    type: value(item, 'type'),
    thumbnailUrl: value(item, 'thumbnailUrl'),
    originalUrl: value(item, 'originalUrl'),
    localFileUrl: value(item, 'localFileUrl'),
    transcodeStatus: typeof item.transcodeStatus === 'number' || typeof item.transcodeStatus === 'string' ? item.transcodeStatus : undefined,
    transcodeFileUrl: value(item, 'transcodeFileUrl') || undefined,
    fileSize: item.fileSize === null || item.fileSize === undefined ? undefined : Number(item.fileSize),
    shootTime: value(item, 'shootTime'),
    longitude: coordinate(item, ['longitude', 'lng', 'lon'], 180),
    latitude: coordinate(item, ['latitude', 'lat'], 90),
    downloadStatus: integer(item, 'downloadStatus'),
    fileCleaned: integer(item, 'fileCleaned'),
  }))
}

export async function getFlightReviewPlanMediaTotal(planId: string, deptId?: string): Promise<number> {
  const data = await apiClient.post<never, RawPage>('/v1/uav/flight-task/media/page', { planId, pageNum: 1, pageSize: 1, deptId })
  return page(data, item => item).total
}

/** 只允许通过当前 API 服务读取后端素材，避免向第三方地址发送登录令牌。 */
export function flightReviewFileApiPath(localFileUrl: string): string {
  const url = new URL(localFileUrl, 'http://local.invalid')
  const path = url.pathname.replace(/^\/api(?=\/v1\/uav\/media\/file\/)/, '')
  if (!/^\/v1\/uav\/media\/file\/[\w-]+\/?$/.test(path)) throw new Error('后端返回的素材文件地址无效。')
  return `${path}${url.search}`
}

export async function getFlightReviewMediaFile(localFileUrl: string, signal?: AbortSignal): Promise<Blob> {
  const file = await apiClient.get<never, Blob>(flightReviewFileApiPath(localFileUrl), {
    responseType: 'blob',
    timeout: 60_000,
    signal,
  })
  if (!(file instanceof Blob) || !file.size || /(?:json|xml|html)/i.test(file.type)) {
    throw new Error('后端未返回有效的素材文件。')
  }
  return file
}

/** 按当前视频素材 ID 读取配套字幕，不把 MP4 当成 SRT，也不触发字幕生成。 */
export async function getFlightReviewVideoSrtFile(mediaId: string, signal?: AbortSignal): Promise<Blob> {
  if (!/^[\w-]+$/.test(mediaId)) throw new Error('视频素材 ID 无效。')
  let file: Blob
  try {
    file = await apiClient.get<never, Blob>(`/v1/uav/media/srt/${encodeURIComponent(mediaId)}`, {
      responseType: 'blob',
      timeout: 20_000,
      signal,
    })
  } catch (reason) {
    const status = (reason as { response?: { status?: number } } | undefined)?.response?.status
    if (status === 404) throw new Error('当前视频的 SRT 尚未就绪，请确认后端已生成字幕，或手动选择对应 SRT。')
    throw reason
  }
  if (!(file instanceof Blob) || !file.size) {
    throw new Error('后端未返回有效的 SRT 文件，请确认当前视频字幕已就绪。')
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('SRT 文件超过 20 MB。')
  // Some file servers retain an application/json Content-Type for a real SRT.
  // Inspect a bounded prefix instead of rejecting valid subtitles by MIME alone.
  const bytes=new Uint8Array(await file.slice(0,8192).arrayBuffer())
  const encoding=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8'
  const prefix=new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/,'').trimStart()
  if(!/\d+:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d+:\d{2}:\d{2}[,.]\d{3}/.test(prefix)){
    let detail=''
    if(prefix.startsWith('{')&&file.size<=8192){try{const data=JSON.parse(prefix) as {code?:string|number;msg?:string;message?:string};detail=`${data.code!=null?`（错误码 ${data.code}）`:''}：${data.msg||data.message||'接口返回了 JSON，未返回字幕正文'}`}catch{detail='：接口未返回字幕正文'}}
    throw new Error(`后端未返回有效的 SRT 文件${detail||'，未识别到字幕时间轴。'}`)
  }
  return file
}

/** 手动选择素材列表中的 SRT 附件；第三方原文件只匿名读取。 */
export async function getFlightReviewSrtFile(media: FlightReviewMedia, signal?: AbortSignal): Promise<Blob> {
  if (media.localFileUrl) return getFlightReviewMediaFile(media.localFileUrl, signal)
  if (!media.originalUrl) throw new Error('该 SRT 没有可读取的文件地址，请选择本地 SRT。')
  const url = new URL(media.originalUrl, window.location.href)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('SRT 文件地址无效。')
  const response = await fetch(url.href, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error(`SRT 读取失败（HTTP ${response.status}），可改为选择本地文件。`)
  const limit = 20 * 1024 * 1024
  if (Number(response.headers.get('content-length')) > limit) throw new Error('SRT 文件超过 20 MB。')
  if (!response.body) throw new Error('SRT 文件内容为空。')
  const reader = response.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) throw new Error('SRT 文件超过 20 MB。')
      chunks.push(new Uint8Array(value))
    }
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  return new Blob(chunks, { type: 'text/plain' })
}
