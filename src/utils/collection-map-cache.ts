export interface CollectionMapView { center: [number,number]; zoom: number }
export interface CollectionFilters {
  keyword: string
  mediaTypeFilter: string
  taskFilter: string
  timeFilter: string
  deviceFilter: string
}
interface MapState { filters: CollectionFilters; view?: CollectionMapView }
// 只恢复筛选条件和地图视野，不再缓存素材、聚合结果或带签名的文件地址。
const prefix = 'collection-map-view-v3:'
const maxAge = 24 * 60 * 60 * 1000
/** Session-scoped metadata only. Identity, active department, API environment and login token partition the cache. */
export function collectionMapScope(base: string): string {
  try {
    const user = JSON.parse(localStorage.getItem('current_user') || '{}')
    const token = localStorage.getItem('access_token') || ''
    let hash = 14695981039346656037n
    for (const ch of token) hash = BigInt.asUintN(64, (hash ^ BigInt(ch.charCodeAt(0))) * 1099511628211n)
    return JSON.stringify([base, user.id || '', localStorage.getItem('active_dept_id') || '', hash.toString(16)])
  } catch { return '' }
}
export function readCollectionMapCache(scope: string): MapState | undefined {
  if (!scope) return
  try {
    const state = JSON.parse(sessionStorage.getItem(prefix + scope) || 'null')
    if (!state || !(Date.now() - state.time <= maxAge)) return
    if (!['keyword','mediaTypeFilter','taskFilter','timeFilter','deviceFilter'].every(key => typeof state.filters?.[key] === 'string')) return
    if (state.view && (!Number.isFinite(state.view.zoom) || !Number.isFinite(state.view.center?.[0]) || !Number.isFinite(state.view.center?.[1]))) return
    return state
  } catch { return }
}
export function writeCollectionMapCache(scope: string, value: MapState) {
  if (!scope) return
  try {
    sessionStorage.setItem(prefix + scope, JSON.stringify({ time: Date.now(), filters: value.filters, view: value.view }))
  } catch { /* 每次进入仍可以从接口加载。 */ }
}
