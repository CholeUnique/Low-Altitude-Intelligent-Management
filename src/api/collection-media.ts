import { apiClient } from './client'
import { toMediaList } from '@/adapters/dasFly'
import type { CollectionMediaEntry } from '@/utils/collection-media-pager'

export interface MediaBounds {
  minLongitude: number
  maxLongitude: number
  minLatitude: number
  maxLatitude: number
}
export type MediaViewport = MediaBounds & { zoom: number }
export interface MediaFilter {
  deptId?: string
  keyword?: string
  mediaType?: 'PHOTO' | 'VIDEO'
  taskId?: string
  droneSn?: string
  gatewaySn?: string
  regionCode?: string
  startTime?: string
  endTime?: string
  previewableOnly?: boolean
  hasLocation?: boolean
}
export interface MediaCluster {
  clusterId: string
  longitude: number
  latitude: number
  count: number
  latestMediaId: string | number
  thumbnailUrl?: string
  shootTime?: string
  bounds?: MediaBounds
}
export interface ClusterResult {
  totalCount: number
  locatedCount: number
  unlocatedCount: number
  visibleCount: number
  cellMeters: number
  zoom: number
  clusters: MediaCluster[]
}

export async function getMediaClusters(query: MediaFilter & MediaViewport, signal: AbortSignal) {
  const data = await apiClient.post<never, ClusterResult>('/v1/uav/media/map/clusters', query, { signal, timeout: 30000 })
  if (!Array.isArray(data?.clusters) || !Number.isFinite(data.visibleCount)) throw new Error('地图聚合结果不完整，请重试。')
  return data
}

export type OptionalBounds = MediaBounds | { [K in keyof MediaBounds]?: never }
type MediaPageQuery = MediaFilter & OptionalBounds & {
  pageNum: number
  pageSize: number
  clusterId?: string
}

type MediaRow = Record<string, unknown>
export type RawPage = { records: MediaRow[]; total: number }

async function readPage(query: MediaPageQuery, signal: AbortSignal): Promise<RawPage> {
  const data = await apiClient.post<never, RawPage>('/v1/uav/media/page', query, { signal })
  if (!Array.isArray(data?.records) || !Number.isSafeInteger(Number(data.total)) || data.total == null) {
    throw new Error('素材分页结果不完整，请重试。')
  }
  return { records: data.records, total: Number(data.total) }
}

// 与服务端 shoot_time DESC, id DESC 一致，长整型 ID 不转为 JS 数字。
function compareRows(a: MediaRow, b: MediaRow) {
  const x = String(a.shootTime ?? ''), y = String(b.shootTime ?? '')
  if (x !== y) return x > y ? -1 : 1
  const left = String(a.id ?? a.mediaId), right = String(b.id ?? b.mediaId)
  return right.length - left.length || (left === right ? 0 : left > right ? -1 : 1)
}

// 未指定类型会返回 RTK 等伴随文件。按类型分页，用二分查找定位两路有序记录的分界，跳页不扫描前面各页。
async function mixedPage(query: MediaPageQuery, signal: AbortSignal, cache?: Map<string, RawPage>): Promise<RawPage> {
  const size = query.pageSize
  const offset = (query.pageNum - 1) * size
  function stream(mediaType: 'PHOTO' | 'VIDEO') {
    const pages = new Map<number, Promise<RawPage>>()
    function page(pageNum: number) {
      const key = mediaType + ':' + pageNum
      const hit = cache?.get(key)
      if (hit) return Promise.resolve(hit)
      if (!pages.has(pageNum)) {
        pages.set(pageNum, readPage({ ...query, mediaType, pageNum }, signal).then(data => {
          signal.throwIfAborted()
          // 仅在本次筛选和网格内复用最近访问的页，限制原始记录占用。
          if (cache) {
            if (cache.size >= 10) cache.delete(cache.keys().next().value!)
            cache.set(key, data)
          }
          return data
        }))
      }
      return pages.get(pageNum)!
    }
    async function windowAt(start: number, count: number, total: number) {
      const end = Math.min(start + count, total)
      if (end <= start) return []
      const first = Math.floor(start / size) + 1
      const last = Math.ceil(end / size)
      const chunks = await Promise.all(first === last ? [page(first)] : [page(first), page(last)])
      return chunks.flatMap(chunk => chunk.records).slice(start % size, start % size + end - start)
    }
    return { page, windowAt }
  }
  const photos = stream('PHOTO'), videos = stream('VIDEO')
  const [p, v] = await Promise.all([photos.page(1), videos.page(1)])
  const total = p.total + v.total
  if (offset >= total) return { total, records: [] }
  let low = Math.max(0, offset - p.total), high = Math.min(offset, v.total)
  while (low < high) {
    const videoIndex = Math.floor((low + high) / 2)
    const [photo, video] = await Promise.all([
      photos.windowAt(offset - videoIndex - 1, 1, p.total),
      videos.windowAt(videoIndex, 1, v.total),
    ])
    if (!photo[0] || !video[0]) throw new Error('素材列表已变化，请刷新后重试。')
    if (compareRows(video[0], photo[0]) < 0) low = videoIndex + 1
    else high = videoIndex
  }
  const [a, b] = await Promise.all([
    photos.windowAt(offset - low, size, p.total),
    videos.windowAt(low, size, v.total),
  ])
  return { total, records: a.concat(b).sort(compareRows).slice(0, size) }
}

export async function getCollectionMediaPage(query: MediaPageQuery, signal: AbortSignal, cache?: Map<string, RawPage>) {
  const data = await (query.mediaType ? readPage(query, signal) : mixedPage(query, signal, cache))
  const { list } = toMediaList(data)
  const entries = list.map((media, index): CollectionMediaEntry => {
    const row = data.records[index]!
    // 不让通用适配器的 IMG_n.JPG 占位名把无文件名的记录误判为照片。
    media.name = String(row.fileName ?? row.name ?? '').trim()
    if (row.video === true) media.mediaType = '10'
    return { media, task: {
      id: String(row.taskId ?? ''), name: String(row.taskName || '未命名任务'),
      droneSn: String(row.droneSn || ''), deviceName: String(row.droneName || row.gatewayName || ''),
      createTime: media.capturedAt, status: '', waylineId: '', waylineName: '',
    } }
  })
  return { entries, total: Number(data.total) }
}
