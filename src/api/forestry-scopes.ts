import { apiClient } from './client'
import { landPolygons, landObjectsFromGeoJSON } from '@/utils/land-supervision-adapter'
import type { LandGeometry } from '@/types/land-supervision'

export const FORESTRY_TOPIC='FOREST_LAW_ENFORCE'
export interface ForestryScope {
  id:string;name:string;objectNo?:string;topicCode:string;objectType:string;area?:number
  geometryJson?:string;geometry?:LandGeometry;propsJson?:string;remark?:string;regionCode?:string
  sourceDesc?:string;sourceType?:string;createTime?:string;lng?:number;lat?:number
}
function scope(raw:ForestryScope):ForestryScope {
  if(raw.topicCode!==FORESTRY_TOPIC||raw.objectType!=='SCOPE')throw new Error('返回对象不是本专题的林业监管范围，已停止操作。')
  return {...raw,id:String(raw.id),geometry:landPolygons(raw.geometryJson)}
}
export async function getForestryScope(deptId:string,id:string){
  const item=scope(await apiClient.post<never,ForestryScope>('/v1/biz/topic/object/detail',{deptId,id}))
  if(item.id!==id)throw new Error('返回监管对象编号不一致。')
  return item
}
type ScopePage = { records: ForestryScope[]; total: number; pageSize?: number }
type ScopeSnapshot = { rows: ForestryScope[]; version?: string | number; loadedAt: number }
type ScopeOptions = {
  account?: object | null
  refresh?: boolean
  onPreview?: (rows: ForestryScope[]) => void
}
type ScopeLoad = {
  deptId: string
  account?: object | null
  preview?: ForestryScope[]
  listeners: Set<NonNullable<ScopeOptions['onPreview']>>
  pending?: Promise<ForestryScope[]>
  snapshot?: ScopeSnapshot
}
// 只保留当前登录账号、部门的一份数据，切换页面时复用正在进行的读取。
let current: ScopeLoad | undefined

async function readCatalog(deptId: string, publish: (rows: ForestryScope[]) => void) {
  const fetchPage = (pageNum: number) => apiClient.post<never, ScopePage>('/v1/biz/topic/object/page', {
    deptId, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE', pageNum, pageSize: 200,
  })
  const first = await fetchPage(1)
  const total = Number(first.total)
  const size = Number(first.pageSize || first.records.length || 200)
  const rows: ForestryScope[] = []
  const seen = new Set<string>()
  function append(page: ScopePage) {
    if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(size) || size < 1 ||
        Number(page.total) !== total || page.records.length !== Math.min(size, total - rows.length)) {
      throw new Error('监管对象分页不完整，请刷新重试。')
    }
    for (const raw of page.records) {
      const item = scope(raw)
      if (seen.has(item.id)) throw new Error('监管对象分页重复，请刷新重试。')
      seen.add(item.id)
      rows.push(item)
    }
  }
  append(first)
  publish(rows.slice())
  const pages = Math.ceil(total / size)
  for (let start = 2; start <= pages; start += 3) {
    const batch = await Promise.all(Array.from({ length: Math.min(3, pages - start + 1) }, (_, i) => fetchPage(start + i)))
    batch.forEach(append)
  }
  return rows
}

type GeoMeta = { dataVersion?: string | number; notModified?: boolean; truncated?: boolean }
async function readSnapshot(load: ScopeLoad, previous?: ScopeSnapshot): Promise<ScopeSnapshot> {
  const listeners = load.listeners
  const publish = (rows: ForestryScope[]) => {
    if (listeners !== load.listeners) return
    load.preview = rows
    for (const listener of listeners) listener(rows)
  }
  const knownVersion = previous?.version
  const geometryJob = apiClient.post<never, string | (GeoMeta & { meta?: GeoMeta })>('/v1/biz/topic/object/geojson', {
    deptId: load.deptId, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE', simplify: true,
    ...(knownVersion == null ? {} : { knownVersion: String(knownVersion) }),
  })
  // 首次访问并行读取。已有版本时先校验，避免重复下载整份目录。
  const [raw, catalog] = await Promise.all([
    geometryJob, knownVersion == null ? readCatalog(load.deptId, publish) : undefined,
  ])
  const geo = typeof raw === 'string' ? JSON.parse(raw) : raw
  const meta: GeoMeta = geo?.meta || {}
  if (meta.notModified || geo?.notModified) {
    if (!previous || knownVersion == null) throw new Error('监管范围版本异常，请刷新重试。')
    return previous
  }
  const objects = landObjectsFromGeoJSON(geo)
  const byId = new Map(objects.filter(item => item.objectType === 'SCOPE').map(item => [item.id, item.geometry]))
  const rows = catalog || await readCatalog(load.deptId, () => {})
  const merged = rows.map(item => ({ ...item, geometry: byId.get(item.id) || item.geometry }))
  if (meta.truncated || geo.truncated) {
    publish(merged)
    throw new Error('监管范围边界返回数量已达上限，地图仅显示部分范围。请在监管对象列表点选查看完整边界。')
  }
  return { rows: merged, version: meta.dataVersion ?? geo.dataVersion, loadedAt: Date.now() }
}

export async function listForestryScopes(deptId: string, options: ScopeOptions = {}) {
  if (options.refresh || !current || current.deptId !== deptId || current.account !== options.account) {
    current = { deptId, account: options.account, listeners: new Set() }
  }
  const load = current
  const previous = load.snapshot
  // 旧服务没有版本号，短时间内复用，手动刷新和写入后均强制重读。
  if (previous && previous.version == null && Date.now() - previous.loadedAt < 30000) return previous.rows
  const listener = options.onPreview
  if (listener) {
    if (previous) listener(previous.rows)
    else if (load.preview) listener(load.preview)
    load.listeners.add(listener)
  }
  try {
    load.pending ??= readSnapshot(load, previous).then(snapshot => {
      load.snapshot = snapshot
      return snapshot.rows
    }).finally(() => {
      load.pending = undefined
      load.preview = undefined
      load.listeners = new Set()
    })
    return await load.pending
  } finally {
    if (listener) load.listeners.delete(listener)
  }
}
export function invalidateForestryScopes(deptId: string) {
  if (current?.deptId === deptId) current = undefined
}

export async function drawForestryScope(deptId: string, name: string, geometry: LandGeometry, remark: string) {
  const result = await apiClient.post<never, ForestryScope>('/v1/biz/topic/object/draw', {
    deptId, topicCode: FORESTRY_TOPIC, objectType: 'SCOPE',
    name: name.trim(), geometryGeojson: JSON.stringify(geometry), remark: remark.trim() || undefined,
  })
  invalidateForestryScopes(deptId)
  return scope(result)
}

export async function deleteForestryScope(deptId:string,id:string){
  await getForestryScope(deptId,id)
  const result = await apiClient.post('/v1/biz/topic/object/delete',{ids:[id]})
  invalidateForestryScopes(deptId)
  return result
}
