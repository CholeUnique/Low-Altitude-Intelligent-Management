import { getMetadataOptions } from '@/api/metadata'
import type { MapServiceItem } from '@/api/map-service'

let cached: Map<string, string> | undefined
let pending: Promise<Map<string, string>> | undefined

/** 所属期名称来自元数据；失败时保留编码，不阻断影像列表。 */
export function loadMapPeriodNames(): Promise<Map<string, string>> {
  if (cached) return Promise.resolve(cached)
  if (pending) return pending
  pending = getMetadataOptions('MAP_SERVICE_PERIOD')
    .then(options => {
      const names = new Map<string, string>()
      const walk = (items: typeof options) => {
        for (const option of items) {
          if (option.code && option.name) names.set(String(option.code), String(option.name))
          if (option.children?.length) walk(option.children)
        }
      }
      walk(options)
      if (names.size) cached = names
      return names
    })
    .catch(() => new Map<string, string>())
    .finally(() => { pending = undefined })
  return pending
}

/** 用元数据名称替换所属期编码，仅补齐展示字段，不改变分组键。 */
export function applyMapPeriodNames<T extends MapServiceItem>(services: T[], names: Map<string, string>): T[] {
  return services.map(service => {
    const period = service.mapPeriod?.trim()
    const display = period ? names.get(period) : undefined
    return display && display !== service.mapPeriodName ? { ...service, mapPeriodName: display } : service
  })
}

export async function withMapPeriodNames<T extends MapServiceItem>(services: T[]): Promise<T[]> {
  return applyMapPeriodNames(services, await loadMapPeriodNames())
}
