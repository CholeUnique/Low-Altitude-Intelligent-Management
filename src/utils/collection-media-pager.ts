import type { UavFlightTaskOption } from '@/api/patrol'
import type { LiveMediaItem } from '@/mocks/patrol-live'

export interface CollectionMediaEntry { media: LiveMediaItem; task: UavFlightTaskOption }
export interface MediaPagerState { key: string; items: LiveMediaItem[]; received: number; nextPage: number; exhausted: boolean }
interface TaskCache {
  items: LiveMediaItem[]
  received: number
  nextPage: number
  exhausted: boolean
  pending?: Promise<void>
}
export interface CollectionMediaFilter {
  droneSn?: string
  mediaType?: 'VIDEO' | 'PHOTO'
  task: (task: UavFlightTaskOption) => boolean
  media: (media: LiveMediaItem, task: UavFlightTaskOption) => boolean
}

/** 按任务依次填充混合列表；固定接口页大小，剩余记录缓存供下一屏使用。 */
export function createCollectionMediaPager(
  tasks: UavFlightTaskOption[],
  request: (params: { taskId: string; droneSn?: string; mediaType?: 'VIDEO' | 'PHOTO'; pageNum: number; pageSize: number }) => Promise<{ list: LiveMediaItem[]; total: number }>,
  pageSize = 40,
) {
  const caches = new Map<string, TaskCache>()
  const cacheFor = (id: string, droneSn = '', mediaType = '') => {
    const key = JSON.stringify([id, droneSn, mediaType])
    let cache = caches.get(key)
    if (!cache) {
      cache = { items: [], received: 0, nextPage: 1, exhausted: false }
      caches.set(key, cache)
    }
    return cache
  }
  async function readNext(task: UavFlightTaskOption, droneSn = '', mediaType?: 'VIDEO' | 'PHOTO') {
    const cache = cacheFor(task.id, droneSn, mediaType)
    if (cache.pending) return cache.pending
    if (cache.exhausted) return
    cache.pending = (async () => {
      const result = await request({ taskId: task.id, ...(droneSn ? { droneSn } : {}), ...(mediaType ? { mediaType } : {}), pageNum: cache.nextPage, pageSize })
      if (!result.list.length && cache.received < result.total) throw new Error('素材分页返回空数据，请重试')
      const known = new Set(cache.items.map(item => item.id))
      const added = result.list.filter(item => !known.has(item.id))
      if (result.list.length && !added.length) throw new Error('素材分页未返回新的记录，请重试')
      cache.items.push(...added)
      cache.received += result.list.length
      cache.nextPage += 1
      cache.exhausted = cache.received >= result.total || !result.list.length
    })()
    try { await cache.pending } finally { cache.pending = undefined }
  }
  async function readUntil(count: number, filter: CollectionMediaFilter, active: () => boolean = () => true, progress?: (entries: CollectionMediaEntry[]) => void, maxRequests = Infinity) {
    let requests = 0
    const eligibleTasks = tasks.filter(filter.task)
    const entries: CollectionMediaEntry[] = []
    for (let index = 0; index < eligibleTasks.length; index++) {
      const task = eligibleTasks[index]!
      const cache = cacheFor(task.id, filter.droneSn, filter.mediaType)
      let consumed = 0
      while (active()) {
        entries.push(...cache.items.slice(consumed).filter(item => filter.media(item, task)).map(media => ({ media, task })))
        consumed = cache.items.length
        if (active()) progress?.([...entries])
        if (entries.length >= count) return { entries, hasMore: !cache.exhausted || index < eligibleTasks.length - 1 }
        if (cache.exhausted) break
        if (requests >= maxRequests) return { entries, hasMore: true }
        requests++
        await readNext(task, filter.droneSn, filter.mediaType)
      }
      if (!active()) return undefined
    }
    return { entries, hasMore: false }
  }
  return { readUntil,
    snapshot: (): MediaPagerState[] => [...caches].map(([key,cache])=>({key,items:cache.items,received:cache.received,nextPage:cache.nextPage,exhausted:cache.exhausted})),
    restore: (state: MediaPagerState[]) => { for(const cache of state) if(Array.isArray(cache.items)&&cache.nextPage>=1&&cache.received>=cache.items.length)caches.set(cache.key,{...cache}) },
    taskMedia: (taskId: string, droneSn = '', mediaType = '') => caches.get(JSON.stringify([taskId, droneSn, mediaType]))?.items || [] }
}
