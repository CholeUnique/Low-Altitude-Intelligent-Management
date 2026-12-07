import type { UavFlightTaskOption } from '@/api/patrol'
import type { CollectionMediaEntry, MediaPagerState } from './collection-media-pager'

export interface CollectionMapView { center: [number, number]; zoom: number; site?: string; index?: number }
export interface CollectionMapSnapshot {
  time: number
  tasks: UavFlightTaskOption[]
  total: number
  summary?: number
  photoCount?: number
  videoCount?: number
  entries: CollectionMediaEntry[]
  more: boolean
  pager: MediaPagerState[]
  filters: Record<string, string>
  view?: CollectionMapView
}
const memory = new Map<string, CollectionMapSnapshot>()
const prefix = 'collection-map-v2:'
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
export function readCollectionMapCache(scope: string): CollectionMapSnapshot | undefined {
  if (!scope) return
  try {
    const value = memory.get(scope) || JSON.parse(sessionStorage.getItem(prefix + scope) || 'null') as CollectionMapSnapshot | null
    if (!value || Date.now() - value.time > maxAge || !Array.isArray(value.entries) || !Array.isArray(value.tasks) || !Array.isArray(value.pager)) return
    memory.set(scope, value)
    return value
  } catch { return memory.get(scope) }
}
export function writeCollectionMapCache(scope: string, value: CollectionMapSnapshot) {
  if (!scope || value.entries.length > 2000 || value.pager.reduce((n,c)=>n+c.items.length,0)>2000) return
  memory.delete(scope); memory.set(scope,value)
  while(memory.size>4)memory.delete(memory.keys().next().value!)
  try {
    sessionStorage.setItem(prefix + scope, JSON.stringify(value))
    const keys=Array.from({length:sessionStorage.length},(_,i)=>sessionStorage.key(i)).filter((key):key is string=>!!key&&key.startsWith(prefix))
    for(const key of keys.slice(0,Math.max(0,keys.length-4)))if(key!==prefix+scope)sessionStorage.removeItem(key)
  } catch { /* Storage blocked/full: in-memory restoration remains available. */ }
}
export function clearCollectionMapCache(scope: string) {
  memory.delete(scope)
  try { sessionStorage.removeItem(prefix+scope) } catch { /* Optional cache. */ }
}
